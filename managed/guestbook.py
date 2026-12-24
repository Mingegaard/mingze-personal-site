"""Guestbook for signed-in users. Only the server selects the author."""
import base64
import json
from datetime import datetime, timezone
from uuid import UUID, uuid4

from fastapi import HTTPException


PAGE_SIZE = 20
ANONYMOUS_PROFILE = UUID(int=0)

# Only display profiles are joined, including when a reply references another reply.
COMMENT = """
    SELECT m.id, m.content, m.anonymous_owner_id IS NOT NULL AS "anonymous",
           author.display_name AS "displayName", author.avatar_url AS "avatarUrl",
           m.created_at AS "createdAt",
           m.parent_id AS "parentId", target.id AS "replyToId",
           target.anonymous_owner_id IS NOT NULL AS "replyToAnonymous",
           recipient.display_name AS "replyToDisplayName",
           (SELECT count(*) FROM site_messages r
              WHERE r.parent_id = m.id AND r.visible) AS "replyCount"
      FROM site_messages m
      JOIN site_users author ON author.id = m.user_id
      LEFT JOIN site_messages target ON target.id = m.reply_to_id AND target.visible
      LEFT JOIN site_users recipient ON recipient.id = target.user_id
     WHERE m.visible
       AND (m.parent_id IS NULL OR EXISTS (
           SELECT 1 FROM site_messages root WHERE root.id = m.parent_id AND root.visible
       ))
"""


def _uuid(value):
    if isinstance(value, str) and len(value) == 36:
        try:
            parsed = UUID(value)
            if str(parsed) == value.lower():
                return parsed
        except ValueError:
            pass
    raise HTTPException(400, "invalid")


def _cursor(raw):
    if raw is None or raw == "":
        return None, None
    if not isinstance(raw, str) or len(raw) > 160:
        raise HTTPException(400, "invalid")
    try:
        decoded = base64.b64decode(raw + "=" * (-len(raw) % 4), altchars=b"-_", validate=True)
        pair = json.loads(decoded)
        if not isinstance(pair, list) or len(pair) != 2 or not isinstance(pair[0], str):
            raise ValueError
        at = datetime.fromisoformat(pair[0].replace("Z", "+00:00"))
        if at.tzinfo is None:
            raise ValueError
        return at.astimezone(timezone.utc), _uuid(pair[1])
    except (ValueError, OverflowError):
        raise HTTPException(400, "invalid") from None


def _comment(row):
    if row is None:
        raise HTTPException(404, "not-found")
    item = dict(row)
    for field in ("id", "parentId", "replyToId"):
        if item[field] is not None:
            item[field] = str(item[field])
    item["createdAt"] = item["createdAt"].isoformat()
    return item


async def read_page(conn, query):
    at, message_id = _cursor(query.get("cursor"))
    action = query.get("action", "list")
    if action == "list":
        rows = await conn.fetch(COMMENT + """
            AND m.parent_id IS NULL
            AND ($1::timestamptz IS NULL OR (m.created_at, m.id) < ($1, $2::uuid))
            ORDER BY m.created_at DESC, m.id DESC LIMIT $3
        """, at, message_id, PAGE_SIZE + 1)
    elif action == "replies":
        parent = _uuid(query.get("parentId"))
        if not await conn.fetchval("""
            SELECT 1 FROM site_messages WHERE id = $1 AND visible AND parent_id IS NULL
        """, parent):
            raise HTTPException(404, "not-found")
        rows = await conn.fetch(COMMENT + """
            AND m.parent_id = $1
            AND ($2::timestamptz IS NULL OR (m.created_at, m.id) > ($2, $3::uuid))
            ORDER BY m.created_at, m.id LIMIT $4
        """, parent, at, message_id, PAGE_SIZE + 1)
    else:
        raise HTTPException(400, "invalid")
    items = [_comment(row) for row in rows[:PAGE_SIZE]]
    cursor = None
    if len(rows) > PAGE_SIZE:
        pair = [items[-1]["createdAt"], items[-1]["id"]]
        cursor = base64.urlsafe_b64encode(json.dumps(pair).encode()).decode().rstrip("=")
    return {"items": items, "nextCursor": cursor}


async def post_message(conn, user_id, body):
    if not isinstance(body, dict) or body.get("action") not in ("post", "post-anonymous"):
        raise HTTPException(400, "invalid")
    # Older servers reject this action, so they cannot silently publish a named post.
    anonymous = body.get("anonymous", False)
    if not isinstance(anonymous, bool) or (body["action"] == "post-anonymous" and not anonymous):
        raise HTTPException(400, "invalid")
    content = body.get("content")
    if not isinstance(content, str):
        raise HTTPException(400, "invalid")
    content = content.strip()
    if not 1 <= len(content) <= 1000 or "\x00" in content:
        raise HTTPException(400, "invalid")
    try:
        content.encode("utf-8")
    except UnicodeEncodeError:
        raise HTTPException(400, "invalid") from None
    request_id = _uuid(body.get("requestId"))
    parent = _uuid(body["parentId"]) if body.get("parentId") is not None else None
    target = _uuid(body["replyToId"]) if body.get("replyToId") is not None else parent
    if target is not None and parent is None:
        raise HTTPException(400, "invalid")

    async with conn.transaction():
        blocked = await conn.fetchval("SELECT blocked FROM site_users WHERE id = $1 FOR SHARE", user_id)
        if blocked is None:
            raise HTTPException(401, "visitor")
        if blocked:
            raise HTTPException(403, "blocked")
        # Serialize the shared quota check and insert across application workers.
        await conn.execute("SELECT pg_advisory_xact_lock(hashtext('site_messages.post'))")
        previous = await conn.fetchrow("""
            SELECT id, content, parent_id, reply_to_id, anonymous_owner_id IS NOT NULL AS anonymous
              FROM site_messages
             WHERE coalesce(anonymous_owner_id, user_id) = $1
               AND coalesce(anonymous_request_id, request_id) = $2
        """, user_id, request_id)
        if previous:
            if (previous["content"], previous["parent_id"], previous["reply_to_id"],
                    previous["anonymous"]) != (content, parent, target, anonymous):
                raise HTTPException(409, "conflict")
            return _comment(await conn.fetchrow(COMMENT + " AND m.id = $1", previous["id"]))

        if parent is not None:
            if not await conn.fetchval("""
                SELECT 1 FROM site_messages
                 WHERE id = $1 AND visible AND parent_id IS NULL FOR SHARE
            """, parent):
                raise HTTPException(404, "not-found")
            if target != parent and not await conn.fetchval("""
                SELECT 1 FROM site_messages
                 WHERE id = $1 AND visible AND parent_id = $2 FOR SHARE
            """, target, parent):
                raise HTTPException(400, "invalid")

        # Hidden messages also count. The limits apply to authenticated accounts,
        # so different colleagues sharing a network have independent allowances.
        limited = await conn.fetchval("""
            SELECT count(*) >= 1000
                OR count(*) FILTER (WHERE coalesce(anonymous_owner_id, user_id) = $1) >= 30
                OR count(*) FILTER (WHERE coalesce(anonymous_owner_id, user_id) = $1 AND
                    created_at > statement_timestamp() - interval '10 seconds') >= 1
              FROM site_messages WHERE created_at > statement_timestamp() - interval '24 hours'
        """, user_id)
        if limited:
            raise HTTPException(429, "rate-limit")
        message_id = await conn.fetchval("""
            INSERT INTO site_messages (id, user_id, request_id, content, parent_id, reply_to_id,
                                       anonymous_owner_id, anonymous_request_id)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
            ON CONFLICT DO NOTHING RETURNING id
        """, uuid4(), ANONYMOUS_PROFILE if anonymous else user_id,
            uuid4() if anonymous else request_id, content, parent, target,
            user_id if anonymous else None, request_id if anonymous else None)
        if message_id is None:
            raise HTTPException(409, "conflict")
        return _comment(await conn.fetchrow(COMMENT + " AND m.id = $1", message_id))

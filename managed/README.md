# Guestbook with server-managed accounts

Build the React site from `public-site` with `npm run build -- --mode managed`. This mode defaults to Chinese, turns off the speech provider, and sends requests to the same origin under the site's path. The default GitHub Pages build keeps its existing configuration.

The host authenticates every API request and supplies the following routes.

| Route | Contract |
| --- | --- |
| `GET api/session/me` | Return the current user's `displayName` and HTTPS `avatarUrl`. Return 401 without a valid session. |
| `GET api/guestbook` | Call `read_page(conn, query)` for `action=list` or `action=replies`. |
| `POST api/guestbook` | Call `post_message(conn, user_id, body)`. Choose the author from the session. |
| `POST api/personal-chat` | Return `content` and an optional `followUp`. Keep model settings and credentials on the server. |

Run [schema.sql](schema.sql) on the host's PostgreSQL database before starting the service. The [guestbook functions](guestbook.py) accept an asyncpg connection. Upsert the authenticated subject in `site_users` by `sso_id`, refresh its name and avatar, and use the resulting application UUID as `user_id`. Never accept an author ID, display name or avatar from the message body. Reject blocked accounts. Return FastAPI errors as `{"error": "<detail>"}` with their original status code.

For an anonymous post or reply, send `{"action":"post-anonymous","anonymous":true}` with the usual content and request ID. Older servers reject this action. The standard `post` action accepts an optional boolean `anonymous` and defaults to a named post. Changing anonymity requires a new request ID. Every message includes booleans `anonymous` and `replyToAnonymous`. Anonymous authors appear as `匿名用户` with an empty avatar, including in reply references.

Anonymity applies to other readers. The database retains the signed-in owner for quotas and moderation. Reserve the empty SSO subject and all-zero UUID for the blocked anonymous display profile. Reject empty login subjects before the profile upsert. Use `coalesce(anonymous_owner_id, user_id)` for internal account checks only. Keep the guestbook tables private.

Serve the HTML with a `history-scope` meta tag containing an opaque, stable, account-specific value. The browser uses this value to keep local conversations separate. The value has no authentication role. Use private, non-cacheable responses for the page and API. If the host omits the tag, chat history is scoped to the page load.

The platform-specific login, model adapter and release configuration stay with the deployment. No server-managed user data or credentials are needed in this repository.

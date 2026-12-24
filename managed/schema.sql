CREATE TABLE IF NOT EXISTS site_users (
    id uuid PRIMARY KEY,
    sso_id text NOT NULL UNIQUE,
    display_name text NOT NULL,
    avatar_url text NOT NULL,
    blocked boolean NOT NULL DEFAULT false
);

CREATE TABLE IF NOT EXISTS site_messages (
    id uuid PRIMARY KEY,
    user_id uuid NOT NULL REFERENCES site_users(id),
    request_id uuid NOT NULL,
    content text NOT NULL CHECK (char_length(btrim(content)) BETWEEN 1 AND 1000),
    created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
    visible boolean NOT NULL DEFAULT true,
    parent_id uuid,
    reply_to_id uuid,
    UNIQUE (user_id, request_id),
    CHECK (parent_id IS DISTINCT FROM id AND reply_to_id IS DISTINCT FROM id),
    CHECK ((parent_id IS NULL) = (reply_to_id IS NULL)),

    -- A root belongs to its own thread. A reply must point to that root
    -- and to a message in the same thread, even for direct database writes.
    thread_id uuid GENERATED ALWAYS AS (coalesce(parent_id, id)) STORED,
    UNIQUE (id, thread_id),
    FOREIGN KEY (parent_id, thread_id) REFERENCES site_messages(id, thread_id),
    FOREIGN KEY (reply_to_id, thread_id) REFERENCES site_messages(id, thread_id)
);

-- Older readers join user_id directly to a public profile. Point anonymous
-- posts at a blocked, non-login profile so a rollback cannot reveal a name.
INSERT INTO site_users (id, sso_id, display_name, avatar_url, blocked)
    VALUES ('00000000-0000-0000-0000-000000000000', '', '匿名用户', '', true)
    ON CONFLICT (id) DO NOTHING;

-- Keep the original (user_id, request_id) key for older writers. Each anonymous
-- post gets a random public request_id, with the real retry key scoped to its owner.
ALTER TABLE site_messages
    ADD COLUMN IF NOT EXISTS anonymous_owner_id uuid REFERENCES site_users(id),
    ADD COLUMN IF NOT EXISTS anonymous_request_id uuid CHECK (
        (anonymous_owner_id IS NULL) = (anonymous_request_id IS NULL)
        AND (anonymous_owner_id IS NOT NULL) = (user_id = '00000000-0000-0000-0000-000000000000')
    );
CREATE UNIQUE INDEX IF NOT EXISTS site_messages_owner_request
    ON site_messages (coalesce(anonymous_owner_id, user_id), coalesce(anonymous_request_id, request_id));

CREATE INDEX IF NOT EXISTS site_messages_threads
    ON site_messages (parent_id, created_at, id) WHERE visible;
CREATE INDEX IF NOT EXISTS site_messages_recent ON site_messages (created_at);

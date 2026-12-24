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

CREATE INDEX IF NOT EXISTS site_messages_threads
    ON site_messages (parent_id, created_at, id) WHERE visible;
CREATE INDEX IF NOT EXISTS site_messages_recent ON site_messages (created_at);

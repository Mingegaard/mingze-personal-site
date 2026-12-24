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

Serve the HTML with a `history-scope` meta tag containing an opaque, stable, account-specific value. The browser uses this value to keep local conversations separate. The value has no authentication role. Use private, non-cacheable responses for the page and API. If the host omits the tag, chat history is scoped to the page load.

The platform-specific login, model adapter and release configuration stay with the deployment. No server-managed user data or credentials are needed in this repository.

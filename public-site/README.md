# M.GAO public website

Canonical website: [gaomingze.com](https://gaomingze.com/).

This is the standalone GitHub Pages entry point. The site opens directly to Chat, where a draggable Lanyard badge with Mingze’s animated ASCII portrait drops from the top of the Harness conversation screen behind the messages and composer. The badge follows the site theme, flips on a tap, and animates the portrait’s mouth during voice playback. The conversation screen shares the personal site’s chat history, project controls, and optional cloned voice.

Run `npm run preview:local` from this directory, then open [localhost:4210/index.html](http://localhost:4210/index.html). This preview uses the personal site's existing chat handler, knowledge base, and server-side model configuration. Keep the command running while viewing the site.

Set the server environment variable `MINIMAX_VOICE_ID` to the selected voice ID before starting the preview. The preview server reads the owner's MiniMax API key from the private SQLite database at `.local/site-private/credentials.sqlite` in the workspace. The credential persists across restarts. To rotate it locally, run `python3 scripts/set-voice-key.py` from this directory. Visitors can toggle playback. Their browser sends reply text to the preview server and receives the synthesized audio.

A public deployment needs a server-side implementation of `POST /api/personal-speech` to return MiniMax audio for new replies. A GitHub Pages deployment by itself serves only the static site. Keep the MiniMax key on the speech server.

From this directory:

```sh
npm ci
npm run dev
npm run build
```

The development server uses `http://127.0.0.1:4173`; `dist/` is the static publish output. `base: './'` supports both the custom domain root and a GitHub Pages repository subdirectory. The application uses hash routes for Profile and Guestbook so deep links work without server rewrites.

Only `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` belong in the browser configuration. Chat and guestbook requests go through the shared guestbook API client's cloud functions. Model credentials and the system prompt stay on the server.

`public/profile-usage.json` may contain a deliberately published usage snapshot. Its default value is `null`, so the profile honestly shows unavailable statistics instead of importing local account information or demonstration usage.

Projects and chat history remain in the current browser. Appearance, language, and sidebar state are also stored locally. Guestbook messages and replies are stored in Supabase.

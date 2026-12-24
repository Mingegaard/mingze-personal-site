import { readFile } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { build, preview } from 'vite';
import { createChatHandler } from '../../personal-ocean/chat-api.mjs';
import { resolveDeepSeekKey } from '../../personal-ocean/chat-provider.mjs';
import { speechStatus, streamPortraitReply, synthesizePortraitReply } from './personal-speech.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const port = 4210;
const hosts = new Set([`localhost:${port}`, `127.0.0.1:${port}`]);
const answer = createChatHandler({ resolveKey: resolveDeepSeekKey, streamSpeech: streamPortraitReply });

// Supply the same optional public guestbook settings as the original local website.
try {
  const config = JSON.parse(await readFile(new URL('../../.local/supabase.public.json', import.meta.url), 'utf8'));
  if (new URL(config.url).protocol === 'https:' && config.publishableKey?.startsWith('sb_publishable_')) {
    process.env.VITE_SUPABASE_URL ||= config.url;
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||= config.publishableKey;
  }
} catch { /* This preview can run with only the server-side chat configuration. */ }

const handlers = new Map([
  ['/api/personal-chat', answer],
  ['/api/personal-speech', synthesizePortraitReply],
  ['/api/personal-speech/status', speechStatus],
]);

async function localApi(req, res, next) {
  const handle = handlers.get(req.url);
  if (!handle) return next();
  const origin = `http://${req.headers.host}`;
  const statusOnly = handle === speechStatus;
  const sameOrigin = req.headers.origin === origin || (statusOnly && !req.headers.origin && req.headers['sec-fetch-site'] === 'same-origin');
  if (!hosts.has(req.headers.host) || !sameOrigin || (statusOnly ? req.method !== 'GET' :
      req.method !== 'POST' || !/^application\/json\b/i.test(req.headers['content-type'] || ''))) {
    res.writeHead(403, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: 'origin' }));
    return;
  }
  const controller = new AbortController();
  res.once('close', () => { if (!res.writableEnded) controller.abort(); });
  try {
    const headers = new Headers();
    if (!statusOnly) headers.set('Content-Type', 'application/json');
    if (req.headers['content-length']) headers.set('Content-Length', req.headers['content-length']);
    const request = new Request(origin + req.url, {
      method: req.method, headers, signal: controller.signal,
      ...(statusOnly ? {} : {body: Readable.toWeb(req), duplex: 'half'}),
    });
    const result = await handle(request);
    if (res.destroyed) return await result.body?.cancel();
    res.writeHead(result.status, Object.fromEntries(result.headers));
    if (result.body) await pipeline(Readable.fromWeb(result.body), res);
    else res.end();
  } catch {
    if (res.headersSent) res.destroy();
    else if (!res.destroyed) res.writeHead(502, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: 'unavailable' }));
  }
}

const options = {
  root, mode: 'local-preview',
  build: { outDir: 'node_modules/.cache/portrait-preview', emptyOutDir: true },
  preview: { host: '127.0.0.1', port, strictPort: true },
};
await build(options);
if (!process.argv.includes('--build-only')) {
  await preview({
    ...options,
    plugins: [{ name: 'local-personal-api', configurePreviewServer(server) { server.middlewares.use(localApi); } }],
  });
  console.log(`个人网站预览已启动 http://localhost:${port}/index.html`);
}

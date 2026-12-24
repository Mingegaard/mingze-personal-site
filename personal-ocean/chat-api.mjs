import { DEFAULT_SELECTION, validSelection } from './chat-options.mjs';
import { CHAT_COMPLETIONS_URL } from './chat-provider.mjs';
import { streamReply } from '../supabase/functions/personal-chat/stream-response.mjs';
import { SYSTEM_PROMPT } from './chat-prompt.mjs';
import { parseWebsiteReply, websiteMessages } from '../supabase/functions/personal-chat/reply.mjs';

// Plain chat only. The host connection authenticates this route before dispatch.
export function createChatHandler({ resolveKey, fetchImpl = fetch, streamSpeech }) {
  let active = 0;
  return async request => {
    if (request.method !== 'POST') return Response.json({ error: 'method' }, { status: 405 });
    let input;
    try {
      const text = await request.text();
      if (text.length > 70000) throw new Error('size');
      input = JSON.parse(text);
    } catch { return Response.json({ error: 'invalid' }, { status: 400 }); }
    const selection = { model: input?.model ?? DEFAULT_SELECTION.model, reasoningEffort: input?.reasoningEffort ?? DEFAULT_SELECTION.reasoningEffort };
    // Accept cached legacy model IDs while continuing to validate the UI selection.
    const legacySelection = selection.model === 'deepseek-v4-flash';
    if (legacySelection) selection.model = DEFAULT_SELECTION.model;
    if (!validSelection(selection)) return Response.json({ error: 'invalid-selection' }, { status: 400 });
    const messages = input?.messages;
    if (!Array.isArray(messages) || !messages.length || messages.length > 24
      || messages.at(-1)?.role !== 'user'
      || messages.some(m => !m || !['user', 'assistant'].includes(m.role)
        || typeof m.content !== 'string' || !m.content.trim() || m.content.length > 8000)) {
      return Response.json({ error: 'invalid' }, { status: 400 });
    }
    if (active >= 3) return Response.json({ error: 'busy' }, { status: 429 });
    active++;
    let streaming = false;
    const finish = () => { active--; };
    try {
      const key = await resolveKey();
      if (!key) return Response.json({ error: 'unconfigured' }, { status: 503 });
      const abort = new AbortController();
      const stream = input.stream === true;
      const upstream = await fetchImpl(CHAT_COMPLETIONS_URL, {
        method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        signal: AbortSignal.any([request.signal, abort.signal, AbortSignal.timeout(110000)]),
        // Reasoning is temporarily disabled for every saved UI choice to contain costs.
        body: JSON.stringify({ model: selection.model, thinking: { type: 'disabled' },
          max_tokens: 1024, stream, response_format: { type: 'json_object' },
          messages: websiteMessages(SYSTEM_PROMPT, messages) }),
      });
      if (!upstream.ok) return Response.json({ error: upstream.status === 402 ? 'balance' : 'upstream' }, { status: 502 });
      if (stream) {
        const voiceStream = streamSpeech && input.speech === true && input.speechStream === true
          ? (text, onChunk) => streamSpeech(text, onChunk, AbortSignal.any([request.signal, abort.signal]))
          : undefined;
        const response = streamReply(upstream, {abort, finish, voiceStream});
        streaming = true;
        return response;
      }
      const result = await upstream.json();
      const reply = parseWebsiteReply(result.choices?.[0]?.message?.content);
      if (!reply) return Response.json({ error: 'upstream' }, { status: 502 });
      return Response.json(reply, { headers: { 'Cache-Control': 'no-store' } });
    } catch (error) {
      if (error?.name === 'TimeoutError') return Response.json({ error: 'timeout' }, { status: 504 });
      if (error instanceof TypeError) return Response.json({ error: 'upstream-unreachable' }, { status: 502 });
      return Response.json({ error: 'unavailable' }, { status: 502 });
    }
    finally { if (!streaming) finish(); }
  };
}

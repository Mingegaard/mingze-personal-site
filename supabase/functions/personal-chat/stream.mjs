import { parseWebsiteReply } from './reply.mjs';

// Only enter the answer string at the top level of the two-field envelope.
// An answer-like substring inside a quoted suggestion must never be displayed.
const answerStart = /^\s*(?:```(?:json)?\s*\n\s*)?\{\s*(?:"followUp"\s*:\s*"(?:[^"\\]|\\.)*"\s*,\s*)?"answer"\s*:\s*"/;
// Stop at the closing quote or a partial escape. Keep incomplete escapes for the next delta.
const stringPart = /^(?:[^"\\]|\\(?:["\\/bfnrt]|u[\da-fA-F]{4}))+/;

export async function readModelStream(response, onDelta) {
  let raw = '', preview = '', sent = '', usage, cursor;
  function publish(text) {
    if (!text.startsWith(sent)) throw new Error('upstream');
    if (text.length > sent.length) onDelta(text.slice(sent.length));
    sent = text;
  }
  function append(content) {
    raw += content;
    if (raw.length > 65536) throw new Error('upstream');
    if (cursor === undefined) {
      const start = answerStart.exec(raw);
      if (!start) return;
      cursor = start[0].length;
    }
    const part = stringPart.exec(raw.slice(cursor))?.[0];
    if (!part) return;
    cursor += part.length;
    preview += JSON.parse('"' + part + '"');
    // Match the final parser's trim and wait for both halves of a surrogate pair.
    publish(preview.replace(/[\uD800-\uDBFF]$/, '').trim());
  }
  function finish(requireEnvelope) {
    const reply = parseWebsiteReply(raw);
    // Only legacy non-stream responses can be plain prose. A malformed SSE
    // envelope must not fall through the legacy parser and reach the UI.
    if (!reply || (requireEnvelope && reply.content === raw.trim())) throw new Error('upstream');
    publish(reply.content);
    return { reply, usage };
  }

  if (!/^text\/event-stream\b/i.test(response.headers.get('content-type') || '')) {
    const result = await response.json();
    raw = result?.choices?.[0]?.message?.content;
    usage = result?.usage;
    return finish(false);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let buffer = '', bytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      bytes += value?.byteLength ?? 0;
      if (bytes > 2_000_000) throw new Error('upstream');
      buffer += decoder.decode(value, { stream: !done });
      const frames = buffer.split(/\r?\n\r?\n/);
      buffer = done ? '' : frames.pop();
      for (const frame of frames) {
        const data = frame.split(/\r?\n/).filter(line => line.startsWith('data:'))
          .map(line => line.slice(5).trimStart()).join('\n').trim();
        if (!data) continue; // heartbeat
        if (data === '[DONE]') return finish(true);
        const result = JSON.parse(data);
        if (result?.error || !Array.isArray(result?.choices)) throw new Error('upstream');
        if (result.usage) usage = result.usage;
        const choice = result.choices[0];
        if (choice?.finish_reason && choice.finish_reason !== 'stop') throw new Error('upstream');
        const content = choice?.delta?.content;
        if (content != null && typeof content !== 'string') throw new Error('upstream');
        if (content) append(content);
      }
      if (done) throw new Error('upstream'); // EOF without the provider's completion marker
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

import test from 'node:test';
import assert from 'node:assert/strict';
import { readModelStream } from '../functions/personal-chat/stream.mjs';

const encoder = new TextEncoder();
const stream = body => new Response(body, { headers: { 'Content-Type': 'text/event-stream; charset=utf-8' } });
const event = value => 'data: ' + JSON.stringify(value) + '\r\n\r\n';
const token = content => event({ choices: [{ delta: { content } }] });
const done = 'data: [DONE]\n\n';

test('the first answer token arrives before completion and follow-up generation', async () => {
  let controller, first;
  const ready = new Promise(resolve => { first = resolve; });
  const body = new ReadableStream({ start(c) { controller = c; } });
  const chunks = [];
  const reading = readModelStream(stream(body), text => { chunks.push(text); first(); });
  controller.enqueue(encoder.encode(': heartbeat\n\n' +
    event({ choices: [{ delta: { role: 'assistant', reasoning_content: 'private' } }] }) +
    token('{"ans') + token('wer":"  已')));
  await ready;
  assert.deepEqual(chunks, ['已']);
  controller.enqueue(encoder.encode(token('发表。  ","followUp":"哪一年？"}') +
    event({ choices: [{ delta: {}, finish_reason: 'stop' }] }) +
    event({ choices: [], usage: { total_tokens: 123 } }) + done));
  assert.deepEqual(await reading, {
    reply: { content: '已发表。', followUp: '哪一年？' }, usage: { total_tokens: 123 },
  });
  assert.deepEqual(chunks, ['已', '发表。']);
});

test('byte splits, fragmented escapes and a suggestion before the answer cannot leak into text', async () => {
  const answer = '人机交互\n"quotes"\\slash\t👍';
  const followUp = 'What does "answer": "mean"?';
  const raw = JSON.stringify({ followUp, answer }).replace('👍', '\\ud83d\\udc4d');
  const bytes = encoder.encode([...raw].map(token).join('') + 'data:[DONE]');
  const body = new ReadableStream({
    start(c) { for (const byte of bytes) c.enqueue(Uint8Array.of(byte)); c.close(); },
  });
  const chunks = [];
  const { reply } = await readModelStream(stream(body), text => chunks.push(text));
  assert.deepEqual(reply, { content: answer, followUp });
  assert.equal(chunks.join(''), answer);
  assert.ok(chunks.length > 5);
  assert.ok(chunks.every(text => !/[\uD800-\uDBFF]$/.test(text)));
});

test('an ordinary JSON completion is delivered once if the provider does not stream', async () => {
  const body = Response.json({ choices: [{ message: { content: '{"answer":"Hello","followUp":"How?"}' } }] });
  const chunks = [];
  const { reply } = await readModelStream(body, text => chunks.push(text));
  assert.deepEqual(chunks, ['Hello']);
  assert.deepEqual(reply, { content: 'Hello', followUp: 'How?' });
});

test('rejects truncation, provider errors and malformed completions without releasing other fields', async () => {
  for (const s of [
    token('{"answer":"OK"}'),
    token('{"answer":"OK","followUp":"hidden') + done,
    event({ error: { message: 'private' } }) + done,
    event({ choices: [{ delta: { content: '{"answer":"OK"}' }, finish_reason: 'length' }] }) + done,
    token('{"followUp":"hidden"}') + done,
    token('```json\n{"ans') + done,
    token('"not a website reply"') + done,
  ]) {
    const chunks = [];
    await assert.rejects(readModelStream(stream(s), text => chunks.push(text)));
    assert.ok(chunks.every(text => text === 'OK'));
  }
});

test('malformed events and a disconnected consumer both cancel the upstream reader', async () => {
  for (const data of ['data: not JSON\n\n', token('{"answer":"OK')]) {
    let cancelled = false;
    const body = new ReadableStream({
      start(c) { c.enqueue(encoder.encode(data)); },
      cancel() { cancelled = true; },
    });
    await assert.rejects(readModelStream(stream(body), () => { throw new Error('cancelled'); }));
    assert.ok(cancelled);
    assert.equal(body.locked, false);
  }
});

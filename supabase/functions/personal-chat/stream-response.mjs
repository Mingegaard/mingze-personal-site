import { readModelStream } from './stream.mjs';

// A complete answer commits the turn. Optional audio is an independent final event.
export function streamReply(upstream, { headers, abort, finish, usage, voice }) {
  const encoder = new TextEncoder();
  const body = new ReadableStream({
    async start(controller) {
      const send = event => {
        if (!abort.signal.aborted) controller.enqueue(encoder.encode('data: ' + JSON.stringify(event) + '\n\n'));
      };
      try {
        const result = await readModelStream(upstream, delta => send({delta}));
        send({answer: result.reply, ...usage?.(result.usage)});
        if (voice && !abort.signal.aborted) {
          const speech = await voice(result.reply.content).catch(() => ({error: 'voice-unavailable'}));
          send({speech});
        }
      } catch (error) {
        send({error: error?.name === 'TimeoutError' ? 'timeout' : 'upstream'});
      } finally {
        // The handler has returned by now. Keep its concurrency slot until the
        // upstream and any speech work have really finished, including on cancel.
        await finish();
        if (!abort.signal.aborted) controller.close();
      }
    },
    cancel() { abort.abort(); },
  });
  return new Response(body, { headers: {
    ...headers, 'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-store, no-transform', 'X-Accel-Buffering': 'no',
  } });
}

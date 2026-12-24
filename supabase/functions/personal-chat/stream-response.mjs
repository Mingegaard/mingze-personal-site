import { readModelStream } from './stream.mjs';

// A complete answer commits the turn. Optional speech follows on the same lease.
export function streamReply(upstream, { headers, abort, finish, usage, voice, voiceStream }) {
  const encoder = new TextEncoder();
  const body = new ReadableStream({
    async start(controller) {
      const send = event => {
        if (!abort.signal.aborted) controller.enqueue(encoder.encode('data: ' + JSON.stringify(event) + '\n\n'));
      };
      try {
        const result = await readModelStream(upstream, delta => send({delta}));
        send({answer: result.reply, ...usage?.(result.usage)});
        if ((voiceStream || voice) && !abort.signal.aborted) {
          try {
            const speech = voiceStream
              ? await voiceStream(result.reply.content, pcmHex => send({speech:{pcmHex}}))
              : await voice(result.reply.content);
            send({speech});
          } catch {
            send({speech:{error:'voice-unavailable'}});
          }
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

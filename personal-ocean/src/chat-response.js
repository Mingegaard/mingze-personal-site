// The chat endpoint uses one JSON object per SSE event. The answer commits
// before optional speech. Old deployments can still return a single JSON body.
export async function readChatResponse(response, {onDelta, onAnswer, onSpeech, signal}) {
  if (!response.headers?.get('content-type')?.startsWith('text/event-stream')) {
    return response.json();
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '', answer, speech;
  try {
    for (;;) {
      const {done, value} = await reader.read();
      signal?.throwIfAborted();
      if (done) break;
      // Scan only new bytes. A single speech event can span many chunks.
      const lines = decoder.decode(value, {stream:true}).split('\n');
      lines[0] = buffer + lines[0];
      buffer = lines.pop();
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const event = JSON.parse(line.slice(5));
        if (event.error) throw new Error(event.error);
        if (typeof event.delta === 'string' && !answer) onDelta?.(event.delta);
        if (!answer && typeof event.answer?.content === 'string' && event.answer.content.trim()) {
          answer = {...event.answer, ...(event.usage ? {usage:event.usage} : {})};
          onAnswer?.(answer);
        }
        if (answer && event.speech && !speech) {
          // Deliver PCM immediately, without collecting the track in memory or
          // waiting for the server to finish releasing the request slot.
          if (!event.speech.pcmHex) speech = event.speech;
          onSpeech?.(event.speech);
        }
      }
    }
    if (!answer) throw new Error('upstream');
    return {...answer, speech};
  } catch (error) {
    if (!answer || signal?.aborted) throw error;
    return {...answer, speech:{error:'voice-unavailable'}};
  } finally {
    await reader.cancel().catch(()=>{});
    reader.releaseLock();
  }
}

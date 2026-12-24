import type { Env } from '../_shared/http.ts';
import { requestVoice, speechText, voiceError } from './voice-stream.mjs';

// Called once inside the existing chat reservation, with the parsed model answer
// only. No separate endpoint accepts text from a visitor for voice synthesis.
export async function speakAnswer(answer: string, env: Env, fetchImpl: typeof fetch, signal: AbortSignal) {
  const key = env('MINIMAX_API_KEY')?.trim();
  const voice = env('MINIMAX_VOICE_ID')?.trim();
  if (!key || !voice) return { error: 'voice-unconfigured' };
  const text = speechText(answer);
  if (!text || text.length > 8000) return { error: 'voice-unavailable' };

  // Bound the extra wait separately from the model timeout. A speech failure
  // must never discard a successful answer or trigger a second chat request.
  const timeout = AbortSignal.timeout(16000);
  try {
    const response = await requestVoice(text, {key, voice, fetchImpl, signal:AbortSignal.any([signal, timeout])}, false);
    const data = await response.json();
    const code = data?.base_resp?.status_code;
    const error = voiceError(response.status, code);
    if (error) return { error };
    const audioHex = data?.data?.audio;
    if (!response.ok || code !== 0 || typeof audioHex !== 'string' || audioHex.length > 8_000_000 ||
      audioHex.length % 2 || !/^[\da-f]+$/i.test(audioHex)) return { error: 'voice-upstream' };
    return { audioHex };
  } catch {
    return { error: timeout.aborted ? 'voice-timeout' : 'voice-upstream' };
  }
}

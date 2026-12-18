import type { Env } from '../_shared/http.ts';

// Called once inside the existing chat reservation, with the parsed model answer
// only. No separate endpoint accepts text from a visitor for voice synthesis.
export async function speakAnswer(answer: string, env: Env, fetchImpl: typeof fetch, signal: AbortSignal) {
  const key = env('MINIMAX_API_KEY')?.trim();
  const voice = env('MINIMAX_VOICE_ID')?.trim();
  if (!key || !voice) return { error: 'voice-unconfigured' };
  const text = answer.replace(/!?\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '').replace(/\*\*|__/g, '').trim();
  if (!text || text.length > 8000) return { error: 'voice-unavailable' };

  // Bound the extra wait separately from the model timeout. A speech failure
  // must never discard a successful answer or trigger a second chat request.
  const timeout = AbortSignal.timeout(16000);
  try {
    const response = await fetchImpl('https://api.minimax.cn/v1/t2a_v2', {
      method: 'POST', redirect: 'error', signal: AbortSignal.any([signal, timeout]),
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'speech-2.8-hd', text, stream: false, output_format: 'hex',
        voice_setting: { voice_id: voice, speed: 1.3, vol: 1, pitch: 0 },
        audio_setting: { format: 'mp3', sample_rate: 32000, bitrate: 128000, channel: 1 },
      }),
    });
    const data = await response.json();
    const code = data?.base_resp?.status_code;
    if (response.status === 402 || code === 1008) return { error: 'voice-balance' };
    if ([401, 403].includes(response.status) || code === 1004) return { error: 'voice-auth' };
    if (response.status === 429 || [1002, 1039, 2205].includes(code)) return { error: 'voice-limit' };
    const audioHex = data?.data?.audio;
    if (!response.ok || code !== 0 || typeof audioHex !== 'string' || audioHex.length > 8_000_000 ||
      audioHex.length % 2 || !/^[\da-f]+$/i.test(audioHex)) return { error: 'voice-upstream' };
    return { audioHex };
  } catch {
    return { error: timeout.aborted ? 'voice-timeout' : 'voice-upstream' };
  }
}

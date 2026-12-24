// Both transports use the same voice and only the final, parsed answer.
export function speechText(answer) {
  return answer.replace(/!?\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '').replace(/\*\*|__/g, '').trim();
}

export function requestVoice(text, { key, voice, signal, fetchImpl }, stream) {
  return fetchImpl('https://api.minimax.cn/v1/t2a_v2', {
    method: 'POST', redirect: 'error', signal,
    headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'speech-2.8-hd', text, stream, output_format: 'hex',
      voice_setting: { voice_id: voice, speed: 1.3, vol: 1, pitch: 0 },
      ...(stream ? {
        stream_options: { exclude_aggregated_audio: true },
        audio_setting: { format: 'pcm', sample_rate: 24000, channel: 1 },
      } : {
        audio_setting: { format: 'mp3', sample_rate: 32000, bitrate: 128000, channel: 1 },
      }),
    }),
  });
}

export function voiceError(status, code) {
  if (status === 402 || code === 1008) return 'voice-balance';
  if ([401, 403].includes(status) || code === 1004) return 'voice-auth';
  if (status === 429 || [1002, 1039, 2205].includes(code)) return 'voice-limit';
  if (status >= 400 || (code != null && code !== 0)) return 'voice-upstream';
}

const invalid = {error:'voice-upstream'};

// MiniMax sends one JSON packet per data line, independent of network chunks.
// Only forward hex samples. Provider metadata and errors stay server-side.
async function readVoice(response, signal, onChunk) {
  const reader = response.body.getReader();
  const cancel = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener('abort', cancel, {once:true});
  const decoder = new TextDecoder('utf-8', {fatal:true});
  let partial = '', bytes = 0, digits = 0;
  try {
    for (;;) {
      const {value, done} = await reader.read();
      signal.throwIfAborted();
      bytes += value?.byteLength ?? 0;
      if (bytes > 26_000_000) return invalid;
      const lines = decoder.decode(value, {stream:!done}).split('\n');
      lines[0] = partial + lines[0];
      partial = done ? '' : lines.pop();
      if (partial.length > 2_000_000) return invalid;
      for (const line of lines) {
        if (line.length > 2_000_000) return invalid;
        const data = line.startsWith('data:') ? line.slice(5).trim() : line.trim();
        if (!data.startsWith('{')) continue;
        const packet = JSON.parse(data);
        const error = voiceError(response.status, packet.base_resp?.status_code);
        if (error) return {error};
        const {audio, status} = packet.data ?? {};
        if (status !== 1 && status !== 2) return invalid;
        // Some responses still repeat the entire track in status 2.
        if (audio && (status === 1 || !digits)) {
          if (typeof audio !== 'string' || audio.length % 2 || !/^[\da-f]+$/i.test(audio)) return invalid;
          digits += audio.length;
          // At 24 kHz mono, 250 seconds is 24 million hex characters.
          if (digits > 24_000_000) return invalid;
          signal.throwIfAborted();
          onChunk(audio);
        }
        if (status === 2) return digits && digits % 4 === 0 ? {done:true} : invalid;
      }
      if (done) return invalid; // No final status means the response was cut short.
    }
  } finally {
    signal.removeEventListener('abort', cancel);
    cancel();
    reader.releaseLock();
  }
}

export async function streamVoice(answer, {key, voice, fetchImpl = fetch, signal, onChunk}) {
  if (!key || !voice) return {error:'voice-unconfigured'};
  const text = speechText(answer);
  if (!text || text.length > 8000 || typeof onChunk !== 'function') return {error:'voice-unavailable'};
  const first = new AbortController();
  const timer = setTimeout(() => first.abort(), 12000);
  const deadline = AbortSignal.timeout(40000);
  const combined = AbortSignal.any([first.signal, deadline, ...(signal ? [signal] : [])]);
  try {
    combined.throwIfAborted();
    const response = await requestVoice(text, {key, voice, fetchImpl, signal:combined}, true);
    combined.throwIfAborted();
    if (!response.ok) {
      void response.body?.cancel().catch(() => {});
      return {error:voiceError(response.status) || invalid.error};
    }
    return await readVoice(response, combined, chunk => {
      clearTimeout(timer);
      onChunk(chunk);
    });
  } catch {
    return first.signal.aborted || deadline.aborted ? {error:'voice-timeout'} : invalid;
  } finally {
    clearTimeout(timer);
  }
}

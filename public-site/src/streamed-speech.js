import { followSpeech } from './speech-mouth.js';

const rate = 24000;
const fps = 30;
const analysisRate = 11025;
const batch = rate / 10; // 100 ms of PCM

// Fill in jaw motion immediately. Refine the same timeline in place as the
// formant worker catches up, without rewinding the playback clock.
function trackMouth() {
  const poses = [], waiting = [];
  let worker;
  function dispose() {
    worker?.terminate();
    worker = null;
    waiting.length = 0;
  }
  try {
    worker = new Worker(new URL('./speech-analysis.worker.js', import.meta.url), {type:'module'});
    worker.onmessage = ({data}) => {
      const range = waiting.shift();
      if (range) for (let i = range.first; i < range.end; i++) poses[i] = data[i - range.first] ?? poses[i];
    };
    worker.onerror = dispose;
  } catch { dispose(); }

  function add(samples, offset) {
    const first = Math.round(offset * fps);
    const end = Math.round((offset + samples.length / rate) * fps);
    if (end === first) return;
    for (let i = first; i < end; i++) {
      const start = (i - first) * rate / fps;
      const stop = Math.min(samples.length, start + rate / fps);
      let energy = 0;
      for (let j = start; j < stop; j++) energy += samples[j] ** 2;
      poses[i] = {open: Math.min(.55, 4 * Math.sqrt(energy / (stop - start))), round:0, spread:0};
    }
    if (!worker) return;
    // Downsample only the analysis copy. The speaker receives the original PCM.
    const pcm = new Float32Array(Math.ceil(samples.length * analysisRate / rate));
    for (let i = 0; i < pcm.length; i++) {
      const j = Math.floor(i * rate / analysisRate);
      pcm[i] = (samples[j] + (samples[j + 1] ?? samples[j])) / 2;
    }
    waiting.push({first, end});
    try { worker.postMessage({pcm, sampleRate:analysisRate}, [pcm.buffer]); }
    catch { dispose(); }
  }
  return {add, poses, dispose};
}

function decode(context, hex) {
  const buffer = context.createBuffer(1, hex.length / 4, rate);
  const samples = buffer.getChannelData(0);
  const bytes = Uint8Array.fromHex ? Uint8Array.fromHex(hex) : null;
  for (let i = 0; i < samples.length; i++) {
    const lo = bytes ? bytes[2*i] : parseInt(hex.slice(4*i, 4*i+2), 16);
    const hi = bytes ? bytes[2*i+1] : parseInt(hex.slice(4*i+2, 4*i+4), 16);
    samples[i] = ((hi >= 128 ? hi - 256 : hi) * 256 + lo) / 32768;
  }
  return buffer;
}

export function createSpeechPlayer({context, output, signal, onStart, onEnd, onError}) {
  const sources = new Set();
  let pending = '', timer, firstAt, nextAt = 0, mouth, closeMouth;
  let finished = false, closed = false;
  const speaking = active => window.dispatchEvent(new CustomEvent('mingze:speaking', {detail:{active}}));
  const abort = () => close();
  const check = () => { if (context.state !== 'running') close(new Error('playback-blocked')); };

  function close(error) {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    signal.removeEventListener('abort', abort);
    context.removeEventListener('statechange', check);
    for (const source of sources) {
      source.onended = null;
      try { source.stop(); } catch { /* start() failed */ }
      source.disconnect();
    }
    sources.clear();
    mouth?.dispose();
    closeMouth?.();
    if (firstAt !== undefined) speaking(false);
    if (signal.aborted) return;
    if (error) onError(error);
    else onEnd();
  }

  function flush() {
    clearTimeout(timer);
    timer = null;
    if (closed || pending.length < 4) return;
    try {
      check();
      if (closed) return;
      const length = pending.length - pending.length % 4;
      const buffer = decode(context, pending.slice(0, length));
      pending = pending.slice(length);
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(output);
      sources.add(source);
      source.onended = () => {
        source.disconnect();
        sources.delete(source);
        if (finished && !sources.size) close();
      };
      // Queue against the audio clock, never the main thread's onended timing.
      const when = Math.max(nextAt, context.currentTime);
      source.start(when);
      nextAt = when + buffer.duration;
      if (firstAt === undefined) {
        firstAt = when;
        context.addEventListener('statechange', check);
        speaking(true);
        onStart();
        if (closed) return;
        mouth = trackMouth();
      }
      mouth.add(buffer.getChannelData(0), when - firstAt);
      closeMouth ??= followSpeech(mouth.poses, () => context.currentTime - firstAt);
    } catch (error) { close(error); }
  }

  if (signal.aborted) closed = true;
  else signal.addEventListener('abort', abort, {once:true});
  return {
    push(hex) {
      if (finished || closed) return;
      if (typeof hex !== 'string' || hex.length % 2 || !/^[a-f\d]+$/i.test(hex)) {
        close(new Error('invalid-pcm'));
        return;
      }
      pending += hex;
      if (pending.length >= batch * 4) flush();
      else if (!timer) {
        const ahead = (nextAt - context.currentTime) * 1000;
        timer = setTimeout(flush, firstAt === undefined ? 80 : Math.max(0, Math.min(60, ahead - 30)));
      }
    },
    finish() {
      if (finished || closed) return;
      finished = true;
      if (pending.length % 4 || (!pending && firstAt === undefined)) return close(new Error('invalid-pcm'));
      flush();
      if (!sources.size) close();
    },
  };
}

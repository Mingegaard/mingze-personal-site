// Calculate R2's jaw, rounding and spreading cues from the returned voice track.
const fps = 30;
const silent = {open: 0, round: 0, spread: 0};

export async function prepareSpeechClip(bytes, signal) {
  signal.throwIfAborted();
  const OfflineContext = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  // The R2 formant detector is calibrated for mono PCM at 11.025 kHz.
  const analysisContext = new OfflineContext(1, 1, 11025);
  const analysisBuffer = await analysisContext.decodeAudioData(bytes);
  signal.throwIfAborted();
  const worker = new Worker(new URL('./speech-analysis.worker.js', import.meta.url), {type: 'module'});
  const pcm = analysisBuffer.getChannelData(0);
  try {
    return await new Promise((resolve, reject) => {
      const abort = () => reject(signal.reason);
      const finish = callback => value => {
        signal.removeEventListener('abort', abort);
        callback(value);
      };
      signal.addEventListener('abort', abort, {once: true});
      worker.onmessage = finish(event => resolve(event.data));
      worker.onerror = finish(() => reject(new Error('playback-failed')));
      worker.postMessage({pcm, sampleRate: analysisBuffer.sampleRate}, [pcm.buffer]);
    });
  } finally {
    worker.terminate();
  }
}

function publish(pose) {
  const round = Math.min(1, Math.max(0, pose.round));
  window.dispatchEvent(new CustomEvent('mingze:mouth', {detail: {
    open: pose.open * (1 - .27 * round), round: .5 * round, spread: pose.spread,
  }}));
}

// Use the same audio clock as the playing AudioBufferSourceNode.
export function followSpeech(poses, elapsed) {
  let frameId;
  function draw() {
    const time = Math.max(0, elapsed()) * fps;
    const index = Math.floor(time);
    const a = poses[index] || silent;
    const b = poses[index + 1] || silent;
    const f = time - index;
    publish({
      open: a.open + (b.open - a.open) * f,
      round: a.round + (b.round - a.round) * f,
      spread: a.spread + (b.spread - a.spread) * f,
    });
    frameId = requestAnimationFrame(draw);
  }
  draw();
  return () => {
    cancelAnimationFrame(frameId);
    publish(silent);
  };
}

// Static hosting has no audio track. Use syllable-sized movements with
// distinct closures and pauses, without substituting a browser TTS voice.
export function followText(text, signal) {
  const cues = [];
  const words = text.toLowerCase().normalize('NFD').replace(/\p{Mark}/gu, '');
  const units = words.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|[aeiouyаеёиоуыэюя]+|[bmpбмп]|[.,!?;:，。！？；：、…\n]|\p{N}/gu) ?? [];
  for (const unit of units) {
    if (/[.,!?;:，。！？；：、…\n]/u.test(unit)) {
      const pause = /[.!?。！？…\n]/u.test(unit) ? 8 : 4;
      for (let i = 0; i < pause; i++) cues.push(silent);
    } else if (/[bmpбмп]/u.test(unit)) {
      cues.push(silent, silent);
    } else {
      const rounded = /[ouоу]/u.test(unit);
      const wide = /[ieие]/u.test(unit);
      const vowel = {
        open: wide ? .25 : .33 + (unit.codePointAt(0) % 5) * .035,
        round: rounded ? .65 : 0, spread: wide ? .42 : .08,
      };
      cues.push({open: .10, round: 0, spread: 0}, vowel, vowel, {...vowel, open: vowel.open * .65}, silent);
    }
  }
  if (!cues.length || signal.aborted) return;
  const start = performance.now();
  window.dispatchEvent(new CustomEvent('mingze:speaking', {detail: {active: true}}));
  const close = followSpeech(cues, () => (performance.now() - start) / 1000);
  let timer = setTimeout(finish, cues.length / fps * 1000);
  function finish() {
    if (!timer) return;
    clearTimeout(timer);
    timer = 0;
    signal.removeEventListener('abort', finish);
    close();
    window.dispatchEvent(new CustomEvent('mingze:speaking', {detail: {active: false}}));
  }
  signal.addEventListener('abort', finish, {once: true});
  return finish;
}

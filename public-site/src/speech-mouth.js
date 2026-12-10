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

// The R2 portrait measures vowel shapes and closures at 30 frames per second.
const frameRate = 30;
const silentPose = {open: 0, round: 0, spread: 0};

function clamp01(value) {
  return Math.max(0, Math.min(1, value));
}
function ramp(value, low, high) {
  const t = clamp01((value - low) / (high - low));
  return t * t * (3 - 2 * t);
}
function mixPose(from, to, fraction) {
  return {
    open: from.open + (to.open - from.open) * fraction,
    round: from.round + (to.round - from.round) * fraction,
    spread: from.spread + (to.spread - from.spread) * fraction
  };
}
// The spectrum is evaluated on the LPC envelope rather than the strongest FFT
// bins, which often report the pitch or its harmonics instead of the formants.
function analyzeSpeech(pcm, sampleRate) {
  const order = 12;
  const size = Math.round(sampleRate * 0.027);
  const windowWeights = Float64Array.from({length: size}, (_, i) =>
    0.54 - 0.46 * Math.cos(2 * Math.PI * i / (size - 1)));
  const frequencies = Array.from({length: 80}, (_, i) => 150 + 40 * i);
  const cosines = frequencies.map(f => Array.from({length: order + 1}, (_, j) => Math.cos(2 * Math.PI * f * j / sampleRate)));
  const sines = frequencies.map(f => Array.from({length: order + 1}, (_, j) => Math.sin(2 * Math.PI * f * j / sampleRate)));
  const sample = new Float64Array(size);
  const correlation = new Float64Array(order + 1);
  const coefficients = new Float64Array(order + 1);
  const previous = new Float64Array(order + 1);
  const spectrum = new Float64Array(frequencies.length);
  const frames = [];
  for (let frame = 0; frame < Math.ceil(pcm.length * frameRate / sampleRate); frame++) {
    const center = Math.round(frame * sampleRate / frameRate);
    let energy = 0, crossings = 0;
    for (let i = 0; i < size; i++) {
      const at = center + i - (size >> 1);
      const value = pcm[at] || 0, prior = pcm[at - 1] || 0;
      energy += value * value;
      if (value * prior < 0) crossings++;
      sample[i] = windowWeights[i] * (value - 0.94 * prior);
    }
    const rms = Math.sqrt(energy / size);
    const features = {rms, round: 0, spread: 0, jaw: 0.36};
    frames.push(features);
    if (rms < 0.0025) continue;
    if (crossings / size > 0.34) {
      features.spread = 0.16;
      features.jaw = 0.12;
      continue;
    }
    for (let lag = 0; lag <= order; lag++) {
      let sum = 0;
      for (let i = lag; i < size; i++) sum += sample[i] * sample[i - lag];
      correlation[lag] = sum;
    }
    let error = correlation[0] * 1.0001;
    coefficients.fill(0);
    coefficients[0] = 1;
    for (let k = 1; k <= order && error > 1e-12; k++) {
      let residual = correlation[k];
      for (let j = 1; j < k; j++) residual += coefficients[j] * correlation[k - j];
      const reflection = Math.max(-0.995, Math.min(0.995, -residual / error));
      previous.set(coefficients);
      coefficients[k] = reflection;
      for (let j = 1; j < k; j++) coefficients[j] = previous[j] + reflection * previous[k - j];
      error *= 1 - reflection * reflection;
    }
    for (let i = 0; i < spectrum.length; i++) {
      let re = 1, im = 0;
      for (let j = 1; j <= order; j++) {
        re += coefficients[j] * cosines[i][j];
        im += coefficients[j] * sines[i][j];
      }
      spectrum[i] = 1 / (re * re + im * im + 1e-8);
    }
    const peaks = frequencies.filter((_, i) =>
      i > 0 && i < spectrum.length - 1 && spectrum[i] >= spectrum[i - 1] && spectrum[i] > spectrum[i + 1]);
    const f1 = peaks.find(f => f >= 190 && f < 1050);
    const f2 = f1 && peaks.find(f => f >= Math.max(f1 + 230, 720) && f < 2950);
    if (!f2) continue;
    features.round = (1 - ramp(f2, 1230, 1780)) * (1 - 0.66 * ramp(f1, 580, 850));
    features.spread = ramp(f2, 1580, 2230) * (1 - 0.55 * ramp(f1, 500, 820));
    features.jaw = 0.15 + 0.42 * ramp(f1, 260, 790) + 0.10 * features.round;
  }
  const voiced = frames.map(f => f.rms).filter(v => v > 0.003).sort((a,b) => a-b);
  const reference = Math.max(0.025, voiced[Math.floor(voiced.length * 0.88)] || 0.1);
  const floor = Math.max(0.003, reference * 0.035);
  const poses = frames.map(f => {
    const gate = ramp(f.rms, floor, Math.max(0.012, reference * 0.22));
    const gain = gate * (0.5 + 0.5 * Math.sqrt(clamp01(f.rms / reference)));
    return {open: gain * f.jaw, round: gate * f.round, spread: gate * f.spread * 0.57};
  });
  return poses.map((p, i) => {
    if (!p.open) return silentPose;
    // Coarticulate neighboring voiced frames while keeping closures closed.
    const before = poses[i-1] || p, after = poses[i+1] || p;
    return mixPose(p, mixPose(before, after, 0.55), 0.42);
  });
}

self.onmessage = ({data}) => {
  self.postMessage(analyzeSpeech(data.pcm, data.sampleRate));
};

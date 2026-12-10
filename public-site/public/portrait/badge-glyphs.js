// The print grid runs from the crown to the chest. Four lighting samples
// per character retain the eyelid crease and the opening between the lips.
export const columns = 76;
export const rows = 64;
const cellWidth = 12;
const cellHeight = 17;
const ramp = ' .,:;!/+ivcsnoahXH#8@';
const tones = 12;

export function createBadgeGlyphs() {
  const canvas = document.createElement('canvas');
  canvas.width = columns * cellWidth;
  canvas.height = rows * cellHeight;
  const ink = canvas.getContext('2d');
  const sampler = document.createElement('canvas');
  sampler.width = columns * 2;
  sampler.height = rows * 2;
  const sample = sampler.getContext('2d', {willReadFrequently: true});
  const light = new Float32Array(columns * rows);
  const coverage = new Float32Array(light.length);
  const previous = new Int16Array(light.length).fill(-1);
  let previousDark;

  function atlas(dark) {
    const sheet = document.createElement('canvas');
    sheet.width = ramp.length * cellWidth;
    sheet.height = tones * cellHeight;
    const ctx = sheet.getContext('2d');
    ctx.font = 'bold 18px Menlo, Consolas, monospace';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillStyle = dark ? '#ccc' : '#383838';
    ctx.strokeStyle = ctx.fillStyle;
    ctx.lineJoin = 'round';
    for (let band = 0; band < tones; band++) {
      const tone = band / (tones - 1);
      ctx.globalAlpha = .24 + .76 * tone;
      const stroke = Math.max(0, (tone - .40) * 1.65);
      if (stroke > 0) ctx.lineWidth = stroke;
      for (let char = 1; char < ramp.length; char++) {
        const x = (char + .5) * cellWidth, y = (band + .5) * cellHeight;
        if (stroke > 0) ctx.strokeText(ramp[char], x, y, cellWidth);
        ctx.fillText(ramp[char], x, y, cellWidth);
      }
    }
    return sheet;
  }
  const sheets = [atlas(false), atlas(true)];

  function paint(source, dark) {
    sample.clearRect(0, 0, sampler.width, sampler.height);
    sample.drawImage(source, 0, 0, sampler.width, sampler.height);
    const pixels = sample.getImageData(0, 0, sampler.width, sampler.height).data;
    const stride = sampler.width * 4;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < columns; x++) {
        const cell = y * columns + x;
        const p = 2 * y * stride + 8 * x;
        let sum = 0, alpha = 0, darkest = 1;
        for (let dy = 0; dy < 2; dy++) {
          for (let dx = 0; dx < 2; dx++) {
            const i = p + dy * stride + dx * 4;
            const a = pixels[i + 3] / 255;
            const value = (.2126 * pixels[i] + .7152 * pixels[i + 1] + .0722 * pixels[i + 2]) / 255;
            alpha += a;
            sum += a * value;
            if (a > .5) darkest = Math.min(darkest, value);
          }
        }
        const mean = alpha ? sum / alpha : 1;
        light[cell] = mean + .36 * (Math.min(mean, darkest) - mean);
        coverage[cell] = alpha / 4;
      }
    }
    const sheet = sheets[Number(dark)];
    if (previousDark !== dark) previous.fill(-1);
    previousDark = dark;
    let changed = false;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < columns; x++) {
        const i = y * columns + x;
        const value = light[i];
        const neighbor = (light[y * columns + Math.max(0, x - 1)] + light[y * columns + Math.min(columns - 1, x + 1)] +
          light[Math.max(0, y - 1) * columns + x] + light[Math.min(rows - 1, y + 1) * columns + x]) / 4;
        // Recover thin features against surrounding skin before choosing a glyph.
        const surround = (light[y * columns + Math.max(0, x - 2)] + light[y * columns + Math.min(columns - 1, x + 2)] +
          light[Math.max(0, y - 2) * columns + x] + light[Math.min(rows - 1, y + 2) * columns + x]) / 4;
        const detail = value + .8 * (value - neighbor) + .55 * (value - surround);
        const strength = (dark ? .18 + .87 * detail : .08 + 1.03 * (1 - detail)) * coverage[i];
        const tone = Math.max(0, Math.min(1, strength));
        const glyph = Math.round(tone * (ramp.length - 1));
        const band = Math.round(tone * (tones - 1));
        const mark = glyph ? glyph + band * ramp.length : 0;
        if (mark === previous[i]) continue;
        changed = true;
        previous[i] = mark;
        ink.clearRect(x * cellWidth, y * cellHeight, cellWidth, cellHeight);
        if (glyph) ink.drawImage(sheet, glyph * cellWidth, band * cellHeight, cellWidth, cellHeight,
          x * cellWidth, y * cellHeight, cellWidth, cellHeight);
      }
    }
    return changed;
  }
  return {canvas, paint};
}

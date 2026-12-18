// Sample once on image load. The transparent ink can change theme without
// resampling the photo, and hovering only animates the two layers' opacity.
const glyphs = '.:-=+*xo%#8@';
const cellWidth = 12;
const cellHeight = 20;
const levels = 64;
let atlas;

function makeAtlas() {
  const strip = document.createElement('canvas');
  strip.width = cellWidth * levels;
  strip.height = cellHeight;
  const ctx = strip.getContext('2d');
  ctx.textAlign = 'center';
  ctx.fillStyle = '#121a22';
  for (let i = 0; i < levels; i++) {
    const ink = i / (levels - 1);
    ctx.font = (ink > .84 ? '760' : ink > .48 ? '610' : '510') + ' 19px "Geist Mono", monospace';
    ctx.globalAlpha = Math.min(1, .35 + ink * .77);
    ctx.fillText(glyphs[Math.round(ink * (glyphs.length - 1))], (i + .5) * cellWidth, 17);
  }
  return strip;
}

export function drawAsciiCover(image, canvas) {
  const columns = canvas.clientWidth < 380 ? 84 : 120;
  const rows = columns / 3;
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;

  // Crop in destination space. Responsive images report density-adjusted
  // intrinsic sizes, which may differ from the decoded bitmap dimensions.
  const ratio = image.naturalWidth / image.naturalHeight;
  canvas.width = columns * 2;
  canvas.height = rows * 2;
  const width = canvas.width * Math.max(1, ratio * 9 / 16);
  const height = canvas.height * Math.max(1, 16 / (9 * ratio));
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  const stride = canvas.width * 4;
  function shade(p) {
    return Math.max(0, 1 - (.25 * pixels[p] + .42 * pixels[p+1] + .33 * pixels[p+2]) / 246);
  }
  // Preserve fine outlines by mixing the darkest subpixel into each cell.
  const tones = new Float32Array(rows * columns);
  for (let i = 0; i < tones.length; i++) {
    const p = Math.floor(i / columns) * 2 * stride + (i % columns) * 8;
    const a = shade(p), b = shade(p + 4), c = shade(p + stride), d = shade(p + stride + 4);
    tones[i] = .15 * (a + b + c + d) + .4 * Math.max(a, b, c, d);
  }

  // Calibrate each cover independently, ignoring isolated black pixels.
  const blackPoint = Math.max(.42, tones.slice().sort()[Math.floor(tones.length * .98)]);
  for (let i = 0; i < tones.length; i++) tones[i] = Math.min(1, tones[i] / blackPoint);
  atlas ??= makeAtlas();
  canvas.width = columns * cellWidth;
  canvas.height = rows * cellHeight;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < columns; x++) {
      const i = y * columns + x;
      const tone = tones[i];
      if (tone < .018) continue;
      const surrounding = ((x ? tones[i-1] : tone) + (x < columns-1 ? tones[i+1] : tone)
        + (tones[i-columns] ?? tone) + (tones[i+columns] ?? tone)) / 4;
      const ink = Math.min(1, Math.max(0, .74 * Math.sqrt(tone) + .26 * (1 - Math.sqrt(1 - tone))
        + (tone - surrounding) * .9));
      const glyph = Math.round(ink * (levels - 1));
      ctx.drawImage(atlas, glyph * cellWidth, 0, cellWidth, cellHeight,
        x * cellWidth, y * cellHeight, cellWidth, cellHeight);
    }
  }
  return true;
}

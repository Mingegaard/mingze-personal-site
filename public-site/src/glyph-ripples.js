// The cached texture stays intact while the visible cells briefly change glyphs.
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789/+*#@=:';
const randomGlyph = () => alphabet[Math.floor(Math.random() * alphabet.length)];
const frameInterval = 1000 / 30;

export function createGlyphRipples(ink, backgroundInk, grayStyles, portraitBounds) {
  const background = backgroundInk.canvas;
  const activeLetters = new Set();
  let waves = [], dirty = null, frame = 0, lastDraw = -Infinity;

  function protectPortrait() {
    const bounds = portraitBounds();
    if (!bounds) return;
    ink.beginPath();
    ink.rect(0, 0, background.width, background.height);
    ink.rect(bounds.left, bounds.top, bounds.right - bounds.left, bounds.bottom - bounds.top);
    ink.clip('evenodd');
  }

  function restore() {
    if (!dirty) return;
    const {left, top, right, bottom} = dirty;
    const w = right - left, h = bottom - top;
    ink.clearRect(left, top, w, h);
    ink.drawImage(background, left, top, w, h, left, top, w, h);
    dirty = null;
    activeLetters.clear();
  }

  function draw(now) {
    frame = 0;
    if (now - lastDraw >= frameInterval - 1) {
      lastDraw = now;
      ink.save();
      ink.resetTransform();
      protectPortrait();
      restore();
      waves = waves.filter(wave => now < wave.end);
      for (const wave of waves) {
        const {dpr, peakGray} = wave;
        ink.setTransform(dpr, 0, 0, dpr, 0, 0);
        ink.font = backgroundInk.font;
        ink.textAlign = 'center';
        ink.textBaseline = 'middle';
        for (const mark of wave.marks) {
          const t = (now - mark.arrival) / mark.duration;
          if (t <= 0 || t >= 1) continue;
          const letter = mark.letter;
          const strength = mark.intensity * Math.sin(t * Math.PI) ** 2;
          const gray = Math.round(letter.gray + (peakGray - letter.gray) * strength);
          const {slotLeft: left, slotTop: top, slotRight: right, slotBottom: bottom} = letter;
          // Erase the source glyph even when two waves meet in the same cell.
          ink.clearRect(left / dpr, top / dpr, (right - left) / dpr, (bottom - top) / dpr);
          if (mark.glyph) {
            ink.fillStyle = grayStyles[gray];
            ink.fillText(t < .55 ? mark.glyph : mark.nextGlyph, letter.x, letter.y);
          }
          activeLetters.add(letter);
          if (!dirty) dirty = {left, top, right, bottom};
          else {
            dirty.left = Math.min(dirty.left, left);
            dirty.top = Math.min(dirty.top, top);
            dirty.right = Math.max(dirty.right, right);
            dirty.bottom = Math.max(dirty.bottom, bottom);
          }
        }
      }
      ink.restore();
    }
    if (waves.length) frame = requestAnimationFrame(draw);
  }

  function start(x, y, letters, dpr, baseGray) {
    const now = performance.now();
    const reach = Math.min(1500, Math.hypot(background.width, background.height) / dpr * .85);
    const travel = Math.min(1390, reach * 1.08);
    const marks = [];
    let end = now;
    for (const letter of letters) {
      const distance = Math.hypot(letter.x - x, letter.centerY - y) / reach;
      if (distance >= 1 || Math.random() > .78 - .32 * distance) continue;
      const arrival = now + travel * distance ** 1.18 + (Math.random() - .55) * 105;
      const duration = 195 + Math.random() * 220;
      const glyph = Math.random() < .14 ? '' : randomGlyph();
      marks.push({letter, arrival, duration, glyph, nextGlyph: Math.random() < .4 ? randomGlyph() : glyph,
        intensity: (.35 + .65 * Math.random()) * (1 - distance ** 2)});
      end = Math.max(end, arrival + duration);
    }
    if (!marks.length) return;
    if (waves.length === 3) waves.shift();
    waves.push({marks, end, dpr, peakGray: baseGray > 128 ? 22 : 242});
    if (!frame) frame = requestAnimationFrame(draw);
  }

  function clear() {
    cancelAnimationFrame(frame);
    frame = 0;
    waves = [];
    ink.save();
    ink.resetTransform();
    protectPortrait();
    restore();
    ink.restore();
  }

  return {start, clear, activeLetters};
}

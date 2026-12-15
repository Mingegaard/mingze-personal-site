// One value for the entire glyph. Keep a solid centre and feather the outer half-radius.
export function readingFade(dx, dy, radius) {
  const distanceSq = dx * dx + dy * dy;
  if (distanceSq <= radius * radius) return 1;
  if (distanceSq >= 2.25 * radius * radius) return 0;
  const t = 3 - 2 * Math.sqrt(distanceSq) / radius;
  return t * t * (3 - 2 * t);
}

// Blend only the background ink (including the badge shadow) into the page
// colour. Click ripples still draw their own glyphs over this cached base.
export function backgroundGray(baseGray, shadow, fade) {
  const light = baseGray > 128;
  const ink = baseGray + ((light ? 96 : 0) - baseGray) * shadow / 255;
  const paper = light ? 255 : 20; // #fff and #141414 in index.html
  return Math.round(ink + (paper - ink) * fade);
}

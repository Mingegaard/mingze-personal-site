// One mask sample per background character. This canvas is never composited
// into the page: its coverage controls only the color of existing letter ink.
export function createGlyphShadow() {
  const mask = document.createElement('canvas');
  const ctx = mask.getContext('2d', {willReadFrequently: true});
  let horizontal, coverage;

  return (pose, bounds, cols, rows) => {
    if (!ctx || !pose?.stage.isConnected || !cols || !rows) return null;
    const stage = pose.stage.getBoundingClientRect();
    if (!stage.width || !stage.height) return null;
    if (!coverage || mask.width !== cols || mask.height !== rows) {
      mask.width = cols;
      mask.height = rows;
      horizontal = new Uint8Array(cols * rows);
      coverage = new Uint8Array(cols * rows);
    }

    ctx.resetTransform();
    ctx.clearRect(0, 0, cols, rows);
    ctx.scale(cols / bounds.width, rows / bounds.height);
    ctx.translate(stage.left - bounds.left, stage.top - bounds.top);
    const offsetX = Math.min(76, pose.width * 0.18);
    const offsetY = Math.min(44, pose.width * 0.095);
    for (const polygon of pose.polygons) {
      if (polygon.length < 6) continue;
      ctx.beginPath();
      for (let i = 0; i < polygon.length; i += 2) {
        const y = polygon[i + 1];
        // Keep the cast ribbon close to its ceiling attachment.
        const offset = 0.25 + 0.75 * Math.min(1, Math.max(0, y / pose.width));
        const x = polygon[i] + offsetX * offset;
        if (i === 0) ctx.moveTo(x, y + offsetY * offset);
        else ctx.lineTo(x, y + offsetY * offset);
      }
      ctx.closePath();
      ctx.fill();
    }

    const rgba = ctx.getImageData(0, 0, cols, rows).data;
    // Separable binomial blur gives the silhouette a soft edge on the type grid.
    for (let y = 0; y < rows; y++) {
      const row = y * cols;
      for (let x = 0; x < cols; x++) {
        const a = (row + x) * 4 + 3;
        horizontal[row + x] = ((x >= 2 ? rgba[a - 8] : 0) +
          4 * (x >= 1 ? rgba[a - 4] : 0) + 6 * rgba[a] +
          4 * (x + 1 < cols ? rgba[a + 4] : 0) + (x + 2 < cols ? rgba[a + 8] : 0)) / 16;
      }
    }
    for (let i = 0; i < coverage.length; i++) {
      coverage[i] = ((horizontal[i - cols] ?? 0) + 2 * horizontal[i] + (horizontal[i + cols] ?? 0)) / 4;
    }
    return coverage;
  };
}

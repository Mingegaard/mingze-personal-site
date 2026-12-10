// Both the full-page compositor and the standalone portrait use these metrics.
export function createCharacterGrid(context, viewportWidth, dpr = 1) {
  const compact = viewportWidth < 700;
  // A browser zoom step can make a CSS pixel fractional in the backing store.
  const cellWidth = Math.max(1, Math.round((compact ? 5 : 6) * dpr)) / dpr;
  const cellHeight = Math.max(1, Math.round((compact ? 8 : 10) * dpr)) / dpr;
  const font = `700 ${(cellWidth / .602).toFixed(3)}px Menlo, Monaco, Consolas, monospace`;
  context.save();
  context.font = font;
  context.letterSpacing = '0px';
  const advance = context.measureText('0').width;
  context.restore();
  return {cellWidth, cellHeight, font, advance};
}

export function alignCharacterGrid(grid, left, top, width, height) {
  const {cellWidth, cellHeight} = grid;
  const x = Math.floor(left / cellWidth) * cellWidth;
  const y = Math.floor(top / cellHeight) * cellHeight;
  const offsetX = x - left;
  const offsetY = y - top;
  return {
    ...grid, x, y, left, top, width, height, offsetX, offsetY,
    cols: Math.ceil((width - offsetX) / cellWidth),
    rows: Math.ceil((height - offsetY) / cellHeight),
  };
}

export function useCharacterGrid(context, grid, dpr, x = 0, y = 0) {
  context.setTransform(dpr * grid.cellWidth / grid.advance, 0, 0, dpr, x * dpr, y * dpr);
  context.font = grid.font;
  context.letterSpacing = '0px';
  context.fontKerning = 'none';
  context.textAlign = 'left';
  context.textBaseline = 'middle';
}

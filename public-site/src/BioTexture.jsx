import {alignCharacterGrid, createCharacterGrid, useCharacterGrid} from '../public/portrait/character-grid.js';
import {watchBadgeProjection} from './badge/projection.js';
import {createGlyphShadow} from './badge/glyph-shadow.js';
import {createGlyphRipples} from './glyph-ripples.js';
import {readingFade, backgroundGray} from './glyph-reading.js';

import {fragments} from './bio-copy.js';

const textureFont = '500 11px "Geist Mono"';
const grayStyles = Array.from({length: 256}, (_, gray) => `rgb(${gray}, ${gray}, ${gray})`);

function inkBounds(x, y, metrics, dpr) {
  // Include the antialiased edge in the backing store.
  return {
    left: Math.floor((x - metrics.actualBoundingBoxLeft) * dpr) - 1,
    right: Math.ceil((x + metrics.actualBoundingBoxRight) * dpr) + 1,
    top: Math.floor((y - metrics.actualBoundingBoxAscent) * dpr) - 1,
    bottom: Math.ceil((y + metrics.actualBoundingBoxDescent) * dpr) + 1,
  };
}

function drawTexture(ink, width, height, dpr, baseGray) {
  const cols = Math.max(1, Math.round(width / 7.7));
  const rows = Math.max(1, Math.round(height / 14));
  const letterStep = width / cols;
  const lineHeight = height / rows;
  ink.setTransform(dpr, 0, 0, dpr, 0, 0);
  ink.font = `500 ${lineHeight * 47 / 64}px "Geist Mono", Menlo, monospace`;
  ink.textAlign = 'center';
  ink.textBaseline = 'middle';
  ink.fillStyle = grayStyles[baseGray];
  const glyphMetrics = new Map();
  const letters = [];
  for (let line = 0; line < rows; line++) {
    const y = (line + .58) * lineHeight;
    const centerY = (line + .5) * lineHeight;
    const slotTop = Math.round(line * lineHeight * dpr);
    const slotBottom = Math.round((line + 1) * lineHeight * dpr);
    let col = -((line * 19 + 7) % 48);
    let phrase = (line * 7 + Math.floor(line / 4)) % fragments.length;
    while (col < cols) {
      const text = fragments[phrase];
      for (const glyph of text) {
        const slot = col++;
        if (glyph === ' ' || slot < 0 || slot >= cols) continue;
        const x = (slot + .5) * letterStep;
        if (!glyphMetrics.has(glyph)) glyphMetrics.set(glyph, ink.measureText(glyph));
        const metrics = glyphMetrics.get(glyph);
        ink.fillText(glyph, x, y);
        // The source letter can be cleared without touching its neighbours.
        const slotLeft = Math.round(slot * letterStep * dpr);
        const slotRight = Math.round((slot + 1) * letterStep * dpr);
        const bounds = inkBounds(x, y, metrics, dpr);
        letters.push({
          ...bounds, x, y, centerY, glyph, slotLeft, slotRight, slotTop, slotBottom, lastPaint: 0,
          index: line * cols + slot, shadow: 0, fade: 0, gray: baseGray,
          left: Math.max(slotLeft, bounds.left),
          right: Math.min(slotRight, bounds.right),
        });
      }
      phrase = (phrase + 5) % fragments.length;
    }
  }
  return {letters, cols, rows};
}

export function attachSurface(canvas) {
  const ink = canvas.getContext('2d');
  const background = document.createElement('canvas');
  const backgroundInk = background.getContext('2d');
  if (!ink || !backgroundInk) return;
  const shell = document.getElementById('root');
  const forcedColors = matchMedia('(forced-colors: active)');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let width, height, dpr, baseGray, hideTexture, fontReady, grid;
  let glyphCells = [], slotCells = [], pageCols = 0, pageRows = 0, paintNumber = 0;
  const replacementMetrics = new Map();
  let painted = null;
  let owner = null;
  let previousPlacement = null;
  let pending = 0;
  const readingArea = new Set();
  let cursor = null, hoverFrame = 0;
  let texture = null, projection = null, shadowFrame = 0, paintedShadowStage = null;
  const shadowCoverage = createGlyphShadow();
  const ripples = createGlyphRipples(ink, backgroundInk, grayStyles, () => painted);
  let press = null;

  function tintExistingInk(draw) {
    backgroundInk.save();
    ink.save();
    backgroundInk.setTransform(1, 0, 0, 1, 0, 0);
    backgroundInk.globalCompositeOperation = ink.globalCompositeOperation = 'source-atop';
    draw();
    ink.restore();
    backgroundInk.restore();
  }

  function tintLetter(letter) {
    const gray = backgroundGray(baseGray, letter.shadow, letter.fade);
    if (gray === letter.gray) return;
    letter.gray = gray;
    const {left, top, right, bottom} = letter;
    backgroundInk.fillStyle = grayStyles[gray];
    backgroundInk.fillRect(left, top, right - left, bottom - top);
    if ((!painted || letter.lastPaint !== paintNumber) && !ripples.activeLetters.has(letter)) {
      ink.fillStyle = grayStyles[gray];
      ink.fillRect(left, top, right - left, bottom - top);
    }
  }

  function renderHover() {
    hoverFrame = 0;
    const radius = Math.min(150, width * .22, height * .18);
    // Visit only the previous and current discs, never the path between them.
    if (cursor) {
      const {x, y} = cursor;
      const reach = radius * 1.5;
      const firstRow = Math.max(0, Math.floor((y - reach) / grid.cellHeight));
      const lastRow = Math.min(pageRows - 1, Math.floor((y + reach) / grid.cellHeight));
      const firstCol = Math.max(0, Math.floor((x - reach) / grid.cellWidth));
      const lastCol = Math.min(pageCols - 1, Math.floor((x + reach) / grid.cellWidth));
      for (let row = firstRow; row <= lastRow; row++) {
        for (let col = firstCol; col <= lastCol; col++) {
          const letters = slotCells[row * pageCols + col];
          if (letters) for (const letter of letters) readingArea.add(letter);
        }
      }
    }
    tintExistingInk(() => {
      for (const letter of readingArea) {
        const fade = cursor ? readingFade(letter.x - cursor.x, letter.centerY - cursor.y, radius) : 0;
        if (!fade) readingArea.delete(letter);
        if (letter.fade === fade) continue;
        letter.fade = fade;
        tintLetter(letter);
      }
    });
  }

  function renderShadow() {
    if (!texture || hideTexture) return;
    const mask = shadowCoverage(projection, canvas.getBoundingClientRect(), texture.cols, texture.rows);
    tintExistingInk(() => {
      for (const letter of texture.letters) {
        const amount = mask?.[letter.index] ?? 0;
        if (letter.shadow === amount) continue;
        letter.shadow = amount;
        tintLetter(letter);
      }
    });
    paintedShadowStage = projection?.stage ?? null;
  }

  function scheduleShadow() {
    if (!document.getElementById('site-intro') && !shadowFrame) shadowFrame = requestAnimationFrame(() => {
      shadowFrame = 0;
      renderShadow();
    });
  }

  function clearHover() {
    if (!cursor) return;
    cursor = null;
    cancelAnimationFrame(hoverFrame);
    renderHover();
  }

  function resetInteractions() {
    press = null;
    clearHover();
    ripples.clear();
  }

  function rippleTarget(event) {
    const target = event.target;
    return target instanceof Element && target.closest('#site-content') &&
      !target.closest('a, button, input, select, textarea, label, form, dialog, video, [role="button"], [role="slider"], [contenteditable]:not([contenteditable="false"]), .personal-badge, .personal-chat-compose-area');
  }

  function beginPress(event) {
    if (event.pointerType !== 'mouse') clearHover();
    press = null;
    if (!texture || shell.inert || hideTexture || reducedMotion.matches ||
        !event.isPrimary || event.button !== 0 || !rippleTarget(event)) return;
    press = {id: event.pointerId, x: event.clientX, y: event.clientY};
  }

  function endPress(event) {
    const origin = press;
    press = null;
    if (!origin || origin.id !== event.pointerId || !texture || !rippleTarget(event) ||
        Math.hypot(event.clientX - origin.x, event.clientY - origin.y) > 9 ||
        document.getSelection()?.type === 'Range') return;
    const bounds = canvas.getBoundingClientRect();
    ripples.start(origin.x - bounds.left, origin.y - bounds.top, texture.letters, dpr, baseGray);
  }

  function movePointer(event) {
    if (press?.id === event.pointerId && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 9) press = null;
    if (shell.inert || !texture || event.pointerType !== 'mouse' ||
        !(event.target instanceof Element && event.target.closest('#site-content'))) {
      clearHover();
      return;
    }
    // The background is fixed at the viewport origin, including during scroll.
    cursor = {x: event.clientX, y: event.clientY};
    if (!hoverFrame) hoverFrame = requestAnimationFrame(renderHover);
  }

  function notify() {
    window.dispatchEvent(new Event('mingze:character-grid'));
  }

  // Index actual background ink against the portrait's device-pixel cells.
  // One letter may cross several cells or extend past the portrait frame.
  function indexGlyphs(letters) {
    const cellWidth = Math.round(grid.cellWidth * dpr);
    const cellHeight = Math.round(grid.cellHeight * dpr);
    pageCols = Math.ceil(canvas.width / cellWidth);
    pageRows = Math.ceil(canvas.height / cellHeight);
    glyphCells = new Array(pageCols * pageRows);
    slotCells = new Array(pageCols * pageRows);
    for (const glyph of letters) {
      glyph.left = Math.max(0, glyph.left);
      glyph.top = Math.max(0, glyph.top);
      glyph.right = Math.min(canvas.width, glyph.right);
      glyph.bottom = Math.min(canvas.height, glyph.bottom);
      const {left, top, right, bottom} = glyph;
      if (right <= left || bottom <= top) continue;
      const centerCol = Math.floor(glyph.x * dpr / cellWidth);
      const centerRow = Math.floor(glyph.centerY * dpr / cellHeight);
      (slotCells[centerRow * pageCols + centerCol] ??= []).push(glyph);
      const firstCol = Math.floor(left / cellWidth), lastCol = Math.floor((right - 1) / cellWidth);
      const firstRow = Math.floor(top / cellHeight), lastRow = Math.floor((bottom - 1) / cellHeight);
      for (let row = firstRow; row <= lastRow; row++) {
        for (let col = firstCol; col <= lastCol; col++) {
          (glyphCells[row * pageCols + col] ??= []).push(glyph);
        }
      }
    }
  }

  function redraw() {
    const bounds = canvas.getBoundingClientRect();
    const nextDpr = Math.min(window.devicePixelRatio || 1, 3);
    const nextGray = document.body.hasAttribute('data-ds-dark-theme') ? 30 : 238;
    const nextHideTexture = forcedColors.matches;
    const nextFontReady = document.fonts.check(textureFont);
    if (!bounds.width || !bounds.height ||
      (width === bounds.width && height === bounds.height && dpr === nextDpr &&
       baseGray === nextGray && hideTexture === nextHideTexture && fontReady === nextFontReady)) return;
    resetInteractions();
    width = bounds.width;
    height = bounds.height;
    dpr = nextDpr;
    baseGray = nextGray;
    hideTexture = nextHideTexture;
    fontReady = nextFontReady;
    background.width = canvas.width = Math.round(width * dpr);
    background.height = canvas.height = Math.round(height * dpr);
    grid = createCharacterGrid(backgroundInk, width, dpr);
    replacementMetrics.clear();
    if (hideTexture) {
      texture = null;
      glyphCells = [];
      slotCells = [];
    } else {
      texture = drawTexture(backgroundInk, width, height, dpr, baseGray);
      indexGlyphs(texture.letters);
    }
    ink.drawImage(background, 0, 0);
    paintedShadowStage = null;
    painted = null;
    if (projection) scheduleShadow();
    notify();
  }

  function layout(frame) {
    if (!grid || !frame?.isConnected) return null;
    const target = frame.getBoundingClientRect();
    if (!target.width || !target.height) return null;
    const bounds = canvas.getBoundingClientRect();
    return alignCharacterGrid(grid, target.left - bounds.left, target.top - bounds.top, target.width, target.height);
  }

  // Whole cleared or substituted letters may extend beyond the iframe.
  function restore() {
    if (!painted) return;
    const left = Math.max(0, painted.left), top = Math.max(0, painted.top);
    const w = Math.min(canvas.width, painted.right) - left;
    const h = Math.min(canvas.height, painted.bottom) - top;
    ink.clearRect(left, top, w, h);
    ink.drawImage(background, left, top, w, h, left, top, w, h);
    painted = null;
  }

  function includeInRestore({left, top, right, bottom}) {
    painted.left = Math.min(painted.left, left);
    painted.top = Math.min(painted.top, top);
    painted.right = Math.max(painted.right, right);
    painted.bottom = Math.max(painted.bottom, bottom);
  }

  function eraseCoveredLetters(placement, marks, colOffset, rowOffset) {
    if (!marks || !glyphCells.length) return;
    const firstCol = Math.max(0, -colOffset), endCol = Math.min(placement.cols, pageCols - colOffset);
    const firstRow = Math.max(0, -rowOffset), endRow = Math.min(placement.rows, pageRows - rowOffset);
    for (let row = firstRow; row < endRow; row++) {
      const markStart = row * placement.cols;
      const pageStart = (row + rowOffset) * pageCols + colOffset;
      for (let col = firstCol; col < endCol; col++) {
        if (!marks[markStart + col]) continue;
        const glyphs = glyphCells[pageStart + col];
        if (!glyphs) continue;
        for (const glyph of glyphs) {
          if (glyph.lastPaint === paintNumber) continue;
          glyph.lastPaint = paintNumber;
          const {left, top, right, bottom} = glyph;
          ink.clearRect(left, top, right - left, bottom - top);
          includeInRestore(glyph);
        }
      }
    }
  }

  function substituteLetters(placement, marks, substitutions, colOffset, rowOffset) {
    if (!substitutions?.size || !slotCells.length) return;
    const {cols, rows} = placement;
    const cellW = Math.round(placement.cellWidth * dpr), cellH = Math.round(placement.cellHeight * dpr);

    // A taller or wider substitution must also fit beside the portrait in full.
    function touchesPortrait(bounds) {
      if (!marks) return false;
      const firstCol = Math.max(0, Math.floor(bounds.left / cellW) - colOffset);
      const endCol = Math.min(cols, Math.ceil(bounds.right / cellW) - colOffset);
      const firstRow = Math.max(0, Math.floor(bounds.top / cellH) - rowOffset);
      const endRow = Math.min(rows, Math.ceil(bounds.bottom / cellH) - rowOffset);
      for (let row = firstRow; row < endRow; row++) {
        for (let col = firstCol; col < endCol; col++) {
          if (marks[row * cols + col]) return true;
        }
      }
      return false;
    }

    ink.save();
    ink.setTransform(dpr, 0, 0, dpr, 0, 0);
    ink.font = backgroundInk.font;
    ink.textAlign = backgroundInk.textAlign;
    ink.textBaseline = backgroundInk.textBaseline;
    for (const [index, {glyph, sourceGray, strength}] of substitutions) {
      if (!(strength > 0) || marks?.[index] || index < 0 || index >= rows * cols) continue;
      const col = index % cols + colOffset, row = Math.floor(index / cols) + rowOffset;
      if (col < 0 || col >= pageCols || row < 0 || row >= pageRows) continue;
      const letters = slotCells[row * pageCols + col];
      if (!letters) continue;
      const gray = Math.round(baseGray + (sourceGray - baseGray) * Math.min(1, strength));
      ink.fillStyle = grayStyles[gray];
      for (const letter of letters) {
        if (letter.lastPaint === paintNumber) continue;
        const visibleGlyph = glyph ?? letter.glyph;
        const changed = visibleGlyph !== letter.glyph;
        if (!changed && gray === baseGray) continue;
        const {slotLeft, slotRight, slotTop, slotBottom} = letter;
        if (changed) {
          if (!replacementMetrics.has(visibleGlyph)) replacementMetrics.set(visibleGlyph, backgroundInk.measureText(visibleGlyph));
          const bounds = inkBounds(letter.x, letter.y, replacementMetrics.get(visibleGlyph), dpr);
          bounds.left = Math.max(bounds.left, slotLeft);
          bounds.right = Math.min(bounds.right, slotRight);
          bounds.top = Math.max(bounds.top, slotTop);
          bounds.bottom = Math.min(bounds.bottom, slotBottom);
          if (touchesPortrait(bounds)) continue;
          includeInRestore(bounds);
        }
        const {left, top, right, bottom} = letter;
        ink.clearRect(left / dpr, top / dpr, (right - left) / dpr, (bottom - top) / dpr);
        includeInRestore(letter);
        ink.save();
        ink.beginPath();
        ink.rect(slotLeft / dpr, slotTop / dpr, (slotRight-slotLeft) / dpr, (slotBottom-slotTop) / dpr);
        ink.clip();
        ink.fillText(visibleGlyph, letter.x, letter.y);
        ink.restore();
        letter.lastPaint = paintNumber;
      }
    }
    ink.restore();
  }

  function paint(frame, placement, draw, marks, substitutions) {
    if (!placement || !frame.isConnected) {
      remove(frame);
      return;
    }
    restore();
    owner = frame;
    previousPlacement = placement;
    // A partially intersected boundary cell still belongs to just one glyph.
    const left = placement.x, top = placement.y;
    const w = placement.cols * placement.cellWidth, h = placement.rows * placement.cellHeight;
    const x = Math.max(0, Math.floor(left * dpr));
    const y = Math.max(0, Math.floor(top * dpr));
    const right = Math.min(canvas.width, Math.ceil((left + w) * dpr));
    const bottom = Math.min(canvas.height, Math.ceil((top + h) * dpr));
    if (right <= x || bottom <= y) return;
    painted = {left: x, top: y, right, bottom};
    paintNumber++;
    const colOffset = Math.round(placement.x / placement.cellWidth);
    const rowOffset = Math.round(placement.y / placement.cellHeight);
    eraseCoveredLetters(placement, marks, colOffset, rowOffset);
    substituteLetters(placement, marks, substitutions, colOffset, rowOffset);
    ink.save();
    try {
      ink.beginPath();
      ink.rect(left * dpr, top * dpr, w * dpr, h * dpr);
      ink.clip();
      useCharacterGrid(ink, placement, dpr, placement.x, placement.y);
      draw(ink);
    } finally {
      ink.restore();
    }
  }

  function remove(frame) {
    if (owner !== frame) return;
    restore();
    previousPlacement = null;
    owner = null;
  }

  function checkPlacement() {
    pending = 0;
    if (owner) {
      const next = layout(owner);
      const last = previousPlacement;
      if (!owner.isConnected) remove(owner);
      else if (next?.left !== last?.left || next?.top !== last?.top || next?.width !== last?.width || next?.height !== last?.height) {
        restore();
        previousPlacement = next;
        notify();
      }
    }
  }

  function scheduleCheck() {
    if (!pending) pending = requestAnimationFrame(checkPlacement);
  }

  canvas.portraitSurface = {layout, paint, remove, hasBadgeShadow: stage => hideTexture || paintedShadowStage === stage};
  const sizeObserver = new ResizeObserver(redraw);
  sizeObserver.observe(canvas);
  const themeObserver = new MutationObserver(redraw);
  themeObserver.observe(document.body, {attributes: true, attributeFilter: ['data-ds-dark-theme']});
  const contentObserver = new MutationObserver(() => {
    if (owner && !owner.isConnected) remove(owner);
    else scheduleCheck();
  });
  contentObserver.observe(shell, {childList: true, subtree: true, attributes: true, attributeFilter: ['data-phase']});
  const events = new AbortController();
  const options = {signal: events.signal};
  forcedColors.addEventListener('change', redraw, options);
  reducedMotion.addEventListener('change', resetInteractions, options);
  const pointerOptions = {...options, passive: true, capture: true};
  window.addEventListener('pointerdown', beginPress, pointerOptions);
  window.addEventListener('pointerup', endPress, pointerOptions);
  window.addEventListener('pointercancel', () => { press = null; clearHover(); }, pointerOptions);
  window.addEventListener('pointermove', movePointer, pointerOptions);
  window.addEventListener('pointerout', event => {
    if (!event.relatedTarget) clearHover();
  }, options);
  window.addEventListener('blur', resetInteractions, options);
  document.addEventListener('visibilitychange', resetInteractions, options);
  window.addEventListener('resize', redraw, options);
  window.addEventListener('mingze:site-enter', scheduleShadow, options);
  window.addEventListener('scroll', scheduleCheck, {...options, capture: true});
  window.addEventListener('scroll', scheduleShadow, {...options, capture: true, passive: true});
  const stopProjection = watchBadgeProjection(pose => {
    projection = pose;
    if (!document.getElementById('site-intro')) {
      // The card renderer has just drawn this pose. Tint its letters before
      // the same browser paint, even on the first visible frame of the fall.
      cancelAnimationFrame(shadowFrame);
      shadowFrame = 0;
      renderShadow();
    }
  });
  redraw();
  document.fonts.load(textureFont).then(() => {
    if (!events.signal.aborted) redraw();
  }, () => {});
  return () => {
    stopProjection();
    cancelAnimationFrame(shadowFrame);
    events.abort();
    sizeObserver.disconnect();
    themeObserver.disconnect();
    contentObserver.disconnect();
    resetInteractions();
    cancelAnimationFrame(pending);
    restore();
    delete canvas.portraitSurface;
  };
}

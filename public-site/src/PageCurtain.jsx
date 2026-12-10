import React, { useLayoutEffect, useRef } from 'react';

const glyphs = '0123456789ABCDEF#%+<>/|:=.*{}[]?';
const cellWidth = 10;
const lineHeight = 16;

// A reusable block of ink avoids drawing thousands of individual letters every frame.
function makeTypeBlock(scale, paper, text) {
  const ink = document.createElement('canvas');
  ink.width = 48 * cellWidth * scale;
  ink.height = 24 * lineHeight * scale;
  const ctx = ink.getContext('2d');
  ctx.scale(scale, scale);
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, ink.width / scale, ink.height / scale);
  ctx.font = '500 14px ui-monospace, Menlo, Consolas, monospace';
  for (let y = 0; y < 24; y++) {
    for (let x = 0; x < 48; x++) {
      ctx.globalAlpha = .18 + .60 * Math.random();
      ctx.fillStyle = text;
      ctx.fillText(glyphs[Math.floor(Math.random() * glyphs.length)], x * cellWidth, y * lineHeight + 12);
    }
  }
  return ink;
}

// Sample a continuous field once per layout. Local minima form separate islands;
// finer noise gives their shared edge a broken, one-character silhouette.
function makeField(cols, rows) {
  const pitches = [Math.max(10, Math.min(cols, rows * lineHeight / cellWidth) / 2.4), 7, 1];
  const field = new Float32Array(cols * rows);
  const weights = [.77, .18, .05];
  for (const [octave, pitch] of pitches.entries()) {
    const stride = Math.ceil(cols / pitch) + 2;
    const yStep = lineHeight / (pitch * cellWidth);
    const lattice = Float32Array.from({length: stride * (Math.ceil(rows * yStep) + 2)}, () => Math.random());
    for (let row = 0; row < rows; row++) {
      const y = row * yStep, iy = Math.floor(y), dy = y - iy;
      const v = dy * dy * (3 - 2 * dy);
      for (let col = 0; col < cols; col++) {
        const x = col / pitch, ix = Math.floor(x), dx = x - ix;
        const u = dx * dx * (3 - 2 * dx);
        const i = iy * stride + ix;
        const top = lattice[i] + (lattice[i + 1] - lattice[i]) * u;
        const bottom = lattice[i + stride] + (lattice[i + stride + 1] - lattice[i + stride]) * u;
        field[row * cols + col] += (top + (bottom - top) * v) * weights[octave];
      }
    }
  }
  let min = Infinity, max = -Infinity;
  for (const value of field) { min = Math.min(min, value); max = Math.max(max, value); }
  for (let i = 0; i < field.length; i++) field[i] = (field[i] - min) / (max - min || 1);
  return field;
}

export function PageCurtain({ destination, shown, onSwitch }) {
  const surface = useRef(null);
  const route = useRef({ destination, shown });
  const start = useRef(null);

  useLayoutEffect(() => {
    const canvas = surface.current;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0, coverage = 0, previous = 0, holdUntil = 0;
    let pattern, scale, field, cols, rows, palette;

    function settle() {
      cancelAnimationFrame(frame);
      frame = coverage = previous = holdUntil = 0;
      canvas.hidden = true;
      if (route.current.shown !== route.current.destination) switchPage();
    }
    function switchPage() {
      route.current.shown = route.current.destination;
      onSwitch(route.current.shown);
    }
    function paint(ctx) {
      const width = canvas.clientWidth, height = canvas.clientHeight;
      if (canvas.width !== width * scale || canvas.height !== height * scale) {
        canvas.width = width * scale;
        canvas.height = height * scale;
      }
      const nextCols = Math.ceil(width / cellWidth), nextRows = Math.ceil(height / lineHeight);
      if (!field || cols !== nextCols || rows !== nextRows) {
        cols = nextCols;
        rows = nextRows;
        field = makeField(cols, rows);
      }
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = pattern;
      for (let row = 0; row < rows; row++) {
        // Draw contiguous runs using the same ink coordinates. Letters stay on their grid.
        let startCol = -1;
        for (let col = 0; col <= cols; col++) {
          if (col < cols && field[row * cols + col] <= coverage) {
            if (startCol < 0) startCol = col;
          } else if (startCol >= 0) {
            ctx.fillRect(startCol * cellWidth, row * lineHeight, (col - startCol) * cellWidth, lineHeight);
            startCol = -1;
          }
        }
      }
    }
    function draw(now) {
      const delta = Math.max(0.1, Math.min(60, now - previous));
      previous = now;
      if (route.current.shown !== route.current.destination) {
        coverage = Math.min(1, coverage + delta / 560);
        if (coverage === 1) {
          switchPage();
          holdUntil = now + 75;
        }
      } else if (now >= holdUntil) {
        coverage = Math.max(0, coverage - delta / 520);
      }
      if (!coverage) { settle(); return; }
      paint(canvas.getContext('2d'));
      frame = requestAnimationFrame(draw);
    }
    function begin() {
      if (reduced.matches || document.hidden) { settle(); return; }
      if (frame || route.current.shown === route.current.destination) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) { settle(); return; }
      const density = Math.min(2, Math.ceil(window.devicePixelRatio || 1));
      const style = getComputedStyle(canvas);
      const paper = style.getPropertyValue('--ocean-paper').trim();
      const text = style.getPropertyValue('--dsw-alias-label-secondary').trim();
      const colors = paper + text;
      if (scale !== density || palette !== colors) {
        palette = colors;
        scale = density;
        const ink = makeTypeBlock(scale, paper, text);
        pattern = ctx.createPattern(ink, 'repeat');
        pattern.setTransform(new DOMMatrix().scale(1 / scale));
      }
      field = null;
      canvas.hidden = false;
      previous = performance.now();
      frame = requestAnimationFrame(draw);
    }
    function skipIfNeeded() { if (document.hidden || reduced.matches) settle(); }
    start.current = begin;
    reduced.addEventListener('change', skipIfNeeded);
    document.addEventListener('visibilitychange', skipIfNeeded);
    return () => {
      cancelAnimationFrame(frame);
      reduced.removeEventListener('change', skipIfNeeded);
      document.removeEventListener('visibilitychange', skipIfNeeded);
      start.current = null;
    };
  }, [onSwitch]);

  useLayoutEffect(() => {
    route.current = { destination, shown };
    start.current?.();
  }, [destination, shown]);

  return <canvas ref={surface} className="site-page-curtain" hidden aria-hidden="true"/>;
}

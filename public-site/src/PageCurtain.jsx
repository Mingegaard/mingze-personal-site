import React, { useLayoutEffect, useRef } from 'react';

const glyphs = '0123456789ABCDEF#%+<>/|:=.*{}[]?';
const cellWidth = 10;
const lineHeight = 16;

// A reusable block of ink avoids drawing thousands of individual letters every frame.
function makeTypeBlock(scale) {
  const ink = document.createElement('canvas');
  ink.width = 48 * cellWidth * scale;
  ink.height = 24 * lineHeight * scale;
  const ctx = ink.getContext('2d');
  ctx.scale(scale, scale);
  ctx.fillStyle = '#121212';
  ctx.fillRect(0, 0, ink.width / scale, ink.height / scale);
  ctx.font = '500 14px ui-monospace, Menlo, Consolas, monospace';
  for (let y = 0; y < 24; y++) {
    for (let x = 0; x < 48; x++) {
      const gray = Math.round(54 + 160 * Math.random());
      ctx.fillStyle = `rgb(${gray} ${gray} ${gray})`;
      ctx.fillText(glyphs[Math.floor(Math.random() * glyphs.length)], x * cellWidth, y * lineHeight + 12);
    }
  }
  return ink;
}

export function PageCurtain({ destination, shown, onSwitch }) {
  const surface = useRef(null);
  const route = useRef({ destination, shown });
  const start = useRef(null);

  useLayoutEffect(() => {
    const canvas = surface.current;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0, coverage = 0, previous = 0, holdUntil = 0;
    let ink, pattern, scale;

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
    function paint(ctx, time) {
      const width = canvas.clientWidth, height = canvas.clientHeight;
      if (canvas.width !== width * scale || canvas.height !== height * scale) {
        canvas.width = width * scale;
        canvas.height = height * scale;
      }
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = pattern;
      const columns = Math.ceil(width / cellWidth);
      const tick = Math.floor(time / 82);
      for (let row = 0; row * lineHeight < height; row++) {
        // Quantize the broken edge to whole characters and stagger neighboring lines.
        const stagger = (Math.sin(row * 7.31) + Math.sin(row * .43) + 2) * .07;
        const count = Math.ceil(columns * Math.max(0, Math.min(1, coverage * 1.28 - stagger)));
        const offset = ((row * 13 + tick * (1 + row % 3)) % 48) * cellWidth;
        ctx.save();
        ctx.translate(-offset, 0);
        ctx.fillRect(offset, row * lineHeight, count * cellWidth, lineHeight);
        ctx.restore();
      }
    }
    function draw(now) {
      const delta = Math.max(0.1, Math.min(60, now - previous));
      previous = now;
      if (route.current.shown !== route.current.destination) {
        coverage = Math.min(1, coverage + delta / 220);
        if (coverage === 1) {
          switchPage();
          holdUntil = now + 80;
        }
      } else if (now >= holdUntil) {
        coverage = Math.max(0, coverage - delta / 270);
      }
      if (!coverage) { settle(); return; }
      paint(canvas.getContext('2d'), now);
      frame = requestAnimationFrame(draw);
    }
    function begin() {
      if (reduced.matches || document.hidden) { settle(); return; }
      if (frame || route.current.shown === route.current.destination) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) { settle(); return; }
      const density = Math.min(2, Math.ceil(window.devicePixelRatio || 1));
      if (scale !== density) {
        scale = density;
        ink = makeTypeBlock(scale);
        pattern = ctx.createPattern(ink, 'repeat');
        pattern.setTransform(new DOMMatrix().scale(1 / scale));
      }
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

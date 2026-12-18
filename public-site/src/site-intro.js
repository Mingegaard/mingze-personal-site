import {attachSurface} from './BioTexture.jsx';
import './type.css';
import './bio-texture.css';

const intro = document.getElementById('site-intro');
const root = document.getElementById('root');
const field = document.querySelector('.site-bio-texture');
const action = intro.querySelector('button');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const started = performance.now();
let rows, fill, finishing = false, fontSettled = false;

function mask(filled) {
  return 'inset(0 0 ' + (100 * (rows - filled) / rows) + '% 0)';
}

function draw() {
  if (finishing) return;
  rows = Math.max(1, Math.round(field.clientHeight / 14));
  fill?.cancel();
  if (reduced.matches) return;
  const middle = Math.floor(rows * .66);
  const end = Math.floor(rows * .92);
  fill = field.animate([
    {clipPath: mask(0), offset: 0, easing: 'steps(' + Math.max(1, middle) + ', end)'},
    {clipPath: mask(middle), offset: .18, easing: 'steps(' + Math.max(1, end - middle) + ', end)'},
    {clipPath: mask(end), offset: 1}
  ], {duration: 7000, fill: 'both'});
  fill.currentTime = performance.now() - started;
}

function reveal() {
  // Position the live card above the viewport before unlocking the first visible frame.
  intro.remove();
  window.dispatchEvent(new Event('mingze:site-enter'));
  if (!reduced.matches) {
    const easing = 'cubic-bezier(.2,.75,.22,1)';
    const sidebarDuration = 560;
    const slide = (selector, from, duration) => {
      root.querySelector(selector)?.animate([{translate: from}, {translate: '0 0'}],
        {duration, easing});
    };
    slide('.site-sidebar', '-100% 0', sidebarDuration);
    // The frame spans the content column. Its left edge travels one rail width
    // while its right edge stays at the viewport edge.
    root.querySelector('.site-pane-frame')?.animate([{left: 'calc(100% - 100vw)'}, {left: '0px'}],
      {duration: sidebarDuration, easing});
    slide('.personal-chat-compose-area', '0 calc(100% + 36px)', 620);
    const secondary = root.querySelectorAll('.chat-badge-toggle, .personal-chat-scroll, .site-content > :not(.chat-desk)');
    for (const el of secondary) el.animate([{opacity: 0}, {opacity: 1}], {duration: 400});
  }
  root.inert = false;
  document.documentElement.dataset.ready = 'true';
  fill?.cancel();
}

async function finishIfReady() {
  if (finishing || !fontSettled || !intro.hasAttribute('data-ready')) return;
  finishing = true;
  observer.disconnect();
  window.removeEventListener('resize', draw);
  reduced.removeEventListener('change', draw);
  clearTimeout(stall);
  if (!reduced.matches) {
    const current = getComputedStyle(field).clipPath;
    const bottom = parseFloat(current.split(' ')[2]) || 0;
    const remaining = Math.max(1, Math.round(bottom * rows / 100));
    fill?.cancel();
    fill = field.animate([{clipPath: current}, {clipPath: mask(rows)}], {
      duration: Math.min(480, Math.max(140, remaining * 12)),
      easing: 'steps(' + remaining + ', end)', fill: 'forwards'
    });
    await fill.finished;
  }
  const ink = getComputedStyle(field).filter;
  field.removeAttribute('data-intro-ink');
  if (!reduced.matches) {
    await field.animate([{filter: ink}, {filter: 'brightness(1)'}], {
      duration: 380, easing: 'ease-in-out'
    }).finished;
  }
  reveal();
}

try {
  if (localStorage.getItem('personal-ocean.site.locale') === 'zh') {
    intro.setAttribute('aria-label', '正在加载网站');
    action.textContent = '重新加载';
  }
} catch {}
const observer = new MutationObserver(finishIfReady);
observer.observe(intro, {attributes: true, attributeFilter: ['data-ready']});
action.onclick = () => location.reload();
const stall = setTimeout(() => { action.hidden = false; }, 15000);
window.addEventListener('resize', draw);
reduced.addEventListener('change', draw);

import('./main.jsx').catch(() => { action.hidden = false; });
draw();
attachSurface(field);
// The texture redraws when the font arrives. A stalled font should not
// keep a fully functional conversation behind the loading screen.
function settleFont() {
  clearTimeout(fontTimeout);
  fontSettled = true;
  finishIfReady();
}
const fontTimeout = setTimeout(settleFont, 3000);
document.fonts.load('500 11px "Geist Mono"').then(settleFont, settleFont);

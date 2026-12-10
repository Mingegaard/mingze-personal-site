import qrUrl from './website-qr.png';

export const faceWidth = 768;
export const faceHeight = 1080;
const mono = '"Geist Mono", Menlo, Consolas, monospace';
const sans = '"Helvetica Neue", Arial, sans-serif';
const han = '"PingFang SC", "Noto Sans CJK SC", "Microsoft YaHei", sans-serif';
const imageCache = new Map();
const resolvedDark = () => document.body.hasAttribute('data-ds-dark-theme');
const badgeBlue = '#146bc3';
export const fabric = {
  strap: badgeBlue, weave: '#327eca', stitch: '#79abdd', lettering: '#ffffff'
};
const lightPrint = {
  reverse: '#4c4c4c', reverseInk: '#f2f2f2'
};
const darkPrint = {
  reverse: '#25282c', reverseInk: '#e0e3e6'
};

function imageAt(url) {
  if (!imageCache.has(url)) {
    const image = new Image();
    image.decoding = 'async';
    imageCache.set(url, new Promise(resolve => {
      image.onload = () => resolve(image);
      image.onerror = () => {
        imageCache.delete(url);
        resolve(null);
      };
      image.src = url;
    }));
  }
  return imageCache.get(url);
}

export function loadPrintImages() {
  return Promise.all([imageAt(`${import.meta.env.BASE_URL}portrait/badge-ascii.webp`), imageAt(qrUrl), imageAt(`${import.meta.env.BASE_URL}portrait/badge-ascii-dark.webp`)]);
}

function label(ctx, text, font, x, y, align = 'left') {
  ctx.font = font;
  ctx.textAlign = align;
  ctx.fillText(text, x, y);
}

export function paintBadgePortrait(front, portrait, dark) {
  const ctx = front.getContext('2d');
  ctx.fillStyle = dark ? '#202327' : '#fff';
  ctx.fillRect(0, 0, faceWidth, faceHeight);
  if (portrait?.width && portrait.height) {
    const height = faceWidth * portrait.height / portrait.width;
    ctx.drawImage(portrait, 0, faceHeight - height, faceWidth, height);
  }
  ctx.save();
  ctx.fillStyle = badgeBlue;
  ctx.font = `700 146px ${sans}`;
  ctx.letterSpacing = '-6px';
  ctx.fillText('GAO', 31, 933);
  ctx.fillText('MINGZE', 31, 1045);
  ctx.restore();
}

export function paintBadge(front, back, portrait, qr, dark = resolvedDark()) {
  const b = back.getContext('2d');
  const palette = dark ? darkPrint : lightPrint;
  paintBadgePortrait(front, portrait, dark);

  b.fillStyle = palette.reverse;
  b.fillRect(0, 0, faceWidth, faceHeight);
  b.fillStyle = palette.reverseInk;
  label(b, 'Mingze Gao', `600 88px ${sans}`, 46, 235);
  label(b, '高铭泽', `500 36px ${han}`, 717, 231, 'right');
  b.fillRect(49, 271, 668, 3);
  if (qr) {
    // The source includes a four-module white quiet zone. Keep modules on
    // integer pixels on a white tile, including in the dark appearance.
    const side = 594;
    const left = Math.round((faceWidth - side) / 2);
    b.save();
    b.imageSmoothingEnabled = false;
    b.drawImage(qr, left, 309, side, side);
    b.restore();
  }
  b.fillStyle = palette.reverseInk;
  label(b, 'gaomingze.com', `500 45px ${mono}`, faceWidth / 2, 993, 'center');
}

export function paintStrap(canvas = document.createElement('canvas')) {
  canvas.width = 128;
  canvas.height = 288;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = fabric.strap;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = fabric.weave;
  for (let y = 0; y < canvas.height; y += 4) ctx.fillRect(0, y, canvas.width, 1);
  ctx.fillStyle = fabric.stitch;
  for (let y = 0; y < canvas.height; y += 12) {
    ctx.fillRect(2, y, 2, 6);
    ctx.fillRect(canvas.width - 4, y, 2, 6);
  }
  const wordmark = 'M.GAO';
  ctx.font = `900 128px ${sans}`;
  const {actualBoundingBoxLeft: left, actualBoundingBoxRight: right,
    actualBoundingBoxAscent: ascent, actualBoundingBoxDescent: descent} = ctx.measureText(wordmark);
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate(-Math.PI / 2);
  // Fit the actual ink, including the period and rounded overshoots, to the woven strip.
  ctx.scale((canvas.height - 20) / (left + right), (canvas.width - 10) / (ascent + descent));
  ctx.fillStyle = fabric.lettering;
  ctx.fillText(wordmark, (left - right) / 2, (ascent - descent) / 2);
  return canvas;
}

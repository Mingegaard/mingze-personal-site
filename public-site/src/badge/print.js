import qrUrl from './wechat-qr.webp';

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

export function loadPoster(dark) {
  return imageAt(`${import.meta.env.BASE_URL}portrait/badge-ascii${dark ? '-dark' : ''}.webp`);
}

let qrPrint;
export async function loadQr() {
  const qr = await imageAt(qrUrl);
  if (!qr || qrPrint) return qrPrint ?? null;

  // Render the WeChat code in black once for both the 3D and static badge.
  const canvas = document.createElement('canvas');
  canvas.width = qr.naturalWidth;
  canvas.height = qr.naturalHeight;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(qr, 0, 0);
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const {data} = pixels;
  for (let i = 0; i < data.length; i += 4) {
    // Retain a narrow antialiased edge between the orange ink and white paper.
    const light = (data[i] + data[i + 1] + data[i + 2]) / 3;
    data[i] = data[i + 1] = data[i + 2] = (light - 160) * 4;
  }
  ctx.putImageData(pixels, 0, 0);
  qrPrint = canvas;
  return qrPrint;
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

export function paintBadgeBack(back, qr, dark = resolvedDark()) {
  const b = back.getContext('2d');
  const inset = 44;
  const right = faceWidth - inset;
  b.save();
  b.fillStyle = dark ? '#123e70' : badgeBlue;
  b.fillRect(0, 0, faceWidth, faceHeight);

  // Leave the middle of the woven stripe clear for the lanyard clip.
  b.fillStyle = 'rgba(255,255,255,.45)';
  for (let i = 0; i < 18; i++) {
    const x = inset + i * 12;
    const y = 46 + (i % 2) * 12;
    b.fillRect(x, y, 12, 12);
    b.fillRect(faceWidth - x - 12, y, 12, 12);
  }
  b.fillStyle = '#fff';
  label(b, 'Mingze Gao', `400 82px "Geist Pixel Square", ${mono}`, inset - 4, 166);
  label(b, '高铭泽', `500 44px ${han}`, right, 164, 'right');

  // The supplied code includes four modules of clear space on all sides.
  const size = 730;
  const top = 218;
  b.fillRect(0, top, faceWidth, size);
  label(b, 'gaomingze.com', `500 34px ${mono}`, right, 1026, 'right');
  if (qr) {
    b.drawImage(qr, (faceWidth - size) / 2, top, size, size);
    b.translate(inset, 990);
    for (const x of [0, 48]) {
      for (const y of [0, 48]) {
        b.fillRect(x, y, x ? -18 : 18, y ? -6 : 6);
        b.fillRect(x, y, x ? -6 : 6, y ? -18 : 18);
      }
    }
    b.fillRect(9, 21, 30, 6);
    label(b, 'WeChat', `600 46px ${mono}`, 68, 40);
  }
  b.restore();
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

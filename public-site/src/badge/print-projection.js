import {clearBadgeProjection, publishBadgeProjection} from './projection.js';

// The card and ribbon use their own box sizes. The three metal outlines use the
// viewBox of swivel-hook.svg so the opening below the ribbon stays visible.
const card = [
  .046, 0, .954, 0, .987, .01, 1, .033, 1, .967, .987, .99, .954, 1,
  .046, 1, .013, .99, 0, .967, 0, .033, .013, .01,
];
const ribbon = [0, 0, 1, 0, 1, 1, 0, 1];
const hardware = [
  [3, 30, 12, 27, 13, 34, 10, 35, 15, 44, 30, 54, 54, 64, 78, 54, 93, 44,
    98, 35, 95, 34, 96, 27, 104, 29, 106, 36, 101, 47, 84, 59, 61, 70, 54, 72,
    47, 70, 24, 59, 7, 47, 2, 36],
  [48, 65, 60, 65, 59, 71, 62, 71, 62, 76, 73, 77, 73, 84, 35, 84, 35, 77, 46, 76,
    46, 71, 49, 71],
  [42, 82, 66, 82, 73, 130, 75, 145, 68, 149, 63, 132, 53, 125, 45, 128, 39, 138,
    34, 154, 35, 167, 43, 176, 54, 178, 64, 172, 69, 150, 75, 149, 76, 162, 71, 176,
    61, 184, 48, 185, 37, 181, 29, 171, 26, 156, 29, 133, 19, 134, 14, 130, 15, 123,
    21, 119, 33, 117],
].map(outline => outline.map((coordinate, i) => coordinate / (i % 2 ? 193 : 108)));

function mapOutlines(element, outlines, transform, stageBounds) {
  // Translation is already included in the screen-space center of the box.
  // Rotate offsets from that center to retain the tilted corners during a drop.
  const box = element.getBoundingClientRect();
  const style = getComputedStyle(element);
  const width = parseFloat(style.width), height = parseFloat(style.height);
  const centerX = box.left + box.width / 2 - stageBounds.left;
  const centerY = box.top + box.height / 2 - stageBounds.top;
  return outlines.map(outline => {
    const points = [];
    for (let i = 0; i < outline.length; i += 2) {
      const dx = (outline[i] - .5) * width;
      const dy = (outline[i + 1] - .5) * height;
      points.push(centerX + transform.a * dx + transform.c * dy,
        centerY + transform.b * dx + transform.d * dy);
    }
    return points;
  });
}

export function watchPrintProjection(stage, assembly) {
  const stock = assembly.querySelector('.personal-badge__stock');
  const strap = assembly.querySelector('.personal-badge__strap');
  const clip = assembly.querySelector('.personal-badge__clip');
  let frame = 0;

  function schedule() {
    if (!frame) frame = requestAnimationFrame(measure);
  }

  function measure() {
    frame = 0;
    if (stage.parentElement?.dataset.renderer !== 'print') return;
    const bounds = stage.getBoundingClientRect();
    if (!bounds.width || !bounds.height) {
      clearBadgeProjection(stage);
      return;
    }
    const transform = new DOMMatrixReadOnly(getComputedStyle(assembly).transform);
    const polygons = [
      ...mapOutlines(stock, [card], transform, bounds),
      ...mapOutlines(strap, [ribbon], transform, bounds),
      ...mapOutlines(clip, hardware, transform, bounds),
    ];
    publishBadgeProjection(stage, {polygons, width: parseFloat(getComputedStyle(stock).width)});
    if (assembly.getAnimations().some(animation => animation.playState === 'running')) schedule();
  }

  const observer = new ResizeObserver(schedule);
  for (const element of [stage, assembly, stock]) observer.observe(element);
  for (const event of ['animationstart', 'animationend', 'animationcancel']) assembly.addEventListener(event, schedule);
  schedule();
  return {
    measure: schedule,
    dispose() {
      cancelAnimationFrame(frame);
      observer.disconnect();
      for (const event of ['animationstart', 'animationend', 'animationcancel']) assembly.removeEventListener(event, schedule);
      clearBadgeProjection(stage);
    }
  };
}

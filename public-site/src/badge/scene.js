/*!
 * Badge geometry, ribbon and constrained rigid-body motion adapted from React Bits
 * Lanyard by David Haz (2026). See licenses/react-bits-lanyard.txt.
 */
import * as THREE from 'three';
import { createSimulation, configureSimulation, feedLooseRibbon, placeHanging, stepSimulation } from './dynamics.js';
import {
  layout, THICKNESS, BEVEL, BAND_COLUMNS, buildCardGeometry, buildBandGeometry, buildEnvironment,
  buildWeaveTexture, buildGrainTexture, makeCanvasTexture
} from './materials.js';
import { SAMPLES, createBandUpdater } from './band.js';
import { barHeight, createSnapHook, createStrapEnd, strapWidth } from './clasp.js';
import { fabric, paintStrap } from './print.js';
import { publishBadgeProjection, clearBadgeProjection } from './projection.js';

const physics = {
  gravity: 36, hold: 146, stiffness: 1440, spring: 42, bandDamping: 27,
  linearDrag: 1.05, angularDrag: 1.25, nodeDrag: 2, nodeAir: 0.2,
  air: 0.15, broadside: 0.5, spinAir: 0.03, twist: 30, twistDamping: 3,
  grip: 40, gripDamping: 6, breeze: 0
};
const landingPhysics = { ...physics, linearDrag: 5.5, angularDrag: 3.5, nodeDrag: 4.2 };
// Extension of the four ribbon segments under the resting card's weight.
const restingStretch = 0.057;
// A small turn about the hanging axis shows the cut edge while keeping the card upright.
const restingYaw = THREE.MathUtils.degToRad(-8);

// Wrapping both projected rims gives the hit target and the glyph shadow the
// same silhouette, including the narrow strip visible halfway through a flip.
function projectedCardHull(points) {
  const cross = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  const sorted = points.sort((a, b) => a.x - b.x || a.y - b.y);
  const lower = [], upper = [];
  for (let i = 0; i < sorted.length; i++) {
    const left = sorted[i], right = sorted[sorted.length - 1 - i];
    while (lower.length >= 2 && cross(lower.at(-2), lower.at(-1), left) <= 0) lower.pop();
    while (upper.length >= 2 && cross(upper.at(-2), upper.at(-1), right) <= 0) upper.pop();
    lower.push(left);
    upper.push(right);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper).flatMap(point => [point.x, point.y]);
}

export function mountBadge(container, frontPrint, backPrint, options) {
  const canvas = document.createElement('canvas');
  const rendererOptions = { antialias: true, alpha: true, powerPreference: 'low-power' };
  const context = canvas.getContext('webgl2', rendererOptions);
  if (!context) return null;
  const renderer = new THREE.WebGLRenderer({ ...rendererOptions, context, canvas });
  try {
    return createScene(renderer, container, frontPrint, backPrint, options);
  } catch (error) {
    renderer.dispose();
    renderer.forceContextLoss();
    throw error;
  }
}

function createScene(renderer, container, frontPrint, backPrint, { back, placement = 'home', onFlip, onUnavailable }) {
  const canvas = renderer.domElement;
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  canvas.setAttribute('aria-hidden', 'true');
  canvas.className = 'personal-badge__webgl';
  const hitArea = document.createElement('div');
  hitArea.className = 'personal-badge__hit';
  hitArea.setAttribute('aria-hidden', 'true');
  const framing = document.createElement('div');
  framing.className = 'personal-badge__framing';
  framing.setAttribute('aria-hidden', 'true');

  const scene = new THREE.Scene();
  const environment = buildEnvironment(renderer);
  scene.environment = environment.texture;
  const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 200);
  const keyLight = new THREE.DirectionalLight(0xffffff, 1.5);
  keyLight.position.set(-2.5, 4, 6);
  const fillLight = new THREE.DirectionalLight(0xffffff, 0.25);
  fillLight.position.set(3, -1, 4);
  scene.add(keyLight, fillLight);

  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const frontTexture = makeCanvasTexture(frontPrint, anisotropy);
  const backTexture = makeCanvasTexture(backPrint, anisotropy);
  const grain = buildGrainTexture();
  const weave = buildWeaveTexture();
  const strapPrint = paintStrap();
  const tileRatio = strapPrint.height / strapPrint.width;
  const strapTexture = makeCanvasTexture(strapPrint, anisotropy);
  strapTexture.wrapT = THREE.RepeatWrapping;
  weave.repeat.set(2, 2 * tileRatio);

  const finish = { normalMap: grain, normalScale: new THREE.Vector2(0.04, 0.04), roughness: 0.78, metalness: 0 };
  const frontMaterial = new THREE.MeshBasicMaterial({ map: frontTexture, toneMapped: false });
  const backMaterial = new THREE.MeshStandardMaterial({ ...finish, map: backTexture });
  const edgeMaterial = new THREE.MeshStandardMaterial({ color: document.body.hasAttribute('data-ds-dark-theme') ? 0x667079 : 0xffffff, vertexColors: true, roughness: 0.62, metalness: 0 });
  const metal = new THREE.MeshStandardMaterial({ color: 0x66686b, roughness: 0.25, metalness: 1 });
  const polished = new THREE.MeshStandardMaterial({ color: 0xc6c7c9, roughness: 0.21, metalness: 1 });
  const blackNickel = new THREE.MeshStandardMaterial({ color: 0x666768, roughness: 0.34, metalness: 0.74 });
  const cloth = new THREE.MeshPhysicalMaterial({
    map: strapTexture, normalMap: weave, normalScale: new THREE.Vector2(0.28, 0.28),
    roughness: 0.9, sheen: 0.17, sheenRoughness: 0.84, sheenColor: fabric.weave,
    side: THREE.DoubleSide
  });
  // Both faces of the tape are printed. Give the reverse its own reading direction.
  cloth.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>',
      THREE.ShaderChunk.map_fragment.replace('vMapUv', 'vec2(gl_FrontFacing ? vMapUv.x : 1.0 - vMapUv.x, vMapUv.y)'));
  };

  const card = new THREE.Group();
  const geometry = buildCardGeometry(layout);
  const body = new THREE.Mesh(geometry.body, edgeMaterial);
  const frontFace = new THREE.Mesh(geometry.face, frontMaterial);
  const backFace = new THREE.Mesh(geometry.face, backMaterial);
  frontFace.position.z = THICKNESS / 2 + BEVEL;
  backFace.rotation.y = Math.PI;
  backFace.position.z = -frontFace.position.z;
  const hook = createSnapHook(blackNickel, polished);
  hook.position.y = layout.hangY;
  card.add(body, frontFace, backFace, hook);
  const strapEnd = createStrapEnd(metal, polished, cloth, tileRatio);
  const ribbon = new THREE.Mesh(buildBandGeometry(SAMPLES), cloth);
  ribbon.frustumCulled = false;
  scene.add(card, strapEnd, ribbon);

  const sim = createSimulation();
  const updateBand = createBandUpdater(sim, camera, ribbon.geometry, strapEnd, strapWidth, tileRatio);
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const flipAxis = new THREE.Vector3();
  const worldUp = new THREE.Vector3(0, 1, 0);
  const hitMeshes = [body, frontFace, backFace];
  let facingBack = back;
  let pointerId = null;
  let press = null;
  let frame = 0;
  let inView = true;
  let alive = true;
  let lastTime = 0;
  let viewWidth = 0;
  let viewHeight = 0;
  let nominalCardWidth = 0;
  let framingHeight = 0;
  let anchorX = 0;
  let feeding = false;
  let waitingForDrop = placement === 'chat';
  let landingTime = 0;

  // Restrict pointer interception to the projected outline, including when the
  // card turns edge-on. The surrounding chat continues to receive its own events.
  const x = layout.width / 2;
  const y = layout.height / 2;
  const r = layout.radius;
  const rim = [
    [-x + r, y], [x - r, y], [x, y - r], [x, -y + r],
    [x - r, -y], [-x + r, -y], [-x, -y + r], [-x, y - r]
  ];
  const corners = [frontFace.position.z, backFace.position.z].flatMap(z =>
    rim.map(([u, v]) => new THREE.Vector3(u, v, z)));
  const screenCorners = corners.map(() => new THREE.Vector2());
  const tapeRows = Array.from({length: 13}, (_, i) => Math.round(i * (SAMPLES - 1) / 12));
  const tapeColumns = BAND_COLUMNS.length;
  const tapeEdges = [
    ...tapeRows.map(row => row * tapeColumns),
    ...tapeRows.slice().reverse().map(row => (row + 1) * tapeColumns - 1)
  ];
  const bandPositions = ribbon.geometry.getAttribute('position');
  const barOutline = [
    [-strapWidth * .58, barHeight], [strapWidth * .58, barHeight],
    [strapWidth * .48, barHeight * .45], [.023, 0], [-.023, 0], [-strapWidth * .48, barHeight * .45]
  ].map(([u, v]) => new THREE.Vector3(u, v, 0));
  const hookOutline = [
    [-.035, .01], [.035, .01], [.055, -.14], [.065, -.26],
    [.028, layout.slot.y - layout.hangY], [-.026, layout.slot.y - layout.hangY], [-.068, -.23], [-.09, -.13]
  ].map(([u, v]) => new THREE.Vector3(u, v, 0));
  const projected = new THREE.Vector3();
  function appendProjection(out, point, matrixWorld) {
    projected.copy(point).applyMatrix4(matrixWorld).project(camera);
    out.push((1 + projected.x) * viewWidth / 2, (1 - projected.y) * viewHeight / 2);
  }
  function projectOutline(points, matrixWorld) {
    const pixels = [];
    for (const point of points) appendProjection(pixels, point, matrixWorld);
    return pixels;
  }
  const tapePoint = new THREE.Vector3();
  function projectPose() {
    for (let i = 0; i < corners.length; i++) {
      projected.copy(corners[i]).applyMatrix4(card.matrixWorld).project(camera);
      screenCorners[i].set((1 + projected.x) * viewWidth / 2, (1 - projected.y) * viewHeight / 2);
    }
    const cardPixels = projectedCardHull(screenCorners);
    const polygon = [];
    for (let i = 0; i < cardPixels.length; i += 2) {
      polygon.push(`${(100 * cardPixels[i] / viewWidth).toFixed(3)}% ${(100 * cardPixels[i + 1] / viewHeight).toFixed(3)}%`);
    }
    hitArea.style.clipPath = `polygon(${polygon.join(',')})`;
    const tapePixels = [];
    for (const index of tapeEdges) {
      appendProjection(tapePixels, tapePoint.fromBufferAttribute(bandPositions, index), ribbon.matrixWorld);
    }
    publishBadgeProjection(container, {
      width: nominalCardWidth,
      polygons: [cardPixels, tapePixels, projectOutline(barOutline, strapEnd.matrixWorld), projectOutline(hookOutline, hook.matrixWorld)]
    });
  }

  function render() {
    card.position.copy(sim.body.position);
    card.quaternion.copy(sim.body.quaternion);
    updateBand();
    renderer.render(scene, camera);
    projectPose();
  }

  function tick(now) {
    frame = 0;
    if (!alive || !inView || document.hidden) return;
    const seconds = Math.min(1 / 15, Math.max(1 / 240, (now - lastTime) / 1000));
    lastTime = now;
    if (feeding) {
      feeding = feedLooseRibbon(sim, seconds, physics.gravity);
      if (!feeding) landingTime = 0.8;
    } else {
      stepSimulation(sim, seconds, landingTime > 0 ? landingPhysics : physics, now / 1000);
      landingTime = Math.max(0, landingTime - seconds);
    }
    if (!Number.isFinite(sim.body.position.lengthSq() + sim.body.quaternion.w)) reset();
    render();
    if (sim.calm < 0.6 || sim.grab) frame = requestAnimationFrame(tick);
  }

  function wake() {
    sim.calm = 0;
    if (waitingForDrop || !alive || frame || !inView || document.hidden) return;
    lastTime = performance.now();
    frame = requestAnimationFrame(tick);
  }

  function reset(dropFromAbove = false) {
    feeding = false;
    landingTime = 0;
    if (pointerId !== null && hitArea.hasPointerCapture(pointerId)) hitArea.releasePointerCapture(pointerId);
    hitArea.style.cursor = '';
    placeHanging(sim, layout);
    sim.grab = null;
    press = null;
    pointerId = null;
    sim.turn = restingYaw + (facingBack ? Math.PI : 0);
    sim.body.quaternion.setFromAxisAngle(worldUp, sim.turn);
    sim.body.previousQuaternion.copy(sim.body.quaternion);
    sim.twist = sim.turn;
    sim.twistRaw = sim.turn;
    if (dropFromAbove) {
      // Release just left of the anchor; the ribbon catches the sideways motion.
      sim.body.position.set(sim.anchor.x - layout.width * 0.125, sim.anchor.y + layout.height * 0.58, 0);
      sim.body.velocity.set(layout.width * 0.6, -1.2, 0);
      feeding = feedLooseRibbon(sim, 0, physics.gravity);
    }
  }

  function resize() {
    const width = Math.round(container.clientWidth);
    const height = Math.round(container.clientHeight);
    const bounds = framing.getBoundingClientRect();
    const portraitHeight = Math.min(height, Math.round(bounds.height));
    const attachmentX = Math.round(bounds.width);
    if (!width || !height || !portraitHeight ||
      (viewWidth === width && viewHeight === height && framingHeight === portraitHeight && anchorX === attachmentX)) return;
    const firstLayout = !viewWidth;
    viewWidth = width;
    viewHeight = height;
    framingHeight = portraitHeight;
    anchorX = attachmentX;
    const aspect = width / height;
    const scale = Math.max(layout.height / (0.66 * framingHeight), layout.width / (0.69 * width));
    nominalCardWidth = layout.width / scale;
    const worldHeight = height * scale;
    const distance = worldHeight / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    camera.aspect = aspect;
    camera.near = distance * 0.25;
    camera.far = distance * 2.5 + 8;
    camera.position.set(0, 0, distance);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.setSize(width, height, false);
    const oldAnchor = sim.anchor.clone();
    const anchorOverscan = 0.14;
    sim.anchor.set((anchorX - width / 2) * scale, worldHeight / 2 + anchorOverscan, 0);
    const frameHeightWorld = framingHeight * scale;
    const cardTop = placement === 'chat'
      ? Math.max(frameHeightWorld * 0.16, frameHeightWorld * 0.41 - layout.height / 2)
      : frameHeightWorld * 0.15;
    const swivelAboveCard = layout.hangY - layout.height / 2;
    const restLength = cardTop + anchorOverscan - swivelAboveCard - restingStretch;
    configureSimulation(sim, layout, Math.max(0.25, restLength));
    if (firstLayout) {
      // A hidden tab or container may receive drop() before its first layout.
      // Begin above the viewport even if the entrance is already released.
      reset(placement === 'chat');
      if (placement !== 'chat') sim.body.velocity.x = -0.8;
    } else {
      const shift = oldAnchor.sub(sim.anchor).negate();
      sim.nodes.forEach(node => node.add(shift));
      sim.previous.forEach(node => node.add(shift));
      sim.body.position.add(shift);
      sim.body.previous.add(shift);
      if (sim.grab) {
        sim.grab.target.add(shift);
        sim.grab.from.add(shift);
      }
    }
    render();
    wake();
  }

  function setRay(event) {
    const rect = canvas.getBoundingClientRect();
    pointer.set(2 * (event.clientX - rect.left) / rect.width - 1, 1 - 2 * (event.clientY - rect.top) / rect.height);
    raycaster.setFromCamera(pointer, camera);
  }

  function pick(event) {
    setRay(event);
    card.updateMatrixWorld();
    return raycaster.intersectObjects(hitMeshes, false)[0];
  }

  function flip() {
    facingBack = !facingBack;
    const direction = facingBack ? 1 : -1;
    sim.turn = restingYaw + (facingBack ? Math.PI : 0);
    flipAxis.copy(worldUp).applyQuaternion(sim.body.quaternion);
    sim.body.angular.addScaledVector(flipAxis, 9 * direction);
    onFlip(facingBack);
    wake();
  }

  function nudge(direction) {
    sim.body.velocity.x += 4 * direction;
    sim.body.angular.z -= 1.4 * direction;
    wake();
  }

  function pointerDown(event) {
    if (event.button !== 0 || !event.isPrimary || pointerId !== null) return;
    const hit = pick(event);
    if (!hit) return;
    feeding = false;
    landingTime = 0;
    pointerId = event.pointerId;
    press = { x: event.clientX, y: event.clientY };
    sim.grab = {
      local: hit.point.clone().sub(sim.body.position).applyQuaternion(sim.body.quaternion.clone().invert()),
      rotation: sim.body.quaternion.clone(), reach: hit.distance,
      from: hit.point.clone(), target: hit.point.clone()
    };
    hitArea.setPointerCapture(pointerId);
    hitArea.style.cursor = 'grabbing';
    event.preventDefault();
    wake();
  }

  function pointerMove(event) {
    if (!event.isPrimary) return;
    if (sim.grab && event.pointerId === pointerId) {
      setRay(event);
      raycaster.ray.at(sim.grab.reach, sim.grab.target);
      if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 6) press = null;
      wake();
    }
  }

  function pointerEnd(event) {
    if (event.pointerId !== pointerId) return;
    pointerId = null;
    sim.grab = null;
    if (press && event.type === 'pointerup') flip();
    press = null;
    if (hitArea.hasPointerCapture(event.pointerId)) hitArea.releasePointerCapture(event.pointerId);
    hitArea.style.cursor = '';
    wake();
  }

  function contextLost(event) {
    event.preventDefault();
    onUnavailable();
  }

  container.append(framing);
  resize();
  container.append(canvas, hitArea);
  const listeners = new AbortController();
  const events = { signal: listeners.signal };
  hitArea.addEventListener('pointerdown', pointerDown, events);
  hitArea.addEventListener('pointermove', pointerMove, events);
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) hitArea.addEventListener(type, pointerEnd, events);
  canvas.addEventListener('webglcontextlost', contextLost, events);
  document.addEventListener('visibilitychange', wake, events);
  const sizeObserver = new ResizeObserver(resize);
  sizeObserver.observe(container);
  sizeObserver.observe(framing);
  const intersection = new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting;
    if (inView) wake();
  });
  intersection.observe(container);

  return {
    flip, nudge,
    drop() {
      if (placement !== 'chat') return;
      waitingForDrop = false;
      if (!viewWidth) return;
      reset(true);
      render();
      wake();
    },
    refreshPortrait() {
      frontTexture.needsUpdate = true;
      if (alive && !frame && inView && !document.hidden && !facingBack) renderer.render(scene, camera);
    },
    refreshBack() {
      backTexture.needsUpdate = true;
      if (alive && !frame && inView && !document.hidden && facingBack) renderer.render(scene, camera);
    },
    refreshPrint(dark) {
      edgeMaterial.color.setHex(dark ? 0x667079 : 0xffffff);
      frontTexture.needsUpdate = true;
      backTexture.needsUpdate = true;
      if (alive && !frame && inView && !document.hidden) renderer.render(scene, camera);
    },
    dispose() {
      alive = false;
      cancelAnimationFrame(frame);
      clearBadgeProjection(container);
      listeners.abort();
      sizeObserver.disconnect();
      intersection.disconnect();
      [body, frontFace, ribbon].forEach(mesh => mesh.geometry.dispose());
      for (const fitting of [hook, strapEnd]) fitting.traverse(part => part.geometry?.dispose());
      [frontMaterial, backMaterial, edgeMaterial, cloth, metal, polished, blackNickel].forEach(material => material.dispose());
      [frontTexture, backTexture, grain, weave, strapTexture].forEach(texture => texture.dispose());
      environment.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
      hitArea.remove();
      framing.remove();
    }
  };
}

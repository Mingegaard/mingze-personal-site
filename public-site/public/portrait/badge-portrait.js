import {
  WebGLRenderer, Scene, OrthographicCamera, Group, math,
  PCFSoftShadowMap, SRGBColorSpace, NoToneMapping, setSpeechPose
} from './portrait-runtime.js';
import {attachPortraitModel, disposePortraitModel, lightPortrait} from './portrait-model.js';
import {columns, rows, createBadgeGlyphs} from './badge-glyphs.js';

const blinkInterval = 3000;
const frameInterval = 1000 / 24;
const idleFrameInterval = 1000 / 12;
const neutral = {open: 0, round: 0, spread: 0};
const stillPosture = {yaw: 0, pitch: 0, roll: 0, gazeX: 0, gazeY: 0, breath: 0};
let parked, expiry;

function inhaleAt(time) {
  const phase = Math.max(0, time) % 4.25;
  return math.smootherstep(phase, 0, 1.35) * (1 - math.smootherstep(phase, 1.65, 3.15));
}

function createPostureMotion() {
  let elapsed = 0, age = 0;
  let hold = .45, travel = 2.6;
  let from = stillPosture, to = {yaw: -9, pitch: 2, roll: -1.4};
  return (dt, speaking) => {
    elapsed += dt;
    age += dt;
    if (age >= hold + travel) {
      age -= hold + travel;
      from = to;
      const forward = Math.random() < (speaking ? .65 : .4);
      const direction = from.yaw >= 0 ? -1 : 1;
      const yaw = forward ? math.randFloat(-3, 3) : direction * math.randFloat(6, 12);
      to = {yaw, pitch: math.randFloat(-2.5, 3.6), roll: yaw * .09 + math.randFloat(-1.8, 1.8)};
      hold = math.randFloat(.25, 1.5);
      travel = math.randFloat(1.7, 3.8);
    }
    const turn = (age - hold) / travel;
    const head = math.smootherstep(turn, 0, 1);
    const eyes = math.smootherstep(turn, 0, .72);
    const breathTime = elapsed + .23 * Math.sin(elapsed * .45);
    const depth = .9 + .1 * Math.cos(elapsed * .33);
    return {
      yaw: math.degToRad(math.lerp(from.yaw, to.yaw, head)),
      pitch: math.degToRad(math.lerp(from.pitch, to.pitch, head) - .85 * depth * inhaleAt(breathTime - .18)),
      roll: math.degToRad(math.lerp(from.roll, to.roll, head)),
      gazeX: math.lerp(from.yaw, to.yaw, eyes) / 40,
      gazeY: math.lerp(from.pitch, to.pitch, eyes) / 24,
      breath: depth * inhaleAt(breathTime)
    };
  };
}

function bindPosture(model, face) {
  const chest = model.getObjectByName('Chest'), neck = model.getObjectByName('Neck');
  const head = model.getObjectByName('Head');
  const chestRest = chest.scale.clone(), neckRest = neck.scale.clone();
  const restAngle = chest.rotation.clone();
  return (posture, mouth, blink, dt) => {
    const {breath, yaw, pitch, roll, gazeX, gazeY} = posture;
    const width = 1 + .016 * breath, height = 1 + .017 * breath, depth = 1 + .05 * breath;
    chest.scale.set(chestRest.x * width, chestRest.y * height, chestRest.z * depth);
    // The neck inherits the shoulder lift, but the skull keeps its own proportions.
    neck.scale.set(neckRest.x / width, neckRest.y / height, neckRest.z / depth);
    chest.rotation.set(restAngle.x + pitch * .13 - .009 * breath, restAngle.y + yaw * .13, restAngle.z + roll * .28);
    face.update({mouth, blink, gazeX, gazeY, headYaw: yaw * .87, headPitch: pitch * .87, dt, reduced: false});
    // face.update restores the head's bind rotation before applying each new turn.
    head.rotateZ(roll * .72);
  };
}

function createSource() {
  const canvas = document.createElement('canvas');
  const options = {canvas, alpha: true, antialias: true, powerPreference: 'low-power'};
  const context = canvas.getContext('webgl2', options);
  if (!context) throw new Error('Portrait WebGL unavailable');
  const renderer = new WebGLRenderer({...options, context});
  renderer.setSize(columns * 2, rows * 2, false);
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NoToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;
  const abort = new AbortController();
  const scene = new Scene();
  const pivot = new Group();
  scene.add(pivot);
  // With the model centered and normalized to unit height, the crown is at .5.
  // Match the printed portrait's aspect so its shoulders run into the card edges.
  const top = .5146, cropHeight = .6685, centerX = -.014;
  const glyphs = createBadgeGlyphs();
  const halfWidth = cropHeight * glyphs.canvas.width / glyphs.canvas.height / 2;
  const camera = new OrthographicCamera(centerX - halfWidth, centerX + halfWidth, top, top - cropHeight, .01, 20);
  camera.position.z = 3;
  let environment, rig, applyPosture;
  const ready = attachPortraitModel(pivot, abort.signal).then(face => {
    if (abort.signal.aborted) return;
    rig = face;
    applyPosture = bindPosture(pivot, face);
    environment = lightPortrait(scene, renderer, {shadowSize: 256, blur: .035, environmentSize: 64});
  });
  return {
    ready, canvas, picture: glyphs.canvas, advancePosture: createPostureMotion(), lost: () => context.isContextLost(),
    closeMouth() { rig?.closeMouth(); },
    draw(pose, blink, dt, dark, posture) {
      setSpeechPose(pose);
      applyPosture(posture, pose.open, blink, dt);
      renderer.render(scene, camera);
      return glyphs.paint(canvas, dark);
    },
    dispose() {
      abort.abort();
      disposePortraitModel(pivot);
      scene.traverse(node => node.shadow?.dispose());
      environment?.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    }
  };
}

// The homepage and chat mount separate badges. Briefly retain their shared
// portrait between views, including an in-flight download or a compiled shader.
function acquireSource() {
  clearTimeout(expiry);
  const previous = parked;
  parked = null;
  if (previous && !previous.lost()) return previous;
  previous?.dispose();
  return createSource();
}
function releaseSource(source) {
  clearTimeout(expiry);
  parked?.dispose();
  parked = source;
  expiry = setTimeout(() => { parked.dispose(); parked = null; }, 15000);
}

export function mountBadgePortrait(element, {dark, front, reduced = false, onFrame, onFallback}) {
  let source;
  try { source = acquireSource(); } catch { onFallback(); return null; }
  const abort = new AbortController();
  const {signal} = abort;
  let ready = false, visible = true, speaking = false, pose = neutral, firstFrame = true;
  let frame = 0, alarm = 0, last = 0, nextBlink = 0, blinkElapsed = Infinity, settleUntil = 0;

  const canRender = () => ready && visible && front && !signal.aborted && !document.hidden;
  function schedule() {
    if (canRender() && !frame) frame = requestAnimationFrame(update);
  }
  function resetSchedule() {
    clearTimeout(alarm);
    cancelAnimationFrame(frame);
    frame = 0;
    blinkElapsed = Infinity;
    nextBlink = performance.now() + blinkInterval;
    last = 0;
    schedule();
  }
  function update(now) {
    frame = 0;
    if (!canRender()) return;
    if (now - last < frameInterval - 1) { schedule(); return; }
    const elapsed = last ? (now - last) / 1000 : 0;
    const dt = Math.min(.16, elapsed);
    last = now;
    clearTimeout(alarm);
    const posture = reduced ? stillPosture : source.advancePosture(Math.min(elapsed, .25), speaking);
    if (!reduced && now >= nextBlink && blinkElapsed >= .33) {
      blinkElapsed = 0;
      nextBlink = now + blinkInterval;
    }
    // Advance the eyelids in bounded steps, so a slow GPU still renders a
    // closed-eye frame instead of skipping from one open pose to the next.
    blinkElapsed += Math.min(.05, dt);
    const blink = blinkElapsed < .105 ? math.smoothstep(blinkElapsed, 0, .105) : 1 - math.smoothstep(blinkElapsed, .105, .235);
    const settling = speaking || now < settleUntil || blinkElapsed < .33;
    if (source.draw(pose, blink, settling ? dt : 1, dark, posture) || firstFrame) {
      firstFrame = false;
      onFrame(source.picture);
    }
    if (settling) schedule();
    else if (!reduced) {
      alarm = setTimeout(schedule, Math.max(0, Math.min(now + idleFrameInterval, nextBlink) - performance.now()));
    }
  }
  function detach(failed = false) {
    if (signal.aborted) return;
    abort.abort();
    cancelAnimationFrame(frame);
    clearTimeout(alarm);
    observer.disconnect();
    if (failed) source.dispose();
    else releaseSource(source);
  }
  function fail() {
    if (signal.aborted) return;
    detach(true);
    onFallback();
  }
  const observer = new IntersectionObserver(([entry]) => {
    if (visible === entry.isIntersecting) return;
    visible = entry.isIntersecting;
    resetSchedule();
  });
  observer.observe(element);
  source.canvas.addEventListener('webglcontextlost', fail, {signal});
  document.addEventListener('visibilitychange', resetSchedule, {signal});
  window.addEventListener('mingze:mouth', ({detail}) => {
    if (!Number.isFinite(detail?.open)) return;
    pose = detail;
    settleUntil = performance.now() + 180;
    schedule();
  }, {signal});
  window.addEventListener('mingze:speaking', ({detail}) => {
    speaking = Boolean(detail?.active);
    if (!speaking) {
      pose = neutral;
      source.closeMouth();
      settleUntil = performance.now() + 180;
    }
    schedule();
  }, {signal});
  source.ready.then(() => {
    if (signal.aborted) return;
    ready = true;
    resetSchedule();
  }).catch(fail);
  return {
    setTheme(value) { dark = value; schedule(); },
    setFront(value) { front = value; resetSchedule(); },
    setReduced(value) { reduced = value; resetSchedule(); },
    dispose() { detach(); }
  };
}

/*!
 * Adapted from React Bits Lanyard by David Haz (2026).
 * https://github.com/DavidHDev/react-bits/blob/main/src/content/Components/Lanyard/Lanyard.jsx
 * MIT + Commons Clause. License distributed at licenses/react-bits-lanyard.txt.
 */
import * as THREE from 'three';

import { JOINTS } from './dynamics.js';
import { BAND_COLUMNS, BAND_BEND } from './materials.js';
import { barHeight } from './clasp.js';
export const SAMPLES = 60;

export function createBandUpdater(sim, camera, bandGeometry, strapEnd, strapScale, tileRatio) {
  const controls = [];
  const mouth = new THREE.Vector3();
  const tuck = new THREE.Vector3();
  const curve = new THREE.CatmullRomCurve3(controls, false, 'centripetal');
  const defaultSide = new THREE.Vector3(1, 0, 0);
  const points = Array.from({ length: SAMPLES }, () => new THREE.Vector3());
  const sides = Array.from({ length: SAMPLES }, () => new THREE.Vector3());
  const bends = BAND_BEND.map(angle => [Math.cos(angle), Math.sin(angle)]);
  const work = {
    tangent: new THREE.Vector3(),
    toCamera: new THREE.Vector3(),
    basis: new THREE.Matrix4(),
    up: new THREE.Vector3(),
    across: new THREE.Vector3(),
    facing: new THREE.Vector3(),
    end: new THREE.Vector3()
  };

  return () => {
    const hang = sim.nodes[JOINTS];
    const reach = barHeight + 0.115;
    let guide = JOINTS - 1;
    while (guide > 0 && sim.nodes[guide].distanceTo(hang) < reach * 1.1) guide--;
    const axis = work.up.subVectors(sim.nodes[guide], hang);
    if (axis.lengthSq() < 1e-8) axis.set(0, 1, 0).applyQuaternion(sim.body.quaternion);
    axis.normalize();
    mouth.copy(hang).addScaledVector(axis, reach);
    tuck.copy(hang).addScaledVector(axis, barHeight);
    controls.length = 0;
    for (let i = 0; i <= guide; i++) controls.push(sim.nodes[i]);
    controls.push(mouth);
    const straight = controls.length === 2;
    if (!straight) curve.updateArcLengths();
    const freeLength = straight ? controls[0].distanceTo(mouth) : curve.getLength();
    const length = freeLength + mouth.distanceTo(tuck);
    const held = freeLength / length;
    for (let i = 0; i < SAMPLES; i++) {
      const fraction = i / (SAMPLES - 1);
      if (fraction > held) points[i].lerpVectors(mouth, tuck, (fraction - held) / (1 - held));
      else if (freeLength <= 1e-6) points[i].copy(mouth);
      else if (straight) points[i].lerpVectors(controls[0], mouth, fraction / held);
      else curve.getPointAt(fraction / held, points[i]);
    }
    const position = bandGeometry.getAttribute('position');
    const normal = bandGeometry.getAttribute('normal');
    const uv = bandGeometry.getAttribute('uv');
    const columns = BAND_COLUMNS.length;
    const restLength = sim.rest * JOINTS;
    const exposedLength = Math.max(0.05, restLength - barHeight);
    const repeats = exposedLength / (strapScale * tileRatio);
    const freeWidth = strapScale / Math.pow(Math.max(1, length / exposedLength), 0.35);
    const { tangent, toCamera, across, facing } = work;
    for (let i = 0; i < SAMPLES; i++) {
      tangent.subVectors(points[Math.min(SAMPLES - 1, i + 1)], points[Math.max(0, i - 1)]);
      if (tangent.lengthSq() < 1e-12) tangent.set(0, -1, 0);
      tangent.normalize();
      toCamera.subVectors(camera.position, points[i]).normalize();
      const side = sides[i].crossVectors(toCamera, tangent);
      if (side.lengthSq() < 1e-10) side.copy(i > 0 ? sides[i - 1] : defaultSide);
      side.normalize();
      if (i > 0 && side.dot(sides[i - 1]) < 0) side.negate();
      const angle = -sim.twist * Math.pow(Math.min(1, i / (SAMPLES - 1) / Math.max(held, 0.001)), 1.3);
      facing.crossVectors(tangent, side);
      across.copy(side).multiplyScalar(Math.cos(angle)).addScaledVector(facing, Math.sin(angle));
      facing.crossVectors(tangent, across);
      const p = points[i];
      const v = (1 - i / (SAMPLES - 1)) * repeats;
      const width = THREE.MathUtils.lerp(freeWidth, strapScale,
        THREE.MathUtils.smoothstep(i / (SAMPLES - 1), Math.max(0, held - 0.12), held));
      for (let c = 0; c < columns; c++) {
        const k = i * columns + c;
        const offset = (BAND_COLUMNS[c] - 0.5) * width;
        const [bendCos, bendSin] = bends[c];
        position.setXYZ(k, p.x + across.x * offset, p.y + across.y * offset, p.z + across.z * offset);
        normal.setXYZ(
          k,
          facing.x * bendCos + across.x * bendSin,
          facing.y * bendCos + across.y * bendSin,
          facing.z * bendCos + across.z * bendSin
        );
        uv.setXY(k, BAND_COLUMNS[c], v);
      }
    }
    work.end.copy(across);
    position.needsUpdate = true;
    normal.needsUpdate = true;
    uv.needsUpdate = true;

    across.copy(work.end).addScaledVector(axis, -work.end.dot(axis)).normalize();
    facing.crossVectors(across, axis).normalize();
    work.basis.makeBasis(across, axis, facing);
    strapEnd.quaternion.setFromRotationMatrix(work.basis);
    strapEnd.position.copy(hang);
  };

}

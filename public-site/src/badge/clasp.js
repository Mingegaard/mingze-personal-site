import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

export const strapWidth = 0.267;
// All dimensions are relative to the swivel joint, in the same units as the card.
export const barHeight = 0.142;
const foldRadius = 0.016;

function mesh(parent, geometry, material, x = 0, y = 0, z = 0) {
  const part = new THREE.Mesh(geometry, material);
  part.position.set(x, y, z);
  parent.add(part);
  return part;
}

function turnedPart(profile) {
  return new THREE.LatheGeometry(profile.map(([radius, height]) => new THREE.Vector2(radius, height)), 32);
}

// The broad cheeks, load-bearing bow and rounded nose are a single casting.
function hookOutline() {
  const s = new THREE.Shape();
  s.moveTo(-0.038, -0.012);
  s.lineTo(0.041, -0.012);
  s.bezierCurveTo(0.042, -0.041, 0.059, -0.099, 0.064, -0.132);
  s.quadraticCurveTo(0.066, -0.144, 0.060, -0.148);
  s.lineTo(0.046, -0.155);
  s.quadraticCurveTo(0.042, -0.157, 0.038, -0.153);
  // The arch under the pivot forms the narrow end of the teardrop opening.
  s.bezierCurveTo(0.016, -0.130, -0.011, -0.126, -0.032, -0.146);
  s.bezierCurveTo(-0.050, -0.163, -0.054, -0.194, -0.061, -0.224);
  s.bezierCurveTo(-0.072, -0.272, -0.052, -0.304, -0.021, -0.312);
  s.bezierCurveTo(0.013, -0.323, 0.045, -0.308, 0.057, -0.280);
  s.bezierCurveTo(0.067, -0.260, 0.066, -0.241, 0.065, -0.229);
  s.quadraticCurveTo(0.065, -0.222, 0.071, -0.219);
  s.lineTo(0.078, -0.216);
  s.quadraticCurveTo(0.083, -0.214, 0.085, -0.220);
  s.bezierCurveTo(0.092, -0.243, 0.085, -0.278, 0.075, -0.296);
  s.bezierCurveTo(0.056, -0.331, 0.022, -0.344, -0.012, -0.338);
  s.bezierCurveTo(-0.058, -0.334, -0.089, -0.298, -0.091, -0.259);
  s.bezierCurveTo(-0.094, -0.220, -0.078, -0.177, -0.070, -0.137);
  s.bezierCurveTo(-0.057, -0.089, -0.041, -0.036, -0.038, -0.012);
  s.closePath();
  const bore = new THREE.Path();
  bore.absarc(-0.001, -0.097, 0.016, 0, Math.PI * 2, true);
  s.holes.push(bore);
  return s;
}

function gateOutline() {
  const s = new THREE.Shape();
  s.moveTo(0.027, -0.111);
  s.lineTo(0.051, -0.110);
  s.bezierCurveTo(0.060, -0.124, 0.072, -0.170, 0.080, -0.198);
  s.quadraticCurveTo(0.081, -0.202, 0.077, -0.204);
  s.lineTo(0.066, -0.209);
  s.quadraticCurveTo(0.061, -0.211, 0.060, -0.206);
  s.bezierCurveTo(0.052, -0.186, 0.044, -0.143, 0.027, -0.111);
  s.closePath();
  return s;
}

function triggerOutline() {
  const s = new THREE.Shape();
  s.moveTo(0.009, -0.082);
  s.quadraticCurveTo(-0.027, -0.075, -0.048, -0.088);
  s.bezierCurveTo(-0.061, -0.099, -0.069, -0.111, -0.091, -0.115);
  s.bezierCurveTo(-0.104, -0.117, -0.117, -0.116, -0.123, -0.126);
  s.bezierCurveTo(-0.132, -0.139, -0.125, -0.152, -0.114, -0.153);
  s.quadraticCurveTo(-0.104, -0.154, -0.073, -0.144);
  s.quadraticCurveTo(-0.039, -0.122, 0.010, -0.109);
  s.closePath();
  return s;
}

// The rounded lip catches the strip lights while the pressed faces stay flat.
function dieCasting(outline, halfDepth, roundover) {
  const depth = 2 * (halfDepth - roundover);
  const geometry = new THREE.ExtrudeGeometry(outline, {
    depth, bevelEnabled: true, bevelThickness: roundover, bevelSize: roundover,
    bevelSegments: 6, curveSegments: 18
  });
  geometry.translate(0, 0, -depth / 2);
  // Weld the cap and the roundover before shading; the solid metal needs no UV seam.
  geometry.deleteAttribute('uv');
  geometry.deleteAttribute('normal');
  const casting = mergeVertices(geometry, 0.0000001);
  casting.computeVertexNormals();
  const { position, normal } = casting.attributes;
  for (let i = 0; i < position.count; i++) {
    const z = position.getZ(i);
    if (Math.abs(Math.abs(z) - halfDepth) < 1e-7) normal.setXYZ(i, 0, 0, Math.sign(z));
  }
  geometry.dispose();
  return casting;
}

export function createSnapHook(metal, polished) {
  const hook = new THREE.Group();
  const casting = new THREE.Group();
  // Open the bow in depth to clear both beveled faces while keeping its frontal width.
  casting.rotation.y = -0.97;
  casting.scale.x = 1.388;
  hook.add(casting);
  mesh(casting, dieCasting(hookOutline(), 0.015, 0.008), metal);
  mesh(casting, dieCasting(triggerOutline(), 0.0075, 0.003), metal, 0, 0, -0.0025);
  mesh(casting, dieCasting(gateOutline(), 0.009, 0.002), metal, 0, 0, -0.001);

  // Rolled hollow pivot, front and back. The bore is open through the cheek.
  const eye = [
    [0.0092, 0.000], [0.0092, 0.006], [0.0106, 0.008],
    [0.0130, 0.009], [0.0165, 0.008], [0.0196, 0.005],
    [0.0202, 0.003], [0.0190, 0.002], [0.0140, 0.002], [0.0140, 0.000]
  ].reverse();
  for (const side of [-1, 1]) {
    const lip = mesh(casting, turnedPart(eye), metal, -0.001, -0.097, side * 0.0115);
    lip.rotation.x = side * Math.PI / 2;
  }

  const saddle = new THREE.Shape();
  saddle.moveTo(-0.045, 0.012);
  saddle.quadraticCurveTo(-0.050, 0.012, -0.050, 0.005);
  saddle.lineTo(-0.047, -0.009);
  saddle.quadraticCurveTo(-0.045, -0.015, -0.038, -0.015);
  saddle.lineTo(0.042, -0.015);
  saddle.quadraticCurveTo(0.048, -0.014, 0.049, -0.008);
  saddle.lineTo(0.051, 0.005);
  saddle.quadraticCurveTo(0.051, 0.012, 0.044, 0.012);
  saddle.closePath();
  mesh(casting, dieCasting(saddle, 0.019, 0.0034), metal);
  mesh(hook, turnedPart([
    [0, 0.004], [0.017, 0.004], [0.019, 0.008], [0.017, 0.017],
    [0.012, 0.019], [0.012, 0.026], [0, 0.026]
  ]), polished, 0, 0, -0.006);
  return hook;
}

// Roll the end of the printed tape around the top bar and return it behind the
// hanging length. Its front edge shares the last row and UV of the moving ribbon.
function foldedTape(tileRatio) {
  const rows = [];
  const arc = Math.PI * foldRadius;
  for (let i = 0; i <= 16; i++) {
    const angle = Math.PI * i / 16;
    rows.push([barHeight - foldRadius * Math.sin(angle), foldRadius * (Math.cos(angle) - 1), -foldRadius * angle]);
  }
  rows.push([barHeight + 0.106, -2 * foldRadius, -arc - 0.106]);
  const pos = [], uv = [], indices = [];
  for (let i = 0; i < rows.length; i++) {
    const [y, z, along] = rows[i];
    for (let c = 0; c < 2; c++) {
      pos.push((c - 0.5) * strapWidth, y, z);
      uv.push(c, along / (tileRatio * strapWidth));
    }
    const k = i * 2;
    if (i < rows.length - 1) indices.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function createStrapEnd(metal, polished, cloth, tileRatio) {
  const end = new THREE.Group();
  const path = new THREE.CurvePath();
  const at = (x, y) => new THREE.Vector3(x, y, -foldRadius);
  const half = strapWidth / 2 + 0.021;
  path.add(new THREE.LineCurve3(at(-half + 0.014, barHeight), at(half - 0.014, barHeight)));
  path.add(new THREE.CubicBezierCurve3(at(half - 0.014, barHeight), at(half, barHeight), at(half, barHeight - 0.009), at(half, barHeight - 0.023)));
  path.add(new THREE.CubicBezierCurve3(at(half, barHeight - 0.023), at(half, -0.002), at(-half, -0.002), at(-half, barHeight - 0.023)));
  path.add(new THREE.CubicBezierCurve3(at(-half, barHeight - 0.023), at(-half, barHeight - 0.009), at(-half, barHeight), at(-half + 0.014, barHeight)));
  mesh(end, new THREE.TubeGeometry(path, 88, 0.0135, 12, true), metal);
  mesh(end, turnedPart([
    [0, -0.003], [0.016, -0.003], [0.022, 0.001], [0.022, 0.009],
    [0.015, 0.012], [0.015, 0.023], [0.026, 0.027], [0.026, 0.040],
    [0.018, 0.045], [0, 0.045]
  ]), polished, 0, 0, -0.006);
  mesh(end, foldedTape(tileRatio), cloth);
  // Low domed heads through both thicknesses of webbing.
  for (const z of [0.002, -2 * foldRadius - 0.002]) {
    const rivet = mesh(end, new THREE.SphereGeometry(0.019, 24, 12), polished, 0, barHeight + 0.067, z);
    rivet.scale.z = 0.36;
  }
  return end;
}

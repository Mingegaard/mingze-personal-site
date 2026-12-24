import {
  HemisphereLight, DirectionalLight, RoomEnvironment, PMREMGenerator,
  GLTFLoader, Box3, Vector3, Group, createFaceRig, gunzip
} from './portrait-runtime.js';

async function fetchModel(signal, cache) {
  const response = await fetch(new URL('./model.bin?v=badge2', import.meta.url), {signal, cache});
  if (!response.ok) throw new Error('Portrait model returned ' + response.status);
  let bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
    if (typeof DecompressionStream === 'function') {
      const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
      bytes = new Uint8Array(await new Response(stream).arrayBuffer());
    } else bytes = gunzip(bytes);
  }
  // A login page or partial response can also have HTTP status 200.
  const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 12 || header.getUint32(0) !== 0x676c5446 || header.getUint32(8, true) !== bytes.length) {
    throw new Error('Invalid portrait model response');
  }
  return bytes.buffer;
}

export async function loadModel(signal) {
  try {
    return await fetchModel(signal, 'force-cache');
  } catch (error) {
    if (signal?.aborted) throw error;
    // A transient failure during a release should not freeze the face for the whole visit.
    return fetchModel(signal, 'reload');
  }
}

export function lightPortrait(scene, renderer, {shadowSize = 1024, blur = .06, environmentSize = 256} = {}) {
  scene.add(new HemisphereLight(0xffffff, 0xd8e1f0, 0.85));
  const key = new DirectionalLight(0xfff8ee, 3.65);
  key.position.set(3.4, 3.9, 2.8);
  key.castShadow = true;
  key.shadow.mapSize.set(shadowSize, shadowSize);
  Object.assign(key.shadow.camera, {left: -.65, right: .65, top: .65, bottom: -.65, near: .1, far: 8});
  key.shadow.bias = -.00035;
  key.shadow.normalBias = .0012;
  scene.add(key);
  const fill = new DirectionalLight(0xe4edff, .26);
  fill.position.set(-2, .4, 3);
  scene.add(fill);
  const room = new RoomEnvironment();
  const generator = new PMREMGenerator(renderer);
  const environment = generator.fromScene(room, blur, .1, 100, {size: environmentSize});
  scene.environment = environment.texture;
  scene.environmentIntensity = .10;
  room.dispose();
  generator.dispose();
  return environment;
}

export function disposePortraitModel(model) {
  const textures = new Set();
  const materials = new Set();
  model.traverse(mesh => {
    if (!mesh.isMesh) return;
    mesh.geometry.dispose();
    if (mesh.skeleton) mesh.skeleton.dispose();
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) materials.add(material);
  });
  for (const material of materials) {
    for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
    material.dispose();
  }
  for (const texture of textures) {
    texture.dispose();
    texture.source.data?.close?.();
  }
}

export async function attachPortraitModel(pivot, signal) {
  const model = (await new GLTFLoader().parseAsync(await loadModel(signal), '')).scene;
  if (signal?.aborted) {
    disposePortraitModel(model);
    signal.throwIfAborted();
  }
  const bounds = new Box3().setFromObject(model, true);
  const height = bounds.getSize(new Vector3()).y;
  if (!Number.isFinite(height) || height <= 0) throw new Error('Invalid portrait dimensions');
  const centered = new Group();
  centered.add(model);
  centered.scale.setScalar(1 / height);
  centered.position.copy(bounds.getCenter(new Vector3())).multiplyScalar(-1 / height);
  pivot.add(centered);
  model.traverse(mesh => {
    if (!mesh.isMesh) return;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    const material = mesh.material;
    if (material.emissiveMap && (material.name === 'model' || material.name.startsWith('Portrait ocular detail'))) {
      material.map = material.emissiveMap;
      material.color.setRGB(1, 1, 1);
      material.emissiveIntensity = .08;
      material.roughness = .94;
      material.needsUpdate = true;
    }
  });
  centered.updateWorldMatrix(true, true);
  const rig = createFaceRig(model, pivot);
  return rig;
}

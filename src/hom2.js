// Mesh rendering core adapted from travisty001/HouseOfMac2 d8d02e7. FieldWork owns model and record lifetimes.
import { directions } from './lighting.js';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
const finite = (value, fallback) => (Number.isFinite(Number(value)) ? Number(value) : fallback);
const bounded = (value, fallback, min, max) => THREE.MathUtils.clamp(finite(value, fallback), min, max);
// Keep the original albedo, alpha and vertex colors; omit baked AO and emissive light.
export function inspectionMaterial(source, flat = false) {
  if (!flat && !source.isMeshBasicMaterial) {
    const material = source.clone();
    if (material.emissive) material.emissive.set(0x000000);
    material.emissiveMap = null;
    material.lightMap = null;
    material.envMap = null;
    // Inspection backlighting must not transmit the bright backdrop through glass.
    if ('transmission' in material) material.transmission = 0;
    return material;
  }
  const material = flat
    ? new THREE.MeshLambertMaterial()
    : new THREE.MeshStandardMaterial({ roughness: 0.85 });
  for (const key of [
    'color',
    'map',
    'alphaMap',
    'opacity',
    'transparent',
    'alphaTest',
    'side',
    'vertexColors',
    'depthWrite',
    'depthTest',
    'wireframe',
    'polygonOffset',
    'polygonOffsetFactor',
    'polygonOffsetUnits',
  ]) {
    if (source[key] !== undefined)
      material[key] = source[key]?.isColor ? source[key].clone() : source[key];
  }
  return material;
}

export function createMeshViewer(canvas) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !globalThis.matchMedia?.('(pointer: coarse)').matches,
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
  } catch (error) {
    throw new Error(`WebGL2 is required. ${error.message}`);
  }
  renderer.setPixelRatio(1);
  renderer.setClearColor(0x191b1d, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.localClippingEnabled = true;
  const scene = new THREE.Scene();
  const perspective = new THREE.PerspectiveCamera(45, 1, 0.01, 1000);
  const camera = perspective;
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.12;
  controls.screenSpacePanning = true;
  const ambient = new THREE.AmbientLight(0xffffff, 1.05);
  const key = new THREE.DirectionalLight(0xfff1d9, 3);
  const secondary = new THREE.DirectionalLight(0xffffff, 0);
  const rim = new THREE.DirectionalLight(0xffffff, 0);
  const lights = [key, secondary, rim];
  scene.add(ambient, ...lights, ...lights.map((l) => l.target));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.bias = -0.0002;
  const vectors = lights.map(() => new THREE.Vector3());
  let radius = 1;
  function positionLights() {
    for (let i = 0; i < lights.length; i++) {
      lights[i].position
        .copy(vectors[i])
        .applyQuaternion(camera.quaternion)
        .multiplyScalar(radius * 3);
    }
  }
  function configure(size, state) {
    radius = size;
    const axes = directions({
      azimuth: bounded(state.azimuth, 45, 0, 360),
      elevation: bounded(state.elevation, 40, -90, 90),
    });
    vectors.forEach((v, i) => v.fromArray(axes[i]));
    key.color.set(0xffffff);
    key.intensity = state.strength;
    ambient.intensity = state.ambient;
    secondary.intensity = state.opposing;
    rim.intensity = state.rim ?? 0;
    key.castShadow = state.shadows ?? true;
    const c = key.shadow.camera;
    c.left = c.bottom = -radius * 1.2;
    c.right = c.top = radius * 1.2;
    c.near = radius * 0.01;
    c.far = radius * 6;
    key.shadow.normalBias = radius * 0.001;
    c.updateProjectionMatrix();
  }
  configure(1, {
    azimuth: 38,
    elevation: 32,
    strength: 2.65,
    ambient: 0.95,
    opposing: 0.25,
    shadows: false,
  });
  function draw() {
    positionLights();
    renderer.render(scene, camera);
  }
  return { renderer, camera, scene, orbit: controls, configure, renderMesh: draw };
}

export function fitDistance(radius, aspect) {
  const halfFov = THREE.MathUtils.degToRad(45 / 2);
  const limitingFov = Math.min(halfFov, Math.atan(Math.tan(halfFov) * aspect));
  return (radius / Math.sin(limitingFov)) * 1.15;
}

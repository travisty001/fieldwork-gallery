// Mesh rendering core adapted from travisty001/HouseOfMac2 d8d02e7. FieldWork owns model and record lifetimes.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
const finite = (value, fallback) => Number.isFinite(Number(value)) ? Number(value) : fallback;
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
  const material = flat ? new THREE.MeshLambertMaterial() : new THREE.MeshStandardMaterial({ roughness: .85 });
  for (const key of ['color', 'map', 'alphaMap', 'opacity', 'transparent', 'alphaTest', 'side', 'vertexColors', 'depthWrite', 'depthTest', 'wireframe', 'polygonOffset', 'polygonOffsetFactor', 'polygonOffsetUnits']) {
    if (source[key] !== undefined) material[key] = source[key]?.isColor ? source[key].clone() : source[key];
  }
  return material;
}

export function createMeshViewer(canvas) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'low-power', preserveDrawingBuffer: true });
  } catch (error) { throw new Error(`WebGL2 is required. ${error.message}`); }
  renderer.setPixelRatio(1);
  renderer.setClearColor(0x191b1d, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.localClippingEnabled = true;
  const scene = new THREE.Scene();
  const perspective = new THREE.PerspectiveCamera(45, 1, .01, 1000);
  const camera = perspective;
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = .12;
  controls.screenSpacePanning = true;
  const ambient = new THREE.AmbientLight(0xffffff, 1.05);
  const key = new THREE.DirectionalLight(0xfff1d9, 3);
  const secondary = new THREE.DirectionalLight(0xffffff, 0);
  scene.add(ambient, key, key.target, secondary, secondary.target);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.bias = -.0002;
  const lightDirection = new THREE.Vector3();

  const center = new THREE.Vector3();
  let radius = 1, lighting = {lightAngle:80, lightElevation:8};
  function positionLights() {

    const azimuth = THREE.MathUtils.degToRad(bounded(lighting.lightAngle, 45, 0, 360));
    const elevation = THREE.MathUtils.degToRad(bounded(lighting.lightElevation, 40, 0, 90));
    // View-relative axes keep the backlight behind the specimen as the camera orbits.
    lightDirection.set(Math.sin(azimuth) * Math.cos(elevation), Math.sin(elevation), Math.cos(azimuth) * Math.cos(elevation)).applyQuaternion(camera.quaternion);
    key.target.position.copy(center);
    key.position.copy(center).addScaledVector(lightDirection, radius * 3);
    secondary.target.position.copy(center);
    lightDirection.set(-Math.sin(azimuth) * Math.cos(elevation), Math.sin(elevation), -Math.cos(azimuth) * Math.cos(elevation)).applyQuaternion(camera.quaternion);
    secondary.position.copy(center).addScaledVector(lightDirection, radius * 3);

  }
  function configure(size, state) {
    radius = size;
    lighting = {lightAngle:state.azimuth, lightElevation:state.elevation};
    key.color.set(0xffffff);
    key.intensity = state.strength;
    ambient.intensity = state.ambient;
    secondary.intensity = state.opposing;
    key.castShadow = true;
      key.shadow.camera.left = key.shadow.camera.bottom = -radius * 1.2;
      key.shadow.camera.right = key.shadow.camera.top = radius * 1.2;
      key.shadow.camera.near = radius * .01;
      key.shadow.camera.far = radius * 6;
      key.shadow.normalBias = radius * .001;
      key.shadow.camera.updateProjectionMatrix();

  }
  function draw() {
    positionLights();
    renderer.render(scene, camera);
  }
  return {renderer, camera, scene, orbit:controls, configure, renderMesh:draw};
}

export function fitDistance(radius, aspect) {
  const halfFov = THREE.MathUtils.degToRad(45 / 2);
  const limitingFov = Math.min(halfFov, Math.atan(Math.tan(halfFov) * aspect));
  return radius / Math.sin(limitingFov) * 1.15;
}

import { Vector3 } from 'three';

// A static scan sweeps a solid of revolution around the vertical axis. Cache
// its outer profile, so resizing and synchronized zoom need not walk the mesh.
// Each band uses the largest radius and both measured height extremes. This
// bounds every vertex conservatively, even with an off-centre rotation pivot.
const profiles = new WeakMap();
const bands = 512;
function profile(v) {
  const axis = new Vector3(0, 1, 0).applyQuaternion(v.pivot.quaternion.clone().invert());
  const cached = profiles.get(v.pivot);
  if (cached && axis.distanceToSquared(cached.axis) < 1e-20) return cached;
  const radial = new Float64Array(bands).fill(-1);
  const upper = new Float64Array(bands).fill(-Infinity);
  const lower = new Float64Array(bands).fill(Infinity);
  const p = new Vector3();
  v.pivot.updateMatrixWorld(true);
  for (const mesh of v.meshes) {
    const positions = mesh.geometry.attributes.position;
    for (let i = 0; i < positions.count; i++) {
      p.fromBufferAttribute(positions, i).applyMatrix4(mesh.matrixWorld);
      const bin = Math.min(bands - 1, Math.max(0, Math.floor(((p.y / v.radius + 1) * bands) / 2)));
      radial[bin] = Math.max(radial[bin], p.x * p.x + p.z * p.z);
      upper[bin] = Math.max(upper[bin], p.y);
      lower[bin] = Math.min(lower[bin], p.y);
    }
  }
  for (let i = 0; i < bands; i++) if (radial[i] >= 0) radial[i] = Math.sqrt(radial[i]);
  const result = { axis, radial, upper, lower };
  profiles.set(v.pivot, result);
  return result;
}

// Maximize support against all four perspective frustum planes over a full
// revolution, allowing space for the outline at the edge of the photograph.
export function safeDistance(v, aspect = v.camera.aspect, target = v.target ?? v.orbit.target) {
  const c = v.camera,
    k = (Math.tan((c.fov * Math.PI) / 360) * 0.92) / c.zoom;
  const { radial, upper, lower } = profile(v);
  let distance = v.radius * 0.01;
  for (const [x, y] of [
    [1 / (k * aspect), 0],
    [-1 / (k * aspect), 0],
    [0, 1 / k],
    [0, -1 / k],
  ]) {
    const n = new Vector3(x, y, 1).applyQuaternion(c.quaternion);
    const r = Math.hypot(n.x, n.z),
      b = n.dot(target);
    const heights = n.y > 0 ? upper : lower;
    for (let i = 0; i < bands; i++) {
      if (radial[i] >= 0) distance = Math.max(distance, radial[i] * r + heights[i] * n.y - b);
    }
  }
  return distance + c.near;
}

export function fit(v, zoom = 1) {
  const t = v.target ?? v.orbit.target,
    c = v.camera;
  c.position
    .sub(t)
    .normalize()
    .multiplyScalar(safeDistance(v) / zoom)
    .add(t);
  if (v.syncCamera) v.syncCamera();
  else v.orbit.update();
  v.dirty = true;
}

import { Spherical, Vector3 } from 'three';

// Use seconds, including when the display refresh rate changes while dragging.
export const damping = (dt, timeConstant = 0.055) => -Math.expm1(-dt / timeConstant);

// Integrate the velocity over the frame. Simply multiplying the final velocity
// by dt would make a speed change or reversal depend on the refresh rate.
export function advanceSpin(speed, goal, dt) {
  const tau = 0.105;
  const change = (goal - speed) * damping(dt, tau);
  return { speed: speed + change, degrees: goal * dt - tau * change };
}

const start = new Spherical(),
  end = new Spherical(),
  offset = new Vector3();
export function easeCamera(camera, target, eye, focus, amount, radius) {
  start.setFromVector3(offset.subVectors(camera.position, target));
  end.setFromVector3(offset.subVectors(eye, focus));
  // Take the short way round the seam at the rear. Interpolating positions
  // directly would drive the camera through the scan on a 180° view change.
  const yaw = Math.atan2(Math.sin(end.theta - start.theta), Math.cos(end.theta - start.theta));
  const pitch = end.phi - start.phi;
  const zoom = Math.log(end.radius / start.radius);
  const arrived =
    amount >= 1 ||
    (Math.abs(yaw) + Math.abs(pitch) + Math.abs(zoom) < 1e-5 &&
      target.distanceToSquared(focus) < radius * radius * 1e-10);
  if (arrived) {
    camera.position.copy(eye);
    target.copy(focus);
  } else {
    start.theta += yaw * amount;
    start.phi += pitch * amount;
    start.radius *= Math.exp(zoom * amount);
    target.lerp(focus, amount);
    camera.position.setFromSpherical(start).add(target);
  }
  camera.lookAt(target);
  return arrived;
}

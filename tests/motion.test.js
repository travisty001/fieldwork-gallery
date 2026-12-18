import test from 'node:test';
import assert from 'node:assert/strict';
import { BoxGeometry, Group, Mesh, PerspectiveCamera, Vector3 } from 'three';
import { SpecimenView } from '../src/viewer.js';
import { advanceSpin, damping, easeCamera } from '../src/motion.js';
import { safeDistance } from '../src/fit.js';

function scan(width, height, aspect) {
  const camera = new PerspectiveCamera(45, aspect, 0.001, 100);
  const pivot = new Group(),
    mesh = new Mesh(new BoxGeometry(width, height, width / 4));
  pivot.add(mesh);
  const v = Object.assign(Object.create(SpecimenView.prototype), {
    camera,
    pivot,
    root: mesh,
    meshes: [mesh],
    radius: Math.hypot(width, height, width / 4) / 2,
    target: new Vector3(),
    orbit: { target: new Vector3(), object: camera.clone() },
    visible: true,
    renderMesh() {},
    labels: { hidden: false },
  });
  v.reset();
  return v;
}

test('spin acceleration and reversal cover identical angles at 30, 60 and 144 Hz', () => {
  const simulate = (hz) => {
    let angle = 0,
      speed = 0;
    for (const goal of [8, 21, -21])
      for (let i = 0; i < hz; i++) {
        const step = advanceSpin(speed, goal, 1 / hz);
        angle += step.degrees;
        speed = step.speed;
      }
    return angle;
  };
  for (const hz of [30, 144]) assert.ok(Math.abs(simulate(hz) - simulate(60)) < 1e-10);
});

test('orbit follows the short path across the yaw seam, smoothly panning and zooming', () => {
  function move(hz) {
    const camera = new PerspectiveCamera(),
      target = new Vector3();
    camera.position.set(-0.1, 0, -3);
    const focus = new Vector3(0.3, 0.2, 0.1),
      eye = new Vector3(0.1, 0.2, -2).add(focus);
    for (let i = 0; i < hz / 10; i++) {
      easeCamera(camera, target, eye, focus, damping(1 / hz), 1);
      assert.ok(camera.position.z < -1.8);
    }
    return [camera.position, target];
  }
  const slow = move(30),
    fast = move(120);
  slow.forEach((p, i) => assert.ok(p.distanceTo(fast[i]) < 1e-10));
});

test('view changes interpolate, can be interrupted and finish at the chosen angle', () => {
  const view = scan(1, 0.7, 1.5);
  view.orient('left');
  view.draw(0.19);
  assert.ok(Math.abs(view.pivot.rotation.y - Math.PI / 4) < 1e-6);
  view.cancelMotion();
  view.draw(0.3);
  assert.ok(Math.abs(view.pivot.rotation.y - Math.PI / 4) < 1e-6);
  view.orient('top');
  view.draw(0.4);
  assert.ok(Math.abs(view.pivot.rotation.x - Math.PI / 2) < 1e-6);
  assert.equal(view.transition, null);
});

test('linked models retain independent fit and the same relative zoom', () => {
  const a = scan(4, 0.5, 0.6),
    b = scan(0.03, 0.08, 1.8);
  a.camera.position.multiplyScalar(0.75);
  b.copyView(a);
  assert.ok(Math.abs(b.camera.position.length() / safeDistance(b) - 0.75) < 1e-10);
  b.fitView();
  b.draw(0.4);
  assert.ok(Math.abs(b.camera.position.length() - safeDistance(b)) < 1e-10);
});

test('camera resize and vertical spin reuse the profile until the rotation axis changes', () => {
  const view = scan(1, 2, 1);
  const positions = view.meshes[0].geometry.attributes.position;
  let reads = 0;
  const get = positions.getX.bind(positions);
  positions.getX = (i) => {
    reads++;
    return get(i);
  };
  view.pivot.rotation.y = 1.2;
  safeDistance(view, 0.6);
  safeDistance(view, 1.8);
  assert.equal(reads, 0);
  view.pivot.rotation.x = 0.8;
  safeDistance(view);
  assert.equal(reads, positions.count);
});

test('labels return on pause and single-frame export never advances the turntable', () => {
  const view = scan(1, 2, 1);
  view.spinning = true;
  view.speed = 8;
  view.draw(0.05);
  assert.equal(view.labels.hidden, true);
  const angle = view.pivot.rotation.y;
  view.dirty = true;
  view.draw(0);
  assert.equal(view.pivot.rotation.y, angle);
  assert.equal(view.labels.hidden, false);
  view.draw(0.03);
  view.spinning = false;
  view.draw(0.05);
  assert.equal(view.labels.hidden, false);
});

test('moving resolution backs off under sustained load and returns to detail at rest', () => {
  const v = scan(1, 0.4, 1);
  let ratio = 1, changes = 0;
  v.width = 1280;
  v.height = 720;
  v.renderer = {
    getPixelRatio: () => ratio,
    setDrawingBufferSize(w, h, next) {
      assert.equal(w / h, 1280 / 720);
      ratio = next;
      changes++;
    },
  };
  for (let f = 0; f < 100; f++) v.updateResolution(true, 1 / 30);
  assert.equal(changes, 1);
  assert.equal(ratio, 0.8);
  for (let f = 0; f < 100; f++) v.updateResolution(true, 1 / 60);
  assert.equal(changes, 1);
  v.updateResolution(false, 0.04);
  assert.equal(ratio, 0.8);
  v.updateResolution(false, 0.12);
  assert.ok(ratio > 1);
  assert.equal(changes, 2);
  v.updateResolution(true, 1 / 60);
  assert.equal(ratio, 1);
});

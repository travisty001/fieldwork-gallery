import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, Mesh, BoxGeometry, Group, Vector3 } from 'three';
import { safeDistance } from '../src/fit.js';

test('tilted, off-centre long specimen stays inside both frames through 360 degrees', () => {
  for (const aspect of [0.48, 1.9]) {
    const camera = new PerspectiveCamera(45, aspect, 0.001, 100);
    const target = new Vector3(0.1, -0.2, 0.05),
      pivot = new Group();
    const mesh = new Mesh(new BoxGeometry(4, 1, 0.5));
    mesh.rotation.z = 0.4;
    pivot.add(mesh);
    camera.position.set(3, 2, 4);
    camera.lookAt(target);
    const d = safeDistance({ camera, orbit: { target }, pivot, meshes: [mesh], radius: 3 });
    camera.position.sub(target).setLength(d).add(target);
    camera.updateMatrixWorld();
    let max = 0;
    for (let i = 0; i < 360; i++) {
      pivot.rotation.y = (i * Math.PI) / 180;
      pivot.updateMatrixWorld();
      const a = mesh.geometry.attributes.position;
      for (let j = 0; j < a.count; j++) {
        const p = new Vector3()
          .fromBufferAttribute(a, j)
          .applyMatrix4(mesh.matrixWorld)
          .project(camera);
        max = Math.max(max, Math.abs(p.x), Math.abs(p.y));
        assert.ok(Math.abs(p.z) < 1);
      }
    }
    assert.ok(max > 0.91 && max <= 0.92);
  }
});

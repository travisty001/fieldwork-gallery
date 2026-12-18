import { test } from 'node:test';
import assert from 'node:assert/strict';
import { directions, settings, rigs, sliders } from '../src/lighting.js';

test('raking pair mirrors the key and fill at the same elevation and exposure', () => {
  const { azimuth: left, ...a } = settings('left'),
    { azimuth: right, ...b } = settings('right');
  assert.deepEqual(a, b);
  assert.equal(a.elevation, 8);
  assert.equal(left + right, 360);
  const l = directions(settings('left')),
    r = directions(settings('right'));
  assert.ok(l[0][0] < 0 && r[0][0] > 0);
  for (let i = 0; i < l.length; i++) {
    assert.ok(Math.abs(l[i][0] + r[i][0]) < 1e-12);
    for (const j of [1, 2]) assert.ok(Math.abs(l[i][j] - r[i][j]) < 1e-12);
  }
});
test('all presets are reproducible from sliders, and the studio rig separates front fill from rim', () => {
  for (const key of Object.keys(rigs)) {
    const params = settings(key);
    for (const [id, , min, max] of sliders) assert.ok(params[id] >= min && params[id] <= max);
    for (const unit of directions(params)) assert.ok(Math.abs(Math.hypot(...unit) - 1) < 1e-12);
  }
  const [key, fill, rim] = directions(settings('studio'));
  assert.ok(key[0] * fill[0] < 0 && key[2] > 0 && fill[2] > 0 && rim[2] < 0);
  assert.equal(settings('catalog').shadows, false);
});

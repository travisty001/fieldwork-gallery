import test from 'node:test';
import assert from 'node:assert/strict';
import { Mesh, MeshStandardMaterial, SRGBColorSpace, Texture } from 'three';
import { mobileTextureLimit, limitTextures } from '../src/textures.js';

test('desktop keeps native textures while mobile respects memory and GPU ceilings', () => {
  assert.equal(mobileTextureLimit(false, 4, 16384), null);
  assert.equal(mobileTextureLimit(true, 4, 16384), 2048);
  assert.equal(mobileTextureLimit(true, 8, 16384), 4096);
  assert.equal(mobileTextureLimit(true, undefined, 2048), 2048);
});

test('one resize per oversized bitmap leaves texture assignments, color spaces, and UVs intact', async () => {
  let calls = 0,
    closed = 0;
  const image = { width: 4096, height: 8192, close: () => closed++ };
  const map = new Texture(image),
    normalMap = new Texture(image),
    aoMap = new Texture({ width: 512, height: 256 });
  map.colorSpace = SRGBColorSpace;
  map.flipY = false;
  map.offset.set(0.1, 0.25);
  const mesh = new Mesh(undefined, new MeshStandardMaterial({ map, normalMap, aoMap }));
  await limitTextures(mesh, 2048, async (source, options) => {
    calls++;
    assert.equal(source, image);
    assert.equal(options.colorSpaceConversion, 'none');
    return { width: options.resizeWidth, height: options.resizeHeight };
  });
  assert.equal(calls, 1);
  assert.equal(closed, 1);
  assert.equal(map.image, normalMap.image);
  assert.deepEqual(map.image, { width: 1024, height: 2048 });
  assert.equal(map.colorSpace, SRGBColorSpace);
  assert.equal(normalMap.colorSpace, '');
  assert.equal(map.flipY, false);
  assert.deepEqual(map.offset.toArray(), [0.1, 0.25]);
  assert.equal(aoMap.image.width, 512);
});

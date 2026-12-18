// Use the primary pointer to avoid reducing texture detail on touchscreen laptops.
export function mobileTextureLimit(coarse, memoryGB, gpuMax) {
  if (!coarse) return null;
  return Math.min(gpuMax, memoryGB > 0 && memoryGB <= 4 ? 2048 : 4096);
}

// Work before the first GPU upload. Keep every Texture's sampler, UV transform,
// flipY and color space intact; only replace oversized decoded pixel sources.
export async function limitTextures(root, limit, resize = globalThis.createImageBitmap) {
  if (!limit || !resize) return;
  const sources = new Map();
  root.traverse((node) => {
    for (const material of [node.material].flat()) {
      if (!material) continue;
      for (const texture of Object.values(material)) {
        if (!texture?.isTexture) continue;
        const image = texture.image;
        if (!image || Math.max(image.width, image.height) <= limit) continue;
        if (!sources.has(image)) sources.set(image, new Set());
        sources.get(image).add(texture);
      }
    }
  });
  // Sequential resizing keeps peak memory low when both albedo and normals
  // use 8K images. GLTFLoader can share one bitmap between several samplers.
  for (const [image, textures] of sources) {
    const ratio = limit / Math.max(image.width, image.height);
    const bitmap = await resize(image, {
      resizeWidth: Math.max(1, Math.round(image.width * ratio)),
      resizeHeight: Math.max(1, Math.round(image.height * ratio)),
      resizeQuality: 'high',
      colorSpaceConversion: 'none',
      premultiplyAlpha: 'none',
    });
    for (const texture of textures) {
      texture.image = bitmap;
      texture.needsUpdate = true;
    }
    image.close?.();
  }
}

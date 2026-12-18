// Directions use the camera's frame. Positive azimuth points toward screen right.
// Intensity is linear, in Three.js directional light units.
export const rigs = {
  catalog: [
    'Catalog',
    'Even, shadow-free light for documenting scan color.',
    330,
    28,
    1.85,
    1.15,
    0.9,
    0,
    false,
  ],
  studio: [
    'Three-point',
    'Offset key, softer front fill and a rear edge light for an overall view.',
    315,
    36,
    2.85,
    0.55,
    0.95,
    2.25,
    true,
  ],
  left: [
    'Rake left',
    'Low light from the left. Switch sides to check shallow ridges and pits.',
    280,
    8,
    3.9,
    0.32,
    0.6,
    0,
    true,
  ],
  right: [
    'Rake right',
    'Low light from the right, matched to Rake left for paired shots.',
    80,
    8,
    3.9,
    0.32,
    0.6,
    0,
    true,
  ],
  overhead: [
    'Overhead',
    'A steep key casts shadows beneath ledges and overhangs.',
    0,
    76,
    3.65,
    0.55,
    0.45,
    0,
    true,
  ],
  rim: [
    'Rim light',
    'A rear key separates the profile from the background. A weak fill keeps detail visible.',
    142,
    18,
    4.75,
    0.36,
    0.65,
    1.8,
    false,
  ],
};
export const sliders = [
  ['azimuth', 'Azimuth', 0, 360, 1],
  ['elevation', 'Elevation', -90, 90, 1],
  ['strength', 'Key', 0, 6, 0.05],
  ['ambient', 'Ambient', 0, 3, 0.05],
  ['opposing', 'Fill', 0, 6, 0.05],
  ['rim', 'Rim', 0, 6, 0.05],
];
export function settings(id) {
  const [, , azimuth, elevation, strength, ambient, opposing, rim, shadows] = rigs[id] ?? rigs.catalog;
  return { azimuth, elevation, strength, ambient, opposing, rim, shadows };
}
export function direction(az, el) {
  const a = (az * Math.PI) / 180,
    e = (el * Math.PI) / 180;
  return [Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)];
}
export function directions({ azimuth: a, elevation: e }) {
  const side = -Math.sin((a * Math.PI) / 180);
  return [direction(a, e), direction(side * 47, 16), direction(180 - side * 42, 31)];
}
// Shade the small swatches with the actual rig directions and a diffuse sphere.
function thumbnail(id) {
  const s = settings(id),
    vectors = directions(s),
    power = [s.strength, s.opposing, s.rim];
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 80;
  const ctx = canvas.getContext('2d'),
    img = ctx.createImageData(80, 80);
  for (let i = 0; i < 6400; i++) {
    const x = ((i % 80) - 39.5) / 39,
      y = (39.5 - Math.floor(i / 80)) / 39;
    const z2 = 1 - x * x - y * y;
    if (z2 < 0) continue;
    const z = Math.sqrt(z2);
    let intensity = s.ambient;
    vectors.forEach(([a, b, c], j) => (intensity += power[j] * Math.max(0, x * a + y * b + z * c)));
    const lum = Math.min(255, Math.round(212 * Math.sqrt(intensity / Math.PI)));
    img.data.set([lum, lum * 0.975, lum * 0.92, 255], i * 4);
  }
  ctx.putImageData(img, 0, 0);
  return (
    '<svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true"><image width="32" height="32" href="' +
    canvas.toDataURL() +
    '"/></svg>'
  );
}
export function installLighting(views) {
  const $ = (id) => document.getElementById(id);
  let preset = 'catalog',
    state = settings(preset);
  const surface = $('surface');
  function apply() {
    const lit = ['original', 'matte'].includes(surface.value);
    for (const v of views) {
      v.light({ ...state, shadows: lit && state.shadows });
      v.surface(surface.value);
    }
    for (const [key] of sliders) {
      const input = $('light-' + key);
      input.value = state[key];
      input.disabled = !lit;
      $('value-' + key).value = state[key] + (['azimuth', 'elevation'].includes(key) ? '°' : '');
    }
    $('shadows').disabled = !lit;
    $('shadows').checked = state.shadows;
    $('light-hint').textContent = lit
      ? 'Light follows the camera. 0° is head-on, 90° is right.'
      : 'This surface ignores light. Select a preset to return to the scan texture.';
    $('preset-hint').textContent = lit ? (rigs[preset]?.[1] ?? 'Custom lighting') : '';
    $('presets')
      .querySelectorAll('button')
      .forEach((b) => b.setAttribute('aria-pressed', String(lit && b.dataset.preset === preset)));
  }
  for (const [id, [name, hint]] of Object.entries(rigs)) {
    const button = document.createElement('button');
    button.innerHTML = thumbnail(id) + '<span>' + name + '</span>';
    button.title = hint;
    button.dataset.preset = id;
    button.onclick = () => {
      if (surface.value !== 'matte') surface.value = 'original';
      preset = id;
      state = settings(id);
      apply();
    };
    $('presets').append(button);
  }
  for (const [key, title, min, max, step] of sliders) {
    const label = document.createElement('label');
    label.className = 'slider';
    label.innerHTML =
      title +
      '<output id="value-' +
      key +
      '"></output><input id="light-' +
      key +
      '" aria-label="' +
      title +
      '" type="range" min="' +
      min +
      '" max="' +
      max +
      '" step="' +
      step +
      '">';
    label.querySelector('input').oninput = (e) => {
      state[key] = Number(e.target.value);
      preset = 'custom';
      apply();
    };
    $('light-sliders').append(label);
  }
  $('shadows').onchange = (e) => {
    state.shadows = e.target.checked;
    preset = 'custom';
    apply();
  };
  surface.onchange = apply;
  function restore(saved) {
    preset = saved ? (Object.hasOwn(rigs, saved.preset) ? saved.preset : 'custom') : 'catalog';
    state = settings(preset);
    if (saved?.preset !== 'silhouette') {
      for (const [key, , min, max] of sliders) {
        const n = saved?.light?.[key];
        if (Number.isFinite(n)) state[key] = Math.min(max, Math.max(min, n));
      }
      if (saved?.light) state.shadows = saved.light.shadows ?? true;
    }
    surface.value = saved?.preset === 'silhouette' ? 'silhouette' : (saved?.surface ?? 'original');
    if (!surface.value) surface.value = 'original';
    apply();
  }
  return { apply, restore, snapshot: () => ({ light: { ...state }, preset, surface: surface.value }) };
}

import { settings, rigs } from './lighting.js';
// Copy the live WebGL frame synchronously, before its drawing buffer clears.
export function plate(v, preset, surface, light, notice) {
  v.dirty = true;
  v.draw(0);
  const marks = v.labelNodes.filter((m) => !m.el.hidden);
  const sheet = document.createElement('canvas'),
    ctx = sheet.getContext('2d');
  const w = v.host.clientWidth,
    h = v.host.clientHeight;
  const width = Math.max(760, w),
    left = (width - w) / 2;
  const rows = [
    v.record.mmPerUnit ? 'Scale · ' + v.record.scaleSource : 'Uncalibrated · model units',
    'Straight-line distances · visible marks only · provisional observations',
    'SHA-256 · ' + v.fingerprint,
  ];
  for (const m of marks)
    if (m.marker) rows.push(m.el.textContent + ' — ' + (m.marker.note || 'No note'));
  const lines = rows.flatMap((row) => row.replace(/\s+/g, ' ').match(/.{1,85}(?:\s|$)|.{1,85}/gu) || []);
  const height = h + 104 + lines.length * 20;
  if (height > 7000) return notice('Too many notes for one plate. Frame fewer marks or export JSON.');
  const scale = Math.min(2, 8192 / height, 8192 / width, Math.sqrt(15000000 / (height * width)));
  sheet.width = Math.ceil(width * scale);
  sheet.height = Math.ceil(height * scale);
  ctx.scale(scale, scale);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#16212a';
  ctx.font = 'bold 18px sans-serif';
  ctx.fillText(
    (v.entry.title.includes(v.entry.id) ? v.entry.title : v.entry.title + '  /  ' + v.entry.id) +
      '     ' +
      new Date().toLocaleDateString(),
    18,
    26,
    width - 36,
  );
  ctx.font = '14px sans-serif';
  ctx.fillText(
    !['original', 'matte'].includes(surface)
      ? 'Surface / ' + surface + ' · Lighting disabled'
      : [
          rigs[preset]?.[0] ?? 'Custom',
          surface,
          'Azimuth ' + light.azimuth + '°',
          'Elevation ' + light.elevation + '°',
          'Key ' + light.strength,
          'Ambient ' + light.ambient,
          'Fill ' + light.opposing,
          'Rim ' + light.rim,
          light.shadows ? 'Shadows on' : 'Shadows off',
        ].join('   ·   '),
    18,
    50,
    width - 36,
  );
  lines.forEach((line, i) => ctx.fillText(line, 18, h + 88 + i * 20, width - 36));
  ctx.translate(left, 64);
  ctx.drawImage(v.canvas, 0, 0, w, h);
  ctx.font = 'bold 12px sans-serif';
  ctx.textAlign = 'center';
  for (const { a, b, x, y, el, line } of marks) {
    ctx.fillStyle = ctx.strokeStyle = line ? '#cde8ff' : '#ffe4a6';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(...a);
    ctx.lineTo(...b);
    ctx.stroke();
    for (const p of [a, b]) {
      ctx.beginPath();
      ctx.arc(...p, 3, 0, Math.PI * 2);
      ctx.fill();
    }
    const size = Math.min(el.offsetWidth, w);
    ctx.fillRect(x - size / 2, y - 10, size, 20);
    ctx.fillStyle = '#101820';
    ctx.fillText(el.textContent, x, y + 4, size - 6);
  }
  if (v.record.mmPerUnit > 0) {
    const label =
      v.entry.longestAxisIn > 0
        ? `Owner-measured maximum length: ${v.entry.longestAxisIn} in / ${Number((v.entry.longestAxisIn * 25.4).toFixed(3))} mm`
        : `Calibrated: ${Number(v.record.mmPerUnit.toPrecision(6))} mm/model unit`;
    ctx.save();
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const bw = Math.min(w - 16, ctx.measureText(label).width + 20);
    ctx.fillStyle = 'rgba(16,24,32,0.82)';
    ctx.fillRect(8, h - 32, bw, 24);
    ctx.fillStyle = '#fff';
    ctx.fillText(label, 18, h - 20, bw - 20);
    ctx.restore();
  }
  sheet.toBlob((blob) => {
    if (!blob) return notice('Plate could not be encoded.');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = v.entry.id + '-plate-' + Date.now() + '.png';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }, 'image/png');
}

// Render the same camera and framing at print resolution, then release the
// extra framebuffer immediately. DOM labels are deliberately excluded.
export function cleanPNG(v, { preset, surface }, failure) {
  const { renderer, canvas } = v;
  const w = v.host.clientWidth,
    h = v.host.clientHeight;
  if (!w || !h) return failure('Open the view before saving.');
  const edge = Math.min(3200, renderer.capabilities.maxTextureSize);
  const factor = Math.min(edge / Math.max(w, h), Math.sqrt(7000000 / (w * h)));
  const ratio = renderer.getPixelRatio();
  const label = ['original', 'matte'].includes(surface) ? preset + '-' + surface : surface;
  try {
    renderer.setPixelRatio(1);
    renderer.setSize(Math.round(w * factor), Math.round(h * factor), false);
    v.renderMesh();
    canvas.toBlob((blob) => {
      if (!blob) return failure('PNG encoding failed.');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = v.entry.id + '-' + label + '-' + Date.now() + '.png';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    }, 'image/png');
  } catch {
    failure('Could not save this view as a PNG.');
  } finally {
    renderer.setSize(w, h, false);
    renderer.setPixelRatio(ratio);
    v.renderMesh();
  }
}

// Render both keys synchronously, before another rotation frame can run.
// Stack wide frames and put portrait frames side by side to avoid tiny images.
export function rakePair(v, snapshot, failure) {
  const { renderer, canvas } = v;
  const w = v.host.clientWidth,
    h = v.host.clientHeight;
  if (!w || !h) return;
  const sheet = document.createElement('canvas'),
    ctx = sheet.getContext('2d');
  const scale = Math.min(2160 / Math.max(w, h), Math.sqrt(3500000 / (w * h)));
  const width = Math.round(w * scale),
    height = Math.round(h * scale),
    wide = w > h;
  const ratio = renderer.getPixelRatio();
  const matte = snapshot.surface === 'matte';
  sheet.width = wide ? width : width * 2 + 2;
  sheet.height = wide ? (height + 68) * 2 : height + 68;
  ctx.fillStyle = '#202225';
  ctx.fillRect(0, 0, sheet.width, sheet.height);
  ctx.fillStyle = '#f3f1ec';
  ctx.font = '500 28px sans-serif';
  try {
    renderer.setSize(width, height, false);
    v.surface(matte ? 'matte' : 'original');
    for (const [i, key] of ['left', 'right'].entries()) {
      const x = wide ? 0 : i * (width + 2),
        y = wide ? i * (height + 68) : 0;
      v.light(settings(key));
      v.renderMesh();
      ctx.drawImage(canvas, x, y, width, height);
      ctx.fillText(
        [v.entry.id, rigs[key][0], '8°', matte ? 'Neutral matte' : 'Scan texture'].join('   /   '),
        x + 24,
        y + height + 43,
        width - 48,
      );
    }
    sheet.toBlob((blob) => {
      if (!blob) return failure('Could not encode the raking pair.');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = v.entry.id + '-raking-pair-' + Date.now() + '.png';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    }, 'image/png');
  } catch {
    failure('Could not save the raking pair.');
  } finally {
    v.surface(snapshot.surface);
    v.light({
      ...snapshot.light,
      shadows: ['original', 'matte'].includes(snapshot.surface) && snapshot.light.shadows,
    });
    renderer.setSize(w, h, false);
    renderer.setPixelRatio(ratio);
    v.renderMesh();
  }
}

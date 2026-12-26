import { fit, safeDistance } from './fit.js';
import { formatLength, SpecimenView } from './viewer.js';
import { plate, cleanPNG, rakePair } from './plate.js';
import { installPlates } from './poses.js';
import './style.css';
import './study.css';
import { initialSpecimen, studyNotes } from './study-notes.js';
import { syncSection, installTools } from './inspection.js';
import { installLighting } from './lighting.js';

import {
  schema,
  inspectGLB,
  distance,
  compatibleRecord,
  savedValue,
  safeAsset,
  modelAsset,
  saveDownload,
} from './data.js';
const $ = (id) => document.getElementById(id),
  views = [],
  records = new Map();
let catalog = [],
  defaultSpecimen = null,
  active = 0,
  comparing = false,
  tool = 'navigate',
  pending = null,
  editing = null,
  syncing = false;
const lighting = installLighting(views);
const isLinked = () => comparing && $('linked').checked;
const targets = (v) => (isLinked() ? views.filter((o) => o.root) : [v]);
function pause(v) {
  for (const o of targets(v)) o.spinning = false;
  updateRotation();
}
function fitCurrent(v) {
  if (!v?.root) return;
  for (const o of targets(v)) o.fitView();
}
function restore(v, keepLight = false) {
  if (!v?.root) return;
  let saved;
  try {
    saved = JSON.parse(savedValue(localStorage, 'hom:view:', v.fingerprint, v.entry));
    if (
      saved &&
      ![saved.rotation, saved.target, saved.eye].every(
        (a, i) => Array.isArray(a) && a.length === (i ? 3 : 4) && a.every(Number.isFinite),
      )
    )
      saved = null;
  } catch {}
  v.reset();
  if (saved) {
    v.pivot.quaternion.fromArray(saved.rotation).normalize();
    v.restoreCamera(saved.target, saved.eye);
    fit(v, saved.zoom > 0 && saved.zoom <= 1 ? saved.zoom : 1);
  }
  if (keepLight) lighting.apply();
  else lighting.restore(saved);
}
$('fit-rotation').onclick = () => fitCurrent(current());
$('restore-default').onclick = () => {
  const v = current();
  if (!v?.root) return;
  pause(v);
  restore(v);
  cameraChanged(v);
  updateRotation();
};
$('save-default').onclick = () => {
  const v = current();
  if (!v?.root) return;
  pause(v);
  v.cancelMotion();
  const zoom = safeDistance(v) / v.camera.position.distanceTo(v.target);
  const saved = {
    rotation: v.pivot.quaternion.toArray(),
    target: v.target.toArray(),
    eye: v.camera.position.toArray(),
    zoom: Math.min(1, zoom),
    ...lighting.snapshot(),
  };
  try {
    localStorage.setItem('hom:view:' + v.fingerprint, JSON.stringify(saved));
    $('default-status').textContent =
      v.entry.title +
      (zoom > 1.0001 ? ' · Saved with zoom reduced for rotation.' : ' · Default saved on this device.');
  } catch {
    $('default-status').textContent = 'Storage unavailable. Default was not saved.';
  }
};
$('plate').onclick = () => {
  const v = current();
  if (!v?.record) return;
  const { preset, surface, light } = lighting.snapshot();
  plate(v, preset, surface, light, notice);
};
$('pair').onclick = () => {
  const v = current();
  if (v?.record)
    rakePair(v, lighting.snapshot(), (msg) => {
      v.say(msg, true);
      notice(msg);
    });
};
$('clean').onclick = () => {
  const v = current();
  if (!v?.record) return;
  cleanPNG(v, lighting.snapshot(), (msg) => {
    v.say(msg, true);
    notice(msg);
  });
};
$('tool-done').onclick = () => setTool('navigate');
const fieldNames = {
  description: 'Description',
  provenance: 'Provenance / locality',
  acquisition: 'Acquisition details',
  measurements: 'Reported dimensions',
  scan: 'Scan information',
  observations: 'Visible observations',
  uncertainty: 'Uncertainty / interpretation',
};
function notice(s) {
  $('notice').textContent = s;
}
function current() {
  return views[active];
}
function persist(v) {
  if (!v.record) return;
  records.set(v.fingerprint, v.record);
  try {
    localStorage.setItem('fieldwork:' + v.fingerprint, JSON.stringify(v.record));
  } catch {
    notice('Browser storage is unavailable or full. Export your JSON to preserve these notes.');
  }
  for (const other of views)
    if (other !== v && other.fingerprint === v.fingerprint) {
      other.record = v.record;
      other.setRecord(v.record);
    }
}
function setActive(i) {
  syncSection(views[i]);
  if (active !== i) {
    pending = null;
    if (tool === 'measure') $('tool-message').textContent = 'Tap first endpoint';
  }
  active = i;
  for (const v of views) v.plates.hidden = v.index !== i;
  $('active').value = String(i);
  views.forEach((v, j) => v.element.classList.toggle('active', i === j));
  renderRecord();
}
function icon(path) {
  return (
    '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
    path +
    '"/></svg>'
  );
}
function cameraChanged(v) {
  if (syncing || !comparing || !$('linked').checked) return;
  syncing = true;
  for (const other of views) if (other !== v) other.copyView(v);
  syncing = false;
}
function makeView(index) {
  const section = document.createElement('section');
  section.className = 'view';
  section.innerHTML = `<div class="view-header"><span class="view-label">${index ? 'B' : 'A'}</span><select aria-label="Specimen ${index ? 'B' : 'A'}"></select><label class="button" tabindex="0" role="button">${icon('M3 19V5h7l2 3h9v11H3ZM3 19l3-8h16l-2 8')} Open GLB<input class="local-file" type="file" accept=".glb" hidden></label></div><div class="viewport"><div class="view-status" role="status">Choose a specimen or open a local GLB.</div><div class="labels"></div><div class="view-meta">PERSPECTIVE</div><div class="axis-hint">Y ↑ / +Z FRONT</div></div><div class="view-controls"><div class="plate-controls"><div class="orientation"></div></div><div class="rotation"><button class="spin" aria-pressed="false">▶ Rotate</button><label>Speed <output class="speed-value">8°/s</output><input class="speed" aria-label="Rotation speed" type="range" min="1" max="30" value="8"></label><button class="reverse" aria-label="Reverse rotation direction">↻ CW</button><button class="fit" title="Fit full rotation">Fit</button><button class="reset" title="Return to front view">Reset</button></div></div>`;
  $('views').append(section);
  let v;
  try {
    v = new SpecimenView(section.querySelector('.viewport'), index, {
      camera: cameraChanged,
      interact: pause,
      active: (i) => {
        if (active !== i) setActive(i);
      },
      pick: surfacePick,
      edit: openMarker,
    });
  } catch (e) {
    section.querySelector('.view-status').textContent =
      'WebGL 2 could not start. Enable hardware acceleration or try a compatible browser.';
    notice(e.message);
    throw e;
  }
  v.element = section;
  v.select = section.querySelector('select');
  v.select.add(new Option('Choose specimen…', ''));
  v.select.options[0].disabled = true;
  for (const s of catalog)
    v.select.add(
      new Option(
        [s.title, s.longestAxisIn ? s.longestAxisIn + ' in' : '', s.title.includes(s.id) ? '' : s.id]
          .filter(Boolean)
          .join(' · '),
        s.id,
      ),
    );
  section.querySelector('.button').onkeydown = (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      section.querySelector('.local-file').click();
    }
  };
  v.select.onchange = () => {
    const s = catalog.find((s) => s.id === v.select.value);
    if (s) loadCatalog(v, s);
  };
  section.querySelector('.local-file').onchange = async (e) => {
    const file = e.target.files[0];
    if (file) {
      if (!/\.glb$/i.test(file.name)) {
        v.say('Unsupported format. Choose a self-contained .glb file.', true);
        return;
      }
      try {
        await loadBuffer(v, await file.arrayBuffer(), {
          id: file.name,
          title: file.name,
          description: 'Local scan. This file has not been uploaded.',
          uncertainty: 'Identification not established.',
        });
      } catch (err) {
        v.say(err.message, true);
      }
      e.target.value = '';
    }
  };
  installPlates(
    v,
    () => setActive(index),
    () => (comparing && $('linked').checked ? views.filter((o) => o.root) : [v]),
    persist,
    updateRotation,
    notice,
  );
  v.plates = section.querySelector('.plate-controls');
  v.plates.hidden = index !== active;
  $('poses').append(v.plates);
  section.querySelector('.spin').onclick = () => {
    if (!v.root) return;
    setActive(index);
    if (tool !== 'navigate') setTool('navigate');
    v.spinning = !v.spinning;
    if (comparing && $('linked').checked)
      for (const o of views) {
        o.spinning = v.spinning;
        o.speed = v.speed;
      }
    updateRotation();
  };
  section.querySelector('.speed').oninput = (e) => {
    v.speed = Math.sign(v.speed) * Number(e.target.value);
    if (comparing && $('linked').checked) views.forEach((o) => (o.speed = v.speed));
    updateRotation();
  };
  section.querySelector('.reverse').onclick = () => {
    v.speed = -v.speed;
    if (comparing && $('linked').checked) views.forEach((o) => (o.speed = v.speed));
    updateRotation();
  };
  section.querySelector('.fit').onclick = () => {
    setActive(index);
    fitCurrent(v);
  };
  section.querySelector('.reset').onclick = () => {
    setActive(index);
    if (!v.root) return;
    for (const o of targets(v)) o.reset(true);
    updateRotation();
  };
  views.push(v);
  v.setTool(tool);
  lighting.apply();
  return v;
}
function updateRotation() {
  for (const v of views) {
    const b = v.element.querySelector('.spin');
    for (const el of v.element.querySelectorAll('.rotation button,.rotation input'))
      el.disabled = !v.root;
    if (b.getAttribute('data-running') !== String(v.spinning)) {
      b.innerHTML = v.spinning
        ? icon('M8 5v14M16 5v14') + ' Pause'
        : icon('M6 4l13 8-13 8Z') + ' Rotate';
      b.setAttribute('aria-pressed', String(v.spinning));
      b.dataset.running = String(v.spinning);
    }
    v.element.querySelector('.speed').value = Math.abs(v.speed);
    v.element.querySelector('.speed-value').value = Math.abs(v.speed) + '°/s';
    const rev = v.element.querySelector('.reverse');
    rev.innerHTML =
      v.speed < 0
        ? icon('M4 4v6h6M4 10a8 8 0 1 1 1 7') + ' CCW'
        : icon('M20 4v6h-6M20 10a8 8 0 1 0-1 7') + ' CW';
    rev.title = v.speed < 0 ? 'Switch to clockwise' : 'Switch to counterclockwise';
  }
}
async function fingerprint(buffer) {
  if (!crypto.subtle)
    throw Error(
      'Secure file fingerprinting needs localhost or HTTPS. Serve this gallery on localhost or GitHub Pages.',
    );
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', buffer))]
    .map((x) => x.toString(16).padStart(2, '0'))
    .join('');
}
async function loadBuffer(v, buffer, entry, request) {
  const seq = request ?? (v.request = (v.request || 0) + 1);
  if (request === undefined) {
    v.token++;
    v.abort?.abort();
  }
  v.say('Checking scan…');
  try {
    inspectGLB(buffer);
    const hash = await fingerprint(buffer);
    if (v.request !== seq) return;
    const ok = await v.load(buffer, hash);
    if (!ok || v.request !== seq) return;
    entry = catalog.find((s) => s.sha256 === hash) ?? entry;
    if (entry.sha256 && entry.sha256 !== hash)
      entry = { title: entry.title + ' (unverified file)', id: entry.id };
    v.fingerprint = hash;
    v.entry = entry;
    const known = catalog.find((s) => s.sha256 === hash);
    v.select.options[0].textContent = known ? 'Choose specimen…' : entry.title;
    v.select.value = known?.id ?? '';
    v.displayedId = v.select.value;
    let record = records.get(hash);
    if (!record) {
      try {
        const stored = savedValue(localStorage, 'fieldwork:', hash, entry);
        if (stored) record = compatibleRecord(JSON.parse(stored), hash, entry);
      } catch {
        notice('Saved browser record could not be read; the scan is still available.');
      }
    }
    if (!record) {
      const metadata = {};
      for (const key of Object.keys(fieldNames)) metadata[key] = entry[key] || '';
      record = {
        schema,
        fingerprint: hash,
        markers: [],
        measurements: [],
        metadata,
        mmPerUnit: null,
        scaleSource: '',
      };
    }
    const measured = entry.sha256 === hash && entry.maxSpanUnits > 0;
    v.meta.classList.toggle('measured', measured);
    if (measured) {
      v.meta.textContent = entry.measurements;
      if (!record.metadata.measurements || record.metadata.measurements === 'Not supplied')
        record.metadata.measurements = entry.measurements;
      if (record.mmPerUnit == null) {
        record.mmPerUnit = (entry.longestAxisIn * 25.4) / entry.maxSpanUnits;
        record.scaleSource = 'Owner measurement · ' + entry.measurements + ' · maximum vertex distance';
      }
    }
    records.set(hash, record);
    v.record = record;
    v.setRecord(record);
    if (v === current()) syncSection(v);
    pending = null;
    $('default-status').textContent = '';
    const other = isLinked() && views.find((o) => o !== v && o.root);
    restore(v, !!other);
    v.spinning = tool === 'navigate' && v.visible;
    if (other) {
      v.copyView(other);
      v.speed = other.speed;
      other.spinning = v.spinning;
    }
    updateRotation();
    if (v.visible) setActive(v.index);
    notice('Notes are stored in this browser. Export JSON for a backup.');
  } catch (err) {
    if (v.request === seq) {
      v.select.value = v.displayedId ?? '';
      v.say(`${err.message}${v.root ? ' Previous scan remains displayed.' : ''}`, true);
      notice('Scan could not be opened. Choose another file or retry the catalog selection.');
    }
  }
}
// Stream known-size files directly into the parse buffer. Fall back to
// the browser when transfer encoding makes Content-Length unreliable.
async function readScan(response, report) {
  const size = Number(response.headers.get('content-length'));
  if (
    !response.body ||
    !Number.isSafeInteger(size) ||
    size <= 0 ||
    size > 512 * 1024 * 1024 ||
    response.headers.get('content-encoding')
  )
    return response.arrayBuffer();
  const data = new Uint8Array(size),
    reader = response.body.getReader();
  let offset = 0,
    prev = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    if (offset + value.length > size) {
      await reader.cancel();
      throw Error('Unexpected scan length. Please retry.');
    }
    data.set(value, offset);
    offset += value.length;
    const percent = Math.floor((offset * 100) / size);
    if (percent !== prev) {
      report(percent);
      prev = percent;
    }
  }
  if (offset !== size) throw Error('Incomplete scan download. Please retry.');
  return data.buffer;
}
async function loadCatalog(v, entry) {
  const seq = (v.request = (v.request || 0) + 1);
  v.token++;
  v.abort?.abort();
  v.abort = new AbortController();
  v.say('Loading scan…');
  try {
    // The private preview serves GLBs behind the same sign-in as the catalog.
    // Keep session cookies on this origin only, including across redirects.
    const r = await fetch(modelAsset(entry.file), { signal: v.abort.signal, credentials: 'same-origin' });
    if (r.status === 401)
      throw Error('This scan requires sign-in. Reopen Fieldwork in the account that owns this preview.');
    if (!r.ok)
      throw Error(`Download failed (HTTP ${r.status}). Check the catalog model URL and storage access.`);
    const buffer = await readScan(r, (progress) => {
      if (v.request === seq) v.say('Loading ' + entry.title + ' · ' + progress + '%');
    });
    if (v.request === seq) await loadBuffer(v, buffer, entry, seq);
  } catch (e) {
    if (v.request === seq && e.name !== 'AbortError') {
      v.select.value = v.displayedId ?? '';
      v.say(e.message, true);
    }
  }
}
function toggleComparison(on) {
  comparing = on;
  if (on && !views[1]) makeView(1);
  $('views').classList.toggle('compare', on);
  if (views[1]) {
    views[1].element.hidden = !on;
    views[1].visible = on;
    if (!on) views[1].spinning = false;
  }
  $('compare').setAttribute('aria-pressed', String(on));
  $('active').options[1].disabled = !on;
  $('linked').disabled = !on;
  if (!on) {
    setActive(0);
    notice('Notes are stored in this browser. Export JSON for a backup.');
  } else notice('Linked views share camera movement. Each specimen is fitted independently.');
  if (on && $('linked').checked && views[0]?.root && views[1]?.root) {
    views[1].copyView(views[0]);
    views[1].spinning = views[0].spinning;
    views[1].speed = views[0].speed;
  }
  views.forEach((v) => v.resize());
  updateRotation();
  lighting.apply();
}
$('compare').onclick = () => toggleComparison(!comparing);
$('active').onchange = (e) => setActive(Number(e.target.value));
$('linked').onchange = () => {
  if ($('linked').checked) {
    const v = current();
    cameraChanged(v);
    for (const o of views)
      if (o !== v && o.root && v.root) {
        o.spinning = v.spinning;
        o.speed = v.speed;
        o.dirty = true;
      }
    updateRotation();
  }
};
$('fullscreen').onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else if ($('workbench').requestFullscreen) await $('workbench').requestFullscreen();
    else throw Error('Fullscreen is unavailable in this browser.');
  } catch (e) {
    notice(e.message);
  }
};
function setTool(t) {
  $('tool-status').hidden = t === 'navigate';
  $('tool-message').textContent = t === 'measure' ? 'Tap first endpoint' : 'Tap a landmark';
  tool = t;
  pending = null;
  views.forEach((v) => {
    v.setTool(t);
    if (t !== 'navigate') {
      v.spinning = false;
      v.cancelMotion();
    }
  });
  updateRotation();
  for (const [id, name] of [
    ['observe', 'navigate'],
    ['annotate', 'annotate'],
    ['measure', 'measure'],
  ])
    $(id).setAttribute('aria-pressed', String(t === name));
  $('tool-help').textContent =
    t === 'navigate'
      ? 'Drag to orbit · pinch / wheel to zoom · two fingers / right-drag to pan.'
      : t === 'annotate'
        ? 'Tap a visible surface to place a marker. Rotation pauses during placement.'
        : 'Tap two visible surface points. The result is a straight-line distance. Use Navigate to change the view.';
}
for (const [id, mode] of [
  ['observe', 'navigate'],
  ['annotate', 'annotate'],
  ['measure', 'measure'],
]) {
  $(id).onclick = () => {
    setTool(mode);
    const panel = $(id).closest('details');
    panel.open = false;
    panel.querySelector('summary').focus({ preventScroll: true });
  };
}
function surfacePick(v, position) {
  if (!v.record) return;
  if (tool === 'annotate') openMarker(v, { position, label: '', note: '' });
  if (tool === 'measure') {
    if (!pending || pending.view !== v) {
      pending = { view: v, position };
      $('tool-message').textContent = 'Tap second endpoint';
      notice('First point selected. Tap the second point on this specimen.');
    } else {
      v.record.measurements.push({ id: crypto.randomUUID(), a: pending.position, b: position });
      pending = null;
      $('tool-message').textContent = 'Tap first endpoint';
      persist(v);
      v.setRecord(v.record);
      renderRecord();
      notice('Straight-line measurement saved.');
    }
  }
}
function openMarker(v, m) {
  pause(v);
  $('marker-dialog').returnValue = '';
  setActive(v.index);
  editing = { v, m };
  $('marker-label').value = m.label;
  $('marker-note').value = m.note;
  $('dialog-title').textContent = m.id ? 'Edit marker' : 'New marker';
  $('marker-dialog').showModal();
  $('marker-label').focus();
}
$('marker-dialog').addEventListener('close', () => {
  if ($('marker-dialog').returnValue !== 'save' || !editing) return;
  const { v, m } = editing;
  const entry = {
    ...m,
    id: m.id || crypto.randomUUID(),
    label: $('marker-label').value.trim() || 'Unlabelled observation',
    note: $('marker-note').value.trim(),
  };
  const index = v.record.markers.findIndex((x) => x.id === entry.id);
  if (index < 0) v.record.markers.push(entry);
  else v.record.markers[index] = entry;
  persist(v);
  v.setRecord(v.record);
  renderRecord();
  editing = null;
});
for (const [key, title] of Object.entries(fieldNames)) {
  const label = document.createElement('label');
  label.className =
    'field ' + (['description', 'observations', 'uncertainty'].includes(key) ? 'wide' : '');
  label.textContent = title;
  const el = document.createElement('textarea');
  el.rows = ['observations', 'uncertainty'].includes(key) ? 3 : 2;
  el.name = key;
  el.maxLength = 20000;
  label.append(el);
  $('record-fields').append(label);
}
function empty(host, text) {
  const p = document.createElement('p');
  p.className = 'empty';
  p.textContent = text;
  host.append(p);
}
function focusStudy(v, mark) {
  if (v !== current() || !v.root) return;
  setTool('navigate');
  pause(v);
  if (v.cut?.on) $('cut').click();
  v.resize();
  v.reset();
  v.pivot.quaternion.fromArray(mark.view).normalize();
  const at = v.center.clone().fromArray(mark.position).sub(v.center).applyQuaternion(v.pivot.quaternion);
  const eye = at.clone();
  eye.z += v.radius * 0.89 / Math.min(1, v.camera.aspect);
  v.restoreCamera(at.toArray(), eye.toArray());
  v.studyMarker = { label: mark.key + ' · ' + mark.label, position: mark.position, note: mark.note };
  v.rebuildOverlays();
  updateRotation();
  notice('Published landmark ' + mark.key + ' · Fit or Reset for the whole scan.');
}
function renderRecord() {
  const v = current(),
    r = v?.record;
  studyNotes(v, focusStudy);
  $('record-title').textContent = v?.entry
    ? [v.entry.title, v.entry.measurements].filter(Boolean).join(' · ')
    : 'Specimen record';
  $('markers').replaceChildren();
  $('measurements').replaceChildren();
  $('images').replaceChildren();
  $('marker-count').textContent =
    `${r?.markers.length || 0} ${r?.markers.length === 1 ? 'MARKER' : 'MARKERS'}`;
  for (const el of $('metadata').elements) el.disabled = !r;
  for (const id of [
    'clean',
    'plate',
    'pair',
    'outline',
    'cut',
    'export',
    'save-scale',
    'calibration',
    'scale-source',
    'annotate',
    'measure',
  ])
    $(id).disabled = !r;
  for (const key of Object.keys(fieldNames))
    $('metadata').elements.namedItem(key).value = r?.metadata[key] || '';
  $('calibration').value = r?.mmPerUnit || '';
  $('scale-source').value = r?.scaleSource || '';
  $('texture-info').textContent = v?.textureLimit
    ? 'Mobile textures up to ' + v.textureLimit + ' px, including exports. Original geometry retained.'
    : '';
  $('scale-summary').textContent = r?.mmPerUnit
    ? 'Straight-line distances · ' + r.scaleSource
    : 'Uncalibrated · model units';
  if (!r) return;
  if (!r.markers.length)
    empty(
      $('markers'),
      'No observations yet. Place a marker on the surface to start a documented observation.',
    );
  r.markers.forEach((m, i) => {
    const row = document.createElement('div');
    row.className = 'entry';
    const n = document.createElement('span');
    n.className = 'entry-number';
    n.textContent = String(i + 1).padStart(2, '0');
    const body = document.createElement('div');
    body.className = 'entry-content';
    const title = document.createElement('strong');
    title.textContent = m.label;
    const note = document.createElement('p');
    note.textContent = m.note || 'No additional note.';
    body.append(title, note);
    const edit = document.createElement('button');
    edit.textContent = 'Edit';
    edit.onclick = () => openMarker(v, m);
    const remove = document.createElement('button');
    remove.textContent = 'Remove';
    remove.setAttribute('aria-label', 'Remove marker ' + (i + 1));
    remove.onclick = () => {
      v.record.markers = v.record.markers.filter((x) => x.id !== m.id);
      persist(v);
      v.setRecord(v.record);
      renderRecord();
    };
    row.append(n, body, edit, remove);
    $('markers').append(row);
  });
  if (!r.measurements.length) empty($('measurements'), 'No measurements yet.');
  r.measurements.forEach((m, i) => {
    const row = document.createElement('div');
    row.className = 'entry';
    const body = document.createElement('div');
    body.className = 'entry-content';
    const strong = document.createElement('strong');
    strong.textContent = 'D' + (i + 1) + ' · ' + formatLength(m, r);
    const note = document.createElement('p');
    note.textContent = r.mmPerUnit
      ? 'User-calibrated · ' + r.scaleSource
      : 'Uncalibrated · no physical size inferred';
    body.append(strong, note);
    const remove = document.createElement('button');
    remove.textContent = 'Remove';
    remove.onclick = () => {
      r.measurements = r.measurements.filter((x) => x.id !== m.id);
      persist(v);
      v.setRecord(r);
      renderRecord();
    };
    row.append(body, remove);
    $('measurements').append(row);
  });
  for (const item of v.entry.images || []) {
    try {
      const figure = document.createElement('figure'),
        a = document.createElement('a'),
        img = document.createElement('img'),
        cap = document.createElement('figcaption');
      a.href = safeAsset(item.src);
      a.target = '_blank';
      a.rel = 'noopener';
      img.src = a.href;
      img.alt = item.caption || 'Supporting image';
      img.loading = 'lazy';
      img.onerror = () => {
        cap.textContent = 'Supporting image unavailable.';
      };
      cap.textContent = item.caption || '';
      a.append(img);
      figure.append(a, cap);
      $('images').append(figure);
    } catch {
      notice('An invalid supporting-image path was skipped.');
    }
  }
}
$('metadata').oninput = (e) => {
  const v = current();
  if (v.record && e.target.name) {
    v.record.metadata[e.target.name] = e.target.value;
    persist(v);
  }
};
$('metadata').onsubmit = (e) => {
  e.preventDefault();
  const v = current();
  for (const key of Object.keys(fieldNames))
    v.record.metadata[key] = $('metadata').elements.namedItem(key).value;
  persist(v);
  notice('Record saved in this browser. Export JSON for a portable backup.');
};
$('save-scale').onclick = () => {
  const v = current(),
    text = $('calibration').value.trim(),
    source = $('scale-source').value.trim(),
    n = Number(text);
  if (text && (!Number.isFinite(n) || n <= 0 || !source)) {
    notice(
      'Enter a positive millimetres-per-unit factor and its verification source, or leave the factor blank for unknown scale.',
    );
    return;
  }
  v.record.mmPerUnit = text ? n : null;
  v.record.scaleSource = source;
  v.setRecord(v.record);
  persist(v);
  renderRecord();
  notice(
    text
      ? 'User-supplied calibration applied. Scan accuracy and endpoint placement still limit measurement accuracy.'
      : 'Calibration removed. Distances use model units.',
  );
};
$('export').onclick = () => {
  const v = current();
  saveDownload(
    {
      ...v.record,
      specimenId: v.entry.id,
      coordinateSystem: 'Original GLB scene coordinates, before display centering and rotation',
      exportedAt: new Date().toISOString(),
    },
    `${v.entry.id.replace(/[^a-z0-9_-]/gi, '_')}-record.json`,
  );
};
$('import').onchange = async (e) => {
  const file = e.target.files[0],
    v = current();
  if (!file) return;
  try {
    if (!v?.record) throw Error('Open the matching GLB before importing a record.');
    if (file.size > 5e6) throw Error('Record exceeds the 5 MB import limit.');
    const record = compatibleRecord(JSON.parse(await file.text()), v.fingerprint, v.entry);
    if (
      !confirm(
        'Replace this specimen’s current browser notes, saved views and calibration with the imported record? Export first if you need to keep both.',
      )
    )
      return;
    pending = null;
    v.record = record;
    persist(v);
    v.setRecord(record);
    v.reset();
    updateRotation();
    renderRecord();
    notice('Record imported and matched to the exact scan fingerprint.');
  } catch (err) {
    notice(err.message);
  } finally {
    e.target.value = '';
  }
};
let last = 0;
document.addEventListener('visibilitychange', () => (last = 0));
function frame(t) {
  requestAnimationFrame(frame);
  if (document.hidden || $('marker-dialog').open || $('trace-dialog')) {
    last = 0;
    return;
  }
  const dt = last ? Math.min((t - last) / 1000, 0.08) : 0;
  last = t;
  for (const v of views) v.draw(dt);
}
requestAnimationFrame(frame);
async function init() {
  try {
    const response = await fetch('./specimens.json', { cache: 'no-cache' });
    if (!response.ok)
      throw Error(`Catalog unavailable (${response.status}). Open a local GLB to continue.`);
    const data = await response.json();
    catalog = Array.isArray(data.specimens) ? data.specimens : [];
    defaultSpecimen = data.defaultSpecimen;
    if (
      catalog.some(
        (s) => typeof s.id !== 'string' || typeof s.file !== 'string' || typeof s.title !== 'string',
      )
    )
      throw Error('Invalid specimen catalog.');
  } catch (e) {
    notice(e.message);
    catalog = [];
  }
  installTools(current, notice);
  try {
    const v = makeView(0);
    setActive(0);
    toggleComparison(false);
    lighting.apply();
    const startId = initialSpecimen(defaultSpecimen, catalog);
    const entry = catalog.find((s) => s.id === startId) || catalog[0];
    if (entry) {
      v.select.value = entry.id;
      await loadCatalog(v, entry);
    }
  } catch (e) {
    notice('3D initialization failed: ' + e.message);
    document
      .querySelectorAll('main button, main input, main select, main textarea')
      .forEach((el) => (el.disabled = true));
  }
}
for (const b of document.querySelectorAll('.sheet-close'))
  b.onclick = () => {
    const panel = b.closest('details');
    panel.open = false;
    panel.querySelector('summary').focus({ preventScroll: true });
  };
const dock = $('dock');
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !document.getElementById('trace-dialog') && !$('marker-dialog').open) {
    const panel = dock.querySelector(':scope > details[open]');
    if (panel) {
      panel.open = false;
      panel.querySelector('summary').focus();
    } else if (tool !== 'navigate') setTool('navigate');
  }
  if (
    e.defaultPrevented ||
    e.repeat ||
    e.ctrlKey ||
    e.altKey ||
    e.metaKey ||
    !current()?.root ||
    $('marker-dialog').open ||
    $('trace-dialog') ||
    e.target.closest('input,textarea,select,button,summary,[role=button]')
  )
    return;
  if (e.code === 'Space') {
    e.preventDefault();
    current().element.querySelector('.spin').click();
  }
  if (e.key.toLowerCase() === 'f') fitCurrent(current());
});
init();
// Small read-only diagnostic surface for repeatable browser QA.
window.fieldworkDiagnostics = () =>
  views.map((v) => ({
    loaded: !!v.root,
    spinning: v.spinning,
    speed: v.speed,
    orientation: v.pivot?.quaternion.toArray(),
    eye: v.camera.position.toArray(),
    fingerprint: v.fingerprint,
    center: v.center?.toArray(),
    rotation: v.pivot?.rotation.y,
    orthographic: !!v.camera.isOrthographicCamera,
    markers: v.record?.markers.length,
    measurements: v.record?.measurements.length,
    meshCount: v.meshes?.length,
  }));

// Published observations are a separate, read-only layer. A visitor's
// editable record and calibration stay on their own device.
const panel = document.getElementById('study-notes');
const library = document.getElementById('study-link');
const body = document.getElementById('study-body');
const query = new URLSearchParams(location.search);
const pending = fetch('./study/catalog.json', {cache: 'no-cache'})
  .then(r => r.ok ? r.json() : null).catch(() => null);
let lastView, lastHash, ticket = 0, firstLink = true;
const node = (tag, text, parent = body) => {
  const el = document.createElement(tag);
  el.textContent = text;
  parent.append(el);
  return el;
};
export function initialSpecimen(fallback, catalog) {
  return catalog.some(s => s.id === query.get('specimen')) ? query.get('specimen') : fallback;
}
export async function studyNotes(view, focus) {
  const hash = view?.fingerprint;
  if (view === lastView && hash === lastHash) return;
  lastHash = hash;
  lastView = view;
  const version = ++ticket;
  panel.hidden = true;
  library.href = './study/';
  body.replaceChildren();
  if (!hash) return;
  const index = await pending;
  if (version !== ticket || hash !== view.fingerprint) return;
  const item = index?.models.find(row => row.fingerprint === hash);
  if (!item) return;
  const link = './study/#' + item.id;
  library.href = link;
  panel.hidden = false;
  node('strong', item.headline);
  node('p', item.lead);
  const open = node('a', 'Watch 7 clips and open plates');
  open.href = link;
  open.className = 'button';
  node('p', 'Choose a letter to center the 3D view. The marker follows the surface when you rotate it.');
  const clear = document.createElement('button');
  clear.type = 'button';
  clear.textContent = 'Hide study marker';
  clear.hidden = !view.studyMarker;
  function locate(mark) {
    focus(view, mark);
    clear.hidden = false;
  }
  for (const [i, mark] of item.marks.entries()) {
    const section = node('section', '');
    const button = node('button', mark.key + '   ·   ' + mark.label, section);
    button.type = 'button';
    button.onclick = () => locate(mark);
    node('p', item.findings[i], section);
    const clip = node('a', 'Play clip ' + mark.key, section);
    clip.href = link + '/' + (i + 2);
  }
  clear.onclick = () => {
    view.studyMarker = null;
    view.rebuildOverlays();
    clear.hidden = true;
  };
  body.append(clear);
  node('h3', 'Straight-line measurements');
  for (const text of item.chords) node('p', text);
  node('p', item.scale + '   ' + item.caution);
  node('h3', 'Comparison with ' + item.compare);
  node('p', item.comparison);
  node('h3', 'Interpretation limits');
  node('p', item.limits);
  node('h3', 'Examination method');
  node('p', item.method);
  if (item.extra) node('p', item.extra);
  if (item.id === 'TD-007') {
    const older = node('a', 'Earlier MacDaddy study');
    older.href = './diagnostics/td-007.html';
  }
  const record = node('a', 'Download the published record');
  record.href = './study/' + item.id + '/' + item.id + '-record.json';
  record.download = item.id + '-record.json';
  node('p', 'Public study · 25 Dec 2026. Your editable notes below stay in this browser. Importing a JSON record replaces the local copy.');
  if (firstLink && item.id === query.get('specimen') && query.has('study')) {
    firstLink = false;
    panel.open = true;
    panel.closest('.notebook').open = true;
    const selected = item.marks.find(m => m.key === query.get('study'));
    if (selected) requestAnimationFrame(() => {
      if (version === ticket) locate(selected);
    });
  }
}
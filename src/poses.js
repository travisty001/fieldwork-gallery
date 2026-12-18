import { Quaternion, Vector3, Euler } from 'three';
export const names = {
  front: 'Front',
  back: 'Back',
  left: 'Left',
  right: 'Right',
  top: 'Top',
  bottom: 'Bottom',
  oblique: '3/4',
};
export function validatePoses(raw = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('Invalid plate views.');
  const poses = {};
  for (const [name, q] of Object.entries(raw)) {
    if (
      !Object.hasOwn(names, name) ||
      !Array.isArray(q) ||
      q.length !== 4 ||
      !q.every(Number.isFinite) ||
      Math.abs(Math.hypot(...q) - 1) > 1e-5
    )
      throw Error('Invalid plate orientation.');
    poses[name] = q.slice();
  }
  return poses;
}
export function capture(camera, pivot) {
  return camera.quaternion.clone().invert().multiply(pivot.quaternion).normalize().toArray();
}
export function pose(poses = {}, key) {
  if (poses[key]) return new Quaternion().fromArray(poses[key]).normalize();
  const h = Math.PI / 2;
  const angles = {
    front: [0, 0],
    back: [0, Math.PI],
    left: [0, h],
    right: [0, -h],
    top: [h, 0],
    bottom: [-h, 0],
    oblique: [Math.atan(0.65 / Math.sqrt(2)), -h / 2],
  };
  const [x, y] = angles[key];
  return new Quaternion()
    .setFromEuler(new Euler(x, y, 0))
    .multiply(new Quaternion().fromArray(poses.front || [0, 0, 0, 1]))
    .normalize();
}
export function installPlates(v, activate, targets, persist, refresh, notice) {
  const bar = v.element.querySelector('.orientation'),
    hint = v.element.querySelector('.axis-hint');
  const tools = document.createElement('div');
  tools.className = 'pose-tools';
  tools.hidden = true;
  bar.after(tools);
  tools.innerHTML =
    '<small>Face the side you want to name. Keep the top upright. Front sets the other angles unless individually saved.</small><select aria-label="Plate to assign"></select><button data-roll="-1">↶ 5°</button><button data-roll="1">↷ 5°</button><button class="assign">Save view</button><button class="forget">Clear view</button><small class="feedback" role="status"></small>';
  const select = tools.querySelector('select'),
    feedback = tools.querySelector('.feedback');
  function pause() {
    if (!v.element.classList.contains('active')) activate();
    for (const o of targets()) {
      o.spinning = false;
      o.cancelMotion();
    }
    refresh();
  }
  const buttons = {};
  for (const [key, label] of Object.entries(names)) {
    select.add(new Option(label, key));
    const b = (buttons[key] = document.createElement('button'));
    bar.append(b);
    b.onclick = () => {
      if (!v.root) return;
      pause();
      select.value = key;
      feedback.textContent = '';
      for (const o of targets()) {
        o.orient(key);
        o.refreshPoses(key);
      }
    };
  }
  const edit = document.createElement('button');
  edit.textContent = 'Set views';
  bar.append(edit);
  edit.onclick = () => {
    if (!v.root) return notice('Open a scan first.');
    pause();
    tools.hidden = !tools.hidden;
    edit.textContent = tools.hidden ? 'Set views' : 'Done';
    feedback.textContent = '';
    v.refreshPoses();
  };
  v.refreshPoses = (key) => {
    const p = v.record?.poses || {};
    for (const [k, b] of Object.entries(buttons)) {
      b.textContent = names[k] + (p[k] ? ' ✓' : '');
      b.title = p[k] ? 'Saved view' : p.front ? 'Derived from saved Front' : 'Scan default';
    }
    hint.textContent = key
      ? names[key] + ' · ' + buttons[key].title
      : Object.keys(p).length + ' SAVED VIEWS';
    tools.querySelector('.forget').disabled = !p[select.value];
  };
  select.onchange = () => {
    feedback.textContent = '';
    v.refreshPoses();
  };
  for (const b of tools.querySelectorAll('[data-roll]'))
    b.onclick = () => {
      pause();
      v.pivot.rotateOnWorldAxis(
        new Vector3(0, 0, 1).applyQuaternion(v.camera.quaternion),
        (-Number(b.dataset.roll) * Math.PI) / 36,
      );
      v.dirty = true;
    };
  function store(clear) {
    if (!v.record) return;
    pause();
    const p = (v.record.poses ??= {}),
      key = select.value;
    if (clear) delete p[key];
    else p[key] = capture(v.camera, v.pivot);
    persist(v);
    v.refreshPoses();
    feedback.textContent =
      names[key] + (clear ? ' cleared.' : ' assigned. ✓ marks your saved angles.');
  }
  tools.querySelector('.assign').onclick = () => store(false);
  tools.querySelector('.forget').onclick = () => store(true);
  v.refreshPoses();
}

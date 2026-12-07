import { Plane, Vector3 } from "three";
const el = (id) => document.getElementById(id);
export function syncSection(v) {
  const c = v?.cut || { axis: "X", depth: 0, flip: false, on: false };
  el("cut").checked = c.on;
  el("cut-options").hidden = !c.on;
  el("cut-axis").value = c.axis;
  el("cut-depth").value = c.depth;
  el("cut-value").textContent = c.depth + "%";
  el("cut-flip").setAttribute("aria-pressed", String(c.flip));
}
export function installTools(current, notice) {
  function adjust(e) {
    const v = current();
    if (!v?.root) {
      syncSection(v);
      return notice("Load a specimen first.");
    }
    const flip = !!v.cut?.flip !== (e.target.id === "cut-flip");
    const depth =
      e.target.id === "cut-reset" ? 0 : Number(el("cut-depth").value);
    const axis = el("cut-axis").value;
    v.cut = { on: el("cut").checked, depth, axis, flip };
    const n = new Vector3().setComponent("XYZ".indexOf(axis), flip ? -1 : 1);
    v.section = v.cut.on
      ? new Plane(n, ((-depth * v.radius) / 100) * (flip ? -1 : 1))
      : null;
    v.renderer.clippingPlanes = v.section ? [v.section] : [];
    v.dirty = true;
    syncSection(v);
  }
  for (const id of ["cut", "cut-depth", "cut-axis"]) el(id).oninput = adjust;
  for (const id of ["cut-flip", "cut-reset"]) el(id).onclick = adjust;
  el("outline").onclick = () => {
    const v = current();
    if (!v?.root) return notice("Load a specimen first.");
    v.renderMesh();
    openOutline(
      v.canvas.toDataURL(),
      v.entry?.title || "specimen",
    );
  };
}
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
function openOutline(source, name) {
  const dlg = document.createElement("dialog");
  dlg.id = "trace-dialog";
  dlg.setAttribute("aria-label", "Magnetic outline");
  dlg.innerHTML = `<header><strong>Magnetic outline</strong><button id="trace-exit">Done</button></header>
<div class="trace-stage"><canvas aria-label="Place outline points"></canvas></div>
<p id="trace-help">Tap along an edge, then close the outline. The PNG uses this frozen view.</p>
<footer><label><input id="magnet" type="checkbox" checked>Snap</label>
<label>Radius <input type="range" min="2" max="32" value="14" id="trace-radius"></label>
<label>Width <input type="number" min="1" max="12" value="2" id="trace-width"></label>
<input type="color" aria-label="Line color" id="trace-color" value="#7777ff">
<label><input type="checkbox" id="trace-fill">Fill</label>
<button id="trace-undo">Undo</button><button id="trace-clear">Clear</button><button id="trace-close">Close outline</button><button id="trace-save">Save PNG</button></footer>`;
  document.body.append(dlg);
  const canvas = { current: dlg.querySelector("canvas") },
    image = { current: null },
    edges = { current: null };
  let points = [],
    hover = null,
    closed = false,
    snap = true,
    radius = 14,
    width = 2,
    color = "#7777ff",
    showFill = false;
  const img = new Image();
  img.onload = () => {
    image.current = img;
    const c = document.createElement("canvas");
    c.width = img.width;
    c.height = img.height;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(img, 0, 0);
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    const g = new Float32Array(c.width * c.height);
    for (let y = 1; y < c.height - 1; y++)
      for (let x = 1; x < c.width - 1; x++) {
        const at = (xx, yy) => {
          let i = (yy * c.width + xx) * 4;
          return 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
        };
        const dx = at(x + 1, y) - at(x - 1, y),
          dy = at(x, y + 1) - at(x, y - 1);
        g[y * c.width + x] = Math.hypot(dx, dy);
      }
    edges.current = g;
    paint();
  };
  img.src = source;
  function magnetic(x, y) {
    const img = image.current;
    if (!snap || !edges.current || !img) return { x, y };
    let best = { x, y },
      score = -Infinity;
    for (let dy = -radius; dy <= radius; dy += 2)
      for (let dx = -radius; dx <= radius; dx += 2) {
        const xx = Math.round(x + dx),
          yy = Math.round(y + dy);
        if (xx < 1 || yy < 1 || xx >= img.width - 1 || yy >= img.height - 1)
          continue;
        const distance = Math.hypot(dx, dy);
        if (distance > radius) continue;
        const score = edges.current[yy * img.width + xx] - distance * 2.5;
        if (score > best.score || best.score === undefined) {
          best = { x: xx, y: yy, score };
        }
      }
    return { x: best.x, y: best.y };
  }

  function trace(a, b) {
    const img = image.current,
      g = edges.current;
    if (!snap || !g || !img) return [a, b];
    const dx = b.x - a.x,
      dy = b.y - a.y,
      len = Math.hypot(dx, dy),
      steps = Math.ceil(len / 2);
    if (steps < 2) return [a, b];
    const normal = { x: -dy / len, y: dx / len },
      span = Math.min(22, radius),
      states = 2 * span + 1;
    let costs = new Float64Array(states).fill(Infinity);
    costs[span] = 0;
    const back = [];
    for (let t = 1; t <= steps; t++) {
      const next = new Float64Array(states).fill(Infinity),
        prev = new Int16Array(states).fill(-1);
      for (let j = 0; j < states; j++) {
        const off = j - span,
          x = Math.round(a.x + (dx * t) / steps + normal.x * off),
          y = Math.round(a.y + (dy * t) / steps + normal.y * off);
        if (x < 1 || y < 1 || x >= img.width - 1 || y >= img.height - 1)
          continue;
        const strength = g[y * img.width + x];
        const pixelCost = 2.5 / (1 + strength / 18) + Math.abs(off) * 0.008;
        for (
          let k = Math.max(0, j - 3);
          k <= Math.min(states - 1, j + 3);
          k++
        ) {
          const c = costs[k] + pixelCost + Math.abs(k - j) * 0.12;
          if (c < next[j]) {
            next[j] = c;
            prev[j] = k;
          }
        }
      }
      back.push(prev);
      costs = next;
    }
    let best = span;
    if (!Number.isFinite(costs[best])) best = costs.indexOf(Math.min(...costs));
    const path = [b];
    for (let t = steps; t > 0; t--) {
      const off = best - span;
      path.push({
        x: a.x + (dx * t) / steps + normal.x * off,
        y: a.y + (dy * t) / steps + normal.y * off,
      });
      best = back[t - 1][best];
      if (best < 0) break;
    }
    path.push(a);
    return path.reverse();
  }
  function coords(e) {
    const rect = canvas.current.getBoundingClientRect(),
      img = image.current;
    return magnetic(
      clamp(((e.clientX - rect.left) * img.width) / rect.width, 0, img.width),
      clamp(((e.clientY - rect.top) * img.height) / rect.height, 0, img.height),
    );
  }
  function paint(exportOnly = false) {
    const c = canvas.current,
      img = image.current;
    if (!c || !img) return;
    c.width = img.width;
    c.height = img.height;
    const ctx = c.getContext("2d");
    ctx.drawImage(img, 0, 0);
    if (!points.length) return;
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++)
      for (const p of trace(points[i - 1], points[i]).slice(1))
        ctx.lineTo(p.x, p.y);
    if (!closed && hover && !exportOnly)
      for (const p of trace(points[points.length - 1], hover).slice(1))
        ctx.lineTo(p.x, p.y);
    if (closed) {
      for (const p of trace(points[points.length - 1], points[0]).slice(1))
        ctx.lineTo(p.x, p.y);
      ctx.closePath();
    }
    if (closed && showFill) {
      ctx.fillStyle = color + "33";
      ctx.fill();
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.stroke();
    if (!exportOnly) {
      for (const p of points) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
        ctx.fillStyle = "#fff";
        ctx.fill();
      }
    }
  }
  function save() {
    paint(true);
    const a = document.createElement("a");
    a.href = canvas.current.toDataURL("image/png");
    a.download = name.replace(/\.[^.]+$/, "") + "_annotated.png";
    a.click();
    paint();
  }
  function refresh() {
    el("trace-undo").disabled = el("trace-clear").disabled = !points.length;
    el("trace-close").disabled = points.length < 3 || closed;
    el("trace-save").disabled = points.length < 2;
    paint();
  }
  canvas.current.onclick = (e) => {
    if (closed || !image.current) return;
    points.push(coords(e));
    hover = null;
    refresh();
  };
  canvas.current.onpointermove = (e) => {
    if (!points.length || closed || e.pointerType === "touch") return;
    hover = coords(e);
    paint();
  };
  canvas.current.onpointerleave = () => {
    hover = null;
    paint();
  };
  dlg.oninput = () => {
    snap = el("magnet").checked;
    radius = +el("trace-radius").value;
    width = clamp(+el("trace-width").value, 1, 12);
    color = el("trace-color").value;
    showFill = el("trace-fill").checked;
    refresh();
  };
  el("trace-undo").onclick = () => {
    if (closed) closed = false;
    else points.pop();
    refresh();
  };
  el("trace-clear").onclick = () => {
    closed = false;
    points = [];
    refresh();
  };
  el("trace-close").onclick = () => {
    closed = true;
    refresh();
  };
  el("trace-save").onclick = save;
  el("trace-exit").onclick = () => dlg.close();
  dlg.onclose = () => {
    img.onload = null;
    dlg.remove();
  };
  refresh();
  dlg.showModal();
}

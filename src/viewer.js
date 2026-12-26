import { safeDistance } from './fit.js';
import { advanceSpin, damping, easeCamera } from './motion.js';
import { limitTextures, mobileTextureLimit } from './textures.js';
import { pose } from './poses.js';
import * as T from 'three';
import { createMeshViewer, inspectionMaterial, fitDistance } from './hom2.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { inspectGLB } from './data.js';
const UP = new T.Vector3(0, 1, 0);
const ORIGIN = new T.Vector3();
const vec = (a) => new T.Vector3(...a);
// Each texel represents a surface orientation. The lookup contains no specimen texture.
function makeSculptingMatcap(onLoad) {
  const url = new URL('./sculpting-matcap.png', import.meta.url);
  const texture = new T.TextureLoader().load(url.href, onLoad);
  texture.colorSpace = T.SRGBColorSpace;

  const material = new T.MeshMatcapMaterial({ matcap: texture, side: T.DoubleSide });
  material.onBeforeCompile = (shader) => {
    // Orthographic camera rays are parallel, including at the edges of the viewport.
    shader.fragmentShader = shader.fragmentShader.replace(
      'vec3 viewDir = normalize( vViewPosition );',
      'vec3 viewDir = isOrthographic ? vec3(0.0, 0.0, 1.0) : normalize(vViewPosition);',
    );
  };
  return material;
}
function disposeTree(root) {
  const geometries = new Set(),
    materials = new Set(),
    textures = new Set();
  root.traverse((o) => {
    if (o.geometry) geometries.add(o.geometry);
    for (const m of [o.material].flat().filter(Boolean)) {
      materials.add(m);
      for (const v of Object.values(m)) if (v?.isTexture) textures.add(v);
    }
  });
  geometries.forEach((g) => g.dispose());
  materials.forEach((m) => m.dispose());
  textures.forEach((t) => {
    t.dispose();
    t.source?.data?.close?.();
  });
}
export class SpecimenView {
  constructor(host, index, events) {
    this.host = host;
    this.index = index;
    this.events = events;
    this.token = 0;
    this.speed = 8;
    this.spinning = false;
    this.radius = 1;
    this.tool = 'navigate';
    this.visible = true;
    this.materials = new Map();
    this.sculptingMaterial = makeSculptingMatcap(() => {
      this.dirty = true;
    });
    this.dirty = true;
    this.canvas = document.createElement('canvas');
    this.canvas.tabIndex = 0;
    this.canvas.setAttribute(
      'aria-label',
      `3D specimen ${index ? 'B' : 'A'}. Drag to orbit, use view buttons for orientation.`,
    );
    host.prepend(this.canvas);
    Object.assign(this, createMeshViewer(this.canvas));
    this.textureLimit = globalThis.createImageBitmap
      ? mobileTextureLimit(
          matchMedia('(pointer: coarse)').matches,
          navigator.deviceMemory,
          this.renderer.capabilities.maxTextureSize,
        )
      : null;
    this.camera.position.set(0, 0, 4);
    this.velocity = 0;
    this.target = new T.Vector3();
    // OrbitControls writes to a destination camera. Only the animation clock
    // moves the rendered camera, including for wheel, pinch and pan events.
    this.orbit.object = this.camera.clone();
    this.orbit.enableDamping = false;
    this.orbit.addEventListener('start', () => {
      this.transition = null;
      this.spinning = false;
      this.events.interact?.(this);
    });
    const input = () => {
      this.following = true;
    };
    this.orbit.addEventListener('change', input);
    // OrbitControls' absolute change threshold is too coarse for small scans.
    this.orbit.addEventListener('end', input);
    this.canvas.addEventListener('pointermove', () => {
      if (this.down && this.orbit.enabled) input();
    });
    this.canvas.addEventListener('pointercancel', () => {
      this.down = null;
    });

    this.ray = new T.Raycaster();
    this.pointer = new T.Vector2();
    this.status = host.querySelector('.view-status');
    this.labels = host.querySelector('.labels');
    this.meta = host.querySelector('.view-meta');
    this.canvas.addEventListener('pointerdown', (e) => {
      this.down = { x: e.clientX, y: e.clientY, id: e.pointerId };
      this.events.active(this.index);
    });
    this.canvas.addEventListener('pointerup', (e) => {
      if (
        this.down?.id === e.pointerId &&
        Math.hypot(e.clientX - this.down.x, e.clientY - this.down.y) < 6 &&
        this.tool !== 'navigate' &&
        this.root
      ) {
        const rect = this.canvas.getBoundingClientRect();
        this.pointer.set(
          ((e.clientX - rect.left) / rect.width) * 2 - 1,
          (-(e.clientY - rect.top) / rect.height) * 2 + 1,
        );
        this.scene.updateMatrixWorld(true);
        this.ray.setFromCamera(this.pointer, this.camera);
        const hit = this.ray
          .intersectObject(this.root, true)
          .find((h) => !this.section || this.section.distanceToPoint(h.point) >= 0);
        if (hit) this.events.pick(this, this.space.worldToLocal(hit.point.clone()).toArray());
      }
      this.down = null;
    });
    this.canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.contextLost = true;
      this.say('Graphics paused. Waiting for the browser to restore the view…', true);
    });
    this.canvas.addEventListener('webglcontextrestored', () => {
      this.contextLost = false;
      this.dirty = true;
      this.say('');
    });
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(host);
  }
  say(message, error = false) {
    this.status.textContent = message;
    this.status.classList.toggle('error', error);
  }
  resize() {
    const w = this.host.clientWidth,
      h = this.host.clientHeight;
    if (!w || !h || (w === this.width && h === this.height)) return;
    this.width = w;
    this.height = h;
    if (this.transition) this.advanceTransition(1);
    this.renderer.setDrawingBufferSize(w, h, 1);
    const c = this.camera,
      t = this.target;
    const ratio =
      this.root && c.aspect !== w / h
        ? safeDistance(this, w / h) / safeDistance(this)
        : fitDistance(this.radius, w / h) / fitDistance(this.radius, c.aspect);
    c.position.sub(t).multiplyScalar(ratio).add(t);
    c.aspect = w / h;
    c.updateProjectionMatrix();
    this.cancelMotion();
    this.dirty = true;
  }
  async load(buffer, hash) {
    const seq = ++this.token;
    inspectGLB(buffer);
    const gltf = await new GLTFLoader().parseAsync(buffer, '');
    if (this.textureLimit && seq === this.token) {
      try {
        await limitTextures(gltf.scene, this.textureLimit);
      } catch (error) {
        disposeTree(gltf.scene);
        throw error;
      }
    }
    if (seq !== this.token) {
      disposeTree(gltf.scene);
      return false;
    }
    const root = gltf.scene;
    root.updateMatrixWorld(true);
    const box = new T.Box3().setFromObject(root, true),
      center = box.getCenter(new T.Vector3()),
      radius = box.getSize(new T.Vector3()).length() / 2;
    if (!Number.isFinite(radius) || radius <= 0) {
      disposeTree(root);
      throw Error('Scan has no measurable mesh bounds.');
    }
    // MacDaddy: triangle-area-weighted surface centroid, in original GLB coordinates.
    if (
      hash === 'bd968330505a856cbf39359d00ee579c9e457f079fa23a1c4e37d39f8d792ef5' ||
      hash === '7bf8f2338e0a19fcf977a659c05f010f74c7be61cb33a9b839e89b3c873a0216'
    )
      center.set(0.01169448, 0.17403589, 0.30360437);
    this.clear();
    this.record = null;
    this.root = root;
    this.center = center;
    this.radius = radius;
    this.pivot = new T.Group();
    this.space = new T.Group();
    this.space.position.copy(center).negate();
    this.space.add(root);
    this.pivot.add(this.space);
    this.scene.add(this.pivot);
    this.meshes = [];
    root.traverse((o) => {
      if (o.isLight) o.visible = false;
      if (o.isMesh) {
        o.castShadow = o.receiveShadow = true;
        const lit = (m) => {
          const result = inspectionMaterial(m);
          m.dispose();
          return result;
        };
        o.material = Array.isArray(o.material) ? o.material.map(lit) : lit(o.material);
        this.meshes.push(o);
        this.materials.set(o, o.material);
      }
    });
    this.overlay = new T.Group();
    this.space.add(this.overlay);
    this.reset();
    this.say('');
    this.meta.textContent = 'PERSPECTIVE / ORIGINAL GEOMETRY';
    this.resize();
    return true;
  }
  clear() {
    this.studyMarker = null;
    this.surfaceMode = null;
    this.labelNodes = [];
    this.section = null;
    this.renderer.clippingPlanes = [];
    this.cut = null;
    if (this.pivot) {
      this.restoreMaterials();
      disposeTree(this.pivot);
      this.scene.remove(this.pivot);
    }
    this.pivot = null;
    this.root = null;
    this.materials.clear();
    this.labels.replaceChildren();
  }
  restoreMaterials() {
    for (const [mesh, original] of this.materials) {
      if (mesh.material !== original) {
        for (const m of [mesh.material].flat()) if (m !== this.sculptingMaterial) m.dispose();
        mesh.material = original;
      }
    }
  }
  surface(mode) {
    if (!this.root || mode === this.surfaceMode) return;
    this.surfaceMode = mode;
    this.restoreMaterials();
    for (const mesh of this.materials.keys()) {
      switch (mode) {
        case 'matte':
          mesh.material = new T.MeshStandardMaterial({
            color: 0xcac7c2,
            roughness: 0.88,
            side: T.DoubleSide,
          });
          break;
        case 'clay':
          mesh.material = this.sculptingMaterial;
          break;
        case 'normals':
          mesh.material = new T.MeshNormalMaterial({ side: T.DoubleSide });
          break;
        case 'silhouette':
          mesh.material = new T.MeshBasicMaterial({ color: 0x080c10, side: T.DoubleSide });
          break;
        case 'wire':
          mesh.material = new T.MeshBasicMaterial({ color: 0xbad4e6, wireframe: true });
          break;
      }
    }
    const backgrounds = { clay: '#18181c', silhouette: '#c4cdd2' };
    this.renderer.setClearColor(backgrounds[mode] || '#191b1d', 1);
    this.dirty = true;
  }
  light(s) {
    this.configure(this.radius, s);
    this.dirty = true;
  }
  syncCamera() {
    const input = this.orbit.object;
    input.copy(this.camera, false);
    input.updateMatrixWorld();
    this.orbit.target.copy(this.target);
  }
  cancelMotion() {
    this.transition = null;
    this.following = false;
    this.syncCamera();
    this.dirty = true;
  }
  restoreCamera(target, eye) {
    this.target.fromArray(target);
    this.camera.position.fromArray(eye);
    this.camera.lookAt(this.target);
    this.cancelMotion();
  }
  reset(animate = false) {
    this.spinning = false;
    this.velocity = 0;
    this.orient('front', animate);
  }
  orient(name, animate = true) {
    if (!this.pivot) return;
    const c = this.camera,
      q = this.pivot.quaternion;
    const destination = pose(this.record?.poses, name);
    this.refreshPoses?.(name);
    c.up.set(0, 1, 0);
    c.near = Math.max(this.radius / 10000, 1e-8);
    c.far = this.radius * 100;
    c.zoom = 1;
    c.updateProjectionMatrix();
    this.orbit.minDistance = this.radius * 0.01;
    this.orbit.maxDistance = this.radius * 50;
    const previous = q.clone(),
      rotation = c.quaternion.clone();
    q.copy(destination);
    c.quaternion.identity();
    const distance = this.root
      ? safeDistance(this, c.aspect, ORIGIN)
      : fitDistance(this.radius, c.aspect || 1);
    if (this.root && animate) {
      q.copy(previous);
      c.quaternion.copy(rotation);
      this.moveTo(new T.Vector3(0, 0, distance), destination);
    } else {
      c.position.set(0, 0, distance);
      (this.target ?? this.orbit.target).set(0, 0, 0);
      if (this.cancelMotion) this.cancelMotion();
      else this.orbit.update();
    }
    this.dirty = true;
  }
  fitView() {
    if (!this.root) return;
    const distance = safeDistance(this, this.camera.aspect, ORIGIN);
    this.moveTo(this.camera.position.clone().sub(this.target).setLength(distance));
  }
  moveTo(eye, pose) {
    this.cancelMotion();
    this.transition = { eye, pose, time: 0, fraction: 0 };
    if (globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
      this.advanceTransition(1);
  }
  advanceTransition(dt) {
    const step = this.transition;
    const t = Math.min(1, (step.time += dt / 0.38));
    const fraction = t * t * (3 - 2 * t);
    const amount = t === 1 ? 1 : (fraction - step.fraction) / (1 - step.fraction);
    step.fraction = fraction;
    if (step.pose) this.pivot.quaternion.slerp(step.pose, amount);
    easeCamera(this.camera, this.target, step.eye, ORIGIN, amount, this.radius);
    this.syncCamera();
    if (t === 1) this.transition = null;
    this.dirty = true;
  }
  copyView(from) {
    if (!from.root || !this.root || from === this) return;
    // Transfer relative magnification without clipping a flatter or wider model.
    this.camera.quaternion.copy(from.camera.quaternion);
    this.target.copy(from.target).multiplyScalar(this.radius / from.radius);
    const ratio =
      safeDistance(this, this.camera.aspect, ORIGIN) /
      safeDistance(from, from.camera.aspect, ORIGIN);
    this.camera.position
      .copy(from.camera.position)
      .sub(from.target)
      .multiplyScalar(ratio)
      .add(this.target);
    this.velocity = from.velocity;
    this.linkedMotion = from.following;
    this.cancelMotion();
  }
  setTool(tool) {
    if (tool !== 'navigate') this.cancelMotion();
    this.tool = tool;
    this.orbit.enabled = tool === 'navigate';
    this.canvas.style.cursor = tool === 'navigate' ? 'grab' : 'crosshair';
  }
  setRecord(record) {
    this.record = record;
    this.refreshPoses?.();
    this.rebuildOverlays();
  }
  rebuildOverlays() {
    if (!this.root) return;
    disposeTree(this.overlay);
    this.overlay.clear();
    this.labels.replaceChildren();
    this.labelNodes = [];
    if (this.studyMarker) {
      const marker = this.studyMarker;
      const el = document.createElement('span');
      el.className = 'point-label study-pin';
      el.textContent = marker.label;
      this.labels.append(el);
      this.labelNodes.push({ el, marker, position: vec(marker.position) });
    }
    for (const [i, m] of this.record.markers.entries()) {
      const el = document.createElement('button');
      el.className = 'point-label';
      el.textContent = i + 1 + ' · ' + m.label;
      el.title = m.label;
      el.setAttribute('aria-label', `Edit marker ${i + 1}: ${m.label}`);
      el.onclick = () => this.events.edit(this, m);
      this.labels.append(el);
      this.labelNodes.push({ el, marker: m, position: vec(m.position) });
    }
    for (const [i, m] of this.record.measurements.entries()) {
      const el = document.createElement('span');
      el.className = 'point-label dimension';
      el.textContent = 'D' + (i + 1) + ' · ' + formatLength(m, this.record);
      const line = document.createElement('span');
      line.className = 'chord';
      this.labels.append(line, el);
      this.labelNodes.push({ el, line, position: vec(m.a), end: vec(m.b) });
    }
    this.dirty = true;
  }
  // Multisampling every frame is expensive on integrated GPUs. Keep the
  // camera aspect and mesh fixed and supersample once motion settles.
  updateResolution(moving, dt) {
    if (!this.width || !this.height) return;
    const pixels = this.width * this.height;
    let ratio;
    if (moving) {
      this.stillTime = 0;
      this.runTime = (this.runTime || 0) + dt;
      this.runFrames = (this.runFrames || 0) + 1;
      // Respond once per run, after shader compilation and the first frames.
      // One-way adjustment prevents repeated reallocation near the threshold.
      if (this.runTime >= 1.6 && this.runFrames / this.runTime < 45) this.constrained = true;
      ratio = Math.min(1, Math.sqrt(1400000 / pixels)) * (this.constrained ? 0.8 : 1);
    } else {
      this.stillTime = (this.stillTime || 0) + dt;
      if (dt && this.stillTime < 0.14) return;
      this.runTime = this.runFrames = 0;
      this.constrained = false;
      ratio = Math.max(1, Math.min(2, Math.sqrt(3200000 / pixels)));
    }
    if (this.renderer.getPixelRatio() !== ratio) {
      this.renderer.setDrawingBufferSize(this.width, this.height, ratio);
      this.dirty = true;
    }
  }
  draw(dt) {
    if (!this.visible || this.contextLost) return;
    if (dt > 0 && this.transition) this.advanceTransition(dt);
    if (dt > 0 && this.following) {
      this.following = !easeCamera(
        this.camera,
        this.target,
        this.orbit.object.position,
        this.orbit.target,
        damping(dt),
        this.radius,
      );
      this.dirty = true;
      this.events.camera(this);
    }
    if (this.pivot && this.spinning && !this.transition?.pose && dt > 0) {
      const step = advanceSpin(this.velocity, this.speed, dt);
      this.velocity = step.speed;
      this.pivot.rotateOnWorldAxis(UP, T.MathUtils.degToRad(step.degrees));
      this.dirty = true;
    } else if (!this.spinning) {
      this.velocity = 0;
    }
    // Raycasts against large photogrammetry meshes are expensive. Reproject
    // labels only once movement ends, or synchronously for a plate export.
    const moving =
      dt > 0 && (this.spinning || this.following || this.transition || this.linkedMotion);
    this.linkedMotion = false;
    if (this.root) this.updateResolution(moving, dt);
    if (!this.dirty && !(this.labels.hidden && !moving)) return;
    if (this.dirty) this.renderMesh();
    this.dirty = false;
    if (this.labels.hidden !== !!moving) this.labels.hidden = !!moving;
    if (moving || !this.labelNodes?.length) return;
    const project = (point) => {
      const world = this.space.localToWorld(point.clone()),
        p = world.clone().project(this.camera);
      if (this.section && this.section.distanceToPoint(world) < 0) return null;
      if (Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z)) > 1) return null;
      this.ray.setFromCamera(new T.Vector2(p.x, p.y), this.camera);
      const hit = this.ray
        .intersectObject(this.root, true)
        .find((h) => !this.section || this.section.distanceToPoint(h.point) >= 0);
      if (hit && hit.point.distanceTo(world) > this.radius * 0.002) return null;
      return [((p.x + 1) * this.host.clientWidth) / 2, ((1 - p.y) * this.host.clientHeight) / 2];
    };
    for (const item of this.labelNodes || []) {
      const { el, line } = item,
        a = project(item.position),
        b = line ? project(item.end) : a;
      el.hidden = !(a && b);
      if (line) line.hidden = el.hidden;
      if (el.hidden) continue;
      item.a = a;
      item.b = b;
      const dx = b[0] - a[0],
        dy = b[1] - a[1];
      if (line)
        Object.assign(line.style, {
          left: a[0] + 'px',
          top: a[1] + 'px',
          width: Math.hypot(dx, dy) + 'px',
          transform: 'rotate(' + Math.atan2(dy, dx) + 'rad)',
        });
      const half = el.offsetWidth / 2;
      item.x = Math.max(half, Math.min(this.host.clientWidth - half, a[0] + dx / 2));
      item.y = Math.max(15, Math.min(this.host.clientHeight - 15, a[1] + dy / 2 - 17));
      el.style.left = item.x + 'px';
      el.style.top = item.y + 'px';
    }
    this.dirty = false;
  }
  dispose() {
    this.token++;
    this.clear();
    this.resizeObserver.disconnect();
    this.orbit.dispose();
    this.sculptingMaterial.matcap.dispose();
    this.sculptingMaterial.dispose();
    this.renderer.dispose();
  }
}

export function formatLength(m, r) {
  const d = vec(m.a).distanceTo(vec(m.b));
  return r.mmPerUnit ? (d * r.mmPerUnit).toFixed(1) + ' mm' : d.toPrecision(4) + ' model units';
}

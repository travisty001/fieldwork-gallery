import * as T from 'three';
import {createMeshViewer} from './hom2.js';

const $ = s => document.querySelector(s);
const stage = $('#stage'), message = $('#message'), rake = $('#rake');
const loupe = $('#loupe'), dialog = $('dialog'), hint = $('#hint');
const baseline = hint.textContent;
const buttons = [...document.querySelectorAll('nav button')];
const names = buttons.slice(1).map(b => b.textContent);
const base = 'https://pub-ee29ee8d5c934b6d97bd0be2926bf31d.r2.dev/models/td-001-';
const guarded = 'd79cb1a1ff5c2695a6d29d93481d787489cccfa4ab3eca2e3041539d1c10e33d';
const legacyImage = 'ccce60487d23e369e91259d4b411831bb8b771c718af04541fad7e9dc9934c45';
const sources = [], maps = [];
let mesh, view, panes = [0,1,2], frame, armed = false;
const quality = matchMedia('(pointer:coarse)').matches ? 2048 : 4096;

async function checked(bytes, hash) {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  if (Array.from(new Uint8Array(digest), b=>b.toString(16).padStart(2,'0')).join('') !== hash)
    throw Error('Texture verification failed');
}
async function download(key, label, range) {
  const response = await fetch(base+key+'.glb', {headers:range ? {Range:range} : {}});
  if (!response.ok) throw Error('Cloudflare HTTP '+response.status);
  const length = Number(response.headers.get('Content-Length'));
  if (!length || !response.body) return response.arrayBuffer();
  const reader = response.body.getReader(), bytes = new Uint8Array(length);
  let n = 0;
  while (true) {
    const {value,done} = await reader.read();
    if (done) break;
    bytes.set(value,n);
    n += value.length;
    message.textContent = label+' · '+Math.round(100*n/length)+'%';
  }
  return bytes.buffer;
}
async function texture(blob, color=true) {
  const image = await createImageBitmap(blob,{
    resizeWidth:quality,resizeHeight:quality,resizeQuality:'high',colorSpaceConversion:'none'
  });
  const map = new T.Texture(image);
  map.flipY = false;
  if (color) map.colorSpace = T.SRGBColorSpace;
  map.needsUpdate = true;
  return map;
}

// The verified TD-001 files share their first 34,954,360 binary bytes.
// The original JPEG is still in view 4. View 6 holds each refinement.
async function loadMesh() {
  const bytes = await download(guarded.slice(0,16),'1/2 · Mesh and two textures');
  await checked(bytes,guarded);
  const n = new DataView(bytes).getUint32(12,true);
  const doc = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes,20,n)));
  const data = i => {
    const v = doc.bufferViews[i];
    return new Uint8Array(bytes,28+n+v.byteOffset,v.byteLength);
  };
  const geometry = new T.BufferGeometry();
  for (const [i,key,size] of [[0,'position',3],[1,'normal',3],[2,'uv',2]])
    geometry.setAttribute(key,new T.BufferAttribute(new Float32Array(data(i).slice().buffer),size));
  geometry.setIndex(new T.BufferAttribute(new Uint32Array(data(3).slice().buffer),1));
  geometry.computeBoundingSphere();
  sources[0] = new Blob([data(4)],{type:'image/jpeg'});
  sources[2] = new Blob([data(6)],{type:'image/png'});
  const normal = new Blob([data(5)],{type:'image/jpeg'});
  message.textContent = 'Preparing shared surface…';
  const normalMap = await texture(normal,false);
  maps[0] = await texture(sources[0]);
  maps[2] = await texture(sources[2]);
  const material = new T.MeshStandardMaterial({normalMap,map:maps[0],roughness:1});
  material.normalScale.y = -1;
  mesh = new T.Mesh(geometry,material);
  mesh.position.copy(geometry.boundingSphere.center).negate();
  view.scene.add(mesh);
}
async function loadLegacy() {
  const bytes = await download('afa3a2beda69dd14','2/2 · Legacy texture','bytes=34956344-77338154');
  const image = new Uint8Array(bytes,bytes.byteLength===77338156 ? 34956344 : 0,42381811);
  await checked(image,legacyImage);
  sources[1] = new Blob([image],{type:'image/png'});
  maps[1] = await texture(sources[1]);
}
function layout() {
  const w = stage.clientWidth, h = stage.clientHeight, stack = matchMedia('(orientation:portrait)').matches;
  return {w,h,stack,pw:stack?w:Math.floor(w/panes.length),ph:stack?Math.floor(h/panes.length):h};
}
function draw() {
  frame = 0;
  if (!maps[1]) return;
  const {renderer,camera} = view;
  const {w,h,pw,ph,stack} = layout();
  camera.aspect = pw/ph;
  camera.updateProjectionMatrix();
  renderer.setScissorTest(false);
  renderer.clear();
  renderer.setScissorTest(true);
  panes.forEach((index,i)=>{
    const x = stack ? 0 : i*pw, y = stack ? h-(i+1)*ph : 0;
    renderer.setViewport(x,y,pw,ph);
    renderer.setScissor(x,y,pw,ph);
    mesh.material.map = maps[index];
    view.renderMesh();
  });
}
function invalidate() {
  if (!frame) frame = requestAnimationFrame(draw);
}
function resize() {
  const {w,h} = layout();
  view.renderer.setSize(w,h,false);
  invalidate();
}
function select(index) {
  panes = index ? [index-1] : [0,1,2];
  buttons.forEach((b,i)=>b.setAttribute('aria-pressed',i===index));
  $('#labels').innerHTML = panes.map(i=>'<div><span>'+names[i]+'</span></div>').join('');
  invalidate();
}
function light() {
  $('output').textContent = rake.value+'°';
  view.configure(mesh.geometry.boundingSphere.radius,{
    azimuth:(360+Number(rake.value))%360,elevation:8,strength:3.6,ambient:1.55,opposing:0
  });
  invalidate();
}
function reset() {
  if (!mesh) return;
  const r = mesh.geometry.boundingSphere.radius;
  const {pw,ph} = layout();
  const {camera,orbit} = view;
  camera.near = .003*r;
  camera.far = 40*r;
  orbit.minDistance = .12*r;
  orbit.maxDistance = 24*r;
  orbit.target.set(0,0,0);
  camera.position.set(0,1,.35).setLength(2.72*r/Math.min(1,pw/ph));
  orbit.update();
  rake.value = 76;
  light();
}
function arm(on) {
  armed = on;
  loupe.setAttribute('aria-pressed',on);
  hint.textContent = on ? 'Tap a surface point for three unlit 8K crops' : baseline+' · '+quality/1024+'K preview';
  stage.style.cursor = on ? 'crosshair' : 'grab';
}
async function inspect(event) {
  if (!armed || dialog.open) return;
  const {pw,ph} = layout();
  const p = new T.Vector2(2*(event.offsetX%pw)/pw-1,1-2*(event.offsetY%ph)/ph);
  const ray = new T.Raycaster();
  ray.setFromCamera(p,view.camera);
  const hit = ray.intersectObject(mesh)[0];
  if (!hit) { hint.textContent = 'Missed the surface. Tap directly on TD-001.'; return; }
  arm(false);
  const x = Math.floor(hit.uv.x*8192), y = Math.floor(hit.uv.y*8192);
  const section = $('section');
  section.replaceChildren();
  $('#note').textContent = 'Reading original pixels…';
  dialog.showModal();
  const token = Symbol();
  dialog.job = token;
  try {
    for (const [i,blob] of sources.entries()) {
      const crop = await createImageBitmap(blob,x-64,y-64,128,128,{colorSpaceConversion:'none'});
      if (token!==dialog.job || !dialog.open) {crop.close(); return;}
      const fig = document.createElement('figure'), canvas = document.createElement('canvas');
      canvas.width = canvas.height = 128;
      canvas.getContext('2d').drawImage(crop,0,0);
      crop.close();
      fig.append(canvas,names[i]);
      section.append(fig);
    }
    $('#note').textContent = '128 × 128 pixels at '+x+', '+y+' · Unlit texture atlas. UV seams can show adjacent patches.';
  } catch { $('#note').textContent = 'Could not decode the full-resolution crop.'; }
}
async function start() {
  view = createMeshViewer(stage);
  view.renderer.setPixelRatio(Math.min(devicePixelRatio,2));
  view.renderer.shadowMap.enabled = false;
  view.renderer.setClearColor(0x171c21);
  view.orbit.enableDamping = false;
  view.orbit.addEventListener('change',invalidate);
  new ResizeObserver(resize).observe(stage);
  buttons.forEach((b,i)=>b.onclick=()=>select(i));
  select(0);
  resize();
  await loadMesh();
  await loadLegacy();
  message.hidden = true;
  loupe.disabled = false;
  loupe.onclick = ()=>arm(!armed);
  stage.addEventListener('click',inspect);
  $('#close').onclick = ()=>dialog.close();
  $('#reset').onclick = ()=>{arm(false);reset();};
  rake.oninput = light;
  arm(false);
  reset();
}
function fail(error) {
  message.hidden = false;
  message.textContent = error.message+' ';
  const button = document.createElement('button');
  button.textContent = 'Retry';
  button.onclick = ()=>location.reload();
  message.append(button);
}
stage.addEventListener('webglcontextlost',()=>fail(Error('Graphics memory unavailable.')));
start().catch(fail);

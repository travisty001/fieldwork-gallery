import {safeDistance,fit} from './fit.js';
import {pose} from './poses.js';
import * as T from 'three';
import {createMeshViewer, inspectionMaterial, fitDistance} from './hom2.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {inspectGLB} from './data.js';
const vec=a=>new T.Vector3(...a);
// Each texel represents a surface orientation. The lookup contains no specimen texture.
function makeSculptingMatcap(onLoad) {
 const url = new URL('./sculpting-matcap.png', import.meta.url);
 const texture = new T.TextureLoader().load(url.href, onLoad);
 texture.colorSpace = T.SRGBColorSpace;

 const material = new T.MeshMatcapMaterial({ matcap: texture, side: T.DoubleSide });
 material.onBeforeCompile = shader => {
  // Orthographic camera rays are parallel, including at the edges of the viewport.
  shader.fragmentShader = shader.fragmentShader.replace(
   'vec3 viewDir = normalize( vViewPosition );',
   'vec3 viewDir = isOrthographic ? vec3(0.0, 0.0, 1.0) : normalize(vViewPosition);'
  );
 };
 return material;
}
function disposeTree(root){const geometries=new Set(),materials=new Set(),textures=new Set();root.traverse(o=>{if(o.geometry)geometries.add(o.geometry);for(const m of [o.material].flat().filter(Boolean)){materials.add(m);for(const v of Object.values(m))if(v?.isTexture)textures.add(v);}});geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());textures.forEach(t=>{t.dispose();t.source?.data?.close?.();});}
export class SpecimenView{
 constructor(host,index,events){
  this.host=host;this.index=index;this.events=events;this.token=0;this.speed=8;this.spinning=false;this.radius=1;this.tool='navigate';this.visible=true;this.materials=new Map();this.sculptingMaterial=makeSculptingMatcap(()=>{this.dirty=true;});this.dirty=true;
  this.canvas=document.createElement('canvas');this.canvas.tabIndex=0;this.canvas.setAttribute('aria-label',`3D specimen ${index?'B':'A'}. Drag to orbit, use view buttons for orientation.`);host.prepend(this.canvas);
  Object.assign(this,createMeshViewer(this.canvas));
  this.camera.position.set(0,0,4);
  this.orbit.addEventListener('change',()=>{this.dirty=true;if(!this.syncing)this.events.camera(this);});

  this.ray=new T.Raycaster();this.pointer=new T.Vector2();this.status=host.querySelector('.view-status');this.labels=host.querySelector('.labels');this.meta=host.querySelector('.view-meta');
  this.canvas.addEventListener('pointerdown',e=>{this.down={x:e.clientX,y:e.clientY,id:e.pointerId};this.events.active(this.index);});
  this.canvas.addEventListener('pointerup',e=>{if(this.down?.id===e.pointerId&&Math.hypot(e.clientX-this.down.x,e.clientY-this.down.y)<6&&this.tool!=='navigate'&&this.root){const rect=this.canvas.getBoundingClientRect();this.pointer.set((e.clientX-rect.left)/rect.width*2-1,-(e.clientY-rect.top)/rect.height*2+1);this.scene.updateMatrixWorld(true);this.ray.setFromCamera(this.pointer,this.camera);const hit=this.ray.intersectObject(this.root,true).find(h=>!this.section||this.section.distanceToPoint(h.point)>=0);if(hit)this.events.pick(this,this.space.worldToLocal(hit.point.clone()).toArray());}this.down=null;});
  this.canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();this.say('Graphics context lost. Reload this page to restore the viewer; export notes first.',true);});
  this.resizeObserver=new ResizeObserver(()=>this.resize());this.resizeObserver.observe(host);
 }
 say(message,error=false){this.status.textContent=message;this.status.classList.toggle('error',error);}
 resize(){
  const w=this.host.clientWidth,h=this.host.clientHeight;
  if(!w||!h)return;
  this.renderer.setSize(w,h,false);
  const c=this.camera, t=this.orbit.target;
  const ratio=this.root&&c.aspect!==w/h?safeDistance(this,w/h)/safeDistance(this):fitDistance(this.radius,w/h)/fitDistance(this.radius,c.aspect);
  c.position.sub(t).multiplyScalar(ratio).add(t);
  c.aspect=w/h;c.updateProjectionMatrix();this.dirty=true;
 }
 async load(buffer,hash){const seq=++this.token;inspectGLB(buffer);const gltf=await new GLTFLoader().parseAsync(buffer,'');if(seq!==this.token){disposeTree(gltf.scene);return false;}
  const root=gltf.scene;root.updateMatrixWorld(true);const box=new T.Box3().setFromObject(root,true),center=box.getCenter(new T.Vector3()),radius=box.getSize(new T.Vector3()).length()/2;if(!Number.isFinite(radius)||radius<=0){disposeTree(root);throw Error('Scan has no measurable mesh bounds.');}
  // MacDaddy: triangle-area-weighted surface centroid, in original GLB coordinates.
  if(hash==="7bf8f2338e0a19fcf977a659c05f010f74c7be61cb33a9b839e89b3c873a0216")center.set(0.01169448,0.17403589,0.30360437);
  this.clear();this.record=null;this.root=root;this.center=center;this.radius=radius;this.pivot=new T.Group();this.space=new T.Group();this.space.position.copy(center).negate();this.space.add(root);this.pivot.add(this.space);this.scene.add(this.pivot);
  this.meshes=[];root.traverse(o=>{if(o.isLight)o.visible=false;
   if(o.isMesh){
    o.castShadow=o.receiveShadow=true;
    const lit=m=>{const result=inspectionMaterial(m);m.dispose();return result};
    o.material=Array.isArray(o.material)?o.material.map(lit):lit(o.material);
    this.meshes.push(o);this.materials.set(o,o.material);}});this.overlay=new T.Group();this.space.add(this.overlay);this.reset();this.say('');this.meta.textContent='PERSPECTIVE / ORIGINAL GEOMETRY';this.resize();return true;
 }
 clear(){this.section=null;this.renderer.clippingPlanes=[];this.cut=null;if(this.pivot){this.restoreMaterials();disposeTree(this.pivot);this.scene.remove(this.pivot);}this.pivot=null;this.root=null;this.materials.clear();this.labels.replaceChildren();}
 restoreMaterials(){for(const [mesh,original]of this.materials){if(mesh.material!==original){for(const m of [mesh.material].flat())if(m!==this.sculptingMaterial)m.dispose();mesh.material=original;}}}
 surface(mode) {
  if (!this.root) return;
  this.restoreMaterials();
  for (const mesh of this.materials.keys()) {
   switch (mode) {
    case 'clay': mesh.material = this.sculptingMaterial; break;
    case 'normals': mesh.material = new T.MeshNormalMaterial({ side: T.DoubleSide }); break;
    case 'silhouette': mesh.material = new T.MeshBasicMaterial({ color: 0x080c10, side: T.DoubleSide }); break;
    case 'wire': mesh.material = new T.MeshBasicMaterial({ color: 0xbad4e6, wireframe: true }); break;
   }
  }
  const backgrounds = { clay: '#18181c', silhouette: '#c4cdd2' };
  this.renderer.setClearColor(backgrounds[mode] || '#191b1d',1);
  this.dirty = true;
 }
 light(s){this.configure(this.radius,s);this.dirty=true;}
 reset(){if(this.pivot)this.pivot.rotation.set(0,0,0);this.spinning=false;this.orient('front');}
 orient(name){if(this.pivot)this.pivot.quaternion.copy(pose(this.record?.poses,name));const d=vec([0,0,1]);this.refreshPoses?.(name);this.camera.up.set(0,1,0);this.camera.position.copy(d.multiplyScalar(fitDistance(this.radius,this.camera.aspect||1)));this.camera.near=Math.max(this.radius/10000,1e-8);this.camera.far=this.radius*100;this.camera.zoom=1;this.orbit.target.set(0,0,0);this.camera.updateProjectionMatrix();this.orbit.minDistance=this.radius*.01;this.orbit.maxDistance=this.radius*50;this.orbit.update();if(this.root)fit(this);this.dirty=true;}
 copyView(from){if(!from.root||!this.root)return;this.syncing=true;this.orbit.minDistance=this.radius*.01;this.orbit.maxDistance=this.radius*50;const ratio=this.radius/from.radius;this.camera.position.copy(from.camera.position).multiplyScalar(ratio);this.camera.up.copy(from.camera.up);this.orbit.target.copy(from.orbit.target).multiplyScalar(ratio);this.camera.zoom=from.camera.zoom;this.camera.updateProjectionMatrix();this.orbit.update();this.syncing=false;this.dirty=true;}
 setTool(tool){this.tool=tool;this.orbit.enabled=tool==='navigate';this.canvas.style.cursor=tool==='navigate'?'grab':'crosshair';}
 setRecord(record){this.record=record;this.refreshPoses?.();this.rebuildOverlays();}
 rebuildOverlays(){if(!this.root)return;disposeTree(this.overlay);this.overlay.clear();this.labels.replaceChildren();this.labelNodes=[];for(const [i,m]of this.record.markers.entries()){const el=document.createElement('button');el.className='point-label';el.textContent=(i+1)+' · '+m.label;el.title=m.label;el.setAttribute('aria-label',`Edit marker ${i+1}: ${m.label}`);el.onclick=()=>this.events.edit(this,m);this.labels.append(el);this.labelNodes.push({el,marker:m,position:vec(m.position)});}
  for(const [i,m] of this.record.measurements.entries()){
    const el=document.createElement('span');
    el.className='point-label dimension';
    el.textContent='D'+(i+1)+' · '+formatLength(m,this.record);
    const line=document.createElement('span');
    line.className='chord';
    this.labels.append(line,el);
    this.labelNodes.push({el,line,position:vec(m.a),end:vec(m.b)});
  }
 this.dirty=true;
 }
 draw(dt){if(!this.visible)return;if(this.pivot&&this.spinning){this.pivot.rotateOnWorldAxis(new T.Vector3(0,1,0),T.MathUtils.degToRad(this.speed)*dt);this.dirty=true;}this.orbit.update();if(!this.dirty)return;this.scene.updateMatrixWorld(true);this.renderMesh();
  const project=point=>{
    const world=this.space.localToWorld(point.clone()),p=world.clone().project(this.camera);
    if(this.section && this.section.distanceToPoint(world)<0)return null;
    if(Math.max(Math.abs(p.x),Math.abs(p.y),Math.abs(p.z))>1)return null;
    this.ray.setFromCamera(new T.Vector2(p.x,p.y),this.camera);
    const hit=this.ray.intersectObject(this.root,true).find(h=>!this.section||this.section.distanceToPoint(h.point)>=0);
    if(hit&&hit.point.distanceTo(world)>this.radius*.002)return null;
    return [(p.x+1)*this.host.clientWidth/2,(1-p.y)*this.host.clientHeight/2];
  };
  for(const item of this.labelNodes||[]){
    const {el,line}=item,a=project(item.position),b=line?project(item.end):a;
    el.hidden=!(a&&b);
    if(line)line.hidden=el.hidden;
    if(el.hidden)continue;
    item.a=a;item.b=b;
    const dx=b[0]-a[0],dy=b[1]-a[1];
    if(line)Object.assign(line.style,{left:a[0]+'px',top:a[1]+'px',width:Math.hypot(dx,dy)+'px',transform:'rotate('+Math.atan2(dy,dx)+'rad)'});
    const half=el.offsetWidth/2;
    item.x=Math.max(half,Math.min(this.host.clientWidth-half,a[0]+dx/2));
    item.y=Math.max(15,Math.min(this.host.clientHeight-15,a[1]+dy/2-17));
    el.style.left=item.x+'px';el.style.top=item.y+'px';
  }
 this.dirty=false;
 }
 dispose(){this.token++;this.clear();this.resizeObserver.disconnect();this.orbit.dispose();this.sculptingMaterial.matcap.dispose();this.sculptingMaterial.dispose();this.renderer.dispose();}
}

export function formatLength(m,r){
 const d=vec(m.a).distanceTo(vec(m.b));
 return r.mmPerUnit?(d*r.mmPerUnit).toFixed(1)+' mm':d.toPrecision(4)+' model units';
}

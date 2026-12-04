import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import * as T from 'three';import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
// Geometry-only test: skip image decoding. No assertion about GPU appearance is made.
globalThis.self=globalThis;globalThis.createImageBitmap=async()=>({width:1,height:1,close(){}});
const bytes=fs.readFileSync(new URL('../public/models/td-001.glb',import.meta.url));
const gltf=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
const root=gltf.scene;root.updateMatrixWorld(true);const box=new T.Box3().setFromObject(root,true),center=box.getCenter(new T.Vector3());const pivot=new T.Group(),space=new T.Group();space.position.copy(center).negate();space.add(root);pivot.add(space);
test('actual GLB parses into textured meshes',()=>{let count=0;root.traverse(o=>{if(o.isMesh){count++;assert.ok(o.geometry.attributes.position.count>0);assert.ok(o.material.map);}});assert.ok(count>0);});
test('bounding-box center stays at world origin through full rotation',()=>{for(let angle=0;angle<360;angle+=15){pivot.rotation.y=T.MathUtils.degToRad(angle);pivot.updateMatrixWorld(true);assert.ok(space.localToWorld(center.clone()).length()<1e-8);}});
test('marker coordinates round-trip through centering and rotation',()=>{const local=center.clone().add(new T.Vector3(.1,.2,.3));pivot.rotation.y=1.72;pivot.updateMatrixWorld(true);const result=space.worldToLocal(space.localToWorld(local.clone()));assert.ok(local.distanceTo(result)<1e-9);});
test('HOM2 perspective fit leaves room for rotation in portrait and landscape',async()=>{
 const {fitDistance}=await import('../src/hom2.js');
 for(const aspect of [.5,1,2]){
  const camera=new T.PerspectiveCamera(45,aspect,.001,100);
  camera.position.z=fitDistance(1,aspect);camera.updateMatrixWorld();
  for(let i=0;i<360;i++){
   const t=i*Math.PI/180;
   const p=new T.Vector3(Math.cos(t),0,Math.sin(t)).project(camera);
   assert.ok(Math.abs(p.x)<1 && Math.abs(p.z)<1);
  }
 }
});
test('display transforms leave original vertex arrays unchanged',()=>{const mesh=[];root.traverse(o=>{if(o.isMesh)mesh.push(o);});const before=mesh.map(o=>Array.from(o.geometry.attributes.position.array.slice(0,30)));pivot.rotation.y=2;pivot.updateMatrixWorld(true);mesh.forEach((o,i)=>assert.deepEqual(Array.from(o.geometry.attributes.position.array.slice(0,30)),before[i]));});

test('actual view orientation controls produce finite expected directions',async()=>{const {SpecimenView}=await import('../src/viewer.js');const {OrbitControls}=await import('three/addons/controls/OrbitControls.js');const camera=new T.OrthographicCamera(-1,1,1,-1,.01,100);const view={radius:1,camera,pivot:new T.Group(),orbit:new OrbitControls(camera,null)};for(const [name,direction]of Object.entries({front:[0,0,1],back:[0,0,-1],left:[-1,0,0],right:[1,0,0],top:[0,1,0],bottom:[0,-1,0]})){SpecimenView.prototype.orient.call(view,name);assert.ok(camera.position.toArray().every(Number.isFinite));assert.ok(camera.position.clone().normalize().applyQuaternion(view.pivot.quaternion.clone().invert()).dot(new T.Vector3(...direction))>.999);} });

test('Saved views include orbit, roll and turntable but never change source geometry',async()=>{
 const {capture,pose,validatePoses}=await import('../src/poses.js');
 const cam=new T.OrthographicCamera(),model=new T.Group();
 cam.rotation.set(.31,.72,.19);model.rotation.set(-.42,.68,.14);
 const p=validatePoses(JSON.parse(JSON.stringify({front:capture(cam,model)})));
 const front=pose(p,'front');
 assert.ok(cam.quaternion.clone().multiply(front).angleTo(model.quaternion)<1e-6);
 assert.ok(Math.abs(pose(p,'back').angleTo(front)-Math.PI)<1e-6);
 assert.ok(Math.abs(pose(p,'right').angleTo(front)-Math.PI/2)<1e-6);
 p.right=[0,0,0,1];assert.ok(pose(p,'right').angleTo(new T.Quaternion())<1e-6);
 assert.throws(()=>validatePoses({top:[0,0,0,0]}));
});

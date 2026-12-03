import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import {inspectGLB,validateRecord,distance,schema,modelAsset}from '../src/data.js';
function glb(json){let s=JSON.stringify(json);while(s.length%4)s+=' ';const b=new ArrayBuffer(20+s.length),v=new DataView(b);[0x46546c67,2,b.byteLength,s.length,0x4e4f534a].forEach((x,i)=>v.setUint32(i*4,x,true));new Uint8Array(b,20).set(new TextEncoder().encode(s));return b;}
test('included scan is complete and self-contained',()=>{const b=fs.readFileSync(new URL('../public/models/td-001.glb',import.meta.url));const j=inspectGLB(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength));assert.ok(j.meshes.length);assert.ok(j.images.length);});
test('reject truncated, external, compressed, animated data',()=>{assert.throws(()=>inspectGLB(new ArrayBuffer(0)));assert.throws(()=>inspectGLB(glb({images:[{uri:'https://example.com/private'}]})),/self-contained/);assert.throws(()=>inspectGLB(glb({extensionsUsed:['KHR_draco_mesh_compression']})),/compression/);assert.throws(()=>inspectGLB(glb({skins:[{}]})),/Animated/);});
const record={schema,fingerprint:'abc',markers:[{position:[1,2,3],label:'test',note:''}],measurements:[{a:[0,0,0],b:[3,4,0]}],metadata:{description:'neutral'},mmPerUnit:null,scaleSource:''};
test('validates exact file identity and finite coordinates',()=>{assert.equal(validateRecord(record,'abc').markers.length,1);assert.throws(()=>validateRecord(record,'xyz'),/exact GLB/);assert.throws(()=>validateRecord({...record,markers:[{position:[NaN,0,0]}]},'abc'),/marker/);assert.throws(()=>validateRecord({...record,mmPerUnit:2},'abc'),/calibration/);});
test('measurement uses original coordinates',()=>{assert.equal(distance([0,0,0],[3,4,0]),5);assert.equal(distance([100,100,100],[103,104,100]),5);});

test('model URLs accept HTTPS storage and local catalog paths',()=>{
 const base='https://travisty001.github.io/fieldwork-gallery/';
 assert.equal(modelAsset('models/test.glb',base),base+'models/test.glb');
 assert.equal(modelAsset('https://pub-example.r2.dev/models/test.glb',base),'https://pub-example.r2.dev/models/test.glb');
 for(const path of ['http://example.com/a.glb','javascript:alert(1)','//example.com/a.glb','../a.glb','https://u:p@example.com/a.glb','https://example.com/a.glb#x'])assert.throws(()=>modelAsset(path,base));
});
test('Portable specimen poses survive record import',()=>{
 const poses={front:[0,0,1,0],right:[0,1,0,0]};
 assert.deepEqual(validateRecord({...record,poses},'abc').poses,poses);
 assert.throws(()=>validateRecord({...record,poses:{back:[1,2,3]}},'abc'));
});

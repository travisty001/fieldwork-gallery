import {Vector3} from 'three';

// Each vertex sweeps a horizontal circle. Maximize its support against
// each perspective frustum plane over the complete turn, including pan.
export function safeDistance(v,aspect=v.camera.aspect){
 const c=v.camera, t=v.orbit.target, k=Math.tan(c.fov*Math.PI/360)*.98/c.zoom;
 const planes=[[1/(k*aspect),0],[-1/(k*aspect),0],[0,1/k],[0,-1/k]].map(([x,y])=>{
   const n=new Vector3(x,y,1).applyQuaternion(c.quaternion);
   return {r:Math.hypot(n.x,n.z),y:n.y,b:n.dot(t)};
 });
 v.pivot.updateMatrixWorld(true);
 let d=v.radius*.01;
 const p=new Vector3();
 for(const mesh of v.meshes){
   const a=mesh.geometry.attributes.position;
   for(let i=0;i<a.count;i++){
     p.fromBufferAttribute(a,i).applyMatrix4(mesh.matrixWorld);
     const r=Math.hypot(p.x,p.z);
     for(const n of planes)d=Math.max(d,r*n.r+p.y*n.y-n.b);
   }
 }
 return d+c.near;
}
export function fit(v,zoom=1){
 const t=v.orbit.target,c=v.camera;
 c.position.sub(t).normalize().multiplyScalar(safeDistance(v)/zoom).add(t);
 v.orbit.update();v.dirty=true;
}

// Optional, local-only webcam input. No camera frames leave this browser.
import {gestureDiagnostics} from './gesture-diagnostics.js';
const CDN='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21';
const MODEL='https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
export function mountGestures({host,getTarget,apply}){
 const panel=document.createElement('div');panel.className='gesture-panel';
 panel.innerHTML='<div class="gesture-head"><button type="button" aria-pressed="false">Hand control</button><span class="tag" role="status">OFF</span><button type="button" class="gesture-dev">Dev view ↗</button></div><div class="gesture-details" hidden><video muted playsinline autoplay aria-label="Local camera preview"></video><div><p class="hint">Index = X · Index + middle = Y · Index + middle + ring = Z. Move fingertips in any direction to rotate. Open hand or fist locks.</p><label class="gesture-sensitivity">Camera <select class="gesture-camera" aria-label="Hand tracking camera"><option value="">Automatic</option></select></label><label class="gesture-sensitivity">Rotation <input type="range" min="0.3" max="3" step="0.1" value="1"></label><label class="gesture-sensitivity">Smoothing <input class="gesture-smooth" type="range" min="0" max="0.85" step="0.05" value="0.45"></label><p class="hint gesture-message"></p></div></div>';
 host.prepend(panel);
 const button=panel.querySelector('button'),status=panel.querySelector('.tag'),details=panel.querySelector('.gesture-details'),video=panel.querySelector('video'),message=panel.querySelector('.gesture-message'),sensitivity=panel.querySelector('input'),camera=panel.querySelector('.gesture-camera');
 const debug=gestureDiagnostics();panel.querySelector('.gesture-dev').onclick=()=>{if(!debug.open()){details.hidden=false;message.textContent='Allow popups for this site, then try Dev view again.';}};
 const smooth=panel.querySelector('.gesture-smooth');
 let engine,stream,enabled=false,epoch=0,raf=0,lastTime=0,lastVideo=-1,previous=null,mode='',pinches=[],candidate='',frames=0;
 const cameraOptions={width:{ideal:480},height:{ideal:360},frameRate:{ideal:15,max:20}};
 async function cameras(selected=''){const list=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='videoinput');camera.replaceChildren(new Option('Automatic (prefer built-in webcam)',''));for(const [i,d] of list.entries())camera.add(new Option(d.label||`Camera ${i+1}`,d.deviceId));camera.value=list.some(d=>d.deviceId===selected)?selected:'';return list;}
 const show=(s,m='')=>{if(status.textContent!==s)status.textContent=s;if(message.textContent!==m)message.textContent=m;};
 function stop(){enabled=false;epoch++;cancelAnimationFrame(raf);stream?.getTracks().forEach(t=>t.stop());stream=null;video.srcObject=null;engine?.close();engine=null;previous=null;pinches=[];mode='';button.textContent='Hand control';button.setAttribute('aria-pressed','false');details.hidden=true;show('OFF');debug.update(video);}
 async function start(){
  enabled=true;const token=++epoch;button.textContent='Stop hands';button.setAttribute('aria-pressed','true');details.hidden=false;show('STARTING','Allow webcam access. Loading hand tracking…');
  try{
   if(!navigator.mediaDevices?.getUserMedia)throw Error('Camera requires HTTPS and a supported browser.');
   const requested=camera.value;let list=await cameras(requested);if(token!==epoch)return;
   const preferred=()=>list.find(d=>/easycamera|integrated|built.in|internal|facetime/i.test(d.label));
   let id=requested||preferred()?.deviceId;
   let s=await navigator.mediaDevices.getUserMedia({video:{...cameraOptions,...(id?{deviceId:{exact:id}}:{})},audio:false});
   if(token!==epoch){s.getTracks().forEach(t=>t.stop());return;}stream=s;
   list=await cameras(requested);if(token!==epoch)return;
   const actual=s.getVideoTracks()[0]?.getSettings().deviceId;
   if(!requested&&preferred()?.deviceId&&preferred().deviceId!==actual){s.getTracks().forEach(t=>t.stop());s=await navigator.mediaDevices.getUserMedia({video:{...cameraOptions,deviceId:{exact:preferred().deviceId}},audio:false});if(token!==epoch){s.getTracks().forEach(t=>t.stop());return;}stream=s;}
   camera.value=s.getVideoTracks()[0]?.getSettings().deviceId||'';video.srcObject=s;await video.play();
   show('STARTING','Loading hand tracking from '+(s.getVideoTracks()[0]?.label||'selected camera')+'…');
   const {HandLandmarker,FilesetResolver}=await import(/* @vite-ignore */ CDN+'/+esm');
   if(token!==epoch)return;
   const files=await FilesetResolver.forVisionTasks(CDN+'/wasm');
   if(token!==epoch)return;
   const detector=await HandLandmarker.createFromOptions(files,{baseOptions:{modelAssetPath:MODEL,delegate:'CPU'},runningMode:'VIDEO',numHands:2,minHandDetectionConfidence:.45,minHandPresenceConfidence:.45,minTrackingConfidence:.45});
   if(token!==epoch){detector.close();return;}engine=detector;lastTime=0;lastVideo=-1;show('READY','Open a GLB and extend one, two or three fingers.');raf=requestAnimationFrame(tick);
  }catch(e){if(token===epoch){stop();details.hidden=false;show('ERROR',e.message||'Camera initialization failed.');debug.update(video,[],'ERROR');}}
 }
 function tick(t){
  if(!enabled||!engine)return;
  raf=requestAnimationFrame(tick);
  if(document.hidden||video.readyState<2||t-lastTime<66||video.currentTime===lastVideo)return;
  if(t-lastTime>250){previous=null;candidate='';frames=0;}lastTime=t;lastVideo=video.currentTime;
  try{
   const target=getTarget();
   const result=engine.detectForVideo(video,t);const hands=result.landmarks||[];
   const ordered=hands.map((h,i)=>{
    const p=result.worldLandmarks?.[i]||h;
    const length=(a,b)=>Math.hypot(p[a].x-p[b].x,p[a].y-p[b].y,p[a].z-p[b].z);
    const straight=(a,b,c,e)=>length(a,e)/Math.max(.00001,length(a,b)+length(b,c)+length(c,e));
    const scores=[straight(5,6,7,8),straight(9,10,11,12),straight(13,14,15,16),straight(17,18,19,20)];
    const count=scores.filter(v=>v>.86).length;
    const valid=count>=1&&count<=3&&scores.every((v,j)=>j<count?v>.86:v<.82);
    const tips=[8,12,16].slice(0,Math.max(1,Math.min(3,count)));
    return {h,x:1-tips.reduce((sum,j)=>sum+h[j].x,0)/tips.length,y:tips.reduce((sum,j)=>sum+h[j].y,0)/tips.length,index:scores[0],middle:scores[1],ring:scores[2],pinky:scores[3],count,valid,pointing:valid,pinched:false,ratio:dist(h[4],h[8])/Math.max(.001,dist(h[0],h[9]))};
   });
   let command=null;
   const hand=ordered.length===1&&ordered[0].valid?ordered[0]:null;
   const axis=hand?['','X','Y','Z'][hand.count]:null;
   if(!target||!axis){previous=null;mode='';candidate='';frames=0;show(target?'LOCKED':'WAITING',target?'Extend index, index + middle, or index + middle + ring.':'Open a GLB and choose Navigate.');debug.update(video,ordered,target?'LOCKED':'WAITING',null,target,t);return;}
   if(candidate!==axis||previous?.target!==target){candidate=axis;frames=0;previous=null;}
   frames++;
   let point={x:hand.x,y:hand.y};
   if(frames>=3&&previous&&mode===axis){
    const dx=(point.x-previous.x)*video.videoWidth/Math.max(1,video.videoHeight),dy=point.y-previous.y;
    const speed=Math.hypot(dx,dy),alpha=1-Number(smooth.value);
    if(speed<.22){
     point.x=previous.x+(point.x-previous.x)*alpha;point.y=previous.y+dy*alpha;
     // Dominant screen direction: right/up positive, left/down negative.
     const delta=Math.abs(dx)>=Math.abs(dy)?dx:-dy;
     if(Math.abs(delta)>.003)apply(target,command={axis,angle:clamp(delta*alpha*Number(sensitivity.value)*6,-.2,.2)});
    }
   }
   previous={...point,target};mode=axis;show(axis+' AXIS',frames<3?'Acquiring '+hand.count+' finger gesture…':'Move right/up or left/down to rotate in place.');debug.update(video,ordered,axis+' AXIS',command,target,t);
  }catch(e){stop();details.hidden=false;show('ERROR',e.message||'Hand tracking interrupted.');debug.update(video,[],'ERROR');}
 }
 button.onclick=()=>enabled?stop():start();
 camera.onchange=()=>{if(enabled){stop();start();}};
 document.addEventListener('visibilitychange',()=>{if(document.hidden){previous=null;mode='';candidate='';frames=0;}});
 window.addEventListener('pagehide',stop);
 return {stop};
}

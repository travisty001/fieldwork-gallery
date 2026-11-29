// Optional, local-only webcam input. No camera frames leave this browser.
const CDN='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21';
const MODEL='https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
export function mountGestures({host,getTarget,apply}){
 const panel=document.createElement('div');panel.className='gesture-panel';
 panel.innerHTML='<div class="gesture-head"><button type="button" aria-pressed="false">Hand control</button><span class="tag" role="status">OFF</span></div><div class="gesture-details" hidden><video muted playsinline autoplay aria-label="Local camera preview"></video><div><p class="hint">Pinch + move to rotate · two pinches to zoom · release to lock.</p><label class="gesture-sensitivity">Sensitivity <input type="range" min="0.5" max="2" step="0.1" value="1"></label><p class="hint gesture-message"></p></div></div>';
 host.prepend(panel);
 const button=panel.querySelector('button'),status=panel.querySelector('.tag'),details=panel.querySelector('.gesture-details'),video=panel.querySelector('video'),message=panel.querySelector('.gesture-message'),sensitivity=panel.querySelector('input');
 let engine,stream,enabled=false,epoch=0,raf=0,lastTime=0,lastVideo=-1,previous=null,mode='',pinches=[];
 const show=(s,m='')=>{if(status.textContent!==s)status.textContent=s;if(message.textContent!==m)message.textContent=m;};
 function stop(){enabled=false;epoch++;cancelAnimationFrame(raf);stream?.getTracks().forEach(t=>t.stop());stream=null;video.srcObject=null;engine?.close();engine=null;previous=null;pinches=[];mode='';button.textContent='Hand control';button.setAttribute('aria-pressed','false');details.hidden=true;show('OFF');}
 async function start(){
  enabled=true;const token=++epoch;button.textContent='Stop hands';button.setAttribute('aria-pressed','true');details.hidden=false;show('STARTING','Allow webcam access. Loading hand tracking…');
  try{
   if(!navigator.mediaDevices?.getUserMedia)throw Error('Camera requires HTTPS and a supported browser.');
   const s=await navigator.mediaDevices.getUserMedia({video:{width:{ideal:480},height:{ideal:360},frameRate:{ideal:15,max:20}},audio:false});
   if(token!==epoch){s.getTracks().forEach(t=>t.stop());return;}stream=s;video.srcObject=s;await video.play();
   const {HandLandmarker,FilesetResolver}=await import(/* @vite-ignore */ CDN+'/+esm');
   if(token!==epoch)return;
   const files=await FilesetResolver.forVisionTasks(CDN+'/wasm');
   if(token!==epoch)return;
   const detector=await HandLandmarker.createFromOptions(files,{baseOptions:{modelAssetPath:MODEL,delegate:'CPU'},runningMode:'VIDEO',numHands:2,minHandDetectionConfidence:.55,minHandPresenceConfidence:.55,minTrackingConfidence:.55});
   if(token!==epoch){detector.close();return;}engine=detector;lastTime=0;lastVideo=-1;show('READY','Open a GLB and pinch to grab.');raf=requestAnimationFrame(tick);
  }catch(e){if(token===epoch){stop();details.hidden=false;show('ERROR',e.message||'Camera initialization failed.');}}
 }
 function tick(t){
  if(!enabled||!engine)return;
  raf=requestAnimationFrame(tick);
  if(document.hidden||video.readyState<2||t-lastTime<66||video.currentTime===lastVideo)return;
  lastTime=t;lastVideo=video.currentTime;
  try{
   const target=getTarget();
   const hands=engine.detectForVideo(video,t).landmarks||[];
   const ordered=hands.map(h=>({h,x:1-(h[4].x+h[8].x)/2,y:(h[4].y+h[8].y)/2})).sort((a,b)=>a.x-b.x);
   if(ordered.length!==pinches.length){pinches=[];previous=null;}
   const grabbed=ordered.filter(({h},i)=>{const ratio=dist(h[4],h[8])/Math.max(.001,dist(h[0],h[9]));return pinches[i]=ratio<(pinches[i]?.42:.30);});
   if(!target||!grabbed.length){previous=null;mode='';show(target?'READY':'WAITING',target?'Release locks the view. Pinch to grab.':'Open a GLB and choose Navigate.');return;}
   const nextMode=grabbed.length===2?'ZOOM':'ROTATE';
   const point=nextMode==='ZOOM'?{d:Math.hypot(grabbed[0].x-grabbed[1].x,grabbed[0].y-grabbed[1].y)}:grabbed[0];
   if(previous&&mode===nextMode&&previous.target===target){
    const gain=Number(sensitivity.value);
    if(nextMode==='ZOOM'&&previous.d>.03&&point.d>.03){const ratio=clamp(Math.pow(point.d/previous.d,gain),.85,1.18);if(Math.abs(ratio-1)>.012)apply(target,{zoom:ratio});}
    else if(nextMode==='ROTATE'){const dx=point.x-previous.x,dy=point.y-previous.y;if(Math.hypot(dx,dy)>.004&&Math.hypot(dx,dy)<.18)apply(target,{dx:clamp(dx*gain*5,-.25,.25),dy:clamp(dy*gain*5,-.25,.25)});}
   }
   previous={...point,target};mode=nextMode;show(nextMode,'Release pinch to hold the current pose.');
  }catch(e){stop();details.hidden=false;show('ERROR',e.message||'Hand tracking interrupted.');}
 }
 button.onclick=()=>enabled?stop():start();
 document.addEventListener('visibilitychange',()=>{if(document.hidden){previous=null;mode='';}});
 window.addEventListener('pagehide',stop);
 return {stop};
}

// Optional, local-only webcam input. No camera frames leave this browser.
import {gestureDiagnostics} from './gesture-diagnostics.js';
const CDN='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21';
const MODEL='https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
export function mountGestures({host,getTarget,apply}){
 const panel=document.createElement('div');panel.className='gesture-panel';
 panel.innerHTML='<div class="gesture-head"><button type="button" aria-pressed="false">Hand control</button><span class="tag" role="status">OFF</span><button type="button" class="gesture-dev">Dev view ↗</button></div><div class="gesture-details" hidden><video muted playsinline autoplay aria-label="Local camera preview"></video><div><p class="hint">Pinch to grab and rotate; point for precision. Two pinches zoom and roll. Open your hand to lock.</p><label class="gesture-sensitivity">Camera <select class="gesture-camera" aria-label="Hand tracking camera"><option value="">Automatic</option></select></label><label class="gesture-sensitivity">Rotation <input type="range" min="0.3" max="3" step="0.1" value="1"></label><label class="gesture-sensitivity">Zoom <input class="gesture-zoom" type="range" min="0.3" max="3" step="0.1" value="1"></label><label class="gesture-sensitivity">Smoothing <input class="gesture-smooth" type="range" min="0" max="0.85" step="0.05" value="0.45"></label><p class="hint gesture-message"></p></div></div>';
 host.prepend(panel);
 const button=panel.querySelector('button'),status=panel.querySelector('.tag'),details=panel.querySelector('.gesture-details'),video=panel.querySelector('video'),message=panel.querySelector('.gesture-message'),sensitivity=panel.querySelector('input'),camera=panel.querySelector('.gesture-camera');
 const debug=gestureDiagnostics();panel.querySelector('.gesture-dev').onclick=()=>{if(!debug.open()){details.hidden=false;message.textContent='Allow popups for this site, then try Dev view again.';}};
 const zoomGain=panel.querySelector('.gesture-zoom'),smooth=panel.querySelector('.gesture-smooth');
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
   if(token!==epoch){detector.close();return;}engine=detector;lastTime=0;lastVideo=-1;show('READY','Open a GLB and pinch to grab.');raf=requestAnimationFrame(tick);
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
    const index=straight(5,6,7,8), middle=straight(9,10,11,12),ring=straight(13,14,15,16),pinky=straight(17,18,19,20);
    return {h,x:1-h[8].x,y:h[8].y,index,middle,ring,pinky,pointing:index>.68&&[middle,ring,pinky].filter(v=>v<.88).length>=2};
   }).sort((a,b)=>a.x-b.x);
   if(ordered.length!==pinches.length){pinches=[];previous=null;}
   const grabbed=ordered.filter((hand,i)=>{hand.ratio=dist(hand.h[4],hand.h[8])/Math.max(.001,dist(hand.h[0],hand.h[9]));hand.pinched=pinches[i]=hand.ratio<(pinches[i] ? .42 : .30);return hand.pinched;});
   let command=null;
   const pointer=ordered.length===1&&ordered[0].pointing?ordered[0]:null;
   const nextMode=grabbed.length===2?'ZOOM + ROLL':grabbed.length===1&&ordered.length===1?'GRAB':pointer?'PRECISION':'LOCKED';
   if(!target||nextMode==='LOCKED'){previous=null;mode='';candidate='';frames=0;show(target?'LOCKED':'WAITING',target?'Pinch to grab, point for precision, or use two pinches.':'Open a GLB and choose Navigate.');debug.update(video,ordered,target?'LOCKED':'WAITING',null,target,t);return;}
   if(candidate!==nextMode){candidate=nextMode;frames=0;previous=null;}
   frames++;
   const center=h=>({x:1-(h.h[4].x+h.h[8].x)/2,y:(h.h[4].y+h.h[8].y)/2});
   const aspect=video.videoWidth/Math.max(1,video.videoHeight);
   let point;
   if(nextMode==='ZOOM + ROLL'){const a=center(grabbed[0]),b=center(grabbed[1]);point={d:Math.hypot((b.x-a.x)*aspect,b.y-a.y),angle:Math.atan2(b.y-a.y,(b.x-a.x)*aspect)};}
   else point=nextMode==='GRAB'?center(grabbed[0]):{x:pointer.x,y:pointer.y};
   if(frames>=2&&previous&&mode===nextMode&&previous.target===target){
    const gain=Number(sensitivity.value),alpha=1-Number(smooth.value);
    if(nextMode==='ZOOM + ROLL'&&previous.d>.06&&point.d>.06){
     const log=Math.log(point.d/previous.d),angle=Math.atan2(Math.sin(point.angle-previous.angle),Math.cos(point.angle-previous.angle));
     if(Math.abs(log)<.35&&Math.abs(angle)<.5){
      point.d=previous.d*Math.exp(log*alpha);point.angle=previous.angle+angle*alpha;
      const zoom=Math.abs(log*alpha)>.008?Math.exp(clamp(log*alpha*Number(zoomGain.value),-.12,.12)):1;
      const roll=Math.abs(angle*alpha)>.012?clamp(angle*alpha*gain,-.16,.16):0;
      if(zoom!==1||roll)apply(target,command={zoom,roll});
     }
    }else if(nextMode!=='ZOOM + ROLL'){
     const dx=point.x-previous.x,dy=point.y-previous.y,speed=Math.hypot(dx,dy);
     if(speed<.20){
      point.x=previous.x+dx*alpha;point.y=previous.y+dy*alpha;
      const k=gain*(nextMode==='PRECISION'?1.8:3+Math.min(5,speed*70));
      if(speed>.0025)apply(target,command={dx:clamp(dx*alpha*k,-.20,.20),dy:clamp(dy*alpha*k,-.20,.20)});
     }
    }
   }
   previous={...point,target};mode=nextMode;show(nextMode,frames<2?'Acquiring gesture…':nextMode==='GRAB'?'Move pinched hand to rotate. Release to lock.':nextMode==='PRECISION'?'Move fingertip for fine rotation.':'Spread hands to zoom; twist to roll.');debug.update(video,ordered,nextMode,command,target,t);
  }catch(e){stop();details.hidden=false;show('ERROR',e.message||'Hand tracking interrupted.');debug.update(video,[],'ERROR');}
 }
 button.onclick=()=>enabled?stop():start();
 camera.onchange=()=>{if(enabled){stop();start();}};
 document.addEventListener('visibilitychange',()=>{if(document.hidden){previous=null;mode='';candidate='';frames=0;}});
 window.addEventListener('pagehide',stop);
 return {stop};
}

// Diagnostic display shares the existing inference results; never starts a second camera.
const edges=[[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];
export function gestureDiagnostics(){
 let win=null,canvas,ctx,readout,history,lastState='',lastTick=0,hz=0;
 function open(){
  if(win&&!win.closed){win.focus();return true;}
  win=window.open('','fieldwork-gesture-diagnostics','popup,width=660,height=760');
  if(!win)return false;
  const d=win.document;d.open();d.write('<!doctype html><html><head><title>Fieldwork / Gesture diagnostics</title><style>body{background:#14191d;color:#e7ebed;font:14px system-ui;margin:20px}h1{font-size:20px;margin:0 0 12px}small{color:#b2bec8}canvas{width:100%;height:auto;background:#20282e;border:1px solid #44515a;border-radius:5px}pre{white-space:pre-wrap;background:#20282e;padding:12px;border:1px solid #44515a;border-radius:5px;font:13px/1.6 monospace}h2{font-size:13px;color:#e8d5a7}</style></head><body><h1>FIELDWORK / Gesture diagnostics</h1><small>Mirrored camera · raw landmarks · interpreted commands</small><canvas width="480" height="360"></canvas><h2>LIVE STATE</h2><pre id="readout">Enable Hand control on the bench.</pre><h2>RECENT STATE CHANGES</h2><pre id="history"></pre></body></html>');d.close();
  canvas=d.querySelector('canvas');ctx=canvas.getContext('2d');readout=d.querySelector('#readout');history=d.querySelector('#history');lastState='';lastTick=0;hz=0;return true;
 }
 function update(video,hands=[],state='OFF',command=null,target=null,t=0){
  if(!win||win.closed)return;
  if(t&&lastTick&&t>lastTick)hz=hz?hz*.8+200/(t-lastTick):1000/(t-lastTick);if(t)lastTick=t;
  const w=video.videoWidth||480,h=video.videoHeight||360;
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
  ctx.clearRect(0,0,w,h);
  if(video.readyState>=2&&video.srcObject){ctx.save();ctx.translate(w,0);ctx.scale(-1,1);ctx.drawImage(video,0,0,w,h);ctx.restore();}
  for(const hand of hands){
   const xy=i=>[(1-hand.h[i].x)*w,hand.h[i].y*h];
   ctx.strokeStyle=hand.pinched?'#e8d5a7':'#9ac9ff';ctx.lineWidth=2;
   for(const [a,b] of edges){ctx.beginPath();ctx.moveTo(...xy(a));ctx.lineTo(...xy(b));ctx.stroke();}
   for(let i=0;i<21;i++){ctx.beginPath();ctx.arc(...xy(i),i===4||i===8?5:3,0,Math.PI*2);ctx.fillStyle=i===4||i===8?'#fff':'#9ac9ff';ctx.fill();}
   if(hand.pointing){const [x,y]=xy(8);ctx.strokeStyle='#fff';ctx.beginPath();ctx.arc(x,y,11,0,Math.PI*2);ctx.stroke();}ctx.setLineDash([4,3]);ctx.beginPath();ctx.moveTo(...xy(4));ctx.lineTo(...xy(8));ctx.stroke();ctx.setLineDash([]);
   ctx.font='bold 14px monospace';ctx.fillStyle='#fff';ctx.fillText(hand.pinched?'PINCHED':hand.pointing?'POINTING':'OPEN',Math.max(4,Math.min(w-75,hand.x*w)),Math.max(16,hand.y*h-15));
  }
  const lines=['STATE: '+state,'Hands: '+hands.length+' | Inference: '+(t?hz.toFixed(1)+' Hz':'—'),'Target: '+(target?('View '+(target.index?'B':'A')):'None'),'COMMAND: '+(command?(command.zoom?'ZOOM ×'+command.zoom.toFixed(3)+'  ROLL '+((command.roll||0)*180/Math.PI).toFixed(2)+'°':'YAW '+(command.dx*180/Math.PI).toFixed(2)+'°  PITCH '+(command.dy*180/Math.PI).toFixed(2)+'°'):'None / hold')];
  for(const [i,hand] of hands.entries())lines.push('', 'Hand '+(i+1)+' (screen order): '+(hand.pinched?'PINCHED':hand.pointing?'POINTING':'OPEN'),'Pinch ratio: '+hand.ratio.toFixed(3)+' | engage < 0.30 / release ≥ 0.42','Index tip X/Y: '+hand.x.toFixed(3)+' / '+hand.y.toFixed(3),'Index straightness: '+hand.index.toFixed(2)+' | Other fingers: '+[hand.middle,hand.ring,hand.pinky].map(v=>v.toFixed(2)).join(' / '));
  readout.textContent=lines.join('\n');
  if(state!==lastState){lastState=state;history.textContent=(new Date().toLocaleTimeString()+'  '+state+'\n'+history.textContent).split('\n').slice(0,9).join('\n');}
 }
 return {open,update};
}

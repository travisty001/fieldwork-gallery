import {fit,safeDistance} from './fit.js';
import {formatLength} from './viewer.js';
import {plate} from './plate.js';
import {installPlates} from './poses.js';
import './style.css';
import {syncSection,installTools} from './inspection.js';
import {mountGestures} from './gesture.js';
import {Vector3} from 'three';
import {SpecimenView} from './viewer.js';
import {schema,inspectGLB,distance,compatibleRecord,savedValue,safeAsset,modelAsset,saveDownload} from './data.js';
const $=id=>document.getElementById(id), views=[], records=new Map();let catalog=[],defaultSpecimen=null,active=0,comparing=false,tool='navigate',pending=null,editing=null,syncing=false;
const state={azimuth:38,elevation:32,strength:2.65,ambient:.95,opposing:.25};
let preset='neutral';
const presets={neutral:[38,32,2.65,.95,.25],raking:[80,8,3.9,.35,0],contrast:[58,24,3.25,.25,0],soft:[35,35,1.3,1.75,.4],silhouette:[180,0,0,0,0]};
function restore(v){
 if(!v?.root)return;
 let saved;
 try{saved=JSON.parse(savedValue(localStorage,'hom:view:',v.fingerprint,v.entry));}catch{}
 v.reset();
 if(saved){
   v.pivot.quaternion.fromArray(saved.rotation);
   v.orbit.target.fromArray(saved.target);
   v.camera.position.fromArray(saved.eye);
   v.orbit.update();
   fit(v,saved.zoom);
   Object.assign(state,saved.light);
   preset=saved.preset;
   $('surface').value=saved.surface;
   applyLight();
 }else $('presets').firstChild.click();
}
$('fit-rotation').onclick=()=>{const v=current();if(v?.root){v.orbit.target.set(0,0,0);v.orbit.update();fit(v);}};
$('restore-default').onclick=()=>{restore(current());updateRotation();};
$('save-default').onclick=()=>{
 const v=current();if(!v?.root)return;
 const zoom=safeDistance(v)/v.camera.position.distanceTo(v.orbit.target);
 const saved={rotation:v.pivot.quaternion.toArray(),target:v.orbit.target.toArray(),eye:v.camera.position.toArray(),zoom:Math.min(1,zoom),light:state,preset,surface:$('surface').value};
 try{
   localStorage.setItem('hom:view:'+v.fingerprint,JSON.stringify(saved));
   $('default-status').textContent=v.entry.title+(zoom>1.0001?' · Saved with zoom reduced for rotation.':' · Default saved on this device.');
 }catch{$('default-status').textContent='Storage unavailable. Default was not saved.';}
};
$('plate').onclick=()=>{const v=current();if(v?.record)plate(v,preset,$('surface').value,state,notice);};
$('tool-done').onclick=()=>setTool('navigate');
const fieldNames={description:'Description',provenance:'Provenance / locality',acquisition:'Acquisition details',measurements:'Reported dimensions',scan:'Scan information',observations:'Visible observations',uncertainty:'Uncertainty / interpretation'};
function notice(s){$('notice').textContent=s;}
function current(){return views[active];}
function persist(v){if(!v.record)return;records.set(v.fingerprint,v.record);try{localStorage.setItem('fieldwork:'+v.fingerprint,JSON.stringify(v.record));}catch{notice('Browser storage is unavailable or full. Export your JSON to preserve these notes.');}for(const other of views)if(other!==v&&other.fingerprint===v.fingerprint){other.record=v.record;other.setRecord(v.record);}}
function setActive(i){syncSection(views[i]);if(active!==i)pending=null;active=i;for(const v of views)v.plates.hidden=v.index!==i;$('active').value=String(i);views.forEach((v,j)=>v.element.classList.toggle('active',i===j));renderRecord();}
function applyLight(){for(const v of views){v.light(state);v.surface(preset==='silhouette'?'silhouette':$('surface').value);}for(const [k]of Object.entries(state)){const slider=$('light-'+k);if(slider){slider.value=state[k];$('value-'+k).value=state[k]+(['azimuth','elevation'].includes(k)?'°':'');}}$('light-direction').style.transform=`rotate(${state.azimuth-45}deg)`;document.querySelectorAll('#presets button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.preset===preset)));}
for(const [name,values]of Object.entries(presets)){const b=document.createElement('button');b.textContent={neutral:'Examine · balanced light',raking:'Relief · low side light',contrast:'Texture · deep shadows',soft:'Overall form · soft fill',silhouette:'Outline · silhouette'}[name];b.dataset.preset=name;b.onclick=()=>{$('surface').value='original';preset=name;Object.keys(state).forEach((k,i)=>state[k]=values[i]);applyLight();};$('presets').append(b);}
for(const [key,title,max,step]of [['azimuth','Azimuth',360,1],['elevation','Elevation',90,1],['strength','Key strength',6,.05],['ambient','Ambient fill',3,.05],['opposing','Opposing light',6,.05]]){const label=document.createElement('label');label.className='slider';label.innerHTML=`${title}<output id="value-${key}"></output><input id="light-${key}" aria-label="${title}" type="range" min="0" max="${max}" step="${step}">`;label.querySelector('input').oninput=e=>{state[key]=Number(e.target.value);preset='custom';applyLight();};$('light-sliders').append(label);}
$('surface').onchange=()=>{if(preset==='silhouette')preset='custom';applyLight();};
function cameraChanged(v){if(syncing||!comparing||!$('linked').checked)return;syncing=true;for(const other of views)if(other!==v)other.copyView(v);syncing=false;}
function makeView(index){const section=document.createElement('section');section.className='view';section.innerHTML=`<div class="view-header"><span class="view-label">${index?'B':'A'}</span><select aria-label="Specimen ${index?'B':'A'}"></select><label class="button">Open GLB<input class="local-file" type="file" accept=".glb" hidden></label></div><div class="viewport"><div class="view-status" role="status">Choose a specimen or open a local GLB.</div><div class="labels"></div><div class="view-meta">PERSPECTIVE</div><div class="axis-hint">Y ↑ / +Z FRONT</div></div><div class="view-controls"><div class="plate-controls"><div class="orientation"></div></div><div class="rotation"><button class="spin" aria-pressed="false">▶ Rotate</button><label>Speed <output class="speed-value">8°/s</output><input class="speed" aria-label="Rotation speed" type="range" min="1" max="30" value="8"></label><button class="reverse" aria-label="Reverse rotation direction">↻ CW</button><button class="reset">Reset</button></div></div>`;$('views').append(section);
 let v;try{v=new SpecimenView(section.querySelector('.viewport'),index,{camera:cameraChanged,active:i=>{if(active!==i)setActive(i);},pick:surfacePick,edit:openMarker});}catch(e){section.querySelector('.view-status').textContent='WebGL 2 could not start. Enable hardware acceleration or try a compatible browser.';notice(e.message);throw e;}v.element=section;v.select=section.querySelector('select');v.select.add(new Option('Choose specimen…',''));for(const s of catalog)v.select.add(new Option(`${s.title} · ${s.longestAxisIn} in · ${s.id}`,s.id));
 v.select.onchange=()=>{const s=catalog.find(s=>s.id===v.select.value);if(s)loadCatalog(v,s);};section.querySelector('.local-file').onchange=async e=>{const file=e.target.files[0];if(file){if(!/\.glb$/i.test(file.name)){v.say('Unsupported format. Choose a self-contained .glb file.',true);return;}try{await loadBuffer(v,await file.arrayBuffer(),{id:file.name,title:file.name,description:'Local scan. This file has not been uploaded.',uncertainty:'Identification not established.'});v.select.value='';}catch(err){v.say(err.message,true);}e.target.value='';}};
 installPlates(v,()=>setActive(index),()=>comparing&&$('linked').checked?views.filter(o=>o.root):[v],persist,updateRotation,notice);
 v.plates=section.querySelector('.plate-controls');
 v.plates.hidden=index!==active;
 $('poses').append(v.plates);
 section.querySelector('.spin').onclick=()=>{setActive(index);if(!v.root)return;if(tool!=='navigate')setTool('navigate');v.spinning=!v.spinning;if(comparing&&$('linked').checked)for(const o of views){o.spinning=v.spinning;o.speed=v.speed;}updateRotation();};
 section.querySelector('.speed').oninput=e=>{v.speed=Math.sign(v.speed)*Number(e.target.value);if(comparing&&$('linked').checked)views.forEach(o=>o.speed=v.speed);updateRotation();};section.querySelector('.reverse').onclick=()=>{v.speed=-v.speed;if(comparing&&$('linked').checked)views.forEach(o=>o.speed=v.speed);updateRotation();};
 section.querySelector('.reset').onclick=()=>{setActive(index);v.reset();if(comparing&&$('linked').checked)for(const o of views){o.reset();o.copyView(v);}updateRotation();};views.push(v);v.setTool(tool);v.light(state);return v;
}
function updateRotation(){for(const v of views){const b=v.element.querySelector('.spin');b.textContent=v.spinning?'Ⅱ Pause':'▶ Rotate';b.setAttribute('aria-pressed',String(v.spinning));v.element.querySelector('.speed').value=Math.abs(v.speed);v.element.querySelector('.speed-value').value=Math.abs(v.speed)+'°/s';v.element.querySelector('.reverse').textContent=v.speed<0?'↺ CCW':'↻ CW';}}
async function fingerprint(buffer){if(!crypto.subtle)throw Error('Secure file fingerprinting needs localhost or HTTPS. Serve this gallery on localhost or GitHub Pages.');return [...new Uint8Array(await crypto.subtle.digest('SHA-256',buffer))].map(x=>x.toString(16).padStart(2,'0')).join('');}
async function loadBuffer(v,buffer,entry,request){const seq=request??(v.request=(v.request||0)+1);if(request===undefined){v.token++;v.abort?.abort();}v.say('Checking scan…');try{inspectGLB(buffer);const hash=await fingerprint(buffer);if(v.request!==seq)return;const ok=await v.load(buffer,hash);if(!ok||v.request!==seq)return;entry=catalog.find(s=>s.sha256===hash)??entry;
 if(entry.sha256&&entry.sha256!==hash)entry={title:entry.title+' (unverified file)',id:entry.id};v.fingerprint=hash;v.entry=entry;let record=records.get(hash);if(!record){try{const stored=savedValue(localStorage,'fieldwork:',hash,entry);if(stored)record=compatibleRecord(JSON.parse(stored),hash,entry);}catch{notice('Saved browser record could not be read; the scan is still available.');}}
 if(!record){const metadata={};for(const key of Object.keys(fieldNames))metadata[key]=entry[key]||'';record={schema,fingerprint:hash,markers:[],measurements:[],metadata,mmPerUnit:null,scaleSource:''};}
 const measured=entry.sha256===hash && entry.maxSpanUnits>0;
 v.meta.classList.toggle('measured',measured);
 if(measured){
   v.meta.textContent=entry.measurements;
   if(!record.metadata.measurements || record.metadata.measurements==='Not supplied') record.metadata.measurements=entry.measurements;
   if(record.mmPerUnit==null){
     record.mmPerUnit=entry.longestAxisIn*25.4/entry.maxSpanUnits;
     record.scaleSource='Owner measurement · '+entry.measurements+' · maximum vertex distance';
   }
 }
 records.set(hash,record);v.record=record;v.setRecord(record);if(v===current())syncSection(v);pending=null;$('default-status').textContent='';restore(v);if(comparing&&$('linked').checked){const other=views.find(o=>o!==v&&o.root);if(other){v.copyView(other);v.spinning=other.spinning;v.speed=other.speed;}}updateRotation();setActive(v.index);notice(`Opened ${entry.title}. Scale ${record.mmPerUnit?'calibrated':'unknown'}; model coordinates do not imply anatomy.`);
 }catch(err){if(v.request===seq){v.say(`${err.message}${v.root?' Previous scan remains displayed.':''}`,true);notice('Scan could not be opened. Choose another file or retry the catalog selection.');}}
}
async function loadCatalog(v,entry){const seq=v.request=(v.request||0)+1;v.token++;v.abort?.abort();v.abort=new AbortController();v.say('Loading scan…');try{const r=await fetch(modelAsset(entry.file),{signal:v.abort.signal,credentials:"omit"});if(!r.ok)throw Error(`Download failed (HTTP ${r.status}). Check the catalog model URL and storage access.`);const buffer=await r.arrayBuffer();if(v.request===seq)await loadBuffer(v,buffer,entry,seq);}catch(e){if(v.request===seq&&e.name!=='AbortError')v.say(e.message,true);}}
function toggleComparison(on){comparing=on;if(on&&!views[1])makeView(1);$('views').classList.toggle('compare',on);if(views[1]){views[1].element.hidden=!on;views[1].visible=on;if(!on)views[1].spinning=false;}$('single').setAttribute('aria-pressed',String(!on));$('compare').setAttribute('aria-pressed',String(on));$('active').options[1].disabled=!on;$('linked').disabled=!on;if(!on)setActive(0);if(on)notice('Open a second GLB in view B. Linked views match camera angles and rotation; each model is fitted independently, not at a shared physical scale.');if(on&&$('linked').checked&&views[0]?.root&&views[1]?.root){views[1].copyView(views[0]);views[1].spinning=views[0].spinning;views[1].speed=views[0].speed;}views.forEach(v=>v.resize());updateRotation();applyLight();}
$('single').onclick=()=>toggleComparison(false);$('compare').onclick=()=>toggleComparison(true);$('active').onchange=e=>setActive(Number(e.target.value));$('linked').onchange=()=>{if($('linked').checked){const v=current();cameraChanged(v);for(const o of views)if(o!==v&&o.root&&v.root){o.spinning=v.spinning;o.speed=v.speed;o.dirty=true;}updateRotation();}};
$('fullscreen').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else if($('workbench').requestFullscreen)await $('workbench').requestFullscreen();else throw Error('Fullscreen is unavailable in this browser.');}catch(e){notice(e.message);}};
function setTool(t){
 $('tool-status').hidden=t==='navigate';
 $('tool-message').textContent=t==='measure'?'Tap first endpoint':'Tap a landmark';
tool=t;pending=null;views.forEach(v=>{v.setTool(t);if(t!=='navigate')v.spinning=false;});updateRotation();for(const [id,name]of [['observe','navigate'],['annotate','annotate'],['measure','measure']])$(id).setAttribute('aria-pressed',String(t===name));$('tool-help').textContent=t==='navigate'?'Drag to orbit · pinch / wheel to zoom · two fingers / right-drag to pan.':t==='annotate'?'Tap a visible surface to place a marker. Rotation pauses during placement.':'Tap two visible surface points. The result is a straight-line distance. Use Navigate to change the view.';}
for(const [id,mode] of [["observe","navigate"],["annotate","annotate"],["measure","measure"]]){
 $(id).onclick=()=>{
  setTool(mode);
  const panel=$(id).closest("details");
  panel.open=false;
  panel.querySelector("summary").focus({preventScroll:true});
 };
}
function surfacePick(v,position){if(!v.record)return;if(tool==='annotate')openMarker(v,{position,label:'',note:''});if(tool==='measure'){if(!pending||pending.view!==v){pending={view:v,position};$('tool-message').textContent='Tap second endpoint';notice('First point selected. Tap the second point on this specimen.');}else{v.record.measurements.push({id:crypto.randomUUID(),a:pending.position,b:position});pending=null;$('tool-message').textContent='Tap first endpoint';persist(v);v.setRecord(v.record);renderRecord();notice('Straight-line measurement saved.');}}}
function openMarker(v,m){setActive(v.index);editing={v,m};$('marker-label').value=m.label;$('marker-note').value=m.note;$('dialog-title').textContent=m.id?'Edit marker':'New marker';$('marker-dialog').showModal();$('marker-label').focus();}
$('marker-dialog').addEventListener('close',()=>{if($('marker-dialog').returnValue!=='save'||!editing)return;const {v,m}=editing;const entry={...m,id:m.id||crypto.randomUUID(),label:$('marker-label').value.trim()||'Unlabelled observation',note:$('marker-note').value.trim()};const index=v.record.markers.findIndex(x=>x.id===entry.id);if(index<0)v.record.markers.push(entry);else v.record.markers[index]=entry;persist(v);v.setRecord(v.record);renderRecord();editing=null;});
for(const [key,title]of Object.entries(fieldNames)){const label=document.createElement('label');label.className='field '+(['description','observations','uncertainty'].includes(key)?'wide':'');label.textContent=title;const el=document.createElement('textarea');el.rows=['observations','uncertainty'].includes(key)?3:2;el.name=key;el.maxLength=20000;label.append(el);$('record-fields').append(label);}
function empty(host,text){const p=document.createElement('p');p.className='empty';p.textContent=text;host.append(p);}
function renderRecord(){const v=current(),r=v?.record;$('record-title').textContent=v?.entry ? [v.entry.title,v.entry.measurements].filter(Boolean).join(' · ') : 'Specimen record';$('markers').replaceChildren();$('measurements').replaceChildren();$('images').replaceChildren();$('marker-count').textContent=`${r?.markers.length||0} MARKERS`;for(const el of $('metadata').elements)el.disabled=!r;for(const id of ['plate','export','save-scale','calibration','scale-source','annotate','measure'])$(id).disabled=!r;
 for(const key of Object.keys(fieldNames))$('metadata').elements.namedItem(key).value=r?.metadata[key]||'';$('calibration').value=r?.mmPerUnit||'';$('scale-source').value=r?.scaleSource||'';
 $('scale-summary').textContent=r?.mmPerUnit?'Straight-line distances · '+r.scaleSource:'Uncalibrated · model units';
 if(!r)return;
 if(!r.markers.length)empty($('markers'),'No observations yet. Place a marker on the surface to start a documented observation.');
 r.markers.forEach((m,i)=>{const row=document.createElement('div');row.className='entry';const n=document.createElement('span');n.className='entry-number';n.textContent=String(i+1).padStart(2,'0');const body=document.createElement('div');body.className='entry-content';const title=document.createElement('strong');title.textContent=m.label;const note=document.createElement('p');note.textContent=m.note||'No additional note.';body.append(title,note);const edit=document.createElement('button');edit.textContent='Edit';edit.onclick=()=>openMarker(v,m);const remove=document.createElement('button');remove.textContent='Remove';remove.setAttribute('aria-label','Remove marker '+(i+1));remove.onclick=()=>{v.record.markers=v.record.markers.filter(x=>x.id!==m.id);persist(v);v.setRecord(v.record);renderRecord();};row.append(n,body,edit,remove);$('markers').append(row);});
 if(!r.measurements.length)empty($('measurements'),'No measurements. Unknown scale is reported in model units.');
 r.measurements.forEach((m,i)=>{const row=document.createElement('div');row.className='entry';const body=document.createElement('div');body.className='entry-content';const strong=document.createElement('strong');strong.textContent='D'+(i+1)+' · '+formatLength(m,r);const note=document.createElement('p');note.textContent=r.mmPerUnit?'User-calibrated · '+r.scaleSource:'Uncalibrated · no physical size inferred';body.append(strong,note);const remove=document.createElement('button');remove.textContent='Remove';remove.onclick=()=>{r.measurements=r.measurements.filter(x=>x.id!==m.id);persist(v);v.setRecord(r);renderRecord();};row.append(body,remove);$('measurements').append(row);});
 for(const item of v.entry.images||[]){try{const figure=document.createElement('figure'),a=document.createElement('a'),img=document.createElement('img'),cap=document.createElement('figcaption');a.href=safeAsset(item.src);a.target='_blank';a.rel='noopener';img.src=a.href;img.alt=item.caption||'Supporting image';img.loading='lazy';img.onerror=()=>{cap.textContent='Supporting image unavailable.';};cap.textContent=item.caption||'';a.append(img);figure.append(a,cap);$('images').append(figure);}catch{notice('An invalid supporting-image path was skipped.');}}
}
$('metadata').oninput=e=>{const v=current();if(v.record&&e.target.name){v.record.metadata[e.target.name]=e.target.value;persist(v);}};
$('metadata').onsubmit=e=>{e.preventDefault();const v=current();for(const key of Object.keys(fieldNames))v.record.metadata[key]=$('metadata').elements.namedItem(key).value;persist(v);notice('Record saved in this browser. Export JSON for a portable backup.');};
$('save-scale').onclick=()=>{const v=current(),text=$('calibration').value.trim(),source=$('scale-source').value.trim(),n=Number(text);if(text&&(!Number.isFinite(n)||n<=0||!source)){notice('Enter a positive millimetres-per-unit factor and its verification source, or leave the factor blank for unknown scale.');return;}v.record.mmPerUnit=text?n:null;v.record.scaleSource=source;v.setRecord(v.record);persist(v);renderRecord();notice(text?'User-supplied calibration applied. Scan accuracy and endpoint placement still limit measurement accuracy.':'Calibration removed. Distances use model units.');};
$('export').onclick=()=>{const v=current();saveDownload({...v.record,specimenId:v.entry.id,coordinateSystem:'Original GLB scene coordinates, before display centering and rotation',exportedAt:new Date().toISOString()},`${v.entry.id.replace(/[^a-z0-9_-]/gi,'_')}-record.json`);};
$('import').onchange=async e=>{const file=e.target.files[0],v=current();if(!file)return;try{if(!v?.record)throw Error('Open the matching GLB before importing a record.');if(file.size>5e6)throw Error('Record exceeds the 5 MB import limit.');const record=compatibleRecord(JSON.parse(await file.text()),v.fingerprint,v.entry);if(!confirm('Replace this specimen’s current browser notes, saved views and calibration with the imported record? Export first if you need to keep both.'))return;pending=null;v.record=record;persist(v);v.setRecord(record);v.reset();updateRotation();renderRecord();notice('Record imported and matched to the exact scan fingerprint.');}catch(err){notice(err.message);}finally{e.target.value='';}};
let last=0;function frame(t){requestAnimationFrame(frame);const dt=last?Math.min((t-last)/1000,.1):0;last=t;if(document.hidden)return;views.forEach(v=>v.draw(dt));}requestAnimationFrame(frame);
async function init(){
try{const response=await fetch('./specimens.json',{cache:'no-cache'});if(!response.ok)throw Error(`Catalog unavailable (${response.status}). Open a local GLB to continue.`);const data=await response.json();catalog=Array.isArray(data.specimens)?data.specimens:[];defaultSpecimen=data.defaultSpecimen;if(catalog.some(s=>typeof s.id!=='string'||typeof s.file!=='string'||typeof s.title!=='string'))throw Error('Invalid specimen catalog.');}catch(e){notice(e.message);catalog=[];}
installTools(current,notice);
try{const v=makeView(0);setActive(0);toggleComparison(false);applyLight();const entry=catalog.find(s=>s.id===defaultSpecimen)||catalog[0];if(entry){v.select.value=entry.id;await loadCatalog(v,entry);}}catch(e){notice('3D initialization failed: '+e.message);document.querySelectorAll('main button, main input, main select, main textarea').forEach(el=>el.disabled=true);}
}
mountGestures({
 host:document.querySelector('.lighting'),
 getTarget:()=>{const v=current();return tool==='navigate'&&v?.root&&!$('marker-dialog').open?v:null;},
 apply:(v,g)=>{
  const linked=comparing&&$('linked').checked;
  const targets=linked?views.filter(o=>o.root):[v];
  for(const o of targets)o.spinning=false;
  if(g.axis&&Number.isFinite(g.angle)){
   const axis={X:new Vector3(1,0,0),Y:new Vector3(0,1,0),Z:new Vector3(0,0,1)}[g.axis];
   if(axis)for(const o of targets)o.pivot.rotateOnWorldAxis(axis,g.angle);

  }
  for(const o of targets)o.dirty=true;
  updateRotation();
 }
});
const dock=$('dock');
new ResizeObserver(()=>document.documentElement.style.setProperty('--dock-height',dock.offsetHeight+'px')).observe(dock);
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&!document.getElementById('trace-dialog')&&!$('marker-dialog').open){
  const panel=dock.querySelector(':scope > details[open]');
  if(panel){panel.open=false;panel.querySelector('summary').focus();}
 }
});
init();
// Small read-only diagnostic surface for repeatable browser QA.
window.fieldworkDiagnostics=()=>views.map(v=>({loaded:!!v.root,fingerprint:v.fingerprint,center:v.center?.toArray(),rotation:v.pivot?.rotation.y,orthographic:!!v.camera.isOrthographicCamera,markers:v.record?.markers.length,measurements:v.record?.measurements.length,meshCount:v.meshes?.length}));

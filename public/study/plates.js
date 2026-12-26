const $ = id => document.getElementById(id);
const player = $('film');
const el = (tag, parent, text, cls) => {
  const n = document.createElement(tag);
  if (text) n.textContent = text;
  if (cls) n.className = cls;
  parent.append(n);
  return n;
};
const link = (p, text, href) => {
  const a = el('a', p, text);
  a.href = href;
  return a;
};
const img = (p, url, alt, eager = false) => {
  const image = el('img', p);
  image.loading = eager ? 'eager' : 'lazy';
  image.alt = alt;
  image.src = url;
  return image;
};
let data, study, index, current, sets, gallery, photo;
let useFallback = false;
const modelName = id => data.models.find(m => m.id === id).title;
const fwURL = (point = '') => '../?specimen=' + study.id + '&study=' + point;
const shot = name => study.id + '/' + name;
const setHash = () => history.replaceState(null, '', '#' + study.id + (current ? '/' + (current+1) : ''));
const titles = ['Full orbit','Original texture','Sculpting matcap','Moving rake','Surface normals','Wireframe','Section sweep'];
const key = i => i > 0 && i < 5 ? study.marks[i-1] : null;
function selectClip(i, play = false) {
  current = i;
  const clip = study.clips[i];
  const mark = key(i);
  player.pause();
  player.poster = shot(i===5 ? 'mesh.jpg' : 'poster'+i+'.jpg');
  player.src = useFallback && clip.alternate ? clip.alternate : clip.src;
  player.setAttribute('aria-label', study.title+' / '+titles[i]+(mark?' / '+mark.label:''));
  $('direct').href = clip.src;
  $('clips').querySelectorAll('button').forEach((button, j) => {
    button.setAttribute('aria-pressed', String(i === j));
    button.firstChild.textContent = i === j ? '▶' : '0'+(j+1);
  });
  const caption = $('caption');
  caption.replaceChildren();
  el('strong',caption,mark ? mark.key+' · '+mark.label : titles[i]);
  if (mark) {
    link(caption, 'Locate in 3D ↗', fwURL(mark.key));
    el('span',caption,mark.note,'cue');
  }
  else caption.append([study.orbit[1],null,null,null,null,'Near-side triangles around A. The unfiltered view is in the plates.','The cut hides triangles. Only the captured surface is shown.'][i]);
  setHash();
  if (play) player.play().catch(() => {});
}
player.addEventListener('ended',()=>{
  if ($('advance').checked && current<6) selectClip(current+1,true);
});
player.addEventListener('error',()=>{
  if (!player.error || !study) return;
  const clip=study.clips[current];
  if (!useFallback && clip.alternate && player.canPlayType('video/webm; codecs="av01.0.05M.08"')) {
    useFallback = true;
    selectClip(current,true);
    return;
  }
  $('caption').textContent='Video could not load. Open the MP4 directly or try again.';
});
function renderPlaylist() {
  $('clips').replaceChildren();
  study.clips.forEach((clip,i)=>{
    const btn = el('button',$('clips'),'', 'take');
    el('span',btn,'0'+(i+1),'counter');
    const mark = key(i);
    const title = el('span',btn,mark?mark.key+' · '+mark.label:titles[i]);
    el('small',title,mark?titles[i]:i===0?study.orbit[0]:i===5?'Mesh around A':'X plane through the scan');
    el('span',btn,'0:'+String(clip.seconds).padStart(2,'0'),'duration');
    btn.onclick=()=>{
      selectClip(i,true);
      if(player.getBoundingClientRect().top<0) $('theater').scrollIntoView();
    };
  });
}
function renderMarks() {
  $('marks').replaceChildren();
  study.marks.forEach((m,i)=>{
    const part = el('article',$('marks'),'','mark');
    const picture = el('button',part);
    img(picture,shot(m.key+'-original.jpg'),m.label+' · open the color and matte pair');
    picture.onclick=()=>openPhoto(sets['Close-ups'].images,2*i);
    const copy=el('div',part);
    const title=el('h3',copy);
    el('span',title,m.key);title.append(m.label);
    el('p',copy,study.findings[i]);
    const actions=el('nav',copy);
    const play=el('button',actions,'Play clip');
    play.onclick=()=>{selectClip(i+1,true);$('theater').scrollIntoView()};
    link(actions,'Locate in 3D ↗',fwURL(m.key));
  });
}
function plateSets(){
 const p=(file,label,wide=false)=>({src:shot(file+'.jpg'),label,wide});
 const side=study.subject;
 const pair=[study.id,study.compare].sort().join('-');
 const set=(desc,images,cols=3)=>({desc,images,cols});
 const axis=type=>data.names.map((name,i)=>p(type+i,name));
 const all={
  'Surface':set('Matched views around A and B in the '+side+' view. Compare the scan color with neutral shading. Matcap and normals show changes in slope. Wireframe is a tighter view of A with all edges visible.',[
   p('colors','Original texture'),p('matte','Neutral matte'),p('clay','Sculpting matcap'),
   p('normals','Surface normals'),p('wire','Wireframe · all edges'),p('silhouette','Silhouette · full outline')]),
  'Lighting':set('The two 8° keys use one camera position. Follow the change in shadow at the rim. The overhead and rim views show the full outline.',[
   p('left','Rake left · 8°'),p('right','Rake right · 8°'),p('studio','Three-point'),
   p('matte','Catalog'),p('overhead','Overhead'),p('rim','Rim light')]),
  'Close-ups':set('Each row shows one point in color and in three-point neutral matte. The camera is centered on the same 3D position in both images.',
   study.marks.flatMap(m=>[p(m.key+'-original',m.key+' · '+m.angle+' · Texture'),p(m.key+'-matte',m.key+' · '+m.angle+' · Matte')]),2),
  'Angles':set('The first seven views use Fieldwork’s scan axes. Two additional angles show the opposite slope and the underside. The views are independently framed.',axis('original')),
  'Matcap angles':set('These nine views repeat the same angles without the photographic texture. Highlights are part of the matcap.',axis('clay')),
  'Sections':set('Each row shows both sides of the centered plane. These are clipped exterior surfaces. The scan contains no internal imaging.',
     ['X','Y','Z'].flatMap(a=>[p('cut'+a,a+' · Positive side'),p('cut'+a+'f',a+' · Flipped')]),2),
  'Measurements':set('A and B are joined by a straight chord. The magnetic outline follows the main projected perimeter in '+study.trace+'. The last plate is a clean three-quarter view.',[
   p('plate','Annotated Fieldwork plate',true),p('pair','Opposing rakes · matched framing',true),
   {src:shot('outline.png'),label:'Magnetic outline · '+study.trace,wide:true},p('clean','Three-quarter · high resolution',true)],2),
  'Compare':set(study.comparison+' The two models are fitted independently.', ['Three-point matte','Silhouette','Oblique matcap'].map((label,i)=>({src:pair+'-'+i+'.jpg',label,wide:true})),1)
 };
 if(study.id==='TD-001') all['8K loupe']=set(study.extra,[
    p('texture-left','Original, legacy and current · left key',true),p('texture-right','Original, legacy and current · right key',true),
    {src:shot('loupe.png'),label:'Unlit atlas crops · 128 × 128 px',wide:true}],1);
 return all;
}
function showSet(name){
  for(const b of $('tabs').children)b.setAttribute('aria-pressed',String(b.textContent===name));
  const {desc,images,cols}=sets[name];
  $('context').textContent=desc;
  const grid=$('grid');grid.replaceChildren();grid.className=cols===2?'two':cols===1?'one':'';
  images.forEach((a,i)=>{
    const b=el('button',grid,'',a.wide?'widephoto':'');
    img(b,a.src,study.title+' · '+a.label);
    el('span',b,a.label+'  ↗');
    b.onclick=()=>openPhoto(images,i);
  });
}
const box=$('lightbox');
function openPhoto(files,i){
  gallery=files;
  photo=(i+files.length)%files.length;
  const a=files[photo];
  $('stage').classList.remove('closeup');
  $('zoom').textContent='Zoom in';
  $('large').src=a.src;$('large').alt=a.label;
  $('original').href=a.src;
  $('lightTitle').textContent=study.title+'   /   '+a.label+'   ·   '+(photo+1)+' of '+files.length;
  if(!box.open)box.showModal();
}
$('prevImg').onclick=()=>openPhoto(gallery,photo-1);
$('nextImg').onclick=()=>openPhoto(gallery,photo+1);
$('zoom').onclick=()=>{
 const stage=$('stage'),on=stage.classList.toggle('closeup');
 $('zoom').textContent=on?'Fit':'Zoom in';
 if(on){stage.scrollLeft=(stage.scrollWidth-stage.clientWidth)/2;stage.scrollTop=(stage.scrollHeight-stage.clientHeight)/2}
};
$('large').onclick=$('zoom').onclick;
$('close').onclick=()=>box.close();
box.onkeydown=e=>{if(e.key==='ArrowRight')$('nextImg').click();if(e.key==='ArrowLeft')$('prevImg').click()};
$('jump').onclick=()=>$('plates').scrollIntoView();
function render(){
 const [id,num]=location.hash.slice(1).split('/');
 index=Math.max(0,data.models.findIndex(m=>m.id===id));
 study=data.models[index];
 $('model').value=study.id;
 if(box.open)box.close();
 for(const a of $('shelf').children){
   if(a.dataset.id===study.id){a.setAttribute('aria-current','page');$('shelf').scrollLeft=Math.max(0,a.offsetLeft-$('shelf').offsetLeft-8)}
   else a.removeAttribute('aria-current');
 }
 $('error').hidden=true;$('page').hidden=false;
 document.title=study.title+' · Diagnostic plates | Fieldwork';
 $('title').textContent=study.title;
 $('serial').textContent=[study.title===study.id?'Study 01':study.id,study.scale].join('  /  ');
 $('live').href=$('bench').href=fwURL();
 $('headline').textContent=study.headline;
 for(const id of ['lead','limits','method','extra'])$(id).textContent=study[id]||'';
 $('chords').replaceChildren();
 for(const chord of study.chords)el('span',$('chords'),chord);
 $('warning').textContent=study.caution;
 $('source').textContent='GLB  /  SHA-256  '+study.fingerprint;
 sets=plateSets();
 $('tabs').replaceChildren();
 for(const name of Object.keys(sets))el('button',$('tabs'),name).onclick=()=>showSet(name);
 showSet('Surface');renderPlaylist();renderMarks();
 const downloads=$('downloads');
 downloads.replaceChildren();
 link(downloads,'Complete study · ZIP · '+Math.ceil(study.archive.size/1e6)+' MB',study.archive.src);
 link(downloads,'Fieldwork record · JSON',shot(study.id+'-record.json')).download=study.id+'-record.json';
 link(downloads,'Annotated plate · JPEG',shot('plate.jpg')).download=study.id+'-plate.jpg';
 if(study.id==='TD-007')link(downloads,'Earlier MacDaddy plates ↗','../diagnostics/td-007.html');
 if(study.id==='TD-001')link(downloads,'Interactive texture comparison ↗','../compare.html');
 link(downloads,'Compare with '+modelName(study.compare)+' →','#'+study.compare);
 const next=data.models[(index+1)%data.models.length];$('next').textContent='Next · '+next.title+' →';
 $('next').onclick=()=>location.hash=next.id;
 selectClip(/^[1-7]$/.test(num)?Number(num)-1:0);
 window.scrollTo(0,0);
}
try{
 const response=await fetch('./catalog.json',{cache:'no-cache'});
 if(!response.ok)throw Error('Catalog unavailable');
 data=await response.json();
 $('tour').href=data.tour.src;
 $('model').onchange=()=>location.hash=$('model').value;
 for(const m of data.models){
   $('model').add(new Option(m.id===m.title?m.id:m.id+'   /   '+m.title,m.id));
   const a=link($('shelf'),'','#'+m.id);a.dataset.id=m.id;
   img(a,m.id+'/thumb.jpg','',true);a.append(m.title);
 }
 render();window.addEventListener('hashchange',render);
}catch(err){
 $('error').hidden=false;$('error').textContent='The collection could not open. Refresh to retry.';
 console.error(err);
}
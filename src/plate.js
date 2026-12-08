// Copy the live WebGL frame synchronously, before its drawing buffer clears.
export function plate(v,preset,surface,light,notice){
 v.dirty=true;v.draw(0);
 const marks=v.labelNodes.filter(m=>!m.el.hidden);
 const sheet=document.createElement('canvas'),ctx=sheet.getContext('2d');
 const w=v.host.clientWidth,h=v.host.clientHeight;
 const width=Math.max(760,w),left=(width-w)/2;
 const rows=[v.record.mmPerUnit?'Scale · '+v.record.scaleSource:'Uncalibrated · model units',
   'Straight-line distances · visible marks only · provisional observations',
   'SHA-256 · '+v.fingerprint];
 for(const m of marks)if(m.marker)rows.push(m.el.textContent+' — '+(m.marker.note||'No note'));
 const lines=rows.flatMap(row=>row.replace(/\s+/g,' ').match(/.{1,85}(?:\s|$)|.{1,85}/gu)||[]);
 const height=h+104+lines.length*20;
 if(height>7000)return notice('Too many notes for one plate. Frame fewer marks or export JSON.');
 const scale=Math.min(2,8192/height,8192/width,Math.sqrt(15000000/(height*width)));
 sheet.width=Math.ceil(width*scale);sheet.height=Math.ceil(height*scale);
 ctx.scale(scale,scale);ctx.fillStyle='#fff';ctx.fillRect(0,0,width,height);
 ctx.fillStyle='#16212a';ctx.font='bold 18px sans-serif';
 ctx.fillText(v.entry.title+'  /  '+v.entry.id+'     '+new Date().toISOString().slice(0,10),18,26,width-36);
 ctx.font='14px sans-serif';
 ctx.fillText([preset,surface,'Azimuth '+light.azimuth+'°','Elevation '+light.elevation+'°','Key '+light.strength,'Fill '+light.ambient,'Opposing '+light.opposing].join('   ·   '),18,50,width-36);
 lines.forEach((line,i)=>ctx.fillText(line,18,h+88+i*20,width-36));
 ctx.translate(left,64);ctx.drawImage(v.canvas,0,0,w,h);
 ctx.font='bold 12px sans-serif';ctx.textAlign='center';
 for(const {a,b,x,y,el,line} of marks){
   ctx.fillStyle=ctx.strokeStyle=line?'#cde8ff':'#ffe4a6';ctx.lineWidth=2;
   ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...b);ctx.stroke();
   for(const p of [a,b]){ctx.beginPath();ctx.arc(...p,3,0,Math.PI*2);ctx.fill();}
   const size=Math.min(el.offsetWidth,w);
   ctx.fillRect(x-size/2,y-10,size,20);ctx.fillStyle='#101820';
   ctx.fillText(el.textContent,x,y+4,size-6);
 }
 if(v.record.mmPerUnit>0){
   const label=v.entry.longestAxisIn>0?`Owner-measured maximum length: ${v.entry.longestAxisIn} in / ${v.entry.longestAxisIn*25.4} mm`:`Calibrated: ${Number(v.record.mmPerUnit.toPrecision(6))} mm/model unit`;
   ctx.save();ctx.font='bold 13px sans-serif';ctx.textAlign='left';ctx.textBaseline='middle';
   const bw=Math.min(w-16,ctx.measureText(label).width+20);ctx.fillStyle='rgba(16,24,32,0.82)';ctx.fillRect(8,h-32,bw,24);ctx.fillStyle='#fff';ctx.fillText(label,18,h-20,bw-20);ctx.restore();
 }
 sheet.toBlob(blob=>{
   if(!blob)return notice('Plate could not be encoded.');
   const a=document.createElement('a');a.href=URL.createObjectURL(blob);
   a.download=v.entry.id+'-plate-'+Date.now()+'.png';a.click();
   setTimeout(()=>URL.revokeObjectURL(a.href),30000);
 },'image/png');
}

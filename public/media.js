const SideoutMedia=(()=>{
 const safe=src=>typeof src==='string'&&src.startsWith('data:image/jpeg;base64,')?src:'';
 function picker(name,value=''){
  const avatar=name==='photo';
  return `<div class="picker"><label>${avatar?'Profile photo':'Cover photo'} · optional
   <input type="file" accept="image/jpeg,image/png,image/webp" data-photo="${name}"></label>
   <input type="hidden" name="${name}" value="${esc(safe(value))}">
   <img alt="Preview" class="${avatar?'portrait':'cover'}" ${safe(value)?'src="'+esc(value)+'"':'hidden'}>
   <button type="button" data-clear-photo ${safe(value)?'':'hidden'}>Remove photo</button><small role="status"></small></div>`;
 }
 function fields(item={}){
  return `<section class="card"><h2>At the venue</h2><label>Location · optional<input maxlength="90" name="venue" placeholder="Court, area or city" value="${esc(item.venue||'')}"></label>
   ${picker('banner',item.banner)}<p class="field-hint">The photo and location appear publicly when you share scores.</p></section>`;
 }
 function cover(m){
  return safe(m.banner)||(m.tournamentId?safe(JSON.parse(localStorage.getItem('sideout.tournaments.v1')||'[]').find(t=>t.id===m.tournamentId)?.banner):'');
 }
 function show(m,remote=false){
  const src=remote?(m.banner?SideoutAccount.host()+'/api/photo/match/'+m.id:''):cover(m);
  return (src?`<img class="cover" alt="Event banner" loading="lazy" src="${esc(src)}">`:'')+
   (m.venue?`<span class="venue"><b aria-hidden="true">⌖</b> ${esc(m.venue)}</span>`:'');
 }
 async function compress(file,avatar){
  if(!/^image\/(jpeg|png|webp)$/.test(file.type)||file.size>12582912)throw Error('Choose a JPEG, PNG or WebP up to 12 MB.');
  const img=new Image(),url=URL.createObjectURL(file);
  try{
   img.src=url;await img.decode();
   const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
   for(let width=avatar?320:1080;width>=120;width=Math.floor(width*.75)){
    canvas.width=width;canvas.height=avatar?width:Math.round(width*.46);
    const scale=Math.max(width/img.width,canvas.height/img.height);
    ctx.drawImage(img,(width-img.width*scale)/2,(canvas.height-img.height*scale)/2,img.width*scale,img.height*scale);
    const result=canvas.toDataURL('image/jpeg',.78);
    if(result.length<=(avatar?36000:100000)&&safe(result))return result;
   }
   throw Error('Choose a smaller image.');
  }finally{URL.revokeObjectURL(url);}
 }
 function preview(box,value){
  box.querySelector('input[type=hidden]').value=value;
  const img=box.querySelector('img');img.hidden=!value;
  if(value)img.src=value;else img.removeAttribute('src');
  box.querySelector('button').hidden=!value;
  box.querySelector('input[type=hidden]').dispatchEvent(new Event('input',{bubbles:true}));
 }
 document.addEventListener('change',async e=>{
  const input=e.target;if(!input.matches('[data-photo]')||!input.files.length)return;
  const box=input.closest('.picker'),label=box.querySelector('small');
  input.disabled=true;label.textContent='Preparing photo…';
  try{preview(box,await compress(input.files[0],input.dataset.photo==='photo'));label.textContent='';}
  catch(err){label.textContent=err.message;}finally{input.disabled=false;input.value='';}
 });
 document.addEventListener('click',e=>{
  if(e.target.matches('[data-clear-photo]'))preview(e.target.closest('.picker'),'');
 });
 const busy=form=>!!form.querySelector('[data-photo]:disabled');
 for(const event of ['submit','click'])document.addEventListener(event,e=>{
  const form=event==='submit'?e.target:e.target.closest('form');
  if(form&&busy(form)&&(event==='submit'||e.target.closest('button'))){e.preventDefault();e.stopImmediatePropagation();notice('Wait for the photo preview.');}
 },true);
 async function upload(kind,id,token,value,base=SideoutAccount.host(),signal){
  const res=await fetch(base+'/api/photo/'+kind+'/'+id,{method:value?'PUT':'DELETE',headers:{Authorization:'Bearer '+token,'Content-Type':'text/plain'},body:value||undefined,redirect:'error',signal});
  if(!res.ok)throw Error('Photo could not be saved. Try again in your profile.');
 }
 return {fields,picker,cover,show,upload,safe};
})();

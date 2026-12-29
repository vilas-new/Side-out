// Enables accounts, rooms and live scores when served by the club server or used in the APK.
window.SideoutService={base:()=>location.hostname==='appassets.androidplatform.net'?'https://sideout-live.vilas-sideout.workers.dev':(location.port==='8791'||location.hostname.endsWith('-8791.app.github.dev')||location.hostname.endsWith('.workers.dev'))?location.origin:''};
// Save only the scoring and registration forms. Never persist sign-in fields.
const SideoutDrafts=(()=>{
 const prefix='sideout.draft.v2.';
 function read(id){
  try{return JSON.parse(localStorage.getItem(prefix+id)||'null');}catch{return null;}
 }
 function drop(id){localStorage.removeItem(prefix+id);}
 function save(form){
  if(!form||!['setup','room-create','tournament-draft'].includes(form.id))return;
  const fields=[...form.elements].filter(f=>f.name&&f.type!=='file').map(f=>
    [f.name,f.value,f.dataset.playerId||'',f.dataset.identityName||'']);
  const panels=[...form.querySelectorAll('details')].map(d=>d.open);
  try{localStorage.setItem(prefix+form.id,JSON.stringify({fields,panels,count:form.querySelectorAll('[name^=name]').length}));}
  catch{notice('Draft could not be saved. Check phone storage.');}
 }
 function restore(form){
  const data=read(form.id);
  if(data){
   for(const [name,value,playerId,identityName] of data.fields){
    const f=form.elements.namedItem(name);if(!f)continue;
    f.value=value;
    if(playerId)Object.assign(f.dataset,{playerId,identityName});
    if(name==='banner'&&SideoutMedia.safe(value)){
     const box=f.closest('.picker'),img=box.querySelector('img');
     img.src=value;img.hidden=box.querySelector('button').hidden=false;
    }
   }
   form.querySelectorAll('details').forEach((d,i)=>{if(i<data.panels.length)d.open=data.panels[i];});
  }
  if(!form.querySelector('[data-discard]'))form.insertAdjacentHTML('beforeend','<button type="button" class="text-link" data-discard>Clear draft</button>');
 }
 for(const event of ['input','change'])document.addEventListener(event,e=>save(e.target.form));
 document.addEventListener('click',e=>{
  const f=e.target.closest('[data-discard]')?.form;
  if(!f||!confirm('Clear this draft?'))return;
  drop(f.id);
  if(f.id==='setup')setup();
  else if(f.id==='room-create')SideoutRoom.open();
  else SideoutTournament.open();
 });
 return {read,save,drop,restore};
})();

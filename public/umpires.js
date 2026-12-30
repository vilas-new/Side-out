(function(){
'use strict';
const who=()=>SideoutAccount.session();
const api=(body,path='')=>SideoutSocial.privateRequest('umpires'+path,body);
const label=p=>p.name+' · @'+p.handle;
const count=(n,one,many=one+'s')=>n+' '+(n===1?one:many);
const summary=p=>count(p.matches,'match','matches')+' · '+(p.votes?Number(p.average).toFixed(1)+'/10 · '+count(p.votes,'rating'):'No ratings yet');
const button=(action,title,extra='')=>'<button type="button" data-official="'+action+'" '+extra+'>'+esc(title)+'</button>';
function card(p){
 return p?'<p class="official-info"><strong>Umpire</strong> · '+esc(summary(p))+'</p>':'';
}
function picker(person,final=false,desk=false){
 if(!who()&&!person)return '';
 return '<details class="official-picker" '+(desk?'data-panel="official"':'')+'><summary>Umpire'+
   (person?' · '+esc(label(person)):' · optional')+'</summary>'+
   '<input type="hidden" name="official" value="'+esc(person?JSON.stringify(person):'')+'">'+
   '<p class="tag" data-official-status></p>'+
   (final?'':('<div data-official-edit><p class="tag">Sharing the live score sends an invitation. The umpire confirms in Me.</p>'+
    button('choose','Find umpire')+' '+button('clear','Remove','class="text-link" '+(person?'':'hidden'))+
    '<div data-official-search></div></div>'))+'</details>';
}
function selection(box){
 try{
  const p=JSON.parse(box.querySelector('[name=official]').value);
  if(/^[a-f0-9]{32}$/.test(p?.id)&&typeof p.name==='string'&&typeof p.handle==='string')return p;
 }catch{}
 return null;
}
function updatePicker(box){
 if(!box)return;
 const p=selection(box);
 box.querySelector('summary').textContent=p?'Umpire · '+label(p):'Umpire · optional';
 const clear=box.querySelector('[data-official=clear]');if(clear)clear.hidden=!p;
}
function conflict(teams,p){
 if(!p||!teams.some(t=>t.playerIds?.includes(p.id)))return false;
 notice('Choose an umpire who is not playing in this match.');return true;
}
function assign(box,p){
 if(box.closest('form')){
  box.querySelector('[name=official]').value=p?JSON.stringify(p):'';
  box.querySelector('[data-official-search]').replaceChildren();updatePicker(box);
  box.open=false;SideoutDrafts.save(box.closest('form'));return;
 }
 const m=current();
 if(page!=='game'||!m||replay(m).finished||conflict(m.teams,p))return;
 if(m.umpire&&m.umpire.id!==p?.id&&!confirm('Cancel the previous umpire assignment?'))return;
 const old=m.umpire;m.umpire=p;m.rev++;
 if(!persist()){m.umpire=old;return;}
 published=false;render();sync();
}
function search(box){
 const parent=box.querySelector('[data-official-search]');
 parent.innerHTML='<label>Name or @handle<input type="search" autocomplete="off" maxlength="65"></label><button type="button">Search</button><div role="status"></div>';
 const input=parent.querySelector('input'),submit=parent.querySelector('button'),out=parent.querySelector('div');
 input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();submit.click();}};
 submit.onclick=async()=>{
  submit.disabled=true;out.textContent='Loading umpires…';
  try{
   const {people}=await api(null,'?search='+encodeURIComponent(input.value.trim()));
   out.textContent=people.length?'':'No available umpires found. Register in Me.';
   for(const p of people){
    const b=document.createElement('button');b.type='button';b.className='wide umpire-result';
    b.innerHTML='<strong>'+esc(label(p))+'</strong><small>'+esc(summary(p))+'</small>';
    b.onclick=()=>assign(box,{id:p.id,name:p.name,handle:p.handle});out.append(b);
   }
  }catch(e){out.textContent=e.message;}finally{submit.disabled=false;}
 };
 submit.click();input.focus();
}
function matchLabel(r){
 const date=new Date(r.completed||r.assigned).toLocaleDateString();
 return '<strong>'+esc(r.teams.join(' vs '))+'</strong><p class="tag">'+esc(r.event||'Friendly')+' · '+esc(date)+
   (r.completed?' · Sets '+esc(r.wins.join('–')):'')+'</p>';
}
function vote(r){
 const options=Array.from({length:10},(_,i)=>'<option value="'+(i+1)+'" '+(r.rating===i+1?'selected':'')+'>'+(i+1)+' / 10</option>').join('');
 return '<div class="log" data-duty="'+esc(r.link)+'">'+matchLabel(r)+'<label>'+esc(label(r))+
  '<select aria-label="Umpire rating for @'+esc(r.handle)+'"><option value="">Choose a rating</option>'+options+'</select></label>'+
  button('rate',r.rating?'Update rating':'Save rating')+' '+(r.rating?button('withdraw','Remove rating','class="text-link"'):'')+'</div>';
}
async function refresh(section,focus){
 const user=who()?.id;
 const generation=String(Number(section.dataset.generation||0)+1);
 section.dataset.generation=generation;
 const open=section.querySelector('[data-past]')?.open;
 const ratingsOpen=section.querySelector('[data-feedback]')?.open;
 const error=section.querySelector('[data-official-error]');
 try{
  const {profile:p,history,feedback}=await api();
  if(!section.isConnected||user!==who()?.id||section.dataset.generation!==generation)return;
  const pending=history.filter(d=>d.state==='pending'),confirmed=history.filter(d=>d.state==='accepted');
  section.innerHTML='<div class="row"><h2>Umpiring</h2>'+button('refresh','Refresh','class="text-link"')+'</div>'+
   (p?card(p):'')+
   '<p class="tag">'+(p?.active?'Organisers can find you by name or handle. Pausing keeps your records.':'Register to receive match invitations. Signed-in users can see your umpiring total, average and rating count while listed.')+'</p>'+
   button(p?.active?'pause':'register',p?.active?'Pause umpire listing':p?'List me again':'Register as umpire')+
   (pending.length?'<h3>Invitations</h3>'+pending.map(d=>'<div class="log" data-duty="'+esc(d.link)+'">'+matchLabel(d)+
    button('accept','Accept','class="primary"')+' '+button('decline','Decline')+'</div>').join(''):'')+
   (p?'<details data-past '+(open?'open':'')+'><summary>My umpire record</summary>'+
    (confirmed.map(d=>'<div class="log">'+matchLabel(d)+(d.completed?'Completed':'Assigned')+'</div>').join('')||'<p>No accepted matches yet.</p>')+'</details>':'')+
   (feedback.length?'<details data-feedback '+(ratingsOpen||focus||feedback.length<=3&&feedback.some(d=>!d.rating)?'open':'')+'><summary>Rate umpires · optional ('+feedback.length+')</summary>'+
    '<p class="tag">One rating per match, from 1 to 10. You can change or remove it. Only the average and number of ratings are shown to others.</p>'+
    feedback.map(vote).join('')+'</details>':'')+
    '<p role="status" data-official-error></p>';
  if(focus){
   const target=[...section.querySelectorAll('[data-duty]')].find(el=>el.dataset.duty===focus);
   (target||section).scrollIntoView({block:'center'});
   if(!target)notice('No pending rating here. Check your participation and the umpire’s acceptance.');
  }
 }catch(e){
  if(error)error.textContent='Could not refresh. Check your connection.';
 }
}
function me(note){
 const section=document.createElement('section');section.className='card officials';section.id='officials';
 section.innerHTML='<h2>Umpiring</h2><p data-official-error>Checking invitations and ratings…</p>'+button('refresh','Refresh');
 note.after(section);refresh(section,requested);requested='';
}
let requested='';
const jump=link=>{requested=link;SideoutAccount.me();};
function status(m){
 const box=root.querySelector('.official-picker');
 if(!box||!who())return;
 const msg=box.querySelector('[data-official-status]');
 const link=JSON.parse(localStorage.getItem('sideout.live-links.v1')||'{}')[m.id];
 if(!link||link.closing||!link.ack){
  msg.textContent=link?'Waiting for sharing to sync.':'Saved on this device. Publish the score to send an invitation.';
  return;
 }
 if(link.host!==SideoutAccount.host())return;
 msg.textContent='Checking assignment…';
 fetch(link.host+'/api/social/umpires?match='+link.id,{cache:'no-store',redirect:'error',
   headers:{Authorization:'Bearer '+who().token,'X-Scorer-Key':link.token}})
  .then(r=>{if(!r.ok)throw Error();return r.json();}).then(({duty:d})=>{
   if(!box.isConnected)return;
   msg.textContent=d?({pending:'Awaiting acceptance',accepted:'Confirmed',declined:'Declined'}[d.state]+' · @'+d.handle):
    link.ack<m.rev?'Syncing assignment…':'No active invitation. Check the umpire listing and roster.';
   if(d?.locked&&box.querySelector('[data-official-edit]'))box.querySelector('[data-official-edit]').hidden=true;
   if(d?.eligible)msg.insertAdjacentHTML('beforeend',' '+button('jump','Rate umpire','data-link="'+esc(link.id)+'"'));
  }).catch(()=>msg.textContent='Connect to refresh umpire status.');
}
document.addEventListener('toggle',e=>{
 if(page==='game'&&e.target.matches?.('.official-picker')&&e.target.open&&current())status(current());
},true);
document.addEventListener('click',async e=>{
 const b=e.target.closest('[data-official]');if(!b||view)return;
 const action=b.dataset.official,box=b.closest('.official-picker');
 if(action==='choose')return search(box);
 if(action==='clear')return assign(box,null);
 if(action==='jump')return jump(b.dataset.link);
 const section=b.closest('#officials');if(!section)return;
 const row=b.closest('[data-duty]'),link=row?.dataset.duty;
 if(action==='refresh')return refresh(section);
 const data=['register','pause'].includes(action)?{action:'register',active:action==='register'}:{action,link};
 if(action==='rate'){
  data.rating=Number(row.querySelector('select').value);
  if(!data.rating)return notice('Choose a rating between 1 and 10.');
 }
 b.disabled=true;
 try{
  await api(data);if(!section.isConnected)return;
  await refresh(section);
  notice(({register:'You are listed as an umpire.',pause:'Umpire listing paused.',rate:'Rating saved.',withdraw:'Rating removed.',accept:'Assignment accepted.',decline:'Invitation declined.'})[action]);
 }catch(err){notice(err.message);}finally{b.disabled=false;}
});
async function shared(link,container){
 try{
  const {duty:d}=await api(null,'?match='+link);
  if(!container.isConnected)return;
  if(!d||d.state!=='accepted'){container.replaceChildren();return;}
  container.innerHTML='<p class="official-info">Umpire · '+esc(label(d))+'</p>'+
   (d.eligible?button('jump','Rate umpire · optional','data-link="'+esc(link)+'"'):'');
 }catch{}
}
window.SideoutUmpires={card,picker,selection,updatePicker,conflict,me,status,shared};
})();

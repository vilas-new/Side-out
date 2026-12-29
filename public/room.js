(function(){
let roomId='',key='',base='',snapshot,gen=0;
const dbKey='sideout.rooms.v1';
function records(){return JSON.parse(localStorage.getItem(dbKey)||'[]');}
function forget(id){localStorage.setItem(dbKey,JSON.stringify(records().filter(r=>r.host!==base||r.id!==id)));}
function deviceKey(rid){
 const name='sideout.room-device.'+rid;
 let value=localStorage.getItem(name);
 if(!value){value=token();localStorage.setItem(name,value);}
 return value;
}
function open(invite=''){
 page='room';gen++;base=SideoutAccount.host();
 roomId=invite;snapshot=null;
 const ref=records().find(r=>r.id===invite&&r.host===base);
 key=ref?.owner&&ref.owner!==SideoutAccount.session()?.id?'':ref?.key||'';
 if(!base){root.innerHTML='<section class="card"><h1>Tournament registration</h1><p>Online rooms are unavailable. You can enter teams directly in tournament setup.</p><button data-room="offline">Open tournaments</button></section>';return;}
 if(invite){root.innerHTML='<p>Opening room…</p>';refresh();return;}
 root.innerHTML=`<section class="hero"><div class="eyebrow">REGISTRATION</div><h1>Tournament rooms</h1><p>Invite players, approve registrations and assign teams.</p></section>${records().filter(r=>r.host===base).map(r=>`<button data-room-open="${esc(r.id)}">${esc(r.title)}</button>`).join('')}<form id="room-create" class="card"><h2>Create a room</h2><label>Tournament name<input name="title" required maxlength="60"></label><label>Team names, one per line<textarea name="teams" required></textarea></label><label>Maximum players per team<input name="capacity" type="number" min="1" max="12" value="6" required></label><button class="primary">Create room</button></form>`;
 SideoutDrafts.restore(document.querySelector('#room-create'));
}
async function api(body){
 const auth=SideoutAccount.session()?.token;
 const res=await fetch(base+'/rooms'+(roomId?'/'+roomId:''),{method:body?'POST':'GET',headers:{...(auth?{'X-Player-Session':auth}:{}),...(key?{Authorization:'Bearer '+key}:{}),...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined,cache:'no-store'});
 const data=await res.json();if(!res.ok)throw Object.assign(Error(data.error||'Room unavailable'),{status:res.status});return data;
}
function registration(r){
 const p=r.mine;
 if(p){
  const status={pending:'Waiting for the organiser',approved:'Approved · awaiting team assignment',assigned:'Assigned to '+(r.teams[p.team]?.name||''),rejected:'Registration declined by the organiser.',removed:'Removed from the roster by the organiser.'};
  return `<p class="card" role="status">${esc(p.name)} · ${esc(status[p.state])}</p>`;
 }
 if(r.closed)return '';
 const old=localStorage.getItem('sideout.reg.'+roomId);
 const hint=old?'<p>Earlier registration on this device · '+esc(old)+'. Ask the organiser to verify its status.</p>':'';
 return hint+(SideoutAccount.session()?'<form id="room-register" class="card"><label>Player name<input required name="name" maxlength="60" placeholder="'+esc(SideoutAccount.card().name)+'"></label><p>One registration per account and app installation for this room.</p><button>Send registration</button></form>':'<button data-room="login">Sign in to register or check status</button>');
}
async function refresh(){
 const seq=++gen;
 try{
 const r=await api();if(seq!==gen||page!=='room')return;
 if(JSON.stringify(r)===JSON.stringify(snapshot))return;
 snapshot=r;
 const admin=r.role==='organiser';
 const choices=p=>'<option value="">Unassigned</option>'+r.teams.map(t=>`<option value="${t.id}" ${t.id===p.team?'selected':''}>${esc(t.name)}</option>`).join('');
 const players=r.players.map(p=>{
  const action=(a,label)=>`<button data-room="${a}" data-id="${p.id}">${label}</button>`;
  const controls=p.state==='pending'?action('approve','Approve')+action('reject','Decline'):
    ['approved','assigned'].includes(p.state)?`<label>Team<select id="room-team-${p.id}">${choices(p)}</select></label>`+action('assign','Save assignment')+action('remove','Remove player'):'';
  return `<div class="log"><b>${esc(p.name)}</b> · ${esc(p.team!==null?r.teams[p.team].name:p.state)}${admin?'<div class="row">'+controls+'</div>':''}</div>`;
 }).join('');
 root.innerHTML=`<button data-room="list">All rooms</button><section class="hero"><div class="eyebrow">TOURNAMENT REGISTRATION</div><h1>${esc(r.title)}</h1><p>${admin?'Organiser · ':''}Registration ${r.closed?'closed':'open'}</p></section>
 ${registration(r)}<section class="card"><h2>${admin?'Registrations':'Team rosters'}</h2>${players||'<p>No players listed yet.</p>'}<button data-room="refresh">Refresh</button></section>
 <section class="card"><h2>Teams</h2>${r.teams.map(t=>`<div class="log">${esc(t.name)} · ${r.players.filter(p=>p.team===t.id).length}/${r.cap} players</div>`).join('')}</section>
 ${admin?`<div class="row"><button data-room="invite">Player invite</button><button data-room="export">Use teams for fixtures</button><button data-room="${r.closed?'reopen':'close'}">${r.closed?'Reopen':'Close'} registration</button><button class="danger" data-room="delete">Delete room</button></div>`:''}`;
 }catch(err){
  if(seq!==gen||page!=='room')return;
  if(err.status===404){forget(roomId);open();notice('Room deleted or unavailable.');return;}
  if(!snapshot)root.innerHTML='<button data-room="list">All rooms</button><button data-room="refresh">Retry</button>';
  notice(err.message);
 }
}
document.addEventListener('submit',async e=>{
 const form=e.target;if(!['room-create','room-register'].includes(form.id))return;
 e.preventDefault();const f=new FormData(form),val=n=>String(f.get(n)||'').trim();
 if(!SideoutAccount.session()?.token){SideoutAccount.open();return;}
 const submit=form.querySelector('button');if(submit.disabled)return;submit.disabled=true;
 try{
  const title=val('title'),creating=form.id==='room-create',rid=roomId;
  const result=await api(creating?{title,teams:val('teams').split(/\r?\n/).map(n=>n.trim()).filter(Boolean),cap:+val('capacity')}:{action:'register',name:val('name'),device:deviceKey(rid)});
  const target=creating?result.id:rid;
  if(!records().some(r=>r.id===target&&r.host===base))localStorage.setItem(dbKey,JSON.stringify([...records(),{id:target,owner:SideoutAccount.session()?.id,key:result.organiser||'',host:base,title:result.title||title}]));
  if(creating)SideoutDrafts.drop('room-create');
  if(form.isConnected){open(target);notice(creating?'Room created.':'Registration received.');}
 }catch(err){notice(err.message);}finally{submit.disabled=false;}
});
document.addEventListener('click',async e=>{
 const b=e.target.closest('[data-room],[data-room-open]');if(!b)return;if(b.dataset.roomOpen){open(b.dataset.roomOpen);return;}
 const action=b.dataset.room;
 try{
 if(action==='list'){open();return;}
 if(action==='login'){SideoutAccount.open();return;}
 if(action==='offline'){SideoutTournament.open();return;}
 if(action==='invite'){
 const url=base+'/?room='+roomId;
 if(window.SideoutDevice)SideoutDevice.share(url);else if(navigator.share)await navigator.share({url});else prompt('Copy invitation',url);return;
 }
 if(action==='export'){
  const r=await api();if(!b.isConnected||r.role!=='organiser')return;
  const teams=r.teams.map(t=>{const rows=r.players.filter(p=>p.team===t.id);return {name:t.name,players:rows.map(p=>p.name),playerIds:rows.map(p=>p.account)};});
  if(teams.some(t=>!t.players.length))throw Error('Assign at least one player to each team.');
  SideoutTournament.importTeams(teams,r.title);return;
 }
 if(action!=='refresh'){
 if(action==='delete'&&!confirm('Permanently delete the room and all registrations? Saved tournaments will remain.'))return;
 if(action==='remove'&&!confirm('Remove this player and release the team place?'))return;
 const data={action,player:b.dataset.id},rid=roomId;
 if(action==='assign'){const team=document.getElementById('room-team-'+b.dataset.id).value;data.team=team===''?null:Number(team);}
 await api(data);
 if(action==='delete'){forget(rid);if(page==='room'&&rid===roomId)open();return;}
 if(page!=='room'||rid!==roomId)return;
 }refresh();
 }catch(err){notice(err.message);}
});
setInterval(()=>{if(page==='room'&&roomId&&!document.hidden&&!['INPUT','SELECT'].includes(document.activeElement?.tagName)&&!document.querySelector('#room-register input')?.value)refresh();},5000);
window.SideoutRoom={open,back:()=>{if(!roomId)return false;open();return true;},resume:()=>open(roomId)};
})();

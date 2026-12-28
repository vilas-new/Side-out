(function(){
let roomId='',key='',base='',snapshot,gen=0;
const dbKey='sideout.rooms.v1';
function records(){return JSON.parse(localStorage.getItem(dbKey)||'[]');}
function open(invite=''){
 page='room';gen++;base=window.SideoutAccount?.host()||'';
 roomId=invite;const ref=records().find(r=>r.id===invite&&r.host===base);key=ref?.key||'';
 if(!base){root.innerHTML='<section class="card"><h1>Tournament registration</h1><p>Online rooms are unavailable. You can enter teams directly in tournament setup.</p><button data-room="offline">Open tournaments</button></section>';return;}
 if(invite){root.innerHTML='<p>Opening room…</p>';refresh();return;}
 root.innerHTML=`<section class="hero"><div class="eyebrow">CLUBHOUSE</div><h1>Tournament registration</h1><p>Invite players, approve registrations and assign teams.</p></section>${records().filter(r=>r.host===base).map(r=>`<button data-room-open="${r.id}">${esc(r.title)}</button>`).join('')}<form id="room-create" class="card"><h2>Create a room</h2><label>Tournament name<input name="title" required maxlength="60"></label><label>Team names, one per line<textarea name="teams" required></textarea></label><label>Maximum players per team<input name="capacity" type="number" min="1" max="12" value="6" required></label><button class="primary">Create room</button></form>`;
}
async function api(body){
 if(!base)throw Error('Online rooms are unavailable. Try again when connected.');
 const res=await fetch(base+'/rooms'+(roomId?'/'+roomId:''),{method:body?'POST':'GET',headers:{...(body&&!roomId&&window.SideoutAccount?.session()?.token?{'X-Player-Session':SideoutAccount.session().token}:{}),...(key?{Authorization:'Bearer '+key}:{}),...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined,cache:'no-store'});const data=await res.json();if(!res.ok)throw Error(data.error||'Room unavailable');return data;
}
async function refresh(){
 const seq=++gen;
 try{const r=await api();if(seq!==gen||page!=='room')return;snapshot=r;
 const admin=r.role==='organiser';
 const choices=p=>'<option value="">Unassigned</option>'+r.teams.map(t=>`<option value="${t.id}" ${t.id===p.team?'selected':''}>${esc(t.name)}</option>`).join('');
 const players=r.players.map(p=>`<div class="log"><b>${esc(p.name)}</b> · ${p.team!==null?esc(r.teams[p.team].name):esc(p.state)}
 ${admin?(p.state==='pending'?`<div class="row"><button data-room="approve" data-id="${p.id}">Approve</button><button data-room="reject" data-id="${p.id}">Decline</button></div>`:`<label>Team<select id="room-team-${p.id}">${choices(p)}</select></label><button data-room="assign" data-id="${p.id}">Save assignment</button>`):''}</div>`).join('');
 root.innerHTML=`<section class="hero"><div class="eyebrow">TOURNAMENT REGISTRATION</div><h1>${esc(r.title)}</h1><p>${admin?'Organiser view':'Register for this tournament.'}</p></section>
 ${!admin&&localStorage.getItem('sideout.reg.'+roomId)?`<p class="card">${esc(localStorage.getItem('sideout.reg.'+roomId))}: ${r.players.some(p=>p.name===localStorage.getItem('sideout.reg.'+roomId))?'you are in a team.':'registration sent. Waiting for the organiser to approve and assign a team.'}</p>`:''}<section class="card"><h2>Register a player</h2><form id="room-register"><label>Player name<input required name="name" maxlength="60"></label><button>Send registration</button></form></section>
 <section class="card"><h2>${admin?'Registrations':'Team rosters'}</h2>${players||'<p>No players listed yet.</p>'}<button data-room="refresh">Refresh</button></section>
 <section class="card"><h2>Teams</h2>${r.teams.map(t=>`<div class="log">${esc(t.name)} · ${r.players.filter(p=>p.team===t.id).length}/${r.cap} players</div>`).join('')}</section>
 ${admin?'<div class="row"><button data-room="invite">Player invite</button><button data-room="export">Use teams for fixtures</button></div>':''}`;
 }catch(err){notice(err instanceof TypeError?'Offline. Try again when connected.':err.message);}
}
document.addEventListener('submit',async e=>{
 if(!['room-create','room-register'].includes(e.target.id))return;e.preventDefault();const f=new FormData(e.target),val=n=>String(f.get(n)||'').trim();
 try{if(e.target.id==='room-create'){
 if(!base){notice('Online rooms are unavailable. Try again when connected.');return;}
 if(!window.SideoutAccount?.session()?.token){window.SideoutAccount?.open();return;}
 const title=val('title');const result=await api({title,teams:val('teams').split(/\r?\n/).map(n=>n.trim()).filter(Boolean),cap:+val('capacity')});
 roomId=result.id;key=result.organiser;localStorage.setItem(dbKey,JSON.stringify([...records(),{id:roomId,key,host:base,title}]));
 }else{await api({action:'register',name:val('name')});localStorage.setItem('sideout.reg.'+roomId,val('name'));notice('Registration received.');}refresh();}catch(err){notice(err instanceof TypeError?'Offline. Try again when connected.':err.message);}
});
document.addEventListener('click',async e=>{
 const b=e.target.closest('[data-room],[data-room-open]');if(!b)return;if(b.dataset.roomOpen){open(b.dataset.roomOpen);return;}
 const action=b.dataset.room;
 try{
 if(action==='offline'){window.SideoutTournament.open();return;}
 if(action==='invite'){
 const url=base+'/?room='+roomId;
 if(window.SideoutDevice)SideoutDevice.share(url);else if(navigator.share)await navigator.share({url});else prompt('Copy invitation',url);return;
 }
 if(action==='export'){const teams=snapshot.teams.map(t=>({name:t.name,players:snapshot.players.filter(p=>p.team===t.id).map(p=>p.name)}));if(teams.some(t=>t.players.length===0))throw Error('Assign at least one player to each team.');SideoutTournament.importTeams(teams,snapshot.title);return;}
 if(action!=='refresh'){
 const data={action,player:b.dataset.id};
 if(action==='assign'){const team=document.getElementById('room-team-'+b.dataset.id).value;data.team=team===''?null:Number(team);}
 await api(data);
 }refresh();
 }catch(err){notice(err instanceof TypeError?'Offline. Try again when connected.':err.message);}
});
setInterval(()=>{if(page==='room'&&roomId&&!document.hidden&&!['INPUT','SELECT'].includes(document.activeElement?.tagName)&&!document.querySelector('#room-register input')?.value)refresh();},7000);
window.SideoutRoom={open};
})();

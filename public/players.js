(function(){
'use strict';
const api=(...args)=>SideoutSocial.privateRequest(...args);
const session=()=>SideoutAccount.session();
const read=k=>JSON.parse(localStorage.getItem(k)||'[]');
const round=n=>n.toFixed(2);
const metrics=[
 ['Matches',s=>s.matches],['Points',s=>s.points],['Sets played',s=>s.sets],
 ['Points per set',s=>s.sets?round(s.points/s.sets):'—'],
 ['Attacks',s=>s.tracked?s.attacks:'—'],['Blocks',s=>s.tracked?s.blocks:'—'],
 ['Aces',s=>s.tracked?s.aces:'—'],['Errors',s=>s.tracked?s.errors:'—'],
 ['Win rate',s=>s.decided?Math.round(100*s.wins/s.decided)+'%':'—']
];
function table(profiles){
 return '<div class="scroll"><table class="career-table"><thead><tr><th>Career</th>'+
  profiles.map(p=>'<th>@'+esc(p.handle)+'</th>').join('')+'</tr></thead><tbody>'+
  metrics.map(([label,f])=>'<tr><td>'+label+'</td>'+profiles.map(p=>'<td>'+f(p.total)+'</td>').join('')+'</tr>').join('')+
  '</tbody></table></div><p class="tag">Confirmed finals only. Win rate uses decided results. Detailed stats available for '+
  profiles.map(p=>esc(p.total.tracked)+' of '+esc(p.total.matches)).join(' and ')+' matches.</p>';
}
function recent(p){
 if(!p.recent.length)return '<p>No confirmed finals yet.</p>';
 return '<h3>Recent form</h3><div class="form-line">'+p.recent.map(s=>
  '<div><small>'+(s.won==null?'Final':s.won?'Won':'Lost')+'</small><b>'+s.points+' pts</b><small>'+s.sets+' set'+(s.sets===1?'':'s')+'</small></div>').join('')+'</div>';
}
function searchBox(parent,choose){
 parent.innerHTML='<label>Player name or @handle<input type="search" autocomplete="off" maxlength="65"></label><button type="button">Search</button><div role="status"></div>';
 const input=parent.querySelector('input'),submit=parent.querySelector('button'),out=parent.querySelector('div');
 input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();submit.click();}};
 submit.onclick=async()=>{
  const q=input.value.trim().replace(/^@/,'');
  if(q.length<3){out.textContent='Enter at least 3 characters.';return;}
  submit.disabled=true;out.textContent='Searching…';
  try{
   const {players}=await api('board?mode=players&q='+encodeURIComponent(q));
   out.textContent=players.length?'':'No matching player.';
   for(const p of players){
    const b=document.createElement('button');b.type='button';b.className='wide';
    b.textContent=p.name+' · @'+p.handle;b.onclick=()=>choose(p);out.append(b);
   }
  }catch(e){out.textContent=e.message;}finally{submit.disabled=false;}
 };
}
async function online(out,id){
 const owner=session()?.id;
 out.innerHTML='<section class="card" id="career"><button type="button" data-social="players">Back to players</button><div role="status">Loading stats…</div></section>';
 const body=out.querySelector('#career div');
 scrollTo(0,0);
 try{
  const p=await api('career?player='+encodeURIComponent(id));
  if(!body.isConnected||owner!==session()?.id)return;
  body.innerHTML='<div class="player-top">'+(p.photo?'<img class="portrait" alt="" src="'+esc(SideoutAccount.host())+'/api/photo/player/'+esc(p.id)+'">':'')+
   '<div><h2>'+esc(p.name)+'</h2><small>@'+esc(p.handle)+' · '+esc(p.position||'Volleyball player')+'</small></div></div>'+
   SideoutUmpires.card(p.umpire)+(p.total?'<div id="career-numbers">'+table([p])+recent(p)+'</div><button type="button" data-vs-me>Compare with me</button> <button type="button" data-vs-other>Compare another player</button><div id="opponent"></div>':'<p>This player keeps their career stats private.</p>');
  if(!p.total)return;
  const other=body.querySelector('#opponent');
  async function compare(q){
   if(q.id===id){notice('Choose another player.');return;}
   try{
    const [a,b]=await Promise.all([p,q].map(x=>api('career?player='+encodeURIComponent(x.id))));
    if(!body.isConnected||owner!==session()?.id)return;
    if(!a.total||!b.total){notice('One player keeps stats private.');return;}
    body.querySelector('#career-numbers').innerHTML=table([a,b]);
    other.replaceChildren();scrollTo(0,0);
   }catch(e){notice(e.message);}
  }
  body.querySelector('[data-vs-me]').onclick=()=>compare({id:owner});
  body.querySelector('[data-vs-other]').onclick=()=>searchBox(other,compare);
 }catch(e){body.textContent=e.message;}
}

// Keep roster selection inside the current form. An edited name releases its ID.
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-pick-account]');
 if(!b||view)return;
 if(!session())return notice('Sign in under Me to find registered players.');
 const form=b.form,side=b.dataset.pickAccount,team=side==='team';
 const existing=form.querySelector('.roster-search');
 const same=existing?.previousElementSibling===b;
 existing?.remove();if(same)return;
 const box=document.createElement('div');box.className='roster-search';b.after(box);
 searchBox(box,p=>{
  const inputs=[...form.querySelectorAll('input[data-player-id],#team-players input')];
  if(inputs.some(f=>f.value.trim()&&(team?f.dataset.id:f.dataset.playerId)===p.id))return notice('That account is already on the roster.');
  let field;
  if(team){
   field=inputs.find(f=>!f.value.trim());
   if(!field&&inputs.length<12){form.querySelector('[data-team="add-player"]').click();field=form.querySelector('#team-players > :last-child input');}
  }else{
   const prefix=form.id==='setup'?'player':'p';
   field=Array.from({length:12},(_,i)=>form.elements[prefix+side+'_'+i]).find(f=>!f.value.trim());
  }
  if(!field)return notice('All slots are filled.');
  field.value=p.name;
  Object.assign(field.dataset,team?{id:p.id,original:p.name}:{playerId:p.id,identityName:p.name});
  field.closest('details')?.setAttribute('open','');
  box.remove();SideoutDrafts.save(form);field.focus();notice('Added @'+p.handle+'. Ask them to check in on the shared match.');
 });
 box.querySelector('input').focus();
});
document.addEventListener('input',e=>{
 const f=e.target;
 if(f.form?.id==='team-editor'&&f.dataset.id&&f.dataset.original!==f.value.trim())delete f.dataset.id;
});

const tourKey='sideout.tournaments.v1',teamKey='sideout.teams.v1';
function snapshot(owner){
 const tournaments=read(tourKey).filter(t=>!t.organiser||t.organiser===owner);
 const ids=new Set(tournaments.map(t=>t.id));
 return {schema:1,teams:read(teamKey),tournaments:tournaments.map(({banner,...t})=>t),
  matches:read(key).filter(m=>m.tournamentId?ids.has(m.tournamentId):!m.creator||m.creator===owner)
    .map(({secret,banner,video,...m})=>m)};
}
const counts=d=>d.matches.length+' matches, '+d.tournaments.length+' tournaments, '+d.teams.length+' saved teams';
function restore(d,owner){
 if(!d||d.schema!==1||session()?.id!==owner)throw Error('Check the signed-in account.');
 const old=[key,tourKey,teamKey].map(k=>[k,localStorage.getItem(k)]);
 const [local,tours,teams]=old.map(([,v])=>JSON.parse(v||'[]'));
 const unique=(a,b)=>!b.some(v=>v.id===a.id);
 const addedTours=d.tournaments.filter(t=>unique(t,tours)&&!local.some(m=>m.tournamentId===t.id));
 const added=d.matches.filter(m=>unique(m,local)&&(!m.tournamentId||addedTours.some(t=>t.id===m.tournamentId)))
   .map(m=>({...m,creator:owner,secret:token()}));
 const saved=d.teams.filter(t=>unique(t,teams)&&!teams.some(x=>x.name.trim().toLowerCase()===t.name.trim().toLowerCase()));
 if(!added.length&&!addedTours.length&&!saved.length)return 'No missing records to restore.';
 for(const m of added)replay(m);
 const summary=counts({matches:added,tournaments:addedTours,teams:saved});
 if(!confirm('Restore '+summary+'? Existing matches, tournaments and same-name teams stay unchanged.'))return 'Restore cancelled.';
 if(old.some(([k,v])=>localStorage.getItem(k)!==v))throw Error('Scores changed. Please try again.');
 try{
  localStorage.setItem(teamKey,JSON.stringify([...teams,...saved]));
  localStorage.setItem(tourKey,JSON.stringify([...tours,...addedTours]));
  localStorage.setItem(key,JSON.stringify([...local,...added]));
 }catch{
  for(const [k,v] of old)if(v==null)localStorage.removeItem(k);else localStorage.setItem(k,v);
  throw Error('Not enough phone storage. No records restored.');
 }
 games=[...local,...added];id=id||games[0]?.id;
 return 'Restored '+summary+'. Reopen Me to refresh totals.';
}
function backupPanel(panel,owner){
 const status=panel.querySelector('p[role]'),buttons=[...panel.querySelectorAll('button')];
 let version=null;
 const busy=f=>buttons.forEach(b=>b.disabled=f);
 async function run(action){
  busy(true);
  try{
   if(session()?.id!==owner)return;
   if(action==='load'||action==='restore'){
    const result=await api('backup');
    if(!panel.isConnected||session()?.id!==owner)return;
    version=result.version;
    if(!result.data)status.textContent='No cloud backup yet.';
    else status.textContent=action==='restore'?restore(result.data,owner):
     'Saved '+new Date(result.changed).toLocaleString()+' · '+counts(result.data);
   }else{
    if(version===null)throw Error('Reopen Me to check the backup first.');
    const remove=action==='delete';
    if(remove&&!version)return;
    const data=remove?null:snapshot(owner);
    if(!confirm(remove?'Delete your cloud backup? This cannot be undone.':
     'Save '+counts(data)+' including lineup names to your account? This replaces your previous backup.'))return;
    const result=await api('backup',{version,remove,data});
    version=result.version;
    status.textContent=remove?'Cloud backup deleted.':'Saved '+counts(data)+'.';
   }
  }catch(e){status.textContent=e.message;}finally{busy(false);}
 }
 panel.ontoggle=()=>{if(panel.open&&version===null)run('load');};
 buttons.forEach(b=>b.onclick=()=>run(b.dataset.backup));
}
function me(note,owner){
 const section=document.createElement('section');section.className='card';
 section.innerHTML='<h2>Online career</h2><div data-metrics>Loading…</div><label class="check"><input id="show-career" type="checkbox" disabled> Show my career totals and last five results to signed-in players</label><div data-history></div>'+
 '<details id="backup"><summary>Cloud backup &amp; restore</summary><p>One private snapshot up to 1.5 MB. Includes your draws, scores, roster names and saved teams, including older and offline records on this device. Only back up data you have permission to store.</p><p>Excludes photos, video, rooms, drafts and sharing keys. Restore adds missing records only. Existing draws stay untouched. Use one scoring device at a time.</p><p role="status">Checking backup…</p><button data-backup="save">Back up now</button> <button data-backup="restore">Restore missing</button> <button data-backup="delete" class="text-link">Delete backup</button></details>';
 note.after(section);
 backupPanel(section.querySelector('#backup'),owner);
 const box=section.querySelector('#show-career'),metrics=section.querySelector('[data-metrics]');
 box.onchange=async()=>{
  box.disabled=true;
  try{await api('visibility',{enabled:box.checked});notice('Stats visibility saved.');}
  catch(e){box.checked=!box.checked;notice(e.message);}finally{box.disabled=false;}
 };
 let previous=null;
 return async matches=>{
  if(!matches){if(previous===null)metrics.textContent='Connect to refresh online stats.';return;}
  const next=JSON.stringify(matches);
  if(previous===next)return;
  try{
   const p=await api('career');
   if(!section.isConnected||session()?.id!==owner)return;
   metrics.innerHTML=table([p])+recent(p);
   if(previous===null){box.checked=!!p.visible;box.disabled=false;}
   previous=next;
   const archived=matches.filter(m=>m.archived);
   section.querySelector('[data-history]').innerHTML=archived.length?'<details><summary>Saved finals ('+archived.length+')</summary>'+archived.map(m=>
    '<div class="row">'+m.points+' pts · '+m.sets+' sets · '+esc(m.id.slice(-6))+' <button class="text-link" data-forget="'+esc(m.id)+'">Forget</button></div>').join('')+'</details>':'';
   for(const b of section.querySelectorAll('[data-forget]'))b.onclick=async()=>{
    if(!confirm('Remove this final from your online career? Your local scorecard stays on this device.'))return;
    try{await api('forget',{link:b.dataset.forget});if(section.isConnected)SideoutAccount.me();}catch(e){notice(e.message);}
   };
  }catch{metrics.textContent='Could not load online career.';}
 };
}
window.SideoutPlayers={online,me};
})();

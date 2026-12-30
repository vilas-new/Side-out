const onPhone = location.hostname === 'appassets.androidplatform.net';
const root=document.querySelector('#app'), key='sideout.matches.v1', view=new URLSearchParams(location.search).get('watch');
let games=JSON.parse(localStorage.getItem(key)||'[]'), id=games[0]?.id, page=id?'game':'setup', pick=null, type=null, timer, syncing=false, latest='', published=false;
const esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const token=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
const current=()=>games.find(m=>m.id===id);
function notice(s){document.querySelector('#notice').textContent=s;clearTimeout(timer);timer=setTimeout(()=>document.querySelector('#notice').textContent='',3500);}
function persist(){try{localStorage.setItem(key,JSON.stringify(games));return true;}catch{notice('Phone storage is full or unavailable. Change could not be saved.');games=JSON.parse(localStorage.getItem(key)||'[]');return false;}}
const btn=(label,action,cls='')=>`<button type="button" data-act="${action}" class="${cls}">${esc(label)}</button>`;
function savedTeams(){
 const byName=new Map();
 for(const game of games){
  for(const team of game.teams){
   const name=team.name.trim().toLowerCase();
   if(!byName.has(name))byName.set(name,team);
  }
 }
 return Array.from(byName.values());
}

function teamFields(label,side,saved,team){
 const players=team?.players||[];
 const fields=Array.from({length:12},(_,slot)=>`<label>Player ${slot+1}<input name="player${side}_${slot}" value="${esc(players[slot]||'')}" maxlength="100" autocomplete="off" enterkeyhint="next"></label>`);
 const options=saved.map((item,i)=>`<option value="${i}" ${team?.name===item.name?'selected':''}>${esc(item.name)}</option>`).join('');
 return `<section class="card"><h2>${label} side</h2>
 ${saved.length?`<label>Reuse a team<select data-roster="${side}"><option value="">New team</option>${options}</select></label>`:''}
 <label>Team name<input required maxlength="45" name="team${side}" value="${esc(team?.name||'')}" placeholder="${label} team"></label>
 <button type="button" data-roster-me="${side}">Add me</button> <button type="button" data-pick-account="${side}">Find player</button><p class="sub">The first six names start in serving order.</p><div class="cols">${fields.slice(0,6).join('')}</div>
 <details data-bench="${side}" ${players.length>6?'open':''}><summary>Bench players</summary><div class="cols">${fields.slice(6).join('')}</div></details></section>`;
}

function setup(previous){
 const saved=savedTeams();
 root.innerHTML=`<section class="hero"><div class="eyebrow">MATCH SETUP</div><h1>${previous?'Rematch':'Quick match'}</h1><p>${previous?'Review the teams and start the next match.':'Pick your sides and take the court.'}</p></section>${competitionMenu()}<form id="setup"><div class="cols teams">${['Home','Away'].map((label,i)=>teamFields(label,i,saved,previous?.teams[i])).join('')}</div><section class="card"><h2>Match rules</h2><div class="cols"><label>Match length<select name="best"><option value="1">One set</option><option value="3" selected>Best of 3</option><option value="5">Best of 5</option></select></label><label>Rotation<select name="rotate"><option value="yes">With rotation</option><option value="no">Without rotation</option></select></label><label>Points per set<input name="target" type="number" min="1" max="99" value="25" required></label><label>Deciding set points<input name="decider" type="number" min="1" max="99" value="15" required></label><label>First serve<select name="first"><option value="0">Home side</option><option value="1">Away side</option></select></label></div><p class="tag">Win by two. First serve alternates between sets.</p></section>${SideoutUmpires.picker(null)}${SideoutMedia.fields(previous)}<details><summary>Optional live video</summary><label>YouTube Live link<input name="video" type="url" placeholder="https://www.youtube.com/watch?v=…"></label></details><button class="primary wide">Start match</button></form>${library()}`;
 const form=document.querySelector('#setup');
 if(previous){
  previous.teams.forEach((t,i)=>SideoutRoster.fillAssociations(form,i,t));
  for(const [name,val] of Object.entries(previous.rules)){
   const input=form.elements.namedItem(name);
   if(input)input.value=name==='rotate'?(val?'yes':'no'):val;
  }
  SideoutDrafts.save(form);
 }
 SideoutDrafts.restore(form);SideoutUmpires.updatePicker(form.querySelector(".official-picker"));
}

function competitionMenu(m){
 return `<div class="row"><button type="button" data-tour-home="${esc(m?.tournamentId||'')}">${m?.tournamentId?'Back to tournament':'Tournaments'}</button></div>`;
}
function library(){return games.length?`<details><summary>Saved matches (${games.length})</summary>${games.map(m=>btn(m.teams.map(t=>t.name).join(' vs '),'open:'+m.id)).join(' ')}</details>`:'';}
function validVideo(s){try{const u=new URL(s);return u.protocol==='https:'&&['youtube.com','www.youtube.com','m.youtube.com','youtu.be'].includes(u.hostname)&&!u.username&&!u.password;}catch{return false;}}
root.addEventListener('submit',e=>{
 if(e.target.id!=='setup')return;
 e.preventDefault();const f=new FormData(e.target),get=k=>String(f.get(k)||'').trim();
 const teams=[0,1].map(i=>SideoutRoster.collectRoster(e.target,i));
 if(!SideoutRoster.linkMe(teams))return;
 if(teams.some(t=>!t.name||!t.players.length||t.players.length>12)){notice('Enter a team name and 1–12 players per side.');return;}
 const video=get('video');if(video&&!validVideo(video)){notice('Enter an HTTPS YouTube link.');return;}
 const rules={best:+get('best'),target:+get('target'),decider:+get('decider'),rotate:get('rotate')==='yes',first:+get('first')};
 const umpire=SideoutUmpires.selection(e.target);
 if(SideoutUmpires.conflict(teams,umpire))return;
 if(createMatch(teams,rules,video,{umpire,venue:get('venue'),banner:get('banner')}))SideoutDrafts.drop('setup');
});

function createMatch(teams,rules,video='',context={}){
 const m={...context,creator:window.SideoutAccount?.session()?.id||null,id:token(),secret:token(),rev:1,teams:teams.map(t=>({...t,players:[...t.players]})),video,rules:{...rules},events:[]};
 games.unshift(m);
 if(!persist())return null;
 if(m.tournamentId)window.SideoutLive?.newFixture(m);
 id=m.id;page='game';published=false;render();sync();scrollTo(0,0);
 return m;
}
function removeMatches(ids){
 games.filter(m=>ids.includes(m.id)).forEach(m=>window.SideoutLive?.remove(m));
 const tours=new Set(games.filter(m=>ids.includes(m.id)&&m.tournamentId).map(m=>m.tournamentId));
 games=games.filter(m=>!ids.includes(m.id));persist();id=games[0]?.id;
 tours.forEach(tid=>window.SideoutLive?.syncDraw(tid));
}
function watchURL(m){return location.origin+location.pathname+'?watch='+m.id;}
function match(m,viewer=false){
 const restricted=!viewer&&m.tournamentId&&!SideoutTournament.mayManage(m);
 if(restricted)viewer=true;
 const r=replay(m), names=m.teams.map(t=>esc(t.name)),set=r.sets.length+(r.finished?0:1);
 const status=viewer?'SPECTATOR VIEW':'MATCH DESK';
 const winner='winner' in r?r.winner:(r.wins[0]>r.wins[1]?0:1);
 const title=r.finished?(winner==null?'Match abandoned':`${names[winner]} wins`): `Set ${set}`;
 let html=SideoutMedia.show(m)+`<section class="board"><div class="eyebrow">${status} · ${r.finished?'FINAL':'LIVE'}</div><h1>${title}</h1><div class="score">${names.map((n,i)=>`<div><span>${n}</span><b>${r.points[i]}</b><small>${r.wins[i]} SETS</small></div>`).join('')}</div><footer>${r.finished?esc(r.outcome||'Match complete'):`Serving · ${names[r.serve]} · ${esc(m.teams[r.serve].players[r.order[r.serve]])}`}</footer></section>`;
 if(restricted)html+='<p class="tag">Sign in as the tournament organiser to score this fixture.</p>';
 if(r.finished&&r.winner!=null){
  const best=topScorers(m,r);
  if(best.length)html+='<section class="card"><small>TOP SCORER'+(best.length>1?'S':'')+'</small><h2>'+best.map(p=>esc(p.name)+' · '+esc(p.team)).join(' / ')+'</h2><b>'+best[0].points+' pts'+(best.length>1?' each':'')+'</b></section>';
 }
 if(!viewer&&!r.finished){
 const side=type==='Error'?1-pick:pick;
 const players=pick===null?[]:(r.lineups?.[side]||m.teams[side].players.map((_,i)=>i));
 html+=`<section class="card"><div class="row"><h2>${pick===null?'Who won the rally?':type===null?'How did they score?':type==='Error'?'Who made the error?':'Who scored?'}</h2>${pick!==null?btn('Back','back'):''}</div><div class="actions">${pick===null?m.teams.map((t,i)=>btn(t.name,'pick:'+i,'primary')).join(''):type===null?['Attack','Block','Ace','Error'].filter(s=>s!=='Ace'||pick===r.serve).map(s=>btn(s==='Error'?'Opponent error':s,'type:'+s)).join(''):players.map(i=>btn(m.teams[side].players[i],'player:'+i,'primary')).join('')+(type==='Error'?btn('Unknown player','player:unknown'):'')}</div></section>`;
 }
 if(!viewer&&r.finished)html+=`<div class="row">${btn('Share result','summary','primary')}${btn('Rematch','rematch')}</div>`;
 if(!viewer&&!r.finished)html+=window.SideoutCourt?.controls(m,r)||'';
 if(!viewer){html+=`<div class="row">${m.events.length&&!window.SideoutTournament?.isMatchLocked(m)?btn('Undo last action','undo'):''}${!r.finished?`<label>Server <select id="server">${(r.lineups?.[r.serve]||m.teams[r.serve].players.map((_,i)=>i)).map(i=>`<option value="${i}" ${i===r.order[r.serve]?'selected':''}>${esc(m.teams[r.serve].players[i])}</option>`).join('')}</select></label>`:''}</div>`;}
 html+=`<section class="card"><div class="row"><h2>Scorecard</h2><span class="tag">${m.rules.rotate?'Rotation on':'Fixed positions'}</span></div>${r.sets.map((pts,i)=>`<div class="log">Set ${i+1} · ${pts.join(' – ')}</div>`).join('')||'<p class="sub">Completed sets appear here.</p>'}<div class="scroll"><table><thead><tr><th>Player</th><th>Pts</th><th>Attack</th><th>Block</th><th>Ace</th><th>Error</th></tr></thead><tbody>${m.teams.map((t,i)=>`<tr><th colspan="6">${names[i]}</th></tr>`+t.players.map((p,j)=>{const s=r.stats[i][j];return `<tr><td>${esc(p)}</td><td><b>${s.Attack+s.Block+s.Ace}</b></td>${[s.Attack,s.Block,s.Ace,s.Error].map(v=>`<td>${v}</td>`).join('')}</tr>`;}).join('')).join('')}</tbody></table></div></section>`;
 html+=window.SideoutCourt?.report(m,r)||'';
 if(!viewer&&(!r.finished||m.umpire))html+=SideoutUmpires.picker(m.umpire,r.finished,true);
 if(!viewer&&r.finished&&m.umpire&&SideoutAccount.session())html+='<button type="button" data-official="jump" data-link="'+esc(JSON.parse(localStorage.getItem('sideout.live-links.v1')||'{}')[m.id]?.id||'')+'">My umpire ratings</button>';
 if(!viewer)html+=window.SideoutLive?.controls(m)||'';
 if(m.video&&validVideo(m.video))html+=`<a class="link" href="${esc(m.video)}" target="_blank" rel="noopener">Watch live on YouTube ↗</a>`;
 if(!viewer){html+=`<details><summary>${(onPhone||location.port!=='8787') ? 'Live video' : 'Share match &amp; live video'}</summary>${(onPhone||location.port!=='8787') ? '' : `<label>Spectator link<input readonly value="${esc(watchURL(m))}" onclick="this.select()"></label><span class="tag" id="sync"></span>` }<label>YouTube Live link<input type="url" id="video" value="${esc(m.video)}"></label>${btn('Save video link','video')}</details><div class="row">${btn('New match','new')}${btn('Delete match','remove','danger')}</div>${competitionMenu(m)}${library()}`;}
 const panels=root.querySelector('[data-match-id]')?.dataset.matchId===m.id?
  [...root.querySelectorAll('details[data-panel][open]')].map(d=>d.dataset.panel):[];
 root.innerHTML=html;
 root.querySelector('.board').dataset.matchId=m.id;
 for(const d of root.querySelectorAll('details[data-panel]'))d.open=panels.includes(d.dataset.panel);
 if(!viewer)syncStatus();
}
function render(){pick=null;type=null;if(page==='setup')setup();else match(current());}
function syncStatus(){const el=document.querySelector('#sync');if(el)el.textContent=published?'Score shared on this network.':'Saved on this phone. Waiting to share.';}
function change(fn){const m=current();if(window.SideoutTournament?.isMatchLocked(m))return notice('This fixture is locked.');const n=replay(m).sets.length,count=m.events.length;fn(m);m.rev++;published=false;persist();render();sync();
 const r=replay(m),p=r.sets[r.sets.length-1];
 if(r.sets.length>n)notice(`Set ${r.sets.length}: ${m.teams[p[0]>p[1]?0:1].name} won ${p.join(' – ')}`);
 else if(m.events.length>count&&m.events[m.events.length-1].kind==='timeout')notice('Timeout recorded.');}
root.addEventListener('change',e=>{
 if(e.target.matches('[data-roster]')){
  const select=e.target, side=select.dataset.roster, team=select.value===''?null:savedTeams()[Number(select.value)];
  SideoutRoster.fillAssociations(select.form,side,team);
  select.form.elements['team'+side].value=team?.name||'';
  select.form.querySelector('[data-bench="'+side+'"]').open=(team?.players.length||0)>6;
  for(let slot=0;slot<12;slot++)select.form.elements['player'+side+'_'+slot].value=team?.players[slot]||'';
  return;
 }
 if(e.target.id==='server'){const player=+e.target.value;change(m=>m.events.push({kind:'server',player}));}});
root.addEventListener('click',e=>{
 const a=e.target.closest('[data-act]')?.dataset.act;if(!a||view)return;
 const [action,value]=a.split(':');
 if(action==='auctions'){window.SideoutAuction?.open();return;}
 if(action==='remove'){
  if(window.SideoutTournament?.isMatchLocked(current()))return notice('A later tournament round has started.');
  if(confirm('Delete this match? Its score and spectator link will be removed.')){removeMatches([id]);window.sideoutHome?window.sideoutHome():(page='setup',render());}
  return;
 }
 if(action==='summary'){shareResult();return;}
 if(action==='rematch'){if(SideoutDrafts.read('setup')&&!confirm('Replace your match draft with this rematch?'))return;page='setup';setup(current());scrollTo(0,0);return;}
 if(action==='new'){page='setup';render();scrollTo(0,0);return;}
 if(action==='open'){page='game';id=value;published=false;render();sync();scrollTo(0,0);return;}
 if(action==='video'){const v=document.querySelector('#video').value.trim();if(v&&!validVideo(v))return notice('Enter an HTTPS YouTube link.');change(m=>m.video=v);return;}
 if(action==='undo'){if(window.SideoutTournament?.isMatchLocked(current()))return notice('A later tournament round has started.');if(confirm('Undo the most recent rally or server change?'))change(m=>m.events.pop());return;}
 if(action==='player'){const event={kind:'point',winner:pick,type,player:value==='unknown'?null:+value};change(m=>m.events.push(event));return;}
 if(!['pick','type','back'].includes(action))return;
 if(action==='pick')pick=+value;
 if(action==='type')type=value;
 if(action==='back'){if(type)type=null;else pick=null;}
 match(current());
});
function topScorers(m,r){
 const rows=m.teams.flatMap((t,i)=>t.players.map((name,j)=>{
  const s=r.stats[i][j];return {name,team:t.name,points:s.Attack+s.Ace+s.Block};
 }));
 const high=Math.max(...rows.map(p=>p.points));
 return rows.filter(p=>high>0&&p.points===high);
}
function shareResult(){
 const m=current(),r=replay(m);
 const top=r.winner==null?[]:topScorers(m,r);
 const text=`${m.teams[0].name} ${r.wins[0]} - ${r.wins[1]} ${m.teams[1].name}\nSets: ${r.sets.map(s=>s.join('-')).join(', ')}${top.length?`\nTop scorer${top.length>1?'s':''} · ${top.map(p=>p.name+' ('+p.team+')').join(', ')} · ${top[0].points} pts`:''}`;
 if(window.SideoutDevice)SideoutDevice.share(text);else if(navigator.share)navigator.share({text}).catch(()=>{});else window.open('https://wa.me/?text='+encodeURIComponent(text));
}
async function sync(){
 const m=current();if(m&&!view)window.SideoutLive?.update(m);
 if(onPhone||location.port!=='8787'||!m||syncing||view)return;syncing=true;
 const rev=m.rev,{secret,creator,umpire,...data}=m;data.teams=m.teams.map(({name,players})=>({name,players}));
 try{const res=await fetch('/api/'+m.id,{method:'PUT',headers:{'Content-Type':'application/json','X-Match-Key':secret},body:JSON.stringify(data)});published=res.ok&&id===m.id&&m.rev===rev;if(res.status===409)notice('A newer score exists. Use the original scoring phone.');}catch{published=false;}finally{syncing=false;syncStatus();}
}
async function watch(){try{const res=await fetch('/api/'+encodeURIComponent(view),{cache:'no-store'});if(!res.ok)throw Error();const data=await res.json();if(latest!==data.rev){match(data,true);latest=data.rev;}document.querySelector('#notice').textContent='';}catch{document.querySelector('#notice').textContent=latest?'Disconnected · showing last received score':'Waiting for the scorer to share this match…';}}
if(!view){window.SideoutLive?.resume(games);window.addEventListener('online',()=>window.SideoutLive?.resume(games));}
if(view){watch();setInterval(watch,3000);}else{render();sync();if(!onPhone)setInterval(()=>{if(!published)sync();},4000);window.addEventListener('storage',e=>{if(e.key===key){games=JSON.parse(e.newValue||'[]');if(page==='game'&&current())render();}});}
if(!onPhone&&'serviceWorker' in navigator&&window.isSecureContext)navigator.serviceWorker.register('/sw.js').catch(()=>{});

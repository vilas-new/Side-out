(function(){
'use strict';
const PROFILE_KEY='sideout.profiles.v1';
const statKeys=['Attack','Block','Ace','Error'];
const statLabels={matches:'Matches',sets:'Sets played',points:'Points',Attack:'Attacks',Block:'Blocks',Ace:'Aces',Error:'Errors',average:'Points per set'};
const standardPositions=['Setter','Outside hitter','Opposite','Middle blocker','Libero','Defensive specialist'];
const blankStats=()=>({Attack:0,Block:0,Ace:0,Error:0});
const normal=s=>s.trim().replace(/\s+/g,' ').toLowerCase();
function buildDirectory(matches,meta,filter,scoreMatch){
 const profiles=new Map();
 for(const m of matches){
  const r=scoreMatch(m);
  const isTournament=!!m.tournamentId;
  const include=filter==='all'||(filter==='tournament')===isTournament;
  for(let side=0;side<2;side++){
   const team=m.teams[side], duplicates=new Map();
   team.players.forEach((name,i)=>{
    const n=normal(name),occurrence=(duplicates.get(n)||0)+1;
    duplicates.set(n,occurrence);
    const account=team.playerIds?.[i];
    const entry=account?'account:'+account:JSON.stringify([normal(team.name),n,occurrence]);
    const id=account?entry:meta[entry]?.linkedTo||entry;
    if(!profiles.has(id))profiles.set(id,{id,name,entries:new Map(),teams:new Set(),history:[],totals:{...blankStats(),sets:0,matches:0,points:0,average:'—'}});
    const p=profiles.get(id);
    p.entries.set(entry,{name,team:team.name,occurrence});
    p.teams.add(team.name);
    if(entry===id&&!account)p.name=name;
    if(!include)return;
    const stats=r.stats[side][i],sets=r.setsPlayed[side][i];
    const played=sets>0;
    p.history.push({id:m.id,team:team.name,opponent:m.teams[1-side].name,stats,sets,played,isTournament,score:r.wins.join('–'),finished:r.finished});
    p.totals.matches+=Number(played);
    p.totals.sets+=sets;
    for(const k of statKeys)p.totals[k]+=stats[k];
   });
  }
 }
 for(const p of profiles.values()){
  p.totals.points=p.totals.Attack+p.totals.Block+p.totals.Ace;
  if(p.totals.sets)p.totals.average=(p.totals.points/p.totals.sets).toFixed(2);
 }
 return profiles;
}
function personalTotals(matches,playerId,scoreMatch){
 const totals={matches:0,points:0,sets:0,aces:0,blocks:0};
 for(const match of matches){
  const side=match.teams.findIndex(team=>team.playerIds?.includes(playerId));
  if(side<0)continue;
  const slot=match.teams[side].playerIds.indexOf(playerId),r=scoreMatch(match);
  const stats=r.stats[side][slot],sets=r.setsPlayed[side][slot];
  if(!stats||!sets)continue;
  totals.matches++;totals.sets+=sets;totals.aces+=stats.Ace;totals.blocks+=stats.Block;
  totals.points+=stats.Attack+stats.Ace+stats.Block;
 }
 return totals;
}
if(typeof module!=='undefined'&&module.exports){module.exports={buildDirectory,personalTotals};return;}
function rosterIdentity(){
 const account=window.SideoutAccount,card=account?.card();
 if(!card?.name)return null;
 let id=account.session()?.id;
 if(!id){
  const key='sideout.device-player.v1';id=localStorage.getItem(key);
  if(!id){id='local:'+token();localStorage.setItem(key,id);}
 }
 return {id,name:card.name};
}
window.SideoutRosterIdentity=rosterIdentity;
window.SideoutMyStats=(remote=[])=>{
 const me=rosterIdentity()?.id||'';
 const total=personalTotals(games,me,replay);
 const links=JSON.parse(localStorage.getItem('sideout.live-links.v1')||'{}');
 const local=new Set(games.filter(m=>m.teams.some(t=>t.playerIds?.includes(me))).flatMap(m=>[m.id,links[m.id]?.id]).filter(Boolean));
 for(const r of remote)if(!local.has(r.id)&&!local.has(r.source)&&r.sets){
  total.matches++;total.points+=r.points;total.sets+=r.sets;total.aces+=r.aces||0;total.blocks+=r.blocks||0;
 }
 return total;
};
function linkMe(teams){
 const seen=new Set();
 for(const team of teams)for(const id of team.playerIds||[]){
  if(!id)continue;
  if(seen.has(id)){notice('A linked player can only appear once. Check the teams.');return false;}
  seen.add(id);
 }
 return true;
}
const rosterFields=(form,side)=>Array.from({length:12},(_,i)=>form.elements['player'+side+'_'+i]);
function collectRoster(form,side){
 const fields=rosterFields(form,side).filter(input=>input.value.trim());
 return {name:form.elements['team'+side].value.trim(),players:fields.map(input=>input.value.trim()),
  playerIds:fields.map(input=>input.dataset.identityName===input.value.trim()?input.dataset.playerId||null:null)};
}
function fillAssociations(form,side,team){
 rosterFields(form,side).forEach((input,i)=>{
  input.dataset.playerId=team?.playerIds?.[i]||'';
  input.dataset.identityName=team?.players[i]||'';
 });
}
window.SideoutRoster={collectRoster,fillAssociations,linkMe};
document.addEventListener('input',e=>{
 const input=e.target;
 if(['setup','tournament-draft'].includes(input.form?.id)&&input.dataset.playerId&&input.dataset.identityName!==input.value.trim()){
  delete input.dataset.playerId;delete input.dataset.identityName;
 }
});
document.addEventListener('click',e=>{
 const button=e.target.closest('[data-roster-me]');
 if(!button||view)return;
 const me=rosterIdentity();
 if(!me)return notice('Create your player card in Me first.');
 const form=button.form,side=button.dataset.rosterMe;
 const fields=form.id==='setup'?rosterFields(form,side):Array.from({length:12},(_,i)=>form.elements['p'+side+'_'+i]);
 const existing=Array.from(form.querySelectorAll('[data-player-id]')).find(f=>f.dataset.playerId===me.id&&f.value.trim());
 if(existing){notice('You are already in this match.');return;}
 const same=fields.filter(f=>!f.dataset.playerId&&normal(f.value)===normal(me.name));
 if(same.length>1)return notice('Two names match. Clear your own slot and use Add me, then enter the other name.');
 const field=same[0]||fields.find(f=>!f.value.trim());
 if(!field)return notice('All player slots are filled.');
 field.value=me.name;field.dataset.identityName=me.name.trim();field.dataset.playerId=me.id;
 const bench=field.closest('details');if(bench)bench.open=true;
 SideoutDrafts.save(form);field.focus();notice('Added to the lineup.');
});
let filter='all',selected='',other='',query='',directory=new Map();
const meta=()=>JSON.parse(localStorage.getItem(PROFILE_KEY)||'{}');
const options=(values,chosen)=>values.map(([v,l])=>`<option value="${esc(v)}"${chosen===v?' selected':''}>${esc(l)}</option>`).join('');
const rowName=p=>`${p.name}${p.id.startsWith('account:')?' · ID '+p.id.slice(-6):''} · ${Array.from(p.teams).join(', ')}${p.entries.get(p.id)?.occurrence>1?' #'+p.entries.get(p.id).occurrence:''}`;
function saveMetadata(value){
 try{localStorage.setItem(PROFILE_KEY,JSON.stringify(value));return true;}
 catch{notice('Phone storage is unavailable. Profile changes could not be saved.');return false;}
}
function open(){
 if(view)return;
 page='profiles';query='';selected='';other='';filter='all';draw();
 scrollTo(0,0);
}
function draw(){
 const store=meta();directory=buildDirectory(games,store,filter,replay);
 const p=directory.get(selected),profile=store[selected]||{};
 const list=Array.from(directory.values()).sort((a,b)=>a.name.localeCompare(b.name)||rowName(a).localeCompare(rowName(b)));
 let html=`<section class="hero"><div class="eyebrow">PLAYER DIRECTORY</div><h1>${p?esc(p.name):'Players'}</h1><p>${p?esc(Array.from(p.teams).join(' · ')):'Career totals from matches saved on this phone.'}</p></section><div class="row">${btn('Back to scoring','profile-exit')}${p?btn('All players','profile-list'):''}</div>`;
 if(!p){
  html+=`<button class="wide primary" data-ui="online-players">Find online players &amp; compare</button><section class="card"><label>Search players or teams<input id="profile-search" type="search" value="${esc(query)}"></label><div id="profile-results"></div></section>`;
  root.innerHTML=html;showResults();return;
 }
 html+=`<section class="card"><div class="cols"><label>Include matches<select id="profile-filter">${options([['all','All matches'],['friendly','Friendly only'],['tournament','Tournaments only']],filter)}</select></label><label>Compare with<select id="profile-compare">${options([['','Choose a player'],...list.filter(q=>q.id!==p.id).map(q=>[q.id,rowName(q)])],other)}</select></label></div><div class="scroll"><table><thead><tr><th>Statistic</th><th>${esc(p.name)}</th>${other&&directory.has(other)?`<th>${esc(rowName(directory.get(other)))}</th>`:''}</tr></thead><tbody>${Object.entries(statLabels).map(([k,l])=>`<tr><td>${l}</td><td>${p.totals[k]}</td>${other&&directory.has(other)?`<td>${directory.get(other).totals[k]}</td>`:''}</tr>`).join('')}</tbody></table></div></section>`;
 html+=`<details class="card"><summary>Profile details</summary><form id="profile-edit"><label>Playing position<select name="position">${options([['','Unspecified'],...standardPositions.map(s=>[s,s])],profile.position||'')}</select></label><label>Height in cm<input type="number" name="height" min="40" max="280" value="${esc(profile.height||'')}"></label><label>Player card sharing<select name="visibility">${options([['private','Private'],['share','Allow sharing this card']],profile.visibility||'private')}</select></label><p class="tag">Match scorecards still show lineup names and rally stats.</p><button>Save profile</button></form></details>`;
 if(profile.visibility==='share')html+=btn('Share player card','profile-share');
 html+=`<section class="card"><h2>Match history</h2>${p.history.map(h=>`<div class="log"><b>${esc(h.team)} vs ${esc(h.opponent)}</b><div>${h.isTournament?'Tournament':'Friendly'} · ${h.finished?'Final':'In progress'} · ${h.played?h.stats.Attack+h.stats.Block+h.stats.Ace+' pts':'On roster'}</div><button type="button" data-profile-match="${esc(h.id)}">Open scorecard</button></div>`).join('')||'<p>No matches for this filter.</p>'}</section>`;
 const available=list.filter(q=>!q.id.startsWith('account:')&&q.id!==p.id&&q.entries.size===1&&!p.history.some(h=>q.history.some(j=>j.id===h.id)));
 html+=`<details><summary>Team history</summary><p>${esc(Array.from(p.teams).join(', '))}</p>${Array.from(p.entries).filter(([k])=>k!==p.id).map(([k,v])=>`<button type="button" data-profile-unlink="${esc(k)}">Separate ${esc(v.team)} entry</button>`).join('')}${available.length?`<form id="profile-link"><label>Another roster entry for this same player<select required name="entry">${options([['','Choose player and team'],...available.map(q=>[q.id,rowName(q)])],'')}</select></label><button>Link team history</button></form>`:''}</details>`;
 root.innerHTML=html;
}
function showResults(){
 const results=Array.from(directory.values()).filter(p=>normal(rowName(p)).includes(normal(query))).sort((a,b)=>rowName(a).localeCompare(rowName(b)));
 document.querySelector('#profile-results').innerHTML=results.map(p=>`<div class="log"><button type="button" data-profile-id="${esc(p.id)}">${esc(rowName(p))}</button></div>`).join('')||'<p>No matching players.</p>';
}
document.addEventListener('click',e=>{
 if(page!=='profiles'||view)return;
 const el=e.target.closest('button');if(!el)return;
 const {profileId,profileMatch,profileUnlink,act}=el.dataset;
 if(profileId){selected=profileId;other='';draw();scrollTo(0,0);}
 if(profileMatch){id=profileMatch;page='game';published=false;render();sync();scrollTo(0,0);}
 if(profileUnlink){const s=meta();if(s[profileUnlink])delete s[profileUnlink].linkedTo;if(saveMetadata(s))draw();}
 if(act==='profile-exit'){page=current()?'game':'setup';render();}
 if(act==='profile-list'){selected='';other='';draw();}
 if(act==='profile-share'){
  const p=directory.get(selected);if(meta()[selected]?.visibility!=='share')return;
  const text=`${rowName(p)}\n${filter==='all'?'All matches':filter==='friendly'?'Friendly matches':'Tournament matches'} · ${p.totals.matches} played · ${p.totals.points} points\n${p.totals.Attack} attacks · ${p.totals.Block} blocks · ${p.totals.Ace} aces`;
  if(window.SideoutDevice?.share)window.SideoutDevice.share(text);
  else if(navigator.share)navigator.share({text}).catch(()=>{});
  else window.prompt('Copy player card',text);
 }
});
document.addEventListener('input',e=>{if(e.target.id==='profile-search'){query=e.target.value;showResults();}});
document.addEventListener('change',e=>{
 if(e.target.id==='profile-filter'){filter=e.target.value;draw();}
 if(e.target.id==='profile-compare'){other=e.target.value;draw();}
});
document.addEventListener('submit',e=>{
 const form=e.target;if(view||!['profile-edit','profile-link'].includes(form.id))return;
 e.preventDefault();const s=meta(),data=new FormData(form);
 if(form.id==='profile-edit'){
  s[selected]={...s[selected],position:data.get('position'),height:data.get('height'),visibility:data.get('visibility')};
 }else{
  const entry=data.get('entry');
  const all=buildDirectory(games,s,'all',replay);
  const source=all.get(entry),target=all.get(selected);
  if(!source||!target||entry.startsWith('account:')||source.id===target.id||source.entries.size!==1)return;
  const matchIds=new Set(target.history.map(h=>h.id));
  if(source.history.some(h=>matchIds.has(h.id)))return notice('Both entries appear in one match. Keep them separate.');
  if(!confirm(`Link ${rowName(source)} to ${rowName(target)}?`))return;
  s[entry]={...s[entry],linkedTo:selected};
  // Combining records always requires choosing sharing consent again.
  s[selected]={...s[selected],visibility:'private'};
 }
 if(saveMetadata(s)){draw();notice('Profile saved.');}
});
window.SideoutProfiles={open,back(){if(!selected)return false;selected='';other='';draw();return true;}};
})();

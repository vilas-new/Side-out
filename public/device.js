savedTeams=()=>SideoutTeams.saved(); // match setup and tournaments also see "My teams"

const tabs=document.querySelector('#tabs'),avatar=document.querySelector('#avatar');
const glyphs={
 home:'M3 10 12 3l9 7v11h-6v-7H9v7H3Z',
 matches:'M3 5h18v15H3zM3 10h18M8 3v4m8-4v4M7 14h2m5 0h3m-10 3h2',
 start:'M5 12h14M12 5v14',
 tours:'M6 3h12v5a6 6 0 0 1-12 0ZM6 5H2q0 7 6 7m10-7h4q0 7-6 7M12 14v6m-5 1h10',
 teams:'M14 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM2 21v-2a6 5 0 0 1 6-5h4a6 5 0 0 1 6 5v2M17 4q6 4 0 8m2 3q3 1 3 5',
 score:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 12Q10 6 14 2M12 12q6 0 9 5m-9-5q-3 6-9 5M7 3q-3 6 1 13M4 18q8 3 14-4M12 6q6-1 10 5',
 register:'M14 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM2 21q0-7 8-7 4 0 6 2M19 6v6m-3-3h6',
 directory:'M4 20v-7h3v7zM11 20V4h3v16zM18 20V9h3v11z'
};
const glyph=k=>`<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${glyphs[k]}"/></svg>`;
tabs.innerHTML=[['home','Home'],['matches','Matches'],['start','Start'],['tours','Tournaments'],['teams','Teams']]
 .map(([k,l])=>`<button data-tab="${k}"><span aria-hidden="true">${glyph(k)}</span>${l}</button>`).join('');
let filter='live';

function setNav(){
 const hide=!!view||(page==='welcome'&&!SideoutAccount.canReturn());tabs.hidden=avatar.hidden=hide;
 avatar.textContent=(SideoutAccount.card()?.name||'P')[0].toUpperCase();
 const photo=SideoutMedia.safe(SideoutAccount.card()?.photo);
 if(photo)avatar.innerHTML='<img class="portrait" alt="" src="'+esc(photo)+'">';
 const now={home:'home',matches:'matches',setup:'start',game:'matches',tournament:'tours',room:'tours',teams:'teams'}[page];
 tabs.querySelectorAll('button').forEach(b=>b.dataset.tab===now?b.setAttribute('aria-current','page'):b.removeAttribute('aria-current'));
}
new MutationObserver(setNav).observe(root,{childList:true});
avatar.addEventListener('click',()=>{if(page==='welcome')SideoutAccount.cancel();SideoutAccount.me();});

function card(m){
 const r=replay(m),set=r.sets.length+1;
 const tour=JSON.parse(localStorage.getItem('sideout.tournaments.v1')||'[]').find(t=>t.id===m.tournamentId);
 const rows=m.teams.map((t,i)=>`<span class="mc-team ${r.finished&&r.winner===i?'won':''}"><b>${esc(t.name)}</b><em>${r.sets.map(s=>s[i]).join('  ')}${r.finished?'':'  '+r.points[i]}</em><strong>${r.wins[i]}</strong></span>`).join('');
 const result=!r.finished?`Set ${set} in progress. Tap to score`:r.winner==null?'Match abandoned':esc(m.teams[r.winner].name)+' won';
 return `<button class="mc" data-act="open:${esc(m.id)}">${SideoutMedia.show(m)}<span class="mc-head">${esc(tour?.name||'Friendly match')}<i class="${r.finished?'':'on'}">${r.finished?'Result':'Live'}</i></span>${rows}<span class="mc-foot">${result}</span></button>`;
}
const list=(items,empty)=>items.length?items.map(card).join(''):`<p class="empty">${empty}</p>`;

function goHome(){
 page='home';if(!SideoutAccount.card()){SideoutAccount.identity();return;}
 const live=games.filter(g=>!replay(g).finished);
 const tile=(ui,icon,label)=>`<button data-ui="${ui}"><span aria-hidden="true">${glyph(icon)}</span>${label}</button>`;
 root.innerHTML=`<div class="home-title"><small>COURTSIDE</small><h1>Hi, ${esc(SideoutAccount.card().name.split(" ")[0])}</h1></div><div class="quick">${tile('score','score','Start match')}${tile('tournaments','tours','Tournament')}${tile('register','register','Register')}${tile('directory','directory','Player stats')}</div>
 <button class="wide" data-ui="online-players">Find players &amp; compare</button><div id="around"></div><h2>${live.length?'Live now':'Recent matches'}</h2>${list((live.length?live:games).slice(0,4),'No matches yet. Add your teams, then tap Start.')}
 <button class="wide" data-ui="discover">Watch and follow other matches</button>`;
 const slot=document.querySelector('#around');
 if(SideoutAccount.host())fetch(SideoutAccount.host()+'/api/social/board?mode=discover&home=1',{cache:'no-store'})
  .then(r=>r.json()).then(({matches})=>{
   if(!slot.isConnected||!matches?.length)return;
   slot.innerHTML='<h2>From the community</h2>'+matches.slice(0,3).map(m=>
    `<button class="mc" data-watch="${esc(m.id)}">${SideoutMedia.show(m,true)}<span class="mc-head">${esc(m.tournament?.name||'Friendly match')}<i class="${m.final?'':'on'}">${m.final?'Final':'Live'}</i></span><span class="mc-team"><b>${esc(m.teams.join(' vs '))}</b><strong>${(m.final?m.wins:m.points).join(' – ')}</strong></span></button>`).join('');
  }).catch(()=>{});
 scrollTo(0,0);
}

function matches(){
 page='matches';
 const shown=games.filter(g=>replay(g).finished===(filter==='done'));
 root.innerHTML=`<h1>Matches</h1><div class="seg">${[['live','Live'],['done','Completed']].map(([k,l])=>`<button data-filter="${k}" aria-pressed="${filter===k}">${l}</button>`).join('')}</div>${list(shown,filter==='live'?'No match in progress.':'Finished matches appear here.')}`;
 scrollTo(0,0);
}

window.SideoutStartWithTeam=team=>{
 if(SideoutDrafts.read('setup')&&!confirm('Replace your match draft with this team?'))return;
 SideoutDrafts.drop('setup');page='setup';setup();
 const f=document.querySelector('#setup');
 f.elements.team0.value=team.name;
 team.players.forEach((p,i)=>f.elements['player0_'+i].value=p);
 SideoutRoster.fillAssociations(f,0,team);
 if(team.players.length>6)f.querySelector('[data-bench="0"]').open=true;
 SideoutDrafts.save(f);
 scrollTo(0,0);
};
window.sideoutHome=goHome;
function sideoutBack(){
 if(view||page==='home')return false;
 if(page==='welcome')return SideoutAccount.cancel();
 if(page==='profiles'&&SideoutProfiles.back())return true;
 if(page==='social'&&SideoutSocial.back())return true;
 if(page==='room'&&SideoutRoom.back())return true;
 if(page==='tournament'&&SideoutTournament.back())return true;
 if(page==='game'&&current()?.tournamentId){SideoutTournament.open(current().tournamentId);return true;}
 goHome();return true;
}
if(!view&&!onPhone){
 function track(){
  if(!history.state?.sideout&&page!=='home'&&(page!=='welcome'||SideoutAccount.canReturn()))
   history.pushState({sideout:true},'');
 }
 new MutationObserver(track).observe(root,{childList:true});
 window.addEventListener('popstate',()=>{if(!sideoutBack()&&!history.state?.sideout)history.back();});
}

document.addEventListener('click',e=>{
 const watch=e.target.closest('[data-watch]');if(watch){SideoutSocial.open(watch.dataset.watch);return;}
 const t=e.target.closest('[data-tab]')?.dataset.tab,a=e.target.closest('[data-ui]')?.dataset.ui;
 const f=e.target.closest('[data-filter]')?.dataset.filter;
 if(t&&page==='welcome')SideoutAccount.cancel();
 if(f){filter=f;matches();}
 if(t==='home')goHome();
 if(t==='matches')matches();
 if(t==='teams')SideoutTeams.open();
 if(t==='start'||a==='score'){page='setup';setup();scrollTo(0,0);}
 if(t==='tours'||a==='tournaments')SideoutTournament.open();
 if(a==='register')SideoutRoom.open();
 if(a==='online-players')SideoutSocial.open('','','players');
 if(a==='directory')SideoutProfiles.open();
 if(a==='discover')SideoutSocial.open('','','discover');
 if(a==='export'){
  const data=JSON.stringify(games.map(m=>({teams:m.teams.map(({name,players})=>({name,players})),rules:m.rules,events:m.events,tournamentId:m.tournamentId||null,result:replay(m)})),null,2);
  if(window.SideoutDevice)SideoutDevice.saveResults(data);
  else{const l=document.createElement('a');l.href=URL.createObjectURL(new Blob([data],{type:'application/json'}));l.download='sideout-results.json';l.click();setTimeout(()=>URL.revokeObjectURL(l.href),1000);}
 }
});

const params=new URLSearchParams(location.search),hex=/^[a-f0-9]{32}$/;
if(!view){
 SideoutAccount.resume();
 if(hex.test(params.get('room')||''))SideoutRoom.open(params.get('room'));
 else if(hex.test(params.get('match')||''))SideoutSocial.open(params.get('match'));
 else goHome();
}
setNav();
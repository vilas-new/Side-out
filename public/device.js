// Enables accounts, rooms and live scores when served by the club server or used in the APK.
window.SideoutService={base:()=>location.hostname==='appassets.androidplatform.net'?'https://sideout-live.vilas-sideout.workers.dev':(location.port==='8791'||location.hostname.endsWith('.workers.dev'))?location.origin:''};
savedTeams=()=>SideoutTeams.saved(); // match setup and tournaments also see "My teams"

const tabs=document.querySelector('#tabs'),avatar=document.querySelector('#avatar');
tabs.innerHTML=[['home','Home','⌂'],['matches','Matches','▤'],['start','Start','＋'],['tours','Tournaments','♕'],['teams','Teams','♧']]
 .map(([k,l,i])=>`<button data-tab="${k}"><span aria-hidden="true">${i}</span>${l}</button>`).join('');
let filter='live';

function setNav(){
 const hide=!!view||page==='welcome';tabs.hidden=avatar.hidden=hide;
 avatar.textContent=(SideoutAccount.card()?.name||'P')[0].toUpperCase();
 const now={home:'home',matches:'matches',setup:'start',game:'matches',tournament:'tours',room:'tours',teams:'teams'}[page];
 tabs.querySelectorAll('button').forEach(b=>b.dataset.tab===now?b.setAttribute('aria-current','page'):b.removeAttribute('aria-current'));
}
new MutationObserver(setNav).observe(root,{childList:true});
avatar.addEventListener('click',()=>SideoutAccount.me());

function card(m){
 const r=replay(m),set=r.sets.length+1;
 const tour=JSON.parse(localStorage.getItem('sideout.tournaments.v1')||'[]').find(t=>t.id===m.tournamentId);
 const rows=m.teams.map((t,i)=>`<span class="mc-team ${r.finished&&r.winner===i?'won':''}"><b>${esc(t.name)}</b><em>${r.sets.map(s=>s[i]).join('  ')}${r.finished?'':'  '+r.points[i]}</em><strong>${r.wins[i]}</strong></span>`).join('');
 const result=!r.finished?`Set ${set} in progress. Tap to score`:r.winner==null?'Match abandoned':esc(m.teams[r.winner].name)+' won';
 return `<button class="mc" data-act="open:${esc(m.id)}"><span class="mc-head">${esc(tour?.name||'Friendly match')}<i class="${r.finished?'':'on'}">${r.finished?'Result':'Live'}</i></span>${rows}<span class="mc-foot">${result}</span></button>`;
}
const list=(items,empty)=>items.length?items.map(card).join(''):`<p class="empty">${empty}</p>`;

function goHome(){
 page='home';if(!SideoutAccount.card()){SideoutAccount.identity();return;}
 const live=games.filter(g=>!replay(g).finished);
 const tile=(ui,icon,label)=>`<button data-ui="${ui}"><span aria-hidden="true">${icon}</span>${label}</button>`;
 root.innerHTML=`<div class="quick">${tile('score','🏐','Start match')}${tile('tournaments','🏆','Tournament')}${tile('register','📝','Register players')}${tile('directory','📊','Player stats')}</div>
 <h2>${live.length?'Live now':'Recent matches'}</h2>${list((live.length?live:games).slice(0,4),'No matches yet. Add your teams, then tap Start.')}
 <button class="wide" data-ui="discover">Watch and follow other matches</button>`;
 scrollTo(0,0);
}

function matches(){
 page='matches';
 const shown=games.filter(g=>replay(g).finished===(filter==='done'));
 root.innerHTML=`<h1>Matches</h1><div class="seg">${[['live','Live'],['done','Completed']].map(([k,l])=>`<button data-filter="${k}" aria-pressed="${filter===k}">${l}</button>`).join('')}</div>${list(shown,filter==='live'?'No match in progress.':'Finished matches appear here.')}`;
 scrollTo(0,0);
}

window.SideoutStartWithTeam=team=>{
 page='setup';setup();
 const f=document.querySelector('#setup');
 f.elements.team0.value=team.name;
 team.players.forEach((p,i)=>f.elements['player0_'+i].value=p);
 SideoutRoster.fillAssociations(f,0,team);
 if(team.players.length>6)f.querySelector('[data-bench="0"]').open=true;
 scrollTo(0,0);
};
window.sideoutHome=goHome;
function sideoutBack(){if(view||page==='home'||page==='welcome')return false;goHome();return true;}

document.addEventListener('click',e=>{
 const t=e.target.closest('[data-tab]')?.dataset.tab,a=e.target.closest('[data-ui]')?.dataset.ui;
 const f=e.target.closest('[data-filter]')?.dataset.filter;
 if(f){filter=f;matches();}
 if(t==='home')goHome();
 if(t==='matches')matches();
 if(t==='teams')SideoutTeams.open();
 if(t==='start'||a==='score'){page='setup';setup();scrollTo(0,0);}
 if(t==='tours'||a==='tournaments')SideoutTournament.open();
 if(a==='register')SideoutRoom.open();
 if(a==='directory')SideoutProfiles.open();
 if(a==='discover')SideoutSocial.open('','','discover');
 if(a==='export'){
  const data=JSON.stringify(games.map(m=>({teams:m.teams,rules:m.rules,events:m.events,tournamentId:m.tournamentId||null,result:replay(m)})),null,2);
  if(window.SideoutDevice)SideoutDevice.saveResults(data);
  else{const l=document.createElement('a');l.href=URL.createObjectURL(new Blob([data],{type:'application/json'}));l.download='sideout-results.json';l.click();setTimeout(()=>URL.revokeObjectURL(l.href),1000);}
 }
});

const params=new URLSearchParams(location.search),hex=/^[a-f0-9]{32}$/;
if(!view){
 if(hex.test(params.get('room')||''))SideoutRoom.open(params.get('room'));
 else if(hex.test(params.get('match')||''))SideoutSocial.open(params.get('match'));
 else goHome();
}
setNav();
const tabs=document.querySelector('#tabs'),avatar=document.querySelector('#avatar');
const tabItems=[['home','Home','⌂'],['matches','Matches','▤'],['players','Players','♧'],['me','Me','●']];
tabs.innerHTML=tabItems.map(([key,label,mark])=>`<button data-tab="${key}"><span aria-hidden="true">${mark}</span>${label}</button>`).join('');
function setNav(){
 const person=SideoutAccount.card(),hide=view||page==='welcome';tabs.hidden=!!hide;avatar.hidden=!!hide;
 avatar.textContent=(person?.name||'P').slice(0,1).toUpperCase();
 const section=page==='home'?'home':page==='me'||page==='profiles'?'me':page==='social'?(document.querySelector('[data-social=players][aria-pressed=true]')?'players':window.sideoutSocialTab||'matches'):'matches';
 tabs.querySelectorAll('button').forEach(b=>{if(b.dataset.tab===section)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});
}
new MutationObserver(setNav).observe(root,{childList:true});avatar.addEventListener('click',()=>SideoutAccount.me());
function matchRow(m){
 const r=replay(m),winner=r.winner,score=r.finished?(winner==null?'Abandoned':m.teams[winner].name+' won'):`${r.points.join(' – ')} · Set ${r.sets.length+1}`;
 return `<button class="match-row" data-act="open:${esc(m.id)}"><span class="match-indicator ${r.finished?'final':''}">${r.finished?'Final':'In play'}</span><span><b>${m.teams.map(t=>esc(t.name)).join(' vs ')}</b><small>${esc(score)}</small></span><i>›</i></button>`;
}
function goHome(){
 page='home';const p=SideoutAccount.card();if(!p){SideoutAccount.identity();return;}
 const live=games.find(g=>!replay(g).finished);
 root.innerHTML=`<div class="home-intro"><div><span class="kicker">MY VOLLEYBALL</span><h1>Hi, ${esc(p.name.split(/\s+/)[0])}</h1></div></div>
 <section class="court-card"><div class="court-lines" aria-hidden="true"></div><div class="court-copy"><span class="kicker">MATCH DAY</span><h2>${live?'Back on court':'Ready to play?'}</h2>${live?`<p>${live.teams.map(t=>esc(t.name)).join(' vs ')}</p><button class="primary" data-act="open:${esc(live.id)}">Resume scoring →</button>`:'<button class="primary" data-ui="score">Start a match →</button>'}</div></section>
 <div class="home-actions">${live?'<button data-ui="score">＋ New match</button>':''}<button data-ui="tournaments">Tournaments <span>↗</span></button><button data-ui="discover">Find a match <span>↗</span></button></div>
 <section class="home-section"><div class="section-title"><h2>Following</h2><button class="text-link" data-ui="feed">View feed →</button></div><div id="home-feed"></div></section>
 <section class="home-section"><div class="section-title"><h2>Your matches</h2>${games.length?'<button class="text-link" data-tab="matches">See all →</button>':''}</div>${games.length?games.slice(0,3).map(matchRow).join(''):'<p class="empty">Your scorecards will appear here after your first match.</p>'}</section>`;
 scrollTo(0,0);refreshHome();
}
async function refreshHome(){
 const box=document.querySelector('#home-feed');if(page!=='home'||!box)return;
 const s=SideoutAccount.session();
 if(!s){box.innerHTML='<p class="empty">Sign in to follow players and see their matches here. <button class="text-link" data-ui="connect">Sign in</button></p>';return;}
 try{
 const res=await fetch(SideoutAccount.host()+'/api/social/board?mode=feed',{headers:{Authorization:'Bearer '+s.token},cache:'no-store'});
 if(!res.ok)throw Error();const data=await res.json();if(box!==document.querySelector('#home-feed'))return;
 box.innerHTML=data.matches.length?data.matches.slice(0,3).map(m=>`<button class="match-row" data-live-id="${esc(m.id)}"><span class="match-indicator">${m.final?'Final':'Live'}</span><span><b>${m.teams.map(esc).join(' vs ')}</b><small>${m.points.join(' – ')} · Set ${m.set}</small></span><i>›</i></button>`).join(''):'<p class="empty">Follow teammates to see when they play. <button class="text-link" data-tab="players">Find players →</button></p>';
 }catch{box.innerHTML='<p class="empty">Feed unavailable. Your saved matches are ready to score.</p>';}
}
function matches(){
 page='matches';root.innerHTML=`<div class="page-head"><span class="kicker">MATCH CENTRE</span><h1>Matches</h1></div><div class="home-actions"><button class="primary" data-ui="score">＋ Start a match</button><button data-ui="tournaments">Tournaments</button></div><div class="section-title"><h2>On this device</h2><button data-ui="discover" class="text-link">Discover live →</button></div>${games.length?games.map(matchRow).join(''):'<p class="empty">Start a match to build your scorebook.</p>'}`;scrollTo(0,0);
}
window.sideoutHome=goHome;
function sideoutBack(){if(view||page==='home'||page==='welcome')return false;goHome();return true;}
document.addEventListener('click',e=>{
 const t=e.target.closest('[data-tab]')?.dataset.tab,a=e.target.closest('[data-ui]')?.dataset.ui,mid=e.target.closest('[data-live-id]')?.dataset.liveId;
 if(t==='home')goHome();
 if(t==='matches')matches();
 if(t==='players'){window.sideoutSocialTab='players';SideoutSocial.open('','','players');}
 if(t==='me')SideoutAccount.me();
 if(a==='score'){page='setup';setup();scrollTo(0,0);}
 if(a==='tournaments')SideoutTournament.open();
 if(a==='directory')SideoutProfiles.open();
 if(mid||a==='feed'||a==='discover'){window.sideoutSocialTab='matches';SideoutSocial.open(mid||'','',a==='feed'?'feed':'discover');}
 if(a==='export'){
 const data=JSON.stringify(games.map(m=>({teams:m.teams,rules:m.rules,events:m.events,tournamentId:m.tournamentId||null,result:replay(m)})),null,2);
 if(window.SideoutDevice)SideoutDevice.saveResults(data);else{const link=document.createElement('a');link.href=URL.createObjectURL(new Blob([data],{type:'application/json'}));link.download='sideout-results.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);}
 }
});
setInterval(()=>{if(page==='home'&&!document.hidden)refreshHome();},15000);
const linkParams=new URLSearchParams(location.search);
if(!view&&/^[a-f0-9]{32}$/.test(linkParams.get('room')||''))SideoutRoom.open(linkParams.get('room'),new URLSearchParams(location.hash.slice(1)).get('owner')||'');
else if(!view&&/^[a-f0-9]{32}$/.test(linkParams.get('match')||''))SideoutSocial.open(linkParams.get('match'));
else if(!view)goHome();
setNav();

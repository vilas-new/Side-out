(function(){
let mode='feed',selected='',tid='',query='',generation=0,activeHost='';
function host(){return window.SideoutAccount?.host()||'';}
function session(){return window.SideoutAccount?.session();}
async function api(path,body,secret=session()?.token,base=activeHost){
 if(!base)throw Error('Live scores are offline. You can still score a match on this phone.');
 const res=await fetch(base+'/api/social/'+path,{method:body?'POST':'GET',cache:'no-store',headers:{...(secret?{Authorization:'Bearer '+secret}:{}),...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
 const data=await res.json().catch(()=>({error:'Live scores are temporarily unavailable.'}));if(!res.ok||data.error)throw Error(data.error||'Service unavailable.');return data;
}
function button(label,action,attrs=''){return `<button type="button" data-social="${action}" ${attrs}>${esc(label)}</button>`;}
function open(match='',tournament='',initialMode='feed'){
 page='social';selected=match;tid=tournament;mode=match||tournament?'discover':['feed','discover','players'].includes(initialMode)?initialMode:'feed';activeHost=host();generation++;
 root.innerHTML=`<section class="hero"><div class="eyebrow">VOLLEYBALL</div><h1>${mode==='players'?'Players':'Live scores'}</h1></section><div class="row">${button('Following','feed')}${button('Discover','discover')}${button('Players','players')}</div><div id="social-content" aria-live="polite"></div>`;
 refresh();scrollTo(0,0);
}
function followButton(s,kind,target){const followed=s.follows.some(f=>f.kind===kind&&f.target===target);return button((followed?'Unfollow ':'Follow ')+kind,'follow',`data-kind="${kind}" data-target="${target}" data-on="${!followed}"`);}
async function refresh(){
 if(page!=='social')return;
 const serial=++generation,out=document.querySelector('#social-content');if(!out)return;
 if(!activeHost){out.textContent='Live scores are offline. Your saved matches are available on this phone.';return;}
 try{
 const s=await api('board?'+new URLSearchParams({mode,q:query,...(selected?{match:selected}:{}),...(tid?{tournament:tid}:{})}));if(serial!==generation||page!=='social')return;
 let html='';
 if(mode==='players'){
  html=`<section class="card"><h2>Find players</h2><form id="find-players"><label>Name or handle<input name="handle" value="${esc(query)}"></label><button class="primary">Search</button></form><h3>${query?'Results':'Following'}</h3>${s.players.map(p=>`<div class="row">${p.photo?`<img class="portrait" src="${esc(host())}/api/photo/player/${esc(p.id)}" alt="">`:""}<div class="player-name"><b>${esc(p.name)}</b><small>@${esc(p.handle)}</small></div>${followButton(s,'player',p.id)}</div>`).join('')||`<p>${!s.me?'Sign in to search for players.':query?'No player found. Try 3 or more letters.':'Search for people you know to follow them.'}</p>`}</section>`;
 }else{
  html=`<h2>${selected?'Match score':tid?'Tournament matches':mode==='feed'?'Your feed':'Discover matches'}</h2>`;
  for(const m of s.matches){
   const name=m.teams.join(' vs '),t=m.tournament;
   html+=`<section class="card">${SideoutMedia.show(m,true)}<small>${m.final?'FINAL':'LIVE · SET '+m.set}</small><h2>${esc(name)}</h2><div class="mini-score">${m.points.join(' – ')}</div><p>Sets ${m.wins.join(' – ')} · Updated ${esc(new Date(m.changed).toLocaleTimeString())}</p>${t?`<p>${button(t.name,'tournament',`data-target="${t.id}"`)} ${followButton(s,'tournament',t.id)}</p>`:''}<div class="row">${followButton(s,'match',m.id)} ${selected?'':button('View score','match',`data-target="${m.id}"`)}${m.video&&validVideo(m.video)?`<a class="link" target="_blank" rel="noopener" href="${esc(m.video)}">Watch live</a>`:''}</div>${selected&&s.me?`<p>Confirm your participation with the scorer to appear in your player network’s feed.</p><div class="row">${button('I’m playing','join')}${button('Remove my check-in','leave')}</div>`:''}</section>`;
  }
  if(!s.matches.length)html+=`<p class="card">${mode==='feed'?'Follow players, matches or tournaments in Discover. Matches with confirmed players in your network appear here.':'No published matches here yet.'}</p>`;
 }
 if(out.innerHTML!==html)out.innerHTML=html;
 }catch(e){if(serial===generation&&page==='social'){if(!out.children.length)out.textContent='Live scores are temporarily unavailable. Try again when connected.';else notice('Live updates paused. Reconnecting…');}}
}
document.addEventListener('submit',e=>{if(e.target.id==='find-players'){e.preventDefault();query=new FormData(e.target).get('handle');refresh();}});
document.addEventListener('click',async e=>{
 const approvals=e.target.closest('[data-checkins]');
 if(approvals){try{
 const link=JSON.parse(localStorage.getItem('sideout.live-links.v1'))[approvals.dataset.checkins];
 const rows=await api('approvals?match='+link.id,null,link.token,link.host);
 const container=approvals.closest('details');
 container.querySelector('.requests')?.remove();
 const list=document.createElement('div');list.className='requests';container.append(list);
 if(!rows.length)list.textContent='No player check-ins yet.';
 for(const p of rows){const b=document.createElement('button');b.textContent=(p.approved?'Remove confirmation for @':'Confirm @')+p.handle;b.onclick=async()=>{try{await api('approve',{match:link.id,player:p.id,approved:!p.approved},link.token,link.host);notice('Participation updated.');b.remove();}catch(err){notice(err.message);}};list.append(b);}
 }catch(err){notice(err.message);}return;}
 const b=e.target.closest('[data-social]');if(!b)return;const a=b.dataset.social,acct=session();
 try{
 if(['feed','discover','players'].includes(a)){selected='';tid='';mode=a;await refresh();return;}
 if(a==='match'){open(b.dataset.target);return;}
 if(a==='tournament'){open('',b.dataset.target);return;}
 if(!acct){window.SideoutAccount?.open();return;}
 if(a==='follow')await api('follow',{kind:b.dataset.kind,target:b.dataset.target,on:b.dataset.on==='true'});
 if(a==='join'||a==='leave'){await api('playing',{match:selected,on:a==='join'});notice(a==='join'?'Check-in sent to the scorer.':'Check-in removed.');}
 await refresh();
 }catch(err){notice(err.message);}
});
setInterval(()=>{if(page==='social'&&mode!=='players'&&!document.hidden)refresh();},7000);
window.SideoutSocial={open};
})();

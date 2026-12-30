(function(){
'use strict';
const linkKey='sideout.live-links.v1';
const matches=new Map(),busy=new Set(),blocked=new Set(),messages=new Map();
function read(k){return JSON.parse(localStorage.getItem(k)||'{}');}
function settings(){return {host:window.SideoutAccount?.host()||''};}
function canPublish(){
    if(!settings().host){notice('Online sharing is unavailable. You can keep scoring on this phone.');return false;}
    if(!window.SideoutAccount?.session()?.token){window.SideoutAccount?.open();return false;}
    return true;
}
const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const rand=n=>Array.from(crypto.getRandomValues(new Uint8Array(n)),x=>x.toString(16).padStart(2,'0')).join('');
function button(t,a){return `<button type="button" data-live-action="${a}">${t}</button>`;}
function inner(id){
    const link=read(linkKey)[id];
    if(!link){
        if(!settings().host)return '<p>Online sharing is unavailable. Your match is saved on this phone.</p>';
        return '<p>Publish your banner, location, team scores, tournament name and video link. Confirmed players keep final stats after sharing stops. Players selected by account can confirm their own slot by checking in.</p>'+button(window.SideoutAccount?.session()?.token?'Publish live score':'Sign in to publish','start');
    }
    const label=messages.get(id)||(link.closing?'Removing the link when connected.':link.ack?'Score shared.':'Waiting to publish.');
    return `<p role="status">${escape(label)}</p>${!link.closing&&link.ack?`<label>Spectator link<input readonly value="${escape(link.host+'/m/'+link.id)}" onclick="this.select()"></label>${button('Share link','share')}`:''} <div class="row">${link.ack&&!link.closing?'<button type="button" data-checkins="'+escape(id)+'">Confirm players</button>':''}${button('Retry now','retry')}${blocked.has(id)?button('Sign in','signin'):''}${!link.closing?button('Stop sharing','stop'):''}</div>`;
}
function controls(m){matches.set(m.id,m);return `<details data-live="${escape(m.id)}"><summary>Share score online</summary><div data-live-body>${inner(m.id)}</div></details>`;}
function refresh(id){
    const el=document.querySelector(`[data-live="${id}"] [data-live-body]`);if(el)el.innerHTML=inner(id);
}
function snapshot(m){
    const r=replay(m);
    const t=m.tournamentId && JSON.parse(localStorage.getItem('sideout.tournaments.v1')||'[]').find(t=>t.id===m.tournamentId);
    const slots={},invited={};
    r.stats.forEach((team,i)=>team.forEach((s,j)=>{
        const slot=i*12+j,account=m.teams[i].playerIds?.[j];
        if(/^[a-f0-9]{32}$/.test(account))invited[slot]=account;
        slots[slot]={sets:r.setsPlayed[i][j],points:s.Attack+s.Ace+s.Block,
            attacks:s.Attack,aces:s.Ace,blocks:s.Block,errors:s.Error};
    }));
    const player=window.SideoutAccount?.session()?.id;
    const side=player?m.teams.findIndex(t=>t.playerIds?.includes(player)):-1;
    const selfSlot=side<0?null:side*12+m.teams[side].playerIds.indexOf(player);
    return {source:m.id,invited,winner:r.winner,umpire:m.umpire?.id||null,endedEarly:!!r.outcome,slots,selfSlot,venue:m.venue||t?.venue||'',banner:!!SideoutMedia.cover(m),tournament:t?{id:t.id,name:t.name}:null,video:m.video||'',rev:m.rev,teams:m.teams.map(t=>t.name),points:r.points,wins:r.wins,final:r.finished,set:r.sets.length+(r.finished?0:1)};
}
function saveLink(id,value){
    const all=read(linkKey);
    if(value)all[id]=value;else delete all[id];
    localStorage.setItem(linkKey,JSON.stringify(all));
}
async function update(m){
    matches.set(m.id,m);
    if(m.tournamentId&&SideoutTournament.mayManage(m))syncDraw(m.tournamentId);
    const id=m.id,link=read(linkKey)[id];
    if(m.tournamentId&&!link?.closing&&!SideoutTournament.mayManage(m))return;
    if(!link || busy.has(id)||blocked.has(id)||(!link.closing&&link.ack>=m.rev))return;
    busy.add(id);
    const rev=m.rev, config=settings(), abort=new AbortController();
    const timeout=setTimeout(()=>abort.abort(),12000);
    let done=false;
    try{
        const headers={Authorization:'Bearer '+link.token};
        const session=window.SideoutAccount?.session();
        if(link.host===config.host&&session?.token)headers['X-Player-Session']=session.token;
        // If Stop follows a rally or undo, flush that revision before closing.
        if(link.closing&&link.ack>0&&link.ack<rev&&m.teams){
            const flush=await fetch(link.host+'/api/m/'+link.id,{method:'PUT',
                headers:{...headers,'Content-Type':'application/json'},credentials:'omit',redirect:'error',
                signal:abort.signal,body:JSON.stringify(snapshot(m))});
            if(!flush.ok&&![409,410].includes(flush.status))throw Error('Final update pending');
        }
        if(!link.closing)headers['Content-Type']='application/json';
        const res=await fetch(link.host+'/api/m/'+link.id,{method:link.closing?'DELETE':'PUT',headers,credentials:'omit',redirect:'error',signal:abort.signal,body:link.closing?undefined:JSON.stringify(snapshot(m))});
        if(res.ok&&!link.closing&&!link.ack&&SideoutMedia.cover(m)){
            await SideoutMedia.upload('match',link.id,link.token,SideoutMedia.cover(m),link.host,abort.signal);
        }
        const current=read(linkKey)[id];if(current?.id!==link.id)return;
        if(res.ok||res.status===410){
            if(link.closing || res.status===410){saveLink(id,null);messages.delete(id);}
            else{current.ack=rev;saveLink(id,current);messages.set(id,current.closing?'Stopping sharing…':'Score shared.');}
            done=true;
        }else if([400,401,403,404,409,413].includes(res.status)){
            blocked.add(id);
            messages.set(id,[401,403].includes(res.status)?'Sign in and retry sharing.':res.status===409?'A newer score is already published. Stop sharing to start a new link.':'Sharing is unavailable for this link.');
        }else messages.set(id,'Service temporarily unavailable. Will retry.');
    }catch{messages.set(id,link.closing?'Offline. Removal will retry when connected.':'Waiting for the service. Your score stays saved on this phone.');}
    finally{
        clearTimeout(timeout);busy.delete(id);refresh(id);
        if(done&&read(linkKey)[id])update(matches.get(id));
    }
}
const toursKey='sideout.live-tournaments.v1';
// Keep one pending revision per tournament. Retry edits and removals after reconnect.
const queueKey='sideout.draw-queue.v1',sending=new Set(),last=new Map();
function syncDraw(tid,remove=false){
    const host=read(toursKey)[tid],account=window.SideoutAccount?.session();
    if(!remove&&!host)return;
    const t=JSON.parse(localStorage.getItem('sideout.tournaments.v1')||'[]').find(x=>x.id===tid);
    if(!remove&&(!t||t.organiser&&t.organiser!==account?.id))return;
    const pending=read(queueKey),previous=pending[tid];
    const owner=t?.organiser||previous?.owner||account?.id;
    const draw=remove?null:SideoutTournament.shareData(t);
    const json=JSON.stringify(draw);
    if(!previous&&last.get(tid)===json)return;
    if(!previous||JSON.stringify(previous.draw)!==json){
        pending[tid]={host:host||previous?.host||settings().host,owner,rev:Math.max(Date.now(),(previous?.rev||0)+1),draw};
        try{localStorage.setItem(queueKey,JSON.stringify(pending));}
        catch{return notice('Could not queue the public draw. Check storage.');}
    }
    sendDraw(tid);
}
async function sendDraw(tid){
    const item=read(queueKey)[tid],a=window.SideoutAccount?.session();
    if(!item||sending.has(tid)||!a||item.host!==settings().host||item.owner&&item.owner!==a.id)return;
    sending.add(tid);
    const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),12000);
    try{
        const res=await fetch(item.host+'/api/social/draw',{method:'POST',headers:{Authorization:'Bearer '+a.token,'Content-Type':'application/json'},body:JSON.stringify({id:tid,rev:item.rev,draw:item.draw}),signal:abort.signal});
        if(!res.ok){notice('Draw update pending. Check the organiser account and connection.');return;}
        const pending=read(queueKey);
        if(pending[tid]?.rev===item.rev){
            last.set(tid,JSON.stringify(item.draw));delete pending[tid];localStorage.setItem(queueKey,JSON.stringify(pending));
        }
    }catch{notice('Draw update saved for retry.');}
    finally{
        clearTimeout(timer);sending.delete(tid);
        const next=read(queueKey)[tid];if(next&&next.rev!==item.rev)sendDraw(tid);
    }
}
function retryDraws(){Object.keys(read(queueKey)).forEach(sendDraw);}
window.addEventListener('online',retryDraws);
setInterval(retryDraws,30000);
function tournamentControls(tid){
    const enabled=!!read(toursKey)[tid];
    return '<details><summary>Tournament live scores</summary><p>Publish the banner, location and team scores for every fixture started in this tournament. Followers can see the fixture list, courts, times and standings before the first serve. Confirm check-ins to share individual totals with those players.</p><button type="button" data-publish-tour="'+escape(tid)+'">'+(enabled?'Stop tournament sharing':'Share tournament scores')+'</button></details>';
}
function newFixture(m){
    const host=read(toursKey)[m.tournamentId];
    if(!host||read(linkKey)[m.id])return;
    saveLink(m.id,{host,id:rand(16),token:rand(32),ack:0,details:true,slots:true,closing:false});
    update(m);
}
document.addEventListener('click',e=>{
    const b=e.target.closest('[data-publish-tour]');if(!b)return;
    const tid=b.dataset.publishTour, map=read(toursKey);
    try{
        if(map[tid]){
            if(!confirm('Stop sharing the draw and all match links? Confirmed final stats stay in player accounts.'))return;
            syncDraw(tid,true);delete map[tid];localStorage.setItem(toursKey,JSON.stringify(map));
            for(const m of games.filter(m=>m.tournamentId===tid)){
                const link=read(linkKey)[m.id];if(link){link.closing=true;saveLink(m.id,link);blocked.delete(m.id);update(m);}
            }
        }else{
            if(!canPublish())return;const cfg=settings();
            map[tid]=cfg.host;localStorage.setItem(toursKey,JSON.stringify(map));
            games.filter(m=>m.tournamentId===tid).forEach(newFixture);
        }
        SideoutTournament.open(tid);
    }catch(err){notice(err.message);}
});
function resume(games){
    // Upgrade old public scores once so existing confirmations can be mapped to a slot.
    const links=read(linkKey);let dirty=false;
    for(const m of games){
        const l=links[m.id];
        if(m.tournamentId&&!SideoutTournament.mayManage(m))continue;
        if(l&&!l.closing&&!l.details){
            m.rev++;
            l.details=true;l.slots=true;dirty=true;
        }
    }
    if(dirty&&persist())localStorage.setItem(linkKey,JSON.stringify(links));
    retryDraws();
    Object.keys(read(toursKey)).forEach(tid=>syncDraw(tid));
    games.forEach(m=>{matches.set(m.id,m);if(read(linkKey)[m.id])update(m);});
    // Retry removal of links whose match was deleted while offline.
    Object.entries(read(linkKey)).forEach(([id,l])=>{if(l.closing&&!matches.has(id)){matches.set(id,{id,rev:0});update(matches.get(id));}});
}
function remove(m){const link=read(linkKey)[m.id];if(!link)return;link.closing=true;matches.set(m.id,m);saveLink(m.id,link);blocked.delete(m.id);update(m);}
function forgetTournament(tid){const map=read(toursKey);if(map[tid])syncDraw(tid,true);delete map[tid];localStorage.setItem(toursKey,JSON.stringify(map));}
document.addEventListener('click',async e=>{
    const b=e.target.closest('[data-live-action]');if(!b)return;
    const el=b.closest('[data-live]'),id=el.dataset.live,m=matches.get(id);
    if(!m)return;
    const action=b.dataset.liveAction;
    try{
        const link=read(linkKey)[id];
        if(action==='start'){
            if(link)return;
            if(!canPublish())return;
            const {host}=settings();
            saveLink(id,{host,id:rand(16),token:rand(32),ack:0,details:true,slots:true,closing:false});
        }else if(!link)return;
        else if(action==='share'){
            const url=link.host+'/m/'+link.id;
            if(window.SideoutDevice?.share)window.SideoutDevice.share(url);
            else if(navigator.share)await navigator.share({title:'Sideout match score',url});
            else{const input=el.querySelector('input[readonly]');input.select();notice('Copy the selected link to share it.');}
            return;
        }else if(action==='stop'){
            if(!confirm('Remove this spectator link? Confirmed final stats stay in player accounts. In-progress stats will be removed.'))return;
            link.closing=true;saveLink(id,link);
        }else if(action==='signin'){window.SideoutAccount?.open();return;}
        blocked.delete(id);messages.delete(id);refresh(id);update(m);
    }catch(err){if(err.name!=='AbortError')notice(err.message);}
});
setInterval(()=>{if(document.visibilityState==='visible')Object.keys(read(linkKey)).forEach(id=>{if(matches.has(id))update(matches.get(id));});},30000);
window.SideoutLive={syncDraw,retryDraws,remove,forgetTournament,controls,update,resume,settings,newFixture,tournamentControls};
})();

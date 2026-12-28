/* Fixtures reference immutable tournament roster indices. Recalculate tables
   from the scorer's event log so an undo also updates the tournament. */
const SideoutTournament = (() => {
  const storageKey = 'sideout.tournaments.v1';
  const formats = {league:'Round robin', cup:'Knockout', pools:'Groups + knockout'};
  const blankTeam = () => ({name:'', players:[]});
  let draft;

  function roundRobin(seeds, prefix, group) {
    const ring = seeds.slice();
    if (ring.length % 2) ring.push(null);
    const fixtures = [];
    for (let round = 1; round < ring.length; round++) {
      for (let i = 0; i < ring.length / 2; i++) {
        const sides = [ring[i],ring[ring.length-1-i]];
        if (sides.includes(null)) continue;
        if (round % 2 === 0) sides.reverse();
        fixtures.push({id:prefix+'-'+round+'-'+i, sides, group, stage:0, label:(group?'Group '+group+' · ':'')+'Round '+round});
      }
      ring.splice(1,0,ring.pop());
    }
    return fixtures;
  }

  function table(seeds, fixtures, results) {
    const rows = new Map(seeds.map(seed => [seed,{seed,played:0,won:0,points:0,setsFor:0,setsAgainst:0,for:0,against:0}]));
    for (const f of fixtures) {
      const r = results.get(f.id);
      if (!r?.finished) continue;
      f.sides.forEach((seed,i) => {
        const row = rows.get(seed), won = r.wins[i] > r.wins[1-i];
        row.played++; row.won += Number(won);
        const close = r.sets.length > 1 && Math.abs(r.wins[0]-r.wins[1]) === 1;
        row.points += won ? (close?2:3) : (close?1:0);
        row.setsFor += r.wins[i]; row.setsAgainst += r.wins[1-i];
        for (const pts of r.sets) {row.for += pts[i]; row.against += pts[1-i];}
      });
    }
    const ratio = (a,b) => b ? a/b : (a ? Infinity : 0);
    return [...rows.values()].sort((a,b) => b.won-a.won || b.points-a.points ||
      ratio(b.setsFor,b.setsAgainst)-ratio(a.setsFor,a.setsAgainst) ||
      ratio(b.for,b.against)-ratio(a.for,a.against) || a.seed-b.seed);
  }

  function schedule(t, results) {
    const seeds = t.teams.map((_,i)=>i);
    const fs = [], tables = [];
    let slots = [], champion = null;
    if (t.format === 'league' || t.format === 'pools') {
      const groups = t.format==='league'?[seeds]:[seeds.filter(i=>i%2===0),seeds.filter(i=>i%2===1)];
      groups.forEach((members,i)=>{
        const group = groups.length>1?['A','B'][i]:'';
        const matches = roundRobin(members,'g'+i,group);
        fs.push(...matches);
        tables.push({group,rows:table(members,matches,results)});
      });
      if (fs.some(f=>!results.get(f.id)?.finished)) return {fs,tables,champion};
      if(t.format==='league') return {fs,tables,champion:tables[0].rows[0].seed};
      const [a,b]=tables.map(group=>group.rows.map(row=>row.seed));
      slots=[a[0],b[1],b[0],a[1]];
    } else {
      // Seed order separates the strongest seeds and gives opening byes to the top seeds.
      let order=[1,2];
      while(order.length<seeds.length) {
        const total=order.length*2+1;
        order=order.flatMap(s=>[s,total-s]);
      }
      slots=order.map(s=>seeds[s-1]??null);
    }
    for(let stage=1; slots.length>=2; stage++) {
      const next=[];
      for(let i=0;i<slots.length;i+=2) {
        const sides=slots.slice(i,i+2), fid='k'+stage+'-'+i;
        if(sides.includes(null)) {next.push(sides.find(x=>x!==null));continue;}
        const label=slots.length===2?'Final':slots.length===4?'Semifinal':slots.length===8?'Quarterfinal':'Round of '+slots.length;
        const r=results.get(fid);
        fs.push({id:fid,sides,stage,label});
        next.push(r?.finished?sides[Number(r.wins[1]>r.wins[0])]:undefined);
      }
      if(next.includes(undefined)) break;
      if(next.length===1){champion=next[0];break;}
      slots=next;
    }
    return {fs,tables,champion};
  }

  function all(){return JSON.parse(localStorage.getItem(storageKey)||'[]');}
  function savedRosters() {
    const unique=new Map();
    const candidates=[...savedTeams(),...all().flatMap(t=>t.teams)];
    for(const t of candidates) if(!unique.has(t.name.toLowerCase())) unique.set(t.name.toLowerCase(),t);
    return [...unique.values()];
  }
  function copyRoster(team) {
    return {name:team.name, players:[...team.players], playerIds:team.players.map((_,i)=>team.playerIds?.[i]||null)};
  }
  function makeDraft(teams=[blankTeam(),blankTeam()]) {
    return {name:'',format:'league',best:3,target:25,decider:15,rotate:true,teams:teams.map(copyRoster)};
  }
  function importTeams(teams, title='') {draft=makeDraft(teams);draft.name=title;page='tournament';drawDraft();scrollTo(0,0);}
  function button(label,action,value='',cls='') {
    return '<button type="button" class="'+cls+'" data-tour="'+action+'" data-value="'+esc(value)+'">'+esc(label)+'</button>';
  }
  function options(values,selected){return values.map(([v,n])=>'<option value="'+esc(v)+'" '+(String(v)===String(selected)?'selected':'')+'>'+esc(n)+'</option>').join('');}
  function open(tid) {
    if(view)return;
    page='tournament';
    const tournaments=all(), t=tournaments.find(item=>item.id===tid);
    if(t) drawDashboard(t);
    else root.innerHTML='<div class="page-head"><h1>Tournaments</h1></div><div class="home-actions">'+button('Create tournament','new','','primary')+(window.SideoutService?.base()?button('Player registrations','registration'):'')+'</div>'+tournaments.map(t=>'<section class="card">'+SideoutMedia.show(t)+'<h2>'+esc(t.name)+'</h2><p>'+formats[t.format]+' · '+t.teams.length+' teams</p>'+button('Open tournament','open',t.id)+'</section>').join('')+(!tournaments.length?'<p class="empty">Choose your teams and format to generate fixtures and standings.</p>':'');
    scrollTo(0,0);
  }
  function drawDraft() {
    const rosters=savedRosters();
    const playerInput=(t,i,p)=>'<label>Player '+(p+1)+'<input maxlength="65" name="p'+i+'_'+p+'" value="'+esc(t.players[p]||'')+'"></label>';
    const fields=draft.teams.map((t,i)=>'<details class="card" '+(!t.name?'open':'')+'><summary>Team '+(i+1)+(t.name?' · '+esc(t.name):'')+'</summary>'+
      (rosters.length?'<label>Use a saved team<select data-tour-roster="'+i+'"><option value="">Choose team</option>'+options(rosters.map((r,j)=>[j,r.name]),'')+'</select></label>':'')+
      '<label>Team name<input name="name'+i+'" maxlength="60" value="'+esc(t.name)+'"></label>'+playerInput(t,i,0)+'<details '+(t.players.length>1?'open':'')+'><summary>More players</summary><div class="cols">'+Array.from({length:11},(_,p)=>playerInput(t,i,p+1)).join('')+'</div></details>'+ (draft.teams.length>2?button('Remove team','remove',i):'')+'</details>').join('');
    root.innerHTML='<div class="row">'+button('Tournaments','open')+'</div><form id="tournament-draft"><section class="card"><h1>New tournament</h1><label>Tournament name<input maxlength="80" name="title" value="'+esc(draft.name)+'"></label><label>Format<select name="format">'+options(Object.entries(formats),draft.format)+'</select></label><div class="cols"><label>Sets<select name="best">'+options([[1,'One set'],[3,'Best of 3'],[5,'Best of 5']],draft.best)+'</select></label><label>Rotation<select name="rotate">'+options([['yes','With rotation'],['no','Without rotation']],draft.rotate?'yes':'no')+'</select></label><label>Points per set<input type="number" min="1" max="99" name="target" value="'+draft.target+'"></label><label>Deciding set points<input type="number" min="1" max="99" name="decider" value="'+draft.decider+'"></label></div></section>'+SideoutMedia.fields(draft)+fields+'<div class="row">'+(draft.teams.length<16?button('Add team','add'):'')+button('Create fixtures','create','','primary')+'</div></form>';
  }
  function readDraft() {
    const f=new FormData(document.querySelector('#tournament-draft'));
    const get=k=>String(f.get(k)||'').trim();
    draft.banner=get('banner');draft.venue=get('venue');draft.name=get('title');draft.format=get('format');draft.best=+get('best');
    draft.target=+get('target');draft.decider=+get('decider');draft.rotate=get('rotate')==='yes';
    draft.teams=draft.teams.map((team,i)=>{
      const entries=Array.from({length:12},(_,p)=>({name:get('p'+i+'_'+p),slot:p})).filter(p=>p.name);
      return {name:get('name'+i),players:entries.map(p=>p.name),playerIds:entries.map(p=>p.name===team.players[p.slot]?team.playerIds?.[p.slot]||null:null)};
    });
  }
  function create() {
    readDraft();
    if(!draft.name || draft.teams.some(t=>!t.name||!t.players.length))return notice('Enter a tournament name, each team name, and at least one player per team.');
    if(new Set(draft.teams.map(t=>t.name.toLowerCase())).size!==draft.teams.length)return notice('Each team needs a different name.');
    if(draft.format==='pools' && draft.teams.length<4)return notice('Groups + knockout requires four or more teams.');
    if([draft.target,draft.decider].some(n=>!Number.isInteger(n)||n<1||n>99))return notice('Set targets must be whole numbers from 1 to 99.');
    const {name,format,best,target,decider,rotate,teams}=draft;
    const tournament={organiser:window.SideoutAccount?.session()?.id||null,banner:draft.banner,venue:draft.venue,id:token(),name,format,teams,rules:{best,target,decider,rotate,first:0}};
    try {localStorage.setItem(storageKey,JSON.stringify([tournament,...all()]));}
    catch {return notice('Tournament could not be saved. Check phone storage.');}
    draft=null;open(tournament.id);
  }
  function context(t) {
    const matches=new Map(games.filter(m=>m.tournamentId===t.id).map(m=>[m.fixtureId,m]));
    const results=new Map([...matches].map(([key,m])=>[key,replay(m)]));
    const result=schedule(t,results);
    const order=new Map((t.order||[]).map((id,i)=>[id,i]));
    result.fs.sort((a,b)=>a.stage-b.stage||(order.get(a.id)??999)-(order.get(b.id)??999));
    return {...result,matches,results};
  }
  function leaderboard(t,ctx) {
    const rows=t.teams.map(team=>team.players.map(name=>({team:team.name,name,Attack:0,Block:0,Ace:0,Error:0})));
    for(const f of ctx.fs) {
      const r=ctx.results.get(f.id);
      if(!r?.finished)continue;
      f.sides.forEach((seed,i)=>r.stats[i].forEach((s,p)=>{
        const target=rows[seed][p];
        for(const k of ['Attack','Block','Ace','Error'])target[k]+=s[k];
      }));
    }
    return rows.flat().map(s=>({...s,points:s.Attack+s.Block+s.Ace})).sort((a,b)=>b.points-a.points);
  }
  // Existing offline tournaments continue to belong to the scoring device.
  function canEdit(t){return !!t&&(!t.organiser||t.organiser===window.SideoutAccount?.session()?.id);}
  function drawDashboard(t) {
    const owner=canEdit(t);
    const c=context(t);
    const tables=c.tables.map(({group,rows})=>'<section class="card"><h2>'+(group?'Group '+group+' standings':'Standings')+'</h2><div class="scroll"><table><tr><th>Team</th><th>Played</th><th>Wins</th><th>Pts</th><th>Sets</th><th>Rallies</th></tr>'+rows.map(s=>'<tr><td>'+esc(t.teams[s.seed].name)+'</td><td>'+s.played+'</td><td>'+s.won+'</td><td>'+s.points+'</td><td>'+s.setsFor+'–'+s.setsAgainst+'</td><td>'+s.for+'–'+s.against+'</td></tr>').join('')+'</table></div><p class="tag">Ranked by wins, match points, set ratio, rally ratio, then seed. A deciding-set win earns 2–1 match points in a multi-set match. Other wins earn 3–0.</p></section>').join('');
    root.innerHTML=SideoutMedia.show(t)+'<section class="hero"><div class="eyebrow">'+esc(formats[t.format].toUpperCase())+'</div><h1>'+esc(t.name)+'</h1><p>'+(c.champion===null?t.teams.length+' teams':'Winner · '+esc(t.teams[c.champion].name))+'</p></section>'+button('All tournaments','open')+(owner?button('Delete tournament','delete',t.id,'danger')+(window.SideoutLive?.tournamentControls(t.id)||''):'<p>Sign in as the organiser to manage this draw.</p>')+tables+'<section class="card" data-tid="'+t.id+'"><h2>Fixtures</h2>'+(owner?editControls(t,c):'')+c.fs.map(f=>{
      const r=c.results.get(f.id);
      const plan=t.locations?.[f.id]||{};
      const itinerary= [plan.court,(plan.time||'').replace('T',' ')].filter(Boolean).join(' · ');
      const location='<details data-fixture="'+f.id+'"><summary>'+esc(itinerary||'Court and start time')+'</summary><label>Court<input name="court" maxlength="45" value="'+esc(plan.court||'')+'"></label><label>Local start time<input name="time" type="datetime-local" value="'+esc(plan.time||'')+'"></label>'+button('Save schedule','schedule')+'</details>';
      return '<div class="log"><span class="tag">'+esc(f.label)+'</span><div class="row"><strong>'+f.sides.map(i=>esc(t.teams[i].name)).join(' vs ')+'</strong>'+
        (owner?button(r?.finished?'Final · '+r.wins.join('–'):r?'Resume':'Score match','fixture',f.id):esc(r?.finished?r.wins.join('–'):r?'Live':'Scheduled'))+'</div>'+(r||!owner?'<p>'+esc(itinerary)+'</p>':location)+'</div>';
    }).join('')+'</section><details><summary>Player leaderboard</summary><div class="scroll"><table><tr><th>Player</th><th>Team</th><th>Pts</th><th>Attack</th><th>Block</th><th>Ace</th><th>Error</th></tr>'+
      leaderboard(t,c).map(s=>'<tr><td>'+esc(s.name)+'</td><td>'+esc(s.team)+'</td><td>'+s.points+'</td><td>'+s.Attack+'</td><td>'+s.Block+'</td><td>'+s.Ace+'</td><td>'+s.Error+'</td></tr>').join('')+'</table></div></details>';
  }
  function editControls(t,c){
    const seeds=t.teams.map((team,i)=>[i,(i+1)+' · '+team.name]);
    const upcoming=c.fs.filter(f=>!c.matches.has(f.id)).map(f=>[f.id,f.label+' · '+f.sides.map(i=>t.teams[i].name).join(' vs ')]);
    const pair=(name,items,action)=>'<label>First<select name="'+name+'A">'+options(items,items[0][0])+'</select></label><label>Second<select name="'+name+'B">'+options(items,items[1][0])+'</select></label>'+button(action,name);
    return '<details><summary>Edit fixtures</summary>'+
      (c.matches.size?'<p>Seeding is locked once scoring starts.</p>':'<p>Swap two seeds to regenerate pairings. Court and time stay with each slot.</p>'+pair('reseed',seeds,'Swap seeds'))+
      (upcoming.length>1?'<p>Swap two upcoming matches within the same stage. Their court and time stay with the slots.</p>'+pair('reorder',upcoming,'Swap fixtures'):'<p>Use each fixture to set its court and time.</p>')+'</details>';
  }
  function edit(b){
    const section=b.closest('[data-tid]'), items=all(),t=items.find(x=>x.id===section.dataset.tid);
    if(!canEdit(t))return;
    const c=context(t),action=b.dataset.tour;
    const [a,bid]=['A','B'].map(k=>section.querySelector('[name='+action+k+']').value);
    if(a===bid)return notice('Choose two different entries.');
    if(action==='reseed'){
      if(c.matches.size||!t.teams[a]||!t.teams[bid])return notice('The draw is locked.');
      [t.teams[a],t.teams[bid]]=[t.teams[bid],t.teams[a]];
    }else{
      const ids=c.fs.map(f=>f.id),i=ids.indexOf(a),j=ids.indexOf(bid);
      if(i<0||j<0||c.matches.has(a)||c.matches.has(bid)||c.fs[i].stage!==c.fs[j].stage)return notice('Choose unstarted fixtures in the same stage.');
      [ids[i],ids[j]]=[bid,a];t.order=ids;
      const loc=t.locations||{};
      t.locations={...loc,[a]:loc[bid]||{},[bid]:loc[a]||{}};
    }
    try{localStorage.setItem(storageKey,JSON.stringify(items));}
    catch{return notice('Check device storage.');}
    drawDashboard(t);notice('Fixtures updated.');
  }
  function fixture(tid,fid) {
    const t=all().find(item=>item.id===tid);if(!canEdit(t))return;
    const c=context(t), f=c.fs.find(item=>item.id===fid);if(!f)return;
    let m=c.matches.get(fid);
    if(!m){
      createMatch(f.sides.map(i=>t.teams[i]),t.rules,'',{tournamentId:tid,fixtureId:fid,venue:[t.venue,t.locations?.[fid]?.court].filter(Boolean).join(' · ')});
      return;
    }
    id=m.id;page='game';published=false;render();sync();scrollTo(0,0);
  }
  function isMatchLocked(m) {
    if(!m.tournamentId)return false;
    const t=all().find(item=>item.id===m.tournamentId);
    if(!t)return false;
    const c=context(t), here=c.fs.find(f=>f.id===m.fixtureId);
    return !!here && c.fs.some(f=>f.stage>here.stage && c.matches.has(f.id));
  }
  if(typeof document!=='undefined') {
    document.addEventListener('click',e=>{
      if(view)return;
      const launcher=e.target.closest('[data-tour-home]');
      if(launcher){open(launcher.dataset.tourHome);return;}
      const b=e.target.closest('[data-tour]');if(!b)return;
      const value=b.dataset.value;
      switch(b.dataset.tour){
        case 'open':open(value);break;
        case 'delete':
          if(!canEdit(all().find(t=>t.id===value)))return;
          if(!confirm('Delete this tournament and all its matches?'))return;
          window.SideoutLive?.forgetTournament(value);
          removeMatches(games.filter(m=>m.tournamentId===value).map(m=>m.id));
          localStorage.setItem(storageKey,JSON.stringify(all().filter(t=>t.id!==value)));
          open();break;
        case 'new':draft=makeDraft();drawDraft();break;
        case 'quick':page='setup';render();break;
        case 'registration':window.SideoutRoom.open();break;
        case 'create':create();break;
        case 'add':readDraft();draft.teams.push(blankTeam());drawDraft();break;
        case 'remove':readDraft();draft.teams.splice(+value,1);drawDraft();break;
        case 'reseed':case 'reorder':edit(b);break;
        case 'schedule':{
          const tid=b.closest('[data-tid]').dataset.tid;
          const tournaments=all(), tournament=tournaments.find(t=>t.id===tid);
          const editor=b.closest('[data-fixture]');
          if(!canEdit(tournament)||context(tournament).matches.has(editor.dataset.fixture))return;
          tournament.locations={...tournament.locations,[editor.dataset.fixture]:{court:editor.querySelector('[name=court]').value.trim(),time:editor.querySelector('[name=time]').value}};
          try {localStorage.setItem(storageKey,JSON.stringify(tournaments));}
          catch{return notice('Could not save the schedule. Check phone storage.');}
          drawDashboard(tournament);notice('Schedule saved.');break;
        }
        case 'fixture':fixture(b.closest('[data-tid]').dataset.tid,value);break;
      }
    });
    document.addEventListener('change',e=>{
      if(!e.target.matches('[data-tour-roster]'))return;
      const selected=e.target.value;
      if(selected==='')return;
      readDraft();const team=savedRosters()[Number(selected)];
      draft.teams[Number(e.target.dataset.tourRoster)]=copyRoster(team);drawDraft();
    });
    document.addEventListener('submit',e=>{if(e.target.id==='tournament-draft'){e.preventDefault();create();}});
  }
  return {open,importTeams,isMatchLocked,schedule,leaderboard};
})();
if(typeof window!=='undefined')window.SideoutTournament=SideoutTournament;
if(typeof module!=='undefined')module.exports=SideoutTournament;

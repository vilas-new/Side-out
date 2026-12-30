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
      slots=seedOrder(seeds);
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
  function importTeams(teams, title='') {
    if(SideoutDrafts.read('tournament-draft')&&!confirm('Replace your tournament draft with these teams?'))return;
    SideoutDrafts.drop('tournament-draft');draft=makeDraft(teams);draft.name=title;page='tournament';drawDraft();scrollTo(0,0);}
  function button(label,action,value='',cls='') {
    return '<button type="button" class="'+cls+'" data-tour="'+action+'" data-value="'+esc(value)+'">'+esc(label)+'</button>';
  }
  function options(values,selected){return values.map(([v,n])=>'<option value="'+esc(v)+'" '+(String(v)===String(selected)?'selected':'')+'>'+esc(n)+'</option>').join('');}
  function open(tid) {
    if(view)return;
    page='tournament';
    const tournaments=all(), t=tournaments.find(item=>item.id===tid);
    if(t) drawDashboard(t);
    else root.innerHTML='<div class="page-head"><h1>Tournaments</h1></div><div class="home-actions">'+button(SideoutDrafts.read('tournament-draft')?'Resume tournament draft':'Create tournament','new','','primary')+(window.SideoutService?.base()?button('Player registrations','registration'):'')+'</div>'+tournaments.map(t=>'<section class="card">'+SideoutMedia.show(t)+'<h2>'+esc(t.name)+'</h2><p>'+formats[t.format]+' · '+t.teams.length+' teams</p>'+button('Open tournament','open',t.id)+'</section>').join('')+(!tournaments.length?'<p class="empty">Choose your teams and format to generate fixtures and standings.</p>':'');
    scrollTo(0,0);
  }
  function drawDraft(restore=false) {
    const rosters=savedRosters();
    const playerInput=(t,i,p)=>'<label>Player '+(p+1)+'<input maxlength="65" name="p'+i+'_'+p+'" data-player-id="'+esc(t.playerIds?.[p]||'')+'" data-identity-name="'+esc(t.players[p]||'')+'" value="'+esc(t.players[p]||'')+'"></label>';
    const fields=draft.teams.map((t,i)=>'<details class="card" '+(!t.name?'open':'')+'><summary>Team '+(i+1)+(t.name?' · '+esc(t.name):'')+'</summary>'+
      (rosters.length?'<label>Use a saved team<select data-tour-roster="'+i+'"><option value="">Choose team</option>'+options(rosters.map((r,j)=>[j,r.name]),'')+'</select></label>':'')+
      '<label>Team name<input name="name'+i+'" maxlength="60" value="'+esc(t.name)+'"></label><button type="button" data-roster-me="'+i+'">Add me</button> <button type="button" data-pick-account="'+i+'">Find player</button>'+playerInput(t,i,0)+'<details '+(t.players.length>1?'open':'')+'><summary>More players</summary><div class="cols">'+Array.from({length:11},(_,p)=>playerInput(t,i,p+1)).join('')+'</div></details>'+ (draft.teams.length>2?button('Remove team','remove',i):'')+'</details>').join('');
    root.innerHTML='<div class="row">'+button('Tournaments','open')+'</div><form id="tournament-draft"><section class="card"><h1>New tournament</h1><label>Tournament name<input maxlength="80" name="title" value="'+esc(draft.name)+'"></label><label>Format<select name="format">'+options(Object.entries(formats),draft.format)+'</select></label><div class="cols"><label>Sets<select name="best">'+options([[1,'One set'],[3,'Best of 3'],[5,'Best of 5']],draft.best)+'</select></label><label>Rotation<select name="rotate">'+options([['yes','With rotation'],['no','Without rotation']],draft.rotate?'yes':'no')+'</select></label><label>Points per set<input type="number" min="1" max="99" name="target" value="'+draft.target+'"></label><label>Deciding set points<input type="number" min="1" max="99" name="decider" value="'+draft.decider+'"></label></div></section>'+SideoutMedia.fields(draft)+fields+'<div class="row">'+(draft.teams.length<16?button('Add team','add'):'')+button('Create fixtures','create','','primary')+'</div></form>';
    const form=document.querySelector('#tournament-draft');
    if(!restore)SideoutDrafts.save(form);
    SideoutDrafts.restore(form);
  }
  function readDraft() {
    const form=document.querySelector('#tournament-draft'),f=new FormData(form);
    const get=k=>String(f.get(k)||'').trim();
    draft.banner=get('banner');draft.venue=get('venue');draft.name=get('title');draft.format=get('format');draft.best=+get('best');
    draft.target=+get('target');draft.decider=+get('decider');draft.rotate=get('rotate')==='yes';
    draft.teams=draft.teams.map((team,i)=>{
      const entries=Array.from({length:12},(_,p)=>({name:get('p'+i+'_'+p),slot:p})).filter(p=>p.name);
      return {name:get('name'+i),players:entries.map(p=>p.name),playerIds:entries.map(p=>{const d=form.elements['p'+i+'_'+p.slot].dataset;return p.name===d.identityName?d.playerId||null:null;})};
    });
  }
  function create() {
    readDraft();
    if(!draft.name || draft.teams.some(t=>!t.name||!t.players.length))return notice('Enter a tournament name, each team name, and at least one player per team.');
    if(new Set(draft.teams.map(t=>t.name.toLowerCase())).size!==draft.teams.length)return notice('Each team needs a different name.');
    if(draft.format==='pools' && draft.teams.length<4)return notice('Groups + knockout requires four or more teams.');
    if([draft.target,draft.decider].some(n=>!Number.isInteger(n)||n<1||n>99))return notice('Set targets must be whole numbers from 1 to 99.');
    const {name,format,best,target,decider,rotate,teams}=draft;
    if(!SideoutRoster.linkMe(teams))return;
    const tournament={organiser:window.SideoutAccount?.session()?.id||null,banner:draft.banner,venue:draft.venue,id:token(),name,format,teams,rules:{best,target,decider,rotate,first:0}};
    try {localStorage.setItem(storageKey,JSON.stringify([tournament,...all()]));}
    catch {return notice('Tournament could not be saved. Check phone storage.');}
    SideoutDrafts.drop('tournament-draft');draft=null;open(tournament.id);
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
  // The bracket and the scorer share the same seed order, including byes.
  function seedOrder(seeds){
    let order=[1,2];
    while(order.length<seeds.length){
      const total=order.length*2+1;
      order=order.flatMap(s=>[s,total-s]);
    }
    return order.map(s=>seeds[s-1]??null);
  }
  function bracket(t,c){
    if(t.format==='league')return '';
    let slots=t.format==='cup'?seedOrder(t.teams.map((_,i)=>i)):['A1','B2','B1','A2'];
    const label=x=>typeof x==='number'?t.teams[x].name:x??'Bye';
    const rounds=[];
    for(let stage=1;slots.length>1;stage++){
      const next=[],cards=[];
      const title=slots.length===2?'Final':slots.length===4?'Semifinals':slots.length===8?'Quarterfinals':'Round of '+slots.length;
      for(let i=0;i<slots.length;i+=2){
        const key='k'+stage+'-'+i,fixture=c.fs.find(f=>f.id===key);
        const pair=fixture?.sides||slots.slice(i,i+2);
        const bye=pair.includes(null),r=c.results.get(key);
        const winner=bye?pair.find(x=>x!==null):r?.finished?pair[Number(r.wins[1]>r.wins[0])]:null;
        const code='R'+stage+' · '+(i/2+1);
        next.push(winner??('Winner '+code));
        cards.push('<div class="pair"><small>'+code+'</small>'+pair.map((x,j)=>'<div class="'+(x===winner&&winner!==null?'advanced':'')+'"><span>'+esc(label(x))+'</span><b>'+(r?r.wins[j]:'')+'</b></div>').join('')+'</div>');
      }
      rounds.push('<section><h3>'+title+'</h3><div>'+cards.join('')+'</div></section>');
      slots=next;
    }
    return '<section class="card"><h2>Knockout bracket</h2><p class="tag">Swipe across for later rounds. A bye advances the team automatically.</p><div class="draw-grid">'+rounds.join('')+'</div></section>';
  }
  function shareData(t){
    const c=context(t),scores={};
    for(const [key,r] of c.results)scores[key]={finished:r.finished,wins:r.wins,sets:r.sets};
    return {name:t.name,format:t.format,venue:t.venue||'',teams:t.teams.map(team=>team.name),scores,order:t.order||[],locations:t.locations||{}};
  }
  function publicView(d){
    const t={...d,teams:d.teams.map(name=>({name}))};
    const results=new Map(Object.entries(d.scores)),c={...schedule(t,results),results};
    const order=new Map(d.order.map((key,i)=>[key,i]));
    c.fs.sort((a,b)=>a.stage-b.stage||(order.get(a.id)??999)-(order.get(b.id)??999));
    return '<h2>'+esc(d.name)+'</h2><p>'+esc(d.venue)+'</p>'+
      (c.champion===null?'':'<h2>Winner · '+esc(d.teams[c.champion])+'</h2>')+
      standings(t,c)+bracket(t,c)+'<section class="card"><h2>Fixtures</h2>'+c.fs.map(f=>{
       const r=results.get(f.id),plan=d.locations[f.id]||{};
       const when=[plan.court,plan.time?.replace('T',' ')].filter(Boolean).join(' · ');
       return '<div class="log"><small>'+esc(f.label)+'</small><p>'+f.sides.map(i=>esc(d.teams[i])).join(' vs ')+'</p>'+
        (r?(r.finished?'Final':'Live')+' · '+r.wins.join('–'):'Scheduled')+' '+esc(when)+'</div>';
      }).join('')+'</section>';
  }
  function pregame(t,f){
    const teams=f.sides.map(i=>t.teams[i]);
    root.innerHTML='<form id="pregame" data-id="'+t.id+'" data-fixture-id="'+f.id+'">'+button('Back to fixtures','open',t.id)+
      '<section class="card"><h1>Toss & lineups</h1><label>Toss winner<select name="toss">'+options(teams.map((team,i)=>[i,team.name]),0)+'</select></label>'+
      '<label>Winner chooses<select name="choice"><option value="serve">Serve</option><option value="receive">Receive</option></select></label></section>'+
      teams.map((team,side)=>'<section class="card"><h2>'+esc(team.name)+'</h2><p>Starting players in serving order. Everyone else starts on the bench.</p>'+
        team.players.slice(0,6).map((_,i)=>'<label>Position '+(i+1)+'<select data-starter="'+side+'">'+options(team.players.map((p,j)=>[j,(j+1)+' · '+p]),i)+'</select></label>').join('')+'</section>').join('')+
      SideoutUmpires.picker(null)+'<button class="primary wide">Start match</button></form>';
    scrollTo(0,0);
  }
  function launch(form){
    const t=all().find(t=>t.id===form.dataset.id);if(!canEdit(t))return;
    const c=context(t),fid=form.dataset.fixtureId,f=c.fs.find(f=>f.id===fid);
    if(!f||c.matches.has(fid))return open(t.id);
    const starters=[0,1].map(side=>[...form.querySelectorAll('[data-starter="'+side+'"]')].map(el=>+el.value));
    if(starters.some(list=>new Set(list).size!==list.length))return notice('Choose each starting player only once.');
    const toss=+form.elements.toss.value,choice=form.elements.choice.value;
    const umpire=SideoutUmpires.selection(form),rosters=f.sides.map(i=>t.teams[i]);
    if(SideoutUmpires.conflict(rosters,umpire))return;
    createMatch(rosters,{...t.rules,first:choice==='serve'?toss:1-toss,starters},'',
      {umpire,tournamentId:t.id,fixtureId:fid,toss:{winner:toss,choice},venue:[t.venue,t.locations?.[fid]?.court].filter(Boolean).join(' · ')});
  }
  function linkControl(t){
    const me=window.SideoutRosterIdentity?.();if(!me)return '';
    const entries=t.teams.flatMap((team,i)=>team.players.map((name,j)=>({name,team:team.name,i,j,id:team.playerIds?.[j]})));
    const mine=entries.find(x=>x.id===me.id);
    const previousLocal=localStorage.getItem('sideout.device-player.v1');
    const rows=entries.filter(x=>!x.id||x.id===me.id||x.id===previousLocal);
    return '<details><summary>My stats · '+(mine?'Linked to '+esc(mine.name):'Link my player')+'</summary><p>Choose your roster entry to include earlier and future matches on this device.</p>'+
      '<select aria-label="My tournament player" id="link-slot">'+options([['','Unlinked'],...rows.map(x=>[x.i+'-'+x.j,x.team+' · #'+(x.j+1)+' '+x.name])],mine?mine.i+'-'+mine.j:'')+'</select>'+button('Update my stats','link',t.id)+'</details>';
  }
  function relink(tid){
    const me=SideoutRosterIdentity(),items=all(),t=items.find(t=>t.id===tid);
    if(!me||!canEdit(t))return;
    const slot=document.querySelector('#link-slot').value;
    const previous=localStorage.getItem(storageKey);
    t.teams.forEach((team,i)=>{
      team.playerIds=team.players.map((_,j)=>{
        const old=team.playerIds?.[j];
        if(old&&old!==me.id){
          if(slot===i+'-'+j&&old===localStorage.getItem('sideout.device-player.v1'))return me.id;
          return old;
        }
        return slot===i+'-'+j?me.id:null;
      });
    });
    for(const match of games.filter(g=>g.tournamentId===tid)){
      for(const team of match.teams){
        const source=t.teams.find(t=>t.name===team.name);
        if(source)team.playerIds=source.playerIds.slice();
      }
      match.rev++;
    }
    try{
      localStorage.setItem(storageKey,JSON.stringify(items));
      if(!persist()){localStorage.setItem(storageKey,previous);return;}
    }catch{games=JSON.parse(localStorage.getItem(key)||'[]');return notice('Check phone storage.');}
    games.filter(m=>m.tournamentId===tid).forEach(m=>SideoutLive.update(m));
    drawDashboard(t);notice('Profile totals updated.');
  }
  function back(){
    const pre=document.querySelector('#pregame');
    if(pre){open(pre.dataset.id);return true;}
    if(document.querySelector('#tournament-draft,[data-tid]')){open();return true;}
    return false;
  }
  function standings(t,c){
    return c.tables.map(({group,rows})=>'<section class="card"><h2>'+(group?'Group '+group+' standings':'Standings')+'</h2><div class="scroll"><table><tr><th>Team</th><th>Played</th><th>Wins</th><th>Pts</th><th>Sets</th><th>Rallies</th></tr>'+rows.map(s=>'<tr><td>'+esc(t.teams[s.seed].name)+'</td><td>'+s.played+'</td><td>'+s.won+'</td><td>'+s.points+'</td><td>'+s.setsFor+'–'+s.setsAgainst+'</td><td>'+s.for+'–'+s.against+'</td></tr>').join('')+'</table></div><p class="tag">Ranked by wins, match points, set ratio, rally ratio, then seed. A deciding-set win earns 2–1 match points in a multi-set match. Other wins earn 3–0.</p></section>').join('');
  }
  function drawDashboard(t) {
    const owner=canEdit(t);
    if(owner)window.SideoutLive?.syncDraw(t.id);
    const c=context(t);
    const tables=standings(t,c)+bracket(t,c)+(owner?linkControl(t):'');
    root.innerHTML=SideoutMedia.show(t)+'<section class="hero"><div class="eyebrow">'+esc(formats[t.format].toUpperCase())+'</div><h1>'+esc(t.name)+'</h1><p>'+(c.champion===null?t.teams.length+' teams':'Winner · '+esc(t.teams[c.champion].name))+'</p></section>'+button('All tournaments','open')+(owner?button('Delete tournament','delete',t.id,'danger')+(window.SideoutLive?.tournamentControls(t.id)||''):'<p>Sign in as the organiser to manage this draw.</p>')+tables+'<section class="card" data-tid="'+t.id+'"><h2>Fixtures</h2>'+(owner?editControls(t,c):'')+c.fs.map(f=>{
      const r=c.results.get(f.id);
      const plan=t.locations?.[f.id]||{};
      const itinerary= [plan.court,(plan.time||'').replace('T',' ')].filter(Boolean).join(' · ');
      const location='<details data-fixture="'+f.id+'"><summary>'+esc(itinerary||'Court and start time')+'</summary><label>Court<input name="court" maxlength="45" value="'+esc(plan.court||'')+'"></label><label>Local start time<input name="time" type="datetime-local" value="'+esc(plan.time||'')+'"></label>'+button('Save schedule','schedule')+'</details>';
      return '<div class="log"><span class="tag">'+esc(f.label)+'</span><div class="row"><strong>'+f.sides.map(i=>esc(t.teams[i].name)).join(' vs ')+'</strong>'+
        (owner?button(r?.finished?'Final · '+r.wins.join('–'):r?'Resume':'Score match','fixture',f.id):esc(r?.finished?r.wins.join('–'):r?'Live':'Scheduled'))+'</div>'+(c.matches.get(f.id)?.umpire?'<p class="tag">Umpire selection · @'+esc(c.matches.get(f.id).umpire.handle)+'</p>':'')+(r||!owner?'<p>'+esc(itinerary)+'</p>':location)+'</div>';
    }).join('')+'</section><details><summary>Player leaderboard</summary><label>Rank completed matches by<select id="rank-players"><option value="2">Points</option><option value="3">Attacks</option><option value="4">Blocks</option><option value="5">Aces</option></select></label><div class="scroll"><table><tr><th>Player</th><th>Team</th><th>Pts</th><th>Attack</th><th>Block</th><th>Ace</th><th>Error</th></tr>'+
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
      pregame(t,f);
      return;
    }
    id=m.id;page='game';published=false;render();sync();scrollTo(0,0);
  }
  function isMatchLocked(m) {
    if(!m.tournamentId)return false;
    const t=all().find(item=>item.id===m.tournamentId);
    if(!canEdit(t))return true;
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
        case 'new':{
          const saved=SideoutDrafts.read('tournament-draft');
          draft=makeDraft(Array.from({length:saved?.count||2},blankTeam));drawDraft(!!saved);break;
        }
        case 'link':relink(value);break;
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
    document.addEventListener('change',e=>{
      if(e.target.id!=='rank-players')return;
      const table=e.target.closest('details').querySelector('table'),col=Number(e.target.value);
      const score=(r,k)=>Number(r.cells[k].textContent);
      const rows=[...table.rows].slice(1).sort((a,b)=>score(b,col)-score(a,col)||score(b,2)-score(a,2));
      rows.forEach(r=>table.tBodies[0].append(r));
    });
    document.addEventListener('submit',e=>{if(e.target.id==='pregame'){e.preventDefault();launch(e.target);return;}if(e.target.id==='tournament-draft'){e.preventDefault();create();}});
  }
  return {open,back,publicView,shareData,importTeams,mayManage:m=>canEdit(all().find(t=>t.id===m.tournamentId)),isMatchLocked,schedule,leaderboard};
})();
if(typeof window!=='undefined')window.SideoutTournament=SideoutTournament;
if(typeof module!=='undefined')module.exports=SideoutTournament;

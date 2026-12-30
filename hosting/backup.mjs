import {cleanDraw} from './draw.mjs';

// Rebuild only recognised scorekeeping fields. No account, room, LAN or publish keys.
function clean(input,owner){
 const check=ok=>{if(!ok)throw Error('Invalid backup');};
 const num=(v,max=99)=>Number.isInteger(v)&&v>=0&&v<=max;
 function text(v,max){check(typeof v==='string'&&v.length<=max);return v;}
 function id(v){check(typeof v==='string'&&/^[a-f0-9]{32}$/.test(v));return v;}
 function list(v,max){check(Array.isArray(v)&&v.length<=max);return v;}
 function unique(rows){check(new Set(rows.map(x=>x.id)).size===rows.length);return rows;}
 function team(t){
  const players=list(t.players,12).map(p=>text(p,100));
  const playerIds=players.map((_,i)=>{
   const v=t.playerIds?.[i];
   return !v?null:typeof v==='string'&&/^local:[a-f0-9]{32}$/.test(v)?v:id(v);
  });
  return {name:text(t.name,65),players,playerIds};
 }
 function rules(r,teams){
  check([1,3,5].includes(r.best)&&num(r.first,1)&&num(r.target)&&r.target&&num(r.decider)&&r.decider);
  const out={best:r.best,first:r.first,target:r.target,decider:r.decider,rotate:!!r.rotate};
  if(r.starters){
   check(list(r.starters,2).length===2);
   out.starters=r.starters.map((row,i)=>{
    check(list(row,6).length>0&&new Set(row).size===row.length&&row.every(j=>num(j,teams[i].players.length-1)));
    return row;
   });
  }
  return out;
 }
 check(input.schema===1);
 const teams=unique(list(input.teams,500).map(t=>({...team(t),id:id(t.id)})));
 const tournaments=unique(list(input.tournaments,200).map(t=>{
  check(!t.organiser||t.organiser===owner);
  const teams=list(t.teams,16).map(team);
  const d=cleanDraw({name:t.name,venue:t.venue||'',format:t.format,teams:teams.map(x=>x.name),locations:t.locations,order:t.order||[]});
  check(d&&teams.every(t=>t.players.length));
  return {id:id(t.id),organiser:t.organiser||null,teams,rules:rules(t.rules,teams),name:d.name,venue:d.venue,format:d.format,locations:d.locations,order:d.order};
 }));
 const fixtures=new Set();
 const matches=unique(list(input.matches,3000).map(m=>{
  const teams=list(m.teams,2).map(team);
  check(teams.length===2&&teams.every(t=>t.players.length));
  const out={id:id(m.id),teams,rev:1,video:'',venue:text(m.venue||'',150),rules:rules(m.rules,teams)};
  if(m.umpire)out.umpire={id:id(m.umpire.id),name:text(m.umpire.name,100),handle:text(m.umpire.handle,80)};
  if(m.tournamentId){
   const t=tournaments.find(t=>t.id===m.tournamentId);
   check(t&&teams.every(team=>t.teams.some(x=>x.name===team.name&&x.players.length===team.players.length)));
   out.tournamentId=t.id;out.fixtureId=text(m.fixtureId,20);
   const fixture=t.id+'-'+out.fixtureId;
   check(/^(g[01]|k[1-4])-\d{1,2}(-\d{1,2})?$/.test(out.fixtureId)&&!fixtures.has(fixture));
   fixtures.add(fixture);
   if(m.toss&&num(m.toss.winner,1))out.toss={winner:m.toss.winner,choice:m.toss.choice==='serve'?'serve':'receive'};
  }
  out.events=list(m.events,20000).map(e=>{
   const {kind,side,player,winner,type}=e;
   const slot=(i,p)=>num(p,teams[i].players.length-1);
   if(kind==='point'){
    check(num(winner,1)&&['Attack','Ace','Block','Error','Penalty'].includes(type));
    check(player==null||slot(type==='Error'?1-winner:winner,player));
    return {kind,winner,type,player:player??null};
   }
   if(kind==='end'){check(winner===null||num(winner,1));return {kind,winner,label:text(e.label,80)};}
   if(kind==='server'){check(num(player,11));return {kind,player};}
   check(num(side,1));
   if(kind==='note')return {kind,side,label:text(e.label,100)};
   if(kind==='timeout')return {kind,side};
   if(kind==='firstServe'){check(slot(side,player));return {kind,side,player};}
   check(['sub','libero'].includes(kind)&&slot(side,e.out)&&slot(side,e.into));
   return {kind,side,out:e.out,into:e.into};
  });
  return out;
 }));
 check(matches.length+teams.length+tournaments.length>0);
 return {schema:1,teams,tournaments,matches};
}

export async function backup(req,owner,query,reply){
 if(req.method==='GET'){
  const row=await query('SELECT version,changed,body FROM personal_backup WHERE player_id=?',owner).first();
  return reply(row?{version:row.version,changed:row.changed,data:JSON.parse(row.body)}:{version:'',data:null});
 }
 if(req.method!=='POST')return reply({error:'Unsupported method.'},405);
 const raw=await req.text(),limit=1500000;
 if(new TextEncoder().encode(raw).length>limit)return reply({error:'Backup exceeds 1.5 MB.'},413);
 let input,body;
 try{
  input=JSON.parse(raw);
  if(typeof input.version!=='string')throw Error();
  if(input.remove!==true)body=JSON.stringify(clean(input.data,owner));
 }catch{return reply({error:'Invalid or empty backup. Your previous backup is unchanged.'},400);}
 const version=crypto.randomUUID(),changed=Date.now();
 const result=input.remove===true?
  await query('DELETE FROM personal_backup WHERE player_id=? AND version=?',owner,input.version).run():
  input.version?
   await query('UPDATE personal_backup SET version=?,changed=?,body=? WHERE player_id=? AND version=?',version,changed,body,owner,input.version).run():
   await query('INSERT OR IGNORE INTO personal_backup(player_id,version,changed,body) VALUES(?,?,?,?)',owner,version,changed,body).run();
 if(!result.meta.changes)return reply({error:'Backup changed on another device. Reopen Me to review it.'},409);
 return reply({saved:true,version:input.remove?'':version,changed});
}

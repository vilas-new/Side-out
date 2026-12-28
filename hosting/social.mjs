import {authenticatedPlayer} from './account.mjs';
const idOK=s=>typeof s==='string' && /^[a-f0-9]{32}$/.test(s);
const digest=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),b=>b.toString(16).padStart(2,'0')).join('');
const feedSQL=`SELECT DISTINCT l.id,l.snapshot,l.changed FROM live_match l WHERE l.closed=0 AND (
 EXISTS(SELECT 1 FROM follows f WHERE f.user=?1 AND ((f.kind='match' AND f.target=l.id) OR
 (f.kind='tournament' AND f.target=json_extract(l.snapshot,'$.tournament.id')))) OR
 EXISTS(SELECT 1 FROM appearances a WHERE a.match_id=l.id AND a.approved=1 AND
 (a.player_id=?1 OR EXISTS(SELECT 1 FROM follows f WHERE f.kind='player' AND
 ((f.user=?1 AND f.target=a.player_id) OR (f.target=?1 AND f.user=a.player_id)))))) ORDER BY json_extract(l.snapshot,'$.final'),l.changed DESC LIMIT 60`;
export async function social(req,env){
 const url=new URL(req.url),action=url.pathname.slice('/api/social/'.length),db=env.DB;
 const headers={'Content-Type':'application/json','Cache-Control':'no-store','Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET,POST,OPTIONS','Access-Control-Allow-Headers':'Authorization,Content-Type'};
 const reply=(value,status=200)=>new Response(value===null?null:JSON.stringify(value),{status,headers});
 if(req.method==='OPTIONS')return reply(null,204);
 const auth=/^Bearer ([a-f0-9]{64})$/.exec(req.headers.get('Authorization')||'');
 const credential=auth?await digest(auth[1]):null;
 const person=auth?await authenticatedPlayer(db,auth[1]):null;
 const query=(sql,...v)=>db.prepare(sql).bind(...v);
 if(req.method==='GET'){
  if(action==='me')return person?reply(person):reply({error:'Sign in with your profile key.'},401);
  if(action==='approvals'){
    const id=url.searchParams.get('match');
    if(!credential||!await query('SELECT id FROM live_match WHERE id=? AND owner=? AND closed=0',id,credential).first())return reply({error:'Scorer access required.'},403);
    return reply((await query('SELECT p.id,p.handle,a.approved FROM appearances a JOIN player p ON p.id=a.player_id WHERE a.match_id=? ORDER BY p.handle',id).all()).results);
  }
  if(action==='board'){
   const q=(url.searchParams.get('q')||'').slice(0,254).toLowerCase();
   const mode=url.searchParams.get('mode'),user=person?.id||'';
   const mid=url.searchParams.get('match'),tid=url.searchParams.get('tournament');
   const rows=mid?await query('SELECT id,snapshot,changed FROM live_match WHERE id=? AND closed=0',mid).all():tid?await query("SELECT id,snapshot,changed FROM live_match WHERE closed=0 AND json_extract(snapshot,'$.tournament.id')=? ORDER BY changed DESC LIMIT 60",tid).all():mode==='feed'?await query(feedSQL,user).all():await db.prepare('SELECT id,snapshot,changed FROM live_match WHERE closed=0 ORDER BY changed DESC LIMIT 60').all();
   const follows=(await query('SELECT kind,target FROM follows WHERE user=? LIMIT 1000',user).all()).results;
   const phone=q.trim(); // email address is stored in the phone column
   const cols="SELECT p.id,p.handle,COALESCE(a.name,p.handle) AS name FROM player p LEFT JOIN phone_account a ON a.player_id=p.id ";
   const players=!person||mode!=='players'?[]:!q.trim()
    ?(await query(cols+"WHERE p.id IN (SELECT target FROM follows WHERE user=? AND kind='player') ORDER BY name LIMIT 100",user).all()).results
    :q.trim().length<3?[]:(await query(cols+"WHERE p.id!=?3 AND (a.phone=?2 OR instr(p.handle,?1)>0 OR instr(lower(a.name),?1)>0) ORDER BY name LIMIT 20",q.trim(),phone,user).all()).results;
   return reply({me:person||null,players,follows,matches:rows.results.map(r=>({id:r.id,changed:r.changed,...JSON.parse(r.snapshot)}))});
  }
 }
 if(req.method!=='POST')return reply({error:'Unknown action.'},404);
 const raw=await req.text();if(raw.length>4000)return reply({error:'Request too large.'},413);
 let data;try{data=JSON.parse(raw);}catch{return reply({error:'Invalid JSON.'},400);}if(!data||typeof data!=='object')return reply({error:'Invalid request.'},400);
 if(action==='register'){
  if(!credential||typeof data.handle!=='string'||!/^[a-z0-9_]{3,24}$/.test(data.handle)||data.adult!==true)return reply({error:'Choose an adult public profile and a unique 3–24 character handle.'},400);
  if(person)return reply(person);
  const id=crypto.randomUUID().replaceAll('-','');
  const res=await query('INSERT OR IGNORE INTO player VALUES(?,?,?)',id,data.handle,credential).run();
  return res.meta.changes?reply({id,handle:data.handle},201):reply({error:'That handle is taken.'},409);
 }
 if(action==='approve'){
  if(!credential||!idOK(data.match)||!idOK(data.player))return reply({error:'Invalid approval.'},400);
  const res=await query('UPDATE appearances SET approved=? WHERE match_id=? AND player_id=? AND EXISTS(SELECT 1 FROM live_match WHERE id=? AND owner=? AND closed=0)',data.approved===true?1:0,data.match,data.player,data.match,credential).run();
  return res.meta.changes?reply({saved:true}):reply({error:'Scorer access and a player request are required.'},403);
 }
 if(!person)return reply({error:'Create or restore your player profile first.'},401);
 if(action==='delete'){await query('DELETE FROM player WHERE id=?',person.id).run();return reply({deleted:true});}
 if(action==='playing'&&idOK(data.match)){
  if(!data.on){await query('DELETE FROM appearances WHERE match_id=? AND player_id=?',data.match,person.id).run();return reply({saved:true});}
  if(!await query('SELECT id FROM live_match WHERE id=? AND closed=0',data.match).first())return reply({error:'Match unavailable.'},404);
  await query('INSERT OR IGNORE INTO appearances(match_id,player_id) VALUES(?,?)',data.match,person.id).run();return reply({saved:true});
 }
 if(action==='follow'&&idOK(data.target)&&['player','match','tournament'].includes(data.kind)){
  if(data.on){
   const sql={player:'SELECT id FROM player WHERE id=?',match:'SELECT id FROM live_match WHERE closed=0 AND id=?',tournament:"SELECT id FROM live_match WHERE closed=0 AND json_extract(snapshot,'$.tournament.id')=? LIMIT 1"}[data.kind];
   if(data.target===person.id||!await query(sql,data.target).first())return reply({error:'Follow target unavailable.'},400);
   if((await query('SELECT COUNT(*) AS n FROM follows WHERE user=?',person.id).first()).n>=1000)return reply({error:'Follow limit reached.'},400);
   await query('INSERT OR IGNORE INTO follows VALUES(?,?,?)',person.id,data.kind,data.target).run();
  }else await query('DELETE FROM follows WHERE user=? AND kind=? AND target=?',person.id,data.kind,data.target).run();
  return reply({saved:true});
 }
 return reply({error:'Unknown action.'},400);
}

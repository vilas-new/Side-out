import {umpires} from './umpires.mjs';
import {career,scores} from './career.mjs';
import {backup} from './backup.mjs';
import {cleanDraw} from './draw.mjs';
import {authenticatedPlayer,withinLimit} from './account.mjs';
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
 const headers={'Content-Type':'application/json','Cache-Control':'no-store','Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET,POST,OPTIONS','Access-Control-Allow-Headers':'Authorization,Content-Type,X-Scorer-Key'};
 const reply=(value,status=200)=>new Response(value===null?null:JSON.stringify(value),{status,headers});
 if(req.method==='OPTIONS')return reply(null,204);
 const auth=/^Bearer ([a-f0-9]{64})$/.exec(req.headers.get('Authorization')||'');
 const credential=auth?await digest(auth[1]):null;
 const person=auth?await authenticatedPlayer(db,auth[1]):null;
 const query=(sql,...v)=>db.prepare(sql).bind(...v);
 if(action==='umpires')return umpires(req,url,query,reply,person);
 if(action==='backup')return person?backup(req,person.id,query,reply):reply({error:'Sign in first.'},401);
 if(req.method==='GET'){
  if(action==='career'){
   if(!person)return reply({error:'Sign in first.'},401);
   const id=url.searchParams.get('player')||person.id;
   const data=idOK(id)&&await career(query,id,person.id);
    if(data)data.umpire=await query('SELECT matches,votes,average FROM umpire_summary WHERE id=? AND active=1',id).first();
   return data?reply(data):reply({error:'Player unavailable.'},404);
  }
  if(action==='me')return person?reply(person):reply({error:'Sign in with your profile key.'},401);
  if(action==='stats'){
    if(!person)return reply({error:'Sign in first.'},401);
    const rows=await scores(query,person.id);
    return reply({matches:rows.map(r=>({id:r.link,...(r.source?{source:r.source}:{}),...r.stats,...(r.archived?{archived:true}:{})}))});
  }
  if(action==='lookup'){
    if(!person)return reply({error:'Sign in first.'},401);
    const row=await query("SELECT EXISTS(SELECT 1 FROM number_lookup WHERE player_id=?1) AS enabled FROM phone_account WHERE player_id=?1 AND phone LIKE 'wa:%'",person.id).first();
    return reply({available:!!row,enabled:!!row?.enabled});
  }
  if(action==='approvals'){
    const id=url.searchParams.get('match');
    if(!credential||!await query('SELECT id FROM live_match WHERE id=? AND owner=? AND closed=0',id,credential).first())return reply({error:'Scorer access required.'},403);
    return reply((await query('SELECT p.id,p.handle,a.approved,f.name,s.slot FROM appearances a JOIN player p ON p.id=a.player_id LEFT JOIN phone_account f ON f.player_id=p.id LEFT JOIN appearance_slot s ON s.match_id=a.match_id AND s.player_id=a.player_id WHERE a.match_id=? ORDER BY p.handle',id).all()).results);
  }
  if(action==='board'){
   const q=(url.searchParams.get('q')||'').slice(0,254).trim().replace(/^@/,'').toLowerCase();
   const mode=url.searchParams.get('mode'),user=person?.id||'';
   const mid=url.searchParams.get('match'),tid=url.searchParams.get('tournament');
   const rows=mode==='players'?{results:[]}:mid?await query('SELECT id,snapshot,changed FROM live_match WHERE id=? AND closed=0',mid).all():tid?await query("SELECT id,snapshot,changed FROM live_match WHERE closed=0 AND json_extract(snapshot,'$.tournament.id')=? ORDER BY changed DESC LIMIT 60",tid).all():mode==='feed'?await query(feedSQL,user).all():url.searchParams.has('home')?await db.prepare("SELECT id,snapshot,changed FROM live_match WHERE closed=0 ORDER BY json_extract(snapshot,'$.final'),changed DESC LIMIT 3").all():await db.prepare('SELECT id,snapshot,changed FROM live_match WHERE closed=0 ORDER BY changed DESC LIMIT 60').all();
   const follows=(await query('SELECT kind,target FROM follows WHERE user=? LIMIT 1000',user).all()).results;

   const cols="SELECT p.id,p.handle,EXISTS(SELECT 1 FROM player_photo WHERE id=p.id) AS photo,COALESCE(a.name,p.handle) AS name FROM player p LEFT JOIN phone_account a ON a.player_id=p.id ";
   const players=!person||mode!=='players'?[]:!q.trim()
    ?(await query(cols+"WHERE p.id IN (SELECT target FROM follows WHERE user=? AND kind='player') ORDER BY name LIMIT 100",user).all()).results
    :q.trim().length<3?[]:(await query(cols+"WHERE p.id!=?2 AND (instr(p.handle,?1)>0 OR instr(lower(a.name),?1)>0) ORDER BY name LIMIT 20",q.trim(),user).all()).results;
   let draws=[];
   if(tid){
    const row=await query('SELECT id,body FROM public_draw WHERE id=? AND body IS NOT NULL',tid).first();
    if(row)draws=[{id:row.id,...JSON.parse(row.body)}];
   }else if(!mid&&mode!=='players'&&!url.searchParams.has('home')){
    const list=mode==='feed'?await query("SELECT id,json_extract(body,'$.name') AS name FROM public_draw WHERE body IS NOT NULL AND id IN (SELECT target FROM follows WHERE user=? AND kind='tournament') ORDER BY changed DESC LIMIT 60",user).all()
      :await db.prepare("SELECT id,json_extract(body,'$.name') AS name FROM public_draw WHERE body IS NOT NULL ORDER BY changed DESC LIMIT 60").all();
    draws=list.results;
   }
   return reply({me:person||null,players,follows,draws,matches:rows.results.map(r=>{
    const {source,invited,scorer,slots,umpire,playedFinal,...score}=JSON.parse(r.snapshot);
    return {id:r.id,changed:r.changed,...score};
   })});
  }
 }
 if(req.method!=='POST')return reply({error:'Unknown action.'},404);
 const raw=await req.text();if(raw.length>(action==='draw'?64000:4000))return reply({error:'Request too large.'},413);
 let data;try{data=JSON.parse(raw);}catch{return reply({error:'Invalid JSON.'},400);}if(!data||typeof data!=='object')return reply({error:'Invalid request.'},400);
 if(action==='register')return reply({error:'Use WhatsApp to register.'},403);
 if(action==='approve'){
  if(!credential||!idOK(data.match)||!idOK(data.player))return reply({error:'Invalid approval.'},400);
  const row=await query('SELECT snapshot FROM live_match WHERE id=? AND owner=? AND closed=0',data.match,credential).first();
  if(!row)return reply({error:'Scorer access required.'},403);
  if(data.approved===true&&await query("SELECT 1 FROM umpire_duty WHERE link=? AND official=? AND state!='declined'",data.match,data.player).first())
   return reply({error:'The assigned umpire cannot play in this match.'},409);
  const {slots,scorer,invited={}}=JSON.parse(row.snapshot);
  if(data.approved===true&&Object.entries(invited).some(([id,slot])=>(id===data.player)!==(slot===data.slot)))
    return reply({error:'Slot reserved for another registered player.'},409);
  if(data.approved===true&&scorer&&(scorer.id===data.player||scorer.slot===data.slot)&&
      !(scorer.id===data.player&&scorer.slot===data.slot))return reply({error:'This roster assignment conflicts with the scorer profile.'},409);
  if(data.approved===true&&slots&&Object.keys(slots).length){
   if(!Number.isInteger(data.slot)||!slots[data.slot])return reply({error:'Select a lineup player.'},400);
   const saved=await query(`INSERT OR IGNORE INTO appearance_slot(match_id,player_id,slot)
     SELECT a.match_id,a.player_id,? FROM appearances a JOIN live_match l ON a.match_id=l.id
     WHERE a.match_id=? AND a.player_id=? AND l.owner=? AND l.closed=0`,data.slot,data.match,data.player,credential).run();
   return saved.meta.changes?reply({saved:true}):reply({error:'Player or slot already confirmed, or request withdrawn. Refresh the list.'},409);
  }
  const res=await query('UPDATE appearances SET approved=? WHERE match_id=? AND player_id=? AND EXISTS(SELECT 1 FROM live_match WHERE id=? AND owner=? AND closed=0)',data.approved===true?1:0,data.match,data.player,data.match,credential).run();
  return res.meta.changes?reply({saved:true}):reply({error:'Scorer access and a player request are required.'},403);
 }
 if(!person)return reply({error:'Create or restore your player profile first.'},401);
 if(action==='visibility'){
  if(typeof data.enabled!=='boolean')return reply({error:'Choose a visibility setting.'},400);
  await query(data.enabled?'INSERT OR IGNORE INTO career_visibility VALUES(?)':'DELETE FROM career_visibility WHERE player_id=?',person.id).run();
  return reply({saved:true});
 }
 if(action==='forget'&&idOK(data.link)){
  await query('DELETE FROM career_result WHERE player_id=? AND link=?',person.id,data.link).run();
  return reply({saved:true});
 }
 if(action==='draw'&&idOK(data.id)&&Number.isSafeInteger(data.rev)&&data.rev>0){
  const draw=data.draw===null?null:cleanDraw(data.draw);
  if(!draw&&data.draw!==null)return reply({error:'Invalid draw.'},400);
  const result=await query(`INSERT INTO public_draw(id,owner,rev,body,changed) VALUES(?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET rev=excluded.rev,body=excluded.body,changed=excluded.changed
    WHERE public_draw.owner=excluded.owner AND public_draw.rev<=excluded.rev`,
    data.id,person.id,data.rev,draw?JSON.stringify(draw):null,Date.now()).run();
  return result.meta.changes?reply({saved:true}):reply({error:'Draw owner or revision changed.'},409);
 }
 if(action==='lookup'){
  if(data.enabled===true)await query("INSERT OR IGNORE INTO number_lookup SELECT player_id FROM phone_account WHERE player_id=? AND phone LIKE 'wa:%'",person.id).run();
  else await query('DELETE FROM number_lookup WHERE player_id=?',person.id).run();
  return reply({saved:true});
 }
 if(action==='number'){
  if(!await withinLimit(db,'number:'+person.id,20))return reply({error:'Too many searches. Try later.'},429);
  let digits=String(data.number||'').replace(/[ ()+-]/g,'');
  if(/^[6-9]\d{9}$/.test(digits)&&!String(data.number).startsWith('+'))digits='91'+digits;
  if(!/^[1-9]\d{6,14}$/.test(digits))return reply({players:[]});
  const found=await query(`SELECT p.id,p.handle,a.name,EXISTS(SELECT 1 FROM player_photo WHERE id=p.id) AS photo
    FROM phone_account a JOIN player p ON p.id=a.player_id JOIN number_lookup n ON n.player_id=p.id
    WHERE a.phone=? AND p.id<>?`,'wa:'+digits,person.id).all();
  return reply({players:found.results});
 }
 if(action==='delete'){await query('DELETE FROM player WHERE id=?',person.id).run();return reply({deleted:true});}
 if(action==='playing'&&idOK(data.match)){
  if(!data.on){await query('DELETE FROM appearances WHERE match_id=? AND player_id=?',data.match,person.id).run();return reply({saved:true});}
  if(await query("SELECT 1 FROM umpire_duty WHERE link=? AND official=? AND state!='declined'",data.match,person.id).first())
   return reply({error:'You are assigned to umpire this match.'},409);
  if(!await query('SELECT id FROM live_match WHERE id=? AND closed=0',data.match).first())return reply({error:'Match unavailable.'},404);
  await query('INSERT OR IGNORE INTO appearances(match_id,player_id) SELECT id,? FROM live_match WHERE id=? AND closed=0',person.id,data.match).run();
  // The scorer selected this exact account and the player just opted in.
  await query(`INSERT OR IGNORE INTO appearance_slot(match_id,player_id,slot)
   SELECT l.id,a.player_id,j.value FROM live_match l JOIN appearances a ON l.id=a.match_id,
     json_each(l.snapshot,'$.invited') j
   WHERE l.id=? AND l.closed=0 AND a.player_id=? AND j.key=a.player_id
   AND NOT EXISTS(SELECT 1 FROM manual_checkin x WHERE x.match_id=l.id AND x.player_id=a.player_id)`,data.match,person.id).run();
  const confirmed=!!await query('SELECT slot FROM appearance_slot WHERE match_id=? AND player_id=?',data.match,person.id).first();
  return reply({saved:true,confirmed});
 }
 if(action==='follow'&&idOK(data.target)&&['player','match','tournament'].includes(data.kind)){
  if(data.on){
   const sql={player:'SELECT id FROM player WHERE id=?',match:'SELECT id FROM live_match WHERE closed=0 AND id=?',tournament:"SELECT id FROM public_draw WHERE id=?1 AND body IS NOT NULL UNION ALL SELECT id FROM live_match WHERE closed=0 AND json_extract(snapshot,'$.tournament.id')=?1 LIMIT 1"}[data.kind];
   if(data.target===person.id||!await query(sql,data.target).first())return reply({error:'Follow target unavailable.'},400);
   if((await query('SELECT COUNT(*) AS n FROM follows WHERE user=?',person.id).first()).n>=1000)return reply({error:'Follow limit reached.'},400);
   await query('INSERT OR IGNORE INTO follows VALUES(?,?,?)',person.id,data.kind,data.target).run();
  }else await query('DELETE FROM follows WHERE user=? AND kind=? AND target=?',person.id,data.kind,data.target).run();
  return reply({saved:true});
 }
 return reply({error:'Unknown action.'},400);
}

const validId=id=>typeof id==='string'&&/^[a-f0-9]{32}$/.test(id);
const summary=`SELECT id,handle,name,matches,votes,average FROM umpire_summary WHERE active=1`;
export async function umpires(req,url,query,reply,user){
 if(!user)return reply({error:'Sign in to use umpire services.'},401);
 const id=user.id;
 if(req.method==='GET'){
  if(url.searchParams.has('search')){
   const term=url.searchParams.get('search').trim().replace(/^@/,'').toLowerCase().slice(0,65);
   const rows=await query(summary+` AND (instr(lower(name),?1)>0 OR instr(handle,?1)>0)
     ORDER BY name,handle LIMIT 30`,term).all();
   return reply({people:rows.results});
  }
  const link=url.searchParams.get('match');
  if(link){
   if(!validId(link))return reply({error:'Invalid match.'},400);
   const duty=await query(`SELECT d.state,p.handle,coalesce(a.name,p.handle) AS name,d.locked,
    EXISTS(SELECT 1 FROM umpire_eligible e WHERE e.link=d.link AND e.voter=?1) AS eligible
    FROM umpire_duty d JOIN player p ON p.id=d.official LEFT JOIN phone_account a ON a.player_id=p.id
    JOIN live_match l ON l.id=d.link WHERE l.closed=0 AND d.link=?2 AND
    (d.state='accepted' OR d.official=?1 OR l.owner=?3)`,id,link,await ownerKey(req)).first();
   return reply({duty:duty||null});
  }
  const profile=await query('SELECT * FROM umpire_summary WHERE id=?',id).first();
  const history=await query(`SELECT link,teams,event,wins,assigned,completed,state FROM umpire_duty
    WHERE official=? AND state<>'declined' ORDER BY completed IS NULL DESC,assigned DESC`,id).all();
  const feedback=await query(`SELECT d.link,d.teams,d.event,d.completed,d.wins,p.handle,
    coalesce(a.name,p.handle) AS name,v.rating
    FROM umpire_eligible e JOIN umpire_duty d ON d.link=e.link JOIN player p ON p.id=d.official
    LEFT JOIN phone_account a ON a.player_id=p.id LEFT JOIN umpire_vote v ON v.link=e.link AND v.voter=e.voter
    WHERE e.voter=? ORDER BY d.completed DESC`,id).all();
  const format=r=>({...r,teams:JSON.parse(r.teams),wins:JSON.parse(r.wins)});
  return reply({profile:profile||null,history:history.results.map(format),feedback:feedback.results.map(format)});
 }
 if(req.method!=='POST')return reply({error:'Unsupported request.'},405);
 let data;
 try{const raw=await req.text();if(raw.length<=1000)data=JSON.parse(raw);}catch{}
 if(data?.action==='register'&&typeof data.active==='boolean'){
  await query(`INSERT INTO umpire_profile VALUES(?,?) ON CONFLICT(player_id)
   DO UPDATE SET active=excluded.active`,id,Number(data.active)).run();
  return reply({saved:true});
 }
 if(!validId(data?.link))return reply({error:'Invalid match.'},400);
 const {action,link,rating}=data;
 if(action==='accept'||action==='decline'){
  const r=await query(`UPDATE umpire_duty SET state=? WHERE link=? AND official=? AND state='pending'
    AND NOT EXISTS(SELECT 1 FROM linked_score WHERE link=? AND player_id=?)`,
    action==='accept'?'accepted':'declined',link,id,link,id).run();
  return r.meta.changes?reply({saved:true}):reply({error:'No pending invitation for this account.'},409);
 }
 if(action==='rate'){
  if(!Number.isInteger(rating)||rating<1||rating>10)return reply({error:'Choose a whole number from 1 to 10.'},400);
  const r=await query(`INSERT INTO umpire_vote(link,voter,rating)
    SELECT link,voter,? FROM umpire_eligible WHERE link=? AND voter=?
    ON CONFLICT(link,voter) DO UPDATE SET rating=excluded.rating`,rating,link,id).run();
  return r.meta.changes?reply({saved:true}):reply({error:'Only confirmed players in a completed match may rate its accepted umpire.'},403);
 }
 if(action==='withdraw'){
  await query('DELETE FROM umpire_vote WHERE link=? AND voter=?',link,id).run();
  return reply({saved:true});
 }
 return reply({error:'Invalid action.'},400);
}
async function ownerKey(req){
 const token=req.headers.get('X-Scorer-Key')||'';
 if(!/^[a-f0-9]{64}$/.test(token))return '';
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token));
 return Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
}

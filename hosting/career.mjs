// Re-read live scores for every request so undo and withdrawal take effect immediately.
export async function scores(query, player) {
 const rows=await query(`SELECT link,source,stats,changed,1 AS final,1 AS archived
   FROM career_result WHERE player_id=?1
   UNION ALL
   SELECT link,json_extract(snapshot,'$.source'),json_extract(snapshot,'$.slots."'||slot||'"'),
   changed,json_extract(snapshot,'$.final'),0
   FROM linked_score WHERE player_id=?1 ORDER BY changed DESC, archived ASC`, player).all();
 const seen=new Set(),result=[];
 for(const row of rows.results){
  const key=row.source||row.link;
  if(!row.stats||seen.has(key))continue;
  seen.add(key);
  result.push({...row,stats:JSON.parse(row.stats)});
 }
 return result;
}
export async function career(query,id,viewer){
 const profile=await query(`SELECT p.id,p.handle,coalesce(a.name,p.handle) AS name,
   coalesce(a.position,'') AS position, EXISTS(SELECT 1 FROM player_photo WHERE id=p.id) AS photo,
   EXISTS(SELECT 1 FROM career_visibility WHERE player_id=p.id) AS visible
   FROM player p LEFT JOIN phone_account a ON a.player_id=p.id WHERE p.id=?`,id).first();
 if(!profile || (!profile.visible&&viewer!==id))return profile;
 const rows=(await scores(query,id)).filter(r=>r.final&&r.stats.sets);
 const total={matches:rows.length,sets:0,points:0,attacks:0,blocks:0,aces:0,errors:0,tracked:0,wins:0,decided:0};
 for(const {stats:s} of rows){
  for(const k of ['sets','points','attacks','blocks','aces','errors'])total[k]+=s[k]||0;
  if(s.attacks!=null)total.tracked++;
  if(typeof s.won==='boolean'){total.decided++;total.wins+=Number(s.won);}
 }
 // No match identifiers, dates, opponents, team names or contact details leave this endpoint.
 return {...profile,total,recent:rows.slice(0,5).map(({stats:s})=>({points:s.points,sets:s.sets,won:s.won}))};
}

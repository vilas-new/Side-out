import {authenticatedPlayer} from './account.mjs';
import {createHash} from 'node:crypto';
import {Buffer} from 'node:buffer';
export async function photos(req,db,kind,id){
 const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET,PUT,DELETE,OPTIONS','Access-Control-Allow-Headers':'Authorization,Content-Type','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox"};
 const send=(status,data=null)=>new Response(data,{status,headers});
 const avatar=kind==='player',table=avatar?'player_photo':'match_photo';
 if(req.method==='OPTIONS')return send(204);
 if(req.method==='GET'){
  const row=await db.prepare(`SELECT jpeg FROM ${table} WHERE id=?`).bind(id).first();
  if(!row)return send(404);
  headers['Content-Type']='image/jpeg';
  return send(200,Buffer.from(row.jpeg.split(',')[1],'base64'));
 }
 const token=/^Bearer ([a-f0-9]{64})$/.exec(req.headers.get('Authorization')||'')?.[1];
 if(!token)return send(401);
 const owner=createHash('sha256').update(token).digest('hex');
 if(avatar?(await authenticatedPlayer(db,token))?.id!==id:
   !await db.prepare('SELECT 1 FROM live_match WHERE id=? AND owner=? AND closed=0').bind(id,owner).first())return send(403);
 if(req.method==='DELETE'){
  await db.prepare(`DELETE FROM ${table} WHERE id=?`).bind(id).run();
  return send(204);
 }
 if(req.method!=='PUT')return send(405);
 const limit=avatar?36000:100000;
 if(!req.body||Number(req.headers.get('Content-Length'))>limit)return send(413);
 const reader=req.body.getReader(),chunks=[];
 let size=0;
 for(;;){
  const {done,value}=await reader.read();if(done)break;
  if((size+=value.length)>limit){await reader.cancel();return send(413);}
  chunks.push(value);
 }
 const jpeg=Buffer.concat(chunks).toString();
 if(!/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(jpeg))return send(400);
 const bytes=Buffer.from(jpeg.split(',')[1],'base64');
 if(bytes.length<100||bytes.readUInt16BE(bytes.length-2)!==0xffd9)return send(400);
 const saved=avatar?await db.prepare('INSERT OR REPLACE INTO player_photo VALUES(?,?)').bind(id,jpeg).run():
  await db.prepare('INSERT OR REPLACE INTO match_photo SELECT id,? FROM live_match WHERE id=? AND owner=? AND closed=0').bind(jpeg,id,owner).run();
 return send(saved.meta.changes?204:409);
}

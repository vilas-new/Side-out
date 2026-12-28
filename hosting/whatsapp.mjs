import {createHash,createHmac,randomBytes,timingSafeEqual} from 'node:crypto';
import {Buffer} from 'node:buffer';
const hash=s=>createHash('sha256').update(s).digest('hex');
const now=()=>Math.floor(Date.now()/1000);
export const configured=e=>Boolean(/^[1-9]\d{6,14}$/.test(e.WA_NUMBER)&&/^\d+$/.test(e.WA_PHONE_ID)&&e.WA_APP_SECRET&&e.WA_VERIFY_TOKEN);
export async function begin(env){
 const db=env.DB, challenge=randomBytes(16).toString('hex'), proof=randomBytes(32).toString('hex');
 await db.prepare('DELETE FROM wa_pending WHERE expires<=?').bind(now()).run();
 await db.prepare('INSERT INTO wa_pending(proof,challenge,expires) VALUES(?,?,?)').bind(hash(proof),hash(challenge),now()+300).run();
 const message='Sign in to Sideout on my device. Never send this for someone else. '+challenge;
 return {proof,url:'https://wa.me/'+env.WA_NUMBER+'?text='+encodeURIComponent(message)};
}
export async function consume(db,proof){
 if(typeof proof!=='string'||!/^([a-f0-9]{64})$/.test(proof))return null;
 const row=await db.prepare('DELETE FROM wa_pending WHERE proof=? AND sender IS NOT NULL AND expires>? RETURNING sender').bind(hash(proof),now()).first();
 if(row)return row.sender;
 return await db.prepare('SELECT 1 FROM wa_pending WHERE proof=? AND expires>?').bind(hash(proof),now()).first()?'pending':null;
}
export async function webhook(req,env){
 const fail=(status=403)=>new Response(null,{status});
 if(!configured(env))return fail(503);
 const q=new URL(req.url).searchParams;
 if(req.method==='GET')return q.get('hub.mode')==='subscribe'&&q.get('hub.verify_token')===env.WA_VERIFY_TOKEN
  ?new Response(q.get('hub.challenge'),{headers:{'Content-Type':'text/plain','Cache-Control':'no-store'}}):fail();
 const sig=req.headers.get('X-Hub-Signature-256')||'';
 if(req.method!=='POST'||!/^sha256=[0-9a-f]{64}$/.test(sig))return fail();
 if(Number(req.headers.get('content-length'))>1000000)return fail(413);
 const raw=Buffer.from(await req.arrayBuffer());
 if(!timingSafeEqual(createHmac('sha256',env.WA_APP_SECRET).update(raw).digest(),Buffer.from(sig.slice(7),'hex')))return fail();
 let data;try{data=JSON.parse(raw.toString());}catch{return fail(400);}
 if(data?.object!=='whatsapp_business_account')return fail(400);
 for(const entry of data.entry||[])for(const change of entry.changes||[]){
  if(change.field!=='messages'||change.value?.metadata?.phone_number_id!==env.WA_PHONE_ID)continue;
  for(const m of change.value.messages||[]){
   const code=/^Sign in to Sideout on my device\. Never send this for someone else\. ([a-f0-9]{32})$/.exec(m.text?.body?.trim()||'');
   if(!code||m.type!=='text'||! /^[1-9]\d{6,14}$/.test(m.from)||m.context?.forwarded||m.context?.frequently_forwarded)continue;
   await env.DB.prepare('UPDATE wa_pending SET sender=? WHERE challenge=? AND expires>? AND sender IS NULL')
    .bind('wa:'+m.from,hash(code[1]),now()).run();
  }
 }
 return new Response('OK');
}

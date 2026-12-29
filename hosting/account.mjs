import {createHash,randomBytes,randomInt,createHmac,timingSafeEqual} from 'node:crypto';
import {Buffer} from 'node:buffer';
import {configured,begin,consume} from './whatsapp.mjs';

const sha=value=>createHash('sha256').update(value).digest('hex');
const validKey=token=>typeof token==='string'&&/^[a-f0-9]{64}$/.test(token);
const bearer=req=>(/^Bearer ([a-f0-9]{64})$/.exec(req.headers.get('Authorization')||'')||[])[1];
const query=(db,sql,...args)=>db.prepare(sql).bind(...args);
const now=()=>Math.floor(Date.now()/1000);
const fields='p.id,p.handle,coalesce(a.name,p.handle) AS name,coalesce(a.position,\'\') AS position';
const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'POST,OPTIONS','Access-Control-Allow-Headers':'Content-Type,Authorization','Content-Type':'application/json','Cache-Control':'no-store'};
const reply=(data,status=200,extra={})=>new Response(data===null?null:JSON.stringify(data),{status,headers:{...headers,...extra}});
const randomKey=()=>randomBytes(32).toString('hex');
const deny=()=>reply({error:'Email or password is incorrect.'},401);

export async function authenticatedPlayer(db,token){
 if(!validKey(token))return null;
 return query(db,`SELECT ${fields} FROM player p LEFT JOIN phone_account a ON a.player_id=p.id
   WHERE p.credential=? OR p.id=(SELECT player_id FROM player_session WHERE digest=? AND expires>?) LIMIT 1`,
   sha(token),sha(token),now()).first();
}

export async function withinLimit(db,key,limit){
 const time=now(),expires=time+900;
 const attempt=await query(db,`INSERT INTO login_limit(bucket,expires,attempts) VALUES(?,?,1)
   ON CONFLICT(bucket) DO UPDATE SET attempts=CASE WHEN expires<=? THEN 1 ELSE attempts+1 END,
   expires=CASE WHEN expires<=? THEN excluded.expires ELSE expires END RETURNING attempts`,
   sha(key),expires,time,time).first();
 return attempt.attempts<=limit;
}

function derive(password,salt){
 // The phone already did the slow hashing, so this stays light for the free plan.
 return Promise.resolve(createHash('sha256').update(salt+password).digest());
}

async function session(db,player){
 const token=randomKey();
 await query(db,'DELETE FROM player_session WHERE expires<=?',now()).run();
 await query(db,'INSERT INTO player_session(digest,player_id,expires) VALUES(?,?,?)',sha(token),player.id,now()+180*86400).run();
 const photo=await query(db,'SELECT jpeg FROM player_photo WHERE id=?',player.id).first();
 return {...player,photo:photo?.jpeg||'',token};
}

const phoneOf=data=>typeof data.phone==='string'?data.phone.trim().toLowerCase():''; // email address
const validPhone=v=>v.length<=254&&/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(v);
const retryLater=()=>reply({error:'Too many attempts. Try again in 15 minutes.'},429,{'Retry-After':'900'});
const expired=()=>reply({error:'Verification expired. Start again.'},401);

async function createAccount(db,phone,name,position){
 const handle=(name.toLowerCase().replace(/[^a-z0-9]/g,'').slice(0,12)||'player')+'_'+randomBytes(5).toString('hex');
 const id=randomBytes(16).toString('hex');
 try{
  await query(db,'INSERT INTO phone_account(phone,player_id,handle,name,position,salt,password_scrypt_v1) VALUES(?,?,?,?,?,?,?)',phone,id,handle,name,position,'','').run();
 }catch(err){
  if(!/unique|constraint/i.test(String(err)))throw err;
  return reply({error:'That profile already exists. Sign in to continue.'},409);
 }
 return reply(await session(db,{id,handle,name,position}),201);
}

const recoveryEnabled=env=>!!(env.RESEND_API_KEY&&env.RESET_FROM);
async function recovery(req,env,action,data){
 if(!recoveryEnabled(env))return reply({error:'Email recovery is not configured.'},503);
 const db=env.DB,email=phoneOf(data),ip=req.headers.get('cf-connecting-ip')||'local';
 if(!validPhone(email))return reply({error:'Enter a valid email address.'},400);
 if(!await withinLimit(db,'recover-ip:'+ip,25)||!await withinLimit(db,action+':'+email,action==='forgot'?3:6))return retryLater();
 const digest=code=>createHmac('sha256',env.RESEND_API_KEY).update('sideout-reset:'+email+':'+code).digest('hex');
 if(action==='forgot'){
  const code=String(randomInt(10000000,100000000));
  const send=async()=>{
   const row=await query(db,"SELECT player_id FROM phone_account WHERE phone=? AND password_scrypt_v1<>''",email).first();
   if(!row)return;
   await query(db,'INSERT OR REPLACE INTO recovery_code VALUES(?,?,?)',row.player_id,digest(code),now()+600).run();
   const res=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json'},
    body:JSON.stringify({from:env.RESET_FROM,to:[email],subject:'Sideout password reset',text:'Your Sideout reset code is '+code+'. It expires in 10 minutes. Do not share it. Ignore this email if you did not request a reset.'})});
   if(!res.ok)console.error('Recovery email failed',res.status);
  };
  if(env.defer)env.defer(send());else await send();
  return reply({sent:true});
 }
 if(!/^\d{8}$/.test(data.code)||!validKey(data.password))return expired();
 const salt=randomKey(),verifier=(await derive(data.password,salt)).toString('hex');
 const saved=await query(db,`UPDATE phone_account SET salt=?,password_scrypt_v1=? WHERE phone=? AND player_id IN
  (SELECT player_id FROM recovery_code WHERE digest=? AND expires>?)`,salt,verifier,email,digest(data.code),now()).run();
 return saved.meta.changes?reply({saved:true}):expired();
}

export async function account(req,env){
 const action=new URL(req.url).pathname.split('/').pop(),db=env.DB;
 if(req.method==='OPTIONS')return reply(null,204);
 if(req.method!=='POST'||!['options','wa-start','wa-check','resume','complete','signup','forgot','reset','login','profile','logout'].includes(action))return reply({error:'Unknown account operation.'},404);
 if(action==='options')return reply({whatsapp:configured(env),recovery:recoveryEnabled(env)});
 const key=bearer(req);
 if(action==='logout'){
  if(validKey(key))await query(db,'DELETE FROM player_session WHERE digest=?',sha(key)).run();
  return reply({signedOut:true});
 }
 if(Number(req.headers.get('Content-Length'))>4096)return reply({error:'Request too large.'},413);
 const reader=req.body?.getReader();if(!reader)return reply({error:'Missing account details.'},400);
 const chunks=[];let size=0;
 while(true){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>4096){await reader.cancel();return reply({error:'Request too large.'},413);}chunks.push(value);}
 let data;try{data=JSON.parse(Buffer.concat(chunks).toString());}catch{}
 if(!data||typeof data!=='object'||Array.isArray(data))return reply({error:'Invalid account details.'},400);
 if(['forgot','reset'].includes(action))return recovery(req,env,action,data);
 if(action==='resume'){
  const p=await authenticatedPlayer(db,key);
  if(!p)return expired();
  await query(db,'UPDATE player_session SET expires=? WHERE digest=? AND expires>?',now()+180*86400,sha(key),now()).run();
  return reply(p);
 }
 if(action==='wa-start'||action==='wa-check'){
  if(!configured(env))return reply({error:'WhatsApp is not configured.'},503);
  if(action==='wa-start'){
   const ip=req.headers.get('cf-connecting-ip')||'local';
   await query(db,'DELETE FROM login_limit WHERE expires<=?',now()).run();
   if(!await withinLimit(db,'wa:'+ip,24))return retryLater();
   return reply(await begin(env));
  }
  const sender=await consume(db,data.proof);
  if(!sender)return expired();
  if(sender==='pending')return reply({pending:true},202);
  const p=await query(db,`SELECT ${fields} FROM phone_account a JOIN player p ON p.id=a.player_id WHERE a.phone=?`,sender).first();
  if(p)return reply(await session(db,p));
  const ticket=randomKey();
  await query(db,'DELETE FROM phone_verification WHERE expires<=?',now()).run();
  await query(db,'INSERT INTO phone_verification(digest,phone,expires) VALUES(?,?,?)',sha(ticket),sender,now()+600).run();
  return reply({registrationToken:ticket});
 }
 const name=typeof data.name==='string'?data.name.trim():'',position=typeof data.position==='string'?data.position.trim():'';
 if(['profile','signup','complete'].includes(action)&&(!name||name.length>60||position.length>40))return reply({error:'Enter a name up to 60 characters and a position up to 40.'},400);
 if(action==='profile'){
  const p=await authenticatedPlayer(db,key);if(!p)return reply({error:'Sign in first.'},401);
  const change=await query(db,'UPDATE phone_account SET name=?,position=? WHERE player_id=?',name,position,p.id).run();
  return change.meta.changes?reply({...p,name,position}):reply({error:'Add a phone login to edit this profile.'},409);
 }
 if(action==='complete'){
  if(data.adult!==true)return reply({error:'Please confirm that you are 18 or older.'},400);
  if(!validKey(data.registrationToken))return expired();
  if(data.password!==undefined||key)return expired();
  const proof=await query(db,'DELETE FROM phone_verification WHERE digest=? AND existing_player IS NULL AND expires>? RETURNING phone',sha(data.registrationToken),now()).first();
  if(!proof?.phone.startsWith('wa:'))return expired();
  return createAccount(db,proof.phone,name,position);
 }
 if(action==='signup')return reply({error:'Use WhatsApp to create a profile.'},403);
 const phone=phoneOf(data),pw=data.password;
 if(!validPhone(phone)||typeof pw!=='string'||pw.length>128||!pw.length)return reply({error:'Enter a valid email address and password.'},400);
 const ip=req.headers.get('cf-connecting-ip')||'local';
 await query(db,'DELETE FROM login_limit WHERE expires<=?',now()).run();
 if(!await withinLimit(db,'ip:'+ip,40)||!await withinLimit(db,action+':'+phone,10))return retryLater();
 if(action==='login'){
  const row=await query(db,`SELECT ${fields},a.salt,a.password_scrypt_v1 AS verifier FROM phone_account a JOIN player p ON p.id=a.player_id WHERE a.phone=?`,phone).first();
  const derived=await derive(pw,row?.salt||'00000000000000000000000000000000');
  if(!row?.verifier||!timingSafeEqual(derived,Buffer.from(row.verifier,'hex')))return deny();
  const {salt,verifier,...player}=row;
  return reply(await session(db,player));
 }
 return reply({error:'Unknown operation.'},404);
}

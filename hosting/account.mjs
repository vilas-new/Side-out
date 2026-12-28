import {createHash,randomBytes,scrypt,timingSafeEqual} from 'node:crypto';
import {Buffer} from 'node:buffer';
import {smsConfigured,verifySms} from './sms.mjs';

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

async function withinLimit(db,key,limit){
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
 await query(db,'INSERT INTO player_session(digest,player_id,expires) VALUES(?,?,?)',sha(token),player.id,now()+30*86400).run();
 return {...player,token};
}

const phoneOf=data=>typeof data.phone==='string'?data.phone.trim().toLowerCase():''; // email address
const validPhone=v=>v.length<=254&&/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(v);
const retryLater=()=>reply({error:'Too many attempts. Try again in 15 minutes.'},429,{'Retry-After':'900'});
const expired=()=>reply({error:'Verification expired. Request a new code.'},401);

async function smsAction(req,env,data,checking){
 if(!smsConfigured(env))return reply({error:'Email sign-in is unavailable.'},503);
 const phone=phoneOf(data);
 if(!validPhone(phone))return reply({error:'Enter a valid email address.'},400);
 if(checking && (typeof data.code!=='string'||!/^\d{6}$/.test(data.code)))return reply({error:'Enter your six-digit code.'},400);
 const db=env.DB,time=now(),ip=req.headers.get('cf-connecting-ip')||'local';
 await query(db,'DELETE FROM login_limit WHERE expires<=?',time).run();
 const scope=checking?'sms-check:':'sms-send:';
 if(!await withinLimit(db,scope+'ip:'+ip,checking?60:18) || !await withinLimit(db,scope+phone,checking?10:3))return retryLater();
 const result=await verifySms(env,phone,checking?data.code:undefined);
 if(result==='limited')return retryLater();
 if(result==='invalid')return reply({error:'That code is incorrect or has expired.'},401);
 if(result!=='ok')return reply({error:checking?'Could not check your code. Try again.':'Could not send a code. Check the address and try again.'},503);
 if(!checking)return reply({sent:true});
 const row=await query(db,`SELECT ${fields}, (a.password_scrypt_v1='' OR v.player_id IS NOT NULL) AS verified
   FROM phone_account a JOIN player p ON p.id=a.player_id LEFT JOIN verified_password_player v ON v.player_id=p.id WHERE a.phone=?`,phone).first();
 if(data.purpose==='reset'){
  if(!row)return reply({error:'No account uses this email.'},404);
  const resetToken=randomKey();
  await query(db,'INSERT INTO phone_verification(digest,phone,existing_player,expires) VALUES(?,?,?,?)',sha(resetToken),phone,row.id,time+300).run();
  return reply({registrationToken:resetToken,reset:true});
 }
 if(row?.verified){const {verified,...player}=row;return reply(await session(db,player));}
 await query(db,'DELETE FROM phone_verification WHERE expires<=?',time).run();
 const registrationToken=randomKey();
 await query(db,'INSERT INTO phone_verification(digest,phone,existing_player,expires) VALUES(?,?,?,?)',sha(registrationToken),phone,row?.id||null,time+300).run();
 return reply({registrationToken,...(row?{passwordRequired:true}:{})});
}

async function createAccount(db,phone,name,position,previous,password){
 const handle=previous?.handle||(name.toLowerCase().replace(/[^a-z0-9]/g,'').slice(0,12)||'player')+'_'+randomBytes(5).toString('hex');
 const id=previous?.id||randomBytes(16).toString('hex'),salt=password?randomBytes(16).toString('hex'):'';
 const hash=password?(await derive(password,salt)).toString('hex'):'';
 try{
  await query(db,'INSERT INTO phone_account(phone,player_id,handle,name,position,salt,password_scrypt_v1) VALUES(?,?,?,?,?,?,?)',phone,id,handle,name,position,salt,hash).run();
 }catch(err){
  if(!/unique|constraint/i.test(String(err)))throw err;
  return reply({error:'That profile already exists. Sign in to continue.'},409);
 }
 return reply(await session(db,{id,handle,name,position}),201);
}

export async function account(req,env){
 const action=new URL(req.url).pathname.split('/').pop(),db=env.DB;
 if(req.method==='OPTIONS')return reply(null,204);
 if(req.method!=='POST'||!['options','send-code','verify-code','reset','complete','signup','login','profile','logout'].includes(action))return reply({error:'Unknown account operation.'},404);
 if(action==='options')return reply({sms:smsConfigured(env)});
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
 const badPassword=v=>typeof v!=='string'||v.length<15||v.length>128;
 if(action==='reset'){
  if(badPassword(data.password))return reply({error:'Use a password of at least 15 characters.'},400);
  if(!validKey(data.registrationToken))return expired();
  const proof=await query(db,'DELETE FROM phone_verification WHERE digest=? AND existing_player IS NOT NULL AND expires>? RETURNING existing_player',sha(data.registrationToken),now()).first();
  if(!proof)return expired();
  const id=proof.existing_player,salt=randomBytes(16).toString('hex');
  await query(db,'UPDATE phone_account SET salt=?,password_scrypt_v1=? WHERE player_id=?',salt,(await derive(data.password,salt)).toString('hex'),id).run();
  await query(db,'INSERT OR IGNORE INTO verified_password_player(player_id) VALUES(?)',id).run();
  await query(db,'DELETE FROM player_session WHERE player_id=?',id).run();
  return reply(await session(db,await query(db,`SELECT ${fields} FROM player p JOIN phone_account a ON a.player_id=p.id WHERE p.id=?`,id).first()));
 }
 if(action==='send-code'||action==='verify-code')return smsAction(req,env,data,action==='verify-code');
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
  if(data.password!==undefined&&badPassword(data.password))return reply({error:'Use a password of at least 15 characters.'},400);
  const previous=key?await authenticatedPlayer(db,key):null;
  if(key&&!previous)return reply({error:'Sign in again to link your profile.'},401);
  const proof=await query(db,'DELETE FROM phone_verification WHERE digest=? AND existing_player IS NULL AND expires>? RETURNING phone',sha(data.registrationToken),now()).first();
  if(!proof)return expired();
  const made=await createAccount(db,proof.phone,name,position,previous,data.password);
  if(data.password&&made.status===201)await query(db,'INSERT OR IGNORE INTO verified_password_player(player_id) SELECT player_id FROM phone_account WHERE phone=?',proof.phone).run();
  return made;
 }
 if(action==='signup'&&smsConfigured(env))return reply({error:'Verify your email to create a profile.'},403);
 const phone=phoneOf(data),pw=data.password;
 if(!validPhone(phone)||typeof pw!=='string'||pw.length>128||!pw.length)return reply({error:'Enter a valid email address and password.'},400);
 if(action==='signup'&&(pw.length<15||data.adult!==true))return reply({error:'Adult registration requires a password of at least 15 characters.'},400);
 const ip=req.headers.get('cf-connecting-ip')||'local';
 await query(db,'DELETE FROM login_limit WHERE expires<=?',now()).run();
 if(!await withinLimit(db,'ip:'+ip,40)||!await withinLimit(db,action+':'+phone,10))return retryLater();
 if(action==='login'){
  const row=await query(db,`SELECT ${fields},a.salt,a.password_scrypt_v1 AS verifier FROM phone_account a JOIN player p ON p.id=a.player_id WHERE a.phone=?`,phone).first();
  const derived=await derive(pw,row?.salt||'00000000000000000000000000000000');
  if(!row?.verifier||!timingSafeEqual(derived,Buffer.from(row.verifier,'hex')))return deny();
  const {salt,verifier,...player}=row;
  if(data.registrationToken!==undefined){
   if(!validKey(data.registrationToken))return expired();
   const proof=await query(db,'DELETE FROM phone_verification WHERE digest=? AND phone=? AND existing_player=? AND expires>? RETURNING phone',sha(data.registrationToken),phone,player.id,now()).first();
   if(!proof)return expired();
   await query(db,'INSERT OR IGNORE INTO verified_password_player(player_id) VALUES(?)',player.id).run();
  }
  return reply(await session(db,player));
 }
 const previous=key?await authenticatedPlayer(db,key):null;
 if(key&&!previous)return reply({error:'Previous profile key was not accepted.'},401);
 return createAccount(db,phone,name,position,previous,pw);
}

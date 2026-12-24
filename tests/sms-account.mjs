import assert from 'node:assert/strict';
import {account,authenticatedPlayer} from '../hosting/account.mjs';
import {database} from '../hosting/local-db.mjs';

const DB=database();
const local={DB},hosted={DB,TWILIO_ACCOUNT_SID:'test-account',TWILIO_AUTH_TOKEN:'test-token',TWILIO_VERIFY_SERVICE_SID:'test-service'};
const profile={name:'Anu',position:'Setter',adult:true};
const first='+12025550111',second='+12025550112',third='+12025550113';
const password='long test passphrase';
const call=async(env,action,data={})=>{
 const request=new Request('https://example.test/api/account/'+action,{method:'POST',body:JSON.stringify(data)});
 const res=await account(request,env);
 return {status:res.status,...await res.json()};
};
const verify=phone=>call(hosted,'verify-code',{phone,code:'012345'});
const realFetch=globalThis.fetch;
let sends=0;
globalThis.fetch=async(url,opts)=>{
 assert.equal(opts.headers.Authorization,'Basic '+Buffer.from('test-account:test-token').toString('base64'));
 assert.equal(opts.method,'POST');
 const phone=opts.body.get('To');
 if(url.endsWith('/Verifications')){
  assert.equal(opts.body.get('Channel'),'sms');sends++;
  return Response.json({status:'pending',to:phone});
 }
 assert(url.endsWith('/VerificationCheck'));
 return Response.json({status:opts.body.get('Code')==='012345'?'approved':'pending',to:phone});
};
try{
 assert.equal((await call(local,'options')).sms,false);
 assert.equal((await call(hosted,'options')).sms,true);
 assert.equal((await call(local,'send-code',{phone:first})).status,503);
 assert.equal((await call(hosted,'send-code',{phone:first})).sent,true);
 assert.equal((await call(hosted,'verify-code',{phone:first,code:'000000'})).status,401);
 assert.equal((await call(hosted,'signup',{phone:first,password,...profile})).status,403);
 const proof=await verify(first);
 assert(proof.registrationToken && !proof.token);
 assert.equal((await call(hosted,'complete',{...profile,registrationToken:proof.registrationToken,adult:false})).status,400);
 const player=await call(hosted,'complete',{...profile,phone:third,registrationToken:proof.registrationToken});
 assert.equal(player.status,201);assert.equal(player.name,'Anu');assert(!('phone' in player));
 assert.equal((await authenticatedPlayer(DB,player.token)).id,player.id);
 assert.equal((await call(hosted,'complete',{...profile,registrationToken:proof.registrationToken})).status,401);
 const returning=await verify(first);
 assert.equal(returning.id,player.id);assert.notEqual(returning.token,player.token);
 assert.equal((await call(hosted,'login',{phone:first,password})).status,401);
 const stale=await verify(third);
 await DB.prepare('UPDATE phone_verification SET expires=0').run();
 assert.equal((await call(hosted,'complete',{...profile,registrationToken:stale.registrationToken})).status,401);
 const old=await call(local,'signup',{phone:second,password,...profile});
 const link=await verify(second);
 assert(link.passwordRequired);assert(!link.token);
 assert.equal((await call(hosted,'complete',{...profile,registrationToken:link.registrationToken})).status,401);
 assert.equal((await call(hosted,'login',{phone:second,password:'incorrect',registrationToken:link.registrationToken})).status,401);
 assert.equal((await call(hosted,'login',{phone:second,password,registrationToken:link.registrationToken})).id,old.id);
 assert.equal((await verify(second)).id,old.id);
 for(let i=0;i<2;i++)assert((await call(hosted,'send-code',{phone:first})).sent);
 assert.equal((await call(hosted,'send-code',{phone:first})).status,429);assert.equal(sends,3);
 console.log('PASS SMS verification, cross-device sign-in, proof expiry/replay, legacy linking and send limits');
}finally{globalThis.fetch=realFetch;DB.close();}

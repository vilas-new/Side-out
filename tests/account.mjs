import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {database} from '../hosting/local-db.mjs';
import {account,authenticatedPlayer} from '../hosting/account.mjs';
import {social} from '../hosting/social.mjs';

const db=database();
async function post(action,data,key){
 const response=await account(new Request('https://club.invalid/api/account/'+action,{
  method:'POST',headers:{'Content-Type':'application/json',...(key?{Authorization:'Bearer '+key}:{})},
  body:JSON.stringify(data||{})
 }),{DB:db});
 return [response.status,await response.json()];
}
const params={phone:'u0101@example.com',password:'a local test passphrase',name:'Tess Lin',position:'Setter',adult:true};
const [status,p]=await post('signup',params);
assert.equal(status,201);assert.equal(p.name,'Tess Lin');assert(!('phone' in p));assert(!('password' in p));
assert.equal((await post('signup',params))[0],409);
assert.equal((await post('login',{...params,password:'wrong'}))[0],401);
const [ok,q]=await post('login',params);
assert.equal(ok,200);assert.equal(p.id,q.id);assert.notEqual(p.token,q.token);
assert.equal((await authenticatedPlayer(db,q.token)).id,p.id);
const me=await social(new Request('https://club.invalid/api/social/me',{headers:{Authorization:'Bearer '+q.token}}),{DB:db});
assert.equal((await me.json()).id,p.id);
assert.equal((await post('profile',{name:'Tess L.',position:'Libero'},q.token))[1].name,'Tess L.');
await post('logout',{},q.token);assert(!await authenticatedPlayer(db,q.token));assert(await authenticatedPlayer(db,p.token));
const legacy='a'.repeat(64),legacyId='b'.repeat(32);
await db.prepare('INSERT INTO player VALUES(?,?,?)').bind(legacyId,'old_player',createHash('sha256').update(legacy).digest('hex')).run();
const [,linked]=await post('signup',{...params,phone:'u0102@example.com'},legacy);assert.equal(linked.id,legacyId);
await db.prepare("UPDATE player_session SET expires=0 WHERE player_id=?").bind(legacyId).run();assert(!await authenticatedPlayer(db,linked.token));
assert.equal((await authenticatedPlayer(db,legacy)).id,legacyId);
let denied=0;for(let i=0;i<11;i++)denied=(await post('login',{...params,password:'wrong'}))[0];
assert.equal(denied,429);db.close();console.log('PASS signup, login across devices, profile edit, session revocation/expiry, legacy linkage and throttling');

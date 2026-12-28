// Email one-time codes. File name kept so existing imports still work.
import {createHash,randomInt} from 'node:crypto';
const sha=v=>createHash('sha256').update(v).digest('hex');
export const smsConfigured=env=>Boolean(env.MAIL_DEMO||(env.MAIL_WEBHOOK_URL&&env.MAIL_WEBHOOK_SECRET));
export async function verifySms(env,email,code){
 const time=Math.floor(Date.now()/1000);
 if(code!==undefined){
  const row=await env.DB.prepare('DELETE FROM email_code WHERE email=? AND digest=? AND expires>? RETURNING email').bind(email,sha(email+code),time).first();
  return row?'ok':'invalid';
 }
 const fresh=String(randomInt(1000000)).padStart(6,'0');
 await env.DB.prepare('INSERT OR REPLACE INTO email_code VALUES(?,?,?)').bind(email,sha(email+fresh),time+300).run();
 if(env.MAIL_DEMO){console.log('OTP for '+email+': '+fresh);return 'ok';}
 try{
  const res=await fetch(env.MAIL_WEBHOOK_URL,{method:'POST',signal:AbortSignal.timeout(8000),body:JSON.stringify({secret:env.MAIL_WEBHOOK_SECRET,to:email,code:fresh})});
  return (await res.json()).sent?'ok':'unavailable';
 }catch{return 'unavailable';}
}

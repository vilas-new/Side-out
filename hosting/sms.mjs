import {Buffer} from 'node:buffer';

export function smsConfigured(env){
 return Boolean(env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN && env.TWILIO_VERIFY_SERVICE_SID);
}

// The verification service generates, delivers and validates the code. Neither the
// SMS code nor the provider's credentials are stored in the player database.
export async function verifySms(env,phone,code){
 const checking=code!==undefined;
 const action=checking?'VerificationCheck':'Verifications';
 const endpoint='https://verify.twilio.com/v2/Services/'+encodeURIComponent(env.TWILIO_VERIFY_SERVICE_SID)+'/'+action;
 const authorization=Buffer.from(env.TWILIO_ACCOUNT_SID+':'+env.TWILIO_AUTH_TOKEN).toString('base64');
 try{
  const res=await fetch(endpoint,{
   method:'POST',redirect:'error',signal:AbortSignal.timeout(7000),
   headers:{Authorization:'Basic '+authorization,'Content-Type':'application/x-www-form-urlencoded'},
   body:new URLSearchParams(checking?{To:phone,Code:code}:{To:phone,Channel:'sms'})
  });
  if(res.status===429)return 'limited';
  if(checking && res.status===404)return 'invalid';
  if(!res.ok)return 'unavailable';
  const result=await res.json();
  if(result.to!==phone)return 'unavailable';
  if(checking)return result.status==='approved'?'ok':'invalid';
  return result.status==='pending'?'ok':'unavailable';
 }catch{return 'unavailable';}
}

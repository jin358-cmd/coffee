import {createHmac,randomInt,timingSafeEqual} from 'node:crypto';

export const verificationLifetime=10*60*1000;
export const verificationCooldown=60*1000;
export const verificationAttempts=5;
const otpPattern=/^\d{6}$/;
const verifySidPattern=/^VE[a-f0-9]{32}$/i;

export function verificationChannel(username){
  return username.includes('@')?'email':'sms';
}

export function verificationAvailable(env,channel){
  if(channel==='email')return !!(env.RESEND_API_KEY&&env.COFFEE_VERIFICATION_FROM_EMAIL&&env.COFFEE_REGISTRATION_OTP_KEY?.length>=32);
  return /^AC[a-f0-9]{32}$/i.test(env.TWILIO_ACCOUNT_SID||'')&&
    /^VA[a-f0-9]{32}$/i.test(env.TWILIO_VERIFY_SERVICE_SID||'')&&!!env.TWILIO_AUTH_TOKEN;
}

function emailProof(env,id,code){
  return createHmac('sha256',env.COFFEE_REGISTRATION_OTP_KEY).update('coffee-registration:'+id+':'+code).digest();
}

function smsNumber(username){
  return username.startsWith('09')?'+886'+username.slice(1):username;
}

async function twilio(env,resource,fields){
  const endpoint='https://verify.twilio.com/v2/Services/'+env.TWILIO_VERIFY_SERVICE_SID+'/'+resource;
  return fetch(endpoint,{
    method:'POST',
    headers:{Authorization:'Basic '+btoa(env.TWILIO_ACCOUNT_SID+':'+env.TWILIO_AUTH_TOKEN)},
    body:new URLSearchParams(fields),
    signal:AbortSignal.timeout(8000),
  });
}

export async function sendRegistrationCode(env,username,id){
  if(verificationChannel(username)==='email'){
    const code=String(randomInt(1000000)).padStart(6,'0');
    const response=await fetch('https://api.resend.com/emails',{
      method:'POST',headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json'},
      body:JSON.stringify({from:env.COFFEE_VERIFICATION_FROM_EMAIL,to:[username],subject:'嘉恩咖啡會員註冊驗證碼',
        text:'你的嘉恩咖啡會員註冊驗證碼為 '+code+'。請在 10 分鐘內完成驗證。'}),
      signal:AbortSignal.timeout(8000),
    });
    if(!response.ok)throw Error('Email verification delivery was rejected');
    return emailProof(env,id,code).toString('hex');
  }
  const response=await twilio(env,'Verifications',{To:smsNumber(username),Channel:'sms'});
  if(!response.ok)throw Error('SMS verification delivery was rejected');
  const result=await response.json();
  if(!verifySidPattern.test(result.sid||'')||result.status!=='pending')throw Error('Unexpected SMS verification response');
  return result.sid;
}

export async function verifyRegistrationCode(env,username,id,proof,code){
  if(!otpPattern.test(code))return false;
  if(verificationChannel(username)==='email'){
    const stored=Buffer.from(proof,'hex');
    const actual=emailProof(env,id,code);
    return stored.length===actual.length&&timingSafeEqual(stored,actual);
  }
  if(!verifySidPattern.test(proof))return false;
  const response=await twilio(env,'VerificationCheck',{VerificationSid:proof,Code:code});
  if(response.status===404)return false;
  if(!response.ok)throw Error('SMS verification check failed');
  return (await response.json()).status==='approved';
}

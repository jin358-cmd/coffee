import {createHash,createHmac,timingSafeEqual} from 'node:crypto';

const cookieName='__Host-coffee-line-member';
const maxAge=24*60*60;

export function lineSettings(env){
  const id=env.COFFEE_LINE_LIFF_ID;
  const channel=env.COFFEE_LINE_CHANNEL_ID;
  const key=env.COFFEE_LINE_SESSION_KEY;
  if(typeof id!=='string'||!/^\d{6,20}-[A-Za-z0-9_-]{3,80}$/.test(id)||
    typeof channel!=='string'||!/^\d{6,20}$/.test(channel)||typeof key!=='string'||! /^[a-f0-9]{64}$/.test(key))return null;
  return {id,channel,key};
}

const signature=(settings,value)=>createHmac('sha256',Buffer.from(settings.key,'hex')).update(settings.channel+':'+value).digest('hex');
const seconds=()=>Math.floor(Date.now()/1000);

export function lineMemberCookie(settings,subject){
  const member=createHash('sha256').update('LINE:'+settings.channel+':'+subject).digest('hex').slice(0,24);
  const value=member+'.'+(seconds()+maxAge);
  return cookieName+'='+value+'.'+signature(settings,value)+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+maxAge;
}

export function readLineMember(request,env){
  const settings=env&&lineSettings(env);
  if(!settings)return null;
  const cookie=request.headers.get('Cookie')||'';
  const match=cookie.match(/(?:^|;\s*)__Host-coffee-line-member=([a-f0-9]{24})\.(\d{10,12})\.([a-f0-9]{64})(?=;|$)/);
  if(!match)return null;
  const [,member,expires,mac]=match;
  if(Number(expires)<=seconds()||!timingSafeEqual(Buffer.from(mac,'hex'),Buffer.from(signature(settings,member+'.'+expires),'hex')))return null;
  return member;
}

export function clearLineMemberCookie(){
  return cookieName+'=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0';
}

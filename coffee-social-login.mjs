import {randomBytes,createHash,createHmac,timingSafeEqual} from 'node:crypto';

const providers={
  google:{id:'COFFEE_GOOGLE_CLIENT_ID',secret:'COFFEE_GOOGLE_CLIENT_SECRET',authorize:'https://accounts.google.com/o/oauth2/v2/auth',token:'https://oauth2.googleapis.com/token'},
  line:{id:'COFFEE_LINE_LOGIN_CHANNEL_ID',secret:'COFFEE_LINE_LOGIN_CHANNEL_SECRET',authorize:'https://access.line.me/oauth2/v2.1/authorize',token:'https://api.line.me/oauth2/v2.1/token'},
};
const b64=value=>Buffer.from(value).toString('base64url');
const random=()=>randomBytes(32).toString('base64url');
const cookie=(request,name)=>request.headers.get('Cookie')?.split(';').map(part=>part.trim()).find(part=>part.startsWith(name+'='))?.slice(name.length+1)||'';
const stateCookie='__Host-coffee-social-state';
const stateHeader=(value,age)=>`${stateCookie}=${value}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${age}`;
const signedState=(payload,secret)=>payload+'.'+createHmac('sha256',secret).update(payload).digest('base64url');
const readState=(raw,secret)=>{
  if(raw.length>2048)return null;
  const [payload,signature,...extra]=raw.split('.');
  if(!payload||!signature||extra.length)return null;
  const expected=createHmac('sha256',secret).update(payload).digest();
  let actual;
  try{actual=Buffer.from(signature,'base64url');}catch{return null;}
  if(actual.length!==expected.length||!timingSafeEqual(actual,expected))return null;
  try{return JSON.parse(Buffer.from(payload,'base64url').toString('utf8'));}catch{return null;}
};
const redirectTo=url=>new Response(null,{status:302,headers:{Location:url,'Cache-Control':'no-store'}});
const fail=message=>redirectTo('/?account=member&socialError='+encodeURIComponent(message));
const callback=(url,provider)=>new URL('/api/coffee-accounts',url.origin).href+'?role=member&social='+provider+'&step=callback';
const configured=(env,provider)=>Boolean(env[providers[provider].id]&&env[providers[provider].secret]);
export const socialProviders=env=>Object.fromEntries(Object.keys(providers).map(name=>[name,configured(env,name)]));
const googleContact=async accessToken=>{
  const empty={name:'',phone:'',address:''};
  if(typeof accessToken!=='string'||!accessToken)return {...empty,status:'no_token'};
  try{
    const response=await fetch('https://people.googleapis.com/v1/people/me?personFields=names,phoneNumbers,addresses',{
      headers:{Authorization:'Bearer '+accessToken},signal:AbortSignal.timeout(10000),
    });
    if(!response.ok)return {...empty,status:response.status===403?'denied':'unavailable'};
    const person=await response.json();
    const display=person.names?.find(row=>row.metadata?.primary)||person.names?.[0];
    const name=String(display?.displayName||'').trim().slice(0,50);
    const number=person.phoneNumbers?.find(row=>row.metadata?.primary)||person.phoneNumbers?.[0];
    let phone=String(number?.canonicalForm||number?.value||'').replace(/[^0-9+]/g,'');
    if(/^\+8869\d{8}$/.test(phone))phone='0'+phone.slice(4);
    if(!/^(?:[0-9]{7,12}|[0-9]{4}-[0-9]{3}-[0-9]{3})$/.test(phone))phone='';
    const location=person.addresses?.find(row=>row.metadata?.primary)||person.addresses?.[0];
    const address=String(location?.formattedValue||'').trim().slice(0,100);
    return {name,phone,address,status:phone||address?'found':'empty'};
  }catch{return {...empty,status:'unavailable'};}
};

export async function handleSocialLogin(request,env,url,accountRequest,memberCookie){
  const provider=url.searchParams.get('social');
  if(!Object.hasOwn(providers,provider))return Response.json({error:'不支援的登入方式。'},{status:404});
  if(!configured(env,provider))return fail('這個登入方式尚未設定完成。');
  const settings=providers[provider];
  const redirectUri=callback(url,provider);
  const step=url.searchParams.get('step');
  if(step==='start'){
    const state=random(),nonce=random(),verifier=random(),details=provider==='google'&&url.searchParams.get('details')==='1';
    const payload=b64(JSON.stringify({provider,state,nonce,verifier,details,created:Date.now()}));
    const destination=new URL(settings.authorize);
    destination.searchParams.set('response_type','code');
    destination.searchParams.set('client_id',env[settings.id]);
    destination.searchParams.set('redirect_uri',redirectUri);
    destination.searchParams.set('state',state);
    destination.searchParams.set('nonce',nonce);
    if(provider==='google'){
      destination.searchParams.set('scope',details?'openid profile https://www.googleapis.com/auth/user.phonenumbers.read https://www.googleapis.com/auth/user.addresses.read':'openid profile');
      destination.searchParams.set('prompt','select_account');
      destination.searchParams.set('code_challenge',createHash('sha256').update(verifier).digest('base64url'));
      destination.searchParams.set('code_challenge_method','S256');
    }else destination.searchParams.set('scope','openid profile');
    const response=redirectTo(destination.href);
    response.headers.append('Set-Cookie',stateHeader(signedState(payload,env[settings.secret]),600));
    return response;
  }
  if(step!=='callback')return fail('登入網址不正確。');
  const raw=cookie(request,stateCookie);
  const pending=readState(raw,env[settings.secret]);
  if(!pending||pending.provider!==provider||pending.state!==url.searchParams.get('state')||
    !Number.isSafeInteger(pending.created)||Date.now()-pending.created>600000||pending.created>Date.now()+30000||
    typeof pending.nonce!=='string'||typeof pending.verifier!=='string')return fail('登入驗證已失效，請重試。');
  const cleaned=response=>{response.headers.append('Set-Cookie',stateHeader('',0));return response;};
  if(url.searchParams.has('error'))return cleaned(fail('已取消登入，請重試。'));
  const code=url.searchParams.get('code');
  if(!code||code.length>4096)return cleaned(fail('登入授權碼不正確。'));
  try{
    const params=new URLSearchParams({grant_type:'authorization_code',code,redirect_uri:redirectUri,
      client_id:env[settings.id],client_secret:env[settings.secret]});
    if(provider==='google')params.set('code_verifier',pending.verifier);
    const tokenResponse=await fetch(settings.token,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:params,signal:AbortSignal.timeout(10000)});
    const tokens=await tokenResponse.json();
    if(!tokenResponse.ok||typeof tokens.id_token!=='string')return cleaned(fail('登入授權失敗，請重試。'));
    const verifyParams=new URLSearchParams(provider==='line'?{id_token:tokens.id_token,client_id:env[settings.id]}:{id_token:tokens.id_token});
    const verifyUrl=provider==='google'?'https://oauth2.googleapis.com/tokeninfo':'https://api.line.me/oauth2/v2.1/verify';
    const verified=await fetch(verifyUrl,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:verifyParams,signal:AbortSignal.timeout(10000)});
    const identity=await verified.json();
    const issuer=provider==='google'?['https://accounts.google.com','accounts.google.com']:['https://access.line.me'];
    if(!verified.ok||!issuer.includes(identity.iss)||identity.aud!==env[settings.id]||
      identity.nonce!==pending.nonce||!Number.isFinite(Number(identity.exp))||Number(identity.exp)<=Date.now()/1000||
      typeof identity.sub!=='string'||identity.sub.length<4||identity.sub.length>255)
      return cleaned(fail('無法驗證登入身分，請重試。'));
    const contact=provider==='google'&&pending.details?await googleContact(tokens.access_token):{name:'',phone:'',address:'',status:''};
    const name=(typeof identity.name==='string'?identity.name:'').trim().slice(0,50)||contact.name;
    const result=await accountRequest(env,'social-login',{provider,subject:identity.sub,name,phone:contact.phone,address:contact.address});
    if(!result.ok)return cleaned(fail('目前無法建立會員登入，請稍後再試。'));
    const {token}=await result.json();
    const response=cleaned(redirectTo('/?account=member&socialSuccess=1'+(provider==='google'&&pending.details?'&profileImport='+contact.status:'')));
    response.headers.append('Set-Cookie',memberCookie(token));
    return response;
  }catch{return cleaned(fail('登入服務暫時無法連線，請稍後再試。'));}
}

import { stageOrigin } from './stage-origin.mjs';
import {WALLET_SIM_METHODS} from './stage-wallet-sim.mjs';
import {sinopacStageCapabilities} from './merchant-payments/sinopac.mjs';
import {STAGE_PAYMENT_METHODS,SINOPAC_SIM_METHODS,stageSinopacQuickResults} from './stage-payment-methods.mjs';
import {releaseQa} from './stage-provider-release-qa.mjs';
import {randomBytes,createHash} from 'node:crypto';
const adminPath='/api/payments/admin/providers';
const visibilityPath='/api/payments/admin/simulation-visibility';
const visibilityIds=Object.freeze(['cash',...WALLET_SIM_METHODS]);
const visibilityCookie='__Host-chaoxi-sim-visibility';
const getVisibilityCookie=req=>/(?:^|;\s*)__Host-chaoxi-sim-visibility=([a-f0-9]{48})(?=;|$)/.exec(req.headers.get('cookie')??'')?.[1];
const entries=Object.freeze({apple_pay:'Apple Pay',wechat_pay:'微信支付',line_pay:'LINE Pay',taiwan_pay:'台灣 Pay',jkopay:'街口支付',cathay_virtual_account:'國泰世華虛擬帳號'});
const header={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const response=(value,status=200,extras={})=>Response.json(value,{status,headers:{...header,...extras}});
const reject=(error,status)=>response({error},status);
const readCookie=req=>/(?:^|;\s*)__Host-chaoxi-provider-prefs=([a-f0-9]{48})(?=;|$)/.exec(req.headers.get('cookie')??'')?.[1];
const actorFor=id=>createHash('sha256').update(id).digest('hex');
const metadata=req=>{
 const ua=(req.headers.get('User-Agent')??'').slice(0,512);
 return {device:/ipad/i.test(ua)?'ipad':/iphone|ipod/i.test(ua)?'iphone':
    /android/i.test(ua)?(/mobile/i.test(ua)?'android_phone':'android_tablet'):
    /tablet/i.test(ua)?'tablet':/mobile/i.test(ua)?'mobile':/windows|macintosh|linux|cros/i.test(ua)?'desktop':'unknown',
  browser:/edg(?:e|a|ios)?\//i.test(ua)?'edge':/firefox|fxios/i.test(ua)?'firefox':
    /chrome|crios|chromium/i.test(ua)?'chrome':/safari/i.test(ua)?'safari':'unknown'};
};
const newCookie=()=>({'Set-Cookie':'__Host-chaoxi-provider-prefs='+randomBytes(24).toString('hex')+
 '; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=3600'});
const snapshot=prefs=>({stage:true,verification:'unverified',providers:Object.entries(entries).map(([id,label])=>({
 id,label,requestedEnabled:prefs[id]===true,verification:'unverified',checkoutEnabled:false
}))});
async function readUpdate(req,check=false,visibility=false){
 if(req.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json'||!req.body)throw Error('invalid');
 const reader=req.body.getReader();
 const decoder=new TextDecoder('utf-8',{fatal:true});
 let text='',used=0;
 for(;;){
  const {value,done}=await reader.read();
  if(done)break;
  used+=value.byteLength;
  if(used>256){await reader.cancel();throw Error('invalid');}
  text+=decoder.decode(value,{stream:true});
 }
 const data=JSON.parse(text+decoder.decode());
 if(visibility){
  if(!data||!visibilityIds.includes(data.id)||typeof data.visible!=='boolean'||Object.keys(data).length!==2)throw Error('invalid');
  return data;
 }
 if(!data||typeof data.id!=='string'||!Object.hasOwn(entries,data.id)||
   (check?Object.keys(data).length!==1:typeof data.requestedEnabled!=='boolean'||Object.keys(data).length!==2)) throw Error('invalid');
 return data;
}
async function simulationVisibility(req,env,origin){
 if(req.method!=='GET'&&req.method!=='PATCH')return reject('method_not_allowed',405);
 if(req.method==='PATCH'&&req.headers.get('origin')!==origin)return reject('origin_denied',403);
 const cookie=getVisibilityCookie(req);
 if(req.method==='PATCH'&&!cookie)return reject('initialize_stage_session',409);
 if(typeof env.CHAOXI_STAGE_ATTEMPTS?.getByName!=='function')return reject('settings_unavailable',503);
 let data;
 if(req.method==='PATCH'){
  try{data=await readUpdate(req,false,true);}catch{return reject('invalid_settings',422);}
 }
 try{
  const sinopacResults=await stageSinopacQuickResults(env).catch(()=>null);
  const sinopacCaps=sinopacStageCapabilities(env);
  if(data?.visible&&!STAGE_PAYMENT_METHODS.includes(data.id)&&!sinopacCaps[data.id]){
   if(!sinopacResults&&SINOPAC_SIM_METHODS.includes(data.id))return reject('settings_unavailable',503);
   if(!Object.hasOwn(sinopacResults||{},data.id))return reject('payment_method_closed',422);
  }
  const token=cookie??randomBytes(24).toString('hex');
  const actor=actorFor(token);
  const store=env.CHAOXI_STAGE_ATTEMPTS.getByName('chaoxi-stage-sim-visibility-v1');
  const prefs=req.method==='GET'?(cookie?await store.readStageSimulationVisibility(actor):{}):
   await store.writeStageSimulationVisibility(actor,data.id,data.visible);
  if(!prefs)return reject('settings_capacity',429);
  const visibility=Object.fromEntries(visibilityIds.map(id=>[id,STAGE_PAYMENT_METHODS.includes(id)||sinopacCaps[id]?
   prefs[id]!==false:Object.hasOwn(sinopacResults||{},id)&&prefs[id]===true]));
  return response({stage:true,visibility,sinopacResults},200,{'Set-Cookie':visibilityCookie+'='+token+
   '; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=2592000'});
 }catch{return reject('settings_unavailable',503);}
}
export async function stageProviderAdmin(req,env){
 const origin=stageOrigin(env);
 const url=new URL(req.url);
 const isVisibility=url.pathname===visibilityPath;
 const isAdmin=url.pathname===adminPath;
 const isCheck=url.pathname===adminPath+'/check';
 const isAudit=url.pathname===adminPath+'/audit';
 const isCaps=url.pathname==='/api/payments/capabilities';
 const isBlocked=['/api/payments/checkout','/api/payments/verify-connection'].includes(url.pathname);
 if(!isVisibility&&!isAdmin&&!isCheck&&!isAudit&&!isCaps&&!isBlocked)return null;
 if(url.origin!==origin||env.CHAOXI_STAGE_APPROVED_ORIGIN!==origin||env.CHAOXI_STAGE_ENABLED!=='true')
   return reject('stage_unavailable',503);
 if(req.headers.get('Sec-Fetch-Site')==='cross-site'||(req.headers.has('origin')&&req.headers.get('origin')!==origin))
   return reject('origin_denied',403);
 if(isVisibility)return simulationVisibility(req,env,origin);
 if(isBlocked)return reject('provider_unverified',422);
 if(isCaps){
  if(req.method!=='GET')return reject('method_not_allowed',405);
  return response({stage:true,mode:'embedded_unverified',hostedStopped:true,
   methods:Object.fromEntries(Object.keys(entries).map(id=>[id,false]))});
 }
 if(isAudit){
  if(req.method!=='GET')return reject('method_not_allowed',405);
  if(typeof env.CHAOXI_STAGE_ATTEMPTS?.getByName!=='function')return reject('settings_unavailable',503);
  const cookie=readCookie(req);
  try{
   const storage=env.CHAOXI_STAGE_ATTEMPTS.getByName('chaoxi-stage-provider-prefs-v1');
   const session=cookie?await storage.readProviderAudit(actorFor(cookie)):[];
   return response({stage:true,session,release:releaseQa},200,cookie?{}:newCookie());
  }catch{return reject('settings_unavailable',503);}
 }
 if(isCheck){
  if(req.method!=='POST')return reject('method_not_allowed',405);
  if(req.headers.get('Origin')!==origin)return reject('origin_denied',403);
  const cookie=readCookie(req);
  if(!cookie)return reject('initialize_stage_session',409);
  if(typeof env.CHAOXI_STAGE_ATTEMPTS?.getByName!=='function')return reject('settings_unavailable',503);
  let data;try{data=await readUpdate(req,true);}catch{return reject('invalid_settings',422);}
  try{
   const storage=env.CHAOXI_STAGE_ATTEMPTS.getByName('chaoxi-stage-provider-prefs-v1');
   await storage.readProviderPrefs(actorFor(cookie));
   if(!await storage.appendProviderAudit(actorFor(cookie),data.id,'check','merchant_setup_required',metadata(req)))return reject('settings_capacity',429);
   // A real settings read passed; no independent merchant or provider was contacted.
   return response({id:data.id,verification:'unverified',checkoutEnabled:false,reason:'merchant_setup_required'});
  }catch{return reject('settings_unavailable',503);}
 }
 if(!['GET','PATCH'].includes(req.method))return reject('method_not_allowed',405);
 if(req.method==='PATCH'&&req.headers.get('origin')!==origin)return reject('origin_denied',403);
 const cookie=readCookie(req);
 if(!cookie&&req.method==='PATCH')return reject('initialize_stage_session',409);
 if(typeof env.CHAOXI_STAGE_ATTEMPTS?.getByName!=='function')return reject('settings_unavailable',503);
 const storage=env.CHAOXI_STAGE_ATTEMPTS.getByName('chaoxi-stage-provider-prefs-v1');
 const actor=cookie?actorFor(cookie):null;
 if(req.method==='GET'){
  try{
   if(actor)return response(snapshot(await storage.readProviderPrefs(actor)));
   return response(snapshot({}),200,newCookie());
  }catch{return reject('settings_unavailable',503);}
 }
 let data;
 try{data=await readUpdate(req);}catch{return reject('invalid_settings',422);}
 try{
  const prefs=await storage.writeProviderPrefs(actor,data.id,data.requestedEnabled,metadata(req));
  if(!prefs)return reject('settings_capacity',429);
  return response(snapshot(prefs));
 }catch{return reject('settings_unavailable',503);}
}


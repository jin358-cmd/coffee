import { stageOrigin } from './stage-origin.mjs';
import {stageFulfillment} from './stage-fulfillment.mjs';
import {randomBytes,createHash} from 'node:crypto';
import {priceStageCart} from './stage-menu.mjs';
import {SINOPAC_SIM_METHODS,stageSimulationAllowed} from './stage-payment-methods.mjs';

const base='/api/payments/simulation';
export const WALLET_SIM_METHODS=Object.freeze(['apple_pay','wechat_pay','line_pay','taiwan_pay','jkopay','twqr',...SINOPAC_SIM_METHODS]);
export {SINOPAC_SIM_METHODS};
const walletStorage=(binding,method)=>binding.getByName(method?'chaoxi-wallet-simulation-v2:'+method:'chaoxi-wallet-simulation-v1');
export async function listStageSimulationReceipts(binding,actor,period){
 const stores=[null,...WALLET_SIM_METHODS].map(method=>walletStorage(binding,method));
 const groups=await Promise.all(stores.map(store=>actor?store.listStageWalletSim(actor):store.listMerchantWalletReceipts(period)));
 const orders=[...new Map(groups.flat().map(order=>[order.orderId,order])).values()]
  .sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
 return period&&!actor?orders:orders.slice(0,actor?250:100);
}
const json=(value,status=200,headers={})=>Response.json(value,{status,headers:{
 'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers}});
const fail=(error,status)=>json({error},status);
const token=()=>randomBytes(16).toString('hex');
// Keep the same browser actor on successful history reads, even after upgrading an older cookie.
const STAGE_SESSION_SECONDS=30*24*60*60;
const setSession=value=>'__Host-chaoxi-sim='+value+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+STAGE_SESSION_SECONDS;
const digest=x=>createHash('sha256').update(x).digest('hex');
const metadata=req=>{
 const ua=(req.headers.get('user-agent')??'').slice(0,512);
 return {device:/ipad|tablet|android(?!.*mobile)/i.test(ua)?'tablet':/mobile|iphone|android/i.test(ua)?'mobile':
    /windows|macintosh|linux|cros/i.test(ua)?'desktop':'unknown',
  browser:/edg(?:e|a|ios)?\//i.test(ua)?'edge':/firefox|fxios/i.test(ua)?'firefox':
    /chrome|crios|chromium/i.test(ua)?'chrome':/safari/i.test(ua)?'safari':'unknown'};
};
async function read(req){
 if(req.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json'||!req.body)throw Error('invalid_simulation');
 const reader=req.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});
 let size=0,body='';
 try{
  for(;;){
   const {done,value}=await reader.read();if(done)break;
   if((size+=value.length)>8192){await reader.cancel();throw Error('invalid_simulation');}
   body+=decoder.decode(value,{stream:true});
  }
  return JSON.parse(body+decoder.decode());
 }finally{reader.releaseLock();}
}
export async function stageWalletSim(req,env){
 const origin=stageOrigin(env);
 const url=new URL(req.url),path=url.pathname;
 if(path!==base&&path!==base+'/complete')return null;
 if(url.origin!==origin||env.CHAOXI_STAGE_APPROVED_ORIGIN!==origin||env.CHAOXI_STAGE_ENABLED!=='true'||
    typeof env.CHAOXI_STAGE_ATTEMPTS?.getByName!=='function')return fail('stage_unavailable',503);
 if(req.headers.get('sec-fetch-site')==='cross-site'||(req.headers.has('origin')&&req.headers.get('origin')!==origin))
   return fail('origin_denied',403);
 const cookie=/(?:^|;\s*)__Host-chaoxi-sim=([a-f0-9]{48})(?=;|$)/.exec(req.headers.get('cookie')??'')?.[1];
 const actor=cookie?digest(cookie):null;
 const method=url.searchParams.get('method'), aggregate=url.searchParams.get('include')==='all';
 if(method!==null&&!WALLET_SIM_METHODS.includes(method)||aggregate&&(method||req.method!=='GET'))
  return fail('invalid_simulation',422);
 const storage=walletStorage(env.CHAOXI_STAGE_ATTEMPTS,method);
 if(req.method==='GET'&&path===base){
  try{
   const orders=!actor?[]:aggregate?await listStageSimulationReceipts(env.CHAOXI_STAGE_ATTEMPTS,actor):await storage.listStageWalletSim(actor);
   return json({stage:true,orders},200,{'Set-Cookie':setSession(cookie??randomBytes(24).toString('hex'))});
  }catch{return fail('stage_unavailable',503);}
 }
 if(req.method!=='POST')return fail('method_not_allowed',405);
 if(req.headers.get('origin')!==origin)return fail('origin_denied',403);
 if(!actor)return fail('initialize_stage_session',409);
 let data,cart;
 try{
  data=await read(req);
  if(path===base){
   if(!data||Object.keys(data).some(k=>!['method','items','expectedAmount','idempotencyKey','fulfillment'].includes(k))||!WALLET_SIM_METHODS.includes(data.method)||
     typeof data.idempotencyKey!=='string'||! /^[a-zA-Z0-9-]{20,100}$/.test(data.idempotencyKey)||
     !Number.isSafeInteger(data.expectedAmount))return fail('invalid_simulation',422);
   if(method!==null&&data.method!==method||method===null&&SINOPAC_SIM_METHODS.includes(data.method))
    return fail('invalid_simulation',422);
   cart={...priceStageCart(data.items),...stageFulfillment(data)};
   if(data.expectedAmount!==cart.amount)return fail('amount_mismatch',422);
  }else if(!data||Object.keys(data).length!==2||typeof data.attemptId!=='string'||
    ! /^[a-f0-9]{32}$/.test(data.attemptId)||!['success','cancel','failure'].includes(data.outcome))
    return fail('invalid_simulation',422);
 }catch(e){return fail(['unsupported_menu_item','invalid_dinein_table'].includes(e.message)?e.message:'invalid_simulation',422);}
 try{
  if(path===base&&!await stageSimulationAllowed(env,data.method))return fail('payment_method_closed',422);
  const result=path===base
   ?await storage.createStageWalletSim(actor,data.idempotencyKey,{...cart,orderId:token(),attemptId:token(),method:data.method,
      requestDigest:digest(JSON.stringify([data.method,cart])),...metadata(req)})
   :await storage.completeStageWalletSim(actor,data.attemptId,data.outcome);
  if(result?.limited)return fail('simulation_capacity',429);
  if(result?.conflict)return fail(path===base?'idempotency_conflict':'simulation_already_complete',409);
  if(!result?.order)return fail('simulation_not_found',404);
  return json({stage:true,...result},path===base&&!result.replayed?201:200);
 }catch{return fail('stage_unavailable',503);}
}


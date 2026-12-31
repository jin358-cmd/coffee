import { stageOrigin } from './stage-origin.mjs';
import {priceStageCart,spec} from './stage-menu.mjs';
import {WALLET_SIM_METHODS} from './stage-wallet-sim.mjs';
import {stageSimulationAllowed} from './stage-payment-methods.mjs';
const previewPath='/api/payments/preview';
const send=(data,status=200)=>Response.json(data,{status,headers:{'cache-control':'no-store','x-content-type-options':'nosniff'}});
async function read(req){
 if(req.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json'||!req.body)throw Error('invalid_cart');
 const reader=req.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});
 let size=0,body='';
 try{
  for(;;){
   const {done,value}=await reader.read();if(done)break;
   if((size+=value.length)>8192){await reader.cancel();throw Error('invalid_cart');}
   body+=decoder.decode(value,{stream:true});
  }
  return JSON.parse(body+decoder.decode());
 } finally{reader.releaseLock();}
}
export async function stageMenuPreview(req,env){
 const approved=stageOrigin(env);
 const url=new URL(req.url);
 if(url.pathname!==previewPath)return null;
 if(url.origin!==approved||env.CHAOXI_STAGE_APPROVED_ORIGIN!==approved||env.CHAOXI_STAGE_ENABLED!=='true')
  return send({error:'stage_unavailable'},503);
 if(req.method!=='POST')return send({error:'method_not_allowed'},405);
 if(req.headers.get('origin')!==approved||req.headers.get('sec-fetch-site')==='cross-site')
  return send({error:'origin_denied'},403);
 try{
  const payload=await read(req);
  if(!payload||Object.keys(payload).length!==2||!WALLET_SIM_METHODS.includes(payload.method))
   return send({error:'invalid_preview'},422);
  if(!await stageSimulationAllowed(env,payload.method))return send({error:'payment_method_closed'},422);
  const cart=priceStageCart(payload.items);
  return send({stage:true,method:payload.method,...cart,priceSource:spec,
   next:'merchant_setup_required',providerSubmitted:false});
 }catch(e){
  if(e.message==='sinopac_results_unavailable')return send({error:'stage_unavailable'},503);
  return send({error:e.message==='unsupported_menu_item'?'unsupported_menu_item':'invalid_cart'},422);
 }
}

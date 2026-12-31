import {createHash,randomBytes} from 'node:crypto';
import {stageOrigin} from './stage-origin.mjs';
import {ecpayStagePath,ecpayStageConfig} from './merchant-payments/ecpay-twqr.mjs';

const cookieName='__Host-jiaen-ecpay-twqr-stage';
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const fail=(error,status)=>Response.json({error},{status,headers});
const session=request=>new RegExp('(?:^|;\\s*)'+cookieName+'=([a-f0-9]{48})(?=;|$)').exec(request.headers.get('Cookie')||'')?.[1];

export async function stageEcpayTwqr(request,env){
 const {pathname,origin,searchParams}=new URL(request.url);
 if(!pathname.startsWith(ecpayStagePath+'/'))return null;
 if(origin!==stageOrigin(env)||!ecpayStageConfig(env)||!env.MERCHANT_PAYMENT_STORE)return fail('ecpay_twqr_unavailable',503);
 const action=pathname.slice(ecpayStagePath.length+1);
 if(!['capability','start','status','notify','return'].includes(action))return fail('not_found',404);
 const callback=action==='notify'||action==='return';
 if(callback?request.method!=='POST':action==='start'?request.method!=='POST':request.method!=='GET')return fail('method_not_allowed',405);
 if(!callback){
  const from=request.headers.get('Origin');
  if(request.headers.get('Sec-Fetch-Site')==='cross-site'||from&&from!==origin||action==='start'&&from!==origin)
   return fail('origin_denied',403);
 }
 let actor=session(request);
 if(!actor&&action==='capability')actor=randomBytes(24).toString('hex');
 if(!callback&&!actor)return fail('initialize_stage_session',409);
 let input={action,actor:actor&&createHash('sha256').update(actor).digest('hex')};
 try{
  if(callback){
   if(Number(request.headers.get('Content-Length')||0)>8192)return fail('invalid_notification',413);
   const form=await request.formData(),fields={};
   for(const [key,value] of form){
    if(Object.hasOwn(fields,key)||typeof value!=='string'||key.length>70||value.length>1000)return fail('invalid_notification',422);
    fields[key]=value;
   }
   input={action,fields};
  }else if(action==='start'){
   if(Number(request.headers.get('Content-Length')||0)>8192)return fail('invalid_cart',413);
   const body=await request.json();
   if(body?.items!==undefined){
    input.items=body.items;input.expectedAmount=body.expectedAmount;
    if(body.fulfillment!==undefined)input.fulfillment=body.fulfillment;
    if(body.invoiceCarrier!==undefined)input.invoiceCarrier=body.invoiceCarrier;
   }
   else input.amount=Number(body?.amount);
  }else if(action==='status')input.orderNo=searchParams.get('order');
 }catch{return fail('invalid_request',422);}
 if(action==='start'&&env.CHAOXI_STAGE_PAYMENT_ADMIN_LIMIT){
  const ip=request.headers.get('CF-Connecting-IP');
  if(ip&&!((await env.CHAOXI_STAGE_PAYMENT_ADMIN_LIMIT.limit({key:'ecpay:'+ip})).success))return fail('too_many_attempts',429);
 }
 try{
  const binding=env.MERCHANT_PAYMENT_STORE;
  const object=binding.get(binding.idFromName('merchant-payments:v1:jiaen-coffee'));
  const response=await object.fetch(new Request('https://merchant-payments.internal/ecpay-twqr/jiaen-coffee',{
   method:'POST',body:JSON.stringify(input)
  }));
  if(action==='notify')return new Response(response.ok?'1|OK':'0|ERROR',{status:response.ok?200:422,headers});
  if(action==='return'){
   const result=response.ok?await response.json():null;
   const destination=result?.cartOrder?origin+'/?ecpayOrder='+encodeURIComponent(result.orderNo):
    origin+'/merchant-payments/ecpay-twqr/'+(result?.orderNo?'?order='+encodeURIComponent(result.orderNo):'?return=invalid');
   return new Response(null,{status:303,headers:{...headers,Location:destination}});
  }
  const resultHeaders=new Headers(response.headers);
  for(const [key,value] of Object.entries(headers))resultHeaders.set(key,value);
  if(action==='capability')resultHeaders.set('Set-Cookie',cookieName+'='+actor+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=86400');
  return new Response(response.body,{status:response.status,headers:resultHeaders});
 }catch{return fail('ecpay_twqr_unavailable',503);}
}

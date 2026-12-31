import { stageOrigin } from './stage-origin.mjs';
import { stageMenuData } from './stage-menu-data.mjs';
import {verifyStageConnection} from './stage-connection.mjs';
import {createHash,randomUUID,randomBytes,createHmac,timingSafeEqual} from 'node:crypto';
import {ecpayCheckMac,verifyEcpayForm} from './ecpay-checkmac.mjs';

export const action='https://payment-stage.ecpay.com.tw/Cashier/AioCheckOut/V5';
const attemptPattern=/^[a-f0-9]{40}$/;
const keyPattern=/^[a-zA-Z0-9-]{20,100}$/;
const digest=x=>createHash('sha256').update(x).digest('hex');
const opts={'cache-control':'no-store','x-content-type-options':'nosniff'};
const json=(body,status=200)=>Response.json(body,{status,headers:opts});
const fail=(error,status)=>json({error},status);
const stamp=d=>new Date(d.getTime()+8*3600000).toISOString().slice(0,19).replaceAll('-','/').replace('T',' ');
const token=()=>randomBytes(20).toString('hex');
function keyset(env){return {hashKey:env.CHAOXI_ECPAY_STAGE_HASH_KEY,hashIv:env.CHAOXI_ECPAY_STAGE_HASH_IV}}
export const disabledAdapters=Object.freeze({
 line_pay:{provider:'line_pay',enabled:false},taiwan_pay:{provider:'taiwan_pay',enabled:false},
 jkopay:{provider:'jkopay',enabled:false}
});

function settings(req,env){
 const {origin}=new URL(req.url);
 if(env.CHAOXI_STAGE_ENABLED!=='true'||origin!==stageOrigin(env)||origin!==env.CHAOXI_STAGE_APPROVED_ORIGIN
   ||typeof env.CHAOXI_STAGE_ATTEMPTS?.getByName!=='function') return;
 if(env.CHAOXI_STAGE_MODE==='public_stage_fixture'){
  // Public integration examples only: anyone can generate a matching signature.
  return {origin,merchant:'3002607',mode:'public_stage_fixture',
   keys:{hashKey:'pwFHCqoQZGmho4w6',hashIv:'EkRm7iFT261dpevs'}};
 }
 if(env.CHAOXI_STAGE_MODE && env.CHAOXI_STAGE_MODE!=='private_stage') return;
 if(!/^\d{7,10}$/.test(env.CHAOXI_ECPAY_STAGE_MERCHANT_ID??'') || env.CHAOXI_ECPAY_STAGE_MERCHANT_ID==='3002607'
  ||![...Object.values(keyset(env)),env.CHAOXI_STAGE_SESSION_KEY].every(x=>typeof x==='string'&&x.length>=16)) return;
 return {origin,merchant:env.CHAOXI_ECPAY_STAGE_MERCHANT_ID,keys:keyset(env),mode:'private_stage'};
}
function session(req,env,config){
 const raw=req.headers.get('cookie')??'';
 const fixture=config.mode==='public_stage_fixture';
 const cookieName=fixture?'__Host-chaoxi-fixture':'__Host-chaoxi-stage';
 const match=(fixture?/(?:^|;\s*)__Host-chaoxi-fixture=([a-f0-9]{40})(?=;|$)/:
 /(?:^|;\s*)__Host-chaoxi-stage=([a-f0-9]{40})\.([a-f0-9]{64})(?=;|$)/).exec(raw);
 const sign=x=>createHmac('sha256',env.CHAOXI_STAGE_SESSION_KEY).update(x).digest('hex');
 if(match && (fixture||timingSafeEqual(Buffer.from(match[2]),Buffer.from(sign(match[1]))))) return {id:match[1]};
 const id=token();
 return {id,cookie:cookieName+'='+id+(fixture?'':'.'+sign(id))+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+(fixture?3600:86400)};
}
async function body(req,kind,max){
 if(req.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!==kind||!req.body) throw Error('invalid_body');
 const reader=req.body.getReader();
 const decoder=new TextDecoder('utf-8',{fatal:true});
 let total=0, result='';
 try {
  for(;;){ const {value,done}=await reader.read(); if(done) return result+decoder.decode();
   total+=value.length;if(total>max) {await reader.cancel();throw Error('invalid_body');}
   result+=decoder.decode(value,{stream:true});
  }
 } finally{reader.releaseLock();}
}
const catalog=stageMenuData;
export function priceCart(items){
 if(!Array.isArray(items)||items.length<1||items.length>5)throw Error('invalid_body');
 const seen=new Set();
 const rows=items.map(i=>{
  if(!i||Object.keys(i).length!==3||!Object.hasOwn(catalog,i.id)||
   !Object.hasOwn(catalog[i.id][1],i.option)||!Number.isInteger(i.quantity)||i.quantity<1||i.quantity>5)throw Error('invalid_body');
  const key=i.id+':'+i.option;if(seen.has(key))throw Error('invalid_body');seen.add(key);
  return {id:i.id,option:i.option,quantity:i.quantity};
 }).sort((a,b)=>(a.id+a.option).localeCompare(b.id+b.option));
 return {rows,amount:rows.reduce((v,i)=>v+catalog[i.id][1][i.option]*i.quantity,0),
 itemName:rows.map(i=>catalog[i.id][0]+' '+i.option+' x'+i.quantity).join('#')};
}
export function checkoutFields(record,config){
 const fields={MerchantID:config.merchant,MerchantTradeNo:record.trade,MerchantTradeDate:record.tradeDate,
 PaymentType:'aio',TotalAmount:String(record.amount),TradeDesc:'Jiaen Coffee Stage test',ItemName:record.itemName,
 ReturnURL:config.origin+'/api/payments/callback/ecpay',ClientBackURL:config.origin+'/#stage-payment='+record.id,
 ChoosePayment:record.method==='apple_pay'?'ApplePay':'WeiXin',EncryptType:'1',NeedExtraPaidInfo:'N'};
 return {...fields,CheckMacValue:ecpayCheckMac(fields,config.keys)};
}
export async function stagePayments(req,env){
 const url=new URL(req.url);
 if(!url.pathname.startsWith('/api/payments/')&&url.pathname!=='/payments/return') return null;
 const config=settings(req,env);
 if(!config) return fail('stage_unavailable',503);
 const storage=env.CHAOXI_STAGE_ATTEMPTS.getByName('chaoxi-hosted-stage-'+config.mode+'-v1');
 const path=url.pathname;
 try{
 const enabled=method=>method==='apple_pay'?env.CHAOXI_STAGE_APPLE_ENABLED==='true':method==='wechat_pay'&&(config.mode==='public_stage_fixture'?env.CHAOXI_STAGE_WECHAT_PROBE==='true':env.CHAOXI_STAGE_WECHAT_ENTITLED==='true');
 if(path==='/api/payments/capabilities'&&req.method==='GET'){
  const actor=session(req,env,config);
  const hostedStopped=env.CHAOXI_HOSTED_CHECKOUT_DISABLED==='true';
  return Response.json({stage:true,mode:config.mode,...(hostedStopped?{hostedStopped:true}:{}),methods:{apple_pay:!hostedStopped&&enabled('apple_pay'),
    wechat_pay:!hostedStopped&&enabled('wechat_pay'),line_pay:false,taiwan_pay:false,jkopay:false}},
   {headers:{...opts,...actor.cookie?{'set-cookie':actor.cookie}:{}}});
 }
 if(path==='/api/payments/verify-connection'&&req.method==='POST'){
  if(req.headers.get('origin')!==config.origin)return fail('origin_denied',403);
  const actor=session(req,env,config);
  if(actor.cookie)return json({state:'unconnected'});
  const input=JSON.parse(await body(req,'application/json',256));
  if(!input||Object.keys(input).length!==2||typeof input.attemptId!=='string'||!attemptPattern.test(input.attemptId)||!enabled(input.method))return json({state:'unconnected'});
  const record=await storage.verifyActorAttempt(actor.id,input.attemptId,input.method);
  if(record?.limited)return json({state:'unconnected'});
  return json(await verifyStageConnection(record,config));
 }
 if(path==='/api/payments/checkout'&&req.method==='POST'){
  if(env.CHAOXI_HOSTED_CHECKOUT_DISABLED==='true')return fail('hosted_checkout_stopped',409);
  if(req.headers.get('origin')!==config.origin) return fail('origin_denied',403);
  const actor=session(req,env,config);
  if(actor.cookie)return fail('initialize_stage_session',409);
  const input=JSON.parse(await body(req,'application/json',1024));
  if(typeof input?.method==='string' && Object.hasOwn(disabledAdapters,input.method)) return fail('method_unavailable',422);
  if(!input || !['apple_pay','wechat_pay'].includes(input.method) ||
    typeof input.idempotencyKey!=='string'||!keyPattern.test(input.idempotencyKey) ||
    Object.keys(input).some(k=>!['method','idempotencyKey','items'].includes(k))) return fail('invalid_checkout',422);
  if(!enabled(input.method))
   return fail('method_unavailable',422);
  const cart=priceCart(input.items);
  const record=await storage.create(actor.id,input.idempotencyKey,{
    id:token(),trade:'CX'+randomUUID().replaceAll('-','').slice(0,18),tradeDate:stamp(new Date()),
    amount:cart.amount,itemName:cart.itemName,merchant:config.merchant,method:input.method,
    requestDigest:digest(JSON.stringify([input.method,cart.rows])),
    createdAt:Date.now(),mode:config.mode});
  if(record?.limited)return fail('fixture_capacity',429);
  if(!record)return fail('idempotency_conflict',409);
  if(record.merchant!==config.merchant || record.status!=='awaiting_payment'||Date.now()-record.createdAt>20*60*1000)return fail('attempt_not_actionable',409);
  const result={mode:config.mode,attemptId:record.id,amount:record.amount,action,fields:checkoutFields(record,config)};
  return json(result);
 }
 if(path==='/api/payments/callback/ecpay'&&req.method==='POST'){
  let signed;
  try{signed=verifyEcpayForm(await body(req,'application/x-www-form-urlencoded',16384),config.keys);}
  catch{return fail('invalid_notification',400);}
  if(!signed || signed.MerchantID!==config.merchant||!/^CX[a-fA-F0-9]{18}$/.test(signed.MerchantTradeNo??'')
   ||!/^\d{1,7}$/.test(signed.TradeAmt??'')||!/^\w{1,20}$/.test(signed.TradeNo??'')) return fail('invalid_notification',400);
  const disposition=await storage.notify({merchant:signed.MerchantID,trade:signed.MerchantTradeNo,amount:Number(signed.TradeAmt),
   providerTrade:signed.TradeNo,simulated:signed.SimulatePaid==='1',success:signed.RtnCode==='1',
   // Unknown provider method never becomes verified. Capture real callback evidence before adding allowlisted values.
   paymentType:signed.PaymentType??'',mode:config.mode,now:Date.now(),
   eventKey:digest([signed.RtnCode,signed.SimulatePaid,signed.PaymentType,signed.TradeNo].join(':'))});
  if(disposition==='invalid') return fail('notification_mismatch',409);
  return new Response('1|OK',{headers:{...opts,'content-type':'text/plain;charset=utf-8'}});
 }
 if(path==='/payments/return'&&req.method==='GET')
  return new Response(null,{status:303,headers:{...opts,location:'/test/voice-ab/?payment=stage-return'}});
 const id=path.split('/').at(-1);
 if(req.method==='GET'&&attemptPattern.test(id)){
  const actor=session(req,env,config);if(actor.cookie) return fail('not_found',404);
  const row=await storage.readAttempt(actor.id,id);
  if(row) return json({attemptId:row.id,amount:row.amount,status:row.status,mode:config.mode});
 }
 return fail('not_found',404);
 }catch(error){
 return fail('stage_request_rejected',error instanceof SyntaxError||error.message==='invalid_body'?400:503);
 }
}

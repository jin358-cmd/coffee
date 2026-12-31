import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import {priceStageCart} from '../stage-menu.mjs';
import {stageFulfillment} from '../stage-fulfillment.mjs';

export const ecpayStagePath='/api/payments/ecpay-twqr';
export const ecpayCheckoutUrl='https://payment-stage.ecpay.com.tw/Cashier/AioCheckOut/V5';
const publicExample={merchantId:'3002607',hashKey:'pwFHCqoQZGmho4w6',hashIV:'EkRm7iFT261dpevs'};
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});

export function ecpayStageConfig(env){
 if(env.ECPAY_TWQR_STAGE_ENABLED!=='true')return null;
 const configured=[env.ECPAY_TWQR_STAGE_MERCHANT_ID,env.ECPAY_TWQR_STAGE_HASH_KEY,env.ECPAY_TWQR_STAGE_HASH_IV];
 if(configured.every(Boolean)&&/^\d{7,10}$/.test(configured[0])&&configured[1].length===16&&configured[2].length===16)
  return {merchantId:configured[0],hashKey:configured[1],hashIV:configured[2],source:'merchant_sandbox'};
 if(configured.some(Boolean))return null;
 return {...publicExample,source:'public_example_unverified_for_twqr'};
}

export function ecpayCheckMac(fields,config){
 const pairs=Object.entries(fields).filter(([key,value])=>key.toLowerCase()!=='checkmacvalue'&&value!==undefined&&value!==null)
  .sort(([a],[b])=>a.toLowerCase().localeCompare(b.toLowerCase(),'en'))
  .map(([key,value])=>key+'='+String(value));
 const raw='HashKey='+config.hashKey+'&'+pairs.join('&')+'&HashIV='+config.hashIV;
 const encoded=encodeURIComponent(raw).replace(/%20/g,'+').replace(/%2d/gi,'-').replace(/%5f/gi,'_')
  .replace(/%2e/gi,'.').replace(/%21/gi,'!').replace(/%2a/gi,'*').replace(/%28/gi,'(').replace(/%29/gi,')').toLowerCase();
 return createHash('sha256').update(encoded).digest('hex').toUpperCase();
}

export function ecpayVerify(fields,config){
 const received=fields.CheckMacValue;
 if(typeof received!=='string'||!/^[A-Fa-f0-9]{64}$/.test(received))return false;
 return timingSafeEqual(Buffer.from(received.toUpperCase(),'hex'),Buffer.from(ecpayCheckMac(fields,config),'hex'));
}

function taipeiTime(){
 const parts=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'})
  .formatToParts(new Date()).filter(part=>part.type!=='literal').map(part=>[part.type,part.value]));
 return `${parts.year}/${parts.month}/${parts.day} ${parts.hour}:${parts.minute}:${parts.second}`;
}
function orderNo(){return 'JE'+new Date().toISOString().slice(0,10).replaceAll('-','')+randomBytes(5).toString('hex').toUpperCase();}
const recordKey=number=>'ecpay-twqr:'+number;
const validNumber=number=>/^JE\d{8}[A-F0-9]{10}$/.test(number||'');

export async function listEcpayStageReceipts(storage,actor=null,period){
 const records=typeof storage.list==='function'?await storage.list({prefix:'ecpay-twqr:',limit:500}):new Map();
 return [...records.values()].filter(order=>order.cartOrder===true&&validNumber(order.orderNo)&&
  (actor===null||order.actor===actor)&&(!period||new Date(order.createdAt).getTime()>=period.start&&
  new Date(order.createdAt).getTime()<period.end)).map(order=>({orderId:order.orderNo,method:'twqr',
   amount:order.amount,items:order.items,status:order.status,createdAt:order.createdAt,
   fulfillment:order.fulfillment,transactionId:order.providerTrade,
   ...(order.status==='paid'?{verifiedAt:order.updatedAt}:{}) ,
   ...(Number.isInteger(order.kitchenStep)?{kitchenStep:order.kitchenStep}:{})}));
}

const kitchenOrder=order=>({orderId:order.orderNo,ticket:'EC-'+order.orderNo.slice(-6),
 amount:order.amount,items:order.items,createdAt:order.createdAt,confirmedAt:order.updatedAt,
 status:'kitchen_queued',kitchenStep:order.kitchenStep??0,method:'ecpay_twqr',
 ...(order.fulfillment?{fulfillment:order.fulfillment}:{})});

export async function listEcpayKitchenOrders(storage){
 const records=typeof storage.list==='function'?await storage.list({prefix:'ecpay-twqr:',limit:500}):new Map();
 return [...records.values()].filter(order=>order.cartOrder===true&&order.status==='paid'&&validNumber(order.orderNo)).map(kitchenOrder);
}

export async function advanceEcpayKitchenOrder(storage,orderId,expectedStep){
 if(!validNumber(orderId))return json({error:'invalid_order'},422);
 const order=await storage.get(recordKey(orderId));
 if(!order)return json({error:'order_not_found'},404);
 if(order.cartOrder!==true||order.status!=='paid')return json({error:'payment_not_verified'},409);
 const current=order.kitchenStep??0;
 if(current===expectedStep+1)return json({stage:true,order:kitchenOrder(order),replayed:true});
 if(current!==expectedStep)return json({error:'kitchen_step_changed'},409);
 order.kitchenStep=current+1;
 await storage.put(recordKey(orderId),order,{expirationTtl:30*86400});
 return json({stage:true,order:kitchenOrder(order)});
}

export async function handleEcpayTwqrOrder(storage,env,input){
 const config=ecpayStageConfig(env);
 if(!config)return json({error:'ecpay_twqr_not_configured'},503);
 if(input.action==='capability')return json({stage:true,source:config.source,twqrActivationConfirmed:config.source==='merchant_sandbox'?null:false,
  checkoutUrl:ecpayCheckoutUrl});
 if(input.action==='start'){
  let cart;
  let fulfillment={};
  const invoiceCarrier=input.invoiceCarrier===undefined?'':input.invoiceCarrier;
  if(typeof invoiceCarrier!=='string'||invoiceCarrier!==''&&!/^\/[A-Z0-9.+-]{7}$/.test(invoiceCarrier))
   return json({error:'invalid_invoice_carrier'},422);
  if(input.items!==undefined){
   try{cart=priceStageCart(input.items);}catch{return json({error:'invalid_cart'},422);}
   if(!Number.isInteger(input.expectedAmount)||cart.amount!==input.expectedAmount)
    return json({error:'amount_mismatch'},422);
   try{
    if(input.fulfillment?.mode==='delivery'){
     const v=input.fulfillment;
     if(Object.keys(v).some(key=>!['mode','name','phone','address'].includes(key))||
       typeof v.name!=='string'||!v.name.trim()||v.name.length>35||
       typeof v.phone!=='string'||! /^(?:[0-9]{7,12}|[0-9]{4}-[0-9]{3}-[0-9]{3})$/.test(v.phone.trim())||
       typeof v.address!=='string'||!v.address.trim()||v.address.length>100)throw Error();
     fulfillment={mode:'delivery',name:v.name.trim(),phone:v.phone.trim(),address:v.address.trim()};
    }else fulfillment=stageFulfillment(input).fulfillment;
   }catch{return json({error:'invalid_fulfillment'},422);}
  }
  const amount=cart?.amount??input.amount;
  if(!/^[a-f0-9]{64}$/.test(input.actor||'')||!Number.isInteger(amount)||amount<6||amount>49999)
   return json({error:'invalid_test_order'},422);
  const number=orderNo(),origin=env.COFFEE_STAGE_ORIGIN;
  const fields={MerchantID:config.merchantId,MerchantTradeNo:number,MerchantTradeDate:taipeiTime(),PaymentType:'aio',
   TotalAmount:amount,TradeDesc:'Jiaen Coffee sandbox test',ItemName:cart?'Jiaen Coffee order':'Jiaen Coffee TWQR test',
   ReturnURL:origin+ecpayStagePath+'/notify',OrderResultURL:origin+ecpayStagePath+'/return',
   ChoosePayment:'TWQR',EncryptType:1};
  fields.CheckMacValue=ecpayCheckMac(fields,config);
  const record={orderNo:number,actor:input.actor,amount,status:'awaiting_provider',createdAt:new Date().toISOString(),
   source:config.source,...(cart?{items:cart.items,cartOrder:true,invoiceCarrier,
    invoice:{status:'not_issued_sandbox',reason:'stage_payment',carrier:invoiceCarrier},
    ...(fulfillment?{fulfillment}:{})}:{})};
  await storage.put(recordKey(number),record,{expirationTtl:30*86400});
  return json({orderNo:number,status:record.status,source:config.source,checkoutUrl:ecpayCheckoutUrl,fields});
 }
 if(input.action==='status'){
  if(!validNumber(input.orderNo)||!/^[a-f0-9]{64}$/.test(input.actor||''))return json({error:'invalid_order'},422);
  const record=await storage.get(recordKey(input.orderNo));
  if(!record||record.actor!==input.actor)return json({error:'order_not_found'},404);
  const {actor,...safe}=record;
  return json(safe);
 }
 if(input.action==='notify'||input.action==='return'){
  const fields=input.fields;
  if(!fields||!validNumber(fields.MerchantTradeNo)||fields.MerchantID!==config.merchantId||!ecpayVerify(fields,config))
   return json({error:'invalid_notification'},422);
  const record=await storage.get(recordKey(fields.MerchantTradeNo));
  if(!record||Number(fields.TradeAmt)!==record.amount)return json({error:'order_mismatch'},422);
  const simulated=fields.SimulatePaid==='1';
  const status=simulated?'simulated_notification':fields.RtnCode==='1'?'paid':'provider_rejected';
  if(record.status!=='paid'&&!simulated){
   record.status=status;
   record.returnCode=String(fields.RtnCode||'');
   record.providerMessage=String(fields.RtnMsg||'').slice(0,160);
   record.providerTrade=String(fields.TradeNo||'').slice(0,40);
   record.updatedAt=new Date().toISOString();
   await storage.put(recordKey(record.orderNo),record,{expirationTtl:30*86400});
  }
  return json({accepted:true,orderNo:record.orderNo,status:simulated?'simulated_notification':record.status,cartOrder:record.cartOrder===true});
 }
 return json({error:'invalid_action'},422);
}

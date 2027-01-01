import {activeRewardsSession} from './coffee-rewards.mjs';
import {cashStoreName} from './coffee-coupons.mjs';
import { stageOrigin } from './stage-origin.mjs';
import {stageFulfillment} from './stage-fulfillment.mjs';
import {priceStageCart,stageItemKey} from './stage-menu.mjs';
import {randomBytes,createHash} from 'node:crypto';
const path='/api/payments/cash';
// Keep the same browser actor on successful history reads, even after upgrading an older cookie.
const STAGE_SESSION_SECONDS=30*24*60*60;
const setSession=value=>'__Host-chaoxi-cash='+value+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+STAGE_SESSION_SECONDS;
const digest=x=>createHash('sha256').update(x).digest('hex');
const session=r=>/(?:^|;\s*)__Host-chaoxi-cash=([a-f0-9]{48})(?=;|$)/.exec(r.headers.get('cookie')??'')?.[1];
const send=(value,status=200,extra={})=>Response.json(value,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...extra}});
const fail=(error,status)=>send({error},status);
const spiceLevels=['','不辣','微辣','小辣','大辣'];
function cleanInstructions(value,quantity){
 if(!Array.isArray(value)||value.length>quantity)throw Error('cart');
 let total=0;
 return value.map(entry=>{
  if(!entry||Object.keys(entry).some(key=>!['quantity','note','spice'].includes(key))||
    !Number.isInteger(entry.quantity)||entry.quantity<1||typeof entry.note!=='string'||entry.note.length>200||
    !spiceLevels.includes(entry.spice)||!(entry.note.trim()||entry.spice))throw Error('cart');
  total+=entry.quantity;
  if(total>quantity)throw Error('cart');
  return {quantity:entry.quantity,note:entry.note.trim(),spice:entry.spice};
 });
}
async function price(data,req,env){
 if(typeof data?.idempotencyKey!=='string'||! /^[a-zA-Z0-9-]{20,100}$/.test(data.idempotencyKey)||
  Object.keys(data).some(k=>!['idempotencyKey','expectedAmount','items','fulfillment','couponCode','couponNoteItem','note'].includes(k))||!Number.isSafeInteger(data.expectedAmount)||
  data.note!==undefined&&(typeof data.note!=='string'||data.note.length>200))throw Error('cart');
 let fulfillment;
 if(data.fulfillment?.mode==='delivery'){
  const v=data.fulfillment;
  if(Object.keys(v).some(key=>!['mode','name','phone','address'].includes(key))||
    typeof v.name!=='string'||!v.name.trim()||v.name.length>35||
    typeof v.phone!=='string'||! /^(?:[0-9]{7,12}|[0-9]{4}-[0-9]{3}-[0-9]{3})$/.test(v.phone.trim())||
    typeof v.address!=='string'||!v.address.trim()||v.address.length>100)throw Error('cart');
  fulfillment={fulfillment:{mode:'delivery',name:v.name.trim(),phone:v.phone.trim(),address:v.address.trim()}};
 }else fulfillment=stageFulfillment(data);
 const couponProvided=Object.hasOwn(data,'couponCode');
 const noteProvided=Object.hasOwn(data,'couponNoteItem');
 const giftOnly=couponProvided&&!noteProvided&&Array.isArray(data.items)&&data.items.length===0;
 const instructions=new Map();
 const items=Array.isArray(data.items)&&data.items.length<=50?data.items.map(item=>{
  if(!item||!Object.hasOwn(item,'instructions'))return item;
  const {instructions:requested,...row}=item;
  const [priced]=priceStageCart([row]).items;
  instructions.set(stageItemKey(priced),cleanInstructions(requested,priced.quantity));
  return row;
 }):null;
 const result=giftOnly?{items:[],amount:0}:priceStageCart(items);
 for(const item of result.items){
  const line=instructions.get(stageItemKey(item));
  if(line?.length)item.instructions=line;
 }
 if(noteProvided&&!couponProvided)throw Error('coupon_unavailable');
 let coupon;
 if(couponProvided){
  const {token,member}=await activeRewardsSession(req,env);
  if(!token||typeof data.couponCode!=='string'||! /^[a-f0-9]{16}$/.test(data.couponCode))throw Error('coupon_unavailable');
  coupon={store:'jiaen-coffee',code:data.couponCode,member,expectedAmount:data.expectedAmount};
  if(noteProvided){
   const index=data.couponNoteItem;
   if(!Number.isInteger(index)||index<0||index>=data.items.length)throw Error('coupon_unavailable');
   const [target]=priceStageCart([items[index]]).items;
   coupon.noteItem=stageItemKey(target);
  }
 }else if(data.expectedAmount!==result.amount)throw Error('amount_mismatch');
 // Preserve prior cash hash serialization for safe replays during deployment.
 result.items.sort((a,b)=>(a.id+a.option).localeCompare(b.id+b.option));
 const note=data.note?.trim();
 return {...result,...fulfillment,...(coupon?{coupon}:{}),...(note?{note}:{})};
}
async function read(req,maxBytes){
 if(req.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json'||!req.body)throw Error('request');
 const reader=req.body.getReader(),decode=new TextDecoder('utf-8',{fatal:true});
 let size=0,body='';
 try{for(;;){
  const {done,value}=await reader.read();if(done)break;
   if((size+=value.length)>maxBytes){await reader.cancel();throw Error('request');}
  body+=decode.decode(value,{stream:true});
 }return JSON.parse(body+decode.decode());}finally{reader.releaseLock();}
}
export async function stageCash(req,env){
 const origin=stageOrigin(env);
 const url=new URL(req.url),p=url.pathname;
 if(![path,path+'/confirm',path+'/progress'].includes(p))return null;
 if(url.origin!==origin||env.CHAOXI_STAGE_APPROVED_ORIGIN!==origin||env.CHAOXI_STAGE_ENABLED!=='true'||
    typeof env.CHAOXI_STAGE_ATTEMPTS?.getByName!=='function')return fail('stage_unavailable',503);
 if(req.headers.get('sec-fetch-site')==='cross-site'||(req.headers.has('origin')&&req.headers.get('origin')!==origin))return fail('origin_denied',403);
 const cookie=session(req),actor=cookie?digest(cookie):null;
 const store=env.CHAOXI_STAGE_ATTEMPTS.getByName(cashStoreName);
 if(req.method==='GET'&&p===path){
  try{
   const orders=actor?await store.listStageCash(actor):[];
   const browserSession=cookie??randomBytes(24).toString('hex');
   const sessionMarker=digest('offline-queue-marker:'+browserSession);
   return send({stage:true,orders,sessionMarker},200,{'Set-Cookie':setSession(browserSession)});
  }catch{return fail('stage_unavailable',503);}
 }
 if(req.method!=='POST')return fail('method_not_allowed',405);
 if(req.headers.get('origin')!==origin)return fail('origin_denied',403);
 if(!actor)return fail('initialize_stage_session',409);
 let data,cart;
 try{data=await read(req,p===path?65536:8192);
  if(p===path)cart=await price(data,req,env);
  else {
   if(!data||typeof data.orderId!=='string'||!/^[a-f0-9]{32}$/.test(data.orderId))throw Error('request');
   if(p===path+'/confirm'&&Object.keys(data).length!==1)throw Error('request');
   if(p===path+'/progress'&&(Object.keys(data).length!==2||!Number.isInteger(data.expectedStep)||data.expectedStep<0||data.expectedStep>3))
    throw Error('request');
  }
 }catch(error){return fail(error?.message==='coupon_unavailable'?'coupon_unavailable':error?.message==='amount_mismatch'?'cash_amount_not_verified':error?.message==='invalid_dinein_table'?'invalid_dinein_table':'invalid_cash_order',422);}
 try{
  const result=await (p===path?store.createStageCash(actor,data.idempotencyKey,{...cart,
   requestDigest:digest(JSON.stringify(cart)),orderId:randomBytes(16).toString('hex')})
   :p===path+'/confirm'?store.confirmStageCash(actor,data.orderId):store.advanceStageCash(actor,data.orderId,data.expectedStep));
  if(result?.couponUnavailable)return fail('coupon_unavailable',409);
  if(result?.couponAmountMismatch)return fail('cash_amount_not_verified',422);
  if(result?.limited)return fail('cash_capacity',429);
  if(result?.notQueued)return fail('cash_not_queued',409);
  if(result?.conflict)return fail(p===path+'/progress'?'kitchen_step_changed':'idempotency_conflict',409);
  if(!result?.order)return fail('order_not_found',404);
  return send({stage:true,...result},p===path&&!result.replayed?201:200);
 }catch{return fail('stage_unavailable',503);}
}



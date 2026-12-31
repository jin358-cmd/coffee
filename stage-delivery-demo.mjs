import {createHash,randomBytes} from 'node:crypto';
import {stageOrigin} from './stage-origin.mjs';
import {cashStoreName} from './coffee-coupons.mjs';
import {authorizeStore} from './merchant-payments/index.mjs';
const base='/api/payments/cash/delivery-demo';
const hash=value=>createHash('sha256').update(value).digest('hex');
const session=request=>/(?:^|;\s*)__Host-chaoxi-cash=([a-f0-9]{48})(?=;|$)/.exec(request.headers.get('cookie')??'')?.[1];
const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const orderId=value=>typeof value==='string'&&/^[a-f0-9]{32}$/.test(value);
const token=request=>request.headers.get('Authorization')?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
const courierCookie='__Host-jiaen-courier';
const courierSessionToken=request=>request.headers.get('Cookie')?.match(/(?:^|;\s*)__Host-jiaen-courier=([a-f0-9]{64})(?=;|$)/)?.[1];
const sessionHeader=(value,maxAge)=>courierCookie+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+maxAge;
const publicTask=task=>({status:task.status,latitude:task.latitude,longitude:task.longitude,updatedAt:task.updatedAt,
 locationAt:task.locationAt,times:task.times,photoAvailable:!!task.photo});
async function readBody(request,max=130000){
 const reader=request.body?.getReader();if(!reader)return null;
 const chunks=[];let size=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>max){await reader.cancel();return null;}chunks.push(value);}
  const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
 }catch{return null;}finally{reader.releaseLock();}
}
export async function stageDeliveryDemo(request,env){
 const url=new URL(request.url);
 if(url.pathname!==base)return null;
 const origin=stageOrigin(env);
 if(url.origin!==origin||env.CHAOXI_STAGE_APPROVED_ORIGIN!==origin||env.CHAOXI_STAGE_ENABLED!=='true')return reply({error:'unavailable'},503);
 if(request.headers.get('sec-fetch-site')==='cross-site'||request.headers.has('origin')&&request.headers.get('origin')!==origin)return reply({error:'origin_denied'},403);
 const store=env.CHAOXI_STAGE_ATTEMPTS.getByName(cashStoreName),action=url.searchParams.get('action');
 const cookie=session(request),actor=cookie?hash(cookie):null;
 if(request.method==='POST'&&request.headers.get('origin')!==origin)return reply({error:'origin_denied'},403);
 if(['register','login'].includes(action)&&request.method==='POST'&&env.CHAOXI_STAGE_PAYMENT_ADMIN_LIMIT){
  const ip=request.headers.get('CF-Connecting-IP');
  if(ip){const {success}=await env.CHAOXI_STAGE_PAYMENT_ADMIN_LIMIT.limit({key:'courier-auth:'+ip});if(!success)return reply({error:'too_many_attempts'},429);}
 }
 if(action==='register'&&request.method==='POST'){
  const body=await readBody(request,4096),phone=String(body?.phone||''),name=String(body?.name||'').trim(),password=String(body?.password||'');
  if(!/^09\d{8}$/.test(phone)||name.length<2||name.length>50||password.length<12||password.length>128)return reply({error:'invalid_registration'},422);
  const account=await store.registerCourier(phone,name,password,env.CHAOXI_STAGE_MODE==='public_stage_fixture');
  return account.exists?reply({error:'account_exists'},409):account.limited?reply({error:'registration_full'},429):reply({stage:true,account},201);
 }
 if(action==='login'&&request.method==='POST'){
  const body=await readBody(request,4096),phone=String(body?.phone||''),password=String(body?.password||'');
  if(!/^09\d{8}$/.test(phone)||password.length<1||password.length>128)return reply({error:'invalid_login'},422);
  const result=await store.courierLogin(phone,password);
  if(!result)return reply({error:'invalid_login'},401);
  if(result.limited)return reply({error:'too_many_attempts'},429);
  const response=reply({stage:true,account:result.account});response.headers.append('Set-Cookie',sessionHeader(result.secret,30*24*60*60));return response;
 }
 if(action==='logout'&&request.method==='POST'){
  const secret=courierSessionToken(request);if(secret)await store.courierLogout(secret);
  const response=reply({stage:true});response.headers.append('Set-Cookie',sessionHeader('',0));return response;
 }
 const courierSecret=courierSessionToken(request);
 const courier=courierSecret?await store.courierSession(courierSecret):null;
 if(action==='me'&&request.method==='GET')return courier?reply({stage:true,account:courier}):reply({error:'session_required'},401);
 if(action==='dispatch-list'&&request.method==='GET'){
  const merchant=request.headers.has('X-Merchant-Store');
  if(merchant){const access=await authorizeStore(request,env);if(access!=='jiaen-coffee')return typeof access==='string'?reply({error:'access_denied'},403):access;}
  else if(!actor)return reply({error:'session_required'},401);
  return reply({stage:true,rows:await store.dispatchRows(merchant?null:actor)});
 }
 if(action==='pin'&&request.method==='POST'){
  const input=await readBody(request,2048);
  if(!input||!Number.isFinite(input.lat)||!Number.isFinite(input.lng)||Math.abs(input.lat)>90||Math.abs(input.lng)>180)return reply({error:'invalid_pin'},422);
  const point=[input.lat,input.lng];
  if(input.shop===true){const access=await authorizeStore(request,env);if(access!=='jiaen-coffee')return typeof access==='string'?reply({error:'access_denied'},403):access;await store.dispatchShop(point);}
  else if(!actor||!orderId(input.orderId)||!await store.dispatchPin(actor,input.orderId,point))return reply({error:'pin_locked'},409);
  return reply({stage:true});
 }
 if(action==='couriers'&&request.method==='GET'){
  const access=await authorizeStore(request,env);if(access!=='jiaen-coffee')return access;
  return reply({stage:true,couriers:(await store.listCourierAccounts()).filter(row=>row.status==='approved')});
 }
 if(action==='assign'&&request.method==='POST'){
  const access=await authorizeStore(request,env);if(access!=='jiaen-coffee')return access;
  const body=await readBody(request,4096);
  if(!orderId(body?.orderId)||!/^09\d{8}$/.test(body?.phone||''))return reply({error:'invalid_assignment'},422);
  const result=await store.assignCourier(body.orderId,body.phone);
  return !result?reply({error:'not_assignable'},404):result.conflict?reply({error:'already_assigned'},409):reply({stage:true,task:publicTask(result.task)});
 }
 if(action==='tasks'&&request.method==='GET'){
  if(!courier)return reply({error:'session_required'},401);
  const rows=await store.courierAssignedTasks(courier.phone);
  return reply({stage:true,tasks:rows.map(({task,...rest})=>({...rest,task:publicTask(task)}))});
 }
 if(action==='assigned-task'&&request.method==='GET'){
  if(!courier)return reply({error:'session_required'},401);
  const id=url.searchParams.get('orderId');if(!orderId(id))return reply({error:'invalid_order'},422);
  const result=(await store.courierAssignedTasks(courier.phone)).find(row=>row.order.orderId===id);
  return result?reply({stage:true,order:result.order,task:publicTask(result.task)}):reply({error:'task_not_found'},404);
 }
 if(action==='link')return reply({error:'use_merchant_dispatch'},403);
 if(action==='task'&&request.method==='GET'){
  const secret=token(request);if(!secret)return reply({error:'token_required'},401);
  const result=await store.deliveryDemoTask(hash(secret));
  return result?reply({stage:true,order:result.order,task:publicTask(result.task)}):reply({error:'task_not_found'},404);
 }
 if((action==='update'||action==='assigned-update')&&request.method==='POST'){
  const assigned=action==='assigned-update',secret=assigned?null:token(request);
  if(assigned&&!courier||!assigned&&!secret)return reply({error:'session_required'},401);
  const body=await readBody(request),update={};
  if(assigned&&!orderId(body?.orderId))return reply({error:'invalid_order'},422);
  if(body?.status!==undefined){if(!(assigned?['accepted','arrived','picked_up','delivering','delivered']:['assigned','picked_up','delivering','delivered']).includes(body.status))return reply({error:'invalid_status'},422);update.status=body.status;}
  if(body?.location!==undefined){const {latitude,longitude}=body.location||{};if(!Number.isFinite(latitude)||Math.abs(latitude)>90||!Number.isFinite(longitude)||Math.abs(longitude)>180)return reply({error:'invalid_location'},422);update.location={latitude,longitude};}
  if(body?.photo!==undefined){
   if(typeof body.photo!=='string'||body.photo.length>120000||!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(body.photo))return reply({error:'invalid_photo'},422);
   const bytes=Buffer.from(body.photo.slice(23),'base64');
   if(bytes.length>80000||bytes[0]!==0xff||bytes[1]!==0xd8||bytes.at(-2)!==0xff||bytes.at(-1)!==0xd9)return reply({error:'invalid_photo'},422);
   update.photo=body.photo;
  }
  if(!Object.keys(update).length)return reply({error:'empty_update'},422);
  const result=assigned?await store.updateAssignedCourier(courier.phone,body.orderId,update):await store.updateDeliveryDemo(hash(secret),update);
  return !result?reply({error:'task_not_found'},404):result.conflict?reply({error:'status_conflict'},409):reply({stage:true,task:publicTask(result)});
 }
 if(action==='status'&&request.method==='GET'){
  const id=url.searchParams.get('orderId');if(!orderId(id))return reply({error:'invalid_order'},422);
  const merchant=request.headers.get('X-Merchant-Store')==='jiaen-coffee';
  if(merchant){const access=await authorizeStore(request,env);if(access!=='jiaen-coffee')return access;}
  else if(!actor)return reply({error:'session_required'},401);
  const task=await store.deliveryDemoByOrder(merchant?null:actor,id);
  if(!task)return reply({error:'task_not_found'},404);
  if(url.searchParams.get('photo')==='1'){
   if(!merchant)return reply({error:'access_denied'},403);
   return reply({stage:true,photo:task.photo||null});
  }
  return reply({stage:true,task:{...publicTask(task),...(merchant?{courierPhone:task.courierPhone||null}:{})}});
 }
 return reply({error:'method_not_allowed'},405);
}

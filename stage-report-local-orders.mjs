import {stageOrigin} from './stage-origin.mjs';
import {cashStoreName} from './coffee-coupons.mjs';
import {authorizeStore} from './merchant-payments/index.mjs';

const path='/api/payments/report-local-orders';
const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const validOrder=(order,device)=>order&&typeof order==='object'&&!Array.isArray(order)&&
 typeof order.id==='string'&&new RegExp('^local-'+device+'-[0-9]{10,13}-[a-zA-Z0-9-]{1,30}$').test(order.id)&&
 Number.isSafeInteger(order.time)&&order.time>=Date.UTC(2020,0,1)&&order.time<Date.now()+86400000&&
 Number.isSafeInteger(order.totalCents)&&order.totalCents>=0&&order.totalCents<=1000000000&&
 ['pending','new','accepted','preparing','ready','out_for_delivery','done','canceled','refunded'].includes(order.status)&&
 ['dinein','pickup','delivery','unknown'].includes(order.mode)&&
 typeof order.method==='string'&&/^[a-z_]{1,32}$/.test(order.method)&&
 Array.isArray(order.lines)&&order.lines.length<=50&&order.lines.every(line=>line&&typeof line.name==='string'&&line.name.length<=100&&
  Number.isInteger(line.qty)&&line.qty>=1&&line.qty<=999&&Number.isSafeInteger(line.unitCents)&&line.unitCents>=0&&line.unitCents<=100000000)&&
 Array.isArray(order.refunds)&&order.refunds.length<=1&&order.refunds.every(row=>row?.state==='approved'&&Number.isSafeInteger(row.amountCents)&&row.amountCents>=0&&row.amountCents<=order.totalCents);

export async function stageReportLocalOrders(request,env){
 const url=new URL(request.url);if(url.pathname!==path)return null;
 const origin=stageOrigin(env);
 if(url.origin!==origin||env.CHAOXI_STAGE_APPROVED_ORIGIN!==origin||env.CHAOXI_STAGE_ENABLED!=='true')return reply({error:'unavailable'},503);
 if(!['GET','PUT'].includes(request.method))return reply({error:'method_not_allowed'},405);
 if(request.headers.get('Sec-Fetch-Site')==='cross-site'||request.method==='PUT'&&request.headers.get('Origin')!==origin)return reply({error:'origin_denied'},403);
 const access=await authorizeStore(request,env);if(access!=='jiaen-coffee')return access;
 const storage=env.CHAOXI_STAGE_ATTEMPTS?.getByName?.(cashStoreName);if(!storage)return reply({error:'unavailable'},503);
 if(request.method==='GET')return reply({stage:true,orders:await storage.readReportLocalOrders()});
 if(request.headers.get('Content-Type')?.split(';')[0]!=='application/json'||Number(request.headers.get('Content-Length'))>262144)return reply({error:'invalid_orders'},422);
 let body;try{const text=await request.text();if(new TextEncoder().encode(text).length>262144)throw Error();body=JSON.parse(text);}catch{return reply({error:'invalid_orders'},422);}
 if(!uuid.test(body?.device)||!Array.isArray(body?.orders)||body.orders.length>1000||
  !body.orders.every(order=>validOrder(order,body.device))||new Set(body.orders.map(order=>order.id)).size!==body.orders.length)return reply({error:'invalid_orders'},422);
 const orders=body.orders.map(order=>({id:order.id,time:order.time,totalCents:order.totalCents,status:order.status,mode:order.mode,method:order.method,
  lines:order.lines.map(({name,qty,unitCents})=>({name,qty,unitCents})),refunds:order.refunds.map(({state,amountCents})=>({state,amountCents})),simulation:true}));
 return reply({stage:true,count:await storage.writeReportLocalOrders(body.device,orders)});
}

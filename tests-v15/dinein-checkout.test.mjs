import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { stageCash } from '../stage-cash.mjs';
import { stageWalletSim } from '../stage-wallet-sim.mjs';
import { ChaoxiStageAttempts } from '../stage-attempts.mjs';
import { handleLinePayStageOrder } from '../merchant-payments/stage-orders.mjs';
import { stageMenuData } from '../stage-menu-data.mjs';

const origin='https://jiaen-coffee.test';
const [id,[, options]]=Object.entries(stageMenuData)[0];
const [option, expectedAmount]=Object.entries(options)[0];
const items=[{id,option,quantity:1}];
const fulfillment={mode:'dinein',table:'A03'};
const data={items, expectedAmount, idempotencyKey:'test-uuid-01234567890123456789',fulfillment};
function storage(){
 const db=new DatabaseSync(':memory:');
 return {sql:{exec(text,...args){
  if(!args.length&&/^CREATE TABLE/.test(text)){db.exec(text);return;}
  const q=db.prepare(text);
  if(/^SELECT|^PRAGMA/.test(text)){const rows=q.all(...args);return {toArray:()=>rows,one:()=>rows[0]};}
  q.run(...args);
 }},transactionSync(f){db.exec('BEGIN');try{const r=f();db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}}};
}
const post=(path,payload,cookie)=>new Request(origin+path,{method:'POST',headers:{origin,cookie,'content-type':'application/json'},body:JSON.stringify(payload)});

test('cash persists dine-in table through counter confirmation, rejects invalid table and preserves legacy pickup',async()=>{
 const disk=storage(),store=new ChaoxiStageAttempts({storage:disk},{});
 const env={COFFEE_STAGE_ORIGIN: origin, CHAOXI_STAGE_APPROVED_ORIGIN: origin,CHAOXI_STAGE_ENABLED:'true',CHAOXI_STAGE_ATTEMPTS:{getByName:()=>store}};
 const path='/api/payments/cash',cookie='__Host-chaoxi-cash='+ 'a'.repeat(48),run=(payload,p=path)=>stageCash(post(p,payload,cookie),env);
 assert.equal((await run({...data,fulfillment:{...fulfillment,table:'<script>'}})).status,422);
 const created=await run(data);assert.equal(created.status,201);
 const {order}=await created.json();assert.deepEqual(order.fulfillment,fulfillment);assert.equal(order.status,'counter_pending');
 assert.equal((await run({...data,fulfillment:{...fulfillment,table:'A04'}})).status,409);
 const next=await run({orderId:order.orderId},path+'/confirm');
 assert.equal(next.status,200);const result=(await next.json()).order;
 assert.equal(result.status,'kitchen_queued');assert.deepEqual(result.fulfillment,fulfillment);
 const reload=new ChaoxiStageAttempts({storage:disk},{});
 const get=new Request(origin+path,{headers:{cookie}});
 const read=await stageCash(get,{...env,CHAOXI_STAGE_ATTEMPTS:{getByName:()=>reload}});
 assert.deepEqual((await read.json()).orders[0].fulfillment,fulfillment);
 const {fulfillment:_unused,...pickup}=data;
 const old=await run({...pickup,idempotencyKey:pickup.idempotencyKey+'-pickup'});assert.equal(old.status,201);
 assert.equal((await old.json()).order.fulfillment,undefined);
});

test('wallet simulation keeps the same dine-in table after completion',async()=>{
 const store=new ChaoxiStageAttempts({storage:storage()},{});
 const env={COFFEE_STAGE_ORIGIN: origin, CHAOXI_STAGE_APPROVED_ORIGIN: origin,CHAOXI_STAGE_ENABLED:'true',CHAOXI_STAGE_ATTEMPTS:{getByName:()=>store}};
 const path='/api/payments/simulation',cookie='__Host-chaoxi-sim='+ 'b'.repeat(48);
 const start=await stageWalletSim(post(path,{...data,method:'apple_pay'},cookie),env);
 assert.equal(start.status,201);
 const {order}=await start.json();assert.deepEqual(order.fulfillment,fulfillment);
 const r=await stageWalletSim(post(path+'/complete',{attemptId:order.attemptId,outcome:'success'},cookie),env);
 const done=(await r.json()).order;assert.equal(done.status,'simulation_success');assert.deepEqual(done.fulfillment,fulfillment);
});

test('LINE Pay keeps dine-in in the local order without forwarding the table to the provider',async t=>{
 const disk=storage(), actor='c'.repeat(64),tx='1234567890123456789';
 let calls=0;
 t.mock.method(globalThis,'fetch',async (url,opts)=>{
  calls++;assert.match(url,/\/request$/);
  assert.equal(JSON.parse(opts.body).fulfillment,undefined);
  return Response.json({returnCode:'0000',info:{transactionId:tx,paymentUrl:{web:'https://sandbox-web-pay.line.me/test'}}});
 });
 const prov={stageEnabled:true,sandbox:{status:'verified'},credentials:{}};
 const handle=(input)=>handleLinePayStageOrder(disk,prov,()=>({channelId:'unused',channelSecret:'fixture'}),{action:'start',actor,...input},{COFFEE_STAGE_ORIGIN:origin});
 const first=await handle(data);assert.equal(first.status,201);
 assert.deepEqual((await first.json()).order.fulfillment,fulfillment);
 assert.equal((await handle({...data,fulfillment:{...fulfillment,table:'B1'}})).status,409);
 const repeat=await handle(data);
 assert.equal(repeat.status,200);assert.deepEqual((await repeat.json()).order.fulfillment,fulfillment);
 assert.equal(calls,1);
});

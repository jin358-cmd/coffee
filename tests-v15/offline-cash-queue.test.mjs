import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const moduleSource=readFileSync(new URL('../public/coffee-offline-queue.js',import.meta.url),'utf8');
const context={};vm.createContext(context);vm.runInContext(moduleSource,context);
const id='12345678-1234-4234-8234-123456789abc';
const marker='a'.repeat(64);
const payload={idempotencyKey:id,expectedAmount:100,items:[{id:'coffee',option:'hot',quantity:1}]};
function makeStorage(){const map=new Map();return {get length(){return map.size},key:i=>[...map.keys()][i],getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,String(v))};}
const record={id,payload,fingerprint:'coffee-cart',carrier:'',auto:true};
const verify=(res,p)=>res?.order?.amount===p.expectedAmount;
const serialize=x=>JSON.stringify(x);
test('connected-but-503: save locally, reopen, lost acknowledgment, replay same ID, exactly one cloud order',async()=>{
 const storage=makeStorage();let time=1000000,cloudAvailable=false,submits=0;
 const start=()=>context.CoffeeOfflineCashQueue.create({storage,now:()=>time});
 const server=new Map();
 const actions={initialize:async()=>{if(!cloudAvailable)throw Error('503');return {sessionMarker:marker};},submit:async p=>{
  submits++;if(!server.has(p.idempotencyKey))server.set(p.idempotencyKey,{orderId:'server-order-1',amount:p.expectedAmount});
  if(submits===1)throw Error('ack lost');
  return {order:server.get(p.idempotencyKey)};
 },verify};
 let q=start();q.enqueue(record);
 const offline=await q.run(id,actions);assert.equal(offline.state,'pending');assert.equal(submits,0);assert.equal(server.size,0);
 q=start();assert.equal(q.read(id).state,'pending');assert.equal(serialize(q.read(id).payload),serialize(payload));
 assert.equal(q.ready(),undefined);time+=30000;cloudAvailable=true;
 const uncertain=await q.run(id,actions);assert.equal(uncertain.state,'pending');assert.equal(uncertain.attempted,true);assert.equal(server.size,1);
 q=start();time+=60000;const receipt=await q.run(id,actions);
 assert.equal(receipt.state,'synced');assert.equal(receipt.order.orderId,'server-order-1');assert.equal(server.size,1);assert.equal(submits,2);
 assert.equal(q.ready(),undefined);assert.equal((await q.run(id,actions)).state,'synced');assert.equal(submits,2);
});
test('session changed or authorization denied: retain but do not replay',async()=>{
 const storage=makeStorage();
 const q=context.CoffeeOfflineCashQueue.create({storage});q.enqueue(record);
 const first={initialize:async()=>({sessionMarker:marker}),submit:async()=>{throw Error('ack lost');},verify};
 await q.run(id,first);
 let sent=0;const result=await q.run(id,{initialize:async()=>({sessionMarker:'b'.repeat(64)}),submit:async()=>{sent++;},verify});
 assert.equal(result.state,'review');assert.equal(result.reason,'session_changed');assert.equal(sent,0);
 assert.equal(q.read(id).payload.idempotencyKey,id);
});
test('no storage or mismatched order is never reported successful',async()=>{
 const storage=makeStorage();const q=context.CoffeeOfflineCashQueue.create({storage});
 q.enqueue(record);
 const failed=await q.run(id,{initialize:async()=>({sessionMarker:marker}),submit:async()=>({order:{amount:101}}),verify});
 assert.equal(failed.state,'review');assert.equal(failed.reason,'readback_mismatch');
 assert.throws(()=>context.CoffeeOfflineCashQueue.create({storage:{setItem(){throw Error('full')},getItem(){return null}}}).enqueue(record),/full/);
});
test('service worker falls back for a 503 navigation but never masks API or 401 failure',async()=>{
 const handlers={};let code=503;const cached=new Response('cached public shell');
 const ctx={self:{addEventListener:(name,handler)=>handlers[name]=handler},location:{origin:'https://test.example'},URL,Response,Request,
  fetch:async()=>new Response('cloud',{status:code}),caches:{open:async()=>({match:async()=>cached,put:async()=>{}})}};
 vm.runInNewContext(readFileSync(new URL('../public/sw.js',import.meta.url),'utf8'),ctx);
 const handle=(path,mode)=>{let promise;handlers.fetch({request:{method:'GET',url:'https://test.example'+path,mode},respondWith:p=>promise=p});return promise;};
 assert.equal(await (await handle('/','navigate')).text(),'cached public shell');
 assert.equal(handle('/api/payments/cash','cors'),undefined);
 code=401;assert.equal((await handle('/','navigate')).status,401);
 code=403;assert.equal((await handle('/','navigate')).status,403);
});

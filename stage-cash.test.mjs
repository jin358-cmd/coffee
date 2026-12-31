import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ChaoxiStageAttempts} from './stage-attempts.mjs';
import {DatabaseSync} from 'node:sqlite';
import {stageCash} from './stage-cash.mjs';
test('Stage cash creates pending, verifies exact ownership and confirms once',async()=>{
 const db=new DatabaseSync(':memory:');
 try{
 const sql={exec(query,...params){
  if(query.includes('CREATE TABLE')){db.exec(query);return;}
  const stmt=db.prepare(query);
  if(/^(SELECT|PRAGMA)/.test(query))return {toArray:()=>stmt.all(...params),one:()=>stmt.get(...params)};
  return stmt.run(...params);
 }};
 const store=new ChaoxiStageAttempts({storage:{sql,transactionSync(fn){db.exec('BEGIN');try{const r=fn();db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}}}},{});
 const origin='https://jiaen-coffee.test',p='/api/payments/cash';
 const env={CHAOXI_STAGE_ENABLED:'true',COFFEE_STAGE_ORIGIN: origin, CHAOXI_STAGE_APPROVED_ORIGIN: origin,
 CHAOXI_STAGE_ATTEMPTS:{getByName(name){assert.equal(name,'chaoxi-cash-test-v1');return store;}}};
 const r=(path,opts={},base=origin)=>stageCash(new Request(base+path,opts),env);
 const getCookie=async()=> (await r(p)).headers.get('set-cookie').split(';')[0];
 const cookie=await getCookie(),other=await getCookie();
 const post=(path,body,client=cookie,from=origin)=>r(path,{method:'POST',headers:{cookie:client,origin:from,'Content-Type':'application/json'},body:JSON.stringify(body)});
 const instructions=[{quantity:1,note:'另外裝杯',spice:''}];
 const data={expectedAmount:440,idempotencyKey:'12345678901234567890',note:'請分開裝',
  items:[{id:'flat-white',option:'熱',quantity:2,instructions},{id:'lemon-soda',option:'少冰',quantity:1}]};
 assert.equal((await post(p,data,'')).status,409);
 assert.equal((await post(p,data,cookie,'https://example.com')).status,403);
 assert.equal((await r(p,{},'https://chaoxi.pmos.space')).status,503);
 assert.equal((await post(p,{...data,items:[{...data.items[0],price:1}]})).status,422);
 assert.equal((await post(p,{...data,items:[{...data.items[0],instructions:[{...instructions[0],quantity:3}]},data.items[1]]})).status,422);
 assert.equal((await (await post(p,{...data,expectedAmount:439})).json()).error,'cash_amount_not_verified');
 assert.equal(db.prepare('SELECT COUNT(*) n FROM stage_cash_test_orders').get().n,0);
 const first=await post(p,data);
 assert.equal(first.status,201);
 const {order}=await first.json();
 assert.equal(order.status,'counter_pending');assert.equal(order.amount,440);assert.match(order.ticket,/^TEST-/);
 assert.equal(order.note,data.note);
 assert.deepEqual(order.items.find(item=>item.id==='flat-white').instructions,instructions);
 assert.equal((await(await post(p,data)).json()).replayed,true);
 assert.equal((await post(p,{...data,expectedAmount:300,items:[data.items[0]]})).status,409);
 assert.equal((await post(p+'/confirm',{orderId:order.orderId},other)).status,404);
 assert.deepEqual((await(await r(p,{headers:{cookie:other}})).json()).orders,[]);
 assert.equal(db.prepare("SELECT COUNT(*) n FROM stage_cash_test_orders WHERE status='kitchen_queued'").get().n,0);
 const [e1,e2]=await Promise.all([post(p+'/confirm',{orderId:order.orderId}),post(p+'/confirm',{orderId:order.orderId})]);
 const actual=await Promise.all([e1.json(),e2.json()]);
 assert.deepEqual(actual.map(r=>r.replayed).sort(),[false,true]);
 assert.deepEqual(actual[0].order,actual[1].order);
 assert.equal(actual[0].order.status,'kitchen_queued');
 assert.equal(actual[0].order.note,data.note);
 assert.equal(db.prepare("SELECT COUNT(*) n FROM stage_cash_test_orders WHERE status='kitchen_queued'").get().n,1);
 db.exec('UPDATE stage_cash_test_orders SET created_at=0');
 assert.deepEqual((await(await r(p,{headers:{cookie}})).json()).orders,[]);
 assert.equal((await post(p+'/confirm',{orderId:order.orderId})).status,404);
 }finally{db.close();}
});

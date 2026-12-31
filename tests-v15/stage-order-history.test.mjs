import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { stageCash } from '../stage-cash.mjs';
import { stageWalletSim, WALLET_SIM_METHODS } from '../stage-wallet-sim.mjs';
import { ChaoxiStageAttempts } from '../stage-attempts.mjs';

import { stageMenuData } from '../stage-menu-data.mjs';

const origin='https://jiaen-coffee.test';
const [id,[, options]]=Object.entries(stageMenuData)[0];
const [option, expectedAmount]=Object.entries(options)[0];
const items=[{id,option,quantity:1}];
const fulfillment={mode:'dinein',table:'A03'};
const data={items, expectedAmount, idempotencyKey:'test-uuid-01234567890123456789',fulfillment};
function storage(){
 const db=new DatabaseSync(':memory:');
 return {db,sql:{exec(text,...args){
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

test('cash kitchen progress is sequential, survives reload and cannot update another session', async t=>{
 const disk=storage();t.after(()=>disk.db.close());
 let store=new ChaoxiStageAttempts({storage:disk},{});
 const env={COFFEE_STAGE_ORIGIN: origin, CHAOXI_STAGE_APPROVED_ORIGIN: origin,CHAOXI_STAGE_ENABLED:'true',CHAOXI_STAGE_ATTEMPTS:{getByName:()=>store}};
 const path='/api/payments/cash',cookie='__Host-chaoxi-cash='+ 'a'.repeat(48);
 const run=(suffix,payload,session=cookie)=>stageCash(post(path+suffix,payload,session),env);
 const {order}=await (await run('',data)).json();
 const orderId=order.orderId;
 assert.equal((await run('/progress',{orderId,expectedStep:0})).status,409);
 const {order:queued}=await (await run('/confirm',{orderId})).json();
 assert.equal(queued.kitchenStep,0);
 assert.ok(queued.confirmedAt);
 assert.equal((await run('/progress',{orderId,expectedStep:2})).status,409);
 assert.equal((await run('/progress',{orderId,expectedStep:0},'__Host-chaoxi-cash='+ 'b'.repeat(48))).status,404);
 for(let step=0;step<4;step++){
  const {order:advanced}=await (await run('/progress',{orderId,expectedStep:step})).json();
  assert.equal(advanced.kitchenStep,step+1);
  const repeat=await (await run('/progress',{orderId,expectedStep:step})).json();
  assert.equal(repeat.replayed,true);
  assert.deepEqual(repeat.order,advanced);
 }
 store=new ChaoxiStageAttempts({storage:disk},{});
 const read=await stageCash(new Request(origin+path,{headers:{cookie}}),env);
 const {orders:[result]}=await read.json();
 assert.equal(result.kitchenStep,4);
 assert.equal(result.confirmedAt,queued.confirmedAt);
 assert.equal(store.listMerchantCashReceipts()[0].kitchenStep,4);
 assert.equal((await run('/progress',{orderId,expectedStep:4})).status,422);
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

test('legacy schema upgrades in-place, keeps closed historical methods, and lists 250 without replacing rows',async()=>{
 const disk=storage();
 disk.db.exec(`CREATE TABLE stage_wallet_test_orders (
 order_id TEXT PRIMARY KEY,attempt_id TEXT NOT NULL UNIQUE,actor TEXT NOT NULL,idem TEXT NOT NULL,
 request_digest TEXT NOT NULL,method TEXT NOT NULL CHECK(method IN ('apple_pay','wechat_pay')),
 amount INTEGER NOT NULL CHECK(amount>0),items TEXT NOT NULL,created_at INTEGER NOT NULL,completed_at INTEGER,
 status TEXT NOT NULL DEFAULT 'simulation_pending' CHECK(status IN ('simulation_pending','simulation_success','simulation_cancel','simulation_failure')),
 device TEXT NOT NULL,browser TEXT NOT NULL, UNIQUE(actor,idem), CHECK((status='simulation_pending')=(completed_at IS NULL)));
 `);
 const value='a'.repeat(48),cookie='__Host-chaoxi-sim='+value;
 const {createHash}=await import('node:crypto');
 const actor=createHash('sha256').update(value).digest('hex');
 const now=Date.now();
 disk.db.prepare('INSERT INTO stage_wallet_test_orders (order_id,attempt_id,actor,idem,request_digest,method,amount,items,created_at,device,browser) VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(
  'old','old-attempt',actor,'old-idem','test','wechat_pay',99,'[]',now-2*86400000,'desktop','chrome');
 const store=new ChaoxiStageAttempts({storage:disk},{});
 const env={COFFEE_STAGE_ORIGIN: origin, CHAOXI_STAGE_APPROVED_ORIGIN: origin,CHAOXI_STAGE_ENABLED:'true',CHAOXI_STAGE_ATTEMPTS:{getByName:()=>store}};
 const path='/api/payments/simulation';
 const run=(d,p=path)=>stageWalletSim(post(p,d,cookie),env);
 assert.deepEqual(WALLET_SIM_METHODS.slice(0,6),['apple_pay','wechat_pay','line_pay','taiwan_pay','jkopay','twqr']);
 for(const method of ['apple_pay','line_pay','twqr']){
  const info={...data,method,idempotencyKey:data.idempotencyKey+'-'+method.replaceAll('_','-')};
  const receipt=await run(info);assert.equal(receipt.status,201);
  const {order}=await receipt.json();assert.equal(order.method,method);assert.equal(order.providerSubmitted,false);
  const complete=await run({attemptId:order.attemptId,outcome:'success'},path+'/complete');
  assert.equal(complete.status,200);assert.equal((await complete.json()).order.status,'simulation_success');
  assert.equal((await run(info)).status,200);
 }
 for(const method of ['wechat_pay','taiwan_pay','jkopay']){
  const denied=await run({...data,method});
  assert.equal(denied.status,422);
  assert.equal((await denied.json()).error,'payment_method_closed');
 }
 assert.equal((await run({...data,method:'cash'})).status,422);
 const get=other=>stageWalletSim(new Request(origin+path,{headers:{cookie:other||cookie}}),env);
 const res=await get();
 assert.match(res.headers.get('set-cookie'),new RegExp('^'+cookie+';.*Max-Age=2592000$'));
 const old=(await res.json()).orders.at(-1);
 assert.equal(old.orderId,'old');
 assert.equal(old.method,'wechat_pay');
 assert.equal((await (await get('__Host-chaoxi-sim='+'b'.repeat(48))).json()).orders.length,0);
 const payload={amount:1,items:[],method:'line_pay',requestDigest:'bulk'};
 for(let i=0;i<246;i++)assert.equal(store.createStageWalletSim(actor,'bulk-'+i,{...payload,orderId:'bulk-'+i,attemptId:'at-'+i}).limited,undefined);
 assert.equal(store.createStageWalletSim(actor,'overflow',{...payload,orderId:'overflow',attemptId:'overflow'}).limited,true);
 assert.equal((await (await get()).json()).orders.length,250);
 disk.db.prepare('UPDATE stage_wallet_test_orders SET created_at=? WHERE order_id=?').run(now-31*86400000,'old');
 assert.equal((await (await get()).json()).orders.length,249);
 assert.equal(new ChaoxiStageAttempts({storage:disk},{}).listStageWalletSim(actor).length,249);
});

test('four approved simulations can be displayed; older browser preferences cannot reopen closed methods',async()=>{
 const {stageProviderAdmin}=await import('../stage-provider-admin.mjs');
 const disk=storage(),attempts=new ChaoxiStageAttempts({storage:disk},{});
 const env={COFFEE_STAGE_ORIGIN: origin, CHAOXI_STAGE_APPROVED_ORIGIN: origin,CHAOXI_STAGE_ENABLED:'true',CHAOXI_STAGE_ATTEMPTS:{getByName:()=>attempts}};
 const path='/api/payments/admin/simulation-visibility';
 const run=(method,cookie='',data,overrides={})=>stageProviderAdmin(new Request(origin+path,{method,headers:{origin,cookie,'content-type':'application/json',...overrides},...(data?{body:JSON.stringify(data)}:{})}),env);
 const first=await run('GET');
 assert.equal(first.status,200);
 const cookie=first.headers.get('set-cookie').split(';')[0];
 assert.match(cookie,/^__Host-chaoxi-sim-visibility=[a-f0-9]{48}$/);
 const baseline=(await first.json()).visibility;
 const ids=['cash',...WALLET_SIM_METHODS];
 const allowed=['cash','apple_pay','line_pay','twqr'];
 assert.deepEqual(baseline,Object.fromEntries(ids.map(id=>[id,allowed.includes(id)])));
 const {createHash}=await import('node:crypto');
 const actor=createHash('sha256').update(cookie.split('=')[1]).digest('hex');
 for(const id of ['wechat_pay','taiwan_pay','jkopay']){
  attempts.writeStageSimulationVisibility(actor,id,true);
  const denied=await run('PATCH',cookie,{id,visible:true});
  assert.equal(denied.status,422);
  assert.equal((await denied.json()).error,'payment_method_closed');
 }
 assert.deepEqual((await (await run('GET',cookie)).json()).visibility,baseline);
 for(const id of allowed){
  const changed=await run('PATCH',cookie,{id,visible:false});
  assert.equal(changed.status,200);assert.equal((await changed.json()).visibility[id],false);
 }
 assert.deepEqual((await (await run('GET',cookie)).json()).visibility,Object.fromEntries(ids.map(id=>[id,false])));
 assert.deepEqual((await (await run('GET')).json()).visibility,baseline);
 assert.equal((await run('PATCH',cookie,{id:'cash',visible:true},{origin:'https://somewhere.example'})).status,403);
 assert.equal((await run('PATCH',cookie,{id:'cash',visible:true},{'sec-fetch-site':'cross-site'})).status,403);
 assert.equal((await run('PATCH','',{id:'cash',visible:true})).status,409);
 assert.equal((await run('PATCH',cookie,{id:'cash',visible:'true'})).status,422);
 assert.equal((await run('PATCH',cookie,{id:'__proto__',visible:false})).status,422);
 assert.equal((await run('PATCH',cookie,{id:'cash',visible:false,typo:true})).status,422);
 assert.equal((await (await run('PATCH',cookie,{id:'cash',visible:true})).json()).visibility.cash,true);
 const caps=await stageProviderAdmin(new Request(origin+'/api/payments/capabilities',{headers:{cookie}}),env);
 assert.equal((await caps.json()).methods.apple_pay,false);
});

test('tested SinoPac methods opt in, keep isolated orders and merge with legacy simulation history',async()=>{
 const {stageProviderAdmin}=await import('../stage-provider-admin.mjs');
 const {stageMenuPreview}=await import('../stage-menu-preview.mjs');
 const stores=new Map();
 const env={
  COFFEE_STAGE_ORIGIN: origin, CHAOXI_STAGE_APPROVED_ORIGIN: origin,CHAOXI_STAGE_ENABLED:'true',CHAOXI_STAGE_MODE:'public_stage_fixture',
  MERCHANT_PAYMENT_ORIGIN:origin,
  MERCHANT_PAYMENT_STORE:{idFromName:id=>id,get:()=>({fetch:async req=>{
   assert.match(new URL(req.url).pathname,/\/sinopac-console\/checkout-results\/jiaen-coffee$/);
   return Response.json({google:{method:'google',status:'pending',queryStatus:'matched',returnCode:'S0000'}});
  }})},
  CHAOXI_STAGE_ATTEMPTS:{getByName:name=>{
   if(!stores.has(name))stores.set(name,new ChaoxiStageAttempts({storage:storage()},{}));
   return stores.get(name);
  }}
 };
 const preferences='/api/payments/admin/simulation-visibility';
 const response=await stageProviderAdmin(new Request(origin+preferences),env);
 const settingsCookie=response.headers.get('set-cookie').split(';')[0];
 const before=await response.json();
 assert.equal(before.visibility.sinopac_google,false);
 assert.equal(before.sinopacResults.sinopac_google.queryStatus,'matched');
 async function toggle(id, visible){
  return stageProviderAdmin(new Request(origin+preferences,{method:'PATCH',headers:{origin,cookie:settingsCookie,'content-type':'application/json'},
   body:JSON.stringify({id,visible})}),env);
 }
 assert.equal((await toggle('sinopac_samsung',true)).status,422);
 assert.equal((await (await toggle('sinopac_google',true)).json()).visibility.sinopac_google,true);
 assert.equal((await (await toggle('sinopac_google',false)).json()).visibility.sinopac_google,false);
 const quote=await stageMenuPreview(post('/api/payments/preview',{method:'sinopac_google',items:data.items},''),env);
 assert.equal(quote.status,200);
 assert.equal((await quote.json()).providerSubmitted,false);
 const path='/api/payments/simulation';
 const opened=await stageWalletSim(new Request(origin+path),env);
 const cookie=opened.headers.get('set-cookie').split(';')[0];
 const legacy=await stageWalletSim(post(path,{...data,method:'apple_pay'},cookie),env);
 assert.equal(legacy.status,201);
 const start=await stageWalletSim(post(path+'?method=sinopac_google',{...data,method:'sinopac_google'},cookie),env);
 assert.equal(start.status,201);
 const {order}=await start.json();
 const accepted={attemptId:order.attemptId,outcome:'success'};
 const complete=method=>stageWalletSim(post(path+'/complete?method='+method,accepted,cookie),env);
 assert.equal((await complete('sinopac_samsung')).status,404);
 assert.equal((await complete('sinopac_google')).status,200);
 const history=await stageWalletSim(new Request(origin+path+'?include=all',{headers:{cookie}}),env);
 assert.deepEqual((await history.json()).orders.map(row=>row.method).sort(),['apple_pay','sinopac_google']);
});

test('the authorized kitchen can update a cash order from a different customer session',async()=>{
 const {createHash}=await import('node:crypto');
 const {handlePaymentOnboarding,MerchantPaymentStore}=await import('../merchant-payments/index.mjs');
 const orders=new ChaoxiStageAttempts({storage:storage()},{});
 const access='merchant-fixture-auth-only-token';
 const env={COFFEE_STAGE_ORIGIN: origin, CHAOXI_STAGE_APPROVED_ORIGIN: origin,CHAOXI_STAGE_ENABLED:'true',MERCHANT_PAYMENT_ORIGIN:origin,
  MERCHANT_PAYMENT_ADMINS:JSON.stringify({'jiaen-coffee':createHash('sha256').update(access).digest('hex')}),
  CHAOXI_STAGE_ATTEMPTS:{getByName:()=>orders}};
 const payment=new MerchantPaymentStore({storage:storage()},env);
 env.MERCHANT_PAYMENT_STORE={idFromName:id=>id,get:()=>payment};
 const path='/api/payments/cash',cookie='__Host-chaoxi-cash='+'a'.repeat(48);
 const {order}=await (await stageCash(post(path,data,cookie),env)).json();
 const kitchen=(input,authorized=true)=>handlePaymentOnboarding(new Request(origin+'/api/payments/onboarding?view=kitchen',{
  method:input?'POST':'GET',headers:{origin,'content-type':'application/json','X-Merchant-Store':'jiaen-coffee',
   ...(authorized?{Authorization:'Bearer '+access}:{})},...(input?{body:JSON.stringify(input)}:{})
 }),env);
 assert.equal((await kitchen(null,false)).status,401);
 assert.equal((await kitchen({action:'confirm',orderId:order.orderId},false)).status,401);
 assert.equal((await (await kitchen()).json()).orders[0].orderId,order.orderId);
 assert.equal((await kitchen({action:'confirm',orderId:order.orderId})).status,200);
 assert.equal((await kitchen({action:'progress',orderId:order.orderId,expectedStep:0})).status,200);
 const get=client=>stageCash(new Request(origin+path,{headers:{cookie:client}}),env);
 const mine=(await (await get(cookie)).json()).orders[0];
 const manager=(await (await kitchen()).json()).orders[0];
 assert.equal(mine.kitchenStep,1);
 assert.deepEqual(mine,manager);
 assert.deepEqual((await (await get('__Host-chaoxi-cash='+'b'.repeat(48))).json()).orders,[]);
});

test('verified LINE Pay Sandbox orders enter the merchant kitchen and advance once per step',async()=>{
 const {createHash,randomUUID}=await import('node:crypto');
 const {handlePaymentOnboarding,MerchantPaymentStore}=await import('../merchant-payments/index.mjs');
 const disk=storage(),cash=new ChaoxiStageAttempts({storage:storage()},{});
 const access='merchant-fixture-auth-only-token';
 const env={COFFEE_STAGE_ORIGIN:origin,CHAOXI_STAGE_APPROVED_ORIGIN:origin,CHAOXI_STAGE_ENABLED:'true',
  MERCHANT_PAYMENT_ORIGIN:origin,MERCHANT_PAYMENT_ADMINS:JSON.stringify({'jiaen-coffee':createHash('sha256').update(access).digest('hex')}),
  CHAOXI_STAGE_ATTEMPTS:{getByName:()=>cash}};
 const payment=new MerchantPaymentStore({storage:disk},env);
 env.MERCHANT_PAYMENT_STORE={idFromName:id=>id,get:()=>payment};
 const paid={id:'CX-'+randomUUID(),transactionId:'2026123000241005881',amount:670,
  items:[{label:'測試餐點',option:'一份',quantity:1,unitTwd:670}],status:'verified',createdAt:Date.now(),verifiedAt:Date.now()};
 const pending={...paid,id:'CX-'+randomUUID(),status:'pending'};
 disk.db.exec(`CREATE TABLE line_pay_stage_orders (id TEXT PRIMARY KEY, actor TEXT NOT NULL, idem TEXT NOT NULL, created_at INTEGER NOT NULL, record TEXT NOT NULL, UNIQUE(actor, idem))`);
 for(const [index,order] of [paid,pending].entries())disk.db.prepare('INSERT INTO line_pay_stage_orders VALUES (?,?,?,?,?)').run(order.id,'a'.repeat(64),'idem-'+index,order.createdAt,JSON.stringify(order));
 const kitchen=(input,authorized=true)=>handlePaymentOnboarding(new Request(origin+'/api/payments/onboarding?view=kitchen',{
  method:input?'POST':'GET',headers:{origin,'content-type':'application/json','X-Merchant-Store':'jiaen-coffee',
   ...(authorized?{Authorization:'Bearer '+access}:{})},...(input?{body:JSON.stringify(input)}:{})}),env);
 assert.equal((await kitchen(null,false)).status,401);
 const orders=(await (await kitchen()).json()).orders;
 assert.equal(orders.length,1);
 assert.equal(orders[0].orderId,paid.id);
 assert.equal(orders[0].status,'kitchen_queued');
 assert.equal(orders[0].kitchenStep,0);
 assert.equal((await kitchen({action:'progress',orderId:pending.id,expectedStep:0})).status,409);
 assert.equal((await kitchen({action:'progress',orderId:paid.id,expectedStep:2})).status,409);
 const advanced=await kitchen({action:'progress',orderId:paid.id,expectedStep:0});
 assert.equal((await advanced.json()).order.kitchenStep,1);
 const replay=(await kitchen({action:'progress',orderId:paid.id,expectedStep:0}));
 assert.equal((await replay.json()).replayed,true);
 assert.equal((await (await kitchen()).json()).orders[0].kitchenStep,1);
 disk.db.close();
});

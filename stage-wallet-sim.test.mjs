import {test} from 'node:test';
import assert from 'node:assert/strict';
import './tests-v15/worker-unit-runtime.mjs';
import {DatabaseSync} from 'node:sqlite';
import {stageWalletSim} from './stage-wallet-sim.mjs';
test('terminal outcomes, exact menu quote, expiry and session isolation; no cash or payment operation',async()=>{
 const {ChaoxiStageAttempts}=await import('./stage-attempts.mjs');
 const db=new DatabaseSync(':memory:');
 try{
 const sql={exec(query,...params){
  if(query.includes('CREATE TABLE')){db.exec(query);return;}
  const stmt=db.prepare(query);
  if(/^(SELECT|PRAGMA)/.test(query))return {toArray:()=>stmt.all(...params),one:()=>stmt.get(...params)};
  return stmt.run(...params);
 }};
 const store=new ChaoxiStageAttempts({storage:{sql,transactionSync(fn){db.exec('BEGIN');try{const r=fn();db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}}}},{
  SINOPAC_STAGE_ONLINE_METHODS:'sinopac_google,sinopac_samsung'
 });
 const visibilityActor='1'.repeat(64);
 assert.deepEqual(store.writeStageSimulationVisibility(visibilityActor,'sinopac_google',false),{sinopac_google:false});
 assert.deepEqual(store.readStageSimulationVisibility(visibilityActor),{sinopac_google:false});
 assert.deepEqual(store.writeStageSimulationVisibility(visibilityActor,'sinopac_samsung',true),{sinopac_google:false});
 assert.deepEqual(store.writeStageSimulationVisibility(visibilityActor,'sinopac_google',true),{});
 const origin='https://jiaen-coffee.test',p='/api/payments/simulation';
 const env={CHAOXI_STAGE_ENABLED:'true',COFFEE_STAGE_ORIGIN: origin, CHAOXI_STAGE_APPROVED_ORIGIN: origin,
 CHAOXI_STAGE_ATTEMPTS:{getByName(name){assert.equal(name,'chaoxi-wallet-simulation-v1');return store;}}};
 const r=(path,opts={},host=origin)=>stageWalletSim(new Request(host+path,opts),env);
 const getCookie=async()=> (await r(p)).headers.get('set-cookie').split(';')[0];
 const cookie=await getCookie(),other=await getCookie();
 const post=(path,body,client=cookie,from=origin)=>r(path,{method:'POST',headers:{
  cookie:client,origin:from,'Content-Type':'application/json','User-Agent':'Linux Android Mobile Chrome/001 SecretNotStored'},body:JSON.stringify(body)});
 const data={method:'apple_pay',expectedAmount:300,idempotencyKey:'12345678901234567890',items:[{id:'flat-white',option:'熱',quantity:2}]};
 assert.equal((await post(p,data,'')).status,409);
 assert.equal((await post(p,data,cookie,'https://example.com')).status,403);
 assert.equal((await r(p,{},'https://chaoxi.pmos.space')).status,503);
 assert.equal((await post(p,{...data,method:'wechat_pay'})).status,422);
 assert.equal((await post(p,{...data,expectedAmount:1})).status,422);
 for(const [i,outcome] of ['success','cancel','failure'].entries()){
  const input={...data,method:i?'twqr':'apple_pay',idempotencyKey:data.idempotencyKey+i};
  const first=await post(p,input);
  assert.equal(first.status,201);
  const {order}=await first.json();
  assert.equal(order.amount,300);assert.equal(order.status,'simulation_pending');
  assert.equal(order.providerSubmitted,false);
  assert.equal(order.source,'wallet_sandbox_simulation');assert.equal(order.device,'mobile');
  assert.equal(order.confirmationDevice,'unavailable');
  assert.equal((await(await post(p,input)).json()).replayed,true);
  assert.equal((await post(p,{...input,method:i?'apple_pay':'twqr'})).status,409);
  const payload={attemptId:order.attemptId,outcome};
  assert.equal((await post(p+'/complete',payload,other)).status,404);
  const [f1,f2]=await Promise.all([post(p+'/complete',payload),post(p+'/complete',payload)]);
  const final=await Promise.all([f1.json(),f2.json()]);
  assert.deepEqual(final.map(x=>x.replayed).sort(),[false,true]);
  assert.deepEqual(final[0].order,final[1].order);
  assert.equal(final[0].order.status,'simulation_'+outcome);
  assert.equal(final[0].order.orderId,order.orderId);
  assert.equal((await post(p+'/complete',{...payload,outcome:outcome==='cancel'?'failure':'cancel'})).status,409);
 }
 const orders=(await(await r(p,{headers:{cookie}})).json()).orders;
 assert.equal(orders.length,3);assert.doesNotMatch(JSON.stringify(orders),/SecretNotStored/);
 assert.deepEqual((await(await r(p,{headers:{cookie:other}})).json()).orders,[]);
 for(const table of ['stage_cash_test_orders','attempts','events'])assert.equal(db.prepare('SELECT COUNT(*) n FROM '+table).get().n,0);
 db.exec('UPDATE stage_wallet_test_orders SET created_at=0');
 assert.deepEqual((await(await r(p,{headers:{cookie}})).json()).orders,[]);
 }finally{db.close();}
});

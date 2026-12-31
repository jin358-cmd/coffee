import test from 'node:test';
import assert from 'node:assert/strict';
import {stagePayments,action} from './stage-payments.mjs';
import {ecpayCheckMac} from './ecpay-checkmac.mjs';
const origin='https://jiaen-coffee.test';
test('Stage gate, request signing, exact merchant/amount, session isolation',async()=>{
 let record,received;
 const fake={
  create:(owner,k,params)=>(record={owner,...params,status:'awaiting_payment'}),
  readAttempt:(owner,id)=>record?.owner===owner&&record.id===id?record:null,
  notify:(event)=>{received=event;return record.trade===event.trade&&record.amount===event.amount?'stored':'invalid'}
 };
 const keys={hashKey:'fixture-only-key-1234',hashIv:'fixture-only-iv--1234'};
 const env={CHAOXI_STAGE_ENABLED:'true',COFFEE_STAGE_ORIGIN: origin, CHAOXI_STAGE_APPROVED_ORIGIN: origin,CHAOXI_STAGE_APPLE_ENABLED:'true',
 CHAOXI_ECPAY_STAGE_MERCHANT_ID:'1234567',CHAOXI_ECPAY_STAGE_HASH_KEY:keys.hashKey,CHAOXI_ECPAY_STAGE_HASH_IV:keys.hashIv,
 CHAOXI_STAGE_SESSION_KEY:'fixture-session-key-1234',CHAOXI_STAGE_ATTEMPTS:{getByName:()=>fake}};
 const r=(path,opts,changes={})=>stagePayments(new Request(origin+path,opts),{...env,...changes});
 const api='/api/payments/';
 const capabilities=await r(api+'capabilities');
 const cookie=capabilities.headers.get('set-cookie').split(';')[0];
 assert.deepEqual(await capabilities.json(),{stage:true,mode:"private_stage",methods:{apple_pay:true,wechat_pay:false,line_pay:false,taiwan_pay:false,jkopay:false}});
 const checkout=(method,changes={})=>r(api+'checkout',{method:'POST',headers:{origin,cookie,'content-type':'application/json'},
 body:JSON.stringify({method,idempotencyKey:'abc12345678901234567890',items:[{id:'flat-white',option:'熱',quantity:2},{id:'lemon-soda',option:'少冰',quantity:1}]})},changes);
 assert.equal((await checkout('wechat_pay')).status,422);
 assert.equal((await checkout('apple_pay',{CHAOXI_STAGE_ENABLED:'false'})).status,503);
 const apple=await (await checkout('apple_pay')).json();
 assert.equal(apple.action,action);assert.equal(apple.amount,440);
 assert.equal(apple.fields.ChoosePayment,'ApplePay');
 assert.equal(apple.fields.CheckMacValue,ecpayCheckMac(apple.fields,keys));
 assert.equal(apple.fields.ClientBackURL,origin+'/#stage-payment='+apple.attemptId);
 assert.equal((await r(api+apple.attemptId)).status,404);
 assert.equal((await r(api+apple.attemptId,{headers:{cookie}})).status,200);
 const callback=fields=>r(api+'callback/ecpay',{method:'POST',body:new URLSearchParams(fields)});
 const fields={MerchantID:'1234567',MerchantTradeNo:record.trade,TradeAmt:'440',TradeNo:'test123',RtnCode:'1',SimulatePaid:'1'};
 assert.equal((await callback(fields)).status,400);
 fields.CheckMacValue=ecpayCheckMac(fields,keys);
 assert.equal(await (await callback(fields)).text(),'1|OK');
 assert.equal(received.simulated,true);
 const wechat=await (await checkout('wechat_pay',{CHAOXI_STAGE_WECHAT_ENTITLED:'true'})).json();
 assert.equal(wechat.fields.ChoosePayment,'WeiXin');
});
test('public Stage fixture uses fixed merchant with anonymous limited cookie; provider slots fail closed',async()=>{
 let calls=0,scope,verifiedActor;
 const fake={verifyActorAttempt:(actor,id,method)=>{verifiedActor={actor,id,method};return null;},create:(actor,key,row)=>{
  calls++;assert.equal(row.mode,'public_stage_fixture');return {...row,status:'awaiting_payment'};
 }};
 const env={CHAOXI_STAGE_ENABLED:'true',COFFEE_STAGE_ORIGIN: origin, CHAOXI_STAGE_APPROVED_ORIGIN: origin,
 CHAOXI_STAGE_MODE:'public_stage_fixture',CHAOXI_STAGE_APPLE_ENABLED:'true',
 CHAOXI_ECPAY_STAGE_MERCHANT_ID:'9999999',CHAOXI_STAGE_ATTEMPTS:{getByName:name=>(scope=name,fake)}};
 const req=(path,opts,e=env)=>stagePayments(new Request(origin+'/api/payments/'+path,opts),e);
 const caps=await req('capabilities');
 const setCookie=caps.headers.get('set-cookie');
 assert.match(setCookie,/^__Host-chaoxi-fixture=[a-f0-9]{40}; Path=\/; Secure; HttpOnly; SameSite=Lax; Max-Age=3600$/);
 assert.deepEqual(await caps.json(),{stage:true,mode:'public_stage_fixture',methods:{apple_pay:true,wechat_pay:false,line_pay:false,taiwan_pay:false,jkopay:false}});
 const checkout=(method,cookie=setCookie.split(';')[0])=>req('checkout',{method:'POST',headers:{cookie,origin,'content-type':'application/json'},
 body:JSON.stringify({method,idempotencyKey:'abc12345678901234567890',items:[{id:'flat-white',option:'熱',quantity:1}]})});
 assert.equal((await checkout('apple_pay','')).status,409);
 for(const m of ['wechat_pay','line_pay','taiwan_pay','jkopay'])assert.equal((await checkout(m)).status,422);
 assert.equal(calls,0);
 const blockedEnv={...env,CHAOXI_HOSTED_CHECKOUT_DISABLED:'true',CHAOXI_STAGE_WECHAT_PROBE:'true'};
 const blockedCaps=await (await req('capabilities',undefined,blockedEnv)).json();
 assert.equal(blockedCaps.hostedStopped,true);assert.equal(blockedCaps.methods.apple_pay,false);assert.equal(blockedCaps.methods.wechat_pay,false);
 const blocked=await req('checkout',{method:'POST',headers:{origin},body:'{}'},blockedEnv);
 assert.equal(blocked.status,409);assert.equal((await blocked.json()).error,'hosted_checkout_stopped');
 assert.equal(calls,0);

 const apple=await (await checkout('apple_pay')).json();
 assert.equal(apple.mode,'public_stage_fixture');
 assert.equal(apple.fields.MerchantID,'3002607');
 assert.equal(apple.fields.TotalAmount,'150');
 const diagBody=JSON.stringify({method:'apple_pay',attemptId:apple.attemptId});
 const diag=await req('verify-connection',{method:'POST',headers:{origin,cookie:setCookie.split(';')[0],'content-type':'application/json'},body:diagBody});
 assert.equal(diag.status,200);
 assert.deepEqual(await diag.json(),{state:'unconnected'});
 assert.equal(verifiedActor.id,apple.attemptId);
 assert.equal(verifiedActor.method,'apple_pay');
 assert.match(scope,/public_stage_fixture/);
 assert.equal((await req('capabilities',undefined,{...env,CHAOXI_STAGE_MODE:'private_stage'})).status,503);
 assert.equal((await stagePayments(new Request('https://pmos.space/api/payments/capabilities'),{...env,CHAOXI_STAGE_APPROVED_ORIGIN:'https://pmos.space'})).status,503);
});

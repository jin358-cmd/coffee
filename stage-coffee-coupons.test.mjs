import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import test from 'node:test';
import {ChaoxiStageAttempts} from './stage-attempts.mjs';
import {handleCoffeeCoupons,offerInput} from './coffee-coupons.mjs';
import {stageCash} from './stage-cash.mjs';

test('store coupons can be claimed once; validated cash checkout applies discounts and gifts atomically',async()=>{
 const db=new DatabaseSync(':memory:');
 try{
  const sql={exec(query,...params){
   if(query.includes('CREATE TABLE')){db.exec(query);return;}
   const stmt=db.prepare(query);
   if(/^(SELECT|PRAGMA)/.test(query))return {toArray:()=>stmt.all(...params),one:()=>stmt.get(...params)};
   return stmt.run(...params);
  }};
  const store=new ChaoxiStageAttempts({storage:{sql,transactionSync(fn){
   db.exec('BEGIN');try{const result=fn();db.exec('COMMIT');return result;}catch(error){db.exec('ROLLBACK');throw error;}
  }}},{});
  const origin='https://jiaen-coffee.test', merchant='jiaen-coffee', cash='/api/payments/cash';
  const env={CHAOXI_STAGE_ENABLED:'true',COFFEE_STAGE_ORIGIN:origin,CHAOXI_STAGE_APPROVED_ORIGIN:origin,
   COFFEE_COUPON_TEST_EXPIRES:new Date(Date.now()+3600000*48).toISOString().slice(0,10),
   COFFEE_COUPON_STORES:[{id:merchant,name:'嘉恩咖啡'}],CHAOXI_STAGE_ATTEMPTS:{getByName:()=>store}};
  async function call(path,body,cookie=''){
   const url=new URL(path,origin);
   const request=new Request(url,{headers:{Cookie:cookie,...(body?{Origin:origin,'Content-Type':'application/json'}:{})},
    ...(body?{method:'POST',body:JSON.stringify(body)}:{})});
   const response=path.startsWith(cash)?await stageCash(request,env):await handleCoffeeCoupons(request,env,url);
   return {status:response.status,data:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]};
  }
  const coupon='/api/coffee-coupons';
  const {data:{offers}}=await call(coupon+'?store='+merchant);
  assert.equal(offers.length,2);
  assert.equal(store.renameCoupon(merchant,'test-dish','自訂兌換券'),true);
  assert.equal((await call(coupon+'?store='+merchant)).data.offers.find(offer=>offer.id==='test-dish').title,'自訂兌換券');
  assert.equal(store.renameCoupon(merchant,'missing-coupon','不存在'),false);
  assert.deepEqual((await call(coupon+'?store=other')).data.offers,[]);
  const discount={action:'claim',store:merchant,id:'test-discount'};
  const first=await call(coupon,discount);
  assert.equal(first.status,200);
  assert.equal((await call(coupon,discount,first.cookie)).data.code,first.data.code);
  const {data:afterClaim}=await call(coupon+'?store='+merchant,undefined,first.cookie);
  assert.equal(afterClaim.offers.find(offer=>offer.id===discount.id).claimStatus,'claimed');
  assert.ok(afterClaim.offers.every(offer=>!Object.hasOwn(offer,'code')));
  const gift=await call(coupon,{...discount,id:'test-dish'},first.cookie);
  assert.equal(gift.data.dish.id,'butter-croissant');
  const cashSession=await call(cash);
  const cookies=cashSession.cookie+'; '+first.cookie;
  const base={items:[{id:'flat-white',option:'熱',quantity:1}],expectedAmount:120,idempotencyKey:'12345678901234567890',
   fulfillment:{mode:'dinein',table:'03'},couponCode:first.data.code};
  assert.equal((await call(cash,base,cashSession.cookie)).status,422);
  assert.equal((await call(cash,{...base,expectedAmount:119},cookies)).status,422);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM stage_coupon_claims WHERE used_by IS NOT NULL').get().n,0);
  const attempts=await Promise.all([call(cash,base,cookies),call(cash,{...base,idempotencyKey:'22345678901234567890'},cookies)]);
  assert.deepEqual(attempts.map(result=>result.status).sort(),[201,409]);
  const winner=attempts[0].status===201?base:{...base,idempotencyKey:'22345678901234567890'};
  assert.equal((await call(cash,winner,cookies)).data.replayed,true);
  const giftOrder=await call(cash,{...base,expectedAmount:150,idempotencyKey:'32345678901234567890',couponCode:gift.data.code,
   couponNoteItem:0},cookies);
  assert.equal(giftOrder.status,201);
  assert.deepEqual(giftOrder.data.order.items.at(-1),{id:'butter-croissant',option:'一個',label:'奶油可頌',unitTwd:0,quantity:1,complimentary:true});
  assert.equal(giftOrder.data.order.amount,150);
  assert.equal(giftOrder.data.order.items[0].note,undefined);
  const wallet=(await call(coupon+'?view=wallet',undefined,cookies)).data.claims;
  assert.equal(wallet.length,2);
  assert.ok(wallet.every(claim=>claim.used));
  const {data:afterCheckout}=await call(coupon+'?store='+merchant,undefined,cookies);
  assert.ok(afterCheckout.offers.every(offer=>offer.claimStatus==='used'));
  const separate=await call(coupon,discount);
  const noteCookies=cashSession.cookie+'; '+separate.cookie;
  const noteRequest={...base,idempotencyKey:'42345678901234567890',couponCode:separate.data.code,
   expectedAmount:150,couponNoteItem:0};
  assert.equal((await call(cash,{...noteRequest,couponNoteItem:4},noteCookies)).status,422);
  assert.equal((await call(cash,{...noteRequest,expectedAmount:120},noteCookies)).status,422);
  const noted=await call(cash,noteRequest,noteCookies);
  assert.equal(noted.status,201);
  assert.equal(noted.data.order.amount,150);
  assert.match(noted.data.order.items[0].note,/折抵 NT\$30（請店員處理）/);
  assert.equal((await call(cash,{...noteRequest,idempotencyKey:'52345678901234567890'},noteCookies)).status,409);
  const onlyGift=await call(coupon,{...discount,id:'test-dish'});
  const giftOnlyCookies=cashSession.cookie+'; '+onlyGift.cookie;
  const giftOnly={...base,items:[],expectedAmount:0,idempotencyKey:'62345678901234567890',couponCode:onlyGift.data.code};
  const free=await call(cash,giftOnly,giftOnlyCookies);
  assert.equal(free.status,201);
  assert.equal(free.data.order.amount,0);
  assert.equal(free.data.order.status,'kitchen_queued');
  assert.equal(free.data.order.items.length,1);
  assert.equal(free.data.order.items[0].complimentary,true);
  assert.equal((await call(cash,giftOnly,giftOnlyCookies)).data.replayed,true);
  assert.equal((await call(cash,{...giftOnly,idempotencyKey:'72345678901234567890'},giftOnlyCookies)).status,409);

  const pickupClaim=await call(coupon,discount);
  const pickupCookies=cashSession.cookie+'; '+pickupClaim.cookie;
  const pickup={items:base.items,expectedAmount:120,idempotencyKey:'pickup-test-123456789012345',couponCode:pickupClaim.data.code};
  const pickupResult=await call(cash,pickup,pickupCookies);
  assert.equal(pickupResult.status,201);
  assert.equal(pickupResult.data.order.amount,120);
  assert.equal((await call(cash,{...pickup,idempotencyKey:'pickup-reuse-1234567890123'},pickupCookies)).status,409);

  const deliveryClaim=await call(coupon,discount);
  const deliveryCookies=cashSession.cookie+'; '+deliveryClaim.cookie;
  const delivery={...pickup,idempotencyKey:'delivery-test-1234567890123',couponCode:deliveryClaim.data.code,
   fulfillment:{mode:'delivery',name:'測試客人',phone:'0900000000',address:'測試地址 1 號'}};
  assert.equal((await call(cash,{...delivery,fulfillment:{...delivery.fulfillment,address:''}},deliveryCookies)).status,422);
  assert.equal((await call(cash,{...delivery,expectedAmount:119},deliveryCookies)).status,422);
  const delivered=await call(cash,delivery,deliveryCookies);
  assert.equal(delivered.status,201);
  assert.equal(delivered.data.order.amount,120);
  assert.deepEqual(delivered.data.order.fulfillment,delivery.fulfillment);
  assert.equal((await call(cash,{...delivery,idempotencyKey:'delivery-reuse-12345678901'},deliveryCookies)).status,409);

  const expiresOn=new Date(Date.now()+86400000*2).toISOString().slice(0,10);
  assert.equal(offerInput({kind:'dish_discount',title:'餐點折抵',details:'',expiresOn,amount:150,dishId:'flat-white',option:'熱'}),null);
  const target=offerInput({kind:'dish_discount',title:'馥列白折 NT$30',details:'指定餐點',expiresOn,
   amount:30,dishId:'flat-white',option:'熱'});
  assert.equal(target.kind,'dish_discount');
  store.publishCoupon(merchant,{id:'abcdef012345abcdef012345',...target});
  const targetClaim=await call(coupon,{action:'claim',store:merchant,id:'abcdef012345abcdef012345'});
  assert.equal(store.inspectCoupon(merchant,targetClaim.data.code).kind,'dish_discount');
  const targetCookies=cashSession.cookie+'; '+targetClaim.cookie;
  const targeted={...base,expectedAmount:120,idempotencyKey:'targeted-test-1234567890123',couponCode:targetClaim.data.code};
  assert.equal((await call(cash,{...targeted,items:[{id:'cappuccino',option:'熱',quantity:1}],expectedAmount:115},targetCookies)).status,409);
  const targetedResult=await call(cash,targeted,targetCookies);
  assert.equal(targetedResult.status,201);
  assert.equal(targetedResult.data.order.amount,120);
  assert.equal(targetedResult.data.order.coupon.discount,30);
  assert.equal(targetedResult.data.order.items.length,1);
  assert.equal(targetedResult.data.order.items[0].complimentary,undefined);
  assert.equal(store.inspectCoupon(merchant,targetClaim.data.code),null);
  assert.equal((await call(cash,{...targeted,idempotencyKey:'targeted-reuse-123456789012'},targetCookies)).status,409);

 }finally{db.close();}
});

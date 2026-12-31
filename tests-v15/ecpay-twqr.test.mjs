import test from 'node:test';
import assert from 'node:assert/strict';
import {ecpayCheckMac,ecpayVerify,handleEcpayTwqrOrder,ecpayCheckoutUrl} from '../merchant-payments/ecpay-twqr.mjs';
import {stageMenuData} from '../stage-menu-data.mjs';

const env={ECPAY_TWQR_STAGE_ENABLED:'true',COFFEE_STAGE_ORIGIN:'https://jiaen-coffee-sandbox.jin358.workers.dev'};
const config={hashKey:'pwFHCqoQZGmho4w6',hashIV:'EkRm7iFT261dpevs'};
test('TWQR form uses the official AIO SHA256 reference and only the sandbox host',()=>{
 const fields={ChoosePayment:'ALL',EncryptType:1,ItemName:'Apple iphone 15',MerchantID:'3002607',
  MerchantTradeDate:'2023/03/12 15:30:23',MerchantTradeNo:'ecpay20230312153023',PaymentType:'aio',
  ReturnURL:'https://www.ecpay.com.tw/receive.php',TotalAmount:30000,TradeDesc:'促銷方案'};
 assert.equal(ecpayCheckMac(fields,config),'6C51C9E6888DE861FD62FB1DD17029FC742634498FD813DC43D4243B5685B840');
 assert.equal(ecpayCheckoutUrl,'https://payment-stage.ecpay.com.tw/Cashier/AioCheckOut/V5');
});

test('TWQR cart order uses server prices and retains items for result lookup',async()=>{
 const rows=new Map(),storage={get:key=>rows.get(key),put:async(key,value)=>rows.set(key,value)};
 const [id,[label,options]]=Object.entries(stageMenuData)[0];
 const option=Object.keys(options)[0],amount=options[option];
 const actor='c'.repeat(64),items=[{id,option,quantity:1}];
 assert.equal((await handleEcpayTwqrOrder(storage,env,{action:'start',actor,items,expectedAmount:amount+1})).status,422);
 const created=await (await handleEcpayTwqrOrder(storage,env,{action:'start',actor,items,expectedAmount:amount})).json();
 assert.equal(created.fields.TotalAmount,amount);
 const status=await (await handleEcpayTwqrOrder(storage,env,{action:'status',actor,orderNo:created.orderNo})).json();
 assert.equal(status.cartOrder,true);
 assert.equal(status.items[0].label,label);
 assert.equal(status.items[0].quantity,1);
 const delivery={mode:'delivery',name:'測試客人',phone:'0900000000',address:'測試路 1 號'};
 const delivered=await (await handleEcpayTwqrOrder(storage,env,{action:'start',actor,items,expectedAmount:amount,fulfillment:delivery})).json();
 const deliveryStatus=await (await handleEcpayTwqrOrder(storage,env,{action:'status',actor,orderNo:delivered.orderNo})).json();
 assert.deepEqual(deliveryStatus.fulfillment,delivery);
 const withCarrier=await (await handleEcpayTwqrOrder(storage,env,{action:'start',actor,items,
  expectedAmount:amount,invoiceCarrier:'/ABC1234'})).json();
 const carrierStatus=await (await handleEcpayTwqrOrder(storage,env,{action:'status',actor,
  orderNo:withCarrier.orderNo})).json();
 assert.equal(carrierStatus.invoiceCarrier,'/ABC1234');
 assert.equal(carrierStatus.invoice.status,'not_issued_sandbox');
 assert.equal((await handleEcpayTwqrOrder(storage,env,{action:'start',actor,items,
  expectedAmount:amount,invoiceCarrier:'invalid'})).status,422);
});

test('TWQR test order requires a verified, matching notification before paid',async()=>{
 const rows=new Map(),storage={get:key=>rows.get(key),put:async(key,value)=>rows.set(key,value)};
 const actor='a'.repeat(64);
 const created=await (await handleEcpayTwqrOrder(storage,env,{action:'start',actor,amount:100})).json();
 assert.equal(created.status,'awaiting_provider');
 assert.equal(created.fields.ChoosePayment,'TWQR');
 assert.equal(created.fields.TotalAmount,100);
 assert.ok(ecpayVerify(created.fields,config));
 const callback={MerchantID:created.fields.MerchantID,MerchantTradeNo:created.orderNo,TradeAmt:'100',
  RtnCode:'1',RtnMsg:'Succeeded',TradeNo:'test-trade'};
 callback.CheckMacValue=ecpayCheckMac(callback,config);
 const forged={...callback,TradeAmt:'101'};
 assert.equal((await handleEcpayTwqrOrder(storage,env,{action:'notify',fields:forged})).status,422);
 const simulated={...callback,SimulatePaid:'1'};
 simulated.CheckMacValue=ecpayCheckMac(simulated,config);
 assert.equal((await (await handleEcpayTwqrOrder(storage,env,{action:'notify',fields:simulated})).json()).status,'simulated_notification');
 assert.equal((await (await handleEcpayTwqrOrder(storage,env,{action:'status',actor,orderNo:created.orderNo})).json()).status,'awaiting_provider');
 assert.equal((await (await handleEcpayTwqrOrder(storage,env,{action:'notify',fields:callback})).json()).status,'paid');
 const status=await (await handleEcpayTwqrOrder(storage,env,{action:'status',actor,orderNo:created.orderNo})).json();
 assert.equal(status.status,'paid');
 assert.equal(status.actor,undefined);
 assert.equal((await handleEcpayTwqrOrder(storage,env,{action:'status',actor:'b'.repeat(64),orderNo:created.orderNo})).status,404);
});

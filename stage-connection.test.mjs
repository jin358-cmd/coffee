import {test} from 'node:test';
import assert from 'node:assert/strict';
import {verifyStageConnection,queryStageURL} from './stage-connection.mjs';
import {ecpayCheckMac} from './ecpay-checkmac.mjs';
const config={merchant:'9999999',mode:'private_stage',keys:{hashKey:'faketest00000001',hashIv:'faketest00000002'}};
const row={merchant:config.merchant,trade:'CXtest01',mode:'private_stage',amount:90,method:'apple_pay'};
function send(overrides={},status=200){
 return async (url,req)=>{
   assert.equal(url,queryStageURL);
   assert.equal(req.method,'POST');
   assert.equal(req.redirect,'error');
   assert.equal(req.body.get('MerchantTradeNo'),'CXtest01');
   const fields={MerchantID:config.merchant,MerchantTradeNo:'CXtest01',TradeAmt:'90',TradeStatus:'0',PaymentType:'ApplePay',...overrides};
   fields.CheckMacValue=ecpayCheckMac(fields,config.keys);
   return new Response(new URLSearchParams(fields),{status});
 };
}
test('only direct matching provider readback yields green, never a paid state',async()=>{
 assert.deepEqual(await verifyStageConnection(row,config,send()),{state:'connected'});
 assert.deepEqual(await verifyStageConnection(row,config,send({TradeStatus:'1'})),{state:'connected'});
 assert.deepEqual(await verifyStageConnection(row,config,send({TradeAmt:'99'})),{state:'failed'});
 assert.deepEqual(await verifyStageConnection(row,config,send({PaymentType:'WeiXin'})),{state:'unconnected'});
 assert.deepEqual(await verifyStageConnection(row,config,send({},503)),{state:'failed'});
 assert.deepEqual(await verifyStageConnection({...row,mode:'public_stage_fixture'},config,send()),{state:'unconnected'});
});

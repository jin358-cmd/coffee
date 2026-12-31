import test from 'node:test';
import assert from 'node:assert/strict';
import {stageReportLocalOrders} from './stage-report-local-orders.mjs';

const origin='https://jiaen-coffee-sandbox.jin358.workers.dev';
const path=origin+'/api/payments/report-local-orders';
const device='11111111-2222-4333-8444-555555555555';
const auth={'X-Merchant-Store':'jiaen-coffee',Cookie:'__Host-coffee-merchant-jiaen-coffee='+'a'.repeat(64)};
const order={id:'local-'+device+'-1767139200000-001',time:1767139200000,totalCents:15000,status:'new',mode:'pickup',method:'cash',
 lines:[{name:'咖啡',qty:1,unitCents:15000}],refunds:[],phone:'must never persist'};
const base={COFFEE_STAGE_ORIGIN:origin,CHAOXI_STAGE_APPROVED_ORIGIN:origin,CHAOXI_STAGE_ENABLED:'true'};
test('local report sync is merchant only and rejects cross-site writes',async()=>{
 assert.equal((await stageReportLocalOrders(new Request(path),base)).status,401);
 assert.equal((await stageReportLocalOrders(new Request(path,{method:'PUT',headers:{Origin:'https://example.org'}}),base)).status,403);
});
test('local report orders sync across devices without personal data',async()=>{
 let saved=[];const store={readReportLocalOrders:async()=>saved,writeReportLocalOrders:async(_device,orders)=>{saved=orders;return saved.length;}};
 const env={...base,MERCHANT_PAYMENT_STORE:{idFromName:id=>id,get:()=>({fetch:async()=>new Response(null,{status:204})})},CHAOXI_STAGE_ATTEMPTS:{getByName:()=>store}};
 const put=await stageReportLocalOrders(new Request(path,{method:'PUT',headers:{...auth,Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({device,orders:[order]})}),env);
 assert.equal(put.status,200);
 const get=await stageReportLocalOrders(new Request(path,{headers:auth}),env);
 const data=await get.json();assert.equal(data.orders[0].totalCents,15000);assert.equal(data.orders[0].phone,undefined);
 const invalid=await stageReportLocalOrders(new Request(path,{method:'PUT',headers:{...auth,Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({device,orders:[{...order,totalCents:-1}]})}),env);
 assert.equal(invalid.status,422);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {stageDashboardLayout} from './stage-dashboard-layout.mjs';

const origin='https://jiaen-coffee-sandbox.jin358.workers.dev';
const env={COFFEE_STAGE_ORIGIN:origin,CHAOXI_STAGE_APPROVED_ORIGIN:origin,CHAOXI_STAGE_ENABLED:'true'};
test('dashboard order endpoint requires merchant access and same-origin writes',async()=>{
 const path=origin+'/api/payments/dashboard-layout';
 assert.equal((await stageDashboardLayout(new Request(path),env)).status,401);
 assert.equal((await stageDashboardLayout(new Request(path,{method:'PUT',headers:{Origin:'https://example.org'}}),env)).status,403);
});
test('merchant can save and read one shared dashboard order',async()=>{
 let snapshot=null;
 const store={readDashboardLayout:async()=>snapshot,writeDashboardLayout:async layout=>snapshot={layout,updatedAt:1}};
 const authorized={...env,MERCHANT_PAYMENT_STORE:{idFromName:id=>id,get:()=>({fetch:async()=>new Response(null,{status:204})})},CHAOXI_STAGE_ATTEMPTS:{getByName:()=>store}};
 const path=origin+'/api/payments/dashboard-layout';
 const headers={'X-Merchant-Store':'jiaen-coffee',Cookie:'__Host-coffee-merchant-jiaen-coffee='+'a'.repeat(64)};
 const layout=[{id:'cash',size:'M',deviceSizes:{phone:'S',tablet:'M',desktop:'L'},hidden:false}];
 const put=await stageDashboardLayout(new Request(path,{method:'PUT',headers:{...headers,Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({layout,orderVersion:3})}),authorized);
 assert.equal(put.status,200);
 const get=await stageDashboardLayout(new Request(path,{headers}),authorized);
 assert.equal((await get.json()).snapshot.layout[0].deviceSizes.desktop,'L');
});
test('dashboard refresh setting accepts only approved intervals for the signed-in merchant',async()=>{
 let snapshot={refreshSeconds:20,defaultPeriod:'days3',tabletColumns:3,tabletRows:0,updatedAt:0};
 const store={readDashboardSettings:async()=>snapshot,writeDashboardSettings:async patch=>snapshot={...snapshot,...patch,updatedAt:snapshot.updatedAt+1}};
 const authorized={...env,MERCHANT_PAYMENT_STORE:{idFromName:id=>id,get:()=>({fetch:async()=>new Response(null,{status:204})})},CHAOXI_STAGE_ATTEMPTS:{getByName:()=>store}};
 const path=origin+'/api/payments/dashboard-settings';
 const headers={'X-Merchant-Store':'jiaen-coffee',Cookie:'__Host-coffee-merchant-jiaen-coffee='+'a'.repeat(64)};
 assert.equal((await stageDashboardLayout(new Request(path),env)).status,401);
 const update=async refreshSeconds=>stageDashboardLayout(new Request(path,{method:'PUT',headers:{...headers,Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({refreshSeconds})}),authorized);
 assert.equal((await update(5)).status,200);
 assert.equal((await (await stageDashboardLayout(new Request(path,{headers}),authorized)).json()).snapshot.refreshSeconds,5);
 assert.equal((await update(1)).status,422);
 assert.equal(snapshot.refreshSeconds,5);
 const periodUpdate=period=>stageDashboardLayout(new Request(path,{method:'PUT',headers:{...headers,Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({defaultPeriod:period})}),authorized);
 assert.equal((await periodUpdate('week')).status,200);
 assert.equal(snapshot.defaultPeriod,'week');
 assert.equal(snapshot.refreshSeconds,5);
 assert.equal((await periodUpdate('bad')).status,422);
 const gridUpdate=grid=>stageDashboardLayout(new Request(path,{method:'PUT',headers:{...headers,Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(grid)}),authorized);
 assert.equal((await gridUpdate({tabletColumns:4,tabletRows:3})).status,200);
 assert.equal(snapshot.tabletColumns,4);
 assert.equal(snapshot.tabletRows,3);
 assert.equal((await gridUpdate({tabletColumns:0})).status,422);
 assert.equal((await gridUpdate({tabletRows:11})).status,422);
});

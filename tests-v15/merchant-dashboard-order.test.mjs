import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';

test('dashboard uses one shared card order and separates delivery amount',()=>{
 const dom=new JSDOM('<main></main>',{url:'https://example.test/',runScripts:'outside-only'});
 const {window}=dom;window.COFFEE_STAGE=true;
 window.eval(readFileSync(new URL('../public/merchant-dashboard.js',import.meta.url),'utf8'));
 const api=window.ChaoxiStageDashboard;
 const reference=['cash','testSales','revenue','pendingPayment','wallet','delivery','deliveryAmount','pickup','pickupAmount','kitchen','refunds','testSold','lowStock','inventoryItems','waste'];
 assert.equal(api.normalizeLayout(null).slice(0,reference.length).map(card=>card.id).join(','),reference.join(','));
 const layout=api.normalizeLayout([{id:'delivery',size:'S',deviceSizes:{phone:'S',tablet:'M',desktop:'L'},hidden:false},{id:'cash',size:'M',deviceSizes:{phone:'S',tablet:'M',desktop:'M'},hidden:false}]);
 assert.equal(layout[0].id,'delivery');
 assert.equal(layout[1].id,'deliveryAmount');
 assert.equal(layout[2].id,'cash');
 const pickupLayout=api.normalizeLayout([{id:'pickup',size:'S',hidden:false}]);
 assert.equal(pickupLayout[1].id,'pickupAmount');
 assert.equal(layout[0].deviceSizes.phone,'M');
 assert.equal(layout[0].deviceSizes.tablet,'M');
 assert.equal(layout[0].deviceSizes.desktop,'M');
 const oldCards=api.normalizeLayout([{id:'revenue',size:'M',deviceSizes:{phone:'M',tablet:'M',desktop:'M'},hidden:true},{id:'sold',size:'S',deviceSizes:{phone:'S',tablet:'S',desktop:'S'},hidden:false}]);
 assert.equal(oldCards.filter(card=>['revenue','sold'].includes(card.id)).length,1);
 assert.equal(oldCards[0].id,'revenue');
 assert.equal(oldCards[0].hidden,false);
 assert.equal(api.normalizeLayout([{id:'sold',size:'S',hidden:false}])[0].id,'revenue');
 const pending={id:'custom-aaaaaaaa',source:'pendingPayment',name:'電子支付待付款',size:'S',deviceSizes:{phone:'S',tablet:'S',desktop:'S'},hidden:false};
 const existing={id:'pendingPayment',size:'S',deviceSizes:{phone:'S',tablet:'S',desktop:'S'},hidden:false};
 const merged=api.normalizeLayout([pending,existing]);
 assert.equal(merged.filter(card=>(card.source||card.id)==='pendingPayment').length,1);
 assert.equal(merged.find(card=>(card.source||card.id)==='pendingPayment').id,pending.id);
 const now=Date.parse('2026-12-30T05:00:00Z');
 const receipt={orderId:'test-order',amount:200,createdAt:'2026-12-30T04:00:00Z',source:'cash_test',status:'counter_pending',fulfillmentMode:'delivery',items:[{quantity:1}]};
 const metrics=api.deriveOrderMetrics([receipt],now,'today');
 assert.equal(metrics.delivery,1);
 assert.equal(metrics.deliveryAmount,200);
 assert.equal(metrics.pickupAmount,0);
 assert.equal(metrics.latestAt.delivery,Date.parse(receipt.createdAt));
 const older={...receipt,orderId:'older',createdAt:'2026-12-29T03:00:00Z',amount:100,fulfillmentMode:'pickup'};
 const newer={...receipt,orderId:'newer',createdAt:'2026-12-30T04:30:00Z',amount:150};
 const week=api.deriveOrderMetrics([newer,older,receipt],now,'week');
 assert.equal(week.pickupAmount,100);
 assert.equal(week.latestAt.delivery,Date.parse(newer.createdAt));
 assert.equal(week.latestAt.pickup,Date.parse(older.createdAt));
 assert.equal(api.deriveOrderMetrics([older],now,'today').latestAt.pickup,undefined);
 dom.window.close();
});

test('combined order card shows both count and amount for the selected period',async()=>{
 const dom=new JSDOM('<main id="dashboard"></main>',{url:'https://example.test/',runScripts:'outside-only',pretendToBeVisual:true});
 const {window}=dom;window.COFFEE_STAGE=true;window.CoffeeMerchantSession={authenticated:()=>true};
 window.eval(readFileSync(new URL('../public/merchant-dashboard.js',import.meta.url),'utf8'));
 const now=Date.parse('2026-12-30T05:00:00Z');
 const receipt={orderId:'order-1',amount:320,createdAt:'2026-12-30T04:00:00Z',source:'cash_test',status:'counter_pending',fulfillmentMode:'pickup',items:[{quantity:2}]};
 const fetchFn=async(path,options={})=>({ok:true,status:200,json:async()=>path.includes('dashboard-layout')?
  {snapshot:options.method==='PUT'?{layout:JSON.parse(options.body).layout,updatedAt:1}:null}:
  path.includes('view=receipts')?{receipts:[receipt]}:{stage:true,orders:[]}});
 try{
  const root=window.document.querySelector('#dashboard');
  window.ChaoxiStageDashboard.bind(root,{fetchFn,now:()=>now,storage:{getItem:()=>null,setItem:()=>{}},store:'jiaen-coffee'});
  await new Promise(resolve=>setTimeout(resolve,50));
  const card=root.querySelector('[data-card="revenue"]');
  assert.equal(card.querySelector('h3').textContent,'下單總覽');
  assert.match(card.textContent,/1 筆/);
  assert.match(card.textContent,/下單總金額 NT\$320/);
  const pickupAmount=root.querySelector('[data-card="pickupAmount"]');
  assert.equal(pickupAmount.querySelector('h3').textContent,'自取下單金額合計');
  assert.match(pickupAmount.textContent,/NT\$320/);
  assert.equal(root.querySelector('[data-card="sold"]'),null);
 }finally{dom.window.close();}
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';

test('order management includes paged cloud receipts and synced local records',async()=>{
 const dom=new JSDOM('<main></main>',{url:'https://example.test/',runScripts:'outside-only'});
 const w=dom.window;w.COFFEE_STAGE=true;w.AbortSignal=AbortSignal;
 w.CoffeeMerchantSession={authenticated:()=>true,invalidate:()=>{}};
 const createdAt='2026-12-30T03:04:05.000Z';
 const cloud=Array.from({length:43},(_,i)=>({source:'cash_test',method:'cash',orderId:String(i+1).padStart(32,'0'),ticket:'C'+i,
  amount:100,items:[],status:'counter_pending',createdAt,fulfillmentMode:'pickup'}));
 const local=Array.from({length:6},(_,i)=>({id:'local-'+i,time:Date.parse(createdAt)+i,totalCents:10000,status:'new',mode:'pickup',method:'cash',lines:[]}));
 w.merchantAdmin={syncLocalReportOrders:async()=>local};
 w.fetch=async url=>Response.json({stage:true,receipts:String(url).includes('before=')?[]:cloud,next:String(url).includes('before=')?null:'cursor'});
 w.eval(readFileSync(new URL('../public/orders.js',import.meta.url),'utf8'));
 const orders=w.RestoOrders.create({state:{orders:[],cart:[],mode:'pickup'},menu:[],save:()=>{},render:()=>{},openSheet:()=>{},closeSheet:()=>{},focusMenu:()=>{},toast:()=>{},icons:()=>'',money:value=>'NT$'+value,esc:String});
 w.orders=orders;const main=w.document.querySelector('main');main.innerHTML=orders.stageHistoryContent(true,{initialStatus:'all'});
 await orders.loadStageOrderHistory(true);
 assert.equal(main.querySelectorAll('.ord-stage-history-row').length,49);
 assert.match(main.textContent,/全部訂單 49 筆 · 目前顯示 49 筆/);
 main.querySelector('[data-history-status]').value='counter_pending';await orders.loadStageOrderHistory(true);
 assert.equal(main.querySelectorAll('.ord-stage-history-row').length,43);
 assert.match(main.textContent,/全部訂單 49 筆 · 目前顯示 43 筆/);
 dom.window.close();
});

test('counter and kitchen refresh show progress and success after a real read',async()=>{
 const dom=new JSDOM('<main></main>',{url:'https://example.test/',runScripts:'outside-only'});
 const w=dom.window;w.COFFEE_STAGE=true;w.AbortSignal=AbortSignal;
 w.CoffeeMerchantSession={authenticated:()=>true,invalidate:()=>{}};
 let reads=0;
 w.fetch=async()=>{reads++;return new Response(JSON.stringify({stage:true,orders:[]}),{headers:{'Content-Type':'application/json'}});};
 w.eval(readFileSync(new URL('../public/orders.js',import.meta.url),'utf8'));
 const orders=w.RestoOrders.create({state:{orders:[],cart:[],mode:'pickup'},menu:[],save:()=>{},render:()=>{},openSheet:()=>{},closeSheet:()=>{},focusMenu:()=>{},toast:()=>{},icons:()=>'',money:value=>'NT$'+value,esc:String});
 w.orders=orders;
 const main=w.document.querySelector('main');
 main.innerHTML=orders.stageCashContent({counterOnly:true})+orders.stageCashContent({queueOnly:true,filter:'production'});
 assert.match(main.innerHTML,/orders\.loadStageCash\(true\)/);
 const reloading=orders.loadStageCash(true);
 assert.equal(main.querySelector('[data-cash-refresh-status]').textContent,'重讀中…');
 await reloading;
 assert.equal(reads,1);
 assert.equal([...main.querySelectorAll('[data-cash-refresh-status]')].every(note=>note.textContent==='已重讀訂單'),true);
 assert.equal([...main.querySelectorAll('.ord-cash-refresh')].every(button=>!button.disabled),true);
 w.fetch=async()=>Response.json({stage:true,orders:[
  {orderId:'11111111111111111111111111111111',ticket:'C001',amount:100,items:[],status:'counter_pending',createdAt:'2026-12-30T03:04:05.000Z',fulfillment:{mode:'delivery',name:'客人',phone:'0900000000',address:'測試地址'}},
  {orderId:'22222222222222222222222222222222',ticket:'C002',amount:120,items:[],status:'counter_pending',createdAt:'2026-12-30T03:04:05.000Z',fulfillment:{mode:'dinein',table:'A1'}},
  {orderId:'CX-11111111-1111-1111-1111-111111111111',ticket:'L001',method:'line_pay',amount:150,items:[],status:'kitchen_queued',kitchenStep:0,createdAt:'2026-12-30T03:04:05.000Z',fulfillment:{mode:'pickup'}}
 ]});
 await orders.loadStageCash();
 const confirm=main.querySelector('[data-stage-cash-list="counter"] button');
 assert.equal(main.querySelectorAll('[data-stage-cash-list=counter] .ord-kitchen-row').length,2);
 assert.match(main.querySelector('[data-stage-cash-list=counter]').textContent,/現金/);
 assert.doesNotMatch(main.querySelector('[data-stage-cash-list=counter]').textContent,/電子支付 Sandbox/);
 assert.equal(main.querySelector('[data-stage-cash-list=counter] .ord-kitchen-row').dataset.fulfillment,'delivery');
 assert.equal(main.querySelectorAll('[data-stage-cash-list=counter] .ord-kitchen-row')[1].dataset.fulfillment,'dinein');
 assert.deepEqual([...main.querySelectorAll('.ord-kitchen-mode')].map(node=>node.textContent),['外送','內用','自取']);
 assert.match(main.querySelector('[data-stage-cash-list=queue]').textContent,/LINE Pay Sandbox/);
 assert.match(confirm.textContent,/確認收現/);
 assert.doesNotMatch(confirm.textContent+confirm.getAttribute('aria-label'),/測試/);
 w.fetch=async()=>{throw Error('offline');};
 await orders.loadStageCash(true);
 assert.equal([...main.querySelectorAll('[data-cash-refresh-status]')].every(note=>note.textContent==='重讀失敗，請再試一次'),true);
 main.remove();dom.window.close();
});

test('confirmed cash orders enter kitchen in payment confirmation order',async()=>{
 const dom=new JSDOM('<main></main>',{url:'https://example.test/',runScripts:'outside-only'});
 const w=dom.window;w.COFFEE_STAGE=true;w.AbortSignal=AbortSignal;
 w.CoffeeMerchantSession={authenticated:()=>true,invalidate:()=>{}};
 const createdAt='2026-12-30T03:00:00.000Z';
 const order=(id,ticket,status,confirmedAt)=>({orderId:id,ticket,amount:100,items:[],status,createdAt,
  ...(confirmedAt?{confirmedAt}:{}),fulfillment:{mode:'pickup'}});
 const ordersData=[
  order('11111111111111111111111111111111','C001','kitchen_queued','2026-12-30T03:10:00.000Z'),
  order('22222222222222222222222222222222','C002','counter_pending'),
  order('33333333333333333333333333333333','C003','kitchen_queued','2026-12-30T03:05:00.000Z')
 ];
 w.fetch=async(_url,options={})=>{
  if(options.method==='POST'){
   const {orderId}=JSON.parse(options.body);
   const found=ordersData.find(item=>item.orderId===orderId);
   found.status='kitchen_queued';found.confirmedAt='2026-12-30T03:12:00.000Z';
   return Response.json({stage:true,order:found});
  }
  return Response.json({stage:true,orders:ordersData});
 };
 w.eval(readFileSync(new URL('../public/orders.js',import.meta.url),'utf8'));
 const orders=w.RestoOrders.create({state:{orders:[],cart:[],mode:'pickup'},menu:[],save:()=>{},render:()=>{},openSheet:()=>{},closeSheet:()=>{},focusMenu:()=>{},toast:()=>{},icons:()=>'',money:value=>'NT$'+value,esc:String});
 w.orders=orders;
 const main=w.document.querySelector('main');main.innerHTML=orders.stageCashContent();
 await orders.loadStageCash();
 const queue=()=>[...main.querySelectorAll('[data-stage-cash-list=queue] .ord-kitchen-row b')].map(node=>node.textContent.slice(0,4));
 assert.deepEqual(queue(),['C003','C001']);
 await orders.confirmStageCash('22222222222222222222222222222222');
 assert.deepEqual(queue(),['C003','C001','C002']);
 main.remove();dom.window.close();
});

test('merchant delivery order history has its own filter',()=>{
 const dom=new JSDOM('<main></main>',{url:'https://example.test/',runScripts:'outside-only'});
 const w=dom.window;w.COFFEE_STAGE=true;
 w.eval(readFileSync(new URL('../public/orders.js',import.meta.url),'utf8'));
 const orders=w.RestoOrders.create({state:{orders:[],cart:[],mode:'pickup'},menu:[],save:()=>{},render:()=>{},openSheet:()=>{},closeSheet:()=>{},focusMenu:()=>{},toast:()=>{},icons:()=>'',money:value=>'NT$'+value,esc:String});
 const html=orders.stageHistoryContent(true,{deliveryOnly:true});
 assert.match(html,/外送訂單/);
 assert.match(html,/data-history-delivery/);
 dom.window.close();
});

test('merchant pickup page reads shared receipts and shows only pickup orders',async()=>{
 const dom=new JSDOM('<main></main>',{url:'https://example.test/',runScripts:'outside-only'});
 const w=dom.window;w.COFFEE_STAGE=true;w.AbortSignal=AbortSignal;
 w.CoffeeMerchantSession={authenticated:()=>true,invalidate:()=>{}};
 const createdAt='2026-12-30T03:04:05.000Z';
 w.fetch=async()=>Response.json({stage:true,receipts:[
  {source:'cash_test',method:'cash',orderId:'11111111111111111111111111111111',ticket:'P001',amount:100,status:'counter_pending',items:[],createdAt,fulfillmentMode:'pickup'},
  {source:'cash_test',method:'cash',orderId:'22222222222222222222222222222222',ticket:'D001',amount:120,status:'counter_pending',items:[],createdAt,fulfillmentMode:'delivery'}
 ]});
 w.eval(readFileSync(new URL('../public/orders.js',import.meta.url),'utf8'));
 const orders=w.RestoOrders.create({state:{orders:[],cart:[],mode:'pickup'},menu:[],save:()=>{},render:()=>{},openSheet:()=>{},closeSheet:()=>{},focusMenu:()=>{},toast:()=>{},icons:()=>'',money:value=>'NT$'+value,esc:String});
 w.orders=orders;
 const main=w.document.querySelector('main');main.innerHTML=orders.stageHistoryContent(true,{pickupOnly:true});
 assert.match(main.textContent,/自取訂單/);
 assert.ok(main.querySelector('[data-history-pickup]'));
 assert.equal(main.querySelector('[data-history-mode]'),null);
 await orders.loadStageOrderHistory(true);
 const rows=main.querySelectorAll('.ord-stage-history-row');
 assert.equal(rows.length,1);
 assert.equal(rows[0].dataset.fulfillment,'pickup');
 dom.window.close();
});

test('merchant order history filters payment and fulfillment without changing the receipt source',async()=>{
 const dom=new JSDOM('<main></main>',{url:'https://example.test/',runScripts:'outside-only'});
 const w=dom.window;w.COFFEE_STAGE=true;w.AbortSignal=AbortSignal;
 w.CoffeeMerchantSession={authenticated:()=>true,invalidate:()=>{}};
 const createdAt='2026-12-30T03:04:05.000Z';
 const receipts=[
  {source:'cash_test',method:'cash',orderId:'11111111111111111111111111111111',ticket:'C001',amount:100,status:'counter_pending',items:[],createdAt,fulfillmentMode:'dinein',table:'01'},
  {source:'cash_test',method:'cash',orderId:'22222222222222222222222222222222',ticket:'C002',amount:120,status:'kitchen_queued',kitchenStep:2,items:[],createdAt,fulfillmentMode:'pickup',transactionAt:createdAt},
  {source:'line_pay_sandbox',method:'line_pay',orderId:'CX-11111111-1111-1111-1111-111111111111',amount:150,status:'verified',items:[],createdAt,fulfillmentMode:'delivery',transactionAt:createdAt},
  {source:'simulation',method:'apple_pay',orderId:'apple-order-123',attemptId:'apple-attempt-123',amount:180,status:'simulation_success',items:[],createdAt,fulfillmentMode:'pickup'}
 ];
 w.fetch=async()=>Response.json({stage:true,receipts});
 w.eval(readFileSync(new URL('../public/orders.js',import.meta.url),'utf8'));
 const orders=w.RestoOrders.create({state:{orders:[],cart:[],mode:'pickup'},menu:[],save:()=>{},render:()=>{},openSheet:()=>{},closeSheet:()=>{},focusMenu:()=>{},toast:()=>{},icons:()=>'',money:value=>'NT$'+value,esc:String});
 w.orders=orders;
 const main=w.document.querySelector('main');main.innerHTML=orders.stageHistoryContent(true);
 const rows=()=>[...main.querySelectorAll('.ord-stage-history-row')];
 await orders.loadStageOrderHistory(true);
 assert.equal(main.querySelector('[data-history-payment]').value,'all');
 assert.equal(main.querySelector('[data-history-mode]').value,'all');
 assert.equal(main.querySelector('[data-history-status]').value,'all');
 assert.equal(main.querySelector('[data-history-progress]').value,'all');
 assert.equal(main.querySelector('[data-history-status] option[value="order_failed"]'),null);
 assert.equal(rows().length,4);
 main.querySelector('[data-history-status]').value='counter_pending';await orders.loadStageOrderHistory(true);
 assert.equal(rows().length,1);
 assert.match(rows()[0].textContent,/櫃台待收款/);
 main.querySelector('[data-history-status]').value='all';await orders.loadStageOrderHistory(true);
 assert.equal(rows().length,4);
 assert.equal(rows().find(row=>row.textContent.includes('LINE Pay')).dataset.fulfillment,'delivery');
 assert.deepEqual(rows().map(row=>row.open),[true,false,false,false]);
 rows()[1].open=true;
 await orders.loadStageOrderHistory(true,{background:true});
 assert.deepEqual(rows().map(row=>row.open),[true,true,false,false]);
 rows()[0].open=false;
 rows()[0].dispatchEvent(new w.Event('toggle'));
 assert.equal(rows()[0].open,true);
 assert.match(rows()[0].querySelector('summary').textContent,/訂單 #.* · .*NT\$.*時間/);
 main.querySelector('[data-history-payment]').value='cash';await orders.loadStageOrderHistory(true);
 assert.equal(rows().length,2);
 assert.deepEqual(rows().map(row=>row.open),[true,false]);
 main.querySelector('[data-history-mode]').value='dinein';await orders.loadStageOrderHistory(true);
 assert.equal(rows().length,1);
 assert.equal(rows()[0].open,true);
 assert.match(rows()[0].querySelector('summary').textContent,/內用 · 現金/);
 main.querySelector('[data-history-payment]').value='line_pay';main.querySelector('[data-history-mode]').value='delivery';await orders.loadStageOrderHistory(true);
 assert.equal(rows().length,1);
 assert.equal(rows()[0].open,true);
 assert.match(rows()[0].querySelector('summary').textContent,/外送 · LINE Pay/);
 assert.match(rows()[0].querySelector('summary').textContent,/接單時間.*2026/);
 main.querySelector('[data-history-payment]').value='electronic';main.querySelector('[data-history-mode]').value='pickup';await orders.loadStageOrderHistory(true);
 assert.equal(rows().length,1);
 assert.match(rows()[0].querySelector('summary').textContent,/自取 · Apple Pay/);
 main.querySelector('[data-history-payment]').value='all';main.querySelector('[data-history-mode]').value='all';
 main.querySelector('[data-history-progress]').value='preparing';await orders.loadStageOrderHistory(true);
 assert.equal(rows().length,1);
 assert.match(rows()[0].textContent,/製餐中/);
 main.querySelector('[data-history-progress]').value='ready';await orders.loadStageOrderHistory(true);
 assert.equal(rows().length,0);
 assert.match(main.textContent,/目前沒有符合狀態篩選的訂單/);
 main.innerHTML=orders.stageHistoryContent(true,{initialMode:'delivery',initialStatus:'all'});
 await orders.loadStageOrderHistory(true);
 assert.equal(main.querySelector('[data-history-mode]').value,'delivery');
 assert.equal(main.querySelector('[data-history-status]').value,'all');
 assert.equal(main.querySelector('[data-history-progress]').value,'all');
 assert.equal(rows().length,1);
 assert.match(rows()[0].querySelector('summary').textContent,/外送 · LINE Pay/);
 dom.window.close();
});

test('merchant order history includes refunds, payment exceptions and canceled orders',async()=>{
 const dom=new JSDOM('<main></main>',{url:'https://example.test/',runScripts:'outside-only'});
 const w=dom.window;w.COFFEE_STAGE=true;w.AbortSignal=AbortSignal;
 w.CoffeeMerchantSession={authenticated:()=>true,invalidate:()=>{}};
 const createdAt='2026-12-30T03:04:05.000Z';
 const lineId=n=>'CX-'+n.repeat(8)+'-'+n.repeat(4)+'-'+n.repeat(4)+'-'+n.repeat(4)+'-'+n.repeat(12);
 const receipts=[
  {source:'line_pay_sandbox',method:'line_pay',orderId:lineId('1'),amount:150,status:'refunded',refundAmount:150,refundedAt:createdAt,items:[],createdAt,fulfillmentMode:'pickup'},
  {source:'line_pay_sandbox',method:'line_pay',orderId:lineId('2'),amount:160,status:'refund_review',items:[],createdAt,fulfillmentMode:'delivery'},
  {source:'line_pay_sandbox',method:'line_pay',orderId:lineId('3'),amount:170,status:'failed',items:[],createdAt,fulfillmentMode:'pickup'},
  {source:'sinopac_sandbox',method:'twqr',orderId:'SP-11111111-1111-1111-1111-111111111111',amount:190,status:'request_failed',items:[],createdAt,fulfillmentMode:'pickup'},
  {source:'line_pay_sandbox',method:'line_pay',orderId:lineId('4'),amount:180,status:'canceled',items:[],createdAt,fulfillmentMode:'delivery'}
 ];
 w.fetch=async()=>Response.json({stage:true,receipts});
 w.eval(readFileSync(new URL('../public/orders.js',import.meta.url),'utf8'));
 const orders=w.RestoOrders.create({state:{orders:[],cart:[],mode:'pickup'},menu:[],save:()=>{},render:()=>{},openSheet:()=>{},closeSheet:()=>{},focusMenu:()=>{},toast:()=>{},icons:()=>'',money:value=>'NT$'+value,esc:String});
 w.orders=orders;
 const main=w.document.querySelector('main');main.innerHTML=orders.stageHistoryContent(true,{initialStatus:'refunds'});
 const rows=()=>[...main.querySelectorAll('.ord-stage-history-row')];
 await orders.loadStageOrderHistory(true);
 assert.equal(rows().length,2);
 assert.match(main.textContent,/退款金額.*NT\$150/);
 assert.match(main.textContent,/退款待人工核對/);
 main.querySelector('[data-history-status]').value='payment_issues';await orders.loadStageOrderHistory(true);
 assert.equal(rows().length,2);
 assert.ok(rows().some(row=>/付款失敗/.test(row.textContent)));
 assert.ok(rows().some(row=>/訂單建立失敗/.test(row.textContent)));
 main.querySelector('[data-history-status]').value='canceled';await orders.loadStageOrderHistory(true);
 assert.equal(rows().length,1);
 assert.match(rows()[0].textContent,/已取消或逾時/);
 dom.window.close();
});

test('electronic payment pending includes LINE Pay without a duplicate option',async()=>{
 const dom=new JSDOM('<main></main>',{url:'https://example.test/',runScripts:'outside-only'});
 const w=dom.window;w.COFFEE_STAGE=true;w.AbortSignal=AbortSignal;
 w.CoffeeMerchantSession={authenticated:()=>true,invalidate:()=>{}};
 const createdAt='2026-12-30T03:04:05.000Z';
 const receipts=[
  {source:'line_pay_sandbox',method:'line_pay',orderId:'CX-11111111-1111-1111-1111-111111111111',amount:150,status:'pending',items:[],createdAt},
  {source:'sinopac_sandbox',method:'twqr',orderId:'SP-11111111-1111-1111-1111-111111111111',amount:180,status:'authorized',items:[],createdAt},
  {source:'line_pay_sandbox',method:'line_pay',orderId:'CX-22222222-2222-2222-2222-222222222222',amount:160,status:'verified',items:[],createdAt},
 ];
 w.fetch=async()=>Response.json({stage:true,receipts});
 w.eval(readFileSync(new URL('../public/orders.js',import.meta.url),'utf8'));
 const orders=w.RestoOrders.create({state:{orders:[],cart:[],mode:'pickup'},menu:[],save:()=>{},render:()=>{},openSheet:()=>{},closeSheet:()=>{},focusMenu:()=>{},toast:()=>{},icons:()=>'',money:value=>'NT$'+value,esc:String});
 w.orders=orders;
 const main=w.document.querySelector('main');main.innerHTML=orders.stageHistoryContent(true);
 const select=main.querySelector('[data-history-status]');
 assert.equal(select.querySelector('[value="line_pay_pending"]'),null);
 assert.equal(select.querySelector('[value="canceled"]').textContent,'已取消／逾期');
 select.value='payment_pending';
 await orders.loadStageOrderHistory(true);
 const rows=[...main.querySelectorAll('.ord-stage-history-row')];
 assert.equal(rows.length,2);
 assert.ok(rows.some(row=>row.textContent.includes('LINE Pay')));
 assert.ok(rows.some(row=>row.textContent.includes('永豐 TWQR')));
 dom.window.close();
});

import test from 'node:test';
import assert from 'node:assert/strict';
import '../public/merchant-dashboard.js';
import {stageReceiptPeriod} from './receipt-summary.mjs';

test('dashboard waste follows the selected Taipei period',()=>{
 const {deriveWasteMetrics}=globalThis.ChaoxiStageDashboard;
 const now=Date.parse('2026-11-22T12:00:00Z');
 const rows=[{occurredAt:'2026-11-22',amount:120},{occurredAt:'2026-11-21',amount:80},{occurredAt:'2026-11-19',amount:50}];
 assert.deepEqual(deriveWasteMetrics(rows,now,'today'),{count:1,amount:120});
 assert.deepEqual(deriveWasteMetrics(rows,now,'days3'),{count:2,amount:200});
 assert.deepEqual(deriveWasteMetrics(rows,now,'week'),{count:3,amount:250});
});

test('dashboard totals placed sandbox orders for selected Taipei periods', () => {
  const {deriveOrderMetrics}=globalThis.ChaoxiStageDashboard;
  const now=Date.parse('2026-11-22T12:00:00Z');
  const row=(id,createdAt,status,amount,fulfillmentMode='pickup',source='cash_test',method='cash')=>({
    orderId:id,createdAt,status,amount,fulfillmentMode,source,method,items:[{quantity:1}]
  });
  const orders=[
    row('a','2026-11-22T00:00:00.000Z','counter_pending',150),
    row('b','2026-11-21T08:00:00.000Z','kitchen_queued',180,'delivery'),
    row('c','2026-11-19T08:00:00.000Z','verified',200,'pickup','line_pay_sandbox','line_pay'),
    row('d','2026-11-22T01:00:00.000Z','canceled',300),
    row('e','2026-11-22T02:00:00.000Z','simulation_success',120,'dinein','simulation','apple_pay')
  ];
  const today=deriveOrderMetrics(orders,now,'today');
  assert.equal(today.revenue,270);assert.equal(today.sold,2);assert.equal(today.pickup,1);
  assert.equal(today.cash,1);assert.equal(today.cashAmount,150);
  assert.equal(today.dineIn,1);assert.equal(today.averageOrder,135);assert.equal(today.placedItems,2);
  const days3=deriveOrderMetrics(orders,now,'days3');
  assert.equal(days3.revenue,450);assert.equal(days3.delivery,1);assert.equal(days3.deliveryAmount,180);
  assert.equal(deriveOrderMetrics(orders,now,'week').revenue,650);
  assert.equal(stageReceiptPeriod('days3',now).start,stageReceiptPeriod('today',now).start-2*86400000);
  assert.equal(stageReceiptPeriod('week',now).start,stageReceiptPeriod('today',now).start-6*86400000);
  assert.equal(stageReceiptPeriod('month',now).start,stageReceiptPeriod('today',now).start-29*86400000);
});

test('dashboard shows only confirmed LINE Pay Sandbox refunds for the refund date',()=>{
 const {deriveOrderMetrics}=globalThis.ChaoxiStageDashboard;
 const now=Date.parse('2026-11-22T12:00:00Z');
 const rows=[
  {orderId:'line-refund',source:'line_pay_sandbox',method:'line_pay',status:'refunded',amount:150,refundAmount:150,
   createdAt:'2026-11-21T12:00:00.000Z',refundedAt:'2026-11-22T02:00:00.000Z',items:[{quantity:1}]},
  {orderId:'other-refund',source:'sinopac_sandbox',method:'twqr',status:'refunded',amount:180,refundAmount:180,
   createdAt:'2026-11-22T01:00:00.000Z',refundedAt:'2026-11-22T03:00:00.000Z',items:[{quantity:1}]}
 ];
 assert.equal(deriveOrderMetrics(rows,now,'today').refunds,150);
 assert.equal(deriveOrderMetrics(rows,now,'today').revenue,0);
});

test('dashboard new order metrics use receipt status and exclude canceled orders',()=>{
  const {deriveOrderMetrics,normalizeLayout}=globalThis.ChaoxiStageDashboard;
  const now=Date.parse('2026-11-22T12:00:00Z'),createdAt='2026-11-22T01:00:00.000Z';
  const receipt=(id,status,source='sinopac_sandbox',mode='delivery')=>({orderId:id,status,source,method:'twqr',fulfillmentMode:mode,createdAt,amount:200,items:[{quantity:2}]});
  const data=deriveOrderMetrics([
    receipt('pending','pending'),receipt('error','request_failed'),receipt('success','verified','line_pay_sandbox','dinein'),
    receipt('cancelled','canceled')
  ],now);
  assert.equal(data.pendingPayment,1);assert.equal(data.pendingPaymentAmount,200);assert.equal(data.paymentIssues,1);
  assert.equal(data.kitchen,1);assert.equal(data.testSales,0);
  assert.equal(data.dineIn,1);assert.equal(data.placedItems,4);assert.equal(data.averageOrder,200);
  assert.equal(normalizeLayout([]).some(row=>row.id==='averageOrder'),false);
});

test('today delivery and takeaway cards count cash orders by Taipei creation day', () => {
  const {deriveMetrics, normalizeLayout}=globalThis.ChaoxiStageDashboard;
  const now=Date.parse('2026-11-22T12:00:00Z');
  const createdAt=new Date(now-60000).toISOString();
  const order=(id,fulfillment,status='counter_pending',at=createdAt)=>({
    orderId:id,amount:150,status,items:[{quantity:1}],createdAt:at,
    ...(status==='kitchen_queued'?{confirmedAt:new Date(Date.parse(at)+1000).toISOString()}:{}),
    ...(fulfillment?{fulfillment}:{})
  });
  const result=deriveMetrics([
    order('delivery-1',{mode:'delivery',address:'測試地址'}),
    order('pickup-1',null,'kitchen_queued'),
    order('dinein-1',{mode:'dinein',table:'A01'}),
    order('yesterday',null,'counter_pending','2026-11-21T15:59:00.000Z')
  ],now);
  assert.equal(result.delivery,1);
  assert.equal(result.cashAmount,300);
  assert.equal(result.pickup,1);
  assert.ok(normalizeLayout([]).some(row=>row.id==='delivery'&&!row.hidden));
  assert.ok(normalizeLayout([]).some(row=>row.id==='pickup'&&!row.hidden));
});

test('paid LINE Pay kitchen tickets count as kitchen work without inflating confirmed cash',()=>{
  const {deriveMetrics}=globalThis.ChaoxiStageDashboard;
  const now=Date.parse('2026-11-22T12:00:00Z');
  const createdAt=new Date(now-60000).toISOString();
  const orders=[{orderId:'CX-00000000-0000-4000-8000-000000000001',amount:670,status:'kitchen_queued',
    method:'line_pay',items:[{quantity:2}],createdAt,confirmedAt:new Date(now-30000).toISOString()}];
  const result=deriveMetrics(orders,now);
  assert.equal(result.kitchen,1);
  assert.equal(result.testSales,0);
  assert.equal(result.testSold,0);
});

test('overview reads the whole Taipei day and keeps canceled and pending orders out of success totals', () => {
  const { deriveWalletMetrics, normalizeLayout } = globalThis.ChaoxiStageDashboard;
  const now = Date.parse('2026-11-22T12:00:00Z');
  const order = (id, method, status, amount, time = now - 60000) => ({
    orderId: id.repeat(32), method, status, amount, source: 'wallet_sandbox_simulation', providerSubmitted: false,
    createdAt: new Date(time).toISOString(),
    ...(status === 'simulation_pending' ? {} : { completedAt: new Date(time + 1000).toISOString() })
  });
  const apple = order('a', 'apple_pay', 'simulation_success', 120);
  const wechat = order('b', 'wechat_pay', 'simulation_success', 175);
  const data = deriveWalletMetrics([apple, wechat,
    order('c', 'wechat_pay', 'simulation_cancel', 45),
    order('d', 'apple_pay', 'simulation_pending', 85),
    order('e', 'wechat_pay', 'simulation_success', 90, now - 3600001),
    order('f', 'wechat_pay', 'simulation_success', 100, Date.parse('2026-11-21T15:59:00Z'))], now);
  assert.deepEqual(data.totals, { apple_pay: { count: 1, amount: 120 }, wechat_pay: { count: 2, amount: 265 } });
  assert.deepEqual(data.recent.map(row => row.id), ['a', 'b', 'c', 'd', 'e'].map(id => id.repeat(32)));
  assert.equal(deriveWalletMetrics([apple, apple], now), null);
  assert.equal(deriveWalletMetrics([{ ...apple, providerSubmitted: true }], now), null);
  assert.ok(normalizeLayout([{ id: 'cash', size: 'M' }]).some(row => row.id === 'wallet' && !row.hidden));
});

test('dashboard keeps named cards with valid sources and includes inventory cards', () => {
  const { normalizeLayout } = globalThis.ChaoxiStageDashboard;
  const rows = normalizeLayout([
    { id: 'custom-12345678', source: 'delivery', name: '外送重點', note: '今日外送', size: 'M' },
    { id: 'custom-87654321', source: 'income', name: '無效正式實收' },
    { id: 'cash', source: 'unknown', name: '現金收款', size: 'M' }
  ]);
  assert.deepEqual(rows.find(row => row.id === 'custom-12345678'), {
    id: 'custom-12345678', source: 'delivery', name: '外送重點', note: '今日外送', size: 'M', deviceSizes: {phone:'M',tablet:'M',desktop:'M'}, hidden: false
  });
  assert.equal(rows.some(row => row.id === 'custom-87654321'), false);
  assert.equal(rows.find(row => row.id === 'cash')?.name, '現金收款');
  assert.ok(rows.some(row => row.id === 'lowStock'));
  assert.ok(rows.some(row => row.id === 'inventoryItems'));
});
test('cards that default to M can be saved at S size', () => {
  const {normalizeLayout}=globalThis.ChaoxiStageDashboard;
  for(const id of ['cash','kitchen','testSales','wallet']){
    assert.equal(normalizeLayout([{id,size:'S'}]).find(row=>row.id===id)?.size,'S');
  }
  assert.equal(normalizeLayout([]).find(row=>row.id==='cash')?.size,'M');
});
test('dashboard uses one card size across phone, tablet and desktop', () => {
  const {normalizeLayout}=globalThis.ChaoxiStageDashboard;
  const card=normalizeLayout([{id:'delivery',size:'M',deviceSizes:{phone:'S',tablet:'L',desktop:'M'}}]).find(row=>row.id==='delivery');
  assert.deepEqual(card.deviceSizes,{phone:'L',tablet:'L',desktop:'L'});
  const migrated=normalizeLayout([{id:'delivery',size:'M'}]).find(row=>row.id==='delivery');
  assert.deepEqual(migrated.deviceSizes,{phone:'M',tablet:'M',desktop:'M'});
});
test('dashboard colors only actionable, positive status counts', () => {
  const {cardTone}=globalThis.ChaoxiStageDashboard;
  assert.equal(cardTone('lowStock',3),'danger');
  assert.equal(cardTone('cash',1),'attention');
  assert.equal(cardTone('kitchen',1),'active');
  for(const source of ['lowStock','cash','kitchen']){
    assert.equal(cardTone(source,0),'');
    assert.equal(cardTone(source,undefined),'');
  }
  assert.equal(cardTone('delivery',1),'');
  assert.equal(cardTone('wallet',1),'');
});

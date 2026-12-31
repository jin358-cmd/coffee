import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const script = readFileSync(new URL('../public/orders.js', import.meta.url), 'utf8');
const coffeeMenuCss = readFileSync(new URL('../public/coffee-menu.css', import.meta.url), 'utf8');

test('delivery checkout does not hide enabled electronic payments',async t=>{
 const {window,sheet,state}=cartHarness(t,()=>assert.fail('checkout display does not submit payment'));
 let couponOptions;
 window.CoffeeCoupons={mountCheckout:async(...args)=>{couponOptions=args.at(-1);}};
 state.mode='delivery';
 Object.assign(state.checkoutDraft,{name:'測試客人',phone:'0900000000',address:'測試路 1 號'});
 window.orders.toPayment();
 await window.orders.loadStageVisibility();
 await new Promise(resolve=>setTimeout(resolve,0));
 assert.equal(couponOptions?.autoSelect,false);
 assert.ok(sheet.querySelector('[data-checkout-payment="ecpay_twqr"]'));
 assert.ok(sheet.querySelector('[data-checkout-payment="apple_pay"]'));
 assert.doesNotMatch(coffeeMenuCss,/\[data-delivery-checkout\] #ord-stage-visible-methods[^{}]*display\s*:\s*none/);
});

function cartHarness(t, complete, { method = 'apple_pay', linePayAvailable = false, sinopacResults = {}, electronicOrders = [],
 linePayStatuses = ['verified'], mobile = false, ipad = false, sinopacCreateStatus = 'pending', sinopacMethods = {}, stage = true } = {}) {
 const dom = new JSDOM('<dialog id="dialog"><div id="sheet"></div></dialog>', {
  url: 'https://chaotix-voice-ab.jin358.workers.dev/', runScripts: 'dangerously',pretendToBeVisual:true
 });
 t.after(() => dom.window.close());
 const {window} = dom;
 window.COFFEE_STAGE = stage;
 if(mobile)Object.defineProperty(window.navigator,'userAgent',{value:'Mozilla/5.0 (iPhone)'});
 if(ipad){
  Object.defineProperty(window.navigator,'platform',{value:'MacIntel'});
  Object.defineProperty(window.navigator,'maxTouchPoints',{value:5});
 }
 const dialog=window.document.getElementById('dialog'),sheet=window.document.getElementById('sheet');
 const dish={id:'pork',name:'手切滷肉飯',options:[{name:'標準份量'}]};
 const state={mode:'pickup',cart:[{id:dish.id,option:'標準份量',qty:2}],checkoutDraft:{note:'不要香菜'}};
 const order={method,orderId:'stage-order-1',attemptId:'stage-attempt-1',amount:180,status:'simulation_pending',
  items:[{id:'pork',label:dish.name,option:'標準份量',quantity:2}]};
 const posted=[],saved=[],paymentRequests=[],checkoutOptions=[];
 const sinoOrder={...order,orderId:'SP-11111111-1111-1111-1111-111111111111',createdAt:Date.now(),
  paymentUrl:'https://sandbox.sinopac.com/QPay.WebPaySite/Bridge/PayMobile'};
 const visibility={cash:true,apple_pay:true,line_pay:true,twqr:true,wechat_pay:false,taiwan_pay:false,jkopay:false};
 let menuVisits=0;
 let linePayChecks=0;
 window.AbortSignal=AbortSignal;
 window.fetch=async (url,options)=>{
  if(url==='/api/payments/cash')return Response.json({stage:true,orders:[]});
  if(url==='/api/payments/electronic-history')return Response.json({stage:true,orders:electronicOrders});
  if(url==='/api/payments/line-pay-stage'){
   if(!options.body)return Response.json({available:linePayAvailable});
   const {action,flow,confirm}=JSON.parse(options.body);
   if(action==='start')assert.equal(flow,ipad?undefined:'in_place');
   else assert.equal(confirm,true);
   paymentRequests.push(action==='start'?'line-pay-stage':'line-pay-status');
   return Response.json({order:{id:'CX-11111111-1111-1111-1111-111111111111',transactionId:'2026113002403004910',
    amount:180,status:action==='start'?'pending':linePayStatuses[Math.min(linePayChecks++,linePayStatuses.length-1)],
    paymentUrl:'https://sandbox-web-pay.line.me/example',paymentAppUrl:'line://pay/payment/test-token'}});
  }
  if(url==='/api/payments/sinopac-stage'){
   if(!options.body)return Response.json({apple_pay:false,twqr:false,...sinopacMethods});
   const body=JSON.parse(options.body);
   paymentRequests.push(body);
   if(body.action==='start'&&sinopacCreateStatus==='rejected')
    return Response.json({error:'sinopac_request_failed',phase:'create',reason:'sinopac_rejected',returnCode:'E0602',orderId:sinoOrder.orderId},{status:502});
   return Response.json({order:{...sinoOrder,status:body.action==='start'?'pending':'verified'}});
  }
  if(url==='/api/payments/admin/simulation-visibility'){
   if(options.method==='PATCH'){const {id,visible}=JSON.parse(options.body);visibility[id]=visible;}
   return Response.json({stage:true,visibility,sinopacResults});
  }
  if(url==='/api/payments/preview'){
   paymentRequests.push('preview');
   assert.equal(JSON.parse(options.body).method,method);
   return Response.json({stage:true,method,providerSubmitted:false,next:'merchant_setup_required',amount:180});
  }
  if(url.startsWith('/api/payments/simulation?')){
   if(options.method==='GET')return Response.json({stage:true,orders:[]});
   return Response.json({stage:true,order});
  }
  assert.equal(url,'/api/payments/simulation/complete?method='+method);
  const data=JSON.parse(options.body);
  posted.push(data);
  return complete(data,order,state);
 };
 window.getDishPrice=()=>90;
 window.eval(script);
 window.orders=window.RestoOrders.create({state,menu:[dish],save:()=>saved.push(structuredClone(state)),render(){},
  openSheet:(html,wide,options)=>{checkoutOptions.push(options);sheet.innerHTML=html;dialog.open=true;},closeSheet:()=>{dialog.open=false;},focusMenu:()=>{menuVisits++;},toast(){},
  icons:()=>'',money:n=>'NT$'+n,esc:s=>String(s)});
 return {window,dialog,sheet,state,posted,saved,paymentRequests,checkoutOptions,get menuVisits(){return menuVisits;}};
}

test('cart and payment use main checkout page and remember last delivery recipient',async t=>{
 const {window,sheet,state,checkoutOptions}=cartHarness(t,()=>assert.fail('display only'));
 state.mode='delivery';
 state.lastDeliveryRecipient={name:'前次收件人',phone:'0900000000',address:'測試街 8 號'};
 window.orders.showCart();
 assert.equal(sheet.querySelector('input[name="name"]').value,'前次收件人');
 assert.equal(sheet.querySelector('input[name="address"]').value,'測試街 8 號');
 assert.equal(sheet.querySelector('.ord-fulfillment-header [role="group"]'),null);
 assert.equal(checkoutOptions.at(-1)?.inlineCheckout,true);
 window.orders.toPayment();
 await window.orders.loadStageVisibility();
 await new Promise(setImmediate);
 assert.equal(checkoutOptions.at(-1)?.inlineCheckout,true);
});

test('test order history lists all three Sandbox methods using server receipts',async t=>{
 const base={amount:90,createdAt:Date.UTC(2026,11,1),status:'verified',items:[{label:'手切滷肉飯',option:'標準份量',quantity:1}]};
 const {window,sheet,state}=cartHarness(t,()=>assert.fail('history never submits payment'),{electronicOrders:[
  {...base,source:'line_pay_sandbox',method:'line_pay',orderId:'CX-11111111-1111-1111-1111-111111111111'},
  {...base,createdAt:base.createdAt+3600000,source:'sinopac_sandbox',method:'apple_pay',orderId:'SP-11111111-1111-1111-1111-111111111111'},
  {...base,createdAt:new Date(base.createdAt+1800000).toISOString(),source:'first_bank_sandbox',method:'twqr',orderId:'FBABCDEF0123456789AB'},
  {...base,createdAt:'2026-11-30T15:59:59Z',source:'line_pay_sandbox',method:'line_pay',orderId:'CX-22222222-2222-2222-2222-222222222222'},
  {...base,source:'unknown',method:'apple_pay',orderId:'invalid'},
  {...base,source:'sinopac_sandbox',method:'apple_pay',orderId:'SP-33333333-3333-3333-3333-333333333333',
   fulfillment:{mode:'dinein',table:'07'}}
 ]});
 window.Date.now=()=>Date.UTC(2026,11,1,2);
 window.orders.showOrders();
 await window.orders.loadStageOrderHistory();
 const history=sheet.querySelector('#ord-customer-stage-history');
 assert.equal(sheet.querySelector('[data-customer-order-date]').value,'all');
 assert.equal(history.querySelectorAll('details').length,4);
 sheet.querySelector('[data-customer-order-date]').value='today';
 await window.orders.loadStageOrderHistory();
 assert.equal(history.querySelectorAll('details').length,3);
 assert.match(history.querySelector('summary').textContent,/Apple Pay/);
 for(const method of ['LINE Pay','Apple Pay','TWQR'])assert.ok(history.textContent.includes(method));
 assert.doesNotMatch(history.textContent,/CX-22222222/);
 sheet.querySelector('[data-customer-order-date]').value='all';
 await window.orders.loadStageOrderHistory();
 assert.equal(history.querySelectorAll('details').length,4);
 assert.match(history.textContent,/CX-22222222/);
 assert.equal(sheet.querySelector('merchant-payment-admin'),null);
 assert.doesNotMatch(sheet.textContent,/核對全店測試單據|SP-33333333/);
 state.mode='dinein';
 state.checkoutDraft.table='07';
 window.orders.showOrders();
 await window.orders.loadStageOrderHistory();
 const dineInHistory=sheet.querySelector('#ord-customer-stage-history');
 assert.equal(dineInHistory.querySelectorAll('details').length,1);
 assert.match(dineInHistory.textContent,/SP-33333333/);
 assert.doesNotMatch(dineInHistory.textContent,/CX-|FBABC/);
 const merchantHistory=window.orders.stageHistoryContent(true);
 assert.match(merchantHistory,/訂單紀錄/);
 assert.doesNotMatch(merchantHistory,/<h2>訂單紀錄<\/h2>/);
 assert.match(merchantHistory,/<div class="ord-history-filters"[^>]*>[\s\S]*ord-refresh[\s\S]*<\/div>/);
 assert.equal((merchantHistory.match(/class="ord-btn secondary ord-refresh"/g)||[]).length,1);
 assert.doesNotMatch(merchantHistory,/登入查看全店測試單|登出店家|店家管理通行碼/);
 state.mode='pickup';
 window.orders.showOrders();
 assert.ok(sheet.querySelector('#ord-customer-stage-history'));
});

for(const status of ['verified','canceled']){
 test('LINE Pay waits on the same checkout and updates automatically after '+status,async t=>{
  const {window,sheet,state,paymentRequests}=cartHarness(t,()=>assert.fail('never submits a wallet simulation'),{
   method:'line_pay',linePayAvailable:true,linePayStatuses:['pending',status],mobile:status==='canceled'
  });
  const timers=[];
  const setTimeout=window.setTimeout;
  window.setTimeout=(callback,delay,...args)=>delay===3000?(timers.push(callback),0):setTimeout(callback,delay,...args);
  window.orders.toPayment();
  await window.orders.loadStageVisibility();
  await new Promise(setImmediate);
  await window.orders.startStageLinePay();
  const web=sheet.querySelector('a[href^="https://sandbox-web-pay.line.me/"]');
  assert.equal(web.target,'_blank');
  assert.equal(Boolean(sheet.querySelector('a[href="line://pay/payment/test-token"]')),status==='canceled');
  assert.equal(timers.length,0);
  if(status==='verified'){
   let openedUrl;
   const popup={opener:window,location:{replace:url=>{openedUrl=url;}}};
   window.open=()=>popup;
   web.click();
   assert.equal(popup.opener,null);
   assert.equal(openedUrl,web.href);
   assert.equal(window.location.href,'https://chaotix-voice-ab.jin358.workers.dev/');
  }else window.orders.watchLinePay();
  const notice=sheet.querySelector('[data-line-pay-order]');
  await timers.shift()();
  assert.equal(sheet.querySelector('[data-line-pay-order]'),notice);
  assert.match(notice.textContent,/自動更新/);
  assert.equal(state.cart.length,1);
  await timers.shift()();
  assert.deepEqual(paymentRequests,['line-pay-stage','line-pay-status','line-pay-status']);
  assert.match(sheet.textContent,status==='verified'?/Sandbox 付款已確認/:/已取消或逾時/);
  assert.equal(state.cart.length,status==='verified'?0:1);
  assert.equal(timers.length,0);
 });
}

test('iPad LINE Pay uses one tab and a provider return URL',async t=>{
 const {window,sheet,paymentRequests}=cartHarness(t,()=>assert.fail('never submits a wallet simulation'),{
  method:'line_pay',linePayAvailable:true,ipad:true
 });
 window.orders.toPayment();
 await window.orders.loadStageVisibility();
 await new Promise(setImmediate);
 await window.orders.startStageLinePay();
 const web=sheet.querySelector('a[href^="https://sandbox-web-pay.line.me/"]');
 assert.equal(web.target,'_self');
 assert.equal(sheet.querySelector('a[href^="line://"]'),null);
 window.open=()=>assert.fail('iPad should not open a second tab');
 window.orders.launchLinePayWeb({currentTarget:web});
 assert.deepEqual(paymentRequests,['line-pay-stage']);
});

test('SinoPac controls each Sandbox method and verifies the cart payment via the bank route',async t=>{
 const {window,sheet,paymentRequests,state}=cartHarness(t,()=>assert.fail('never simulates SinoPac'),{
  method:'sinopac_google',sinopacMethods:{sinopac_google:true,sinopac_samsung:true},
  sinopacResults:{sinopac_google:{status:'pending',queryStatus:'matched',returnCode:'S0000'}}
 });
 sheet.innerHTML=window.orders.stageModuleContent();
 await window.orders.loadStageVisibility();
 assert.equal(sheet.querySelectorAll('#ord-stage-visibility-modules .ord-simulation-module').length,14);
 assert.ok(sheet.querySelector('[data-cathay-pref]'));
 for(const id of ['sinopac_jko','sinopac_px','sinopac_ipass','sinopac_plus','sinopac_easy','sinopac_card','sinopac_cup']){
  const option=sheet.querySelector('[data-simulation-visibility="'+id+'"]');
  assert.ok(option,id+' module is shown');
  assert.equal(option.disabled,true,id+' cannot open checkout before bank capability');
 }
 const toggle=sheet.querySelector('[data-simulation-visibility="sinopac_google"]');
 assert.equal(toggle.getAttribute('role'),'switch');
 assert.equal(toggle.getAttribute('aria-checked'),'false');
 assert.ok(sheet.querySelector('[data-simulation-visibility="sinopac_samsung"]'));
 assert.match(sheet.textContent,/銀行回讀相符.*S0000/);
 toggle.click();
 await new Promise(setImmediate);
 assert.equal(toggle.getAttribute('aria-checked'),'true');
 window.orders.toPayment();
 await window.orders.loadStageVisibility();
 const tile=sheet.querySelector('[data-checkout-payment="sinopac_google"]');
 assert.ok(tile);
 assert.equal(sheet.querySelector('[data-checkout-payment="sinopac_samsung"]'),null);
 tile.click();
 await new Promise(setImmediate);
 assert.equal(paymentRequests[0].action,'start');
 assert.equal(paymentRequests[0].method,'sinopac_google');
 assert.equal(paymentRequests[0].expectedAmount,180);
 assert.match(sheet.querySelector('a[href^="https://sandbox.sinopac.com/"]').textContent,/Google Pay Sandbox/);
 assert.match(sheet.querySelector('.ord-stage-json').textContent,/"method": "sinopac_google"/);
 assert.equal(state.cart.length,1);
 await window.orders.showSinopacResult('SP-11111111-1111-1111-1111-111111111111');
 assert.equal(paymentRequests[1].action,'status');
 assert.match(sheet.textContent,/Sandbox 付款已確認/);
 assert.equal(state.cart.length,0);
});

test('a bank-disabled e-wallet shows E0602 and keeps the cart without a simulated payment',async t=>{
 const {window,sheet,state,paymentRequests}=cartHarness(t,()=>assert.fail('never simulates SinoPac'),{
  method:'sinopac_jko',sinopacMethods:{sinopac_jko:true},sinopacCreateStatus:'rejected'
 });
 window.orders.toPayment();
 await window.orders.loadStageVisibility();
 await window.orders.setStageVisibility('sinopac_jko',true);
 await window.orders.startSinopac('sinopac_jko');
 assert.equal(paymentRequests.length,1);
 assert.match(sheet.textContent,/尚未啟用 街口支付 收款.*E0602/);
 assert.match(sheet.querySelector('.ord-stage-error-json pre').textContent,/"returnCode": "E0602"/);
 assert.equal(state.cart.length,1);
 assert.equal(sheet.querySelector('a[href^="https://sandbox.sinopac.com/"]'),null);
});

async function checkout(t, complete) {
 const ctx=cartHarness(t,complete);
 const {window,sheet}=ctx;
 window.orders.toPayment();
 await window.orders.loadStageVisibility();
 window.orders.showPaymentPreview('apple_pay');
 await new Promise(setImmediate);
 await window.orders.startWalletSimulation();
 assert.match(sheet.textContent,/待模擬確認/);
 return ctx;
}

test('cart quantity controls update the total and only Remove deletes the final portion',t=>{
 const {window,sheet,state,saved}=cartHarness(t,()=>assert.fail('cart editing never submits payment'));
 window.orders.showCart();
 const action=name=>sheet.querySelector('[data-cart-action="'+name+'"]');
 const total=()=>sheet.querySelector('.ord-total strong').textContent;
 assert.equal(total(),'NT$180');
 action('decrease').focus();
 action('decrease').click();
 assert.equal(total(),'NT$90');
 assert.equal(action('decrease').disabled,true);
 assert.ok(window.document.activeElement.matches('[data-cart-index] button'));
 action('increase').click();
 assert.equal(total(),'NT$180');
 action('remove').click();
 assert.equal(state.cart.length,0);
 assert.equal(saved.at(-1).cart.length,0);
 assert.match(sheet.textContent,/購物袋裡還沒有餐點/);
});

for(const [outcome,label] of [['success','模擬成功'],['cancel','模擬取消'],['failure','模擬失敗']]){
 test(outcome+' stores and displays the outcome, then clears the purchased cart and draft',async t=>{
  const ctx=await checkout(t,({outcome},order)=>Response.json({stage:true,order:{...order,status:'simulation_'+outcome}}));
  [...ctx.sheet.querySelectorAll('button')].find(b=>b.textContent===label).click();
  await new Promise(setImmediate);
  assert.deepEqual(ctx.posted,[{attemptId:'stage-attempt-1',outcome}]);
  assert.deepEqual(ctx.state.cart,[]);
  assert.deepEqual(structuredClone(ctx.state.checkoutDraft),{});
  assert.equal(ctx.saved.at(-1).cart.length,0);
  assert.match(ctx.sheet.textContent,new RegExp('模擬結果'+label+'.*手切滷肉飯'));
  [...ctx.sheet.querySelectorAll('button')].find(b=>b.textContent==='返回菜單').click();
  assert.equal(ctx.dialog.open,false);
  assert.equal(ctx.menuVisits,1);
 });
}

test('an unconfirmed simulation response preserves the cart and the entered form',async t=>{
 const ctx=await checkout(t,()=>new Response(null,{status:502}));
 await ctx.window.orders.finishWalletSimulation('cancel');
 assert.equal(ctx.state.cart.length,1);
 assert.equal(ctx.state.checkoutDraft.note,'不要香菜');
 assert.match(ctx.sheet.textContent,/模擬結果未確認/);
});

test('a result cannot clear a cart edited while the simulation request is in flight',async t=>{
 const ctx=await checkout(t,({outcome},order,state)=>{
  state.cart[0].qty=3;
  return Response.json({stage:true,order:{...order,status:'simulation_'+outcome}});
 });
 await ctx.window.orders.finishWalletSimulation('success');
 assert.equal(ctx.state.cart[0].qty,3);
 assert.equal(ctx.state.checkoutDraft.note,'不要香菜');
 assert.match(ctx.sheet.textContent,/模擬結果模擬成功/);
});


for(const linePayAvailable of [false,true]){
 test('LINE Pay tile opens '+(linePayAvailable?'the official Sandbox':'the in-site simulation'),async t=>{
  const ctx=cartHarness(t,()=>assert.fail('the initial click never completes payment'),
   {method:'line_pay',linePayAvailable});
  const {window,sheet,paymentRequests}=ctx;
  window.orders.toPayment();
  await window.orders.loadStageVisibility();
  await new Promise(setImmediate);
  const tile=sheet.querySelector('#ord-stage-line-pay-button');
  assert.equal(tile.disabled,false);
  assert.equal(sheet.querySelector('#ord-stage-line-pay-status').textContent,
   linePayAvailable?'':'點選 LINE Pay 開啟站內付款模擬，不會扣款。');
  assert.ok(sheet.querySelector('.ord-twqr-partners li'));
  assert.doesNotMatch(sheet.textContent,/品牌圖示供辨識/);
  const voice=await window.orders.selectVoicePayment('line');
  assert.equal(voice.label,linePayAvailable?'LINE Pay 官方 Sandbox':'LINE Pay 站內模擬');
  assert.deepEqual(paymentRequests,[]);
  tile.click();
  await new Promise(setImmediate);
  if(linePayAvailable){
   assert.deepEqual(paymentRequests,['line-pay-stage']);
   assert.equal(sheet.querySelector('a[href^="https://sandbox-web-pay.line.me/"]').textContent,'前往 LINE Pay Sandbox');
   assert.match(sheet.textContent,/返回購物袋/);
   await window.orders.showLinePayResult();
   assert.deepEqual(paymentRequests,['line-pay-stage','line-pay-status']);
   assert.match(sheet.textContent,/Sandbox 付款已確認/);
   assert.doesNotMatch(sheet.textContent,/返回購物袋/);
   [...sheet.querySelectorAll('button')].find(b=>b.textContent==='返回菜單').click();
   assert.equal(ctx.dialog.open,false);
   assert.equal(ctx.menuVisits,1);
  }else{
   assert.deepEqual(paymentRequests,['preview']);
   assert.match(sheet.textContent,/LINE Pay · 站內結帳試跑/);
   assert.match(sheet.textContent,/進入站內模擬/);
  }
 });
}

test('TWQR checkout shows a single logo tile when the provider and in-site simulation are both available',async t=>{
 const {window,sheet,paymentRequests}=cartHarness(t,()=>assert.fail('opening the preview does not complete payment'),
  {method:'twqr',sinopacMethods:{twqr:true}});
 window.orders.toPayment();
 await window.orders.loadStageVisibility();
 const tiles=sheet.querySelectorAll('[data-checkout-payment="twqr"]');
 assert.equal(tiles.length,1);
 assert.equal(tiles[0].textContent.trim(),'');
 assert.equal(tiles[0].querySelector('img').getAttribute('src'),'/assets/payments/twqr-official.png');
 assert.equal(tiles[0].getAttribute('aria-label'),'TWQR 永豐 Sandbox');
 assert.equal(tiles[0].getAttribute('onclick'),"orders.startSinopac('twqr')");
 const simulation=sheet.querySelector('button[aria-label="TWQR 站內模擬"]');
 assert.ok(simulation);
 assert.equal(simulation.querySelector('img').getAttribute('src'),'/assets/payments/twqr-official.png');
 assert.equal(simulation.closest('.ord-checkout-grid'),null);
 simulation.click();
 await new Promise(setImmediate);
 assert.deepEqual(paymentRequests,['preview']);
});

test('all enabled checkout payment tiles carry the matching payment mark',async t=>{
 const ids=['sinopac_google','sinopac_samsung','sinopac_jko','sinopac_px','sinopac_ipass',
  'sinopac_plus','sinopac_easy','sinopac_card','sinopac_cup'];
 const {window,sheet}=cartHarness(t,()=>assert.fail('display only'),{
  sinopacMethods:Object.fromEntries(ids.map(id=>[id,true]))
 });
 sheet.innerHTML=window.orders.stageModuleContent();
 await window.orders.loadStageVisibility();
 await new Promise(setImmediate);
 for(const id of ids){
  const control=sheet.querySelector('[data-simulation-visibility="'+id+'"]');
  assert.equal(control.disabled,false,id);
  control.click();
  await new Promise(setImmediate);
 }
 window.orders.toPayment();
 await window.orders.loadStageVisibility();
 for(const id of ['apple_pay','line_pay','twqr','ecpay_twqr',...ids]){
  const tile=sheet.querySelector('[data-checkout-payment="'+id+'"]');
  assert.ok(tile,id);
  assert.ok(tile.querySelector('img,.ord-checkout-brand'),id+' has a logo');
  assert.ok(tile.getAttribute('aria-label'),id+' has an accessible name');
 }
 assert.equal(sheet.querySelector('[data-checkout-payment="sinopac_card"]').querySelectorAll('img').length,2);
 assert.match(sheet.querySelector('[data-checkout-payment="sinopac_cup"] img').getAttribute('src'),/unionpay\.png$/);
});

test('local preview payment choices show logos while retaining connection notices',t=>{
 const {window,sheet}=cartHarness(t,()=>assert.fail('display only'),{stage:false});
 window.orders.toPayment();
 const choices=sheet.querySelectorAll('.ord-method');
 assert.equal(choices.length,5);
 for(const choice of choices){
  assert.ok(choice.querySelector('.ord-checkout-brand,img,.ord-checkout-cash-icon'));
  assert.ok(choice.getAttribute('aria-label'));
  assert.ok(choice.querySelector('small')?.textContent);
 }
});

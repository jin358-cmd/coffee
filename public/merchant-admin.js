(function(global){
'use strict';
const voiceTabs=[
 ['voiceTesting','A/B 語音測試'],['merchantScripts','小伊話術'],['menuDescriptions','餐點介紹'],
 ['regionalData','分類與離線資料'],['testSales','測試銷量與套餐']
];
const pageGroups=[
 ['operations','營運總覽','grid',[
  ['overview','營運看板'],['orders','訂單管理'],['reports','營收報表'],['shopSettings','店家營業'],['live','店家直播']
 ]],
 ['inStore','收款／店務','pot',[
  ['stageCash','櫃臺收款'],['kitchen','製餐／出餐'],['dineInOrders','內用訂單'],['pickupOrders','自取訂單'],['waste','耗損登記']
 ]],
 ['fulfillment','外送','truck',[
  ['deliveryOrders','外送接單'],['deliveryMonitor','外送員監控'],['delivery','配送費率'],['settlement','分帳與對帳']
 ]],
 ['payment','金流支付','bag',[
  ['paymentOverview','支付概況'],['paymentTests','支付測試'],['payments','支付設定'],
  ['paymentReconciliation','交易對帳'],['refunds','退款與爭議'],['paymentRecords','測試記錄']
 ]],
 ['rewards','會員點數','gift',[
  ['rewards','會員點數']
 ]],
 ['procurement','智慧集採','procurementCart',[
  ['procurementInventory','庫存'],['procurementIssue','耗材領用'],['procurement','智慧集採'],['procurementProducts','商品分類'],['procurementBudget','預算＋手動採購'],['procurementCart','暫存購物車'],['procurementOrders','採購紀錄'],['procurementReceiving','模擬收貨'],['procurementSettings','分頁設定']
 ]],
 ['system','系統設定','settings',[
  ['products','商品管理'],['coupons','店家優惠券'],['people','人員與通知'],['uls','ULS'],['voiceAssistant','語音助理'],['dashboardSettings','看板更新'],['workspaceTabs','工作台分頁']
 ]]
];
const statuses={pending:'付款未確認',new:'待接單',accepted:'已接單',preparing:'製作中',ready:'待取／待送',out_for_delivery:'運送中',done:'已完成',canceled:'已取消',refunded:'已退款（模擬）'};
const modes={dinein:'內用',delivery:'外送',pickup:'自取',unknown:'未指定'};
const methods={cash:'現金（未核實）',card:'信用卡（未串接）',line:'LINE Pay（未串接）',apple:'Apple Pay（未串接）',jkopay:'街口支付（未串接）',taiwan:'台灣 Pay（未串接）'};
function create(ctx){
 const C=global.ChaoxiAdminCore;if(!C)throw new Error('ChaoxiAdminCore required');
 const esc=ctx.esc|| (v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])));
 const state=ctx.state;state.merchantAdmin=state.merchantAdmin||{};
 let root=null,page='overview',voiceSection='voiceTesting',opened=false,focusBefore=null,fixtureData=null,deliveryFixtureData=null,dataset='local',detailId=null,menuOpen=false,productSearch='',view='list',feeDraft=null,deviceInertBefore=false,localOrdersExpanded=false,orderHistoryMode='all',orderHistoryStatus='all';
 const sidebarKey='jiaen-coffee.merchant-sidebar-collapsed.v1';
 let sidebarCollapsed=false;
 try{sidebarCollapsed=global.localStorage.getItem(sidebarKey)==='true';}catch{}
 let archiveOrders=[],archiveLoading=false,archiveLoaded=false,archiveError='';
 const reportDeviceKey='jiaen-coffee.merchant-report-device.v1';
 let reportDeviceId='';
 let reportUploadFingerprint='';
 try{reportDeviceId=global.localStorage.getItem(reportDeviceKey)||'';if(!/^[a-f0-9-]{36}$/i.test(reportDeviceId)){
  reportDeviceId=global.crypto?.randomUUID?.()||'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const n=Math.floor(Math.random()*16);return(c==='x'?n:(n&3|8)).toString(16)});
  global.localStorage.setItem(reportDeviceKey,reportDeviceId);
 }}catch{reportDeviceId='';}
 const localReportId=(order,index)=>'local-'+reportDeviceId+'-'+(C.normalizeOrder(order).createdAt??0)+'-'+String(order.number??order.id??index).replace(/[^a-zA-Z0-9-]/g,'').slice(0,30);
 const localReportOrder=(order,index)=>{
  const normalized=C.normalizeOrder(order),time=normalized.createdAt,totalCents=normalized.totalCents;
  if(!Number.isSafeInteger(time)||time<Date.UTC(2020,0,1)||time>=Date.now()+86400000||!Number.isSafeInteger(totalCents)||totalCents<0||totalCents>1000000000)return null;
  return {id:localReportId(order,index),time,totalCents,status:['pending','new','accepted','preparing','ready','out_for_delivery','done','canceled','refunded'].includes(order.status)?order.status:'pending',
   mode:['dinein','pickup','delivery'].includes(order.mode)?order.mode:'unknown',method:/^[a-z_]{1,32}$/.test(order.method)?order.method:'cash',
   lines:(Array.isArray(order.lines)?order.lines:[]).slice(0,50).map(line=>({name:String(line.name||line.id||'商品').slice(0,100),qty:Math.max(1,Math.min(999,Math.round(Number(line.qty)||1))),unitCents:Math.max(0,Math.min(100000000,Number.isSafeInteger(line.unitCents)?line.unitCents:Math.round((Number(line.price)||0)*100)))})),
   refunds:normalized.refundedCents>0?[{state:'approved',amountCents:normalized.refundedCents}]:[],simulation:true};
 };
 let reportSyncTask=null,reportSyncTimer=null,reportSyncFailures=0,reportNextAttempt=0;
 async function syncReportLocalOrders(){
  if(reportSyncTask)return reportSyncTask;
  const pending=(async()=>{
   if(!reportDeviceId)throw Error('此瀏覽器無法保存同步識別碼。');
   const endpoint='/api/payments/report-local-orders',headers={'X-Merchant-Store':merchantStore};
   const orders=(state.orders||[]).map(localReportOrder).filter(Boolean);
   const fingerprint=JSON.stringify(orders);
   if(fingerprint!==reportUploadFingerprint){
    for(let offset=0;offset<orders.length;offset+=100){
     const upload=await fetch(endpoint,{method:'PUT',credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(12000),headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({device:reportDeviceId,orders:orders.slice(offset,offset+100)})});
     if(!upload.ok){if([401,403].includes(upload.status))global.CoffeeMerchantSession?.invalidate(merchantStore);throw Error('本機訂單同步失敗，原始資料保留。');}
    }
   }
   const response=await fetch(endpoint,{credentials:'same-origin',cache:'no-store',headers,signal:AbortSignal.timeout(12000)});
   if(!response.ok){if([401,403].includes(response.status))global.CoffeeMerchantSession?.invalidate(merchantStore);throw Error('跨裝置本機訂單暫時無法讀取。');}
   const data=await response.json();if(!Array.isArray(data.orders))throw Error('跨裝置訂單資料格式錯誤。');
   const remote=new Map(data.orders.map(row=>[row.id,row]));
   const canonical=row=>JSON.stringify({id:row.id,time:row.time,totalCents:row.totalCents,status:row.status,mode:row.mode,method:row.method,lines:row.lines.map(({name,qty,unitCents})=>({name,qty,unitCents})),refunds:row.refunds.map(({state,amountCents})=>({state,amountCents})),simulation:true});
   if(orders.some(row=>!remote.has(row.id)||canonical(remote.get(row.id))!==canonical(row)))throw Error('部分本機訂單尚未讀回，原始資料保留。');
   reportUploadFingerprint=fingerprint;
   return data.orders;
  })();
  reportSyncTask=pending;
  try{return await pending;}finally{if(reportSyncTask===pending)reportSyncTask=null;}
 }
 function scheduleReportSync(delay=30000){
  clearTimeout(reportSyncTimer);
  if(!state.orders?.length)return;
  reportSyncTimer=setTimeout(async()=>{
   if(document.hidden||global.navigator?.onLine===false||!global.CoffeeMerchantSession?.authenticated(merchantStore)||Date.now()<reportNextAttempt){scheduleReportSync(60000);return;}
   const rows=(state.orders||[]).map(localReportOrder).filter(Boolean);
   if(JSON.stringify(rows)===reportUploadFingerprint){scheduleReportSync();return;}
   try{await syncReportLocalOrders();reportSyncFailures=0;reportNextAttempt=0;}
   catch{reportSyncFailures++;reportNextAttempt=Date.now()+Math.min(300000,30000*2**Math.min(reportSyncFailures,4));}
   scheduleReportSync();
  },delay);
 }
 global.addEventListener('online',()=>scheduleReportSync(1000));
 global.addEventListener('coffee-local-order-saved',()=>scheduleReportSync(1000));
 global.addEventListener('focus',()=>scheduleReportSync(1000));
 global.addEventListener('merchant-session-change',event=>{if(event.detail?.authenticated)scheduleReportSync(1000);});
 let deliveryTab='incoming',deliveryDate='',deliveryClock;
 let kitchenView='production';
 const deliveryCalendar=new Intl.DateTimeFormat('sv-SE',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'Asia/Taipei'});
 let f={period:'today',status:'all',method:'all',mode:'all',query:'',sort:'desc',start:new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Taipei'}),end:new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Taipei'})};
 const cash=v=>v==null?'待確認': 'NT$'+(v/100).toLocaleString('zh-TW',{maximumFractionDigits:2});
 const dt=v=>v?new Date(v).toLocaleString('zh-TW',{hour12:false,timeZone:'Asia/Taipei'}):'時間待確認';
 const btn=(text,action,extra='',cls='')=>'<button type="button" class="ma-button '+cls+'" data-ma="'+action+'" '+extra+'>'+text+'</button>';
 const logoutIcon='<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 17l5-5-5-5M15 12H3M12 3h7a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-7"/></svg>';
 const returnIcon='<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 9h18l-2-5H5L3 9Zm1 0v11h16V9M8 20v-7h8v7M3 9c0 2 3 3 5 1 2 2 6 2 8 0 2 2 5 1 5-1"/></svg>';
 const accountButton=authenticated=>btn((authenticated?logoutIcon:(ctx.icons?.('user',20)||'♙'))+'<span class="ma-header-icon-label">'+(authenticated?'登出':'登入')+'</span>',authenticated?'merchant-logout':'merchant-account',
  'aria-label="'+(authenticated?'登出店家':'店家登入')+'" title="'+(authenticated?'登出店家':'店家登入')+'"','ma-header-icon');
 const badge=(text,cls='')=>'<span class="ma-badge '+cls+'">'+esc(text)+'</span>';
 const shop=()=>ctx.getShopSettings?.()||state.merchantAdmin.shopSettings||{};
 const fee=()=>state.merchantAdmin.feeConfig||{version:1,rateBps:0,fixedCents:0,recipients:[]};
 function raw(){
  if(dataset==='archive'){
   const seen=new Set(archiveOrders.map(o=>String(o.id)));
   return [...archiveOrders,...(state.orders||[]).map((o,index)=>({...o,id:localReportId(o,index)})).filter(o=>!seen.has(o.id))];
  }
  if(dataset!=='fixtures')return state.orders||[];
  fixtureData ||= C.fixtures(Date.now());
  if(!['deliveryOrders','deliveryMonitor'].includes(page))return fixtureData;
  const demoStages=['new','accepted','preparing','ready','out_for_delivery','done','canceled','pending'];
  return deliveryFixtureData ||= fixtureData.filter(o=>o.mode==='delivery')
    .map((o,index)=>({...o,status:demoStages[index%demoStages.length],refunds:[]}));
 }
 async function loadArchive(force=false){
  if(!stageDashboard||archiveLoading||archiveLoaded&&!force)return;
  archiveLoading=true;archiveError='';if(['reports','refunds'].includes(page))draw();
  try{
   const found=[],seen=new Set();let before='',pages=0;
   do{
    const params=new URLSearchParams({view:'receipts',range:'archive'});if(before)params.set('before',before);
    const response=await fetch('/api/payments/onboarding?'+params,{credentials:'same-origin',cache:'no-store',headers:{'X-Merchant-Store':merchantStore},signal:AbortSignal.timeout(20000)});
    if(!response.ok)throw Error(response.status===401?'店家登入已逾時，請重新登入後讀取。':'訂單紀錄暫時無法讀取。');
    const data=await response.json();if(!Array.isArray(data.receipts))throw Error('訂單資料格式錯誤。');
    for(const o of data.receipts){
     if(!o?.orderId||seen.has(String(o.orderId)))continue;seen.add(String(o.orderId));
     const status=({verified:'new',kitchen_queued:'preparing',simulation_success:'new',completed:'done',paid:'done',canceled:'canceled',cancelled:'canceled',simulation_cancel:'canceled',refunded:'refunded',counter_pending:'pending',pending:'pending',authorized:'pending'})[o.status]||'pending';
     const method=({line_pay:'line',apple_pay:'apple'})[o.method]||o.method||'unknown';
     found.push({id:String(o.orderId),time:o.createdAt,total:o.amount,status,stageStatus:o.status,method,
      mode:['dinein','pickup','delivery'].includes(o.fulfillmentMode)?o.fulfillmentMode:o.table?'dinein':'unknown',lines:(o.items||[]).map(item=>({name:item.label||'商品',qty:item.quantity||1,price:item.unitTwd||0,option:item.option})),
      note:o.note||'',simulation:true,archiveSource:o.source,refundAmount:o.refundAmount||0,refundedAt:o.refundedAt||null});
    }
    pages++;if(pages>1000)throw Error('訂單筆數過多，請縮小匯入範圍。');
    if(data.next&&data.next===before)throw Error('訂單分頁讀取失敗。');
    before=data.next||'';
   }while(before);
   let synced=[];try{synced=await syncReportLocalOrders();}catch(error){archiveError=error.message||'本機訂單同步失敗。';}
   archiveOrders=[...found,...synced.filter(o=>!seen.has(o.id))];archiveLoaded=true;
  }catch(error){archiveError=error.message||'訂單紀錄暫時無法讀取。';archiveLoaded=true;}
  finally{archiveLoading=false;if(opened&&['reports','refunds'].includes(page))draw();}
 }
 const all=()=>raw().map(C.normalizeOrder);
 function rows(){let orders=all();const args={...f};if(f.period==='all')delete args.period;else {try{args.period=C.periodBounds(['today','yesterday'].includes(f.period)?'day':f.period,Date.now()-(f.period==='yesterday'?86400000:0),{weekStart:1,start:f.start,end:f.end});}catch{return [];}}if(args.status==='active'){orders=orders.filter(o=>['new','accepted','preparing','ready','out_for_delivery'].includes(o.status));delete args.status;}else if(args.status==='refundedAny'){orders=orders.filter(o=>o.refundedCents>0);delete args.status;}for(const k of ['mode','status','method'])if(args[k]==='all')delete args[k];return C.filterOrders(orders,args);}
 const select=(key,label,options,val=f[key])=>'<label class="ma-field">'+esc(label)+'<select data-filter="'+key+'">'+options.map(([v,t])=>'<option value="'+esc(v)+'" '+(val===v?'selected':'')+'>'+esc(t)+'</option>').join('')+'</select></label>';
 function periodError(){if(f.period!=='custom')return '';try{C.periodBounds('custom',Date.now(),{start:f.start,end:f.end});return '';}catch{return '<p class="ma-filter-error" role="alert">日期範圍無效：請填寫有效起日與迄日，且起日不可晚於迄日。請修正日期後再查看資料。</p>';}}
 function period(compact=false){const field=select('period','期間',[['all','全部日期'],['today','今天'],['yesterday','昨天'],['week','本週（週一開始）'],['month','本月'],['quarter','本季'],['year','本年'],['custom','自訂日期']]);return (compact?field.replace('class="ma-field">期間','class="ma-field ma-report-period"><span class="ma-report-sr-only">期間</span>'):field)+(f.period==='custom'?'<label class="ma-field">起日<input type="date" data-filter="start" value="'+esc(f.start)+'"></label><label class="ma-field">迄日<input type="date" data-filter="end" value="'+esc(f.end)+'"></label>':'');}
 function notice(){return dataset==='fixtures'?'<div class="ma-notice">固定測試資料，操作只保留於本次頁面；重新整理還原，不影響本機訂單。</div>':'';}
 function cards(s){return '<div class="ma-metrics">'+[['訂單數',s.count,'all',''],['待處理',stageDashboard?rows().filter(o=>o.stageStatus==='counter_pending').length:rows().filter(o=>['new','accepted','preparing','ready','out_for_delivery'].includes(o.status)).length,stageDashboard?'counter_pending':'active',stageDashboard?'櫃臺待收款':'待接單、已接單、製作中與待取／送'],['已完成收入（模擬）',cash(s.completedIncomeCents),'done','依完成訂單計算，非實收'],['退款金額（模擬）',cash(s.refundCents),'refundedAny','含部分退款；非金流退款']].map(([t,n,v,h])=>'<button class="ma-metric" data-ma="metric" data-value="'+v+'"><span>'+t+'</span><strong>'+esc(n)+'</strong><small>'+h+'　查看訂單 ↗</small></button>').join('')+'</div>';}
 function orderList(list){if(!list.length)return '<div class="ma-empty"><h3>這個範圍還沒有訂單</h3><p>可調整篩選，或切換「固定測試資料」體驗操作。測試資料不會覆蓋本機訂單。</p>'+btn('清除篩選','reset')+'</div>';return '<div class="ma-orders '+(view==='cards'?'cards':'')+'">'+list.map(o=>'<button class="ma-order mode-'+esc(o.mode)+'" data-ma="detail" data-id="'+esc(o.id)+'"><span class="ma-order-id"><b>#'+esc(o.id)+'</b><small>'+dt(o.createdAt)+'</small></span><span>'+badge(modes[o.mode]||'未指定',o.mode)+' '+badge(statuses[o.status]||o.status)+'</span><span class="ma-order-payment">'+esc(methods[o.method]||o.method||'付款方式待確認')+'<small>'+((o.lines||[]).length)+' 項商品 · '+esc(o.source==='simulation'?'模擬':'本機未核實')+'</small></span><strong>'+cash(o.totalCents)+'</strong><span aria-hidden="true">→</span></button>').join('')+'</div>';}
 function modeCounts(list){const counts=[['dinein','內用'],['pickup','自取'],['delivery','外送']];const unknown=list.filter(o=>!['dinein','pickup','delivery'].includes(o.mode)).length;return '<div class="ma-mode-counts" aria-label="目前期間訂單類型數"><small>目前期間</small>'+counts.map(([v,t])=>btn(t+' <b>'+list.filter(o=>o.mode===v).length+'</b>','mode-drill','data-value="'+v+'"','mode-'+v)).join('')+(unknown?btn('未指定 <b>'+unknown+'</b>','mode-drill','data-value="unknown"'):'')+'</div>';}
 function kitchen(){return '<section class="ma-panel"><h2>本機訂單製餐進度</h2>'+
   btn('查看本機製餐進度','kitchen','','ma-kitchen-launch')+'</section>';}
 const deliveryTabs=[
   ['incoming','待接單',['new','pending']],
   ['preparation','備餐中',['accepted','preparing']],
   ['handoff','待取餐',['ready']],
   ['delivery','運送中',['out_for_delivery']],
   ['history','訂單記錄',['done','canceled','refunded']]
 ];
 const deliveryNext={new:['accepted','接單'],accepted:['preparing','開始製餐'],preparing:['ready','完成備餐'],
   ready:['out_for_delivery','外送員已取餐'],out_for_delivery:['done','確認送達']};
 function deliveryName(o){return o.ship?.name||o.contact?.name||o.customerName||'未提供';}
 function deliveryEta(value){
  const minutes=Math.ceil((Number(value)-Date.now())/60000);
  return minutes>0?'距離預計取餐 '+minutes+' 分鐘':minutes===0?'已到預計取餐時間':'超過預計取餐時間 '+(-minutes)+' 分鐘';
 }
 function deliveryItems(o){
  const lines=o.lines||o.items||[];
  return '<ul class="ma-delivery-items">'+lines.map(line=>'<li><b>'+esc(line.qty??line.quantity??1)+' × '+esc(line.name||line.label||'餐點')+'</b>'+
    (line.option?'<small>'+esc([global.CoffeeDrinkToppings.servingOption(line.option,line.serving),global.CoffeeDrinkToppings.servingLabel(line.serving)].filter(Boolean).join(' · '))+'</small>':'')+
    ([line.spice,line.note].filter(Boolean).length?'<span class="ma-delivery-note">'+[line.spice,line.note].filter(Boolean).map(esc).join(' · ')+'</span>':'')+'</li>').join('')+'</ul>';
 }
 function deliveryDetails(o){
  const customerNote=o.note||o.ship?.note;
  return '<div class="ma-delivery-details"><dl><div><dt>顧客</dt><dd>'+esc(deliveryName(o))+'</dd></div>'+
    (o.ship?.address?'<div><dt>配送地址</dt><dd>'+esc(o.ship.address)+'</dd></div>':'')+
    '<div><dt>配送員</dt><dd>'+esc(o.courier?.name||o.courierName||'未指派')+'</dd></div></dl>'+
    (customerNote?'<p class="ma-delivery-note"><strong>顧客備註</strong> '+esc(customerNote)+'</p>':'')+deliveryItems(o)+'</div>';
 }
 function deliveryOrderCard(o){
  const action=deliveryNext[o.status],eta=Number.isFinite(o.prepReadyAt)?o.prepReadyAt:null;
  const courier=C.courierContact(o.courier);
  const contact=action?'<details><summary>編輯外送員資料</summary>'+
    '<form data-form="delivery-courier" data-id="'+esc(o.id)+'">'+
    '<label>外送員姓名<input name="name" maxlength="50" required value="'+esc(courier.name||o.courierName||'')+'"></label>'+
    '<label>聯絡電話<input name="phone" type="tel" maxlength="30" required value="'+esc(courier.phone)+'"></label>'+
    '<label>頭像網址（選填）<input name="avatar" type="url" maxlength="500" placeholder="https://" value="'+esc(courier.avatar)+'"></label>'+
    '<button class="ma-button">儲存外送員資料</button></form></details>':'';
  return '<article class="ma-delivery-card"><header><div><h2>#'+esc(o.id)+'</h2><small>'+dt(o.createdAt)+'</small></div>'+
    badge(statuses[o.status]||o.status,'mode-delivery')+'</header>'+deliveryDetails(o)+contact+
    '<footer><strong>'+cash(o.totalCents)+' 訂單總額</strong>'+
    (['new','accepted','preparing'].includes(o.status)?'<form data-form="delivery-eta" data-id="'+esc(o.id)+'"><label>備餐時間（分鐘）'+
      '<input type="number" name="minutes" required min="1" max="180" inputmode="numeric"></label><button class="ma-button">設定</button></form>':'')+
    (eta!==null&&['new','accepted','preparing'].includes(o.status)?'<small data-delivery-eta="'+eta+'">'+deliveryEta(eta)+'</small>':'')+
    (action?btn(action[1],'delivery-progress','data-id="'+esc(o.id)+'" data-status="'+esc(o.status)+'"','ma-delivery-action'):'')+
    btn('查看訂單明細','detail','data-id="'+esc(o.id)+'"')+'</footer></article>';
 }
 function deliveryHistoryTime(o){
  const closedAt=o.audit.findLast(event=>event.type==='status'&&event.to===o.status)?.at;
  return closedAt??o.createdAt;
 }
 function deliveryHistoryRow(o){
  return '<details class="ma-delivery-history-row"><summary><span>'+badge(statuses[o.status]||o.status)+
    '<small>'+dt(deliveryHistoryTime(o))+'</small></span><b>#'+esc(o.id)+'</b><span>'+esc(deliveryName(o))+'</span>'+
    '<strong>'+cash(o.totalCents)+'</strong><span>'+esc(o.courier?.name||o.courierName||'未指派')+'</span></summary>'+
    '<p>訂單建立時間 '+dt(o.createdAt)+'</p>'+deliveryDetails(o)+'</details>';
 }
 function deliveryOrders(){
  const history=deliveryTab==='history', statusesForTab=deliveryTabs.find(([id])=>id===deliveryTab)[2];
  const time=history?deliveryHistoryTime:o=>o.createdAt;
  const list=all().filter(o=>o.mode==='delivery').sort((a,b)=>(time(b)??0)-(time(a)??0));
  const filtered=list.filter(o=>statusesForTab.includes(o.status)&&(!history||!deliveryDate||
    (Number.isFinite(time(o))&&deliveryCalendar.format(time(o))===deliveryDate)));
  return '<section class="ma-delivery-desk" aria-label="外送接單"><div class="ma-delivery-tabs" role="group" aria-label="外送訂單狀態">'+
    deliveryTabs.map(([id,title,states])=>btn(title+' <span>'+list.filter(o=>states.includes(o.status)).length+'</span>',
      'delivery-tab','data-value="'+id+'" aria-pressed="'+(deliveryTab===id)+'"')).join('')+'</div>'+
    (history?'<div class="ma-delivery-history-tools"><label>訂單日期 <input type="date" data-delivery-date value="'+esc(deliveryDate)+'"></label>'+
      (deliveryDate?btn('顯示全部日期','delivery-all-dates'):'')+'</div>':'')+
    (filtered.length?(history?'<div class="ma-delivery-history"><div class="ma-delivery-history-heading" aria-hidden="true"><span>狀態與時間</span><span>訂單</span><span>顧客</span><span>金額</span><span>配送員</span></div>'+filtered.map(deliveryHistoryRow).join('')+'</div>':
      '<div class="ma-delivery-cards">'+filtered.map(deliveryOrderCard).join('')+'</div>'):
      '<div class="ma-empty"><h2>目前沒有這個狀態的外送訂單</h2><p>'+(dataset==='local'?'可切換「固定測試資料」試走外送接單流程。':'可切換其他訂單狀態。')+'</p></div>')+'</section>';
 }
 const deliveryStatusAt=(order,status)=>order.audit.findLast(event=>event.type==='status'&&event.to===status)?.at;
 function courierTracking(order){
  const courier=C.courierContact(order.courier??{name:order.courierName,phone:order.courierPhone});
  const picked=deliveryStatusAt(order,'out_for_delivery'),delivered=deliveryStatusAt(order,'done');
  const address=order.ship?.address||order.delivery?.address||'尚未提供';
  return '<dl class="ma-courier-facts"><div><dt>預計取餐</dt><dd>'+ (Number.isFinite(order.prepReadyAt)?dt(order.prepReadyAt):'尚未設定')+'</dd></div>'+
   '<div><dt>實際取餐</dt><dd>'+(picked?dt(picked):'尚未取餐')+'</dd></div>'+
   '<div><dt>送達時間</dt><dd>'+(delivered?dt(delivered):'尚未送達')+'</dd></div>'+
   '<div><dt>外送員距離</dt><dd>尚未串接定位</dd></div>'+
   '<div><dt>外送員</dt><dd>'+esc(courier.name||'未指派')+'</dd></div>'+
   '<div><dt>聯繫電話</dt><dd>'+esc(courier.phone||'尚未提供')+'</dd></div>'+
   '<div class="ma-courier-address"><dt>外送地址</dt><dd>'+esc(address)+'</dd></div></dl>';
 }
 function courierMonitorCard(order){
  const courier=C.courierContact(order.courier??{name:order.courierName,phone:order.courierPhone});
  return '<article class="ma-courier-monitor-card"><button type="button" class="ma-courier-open" data-ma="detail" data-id="'+esc(order.id)+'" aria-label="查看外送訂單 '+esc(order.id)+'">'+
   '<span class="ma-courier-heading"><strong>#'+esc(order.id)+'</strong>'+badge(statuses[order.status]||order.status,'mode-delivery')+'</span>'+courierTracking(order)+
   '<span class="ma-courier-open-hint">查看當筆訂單 →</span></button>'+
   (courier.phone?'<div class="ma-courier-contact"><a href="tel:'+esc(courier.phone)+'" aria-label="致電外送員 '+esc(courier.name||'')+'">致電</a><a href="sms:'+esc(courier.phone)+'" aria-label="傳簡訊給外送員 '+esc(courier.name||'')+'">簡訊</a></div>':'')+'</article>';
 }
 function deliveryMonitor(){
  const time=value=>{const parsed=new Date(value).getTime();return Number.isFinite(parsed)?parsed:0;};
  const orders=all().filter(order=>order.mode==='delivery');
  const active=orders.filter(order=>['ready','out_for_delivery'].includes(order.status));
  const recent=orders.filter(order=>order.status==='done').sort((a,b)=>time(deliveryStatusAt(b,'done')||b.createdAt)-time(deliveryStatusAt(a,'done')||a.createdAt)).slice(0,10);
  const visible=[...active,...recent].sort((a,b)=>time(b.createdAt)-time(a.createdAt));
  return '<section class="ma-courier-monitor" aria-label="外送員監控"><p class="ma-muted">顯示此瀏覽器的外送訂單與店家操作時間。距離需要外送員定位，目前尚未串接；簡訊按鍵會開啟本機簡訊程式，不會由平台自動發送。</p>'+
   '<div class="ma-courier-counts"><span>待取餐 <strong>'+active.filter(order=>order.status==='ready').length+'</strong></span><span>配送中 <strong>'+active.filter(order=>order.status==='out_for_delivery').length+'</strong></span><span>最近送達 <strong>'+recent.length+'</strong></span></div>'+
   (visible.length?'<div class="ma-courier-monitor-grid">'+visible.map(courierMonitorCard).join('')+'</div>':'<div class="ma-empty"><h3>目前沒有待取餐或配送中的訂單</h3><p>可在「外送接單」查看其他訂單狀態。</p></div>')+'</section>';
 }
 async function mountStageDeliveryMonitor(target){
  if(!target)return;
  let maps=[];
  const refresh=async()=>{
   if(!target.isConnected)return;
   try{
    const response=await fetch('/api/payments/onboarding?view=kitchen',{credentials:'same-origin',cache:'no-store',headers:{'X-Merchant-Store':merchantStore}});
    if(!response.ok)throw Error();
    const data=await response.json();
    const courierResponse=await fetch('/api/payments/cash/delivery-demo?action=couriers',{credentials:'same-origin',cache:'no-store',headers:{'X-Merchant-Store':merchantStore}});
    const couriers=courierResponse.ok?(await courierResponse.json()).couriers||[]:[];
    const orders=(data.orders||[]).filter(order=>order.fulfillment?.mode==='delivery').slice(0,20);
    const tracked=await Promise.all(orders.map(async order=>{
     const result=await fetch('/api/payments/cash/delivery-demo?action=status&orderId='+encodeURIComponent(order.orderId),{credentials:'same-origin',cache:'no-store',headers:{'X-Merchant-Store':merchantStore}});
     return {order,task:result.ok?(await result.json()).task:null};
    }));
    if(!target.isConnected)return;
    const labels={offered:'待外送員接單',accepted:'外送員已接單',assigned:'已指派',picked_up:'已取餐',delivering:'配送中',delivered:'已送達'};
    maps.forEach(map=>map.destroy());maps=[];
    target.innerHTML='<h2>跨手機測試外送訂單</h2><p class="ma-muted">店家可指派平台測試帳號；外送員從固定入口接單。照片僅供店家備查。</p><p><a href="/courier/" target="_blank" rel="noopener noreferrer">外送員固定登入入口</a></p>'+ (tracked.length?tracked.map(({order,task})=>{
      const position=Number.isFinite(task?.latitude)&&Number.isFinite(task?.longitude)?'<a target="_blank" rel="noopener noreferrer" href="https://www.openstreetmap.org/?mlat='+task.latitude+'&mlon='+task.longitude+'#map=16/'+task.latitude+'/'+task.longitude+'">查看外送員最新位置</a>':'位置尚未分享';
      return '<article class="ma-panel"><h3>訂單 #'+esc(order.ticket||order.orderId)+'</h3><p>配送進度：'+esc(labels[task?.status]||'尚未指派')+(task?.courierPhone?' · '+esc(task.courierPhone):'')+'</p><p>送達地址：'+esc(order.fulfillment.address||'—')+'</p>'+(Number.isFinite(task?.latitude)&&Number.isFinite(task?.longitude)?'<div data-stage-courier-map="'+esc(order.orderId)+'" style="height:220px;margin:8px 0;border-radius:12px;overflow:hidden;background:#e2ebe2"></div>':'')+'<p>'+position+'</p>'+(order.status==='kitchen_queued'&&!task?.courierPhone&&couriers.length?'<label>指派外送員 <select data-courier-select="'+esc(order.orderId)+'">'+couriers.map(courier=>'<option value="'+esc(courier.phone)+'">'+esc(courier.name)+' · '+esc(courier.phone)+'</option>').join('')+'</select></label><button type="button" data-courier-assign="'+esc(order.orderId)+'">派單</button>':order.status==='kitchen_queued'&&!task?.courierPhone?'<button type="button" data-courier-link="'+esc(order.orderId)+'">產生一次性測試連結</button>':'')+(order.status!=='kitchen_queued'?'<p>確認現金收款後可指派外送員。</p>':'')+(task?.photoAvailable?'<button type="button" data-courier-proof="'+esc(order.orderId)+'">查看送達前照片</button><div data-courier-proof-view="'+esc(order.orderId)+'"></div>':'')+'</article>';
    }).join(''):'<p>目前沒有測試外送訂單。</p>');
    for(const {order,task} of tracked){
     if(!Number.isFinite(task?.latitude)||!Number.isFinite(task?.longitude))continue;
     const canvas=target.querySelector('[data-stage-courier-map="'+order.orderId+'"]');if(!canvas)continue;
     const point={latitude:task.latitude,longitude:task.longitude,kind:'courier',label:'外送員最新位置'};
     void global.CoffeeStreetMap?.mount(canvas,{center:point,example:true,compact:true,showRadius:false}).then(map=>{
      if(!target.isConnected||!canvas.isConnected){map.destroy();return;}
      maps.push(map);map.setNavigation({points:[point]});
     }).catch(()=>{canvas.textContent='地圖暫時無法載入。';});
    }
   }catch{if(target.isConnected)target.textContent='暫時無法讀取跨手機外送訂單。';}
  };
  target.addEventListener('click',async event=>{
   const offer=event.target.closest('[data-courier-assign]');
   if(offer&&target.contains(offer)){
    const phone=target.querySelector('[data-courier-select="'+offer.dataset.courierAssign+'"]')?.value;
    if(!phone)return;
    try{const response=await fetch('/api/payments/cash/delivery-demo?action=assign',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','X-Merchant-Store':merchantStore},body:JSON.stringify({orderId:offer.dataset.courierAssign,phone})});if(!response.ok)throw Error();ctx.toast('已派單給外送員');void refresh();}catch{ctx.toast('派單未完成，請再試一次');}
    return;
   }
   const assign=event.target.closest('[data-courier-link]');
   if(assign&&target.contains(assign)){
    try{
     const response=await fetch('/api/payments/cash/delivery-demo?action=link',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','X-Merchant-Store':merchantStore},body:JSON.stringify({orderId:assign.dataset.courierLink})});
     if(!response.ok)throw Error();const {link}=await response.json();
     if(navigator.share)await navigator.share({title:'嘉恩咖啡外送員測試任務',url:link});
     else{await navigator.clipboard.writeText(link);ctx.toast('外送員測試連結已複製，可傳給外送員手機');}
    }catch{ctx.toast('外送員連結未完成，請再試一次');}
    return;
   }
   const button=event.target.closest('[data-courier-proof]');if(!button||!target.contains(button))return;
   const response=await fetch('/api/payments/cash/delivery-demo?action=status&photo=1&orderId='+encodeURIComponent(button.dataset.courierProof),{credentials:'same-origin',cache:'no-store',headers:{'X-Merchant-Store':merchantStore}});
   if(!response.ok)return;
   const {photo}=await response.json(),view=target.querySelector('[data-courier-proof-view="'+button.dataset.courierProof+'"]');
   if(view&&photo){const image=document.createElement('img');image.src=photo;image.alt='外送員上傳的送達前照片';image.style.cssText='display:block;max-width:100%;max-height:260px;object-fit:contain;margin-top:10px;border-radius:10px';view.replaceChildren(image);}
  });
  void refresh();const timer=setInterval(()=>{if(!target.isConnected){clearInterval(timer);maps.forEach(map=>map.destroy());return;}void refresh();},10000);
 }
 function refreshDeliveryClocks(){
  for(const node of root.querySelectorAll('[data-delivery-eta]'))node.textContent=deliveryEta(node.dataset.deliveryEta);
 }
 function advanceDelivery(id,expected){
  const order=all().find(o=>o.id===id&&o.mode==='delivery');
  const next=deliveryNext[expected]?.[0];
  if(!order||order.status!==expected||!next)return;
  try{
   persistOrder(C.transition(order,next,{actor:'本機管理人',reason:'外送接單'}),false);
   ctx.toast('已更新外送訂單進度');
  }catch(error){ctx.toast(error.message);}
 }
 function overview(){let list=rows(),s=C.summarize(list,fee());return '<div class="ma-toolbar">'+period()+btn('檢視報表','page','data-page="reports"')+'</div>'+periodError()+cards(s)+modeCounts(list)+'<div class="ma-two"><section class="ma-panel"><div class="ma-section-title"><h2>最近訂單</h2>'+btn('全部訂單','page','data-page="orders"')+'</div>'+orderList(list.slice(0,6))+'</section><section class="ma-panel"><p class="ma-eyebrow">PAYMENT STATUS</p><h2>款項仍待核實</h2><div class="ma-ledger"><span>實收金額</span><b>待串接</b><span>已撥款</span><b>待串接</b><span>入帳金額</span><b>待串接</b></div><p class="ma-muted">訂單成立、現金選項與完成狀態，都不代表款項已收到。</p>'+btn('前往對帳明細','page','data-page="settlement"')+'</section></div>';}
 function orders(){return '<div class="ma-tabs" role="group" aria-label="訂單類型">'+[['all','全部'],['dinein','內用'],['delivery','外送']].map(([v,t])=>btn(t,'mode','data-value="'+v+'" aria-pressed="'+(f.mode===v)+'"',f.mode===v?'active':'')).join('')+'<span class="ma-tab-gap"></span>'+btn('自取','mode','data-value="pickup" aria-pressed="'+(f.mode==='pickup')+'"',f.mode==='pickup'?'active':'')+'</div><div class="ma-toolbar">'+period()+select('status','訂單狀態',[['all','全部狀態'],['active','全部待處理'],['refundedAny','有退款（含部分）'],...Object.entries(statuses)])+select('method','付款方式',[['all','全部付款方式'],...Object.entries(methods)])+select('sort','時間排序',[['desc','新 → 舊'],['asc','舊 → 新']])+'<label class="ma-field ma-grow">訂單編號<input data-filter="query" value="'+esc(f.query)+'" placeholder="搜尋訂單編號"></label>'+btn(view==='list'?'卡片檢視':'列表檢視','view')+'</div>'+periodError()+'<p class="ma-muted">'+rows().length+' 筆 · 依訂單日期與時間排序 · 淡綠為內用，淡橙為外送，自取獨立標示</p>'+orderList(rows());}
 function ledger(list){return '<div class="ma-table-wrap"><table><thead><tr><th>訂單／日期</th><th>原額</th><th>退款</th><th>淨銷售</th><th>費用估算</th><th>預估淨額</th><th>已撥／入帳</th></tr></thead><tbody>'+list.map(o=>{const v=C.calculate(o,fee());return '<tr><td>'+btn('#'+esc(o.id),'detail','data-id="'+esc(o.id)+'"')+'<small>'+dt(o.createdAt)+'</small></td>'+['grossCents','refundCents','netSalesCents','feeCents','estimatedNetCents'].map(k=>'<td>'+cash(v[k])+'</td>').join('')+'<td>待串接</td></tr>';}).join('')+'</tbody></table>'+(list.length?'':'<p class="ma-empty">尚無符合期間的明細</p>')+'</div>';}
 function reports(){
  const s=C.summarize(rows(),fee());
  const archiveStatus=archiveLoading?'正在讀取訂單…':archiveError?esc(archiveError):'';
  const reloadIcon='<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.35 5.65"/><path d="M20 4v7h-7"/></svg>';
  return '<div class="ma-toolbar ma-report-toolbar">'+
   (stageDashboard?'<span class="ma-report-status" role="status">'+archiveStatus+'</span>'+btn(reloadIcon,'reload-archive',(archiveLoading?'disabled ':'')+'aria-label="'+(archiveLoading?'讀取中':'重新讀取')+'" title="重新讀取"','ma-report-reload'):'')+
   period(true)+btn('匯出','csv','aria-label="匯出目前範圍 CSV"')+'</div>'
+periodError()+cards(s)+'<section class="ma-panel"><h2>財務摘要</h2><div class="ma-summary">'+[['訂單原額',s.grossCents],['退款',s.refundCents],['淨銷售',s.netSalesCents],['費用估算',s.feeCents],['預估淨額',s.estimatedNetCents],['折扣總額',s.discountCents],['顧客配送費',s.deliveryCustomerCents],['商家配送費',s.deliveryMerchantCents],['配送員費用',s.deliveryCourierCents]].map(([k,v])=>'<div><small>'+k+'</small><strong>'+cash(v)+'</strong></div>').join('')+'</div><p class="ma-muted">'+s.count+' 筆訂單；取消 '+s.canceledCount+' 筆；資料異常 '+s.invalidCount+' 筆。實收、已撥款與入帳尚未串接，不以零元代替未知。週報以週一為起始日。</p></section>'+paymentBreakdown(rows())+'<section class="ma-panel"><h2>可追溯訂單明細</h2>'+ledger(rows())+'</section>';}
 function paymentBreakdown(list){const groups=new Map();for(const o of list){const k=o.method||'unknown';if(!groups.has(k))groups.set(k,[]);groups.get(k).push(o);}return '<section class="ma-panel"><h2>付款方式分布</h2><p class="ma-muted">依訂單選擇的付款方式分組。已完成金額僅為模擬估算，不能視為實收。</p><div class="ma-table-wrap"><table><thead><tr><th>付款方式</th><th>訂單數</th><th>已完成數</th><th>已完成金額（模擬估算）</th><th>實收</th></tr></thead><tbody>'+[...groups].map(([k,orders])=>{const a=C.summarize(orders);return '<tr><td>'+btn(esc(methods[k]||k),'payment-drill','data-method="'+esc(k)+'"')+'</td><td>'+a.count+'</td><td>'+a.completedCount+'</td><td>'+cash(a.completedIncomeCents)+'</td><td>待串接</td></tr>';}).join('')+'</tbody></table>'+(list.length?'':'<p class="ma-muted">目前範圍尚無資料。</p>')+'</div></section>';}
 function readFeeDraft(form){const d=new FormData(form),current=feeDraft||structuredClone(fee());return {version:current.version,rateBps:Math.round(Number(d.get('rate'))*100),fixedCents:Math.round(Number(d.get('fixed'))*100),recipients:current.recipients.map((r,i)=>({id:r.id,name:String(d.get('recipientName'+i)||'').trim(),shareBps:Math.round(Number(d.get('recipientShare'+i))*100)}))};}
 function delivery(){if(feeDraft&&feeDraft.version!==fee().version)feeDraft=null;const v=feeDraft||(feeDraft=structuredClone(fee()));return '<div class="ma-two"><section class="ma-panel"><h2>配送方式</h2>'+[['商家自送','self','本機設定，未連接派單'],['平台外送','platform','待串接外送平台'],['第三方配送','third-party','待串接物流服務']].map(([t,k,d])=>'<div class="ma-method"><b>'+t+'</b>'+badge('待串接')+'<p>'+d+'</p></div>').join('')+'</section><section class="ma-panel"><p class="ma-eyebrow">FEE RULE · V'+esc(fee().version)+'</p><h2>未來訂單費率草稿</h2><p class="ma-muted">儲存會建立新版本。既有訂單保留原費率快照，不回溯重算。這是本機試算，不是支付服務設定。</p><form data-form="fee"><label class="ma-field">手續費百分比<input name="rate" type="number" min="0" max="100" step="0.01" required value="'+v.rateBps/100+'"></label><label class="ma-field">每單固定費用（元）<input name="fixed" type="number" min="0" step="0.01" required value="'+v.fixedCents/100+'"></label><div class="ma-section-title"><h3>分帳對象</h3>'+btn('新增對象','add-recipient')+'</div><p class="ma-muted">可新增多位對象，比例合計不得超過 100%。既有對象 ID 保持不變；未分配比例保留為商家餘額。</p><div class="ma-recipients">'+v.recipients.map((r,i)=>'<fieldset class="ma-recipient"><legend>對象 '+(i+1)+'</legend><small>識別碼：'+esc(r.id)+'</small><label class="ma-field">名稱<input name="recipientName'+i+'" maxlength="60" required value="'+esc(r.name||'')+'"></label><label class="ma-field">分帳比例 %（扣費後）<input name="recipientShare'+i+'" type="number" min="0" max="100" step="0.01" required value="'+r.shareBps/100+'"></label>'+btn('移除此對象','remove-recipient','data-index="'+i+'"')+'</fieldset>').join('')+'</div>'+(v.recipients.length?'':'<p class="ma-muted">目前沒有分帳對象。扣費後金額保留為商家餘額。</p>')+'<button class="ma-button active" type="submit">儲存新版本草稿</button></form></section></div>';}
 function settlement(){return '<div class="ma-toolbar">'+period()+btn('匯出對帳 CSV','csv')+'</div>'+periodError()+'<div class="ma-notice">尚無支付服務連線。結算批次、實際扣費、撥款與銀行入帳均為未知；以下只供訂單試算與追溯。</div><section class="ma-panel"><h2>結算與退款調整</h2>'+ledger(rows())+'</section><section class="ma-panel"><h2>分帳試算依據</h2><p>目前草稿 v'+esc(fee().version)+' · '+fee().rateBps/100+'% + '+cash(fee().fixedCents)+'／單</p><p class="ma-muted">點擊任一訂單查看該筆費率快照、分帳及退款歷程。估算不等於已撥款。</p><div class="ma-ledger"><span>支付結算批次</span><b>待串接</b><span>實際撥款差異</span><b>無資料</b><span>銀行對帳</span><b>待串接</b></div></section>';}
 function enabledDrinkToppings(){
  return Object.fromEntries(ctx.menu.filter(dish=>global.CoffeeDrinkToppings.toppingsEnabled(dish,state)).map(dish=>[dish.id,true]));
 }
 function products(){
  const list=ctx.menu.filter(p=>!productSearch||p.name.toLowerCase().includes(productSearch.toLowerCase()));
  const categories=global.RESTAURANT_CATALOG.categories;
  const first=categories.find(group=>group.subcategories.length);
  return '<section class="ma-panel"><div data-ma-product-list><h2>商品管理</h2>'+
   '<details class="ma-product-create"><summary>＋ 新增商品</summary><form class="meal-form" data-form="product-add">'+
   '<label>分類<select name="category" required>'+categories.filter(group=>group.subcategories.length).map(group=>
    '<option value="'+esc(group.name)+'">'+esc(global.categoryDisplayName(group.name))+'</option>').join('')+'</select></label>'+
   '<label>子分類<select name="subcategory" required>'+(first?first.subcategories.map(item=>'<option value="'+esc(item.name)+'">'+esc(global.subcategoryDisplayName(first.name,item.name))+'</option>').join(''):'')+'</select></label>'+
   '<label>商品名稱<input name="name" maxlength="60" required></label><label>價格（NT$）<input name="price" type="number" min="1" max="100000" step="1" required></label>'+
   '<label>商品介紹<textarea name="desc" maxlength="240" rows="2"></textarea></label><label>商品照片<input name="image" type="file" accept="image/png,image/jpeg,image/webp"></label>'+
   '<button type="submit" class="btn primary">儲存新商品</button><p role="status"></p></form></details>'+
   '<label class="ma-field">搜尋商品<input data-product-search value="'+esc(productSearch)+'" placeholder="輸入商品名稱"></label><p class="ma-muted">'+list.length+' 項商品；可新增、編輯或刪除。</p><div class="ma-products">'+list.map(p=>{
   const available=state.merchantAdmin.availability?.[p.id]||p.availability||'available';
   const toppings=global.CoffeeDrinkToppings.canTop(p)?'<label class="coffee-delivery-switch"><input type="checkbox" role="switch" data-drink-toppings="'+esc(p.id)+
    '" aria-label="'+esc(p.name)+'開放加料" '+(global.CoffeeDrinkToppings.toppingsEnabled(p,state)?'checked':'')+'>開放加料</label>':'';
   return '<div class="ma-product"><div><b>'+esc(p.name)+'</b><small>'+esc(p.cat||'')+'</small>'+toppings+'</div>'+
    '<select aria-label="'+esc(p.name)+'販售狀態" data-availability="'+esc(p.id)+'">'+[['available','販售中'],['soldOut','已售完'],['unlisted','已下架']]
     .map(([value,label])=>'<option value="'+value+'" '+(available===value?'selected':'')+'>'+label+'</option>').join('')+'</select>'+
    btn('編輯','edit-product','data-id="'+esc(p.id)+'"')+btn('刪除','delete-product','data-id="'+esc(p.id)+'"')+'</div>';
  }).join('')+'</div></div><section class="meal-inline-host" data-ma-product-editor hidden></section></section>';
 }
 function shopSettings(){const s=shop();return '<section class="ma-panel"><h2>店家營業設定</h2><form data-form="shop"><label class="ma-field">營業狀態<select name="businessStatus">'+[['open','營業中'],['paused','暫停接單'],['closed','休息中']].map(([v,t])=>'<option value="'+v+'" '+(s.businessStatus===v?'selected':'')+'>'+t+'</option>').join('')+'</select></label><label class="ma-field">營業時段（顯示用）<input name="hours" maxlength="200" value="'+esc(s.hours||'')+'" placeholder="09:00–19:00"></label><label class="ma-field">公休日／特殊休假<textarea name="holidays" maxlength="500" placeholder="YYYY-MM-DD，多個日期以逗號分隔">'+esc(s.holidays||'')+'</textarea></label><label class="ma-field">暫停至（台灣時間）<input type="datetime-local" name="pauseUntil" value="'+esc(s.pauseUntil||'')+'"></label><label class="ma-field coffee-delivery-switch"><input type="checkbox" role="switch" name="pickupEnabled" '+(s.pickupEnabled!==false?'checked':'')+'>開放自取</label><label class="ma-field coffee-delivery-switch"><input type="checkbox" role="switch" name="deliveryEnabled" '+(s.deliveryEnabled!==false?'checked':'')+'>開放外送</label><button class="ma-button active" type="submit">儲存店家設定</button></form><p class="ma-muted">儲存後同步店家草稿，發布後顧客端套用最新設定。</p></section>';}
 function people(){const events=[...(state.merchantAdmin.audit||[]),...all().flatMap(o=>(o.audit||[]).map(a=>({...a,orderId:o.id})))].sort((a,b)=>new Date(b.at)-new Date(a.at));return '<div class="ma-two"><section class="ma-panel"><h2>角色範圍示意</h2><p class="ma-muted">以下是角色設計預覽，不是已啟用的身分驗證或權限限制。</p>'+[['管理人','店家、商品、報表與費率'],['接單人員','訂單處理與製作狀態'],['財務人員','報表、退款與對帳檢視']].map(([t,d])=>'<div class="ma-method"><b>'+t+'</b><p>'+d+'</p></div>').join('')+btn('新增正式使用者（待後端）','none','disabled')+'<h2>顧客資料</h2><p class="ma-muted">僅在訂單明細顯示遮罩聯絡資訊。尚無會員或顧客資料庫。</p>'+btn('管理顧客（待後端）','none','disabled')+'<details class="ma-platform-boundary"><summary>進階管理</summary><p class="ma-muted">平台管理為獨立入口，與此商家工作台分開。目前尚未建立平台後端或跨店管理權限。</p>'+btn('平台管理（尚未串接）','none','disabled')+'</details></section><section class="ma-panel"><h2>本機通知與操作記錄</h2><p class="ma-muted">只顯示本機紀錄，不會向員工或顧客發送推播、簡訊或 Email。</p>'+all().filter(o=>['new','pending'].includes(o.status)).map(o=>'<div class="ma-event">'+btn('#'+esc(o.id),'detail','data-id="'+esc(o.id)+'"')+' '+esc(statuses[o.status])+'</div>').join('')+(events.length?events.map(a=>'<div class="ma-event"><b>#'+esc(a.orderId||'店家設定')+' · '+esc(a.action||a.type||a.to||'狀態更新')+'</b><small>'+dt(a.at)+' · '+esc(a.actor||'本機管理人')+'</small><p>'+esc(a.reason||'')+'</p></div>').join(''):'<p class="ma-muted">尚無本機操作記錄。</p>')+'</section></div>';}
 const templateModules=()=>[
  ['studio','整體版型與首頁編排'],
  ['brand',null,'店名與品牌內容'],
  ['builder','模組庫與備份'],
  ['coverModes','取餐方式圖示與文字外觀'],
  ['carousel',null,'完整輪播照片與文案'],
  ['meal',null,'餐點照片、文字與價格'],
  ['products',null,'商品管理與新增餐點'],
  ['category',null,'分類名稱與圖示'],
  ...(global.skewers?[['skewer',null,'串燒分類、品項與價格']]:[]),
 ];
 function uls(){return '<div class="ma-uls-editor" data-ma-uls></div>';}
 const ulsQuickTabs=[
  ['cover','輪播預覽'],['meal','餐點預覽'],['product','點餐詳情'],['activity','活動'],
  ['copy','首頁漸層設定'],['detail','下方點餐面板底色'],['map','地圖'],['menu','菜單'],
  ['receipt','訂單'],['user','我的'],['live','直播間']
 ];
 const defaultUlsQuickTabs=ulsQuickTabs.slice(0,6).map(([id])=>id);
 function mountUlsPanels(studio){
  studio.ulsAbort=new AbortController();
  const header=studio.querySelector('.ul-studio-header');
  const save=header.querySelector('[data-ul-save]');
  const restore=header.querySelector('[data-ul-restore]');
  const history=header.querySelector('[data-ul-history-open]');
  const publish=document.createElement('button');
  publish.type='button';
  publish.dataset.ma='uls-publish';
  publish.className='btn secondary';
  publish.classList.add('ul-header-cloud-action');
  publish.innerHTML='<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 18H5a4 4 0 0 1-.2-8A7 7 0 0 1 18 8.5a4.7 4.7 0 0 1 1 9.3H17"/><path d="M12 20v-9m0 0-3 3m3-3 3 3"/></svg>';
  publish.setAttribute('aria-label','發布到雲端');
  publish.title='發布到雲端';
  const quickActions=document.createElement('div');
  quickActions.className='ul-header-quick-actions';
  quickActions.setAttribute('role','group');
  quickActions.setAttribute('aria-label','版面動作');
  header.prepend(quickActions);
  quickActions.append(save,publish,history,restore);
  save.classList.add('ul-header-icon-action');
  restore.classList.add('ul-header-icon-action');
  save.innerHTML='<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 3h14l3 3v15H3V3h1Z"/><path d="M7 3v6h10V3M7 21v-8h10v8"/></svg>';
  restore.innerHTML='<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9V4m0 5h5M4 9a8 8 0 1 1-1 5"/></svg>';
  history.classList.add('ul-header-icon-action');
  history.textContent='版本';
  history.setAttribute('aria-label','選擇歷史版本');
  history.title='選擇歷史版本';
  save.setAttribute('aria-label','儲存版面');
  save.title='儲存版面';
  restore.setAttribute('aria-label','復原上一個動作');
  restore.title='復原上一個動作';
  const {showModule,refreshCategoryPreview,refreshMenuPreview,previewActivity,previewMapMarkers,previewShopCard,mountProductManager,
   previewRewardStamp,previewLiveOrderButton,previewCheckoutBar}=mountUlsMealPreview(studio);
  studio.querySelector('.ul-preview-toolbar').prepend(quickActions);
  restore.onclick=()=>studio.ulsUndo?.undo();
  studio.addEventListener('toggle',event=>{
    const active=event.target;
    if(!(active instanceof HTMLDetailsElement)||!active.open)return;
    const pane=active.closest('.ul-inspector');
    if(!pane)return;
    for(const other of pane.querySelectorAll('details[open]')){
      if(other!==active&&!other.contains(active)&&!active.contains(other))other.open=false;
    }
  },true);
  const layout=studio.querySelector('[data-ul-pane="layout"]');
  const quickTabSettings=document.createElement('details');
  quickTabSettings.className='ul-layout-group ul-quick-tab-settings';
  quickTabSettings.innerHTML='<summary>上方常用分頁</summary><p class="small">勾選要放在預覽工作列的編輯捷徑。</p><div class="ul-quick-tab-options">'+
   '<fieldset data-ul-quick-tab-group="常用預覽"><legend>常用預覽</legend><div class="ul-quick-tab-group-items">'+
   ulsQuickTabs.map(([id,label])=>'<label><input type="checkbox" data-ul-quick-tab="'+id+'">'+label+'</label>').join('')+'</div></fieldset></div>';
  layout.prepend(quickTabSettings);
  const sectionShortcuts=new Map();
  const configured=()=>Array.isArray(state.merchantAdmin.ulsQuickTabs)?state.merchantAdmin.ulsQuickTabs:defaultUlsQuickTabs;
  const applyQuickTabs=()=>{
   const selected=new Set(configured());
   for(const [id] of ulsQuickTabs){
    const selector=id==='copy'?'[data-ul-copy-panel-open]':id==='detail'?'[data-ul-detail-panel-open]':'[data-ul-preview-select="'+id+'"]';
    const button=studio.querySelector('.ul-preview-toolbar '+selector);
    if(button)button.hidden=!selected.has(id);
    const checkbox=quickTabSettings.querySelector('[data-ul-quick-tab="'+id+'"]');
    if(checkbox)checkbox.checked=selected.has(id);
   }
   for(const [id,{button,add}] of sectionShortcuts){
    button.hidden=!selected.has(id);
    const checkbox=[...quickTabSettings.querySelectorAll('[data-ul-quick-tab]')].find(input=>input.dataset.ulQuickTab===id);
    if(checkbox)checkbox.checked=selected.has(id);
    add.textContent=selected.has(id)?'✓':'＋';
    add.setAttribute('aria-pressed',String(selected.has(id)));
    add.setAttribute('aria-label',(selected.has(id)?'取消常用分頁：':'加入常用分頁：')+button.textContent);
    add.title=selected.has(id)?'點選取消常用分頁':'點選加入常用分頁';
   }
   studio.querySelector('.ul-phone')?.dispatchEvent(new Event('ul-view-change'));
  };
  quickTabSettings.addEventListener('change',event=>{
   const checkbox=event.target.closest('[data-ul-quick-tab]');
   if(!checkbox)return;
   const previous=state.merchantAdmin.ulsQuickTabs;
   state.merchantAdmin.ulsQuickTabs=[...ulsQuickTabs.map(([id])=>id),...sectionShortcuts.keys()].filter(id=>quickTabSettings.querySelector('[data-ul-quick-tab="'+id+'"]').checked);
   if(ctx.save()===false){state.merchantAdmin.ulsQuickTabs=previous;applyQuickTabs();ctx.toast('常用分頁未儲存');return;}
   applyQuickTabs();
  });
  applyQuickTabs();
  const content=studio.querySelector('[data-ul-pane="content"]');
  let backDraft=global.CoffeeCoverLayout.backButtonSettings(state.builder.coverLayout?.backButton);
  const backEditor=document.createElement('details');
  backEditor.className='ul-activity-photo-editor';
  backEditor.innerHTML='<summary>全站返回按鍵</summary><p class="small">同時套用到活動、直播、外送進度、地圖掃碼與集點卡的返回圖示。</p>'+
   '<button type="button" class="ul-back-preview" aria-label="返回按鍵預覽">←</button>'+
   '<label>按鍵尺寸（px）<input type="number" data-back-button-field="size" min="32" max="64" step="1"></label>'+
   '<label>邊框粗細（px）<input type="number" data-back-button-field="border" min="0" max="5" step="1"></label>'+
   '<button type="button" class="btn secondary" data-back-button-reset>還原預設</button> '+
   '<button type="button" class="btn primary" data-back-button-save>儲存返回按鍵</button>';
  const navigationGroup=[...layout.querySelectorAll('details.ul-layout-group')].find(group=>group.querySelector(':scope > summary')?.textContent==='首頁與導覽');
  navigationGroup?.append(backEditor);
  const backInputs=[...backEditor.querySelectorAll('[data-back-button-field]')];
  const backFrame=studio.querySelector('.ul-customer-screen iframe');
  function paintBackButton(){
   for(const input of backInputs)input.value=backDraft[input.dataset.backButtonField];
   global.CoffeeCoverLayout.applyBackButtonSettings(studio,backDraft);
   if(backFrame?.contentDocument)global.CoffeeCoverLayout.applyBackButtonSettings(backFrame.contentDocument.documentElement,backDraft);
  }
  for(const input of backInputs)input.onchange=()=>{
   if(!input.reportValidity())return;
   backDraft=global.CoffeeCoverLayout.backButtonSettings({...backDraft,[input.dataset.backButtonField]:input.valueAsNumber});
   paintBackButton();
  };
  backEditor.querySelector('[data-back-button-reset]').onclick=()=>{backDraft=global.CoffeeCoverLayout.backButtonSettings();paintBackButton();};
  backEditor.querySelector('[data-back-button-save]').onclick=()=>{
   if(global.builder.saveBackButton(backDraft))ctx.toast('全站返回按鍵已儲存');
  };
  backFrame?.addEventListener('load',paintBackButton);
  paintBackButton();
  const {checkoutBarStyles,checkoutBarRanges,checkoutBarColors,checkoutBarSettings,checkoutBarPalette}=global.CoffeeCoverLayout;
  let checkoutDraft=state.builder.coverLayout?.checkoutBar;
  const checkoutEditor=document.createElement('details');
  checkoutEditor.className='ul-activity-photo-editor';
  checkoutEditor.dataset.ulEditorFor='checkout-bar';
  checkoutEditor.innerHTML='<summary>結帳條</summary><label>結帳條樣式<select data-checkout-style>'+
   Object.entries(checkoutBarStyles).map(([key,label])=>'<option value="'+key+'">'+label+'</option>').join('')+'</select></label>'+
   checkoutBarRanges.map(([key,label,min,max])=>'<label>'+label+' <output></output>'+
    '<input type="range" min="'+min+'" max="'+max+'" step="1" aria-label="'+label+'" data-checkout-range="'+key+'"></label>').join('')+
   '<div class="ul-checkout-colors">'+Object.entries(checkoutBarColors).map(([key,label])=>
    '<label>'+label+'<input type="color" data-checkout-color="'+key+'"></label>').join('')+'</div>'+
   '<button type="button" class="btn secondary" data-checkout-reset>還原結帳條</button>'+
   '<button type="button" class="btn primary" data-checkout-save>儲存結帳條</button>';
  studio.querySelector('[data-ul-product-type]').after(checkoutEditor);
  const checkoutStyle=checkoutEditor.querySelector('[data-checkout-style]');
  const checkoutRanges=[...checkoutEditor.querySelectorAll('[data-checkout-range]')];
  const checkoutColors=[...checkoutEditor.querySelectorAll('[data-checkout-color]')];
  function paintCheckoutFields(){
   const settings=checkoutBarSettings(checkoutDraft);
   checkoutStyle.value=settings.style;
   for(const [index,input] of checkoutRanges.entries()){
    input.value=settings[input.dataset.checkoutRange];
    const display=input.value+' '+checkoutBarRanges[index][5];
    input.parentElement.querySelector('output').value=display;
    input.setAttribute('aria-valuetext',display);
   }
   const palette=checkoutBarPalette(settings);
   for(const input of checkoutColors)input.value=palette[input.dataset.checkoutColor];
  }
  function updateCheckoutPreview(){
   paintCheckoutFields();
   previewCheckoutBar(checkoutDraft,position=>{
    checkoutDraft={...checkoutBarSettings(checkoutDraft),...position};
    paintCheckoutFields();
   });
  }
  checkoutEditor.addEventListener('toggle',()=>{if(checkoutEditor.open)updateCheckoutPreview();});
  checkoutStyle.onchange=()=>{
   const style=checkoutStyle.value;
   const previous=checkoutBarSettings(checkoutDraft);
   checkoutDraft={...previous,style,radius:style==='capsule'?40:style==='ticket'?5:style==='bevel'?24:10,
    ...Object.fromEntries(Object.keys(checkoutBarColors).map(key=>[key,null]))};
   updateCheckoutPreview();
  };
  for(const input of checkoutRanges)input.oninput=()=>{
   checkoutDraft={...checkoutBarSettings(checkoutDraft),[input.dataset.checkoutRange]:input.valueAsNumber};
   updateCheckoutPreview();
  };
  for(const input of checkoutColors)input.oninput=()=>{
   checkoutDraft={...checkoutBarSettings(checkoutDraft),[input.dataset.checkoutColor]:input.value};
   updateCheckoutPreview();
  };
  checkoutEditor.querySelector('[data-checkout-reset]').onclick=()=>{
   checkoutDraft=undefined;
   updateCheckoutPreview();
  };
  checkoutEditor.querySelector('[data-checkout-save]').onclick=()=>{
   if(global.builder.saveCheckoutBar(checkoutDraft))ctx.toast('結帳條已儲存');
  };
  paintCheckoutFields();
  const {activityPhotoFields,activityPhotoSettings,activityElementSpecs,activityDisplayMode,mapMarkerFields,mapMarkerSettings,
   shopCardFields,shopCardSettings,shopBannerStores,shopBannerFields,rewardStampNames,rewardStamp,
   rewardStampDimensions,rewardStampColors,rewardStampStyle,rewardCardAppearance,liveOrderButtonFields,liveOrderButtonSettings,
   liveModuleLabels,liveModulePositions,liveModuleSizeLimits,liveModuleSizes}=global.CoffeeCoverLayout;
  let selectedStamp=rewardStamp(state.builder.coverLayout?.rewardStamp);
  let stampStyle=rewardStampStyle(state.builder.coverLayout?.rewardStampStyle);
  let cardAppearance=rewardCardAppearance(state.builder.coverLayout?.rewardCardAppearance);
  const rewardEditor=document.createElement('details');
  rewardEditor.className='ul-activity-photo-editor ul-reward-stamp-editor';
  rewardEditor.innerHTML='<summary>集點卡</summary><fieldset><legend>集點卡外觀</legend>'+
   Object.entries({cover:'封面照片',logo:'店家圖示'}).map(([key,label])=>
    '<div><label>'+label+'<input type="file" accept="image/jpeg,image/png,image/webp" data-reward-image="'+key+'"></label>'+
    '<button type="button" class="btn secondary" data-reward-reset-image="'+key+'">恢復預設'+label+'</button></div>').join('')+
   '<label>卡片背景顏色<input type="color" data-reward-background value="'+cardAppearance.background+'"></label>'+
   '<label>卡片文字顏色<input type="color" data-reward-text-color value="'+cardAppearance.textColor+'"></label>'+
   '<p class="small" data-reward-image-status role="status"></p></fieldset>'+
   '<fieldset><legend>集點圖騰</legend>'+
   Object.entries(rewardStampNames).map(([id,label])=>
    '<label><input type="radio" name="reward-stamp" value="'+id+'"'+(id===selectedStamp?' checked':'')+'>'+
    global.CoffeeRewards.stampIcon(id)+'<span>'+label+'</span></label>').join('')+'</fieldset>'+
   rewardStampDimensions.map(([key,label,min,max])=>
    '<label>'+label+' <output aria-hidden="true">'+stampStyle[key]+(key==='columns'?'':' px')+'</output>'+
    '<input type="range" data-reward-stamp-size="'+key+'" aria-label="'+label+'" aria-valuetext="'+stampStyle[key]+
    (key==='columns'?'':' px')+'" min="'+min+'" max="'+max+'" value="'+stampStyle[key]+'"></label>').join('')+
   rewardStampColors.map(([key,label])=>
    '<label>'+label+'<input type="color" data-reward-stamp-color="'+key+'" value="'+stampStyle[key]+'"></label>').join('')+
   '<button type="button" class="btn primary" data-save-reward-card>儲存集點卡</button>';
  const paintReward=()=>previewRewardStamp(selectedStamp,stampStyle,cardAppearance);
  rewardEditor.addEventListener('toggle',()=>{if(rewardEditor.open)paintReward();});
  rewardEditor.addEventListener('input',event=>{
   const input=event.target;
   const dimension=input.dataset.rewardStampSize;
   const color=input.dataset.rewardStampColor;
   if(dimension){
    stampStyle=rewardStampStyle({...stampStyle,[dimension]:input.valueAsNumber});
    const value=stampStyle[dimension]+(dimension==='columns'?'':' px');
    input.previousElementSibling.value=value;
    input.setAttribute('aria-valuetext',value);
   }else if(color){
    stampStyle=rewardStampStyle({...stampStyle,[color]:input.value});
   }else if(input.hasAttribute('data-reward-background')){
    cardAppearance=rewardCardAppearance({...cardAppearance,background:input.value});
   }else if(input.hasAttribute('data-reward-text-color')){
    cardAppearance=rewardCardAppearance({...cardAppearance,textColor:input.value});
   }else if(input.name==='reward-stamp'){
    selectedStamp=rewardStamp(input.value);
   }else return;
   paintReward();
  });
  const rewardSave=rewardEditor.querySelector('[data-save-reward-card]');
  const rewardImageStatus=rewardEditor.querySelector('[data-reward-image-status]');
  const rewardImageControls=[...rewardEditor.querySelectorAll('[data-reward-image],[data-reward-reset-image]'),rewardSave];
  for(const input of rewardEditor.querySelectorAll('[data-reward-image]')){
   input.onchange=async()=>{
    const file=input.files[0];
    input.value='';
    if(!file)return;
    rewardImageControls.forEach(control=>control.disabled=true);
    rewardImageStatus.textContent='正在處理圖片…';
    try{
     const photo=await global.readCarouselImage(file);
     if(!rewardEditor.isConnected)return;
     cardAppearance=rewardCardAppearance({...cardAppearance,[input.dataset.rewardImage]:photo});
     paintReward();
     rewardImageStatus.textContent='已更新預覽。';
    }catch(error){rewardImageStatus.textContent=error.message;}
    finally{rewardImageControls.forEach(control=>control.disabled=false);}
   };
  }
  for(const button of rewardEditor.querySelectorAll('[data-reward-reset-image]')){
   button.onclick=()=>{
    cardAppearance=rewardCardAppearance({...cardAppearance,[button.dataset.rewardResetImage]:undefined});
    paintReward();
    rewardImageStatus.textContent=button.textContent+'。';
   };
  }
  rewardSave.onclick=()=>{
   if(global.builder.saveRewardStamp(selectedStamp,stampStyle,cardAppearance))ctx.toast('集點卡已儲存');
  };
  let mapMarkers=mapMarkerSettings(state.builder.coverLayout?.mapMarkers);
  const mapEditor=document.createElement('details');
  mapEditor.className='ul-activity-photo-editor';
  mapEditor.dataset.ulEditorFor='map';
  mapEditor.innerHTML='<summary>地圖標記</summary>'+mapMarkerFields.map(([key,label,min,max])=>
   '<label>'+label+' <output aria-hidden="true">'+mapMarkers[key]+' px</output><input type="range" data-map-marker-field="'+key+
   '" aria-label="'+label+'" aria-valuetext="'+mapMarkers[key]+' px" min="'+min+'" max="'+max+'" value="'+mapMarkers[key]+'"></label>'
  ).join('')+'<button type="button" class="btn primary">儲存地圖標記</button>';
  mapEditor.addEventListener('toggle',()=>{if(mapEditor.open)previewMapMarkers(mapMarkers);});
  mapEditor.addEventListener('input',event=>{
   const input=event.target,key=input.dataset.mapMarkerField;
   mapMarkers=mapMarkerSettings({...mapMarkers,[key]:input.valueAsNumber});
   const text=mapMarkers[key]+' px';
   input.previousElementSibling.value=text;
   input.setAttribute('aria-valuetext',text);
   previewMapMarkers(mapMarkers);
  });
  mapEditor.querySelector('button').onclick=()=>{
   if(global.builder.saveMapMarkers(mapMarkers))ctx.toast('地圖標記已儲存');
  };
  let shopCard=shopCardSettings(state.builder.coverLayout?.shopCard);
  let shopId=Object.keys(shopBannerStores)[0];
  const cardEditor=document.createElement('details');
  cardEditor.className='ul-activity-photo-editor';
  cardEditor.dataset.ulEditorFor='map';
  const shopSliders=(fields,values,attribute)=>fields.map(([key,label,min,max,,unit])=>
   '<label>'+label+' <output aria-hidden="true">'+values[key]+unit+'</output><input type="range" '+attribute+'="'+key+
   '" aria-label="'+label+'" aria-valuetext="'+values[key]+unit+'" min="'+min+'" max="'+max+'" value="'+values[key]+'"></label>'
  ).join('');
  cardEditor.innerHTML='<summary>地圖店家小卡</summary>'+shopSliders(shopCardFields,shopCard,'data-shop-card-field')+
   '<label>店家簡介標題背景<input type="color" data-shop-header-color value="'+(shopCard.headerColor||'#faf9f5')+'"></label>'+
   '<label>店家按鍵背景<input type="color" data-shop-action-color value="'+(shopCard.actionColor||'#f5f8f4')+'"></label>'+
   '<label>優惠券圖示顏色<input type="color" data-coupon-icon-color value="'+shopCard.couponColor+'"></label>'+
   '<label>店家簡介背景圖<select data-shop-banner-store>'+
    Object.entries(shopBannerStores).map(([id,[name]])=>'<option value="'+id+'">'+name+'</option>').join('')+'</select></label>'+
   shopSliders(shopBannerFields,shopCard.banners[shopId],'data-shop-banner-field')+
   '<label>店家名稱字級 <output aria-hidden="true">'+shopCard.banners[shopId].titleSize+'px</output><input type="range" data-shop-banner-font="titleSize" min="12" max="32" value="'+shopCard.banners[shopId].titleSize+'"></label>'+
   '<label>店家介紹字級 <output aria-hidden="true">'+shopCard.banners[shopId].introSize+'px</output><input type="range" data-shop-banner-font="introSize" min="10" max="24" value="'+shopCard.banners[shopId].introSize+'"></label>'+
   '<label>上傳背景圖<input type="file" accept="image/jpeg,image/png,image/webp" data-shop-photo></label>'+
   '<p class="small">背景圖可調寬度、顯示區高度與縮放比例；也可在右側預覽拖曳位置。</p>'+
   '<p class="small">'+esc(global.COFFEE_PHOTO_UPLOAD_HINT)+'</p><p role="status" data-shop-photo-status></p>'+
   '<button type="button" class="btn secondary" data-shop-photo-remove>移除背景圖</button>'+
   '<button type="button" class="btn primary" data-shop-card-save>儲存店家小卡</button>';
  const updateShopPhotoDrag=()=>{
   const shopPhotoDragFrame=studio.querySelector('.ul-customer-preview iframe');
   if(shopPhotoDragFrame)shopPhotoDragFrame.ulsShopPhotoDrag=cardEditor.open&&Boolean(shopCard.banners[shopId].photo);
  };
  const previewCard=()=>{
   updateShopPhotoDrag();
   previewShopCard(shopCard,shopId);
  };
  function changeBanner(fields){
   shopCard=shopCardSettings({...shopCard,banners:{...shopCard.banners,[shopId]:{...shopCard.banners[shopId],...fields}}});
  }
  studio.ulsShopPhotoDragController={
   active:()=>cardEditor.open&&Boolean(shopCard.banners[shopId].photo),
   position:()=>({photoX:shopCard.banners[shopId].photoX,photoY:shopCard.banners[shopId].photoY}),
   move:(photoX,photoY)=>{
    changeBanner({photoX,photoY});
    for(const key of ['photoX','photoY'])syncShopSlider(cardEditor.querySelector('[data-shop-banner-field="'+key+'"]'),shopCard.banners[shopId][key],'%');
    previewCard();
   }
  };
  cardEditor.addEventListener('toggle',()=>{
   updateShopPhotoDrag();
   if(cardEditor.open)previewCard();
  });
  cardEditor.addEventListener('input',event=>{
   const input=event.target,key=input.dataset.shopCardField,bannerKey=input.dataset.shopBannerField;
   if(input.dataset.shopBannerFont){
    changeBanner({[input.dataset.shopBannerFont]:input.valueAsNumber});
    syncShopSlider(input,shopCard.banners[shopId][input.dataset.shopBannerFont],'px');
    previewCard();return;
   }
   if(input.matches('[data-shop-header-color], [data-shop-action-color]')){
    const field=input.matches('[data-shop-header-color]')?'headerColor':'actionColor';
    shopCard=shopCardSettings({...shopCard,[field]:input.value}); previewCard(); return;
   }
   if(input.matches('[data-coupon-icon-color]')){
    shopCard=shopCardSettings({...shopCard,couponColor:input.value});
    previewCard();
    return;
   }
   if(!key&&!bannerKey)return;
   if(bannerKey)changeBanner({[bannerKey]:input.valueAsNumber});
   else shopCard=shopCardSettings({...shopCard,[key]:input.valueAsNumber});
   syncShopSlider(input,(bannerKey?shopCard.banners[shopId]:shopCard)[bannerKey||key],
    (bannerKey?shopBannerFields:shopCardFields).find(field=>field[0]===(bannerKey||key))[5]);
   previewCard();
  });
  function syncShopSlider(input,value,unit){
   input.value=value;
   input.previousElementSibling.value=value+unit;
   input.setAttribute('aria-valuetext',value+unit);
  }
  const saveCard=cardEditor.querySelector('[data-shop-card-save]');
  const storePicker=cardEditor.querySelector('[data-shop-banner-store]');
  const photoInput=cardEditor.querySelector('[data-shop-photo]');
  const removePhoto=cardEditor.querySelector('[data-shop-photo-remove]');
  const photoStatus=cardEditor.querySelector('[data-shop-photo-status]');
  removePhoto.disabled=!shopCard.banners[shopId].photo;
  storePicker.onchange=()=>{
   shopId=storePicker.value;
   const banner=shopCard.banners[shopId];
   for(const [key,,,,,unit] of shopBannerFields){
    syncShopSlider(cardEditor.querySelector('[data-shop-banner-field="'+key+'"]'),banner[key],unit);
   }
   for(const key of ['titleSize','introSize'])syncShopSlider(cardEditor.querySelector('[data-shop-banner-font="'+key+'"]'),banner[key],'px');
   removePhoto.disabled=!banner.photo;
   photoStatus.textContent='';
   previewCard();
  };
  photoInput.onchange=async()=>{
   const file=photoInput.files[0];
   photoInput.value='';
   if(!file)return;
   photoInput.disabled=saveCard.disabled=removePhoto.disabled=storePicker.disabled=true;
   photoStatus.textContent='正在處理背景圖…';
   try{
    const photo=await global.readCarouselImage(file);
    if(!cardEditor.isConnected)return;
    changeBanner({photo});
    previewCard();
    photoStatus.textContent='背景圖已更新到預覽。';
   }catch(error){photoStatus.textContent=error.message;}
   finally{photoInput.disabled=saveCard.disabled=storePicker.disabled=false;removePhoto.disabled=!shopCard.banners[shopId].photo;}
  };
  removePhoto.onclick=()=>{
   changeBanner({photo:null});
   removePhoto.disabled=true;
   photoStatus.textContent='已移除背景圖。';
   previewCard();
  };
  saveCard.onclick=()=>{
   if(global.builder.saveShopCard(shopCard)){previewCard();ctx.toast('店家小卡已儲存');}
  };
  save.addEventListener('click',event=>{
   const preview=studio.querySelector('[data-ul-pane="preview"]');
   if(preview.dataset.ulPreviewMode!=='customer'||preview.dataset.ulCustomerPage!=='map')return;
   event.preventDefault();event.stopImmediatePropagation();
   if(global.builder.saveShopCard(shopCard)&&global.builder.saveMapMarkers(mapMarkers))ctx.toast('地圖版面與店家小卡已儲存');
  },true);
  let activityPhoto=activityPhotoSettings(state.builder.coverLayout?.activityPhoto);
  const activityEditor=document.createElement('details');
  activityEditor.className='ul-activity-photo-editor';
  activityEditor.innerHTML='<summary>店家活動版面</summary>'+
   '<label>店家活動顯示模式<select data-activity-display><option value="cards">卡片</option><option value="fullscreen">全螢幕</option></select></label>'+
   activityPhotoFields.map(([key,label,min,max,,unit])=>
   '<div class="ul-activity-photo-field" data-activity-field="'+key+'">'+
   '<label>'+label+' <output aria-hidden="true">'+activityPhoto[key]+unit+'</output><input type="range" aria-label="'+label+
   '" aria-valuetext="'+activityPhoto[key]+unit+'" min="'+min+'" max="'+max+'" value="'+activityPhoto[key]+'"></label>'+
   '<input type="number" inputmode="numeric" aria-label="'+label+'數值" min="'+min+'" max="'+max+'" value="'+activityPhoto[key]+'"></div>'
  ).join('')+'<label class="coffee-delivery-switch"><input type="checkbox" role="switch" data-activity-order-visible'+(activityPhoto.orderVisible?' checked':'')+'>顯示點餐列餐點</label>'+
   '<label>點餐列餐點<select data-activity-order-dish>'+ctx.menu.map(dish=>'<option value="'+esc(dish.id)+'">'+esc(dish.name)+'</option>').join('')+'</select></label>'+
   '<label>點餐列金額 NT$<input type="number" data-activity-order-price min="1" max="100000" step="1" inputmode="numeric" required></label>'+
   '<p class="small">金額會同步這道餐點的實際價格與結帳金額。</p><button type="button" class="btn primary">儲存活動版面</button>';
  const activityElementEditor=document.createElement('fieldset');
  activityElementEditor.className='ul-activity-element-editor';
  activityElementEditor.innerHTML='<legend>活動文字與按鍵位置</legend><p data-activity-selected-label role="status" hidden></p><label>選擇區塊<select data-activity-element>'+activityElementSpecs.map(([key,label])=>
   '<option value="'+key+'">'+label+'</option>').join('')+'</select></label>'+
   [['x','水平位置',-390,390,'px'],['y','垂直位置',-844,844,'px'],['width','寬度（0 為預設）',0,390,'px'],
    ['height','高度（0 為預設）',0,200,'px'],['fontSize','字級（0 為預設）',0,48,'px']].map(([key,label,min,max,unit])=>
    '<label>'+label+' <input type="number" inputmode="numeric" data-activity-element-field="'+key+'" min="'+min+'" max="'+max+'" step="1">'+unit+'</label>').join('')+
   '<p class="small">可在預覽中直接拖曳文字或按鍵；吸附格線開啟時每格為 5% 畫面。</p>';
  activityEditor.querySelector('[data-activity-order-dish]').closest('label').before(activityElementEditor);
  const activityFrame=studio.querySelector('.ul-customer-screen iframe');
  const activityElementSelect=activityElementEditor.querySelector('[data-activity-element]');
  const activitySelectedLabel=activityElementEditor.querySelector('[data-activity-selected-label]');
  function markActivitySelection(key){
   activityElementSelect.value=key;
   activityElementEditor.dataset.ulsActivitySelected=key;
   activitySelectedLabel.hidden=false;
   activitySelectedLabel.textContent='正在調整：'+activityElementSelect.selectedOptions[0].textContent;
   paintActivityElementFields();
   const paneBounds=layout.getBoundingClientRect(),selectedBounds=activityElementEditor.getBoundingClientRect();
   if(selectedBounds.top<paneBounds.top||selectedBounds.top>paneBounds.bottom-80)
    layout.scrollTop+=selectedBounds.top-paneBounds.top-12;
  }
  studio.ulsActivityEditor={enabled:false,active:false,snap:true,onBeginMove:()=>{
   const previous=structuredClone(activityPhoto),previewMode=activityFrame.contentDocument?.querySelector('#activity-viewer[open]')?'fullscreen':activityMode.value;
   studio.ulsUndo?.push(()=>{activityPhoto=previous;paintActivityElementFields();previewActivity(previewMode,activityPhoto,false);});
  },onSelect:key=>{
   markActivitySelection(key);
  },onMove:(key,x,y)=>{
   activityPhoto={...activityPhoto,elements:{...activityPhoto.elements,[key]:{...activityPhoto.elements[key],x,y}}};
   markActivitySelection(key);
  }};
  const snapControl=studio.querySelector('[data-ul-snap]');
  const syncActivitySnap=()=>{studio.ulsActivityEditor.snap=snapControl.checked;};
  snapControl.addEventListener('change',syncActivitySnap);syncActivitySnap();

  function paintActivityElementFields(){
   const settings=activityPhoto.elements[activityElementSelect.value];
   for(const input of activityElementEditor.querySelectorAll('[data-activity-element-field]'))input.value=settings[input.dataset.activityElementField];
  }
  paintActivityElementFields();
  activityElementSelect.onchange=()=>{
   markActivitySelection(activityElementSelect.value);
   activityFrame.contentWindow?.CoffeeActivities?.highlightUlsElement(activityElementSelect.value);
  };
  activityElementEditor.addEventListener('change',event=>{
   const input=event.target.closest('[data-activity-element-field]');
   if(!input||!input.reportValidity())return;
   const key=activityElementSelect.value,field=input.dataset.activityElementField;
   studio.ulsActivityEditor.onBeginMove();
   activityPhoto={...activityPhoto,elements:{...activityPhoto.elements,[key]:{...activityPhoto.elements[key],[field]:input.valueAsNumber}}};
   previewActivity(activityMode.value,activityPhoto,false);
  });
  const activityMode=activityEditor.querySelector('[data-activity-display]');
  activityMode.value=activityDisplayMode(state.builder.coverLayout?.activityDisplay);
  const activityOrderDish=activityEditor.querySelector('[data-activity-order-dish]');
  const activityOrderVisible=activityEditor.querySelector('[data-activity-order-visible]');
  activityOrderVisible.onchange=()=>{
   activityPhoto={...activityPhoto,orderVisible:activityOrderVisible.checked};
   previewActivity(activityMode.value,activityPhoto,false);
  };
  const activityOrderPrice=activityEditor.querySelector('[data-activity-order-price]');
  activityOrderDish.value='strawberry-shortcake';
  const paintActivityOrderPrice=()=>{
   const dish=ctx.menu.find(item=>item.id===activityOrderDish.value);
   const price=dish?.options?.length?global.getDishPrice(dish,dish.options[0]):null;
   activityOrderPrice.value=Number.isSafeInteger(price)?price:'';
  };
  activityOrderDish.onchange=paintActivityOrderPrice;
  paintActivityOrderPrice();
  const saveActivityOrderPrice=()=>{
   const dish=ctx.menu.find(item=>item.id===activityOrderDish.value);
   const price=Number(activityOrderPrice.value);
   if(!dish||!Number.isSafeInteger(price)||price<1||price>100000){ctx.toast('請選擇餐點並設定有效金額');return false;}
   if(global.getDishPrice(dish,dish.options[0])===price)return true;
   const place=dish.placements[0];
   try{global.categoryEditor.saveCard({id:dish.id,category:place.category,subcategory:place.subcategory,
    name:dish.name,desc:dish.desc||'',options:dish.options.map((option,index)=>({name:option.name,price:index===0?price:global.getDishPrice(dish,option)}))});}
   catch(error){ctx.toast(error.message);return false;}
   refreshMenuPreview();
   return true;
  };
  const liveOrderButton=liveOrderButtonSettings(state.builder.coverLayout?.liveOrderButton);
  const livePositions=liveModulePositions(state.builder.coverLayout?.liveModulePositions);
  const liveSizes=liveModuleSizes(state.builder.coverLayout?.liveModuleSizes);
  const liveEditor=document.createElement('details');
  liveEditor.className='ul-activity-photo-editor';
  liveEditor.innerHTML='<summary>進入直播間後的頁面</summary>'+
   '<p>顧客進入直播間會看到歡迎訊息。選取區塊後可拖曳框線調整寬高，拖曳中央或使用方向鍵移動位置。</p>'+
   '<label class="coffee-delivery-switch"><input type="checkbox" role="switch" data-live-order-visible'+(liveOrderButton.visible?' checked':'')+'>顯示點餐列</label>'+
   '<label>調整區塊尺寸 <select data-live-size-target>'+
   Object.entries({...liveModuleLabels,order:'點餐列'}).map(([key,label])=>'<option value="'+key+'">'+label+'</option>').join('')+
   '</select></label>'+
   '<label>區塊寬度（px）<input type="number" step="1" inputmode="numeric" placeholder="預設" data-live-module-size="width"></label>'+
   '<label>區塊高度（px）<input type="number" step="1" inputmode="numeric" placeholder="預設" data-live-module-size="height"></label>'+
   liveOrderButtonFields.map(([key,label,min,max,,unit='px'])=>
    '<label>'+label+' <output>'+liveOrderButton[key]+' '+unit+'</output>'+
    '<input type="range" data-live-order-field="'+key+'" data-unit="'+unit+'" aria-label="'+label+'" aria-valuetext="'+liveOrderButton[key]+
    ' '+unit+'" min="'+min+'" max="'+max+'" value="'+liveOrderButton[key]+'"></label>').join('')+
   '<label>還原區塊位置 <select data-live-module-reset>'+
   Object.entries({order:'點餐列',...liveModuleLabels}).map(([key,label])=>'<option value="'+key+'">'+label+'</option>').join('')+
   '</select></label><button type="button" data-live-reset class="btn secondary">還原位置</button>'+
   '<button type="button" data-live-save class="btn primary">儲存直播間版面</button>';
  const sizeTarget=liveEditor.querySelector('[data-live-size-target]');
  const sizeFields=[...liveEditor.querySelectorAll('[data-live-module-size]')];
  const orderSizeKeys={width:'rowWidth',height:'rowHeight'};
  function paintLiveModuleSize(){
   const key=sizeTarget.value;
   for(const input of sizeFields){
    const axis=input.dataset.liveModuleSize;
    const limits=key==='order'?liveOrderButtonFields.find(([id])=>id===orderSizeKeys[axis]).slice(2,4):liveModuleSizeLimits[key][axis];
    const [min,max]=limits;
    input.min=min;
    input.max=max;
    input.value=key==='order'?liveOrderButton[orderSizeKeys[axis]]:liveSizes[key]?.[axis]??'';
   }
  }
  sizeTarget.onchange=()=>{paintLiveModuleSize();updateLiveOrderPreview();};
  paintLiveModuleSize();
  function paintLiveOrderField(input){
   const text=input.value+' '+input.dataset.unit;
   input.parentElement.querySelector('output').value=text;
   input.setAttribute('aria-valuetext',text);
  }
  function updateLiveOrderPreview(){
   previewLiveOrderButton(liveOrderButton,livePositions,liveSizes,{
    selected:sizeTarget.value,
    begin(){
     const previous={button:structuredClone(liveOrderButton),positions:structuredClone(livePositions),sizes:structuredClone(liveSizes)};
     studio.ulsUndo?.push(()=>{
      for(const [target,snapshot] of [[liveOrderButton,previous.button],[livePositions,previous.positions],[liveSizes,previous.sizes]]){
       for(const key of Object.keys(target))delete target[key];
       Object.assign(target,structuredClone(snapshot));
      }
      for(const input of liveEditor.querySelectorAll('[data-live-order-field]')){input.value=liveOrderButton[input.dataset.liveOrderField];paintLiveOrderField(input);}
      liveEditor.querySelector('[data-live-order-visible]').checked=liveOrderButton.visible;
      paintLiveModuleSize();updateLiveOrderPreview();
     });
    },
    select(key){
     sizeTarget.value=key;
     paintLiveModuleSize();
    },
    change(key,{x,y},size){
     if(key==='order'){
      setLiveOrderFields({rowX:x,rowY:y});
      if(size)for(const [axis,value] of Object.entries(size))setLiveOrderFields({[orderSizeKeys[axis]]:value});
     }else{
      livePositions[key]={x,y};
      if(size)Object.assign(liveSizes[key]??={},size);
     }
     if(size)paintLiveModuleSize();
    },
   });
  }
  function setLiveOrderFields(fields){
   for(const [key,value] of Object.entries(fields)){
    const input=liveEditor.querySelector('[data-live-order-field="'+key+'"]');
    liveOrderButton[key]=value;
    input.value=value;
    paintLiveOrderField(input);
   }
  }
  liveEditor.addEventListener('toggle',()=>{if(liveEditor.open)updateLiveOrderPreview();});
  liveEditor.addEventListener('input',event=>{
   const input=event.target,key=input.dataset.liveOrderField;
   const axis=input.dataset.liveModuleSize;
   if(axis){
    if(!input.validity.valid)return;
    const module=sizeTarget.value;
    if(module==='order'){
     const field=orderSizeKeys[axis];
     setLiveOrderFields({[field]:input.value===''?liveOrderButtonSettings()[field]:input.valueAsNumber});
    }else{
     const size=liveSizes[module]??={};
     if(input.value==='')delete size[axis];
     else size[axis]=input.valueAsNumber;
    }
    updateLiveOrderPreview();
    return;
   }
   if(!key)return;
   liveOrderButton[key]=input.valueAsNumber;
   paintLiveOrderField(input);
   if(sizeTarget.value==='order'&&Object.values(orderSizeKeys).includes(key))paintLiveModuleSize();
   updateLiveOrderPreview();
  });
  liveEditor.querySelector('[data-live-order-visible]').onchange=event=>{
   liveOrderButton.visible=event.target.checked;
   updateLiveOrderPreview();
  };
  liveEditor.querySelector('[data-live-reset]').onclick=()=>{
   const key=liveEditor.querySelector('[data-live-module-reset]').value;
   if(key==='order'){
    const {rowX,rowY}=liveOrderButtonSettings();
    setLiveOrderFields({rowX,rowY});
   }else delete livePositions[key];
   updateLiveOrderPreview();
  };
  liveEditor.querySelector('[data-live-save]').onclick=()=>{
   if(sizeFields.every(input=>input.reportValidity())&&global.builder.saveLiveLayout(liveOrderButton,livePositions,liveSizes))ctx.toast('直播間版面已儲存');
  };
  let activityGroup;
  for(const [label,editors] of [
   ['地圖與店家',[mapEditor,cardEditor]],
   ['活動',[activityEditor]],
   ['直播間與集點',[liveEditor,rewardEditor]],
  ]){
   const group=document.createElement('details');
   group.className='ul-layout-group';
   const summary=document.createElement('summary');
   summary.textContent=label;
   group.append(summary,...editors);
   layout.querySelector('[data-ul-reset-all]').before(group);
   if(label==='活動')activityGroup=group;
  }
  studio.addEventListener('ul-open-activity',()=>{
   activityGroup.open=true;
   activityEditor.open=true;
   studio.ulsActivityEditor.active=true;
   const bounds=layout.getBoundingClientRect(),target=activityGroup.getBoundingClientRect();
   layout.scrollTop+=target.top-bounds.top-12;
   previewActivity(activityMode.value,activityPhoto);
  });
  studio.addEventListener('ul-leave-activity',()=>{
   activityEditor.open=false;
   activityGroup.open=false;
   studio.ulsActivityEditor.active=false;
  });
  activityEditor.addEventListener('toggle',()=>{studio.ulsActivityEditor.active=activityEditor.open;if(activityEditor.open)previewActivity(activityMode.value,activityPhoto);});
  activityMode.onchange=()=>previewActivity(activityMode.value,activityPhoto);
  for(const row of activityEditor.querySelectorAll('[data-activity-field]')){
   const key=row.dataset.activityField;
   let previousValue;
   row.addEventListener('pointerdown',()=>{previousValue=activityPhoto[key];});
   row.addEventListener('focusin',()=>{if(previousValue===undefined)previousValue=activityPhoto[key];});
   const [range,number]=row.querySelectorAll('input');
   const output=row.querySelector('output');
   const [, ,min,max,,unit]=activityPhotoFields.find(field=>field[0]===key);
   row.addEventListener('input',event=>{
    const value=event.target.valueAsNumber;
    if(!Number.isInteger(value)||value<min||value>max)return;
    activityPhoto={...activityPhoto,[key]:value};
    range.value=number.value=value;
    output.value=value+unit;
    range.setAttribute('aria-valuetext',output.value);
    previewActivity(/^(order|button)/.test(key)?'fullscreen':activityMode.value,activityPhoto,false);
   });
   row.addEventListener('change',()=>{
    if(previousValue!==undefined&&previousValue!==activityPhoto[key]){
     const before=previousValue,previewMode=activityFrame.contentDocument?.querySelector('#activity-viewer[open]')?'fullscreen':activityMode.value;
     studio.ulsUndo?.push(()=>{activityPhoto={...activityPhoto,[key]:before};range.value=number.value=before;output.value=before+unit;range.setAttribute('aria-valuetext',output.value);previewActivity(previewMode,activityPhoto,false);});
    }
    previousValue=undefined;
   });
   number.addEventListener('change',()=>{number.value=activityPhoto[key];});
  }
  const saveActivityLayout=()=>{
   if(activityFormValues()!==activityFormBaseline&&!activityForm.reportValidity())return false;
   if(!saveActivityOrderPrice())return false;
   if(global.builder.saveActivityPhoto(activityPhoto,activityMode.value)){
    previewActivity(activityMode.value,activityPhoto,false);
    if(!saveActivityContent())return false;
    ctx.toast('活動版面、內容與餐點金額已儲存');
    return true;
   }
   return false;
  };
  activityEditor.querySelector('button').onclick=saveActivityLayout;
  save.addEventListener('click',event=>{
   const preview=studio.querySelector('[data-ul-pane="preview"]');
   if(preview.dataset.ulPreviewMode!=='customer'||preview.dataset.ulCustomerPage!=='gift')return;
   event.preventDefault();event.stopImmediatePropagation();
   saveActivityLayout();
  },true);
  const activityContent=document.createElement('details');
  activityContent.className='ul-activity-photo-editor';
  activityContent.innerHTML='<summary>店家活動內容</summary>'+
   '<label>編輯活動<select data-activity-select></select></label>'+
   '<form><label>活動名稱<input name="title" maxlength="80" required></label>'+
   '<label>活動期限<input name="time" maxlength="100" required placeholder="例如 2 月 14 日至 2 月 28 日"></label>'+
   '<label>價格／優惠<input name="priceText" maxlength="100" placeholder="例如 NT$199 或加購折 NT$30"></label>'+
   '<label>活動內文<textarea name="description" rows="4" maxlength="2000" required></textarea></label>'+
   '<label>活動餐點照片<select name="image">'+ctx.menu.map(dish=>'<option value="'+esc(dish.id)+'">'+esc(dish.name)+'</option>').join('')+
   '</select></label><button type="submit" class="btn primary">儲存活動內容</button></form>';
  const activitySave=document.createElement('button');
  activitySave.type='button';
  activitySave.className='btn primary ul-activity-save';
  activitySave.dataset.ulActivitySave='';
  activitySave.textContent='儲存活動設定';
  activitySave.hidden=true;
  activitySave.onclick=saveActivityLayout;
  const mapTextEditor=document.createElement('section');
  mapTextEditor.className='ul-activity-photo-editor';
  mapTextEditor.hidden=true;
  mapTextEditor.innerHTML='<h3>地圖店家小卡文字</h3><p class="small">選擇店家後，可編輯小卡上的文字。</p>'+
   '<p data-shop-text-store></p><label>店家名稱<input data-shop-text-title maxlength="60"></label>'+
   '<label>料理類型<input data-shop-text-type maxlength="60"></label>'+
   '<label>店家地址<input data-shop-text-address maxlength="120"></label>'+
   '<label>店家介紹<textarea data-shop-text-intro maxlength="160" rows="3"></textarea></label>'+
   '<button type="button" class="btn primary" data-shop-text-save>儲存店家小卡文字</button>';
  content.querySelector('.ul-pane-heading').after(activitySave,activityContent,mapTextEditor);
  const shopTextTitle=mapTextEditor.querySelector('[data-shop-text-title]');
  const shopTextType=mapTextEditor.querySelector('[data-shop-text-type]');
  const shopTextAddress=mapTextEditor.querySelector('[data-shop-text-address]');
  const shopTextIntro=mapTextEditor.querySelector('[data-shop-text-intro]');
  function paintShopText(){
   const banner=shopCard.banners[shopId];
   const fixture=global.ChaoqiMapDemo?.shops?.find(shop=>shop.id===shopId);
   mapTextEditor.querySelector('[data-shop-text-store]').textContent=shopBannerStores[shopId][0];
   shopTextTitle.value=banner.title??shopBannerStores[shopId][0];
   shopTextType.value=banner.type??fixture?.type??'';
   shopTextAddress.value=banner.address??fixture?.address??'';
   shopTextIntro.value=banner.intro??fixture?.tagline??'';
  }
  paintShopText();
  storePicker.addEventListener('change',paintShopText);
  shopTextTitle.oninput=()=>{changeBanner({title:shopTextTitle.value});previewCard();};
  shopTextType.oninput=()=>{changeBanner({type:shopTextType.value});previewCard();};
  shopTextAddress.oninput=()=>{changeBanner({address:shopTextAddress.value});previewCard();};
  shopTextIntro.oninput=()=>{changeBanner({intro:shopTextIntro.value});previewCard();};
  mapTextEditor.querySelector('[data-shop-text-save]').onclick=()=>{
   // The card fields are the sole source for these words. Remove older free-text overrides.
   let cleared=false;
   for(const [selector,point] of Object.entries(freePositions)){
    if(!point.text)continue;
    const node=frame.contentDocument?.querySelector(selector);
    if(!node?.closest('.cq-shop-card [data-shop-card-open]')||
       !node.matches('strong,.cq-shop-card-type,.cq-shop-card-intro,.cq-shop-card-address'))continue;
    delete point.text;
    cleared=true;
   }
   if(cleared)global.builder.saveFreeObjectPositions(freePositions);
   saveCard.click();
  };
  studio.addEventListener('ul-map-card-text-select',event=>{
   if(shopBannerStores[event.detail.shopId]&&shopId!==event.detail.shopId){
    storePicker.value=event.detail.shopId;
    storePicker.dispatchEvent(new Event('change'));
   }
   paintShopText();
   mapTextEditor.hidden=false;
   mapTextEditor.querySelector('[data-shop-text-'+event.detail.part+']').focus({preventScroll:true});
  });
  const paintContentForPage=()=>{
   const preview=studio.querySelector('[data-ul-pane="preview"]');
   const customer=preview.dataset.ulPreviewMode==='customer';
   const page=preview.dataset.ulCustomerPage;
   mapTextEditor.hidden=!customer||page!=='map';
   activityContent.hidden=customer&&page!=='gift';
  };
  studio.addEventListener('ul-view-change',paintContentForPage);
  studio.addEventListener('ul-customer-free-page',paintContentForPage);
  const activitySelect=activityContent.querySelector('[data-activity-select]');
  const activityForm=activityContent.querySelector('form');
  let activityFormBaseline='';
  const activityFormValues=()=>JSON.stringify([...new FormData(activityForm)]);
  const savedActivities=()=>global.CoffeeCoverLayout.storeActivitySettings(global.builder.getCoverLayout()?.activities);
  function paintActivityForm(id=''){
   activitySelect.innerHTML='<option value="">＋ 新增活動</option>'+savedActivities().map(activity=>
    '<option value="'+activity.id+'">'+esc(activity.title)+'</option>').join('');
   const activity=savedActivities().find(item=>item.id===id);
   activitySelect.value=activity?.id||'';
   for(const field of ['title','time','priceText','description','image']){
    activityForm.elements[field].value=activity?.[field]||(field==='image'?'strawberry-shortcake':'');
   }
   activityFormBaseline=activityFormValues();
  }
  paintActivityForm();
  activitySelect.onchange=()=>{
   paintActivityForm(activitySelect.value);
   if(activitySelect.value)previewActivity(activityMode.value,activityPhoto,true,activitySelect.value);
  };
  function saveActivityContent(){
   if(activityFormValues()===activityFormBaseline)return true;
   if(!activityForm.reportValidity())return false;
   const saved=savedActivities();
   const current=activitySelect.value;
   if(!current&&saved.length>=20){ctx.toast('最多可新增 20 則活動');return false;}
   const id=current||'custom-'+crypto.randomUUID().replaceAll('-','');
   const next=global.CoffeeCoverLayout.storeActivitySettings([{id,...Object.fromEntries(new FormData(activityForm))}])[0];
   if(!next){ctx.toast('請填寫活動名稱、期限及內文');return false;}
   const updated=current?saved.map(activity=>activity.id===id?next:activity):[next,...saved];
   if(!global.builder.saveStoreActivities(updated))return false;
   paintActivityForm(id);
   previewActivity(activityMode.value,activityPhoto,true,id);
   return true;
  }
  activityForm.onsubmit=event=>{
   event.preventDefault();
   if(saveActivityContent())ctx.toast('活動內容已儲存');
  };
  const groups=templateModules();
  const previewEditors={meal:'meal-card product-photo',category:'meal-category',coverModes:'order-panel pickup dinein delivery'};
  for(const [pane,heading,labelIndex,summary] of [
   [layout,'模組版面',1,'模組尺寸與顯示'],
   [content,'模組內容',2,'新增與編輯文字模組'],
  ]){
   const isLayout=pane===layout;
   const settings=document.createElement(isLayout?'details':'section');
   settings.className='ul-template-settings'+(isLayout?' ul-layout-group':'');
   settings.innerHTML=(isLayout?'<summary>'+heading+'</summary>':'<h3 class="ul-pane-heading">'+heading+'</h3>')+
    groups.filter(group=>group[labelIndex]).map(group=>btn(group[labelIndex],'template','data-section="'+group[0]+'" aria-expanded="false"'+
     (previewEditors[group[0]]?' data-ul-editor-for="'+previewEditors[group[0]]+'"':''))).join('')+
    (pane===content?btn('飲料加料與價格','uls-toppings','aria-expanded="false"'):'')+
    '<details><summary>'+summary+'</summary><div data-ul-template-items></div></details>';
   if(isLayout)layout.querySelector('[data-ul-reset-all]').before(settings);
   else pane.append(settings);
  }
  global.builder.mountModules(layout.querySelector('[data-ul-template-items]'),content.querySelector('[data-ul-template-items]'),showModule,ctx.openUlsEditor);
  mountProductManager(content);
  const dialog=document.getElementById('dialog');
  dialog.addEventListener('uls-editor-close',()=>{
   if(!studio.isConnected)return;
   if(categoryOrder.open)drawCategoryOrder();
   refreshMenuPreview();
   studio.querySelector('.ul-phone').dispatchEvent(new Event('ul-editors-refreshed'));
  },{signal:studio.ulsAbort.signal});
  const categoryOrder=document.createElement('details');
  categoryOrder.className='ul-inline-order';
  categoryOrder.innerHTML='<summary>餐點分類排序</summary><ol class="ul-sort-list" data-ul-category-order></ol>';
  content.querySelector('.ul-pane-heading').after(categoryOrder);
  const list=categoryOrder.querySelector('ol');
  function drawCategoryOrder(){
   const groups=global.RESTAURANT_CATALOG.categories;
   list.innerHTML=groups.map((group,index)=>{
    const title=global.categoryDisplayName(group.name);
    const move=(delta,label,disabled)=>'<button class="btn secondary" type="button" data-category-delta="'+delta+
     '" aria-label="'+label+esc(title)+'" '+(disabled?'disabled':'')+'>'+(delta<0?'↑':'↓')+'</button>';
    return '<li data-category-key="'+esc(group.name)+'">'+global.CoffeeCoverLayout.sortHandle(title,esc)+'<span>'+global.categoryIcon(group.name)+esc(title)+'</span><div>'+
     move(-1,'上移',index===0)+move(1,'下移',index===groups.length-1)+'</div></li>';
   }).join('');
  }
  categoryOrder.addEventListener('toggle',()=>{
   if(categoryOrder.open){drawCategoryOrder();refreshCategoryPreview();}
  });
  function moveCategory(from,to,focusHandle=false){
   const key=list.children[from]?.dataset.categoryKey;
   if(!key||!global.categoryEditor.reorderCategory(key,to))return;
   drawCategoryOrder();
   const row=[...list.children].find(item=>item.dataset.categoryKey===key);
   const delta=Math.sign(to-from);
   const focus=focusHandle?row.querySelector('[data-ul-sort-handle]'):
    row.querySelector('[data-category-delta="'+delta+'"]:not(:disabled)')||row.querySelector('[data-ul-sort-handle]');
   focus?.focus({preventScroll:true});
   refreshCategoryPreview();
  }
  global.CoffeeCoverLayout.bindSortPointer(list,moveCategory);
  list.addEventListener('click',event=>{
   const control=event.target.closest('[data-category-delta]');
   if(!control)return;
   const from=[...list.children].indexOf(control.closest('li'));
   moveCategory(from,from+Number(control.dataset.categoryDelta));
  });
  const resetLayout=layout.querySelector('[data-ul-reset-all]');
  const originalGroup=label=>[...layout.querySelectorAll(':scope > details.ul-layout-group')].find(group=>
   group.querySelector(':scope > summary')?.textContent===label);
  const mapGroup=originalGroup('地圖與店家');
  mapGroup.querySelector(':scope > summary').textContent='地圖';
  mapGroup.dataset.ulNavGroup='map';
  const menuGroup=document.createElement('details');
  menuGroup.className='ul-layout-group';
  menuGroup.dataset.ulNavGroup='menu';
  menuGroup.open=true;
  menuGroup.innerHTML='<summary>菜單</summary>';
  for(const label of ['圖層位置與圓角','首頁與導覽','餐點與點餐','模組版面']){
   const group=originalGroup(label);
   if(group)menuGroup.append(group);
  }
  const ordersGroup=document.createElement('details');
  ordersGroup.className='ul-layout-group';
  ordersGroup.dataset.ulNavGroup='receipt';
  ordersGroup.innerHTML='<summary>訂單</summary>';
  ordersGroup.append(checkoutEditor);
  const accountGroup=document.createElement('details');
  accountGroup.className='ul-layout-group';
  accountGroup.dataset.ulNavGroup='user';
  accountGroup.innerHTML='<summary>我的</summary>';
  accountGroup.append(rewardEditor);
  activityGroup.append(liveEditor);
  originalGroup('直播間與集點')?.remove();
  for(const group of [mapGroup,menuGroup,activityGroup,ordersGroup,accountGroup])resetLayout.before(group);
  function registerSectionShortcuts(){
   let spotlightTimer;
   function revealPreview(section,label){
    const group=section.closest('[data-ul-nav-group]')?.dataset.ulNavGroup||'menu';
    const name=label+' '+(section.parentElement?.closest('details')?.querySelector(':scope > summary')?.textContent||'');
    let mode=group,selector='';
    if(group==='menu'){
     mode=/點餐詳情|餐點詳情|商品詳情/.test(name)?'product':/分類|餐點|菜單|加料/.test(name)?'meal':'cover';
     selector=mode==='cover'?(/導覽|底部|下方/.test(name)?'[data-ul-layer="nav-panel"]':/點餐|面板|結帳/.test(name)?'[data-ul-layer="order-panel"]':'[data-ul-layer="copy"]'):mode==='meal'?'.ul-meal-preview':'.ul-detail-preview';
    }else if(group==='receipt')selector='.ul-customer-screen';
    else if(group==='map'||group==='user'||group==='live')selector='.ul-customer-screen';
    else if(group==='activity')mode='activity';
    studio.querySelector('[data-ul-preview-select="'+mode+'"]')?.click();
    const target=(selector&&studio.querySelector('[data-ul-pane="preview"] '+selector))||[...studio.querySelectorAll('[data-ul-pane="preview"] .ul-viewport, [data-ul-pane="preview"] .ul-meal-viewport, [data-ul-pane="preview"] .ul-customer-preview, [data-ul-pane="preview"] .ul-module-preview')].find(node=>!node.hidden);
    studio.querySelectorAll('[data-ul-shortcut-spotlight]').forEach(node=>node.removeAttribute('data-ul-shortcut-spotlight'));
    if(target){
     target.setAttribute('data-ul-shortcut-spotlight','');
     target.scrollIntoView({block:'nearest',inline:'nearest',behavior:'smooth'});
     clearTimeout(spotlightTimer);
     spotlightTimer=setTimeout(()=>target.removeAttribute('data-ul-shortcut-spotlight'),3500);
    }
   }
   const labelOf=summary=>{
    const copy=summary.cloneNode(true);
    copy.querySelectorAll('[data-ul-add-shortcut]').forEach(button=>button.remove());
    return copy.textContent.trim().replace(/\s+/g,' ');
   };
   for(const section of layout.querySelectorAll('details')){
    const group=section.closest('[data-ul-nav-group]');
    if(!group||group===section||section.dataset.ulShortcutId)continue;
    const summary=section.querySelector(':scope > summary');
    if(!summary)continue;
    const parents=[];
    for(let current=section;current&&current!==layout;current=current.parentElement?.closest('details')){
     const heading=current.querySelector(':scope > summary');
     if(heading)parents.unshift(labelOf(heading));
    }
    const label=labelOf(summary),path=parents.join(' › ');
    const id='section:'+path;
    if(sectionShortcuts.has(id))continue;
    section.dataset.ulShortcutId=id;
    const button=document.createElement('button');
    button.type='button';
    button.className='btn secondary ul-section-shortcut';
    button.textContent=label;
    button.title=path;
    button.dataset.ulSectionShortcut=id;
    button.onclick=()=>{
     const chain=[];
     for(let current=section;current&&current!==layout;current=current.parentElement?.closest('details'))chain.unshift(current);
     chain.forEach(item=>{item.open=true;});
     const bounds=layout.getBoundingClientRect(),target=summary.getBoundingClientRect();
     layout.scrollTop+=target.top-bounds.top-16;
     summary.focus({preventScroll:true});
     revealPreview(section,label);
    };
    studio.querySelector('.ul-preview-toolbar').append(button);
    const add=document.createElement('button');
    add.type='button';
    add.className='ul-add-section-shortcut';
    add.dataset.ulAddShortcut=id;
    add.onclick=event=>{
     event.preventDefault();event.stopPropagation();
     const selected=configured().includes(id);
     const previous=state.merchantAdmin.ulsQuickTabs;
     state.merchantAdmin.ulsQuickTabs=selected?configured().filter(item=>item!==id):[...configured(),id];
     if(ctx.save()===false){state.merchantAdmin.ulsQuickTabs=previous;applyQuickTabs();ctx.toast('常用分頁未儲存');return;}
     applyQuickTabs();
     ctx.toast((selected?'已取消':'已加入')+'常用分頁：'+label);
    };
    summary.append(add);
    const option=document.createElement('label');
    const input=document.createElement('input');
    input.type='checkbox';input.dataset.ulQuickTab=id;
    option.append(input,document.createTextNode(path));
    const category=parents[0]||'其他設定';
    let optionGroup=[...quickTabSettings.querySelectorAll('[data-ul-quick-tab-group]')].find(item=>item.dataset.ulQuickTabGroup===category);
    if(!optionGroup){
     optionGroup=document.createElement('fieldset');
     optionGroup.dataset.ulQuickTabGroup=category;
     const legend=document.createElement('legend');legend.textContent=category;
     const items=document.createElement('div');items.className='ul-quick-tab-group-items';
     optionGroup.append(legend,items);
     quickTabSettings.querySelector('.ul-quick-tab-options').append(optionGroup);
    }
    optionGroup.querySelector('.ul-quick-tab-group-items').append(option);
    sectionShortcuts.set(id,{button,add});
   }
   applyQuickTabs();
  }
  registerSectionShortcuts();
  studio.addEventListener('ul-customer-free-page',event=>{
   const group=layout.querySelector('[data-ul-nav-group="'+event.detail.page+'"]');
   if(!group)return;
   group.append(event.detail.editor);
   group.open=true;
   registerSectionShortcuts();
  });
  studio.addEventListener('ul-open-menu',()=>{menuGroup.open=true;});
 }
 function openToppingPrices(){
  const toppings=global.CoffeeDrinkToppings;
  const prices=state.drinkToppingPrices;
  const visible=new Set(toppings.visible(state.drinkToppingVisibility));
  ctx.openSheet('<div class="sheet-head"><h2>飲料加料與價格</h2><p>開啟要在顧客點餐頁顯示的加料。</p></div>'+
   '<form class="meal-form" data-topping-prices><label>加料分類<select>'+
   toppings.groups.map((group,index)=>'<option value="'+index+'">'+esc(group.label)+'</option>').join('')+'</select></label>'+
   toppings.groups.map((group,index)=>'<fieldset data-topping-price-group="'+index+'" '+(index?'hidden':'')+'><legend>'+esc(group.label)+'</legend>'+
    group.names.map(name=>'<div class="topping-setting"><label class="coffee-delivery-switch">'+
     '<input type="checkbox" role="switch" name="shown" value="'+esc(name)+'" '+(visible.has(name)?'checked':'')+
     ' aria-label="顯示'+esc(name)+'">'+esc(name)+'</label>'+
     '<label>價格 NT$<input type="number" min="0" max="100000" step="1" name="'+esc(name)+
     '" aria-label="'+esc(name)+'價格" value="'+(toppings.validPrice(prices?.[name])?prices[name]:'')+
     '" placeholder="未定價，暫不加價"></label></div>').join('')+'</fieldset>').join('')+
   '<p role="status"></p><button type="submit" class="btn primary">儲存加料設定</button></form>');
  const form=document.querySelector('[data-topping-prices]');
  form.querySelector('select').onchange=event=>{
   for(const group of form.querySelectorAll('[data-topping-price-group]'))group.hidden=group.dataset.toppingPriceGroup!==event.target.value;
  };
  form.onsubmit=event=>{
   event.preventDefault();
   const prices=Object.fromEntries(toppings.names.map(name=>[name,form.elements.namedItem(name).value])
    .filter(([,value])=>value!=='').map(([name,value])=>[name,Number(value)]));
   if(Object.values(prices).some(value=>!toppings.validPrice(value)))return;
   const previous={prices:state.drinkToppingPrices,visibility:state.drinkToppingVisibility};
   state.drinkToppingPrices=prices;
   state.drinkToppingVisibility=toppings.normalize([...form.querySelectorAll('[name="shown"]:checked')].map(input=>input.value));
   if(!ctx.save()){
    state.drinkToppingPrices=previous.prices;
    state.drinkToppingVisibility=previous.visibility;
    form.querySelector('[role="status"]').textContent='儲存失敗，加料設定尚未更新。';
    return;
   }
   root.querySelector('.ul-phone')?.dispatchEvent(new Event('ul-toppings-saved'));
   ctx.closeSheet();
   ctx.toast('已儲存加料設定');
  };
 }
 const merchantStore='jiaen-coffee';
 function bindMerchantLogin(form,onSuccess){
  const code=form.elements.passcode,status=form.querySelector('[role="status"]'),submit=form.querySelector('button');
  form.onsubmit=async event=>{
   event.preventDefault();
   const passcode=code.value.trim();
   code.value='';
   submit.disabled=true;
   status.textContent='正在登入…';
   try{
    await global.CoffeeMerchantSession.login(merchantStore,passcode);
    status.textContent='';
    onSuccess?.();
   }catch(error){status.textContent=error.message;}
   finally{submit.disabled=false;}
  };
 }
 function merchantLoginForm(){
  return '<form class="meal-form" data-merchant-login><label>店家管理通行碼<input name="passcode" type="password" autocomplete="current-password" minlength="10" maxlength="256" required></label>'+
    '<button type="submit" class="btn primary">登入</button><p role="status"></p></form>';
 }
 function openMerchantLogin(){
  const existing=root?.querySelector('[data-merchant-login]');
  if(existing){existing.elements.passcode.focus();return;}
  const main=root?.querySelector('.ma-main');
  if(!main)return;
  const panel=document.createElement('section');
  panel.className='ma-panel';
  panel.dataset.maLoginPanel='';
  panel.innerHTML='<h2>店家登入</h2>'+merchantLoginForm();
  main.querySelector('.ma-module-tabs')?.after(panel);
  const form=panel.querySelector('[data-merchant-login]');
  bindMerchantLogin(form,()=>{draw();ctx.toast('店家已登入');});
  form.elements.passcode.focus();
 }
 async function logoutMerchant(button){
  button.disabled=true;
  try{await global.CoffeeMerchantSession.logout(merchantStore);draw();ctx.toast('已登出店家');}
  catch(error){ctx.toast(error.message||'登出失敗');button.disabled=false;}
 }
 function openUlsPublish(){
  ctx.closeUlsEditor();
  const localDraftMode=new URLSearchParams(location.search).get('merchant-draft')==='local';
  const draftUrl=new URL(location.href);
  if(localDraftMode)draftUrl.searchParams.delete('merchant-draft');
  else draftUrl.searchParams.set('merchant-draft','local');
  draftUrl.hash='#merchant/uls';
  const slides=Object.values(state.builder?.coverLayout?.slides||{});
  const cards=Object.values(state.mealCards||{});
  const uploads=new Set([...slides,...cards].map(item=>item.image).filter(image=>image?.startsWith('data:image/')));
  const saved={repo:'jin358-cmd/coffee',branch:'uls-publish',...state.ulsPublishSettings};
  const fields=[
   ['projectUrl','Supabase 專案網址','https://project-ref.supabase.co','url'],
   ['bucket','Supabase 照片 Bucket','menu-photos'],
   ['photoPath','照片資料夾路徑','jiaen/menu'],
   ['repo','GitHub 倉庫','owner/repo 或 GitHub 倉庫網址'],
   ['branch','GitHub 發布分支','uls-publish'],
   ['manifestPath','GitHub 版本檔路徑','releases/menu.json'],
  ];
  ctx.openSheet('<div class="sheet-head"><h2>確認發布</h2></div>'+
   '<p>此瀏覽器的已儲存內容包含 '+ctx.menu.length+' 道餐點與 '+uploads.size+' 張在 ULS 或餐點卡片中上傳的照片。</p>'+
   '<p class="small">目前使用'+(localDraftMode?'此裝置本機草稿':'雲端已發布版本')+'。<a href="'+esc(draftUrl.href)+'">'+(localDraftMode?'返回雲端版本':'核對此裝置本機草稿')+'</a></p>'+
   '<div data-uls-session>'+merchantLoginForm()+'</div>'+
   '<section class="ma-panel" data-code-backup><h3>程式碼雲端備存</h3><p class="small">原始碼版本同步，與菜單、照片及訂單資料分開。</p><p><a href="https://github.com/jin358-cmd/coffee/tree/uls-publish" target="_blank" rel="noopener noreferrer">GitHub 固定發布分支</a></p><p data-code-backup-result role="status">請登入店家後查驗雙平台備存回執。</p><button type="button" class="btn secondary" data-code-backup-check disabled>查驗備存回執</button></section>'+
   '<form class="meal-form" data-uls-publish-settings>'+
   fields.map(([key,label,placeholder,type='text'])=>'<label>'+label+'<input name="'+key+'" type="'+type+
    '" maxlength="300" spellcheck="false" value="'+esc(saved[key]||'')+'" placeholder="'+esc(placeholder)+'"></label>').join('')+
   '<p class="small" data-uls-connection>正在確認 Supabase 連線…</p>'+
   '<p class="small" data-uls-auth-status></p>'+
   '<p role="status"></p><div class="buttons"><button type="submit" class="btn secondary">儲存發布設定</button>'+
   '<button type="submit" data-uls-publish-confirm class="btn primary" disabled>確認發布</button></div></form>');
  const form=document.querySelector('[data-uls-publish-settings]');
  const status=form.querySelector('[role="status"]');
  const connection=form.querySelector('[data-uls-connection]');
  const publish=form.querySelector('[data-uls-publish-confirm]');
  const session=global.CoffeeMerchantSession;
  const loginBox=document.querySelector('[data-uls-session]');
  const authStatus=form.querySelector('[data-uls-auth-status]');
  const endpoint='/api/uls-publish';
  let cloud,publishing=false;
  const backupPanel=document.querySelector('[data-code-backup]');
  const backupResult=backupPanel.querySelector('[data-code-backup-result]');
  const backupCheck=backupPanel.querySelector('[data-code-backup-check]');
  let checkingBackup=false;
  function appendBackupLink(label,url){
   const row=document.createElement('span');
   row.style.display='block';
   const link=document.createElement('a');
   link.textContent=label;link.href=url;link.target='_blank';link.rel='noopener noreferrer';
   row.append(link);backupResult.append(row);
  }
  function backupText(value){
   const row=document.createElement('span');row.style.display='block';row.textContent=value;backupResult.append(row);
  }
  backupCheck.onclick=async()=>{
   if(checkingBackup||!session.authenticated(merchantStore))return;
   checkingBackup=true;refreshAuth();
   backupResult.textContent='正在讀回備存回執…';
   try{
    const response=await fetch('/api/code-backup/status',{headers:{'X-Merchant-Store':merchantStore},cache:'no-store',signal:lifecycle.signal});
    if(!response.ok)throw Error('readback_failed');
    const result=await response.json();
    if(!form.isConnected||!session.authenticated(merchantStore))return;
    backupResult.textContent='';
    backupText('網站版本：v'+result.version);
    if(result.drive?.folderUrl)appendBackupLink('Google Drive 固定備份資料夾',result.drive.folderUrl);
    else backupText('Google Drive 固定路徑尚未設定');
    if(result.receiptVersion)backupText('回執版本：v'+result.receiptVersion);
    if(result.github?.verified){appendBackupLink('GitHub '+result.github.tag+' · '+result.github.commit.slice(0,12),result.github.tagUrl);backupText('GitHub 讀回：'+new Date(result.github.verifiedAt).toLocaleString('zh-TW'));}
    else backupText('GitHub 版本尚未通過回執查驗');
    if(result.drive?.verified){appendBackupLink(result.drive.name,result.drive.fileUrl);backupText('Drive 上傳：'+new Date(result.drive.modifiedAt).toLocaleString('zh-TW'));backupText('Drive 讀回：'+new Date(result.drive.verifiedAt).toLocaleString('zh-TW'));backupText('SHA-256：'+result.drive.sha256);}
    else backupText('Drive 檔案尚未通過回執查驗');
    backupText(result.state==='verified_at_receipt'?'雙平台同版已核對（上次驗證回執，非即時檢查）':result.state==='version_mismatch'?'回執與目前版號不同，尚未驗收':'雙平台備存尚未驗收');
   }catch{if(form.isConnected)backupResult.textContent='無法讀回備存回執，尚未驗收。';}
   finally{checkingBackup=false;if(form.isConnected)refreshAuth();}
  };

  function showCloudVersion(){
   connection.textContent='Supabase 已連線。網站與雲端內容統一顯示 v'+(cloud?.nextVersion||cloud?.version||ctx.releaseVersion)+'。';
  }
  function refreshAuth(){
   const signedIn=session.authenticated(merchantStore);
   loginBox.hidden=signedIn;
   authStatus.textContent=signedIn?'已登入店家帳號。':'登入店家帳號後即可發布。';
   publish.disabled=!cloud?.ready||!signedIn||publishing;
   backupCheck.disabled=!signedIn||checkingBackup;
   if(!signedIn)backupResult.textContent='請登入店家後查驗雙平台備存回執。';
  }
  bindMerchantLogin(loginBox.querySelector('form'),refreshAuth);
  const lifecycle=new AbortController();
  const observer=new MutationObserver(()=>{if(!form.isConnected)cleanup();});
  function cleanup(){observer.disconnect();lifecycle.abort();}
  observer.observe(form.parentElement,{childList:true});
  document.getElementById('dialog').addEventListener('close',cleanup,{once:true,signal:lifecycle.signal});
  global.addEventListener('merchant-session-change',refreshAuth,{signal:lifecycle.signal});
  refreshAuth();
  void session.check(merchantStore).catch(()=>{});
  void fetch(endpoint+'/status',{cache:'no-store'}).then(response=>response.json()).then(result=>{
   cloud=result;
   if(!form.isConnected)return;
   for(const [field,value] of [['projectUrl',result.projectUrl],['bucket',result.bucket],['photoPath',result.folder]]){
    if(value&&!form.elements[field].value)form.elements[field].value=value;
   }
   if(result.ready){
    showCloudVersion();
    refreshAuth();
   }else connection.textContent='Supabase 發布尚未啟用。請確認專案已授權，且伺服器已設定 Storage。';
  }).catch(()=>{connection.textContent='暫時無法確認 Supabase 連線。';});
  form.onsubmit=async event=>{
   event.preventDefault();
   const values=Object.fromEntries(fields.map(([key])=>[key,form.elements[key].value.trim()]));
   if(values.projectUrl&&!values.projectUrl.startsWith('https://')){
    status.textContent='Supabase 專案網址請使用 HTTPS。';
    return;
   }
   if(values.repo&&!/^(?:https:\/\/github\.com\/)?[\w.-]+\/[\w.-]+\/?$/.test(values.repo)){
    status.textContent='請輸入 GitHub 倉庫網址或 owner/repo。';
    return;
   }
   if(event.submitter===publish){
    if(!cloud?.ready)return;
    if(values.projectUrl.replace(/\/$/,'')!==cloud.projectUrl||values.bucket!==cloud.bucket||values.photoPath!==cloud.folder){
     status.textContent='發布目的地與伺服器已授權的 Supabase 設定不同。';
     return;
    }
    if(!session.authenticated(merchantStore)||publishing)return;
    publishing=true;
    refreshAuth();
    status.textContent='正在上傳照片與菜單…';
    try{
     const {tpl,builder,taxonomyV148,mealCards,priceOverrides,drinkToppingPrices,drinkToppingVisibility,merchantAdmin,menuPhotoColumns}=state;
     const submitted={builder,savedAt:state.ulsLayoutSavedAt};
     const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json',
      'X-Merchant-Store':merchantStore},
      body:JSON.stringify({tpl,builder,taxonomyV148,mealCards,priceOverrides,drinkToppingPrices,drinkToppingVisibility,menuPhotoColumns,
       merchantAdmin:{shop:merchantAdmin?.shop,availability:merchantAdmin?.availability,drinkToppingProducts:enabledDrinkToppings()},carousel:global.CHAOXI_CAROUSEL?.getSettings()})});
     const result=await response.json();
     if(!response.ok){
      if(response.status===401)session.invalidate(merchantStore);
      status.textContent=({401:'店家登入已失效，請重新登入。',422:'照片或菜單格式無法發布。',
       429:'嘗試次數過多，請稍候再試。',502:'Supabase 上傳失敗，請確認 Storage 權限。'})[response.status]||'雲端發布失敗。';
      return;
     }
     const savedVersion=global.builder.noteUlsPublished(result,submitted);
     cloud={...cloud,version:result.version,nextVersion:result.nextVersion};
     showCloudVersion();
     const link=document.createElement('a');
     link.href=new URL('/?release='+encodeURIComponent(result.revision),location.origin).href;
     link.target='_blank';
     link.rel='noopener noreferrer';
     link.textContent='開啟已發布的顧客端';
     status.replaceChildren('已發布雲端版本 v'+result.version+'。 '+(savedVersion?'':'本機版本紀錄暫時無法更新。 '),link);
    }catch{status.textContent='雲端連線中斷，請重新開啟發布視窗確認後再試。';}
    finally{publishing=false;refreshAuth();}
    return;
   }
   const previous=state.ulsPublishSettings;
   state.ulsPublishSettings=values;
   if(!ctx.save()){
    state.ulsPublishSettings=previous;
    status.textContent='儲存失敗，發布設定尚未更新。';
    return;
   }
   status.textContent='發布設定已儲存在此瀏覽器。';
  };
 }
 function mountUlsMealPreview(studio){
  const selectEditor=(key,reveal)=>global.CoffeeCoverLayout.markEditor(studio,key,reveal);
  const preview=studio.querySelector('[data-ul-pane="preview"]');
  const cover=preview.querySelector('.ul-viewport');
  const controls=document.createElement('div');
  controls.className='ul-device-controls ul-preview-modes';
  controls.innerHTML='<button type="button" class="btn secondary" data-ul-preview-select="cover" aria-pressed="true">輪播預覽</button>'+
   '<button type="button" class="btn secondary" data-ul-preview-select="meal" aria-pressed="false">餐點預覽</button>'+
   '<button type="button" class="btn secondary" data-ul-preview-select="product" aria-pressed="false">點餐詳情</button>'+
   '<button type="button" class="btn secondary" data-ul-preview-select="activity" aria-pressed="false">活動</button>'+
   '<button type="button" class="btn secondary" data-ul-preview-select="map" aria-pressed="false">地圖</button>'+
   '<button type="button" class="btn secondary" data-ul-preview-select="menu" aria-pressed="false">菜單</button>'+
   '<button type="button" class="btn secondary" data-ul-preview-select="receipt" aria-pressed="false">訂單</button>'+
   '<button type="button" class="btn secondary" data-ul-preview-select="user" aria-pressed="false">我的</button>'+
   '<button type="button" class="btn secondary" data-ul-preview-select="live" aria-pressed="false">直播間</button>';
  const [coverButton,menuButton,detailButton,activityButton]=controls.children;
  preview.querySelector('.ul-preview-toolbar').prepend(controls);
  const meal=document.createElement('section');
  meal.className='ul-meal-preview';
  const mealViewport=document.createElement('div');
  mealViewport.className='ul-meal-viewport ul-scaled-viewport';
  mealViewport.hidden=true;
  const inlineMealHost=document.createElement('section');
  inlineMealHost.className='meal-inline-host ul-inline-product-editor';
  inlineMealHost.dataset.ulProductEditor='';
  inlineMealHost.hidden=true;
  studio.append(inlineMealHost);
  const bottomNav=()=>'<nav class="ul-meal-nav-sample" aria-label="顧客功能預覽">'+
   ctx.navItems.map(([id,label])=>'<button type="button" data-ul-nav-preview="'+id+'">'+ctx.icons(id==='map'?'store':id,17)+'<span data-ul-nav-label="'+id+'">'+esc(label)+'</span></button>').join('')+'</nav>';
  meal.innerHTML='<nav aria-label="預覽餐點分類"></nav><div class="ul-meal-results"><label hidden>子分類<select></select></label>'+
   '<div class="ul-meal-cards"></div><input type="file" accept="image/png,image/jpeg,image/webp" hidden>'+
   '<p class="ul-meal-status" role="status"></p></div>'+bottomNav()+
   '<div class="coffee-checkout-placement" data-ul-checkout-placement hidden><span class="coffee-checkout-backdrop" aria-hidden="true"></span><div class="coffee-checkout-bar" tabindex="0" role="button" aria-label="移動結帳條">'+
   global.CoffeeCoverLayout.checkoutBarContent(ctx.icons,1,ctx.money(150))+'</div><div class="coffee-menu-cart-bar" tabindex="0" role="button" aria-label="移動結帳條">'+
   '<button type="button" class="coffee-cart-coupon" tabindex="-1">優惠券</button><div class="coffee-cart-order"><button type="button" class="coffee-cart-summary" tabindex="-1">'+ctx.icons('bag',20)+'<span>1 份</span><strong>'+esc(ctx.money(150))+'</strong></button><button type="button" class="coffee-cart-checkout" tabindex="-1">選好了</button></div></div></div>';
  const toastSample=document.createElement('button');
  toastSample.type='button';
  toastSample.className='ul-add-toast-sample';
  toastSample.textContent='已加入 '+(ctx.menu[0]?.name||'餐點');
  toastSample.setAttribute('aria-label','移動加入餐點通知');
  meal.append(toastSample);
  mealViewport.append(meal);
  preview.append(mealViewport);
  meal.querySelector('[data-ul-nav-preview="menu"]').setAttribute('aria-current','page');
  const nav=meal.querySelector('nav'),sub=meal.querySelector('select'),cards=meal.querySelector('.ul-meal-cards');
  const checkoutPlacement=meal.querySelector('[data-ul-checkout-placement]');
  const checkoutSample=checkoutPlacement.querySelector('.coffee-menu-cart-bar');
  const classicCheckoutSample=checkoutPlacement.querySelector('.coffee-checkout-bar');
  const sampleNavigation=meal.querySelector('.ul-meal-nav-sample');
  const sizeCheckoutPreview=()=>checkoutPlacement.style.setProperty('--checkout-nav-height',sampleNavigation.offsetHeight+10+'px');
  const checkoutObserver=new ResizeObserver(sizeCheckoutPreview);
  checkoutObserver.observe(sampleNavigation);
  studio.ulsAbort.signal.addEventListener('abort',()=>checkoutObserver.disconnect(),{once:true});
  const menuLayout=global.CoffeeCoverLayout;
  let menuPositions=menuLayout.menuObjectPositions(global.builder.getCoverLayout()?.menuObjectPositions);
  let selectedMenuKey=null,menuDrag=null,menuWasDragged=false;
  const menuObjectEditor=document.createElement('details');
  menuObjectEditor.className='ul-activity-photo-editor';
  menuObjectEditor.dataset.ulEditorFor='meal-object';
  menuObjectEditor.innerHTML='<summary>餐點物件位置</summary><p data-menu-object-name role="status">在預覽點選照片、文字、按鍵或分類。</p>'+
   '<p class="small">拖曳物件移動；方向鍵每次移動 1px，按住 Shift 移動 10px。</p>'+
   '<label>水平位置（px）<input type="number" data-menu-object-axis="x" min="-390" max="390" step="1"></label>'+
   '<label>垂直位置（px）<input type="number" data-menu-object-axis="y" min="-844" max="844" step="1"></label>'+
   '<button type="button" class="btn secondary" data-menu-object-edit hidden>編輯選取餐點</button>'+
   '<button type="button" class="btn secondary" data-menu-object-reset>還原選取位置</button>'+
   '<button type="button" class="btn primary" data-menu-object-save>儲存餐點物件位置</button>';
  studio.querySelector('[data-ul-product-type]').before(menuObjectEditor);
  let toastDraft=menuLayout.addToastSettings(global.builder.getCoverLayout()?.addToast);
  const toastEditor=document.createElement('details');
  toastEditor.className='ul-activity-photo-editor';
  toastEditor.dataset.ulEditorFor='add-toast';
  toastEditor.innerHTML='<summary>加入餐點通知</summary><p class="small">在餐點預覽拖曳通知，或用方向鍵移動 1%；按住 Shift 移動 10%。尺寸設為 0 時依內容自動調整。</p>'+
   '<label>水平位置（%）<input type="number" data-add-toast-axis="x" min="5" max="95" step="1"></label>'+
   '<label>垂直位置（%）<input type="number" data-add-toast-axis="y" min="5" max="95" step="1"></label>'+
   '<label>通知寬度（px）<input type="number" data-add-toast-size="width" min="0" max="400" step="1"></label>'+
   '<label>通知高度（px）<input type="number" data-add-toast-size="height" min="0" max="120" step="1"></label>'+
   '<label>文字大小（px）<input type="number" data-add-toast-size="fontSize" min="10" max="24" step="1"></label>'+
   '<label>圓角（px）<input type="number" data-add-toast-size="radius" min="0" max="60" step="1"></label>'+
   '<label>背景顏色<input type="color" data-add-toast-color="backgroundColor"></label>'+
   '<label>文字顏色<input type="color" data-add-toast-color="textColor"></label>'+
   '<button type="button" class="btn secondary" data-add-toast-reset>還原預設通知</button> '+
   '<button type="button" class="btn primary" data-add-toast-save>儲存通知設定</button>';
  menuObjectEditor.before(toastEditor);
  const toastAxes=[...toastEditor.querySelectorAll('[data-add-toast-axis]')];
  const toastSizes=[...toastEditor.querySelectorAll('[data-add-toast-size]')];
  const toastColors=[...toastEditor.querySelectorAll('[data-add-toast-color]')];
  const paintToast=()=>{
   toastSample.style.setProperty('--add-toast-x',toastDraft.x+'%');
   toastSample.style.setProperty('--add-toast-y',toastDraft.y+'%');
   toastSample.style.setProperty('--add-toast-width',toastDraft.width?toastDraft.width+'px':'auto');
   toastSample.style.setProperty('--add-toast-height',toastDraft.height?toastDraft.height+'px':'auto');
   toastSample.style.setProperty('--add-toast-font-size',toastDraft.fontSize+'px');
   toastSample.style.setProperty('--add-toast-radius',toastDraft.radius+'px');
   toastSample.style.setProperty('--add-toast-background',toastDraft.backgroundColor);
   toastSample.style.setProperty('--add-toast-text-color',toastDraft.textColor);
   toastSample.style.fontSize=toastDraft.fontSize+'px';
   for(const input of toastAxes)input.value=toastDraft[input.dataset.addToastAxis];
   for(const input of toastSizes)input.value=toastDraft[input.dataset.addToastSize];
   for(const input of toastColors)input.value=toastDraft[input.dataset.addToastColor];
  };
  const moveToast=(x,y)=>{toastDraft=menuLayout.addToastSettings({...toastDraft,x,y});paintToast();};
  paintToast();
  for(const input of toastAxes)input.onchange=()=>{
   if(!input.reportValidity())return;
   const previous={...toastDraft};
   studio.ulsUndo?.push(()=>{toastDraft=previous;paintToast();});
   moveToast(input.dataset.addToastAxis==='x'?input.valueAsNumber:toastDraft.x,
    input.dataset.addToastAxis==='y'?input.valueAsNumber:toastDraft.y);
  };
  for(const input of toastSizes){
   let before;
   input.onfocus=()=>{before={...toastDraft};};
   input.oninput=()=>{
    if(!input.reportValidity())return;
    toastDraft=menuLayout.addToastSettings({...toastDraft,[input.dataset.addToastSize]:input.valueAsNumber});
    paintToast();
   };
   input.onchange=()=>{
    if(before&&JSON.stringify(before)!==JSON.stringify(toastDraft))studio.ulsUndo?.push(()=>{toastDraft=before;paintToast();});
    before=null;
   };
  }
  for(const input of toastColors){
   let before;
   input.onfocus=()=>{before={...toastDraft};};
   input.oninput=()=>{toastDraft=menuLayout.addToastSettings({...toastDraft,[input.dataset.addToastColor]:input.value});paintToast();};
   input.onchange=()=>{if(before&&JSON.stringify(before)!==JSON.stringify(toastDraft))studio.ulsUndo?.push(()=>{toastDraft=before;paintToast();});before=null;};
  }
  toastEditor.querySelector('[data-add-toast-reset]').onclick=()=>{const previous={...toastDraft};studio.ulsUndo?.push(()=>{toastDraft=previous;paintToast();});toastDraft=menuLayout.addToastSettings();paintToast();};
  toastEditor.querySelector('[data-add-toast-save]').onclick=()=>{
   if(global.builder.saveAddToast(toastDraft))ctx.toast('加入餐點通知設定已儲存');
  };
  let toastDrag;
  toastSample.addEventListener('pointerdown',event=>{
   if(!event.isPrimary||event.button!==0)return;
   for(let group=toastEditor.closest('details.ul-layout-group');group;group=group.parentElement?.closest('details.ul-layout-group'))group.open=true;
   toastEditor.open=true;
   toastSample.setAttribute('data-ul-toast-selected','');
   toastSample.focus({preventScroll:true});
   const ratio=meal.getBoundingClientRect().width/meal.offsetWidth||1;
   toastDrag={id:event.pointerId,x:event.clientX,y:event.clientY,point:{...toastDraft},ratio,recorded:false};
   toastSample.setPointerCapture(event.pointerId);
   event.preventDefault();event.stopPropagation();
  });
  toastSample.addEventListener('pointermove',event=>{
   if(!toastDrag||event.pointerId!==toastDrag.id)return;
   if(!toastDrag.recorded&&Math.hypot(event.clientX-toastDrag.x,event.clientY-toastDrag.y)>3){
    const previous={...toastDrag.point};
    studio.ulsUndo?.push(()=>{toastDraft=previous;paintToast();});
    toastDrag.recorded=true;
   }
   moveToast(Math.max(5,Math.min(95,Math.round(toastDrag.point.x+(event.clientX-toastDrag.x)/toastDrag.ratio/meal.offsetWidth*100))),
    Math.max(5,Math.min(95,Math.round(toastDrag.point.y+(event.clientY-toastDrag.y)/toastDrag.ratio/meal.offsetHeight*100))));
  });
  for(const type of ['pointerup','pointercancel','lostpointercapture'])toastSample.addEventListener(type,event=>{
   if(event.pointerId===toastDrag?.id)toastDrag=null;
  });
  toastSample.addEventListener('keydown',event=>{
   const delta={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[event.key];
   if(!delta)return;
   event.preventDefault();event.stopPropagation();
   const step=event.shiftKey?10:1;
   const previous={...toastDraft};
   studio.ulsUndo?.push(()=>{toastDraft=previous;paintToast();});
   moveToast(Math.max(5,Math.min(95,toastDraft.x+delta[0]*step)),Math.max(5,Math.min(95,toastDraft.y+delta[1]*step)));
  });
  const menuName=menuObjectEditor.querySelector('[data-menu-object-name]');
  const menuAxes=[...menuObjectEditor.querySelectorAll('[data-menu-object-axis]')];
  const menuEdit=menuObjectEditor.querySelector('[data-menu-object-edit]');
  function paintMenuSelection(){
   for(const [key,node] of menuLayout.menuObjectTargets(meal))node.toggleAttribute('data-ul-menu-selected',key===selectedMenuKey);
   if(!selectedMenuKey)return;
   menuName.textContent='正在調整：'+selectedMenuKey.replace(/^dish:/,'餐點 ').replace(/^category:/,'分類 ').replaceAll(':','／');
   const point=menuPositions[selectedMenuKey]||{x:0,y:0};
   for(const input of menuAxes)input.value=point[input.dataset.menuObjectAxis];
   const dish=selectedMenuKey.match(/^dish:([^:]+):/);
   menuEdit.hidden=!dish;
   if(dish)menuEdit.dataset.dishId=dish[1];
  }
  function selectMenuObject(node){
   const key=menuLayout.menuObjectKey(node);
   if(!key)return;
   selectedMenuKey=key;
   menuObjectEditor.open=true;
   paintMenuSelection();
  }
  function moveMenuObject(x,y){
   if(!selectedMenuKey)return;
   menuPositions[selectedMenuKey]={x:Math.max(-390,Math.min(390,Math.round(x))),
    y:Math.max(-844,Math.min(844,Math.round(y)))};
   menuLayout.applyMenuObjectPositions(meal,menuPositions);
   paintMenuSelection();
  }
  function recordMenuMove(key){
   const previous=menuPositions[key]?{...menuPositions[key]}:null;
   studio.ulsUndo?.push(()=>{
    if(previous)menuPositions[key]=previous;else delete menuPositions[key];
    selectedMenuKey=key;menuLayout.applyMenuObjectPositions(meal,menuPositions);paintMenuSelection();
   });
  }
  for(const input of menuAxes)input.onchange=()=>{
   if(!input.reportValidity())return;
   const point=menuPositions[selectedMenuKey]||{x:0,y:0};
   if(selectedMenuKey)recordMenuMove(selectedMenuKey);
   moveMenuObject(input.dataset.menuObjectAxis==='x'?input.valueAsNumber:point.x,
    input.dataset.menuObjectAxis==='y'?input.valueAsNumber:point.y);
  };
  menuObjectEditor.querySelector('[data-menu-object-reset]').onclick=()=>{
   if(!selectedMenuKey)return;
   recordMenuMove(selectedMenuKey);
   delete menuPositions[selectedMenuKey];
   menuLayout.applyMenuObjectPositions(meal,menuPositions);
   paintMenuSelection();
  };
  menuObjectEditor.querySelector('[data-menu-object-save]').onclick=()=>{
   if(global.builder.saveMenuObjectPositions(menuPositions))ctx.toast('餐點物件位置已儲存');
  };
  studio.querySelector('[data-ul-save]').addEventListener('click',()=>{
   if(preview.dataset.ulPreviewMode==='meal'){
    global.builder.saveMenuObjectPositions(menuPositions);
    global.builder.saveAddToast(toastDraft);
   }
  },true);
  menuEdit.onclick=()=>{
   const product=ctx.menu.find(item=>item.id===menuEdit.dataset.dishId);
   if(product)openInlineMeal(product);
  };
  meal.addEventListener('pointerdown',event=>{
   if(mealViewport.hidden||!event.isPrimary||event.button!==0||event.target.closest('.coffee-checkout-placement'))return;
   const node=event.target.closest('[data-ul-menu-part],[data-ul-category-part],[data-ul-edit-meal],[data-category]');
   if(!node)return;
   selectMenuObject(node);
   node.tabIndex=0;node.focus({preventScroll:true});
   const point=menuPositions[selectedMenuKey]||{x:0,y:0};
   menuDrag={node,id:event.pointerId,x:event.clientX,y:event.clientY,point,moved:false};
   node.setPointerCapture(event.pointerId);
  },true);
  meal.addEventListener('pointermove',event=>{
   if(!menuDrag||event.pointerId!==menuDrag.id)return;
   const ratio=meal.getBoundingClientRect().width/meal.offsetWidth||1;
   if(!menuDrag.moved&&Math.hypot(event.clientX-menuDrag.x,event.clientY-menuDrag.y)<4)return;
   if(!menuDrag.moved)recordMenuMove(selectedMenuKey);
   menuDrag.moved=true;menuWasDragged=true;
   moveMenuObject(menuDrag.point.x+(event.clientX-menuDrag.x)/ratio,menuDrag.point.y+(event.clientY-menuDrag.y)/ratio);
  },true);
  for(const type of ['pointerup','pointercancel','lostpointercapture'])
   meal.addEventListener(type,event=>{if(event.pointerId===menuDrag?.id)menuDrag=null;},true);
  meal.addEventListener('click',event=>{
   if(!menuWasDragged)return;
   menuWasDragged=false;event.preventDefault();event.stopImmediatePropagation();
  },true);
  meal.addEventListener('keydown',event=>{
   const delta={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[event.key];
   const node=event.target.closest('[data-ul-menu-part],[data-ul-category-part],[data-ul-edit-meal],[data-category]');
   if(!delta||!node||event.target.matches('input,select,textarea'))return;
   event.preventDefault();event.stopPropagation();
   selectMenuObject(node);
   const point=menuPositions[selectedMenuKey]||{x:0,y:0},step=event.shiftKey?10:1;
   recordMenuMove(selectedMenuKey);
   moveMenuObject(point.x+delta[0]*step,point.y+delta[1]*step);
  },true);
  const {checkoutBarSettings,applyCheckoutBar}=global.CoffeeCoverLayout;
  let checkoutPreview=checkoutBarSettings(),onCheckoutMove,checkoutDrag;
  function positionCheckoutPreview(position){
   checkoutPreview={...checkoutPreview,...position};
   applyCheckoutBar(checkoutPlacement,checkoutPreview);
   onCheckoutMove?.(position);
  }
  for(const sample of [checkoutSample,classicCheckoutSample]){
  sample.onpointerdown=event=>{
   if(!event.isPrimary||event.button!==0)return;
   const area=checkoutPlacement.getBoundingClientRect(),box=sample.getBoundingClientRect();
   checkoutDrag={id:event.pointerId,x:event.clientX,y:event.clientY,start:{...checkoutPreview},width:area.width-box.width,height:area.height-box.height,recorded:false};
   sample.setPointerCapture(event.pointerId);
  };
  sample.onpointermove=event=>{
   if(checkoutDrag?.id!==event.pointerId)return;
   const {x,y,start,width,height}=checkoutDrag;
   if(!checkoutDrag.recorded&&Math.hypot(event.clientX-x,event.clientY-y)>3){
    const previous={...start};studio.ulsUndo?.push(()=>positionCheckoutPreview(previous));checkoutDrag.recorded=true;
   }
   const offset=(value,travel,distance)=>travel>0?Math.round(Math.max(0,Math.min(100,value+100*distance/travel))):value;
   positionCheckoutPreview({x:offset(start.x,width,event.clientX-x),y:offset(start.y,height,event.clientY-y)});
  };
  sample.onlostpointercapture=()=>{checkoutDrag=null;};
  sample.onkeydown=event=>{
   const step={ArrowUp:[0,-2],ArrowDown:[0,2],ArrowLeft:[-2,0],ArrowRight:[2,0]}[event.key];
   if(!step)return;
   event.preventDefault();
   const previous={...checkoutPreview};studio.ulsUndo?.push(()=>positionCheckoutPreview(previous));
   const limit=(n)=>Math.max(0,Math.min(100,n));
   positionCheckoutPreview({x:limit(checkoutPreview.x+step[0]),y:limit(checkoutPreview.y+step[1])});
  };
  }
  const input=meal.querySelector('[type="file"]'),status=meal.querySelector('[role="status"]');
  const catalog=()=>global.RESTAURANT_CATALOG.categories;
  const photo=p=>global.menuProductImage(p).src;
  const productType=studio.querySelector('[data-ul-product-type]');
  const detail=document.createElement('section');
  detail.className='ul-product-preview';
  detail.hidden=true;
  preview.append(detail);
  const modulePreview=document.createElement('section');
  modulePreview.className='ul-module-preview';
  modulePreview.hidden=true;
  modulePreview.innerHTML='<div class="ul-module-preview-heading"><h3></h3><output></output></div><div data-ul-module-demo></div>';
  preview.append(modulePreview);
  const moduleDemo=modulePreview.querySelector('[data-ul-module-demo]');
  const customer=document.createElement('section');
  customer.className='ul-customer-preview ul-scaled-viewport';
  customer.hidden=true;
  customer.innerHTML='<div class="ul-customer-screen"><iframe title="顧客端操作預覽"></iframe></div>';
  preview.append(customer);
  const frame=customer.querySelector('iframe');
  let customerPage='menu';
  let freePositions=global.CoffeeCoverLayout.freeObjectPositions(global.builder.getCoverLayout()?.freeObjectPositions);
  let selectedFreeObject=null;
  const freeEditor=document.createElement('details');
  freeEditor.className='ul-activity-photo-editor';
  freeEditor.dataset.ulEditorFor='free-object';
  freeEditor.innerHTML='<summary>頁面物件位置與字型</summary><p data-free-object-name role="status">在預覽點選文字、照片、按鍵或面板。</p>'+
   '<p class="small">拖曳物件移動；方向鍵每次 1px，按住 Shift 移動 10px。</p>'+
   '<label>水平位置（px）<input type="number" data-free-object-axis="x" min="-390" max="390" step="1"></label>'+
   '<label>垂直位置（px）<input type="number" data-free-object-axis="y" min="-844" max="844" step="1"></label>'+
   '<label>寬度（px；留空使用原始寬度）<input type="number" data-free-object-size="width" min="16" max="800" step="1"></label>'+
   '<label>高度（px；留空使用原始高度）<input type="number" data-free-object-size="height" min="16" max="844" step="1"></label>'+
   '<label>字體大小（px；留空使用原始大小）<input type="number" data-free-object-font-size min="8" max="96" step="1"></label>'+
   '<label>字型<select data-free-object-font-family><option value="">原始字型</option><option value="sans">黑體</option><option value="serif">明體</option><option value="rounded">圓體</option><option value="mono">等寬</option></select></label>'+
   '<label>圓角（px；留空使用原始樣式）<input type="number" data-free-object-radius min="0" max="80" step="1"></label>'+
   '<label>文字顏色 <input type="checkbox" data-free-object-color-enabled aria-label="套用文字顏色"> <input type="color" data-free-object-color value="#203b30" aria-label="文字顏色"></label>'+
   '<label>背景顏色 <input type="checkbox" data-free-object-background-enabled aria-label="套用背景顏色"> <input type="color" data-free-object-background value="#ffffff" aria-label="背景顏色"></label>'+
   '<button type="button" class="btn secondary" data-free-object-reset>還原選取位置</button> ' +
   '<button type="button" class="btn primary" data-free-object-save>儲存物件設定</button>';
  studio.querySelector('[data-ul-pane="layout"] [data-ul-reset-all]').before(freeEditor);
  const freeContentEditor=document.createElement('section');
  freeContentEditor.className='ul-editor-group';
  freeContentEditor.hidden=true;
  freeContentEditor.innerHTML='<h3 class="ul-pane-heading">頁面文字內容</h3><p data-free-content-name role="status">在手機預覽選取文字。</p>'+
   '<label>文字內容<input type="text" data-free-object-text maxlength="120" placeholder="選取純文字物件後編輯"></label>';
  studio.querySelector('[data-ul-pane="content"] .ul-pane-heading').after(freeContentEditor);
  freeEditor.hidden=true;
  const freeAxes=[...freeEditor.querySelectorAll('[data-free-object-axis]')];
  const freeText=freeContentEditor.querySelector('[data-free-object-text]');
  function restoreFreeText(selector){
   for(const node of frame.contentDocument?.querySelectorAll(selector)||[]){
    if(node.hasAttribute('data-ul-original-text')){
     node.textContent=node.getAttribute('data-ul-original-text');
     node.removeAttribute('data-ul-original-text');
    }
   }
  }
  function paintFreeSelection(label){
   freeEditor.querySelector('[data-free-object-name]').textContent=selectedFreeObject?'正在調整：'+label:'在預覽點選文字、照片、按鍵或面板。';
   const point=freePositions[selectedFreeObject]||{x:0,y:0};
   for(const input of freeAxes)input.value=point[input.dataset.freeObjectAxis];
   for(const input of freeEditor.querySelectorAll('[data-free-object-size]'))input.value=point[input.dataset.freeObjectSize]??'';
   freeEditor.querySelector('[data-free-object-font-size]').value=point.fontSize??'';
   freeEditor.querySelector('[data-free-object-font-family]').value=point.fontFamily??'';
   freeEditor.querySelector('[data-free-object-radius]').value=point.radius??'';
   for(const key of ['color','background']){
    freeEditor.querySelector('[data-free-object-'+key+'-enabled]').checked=!!point[key];
    freeEditor.querySelector('[data-free-object-'+key+']').value=point[key]??(key==='color'?'#203b30':'#ffffff');
   }
   freeContentEditor.querySelector('[data-free-content-name]').textContent=selectedFreeObject?'正在編輯：'+label:'在手機預覽選取文字。';
   const node=selectedFreeObject&&frame.contentDocument?.querySelector(selectedFreeObject);
   const editable=!!node&&!node.childElementCount&&!node.closest('#ord-customer-stage-history,.ord-order-row,[data-live-online],[data-live-badge],[data-live-follow],[data-live-product],[data-live-chat-panel]');
   freeText.disabled=!editable;
   freeText.value=editable?(point.text??node.getAttribute('data-ul-original-text')??node.textContent.trim()):'';
   const shopCardText=customerPage==='map'&&!!node?.closest('.cq-shop-card [data-shop-card-open]')&&
    node.matches('strong,.cq-shop-card-type,.cq-shop-card-intro,.cq-shop-card-address');
   freeContentEditor.hidden=!editable||shopCardText;
  }
  function moveFreeObject(selector,x,y){
   freePositions[selector]={...freePositions[selector],x:Math.max(-390,Math.min(390,Math.round(x))),y:Math.max(-844,Math.min(844,Math.round(y)))};
   paintFreeSelection(frame.ulsFreeLayoutEditor.label||selector);
   frame.contentWindow?.CoffeeCoverLayout?.applyFreeObjectPositions(frame.contentDocument,freePositions);
  }
  function recordFreeMove(selector){
   const previous=freePositions[selector]?{...freePositions[selector]}:null;
   studio.ulsUndo?.push(()=>{
    if(previous)freePositions[selector]=previous;
    else{
     delete freePositions[selector];
     restoreFreeText(selector);
     for(const node of frame.contentDocument?.querySelectorAll(selector)||[])for(const property of ['translate','font-size','font-family','width','height','border-radius','color','background-color'])node.style.removeProperty(property);
    }
    if(previous){
     restoreFreeText(selector);
     for(const node of frame.contentDocument?.querySelectorAll(selector)||[])for(const property of ['font-size','font-family','width','height','border-radius','color','background-color'])node.style.removeProperty(property);
     frame.contentWindow?.CoffeeCoverLayout?.applyFreeObjectPositions(frame.contentDocument,freePositions);
    }
    selectedFreeObject=selector;paintFreeSelection(frame.ulsFreeLayoutEditor.label||selector);
   });
  }
  frame.ulsFreeLayoutEditor={enabled:false,positions:freePositions,onBeginMove:recordFreeMove,onSelect(selector,label,node){
   selectedFreeObject=selector;
   this.label=label;
   freeEditor.open=true;
   paintFreeSelection(label);
   if(customerPage==='map'&&node?.closest('.cq-shop-card [data-shop-card-open]')){
    const part=node.matches('strong')?'title':node.matches('.cq-shop-card-intro')?'intro':node.matches('.cq-shop-card-type')?'type':node.matches('.cq-shop-card-address')?'address':null;
    if(part)studio.dispatchEvent(new CustomEvent('ul-map-card-text-select',{detail:{part,shopId:frame.contentWindow?.ChaoqiMap?.getPreviewShopCardId?.()}}));
   }
  },onMove:moveFreeObject};
  for(const input of freeAxes)input.onchange=()=>{
   if(!selectedFreeObject||!input.reportValidity())return;
   const point=freePositions[selectedFreeObject]||{x:0,y:0};
   recordFreeMove(selectedFreeObject);
   moveFreeObject(selectedFreeObject,input.dataset.freeObjectAxis==='x'?input.valueAsNumber:point.x,
    input.dataset.freeObjectAxis==='y'?input.valueAsNumber:point.y);
  };
  for(const input of freeEditor.querySelectorAll('[data-free-object-size]'))input.onchange=()=>{
   if(!selectedFreeObject||!input.reportValidity())return;
   const axis=input.dataset.freeObjectSize,previous=freePositions[selectedFreeObject]||{x:0,y:0};
   recordFreeMove(selectedFreeObject);
   freePositions[selectedFreeObject]={...previous};
   if(input.value==='')delete freePositions[selectedFreeObject][axis];
   else freePositions[selectedFreeObject][axis]=input.valueAsNumber;
   for(const node of frame.contentDocument?.querySelectorAll(selectedFreeObject)||[]){
    if(input.value==='')node.style.removeProperty(axis);
    else node.style[axis]=input.value+'px';
   }
   paintFreeSelection(frame.ulsFreeLayoutEditor.label||selectedFreeObject);
  };
  freeEditor.querySelector('[data-free-object-font-size]').onchange=event=>{
   if(!selectedFreeObject||!event.target.reportValidity())return;
   const input=event.target,previous=freePositions[selectedFreeObject]||{x:0,y:0};
   recordFreeMove(selectedFreeObject);
   freePositions[selectedFreeObject]={...previous};
   if(input.value==='')delete freePositions[selectedFreeObject].fontSize;
   else freePositions[selectedFreeObject].fontSize=input.valueAsNumber;
   for(const node of frame.contentDocument?.querySelectorAll(selectedFreeObject)||[]){
    if(input.value==='')node.style.removeProperty('font-size');
    else node.style.fontSize=input.value+'px';
   }
   paintFreeSelection(frame.ulsFreeLayoutEditor.label||selectedFreeObject);
  };
  freeEditor.querySelector('[data-free-object-font-family]').onchange=event=>{
   if(!selectedFreeObject)return;
   const value=event.target.value,previous=freePositions[selectedFreeObject]||{x:0,y:0};
   recordFreeMove(selectedFreeObject);
   freePositions[selectedFreeObject]={...previous};
   if(value)freePositions[selectedFreeObject].fontFamily=value;
   else delete freePositions[selectedFreeObject].fontFamily;
   for(const node of frame.contentDocument?.querySelectorAll(selectedFreeObject)||[])node.style.removeProperty('font-family');
   frame.contentWindow?.CoffeeCoverLayout?.applyFreeObjectPositions(frame.contentDocument,freePositions);
   paintFreeSelection(frame.ulsFreeLayoutEditor.label||selectedFreeObject);
  };
  const changeFreeAppearance=(key,value)=>{
   if(!selectedFreeObject)return;
   const previous=freePositions[selectedFreeObject]||{x:0,y:0};
   recordFreeMove(selectedFreeObject);
   freePositions[selectedFreeObject]={...previous};
   if(value===null)delete freePositions[selectedFreeObject][key];
   else freePositions[selectedFreeObject][key]=value;
   const property={radius:'border-radius',color:'color',background:'background-color'}[key];
   for(const node of frame.contentDocument?.querySelectorAll(selectedFreeObject)||[])node.style.removeProperty(property);
   frame.contentWindow?.CoffeeCoverLayout?.applyFreeObjectPositions(frame.contentDocument,freePositions);
   paintFreeSelection(frame.ulsFreeLayoutEditor.label||selectedFreeObject);
  };
  freeEditor.querySelector('[data-free-object-radius]').onchange=event=>{
   if(event.target.reportValidity())changeFreeAppearance('radius',event.target.value===''?null:event.target.valueAsNumber);
  };
  for(const key of ['color','background']){
   const enabled=freeEditor.querySelector('[data-free-object-'+key+'-enabled]');
   const picker=freeEditor.querySelector('[data-free-object-'+key+']');
   enabled.onchange=()=>changeFreeAppearance(key,enabled.checked?picker.value:null);
   picker.onchange=()=>changeFreeAppearance(key,picker.value);
  }
  freeText.onchange=()=>{
   if(!selectedFreeObject||freeText.disabled||!freeText.reportValidity())return;
   const previous=freePositions[selectedFreeObject]||{x:0,y:0};
   recordFreeMove(selectedFreeObject);
   freePositions[selectedFreeObject]={...previous};
   if(freeText.value.trim())freePositions[selectedFreeObject].text=freeText.value.trim();
   else delete freePositions[selectedFreeObject].text;
   restoreFreeText(selectedFreeObject);
   frame.contentWindow?.CoffeeCoverLayout?.applyFreeObjectPositions(frame.contentDocument,freePositions);
   paintFreeSelection(frame.ulsFreeLayoutEditor.label||selectedFreeObject);
  };
  freeEditor.querySelector('[data-free-object-reset]').onclick=()=>{
   if(!selectedFreeObject)return;
   recordFreeMove(selectedFreeObject);
   delete freePositions[selectedFreeObject];
   restoreFreeText(selectedFreeObject);
   for(const node of frame.contentDocument?.querySelectorAll(selectedFreeObject)||[]){for(const property of ['translate','font-size','font-family','width','height','border-radius','color','background-color'])node.style.removeProperty(property);}
   paintFreeSelection(frame.ulsFreeLayoutEditor.label||selectedFreeObject);
  };
  freeEditor.querySelector('[data-free-object-save]').onclick=()=>{
   if(global.builder.saveFreeObjectPositions(freePositions))ctx.toast('頁面物件設定已儲存');
  };
  studio.querySelector('[data-ul-save]').addEventListener('click',()=>{
   if(preview.dataset.ulPreviewMode==='customer'&&frame.ulsFreeLayoutEditor.enabled)global.builder.saveFreeObjectPositions(freePositions);
  },true);
  let refreshCustomer=false, reloadDetail;
  let detailStyle;
  preview.addEventListener('ul-detail-style',event=>{
   detailStyle=event.detail;
   detail.querySelector('iframe')?.contentWindow?.updateUlsProductDetail?.(detailStyle);
  });
  preview.addEventListener('ul-preview-saved',()=>{refreshCustomer=true;});
  preview.addEventListener('ul-toppings-saved',()=>{
   refreshCustomer=true;
   if(preview.dataset.ulPreviewMode==='product')reloadDetail?.();
   if(preview.dataset.ulPreviewMode==='customer')openCustomerPage(customerPage);
  });
  frame.ulsPreviewState=()=>{
   const {tpl,builder,taxonomyV148,mealCards,priceOverrides,drinkToppingPrices,drinkToppingVisibility,merchantAdmin,menuPhotoColumns}=state;
   return structuredClone({tpl,builder,taxonomyV148,mealCards,priceOverrides,drinkToppingPrices,drinkToppingVisibility,menuPhotoColumns,
    carousel:global.CHAOXI_CAROUSEL?.getSettings(),
    merchantAdmin:{shop:merchantAdmin?.shop,availability:merchantAdmin?.availability,drinkToppingProducts:enabledDrinkToppings()}});
  };
  let activityPreview;
  let liveOrderButtonDraft;
  let liveModuleDraft;
  let liveSizeDraft;
  let livePreviewActions;
  let liveDirect=false;
  let mapMarkerDraft;
  let shopCardDraft;
  let shopCardPreviewId;
  let navLabels=state.builder.coverLayout?.navLabels;
  const paintFrameNav=()=>{if(frame.contentDocument)global.CoffeeCoverLayout.applyNavLabels(frame.contentDocument,navLabels);};
  preview.addEventListener('ul-nav-text-change',event=>{navLabels=event.detail;paintFrameNav();});
  function paintCustomerPage(){
   if(customerPage==='live'){
    frame.contentWindow?.CoffeeLive?.[liveDirect?'previewLiveLayout':'previewLiveLobby'](liveOrderButtonDraft,liveModuleDraft,liveSizeDraft,livePreviewActions);
    paintFrameNav();
    return;
   }
   frame.contentWindow?.CoffeeLive?.closeOrderButtonPreview();
   if(customerPage==='map'){
    frame.contentWindow?.ChaoqiMap?.previewMarkerStyle(mapMarkerDraft);
    frame.contentWindow?.ChaoqiMap?.previewShopCard(shopCardDraft,shopCardPreviewId);
   }
   frame.ulsActivityEditor=studio.ulsActivityEditor;
   frame.ulsActivityEditor.enabled=Boolean(activityPreview&&customerPage==='gift'&&studio.ulsActivityEditor?.active);
   if(activityPreview&&customerPage==='gift')frame.contentWindow?.CoffeeActivities?.previewLayout(activityPreview);
   else frame.contentWindow?.showUlsCustomerPage?.(customerPage);
   paintFrameNav();
   bindShopPhotoDrag();
  }
  frame.addEventListener('load',()=>{
   const doc=frame.contentDocument;
   if(doc&&!doc.documentElement.dataset.ulsNavSync){
    doc.documentElement.dataset.ulsNavSync='true';
    frame.contentWindow.addEventListener('click',event=>{
     const button=event.target.closest(':is(#mobile-nav .mobilebar,.coffee-account-nav,.coffee-sheet-nav,.cq-map-bottom-nav,.coffee-activity-bottom-nav,.coffee-live-bottom-nav) [data-ul-layer]');
     if(!button||preview.dataset.ulPreviewMode!=='customer')return;
     const next=button.dataset.ulLayer;
     if(!['map','menu','gift','receipt','user'].includes(next))return;
     event.preventDefault();event.stopImmediatePropagation();
     openCustomerPage(next);
     preview.dispatchEvent(new CustomEvent('ul-nav-chosen',{detail:next}));
    },true);
   }
   paintCustomerPage();
  });
  function bindShopPhotoDrag(){
   const documentInFrame=frame.contentDocument;
   const controller=studio.ulsShopPhotoDragController;
   frame.ulsShopPhotoDrag=customerPage==='map'&&controller?.active();
   if(!documentInFrame||documentInFrame.documentElement.dataset.shopPhotoDragBound)return;
   documentInFrame.documentElement.dataset.shopPhotoDragBound='true';
   documentInFrame.addEventListener('pointerdown',event=>{
    if(customerPage!=='map'||!controller?.active()||event.button!==0)return;
    const target=event.target;
    const banner=target instanceof frame.contentWindow.Element?target.closest('.cq-shop-card [data-shop-card-open]'):null;
    if(!banner||target.closest('strong,.cq-shop-card-intro'))return;
    const bounds=banner.getBoundingClientRect();
    const origin={x:event.clientX,y:event.clientY,...controller.position()};
    let moved=false;
    banner.setPointerCapture(event.pointerId);
    const move=next=>{
     const dx=next.clientX-origin.x,dy=next.clientY-origin.y;
     if(Math.hypot(dx,dy)<3&&!moved)return;
     moved=true;
     const photoX=Math.max(0,Math.min(100,Math.round(origin.photoX+dx/bounds.width*100)));
     const photoY=Math.max(0,Math.min(100,Math.round(origin.photoY+dy/bounds.height*100)));
     controller.move(photoX,photoY);
    };
    const end=()=>{
     banner.removeEventListener('pointermove',move);
     banner.removeEventListener('pointerup',end);
     banner.removeEventListener('pointercancel',end);
     if(moved)banner.addEventListener('click',click=>{click.preventDefault();click.stopImmediatePropagation();},{capture:true,once:true});
    };
    banner.addEventListener('pointermove',move);
    banner.addEventListener('pointerup',end);
    banner.addEventListener('pointercancel',end);
   });
  }
  frame.addEventListener('load',bindShopPhotoDrag);
  let active=catalog()[0]?.name,revision=0;
  const selectedSubs=new Map();
  let paintProductManager=()=>{};
  function paintMealText(){
   const type=global.CoffeeCoverLayout.readType(productType);
   for(const field of cards.querySelectorAll('[data-ul-meal-text]'))field.style.cssText=global.CoffeeCoverLayout.typeStyle(type[field.dataset.ulMealText]);
  }
  function updateCards(){
   const group=catalog().find(item=>item.name===active);
   if(!group)return;
   const items=ctx.menu.filter(p=>p.placements.some(place=>place.category===active&&place.subcategory===sub.value));
   cards.innerHTML=items.map(p=>{
    const prices=p.options.map(option=>global.getDishPrice(p,option)).filter(Number.isFinite);
    return '<button class="ul-meal-tile" type="button" data-ul-edit-meal="'+esc(p.id)+'" aria-label="編輯 '+esc(p.name)+'">'+
     '<img data-ul-menu-part="photo" loading="lazy" src="'+esc(photo(p))+'" alt=""><span><strong data-ul-menu-part="title" data-ul-meal-text="title">'+esc(p.name)+'</strong><small data-ul-menu-part="description" data-ul-meal-text="subtitle">'+esc(p.desc||'')+'</small>'+
     '<b data-ul-menu-part="price" data-ul-meal-text="price">'+(prices.length?esc(ctx.money(Math.min(...prices))):'價格待設定')+'</b><i data-ul-menu-part="add" aria-hidden="true">＋</i></span></button>';
   }).join('')+
    (sub.value?'<div class="ul-meal-upload"><button type="button" class="ul-meal-add" aria-describedby="ul-meal-add-photo-size">＋ 上傳照片並新增餐點</button>'+
    '<p id="ul-meal-add-photo-size" class="small">'+esc(global.COFFEE_PHOTO_UPLOAD_HINT)+'</p></div>':'<button type="button" class="ul-meal-add" data-ma="template" data-section="category" data-ul-content-editor>＋ 先建立子分類</button>');
   paintMealText();
   menuLayout.applyMenuObjectPositions(meal,menuPositions);
   paintMenuSelection();
   paintProductManager();
  }
  function selectCategory(key){
   active=key;
   revision++;
   input.value='';
   status.textContent='';
   nav.innerHTML='<button class="btn secondary" data-category="新品" aria-pressed="false" type="button"><span data-ul-category-part="icon" aria-hidden="true">'+global.categoryIcon('新品')+'</span><span data-ul-category-part="label">新品</span></button>'+catalog().map(item=>'<button class="btn secondary" data-category="'+esc(item.name)+'" aria-pressed="'+(item.name===active)+'" type="button">'+
    '<span data-ul-category-part="icon" aria-hidden="true">'+global.categoryIcon(item.name)+'</span><span data-ul-category-part="label">'+esc(global.categoryDisplayName(item.name))+'</span></button>').join('');
   menuLayout.applyMenuObjectPositions(meal,menuPositions);
   const categories=catalog().find(item=>item.name===active)?.subcategories||[];
   sub.parentElement.hidden=categories.length<2;
   sub.innerHTML=categories.map(item=>'<option value="'+esc(item.name)+'">'+esc(global.subcategoryDisplayName(active,item.name))+'</option>').join('');
   if(categories.some(item=>item.name===selectedSubs.get(active)))sub.value=selectedSubs.get(active);
   updateCards();
  }
  function showPreview(mode){
   if(preview.dataset.ulPreviewMode===mode)return;
   if(mode!=='customer')studio.dispatchEvent(new Event('ul-leave-activity'));
   if(mode!=='customer'){freeEditor.hidden=true;freeContentEditor.hidden=true;frame.ulsFreeLayoutEditor.enabled=false;}
   cover.hidden=mode!=='cover';
   preview.dataset.ulPreviewMode=mode;
   mealViewport.hidden=mode!=='meal';
   detail.hidden=mode!=='product';
   customer.hidden=mode!=='customer';
   modulePreview.hidden=mode!=='module';
   paintPreviewButtons(mode);
   if(mode==='meal')selectCategory(active);
   if(mode==='product'&&!detail.firstElementChild)mountDetail();
   if(mode==='meal')selectEditor('meal-card');
   if(mode==='product')selectEditor('detail-panel');
   if(mode==='customer')selectEditor(customerPage==='map'?'map':null);
   preview.dispatchEvent(new Event('ul-view-change'));
  }
  function paintPreviewButtons(mode){
   for(const [key,button] of [['cover',coverButton],['meal',menuButton],['product',detailButton]])
    button.setAttribute('aria-pressed',String(mode===key));
   activityButton.setAttribute('aria-pressed',String(mode==='customer'&&customerPage==='gift'));
   for(const page of ['map','menu','receipt','user','live'])controls.querySelector('[data-ul-preview-select="'+page+'"]').setAttribute('aria-pressed',String(mode==='customer'&&customerPage===page));
  }
  coverButton.onclick=()=>{studio.dispatchEvent(new Event('ul-open-menu'));showPreview('cover');};
  menuButton.onclick=()=>{studio.dispatchEvent(new Event('ul-open-menu'));showPreview('meal');};
  detailButton.onclick=()=>{studio.dispatchEvent(new Event('ul-open-menu'));showPreview('product');};
  activityButton.onclick=()=>studio.dispatchEvent(new Event('ul-open-activity'));
  for(const page of ['map','menu','receipt','user','live'])controls.querySelector('[data-ul-preview-select="'+page+'"]').onclick=()=>openCustomerPage(page);
  function previewCheckoutBar(settings,onMove){
   checkoutPreview=checkoutBarSettings(settings);
   onCheckoutMove=onMove;
   showPreview('meal');
   checkoutPlacement.hidden=false;
   sizeCheckoutPreview();
   applyCheckoutBar(checkoutPlacement,checkoutPreview);
   selectEditor('checkout-bar');
  }
  function openCustomerPage(page,direct=false){
   customerPage=page;
   liveDirect=page==='live'&&direct;
   if(page!=='gift')studio.dispatchEvent(new Event('ul-leave-activity'));
   preview.dataset.ulCustomerPage=page;
   showPreview('customer');
   paintPreviewButtons('customer');
   const save=studio.querySelector('[data-ul-save]');
   const freePage=['map','menu','receipt','user','live'].includes(page);
   frame.ulsFreeLayoutEditor.enabled=freePage;
   save.hidden=!freePage&&page!=='gift';
   save.setAttribute('aria-label',page==='gift'?'儲存活動版面':'儲存頁面物件位置');
   save.title=save.getAttribute('aria-label');
   studio.querySelector('[data-ul-activity-save]').hidden=page!=='gift';
   freeEditor.hidden=!freePage;
   freeContentEditor.hidden=true;
   if(freePage)studio.dispatchEvent(new CustomEvent('ul-customer-free-page',{detail:{page,editor:freeEditor}}));
   if(!frame.hasAttribute('src')||refreshCustomer){
    const url=new URL(location.pathname,location.origin);
    url.searchParams.set('view','menu');
    url.searchParams.set('v',ctx.releaseVersion);
    refreshCustomer=false;
    frame.src=url.href;
   }else paintCustomerPage();
  }
  function previewActivity(mode,photo,details=false,id){
   activityPreview={mode,photo,details,id,activities:global.builder.getCoverLayout()?.activities};
   openCustomerPage('gift');
  }
  function previewLiveOrderButton(settings,positions,sizes,actions){
   liveOrderButtonDraft=settings;
   liveModuleDraft=positions;
   liveSizeDraft=sizes;
   livePreviewActions=actions;
   openCustomerPage('live',true);
  }
  function previewMapMarkers(settings){
   mapMarkerDraft=settings;
   if(preview.dataset.ulPreviewMode!=='customer'||customerPage!=='map')openCustomerPage('map');
   else frame.contentWindow?.ChaoqiMap?.previewMarkerStyle(settings);
  }
  function previewShopCard(settings,shopId){
   shopCardDraft=settings;
   shopCardPreviewId=shopId;
   if(preview.dataset.ulPreviewMode!=='customer'||customerPage!=='map')openCustomerPage('map');
   else frame.contentWindow?.ChaoqiMap?.previewShopCard(settings,shopId);
  }
  preview.addEventListener('click',event=>{
   const button=event.target.closest('[data-ul-nav-preview]');
   if(!button)return;
   if(event.isTrusted)activityPreview=false;
   openCustomerPage(button.dataset.ulNavPreview);
   if(event.isTrusted)preview.dispatchEvent(new CustomEvent('ul-nav-chosen',{detail:customerPage}));
  });
  preview.addEventListener('ul-detail-change',()=>showPreview('product'));
  productType.addEventListener('input',()=>{showPreview('meal');paintMealText();});
  nav.onclick=event=>{
   const button=event.target.closest('[data-category]');
   if(button){if(button.dataset.category==='新品'){
    const reload=!frame.hasAttribute('src')||refreshCustomer;
    if(reload)frame.addEventListener('load',()=>frame.contentWindow?.setCat?.('新品'),{once:true});
    openCustomerPage('menu');
    if(!reload)frame.contentWindow?.setCat?.('新品');
    return;
   }selectCategory(button.dataset.category);selectEditor('meal-object',true);}
  };
  sub.onchange=()=>{revision++;status.textContent='';selectedSubs.set(active,sub.value);updateCards();selectEditor('meal-category',true);};
  cards.onclick=event=>{
   const button=event.target.closest('button');
   if(button?.dataset.ulEditMeal){
    selectMenuObject(event.target.closest('[data-ul-menu-part]')||button);
    selectEditor('meal-object',true);
    if(event.target.closest('[data-ul-menu-part="photo"]')){
     const product=ctx.menu.find(item=>item.id===button.dataset.ulEditMeal);
     if(product)openInlineMeal(product);
    }
   }else if(button?.matches('.ul-meal-add:not([data-ma])')){
    selectEditor('meal-card',true);
    input.click();
   }
  };
  input.onchange=async()=>{
   const file=input.files[0],current=++revision;
   input.value='';
   if(!file)return;
   status.textContent='正在處理照片…';
   try{
    const image=await global.RestoMealEditor.readImage(file);
    if(current!==revision||!meal.isConnected||mealViewport.hidden)return;
    status.textContent='';
    editMeal(null,image);
   }catch(error){
    if(current===revision)status.textContent=error.message;
   }
  };
  function mountDetail(){
   const available=ctx.menu.filter(product=>product.options.length&&global.merchantAdmin?.availability(product.id)!=='unlisted');
   if(!available.length)return;
   detail.innerHTML='<label class="ul-product-picker">預覽餐點<select aria-label="預覽餐點">'+
    available.map(product=>'<option value="'+esc(product.id)+'">'+esc(product.name)+'</option>').join('')+
    '</select></label><div class="ul-product-viewport ul-scaled-viewport"><iframe class="ul-product-frame" title="點餐詳情即時預覽"></iframe></div>';
   const selector=detail.querySelector('select'),detailFrame=detail.querySelector('iframe');
   detailFrame.ulsPreviewState=frame.ulsPreviewState;
   detailFrame.ulsSelectDetail=key=>preview.dispatchEvent(new CustomEvent('ul-detail-chosen',{detail:key}));
   detailFrame.ulsMoveDetail=(key,x,y)=>preview.dispatchEvent(new CustomEvent('ul-detail-moved',{detail:{key,x,y}}));
   detailFrame.ulsBeginDetailMove=key=>preview.dispatchEvent(new CustomEvent('ul-detail-move-begin',{detail:{key}}));
   const open=()=>detailFrame.contentWindow?.showUlsProductDetail?.(selector.value,detailStyle);
   detailFrame.addEventListener('load',open);
   selector.onchange=open;
   reloadDetail=()=>{
    const url=new URL(location.pathname,location.origin);
    url.searchParams.set('view','menu');
    url.searchParams.set('v',ctx.releaseVersion);
    detailFrame.src=url.href;
   };
   reloadDetail();
   studio.querySelector('[data-ul-detail-edit-meal]').onclick=()=>{
    const product=ctx.menu.find(item=>item.id===selector.value);
    if(product)openInlineMeal(product);
   };
  }
  function openInlineMeal(product){
   global.mealEditor?.open(product.id,{host:inlineMealHost,onReturn:()=>{updateCards();if(preview.dataset.ulPreviewMode==='product')reloadDetail?.();}});
  }
  function closeNewMeal(){
   inlineMealHost.replaceChildren();
   inlineMealHost.hidden=true;
   inlineMealHost.classList.remove('ul-inline-new-meal');
   studio.classList.remove('ul-inline-product-active');
  }
  function editMeal(product,image){
   const category=active,subcategory=sub.value;
   const priceInput=(label,value='',attribute='')=>'<label>'+label+
    '<input name="price" type="number" min="1" max="100000" step="1" inputmode="numeric" value="'+esc(value??'')+'" placeholder="待設定" '+attribute+'></label>';
   const existingPrices=product&&!product.skewer?product.options.map((option,index)=>
    priceInput(product.options.length===1?'價格 NT$':esc(option.name)+' · 價格 NT$',global.getDishPrice(product,option),'data-ul-existing-price="'+index+'"')).join(''):'';
   inlineMealHost.hidden=false;
   inlineMealHost.classList.add('ul-inline-new-meal');
   studio.classList.add('ul-inline-product-active');
   inlineMealHost.innerHTML='<div class="sheet-head"><button type="button" class="btn secondary" data-ul-new-meal-back>← 返回商品管理</button><h2>'+(product?'編輯餐點':'新增餐點')+'</h2><p>'+
    esc(global.categoryDisplayName(category))+' ／ '+esc(global.subcategoryDisplayName(category,subcategory))+'</p></div>'+
    '<form class="meal-form" data-ul-meal-form><label>餐點名稱<input name="name" required maxlength="60" value="'+esc(product?.name||'')+'"></label>'+
    (product?existingPrices:'<fieldset><legend>價格與規格</legend><div data-ul-meal-options></div>'+
    '<button type="button" class="btn secondary" data-ul-add-option>＋ 新增規格</button></fieldset>')+
    '<img class="meal-preview" src="'+esc(image??(product?photo(product):'icons/menu-placeholder.svg'))+'" alt="餐點照片預覽">'+
    '<label>更換照片<input type="file" name="image" accept="image/png,image/jpeg,image/webp" aria-describedby="ul-meal-photo-size"></label>'+
    '<p id="ul-meal-photo-size" class="small">'+esc(global.COFFEE_PHOTO_UPLOAD_HINT)+'</p>'+
    '<button type="button" class="btn secondary" data-ul-delete-photo>刪除照片</button>'+
    '<label>餐點介紹<textarea name="desc" maxlength="240" rows="3">'+esc(product?.desc||'')+'</textarea></label>'+
    '<p role="status"></p><div class="meal-save-actions"><button type="submit" class="btn primary">儲存餐點</button>'+
    (product?'<button type="button" class="btn secondary" data-ul-delete-dish>刪除餐點</button>':'')+'</div></form>';
   inlineMealHost.querySelector('[data-ul-new-meal-back]').onclick=closeNewMeal;
   const form=inlineMealHost.querySelector('[data-ul-meal-form]'),message=form.querySelector('[role="status"]');
   const save=form.querySelector('[type="submit"]'),options=form.querySelector('[data-ul-meal-options]');
   const deletePhoto=form.querySelector('[data-ul-delete-photo]');
   deletePhoto.onclick=()=>{
    image='icons/menu-placeholder.svg';
    form.elements.image.value='';
    form.querySelector('img').src=image;
    message.textContent='照片已移除，儲存餐點後套用。';
   };
   const deleteDish=form.querySelector('[data-ul-delete-dish]');
   if(deleteDish)deleteDish.onclick=()=>{
    try{
     if(!global.categoryEditor.deleteCard(product.id))return;
     refreshCustomer=true;
     detail.replaceChildren();
     if(preview.dataset.ulPreviewMode==='product')mountDetail();
     closeNewMeal();
     updateCards();
    }catch(error){message.textContent=error.message;}
   };
   if(options){
    const toppings=global.CoffeeDrinkToppings;
    const selection=(name,label,values)=>'<label>'+label+'<select name="'+name+'">'+values.map(value=>{
     const icon=name==='ice'?toppings.temperatureIcons[toppings.temperature(value)]:'';
     return '<option value="'+esc(value)+'">'+(icon?icon+' ':'')+esc(value)+'</option>';
    }).join('')+'</select></label>';
    const add=()=>{
     if(options.children.length>=20)return;
     const row=document.createElement('div');
     row.className='ul-meal-option';
     row.innerHTML=priceInput('價格 NT$')+selection('size','杯型／份量',['標準份量','小杯','中杯','大杯'])+
      selection('ice','冰熱／冰量',['不指定','正常冰','少冰','微冰','去冰','熱飲'])+
      '<button type="button" class="btn secondary" aria-label="移除規格">×</button>';
     options.append(row);
     row.querySelector('button').onclick=()=>{if(options.children.length>1)row.remove();};
    };
    form.querySelector('[data-ul-add-option]').onclick=add;
    add();
   }
   form.elements.image.onchange=async event=>{
    const file=event.target.files[0];
    if(!file)return;
    event.target.disabled=save.disabled=deletePhoto.disabled=true;
    message.textContent='正在處理照片…';
    try{
     image=await global.RestoMealEditor.readImage(file);
     if(!form.isConnected)return;
     form.querySelector('img').src=image;
     message.textContent='';
    }catch(error){message.textContent=error.message;}
    finally{event.target.disabled=save.disabled=deletePhoto.disabled=false;}
   };
   form.onsubmit=event=>{
    event.preventDefault();
    try{
     const variants=options?Array.from(options.children,row=>{
      const values=Object.fromEntries(Array.from(row.querySelectorAll('select, input'),field=>[field.name,field.value]));
      return {name:values.ice==='不指定'?values.size:values.size+'／'+values.ice,price:values.price===''?null:Number(values.price)};
     }):product.skewer?undefined:Array.from(form.querySelectorAll('[data-ul-existing-price]'),field=>({
      name:product.options[Number(field.dataset.ulExistingPrice)].name,price:field.value===''?null:Number(field.value)
     }));
     global.categoryEditor.saveCard({id:product?.id,category,subcategory,name:form.elements.name.value,
      desc:form.elements.desc.value,image,options:variants});
     refreshCustomer=true;
     if(preview.dataset.ulPreviewMode==='product')reloadDetail?.();
     closeNewMeal();
     updateCards();
    }catch(error){message.textContent=error.message;}
   };
  }
  function mountProductManager(content){
   const manager=document.createElement('details');
   manager.className='ul-products-module';
   manager.innerHTML='<summary>商品管理</summary><p class="small">菜單商品與點餐頁共用資料。點選商品可在 ULS 編輯。</p>'+
    '<button type="button" class="btn primary" data-ul-product-add>＋ 新增商品</button>'+
    '<label>搜尋商品<input type="search" data-ul-product-search placeholder="餐點名稱"></label>'+
    '<div class="ul-products-list" data-ul-products-list></div>';
   content.append(manager);
   const search=manager.querySelector('[data-ul-product-search]');
   const list=manager.querySelector('[data-ul-products-list]');
   paintProductManager=()=>{
    if(!manager.isConnected)return;
    const keyword=search.value.trim().toLocaleLowerCase();
    const products=ctx.menu.filter(product=>!keyword||product.name.toLocaleLowerCase().includes(keyword));
    list.innerHTML=products.length?products.map(product=>'<div class="ul-products-row">'+
     '<img src="'+esc(photo(product))+'" alt=""><span><strong>'+esc(product.name)+'</strong><small>'+esc(product.placements.map(place=>global.categoryDisplayName(place.category)).join('、'))+'</small></span>'+
     '<button type="button" class="btn secondary" data-ul-product-id="'+esc(product.id)+'" aria-label="編輯 '+esc(product.name)+'">編輯</button>'+
     '<button type="button" class="btn secondary" data-ul-product-delete="'+esc(product.id)+'" aria-label="刪除 '+esc(product.name)+'">刪除</button></div>').join(''):
     '<p class="small">找不到商品。</p>';
   };
   search.oninput=paintProductManager;
   manager.onclick=event=>{
    const add=event.target.closest('[data-ul-product-add]');
    if(add){showPreview('meal');editMeal(null,'icons/menu-placeholder.svg');return;}
   const remove=event.target.closest('[data-ul-product-delete]');
   if(remove){
    try{if(global.categoryEditor.deleteCard(remove.dataset.ulProductDelete)){updateCards();paintProductManager();ctx.toast('商品已刪除');}}
    catch(error){ctx.toast(error.message);}
    return;
   }
    const row=event.target.closest('[data-ul-product-id]');
    if(!row)return;
    const product=ctx.menu.find(item=>item.id===row.dataset.ulProductId);
    if(!product)return;
    const place=product.placements[0];
    showPreview('meal');
    if(place){selectCategory(place.category);sub.value=place.subcategory;updateCards();}
    openInlineMeal(product);
   };
   studio.ulsOpenProducts=()=>{manager.open=true;showPreview('meal');paintProductManager();manager.scrollIntoView({block:'nearest'});};
   paintProductManager();
  }
  const refreshMenuPreview=()=>{
   const selected=catalog().find(group=>group.name===active)||catalog()[0];
   refreshCustomer=true;
   if(selected)selectCategory(selected.name);
   const mode=preview.dataset.ulPreviewMode;
   if(mode==='product')reloadDetail?.();
   if(mode==='customer')openCustomerPage(customerPage);
  };
  const refreshCategoryPreview=()=>{
   refreshCustomer=true;
   showPreview('meal');
   selectCategory(active);
  };
  const showModule=({id,size,sizeLabel,visible,title})=>{
   showPreview('module');
   modulePreview.dataset.moduleSize=size;
   modulePreview.querySelector('h3').textContent=title;
   modulePreview.querySelector('output').value=sizeLabel+(visible?'':' · 已隱藏');
   moduleDemo.innerHTML=visible?global.renderUlsModule(id):'';
   const block=moduleDemo.querySelector('[data-module-id]');
   if(block){
    block.inert=true;
    if(block.id)block.removeAttribute('id');
    for(const element of block.querySelectorAll('[id]'))element.removeAttribute('id');
   }else {
    const note=document.createElement('p');
    note.className='ul-module-preview-note';
    note.textContent=visible?'此模組在目前頁面沒有可顯示的內容。':'此模組已隱藏。';
    moduleDemo.replaceChildren(note);
   }
  };
  function previewRewardStamp(stamp,style,appearance){
   showPreview('module');
   modulePreview.dataset.moduleSize='medium';
   modulePreview.querySelector('h3').textContent='集點卡';
   modulePreview.querySelector('output').value='示範點數';
   moduleDemo.innerHTML=global.CoffeeRewards.previewCard(stamp,style,appearance);
  }
  return {showModule,refreshCategoryPreview,refreshMenuPreview,previewActivity,previewMapMarkers,previewShopCard,previewRewardStamp,previewLiveOrderButton,previewCheckoutBar,mountProductManager};
 }
 const qaAllowed=window.COFFEE_STAGE === true;
 const qaMoved=[];
 function restoreQa(){for(const [node,marker]of qaMoved.splice(0)){marker.replaceWith(node);}}
 function mountQa(){const slot=root.querySelector('[data-qa-slot]');if(!slot)return;const id=voiceSection==='voiceTesting'?'voice-a-test':voiceSection==='regionalData'?'regional-settings':null;const node=id&&document.getElementById(id);if(node){const marker=document.createComment('qa-return');node.replaceWith(marker);qaMoved.push([node,marker]);slot.append(node);}}
 function qaView(){const m=global.ChaoxiTestMenu;const note='<p class="ma-notice">獨立測試站；資料僅存此瀏覽器。未接雲端管理員同步、真實訂單或付款。食材／口味為未經店家確認範例，過敏原未知。</p>';
 if(voiceSection==='merchantScripts')return note+'<p>編輯本店問題／回答、歡迎詞及結束詞，支援JSON匯入與匯出。只儲存此瀏覽器，尚無雲端記憶或跨店管理。</p>'+btn('開啟小伊話術編輯器','qa-scripts');
 if(voiceSection==='menuDescriptions')return note+'<p>全部 '+(global.RESTAURANT_MENU?.length||0)+' 道餐點：逐道編輯食材、口味、介紹；下載完整 JSON 模板，支援檔案或貼上驗證匯入。既有售價不覆寫。</p>'+btn('開啟餐點介紹編輯與匯入','qa-menu')+'<h2>自己的餐點或商品介紹</h2><p>可新增或匯入不在既有菜單的介紹，提供語音回答；不建立可下單商品、不設定售價。</p>'+btn('新增與匯入自訂餐點介紹','qa-knowledge');
 if(voiceSection==='voiceTesting')return note+'<p>切換 OpenAI／Grok、音量及啟停。實際通話需要既有測試通行碼與麥克風；修改餐點或分類後須重新啟動。</p><div data-qa-slot></div>';
 if(voiceSection==='regionalData')return note+'<p>管理食衣住行育樂分類、下載資料包及本機搜尋。離線包不代表語音模型能離線運作。</p><div data-qa-slot></div>';
 return note+'<h2>模擬銷量</h2><p>供推薦流程測試，不代表店家實際銷售。每道數量僅在管理端顯示。</p><table><thead><tr><th>餐點</th><th>模擬數量</th></tr></thead><tbody>'+(m?.sales||[]).map(x=>'<tr><td>'+esc(global.RESTAURANT_MENU.find(p=>p.id===x.dishId)?.name||x.dishId)+'</td><td>'+x.units+'</td></tr>').join('')+'</tbody></table><h2>套餐說明</h2><p>2 人、家庭套餐內容皆是待確認提案，不是店家正式供應承諾。</p>'+btn('編輯套餐測試說明','qa-menu');
 }
 const stageDashboard=window.COFFEE_STAGE === true;
 const procurement=global.CoffeeMerchantProcurement?.create({
  esc,icons:ctx.icons,storeName:()=>state.tpl?.name||'嘉恩咖啡',navigate:setPage,toast:ctx.toast,
 });
 function refunds(){
  const line=archiveOrders.filter(order=>order.archiveSource==='line_pay_sandbox');
  return '<section class="ma-panel"><h2>LINE Pay Sandbox 退款</h2><p class="ma-muted">僅列出測試站保留的 LINE Pay Sandbox 訂單；退款會送至 LINE Pay Sandbox。正式退款須另接正式環境。</p>'+
   btn('重新讀取測試訂單','reload-archive',archiveLoading?'disabled':'')+
   (archiveError?'<p role="alert">'+esc(archiveError)+'</p>':'')+
   (archiveLoading?'<p role="status">正在讀取測試訂單…</p>':'')+
   (line.length?'<div class="ma-refund-list">'+line.map(order=>'<article class="ma-event"><b>#'+esc(order.id)+'</b><p>'+dt(order.time)+' · '+cash(order.total*100)+'</p>'+
    '<p>'+(order.stageStatus==='refunded'?'已退款 '+cash(order.refundAmount*100):order.stageStatus==='refund_review'?'退款結果待人工核對':order.stageStatus==='refund_pending'?'退款處理中':esc(order.stageStatus))+'</p>'+
    (order.stageStatus==='verified'?'<form data-form="line-refund" data-id="'+esc(order.id)+'"><label class="coffee-delivery-switch"><input type="checkbox" required> 確認將整筆 '+cash(order.total*100)+' 退回 LINE Pay Sandbox</label><button type="submit" class="ma-button">確認測試退款</button></form>':'')+'</article>').join('')+'</div>':'<p>目前沒有可顯示的 LINE Pay Sandbox 訂單。</p>')+'</section>'+
   '<section class="ma-panel"><h2>退款規則與試算</h2><iframe title="退款與爭議處理規則及試算" src="./admin/refunds-preview.html" sandbox="allow-scripts" style="display:block;width:100%;height:75vh;min-height:560px;border:1px solid #dde5e1;border-radius:12px"></iframe></section>';
 }
 function localOrdersByMode(mode){
  const list=rows().filter(order=>order.mode===mode);
  return '<div class="ma-toolbar">'+period()+'</div>'+periodError()+orderList(list);
 }
 function kitchenHistory(){
  return '<div class="ma-toolbar">'+period()+'</div>'+periodError()+orderList(rows().filter(order=>['ready','done'].includes(order.status)));
 }
 const renderers={kitchen,deliveryOrders,deliveryMonitor,overview,orders,refunds,reports,delivery,settlement,products,shopSettings,people,uls,
  dineInOrders:()=>localOrdersByMode('dinein'),pickupOrders:()=>localOrdersByMode('pickup'),kitchenHistory,stageCash:()=>'<section class="ma-panel"><h2>櫃臺收款</h2><p>此環境未啟用測試櫃臺。</p></section>'};
 renderers.waste=()=>'<section class="ma-panel ma-waste-host" data-ma-waste></section>';
 const workspaceTabKey='jiaen-coffee.merchant-workspace-tabs.v1';
 let workspaceVisibility={};
 try{workspaceVisibility=JSON.parse(global.localStorage.getItem(workspaceTabKey))||{};}catch{}
 const workspaceGroupKey='jiaen-coffee.merchant-workspace-groups.v1';
 let workspaceGroupVisibility={};
 try{workspaceGroupVisibility=JSON.parse(global.localStorage.getItem(workspaceGroupKey))||{};}catch{}
 const groupVisible=id=>id==='system'||workspaceGroupVisibility[id]!==false;
 const saveWorkspaceGroupVisibility=()=>{try{global.localStorage.setItem(workspaceGroupKey,JSON.stringify(workspaceGroupVisibility));return true;}catch{return false;}};
 const procurementTabKey='jiaen-coffee.procurement-tabs.v1';
 const procurementDefaults=pageGroups.find(([id])=>id==='procurement')[3];
 let procurementLayout;
 try{procurementLayout=JSON.parse(global.localStorage.getItem(procurementTabKey));}catch{}
 const normalizeProcurementLayout=rows=>{
  const seen=new Set(),valid=[];
  for(const row of Array.isArray(rows)?rows:[]){
   const def=procurementDefaults.find(([id])=>id===row?.id);
   if(!def||seen.has(row.id))continue;
   seen.add(row.id);valid.push({id:row.id,name:typeof row.name==='string'&&row.name.trim()?row.name.trim().slice(0,30):def[1],visible:row.id==='procurementSettings'||row.visible!==false});
  }
  for(const [id,name] of procurementDefaults)if(!seen.has(id))valid.push({id,name,visible:true});
  return valid;
 };
 procurementLayout=normalizeProcurementLayout(procurementLayout);
 const saveProcurementLayout=()=>{try{global.localStorage.setItem(procurementTabKey,JSON.stringify(procurementLayout));return true;}catch{return false;}};
 const pinnedTabs=new Set(['overview','rewards','workspaceTabs','procurementSettings']);
 const tabVisible=id=>pinnedTabs.has(id)||workspaceVisibility[id]!==false&&
  (!procurementDefaults.some(([tab])=>tab===id)||procurementLayout.find(row=>row.id===id)?.visible!==false);
 const saveWorkspaceVisibility=()=>{try{global.localStorage.setItem(workspaceTabKey,JSON.stringify(workspaceVisibility));return true;}catch{return false;}};
 function workspaceTabs(){
  return '<section class="ma-panel"><h2>工作台顯示設定</h2><p class="ma-muted">以下設定只影響此瀏覽器的選單顯示，不改變店家權限。「系統設定」固定顯示，方便恢復其他分類。</p>'+ 
   '<h3>左側大分類</h3><fieldset class="ma-workspace-switches"><legend>管理工作台</legend>'+groups.map(([id,label])=>
    '<label class="ma-field coffee-delivery-switch"><input type="checkbox" role="switch" data-ma-group-visible="'+id+'" '+(groupVisible(id)?'checked':'')+
    (id==='system'?' disabled':'')+'> '+esc(label)+(id==='system'?'（固定顯示）':'')+'</label>').join('')+'</fieldset>'+
   '<h3>各分類的小分頁</h3><p class="ma-muted">小分頁開關與左側大分類分開保存。關閉大分類後，重新開啟仍保留原本的小分頁設定。</p>'+
   pageGroups.map(([groupId,groupName,,tabs])=>{
    const available=tabs.filter(([id])=>Object.hasOwn(renderers,id));
    return available.length?'<fieldset class="ma-workspace-switches"><legend>'+esc(groupName)+'</legend>'+available.map(([id,label])=>
     '<label class="ma-field coffee-delivery-switch"><input type="checkbox" role="switch" data-ma-tab-visible="'+id+'" '+(tabVisible(id)?'checked':'')+ 
     (pinnedTabs.has(id)?' disabled':'')+'> '+esc(label)+(pinnedTabs.has(id)?'（固定顯示）':'')+'</label>').join('')+'</fieldset>':'';
   }).join('')+'<p class="ma-muted">智慧集採和庫存目前是本機示意資料，尚未連接正式採購或庫存系統。</p></section>';
 }
 function dashboardSettings(){
  const dashboard=global.ChaoxiStageDashboard;
  const seconds=dashboard?.getRefreshSeconds?.()??20;
  const defaultPeriod=dashboard?.getDefaultPeriod?.()??'days3';
  const authenticated=global.CoffeeMerchantSession?.authenticated(merchantStore)===true;
  return '<section class="ma-panel"><h2>營運看板自動讀取</h2><label class="ma-field">預設檢視期間<select data-dashboard-default-period '+(authenticated?'':'disabled')+'>'+[
   ['today','今日'],['days3','近 3 天'],['week','近 7 天'],['month','近 30 天']
  ].map(([value,label])=>'<option value="'+value+'"'+(defaultPeriod===value?' selected':'')+'>'+label+'</option>').join('')+'</select></label><label class="ma-field">讀取間隔<select data-dashboard-refresh-seconds '+(authenticated?'':'disabled')+'>'+[
   [0,'手動讀取'],[5,'每 5 秒'],[10,'每 10 秒'],[20,'每 20 秒'],[30,'每 30 秒'],[60,'每 60 秒']
  ].map(([value,label])=>'<option value="'+value+'"'+(seconds===value?' selected':'')+'>'+label+'</option>').join('')+'</select></label>'+ 
   '<p class="ma-muted">設定會套用至已登入的店家裝置。看板會顯示台北時間與資料上次成功讀取的時間。</p>'+ 
   '<p data-dashboard-setting-status role="status">'+(authenticated?'正在確認目前設定…':'請先登入店家帳號再調整。')+'</p></section>';
 }
 renderers.dashboardSettings=dashboardSettings;
 renderers.workspaceTabs=workspaceTabs;
 function procurementSettings(){
  return '<section class="ma-panel"><h2>智慧集採分頁設定</h2><p class="ma-muted">拖曳排序，或用上下按鈕調整；名稱與顯示狀態儲存在此瀏覽器。設定頁固定保留。</p><div class="ma-procurement-tabs">'+
   procurementLayout.map((row,index)=>'<div class="ma-procurement-tab-row" data-procurement-row="'+row.id+'">'+
    '<button type="button" class="ma-procurement-tab-handle" data-procurement-drag="'+row.id+'" aria-label="拖曳 '+esc(row.name)+'">⠿ 拖曳</button>'+ 
    '<label>分頁名稱<input data-procurement-name="'+row.id+'" maxlength="30" value="'+esc(row.name)+'"></label>'+ 
    '<label class="ma-field"><input type="checkbox" role="switch" data-procurement-visible="'+row.id+'" '+(row.visible?'checked':'')+(row.id==='procurementSettings'?' disabled':'')+'>顯示</label>'+ 
    '<button type="button" data-ma="procurement-up" data-id="'+row.id+'" '+(index===0?'disabled':'')+' aria-label="'+esc(row.name)+' 上移">↑</button>'+ 
    '<button type="button" data-ma="procurement-down" data-id="'+row.id+'" '+(index===procurementLayout.length-1?'disabled':'')+' aria-label="'+esc(row.name)+' 下移">↓</button></div>').join('')+
   '</div></section>';
 }
 renderers.rewards=()=>'<section class="ma-panel"><h2>會員點數管理</h2><div data-ma-rewards>'+
  (global.CoffeeMerchantSession?.authenticated(merchantStore)?'<p role="status">正在載入集點計畫…</p>':merchantLoginForm())+'</div></section>';
 if(procurement)for(const [tab] of pageGroups.find(([id])=>id==='procurement')[3]){
  renderers[tab]=()=>'<section class="mp-workspace" data-ma-procurement aria-label="店家智慧集採"></section>';
 }
 renderers.procurementSettings=procurementSettings;
 if(stageDashboard){
   renderers.coupons=()=>'<section class="ma-panel"><h2>店家優惠券</h2><div data-ma-coupons>'+
    (global.CoffeeMerchantSession?.authenticated(merchantStore)?'<p role="status">正在載入優惠券…</p>':merchantLoginForm())+
    '</div><details><summary>結帳畫面預覽</summary><p>預覽不會建立訂單。</p><iframe title="優惠券結帳畫面預覽" src="/coupon-checkout-preview/" sandbox="allow-scripts" style="display:block;width:100%;height:630px;max-width:460px;border:1px solid #dde5e1;border-radius:12px;background:#faf9f4"></iframe></details></section>';
   renderers.live=()=>'<section class="ma-panel" data-ma-live aria-label="店家直播"></section>';
   renderers.overview=()=>'<section data-stage-merchant-dashboard aria-label="營運總覽看板">正在載入營運總覽…</section>';
   renderers.deliveryMonitor=()=>deliveryMonitor()+'<section class="ma-panel" data-stage-delivery-monitor aria-label="跨手機測試外送訂單">正在載入跨手機外送訂單…</section>';
   renderers.orders=()=>
    (global.orders?.stageHistoryContent?.(true,{initialMode:orderHistoryMode,initialStatus:orderHistoryStatus})||'<p>訂單紀錄元件尚未載入。</p>')+
    (state.orders?.length?'<details class="ma-panel"'+(localOrdersExpanded?' open':'')+'><summary>此瀏覽器的模擬訂單（'+state.orders.length+' 筆）</summary>'+orders()+'</details>':'');
   renderers.stageCash=()=>global.orders?.stageCashContent?.({counterOnly:true})||'<p>暫無測試櫃台資料。</p>';
   renderers.kitchen=()=>'<div class="ord-toggle" role="group" aria-label="製餐與出餐檢視">'+[['production','製餐進度'],['handoff','出餐進度']].map(([id,label])=>btn(label,'kitchen-view','data-view="'+id+'" aria-pressed="'+(kitchenView===id)+'"',kitchenView===id?'active':'')).join('')+'</div>'+(global.orders?.stageCashContent?.({queueOnly:true,filter:kitchenView})||'<p>暫無測試廚房資料。</p>');
   renderers.kitchenHistory=()=>global.orders?.stageCashContent?.({queueOnly:true,filter:'handoff'})||'';
   renderers.dineInOrders=()=>global.orders?.stageHistoryContent?.(true,{dineInOnly:true})||'';
   renderers.storeDeliveryOrders=()=>global.orders?.stageHistoryContent?.(true,{deliveryOnly:true})||'';
   renderers.pickupOrders=()=>global.orders?.stageHistoryContent?.(true,{pickupOnly:true})||'';
   renderers.payments=()=>'<section class="ma-panel" aria-label="金流支付設定"><merchant-payment-admin store="jiaen-coffee"></merchant-payment-admin>'+
    (global.orders?.stageModuleContent?.('settings')||'')+'</section>';
   renderers.paymentOverview=()=>'<merchant-payment-admin store="jiaen-coffee" overview></merchant-payment-admin>';
   renderers.paymentTests=()=>'<section class="ma-panel"><h2>Sandbox 結帳</h2><p>從顧客菜單加入餐點後，在購物袋選擇付款方式，完成後可在消費端的「我的訂單」查詢。</p>'+
    '<a class="ma-button" href="?view=menu">前往 Sandbox 菜單</a></section>'+(global.orders?.stageModuleContent?.('tests')||'');
   renderers.paymentRecords=()=>global.orders?.stageModuleContent?.('records')||'';
   renderers.paymentReconciliation=()=>global.orders?.stageFinanceContent?.(true)||'';
   renderers.products=()=>'<button class="btn secondary" type="button" onclick="exportMenu()">匯出餐點目錄 JSON</button>'+products();
 }

 if(qaAllowed)renderers.voiceAssistant=()=>'<section class="ma-panel"><nav class="ma-voice-tabs" aria-label="語音助理功能">'+
  voiceTabs.map(([id,label])=>btn(label,'voice-section','data-section="'+id+'" aria-current="'+(voiceSection===id?'page':'false')+'"')).join('')+
  '</nav><div class="ma-voice-content">'+qaView()+'</div></section>';
 const groups=pageGroups.map(([id,label,icon,tabs])=>[id,label,icon,tabs.filter(([tab])=>Object.hasOwn(renderers,tab))]).filter(group=>group[3].length);
 const visibleGroups=()=>groups.filter(([id])=>groupVisible(id)).map(([id,label,icon,tabs])=>[id,label,icon,
  id==='procurement'?procurementLayout.filter(row=>row.visible&&tabVisible(row.id)&&tabs.some(([tab])=>tab===row.id)).map(row=>[row.id,row.name]):
   tabs.filter(([tab])=>tabVisible(tab))]).filter(group=>group[3].length);
 function setMenuOpen(next){
  menuOpen=next;
  root.querySelector('.ma-sidebar').classList.toggle('shown',menuOpen);
  root.querySelector('.ma-menu-button').setAttribute('aria-expanded',String(menuOpen));
 }
 function draw(){
  if(!root||!opened)return;
  root.classList.toggle('ma-sidebar-collapsed',sidebarCollapsed);
  root.querySelector('.ul-studio')?.ulsAbort?.abort();
  ctx.closeUlsEditor?.({restoreFocus:false});
  root.dataset.maPage=page;
  clearInterval(deliveryClock);restoreQa();
  const s=shop();
  const group=visibleGroups().find(([, , ,tabs])=>tabs.some(([id])=>id===page))||visibleGroups()[0];
  const tabs=group[3];
  const title=tabs.find(([id])=>id===page)[1];
  const dataToggle=['reports','deliveryOrders','deliveryMonitor','pickupOrders','settlement'].includes(page)||
   !stageDashboard&&['dineInOrders','kitchenHistory'].includes(page)||
   !stageDashboard&&['overview','orders'].includes(page);
  const scrollTop=root.querySelector('.ma-main')?.scrollTop||0;
  const unread=all().filter(o=>['new','pending'].includes(o.status)).length;
  const brandMarkup='<div class="ma-brand"><div class="ma-brand-name"><b>'+esc(state.tpl?.name||'嘉恩咖啡')+'</b>'+
   (ctx.releaseVersion?'<span class="ma-release" aria-label="版本 '+esc(ctx.releaseVersion)+'">v'+esc(ctx.releaseVersion)+'</span>':'')+'</div></div>';
  const businessStatus=['open','paused','closed'].includes(s.businessStatus)?s.businessStatus:'open';
  const businessMarkup=badge(({open:'營業中',paused:'暫停接單',closed:'休息中'})[businessStatus],'ma-business ma-business-'+businessStatus);
  const bellMarkup=btn((ctx.icons?.('bell',18)||'')+(unread?'<span class="ma-notice-count" aria-hidden="true">'+unread+'</span>':''),'page',
    'data-page="people" aria-label="通知，'+unread+' 則待處理" title="通知"','ma-header-icon');
  const actionsMarkup=bellMarkup+
   btn(returnIcon+'<span class="ma-header-icon-label">消費端</span>','close','aria-label="返回消費端" title="返回消費端"','ma-header-icon')+
   (stageDashboard?accountButton(global.CoffeeMerchantSession.authenticated(merchantStore)):'<span class="ma-user">管理人</span>');
  root.innerHTML='<header class="ma-header">'+
   btn('☰','menu','aria-label="切換管理選單" aria-controls="ma-management-nav" aria-expanded="'+menuOpen+'"','ma-menu-button')+
   brandMarkup+businessMarkup+'<span class="ma-spacer"></span>'+actionsMarkup+'</header><div class="ma-workspace">'+
   '<aside id="ma-management-nav" class="ma-sidebar '+(menuOpen?'shown':'')+'"><div class="ma-sidebar-head"><button type="button" data-ma="sidebar-collapse" aria-label="'+(sidebarCollapsed?'展開工作台選單':'收合工作台選單')+'" title="'+(sidebarCollapsed?'展開工作台選單':'收合工作台選單')+'" aria-expanded="'+!sidebarCollapsed+'">'+businessMarkup+'<span class="ma-sidebar-collapse-arrow" aria-hidden="true">'+(sidebarCollapsed?'⇥':'⇤')+'</span></button>'+bellMarkup+'</div><nav aria-label="商家管理">'+
   visibleGroups().map(([id,label,icon,entries])=>'<button type="button" data-ma="page" data-page="'+entries[0][0]+'" '+
   'aria-label="'+esc(label)+'" title="'+esc(label)+'" '+(group[0]===id?'aria-current="true"':'')+'>'+
   (ctx.icons?.(icon,19)||'')+'<span class="ma-sidebar-label">'+esc(label)+'</span></button>').join('')+
   '</nav><div class="ma-sidebar-footer"><div class="ma-sidebar-brand">'+brandMarkup+'</div><div class="ma-sidebar-actions">'+actionsMarkup+'</div></div></aside>'+ 
   '<main class="ma-main" tabindex="-1"><nav class="ma-module-tabs" aria-label="'+group[1]+'功能分頁">'+
   tabs.map(([id,label])=>btn(label,'page','data-page="'+id+'"'+(page===id?' aria-current="page"':''))).join('')+
   '</nav>'+(page==='uls'||group[0]==='procurement'||group[0]==='operations'?'':'<div class="ma-pagehead"><h1>'+title+'</h1>'+
   (dataToggle?'<label class="ma-field">資料來源<select data-dataset>'+(stageDashboard&&page==='reports'?'<option value="archive" '+(dataset==='archive'?'selected':'')+'>歷史測試訂單（含本機）</option>':'')+'<option value="local" '+(dataset==='local'?'selected':'')+'>本機模擬訂單</option><option value="fixtures" '+(dataset==='fixtures'?'selected':'')+'>固定示範資料</option></select></label>':'')+
   '</div>'+(page==='overview'?'':notice()))+renderers[page]()+
   (page==='overview'?'':'<footer class="ma-footer">本機資料可能因清除瀏覽器儲存空間而消失。請以匯出報表備份；正式營運需串接安全後端。</footer>')+'</main></div>';
  const main=root.querySelector('.ma-main');
  main.scrollTop=scrollTop;
  const active=main.querySelector('.ma-module-tabs [aria-current="page"]');
  const tabBar=active?.parentElement;
  if(tabBar&&active.offsetLeft+active.offsetWidth>tabBar.clientWidth)tabBar.scrollLeft=active.offsetLeft-12;
  mountQa();
  if((group[0]==='procurement'&&page!=='procurementSettings')||page==='procurementTaxonomy')procurement.mount(main.querySelector('[data-ma-procurement]'),page);
  if(page==='waste')global.CoffeeMerchantWaste?.mount(main.querySelector('[data-ma-waste]'),merchantStore);
  if(stageDashboard&&page==='rewards'){
   const mount=main.querySelector('[data-ma-rewards]');
   if(global.CoffeeMerchantSession.authenticated(merchantStore))void global.CoffeeRewards?.showMerchant(merchantStore,mount);
   else{
    bindMerchantLogin(mount.querySelector('[data-merchant-login]'),()=>draw());
    void global.CoffeeMerchantSession.check(merchantStore).then(authenticated=>{
     if(authenticated&&mount.isConnected&&opened&&page==='rewards')draw();
    }).catch(()=>{});
   }
  }
  if(stageDashboard&&page==='coupons'){
   const mount=main.querySelector('[data-ma-coupons]');
   if(global.CoffeeMerchantSession.authenticated(merchantStore))void global.CoffeeCoupons?.showMerchant(merchantStore,mount);
   else{
    bindMerchantLogin(mount.querySelector('[data-merchant-login]'),()=>draw());
    void global.CoffeeMerchantSession.check(merchantStore).then(authenticated=>{
     if(authenticated&&mount.isConnected&&opened&&page==='coupons')draw();
    }).catch(()=>{});
   }
  }
  if(page==='uls'){
   const mount=root.querySelector('[data-ma-uls]');
   const load=()=>{if(mount.isConnected&&opened&&page==='uls')global.builder?.editCoverLayout(mount,mountUlsPanels);};
   if(global.CHAOXI_CAROUSEL)load();
   else document.addEventListener('DOMContentLoaded',load,{once:true});
  }
  if(stageDashboard&&page==='dashboardSettings'&&global.CoffeeMerchantSession?.authenticated(merchantStore))void global.ChaoxiStageDashboard?.loadRefreshSeconds?.({store:merchantStore}).then(seconds=>{
   const select=root.querySelector('[data-dashboard-refresh-seconds]'),periodSelect=root.querySelector('[data-dashboard-default-period]'),status=root.querySelector('[data-dashboard-setting-status]');
   if(select&&status&&!select.dataset.saving){select.value=String(seconds);status.textContent='目前設定：'+(seconds?'每 '+seconds+' 秒':'手動讀取')+'。';}
   if(periodSelect&&!periodSelect.dataset.saving)periodSelect.value=global.ChaoxiStageDashboard.getDefaultPeriod();
  }).catch(()=>{const status=root.querySelector('[data-dashboard-setting-status]');if(status)status.textContent='暫時無法讀取共用設定，請稍後重試。';});
  if(page==='deliveryOrders')deliveryClock=setInterval(refreshDeliveryClocks,15000);
  if(stageDashboard&&page==='live')void global.CoffeeLive?.mountMerchant(root.querySelector('[data-ma-live]'),merchantStore,openMerchantLogin);
  if(stageDashboard&&page==='deliveryMonitor')void mountStageDeliveryMonitor(root.querySelector('[data-stage-delivery-monitor]'));
  if(stageDashboard&&page==='overview'){
   const target=root.querySelector('[data-stage-merchant-dashboard]');
   if(global.ChaoxiStageDashboard)global.ChaoxiStageDashboard.bind(target,{store:merchantStore,onNavigate:(next,mode,status)=>setPage(next,true,mode,status)});
   else if(target)target.textContent='無法載入營運總覽，請重新整理測試站。';
  }
  if(stageDashboard&&(page==='reports'&&dataset==='archive'||page==='refunds'))void loadArchive();
  if(stageDashboard&&['orders','dineInOrders','pickupOrders','storeDeliveryOrders'].includes(page))void global.orders?.loadStageOrderHistory?.(true);
  if(stageDashboard&&['stageCash','kitchen','kitchenHistory'].includes(page))void global.orders?.loadStageCash?.();
 }
 const cashTargets={storeCounter:'counter',storeKitchen:'queue'};
 function routeFromHash(){const m=location.hash.match(/^#merchant\/(\w+)(?:\/(counter|queue))?$/);if(!m)return null;if(m[1]==='stageCash'&&m[2])return m[2]==='counter'?'storeCounter':'storeKitchen';return m[2]?null:m[1]==='templates'?'uls':m[1]==='localOrders'?'orders':m[1];}
 function setPage(next,push=true,historyMode,historyStatus){
  if(stageDashboard)void global.CoffeeMerchantSession.check(merchantStore).catch(()=>{});
  if(next==='kitchenHistory'){kitchenView='handoff';next='kitchen';}
  if(next==='templates')next='uls';
  if(next==='localOrders')next='orders';
  if(next==='storeDeliveryOrders')next='deliveryOrders';
  if(voiceTabs.some(([id])=>id===next)){voiceSection=next;next='voiceAssistant';}
  if(!push&&['#merchant/templates','#merchant/localOrders','#merchant/storeDeliveryOrders'].includes(location.hash))
   history.replaceState({chaoxiAdmin:next},'','#merchant/'+next);
  const section=stageDashboard&&Object.hasOwn(cashTargets,next)?cashTargets[next]:null;
  const targetPage=section?(section==='queue'?'kitchen':'stageCash'):next;
  const unavailable=next==='procurementTaxonomy'||!visibleGroups().some(([, , ,tabs])=>tabs.some(([id])=>id===targetPage));
  page=unavailable?(visibleGroups()[0]?.[3][0][0]||'workspaceTabs'):section?targetPage:Object.hasOwn(renderers,next)?next:'workspaceTabs';
  orderHistoryMode=page==='orders'&&['delivery','pickup'].includes(historyMode)?historyMode:'all';
  orderHistoryStatus=page==='orders'&&['counter_pending','refunds','payment_issues'].includes(historyStatus)?historyStatus:'all';
  if(page!=='reports'&&dataset==='archive')dataset='local';
  if(page==='kitchen')dataset='local';
  if(page==='reports'&&stageDashboard){dataset='archive';f.period='all';archiveLoaded=false;}
  detailId=null;menuOpen=false;
  if(push)history.pushState({chaoxiAdmin:page},'', '#merchant/'+(section&&!unavailable?'stageCash/'+section:page));
  draw();root.querySelector('.ma-main').scrollTop=0;
  const target=section&&root.querySelector('#ord-stage-'+section+'-heading');
  (target||root.querySelector('.ma-main'))?.focus();
 }
 function procurementPointerDown(e){const handle=e.target.closest('[data-procurement-drag]');if(page!=='procurementSettings'||!handle||e.button!==0)return;procurementDrag={id:handle.dataset.procurementDrag,pointer:e.pointerId,x:e.clientX,y:e.clientY,target:null};try{handle.setPointerCapture(e.pointerId);}catch{}}
 function procurementPointerMove(e){if(!procurementDrag||e.pointerId!==procurementDrag.pointer||Math.hypot(e.clientX-procurementDrag.x,e.clientY-procurementDrag.y)<8)return;const row=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-procurement-row]');root.querySelector('.ma-procurement-drop')?.classList.remove('ma-procurement-drop');procurementDrag.target=row?.dataset.procurementRow||null;if(row&&root.contains(row)&&procurementDrag.target!==procurementDrag.id)row.classList.add('ma-procurement-drop');}
 function procurementPointerEnd(e){if(!procurementDrag||e.pointerId!==procurementDrag.pointer)return;const {id,target}=procurementDrag;procurementDrag=null;root.querySelector('.ma-procurement-drop')?.classList.remove('ma-procurement-drop');if(e.type==='pointerup'&&target&&id!==target)moveProcurementTab(id,procurementLayout.findIndex(row=>row.id===target));}
 function open(next='overview',push=true){if(!root){root=document.createElement('section');root.id='chaoxi-merchant-admin';root.className='ma-root';root.setAttribute('aria-label','商家管理工作台');root.setAttribute('role','dialog');root.setAttribute('aria-modal','true');document.body.append(root);root.addEventListener('click',click);root.addEventListener('change',change);root.addEventListener('submit',submit);root.addEventListener('input',input);root.addEventListener('pointerdown',procurementPointerDown);root.addEventListener('pointermove',procurementPointerMove);root.addEventListener('pointerup',procurementPointerEnd);root.addEventListener('pointercancel',procurementPointerEnd);}if(!opened){focusBefore=document.activeElement;root.hidden=false;opened=true;document.body.classList.add('ma-open');const device=document.querySelector('#device');if(device){deviceInertBefore=device.inert;device.inert=true;}}setPage(next,push);}
 function close(push=true){if(!opened)return;restoreQa();root.querySelector('.ul-studio')?.ulsAbort?.abort();ctx.closeUlsEditor?.({restoreFocus:false});clearInterval(deliveryClock);opened=false;root.hidden=true;document.body.classList.remove('ma-open');const device=document.querySelector('#device');if(device)device.inert=deviceInertBefore;ctx.closeSheet?.();if(push&&location.hash.startsWith('#merchant/'))history.pushState({},'',location.pathname+location.search);focusBefore?.focus?.();ctx.render?.();}
 function detail(id){const o=all().find(x=>String(x.id)===String(id));if(!o)return;detailId=o.id;const v=C.calculate(o,fee());let phone=String(o.phone||o.contact?.phone||o.ship?.phone||o.delivery?.phone||'');phone=phone?phone.slice(0,2)+'••••'+phone.slice(-2):'未提供';const lines=o.lines||o.items||[];const archived=dataset==='archive'&&!!o.archiveSource;const next=archived?null:{pending:'new',new:'accepted',accepted:'preparing',preparing:'ready',ready:'done'}[o.status];ctx.openSheet('<div class="ma-detail"><p class="ma-eyebrow">LOCAL SIMULATION · 訂單明細</p><h2>#'+esc(o.id)+'</h2><p>'+badge(modes[o.mode]||'未指定')+' '+badge(statuses[o.status]||o.status)+'</p><p>'+dt(o.createdAt)+' · '+esc(methods[o.method]||o.method||'未指定')+'</p><p class="ma-notice">未驗證實收。下列狀態與退款均為本機模擬，不會執行收款或退款。</p><div class="ma-detail-lines">'+lines.map(l=>'<div><b>'+esc(l.name||l.id||'商品')+' × '+esc(l.qty??1)+'</b><span>'+esc(typeof l.option==='object'?l.option.name:l.option||l.options||'')+'</span><strong>'+cash(l.unitCents!=null?l.unitCents*(l.qty||1):l.price!=null?Math.round(l.price*100)*(l.qty||1):null)+'</strong></div>').join('')+'</div><p>備註：'+esc(o.note||'無')+'</p><p>聯絡資訊：'+esc(phone)+'（遮罩）</p><div class="ma-ledger">'+[['訂單原額',v.grossCents],['退款調整',v.refundCents],['淨銷售',v.netSalesCents],['費用估算',v.feeCents],['預估淨額',v.estimatedNetCents],['顧客配送費',v.deliveryCustomerCents],['商家配送費',v.deliveryMerchantCents],['配送員費用',v.deliveryCourierCents],['折扣',v.discountCents]].map(([k,n])=>'<span>'+k+'</span><b>'+cash(n)+'</b>').join('')+'<span>實收／入帳</span><b>待串接</b></div><p class="ma-muted">費率快照 v'+esc(o.feeSnapshot?.version??'未設定')+'；既有訂單不套用新草稿。</p>'+(v.feeUnknown?'<p class="ma-muted">原始費率未提供，費用與預估淨額待確認。</p>':'')+(v.splits||[]).map(a=>'<p>'+esc(a.name||a.id)+'：'+cash(a.amountCents)+'</p>').join('')+'<div class="ma-detail-actions">'+(next?btn('模擬'+statuses[next],'transition','data-value="'+next+'"'):'')+(!archived&&['new','pending','accepted'].includes(o.status)?btn('模擬拒單／取消','transition','data-value="canceled"'):'')+btn('列印明細','print')+'</div>'+(['done','accepted','preparing','ready'].includes(o.status)?'<form data-form="refund"><label class="ma-field">模擬部分退款金額（元）<input name="amount" type="number" min="0.01" step="0.01" required></label><label class="ma-field">原因<input name="reason" required maxlength="200"></label><button type="submit" class="ma-button">記錄模擬退款</button></form>':'')+'<h3>操作歷程</h3>'+((o.audit||[]).map(a=>'<p class="ma-event">'+esc(a.action||a.type||a.to||'更新')+' · '+dt(a.at)+'<br>'+esc(a.reason||'')+'</p>').join('')||'<p class="ma-muted">尚無管理操作紀錄</p>')+'</div>',true);const sheet=document.querySelector('#sheet');if(o.mode==='delivery')sheet?.querySelector('.ma-detail-lines')?.insertAdjacentHTML('beforebegin','<section class="ma-courier-detail"><h3>配送資訊</h3>'+courierTracking(o)+'</section>');sheet?.addEventListener('click',sheetClick);sheet?.addEventListener('submit',sheetSubmit);}
 function persistOrder(updated,showDetail=true){const list=raw(),i=list.findIndex(o=>String(C.normalizeOrder(o).id)===String(updated.id));if(i<0)throw new Error('找不到原始訂單');const before=list[i];list[i]=updated;if(dataset==='local'&&ctx.save()===false){list[i]=before;throw new Error('儲存失敗，訂單未變更');}draw();if(showDetail)detail(updated.id);}
 function unwrap(result){if(result?.ok===false)throw new Error(result.error||'無法更新');return result.order||result;}
 function sheetClick(e){const b=e.target.closest('[data-ma]');if(!b||!document.querySelector('.ma-detail'))return;try{if(b.dataset.ma==='transition'){const o=all().find(x=>x.id===detailId);if(o?.archiveSource)return;persistOrder(unwrap(C.transition(o,b.dataset.value,{at:Date.now(),actor:'本機管理人',reason:'商家工作台模擬操作'})));ctx.toast('已更新本機模擬狀態');}if(b.dataset.ma==='print')global.print();}catch(err){ctx.toast(err.message);}}
 function sheetSubmit(e){if(e.target.dataset.form!=='refund')return;e.preventDefault();try{const data=new FormData(e.target),amount=Number(data.get('amount'));if(!Number.isFinite(amount)||amount<=0)throw new Error('請輸入有效金額');const o=all().find(x=>x.id===detailId);if(o?.archiveSource)return;persistOrder(unwrap(C.refund(o,Math.round(amount*100),{at:Date.now(),actor:'本機管理人',reason:String(data.get('reason'))})));ctx.toast('已記錄模擬退款，未執行金流退款');}catch(err){ctx.toast(err.message);}}
 function moveProcurementTab(id,to){const from=procurementLayout.findIndex(row=>row.id===id);if(from<0||to<0||to>=procurementLayout.length||from===to)return;const before=procurementLayout.slice();procurementLayout.splice(to,0,procurementLayout.splice(from,1)[0]);if(!saveProcurementLayout()){procurementLayout=before;ctx.toast('無法儲存分頁順序');return;}draw();}
 let procurementDrag=null;
 function click(e){const b=e.target.closest('[data-ma]');if(!b)return;const d=b.dataset;
 if(d.ma==='procurement-up'||d.ma==='procurement-down'){moveProcurementTab(d.id,procurementLayout.findIndex(row=>row.id===d.id)+(d.ma==='procurement-up'?-1:1));return;}
 switch(d.ma){case 'merchant-account':openMerchantLogin();break;case 'merchant-logout':void logoutMerchant(b);break;case 'uls-publish':openUlsPublish();break;case 'uls-toppings':ctx.openUlsEditor(b,openToppingPrices);break;case 'qa-scripts':global.ChaoxiMerchantScripts?.open();break;case 'qa-knowledge':global.ChaoxiCustomKnowledge?.open();break;case 'qa-menu':global.ChaoxiTestMenu?.openEditor();break;case 'kitchen':setPage('kitchen');ctx.openKitchen?.();break;
 case 'voice-section':if(voiceTabs.some(([id])=>id===d.section)){voiceSection=d.section;draw();}break;
 case 'delivery-tab':if(deliveryTabs.some(([id])=>id===d.value)){deliveryTab=d.value;draw();}break;
 case 'delivery-all-dates':deliveryDate='';draw();break;
 case 'kitchen-view':kitchenView=d.view==='handoff'?'handoff':'production';draw();break;case 'delivery-progress':advanceDelivery(d.id,d.status);break;case 'reload-archive':void loadArchive(true);break;case 'page':localOrdersExpanded=false;if(d.page==='procurementInventory')procurement?.resetInventory();f={...f,status:'all',method:'all',mode:'all',query:''};if(d.page==='overview'&&page!=='overview')f.period='today';setPage(d.page);break;case 'close':close();break;case 'menu':setMenuOpen(!menuOpen);break;case 'sidebar-collapse':{sidebarCollapsed=!sidebarCollapsed;try{global.localStorage.setItem(sidebarKey,String(sidebarCollapsed));}catch{}root.classList.toggle('ma-sidebar-collapsed',sidebarCollapsed);const toggle=root.querySelector('[data-ma="sidebar-collapse"]');toggle.setAttribute('aria-expanded',String(!sidebarCollapsed));toggle.setAttribute('aria-label',sidebarCollapsed?'展開工作台選單':'收合工作台選單');toggle.title=toggle.getAttribute('aria-label');toggle.querySelector('.ma-sidebar-collapse-arrow').textContent=sidebarCollapsed?'⇥':'⇤';break;}case 'mode':f.mode=d.value;draw();break;case 'view':view=view==='list'?'cards':'list';draw();break;case 'reset':f={...f,period:'all',status:'all',method:'all',mode:'all',query:''};draw();break;case 'metric':f.status=d.value;localOrdersExpanded=true;setPage('orders',true,undefined,d.value==='counter_pending'?'counter_pending':'all');break;case 'mode-drill':f.mode=d.value;f.status='all';f.method='all';f.query='';localOrdersExpanded=true;setPage('orders');break;case 'payment-drill':f.method=d.method;localOrdersExpanded=true;setPage('orders');break;case 'add-recipient':{feeDraft=readFeeDraft(root.querySelector('[data-form="fee"]'));let i=1;while(feeDraft.recipients.some(r=>r.id==='recipient-'+i))i++;feeDraft.recipients.push({id:'recipient-'+i,name:'',shareBps:0});draw();break;}case 'remove-recipient':{feeDraft=readFeeDraft(root.querySelector('[data-form="fee"]'));feeDraft.recipients.splice(Number(d.index),1);draw();break;}case 'detail':detail(d.id);break;case 'csv':{const text=C.csv(rows()),a=document.createElement('a'),url=URL.createObjectURL(new Blob([text],{type:'text/csv;charset=utf-8'}));a.href=url;a.download='chaoxi-'+page+'-'+new Date().toISOString().slice(0,10)+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);break;}case 'template':{
 if(d.section==='products'&&page==='uls'){
  root.querySelector('.ul-studio')?.ulsOpenProducts?.();
  break;
 }
 const trigger=b.hasAttribute('data-ul-content-editor')?
  root.querySelector('[data-ul-pane="content"] [data-section="'+d.section+'"]'):b;
 if(trigger)ctx.openTemplate?.(d.section,trigger);
 break;
 }case 'edit-product':{
  const host=root.querySelector('[data-ma-product-editor]');
  if(host&&global.mealEditor?.open)global.mealEditor.open(d.id,{host,onReturn:()=>draw()});
  else ctx.editProduct?.(d.id);
  break;
 }case 'delete-product':{
  try{if(global.categoryEditor.deleteCard(d.id)){ctx.toast('商品已刪除');draw();}}
  catch(error){ctx.toast(error.message);}
  break;
 }}}
 function change(e){const t=e.target;
 if(t.matches('[data-form="product-add"] [name="category"]')){
  const form=t.form,group=global.RESTAURANT_CATALOG.categories.find(item=>item.name===t.value);
  form.elements.subcategory.innerHTML=(group?.subcategories||[]).map(item=>
   '<option value="'+esc(item.name)+'">'+esc(global.subcategoryDisplayName(group.name,item.name))+'</option>').join('');
  return;
 }
 if(t.matches('[data-dashboard-default-period]')){
  const period=t.value,status=root.querySelector('[data-dashboard-setting-status]');
  if(status)status.textContent='正在儲存預設檢視期間…';t.disabled=true;t.dataset.saving='true';
  void global.ChaoxiStageDashboard.saveDefaultPeriod(period,{store:merchantStore}).then(()=>{
   if(t.isConnected){t.disabled=false;delete t.dataset.saving;if(status)status.textContent='已儲存預設檢視期間，其他裝置將同步。';}
  }).catch(()=>{
   if(t.isConnected){t.disabled=false;delete t.dataset.saving;t.value=global.ChaoxiStageDashboard.getDefaultPeriod();if(status)status.textContent='儲存失敗，請確認店家登入後重試。';}
  });
  return;
 }
 if(t.matches('[data-dashboard-refresh-seconds]')){
  const seconds=Number(t.value),status=root.querySelector('[data-dashboard-setting-status]');
  if(status)status.textContent='正在儲存自動讀取設定…';t.disabled=true;t.dataset.saving='true';
  void global.ChaoxiStageDashboard.saveRefreshSeconds(seconds,{store:merchantStore}).then(()=>{
   if(t.isConnected){t.disabled=false;delete t.dataset.saving;if(status)status.textContent=seconds?'已設定每 '+seconds+' 秒自動讀取，其他裝置將同步。':'已改為手動讀取，其他裝置將同步。';}
  }).catch(()=>{
   if(t.isConnected){t.disabled=false;delete t.dataset.saving;t.value=String(global.ChaoxiStageDashboard.getRefreshSeconds());if(status)status.textContent='儲存失敗，請確認店家登入後重試。';}
  });
  return;
 }
 if(t.matches('[data-procurement-name]')){const row=procurementLayout.find(item=>item.id===t.dataset.procurementName);if(!row)return;const name=t.value.trim();if(!name||name.length>30){t.value=row.name;return;}const old=row.name;row.name=name;if(!saveProcurementLayout()){row.name=old;ctx.toast('無法儲存分頁名稱');}draw();return;}
 if(t.matches('[data-procurement-visible]')){const row=procurementLayout.find(item=>item.id===t.dataset.procurementVisible);if(!row||row.id==='procurementSettings')return;const old=row.visible;row.visible=t.checked;if(!saveProcurementLayout()){row.visible=old;ctx.toast('無法儲存分頁狀態');}draw();return;}
 if(t.matches('[data-ma-group-visible]')){
  const id=t.dataset.maGroupVisible;
  if(id==='system'||!groups.some(([group])=>group===id)){t.checked=true;return;}
  const before=workspaceGroupVisibility[id];workspaceGroupVisibility[id]=t.checked;
  if(!saveWorkspaceGroupVisibility()){if(before===undefined)delete workspaceGroupVisibility[id];else workspaceGroupVisibility[id]=before;t.checked=groupVisible(id);ctx.toast('此瀏覽器無法儲存大分類設定。');return;}
  draw();root.querySelector('[data-ma-group-visible="'+id+'"]').focus();return;
 }
 if(t.matches('[data-ma-tab-visible]')){
  const id=t.dataset.maTabVisible;
  if(pinnedTabs.has(id)||!groups.some(([, , ,tabs])=>tabs.some(([tab])=>tab===id))){t.checked=true;return;}
  const before=workspaceVisibility[id];workspaceVisibility[id]=t.checked;
  if(!saveWorkspaceVisibility()){if(before===undefined)delete workspaceVisibility[id];else workspaceVisibility[id]=before;t.checked=tabVisible(id);ctx.toast('此瀏覽器無法儲存分頁設定。');return;}
  draw();root.querySelector('[data-ma-tab-visible="'+id+'"]').focus();return;
 }
 if(t.matches('[data-drink-toppings]')){
  const result=ctx.setDrinkToppings(t.dataset.drinkToppings,t.checked);
  if(!result.ok){t.checked=!t.checked;ctx.toast(result.error);}
  else ctx.toast(t.checked?'已開放此飲料加料':'已關閉此飲料加料');
  return;
 }
 if(t.matches('[data-delivery-date]')){deliveryDate=t.value;draw();return;}if(t.matches('[data-filter]')){f[t.dataset.filter]=t.value;draw();}if(t.matches('[data-dataset]')){dataset=page==='kitchen'?'local':t.value;if(dataset==='archive')f.period='all';draw();}if(t.matches('[data-availability]')){const result=ctx.setAvailability?.(t.dataset.availability,t.value);if(result?.ok===false)ctx.toast(result.error);draw();}}
 let searchTimer;function input(e){if(e.target.matches('[data-product-search]')){productSearch=e.target.value;clearTimeout(searchTimer);searchTimer=setTimeout(()=>{draw();const n=root.querySelector('[data-product-search]');n?.focus();n?.setSelectionRange(productSearch.length,productSearch.length);},200);}}
 async function submitLineRefund(form){
  const orderId=form.dataset.id;
  if(!/^CX-[a-f0-9-]{36}$/.test(orderId||'')||!form.querySelector('input[type="checkbox"]')?.checked)return;
  const button=form.querySelector('button[type="submit"]');button.disabled=true;
  try{
   const response=await fetch('/api/payments/onboarding?view=line-refund',{method:'POST',credentials:'same-origin',cache:'no-store',
    headers:{Origin:location.origin,'Content-Type':'application/json','X-Merchant-Store':merchantStore},
    body:JSON.stringify({orderId,confirm:true}),signal:AbortSignal.timeout(45000)});
   const data=await response.json();
   if(!response.ok)throw Error(data.error==='refund_requires_review'?'退款結果不明，請人工核對 LINE Pay 交易；系統不會自動重送。':
    response.status===401?'店家登入已逾時，請重新登入。':'LINE Pay Sandbox 退款未完成。');
   ctx.toast(data.replayed?'此筆訂單已退款。':'LINE Pay Sandbox 已確認退款。');
  }catch(error){ctx.toast(error.message||'退款結果不明，請人工核對。');}
  finally{if(button.isConnected)button.disabled=false;void loadArchive(true);}
 }
 async function submitProductAdd(form){
  const button=form.querySelector('[type="submit"]'),status=form.querySelector('[role="status"]');
  button.disabled=true;status.textContent='正在儲存商品…';
  try{
   const data=new FormData(form),file=form.elements.image.files[0];
   const price=Number(data.get('price'));
   if(!Number.isSafeInteger(price)||price<1||price>100000)throw Error('請輸入有效價格。');
   const image=file?await global.RestoMealEditor.readImage(file):'icons/menu-placeholder.svg';
   global.categoryEditor.saveCard({category:String(data.get('category')),subcategory:String(data.get('subcategory')),
    name:String(data.get('name')),desc:String(data.get('desc')||''),image,options:[{name:'標準份量',price}]});
   productSearch='';ctx.toast('商品已新增');draw();
  }catch(error){status.textContent=error.message||'無法新增商品。';}
  finally{button.disabled=false;}
 }
 function submit(e){const form=e.target;if(!form.dataset.form)return;e.preventDefault();if(form.dataset.form==='product-add'){void submitProductAdd(form);return;}if(form.dataset.form==='line-refund'){void submitLineRefund(form);return;}const d=new FormData(form);if(form.dataset.form==='delivery-courier'){
 const order=all().find(o=>o.id===form.dataset.id&&o.mode==='delivery'&&Object.hasOwn(deliveryNext,o.status));
 if(!order)return;
 const courier=C.courierContact(Object.fromEntries(d));
 if(!courier.name||!courier.phone||(String(d.get('avatar')).trim()&&!courier.avatar)){
  ctx.toast('請輸入外送員姓名及有效電話。頭像網址須使用 HTTPS。');return;
 }
 try{persistOrder({...order,courier},false);ctx.toast('已儲存外送員資料');}catch(error){ctx.toast(error.message);}
 return;
 }if(form.dataset.form==='delivery-eta'){
 const order=all().find(o=>o.id===form.dataset.id&&o.mode==='delivery'&&['new','accepted','preparing'].includes(o.status));
 const minutes=Number(d.get('minutes'));
 if(!order||!Number.isInteger(minutes)||minutes<1||minutes>180)return;
 try{persistOrder({...order,prepReadyAt:Date.now()+minutes*60000},false);}catch(error){ctx.toast(error.message);}
 return;
 }if(form.dataset.form==='fee'){let config;try{const draft=readFeeDraft(form),oldVersion=fee().version;const version=Number.isFinite(Number(oldVersion))?Number(oldVersion)+1:String(oldVersion)+'-next-'+((state.merchantAdmin.feeHistory||[]).length+1);if(draft.recipients.some(r=>!r.name))throw new Error('請填寫所有分帳對象名稱');config=C.feeSnapshot({...draft,version});}catch(error){return ctx.toast('費率未儲存：請檢查金額、對象及比例合計（不得超過 100%）。');}const before=structuredClone(state.merchantAdmin),old=fee();state.merchantAdmin.feeHistory=[...(state.merchantAdmin.feeHistory||[]),structuredClone(old)];state.merchantAdmin.feeConfig=structuredClone(config);if(ctx.save()===false){state.merchantAdmin=before;return ctx.toast('儲存失敗，費率草稿未變更');}feeDraft=null;ctx.toast('已儲存新費率草稿，既有訂單不變');draw();}if(form.dataset.form==='shop'){const result=ctx.saveShopSettings?.({...Object.fromEntries(d),pickupEnabled:d.has('pickupEnabled'),deliveryEnabled:d.has('deliveryEnabled')});if(result?.ok===false)return ctx.toast(result.error);ctx.toast('店家設定已儲存；發布後顧客端生效');draw();}}
 global.addEventListener('popstate',()=>{const next=routeFromHash();if(next){if(!opened)open(next,false);else setPage(next,false);}else close(false);});
 document.addEventListener('keydown',e=>{if(!opened||document.querySelector('dialog[open]'))return;if(e.key==='Tab'){const nodes=[...root.querySelectorAll('button:not([disabled]),input,select,textarea,a[href],[tabindex="0"]')].filter(n=>n.getClientRects().length);const first=nodes[0],last=nodes[nodes.length-1];if(e.shiftKey&&(document.activeElement===first||!root.contains(document.activeElement))){e.preventDefault();last?.focus();}else if(!e.shiftKey&&(document.activeElement===last||!root.contains(document.activeElement))){e.preventDefault();first?.focus();}return;}if(e.key!=='Escape')return;if(menuOpen){setMenuOpen(false);root.querySelector('.ma-menu-button').focus();}else close();});
 if(stageDashboard){
  global.addEventListener('merchant-session-change',event=>{
   if(event.detail.store!==merchantStore)return;
   root?.querySelectorAll('[data-ma="merchant-account"], [data-ma="merchant-logout"]').forEach(button=>{button.outerHTML=accountButton(event.detail.authenticated);});
   if(opened&&['live','rewards','coupons','dashboardSettings'].includes(page))draw();
  });
 }
 const restoreHash=()=>{const next=routeFromHash();if(next&&(Object.hasOwn(renderers,next)||stageDashboard&&Object.hasOwn(cashTargets,next)))open(next,false);};setTimeout(restoreHash,0);
 scheduleReportSync();
 return {open,close,isOpen:()=>opened,refresh:draw,syncLocalReportOrders:syncReportLocalOrders};
}
global.ChaoxiMerchantAdmin=Object.freeze({create});
})(window);

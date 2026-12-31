/* Stage-only merchant dashboard. No mutation or new permissions. */
(function(g){
'use strict';
const KEY='chaoxi.stage.dashboard.layout.v1';
const REFRESH_KEY='jiaen-coffee.merchant-dashboard-refresh-seconds.v1';
const PERIOD_KEY='jiaen-coffee.merchant-dashboard-default-period.v1';
const TABLET_GRID_KEY='jiaen-coffee.merchant-dashboard-tablet-grid.v1';
const REFRESH_OPTIONS=[0,5,10,20,30,60];
const PERIOD_OPTIONS=['today','days3','week','month'];
const REFRESH_ENDPOINT='/api/payments/dashboard-settings';
function getRefreshSeconds(storage=g.localStorage){
 let value;try{value=storage?.getItem(REFRESH_KEY);}catch{}
 const seconds=value==null?20:Number(value);
 return REFRESH_OPTIONS.includes(seconds)?seconds:20;
}
function rememberRefreshSeconds(seconds,storage){
 if(!REFRESH_OPTIONS.includes(seconds))return false;
 const changed=getRefreshSeconds(storage)!==seconds;
 try{storage?.setItem(REFRESH_KEY,String(seconds));}catch{}
 if(changed)g.dispatchEvent(new g.CustomEvent('merchant-dashboard-refresh-setting',{detail:{refreshSeconds:seconds}}));
 return true;
}
function getDefaultPeriod(storage=g.localStorage){
 let value;try{value=storage?.getItem(PERIOD_KEY);}catch{}
 return PERIOD_OPTIONS.includes(value)?value:'days3';
}
function rememberDefaultPeriod(value,storage){
 if(!PERIOD_OPTIONS.includes(value))return false;
 const changed=getDefaultPeriod(storage)!==value;
 try{storage?.setItem(PERIOD_KEY,value);}catch{}
 if(changed)g.dispatchEvent(new g.CustomEvent('merchant-dashboard-default-period',{detail:{defaultPeriod:value}}));
 return true;
}
function getTabletGrid(storage=g.localStorage){
 let saved;try{saved=JSON.parse(storage?.getItem(TABLET_GRID_KEY));}catch{}
 return {columns:Number.isInteger(saved?.columns)&&saved.columns>=1&&saved.columns<=6?saved.columns:3,
  rows:Number.isInteger(saved?.rows)&&saved.rows>=0&&saved.rows<=10?saved.rows:0};
}
function rememberTabletGrid(columns,rows,storage){
 if(!Number.isInteger(columns)||columns<1||columns>6||!Number.isInteger(rows)||rows<0||rows>10)return false;
 const before=getTabletGrid(storage),changed=before.columns!==columns||before.rows!==rows;
 try{storage?.setItem(TABLET_GRID_KEY,JSON.stringify({columns,rows}));}catch{}
 if(changed)g.dispatchEvent(new g.CustomEvent('merchant-dashboard-tablet-grid',{detail:{columns,rows}}));
 return true;
}
async function loadRefreshSeconds({fetchFn=g.fetch?.bind(g),storage=g.localStorage,store='jiaen-coffee'}={}){
 if(!g.CoffeeMerchantSession?.authenticated(store))return getRefreshSeconds(storage);
 const response=await fetchFn(REFRESH_ENDPOINT,{credentials:'same-origin',cache:'no-store',headers:{'X-Merchant-Store':store}});
 if(!response.ok)throw Error('dashboard_settings_unavailable');
 const snapshot=(await response.json())?.snapshot;
 const seconds=snapshot?.refreshSeconds;
 if(!REFRESH_OPTIONS.includes(seconds))throw Error('dashboard_settings_invalid');
 rememberRefreshSeconds(seconds,storage);
 rememberDefaultPeriod(PERIOD_OPTIONS.includes(snapshot?.defaultPeriod)?snapshot.defaultPeriod:'days3',storage);
 rememberTabletGrid(snapshot?.tabletColumns??3,snapshot?.tabletRows??0,storage);
 return seconds;
}
async function saveTabletGrid(columns,rows,{fetchFn=g.fetch?.bind(g),storage=g.localStorage,store='jiaen-coffee'}={}){
 if(!Number.isInteger(columns)||columns<1||columns>6||!Number.isInteger(rows)||rows<0||rows>10)throw Error('dashboard_settings_invalid');
 const response=await fetchFn(REFRESH_ENDPOINT,{method:'PUT',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json','X-Merchant-Store':store},body:JSON.stringify({tabletColumns:columns,tabletRows:rows})});
 if(!response.ok)throw Error('dashboard_settings_unavailable');
 const saved=(await response.json())?.snapshot;
 if(saved?.tabletColumns!==columns||saved?.tabletRows!==rows)throw Error('dashboard_settings_invalid');
 rememberTabletGrid(columns,rows,storage);
 return {columns,rows};
}
async function saveRefreshSeconds(seconds,{fetchFn=g.fetch?.bind(g),storage=g.localStorage,store='jiaen-coffee'}={}){
 if(!REFRESH_OPTIONS.includes(seconds))throw Error('dashboard_settings_invalid');
 const response=await fetchFn(REFRESH_ENDPOINT,{method:'PUT',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json','X-Merchant-Store':store},body:JSON.stringify({refreshSeconds:seconds})});
 if(!response.ok)throw Error('dashboard_settings_unavailable');
 const saved=(await response.json())?.snapshot?.refreshSeconds;
 if(saved!==seconds)throw Error('dashboard_settings_invalid');
 rememberRefreshSeconds(saved,storage);
 return saved;
}
async function saveDefaultPeriod(defaultPeriod,{fetchFn=g.fetch?.bind(g),storage=g.localStorage,store='jiaen-coffee'}={}){
 if(!PERIOD_OPTIONS.includes(defaultPeriod))throw Error('dashboard_settings_invalid');
 const response=await fetchFn(REFRESH_ENDPOINT,{method:'PUT',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json','X-Merchant-Store':store},body:JSON.stringify({defaultPeriod})});
 if(!response.ok)throw Error('dashboard_settings_unavailable');
 const saved=(await response.json())?.snapshot?.defaultPeriod;
 if(saved!==defaultPeriod)throw Error('dashboard_settings_invalid');
 rememberDefaultPeriod(saved,storage);
 return saved;
}
const CARDS=Object.freeze([
 ['revenue','下單總覽','S','S'],['refunds','LINE Pay 測試退款','S','S'],['waste','耗損','S','S'],
 ['cash','現金待收款','M','S'],['kitchen','已送入廚房','M','S'],['testSales','已確認現金金額','M','S'],['testSold','現金單餐點份數','S','S'],['income','正式實收','S','S'],
 ['wallet','電子支付','M','S'],['delivery','外送訂單','S','S'],['deliveryAmount','外送下單金額','S','S'],['pickup','自取訂單','S','S'],['pickupAmount','自取下單金額合計','S','S'],
 ['lowStock','低於安全庫存','M','S'],['inventoryItems','庫存管理品項','S','S'],
 ['averageOrder','平均下單金額','S','S'],['placedItems','下單餐點份數','S','S'],
 ['dineIn','內用訂單','S','S'],['pendingPayment','電子付款待確認','S','S'],['paymentIssues','付款異常訂單','S','S']
].map(([id,label,size,min])=>Object.freeze({id,label,size,min})));
const ids=CARDS.map(c=>c.id), sizes=['S','M','L'];
const devices=[['phone','手機'],['tablet','平板'],['desktop','桌機']];
const getCard=id=>CARDS.find(c=>c.id===id);
const cardSource=row=>getCard(typeof row==='string'?row:(row?.source||row?.id));
const validSizes=row=>sizes.slice(Math.max(0,sizes.indexOf(cardSource(row)?.min)));
const tabletSpan=(row,columns)=>row.deviceSizes.tablet==='L'?columns*2:row.deviceSizes.tablet==='M'?columns:2;
function tabletPages(rows,columns,limit){
 if(!limit)return [rows];
 const pages=[[]];let used=0,line=1;
 for(const row of rows){
  const span=tabletSpan(row,columns);
  if(used&&used+span>columns*2){line++;used=0;}
  if(line>limit){pages.push([]);line=1;used=0;}
  pages[pages.length-1].push(row);used+=span;
  if(used===columns*2){line++;used=0;}
 }
 return pages;
}
const legacySourceIds=ids.filter(id=>!['income','refunds','waste'].includes(id));
const sourceIds=['paymentIssues','dineIn','averageOrder','placedItems'];
// Reading order from the merchant's tablet reference. All breakpoints share this list.
const photoOrder=['cash','testSales','revenue','pendingPayment','wallet','delivery','deliveryAmount','pickup','pickupAmount','kitchen','refunds','testSold','lowStock','inventoryItems','waste'];
const byPhotoOrder=rows=>[...rows].sort((a,b)=>{
 const left=photoOrder.indexOf(a.source||a.id),right=photoOrder.indexOf(b.source||b.id);
 return (left<0?photoOrder.length:left)-(right<0?photoOrder.length:right);
});
const actionTargets=Object.freeze({cash:'storeCounter',pendingPayment:'localOrders',paymentIssues:'orders',refunds:'orders',kitchen:'storeKitchen',lowStock:'procurementInventory',delivery:'orders',pickup:'orders'});
const actionModes=Object.freeze({delivery:'delivery',pickup:'pickup'});
const actionStatuses=Object.freeze({paymentIssues:'payment_issues',refunds:'refunds'});
const cardTone=(source,value)=>{
 if(!Number.isFinite(value)||value<=0)return '';
 if(source==='lowStock')return 'danger';
 if(source==='paymentIssues')return 'danger';
 if(source==='cash'||source==='pendingPayment')return 'attention';
 if(source==='kitchen')return 'active';
 return '';
};
const DAY=24*60*60*1000, HOUR=60*60*1000, TAIPEI_OFFSET=8*HOUR;
const escape=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function normalizeLayout(saved){
 const clean=[], seen=new Set();
 const savedRows=Array.isArray(saved)?saved:[];
 const hasRevenue=savedRows.some(row=>row?.id==='revenue'||row?.source==='revenue');
 const soldVisible=savedRows.some(row=>(row?.id==='sold'||row?.source==='sold')&&row.hidden!==true);
 for(const original of savedRows){
   if(original?.source==='sold'||original?.id==='sold'&&hasRevenue)continue;
   const row=original?.id==='sold'?{...original,id:'revenue',name:undefined}:original;
   if(!row||typeof row.id!=='string'||seen.has(row.id)||clean.length>=32)continue;
   const custom=/^custom-[a-f0-9-]{8,48}$/.test(row.id)&&legacySourceIds.includes(row.source);
   if(!ids.includes(row.id)&&!custom)continue;
   seen.add(row.id);
   const source=custom?row.source:row.id;
   const base=getCard(source);
   const size=validSizes(source).includes(row.deviceSizes?.tablet)?row.deviceSizes.tablet:
    validSizes(source).includes(row.size)?row.size:base.size;
   const deviceSizes=Object.fromEntries(devices.map(([device])=>[device,size]));
   clean.push({id:row.id,...(custom?{source:row.source}:{}),
    ...(typeof row.name==='string'&&row.name.trim()&&row.name.trim().length<=60?{name:row.name.trim()}:{}),
    ...(typeof row.note==='string'&&row.note.trim().length<=160?{note:row.note.trim()}:{}),
    size,deviceSizes,hidden:row.hidden===true&&!(source==='revenue'&&soldVisible)});
 }
 for(const c of CARDS)if(!sourceIds.includes(c.id)&&!seen.has(c.id)&&!clean.some(row=>row.source===c.id)){
  const row={id:c.id,size:c.size,deviceSizes:{phone:c.size,tablet:c.size,desktop:c.size},hidden:false};
  const after=c.id==='deliveryAmount'?clean.findIndex(item=>item.id==='delivery'):c.id==='pickupAmount'?clean.findIndex(item=>item.id==='pickup'):-1;
  if(after>=0)clean.splice(after+1,0,row);else clean.push(row);
 }
 const unique=clean.filter(row=>row.id!=='pendingPayment'||!clean.some(other=>other.source==='pendingPayment'));
 return Array.isArray(saved)&&saved.length?unique:byPhotoOrder(unique);
}
function taipeiDay(t){return Math.floor((t+TAIPEI_OFFSET)/DAY);}
const asTime=v=>typeof v==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(v)?Date.parse(v):NaN;
const PERIODS=Object.freeze({today:['今日',1],days3:['近 3 天',3],week:['近 7 天',7],month:['近 30 天',30]});
const orderStates=new Set(['counter_pending','kitchen_queued','pending','authorized','verified','paid','completed','simulation_pending','simulation_success']);
function deriveOrderMetrics(receipts,now=Date.now(),period='today'){
 if(!Array.isArray(receipts)||!PERIODS[period]||!Number.isFinite(now))return null;
 const start=taipeiDay(now)-PERIODS[period][1]+1,seen=new Set();
 const out={revenue:0,refunds:0,sold:0,delivery:0,pickup:0,dineIn:0,deliveryAmount:0,pickupAmount:0,dineInAmount:0,placedItems:0,averageOrder:0,pendingPayment:0,pendingPaymentAmount:0,paymentIssues:0,cash:0,cashAmount:0,kitchen:0,testSales:0,testSold:0,methods:Object.create(null),latestAt:Object.create(null)};
 const mark=(source,time)=>{out.latestAt[source]=Math.max(out.latestAt[source]||0,time);};
 for(const row of receipts){
  const created=asTime(row?.createdAt);
  if(!row||typeof row.orderId!=='string'||!row.orderId||seen.has(row.orderId)||
   !Number.isSafeInteger(row.amount)||row.amount<0||!Number.isFinite(created)||created>now+120000||!Array.isArray(row.items))return null;
  seen.add(row.orderId);
  if(row.source==='line_pay_sandbox'&&row.status==='refunded'){
   const refunded=asTime(row.refundedAt);
   if(!Number.isSafeInteger(row.refundAmount)||row.refundAmount<1||row.refundAmount>row.amount||
      !Number.isFinite(refunded)||refunded<created||refunded>now+120000)return null;
   if(taipeiDay(refunded)>=start&&taipeiDay(refunded)<=taipeiDay(now))out.refunds+=row.refundAmount;
  }
  if(taipeiDay(created)<start||taipeiDay(created)>taipeiDay(now))continue;
  if(['request_failed','request_lost','failed','simulation_failure','amount_mismatch'].includes(row.status)){out.paymentIssues++;mark('paymentIssues',created);}
  if(row.source!=='cash_test'&&['pending','authorized','simulation_pending'].includes(row.status)){out.pendingPayment++;out.pendingPaymentAmount+=row.amount;mark('pendingPayment',created);}
  if(!orderStates.has(row.status))continue;
  out.sold++;out.revenue+=row.amount;mark('sold',created);
  for(const item of row.items){if(!Number.isSafeInteger(item?.quantity)||item.quantity<1)return null;out.placedItems+=item.quantity;}
  const mode=row.fulfillmentMode||'pickup';
  if(mode==='delivery'){out.delivery++;out.deliveryAmount+=row.amount;mark('delivery',created);mark('deliveryAmount',created);}
  else if(mode==='pickup'){out.pickup++;out.pickupAmount+=row.amount;mark('pickup',created);mark('pickupAmount',created);}
  else if(mode==='dinein'){out.dineIn++;out.dineInAmount+=row.amount;mark('dineIn',created);}
  if(row.source==='cash_test'){
   if(row.status==='counter_pending'){out.cash++;out.cashAmount+=row.amount;mark('cash',created);}
   if(row.status==='kitchen_queued'){
    out.kitchen++;out.testSales+=row.amount;mark('kitchen',created);
    for(const item of row.items)out.testSold+=item.quantity;
   }
  }else{
   if(row.source==='line_pay_sandbox'&&row.status==='verified'){out.kitchen++;mark('kitchen',created);}
   mark('wallet',created);
   const method=String(row.method||'其他');
   const entry=out.methods[method]||{count:0,amount:0};entry.count++;entry.amount+=row.amount;out.methods[method]=entry;
  }
 }
 out.averageOrder=out.sold?Math.round(out.revenue/out.sold):0;
 return Object.values(out).every(value=>typeof value!=='number'||Number.isSafeInteger(value))?out:null;
}
function deriveMetrics(orders,now=Date.now()){
 if(!Array.isArray(orders)||orders.length>500||!Number.isFinite(now))return null;
 const current=taipeiDay(now), seen=new Set();
 const out={cash:0,cashAmount:0,kitchen:0,testSales:0,testSold:0,testOrderCount:0,delivery:0,pickup:0,latestAt:Object.create(null)};
 for(const o of orders){
   const createdAt=asTime(o?.createdAt), confirmedAt=asTime(o?.confirmedAt);
   if(!o||typeof o.orderId!=='string'||!o.orderId||seen.has(o.orderId)||
       !Number.isSafeInteger(o.amount)||o.amount<0||
       !Number.isSafeInteger(createdAt)||createdAt>now+120000||
       !['counter_pending','kitchen_queued'].includes(o.status)||!Array.isArray(o.items))return null;
   seen.add(o.orderId);
   if(taipeiDay(createdAt)!==current)continue;
   if(o.fulfillment?.mode==='delivery'){out.delivery++;out.latestAt.delivery=Math.max(out.latestAt.delivery||0,createdAt);}
   else if(!o.fulfillment){out.pickup++;out.latestAt.pickup=Math.max(out.latestAt.pickup||0,createdAt);}
   if(o.status==='counter_pending'){out.cash++;out.cashAmount+=o.amount;out.latestAt.cash=Math.max(out.latestAt.cash||0,createdAt);continue;}
   if(!Number.isSafeInteger(confirmedAt)||confirmedAt<createdAt||confirmedAt>now+120000)return null;
   out.kitchen++;out.latestAt.kitchen=Math.max(out.latestAt.kitchen||0,createdAt);
   if(o.method!=='line_pay'&&taipeiDay(confirmedAt)===current){
     out.testOrderCount++;
     out.testSales+=o.amount;
     for(const item of o.items){
       if(!item||!Number.isSafeInteger(item.quantity)||item.quantity<1||item.quantity>99)return null;
       out.testSold+=item.quantity;
     }
   }
 }
 return Number.isSafeInteger(out.testSales)?out:null;
}
function deriveWasteMetrics(rows,now=Date.now(),period='today'){
 if(!Array.isArray(rows)||!PERIODS[period]||!Number.isFinite(now))return null;
 const end=taipeiDay(now),start=end-PERIODS[period][1]+1;
 return rows.reduce((out,row)=>{
  const date=typeof row?.occurredAt==='string'&&/^\d{4}-\d\d-\d\d$/.test(row.occurredAt)?Date.parse(row.occurredAt+'T00:00:00Z'):NaN;
  if(!Number.isFinite(date)||!Number.isSafeInteger(row.amount)||row.amount<0)return out;
  const day=Math.floor(date/DAY);
  if(day>=start&&day<=end){out.count++;out.amount+=row.amount;}
  return out;
 },{count:0,amount:0});
}
const walletNames={apple_pay:'Apple Pay',wechat_pay:'微信支付'};
const walletStatuses={simulation_pending:'待確認',simulation_success:'成功',simulation_cancel:'已取消',simulation_failure:'失敗'};
const orderTimeFormatter=new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
function deriveWalletMetrics(orders,now=Date.now()){
 if(!Array.isArray(orders)||orders.length>250||!Number.isFinite(now))return null;
 const totals={apple_pay:{count:0,amount:0},wechat_pay:{count:0,amount:0}}, recent=[], seen=new Set();let latestAt=0;
 for(const order of orders){
  if(!order||!Object.hasOwn(walletNames,order.method)||!Object.hasOwn(walletStatuses,order.status)||
   order.source!=='wallet_sandbox_simulation'||order.providerSubmitted!==false||
   typeof order.orderId!=='string'||!(/^[a-f0-9]{32}$/).test(order.orderId)||seen.has(order.orderId)||
   !Number.isSafeInteger(order.amount)||order.amount<1)return null;
  const created=asTime(order.createdAt);
  const completed=asTime(order.completedAt);
  if(!Number.isFinite(created)||created>now+120000||
   (order.status!=='simulation_pending'&&(!Number.isFinite(completed)||completed<created||completed>now+120000)))return null;
  seen.add(order.orderId);
  if(taipeiDay(created)!==taipeiDay(now))continue;
  recent.push({id:order.orderId,method:order.method,status:order.status,amount:order.amount});latestAt=Math.max(latestAt,created);
  if(order.status==='simulation_success'&&taipeiDay(completed)===taipeiDay(now)){
   totals[order.method].count++;
   totals[order.method].amount+=order.amount;
   if(!Number.isSafeInteger(totals[order.method].amount))return null;
  }
 }
 return {totals,recent,latestAt};
}
function bind(root,{fetchFn=g.fetch?.bind(g),storage,now=()=>Date.now(),onNavigate,store='jiaen-coffee'}={}){
 if(g.COFFEE_STAGE !== true||!root)return;
 if(storage===undefined)try{storage=g.localStorage;}catch{}
 let raw;
 try{raw=JSON.parse(storage?.getItem(KEY));}catch{}
 let layout=normalizeLayout(raw), editing=false, previewing=g.matchMedia?.('(min-width:761px)').matches??false, device=g.matchMedia?.('(min-width:1200px)').matches?'desktop':g.matchMedia?.('(min-width:621px)').matches?'tablet':'phone', metrics=null,wallet=null,summary=null,period=getDefaultPeriod(storage),periodManuallyChosen=false,tabletGrid=getTabletGrid(storage),tabletPage=0,busy=false,failed=false,walletFailed=false,requestId=0,drag=null,localRevision=0,pendingPublish=Promise.resolve(),unsynced=false,lastSharedAt=0,retryScheduled=false,previewObserver=null;
 let refreshSeconds=getRefreshSeconds(storage),nextAutoAt=now()+refreshSeconds*1000,lastSuccessfulAt=0;
 const signedIn=()=>g.CoffeeMerchantSession?.authenticated(store)===true;
 let status='';
 const descriptions={
   revenue:'所選期間已建立的 Sandbox 訂單筆數與總金額，含待付款；非實際入帳。',income:'尚未接入正式金流實收與櫃台實收。',refunds:'所選期間已確認的 LINE Pay Sandbox 退款金額。',waste:'所選期間本機耗損登記的金額與筆數。',
   cash:'所選期間尚未完成櫃台確認的 Sandbox 現金單。',kitchen:'所選期間已確認並進入製餐佇列的現金與 LINE Pay Sandbox 測試單。',testSales:'所選期間已確認的 Sandbox 現金單金額，非實際入帳。',testSold:'上述 Sandbox 現金單的餐點件數，非正式銷量。',
   wallet:'所選期間 Sandbox 電子支付下單紀錄，含待付款。',
   delivery:'所選期間外送訂單筆數，含待付款。',deliveryAmount:'所選期間外送訂單下單總額，含待付款；非正式實收。',
   pickup:'所選期間門店自取訂單筆數與下單金額，含待付款。',pickupAmount:'所選期間門店自取訂單下單總額，含待付款；非正式實收。',
   lowStock:'本機智慧集採示意庫存中，低於或等於安全庫存的品項數；非正式庫存。',
   inventoryItems:'本機智慧集採示意庫存中，可管理的品項數；非正式庫存。',
   averageOrder:'所選期間 Sandbox 下單金額除以下單筆數，含待付款；非實收客單價。',
   placedItems:'所選期間 Sandbox 訂單內的餐點件數，含待付款；非正式銷量。',
   dineIn:'所選期間內用訂單筆數與下單金額，含待付款。',
   pendingPayment:'所選期間電子支付仍待確認的訂單筆數與金額，不含櫃台現金單。',
   paymentIssues:'所選期間建立付款時失敗、回應遺失或付款失敗的訂單筆數。'
 };
 const layoutEndpoint='/api/payments/dashboard-layout';
 async function publishLayout(snapshot=layout,revision=localRevision){
  if(!signedIn())return;
  try{const response=await fetchFn(layoutEndpoint,{method:'PUT',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json','X-Merchant-Store':store},body:JSON.stringify({layout:snapshot,orderVersion:3})});
   if(!response.ok)throw Error();
   const result=await response.json();lastSharedAt=Math.max(lastSharedAt,Number(result?.snapshot?.updatedAt)||0);
   if(revision===localRevision)unsynced=false;
  }catch{status='此裝置的排列已儲存，跨裝置同步暫時失敗；會自動重試。';render();}
 }
 const save=()=>{localRevision++;unsynced=true;const revision=localRevision,snapshot=JSON.parse(JSON.stringify(layout));try{storage?.setItem(KEY,JSON.stringify(snapshot));}catch{}pendingPublish=pendingPublish.then(()=>publishLayout(snapshot,revision));};
 async function loadSharedLayout(){
  if(!signedIn()||unsynced)return;
  const revision=localRevision;
  try{const response=await fetchFn(layoutEndpoint,{credentials:'same-origin',cache:'no-store',headers:{'X-Merchant-Store':store}});
   if(!response.ok)return;
   const result=await response.json();if(localRevision!==revision)return;
   if(Array.isArray(result?.snapshot?.layout)&&Number(result.snapshot.updatedAt)>lastSharedAt){
    layout=normalizeLayout(result.snapshot.layout);
    lastSharedAt=Number(result.snapshot.updatedAt);
    try{storage?.setItem(KEY,JSON.stringify(layout));}catch{}
    render();
   }else if(!result?.snapshot){layout=byPhotoOrder(layout);render();save();}
  }catch{}
 }
 const availableSources=()=>sourceIds.filter(id=>!layout.some(row=>(row.source||row.id)===id));
 const editButton=(action,id,label,body=label)=>'<button type="button" data-dash="'+action+'" data-id="'+id+'" aria-label="'+escape(label)+'">'+body+'</button>';
 function card(row){
   const c=cardSource(row), source=row.source||row.id, label=row.name||c.label;
   const inventory=g.CoffeeMerchantProcurement?.inventorySummary?.();
   const waste=source==='waste'?deriveWasteMetrics(g.CoffeeMerchantWaste?.read?.(store),now(),period):null;
   const value=source==='lowStock'?inventory?.low:source==='inventoryItems'?inventory?.managed:source==='waste'?waste?.amount:
    summary&&Object.hasOwn(summary,source)?summary[source]:period==='today'?metrics?.[source]:undefined;
   const hasValue=typeof value==='number';
   const display=hasValue?(['testSales','revenue','averageOrder','refunds','waste','deliveryAmount','pickupAmount'].includes(source)?'NT$'+value.toLocaleString('zh-TW'):value.toLocaleString('zh-TW')+
    (['cash','kitchen','delivery','pickup','dineIn','sold','pendingPayment','paymentIssues'].includes(source)?' 筆':['lowStock','inventoryItems'].includes(source)?' 項':' 份')):'—';
   const modeAmount=source==='revenue'&&hasValue?'<p class="md-mode-amount">下單總金額 NT$'+value.toLocaleString('zh-TW')+'</p>':
    summary&&['pickup','dineIn'].includes(source)?'<p class="md-mode-amount">下單金額 NT$'+summary[source+'Amount'].toLocaleString('zh-TW')+'</p>':
    ['cash','pendingPayment'].includes(source)&&hasValue&&Number.isSafeInteger((summary||metrics)?.[source+'Amount'])?'<p class="md-mode-amount">待收金額 NT$'+(summary||metrics)[source+'Amount'].toLocaleString('zh-TW')+'</p>':
    source==='lowStock'&&inventory?.lowItems?.length?'<p class="md-mode-amount">'+inventory.lowItems.map(escape).join('、')+'</p>':
    source==='waste'&&waste?'<p class="md-mode-amount">'+waste.count.toLocaleString('zh-TW')+' 筆耗損紀錄</p>':'';
   const rank=layout.findIndex(x=>x.id===row.id);
   const editor=editing?'<div class="md-card-editor"><label>卡片名稱<input data-dash="name" data-id="'+row.id+'" maxlength="60" value="'+escape(label)+'"></label>'+ 
    '<label>補充說明<input data-dash="note" data-id="'+row.id+'" maxlength="160" value="'+escape(row.note||'')+'" placeholder="選填；數值仍由資料來源計算"></label></div>'+ 
    '<div class="md-card-tools"><button type="button" class="md-handle" data-drag="'+row.id+'" aria-label="拖曳 '+escape(label)+'">⠿ 拖曳</button>'+ 
     '<button type="button" data-dash="up" data-id="'+row.id+'" aria-label="'+escape(label)+' 前移" '+(rank===0?'disabled':'')+'>↑</button>'+ 
     '<button type="button" data-dash="down" data-id="'+row.id+'" aria-label="'+escape(label)+' 後移" '+(rank===layout.length-1?'disabled':'')+'>↓</button>'+ 
     '<label class="md-size"><span>共用尺寸</span><select data-dash="size" data-id="'+row.id+'" aria-label="'+escape(label)+' 手機平板桌機共用尺寸，最低 '+c.min+'">'+validSizes(row).map(s=>'<option '+(s===row.size?'selected':'')+' value="'+s+'">'+s+'</option>').join('')+'</select></label>'+editButton('hide',row.id,label+(row.hidden?' 顯示':' 隱藏'),row.hidden?'顯示':'隱藏')+
     (row.source?editButton('remove',row.id,label+' 刪除','刪除'):'')+'</div>':'';
   const walletTotals=summary?Object.values(summary.methods):wallet&&period==='today'?Object.values(wallet.totals):null;
   const walletDisplay=walletTotals?walletTotals.reduce((sum,total)=>({count:sum.count+total.count,amount:sum.amount+total.amount}),{count:0,amount:0}):null;
   const totalOrders=summary?.sold??(period==='today'?metrics?.sold:undefined);
   const valueMarkup=source==='wallet'?'<p class="md-value">'+(walletDisplay?'NT$'+walletDisplay.amount.toLocaleString('zh-TW'):'—')+'</p>':
    source==='revenue'?'<p class="md-value">'+(Number.isSafeInteger(totalOrders)?totalOrders.toLocaleString('zh-TW')+' 筆':'—')+'</p>':'<p class="md-value">'+display+'</p>';
   const orderCount=source==='wallet'?walletDisplay?.count:source==='revenue'?totalOrders:hasValue?value:0;
   const latestOrderAt=(summary?.latestAt||metrics?.latestAt)?.[source==='revenue'?'sold':source]||(source==='wallet'&&!summary?wallet?.latestAt:0);
   const lastOrder=orderCount>0&&Number.isSafeInteger(latestOrderAt)&&latestOrderAt>0?
    '<p class="md-last-order">上一筆進單 '+escape(orderTimeFormatter.format(new Date(latestOrderAt)))+'</p>':'';
   const tone=cardTone(source,value);
   const actionable=!editing&&Object.hasOwn(actionTargets,source)&&(['delivery','pickup','refunds','paymentIssues'].includes(source)||hasValue&&value>0);
   return '<article class="md-card '+devices.map(([id])=>'md-'+id+'-'+row.deviceSizes[id].toLowerCase()).join(' ')+(row.hidden?' md-hidden':'')+(actionable?' md-actionable':'')+'" style="--md-tablet-span:'+tabletSpan(row,tabletGrid.columns)+'"'+(tone?' data-tone="'+tone+'"':'')+' data-card="'+row.id+'"'+(actionable?' data-dash-target="'+actionTargets[source]+'"'+(actionModes[source]?' data-dash-mode="'+actionModes[source]+'"':'')+(actionStatuses[source]?' data-dash-status="'+actionStatuses[source]+'"':'')+' role="button" tabindex="0" aria-label="開啟'+escape(label)+'對應頁面"':'')+'><h3>'+escape(label)+'</h3>'+valueMarkup+modeAmount+lastOrder+editor+'</article>';
 }
 const clockFormatter=new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
 const shortTimeFormatter=new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
 const syncedMarkup=()=>lastSuccessfulAt?'<span class="md-sync-full">資料更新於 </span><span class="md-sync-short">更新 </span>'+escape(shortTimeFormatter.format(new Date(lastSuccessfulAt))):'資料尚未完成讀取';
 function paintClock(){
  const clock=root.querySelector('[data-dash-clock]');if(clock?.firstChild)clock.firstChild.textContent=clockFormatter.format(new Date(now()));
  const synced=root.querySelector('[data-dash-synced]');if(synced)synced.innerHTML=syncedMarkup();
 }
 const settingsIcon='<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/><circle cx="9" cy="7" r="2" fill="currentColor" stroke="none"/><circle cx="15" cy="12" r="2" fill="currentColor" stroke="none"/><circle cx="11" cy="17" r="2" fill="currentColor" stroke="none"/></svg>';
 const deviceIcons={phone:'<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>',tablet:'<rect x="3" y="2" width="18" height="20" rx="2"/><path d="M11 18h2"/>',desktop:'<rect x="2" y="4" width="20" height="14" rx="2"/><path d="M8 22h8M12 18v4"/>'};
 const deviceControls=()=>'<div class="md-device-controls" role="group" aria-label="預覽裝置版型">'+devices.map(([id,label])=>'<button type="button" data-dash="device" data-device="'+id+'" aria-label="'+label+'版預覽" title="'+label+'版預覽" aria-pressed="'+(device===id)+'"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+deviceIcons[id]+'</svg></button>').join('')+'</div>';
 const previewWidths={phone:390,tablet:820,desktop:1180};
 function fitPreview(){
  const column=root.querySelector('.md-workspace.is-previewing .md-card-column');
  const canvas=column?.querySelector('.md-preview-canvas');
  if(!canvas)return;
  if(!editing&&device==='tablet'){canvas.style.zoom='1';return;}
  const width=column.getBoundingClientRect().width;
  if(width>0)canvas.style.zoom=String(Math.min(1,width/previewWidths[device]));
 }
 function render(focus){
   if(!root.isConnected)return;
   previewObserver?.disconnect();previewObserver=null;
   const shown=layout.filter(r=>editing||!r.hidden);
   const tabletPaged=previewing&&!editing&&device==='tablet'&&tabletGrid.rows>0;
   const pages=tabletPaged?tabletPages(shown,tabletGrid.columns,tabletGrid.rows):[shown];
   const pageCount=pages.length;
   tabletPage=Math.min(tabletPage,pageCount-1);
   const visibleCards=pages[tabletPage];
   const choices=availableSources();
   root.innerHTML='<p class="md-status" role="status">'+escape(status||(failed?'暫時無法取得訂單資料。':busy?'正在讀取訂單資料…':''))+'</p>'+ 
    '<div class="md-workspace'+(editing?' is-editing':'')+(previewing?' is-previewing':'')+'"><div class="md-card-column">'+
    '<div class="md-template-toolbar"'+(previewing?' style="--md-preview-width:'+previewWidths[device]+'px"':'')+'>'+(previewing?deviceControls():'')+
    '<p class="md-timestamps"><b data-dash-clock>'+escape(clockFormatter.format(new Date(now())))+'<span class="md-timezone"> · 台北時間</span></b><small data-dash-synced>'+syncedMarkup()+'</small></p>'+
    '<div class="md-control-actions">'+
    '<label class="md-periods"><span class="md-sr-only">營運看板統計期間</span><select data-dash="period" aria-label="營運看板統計期間">'+
    Object.entries(PERIODS).map(([id,[label]])=>'<option value="'+id+'"'+(period===id?' selected':'')+'>'+label+'</option>').join('')+'</select></label>'+
    '<button type="button" class="md-icon-button" data-dash="edit" aria-label="'+(editing?'關閉欄位設定':'欄位設定')+'" title="欄位設定" aria-pressed="'+editing+'">'+settingsIcon+'</button></div></div>'+
    (previewing?'<div class="md-preview-viewport"><div class="md-preview-canvas" data-preview-device="'+device+'" style="--md-preview-width:'+previewWidths[device]+'px;--md-tablet-columns:'+tabletGrid.columns+';--md-tablet-tracks:'+(tabletGrid.columns*2)+'" role="group" aria-label="'+devices.find(([id])=>id===device)[1]+'版營運看板預覽">'+(editing?'<div class="md-preview-chrome"><span class="md-preview-dots" aria-hidden="true">● ● ●</span><strong>營運看板</strong></div>':''):'')+
    '<div class="md-grid">'+visibleCards.map(card).join('')+'</div>'+ 
    (tabletPaged&&pageCount>1?'<nav class="md-tablet-pages" aria-label="平板看板頁數"><button type="button" data-dash="tablet-prev" '+(tabletPage===0?'disabled':'')+'>上一頁</button><span>第 '+(tabletPage+1)+' / '+pageCount+' 頁</span><button type="button" data-dash="tablet-next" '+(tabletPage===pageCount-1?'disabled':'')+'>下一頁</button></nav>':'')+
    (previewing?'</div></div>':'')+
    (shown.length?'':'<p>看板卡片已全部隱藏。按「欄位設定」重新顯示。</p>')+'</div>'+
    (editing?'<aside class="md-add-sidebar"><form class="md-tablet-layout-settings" data-dash-form="tablet-grid"><h3>平板卡片排列</h3><label>每列卡片數<select name="columns">'+
     Array.from({length:6},(_,i)=>i+1).map(n=>'<option value="'+n+'"'+(tabletGrid.columns===n?' selected':'')+'>'+n+' 張</option>').join('')+'</select></label><label>每頁列數<select name="rows"><option value="0"'+(tabletGrid.rows===0?' selected':'')+'>全部列數</option>'+ 
     Array.from({length:10},(_,i)=>i+1).map(n=>'<option value="'+n+'"'+(tabletGrid.rows===n?' selected':'')+'>'+n+' 列</option>').join('')+'</select></label><button type="submit">儲存排列</button><p>固定列數時可翻頁查看；編輯時顯示全部卡片。</p></form><form class="md-add-card" data-dash-form="add"><h3>新增看板卡片</h3>'+ (choices.length?'<label>資料來源<select name="source">'+
     choices.map(id=>'<option value="'+id+'">'+escape(getCard(id).label)+'</option>').join('')+
     '</select></label><label>卡片名稱<input name="name" maxlength="60" required placeholder="例如：今日內用單"></label>'+ 
     '<label>補充說明<input name="note" maxlength="160" placeholder="選填"></label><button type="submit">新增卡片</button>':'<p>可新增的資訊已全部放上看板；隱藏的卡片可在左側重新顯示。</p>')+ 
     '<p>資料取自測試站訂單紀錄，含待付款；不代表正式實收。卡片名稱不影響數值計算。</p>'+ 
     (choices.length?'<details class="md-source-help"><summary>可新增哪些營運資訊？</summary><ul>'+choices.map(id=>'<li><strong>'+escape(getCard(id).label)+'</strong>：'+escape(descriptions[id])+'</li>').join('')+'</ul></details>':'')+'</form></aside>':'')+'</div>';
   if(focus){
     const el=[...root.querySelectorAll('[data-dash]')].find(x=>x.dataset.dash===focus.action&&x.dataset.id===focus.id&&!x.disabled);
     (el||root.querySelector('[data-dash="edit"]'))?.focus();
   }
   fitPreview();
   if(previewing&&g.ResizeObserver){previewObserver=new g.ResizeObserver(fitPreview);previewObserver.observe(root.querySelector('.md-card-column'));}
 }
 function move(id,destination){
   const from=layout.findIndex(x=>x.id===id);
   if(from<0||!Number.isInteger(destination)||destination<0||destination>=layout.length||from===destination)return false;
   layout.splice(destination,0,layout.splice(from,1)[0]);save();
   status=(layout[destination].name||cardSource(layout[destination]).label)+' 已移動至第 '+(destination+1)+' 張。';return true;
 }
 async function refresh({background=false,scopeChanged=false}={}){
   if(background&&(busy||document.hidden||root.closest('[hidden]')||drag||editing&&root.contains(document.activeElement)&&document.activeElement.matches('input,select,textarea')))return;
   const seq=++requestId,allStore=signedIn(),selectedPeriod=period;
   const snapshot=()=>JSON.stringify([metrics,wallet,summary,failed,walletFailed]);
   const before=snapshot();
   busy=true;
   if(!background){failed=false;walletFailed=false;status='';if(scopeChanged){metrics=null;summary=null;}render();}
   const read=async (path,derive,headers)=>{
     const response=await fetchFn(path,{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(8000),...(headers?{headers}:{})});
     if(headers&&response?.status===401&&seq===requestId)g.CoffeeMerchantSession?.invalidate(store);
     if(!response?.ok)throw Error();
     const data=await response.json();
     const next=data?.stage===true?derive(data.orders,now()):null;
     if(!next)throw Error();
     return next;
   };
   const readReceipts=async()=>{
     const rows=[];let before='';
     for(let page=0;page<100;page++){
       const params=new URLSearchParams({view:'receipts',range:selectedPeriod});if(before)params.set('before',before);
       const response=await fetchFn('/api/payments/onboarding?'+params,{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(10000),headers:{'X-Merchant-Store':store}});
       if(response.status===401&&seq===requestId)g.CoffeeMerchantSession?.invalidate(store);
       if(!response.ok)throw Error();
       const data=await response.json();if(!Array.isArray(data.receipts))throw Error();
       rows.push(...data.receipts);
       if(!data.next)return deriveOrderMetrics(rows,now(),selectedPeriod);
       if(data.next===before)throw Error();before=data.next;
     }
     throw Error();
   };
   const [cash,walletResult,receipts]=await Promise.allSettled([
    read(allStore?'/api/payments/onboarding?view=kitchen':'/api/payments/cash',deriveMetrics,allStore?{'X-Merchant-Store':store}:undefined),
    read('/api/payments/simulation?include=all',(orders,at)=>deriveWalletMetrics(
      Array.isArray(orders)?orders.filter(order=>Object.hasOwn(walletNames,order?.method)):orders,at)),
    allStore?readReceipts():Promise.reject(Error('merchant_login_required'))
   ]);
   if(seq!==requestId)return;
   failed=cash.status==='rejected';metrics=failed?null:cash.value;
   walletFailed=walletResult.status==='rejected';wallet=walletFailed?null:walletResult.value;
   summary=receipts.status==='fulfilled'?receipts.value:null;
   if(allStore&&!summary)failed=true;
   if(!failed&&!walletFailed)lastSuccessfulAt=now();
   busy=false;
   if(!background||snapshot()!==before){
     const detailsOpen=!!root.querySelector('[data-card="wallet"] details[open]');
     render();
     if(detailsOpen){const details=root.querySelector('[data-card="wallet"] details');if(details)details.open=true;}
   }
   paintClock();
 }
 root.addEventListener('click',e=>{
   const b=e.target.closest('button[data-dash]');
   if(!b){const card=e.target.closest('[data-dash-target]');if(card&&root.contains(card)&&!editing)onNavigate?.(card.dataset.dashTarget,card.dataset.dashMode,card.dataset.dashStatus);return;}
   if(!root.contains(b))return;
   const {dash,id}=b.dataset;
   if(dash==='goto'){if(['storeCounter','storeKitchen','procurementInventory','dineInOrders','localOrders'].includes(id))onNavigate?.(id);return;}
   if(dash==='edit'){editing=!editing;if(editing)previewing=true;status=editing?'拖曳或使用前移／後移按鈕。調整會同步到已登入的裝置。':'';render({action:'edit'});return;}
   if(dash==='device'&&previewing&&devices.some(([key])=>key===b.dataset.device)){device=b.dataset.device;render();return;}
   if(dash==='tablet-prev'&&tabletPage>0){tabletPage--;render();return;}
   if(dash==='tablet-next'&&tabletPage<tabletPages(layout.filter(row=>!row.hidden),tabletGrid.columns,tabletGrid.rows).length-1){tabletPage++;render();return;}
   if(!editing)return;
   const i=layout.findIndex(x=>x.id===id);
   if(dash==='hide'&&i>=0){layout[i].hidden=!layout[i].hidden;save();status=layout[i].hidden?'已隱藏卡片。':'已顯示卡片。';}
   else if(dash==='remove'&&i>=0&&layout[i].source){layout.splice(i,1);save();status='已刪除自訂卡片。';}
   else if(['up','down'].includes(dash)&&i>=0)move(id,i+(dash==='up'?-1:1));
   else return;
   render({action:dash,id});
 });
 root.addEventListener('keydown',e=>{
  if(editing||!['Enter',' '].includes(e.key))return;
  const card=e.target.closest('[data-dash-target]');
  if(card&&e.target===card&&root.contains(card)){e.preventDefault();onNavigate?.(card.dataset.dashTarget,card.dataset.dashMode,card.dataset.dashStatus);}
 });
 root.addEventListener('change',e=>{
   const s=e.target;
   if(s.matches('select[data-dash="period"]')){
    if(Object.hasOwn(PERIODS,s.value)&&period!==s.value){period=s.value;periodManuallyChosen=true;summary=null;render();void refresh();}
    return;
   }
   if(!editing||!['size','name','note'].includes(s.dataset.dash))return;
   const c=layout.find(x=>x.id===s.dataset.id);if(!c)return;
   if(s.dataset.dash==='size'&&validSizes(c).includes(s.value)){c.size=s.value;for(const [key] of devices)c.deviceSizes[key]=s.value;}
   if(s.dataset.dash==='name'){
    const name=s.value.trim();if(!name||name.length>60){s.value=c.name||cardSource(c).label;return;}c.name=name;
   }
   if(s.dataset.dash==='note')c.note=s.value.trim().slice(0,160);
   save();status='卡片設定已儲存。';render({action:s.dataset.dash,id:c.id});
 });
 root.addEventListener('submit',e=>{
   if(e.target.dataset.dashForm==='tablet-grid'){
    e.preventDefault();if(!editing)return;
    const data=new FormData(e.target),columns=Number(data.get('columns')),rows=Number(data.get('rows'));
    const button=e.target.querySelector('button[type="submit"]');if(button)button.disabled=true;
    void saveTabletGrid(columns,rows,{fetchFn,storage,store}).then(()=>{
     tabletGrid={columns,rows};tabletPage=0;status='平板排列已儲存，其他裝置將同步。';render();
    }).catch(()=>{status='無法儲存平板排列，請確認店家登入後重試。';render();});
    return;
   }
   if(e.target.dataset.dashForm!=='add')return;
   e.preventDefault();if(!editing)return;
   const data=new FormData(e.target),source=String(data.get('source')||''),name=String(data.get('name')||'').trim(),note=String(data.get('note')||'').trim();
   if(!availableSources().includes(source)||!name||name.length>60||note.length>160||layout.length>=32){status='請檢查資料來源、卡片名稱或卡片數量。';render();return;}
   const id='custom-'+(g.crypto?.randomUUID?.()||Math.random().toString(16).slice(2));
   const size=getCard(source).size;
   layout.push({id,source,name,note,size,deviceSizes:{phone:size,tablet:size,desktop:size},hidden:false});save();status='已新增「'+name+'」卡片。';render();
 });
 root.addEventListener('pointerdown',e=>{
   const card=e.target.closest('[data-card]');
   if(!editing||!card||e.button!==0||drag||e.target.closest('button:not(.md-handle),input,select,textarea,label,a,summary,[contenteditable]'))return;
   drag={id:card.dataset.card,pointer:e.pointerId,x:e.clientX,y:e.clientY,target:null,after:false,started:false,ghost:null};
   try{card.setPointerCapture(e.pointerId);}catch{}
 });
 function dropAt(x,y){
   const hit=root.ownerDocument.elementFromPoint(x,y)?.closest('[data-card]');
   const target=hit&&root.contains(hit)?hit.dataset.card:null;
   const rect=hit?.getBoundingClientRect();
   const after=rect?Math.abs(y-(rect.top+rect.height/2))<rect.height/3?
     x>=rect.left+rect.width/2:y>=rect.top+rect.height/2:false;
   if(drag.target===target&&drag.after===after)return;
   root.querySelector('.md-drop')?.classList.remove('md-drop','md-drop-before','md-drop-after');
   drag.target=target;drag.after=after;
   if(target&&target!==drag.id)hit.classList.add('md-drop',after?'md-drop-after':'md-drop-before');
 }
 function scrollDrag(){
   if(!drag?.started)return;
   const scroller=root.closest('.ma-main')||root.ownerDocument.scrollingElement;
   const bounds=scroller===root.ownerDocument.scrollingElement?
     {top:0,bottom:g.innerHeight}:scroller.getBoundingClientRect();
   const edge=55,delta=drag.lastY>bounds.bottom-edge?18:drag.lastY<bounds.top+edge?-18:0;
   if(delta){scroller.scrollTop+=delta;dropAt(drag.lastX,Math.min(bounds.bottom-2,Math.max(bounds.top+2,drag.lastY)));}
   drag.scrollFrame=g.requestAnimationFrame(scrollDrag);
 }
 root.addEventListener('pointermove',e=>{
   if(!drag||drag.pointer!==e.pointerId||Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<8)return;
   if(!drag.started){
     drag.started=true;
     root.querySelector('[data-card="'+drag.id+'"]')?.classList.add('md-dragging');
     const ghost=root.ownerDocument.createElement('div');ghost.className='md-drag-ghost';
     ghost.textContent=root.querySelector('[data-card="'+drag.id+'"] h3')?.textContent||'看板卡片';
     root.ownerDocument.body.append(ghost);drag.ghost=ghost;
     drag.scrollFrame=g.requestAnimationFrame(scrollDrag);
   }
   drag.lastX=e.clientX;drag.lastY=e.clientY;
   drag.ghost.style.left=e.clientX+12+'px';drag.ghost.style.top=e.clientY+12+'px';
   dropAt(e.clientX,Math.min(g.innerHeight-2,Math.max(1,e.clientY)));
 });
 function end(e,cancel=false){
   if(!drag||drag.pointer!==e.pointerId)return;
   const {id,target,after,ghost,scrollFrame}=drag;drag=null;g.cancelAnimationFrame(scrollFrame);ghost?.remove();
   root.querySelector('.md-dragging')?.classList.remove('md-dragging');
   root.querySelector('.md-drop')?.classList.remove('md-drop','md-drop-before','md-drop-after');
   if(!cancel&&target&&target!==id){
     const from=layout.findIndex(x=>x.id===id),at=layout.findIndex(x=>x.id===target);
     const destination=at+(after?1:0)-(from<at+(after?1:0)?1:0);
     if(move(id,destination))render({action:'up',id});
   }
 }
 root.addEventListener('pointerup',e=>end(e));root.addEventListener('pointercancel',e=>end(e,true));
 const sessionListener=new AbortController();
 const applyRefreshSetting=event=>{
  const seconds=event.detail?.refreshSeconds;
  if(!REFRESH_OPTIONS.includes(seconds))return;
  refreshSeconds=seconds;nextAutoAt=now()+seconds*1000;
 };
 const applyDefaultPeriod=event=>{
  const value=event.detail?.defaultPeriod;
  if(!PERIOD_OPTIONS.includes(value)||periodManuallyChosen||period===value)return;
  period=value;summary=null;render();void refresh();
 };
 const applyTabletGrid=event=>{
  const {columns,rows}=event.detail||{};
  if(!Number.isInteger(columns)||columns<1||columns>6||!Number.isInteger(rows)||rows<0||rows>10)return;
  if(tabletGrid.columns===columns&&tabletGrid.rows===rows)return;
  tabletGrid={columns,rows};tabletPage=0;render();
 };
 g.addEventListener('merchant-dashboard-refresh-setting',applyRefreshSetting,{signal:sessionListener.signal});
 g.addEventListener('merchant-dashboard-default-period',applyDefaultPeriod,{signal:sessionListener.signal});
 g.addEventListener('merchant-dashboard-tablet-grid',applyTabletGrid,{signal:sessionListener.signal});
 g.addEventListener('storage',event=>{
  if(event.key===REFRESH_KEY)applyRefreshSetting({detail:{refreshSeconds:getRefreshSeconds(storage)}});
  if(event.key===PERIOD_KEY)applyDefaultPeriod({detail:{defaultPeriod:getDefaultPeriod(storage)}});
  if(event.key===TABLET_GRID_KEY)applyTabletGrid({detail:getTabletGrid(storage)});
 },{signal:sessionListener.signal});
 g.addEventListener('merchant-session-change',event=>{
   if(root.isConnected&&!root.closest('[hidden]')&&event.detail.store===store){void refresh({scopeChanged:true});void loadRefreshSeconds({fetchFn,storage,store}).catch(()=>{});if(unsynced&&signedIn())void publishLayout();else void loadSharedLayout();}
 },{signal:sessionListener.signal});
 const syncLayout=()=>{
  if(!root.isConnected||root.closest('[hidden]')||document.hidden||drag)return;
  if(unsynced){
   if(signedIn()&&!retryScheduled){
    retryScheduled=true;
    pendingPublish=pendingPublish.then(async()=>{
     try{if(unsynced)await publishLayout(JSON.parse(JSON.stringify(layout)),localRevision);}
     finally{retryScheduled=false;}
    });
   }
   return;
  }
  if(root.contains(document.activeElement)&&document.activeElement.matches('input,select,textarea'))return;
  void loadSharedLayout();
 };
 const timer=setInterval(()=>{
   if(!root.isConnected){clearInterval(timer);sessionListener.abort();return;}
   syncLayout();
 },5000);
 const clockTimer=setInterval(()=>{
  if(!root.isConnected){clearInterval(clockTimer);clearInterval(settingsTimer);return;}
  paintClock();
  if(refreshSeconds>0&&now()>=nextAutoAt){
   nextAutoAt=now()+refreshSeconds*1000;
   if(!root.closest('[hidden]')&&!document.hidden)void refresh({background:true});
  }
 },1000);
 const settingsTimer=setInterval(()=>{
  if(!root.isConnected){clearInterval(settingsTimer);return;}
  if(!root.closest('[hidden]')&&!document.hidden)void loadRefreshSeconds({fetchFn,storage,store}).catch(()=>{});
 },30000);
 g.addEventListener('focus',syncLayout,{signal:sessionListener.signal});
 g.addEventListener('focus',()=>{if(!root.closest('[hidden]'))void refresh({background:true});},{signal:sessionListener.signal});
 g.addEventListener('resize',fitPreview,{signal:sessionListener.signal});
 document.addEventListener('visibilitychange',syncLayout,{signal:sessionListener.signal});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!root.closest('[hidden]'))void refresh({background:true});},{signal:sessionListener.signal});
 void refresh();
 void loadSharedLayout();
 void loadRefreshSeconds({fetchFn,storage,store}).catch(()=>{});
}
g.ChaoxiStageDashboard=Object.freeze({bind,normalizeLayout,deriveMetrics,deriveWalletMetrics,deriveOrderMetrics,deriveWasteMetrics,taipeiDay,cardTone,getRefreshSeconds,loadRefreshSeconds,saveRefreshSeconds,getDefaultPeriod,saveDefaultPeriod,getTabletGrid,saveTabletGrid,refreshOptions:REFRESH_OPTIONS,periodOptions:PERIOD_OPTIONS});
})(globalThis);

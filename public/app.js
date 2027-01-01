'use strict';
const menu=window.RESTAURANT_MENU;
const stageMerchantUI=window.COFFEE_STAGE === true;
window.isDirectMenuImage=name=>window.COFFEE_CLOUD_PHOTO?.(name)||/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(name)||
 /^photos\/(?:skewer-wide-herb-r5\/)?[A-Za-z0-9_-]+\.(?:webp|png|jpg|jpeg)$/.test(name);
window.menuArt=name=>{
 if(name==='icons/menu-placeholder.svg')return name;
 if(name==='../icons/skewer-placeholder.svg'||name==='icons/skewer-placeholder.svg')return 'icons/skewer-placeholder.svg';
 if(window.isDirectMenuImage(name))return name;
 const path=name.replace(/^\.?\/?art\//,'');
 return window.EMBED_ART?.[path]||('./art/'+path);
};
const coffeeRelease='1.1.329';
const drinkToppings=window.CoffeeDrinkToppings;
const defaults={name:'嘉恩咖啡',layout:'cards',view:'auto',modules:['hero','modes','menu'],showHero:true,showModes:true};
const storageKey=window.RESTAURANT_STORAGE_KEY;
let state={tpl:structuredClone(defaults),mode:'pickup',cart:[],orders:[],priceOverrides:{}};
const customerPreview=window.COFFEE_ULS_PREVIEW_STATE;
// Presentation only: do not persist the expanded panel or change the saved fulfillment choice.
let fulfillmentExpanded=false;
let persistent=true;
if(customerPreview)state={...state,...customerPreview,tpl:{...defaults,...customerPreview.tpl},priceOverrides:customerPreview.priceOverrides||{}};
else try{const old=JSON.parse(localStorage.getItem(storageKey)||(!window.RESTAURANT_PREVIEW&&(localStorage.getItem('chaoxi.restaurant.simulator.v1.1')||localStorage.getItem('chaoxi.restaurant.simulator.v1'))));if(old && Array.isArray(old.cart)&&Array.isArray(old.orders)){state={...state,...old,tpl:{...defaults,...old.tpl}};state.cart=state.cart.filter(c=>Number.isInteger(c.qty)&&c.qty>0)}}catch{persistent=false}
const merchantCloudRelease=window.COFFEE_MERCHANT_RELEASE;
const customerRelease=window.COFFEE_CUSTOMER_RELEASE||merchantCloudRelease;
let localEditorial;
if(customerRelease){
 const {carousel,...editorial}=customerRelease;
 editorial.drinkToppingVisibility=customerRelease.drinkToppingVisibility;
 const fields=Object.keys(editorial);
 localEditorial=merchantCloudRelease?null:Object.fromEntries(fields.map(key=>[key,state[key]]));
 state={...state,...editorial,tpl:{...defaults,...editorial.tpl},
  merchantAdmin:{...state.merchantAdmin,...editorial.merchantAdmin}};
}
// A private local draft is never injected into a customer page. Only restore a
// pending editor snapshot into a server-authorized merchant entry at its base revision.
if(!customerPreview&&merchantCloudRelease&&window.COFFEE_MERCHANT_CLOUD_DRAFT&&location.hash.startsWith('#merchant/')){
 try{
  const pending=JSON.parse(localStorage.getItem('jiaen-coffee.merchant-pending-draft.v1')||'null');
  const revision=window.COFFEE_MERCHANT_CLOUD_DRAFT.revision;
  if(pending?.data&&typeof pending.baseline==='string'&&pending.revision===revision){
   const {carousel,...draft}=pending.data;
   state={...state,...draft,tpl:{...defaults,...draft.tpl},merchantAdmin:{...state.merchantAdmin,...draft.merchantAdmin}};
   window.COFFEE_MERCHANT_RELEASE={...merchantCloudRelease,...pending.data};
   window.COFFEE_RESTORED_PENDING_DRAFT=pending;
  }else if(pending?.data)window.COFFEE_PENDING_DRAFT_CONFLICT=true;
 }catch{}
}
// The fixed Stage's customer entry controls what modes are available in this tab.
// The fixed Stage sets RESTAURANT_PREVIEW for payment simulation; paths and origin alone scope this entry.
const orderEntryEnabled=stageMerchantUI&&(['/','/index.html'].includes(location.pathname)||
 window.COFFEE_LINE_TEST===true&&location.pathname==='/line/menu');
const locationQuery=new URLSearchParams(location.search);
const navigationType=performance.getEntriesByType('navigation')[0]?.type;
const newNavigation=navigationType==='navigate'||navigationType==='reload';
const installedPwa=navigator.standalone===true||
 matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches;
const appHomeLaunch=orderEntryEnabled&&!location.hash&&!['table','view','activity'].some(key=>locationQuery.has(key))&&
 (locationQuery.get('launch')==='home'||newNavigation&&(installedPwa||!location.search||locationQuery.has('rewards-demo')));
window.COFFEE_APP_LAUNCH=appHomeLaunch;
let mapStorefront=orderEntryEnabled&&locationQuery.get('view')==='storefront';
if(mapStorefront)document.addEventListener('DOMContentLoaded',()=>{document.body.classList.add('coffee-storefront-from-map');updateStorefrontBack();},{once:true});
const tableLinkCode=orderEntryEnabled?(locationQuery.get('table')||'').trim().toUpperCase():'';
const tableLinkPattern=/^[A-Z0-9][A-Z0-9-]{0,9}$/;
const isRetiredTable=table=>/^[ABC][0-9]{1,2}$/.test(table);
const retiredTableLink=isRetiredTable(tableLinkCode);
let tableLink=tableLinkPattern.test(tableLinkCode)&&!retiredTableLink?tableLinkCode:'';
if(retiredTableLink){
 const url=new URL(location.href);
 url.searchParams.delete('table');
 history.replaceState(history.state,'',url);
}
const openDineInTables=Array.from({length:9},(_,i)=>String(i+1).padStart(2,'0'));
// Existing receipts can still display the original room name.
const retiredRoomNames=new Map([
 ['A01','松風'],['A02','松雲'],['A03','松山'],
 ['B01','竹影'],['B02','竹韻'],['B03','竹月'],
 ['C01','梅亭'],['C02','梅香'],['C03','梅雪'],
]);
function formatDineInTable(table){
 const name=retiredRoomNames.get(table);
 return name?table+' '+name:table;
}
const isRememberedTable=table=>table==='10'||openDineInTables.includes(table);
let orderEntry='';
let needsNewDineInTable=retiredTableLink;
let choosingTable=retiredTableLink;
let selectedTable=tableLink;
const dineInVisitKey='chaoxi.stage.dinein-visit';
let dineInVisit=null;
function rememberDineInVisit(table,startedAt=Date.now()){
 if(!dineInVisit)dineInVisit={startedAt,tables:[]};
 if(!dineInVisit.tables.includes(table))dineInVisit.tables.push(table);
 try{sessionStorage.setItem(dineInVisitKey,JSON.stringify(dineInVisit));}catch{}
}
if(orderEntryEnabled){
 if(appHomeLaunch){
  // Reset only the current visit when the app opens its home screen.
  try{
   for(const key of [dineInVisitKey,'chaoxi.stage.order-entry','chaoxi.stage.dinein-table',
    'chaoxi.stage.dinein-qr-table','chaoxi.stage.dinein-qr-override'])sessionStorage.removeItem(key);
  }catch{}
  state.mode='pickup';
  if(locationQuery.has('launch')){
   const url=new URL(location.href);
   url.searchParams.delete('launch');
   history.replaceState(history.state,'',url);
  }
 }
 try{
  const saved=sessionStorage.getItem('chaoxi.stage.order-entry');
  const remembered=sessionStorage.getItem('chaoxi.stage.dinein-table');
  const visit=JSON.parse(sessionStorage.getItem(dineInVisitKey)||'null');
  if(Number.isFinite(visit?.startedAt)&&Array.isArray(visit.tables))dineInVisit=visit;
  const qrTable=sessionStorage.getItem('chaoxi.stage.dinein-qr-table')||'';
  if(retiredTableLink||isRetiredTable(qrTable)){
   sessionStorage.removeItem('chaoxi.stage.dinein-qr-table');
   sessionStorage.removeItem('chaoxi.stage.dinein-qr-override');
  }
  if(!retiredTableLink&&!tableLink&&tableLinkPattern.test(qrTable)&&!isRetiredTable(qrTable))tableLink=qrTable;
  if(tableLink){
   const changedTable=sessionStorage.getItem('chaoxi.stage.dinein-qr-override');
   if(qrTable!==tableLink){
    dineInVisit=null;
    sessionStorage.removeItem('chaoxi.stage.dinein-qr-override');
   }
   selectedTable=qrTable===tableLink&&isRememberedTable(changedTable)?changedTable:tableLink;
  }
  if(!retiredTableLink){
   if(!selectedTable&&isRememberedTable(remembered))selectedTable=remembered;
   if(saved==='remote'||(saved==='shop'&&selectedTable)||
    (saved==='delivery'&&state.merchantAdmin?.shop?.deliveryEnabled===true))orderEntry=saved;
   if(!orderEntry&&!selectedTable&&(isRetiredTable(remembered)||isRetiredTable(qrTable))){
    needsNewDineInTable=true;
    choosingTable=true;
   }
  }
  if(tableLink){
   rememberDineInVisit(selectedTable,qrTable===tableLink?0:Date.now());
   sessionStorage.setItem('chaoxi.stage.dinein-qr-table',tableLink);
  }
 }catch{}
 if(mapStorefront){
  orderEntry='';
  tableLink='';
  selectedTable='';
  dineInVisit=null;
  needsNewDineInTable=false;
  choosingTable=false;
  const url=new URL(location.href);
  url.searchParams.delete('view');
  history.replaceState(history.state,'',url);
 }
 if(tableLink)orderEntry='shop';
 if(isRetiredTable(state.checkoutDraft?.table))state.checkoutDraft={...state.checkoutDraft,table:''};
 if(orderEntry==='shop')state.checkoutDraft={...state.checkoutDraft,table:selectedTable};
 if(orderEntry==='shop'){
  state.mode='dinein';
  if(selectedTable&&!dineInVisit)rememberDineInVisit(selectedTable,0);
 }
 if(orderEntry==='delivery')state.mode='delivery';
 if(orderEntry==='remote'||(!orderEntry&&state.mode==='delivery'))state.mode='pickup';
}
let directMenuView=orderEntryEnabled&&!tableLink&&locationQuery.get('view')==='menu';
const pickupBranchStorageKey='chaoxi.stage.pickup-branch';
let pickupBranches=[],pickupLocation=null,pickupLocationRequested=false;
let selectedPickupBranchId='';
try{selectedPickupBranchId=sessionStorage.getItem(pickupBranchStorageKey)||'';}catch{}
let pickupBranchManual=Boolean(selectedPickupBranchId);
function pickupHomeBranch(){
 const info=state.builder?.content?.store_info||{};
 return {id:'jiaen-coffee',name:info.name?.trim()||state.tpl?.name?.trim()||defaults.name,
  address:info.address?.trim()||'台南市永康區竹林街28巷12號'};
}
function availablePickupBranches(){return pickupBranches.length?pickupBranches:[pickupHomeBranch()];}
function activePickupBranch(){const branches=availablePickupBranches();return branches.find(branch=>branch.id===selectedPickupBranchId)||branches[0];}
function pickupDistance(branch,position=pickupLocation){
 if(!position||!Number.isFinite(branch.latitude)||!Number.isFinite(branch.longitude))return null;
 const radians=value=>value*Math.PI/180;
 const latitude=radians(branch.latitude-position.latitude),longitude=radians(branch.longitude-position.longitude);
 const arc=Math.sin(latitude/2)**2+Math.cos(radians(position.latitude))*Math.cos(radians(branch.latitude))*Math.sin(longitude/2)**2;
 return 6371*2*Math.atan2(Math.sqrt(arc),Math.sqrt(1-arc));
}
function choosePickupBranch(branch,{manual=false}={}){
 if(!branch)return;
 selectedPickupBranchId=branch.id;
 if(manual){pickupBranchManual=true;try{sessionStorage.setItem(pickupBranchStorageKey,branch.id);}catch{}}
 state.checkoutDraft.pickup={...state.checkoutDraft.pickup,branchId:branch.id,branchName:branch.name,branchAddress:branch.address};
 save();
 if(orderEntry==='remote')renderHeader();
}
function requestNearestPickupBranch(){
 if(pickupLocationRequested||pickupBranchManual||pickupBranches.length<2||!orderEntryEnabled||customerPreview)return;
 if(!pickupBranches.some(branch=>Number.isFinite(branch.latitude)&&Number.isFinite(branch.longitude)))return;
 if(!navigator.geolocation)return;
 pickupLocationRequested=true;
 navigator.geolocation.getCurrentPosition(position=>{
  pickupLocation={latitude:position.coords.latitude,longitude:position.coords.longitude};
  if(pickupBranchManual)return;
  const nearest=pickupBranches.map(branch=>({branch,distance:pickupDistance(branch)}))
   .filter(item=>item.distance!==null).sort((a,b)=>a.distance-b.distance)[0]?.branch;
  if(nearest)choosePickupBranch(nearest);
 },()=>{}, {enableHighAccuracy:false,timeout:8000,maximumAge:300000});
}
async function loadPickupBranches(){
 if(!orderEntryEnabled)return;
 try{
  const response=await fetch('/store-directory.json');
  if(!response.ok)return;
  const directory=await response.json();
  if(!Array.isArray(directory.branches))return;
  pickupBranches=directory.branches.filter(branch=>branch&&typeof branch.id==='string'&&typeof branch.name==='string'&&typeof branch.address==='string')
   .map(branch=>({id:branch.id.slice(0,80),name:branch.name.trim().slice(0,80),address:branch.address.trim().slice(0,200),
    latitude:Number.isFinite(branch.latitude)&&Math.abs(branch.latitude)<=90?branch.latitude:null,
    longitude:Number.isFinite(branch.longitude)&&Math.abs(branch.longitude)<=180?branch.longitude:null}))
   .filter(branch=>branch.id&&branch.name&&branch.address).slice(0,100);
  if(!pickupBranches.length)return;
  if(!pickupBranches.some(branch=>branch.id===selectedPickupBranchId)){
   selectedPickupBranchId=pickupBranches[0].id;
   pickupBranchManual=false;
   try{sessionStorage.removeItem(pickupBranchStorageKey);}catch{}
  }
  if(orderEntry==='remote')choosePickupBranch(activePickupBranch());
  if(orderEntry==='remote')requestNearestPickupBranch();
 }catch{}
}
function showPickupBranches(){
 const selected=activePickupBranch();
 openSheet('<div class="sheet-head"><h2>選擇自取門市</h2></div><div class="coffee-pickup-branch-list" role="group" aria-label="分店清單">'+
  availablePickupBranches().map(branch=>{
   const distance=pickupDistance(branch);
   return '<button type="button" data-pickup-branch-id="'+esc(branch.id)+'" aria-pressed="'+(branch.id===selected.id)+'">'+
    '<strong>'+esc(branch.name)+'</strong><span>'+esc(branch.address)+'</span>'+
    (distance===null?'':'<small>距離約 '+distance.toFixed(1)+' 公里</small>')+'</button>';
  }).join('')+'</div>');
 for(const button of document.querySelectorAll('[data-pickup-branch-id]'))button.addEventListener('click',()=>{
  choosePickupBranch(availablePickupBranches().find(branch=>branch.id===button.dataset.pickupBranchId),{manual:true});
  closeSheet();
 });
}
const $=s=>document.querySelector(s),esc=s=>String(s??'').replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k])),money=n=>'NT$'+Number(n||0).toLocaleString('en-US'),piece=(i,n,w=1.65)=>'<svg viewBox="0 0 24 24" aria-hidden="true" width="'+n+'" height="'+n+'" fill="none" stroke="currentColor" stroke-width="'+w+'" stroke-linecap="round" stroke-linejoin="round">'+i+'</svg>';
const paths={
 map:'<path d="M20 10c0 5-8 10-8 10S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>',
 gift:'<path d="M4 9h16v11H4zM3 6h18v3H3zm9 0v14M12 6H9a2 2 0 1 1 2-2l1 2Zm0 0h3a2 2 0 1 0-2-2l-1 2Z"/>',
 user:'<path d="M6 20v-2a6 6 0 1 1 12 0v2M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z"/>',
 bowl:'<path d="M4 8h12v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM16 9h2a2.5 2.5 0 1 1 0 5h-2M3 21h16M9 5c-1-1-1-2 0-3m4 3c-1-1-1-2 0-3"/>',
 menu:'<path d="M6 3h13v17H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm-2 14a2 2 0 0 1 2-2h13M8 7h7m-7 4h5"/>',
 receipt:'<path d="M5 4h14v17l-3-2-4 2-4-2-3 2V4Zm3 4h8m-8 4h8m-8 4h5"/>',
 banknote:'<rect x="2" y="5" width="20" height="14" rx="2"/><circle cx="12" cy="12" r="3"/><path d="M6 10v4m12-4v4"/>',
 trash:'<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 10v7m4-7v7"/>',
 search:'<circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 5 5"/>',
 back:'<path d="m10 5-7 7 7 7M3 12h17"/>',
 procurementCart:'<path d="M2 3h3l2.5 12h11L22 7H6"/><circle cx="9" cy="20" r="1"/><circle cx="18" cy="20" r="1"/>',
 procurementStock:'<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Zm0 9 8-4.5M12 12 4 7.5M12 12v9m4-15.8-8 4.5"/>',
 bag:'<path d="M5 8h14l1 12H4L5 8Zm4 1V6a3 3 0 0 1 6 0v3"/>',
 pot:'<path d="M4 13h16v6H4zM3 13h18M8 10a4 4 0 0 1 8 0m-4-4V4"/>',
 store:'<path d="M4 9l2-5h12l2 5v11H4V9Zm0 1h16m-10 10v-7h4v7"/>',
 truck:'<path d="M3 5h11v11H3zM14 9h4l3 4v3h-7"/><circle cx="7" cy="18" r="2"/><circle cx="18" cy="18" r="2"/>',
 message:'<path d="M20 11a8 8 0 0 1-8 8H5l1.4-3.1A8 8 0 1 1 20 11Z"/><path d="M9 11h6"/>',
 settings:'<path d="M3 7h5m5 0h8M3 17h10m5 0h3"/><circle cx="10.5" cy="7" r="2.5"/><circle cx="15.5" cy="17" r="2.5"/>',
 bell:'<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12a2 2 0 0 0 4 0"/>',download:'<path d="M12 3v12m-4-4 4 4 4-4M5 16v4h14v-4"/>',
 plus:'<path d="M5 12h14M12 5v14"/>',minus:'<path d="M5 12h14"/>',x:'<path d="m6 6 12 12m0-12L6 18"/>',check:'<path d="m4 12 5 5L20 6"/>',clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v6l4 2"/>',arrow:'<path d="M3 12h16m-6-6 6 6-6 6"/>',chevron:'<path d="m9 5 7 7-7 7"/>',list:'<path d="M8 6h12M8 12h12M8 18h12M4 6h.1M4 12h.1M4 18h.1"/>',info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9h.1"/>',phone:'<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>',tablet:'<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M17 11v2"/>',desktop:'<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M12 17v4M8 21h8"/>',eraser:'<path d="m5 15 8-9 6 6-7 8H9z"/>',grid:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',download:'<path d="M12 3v13m-5-5 5 5 5-5M4 17v4h16v-4"/>'
};
const icons=(name,size=20)=>piece(paths[name]||paths.menu,size);const MENU_PREVIEW_LIMIT=35;let category='全部',subcategory='全部',searchQuery='',menuExpanded=false,selected=null,toastTimer;
state.priceOverrides=state.priceOverrides&&typeof state.priceOverrides==='object'?state.priceOverrides:{};
window.getDishPrice=(p,o=p?.options[0])=>{if(!p||!o)return null;if(p.skewer)return window.RestoSkewers.price(p,o,menu);if(Object.hasOwn(o,'localPrice'))return Number.isSafeInteger(o.localPrice)&&o.localPrice>0?o.localPrice:null;const value=state.priceOverrides[p.id+'|'+o.name];if(Number.isSafeInteger(value)&&value>0)return value;return Number.isSafeInteger(p.price)&&p.price>0?p.price+(o.extra||0):(window.RESTAURANT_REFERENCE_PRICES?.[p.id+'|'+o.name]??null)};
window.RestoMealEditor?.applySaved(state,menu);
state.cart=state.cart.filter(c=>{
 const p=menu.find(x=>x.id===c.id);
 if(!p)return false;
 if(p.bundlePeople&&optionName(c)==='內容待定')c.option=p.bundlePeople+' 人份';
 return window.getDishPrice(p,p.options.find(o=>o.name===optionName(c)))!==null;
});
function save(){if(customerPreview)return true;try{localStorage.setItem(storageKey,JSON.stringify(localEditorial?{...state,...localEditorial}:state));window.CoffeePersistMerchantDraft?.();return true;}catch{persistent=false;return false;}}
function deliveryRecipient(value){
 if(!value||typeof value.name!=='string'||typeof value.phone!=='string'||typeof value.address!=='string')return null;
 const name=value.name.trim(),phone=value.phone.trim(),address=value.address.trim();
 return name&&name.length<=50&&/^(?:[0-9]{7,12}|[0-9]{4}-[0-9]{3}-[0-9]{3})$/.test(phone)&&address&&address.length<=100?{name,phone,address}:null;
}
function rememberDeliveryRecipient(value){const recipient=deliveryRecipient(value);if(!recipient)return false;state.lastDeliveryRecipient=recipient;return save();}
async function preferredDeliveryRecipient(){
 const account=await window.CoffeeAccounts?.getMember?.().catch(()=>null);
 return deliveryRecipient(account)||deliveryRecipient(state.lastDeliveryRecipient)||deliveryRecipient(state.checkoutDraft);
}
window.rememberCoffeeDeliveryRecipient=rememberDeliveryRecipient;
window.clearCheckoutRecipientDraft=()=>{state.checkoutDraft??={};for(const key of ['name','phone','address'])delete state.checkoutDraft[key];delete state.lastDeliveryRecipient;save();};
function toast(msg){
 const e=$('#toast');
 e.textContent=msg;
 const added=msg.startsWith('已加入 ');
 e.toggleAttribute('data-add-toast',added);
 if(added){
  const position=window.CoffeeCoverLayout.addToastSettings(builder.getCoverLayout()?.addToast);
  e.style.setProperty('--add-toast-x',position.x+'%');
  e.style.setProperty('--add-toast-y',position.y+'%');
  e.style.setProperty('--add-toast-width',position.width?position.width+'px':'auto');
  e.style.setProperty('--add-toast-height',position.height?position.height+'px':'auto');
  e.style.setProperty('--add-toast-font-size',position.fontSize+'px');
  e.style.setProperty('--add-toast-radius',position.radius+'px');
  e.style.setProperty('--add-toast-background',position.backgroundColor);
  e.style.setProperty('--add-toast-text-color',position.textColor);
 }
 e.classList.add('visible');
 clearTimeout(toastTimer);
 toastTimer=setTimeout(()=>e.classList.remove('visible'),1800);
}
function positionPageTop(target){requestAnimationFrame(()=>requestAnimationFrame(()=>{const el=typeof target==='string'?(document.querySelector(target)||(target==='#menu-anchor'?(document.querySelector('.menu-layout')||document.querySelector('#board')):null)):target;if(!el)return;const dialog=el.closest?.('dialog');if(dialog){dialog.scrollTop=0;const shell=dialog.querySelector('.dialog-shell');if(shell)shell.scrollTop=0;}else{const header=document.querySelector('#top');const offset=header?.getBoundingClientRect?.().height||0;const top=(el.getBoundingClientRect?.().top||0)+(window.scrollY||0)-offset-8;window.scrollTo({top:Math.max(0,top),behavior:'instant'});}}));}
function restoreMemberVoice(){
 const panel=$('#member-voice-slot > #voice-a-test');
 if(panel)document.body.append(panel);
}
let ulsEditor;
function isSheetOpen(){return !!ulsEditor||$('#dialog').open;}
function closeUlsEditor({restoreFocus=true}={}){
 if(!ulsEditor)return;
 const {dock,trigger}=ulsEditor;
 ulsEditor=null;
 const sheet=$('#sheet');
 sheet.replaceChildren();
 $('#dialog .dialog-shell').append(sheet);
 dock.remove();
 trigger.setAttribute('aria-expanded','false');
 if(restoreFocus&&trigger.isConnected)trigger.focus({preventScroll:true});
 $('#dialog').dispatchEvent(new Event('uls-editor-close'));
}
function openUlsEditor(trigger,open){
 const same=ulsEditor?.trigger===trigger;
 closeUlsEditor({restoreFocus:false});
 if(same||!trigger.isConnected)return;
 const dock=document.createElement('section');
 dock.className='ul-docked-editor';
 dock.setAttribute('aria-label',trigger.textContent.trim());
 dock.innerHTML='<button type="button" class="btn secondary">收合編輯</button>';
 dock.firstElementChild.onclick=()=>closeUlsEditor();
 // Keep one shared sheet so existing editor forms and controls use the same IDs.
 trigger.after(dock);
 dock.append($('#sheet'));
 trigger.setAttribute('aria-expanded','true');
 ulsEditor={dock,trigger};
 try{open();}catch(error){closeUlsEditor();throw error;}
 if(ulsEditor){
  if(!$('#sheet').hasChildNodes())closeUlsEditor();
  else {
   const pane=dock.closest('[data-ul-pane]');
   if(pane&&matchMedia('(max-width: 767px)').matches){
    pane.closest('.ul-studio').querySelector('[data-ul-pane-jump="'+pane.dataset.ulPane+'"]')?.click();
   }
   if(pane)pane.scrollTop+=dock.getBoundingClientRect().top-pane.getBoundingClientRect().top-12;
   dock.firstElementChild.focus({preventScroll:true});
  }
 }
}
window.isUlsSheetOpen=isSheetOpen;
function openSheet(html,wide=false,{preserveScroll=false,inlineCheckout=false}={}){
 if(ulsEditor){$('#sheet').innerHTML=html;return;}
 restoreMemberVoice();const d=$('#dialog'),wasInline=d.classList.contains('coffee-inline-checkout');
 if(wasInline!==inlineCheckout&&d.open)d.close();
 if(inlineCheckout){
  const frame=$('#device .frame');
  if(d.parentNode!==frame)frame.insertBefore(d,$('#mobile-nav'));
  document.body.classList.add('coffee-inline-checkout-active');
  d.classList.add('coffee-inline-checkout');
 }else if(wasInline){
  document.body.classList.remove('coffee-inline-checkout-active');
  d.classList.remove('coffee-inline-checkout');
  document.body.append(d);
 }
 d.querySelector('[data-sheet-nav]')?.remove();d.classList.remove('coffee-has-sheet-nav','coffee-activity-coupon-dialog','kitchen-panel','orders-panel','pickup-mode-dialog','ord-cart-preview-dialog','coffee-recipient-dialog','coffee-address-picker-dialog');d.classList.toggle('coffee-my-subpage',!!document.getElementById('coffee-account-page'));$('#sheet').innerHTML=html;d.classList.toggle('wide',!!wide);
 if(!d.open){if(inlineCheckout)d.show();else d.showModal();}
 if(!preserveScroll){d.scrollTop=0;if(inlineCheckout)window.scrollTo({top:0,behavior:'instant'});else positionPageTop('#sheet')}
}
function closeSheet(){if(ulsEditor){closeUlsEditor();return;}restoreMemberVoice();const d=$('#dialog');if(d.open)d.close();if(d.classList.contains('coffee-inline-checkout')){d.classList.remove('coffee-inline-checkout');document.body.classList.remove('coffee-inline-checkout-active');document.body.append(d)}}
$('#dialog').addEventListener('close',()=>{if(!$('#dialog').open){restoreMemberVoice();window.CoffeeLive?.updateMini();}});
$('#close-dialog').addEventListener('click',closeSheet);$('#dialog').addEventListener('click',e=>{const d=e.currentTarget;if(e.target===d){const b=d.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)closeSheet()}});
const navItems=[['map','地圖','ChaoqiMap.open()'],['menu','菜單','goMenu()'],['gift','活動','showStoreActivities()'],['receipt','訂單','orders.showOrders()'],['user','我的','showMemberAccount()']];
let activeBottomNav='menu';
function setActiveBottomNav(key){
 if(!navItems.some(([id])=>id===key))return;
 if(activeBottomNav!==key)document.documentElement.style.setProperty('--coffee-nav-from',String(navItems.findIndex(([id])=>id===activeBottomNav)));
 activeBottomNav=key;
 document.querySelectorAll('#mobile-nav .mobilebar > button').forEach(button=>{
  const selected=button.dataset.ulLayer===key;
  button.classList.toggle('current',selected);
  if(selected)button.setAttribute('aria-current','page');
  else button.removeAttribute('aria-current');
 });
}
window.setActiveBottomNav=setActiveBottomNav;
let ordersNavSwitch=0;
$('#mobile-nav').addEventListener('click',event=>{
 const key=event.target.closest('.mobilebar > button')?.dataset.ulLayer;
 if(!key)return;
 window.orders?.closeDeliveryProgress?.();
 const ordersPage=document.getElementById('coffee-orders-page');
 if(ordersPage&&key!=='receipt'){
  event.preventDefault();event.stopPropagation();
  setActiveBottomNav(key);
  const switchId=++ordersNavSwitch;
  const delay=matchMedia('(prefers-reduced-motion:reduce)').matches?0:560;
  setTimeout(()=>{
   if(switchId===ordersNavSwitch&&ordersPage.isConnected)window.switchCoffeeLiveTab(key);
  },delay);
  return;
 }
 setActiveBottomNav(key);
},true);
window.showCoffeeSheetNav=key=>{
 const d=document.getElementById('dialog'); if(!d?.open)return;
 d.querySelector('[data-sheet-nav]')?.remove();
 const bar=document.createElement('nav');bar.dataset.sheetNav='';bar.className='coffee-sheet-nav';bar.setAttribute('aria-label','功能選單');
 bar.innerHTML=nav(navItems.map(([id,label])=>[id,label,'']));
 window.CoffeeCoverLayout.applyNavButtons(bar,builder.getCoverLayout()?.navButtons);
 window.CoffeeCoverLayout.applyNavLabels(bar,builder.getCoverLayout()?.navLabels);
 for(const button of bar.querySelectorAll('button')){button.removeAttribute('onclick');const selected=button.dataset.ulLayer===key;button.classList.toggle('current',selected);if(selected)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');button.onclick=()=>window.switchCoffeeLiveTab(button.dataset.ulLayer);}
 d.append(bar);d.classList.add('coffee-has-sheet-nav');
};
window.showCoffeeOrdersPage=markup=>{
 const previousPage=document.getElementById('coffee-orders-page');
 const fromAccount=!!document.getElementById('coffee-account-page')||previousPage?.dataset.returnToAccount==='true';
 const returnNav=previousPage?.dataset.returnNav||activeBottomNav;
 closeSheet();window.orders?.closeDeliveryProgress?.();document.getElementById('coffee-account-page')?.remove();document.getElementById('coffee-orders-page')?.remove();
 const page=document.createElement('section');page.id='coffee-orders-page';page.setAttribute('aria-label','訂單');page.dataset.returnToAccount=String(fromAccount);page.dataset.returnNav=returnNav;
 page.innerHTML='<header class="coffee-orders-page-head"><h2 class="coffee-account-page-title" tabindex="-1">訂單</h2><button type="button" aria-label="關閉訂單頁面" title="關閉訂單頁面">×</button></header>'+markup;
 document.body.append(page);setActiveBottomNav('receipt');page.scrollTop=0;page.querySelector('.coffee-orders-page-head button').onclick=()=>{page.remove();if(fromAccount)showMemberAccount();else setActiveBottomNav(returnNav);};page.querySelector('.coffee-account-page-title')?.focus({preventScroll:true});
};
window.showCoffeeAccountPage=markup=>{
 closeSheet();document.getElementById('coffee-orders-page')?.remove();
 const page=document.getElementById('coffee-account-page')||document.createElement('section');
 const fromIndex=page.isConnected?4:activeBottomNav==='user'?
  Number(document.documentElement.style.getPropertyValue('--coffee-nav-from')):
  navItems.findIndex(([id])=>id===activeBottomNav);
 page.id='coffee-account-page';page.setAttribute('aria-label','我的');
 page.innerHTML='<div class="coffee-account-content">'+markup+'</div><nav class="coffee-account-nav" aria-label="功能選單">'+nav(navItems.map(([id,label])=>[id,label,'']))+'</nav>';
 window.CoffeeCoverLayout.applyNavButtons(page,builder.getCoverLayout()?.navButtons);
 window.CoffeeCoverLayout.applyNavLabels(page,builder.getCoverLayout()?.navLabels);
 if(!page.isConnected)document.body.append(page);
 const accountNav=page.querySelector('.coffee-account-nav');
 if(fromIndex>=0&&fromIndex!==4&&!matchMedia('(prefers-reduced-motion:reduce)').matches){
  accountNav.style.setProperty('--coffee-nav-index',String(fromIndex));
  getComputedStyle(accountNav,'::before').transform;
  requestAnimationFrame(()=>setTimeout(()=>{
   if(accountNav.isConnected)accountNav.style.removeProperty('--coffee-nav-index');
  },40));
 }
 const selectAccountNav=key=>accountNav.querySelectorAll('button').forEach(button=>{
  const selected=button.dataset.ulLayer===key;
  button.classList.toggle('current',selected);
  if(selected)button.setAttribute('aria-current','page');
  else button.removeAttribute('aria-current');
 });
 let accountNavSwitch=0;
 selectAccountNav('user');
 for(const button of accountNav.querySelectorAll('button')){
  button.removeAttribute('onclick');const key=button.dataset.ulLayer;
  button.onclick=async()=>{
   if(key==='user')return;
   selectAccountNav(key);
   const switchId=++accountNavSwitch;
   if(!matchMedia('(prefers-reduced-motion:reduce)').matches)
    await new Promise(resolve=>setTimeout(resolve,560));
   if(switchId===accountNavSwitch&&page.isConnected)window.switchCoffeeLiveTab(key);
  };
 }
 setActiveBottomNav('user');page.scrollTop=0;
};
window.switchCoffeeCartMode=mode=>{
 if(!['pickup','delivery'].includes(mode)||tableLink)return false;
 const availability=window.merchantAdmin?.canOrder(null,mode);if(!availability?.ok){toast(availability?.error||'目前無法選擇此方式');return false;}
 if(mode==='delivery'){
  const requestId=++deliveryEntryRequest;
  void preferredDeliveryRecipient().then(recipient=>{
   if(requestId!==deliveryEntryRequest)return;
   if(recipient){Object.assign(state.checkoutDraft??={},recipient);rememberDeliveryRecipient(recipient);setOrderEntry('delivery',undefined,true);window.orders?.showCart?.();}
   else showDeliveryAddressPicker(()=>{setOrderEntry('delivery',undefined,true);window.orders?.showCart?.();});
  });
  return false;
 }
 setOrderEntry(mode==='pickup'?'remote':'delivery');return state.mode===mode;
};
window.coffeeLiveNavigation=(target,activate)=>{
 target.innerHTML=nav(navItems.map(([id,label])=>[id,label,'']));
 window.CoffeeCoverLayout.applyNavButtons(target,builder.getCoverLayout()?.navButtons);
 window.CoffeeCoverLayout.applyNavLabels(target,builder.getCoverLayout()?.navLabels);
 for(const button of target.querySelectorAll('button')){
  button.removeAttribute('onclick');
  const key=button.dataset.ulLayer;
  button.classList.toggle('current',key==='gift');
  if(key==='gift')button.setAttribute('aria-current','page');
  else button.removeAttribute('aria-current');
  button.addEventListener('click',()=>activate(key));
 }
};
window.switchCoffeeLiveTab=async key=>{
 document.getElementById('coffee-account-page')?.remove();
 if(key!=='receipt')document.getElementById('coffee-orders-page')?.remove();
 if(key==='gift'&&document.querySelector('#activity-viewer[open]'))return null;
 window.CoffeeActivities?.closeFullscreen();
 document.querySelector('.coffee-activity-viewer[open]')?.close();
 closeSheet();
 document.querySelector('.cq-map-dialog[open]')?.close();
 const actions={map:()=>mapStorefront?returnStorefrontMap():window.ChaoqiMap.open(),menu:goMenu,gift:showStoreActivities,receipt:()=>window.orders.showOrders(),user:showMemberAccount};
 if(navItems.some(([id])=>id===key))setActiveBottomNav(key);
 await actions[key]?.();
 if(key==='gift')return null;
 if(key==='map')return document.querySelector('.cq-map-dialog[open]');
 if(key==='menu')return document.querySelector('#board');
 return document.querySelector('#dialog[open] #sheet');
};
const toolsCtx={state,releaseVersion:coffeeRelease,save,render,openSheet,closeSheet,openUlsEditor,closeUlsEditor,toast,icons,money,esc,defaults,menu,navItems,normalizeInvoiceCarrier,maskInvoiceCarrier};
window.orders=window.RestoOrders.create({...toolsCtx,focusMenu:()=>positionPageTop('#menu-anchor'),getDineInTable:orderEntryEnabled?()=>orderEntry==='shop'?selectedTable:'':undefined,
 getDineInVisit:()=>dineInVisit,chooseCheckoutFulfillment:orderEntryEnabled&&!tableLink?chooseCheckoutFulfillment:undefined,formatDineInTable});window.studio=window.RestoStudio.create(toolsCtx);window.builder=window.RestoBuilder.create(toolsCtx);window.mealEditor=window.RestoMealEditor?.create(toolsCtx);window.categoryEditor=window.RestoCategoryEditor?.create(toolsCtx);window.skewers=window.RestoSkewers?.create({...toolsCtx,mealEditor:window.mealEditor});window.priceEditor=window.RestoMealEditor?.createPriceEditor({...toolsCtx,getSelected:()=>selected,showProduct:()=>window.showProduct()});
window.merchantAdmin=window.ChaoxiMerchantIntegration?.attach(toolsCtx);
function optionName(c){return typeof c.option==='object'?c.option?.name:c.option}
function unit(c){const p=menu.find(p=>p.id===c.id);const price=window.getDishPrice(p,p.options.find(o=>o.name===optionName(c)));return price===null?null:price+toppingUnit(c);}
function toppingUnit(c){return Number.isSafeInteger(c.toppingUnit)&&c.toppingUnit>=0?c.toppingUnit:0;}
const cartTotal=()=>state.cart.reduce((s,c)=>s+c.qty*unit(c),0),cartCount=()=>state.cart.reduce((s,c)=>s+c.qty,0);
function cartChip(){const n=cartCount();return '<button class="iconbtn header-orders cartheader" aria-label="開啟點餐單" onclick="orders.showCart()">'+icons('bag',19)+(n?'<b>'+n+'</b>':'')+'</button>'}
function nav(items){return items.map(([i,k,c])=>'<button type="button" data-ul-layer="'+i+'" class="'+(i===activeBottomNav?'current':'')+'" '+(i===activeBottomNav?'aria-current="page" ':'')+(i==='map'?'data-map-tab aria-label="開啟餐廳地圖" ':'')+'onclick="'+(i==='map'&&mapStorefront?'returnStorefrontMap()':c)+'">'+icons(i,19)+'<span data-ul-nav-label="'+i+'">'+esc(k)+'</span></button>').join('')}
let heroIndex=0,heroTimer=null,heroPaused=false;
const heroIds=['flat-white','basque','negroni','lemon-soda'];
function hero(){return '<section class="hero-carousel" aria-label="主打餐點廣告輪播" aria-roledescription="輪播" tabindex="0"><div class="hero-track">'+heroIds.map((id,i)=>{const p=menu.find(x=>x.id===id);if(!p)return '';return '<article class="hero hero-slide tone-'+i+'" data-slide="'+i+'" aria-hidden="'+(i!==heroIndex)+'" '+(i!==heroIndex?'inert':'')+'><div class="hero-copy"><div class="hero-eyebrow">JIAEN COFFEE</div><h1>'+esc(p.name)+'</h1><p>'+esc(p.desc)+'</p><span class="hero-pill">'+['慢火手作・經典台灣味','香氣上桌・一口好心情','暖心日常・好好吃飯'][i]+'</span></div><img alt="'+esc(p.name)+'主打餐點示意插畫" src="'+menuArt(p.img)+'"></article>'}).join('')+'</div><div class="carousel-controls"><button class="carousel-prev" onclick="slideHero(-1)" aria-label="上一張廣告">‹</button><div class="carousel-dots">'+heroIds.map((_,i)=>'<button onclick="goHero('+i+')" aria-label="第 '+(i+1)+' 張廣告" aria-pressed="'+(heroIndex===i)+'"></button>').join('')+'</div><button class="carousel-next" onclick="slideHero(1)" aria-label="下一張廣告">›</button><button class="carousel-pause" onclick="pauseHero()" aria-label="暫停自動輪播">Ⅱ</button></div></section>'}
function updateHero(){const root=document.querySelector('.hero-carousel');if(!root)return;root.querySelector('.hero-track').style.transform='translateX(-'+heroIndex*100+'%)';root.querySelectorAll('.hero-slide').forEach((n,i)=>{n.setAttribute('aria-hidden',String(i!==heroIndex));n.inert=i!==heroIndex});root.querySelectorAll('.carousel-dots button').forEach((n,i)=>n.setAttribute('aria-pressed',String(i===heroIndex)))}
function goHero(i){heroIndex=(i+heroIds.length)%heroIds.length;updateHero();scheduleHero()}
function slideHero(d){goHero(heroIndex+d)}
function pauseHero(){heroPaused=!heroPaused;const b=document.querySelector('.carousel-pause');if(b){b.textContent=heroPaused?'▶':'Ⅱ';b.setAttribute('aria-label',heroPaused?'播放自動輪播':'暫停自動輪播')}scheduleHero()}
function scheduleHero(){clearTimeout(heroTimer);if(!heroPaused&&!document.hidden&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches&&!builder.isEditing())heroTimer=setTimeout(()=>slideHero(1),7000)}
function setupHero(){updateHero();const root=document.querySelector('.hero-carousel');if(!root){clearTimeout(heroTimer);return}let start=null,swiped=false;root.addEventListener('pointerdown',e=>{swiped=false;start={x:e.clientX,y:e.clientY}});root.addEventListener('pointerup',e=>{if(start){const x=e.clientX-start.x,y=e.clientY-start.y;if(Math.abs(x)>45&&Math.abs(x)>Math.abs(y)*1.3){swiped=true;slideHero(x<0?1:-1)}}start=null});root.addEventListener('click',e=>{if(swiped){e.preventDefault();e.stopPropagation();swiped=false}},true);root.addEventListener('pointercancel',()=>start=null);root.addEventListener('keydown',e=>{if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();slideHero(e.key==='ArrowRight'?1:-1)}});root.addEventListener('mouseenter',()=>clearTimeout(heroTimer));root.addEventListener('mouseleave',scheduleHero);root.addEventListener('focusin',()=>clearTimeout(heroTimer));root.addEventListener('focusout',scheduleHero);const b=root.querySelector('.carousel-pause');b.textContent=heroPaused?'▶':'Ⅱ';b.setAttribute('aria-label',heroPaused?'播放自動輪播':'暫停自動輪播');scheduleHero()}
document.addEventListener('visibilitychange',scheduleHero);
function storeContact(){return '<section class="store-contact" aria-label="嘉恩咖啡店家資訊"><div><span class="store-contact-label">來店資訊</span><h2>嘉恩咖啡</h2></div><address></address><div class="store-contact-links"><a href="tel:063582227" aria-label="致電嘉恩咖啡 "></a><span>營業時間 '+esc(window.merchantAdmin?.getShopSettings().hours||'')+'</span></div></section>'}
function brandLatinMarkup(){return Array.from('Jiaen Coffee',char=>'<span aria-hidden="true">'+(char===' '?'&nbsp;':esc(char))+'</span>').join('')}
if(stageMerchantUI)document.body.classList.add('chaoxi-stage-merchant-ui');
function openStageMerchant(section='overview'){
 if(!stageMerchantUI||customerPreview)return;
 document.getElementById('coffee-account-page')?.remove();
 const page=section==='live'?'live':'overview';
 if(page==='live'){
  closeSheet();
  window.CoffeeActivities?.closeFullscreen();
 }
 if(window.COFFEE_CUSTOMER_RELEASE){history.replaceState(history.state,'','#merchant/'+page);location.reload();return;}
 window.merchantAdmin?.open(page);
}
const accountRoles=Object.freeze({customer:'客戶',mobileAdmin:'手機管理端',desktopAdmin:'電腦平台後台'});
function showAccountLogin(role){
 const label=accountRoles[role];if(!label)return;
 if(role==='customer'&&window.CoffeeAccounts?.available()){void window.CoffeeAccounts.show('member');return;}
 if(role==='customer'&&window.COFFEE_LINE_TEST){
  const signedIn=window.COFFEE_LINE_SIGNED_IN;
  openSheet('<div class="sheet-head"><h2>LINE 會員</h2></div><section class="member-account">'+
   (signedIn?'<p>已使用 LINE 登入。</p><button class="btn secondary" type="button" data-line-signout>登出 LINE 測試站</button><p role="status"></p>':
    '<p>以訪客身分點餐。你可以從 LINE 測試入口登入。</p><a class="btn primary" href="/line/">前往 LINE 測試入口</a>')+
   '<button type="button" class="btn secondary" onclick="showMemberAccount()">返回我的</button></section>');
  const signout=$('[data-line-signout]');
  if(signout)signout.onclick=async()=>{
   signout.disabled=true;
   try{
    const response=await fetch('/api/line-mini/session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'logout'})});
    if(!response.ok)throw Error();
    location.assign('/line/?signed-out=1');
   }catch{signout.disabled=false;signout.nextElementSibling.textContent='暫時無法登出，請再試一次。';}
  };
  return;
 }
 openSheet('<div class="sheet-head"><h2>'+esc(label)+'登入</h2></div><section class="member-account" data-login-role="'+esc(role)+'"><p role="status">登入服務尚未配置，未登入。</p><p>此測試站目前沒有伺服器帳號驗證與角色授權。不能僅靠選擇入口取得管理權限，也不會在此收集密碼。</p><button type="button" class="btn primary" disabled aria-disabled="true">登入尚未開放</button><button type="button" class="btn secondary" onclick="showMemberAccount()">返回我的</button></section>');
}
function accountLoginEntries(){return '<section class="member-login-entries" aria-label="登入入口"><h3>登入入口</h3>'+Object.entries(accountRoles).filter(([role])=>!stageMerchantUI||role==='customer').map(([role,label])=>'<button type="button" class="btn secondary" onclick="showAccountLogin(\''+role+'\')">'+esc(label)+'登入</button>').join('')+'<p>目前登入服務未串接；測試管理端僅處理此瀏覽器的模擬資料。</p></section>';}
function showMemberVoice(){
 const panel=$('#voice-a-test');
 if(!panel)return;
 openSheet('<div class="sheet-head"><h2>語音助理</h2></div><div id="member-voice-slot"></div>');
 $('#member-voice-slot').append(panel);
}
function showMemberContact(){
 const address=$('.store-contact address')?.textContent.trim()||'台南市永康區竹林街28巷12號';
 const hours=window.merchantAdmin?.getShopSettings().hours||'09:00–19:00';
 const directions='https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(address);
 openSheet('<div class="sheet-head"><h2>聯絡店家</h2></div><section class="member-account">'+
  '<h3>嘉恩咖啡</h3><a class="coffee-contact-address" href="'+esc(directions)+'" target="_blank" rel="noopener" aria-label="在地圖開啟地址：'+esc(address)+'"><address>'+esc(address)+'</address>'+icons('map',20)+'</a><p>營業時間 '+esc(hours)+'</p></section>');
}
function normalizeInvoiceCarrier(value){
 const code=String(value??'').trim().toUpperCase();
 return /^\/[A-Z0-9.+-]{7}$/.test(code)?code:'';
}
function maskInvoiceCarrier(value){
 const code=normalizeInvoiceCarrier(value);
 return code?'/••••'+code.slice(-3):'';
}
function memberInvoiceCarrier(){
 return normalizeInvoiceCarrier(state.invoiceCarrier);
}
function syncMemberInvoiceCarrier(value){
 const carrier=normalizeInvoiceCarrier(value);
 if(carrier===memberInvoiceCarrier())return;
 if(carrier)state.invoiceCarrier=carrier;
 else delete state.invoiceCarrier;
 save();
}
function showInvoiceCarrier(returnTo=showMemberAccount){
 const carrier=normalizeInvoiceCarrier(state.invoiceCarrier);
 openSheet('<div class="sheet-head"><h2>電子發票載具</h2></div>'+
  '<form class="ord-form" id="invoice-carrier-form" novalidate>'+
  '<label class="ord-field">手機條碼<input name="carrier" type="text" inputmode="text" autocapitalize="characters" '+
  'spellcheck="false" autocomplete="off" maxlength="8" required aria-describedby="invoice-carrier-help invoice-carrier-status" '+
  'placeholder="/ABC1234" value="'+esc(carrier)+'"></label>'+
  '<p id="invoice-carrier-help" class="small">格式為斜線加 7 碼，可使用英數及 . + -。測試站目前僅記錄載具，尚未開立電子發票。</p>'+
  '<p id="invoice-carrier-status" role="status" aria-live="polite"></p><div class="ord-actions">'+
  '<button type="submit" class="btn primary">儲存手機條碼</button>'+
  (carrier?'<button type="button" class="btn secondary" data-invoice-carrier-remove>移除手機條碼</button>':'')+
  '<button type="button" class="btn secondary" data-invoice-carrier-back>返回</button></div></form>');
 const form=$('#invoice-carrier-form'),input=form.elements.carrier,status=$('#invoice-carrier-status');
 const update=async value=>{
  form.querySelectorAll('button').forEach(button=>{button.disabled=true;});
  try{
   if(stageMerchantUI)await window.CoffeeRewards.saveIdentity({carrier:value});
  }catch(error){
   status.textContent=error.message;
   form.querySelectorAll('button').forEach(button=>{button.disabled=false;});
   return;
  }
  const before=state.invoiceCarrier;
  if(value)state.invoiceCarrier=value;
  else delete state.invoiceCarrier;
  if(!save()){
   state.invoiceCarrier=before;
   status.textContent='無法儲存手機條碼，請檢查瀏覽器儲存設定。';
   return;
  }
  returnTo();
  toast(value?'已儲存電子發票載具':'已移除電子發票載具');
 };
 form.onsubmit=event=>{
  event.preventDefault();
  const value=normalizeInvoiceCarrier(input.value);
  if(!value){
   input.setAttribute('aria-invalid','true');
   status.textContent='請輸入正確的手機條碼格式，例如 /ABC1234。';
   input.focus();
   return;
  }
  update(value);
 };
 input.oninput=()=>{input.removeAttribute('aria-invalid');status.textContent='';};
 form.querySelector('[data-invoice-carrier-remove]')?.addEventListener('click',()=>update(''));
 form.querySelector('[data-invoice-carrier-back]').onclick=returnTo;
}
function showMemberAccount(){
 if(stageMerchantUI){
  window.showCoffeeAccountPage('<div class="coffee-member-home"><div class="coffee-member-home-top"><button type="button" class="coffee-member-home-close" aria-label="關閉會員帳號" title="關閉會員帳號" onclick="document.getElementById(\'coffee-account-page\')?.remove();goMenu()">×</button></div>'+
   '<section class="coffee-member-group"><h3>會員集點</h3><div class="coffee-member-actions">'+
   '<button type="button" class="btn primary" onclick="CoffeeRewards.showMember()">集點卡</button>'+
   '<button type="button" class="btn secondary" onclick="CoffeeCoupons.showWallet()">優惠券</button>'+
   '<button type="button" class="btn secondary" onclick="showAccountLogin(\'customer\')">會員帳號</button></div></section>'+
   '<section class="coffee-member-group"><h3>我的餐點</h3><div class="coffee-member-actions">'+
   '<button type="button" class="btn secondary" onclick="orders.showOrders()">訂單</button>'+
   '<button type="button" class="btn secondary" onclick="orders.showCart()">購物袋</button>'+
   '<button type="button" class="btn secondary" onclick="CoffeeActivities.openFavorites()">收藏</button>'+
   (orderEntryEnabled&&!tableLink?
    '<button type="button" class="btn secondary" onclick="document.getElementById(\'coffee-account-page\')?.remove();setOrderEntry(\'\')">切換點餐</button>':'')+
   '</div></section><section class="coffee-member-group" aria-labelledby="coffee-follows-title"><h3 id="coffee-follows-title">已關注店家</h3>'+
   '<div data-live-follows></div></section><section class="coffee-member-group"><h3>帳號與服務</h3><div class="coffee-member-actions">'+
   (orderEntry==='remote'&&menuHero?
    '<button type="button" class="btn secondary" onclick="showPickupOptions()">自取時間</button>':'')+
   ($('#voice-a-test')?'<button type="button" class="btn secondary" onclick="showMemberVoice()">語音助理</button>':'')+
   (window.canShowPwaInstall?.()?'<button type="button" class="btn secondary" data-pwa-install>安裝 App</button>':'')+
   '<button type="button" class="btn secondary" onclick="showMemberContact()">聯絡店家</button></div></section>'+
   '<details class="coffee-member-management"><summary>店家管理</summary>'+
   '<button type="button" class="btn secondary" onclick="openStageMerchant()">店家端</button>'+
   '<button type="button" class="btn secondary" onclick="openStageMerchant(\'live\')">開始直播</button>'+
   (window.CoffeeAccounts?.available()?'<button type="button" class="btn secondary" onclick="CoffeeAccounts.show(\'store\')">新店家登錄／登入</button>':'')+'</details>'+
   '<footer class="coffee-member-version"><span>版本</span><span>v'+coffeeRelease+'</span></footer></div>');
  window.CoffeeLive?.paintFollows();
  return;
 }
 openSheet('<div class="sheet-head"><div class="eyebrow">MY ACCOUNT · PREVIEW</div><h2>我的</h2><p>會員帳號與本機訂單</p></div><section class="member-account"><div class="member-account-notice" role="status"><strong>會員服務尚未串接</strong><p>目前沒有真實登入或會員帳戶。下方點數與優惠券為固定展示資料，不代表帳戶餘額，無法折抵或領取。</p></div>'+accountLoginEntries()+memberStrip()+'<div class="member-account-state"><span>帳號狀態</span><b>尚未串接</b><span>會員資料同步</span><b>尚未啟用</b></div><h3>這個瀏覽器可以使用</h3><div class="member-account-actions"><button type="button" class="btn secondary" onclick="orders.showOrders()">'+icons('receipt',20)+'查看本機訂單</button><button type="button" class="btn secondary" onclick="orders.showCart()">'+icons('bag',20)+'查看購物袋</button><button type="button" class="btn secondary" onclick="goMenu()">'+icons('menu',20)+'返回菜單</button>'+(window.COFFEE_STAGE === true?'<button type="button" class="btn secondary" onclick="openStageMerchant()">'+icons('settings',20)+'管理端</button>':'')+'</div><p class="small">訂單及購物袋保存在此瀏覽器，未與會員帳戶或其他裝置同步。這裡不會要求密碼，也不會建立帳戶或進行付款。</p></section>');
}
function memberStrip(){if(stageMerchantUI)return '';return '<section class="member-strip" aria-label="會員資訊示意"><img class="service-custom-icon member-custom-icon" src="icons/cafe/member.svg" alt="" aria-hidden="true"><div class="member-name"><strong>嘉恩會員</strong><small>會員資訊示意</small></div><div class="member-stat"><span>累積點數</span><strong>120</strong></div><div class="member-stat"><span>可用點數</span><strong>80</strong></div><div class="member-stat"><span>優惠券</span><strong>2 張</strong></div></section>'}
function fulfillmentPanel(){if(!fulfillmentExpanded)return '';if(stageMerchantUI&&state.mode==='dinein')return '<section class="fulfillment-panel" aria-label="店內點餐設定"><div class="fulfillment-row"><span class="fulfillment-symbol" aria-hidden="true">🍽</span><div><strong>店內用餐</strong><small>'+ (selectedTable?'桌號 '+esc(formatDineInTable(selectedTable)):'請先選擇桌號。') +'</small></div></div></section>';const branch=activePickupBranch();return '<section class="fulfillment-panel fulfillment-pickup" aria-label="自取設定"><div class="fulfillment-row"><span class="fulfillment-symbol" aria-hidden="true">⌂</span><div><strong>取餐門店</strong><small>'+esc(branch.name)+' · '+esc(branch.address)+'</small></div></div><div class="fulfillment-row"><span class="fulfillment-symbol" aria-hidden="true">◷</span><div><strong>立即自取</strong><small>預約自取尚未串接時段與庫存後端，不會假裝已預約。</small></div></div></section>'}
function dineInTableOptions(changing=false){
 const action=changing?"changeDineInTable(this.dataset.dineinTable)":"setOrderEntry('shop',this.dataset.dineinTable)";
 return '<section class="dinein-table-group" aria-labelledby="dinein-table-heading">'+
  '<div class="dinein-table-options">'+openDineInTables.map(table=>
   '<button type="button" data-dinein-table="'+table+'" '+(changing?'aria-pressed="'+(table===selectedTable)+'" ':'')+
   'onclick="'+action+'"><strong>'+table+'</strong></button>').join('')+'</div></section>';
}
function chooseCheckoutFulfillment(){
 const modes=new Set(builder.coverOrderOptions(true).map(([id])=>id));
 const dineIn=modes.has('dinein'),pickup=modes.has('pickup');
 const heading=dineIn?'選擇內用桌號':pickup?'選擇取餐方式':'目前無法選擇用餐方式';
 openSheet('<div class="sheet-head"><h2 id="dinein-table-heading" tabindex="-1">'+heading+'</h2></div>'+
  (dineIn?'<p>選好桌號就能接著選擇付款方式。</p>'+dineInTableOptions():'')+
  '<div class="ord-actions">'+(pickup?'<button type="button" class="btn secondary" data-checkout-pickup>改為到店自取</button>':'')+
  '<button type="button" class="btn secondary" onclick="orders.showCart()">返回購物袋</button></div>');
 const sheet=$('#sheet');
 function proceed(entry,table){
  setOrderEntry(entry,table);
  orders.toPayment();
 }
 for(const button of sheet.querySelectorAll('[data-dinein-table]'))button.onclick=()=>proceed('shop',button.dataset.dineinTable);
 sheet.querySelector('[data-checkout-pickup]')?.addEventListener('click',()=>proceed('remote'));
 sheet.querySelector('h2').focus({preventScroll:true});
}
function toggleDineInTablePicker(){
 if(orderEntry!=='shop')return;
 choosingTable=!choosingTable;
 syncOrderEntry();
 if(choosingTable){
  window.scrollTo({top:0,behavior:'instant'});
  $('#order-entry-title')?.focus({preventScroll:true});
 }else{
  positionPageTop('#menu-anchor');
  $(menuHero?'.category-rail .filters .active':'#top .active-dinein-table')?.focus({preventScroll:true});
 }
}
function changeDineInTable(table){
 if(orderEntry!=='shop'||!choosingTable||!openDineInTables.includes(table))return;
 saveDineInTable(table);
 save();
 choosingTable=false;
 render();
 positionPageTop('#menu-anchor');
 $(menuHero?'.category-rail .filters .active':'#top .active-dinein-table')?.focus({preventScroll:true});
}
function saveDineInTable(table){
 selectedTable=table;
 rememberDineInVisit(table);
 state.checkoutDraft={...state.checkoutDraft,table};
 state.mode='dinein';
 try{
  sessionStorage.setItem('chaoxi.stage.dinein-table',table);
  if(tableLink)sessionStorage.setItem('chaoxi.stage.dinein-qr-override',table);
 }catch{}
}
const pickupIntervalMinutes=10;
const pickupClock=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
function pickupLocalTime(date){
 return pickupClock.format(date).replace(' ','T');
}
function pickupTimeLabel(value){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value))return '選擇時間';
 const [day,time]=value.split('T');
 const now=Date.now();
 const today=pickupLocalTime(new Date(now)).slice(0,10);
 const tomorrow=pickupLocalTime(new Date(now+86400000)).slice(0,10);
 const date=day===today?'今天':day===tomorrow?'明天':day.slice(5).replace('-','/');
 return date+' '+time;
}
function openPickupReservationPicker(kind, value, trigger, onCommit){
 const parent=$('#dialog');
 const picker=document.createElement('dialog');
 picker.className='pickup-reservation-picker';
 picker.setAttribute('aria-labelledby','pickup-picker-title');
 const [selectedDay,selectedTime]=value.split('T');
 const today=pickupLocalTime(new Date()).slice(0,10);
 const [year,month]=selectedDay.split('-').map(Number);
 let currentMonth=new Date(Date.UTC(year,month-1,1));
 const dismiss=()=>picker.close();

 function showTime(day, slideIn=false){
  const now=pickupLocalTime(new Date());
  const target=day+'T'+selectedTime<now?now.slice(11):selectedTime;
  const [hour,minute]=target.split(':').map(Number);
  const lastSlot=24*60-pickupIntervalMinutes;
  const rounded=Math.min(lastSlot,Math.ceil((hour*60+minute)/pickupIntervalMinutes)*pickupIntervalMinutes);
  const noSlots=day===now.slice(0,10)&&now.slice(11)>'23:50';
  const options=(length,step,chosen)=>Array.from({length},(_,i)=>{
   const number=i*step;
   const value=String(number).padStart(2,'0');
   return '<option'+(number===chosen?' selected':'')+'>'+value+'</option>';
  }).join('');
  const field=(label,name,values)=>'<label>'+label+'<span class="pickup-picker-select"><select name="'+name+'">'+
   values+'</select>'+icons('chevron',14)+'</span></label>';
  picker.innerHTML='<h2 id="pickup-picker-title">選擇取餐時間</h2>'+
   '<p class="pickup-picker-date-caption">'+day.replaceAll('-','/')+'（台灣時間）</p>'+
   '<form class="pickup-picker-time-form"><div class="pickup-picker-time-fields">'+
   field('小時','hour',options(24,1,Math.floor(rounded/60)))+
   field('分鐘','minute',options(60/pickupIntervalMinutes,pickupIntervalMinutes,rounded%60))+'</div>'+
   (noSlots?'<p class="pickup-picker-error" role="status">今天已無可選時段，請改選日期。</p>':'')+
   '<p class="pickup-picker-error" role="alert" hidden></p>'+
   '<div class="pickup-picker-actions"><button type="button" class="btn secondary" data-cancel>取消</button>'+
   '<button type="submit" class="btn primary"'+(noSlots?' disabled':'')+'>確定時間</button></div></form>';
  if(slideIn){
   // Replay the same entrance when the open calendar switches to the time panel.
   picker.style.animation='none';
   void picker.offsetWidth;
   picker.style.removeProperty('animation');
  }
  const form=picker.querySelector('form');
  const error=picker.querySelector('[role=alert]');
  form.addEventListener('change',()=>{error.hidden=true;});
  form.addEventListener('submit',event=>{
   event.preventDefault();
   const time=day+'T'+form.elements.hour.value+':'+form.elements.minute.value;
   if(time<pickupLocalTime(new Date())){
    error.hidden=false;
    error.textContent='請選擇現在或之後的時間。';
    return;
   }
   onCommit(time);
   dismiss();
  });
  form.elements.hour.focus();
 }

 function showDate(focusTarget){
  const year=currentMonth.getUTCFullYear();
  const month=currentMonth.getUTCMonth();
  const monthKey=currentMonth.toISOString().slice(0,7);
  const count=new Date(Date.UTC(year,month+1,0)).getUTCDate();
  const days=Array.from({length:count},(_,index)=>{
   const day=monthKey+'-'+String(index+1).padStart(2,'0');
   const offset=index===0?' style="grid-column-start:'+(currentMonth.getUTCDay()+1)+'"':'';
   return '<button type="button" data-day="'+day+'" aria-label="'+day.replaceAll('-','/')+
    '" aria-pressed="'+(day===selectedDay)+'"'+(day<today?' disabled':'')+(day===today?' aria-current="date"':'')+offset+'>'+(index+1)+'</button>';
  }).join('');
  picker.innerHTML='<h2 id="pickup-picker-title" tabindex="-1">選擇取餐日期</h2>'+
   '<div class="pickup-picker-month"><button type="button" data-month="-1" aria-label="上個月"'+
   (monthKey<=today.slice(0,7)?' disabled':'')+'>‹</button><strong aria-live="polite">'+year+' 年 '+(month+1)+' 月</strong>'+
   '<button type="button" data-month="1" aria-label="下個月">›</button></div>'+
   '<div class="pickup-picker-calendar" role="group" aria-label="日期">'+
   Array.from('日一二三四五六',day=>'<span aria-label="星期'+day+'">'+day+'</span>').join('')+days+'</div>'+
   '<div class="pickup-picker-actions"><button type="button" class="btn secondary" data-cancel>取消</button></div>';
  const target=picker.querySelector(focusTarget);
  (target&&!target.disabled?target:picker.querySelector('#pickup-picker-title')).focus();
 }

 picker.addEventListener('click',event=>{
  const button=event.target.closest('button');
  if(!button||button.disabled)return;
  if(button.hasAttribute('data-cancel'))dismiss();
  if(button.dataset.day)showTime(button.dataset.day,true);
  if(button.dataset.month){
   currentMonth.setUTCMonth(currentMonth.getUTCMonth()+Number(button.dataset.month));
   showDate('[data-month="'+button.dataset.month+'"]');
  }
 });
 parent.addEventListener('close',dismiss,{once:true});
 picker.addEventListener('close',()=>{
  parent.removeEventListener('close',dismiss);
  picker.remove();
  if(parent.open)trigger.focus({preventScroll:true});
 },{once:true});
 document.body.append(picker);
 picker.showModal();
 if(kind==='date')showDate('[aria-pressed="true"]');
 else showTime(selectedDay);
}

function showPickupOptions(){
 const interval=pickupIntervalMinutes*60*1000;
 const now=Date.now();
 const minimum=pickupLocalTime(new Date(now));
 const next=pickupLocalTime(new Date((Math.floor(now/interval)+1)*interval));
 const saved=state.checkoutDraft.pickup;
 const savedTime=saved?.mode==='scheduled'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(saved.at)&&saved.at>=minimum?saved.at:'';
 let value=savedTime||next;
 openSheet('<form class="pickup-mode-form" aria-label="選擇自取方式">'+
  '<label class="pickup-mode-row"><input type="radio" name="pickupMode" value="immediate"'+(!savedTime?' checked':'')+'><span>下單後立即取餐</span></label>'+
  '<label class="pickup-mode-row"><input type="radio" name="pickupMode" value="scheduled"'+(savedTime?' checked':'')+'><span>預約取餐時間</span></label>'+
  '<fieldset class="pickup-reservation-fields" aria-label="預約取餐日期與時間">'+
  '<button type="button" data-pickup-picker="date" aria-haspopup="dialog"><span>日期</span><strong></strong>'+icons('chevron',14)+'</button>'+
  '<button type="button" data-pickup-picker="time" aria-haspopup="dialog"><span>時間</span><strong></strong>'+icons('chevron',14)+'</button></fieldset>'+
  '<p class="pickup-picker-error" role="alert" hidden></p>'+
  '<button type="submit" class="pickup-mode-enter">進入菜單</button>'+
  (orderEntry==='remote'?'<button type="button" class="pickup-mode-change-entry">返回點餐方式</button>':'')+'</form>');
 const dialog=$('#dialog');
 dialog.classList.add('pickup-mode-dialog');
 const form=dialog.querySelector('.pickup-mode-form');
 const dateButton=form.querySelector('[data-pickup-picker="date"]');
 const timeButton=form.querySelector('[data-pickup-picker="time"]');
 const error=form.querySelector('.pickup-picker-error');
 function update(){
  const [day,time]=value.split('T');
  dateButton.querySelector('strong').textContent=day.replaceAll('-','/');
  timeButton.querySelector('strong').textContent=time;
  error.hidden=true;
 }
 for(const button of [dateButton,timeButton]){
  button.addEventListener('click',()=>openPickupReservationPicker(button.dataset.pickupPicker,value,button,selected=>{
   value=selected;
   form.elements.pickupMode.value='scheduled';
   update();
  }));
 }
 form.querySelector('.pickup-mode-change-entry')?.addEventListener('click',()=>{
  closeSheet();
  setOrderEntry('');
 });
 form.addEventListener('change',()=>{error.hidden=true;});
 form.addEventListener('submit',event=>{
  event.preventDefault();
  const mode=form.elements.pickupMode.value;
  if(mode==='scheduled'&&value<pickupLocalTime(new Date())){
   error.hidden=false;
   error.textContent='原本的預約取餐時間已過，請重新選擇。';
   dateButton.focus();
   return;
  }
  state.checkoutDraft.pickup={...state.checkoutDraft.pickup,...(mode==='scheduled'?{mode,at:value}:{mode:'immediate',at:undefined})};
  closeSheet();
  if(orderEntry==='remote'){save();render();window.scrollTo({top:0,behavior:'instant'});(menuHero||$('#top .pickup-header'))?.focus({preventScroll:true});}
  else setOrderEntry('remote');
 });
 update();
 form.querySelector('input:checked')?.focus({preventScroll:true});
}
function syncOrderEntry(){
 if(!orderEntryEnabled)return;
 const entry=$('#order-entry');
 if(!entry)return;
 const changing=orderEntry==='shop'&&choosingTable;
 entry.hidden=(!!orderEntry||directMenuView)&&!choosingTable;
 document.body.classList.toggle('coffee-menu-direct',directMenuView);
 document.body.classList.toggle('order-entry-awaiting',!entry.hidden);
 document.body.classList.toggle('coffee-cover-view',!entry.hidden&&!choosingTable);
 $('#top .active-dinein-table')?.setAttribute('aria-expanded',String(changing));
 if(entry.hidden){entry.innerHTML='';return;}
 window.CoffeeCoverLayout.applyCopyPanel(entry,builder.getCoverLayout()?.copyPanel);
 window.CoffeeCoverLayout.applyCopyFrame(entry,builder.getCoverLayout()?.copyFrame);
 entry.style.setProperty('--coffee-glass-transparency',builder.coverGlassValue('glassTransparency')/100);
 entry.style.setProperty('--coffee-glass-width',builder.coverGlassValue('glassWidth')/100);
 entry.style.setProperty('--coffee-glass-height',builder.coverGlassValue('glassHeight')+'px');
 const height=window.CoffeeCoverLayout.navigationHeight(builder.getCoverLayout()?.navButtons,builder.coverGlassValue('navGlassIconSize'),builder.coverGlassValue('navGlassHeight'),builder.getCoverLayout()?.navLabels);
 document.body.style.setProperty('--coffee-nav-panel-height',height+'px');
 const navigation=$('#mobile-nav');
 navigation.style.setProperty('--coffee-glass-transparency',builder.coverGlassValue('navGlassTransparency')/100);
 navigation.style.setProperty('--coffee-glass-width',builder.coverGlassValue('navGlassWidth')/100);
 const options=builder.coverOrderOptions(mapStorefront||undefined);
 const carouselRevision=window.CHAOXI_CAROUSEL?.getRenderRevision?.()??'legacy';
 const orderLabelType={pickup:builder.moduleTypography('modes','pickup'),delivery:builder.moduleTypography('modes','deliveryButtonLabel')};
 const step=changing?'change-table':choosingTable?'tables':JSON.stringify([carouselRevision,options,builder.getCoverLayout()?.slides,orderLabelType]);
 if(entry.dataset.step===step&&entry.firstElementChild){
  window.CoffeeCoverLayout.applyOrderAppearance(entry,builder.getCoverLayout());
  return;
 }
 entry.dataset.step=step;
 if(!choosingTable){
  entry.innerHTML=
   '<div class="coffee-cover"><h1 class="carousel-sr-only" id="order-entry-title" tabindex="-1">選擇點餐方式</h1>'+hero({portrait:true,cover:true})+
   '<div class="coffee-cover-actions" data-ul-panel data-ul-layer="order-panel" aria-label="選擇點餐方式"'+(options.length?'':' hidden')+'>'+options.map(([id,label])=>
    '<button type="button" data-coffee-order="'+id+'" data-ul-layer="'+id+'"><span class="coffee-cover-icon">'+
    (id==='delivery'?'<img src="icons/cafe/delivery-motorcycle.svg" alt="">':'<img src="icons/cafe/'+id+'.svg" alt="">')+
    '</span><strong style="'+esc(window.CoffeeCoverLayout.typeStyle(orderLabelType[id]))+'">'+esc(label)+'</strong></button>').join('')+'</div></div>';
  window.CoffeeCoverLayout.applyOrderAppearance(entry,builder.getCoverLayout());
  entry.querySelector('[data-coffee-order="pickup"]')?.addEventListener('click',showPickupOptions);
  entry.querySelector('[data-coffee-order="dinein"]')?.addEventListener('click',()=>setOrderEntry('shop'));
  entry.querySelector('[data-coffee-order="delivery"]')?.addEventListener('click',()=>setOrderEntry('delivery'));
  return;
 }
 const returnButton=changing
  ?'<button type="button" class="btn secondary dinein-table-back" aria-label="返回菜單" onclick="toggleDineInTablePicker()">返回</button>'
  :'<button type="button" class="btn secondary dinein-table-back" aria-label="返回點餐方式" onclick="setOrderEntry(\'\')">返回</button>';
 const content='<h1 id="order-entry-title" class="order-entry-accessible-title" tabindex="-1">選擇桌號</h1>'+
  '<div class="dinein-table-heading"><h2 id="dinein-table-heading">開放座位</h2>'+returnButton+'</div>'+
  (changing?'<p>目前桌號 '+esc(formatDineInTable(selectedTable))+'</p>':'')+
  (needsNewDineInTable?'<p role="status">此包廂座號已停用，請重新選擇座位。</p>':'')+
  dineInTableOptions(changing);
 entry.innerHTML='<div class="order-entry-card dinein-table-card">'+content+'</div>';
}
async function showDeliveryAddressPicker(afterSelect){
 openSheet('<section class="delivery-address-picker"><header><button type="button" data-address-back aria-label="返回">‹</button><h2>選擇收貨地址</h2></header><div class="delivery-address-content"><label class="delivery-address-search">搜尋地址<input type="search" placeholder="搜尋已儲存地址" aria-label="搜尋已儲存地址"></label><div data-address-rows><p>正在載入收貨地址…</p></div><button type="button" class="delivery-address-add" data-address-add>＋ 新增收貨地址</button></div></section>');
 const dialog=document.getElementById('dialog');dialog.classList.add('coffee-address-picker-dialog');
 const root=dialog.querySelector('.delivery-address-picker');
 root.querySelector('[data-address-back]').onclick=()=>closeSheet();
 let recipients=[];
 try{recipients=(await window.CoffeeAccounts?.getCheckoutRecipients?.()||[]).filter(row=>deliveryRecipient(row));}catch{}
 if(!root.isConnected)return;
 const draft=state.checkoutDraft||{};
 const previous=deliveryRecipient(state.lastDeliveryRecipient)||deliveryRecipient(draft);
 if(previous&&!recipients.some(row=>row.address===previous.address&&row.phone===previous.phone))recipients.unshift({label:'上次外送',...previous});
 const area=root.querySelector('[data-address-rows]');
 function draw(query=''){
  const rows=recipients.filter(row=>(row.address+' '+row.name+' '+row.label).includes(query.trim()));
  area.innerHTML='<h3>我的收貨地址</h3>'+(rows.length?rows.map(row=>'<div class="delivery-address-option"><button type="button" class="delivery-address-row" data-address-index="'+recipients.indexOf(row)+'"><span>⌂</span><span><strong>'+esc(row.address)+'</strong><small>'+esc((row.label||'收貨地址')+' · '+(row.name||'')+(row.phone?' · '+row.phone:''))+'</small></span><span>›</span></button>'+(row.id&&row.id!=='profile'?'<button type="button" class="delivery-address-edit" data-address-edit="'+esc(row.id)+'" aria-label="編輯此地址">✎</button>':'')+'</div>').join(''):'<p>尚無可選擇的地址，請新增收貨地址。</p>');
 }
 draw();
 root.querySelector('input[type=search]').oninput=event=>draw(event.target.value);
 area.onclick=event=>{const edit=event.target.closest('[data-address-edit]');if(edit){void window.CoffeeAccounts?.showRecipient?.(edit.dataset.addressEdit,false);return;}const button=event.target.closest('[data-address-index]');if(!button)return;const row=recipients[Number(button.dataset.addressIndex)];if(!row)return;for(const key of ['name','phone','address'])state.checkoutDraft[key]=row[key]||'';rememberDeliveryRecipient(state.checkoutDraft);closeSheet();afterSelect?.();};
 root.querySelector('[data-address-add]').onclick=()=>{
  root.innerHTML='<header><button type="button" data-address-back aria-label="返回地址清單">‹</button><h2>新增地址</h2></header><form class="delivery-address-new"><label>收貨人<input name="name" required maxlength="50" autocomplete="name" value="'+esc(draft.name||'')+'" placeholder="姓名"></label><label>手機號<input name="phone" required type="tel" inputmode="tel" pattern="[0-9]{7,12}|[0-9]{4}-[0-9]{3}-[0-9]{3}" autocomplete="tel" value="'+esc(draft.phone||'')+'" placeholder="手機號碼"></label><label>收貨地址<input name="address" required maxlength="100" autocomplete="street-address" value="'+esc(draft.address||'')+'" placeholder="請輸入外送地址"></label><label>門牌號<input name="unit" maxlength="30" placeholder="例：5 號樓 203 室"></label><p>本次地址會用於這筆外送；登入會員後可另存常用地址。</p><button type="submit">使用此地址</button></form>';
  root.querySelector('[data-address-back]').onclick=()=>showDeliveryAddressPicker(afterSelect);
  root.querySelector('form').onsubmit=event=>{event.preventDefault();const data=Object.fromEntries(new FormData(event.target));state.checkoutDraft.name=data.name.trim();state.checkoutDraft.phone=data.phone.trim();state.checkoutDraft.address=[data.address.trim(),data.unit.trim()].filter(Boolean).join(' ');rememberDeliveryRecipient(state.checkoutDraft);closeSheet();afterSelect?.();};
 };
}
let deliveryEntryRequest=0;
function setOrderEntry(entry,table,skipAddress=false){
 if(!orderEntryEnabled||tableLink||!['shop','remote','delivery',''].includes(entry))return;
 const requestId=++deliveryEntryRequest;
 if(entry==='delivery'){
  const availability=window.merchantAdmin?.canOrder(null,'delivery');
  if(!availability?.ok){toast(availability?.error||'目前暫停外送接單。');return;}
  if(!skipAddress){
   void preferredDeliveryRecipient().then(recipient=>{
    if(requestId!==deliveryEntryRequest)return;
    if(recipient){Object.assign(state.checkoutDraft??={},recipient);rememberDeliveryRecipient(recipient);setOrderEntry('delivery',undefined,true);}
    else void showDeliveryAddressPicker(()=>setOrderEntry('delivery',undefined,true));
   });
   return;
  }
 }
 if(entry==='shop'&&!openDineInTables.includes(table)){
  if(table!==undefined)return;
  choosingTable=true;
  syncOrderEntry();
  $('#order-entry-title')?.focus();
  return;
 }
 choosingTable=false;
 needsNewDineInTable=false;
 directMenuView=false;
 selectedTable=entry==='shop'?table:'';
 if(entry==='shop')saveDineInTable(table);
 else{
  dineInVisit=null;
  delete state.checkoutDraft.table;
 }
 if(entry==='delivery')state.mode='delivery';
 if(entry==='remote'||(!entry&&state.mode==='delivery'))state.mode='pickup';
 orderEntry=entry;
 if(entry==='remote'){choosePickupBranch(activePickupBranch());requestNearestPickupBranch();}
 fulfillmentExpanded=false;
 try{
  if(entry)sessionStorage.setItem('chaoxi.stage.order-entry',entry);
  else sessionStorage.removeItem('chaoxi.stage.order-entry');
  if(!selectedTable){
   sessionStorage.removeItem('chaoxi.stage.dinein-table');
   sessionStorage.removeItem(dineInVisitKey);
  }
 }catch{}
 save();render();window.scrollTo({top:0,behavior:'instant'});
 if(mapStorefront&&entry){updateStorefrontBack();showStorefrontMenuClose();}
 (menuHero||(['remote','delivery'].includes(entry)?$('#top .pickup-header'):entry?$('#top .brandbtn'):$('#order-entry-title')))?.focus({preventScroll:true});
}
function modes(){
 if(orderEntryEnabled&&orderEntry)return '';
 return memberStrip()+'<section class="fulfillment-mode"><section class="service'+(!orderEntryEnabled&&stageMerchantUI?' service-with-dinein':' coffee-pickup-only')+'" aria-label="點餐模式">'+[
  ['pickup','icons/cafe/pickup.svg','自取','現點現做・到店取餐'],
  ...(stageMerchantUI&&!orderEntryEnabled?[['dinein',null,'店內點餐','在店用餐・依桌號送餐']]:[])
 ].map(([m,image,n,d])=>'<button type="button" data-fulfillment-mode="'+m+'" class="'+(state.mode===m?'on':'')+'" aria-pressed="'+(state.mode===m)+'" '+(orderEntryEnabled?'aria-haspopup="dialog"':'aria-expanded="'+(fulfillmentExpanded&&state.mode===m)+'" aria-controls="fulfillment-details"')+' onclick="chooseMode(\''+m+'\')">'+(image?'<img class="service-custom-icon" src="'+image+'" alt="" aria-hidden="true">':'<span class="service-custom-icon service-dinein-icon" aria-hidden="true">'+icons('bowl',26)+'</span>')+'<span><strong>'+n+'</strong><small>'+d+'</small>'+(m==='pickup'&&state.checkoutDraft.pickup?.mode==='scheduled'?'<span class="pickup-selection">預約 '+esc(pickupTimeLabel(state.checkoutDraft.pickup.at))+'</span>':'')+'</span><span class="radio">'+(state.mode===m?icons('check',12):'')+'</span></button>').join('')+'</section><div id="fulfillment-details"'+(fulfillmentExpanded?'':' hidden')+'>'+fulfillmentPanel()+'</div></section>';
}
function dishClassification(p){const x=p.placements?.find(x=>x.category===category)||p.placements?.[0];return x?(window.categoryDisplayName?.(x.category)||x.category)+'／'+(window.subcategoryDisplayName?.(x.category,x.subcategory)||x.subcategory):p.cat}
function imageScale(p){return Number.isInteger(p.imageScale)&&p.imageScale>=50&&p.imageScale<=200?p.imageScale:100}
function detailImageSize(p){const width=Number.isInteger(p.detailImageWidth)&&p.detailImageWidth>=40&&p.detailImageWidth<=100?p.detailImageWidth:100,height=Number.isInteger(p.detailImageHeight)&&p.detailImageHeight>=160&&p.detailImageHeight<=520?p.detailImageHeight:null;return 'width:'+width+'%;'+(height===null?'':'height:'+height+'px;')}
function dishPriceNote(p,min){
 const label=p.contentPending?(min===null?'內容與價格待定':'內容待定・本機模擬價'):
  !p.demo&&p.options.some(o=>Number.isSafeInteger(state.priceOverrides[p.id+'|'+o.name]))?'商家設定模擬價':'';
 return label?'<small class="price-source">'+label+'</small>':'';
}
function food(p){
 const prices=p.options.map(option=>getDishPrice(p,option)).filter(price=>price!==null);
 const min=prices.length?Math.min(...prices):null;
 const firstPrice=getDishPrice(p);
 const soldOut=window.merchantAdmin?.availability(p.id)==='soldOut';
 const visibleTag=p.skewer&&/^候選/.test(p.tag||'')?'':p.tag;
 const actionLabel=(p.contentPending?'查看待定套餐：':firstPrice===null?'設定模擬價格：':(needsProductOption(p)||drinkToppings.beverage(p))?'選擇規格：':'加入一份')+p.name;
 const image=menuProductImage(p,p.options[0]?.name);
 const price=min===null?(p.contentPending?'內容與價格待定':'價格待設定'):'<small>NT$</small>'+min;
 const cardType=key=>esc(window.CoffeeCoverLayout.typeStyle(builder.moduleTypography('products',key)));
 return '<article class="food '+(soldOut?'is-sold-out':'')+'" data-dish-id="'+esc(p.id)+'" data-card-size="'+esc(p.cardSize||'medium')+'">'+
  '<button type="button" class="visual" aria-label="查看'+esc(p.name)+(soldOut?'，今日售完':'')+'" style="background:'+p.color+'" onclick="item(\''+p.id+'\')">'+
  '<img loading="lazy" '+(image.cutout?'data-product-cutout ':'')+'style="object-position:'+imagePosition(p)+';transform:scale('+(imageScale(p)/100)+')" src="'+esc(image.src)+'" alt="'+esc(p.name)+'">'+
  (soldOut?'<span class="food-sold-out-badge" aria-hidden="true">今日售完</span>':
   visibleTag&&visibleTag!=='招牌'?'<span class="food-tag">'+esc(visibleTag)+'</span>':'')+'</button>'+
  '<div class="food-info">'+
  '<span class="foodtitle" style="'+cardType('title')+'">'+esc(p.name)+'</span><span class="food-desc" style="'+cardType('subtitle')+'">'+esc(p.desc||dishClassification(p))+'</span>'+
  '<span class="food-bottom"><span class="price '+(min===null?'price-pending':'')+'" style="'+cardType('price')+'">'+price+'</span>'+
  '<button type="button" class="add" '+(soldOut?'disabled':'')+' aria-label="'+esc(actionLabel)+'" onclick="quickAdd(\''+p.id+'\')">'+
  icons(firstPrice===null?'settings':'plus',18)+'</button></span>'+dishPriceNote(p,min)+'</div></article>';
}
function categoryIconValue(c){return window.categoryDisplayIcon?.(c)||{'新品':'✨','全部':'🍽️','原版示範':'⭐','飯類與便當':'🍱','麵類':'🍜','湯品與羹類':'🍲','煎、烤與鐵板小吃':'🍳','油炸小吃':'🍗','滷味與小菜':'🥢','蒸、煮與水餃類':'🥟','夜市與街頭小吃':'🥪','火鍋與熱炒':'🥘','串燒料理':'🍢','輕食':'🥪','分享套餐':'🍽️','飲料':'🧋','咖啡':'☕','甜點':'🍰','調酒':'🍸','飲品':'🥤','特調':'🍹','沙拉':'🥗','早午餐':'🍳','鹹派與烘焙':'🥐','優格碗':'🥣','地方特色小吃':'🥡','甜點與冰品':'🍧'}[c]||'🍽️';}
function categoryIcon(c){const icon=categoryIconValue(c);return window.RestoCategoryIcons?.render(icon)||esc(icon);}
function menuPhotoColumns(){
 return [1,2].includes(state.menuPhotoColumns)?state.menuPhotoColumns:(matchMedia('(max-width: 600px)').matches?1:2);
}
function menuPhotoOptions(){
 if(state.tpl.layout==='list'||builder.isEditing())return '';
 const columns=menuPhotoColumns();
 const frame='<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 12h18"/>';
 return '<div class="catalog-photo-options" role="group" aria-label="餐點照片版型" data-selected="'+columns+'">'+
  [[1,'單欄'],[2,'雙欄']].map(([count,label])=>'<button type="button" data-photo-option="'+count+
   '" aria-label="'+label+'" title="'+label+'" aria-pressed="'+(count===columns)+
   '" onclick="setMenuPhotoColumns('+count+')">'+piece(frame+(count===2?'<path d="M12 4v16"/>':''),12)+'</button>').join('')+'</div>';
}
function setMenuPhotoColumns(columns){
 const grids=document.querySelectorAll('#menu-dishes[data-photo-columns], #menu-dishes [data-photo-columns]');
 if(!grids.length||![1,2].includes(columns))return;
 state.menuPhotoColumns=columns;
 grids.forEach(grid=>{grid.dataset.photoColumns=String(columns);});
 document.querySelectorAll('[data-photo-option]').forEach(button=>{
  button.setAttribute('aria-pressed',String(Number(button.dataset.photoOption)===columns));
 });
 document.querySelectorAll('.catalog-photo-options').forEach(group=>{group.dataset.selected=String(columns);});
 save();
}
function menuSubcategories(catalogCategory,selected='全部',inline=false){
 const names=catalogCategory?.subcategories.map(item=>item.name)||[];
 if(!names.length)return '';
 const name=catalogCategory.name;
 const buttons=(inline?names:['全部',...names]).map(value=>{
  const action=inline?[value,name]:[value];
  return '<button type="button" aria-pressed="'+(value===selected)+'" class="'+(value===selected?'active':'')+
   '" onclick="setSubcat('+esc(action.map(arg=>JSON.stringify(arg)).join(','))+')">'+
   esc(window.subcategoryDisplayName?.(name,value)||value)+'</button>';
 }).join('');
 return '<div class="subfilters" aria-label="餐點子分類">'+buttons+'</div>';
}
function menuResults(name,items,{continuous=false}={}){
 const result='<div class="catalog-result"><div class="catalog-result-heading"><h2 class="catalog-category-title">'+
  esc(name==='全部'?'全部品項':window.categoryDisplayName?.(name)||name)+'</h2>'+ 
  '<span class="catalog-result-count"'+(continuous?'':' id="dish-results" role="status"')+'>'+items.length+' 道餐點</span></div></div>';
 const grid='<div '+(continuous?'':'id="menu-dishes" ')+'class="foodgrid '+(state.tpl.layout==='list'?'list':'')+'"'+
  (state.tpl.layout!=='list'&&!builder.isEditing()?' data-photo-columns="'+menuPhotoColumns()+'"':'')+'>'+
  (continuous||menuExpanded?items:items.slice(0,MENU_PREVIEW_LIMIT)).map(food).join('')+'</div>';
 const empty=items.length?'':'<div class="empty">沒有符合的餐點，試試其他名稱或分類。'+
  (continuous?'':'<button class="btn secondary" onclick="resetFilters()">清除篩選</button>')+'</div>';
 return result+grid+empty+(continuous?'':menuExpansionControl(items.length));
}
const sectionFilters=new Map();
function menuSection(catalogCategory){
 const name=catalogCategory.name;
 const filter=sectionFilters.get(name);
 return '<section class="catalog-section" data-menu-section="'+esc(name)+'">'+
  menuResults(name,filteredMenu(name,filter||'全部'),{continuous:true})+'</section>';
}
function menuBlock(){
 const items=filteredMenu(),cats=window.RESTAURANT_CATALOG.categories;
 const continuous=!builder.isEditing()&&!searchQuery.trim()&&cats.some(item=>item.name===category);
 const showSubcategories=state.builder?.modules?.some(module=>module.type==='subcategories'&&module.visible)??true;
 const selectedCategory=cats.find(item=>item.name===category);
 const initialSubcategories=selectedCategory?.subcategories.length?menuSubcategories(selectedCategory,sectionFilters.get(category),true):'';
 const sharedSubcategories=continuous&&showSubcategories
  ?'<div class="catalog-shared-subcategories" aria-label="目前餐點分類細項"'+(initialSubcategories?'':' hidden')+'>'+initialSubcategories+'</div>':'';
 const photoOptions=menuPhotoOptions();
 const photoToolbar=photoOptions?'<div class="catalog-photo-toolbar">'+photoOptions+'</div>':'';
 const products=continuous
  ? '<div id="menu-dishes" class="catalog-sections">'+photoToolbar+sharedSubcategories+cats.map(menuSection).join('')+'</div>'
  : photoToolbar+menuSubcategories(cats.find(item=>item.name===category),subcategory)+menuResults(category,items);
 return '<section id="menu-anchor"><div class="menu-head"><div><div class="eyebrow">THE MENU &nbsp;/&nbsp; 嘉恩咖啡</div><h2>嘉恩咖啡菜單</h2></div><span class="countnote">'+items.length+'道餐點</span></div><p class="catalog-note">'+cats.length+' 大類品項 · 價格為測試參考</p><div class="filters" aria-label="菜單分類">'+['新品','全部','原版示範',...cats.map(c=>c.name)].map(c=>'<button aria-pressed="'+(c===category)+'" class="'+(c===category?'active':'')+'" onclick="setCat('+esc(JSON.stringify(c))+')">'+'<span class="category-icon" aria-hidden="true">'+categoryIcon(c)+'</span><span class="category-label" data-category-name="'+esc(c)+'">'+esc(window.categoryDisplayName?.(c)||c)+'</span></button>').join('')+'</div>'+products+(!stageMerchantUI||builder.isEditing()?'<div class="catalog-foot"><button onclick="exportMenu()">匯出餐點目錄 JSON</button></div>':'')+'</section>'}
function ticket(){return '<div class="ticket"><div class="ticket-topline"></div><div class="ticket-head"><div><div class="eyebrow">ORDER TICKET</div><h2>你的點餐單</h2></div><span class="ticket-icon">'+icons('receipt',30)+'</span></div><div class="ticket-mid">'+(state.cart.length?state.cart.map(c=>'<div class="ticket-row"><span>'+esc(menu.find(p=>p.id===c.id).name)+' × '+c.qty+'<small>'+esc([drinkToppings.servingOption(optionName(c),c.serving),drinkToppings.servingLabel(c.serving)].filter(Boolean).join(' · '))+((c.toppings||[]).length?' · '+esc(c.toppings.join('、')):'')+'</small></span><strong>'+money(unit(c)*c.qty)+'</strong></div>').join(''):'<div class="ticket-empty">'+icons('bag',34)+'<strong>餐點單還是空的</strong><p>點菜單上的 ＋ 加入第一道菜</p></div>')+'</div><div class="ticket-foot"><div class="ticket-sum"><span>餐點小計</span><strong>'+money(cartTotal())+'</strong></div><button class="btn primary" '+(!state.cart.length?'disabled':'')+' onclick="orders.showCart()">查看點餐單 '+icons('arrow',17)+'</button></div><div class="rail-note"><span>'+icons(state.mode==='delivery'?'truck':'store',15)+' '+(state.mode==='delivery'?'外送到家':state.mode==='dinein'?'店內點餐':'到店取餐')+'</span><span>模擬點餐</span></div></div>'}
function storeHeaderStyles(){
 const settings=state.builder?.content?.modes||{};
 const fonts={sans:'system-ui, sans-serif',serif:'serif',rounded:'ui-rounded, sans-serif',mono:'ui-monospace, monospace'};
 const parts=[];
 for(const [key,fallback] of [['Name',24],['Address',13],['Time',13]]){
  const size=Number(settings['header'+key+'Size']);
  const x=Number(settings['header'+key+'X']),y=Number(settings['header'+key+'Y']);
  parts.push('--store-'+key.toLowerCase()+'-size:'+(Number.isInteger(size)&&size>=12&&size<=40?size:fallback)+'px');
  parts.push('--store-'+key.toLowerCase()+'-x:'+(Number.isInteger(x)&&x>=-40&&x<=40?x:0)+'px');
  parts.push('--store-'+key.toLowerCase()+'-y:'+(Number.isInteger(y)&&y>=-40&&y<=40?y:0)+'px');
  parts.push('--store-'+key.toLowerCase()+'-font:'+(fonts[settings['header'+key+'Font']]||fonts.sans));
 }
 return ' style="'+parts.join(';')+'"';
}
function renderHeader(){
 if(orderEntry==='remote'){
  const pickup=state.checkoutDraft.pickup;
  const time=pickup?.mode==='scheduled'?pickupTimeLabel(pickup.at):'下單後立即取餐';
  $('#top').innerHTML='<div class="wrap top-inner pickup-top-inner coffee-menu-store-top"'+storeHeaderStyles()+'>'+menuStoreIdentity()+
   '<button type="button" class="pickup-header" aria-haspopup="dialog" onclick="showPickupOptions()">取餐時間 · '+esc(time)+'</button>'+fulfillmentHeaderSwitch()+'</div>';
  return;
 }
 if(orderEntry==='delivery'){
  $('#top').innerHTML='<div class="wrap top-inner pickup-top-inner coffee-menu-store-top"'+storeHeaderStyles()+'>'+menuStoreIdentity()+
   '<button type="button" class="pickup-header" onclick="showDeliveryAddressPicker()">收貨地址 · '+esc(state.checkoutDraft.address||'請選擇')+' ›</button>'+fulfillmentHeaderSwitch()+'</div>';
  return;
 }
 if(directMenuView&&!orderEntry){
  $('#top').innerHTML='<div class="wrap top-inner pickup-top-inner">'+
   '<button type="button" class="pickup-header" onclick="setOrderEntry(\'\')">選擇取餐方式</button></div>';
  return;
 }
 const name=esc(typeof state.tpl.name==='string'&&state.tpl.name.trim()?state.tpl.name.trim():defaults.name);
 const canSwitchEntry=orderEntryEnabled&&orderEntry&&!tableLink;
 const brand='<button class="brandbtn" aria-label="'+(canSwitchEntry?'返回點餐方式選擇':'回到菜單首頁')+'" onclick="brandHome()">'+
  '<span class="brandmark">'+icons('bowl',24)+'</span><span class="brand-copy"><span class="brandname">'+name+'</span>'+
  '<span class="brandlatin" aria-label="Jiaen Coffee">'+brandLatinMarkup()+'</span></span></button>';
 const entrySwitch=canSwitchEntry?'<button type="button" class="order-entry-switch" aria-label="切換點餐方式" title="返回點餐方式選擇" onclick="brandHome()">'+icons('store',26)+'</button>':'';
 const table=orderEntry==='shop'&&selectedTable?
  '<button type="button" class="active-dinein-table" aria-controls="order-entry" aria-label="更改桌號，目前桌號 '+esc(formatDineInTable(selectedTable))+'" onclick="toggleDineInTablePicker()"><span>桌號 '+esc(selectedTable)+
  '</span>'+icons('chevron',14)+'</button>':'';
 $('#top').innerHTML='<div class="wrap top-inner"><div class="top-brand-group">'+brand+entrySwitch+'</div>'+
  '<div class="toptools"><span class="version-label">v'+coffeeRelease+'</span>'+table+'</div></div>';
}
let checkoutNavObserver;
function checkoutBarMarkup(){
 const count=cartCount();
 if(!count)return '';
 return '<div class="coffee-checkout-placement" data-checkout-bar>'+
  '<span class="coffee-checkout-backdrop" aria-hidden="true"></span><div class="nav-cart coffee-checkout-bar">'+
  '<button type="button" class="coffee-checkout-label" onclick="orders.showCartPreview()" aria-label="查看已加入的餐點">'+icons('bag',17)+'<span>點餐單，'+count+' 份</span></button>'+
  '<button type="button" class="coffee-checkout-amount" onclick="orders.showCart()" aria-label="前往結帳，'+esc(money(cartTotal()))+'"><strong>'+esc(money(cartTotal()))+'</strong>'+icons('chevron',16)+'</button></div>'+
  '<div class="coffee-menu-cart-bar" aria-label="點餐列"><button type="button" class="coffee-cart-coupon" onclick="CoffeeCoupons.showWallet()">優惠券</button>'+
  '<div class="coffee-cart-order"><button type="button" class="coffee-cart-summary" onclick="orders.showCartPreview()" aria-label="查看已加入的餐點 '+count+' 份，'+esc(money(cartTotal()))+'">'+icons('bag',20)+'<span>'+count+' 份</span><strong>'+esc(money(cartTotal()))+'</strong></button>'+
  '<button type="button" class="coffee-cart-checkout" onclick="orders.showCart()">選好了</button></div></div></div>';
}
function paintCheckoutBar(){
 const nav=$('#mobile-nav'),area=nav.querySelector('[data-checkout-bar]');
 if(!area)return;
 window.CoffeeCoverLayout.applyCheckoutBar(area,builder.getCoverLayout()?.checkoutBar);
 const sync=()=>nav.style.setProperty('--checkout-nav-height',nav.offsetHeight+'px');
 if(!checkoutNavObserver){
  checkoutNavObserver=new ResizeObserver(sync);
  checkoutNavObserver.observe(nav);
 }
 sync();
}
function menuStoreIdentity(){
 if(!orderEntryEnabled||!['remote','delivery'].includes(orderEntry))return '';
 const info=state.builder?.content?.store_info||{};
 const branch=orderEntry==='remote'?activePickupBranch():null;
 const name=branch?.name||info.name?.trim()||state.tpl?.name?.trim()||defaults.name;
 const address=branch?.address||info.address?.trim()||'台南市永康區竹林街28巷12號';
 return '<section class="coffee-menu-store-identity" aria-label="門店資訊">'+
  (branch?'<button type="button" class="coffee-pickup-branch-trigger" aria-haspopup="dialog" aria-label="選擇自取門市，目前為 '+esc(name)+'" onclick="showPickupBranches()"><strong>'+esc(name)+'</strong>'+icons('chevron',18)+'</button>':'<strong>'+esc(name)+'</strong>')+
  '<address>'+esc(address)+'</address></section>';
}
function fulfillmentHeaderSwitch(){
 return '<div class="coffee-header-fulfillment" role="group" aria-label="取餐方式">'+
  '<button type="button" aria-pressed="'+(orderEntry==='delivery')+'" onclick="setOrderEntry(\'delivery\')"><span class="coffee-fulfillment-icon coffee-fulfillment-icon-delivery" aria-hidden="true"></span><span>外送</span></button>'+
  '<button type="button" aria-pressed="'+(orderEntry==='remote')+'" onclick="showPickupOptions()"><span class="coffee-fulfillment-icon coffee-fulfillment-icon-pickup" aria-hidden="true"></span><span>自取</span></button></div>';
}
function render(){window.CoffeeCoverLayout.applyBackButtonSettings(document.documentElement,builder.getCoverLayout()?.backButton);window.RestoCategoryEditor?.applySaved(state,menu);if(window.studio)studio.applyView();renderHeader();const blocks={hero:()=>directMenuView||orderEntryEnabled&&!orderEntry?'':hero({portrait:!tableLink&&['remote','shop','delivery'].includes(orderEntry),cover:!tableLink&&['remote','shop','delivery'].includes(orderEntry)}),modes:()=>directMenuView?'':modes(),menu:menuBlock};$('#board').innerHTML=builder.toolbar()+'<div class="wrap work-area"><div class="maincol">'+builder.draw(blocks)+'</div><aside class="rail">'+ticket()+'</aside></div>'+(!persistent?'<div class="persist-warning">此瀏覽器只暫存本次模擬，關閉後可能清除。</div>':'');$('#mobile-nav').innerHTML=checkoutBarMarkup()+'<div class="mobilebar" data-ul-panel data-ul-layer="nav-panel">'+nav(navItems)+'</div>';$('#mobile-nav').style.setProperty('--coffee-nav-icon-size',builder.coverGlassValue('navGlassIconSize')+'px');window.CoffeeCoverLayout.applyNavButtons($('#mobile-nav'),builder.getCoverLayout()?.navButtons);window.CoffeeCoverLayout.applyNavLabels($('#mobile-nav'),builder.getCoverLayout()?.navLabels);window.CoffeeCoverLayout.applyPanelSurface($('#mobile-nav'),builder.getCoverLayout()?.panelSurfaces?.['nav-panel']);paintCheckoutBar();arrangeMenu();window.CoffeeCoverLayout.applyMenuObjectPositions(document.getElementById('board'),builder.getCoverLayout()?.menuObjectPositions);syncOrderEntry();if(document.body.classList.contains('coffee-cover-view')){const positions=builder.getCoverLayout()?.positions;window.CoffeeCoverLayout.apply($('#order-entry'),positions);window.CoffeeCoverLayout.apply($('#mobile-nav'),positions)}setupHero();syncMenuHero();scheduleMenuSync()}
window.renderUlsModule=id=>builder.draw({
 hero:()=>hero({portrait:false}),modes,menu:menuBlock,
},id);
function arrangeMenu(){if(builder.isEditing())return;const grid=document.querySelector('.builder-grid');if(!grid)return;const cats=grid.querySelector('[data-module-id="categories"]');const products=grid.querySelector('[data-module-id="products"]');if(!cats||!products)return;const layout=document.createElement('section');layout.className='menu-layout';layout.setAttribute('aria-label','兩層餐點選單');const aside=document.createElement('aside');aside.className='category-rail';aside.setAttribute('aria-label','第一層：餐點大類');const content=document.createElement('div');content.className='category-content';grid.insertBefore(layout,products);layout.append(aside,content);aside.append(cats);for(const id of ['search','subcategories','products','footer']){const n=grid.querySelector('[data-module-id="'+id+'"]');if(n)content.append(n)}const subs=content.querySelector('.subfilters');if(subs)subs.setAttribute('aria-label','第二層：'+(window.categoryDisplayName?.(category)||category)+'細項');setupCategoryIndicator();}
function chooseMode(m){
 if(orderEntryEnabled&&(orderEntry!=='remote'||m==='dinein'))return;
 if(m!=='pickup'&&!(stageMerchantUI&&m==='dinein'))return;
 if(orderEntryEnabled&&m==='pickup'){showPickupOptions();return;}
 const restoreFocus=document.activeElement?.matches?.('.service [data-fulfillment-mode]');
 fulfillmentExpanded=state.mode===m?!fulfillmentExpanded:true;
 state.mode=m;
 save();
 render();
 if(restoreFocus)document.querySelector('[data-fulfillment-mode="'+m+'"]')?.focus({preventScroll:true});
}
function showStoreActivities(){
 const notices=state.builder?.modules?.filter(module=>module.type==='notice'&&module.visible)||[];
 const content=notices.map(module=>{
  const {title='',body=''}=state.builder.content?.[module.id]||{};
  return '<section><h3>'+esc(title||'店家公告')+'</h3><p>'+esc(body)+'</p></section>';
 }).join('');
 window.CoffeeActivities?.openList(content);
}
function openStorefrontFromMap(){
 if(!orderEntryEnabled)return false;
 const url=new URL(location.href);
 if(tableLink){
  // Table QR checkout uses the table captured at load. Start a fresh storefront visit.
  try{
   for(const key of ['chaoxi.stage.dinein-qr-table','chaoxi.stage.dinein-qr-override','chaoxi.stage.dinein-table','chaoxi.stage.order-entry',dineInVisitKey])
    sessionStorage.removeItem(key);
  }catch{}
  url.searchParams.delete('table');
  url.searchParams.set('view','storefront');
  location.assign(url);
  return true;
 }
 if(url.searchParams.get('view')==='menu'){
  url.searchParams.delete('view');
  history.replaceState(history.state,'',url);
 }
 category=window.RESTAURANT_CATALOG.categories[0]?.name||'全部';
 subcategory='全部';searchQuery='';menuExpanded=false;
 setOrderEntry('');
 mapStorefront=true;
 document.body.classList.add('coffee-storefront-from-map');
 document.body.classList.remove('coffee-storefront-menu');
 closeSheet();
 setActiveBottomNav('menu');
 render();window.scrollTo({top:0,behavior:'instant'});
 const entry=document.getElementById('order-entry');entry?.classList.remove('storefront-reveal');void entry?.offsetWidth;entry?.classList.add('storefront-reveal');
 entry?.querySelector('.coffee-cover')?.addEventListener('animationend',()=>entry.classList.remove('storefront-reveal'),{once:true});
 updateStorefrontBack();
 return true;
}
function showStorefrontMenuClose(){
 const button=document.getElementById('storefront-map-back');
 if(button){document.body.classList.add('coffee-storefront-menu');button.innerHTML='<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6 18 18M18 6 6 18"/></svg>';button.setAttribute('aria-label','關閉菜單並返回地圖');button.title='關閉菜單並返回地圖';}
}
window.showStorefrontMenuClose=showStorefrontMenuClose;
function updateStorefrontBack(){
 let button=document.getElementById('storefront-map-back');
 if(!mapStorefront){button?.remove();return;}
 if(!button){button=document.createElement('button');button.id='storefront-map-back';button.type='button';button.setAttribute('aria-label','返回地圖');button.title='返回地圖';button.innerHTML='←';button.onclick=returnStorefrontMap;document.body.append(button);}
}
function returnStorefrontMap(){
 mapStorefront=false;document.body.classList.remove('coffee-storefront-from-map','coffee-storefront-menu');updateStorefrontBack();closeSheet();
 const url=new URL(location.href);if(url.searchParams.get('view')==='storefront'){url.searchParams.delete('view');history.replaceState(history.state,'',url);}
 render();setActiveBottomNav('map');void window.ChaoqiMap.open();
}
function showStorefrontInfo(){
 setActiveBottomNav('map');openSheet('<div class="sheet-head"><h2>店家簡介</h2></div><section class="coffee-storefront-info"><h3>'+esc(state.tpl?.name||'嘉恩咖啡')+'</h3><p>咖啡、甜點與輕食。</p>'+storeContact()+'<section data-storefront-coupons></section></section>');
 window.showCoffeeSheetNav?.('map');const target=document.querySelector('[data-storefront-coupons]');if(target)void window.CoffeeCoupons?.showOnCard(target,'jiaen-coffee',{showStatus:true});
}
window.showStorefrontInfo=showStorefrontInfo;
function brandHome(){if(orderEntryEnabled&&orderEntry&&!tableLink){closeSheet();setOrderEntry('');return;}goMenu();}
function goMenu(){
 closeSheet();
 if(mapStorefront&&!orderEntry){
  positionPageTop('#order-entry');
  document.querySelector('#order-entry [data-coffee-order]')?.focus({preventScroll:true});
  return;
 }
 if(!orderEntryEnabled&&window.ChaoqiMap?.openLastViewedMenu?.())return;
 if(orderEntryEnabled&&!orderEntry&&!directMenuView){
  directMenuView=true;
  choosingTable=false;
  render();
 }
 const menu=$('.menu-layout')||$('#menu-anchor');
 if(menu)menu.scrollIntoView({block:'start',behavior:'instant'});
}

function menuSectionElement(name){
 return [...document.querySelectorAll('[data-menu-section]')].find(section=>section.dataset.menuSection===name);
}
let categoryIndicatorObserver,categoryIndicatorFrame=0;
function scheduleCategoryIndicator(){
 if(categoryIndicatorFrame)return;
 categoryIndicatorFrame=requestAnimationFrame(()=>{
  categoryIndicatorFrame=0;
  const filters=document.querySelector('.category-rail .filters');
  const active=filters?.querySelector('button.active');
  if(!active||!active.getClientRects().length)return;
  filters.style.setProperty('--category-indicator-x',active.offsetLeft+'px');
  filters.style.setProperty('--category-indicator-y',active.offsetTop+'px');
  filters.style.setProperty('--category-indicator-width',active.offsetWidth+'px');
  filters.style.setProperty('--category-indicator-height',active.offsetHeight+'px');
  if(!filters.classList.contains('category-indicator-ready'))requestAnimationFrame(()=>{
   if(filters.isConnected)filters.classList.add('category-indicator-ready');
  });
 });
}
function setupCategoryIndicator(){
 categoryIndicatorObserver?.disconnect();
 const filters=document.querySelector('.category-rail .filters');
 if(!filters)return;
 const rail=filters.closest('.category-rail');
 rail?.addEventListener('scroll',scheduleCategoryIndicator,{passive:true});
 if(typeof ResizeObserver==='function'){
  categoryIndicatorObserver=new ResizeObserver(scheduleCategoryIndicator);
  categoryIndicatorObserver.observe(filters);
  for(const button of filters.querySelectorAll('button'))categoryIndicatorObserver.observe(button);
 }
 document.fonts?.ready.then(()=>{if(filters.isConnected)scheduleCategoryIndicator();});
 scheduleCategoryIndicator();
}
function markMenuCategory(name){
 category=name;
 const shared=document.querySelector('.catalog-shared-subcategories');
 if(shared){
  const selected=window.RESTAURANT_CATALOG.categories.find(item=>item.name===name);
  const markup=selected?.subcategories.length?menuSubcategories(selected,sectionFilters.get(name),true):'';
  shared.innerHTML=markup;
  shared.hidden=!markup;
 }
 const buttons=document.querySelectorAll('.category-rail .filters button');
 for(const button of buttons){
  const active=button.querySelector('[data-category-name]')?.dataset.categoryName===name;
  button.classList.toggle('active',active);
  button.setAttribute('aria-pressed',String(active));
  if(!active)continue;
  const rail=button.closest('.category-rail');
  const bounds=rail.getBoundingClientRect(), target=button.getBoundingClientRect();
  if(target.top<bounds.top)rail.scrollTop+=target.top-bounds.top-4;
  if(target.bottom>bounds.bottom)rail.scrollTop+=target.bottom-bounds.bottom+4;
 }
 scheduleCategoryIndicator();
}
let menuHero=null;
let menuHeroTopHeight=-1;
function syncMenuHero(){
 menuHero=!tableLink&&['remote','shop','delivery'].includes(orderEntry)&&!builder.isEditing()?$('#board .photo-carousel.hero-carousel'):null;
 document.body.classList.toggle('coffee-menu-hero',!!menuHero);
 paintMenuHero();
}
function paintMenuHero(){
 const bounds=menuHero?.getBoundingClientRect();
 const navBar=$('#mobile-nav .mobilebar');
 const info=$('#top .coffee-menu-store-top');
 const navTop=$('#mobile-nav').getBoundingClientRect().top;
 const heroVisible=!!bounds&&bounds.bottom>=Math.round(info?.getBoundingClientRect().height||64);
 document.body.classList.toggle('coffee-menu-hero-visible',heroVisible);
 const topHeight=menuHero&&!heroVisible?Math.round($('#top')?.getBoundingClientRect().height||0):0;
 if(topHeight!==menuHeroTopHeight){menuHeroTopHeight=topHeight;document.body.style.setProperty('--coffee-menu-top-height',topHeight+'px');}
 document.body.style.setProperty('--coffee-menu-info-height',Math.round(info?.getBoundingClientRect().height||64)+'px');
 document.body.style.setProperty('--coffee-menu-info-bottom',Math.max(56,Math.round(innerHeight-navBar.getBoundingClientRect().top))+'px');
 const visibleCart=[...document.querySelectorAll('#mobile-nav .coffee-checkout-bar,#mobile-nav .coffee-menu-cart-bar')]
  .find(element=>element.getBoundingClientRect().height>0);
 document.body.style.setProperty('--coffee-menu-rail-bottom',Math.round(Math.min(navTop,visibleCart?.getBoundingClientRect().top??navTop))+'px');
 document.body.classList.toggle('coffee-menu-hero-under-header',!!bounds&&bounds.bottom<=topHeight);
}
let menuSyncFrame=0;
function scheduleMenuSync(){
 if(menuSyncFrame)return;
 menuSyncFrame=requestAnimationFrame(()=>{
  menuSyncFrame=0;
  if(menuHero)paintMenuHero();
  const rail=document.querySelector('.category-rail');
  const sections=document.querySelectorAll('[data-menu-section]');
  if(!rail||!sections.length||!sections[0].getClientRects().length)return;
  const header=document.querySelector('#top');
  const threshold=(header?.getBoundingClientRect().height||0)+Math.min(140,window.innerHeight*.25);
  let current=sections[0];
  for(const section of sections){
   if(section.getBoundingClientRect().top>threshold)break;
   current=section;
  }
  if(category!==current.dataset.menuSection||
      !rail.querySelector('.filters .active'))markMenuCategory(current.dataset.menuSection);
 });
}
window.addEventListener('scroll',scheduleMenuSync,{passive:true});
window.addEventListener('resize',()=>{scheduleMenuSync();scheduleCategoryIndicator();});
function setCat(c,{clearSearch=false}={}){
 if(c==='新品'&&!builder.isEditing()&&window.CHAOXI_CAROUSEL){
  searchQuery='';category='新品';subcategory='全部';menuExpanded=false;
  if(window.ChaoqiMap?.isOpen?.())window.ChaoqiMap.close?.();
  setOrderEntry('remote');positionPageTop('.photo-carousel.hero-carousel');return;
 }
 if(clearSearch)searchQuery='';
 category=window.ChaoxiCategorySchema?.key(c)||c;
 subcategory='全部';
 menuExpanded=false;
 const name=category;
 const reset=sectionFilters.delete(name);
 let target=menuSectionElement(name);
 if(!target||reset){
  render();
  target=menuSectionElement(name);
 }
 if(target)markMenuCategory(name);
 const current=document.querySelector('.filters .active');
 current?.focus({preventScroll:true});
 positionPageTop(target||(clearSearch?'.foodgrid':'#menu-anchor'));
}
function hasDrinkToppings(product){
 return drinkToppings.toppingsEnabled(product,state)&&
  drinkToppings.visible(state.drinkToppingVisibility).length>0;
}
function sameDrinkToppings(a,b){return JSON.stringify(drinkToppings.normalize(a)||[])===JSON.stringify(drinkToppings.normalize(b)||[]);}
function pushCart(id,option,qty,details={}){
 const source=document.activeElement?.getBoundingClientRect?.();
 const origin=source&&source.width&&source.height?{x:source.left+source.width/2,y:source.top+source.height/2}:null;
 const spice=String(details.spice||''),note=String(details.note||'').trim();
 if(!['','不辣','微辣','小辣','中辣','大辣'].includes(spice)||note.length>200||!Number.isInteger(qty)||qty<1||qty>99)return false;
 const p=menu.find(p=>p.id===id);
 if(!p||!option||getDishPrice(p,option)===null){toast('請先設定這個口味的模擬價格');return false;}
 const toppings=drinkToppings.normalize(details.toppings);
 if(!toppings||toppings.length&&(!hasDrinkToppings(p)||toppings.some(name=>!drinkToppings.visible(state.drinkToppingVisibility).includes(name))))return false;
 const serving=drinkToppings.normalizeServing(details.serving);
 if(!serving||serving.sugar&&!drinkToppings.beverage(p)||serving.ice&&!drinkToppings.iceApplicable(p,option.name))return false;
 const extra=toppings.reduce((sum,name)=>sum+drinkToppings.price(state.drinkToppingPrices,name),0);
 const availability=window.merchantAdmin?.canOrder(id,state.mode);
 if(availability&&!availability.ok){toast(availability.error);return false;}
 const found=state.cart.find(c=>c.id===id&&optionName(c)===option.name&&(c.spice||'')===spice&&(c.note||'')===note&&
  sameDrinkToppings(c.toppings,toppings)&&sameDrinkServing(c.serving,serving)&&toppingUnit(c)===extra);
 if((found?.qty||0)+qty>99)return false;
 if(p.skewer){
  const existing=state.cart.filter(c=>c.id===id&&optionName(c)===option.name).reduce((n,c)=>n+c.qty,0);
  if(!window.RestoSkewers.canAdd(p,option,existing+qty,menu)){toast('此餐點尚未開放，或超過設定的數量範圍');return false;}
 }
 if(found)found.qty+=qty;
 else state.cart.push({id,option:option.name,qty,spice,note,...(toppings.length?{toppings,toppingUnit:extra}:{}),
  ...(Object.keys(serving).length?{serving}:{}),noteEditing:typeof details.noteEditing==='boolean'?details.noteEditing:state.noteEditorsAll===true});
 latestVoiceCartAddition=null;
 save();
 refreshCartDisplay();
 animateCartAddition(origin);
 return true;
}
function refreshCartDisplay(){
 const rail=$('#board .rail');
 if(rail)rail.innerHTML=ticket();
 const nav=$('#mobile-nav'),current=nav?.querySelector('[data-checkout-bar]');
 if(!nav)return;
 const markup=checkoutBarMarkup();
 if(current)current.outerHTML=markup;
 else if(markup)nav.insertAdjacentHTML('afterbegin',markup);
 paintCheckoutBar();
 scheduleMenuSync();
}
function animateCartAddition(origin){
 if(!origin||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 setTimeout(()=>{
  const target=document.querySelector('.coffee-menu-cart-bar .coffee-cart-summary');
  if(!target||!target.getClientRects().length)return;
  const box=target.getBoundingClientRect();const x=box.left+box.width/2,y=box.top+box.height/2;
  const dot=document.createElement('span');dot.className='coffee-cart-flight';dot.setAttribute('aria-hidden','true');dot.textContent='＋';document.body.append(dot);
  const animation=dot.animate([{transform:'translate('+origin.x+'px,'+origin.y+'px) scale(1)',opacity:1},{transform:'translate('+x+'px,'+y+'px) scale(.35)',opacity:.3}],{duration:550,easing:'cubic-bezier(.35,0,.75,.35)'});animation.onfinish=()=>{dot.remove();target.classList.add('cart-arrived');setTimeout(()=>target.classList.remove('cart-arrived'),350);};animation.oncancel=()=>dot.remove();
 },80);
}
function sameDrinkServing(a,b){return (a?.ice||'')===(b?.ice||'')&&(a?.sugar||'')===(b?.sugar||'');}
let latestVoiceCartAddition=null;
function addVoiceCartItem(id,option,quantity,details){
 if(!pushCart(id,option,quantity,details))return null;
 const entry=state.cart.find(c=>c.id===id&&optionName(c)===option.name&&(c.spice||'')===(details.spice||'')&&(c.note||'')===(details.note||'').trim()&&sameDrinkToppings(c.toppings,details.toppings)&&sameDrinkServing(c.serving,details.serving));
 latestVoiceCartAddition=entry?{entry,quantity,total:entry.qty,time:Date.now()}:null;
 return latestVoiceCartAddition;
}
function noteVoiceCartAddition(addition,newNote){
 const {entry,quantity,total}=addition;
 const index=state.cart.indexOf(entry);
 if(index<0||entry.qty!==total)return false;
 const previous=entry.note||'';
 if(previous===newNote||previous.split('；').includes(newNote))return addition;
 const note=previous?previous+'；'+newNote:newNote;
 if(note.length>200)return null;
 const match=state.cart.find(c=>c!==entry&&c.id===entry.id&&optionName(c)===optionName(entry)&&(c.spice||'')===(entry.spice||'')&&(c.note||'')===note&&sameDrinkToppings(c.toppings,entry.toppings)&&sameDrinkServing(c.serving,entry.serving)&&toppingUnit(c)===toppingUnit(entry));
 if(match&&match.qty+quantity>99)return false;
 const backup=state.cart.map(c=>({...c}));
 const update={...entry,note,qty:quantity};
 if(total===quantity)state.cart.splice(index,1,...(match?[]:[update]));
 else{entry.qty-=quantity;if(!match)state.cart.splice(index+1,0,update);}
 if(match)match.qty+=quantity;
 if(!save()){state.cart=backup;return false;}
 render();return {entry:match||update,quantity,total:(match||update).qty,time:addition.time};
}
function noteRecentVoiceCart(id,note){
 const recent=latestVoiceCartAddition;
 if(!recent||Date.now()-recent.time>45000||id&&recent.entry.id!==id)return false;
 const updated=noteVoiceCartAddition(recent,note);
 if(!updated)return false;
 latestVoiceCartAddition=updated;return true;
}
function stageVoiceProductOrder(id,option,quantity){
 if(!$('#dialog')?.open||selected?.p.id!==id)return false;
 const index=selected.p.options.findIndex(o=>o.name===option);
 const rule=selected.p.skewerConfig?.quantity||{min:1,max:99,step:1};
 if(index<0||!Number.isInteger(quantity)||quantity<rule.min||quantity>rule.max||(quantity-rule.min)%rule.step!==0)return false;
 selectProductOption(index);
 selected.qty=quantity;
 selected.voiceStaged=true;
 showProduct();
 return true;
}
function writeVoiceProductNote(id,note){
 if(!$('#dialog')?.open||selected?.p.id!==id)return false;
 selected.note=note;
 selected.noteEditing=true;
 saveProductNote();
 showProduct();
 return true;
}
function needsProductOption(p){return p.options.length>1&&(!p.demo||p.requiresOptionSelection);}
function quickAdd(id){const p=menu.find(x=>x.id===id);if(!p)return;if(getDishPrice(p)===null||needsProductOption(p)||drinkToppings.beverage(p)){item(id);return}if(pushCart(id,p.options[0],p.skewerConfig?.quantity.min||1))toast('已加入 '+p.name)}
function item(id){const p=menu.find(x=>x.id===id);if(!p)return;selected={p,choice:0,optionName:p.options[0]?.name,qty:p.skewerConfig?.quantity.min||1,priceDraft:{},toppings:[],serving:{},temperaturePending:drinkToppings.beverage(p)&&p.options.some(option=>drinkToppings.temperature(option.name)),note:String(state.productNoteDrafts?.[id]?.note||''),noteEditing:false};showProduct()}
window.getLiveOrderPreview=id=>{
 const dish=menu.find(product=>product.id===id);
 if(!dish||window.merchantAdmin?.availability(id)==='unlisted')return null;
 const prices=dish.options.map(option=>getDishPrice(dish,option)).filter(Number.isFinite);
 return {name:dish.name,photo:menuProductImage(dish).src,price:prices.length?money(Math.min(...prices))+(new Set(prices).size>1?' 起':''):''};
};
window.openProductFromLive=async (id,returnLabel='返回直播')=>{
 const dialog=$('#dialog');
 const activityList=dialog.open&&!!$('#sheet [data-activity-live]');
 if(dialog.open)await new Promise(resolve=>{
  dialog.addEventListener('close',resolve,{once:true});
  closeSheet();
 });
 item(id);
 if(dialog.open){
  const close=$('#close-dialog');
  const label=close.getAttribute('aria-label');
  const previous=close.innerHTML;
  close.setAttribute('aria-label',returnLabel);
  close.innerHTML='<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7"><path d="m15 5-7 7 7 7"/></svg>';
  dialog.addEventListener('close',()=>{
   if(label)close.setAttribute('aria-label',label);else close.removeAttribute('aria-label');
   close.innerHTML=previous;
  },{once:true});
 }
 return activityList;
};
function selectProductOption(index){
 const option=selected.p.options[index];
 selected.choice=index;
 selected.optionName=option.name;
 selected.temperaturePending=false;
}
function pickOpt(index){
 if(!selected?.p.options[index])return;
 selectProductOption(index);
 showProduct({reveal:'.drink-serving-controls, .drink-toppings'});
}
function pickQty(d){const rule=selected.p.skewerConfig?.quantity||{min:1,max:99,step:1};selected.qty=Math.max(rule.min,Math.min(rule.max,selected.qty+d*rule.step));showProduct()}
function setProductNote(value){if(!selected||!selected.noteEditing)return;selected.note=String(value).slice(0,200);saveProductNote();}
function saveProductNote(){state.productNoteDrafts||={};state.productNoteDrafts[selected.p.id]={note:selected.note||'',editing:selected.noteEditing===true};save();}
function toggleProductNote(value){
 if(!selected)return;
 selected.noteEditing=value===true;
 saveProductNote();
 showProduct({reveal:selected.noteEditing?'#dish-note-field':undefined});
 if(selected.noteEditing)$('#dish-note-field textarea')?.focus({preventScroll:!!$('.coffee-product-card')});
 else $('.product-buy-note')?.focus({preventScroll:true});
}
function productNoteField(){
 const isOpen=selected.noteEditing===true;
 return '<div id="dish-note-field"'+(isOpen?'':' hidden')+'><label class="ord-field">備註（最多 200 字）<textarea maxlength="200" rows="2" aria-label="這份餐點備註" placeholder="例：不要蔥" oninput="setProductNote(this.value)">'+esc(selected.note||'')+'</textarea></label></div>'+
  (!isOpen&&selected.note?'<p class="product-note-summary">已填備註：'+esc(selected.note)+'</p>':'');
}
function confirmVoiceProductOrder(id,option,quantity,note){
 if(!$('#dialog')?.open||selected?.p.id!==id||selected.optionName!==option||selected.qty!==quantity||
    (selected.note||'')!==(note||'')||!selected.voiceStaged)return false;
 return addSelected();
}
function addSelected(){
 if(!syncSelectedProduct()||selected.temperaturePending)return false;
 const {p,choice,qty,note,voiceStaged}=selected;
 const details={note:note||'',toppings:selected.toppings,serving:selected.serving};
 const added=voiceStaged?addVoiceCartItem(p.id,p.options[choice],qty,details):pushCart(p.id,p.options[choice],qty,details);
 if(!added)return false;
 if(state.productNoteDrafts?.[p.id]?.note===note){
  delete state.productNoteDrafts[p.id];
  save();
 }
 closeSheet();
 toast('已加入 '+p.name+' × '+qty);
 return true;
}
function drinkServingControls(p,option){
 if(!drinkToppings.beverage(p)||selected.temperaturePending)return '';
 const cold=drinkToppings.iceApplicable(p,option.name);
 const field=(key,label,choices)=>'<label>'+label+'<select aria-label="'+label+'" data-drink-serving="'+key+'" onchange="setDrinkServing(this.dataset.drinkServing,this.value)">'+
  choices.map(value=>'<option value="'+value+'" '+(selected.serving[key]===value?'selected':'')+'>'+value+'</option>').join('')+'</select></label>';
 return '<div class="drink-serving-controls">'+(cold?field('ice','冰量',drinkToppings.iceOptions):'')+
  field('sugar','甜度',drinkToppings.sugarOptions)+'</div>';
}
function setDrinkServing(key,value){
 if(!selected||!['ice','sugar'].includes(key))return;
 const validated=drinkToppings.normalizeServing({...selected.serving,[key]:value});
 if(validated)selected.serving=validated;
}
function productDrinkToppings(p){
 if(!hasDrinkToppings(p)||selected.temperaturePending)return '';
 const toppings=selected.toppings||[];
 return '<details class="drink-topping-disclosure"><summary>加料 <span>選填，可複選</span></summary><fieldset class="drink-toppings"><legend>選擇加料</legend>'+
  '<div class="drink-topping-options">'+drinkToppings.visible(state.drinkToppingVisibility).map(name=>{
   const extra=drinkToppings.price(state.drinkToppingPrices,name);
   return '<label><input type="checkbox" name="drink-topping" value="'+esc(name)+'" '+
    (toppings.includes(name)?'checked':'')+' onchange="updateDrinkToppings()">'+esc(name)+(extra?' <small>＋'+money(extra)+'</small>':'')+'</label>';
  }).join('')+'</div><p class="drink-topping-summary" role="status"></p></fieldset></details>';
}
function updateDrinkToppings(){
 if(!hasDrinkToppings(selected?.p))return;
 selected.toppings=Array.from(document.querySelectorAll('#sheet [name="drink-topping"]:checked'),input=>input.value);
 refreshDrinkToppingTotal();
}
let detailPreview;
const productPanelResize=new ResizeObserver(([{target}])=>{
 const card=target.parentElement;
 if(!card)return;
 const panelHeight=target.offsetHeight;
 card.style.setProperty('--coffee-product-panel-rendered-height',panelHeight+'px');
});
$('#dialog').addEventListener('close',()=>{if(!$('#dialog').open)productPanelResize.disconnect();});
function orderButtonLabel(){
 return (detailPreview?.style??state.builder.coverLayout?.product)?.labels?.submit?.trim()||'加入點餐單';
}
function paintProductDetail(){
 const dialog=$('#dialog');
 const glass=detailPreview?.glass;
 const value=key=>glass?.[key]??builder.coverGlassValue(key);
 const style=dialog.style;
 style.setProperty('--coffee-product-transparency',value('productGlassTransparency')/100);
 style.setProperty('--coffee-product-width',value('productGlassWidth')/100);
 style.setProperty('--coffee-product-height',value('productGlassHeight')+'px');
 const detail=detailPreview?.style??state.builder.coverLayout?.product;
 window.CoffeeCoverLayout.applyDetail(dialog,{photoWidth:100,...detail},Boolean(detailPreview),detailPreview?.selected);
 const button=dialog.querySelector('.product-buy-submit');
 if(button&&!button.disabled&&selected){
  const price=getDishPrice(selected.p,selected.p.options[selected.choice]);
  const extra=(selected.toppings||[]).reduce((sum,name)=>sum+drinkToppings.price(state.drinkToppingPrices,name),0);
  if(price!==null)button.textContent=orderButtonLabel()+' · '+money((price+extra)*selected.qty);
 }
}
function refreshDrinkToppingTotal(){
 const summary=$('.drink-topping-summary');
 if(!summary)return;
 const toppings=selected.toppings||[],extra=toppings.reduce((sum,name)=>sum+drinkToppings.price(state.drinkToppingPrices,name),0);
 summary.textContent=toppings.length?'已選 '+toppings.join('、')+(extra?' · 每份加 '+money(extra):''):'';
 const price=getDishPrice(selected.p,selected.p.options[selected.choice]),buy=$('.product-buy-submit');
 if(price!==null&&buy&&!buy.disabled)buy.textContent=orderButtonLabel()+' · '+money((price+extra)*selected.qty);
}
function detailAdminControls(p){
 if(!window.priceEditor||stageMerchantUI&&!builder.isEditing())return '';
 if(!window.priceEditor.canEdit())return '<div class="detail-admin-gate"><span><b>本機管理快捷操作</b><small>在此餐點直接修改份量／口味與價格</small></span><button type="button" class="btn secondary" onclick="priceEditor.enable()">開啟修改價格</button></div>';
 return '<div class="detail-admin-actions" aria-label="目前餐點管理快捷操作"><button type="button" class="btn secondary detail-current-price-edit" onclick="priceEditor.openCurrent()">修改目前價格</button><button type="button" class="btn secondary detail-price-edit" onclick="priceEditor.open()">份量／口味與價格</button><button type="button" class="btn secondary detail-template-edit" onclick="priceEditor.openTemplate()">進階編輯此餐點</button></div>'+window.priceEditor.badgeControls(p);
}
function syncSelectedProduct(){
 if(!selected)return false;
 const p=menu.find(p=>p.id===selected.p?.id);
 if(!p?.options?.length)return false;
 const name=selected.optionName??selected.p.options?.[selected.choice]?.name;
 const found=p.options.findIndex(o=>o.name===name);
 selected.p=p;
 selected.choice=found>=0?found:(Number.isInteger(selected.choice)&&selected.choice>=0&&selected.choice<p.options.length?selected.choice:0);
 selected.optionName=p.options[selected.choice].name;
 if(drinkToppings.beverage(p)&&!selected.temperaturePending){
  const serving=selected.serving||={};
  serving.sugar??='無糖';
  if(drinkToppings.iceApplicable(p,selected.optionName))serving.ice??='去冰';
  else delete serving.ice;
 }
 const rule=p.skewerConfig?.quantity||{min:1,max:99,step:1};
 if(!Number.isInteger(selected.qty)||selected.qty<rule.min||selected.qty>rule.max||(selected.qty-rule.min)%rule.step!==0)selected.qty=rule.min;
 return true;
}
function updateProductPhotoOrientation(image){
 const photo=image.closest('.coffee-product-photo');
 if(photo)photo.toggleAttribute('data-portrait-photo',image.naturalHeight>image.naturalWidth);
}
function showProduct({reveal}={}){
 if(!syncSelectedProduct())return;
 const {p,choice,qty:q}=selected,price=getDishPrice(p,p.options[choice]);
 const soldOut=window.merchantAdmin?.availability(p.id)==='soldOut';
 const purchaseLabel=soldOut?'今日售完':selected.temperaturePending?'請先選擇冰飲或熱飲':price===null?'價格待設定':orderButtonLabel()+' · '+money(q*price);
 const savedHeading=typeof p.detailOptionHeading==='string'?p.detailOptionHeading.trim():'';
 const optionHeading=savedHeading==='選擇口味或份量'?'':savedHeading;
 const comboText=window.RestoSkewers?.componentSummary(p,p.options[choice]?.name,menu);
 const bundle=window.menuBundleItems(p);
 const bundleContents=bundle.length?'<section class="product-content"><h3>套餐內容</h3><ul>'+
  bundle.map(({name,quantity})=>'<li>'+esc(name)+' × '+quantity+'</li>').join('')+'</ul></section>':'';
 const description=!comboText&&!bundle.length&&!p.contentPending&&p.desc?'<p class="product-content">'+esc(p.desc)+'</p>':'';
 const content=(comboText?'<p class="product-content">套餐內容：'+esc(comboText)+'</p>':description)+
  (p.contentPending?'<p class="product-content">套餐內容與價格待定</p>':'');
 const showTemperature=drinkToppings.beverage(p);
 const sharedColdPrice=showTemperature&&p.options.length>1&&p.options.every(option=>
  ['冰','冰飲',...drinkToppings.iceOptions].includes(option.name)&&getDishPrice(p,option)===price);
 const options=(optionHeading?'<h3 class="option-heading" id="product-options-heading">'+esc(optionHeading)+'</h3>':'')+
  '<div class="option-row" role="group" '+(optionHeading?'aria-labelledby="product-options-heading"':'aria-label="餐點規格"')+'>'+
  p.options.map((option,index)=>{
   if(sharedColdPrice&&index!==choice)return '';
   const amount=getDishPrice(p,option);
   const temperature=showTemperature&&drinkToppings.temperature(option.name);
   const icon=temperature?'<span class="drink-temperature-icon" data-temperature="'+temperature+'" aria-hidden="true">'+drinkToppings.temperatureIcons[temperature]+'</span>':'';
   const pressed=index===choice&&!selected.temperaturePending;
   const marker=temperature?' data-option-temperature="'+temperature+'"':'';
   return '<button class="'+(pressed?'selected':'')+'" aria-pressed="'+pressed+'"'+marker+' onclick="pickOpt('+index+')">'+
    '<span class="drink-option-label">'+icon+esc(sharedColdPrice?'冰':option.name)+'</span><small>'+(amount===null?'價格待設定':money(amount))+'</small></button>';
  }).join('')+'</div>'+
  (price===null&&!p.skewer?'<p class="price-location-note">價格可於「模板 → 餐點卡片」設定。</p>':'')+detailAdminControls(p);
 const details=bundleContents?'<div class="product-bundle-details"><div class="product-bundle-options">'+options+'</div>'+bundleContents+'</div>':options;
 const image=menuProductImage(p,p.options[choice].name);
 const detailSrc=image.src;
 const title='<div class="sheet-head"><h2>'+esc(p.name)+'</h2></div>';
 const photo='<img class="product-pic" onload="updateProductPhotoOrientation(this)" '+(image.cutout?'data-product-cutout ':'')+
  'style="background:'+p.color+';object-position:'+imagePosition(p)+';'+detailImageSize(p)+'" src="'+esc(detailSrc)+'" alt="'+esc(p.name)+'">';
 const serving=drinkServingControls(p,p.options[choice]),toppings=productDrinkToppings(p);
 const expanded=Boolean(serving||toppings||selected.noteEditing);
 const info=(window.priceEditor?.badgeMarkup(p)||'')+content+(window.RestoMealEditor?.categoryMarkup(p,esc)||'')+details+serving+toppings+productNoteField();
 const purchase='<div class="product-buy"><div class="product-buy-row"><div class="qty">'+
  '<button aria-label="減少" onclick="pickQty(-1)" '+(soldOut||q===(p.skewerConfig?.quantity.min||1)?'disabled':'')+'>'+icons('minus',15)+'</button>'+
  '<strong>'+q+'</strong><button aria-label="增加" onclick="pickQty(1)" '+(soldOut||q>=(p.skewerConfig?.quantity.max||99)?'disabled':'')+'>'+icons('plus',15)+'</button></div>'+
  '<button type="button" class="btn secondary product-buy-note" aria-expanded="'+selected.noteEditing+'" aria-controls="dish-note-field" onclick="toggleProductNote('+(!selected.noteEditing)+')">餐點備註</button></div>'+
  '<button type="button" class="btn primary product-buy-submit" onclick="addSelected()" '+(soldOut?'data-sold-out ':'')+(soldOut||price===null||selected.temperaturePending?'disabled':'')+'>'+purchaseLabel+'</button></div>';
 if(!stageMerchantUI||builder.isEditing()){
  openSheet(title+photo+info+purchase);
  window.CoffeeLive?.updateMini();
  refreshDrinkToppingTotal();
  return;
 }
 const previous=$('#dialog[open] .coffee-product-card');
 const sameDish=previous?.dataset.dish===p.id;
 const scrollTop=sameDish?previous.querySelector('.coffee-product-scroll').scrollTop:0;
 const previousHeight=sameDish&&reveal?previous.querySelector('.coffee-product-glass-panel').getBoundingClientRect().height:0;
 openSheet('<div class="coffee-product-card coffee-product-layout" data-dish="'+esc(p.id)+'"'+(expanded?' data-order-expanded':'')+'>'+
  title+'<div class="coffee-product-photo"><img class="coffee-product-photo-backdrop" src="'+esc(detailSrc)+'" alt="" aria-hidden="true">'+photo+'</div>'+
  '<div class="coffee-product-glass-panel"><div class="coffee-product-scroll" tabindex="0" aria-label="餐點內容">'+
  '<div class="coffee-product-info">'+info+'</div></div>'+purchase+'</div></div>',false,{preserveScroll:true});
 const scroll=$('.coffee-product-scroll');
 productPanelResize.disconnect();
 productPanelResize.observe(scroll.parentElement);
 scroll.scrollTop=scrollTop;
 window.CoffeeLive?.updateMini();
 paintProductDetail();
 refreshDrinkToppingTotal();
 const target=reveal&&scroll.querySelector(reveal);
 if(target){
  const panel=scroll.parentElement;
  const height=panel.getBoundingClientRect().height;
  const showField=()=>{
   if(!target.isConnected)return;
   const viewport=scroll.getBoundingClientRect(),field=target.getBoundingClientRect();
   if(field.top<viewport.top||field.height>viewport.height)scroll.scrollTop+=field.top-viewport.top-10;
   else if(field.bottom>viewport.bottom)scroll.scrollTop+=field.bottom-viewport.bottom+10;
  };
  if(previousHeight&&height>previousHeight&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
   panel.animate({height:[previousHeight+'px',height+'px']},{duration:220,easing:'ease-out'}).onfinish=showField;
  }else showField();
 }
}

function about(){openSheet('<div class="sheet-head"><div class="eyebrow">ABOUT THE SIMULATOR</div><h2>餐廳模擬器</h2></div><div class="offlineinfo"><p>餐點、金額、支付結果及管理人 → 訂單管理狀態均為示範。這台裝置會保存你的模版、點餐單與訂單。</p><div class="callout">管理人 → 訂單管理：查看與操作本機模擬訂單。接單、製作、取餐與退款狀態僅供展示，不代表真實金流或正式後端已連線。</div><h3>加入主畫面</h3><p>'+((window.SINGLEFILE||location.protocol==='file:')?'目前是單檔體驗版。安裝 PWA 請使用完整套件，以 HTTPS 或 localhost 開啟。':'在支援的瀏覽器選「安裝」或「加入主畫面」。iPhone／iPad 可從 Safari 的分享選單加入。首次載入完成後可離線重開。')+'</p>'+(window.canShowPwaInstall?.()?'<button type="button" class="btn primary" data-pwa-install>安裝 App</button>':'')+'</div>')}
function imagePosition(p){const f=p.imageFocal;return f&&Number.isFinite(f.x)&&Number.isFinite(f.y)?Math.max(0,Math.min(100,f.x))+'% '+Math.max(0,Math.min(100,f.y))+'%':(['pork','chicken','noodles','greens'].includes(p.id)?'78% 50%':'50% 50%')}
function dishImage(p,option){if(p.localImage)return p.localImage;return p.imageVariants?.[option||(category==='滷味與小菜'?'滷味':'油炸')]||p.img}
function menuProductImage(dish,option){
 const original=dishImage(dish,option);
 const cutout=Boolean(dish.productCutout&&original===dish.img);
 return {src:menuArt(cutout?dish.productCutout:original),cutout};
}
function filteredMenu(activeCategory=category,activeSubcategory=subcategory){const q=searchQuery.trim().toLocaleLowerCase();const carousel=window.CHAOXI_CAROUSEL,settings=carousel?.getSettings();const featured=new Set((settings?.order||[]).slice(0,settings?.count||0).map(id=>carousel.effective(id).id));return menu.filter(p=>window.merchantAdmin?.availability(p.id)!=='unlisted'&&(activeCategory==='新品'&&featured.has(p.id)||activeCategory==='全部'||activeCategory==='原版示範'&&p.demo||p.placements.some(x=>x.category===activeCategory&&(activeSubcategory==='全部'||x.subcategory===activeSubcategory)))&&(!q||[p.name,...p.options.map(o=>o.name),...p.placements.flatMap(x=>[x.category,x.subcategory,window.categoryDisplayName?.(x.category),window.subcategoryDisplayName?.(x.category,x.subcategory)])].join(' ').toLocaleLowerCase().includes(q)))}
function setSubcat(c,sectionName){
 if(!sectionName){
  subcategory=window.ChaoxiCategorySchema?.subcategoryKey(category,c)||c;
  menuExpanded=false;
  render();
  return;
 }
 const key=window.ChaoxiCategorySchema?.subcategoryKey(sectionName,c)||c;
 if(sectionFilters.get(sectionName)===key)sectionFilters.delete(sectionName);
 else sectionFilters.set(sectionName,key);
 const original=menuSectionElement(sectionName);
 const catalogCategory=window.RESTAURANT_CATALOG.categories.find(item=>item.name===sectionName);
 if(!original||!catalogCategory)return;
 original.outerHTML=menuSection(catalogCategory);
 const updated=menuSectionElement(sectionName);
 window.CoffeeCoverLayout.applyMenuObjectPositions(updated,builder.getCoverLayout()?.menuObjectPositions);
 const label=window.subcategoryDisplayName?.(sectionName,key)||key;
 const shared=document.querySelector('.catalog-shared-subcategories');
 if(shared&&category===sectionName){
  shared.innerHTML=menuSubcategories(catalogCategory,sectionFilters.get(sectionName),true);
  [...shared.querySelectorAll('.subfilters button')].find(button=>button.textContent===label)?.focus({preventScroll:true});
 }

}
function setSearch(q){const input=document.querySelector('#dish-search'),start=input?.selectionStart;searchQuery=q;menuExpanded=false;render();const fresh=document.querySelector('#dish-search');if(fresh){fresh.focus({preventScroll:true});if(start!==null)fresh.setSelectionRange(start,start)}}
function resetFilters(){category='全部';subcategory='全部';searchQuery='';menuExpanded=false;render()}
function menuExpansionControl(total,shown=MENU_PREVIEW_LIMIT){
 if(total<=MENU_PREVIEW_LIMIT)return '';
 const label=menuExpanded?'收合餐點':'再顯示 '+(total-shown)+' 道 · 共 '+total+' 道';
 return '<div class="load-more"><button id="menu-expansion" type="button" class="btn secondary" aria-controls="menu-dishes" aria-expanded="'+menuExpanded+'" onclick="toggleMenuExpansion()">'+label+'</button></div>';
}
function toggleMenuExpansion(){
 menuExpanded=!menuExpanded;
 render();
 if(menuExpanded){
  const grid=document.getElementById('menu-dishes');
  const dishes=grid?.querySelectorAll('.food');
  const start=Number(grid?.dataset.previewStart||0);
  const next=dishes?.[start+MENU_PREVIEW_LIMIT]||dishes?.[0];
  next?.querySelector('.visual')?.focus();
 }else{
  document.getElementById('menu-expansion')?.focus();
 }
}
function saveDishPrices(form){return window.priceEditor?.save(form)||false}
function exportMenu(){const payload={version:'1.2',mode:'simulation-only',exportedAt:new Date().toISOString(),categories:window.RESTAURANT_CATALOG.categories.map(c=>({...c,key:c.name,name:window.categoryDisplayName?.(c.name)||c.name})),dishes:menu.map(p=>({...p,categoryName:window.categoryDisplayName?.(p.cat)||p.cat,placements:p.placements.map(x=>({...x,categoryName:window.categoryDisplayName?.(x.category)||x.category})),options:p.options.map(o=>({...o,price:getDishPrice(p,o)}))}))};const url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='Chaoqi-Menu-v1.2.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}

if(customerPreview)window.showUlsCustomerPage=page=>{
 if(page!=="gift")window.CoffeeActivities?.closeFullscreen();
 if(!navItems.some(([id])=>id===page))return;
 void window.switchCoffeeLiveTab(page);
};
if(customerPreview&&window.frameElement?.ulsSelectDetail){
 window.showUlsProductDetail=(id,settings)=>{
  detailPreview=settings||{};
  item(id);
 };
 window.updateUlsProductDetail=settings=>{
  detailPreview=settings;
  paintProductDetail();
 };
 const selectProductLayer=event=>{
  if(!detailPreview||!$('#dialog')?.open)return;
  const layer=event.target.closest('[data-coffee-detail-layer]');
  if(!layer)return;
  event.preventDefault();
  event.stopImmediatePropagation();
  if(layer.dataset.coffeeDetailLayer==='note'){
   const empty=$('#dish-note-field');
   if(empty)empty.hidden=false;
  }
  window.frameElement.ulsSelectDetail(layer.dataset.coffeeDetailLayer);
 };
 document.addEventListener('click',selectProductLayer,true);
 let detailDrag;
 document.addEventListener('pointerdown',event=>{
  if(!detailPreview||!$('#dialog')?.open||!event.isPrimary||event.button!==0)return;
  const layer=event.target.closest('[data-coffee-detail-layer]');
  if(!layer)return;
  const key=layer.dataset.coffeeDetailLayer;
  const position=detailPreview.style?.layers?.[key]||{};
  detailDrag={layer,key,id:event.pointerId,startX:event.clientX,startY:event.clientY,x:position.x||0,y:position.y||0,recorded:false};
  window.frameElement.ulsSelectDetail(key);
  layer.focus({preventScroll:true});
  layer.setPointerCapture(event.pointerId);
  event.preventDefault();
 },true);
 document.addEventListener('pointermove',event=>{
  if(!detailDrag||event.pointerId!==detailDrag.id)return;
  if(!detailDrag.recorded&&(event.clientX!==detailDrag.startX||event.clientY!==detailDrag.startY)){
   window.frameElement.ulsBeginDetailMove?.(detailDrag.key);detailDrag.recorded=true;
  }
  const scale=$('#dialog').getBoundingClientRect().width/$('#dialog').offsetWidth||1;
  const x=Math.max(-200,Math.min(200,Math.round(detailDrag.x+(event.clientX-detailDrag.startX)/scale)));
  const y=Math.max(-250,Math.min(250,Math.round(detailDrag.y+(event.clientY-detailDrag.startY)/scale)));
  window.frameElement.ulsMoveDetail?.(detailDrag.key,x,y);
 },true);
 for(const type of ['pointerup','pointercancel','lostpointercapture'])
  document.addEventListener(type,event=>{if(event.pointerId===detailDrag?.id)detailDrag=null;},true);
 document.addEventListener('keydown',event=>{
  if((event.key==='Enter'||event.key===' ')&&!event.target.matches('button, input, select, textarea'))selectProductLayer(event);
  const delta={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[event.key];
  const layer=event.target.closest('[data-coffee-detail-layer]');
  if(!delta||!layer||event.target.matches('input,select,textarea,[contenteditable="true"]'))return;
  event.preventDefault();event.stopPropagation();
  const key=layer.dataset.coffeeDetailLayer;
  const position=detailPreview?.style?.layers?.[key]||{};
  const step=event.shiftKey?10:1;
  window.frameElement.ulsSelectDetail(key);
  window.frameElement.ulsBeginDetailMove?.(key);
  window.frameElement.ulsMoveDetail?.(key,Math.max(-200,Math.min(200,(position.x||0)+delta[0]*step)),
   Math.max(-250,Math.min(250,(position.y||0)+delta[1]*step)));
 },true);
}
const freeLayoutEditor=()=>window.frameElement?.ulsFreeLayoutEditor;
const freeLayoutSource=()=>freeLayoutEditor()?.positions??builder.getCoverLayout()?.freeObjectPositions;
let freeLayoutFrame=0;
function scheduleFreeLayout(){
 if(freeLayoutFrame)return;
 freeLayoutFrame=requestAnimationFrame(()=>{
  freeLayoutFrame=0;
  window.CoffeeCoverLayout.applyFreeObjectPositions(document,freeLayoutSource());
 });
}
new MutationObserver(scheduleFreeLayout).observe(document.body,{childList:true,subtree:true});
scheduleFreeLayout();
if(customerPreview){
 let freeDrag,freeSuppressClick=false;
 const freeTarget=event=>event.target.closest?.('button,a,img,h1,h2,h3,h4,p,small,strong,span,figure,label,select,option,time,article,section,aside,header,nav,div');
 const selectFreeObject=node=>{
  const editor=freeLayoutEditor(),selector=window.CoffeeCoverLayout.freeObjectSelector(node);
  if(!editor?.enabled||!selector||node.id==='device'||node.matches('[data-live-module]'))return null;
  document.querySelector('[data-uls-free-selected]')?.removeAttribute('data-uls-free-selected');
  node.setAttribute('data-uls-free-selected','');
  node.tabIndex=0;
  editor.selected=selector;
  editor.onSelect?.(selector,node.getAttribute('aria-label')||node.getAttribute('alt')||node.textContent?.trim().slice(0,35)||node.localName,node);
  return selector;
 };
 document.addEventListener('pointerdown',event=>{
  const editor=freeLayoutEditor();
  if(!editor?.enabled||!event.isPrimary||event.button!==0)return;
  if(event.target.closest('[data-ul-live-enter]'))return;
  if(window.frameElement?.ulsShopPhotoDrag&&event.target.closest('.cq-shop-card [data-shop-card-open]')&&!event.target.closest('strong,.cq-shop-card-intro'))return;
  const node=freeTarget(event),selector=node&&selectFreeObject(node);
  if(!selector)return;
  const point=editor.positions?.[selector]||{x:0,y:0};
  freeDrag={id:event.pointerId,node,selector,x:event.clientX,y:event.clientY,point,moved:false};
 },true);
 document.addEventListener('pointermove',event=>{
  if(!freeDrag||freeDrag.id!==event.pointerId)return;
  if(!freeDrag.moved&&Math.hypot(event.clientX-freeDrag.x,event.clientY-freeDrag.y)<4)return;
  if(!freeDrag.moved){
   freeLayoutEditor()?.onBeginMove?.(freeDrag.selector);
   freeDrag.node.setPointerCapture(event.pointerId);
  }
  freeDrag.moved=true;freeSuppressClick=true;
  event.preventDefault();
  const editor=freeLayoutEditor();
  const x=Math.max(-390,Math.min(390,Math.round(freeDrag.point.x+event.clientX-freeDrag.x)));
  const y=Math.max(-844,Math.min(844,Math.round(freeDrag.point.y+event.clientY-freeDrag.y)));
  freeDrag.node.style.translate=x+'px '+y+'px';
  editor?.onMove?.(freeDrag.selector,x,y);
 },true);
 for(const type of ['pointerup','pointercancel','lostpointercapture'])
  document.addEventListener(type,event=>{if(freeDrag?.id===event.pointerId)freeDrag=null;},true);
 document.addEventListener('click',event=>{
  if(!freeLayoutEditor()?.enabled)return;
  if(event.target.closest('[data-ul-live-enter]'))return;
  if(freeSuppressClick){freeSuppressClick=false;event.preventDefault();event.stopImmediatePropagation();}
 },true);
 document.addEventListener('keydown',event=>{
  const delta={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[event.key];
  const editor=freeLayoutEditor();
  if(!editor?.enabled||!delta||event.target.matches('input,textarea,select,[contenteditable="true"]'))return;
  const node=freeTarget(event),selector=node&&selectFreeObject(node);
  if(!selector)return;
  event.preventDefault();event.stopPropagation();
  const point=editor.positions?.[selector]||{x:0,y:0},step=event.shiftKey?10:1;
  editor.onBeginMove?.(selector);
  const x=Math.max(-390,Math.min(390,point.x+delta[0]*step));
  const y=Math.max(-844,Math.min(844,point.y+delta[1]*step));
  node.style.translate=x+'px '+y+'px';
  editor.onMove?.(selector,x,y);
 },true);
}
render();
void loadPickupBranches();



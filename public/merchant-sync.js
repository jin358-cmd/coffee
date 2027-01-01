/* Keep signed-in merchant edits and previews in step with the shared cloud draft. */
(() => {
 'use strict';
 if (new URLSearchParams(location.search).get('merchant-draft') === 'local') return;
 const store = 'jiaen-coffee';
 const session = window.CoffeeMerchantSession;
 if (!session) return;
 const fields = ['tpl','builder','taxonomyV148','mealCards','priceOverrides','drinkToppingPrices','drinkToppingVisibility','menuPhotoColumns'];
 const inMerchant = () => location.hash.startsWith('#merchant/');
 const snapshot = () => {
  const data = Object.fromEntries(fields.filter(key => state[key] !== undefined).map(key => [key, state[key]]));
  const admin = state.merchantAdmin || {};
  data.merchantAdmin = {shop:admin.shop,availability:admin.availability,drinkToppingProducts:admin.drinkToppingProducts};
  data.carousel = window.CHAOXI_CAROUSEL?.getSettings();
  return JSON.stringify(data);
 };
 const draftKey='jiaen-coffee.merchant-pending-draft.v1';
 let baseline = window.COFFEE_RESTORED_PENDING_DRAFT?.baseline??(window.COFFEE_MERCHANT_RELEASE ? snapshot() : null);
 let revision = (window.COFFEE_MERCHANT_CLOUD_DRAFT || window.COFFEE_PUBLISHED_RELEASE)?.revision;
 let pending = false, conflicted = window.COFFEE_PENDING_DRAFT_CONFLICT===true, checking = false, checkingSession = false, editorDirty = false;
 let lastWarning = '', failures=0, retryAt=0, timer=null, reloadRequested=false;
 const available=()=>navigator.onLine!==false&&!document.hidden&&Date.now()>=retryAt;
 const fail=()=>{failures++;retryAt=Date.now()+Math.min(300000,15000*2**Math.min(failures,4));};
 const recovered=()=>{failures=0;retryAt=0;};
 const warn = message => {
  if (lastWarning === message) return;
  lastWarning = message;
  if (typeof toast === 'function') toast(message);
 };
 // Capture a dirty revision before an attempted write, including when offline.
 function persistDraft(){
  if(!inMerchant()||!revision||baseline===null||conflicted||!session.authenticated(store)&&!window.COFFEE_MERCHANT_CLOUD_DRAFT)return true;
  const next=snapshot();
  if(next===baseline)return true;
  try{
   const previous=JSON.parse(localStorage.getItem(draftKey)||'null');
   if(previous?.revision&&previous.revision!==revision){conflicted=true;warn('本機有其他未同步版本，請核對後再發布。');return false;}
   // The local snapshot is independent of the published data.
   localStorage.setItem(draftKey,JSON.stringify({revision,baseline,data:JSON.parse(next),savedAt:new Date().toISOString()}));
   return true;
  }catch{warn('尚未確認本機草稿保存，請勿關閉頁面。');return false;}
 }
 window.CoffeePersistMerchantDraft=persistDraft;
 if(conflicted)warn('本機未同步草稿與雲端版本不同，已保留待核對。');
 // Unsaved controls can contain work not yet represented in state. Never discard them.
 document.addEventListener('input', event => {
  if (event.isTrusted && event.target.closest?.('.ul-studio')) editorDirty = true;
 });
 async function sync() {
  if (!available() || !inMerchant() || pending || checking || conflicted || !session.authenticated(store) || !revision || baseline === null) return;
  const next = snapshot();
  if (next === baseline) return;
  if(!persistDraft())return;
  pending = true;
  try {
   const response = await fetch('/api/uls-publish/draft', {
    method:'POST',credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(10000),
    headers:{'Content-Type':'application/json','X-Merchant-Store':store},
    body:JSON.stringify({baseRevision:revision,data:JSON.parse(next)})
   });
   const result = await response.json();
   if (response.status === 409) {
    conflicted = true;
    warn('雲端內容已更新，請先保存目前編輯，再重新整理。');
   } else if (!response.ok) {
    fail();warn('店家設定尚未同步雲端，請確認本機儲存狀態。');
   } else if(typeof result.revision==='string'&&result.revision){
    const oldRevision=revision;
    revision = result.revision;
    baseline = next;
    try{
     const saved=JSON.parse(localStorage.getItem(draftKey)||'null');
     if(saved?.revision===oldRevision){
      if(JSON.stringify(saved.data)===next)localStorage.removeItem(draftKey);
      else localStorage.setItem(draftKey,JSON.stringify({...saved,revision,baseline:next}));
     }
    }catch{}
    recovered();lastWarning = '';
   }else{
    fail();warn('雲端未提供有效版本回執，本機草稿保留。');

   }
  } catch {
   fail();warn('店家設定尚未同步雲端，請確認本機儲存狀態。');
  } finally { pending = false; }
 }
 async function refresh() {
  if (!available() || !inMerchant() || checking || pending || conflicted) return;
  if (!session.authenticated(store)) {
   if (!checkingSession) {
    checkingSession = true;
    try { await session.check(store); } catch {fail();} finally { checkingSession = false; }
   }
   if (!session.authenticated(store)) return;
  }
  // Entering the merchant area from a customer page must initialize from the
  // authenticated cloud data instead of continuing with the customer snapshot.
  if (baseline === null && reloadRequested) return;
  checking = true;
  try {
   const response = await fetch('/api/uls-publish/draft', {credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(10000),headers:{'X-Merchant-Store':store}});
   if (!response.ok) {fail();return;}
   const remote = await response.json();
   if (!remote?.revision) {fail();return;}
   recovered();
   if(baseline===null){
    // Do not loop-reload an offline page or overwrite open local edits.
    if(editorDirty||document.querySelector('dialog[open]'))return;
    try{if(sessionStorage.getItem('coffee-merchant-cloud-reload')===remote.revision)return;sessionStorage.setItem('coffee-merchant-cloud-reload',remote.revision);}catch{return;}
    reloadRequested=true;location.reload();return;
   }
   if (remote.revision === revision) return;
   // Do not replace local changes, an open editing dialog, or uncommitted ULS controls.
   if (snapshot() !== baseline || pending || editorDirty || document.querySelector('dialog[open]')) {
    warn('雲端菜單已更新，請先保存目前編輯，再重新整理查看。');
    return;
   }
   location.reload();
  } catch {fail();} finally { checking = false; }
 }
 async function tick(){
  clearTimeout(timer);
  persistDraft();
  if(available()){await sync();if(available())await refresh();}
  timer=setTimeout(()=>void tick(),Math.max(15000,Math.min(300000,retryAt-Date.now())));
 }
 function schedule(){clearTimeout(timer);timer=setTimeout(()=>void tick(),1000);}
 window.addEventListener('online',schedule);
 window.addEventListener('focus',schedule);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)schedule();});
 window.addEventListener('merchant-session-change',event=>{if(event.detail?.store===store&&event.detail.authenticated)schedule();});
 if(inMerchant())void tick();else schedule();
})();

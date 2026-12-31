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
 let baseline = window.COFFEE_MERCHANT_RELEASE ? snapshot() : null;
 let revision = (window.COFFEE_MERCHANT_CLOUD_DRAFT || window.COFFEE_PUBLISHED_RELEASE)?.revision;
 let pending = false, conflicted = false, checking = false, checkingSession = false, editorDirty = false;
 let lastWarning = '';
 const warn = message => {
  if (lastWarning === message) return;
  lastWarning = message;
  if (typeof toast === 'function') toast(message);
 };
 // Unsaved controls can contain work not yet represented in state. Never discard them.
 document.addEventListener('input', event => {
  if (event.isTrusted && event.target.closest?.('.ul-studio')) editorDirty = true;
 });
 async function sync() {
  if (!inMerchant() || pending || checking || conflicted || !session.authenticated(store) || !revision || baseline === null) return;
  const next = snapshot();
  if (next === baseline) return;
  pending = true;
  try {
   const response = await fetch('/api/uls-publish/draft', {
    method:'POST',credentials:'same-origin',cache:'no-store',
    headers:{'Content-Type':'application/json','X-Merchant-Store':store},
    body:JSON.stringify({baseRevision:revision,data:JSON.parse(next)})
   });
   const result = await response.json();
   if (response.status === 409) {
    conflicted = true;
    warn('雲端內容已更新，請先保存目前編輯，再重新整理。');
   } else if (!response.ok) {
    warn('店家設定尚未同步雲端，請檢查網路連線。');
   } else {
    revision = result.revision;
    baseline = next;
    lastWarning = '';
   }
  } catch {
   warn('店家設定尚未同步雲端，請檢查網路連線。');
  } finally { pending = false; }
 }
 async function refresh() {
  if (!inMerchant() || checking || pending || conflicted) return;
  if (!session.authenticated(store)) {
   if (!checkingSession) {
    checkingSession = true;
    try { await session.check(store); } catch {} finally { checkingSession = false; }
   }
   if (!session.authenticated(store)) return;
  }
  // Entering the merchant area from a customer page must initialize from the
  // authenticated cloud data instead of continuing with the customer snapshot.
  if (baseline === null) { location.reload(); return; }
  checking = true;
  try {
   const response = await fetch('/api/uls-publish/draft', {credentials:'same-origin',cache:'no-store',headers:{'X-Merchant-Store':store}});
   if (!response.ok) return;
   const remote = await response.json();
   if (!remote?.revision || remote.revision === revision) return;
   // Do not replace local changes, an open editing dialog, or uncommitted ULS controls.
   if (snapshot() !== baseline || pending || editorDirty || document.querySelector('dialog[open]')) {
    warn('雲端菜單已更新，請先保存目前編輯，再重新整理查看。');
    return;
   }
   location.reload();
  } catch {} finally { checking = false; }
 }
 setInterval(() => { void sync(); }, 1800);
 setInterval(() => { void refresh(); }, 6000);
 window.addEventListener('focus', () => { void refresh(); });
 window.addEventListener('merchant-session-change', event => {
  if (event.detail?.store === store && event.detail.authenticated) void refresh();
 });
 if (inMerchant()) void refresh();
})();

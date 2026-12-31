/* Real-provider map integration plus an explicitly labeled offline demo.
 * No location, camera, or network access on load.
 * configure({providerName, recipients, verified:true, streetsOnly:true,
 *   mount(container,{center,hideBusinessPOI:true}),
 *   search({query,center,radiusMeters:500,signal})})
 * mount returns {setMarkers(markers), destroy()}; search returns real records:
 * {id,name,latitude,longitude,sourceUrl,verified:true,isRestaurant:true,matchesQuery:true}.
 * Provider must filter matching records server-side and show only street labels,
 * no business POIs. setMarkers replaces all old markers using unique marker.label.
 * Configure only a reviewed adapter with disclosed actual coordinate recipients.
 */
(() => {
  'use strict';
  let mode = 'demo', listOnly = false, attractionsActive=false, attractionsPanel=null, attractionsLoading=null;
  let adapter = null, center = null, map = null, dialog, stream, timer, detector;
  let markerStyleDraft, shopCardDraft, previewShopId;
  let cardItem, cardCamera, cardTrigger, returnShopId;
  let disposeShopNavigation;
  let showCoupons=true, couponLookup=0, initialCamera=null;
  let cameraEpoch = 0;
  const qrAssetRoot=new URL('.',document.currentScript.src);
  let qrDecoderPromise;
  let results=[], sortMode='distance', radiusMeters=500, shopReturnFocus=null, shopHistory=false;
  let session = 0, searchAbort = null, mountAbort = null, busy = false;
  let resultsExpanded = false, selectedRestaurantId = null, shopBackPending = false, shopReturnSource = 'map', lastViewedMemoryId = null;
  const lastViewedKey=(window.RESTAURANT_STORAGE_KEY||'chaoxi.restaurant.simulator.v1.2')+'.lastViewedRestaurant.v1';
  const returnShopKey=lastViewedKey+'.mapReturn';
  let sharedShopId=new URLSearchParams(location.search).get('shop');
  const $ = selector => dialog.querySelector(selector);
  const icon = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M20 10c0 5-8 10-8 10S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></svg>';
  const navGlyph=path=>`<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
  const nearbyIcons={
    home:navGlyph('<path d="m3 10 9-7 9 7M5 9v12h14V9M10 21v-6h4v6"/>'),
    category:navGlyph('<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/>'),
    coupon:'<span class="cq-coupon-word" aria-hidden="true">券</span>',
    directions:navGlyph('<path d="m12 2 7 19-7-4-7 4 7-19Z"/>'),
    phone:navGlyph('<path d="M8 3H5a2 2 0 0 0-2 2 16 16 0 0 0 16 16 2 2 0 0 0 2-2v-3l-5-2-2 2a11 11 0 0 1-6-6l2-2-2-5Z"/>'),
    share:navGlyph('<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 10.5 6.8-4m-6.8 7 6.8 4"/>'),
    search:navGlyph('<circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 4 4"/>'),
    center:navGlyph('<circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/><path d="M12 3v3m0 12v3M3 12h3m12 0h3"/>'),
  };
  function status(message) { $('[data-map-status]').textContent = message; }
  function configured() { return adapter && adapter.verified === true && adapter.streetsOnly === true && adapter.providerName && adapter.recipients && typeof adapter.mount === 'function' && typeof adapter.search === 'function'; }
  function stopCamera() {
    cameraEpoch++;
    clearTimeout(timer); timer = null;
    if (stream) stream.getTracks().forEach(track => track.stop());
    stream = null;
    const video = dialog?.querySelector('video');
    if (video) { video.pause(); video.srcObject = null; }
    const focus=dialog?.querySelector('[data-qr-focus]');
    if(focus)focus.hidden=true;
  }
  function clearMap() {
    searchAbort?.abort(); searchAbort = null; mountAbort?.abort(); mountAbort = null; center = null;
    hideShopCard();
    map?.destroy?.(); map = null; initialCamera=null; couponLookup++;
    $('[data-map-result-panel]').hidden=true; results=[]; hideRestaurant(false); dialog.classList.remove('cq-map-ready');
    $('[data-map-canvas]').replaceChildren(); $('[data-map-canvas]').style.display=''; $('[data-map-results]').replaceChildren();
  }
  function cleanup() { attractionsPanel?.clear();attractionsActive=false; session++; stopCamera(); clearMap(); busy = false; }
  function makeDialog() {
    if (dialog) return;
    dialog = document.createElement('dialog'); dialog.id='coffee-map-dialog'; dialog.className = 'cq-map-dialog';
    dialog.setAttribute('aria-label', '餐廳地圖');
    dialog.setAttribute('tabindex', '-1'); dialog.setAttribute('autofocus', '');
    dialog.innerHTML = `<div class="cq-map-shell">
      <header class="cq-map-top">
        <div class="cq-map-search-tools">

          <form class="cq-map-search" role="search">
<button type="button" data-qr-open aria-label="掃描 QR Code" title="掃描 QR Code"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M3 3h6v6H3zM15 3h6v6h-6zM3 15h6v6H3zM15 15h3v3h3v3h-6zM12 3v3M3 12h3M12 9v6M9 12h6M18 12h3M12 18v3"/></svg></button>
            <label class="cq-sr-only" for="cq-map-query">搜尋店名或類型</label>
            <input id="cq-map-query" type="search" enterkeyhint="search" placeholder="搜尋店名或類型" maxlength="100" autocomplete="off">
            <button type="submit" aria-label="搜尋">${nearbyIcons.search}</button>
          </form>
          <label class="cq-nearby-coupon-toggle" title="顯示地圖優惠券標記"><input type="checkbox" role="switch" aria-label="顯示地圖優惠券標記" data-nearby-coupons>${nearbyIcons.coupon}</label>
        </div>
      </header>
      <section data-map-view class="cq-map-view" aria-label="餐廳地圖"><div data-map-canvas class="cq-map-canvas" aria-label="餐廳地圖"></div>
      <button type="button" data-nearby-center class="cq-nearby-center" aria-label="回到店家地圖中心" hidden>${nearbyIcons.center}</button><div class="cq-map-onboarding"><div class="cq-map-empty" data-map-empty>${icon}<h2>等待連接地圖服務</h2><p>尚未設定真實地圖來源。</p></div><div class="cq-map-location"><p data-map-brief>使用位置顯示附近街道及餐廳。</p><details><summary>位置使用說明</summary><p data-map-disclosure></p></details><button type="button" data-map-retry hidden>重試載入地圖</button></div></div><aside class="cq-map-feedback"><p data-map-status role="status" aria-live="polite"></p><p data-coupon-status role="status"></p></aside><aside data-map-result-panel class="cq-map-result-panel" aria-label="附近餐廳搜尋結果" hidden><button type="button" class="cq-map-results-toggle" data-map-results-toggle aria-expanded="false" aria-controls="cq-map-result-body"><span data-map-result-summary>搜尋結果</span><span data-map-results-action>展開店家</span></button><div id="cq-map-result-body" data-map-result-body class="cq-map-result-body" hidden><label class="cq-map-sort"><span class="cq-sr-only">排列方式</span><select data-map-sort><option value="distance">距離：近到遠</option><option value="rating">星級：高到低</option><option value="price">價格：低到高</option></select></label><label class="cq-map-range">搜尋半徑<select data-map-radius><option value="250">250 公尺</option><option value="500" selected>500 公尺</option><option value="1000">1 公里</option><option value="2000">2 公里</option></select></label><button type="button" class="cq-map-attractions-link" data-map-attractions aria-pressed="false">附近景點</button><p class="cq-map-data-note" data-map-sort-note>OSM 資料可能缺漏或過時，請確認營業。</p><ol data-map-results class="cq-map-results" aria-label="搜尋符合的餐廳"></ol></div></aside></section>
      <section class="cq-shop-card" aria-label="店家小卡" hidden>
        <header><span>店家簡介</span><div class="cq-shop-card-browse">
          <button type="button" data-shop-card-prev aria-label="上一家店">‹</button>
          <button type="button" data-shop-card-next aria-label="下一家店">›</button>
        </div><button type="button" data-shop-card-close aria-label="關閉店家小卡"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6 18 18M18 6 6 18"/></svg></button></header>
        <div class="cq-shop-card-scroll">
          <button type="button" data-shop-card-open>
            <span class="cq-shop-card-media" hidden><img alt="店家示意圖片"></span>
            <span class="cq-shop-card-type"></span>
            <strong></strong><span class="cq-shop-card-intro"></span><span class="cq-shop-card-address"></span><b aria-hidden="true">›</b>
          </button>
          <div class="coffee-live-slot cq-shop-live" data-shop-live hidden></div>
          <div class="cq-shop-card-actions" aria-label="店家快捷操作">
            <button type="button" data-shop-directions aria-label="導航" aria-expanded="false" aria-controls="cq-shop-navigation">${nearbyIcons.directions}<span>導航</span></button>
            <a data-shop-phone aria-label="致電">${nearbyIcons.phone}<span>致電</span></a>
            <button type="button" data-shop-share aria-label="分享" title="分享">${nearbyIcons.share}<span>分享</span></button>
          </div>
          <p data-shop-share-status role="status" hidden></p>
          <section class="cq-shop-card-coupons" hidden></section>
          <dl class="cq-shop-card-stats"></dl>
          <div class="cq-shop-card-details"></div>
        </div>
      </section>
      <section id="cq-shop-navigation" class="coffee-mini-map cq-navigation-panel" aria-label="店家導航" hidden>
        <header><strong data-shop-navigation-title>店家導航</strong><button type="button" class="btn secondary" data-shop-navigation-close aria-label="關閉店家導航">返回店家</button></header>
        <p data-mini-map-status role="status"></p>
        <div class="coffee-mini-map-actions">
          <button type="button" class="btn primary" data-mini-map-locate>從目前位置規劃</button>
          <button type="button" class="btn secondary" data-mini-map-sample>查看示範路線</button>
          <button type="button" class="btn primary" data-shop-follow hidden>開始導航</button>
        </div>
        <small>使用目前位置時，起訖座標會提供給 OpenStreetMap 路線服務。</small>
      </section>
      <button type="button" class="cq-map-restaurants-back" data-map-restaurants hidden>← 返回餐廳地圖</button><section data-attractions-view class="cq-attractions-view" aria-label="附近景點" hidden></section>
      <section data-restaurant-view class="cq-restaurant-view" role="dialog" aria-modal="true" aria-labelledby="cq-restaurant-name" hidden><header><span>餐廳資訊</span><button type="button" data-restaurant-back aria-label="返回地圖"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6 18 18M18 6 6 18"/></svg></button></header><div data-restaurant-content tabindex="-1"></div></section>
      <nav class="cq-map-bottom-nav" aria-label="功能選單" style="grid-template-columns:repeat(5,minmax(0,1fr))"><button type="button" data-map-nav="map" aria-current="page"><svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M20 10c0 5-8 10-8 10S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></svg><span data-ul-nav-label="map">地圖</span></button><button type="button" data-map-nav="menu"><span data-ul-nav-label="menu">菜單</span></button><button type="button" data-map-nav="activities"><span data-ul-nav-label="gift">活動</span></button><button type="button" data-map-nav="orders"><span data-ul-nav-label="receipt">訂單</span></button><button type="button" data-map-nav="account"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/></svg><span data-ul-nav-label="user">我的</span></button></nav>
      <section data-qr-view class="cq-qr-view" hidden><button type="button" data-qr-back aria-label="返回地圖" title="返回地圖"><span aria-hidden="true">←</span></button><h2 hidden>QR Code 設定</h2><div class="cq-qr-camera" hidden><video muted playsinline aria-label="QR Code 相機預覽"></video><div class="cq-qr-reticle" aria-hidden="true"></div><button type="button" data-qr-focus aria-label="點按畫面重新對焦" hidden></button><span data-qr-focus-marker aria-hidden="true" hidden></span></div><p data-qr-status role="status" aria-live="polite">尚未啟用相機。</p><button type="button" data-qr-retry hidden>重試相機</button><div data-qr-settings hidden><label class="cq-qr-upload">或選擇 QR Code 圖片（不會上傳）<input type="file" accept="image/*" data-qr-file></label><form data-qr-manual><label for="cq-qr-url">也可貼上菜單網址</label><input type="url" id="cq-qr-url" placeholder="https://…" required><button type="submit">檢查網址</button></form></div><div data-qr-confirm hidden><p data-qr-found class="cq-qr-found"></p><a data-qr-link target="_blank" rel="noopener noreferrer">開啟菜單</a></div></section>
    </div>`;
    document.body.append(dialog);
    window.CoffeeLive?.watch(dialog,paintLiveShops);
    $('[data-nearby-coupons]').onchange=event=>{
      showCoupons=event.target.checked;
      void refreshCouponShops();
    };
    function resetCamera(){
      hideShopCard(false,false);
      if(initialCamera)map?.restoreCamera?.(initialCamera);
      void search();
    }
    $('[data-nearby-center]').onclick=resetCamera;
    if(typeof ResizeObserver==='function'){
      const headerObserver=new ResizeObserver(syncViewport);
      headerObserver.observe($('.cq-map-top'));
      headerObserver.observe($('.cq-map-bottom-nav'));
    }
    $('.cq-map-canvas').addEventListener('click',event=>{
      if(!disposeShopNavigation&&!event.target.closest('.cq-map-marker, .maplibregl-ctrl'))hideShopCard();
    });
    $('[data-shop-card-close]').onclick=()=>hideShopCard(true);
    function browseShops(offset){
      const index=results.findIndex(item=>item.id===cardItem?.id);
      const next=results[index+offset];
      if(index>=0&&next)showShopCard(next,null);
    }
    $('[data-shop-card-prev]').onclick=()=>browseShops(-1);
    $('[data-shop-card-next]').onclick=()=>browseShops(1);
    let swipeStart;
    $('.cq-shop-card-scroll').addEventListener('touchstart',event=>{
      swipeStart=event.touches.length===1?event.touches[0]:null;
    },{passive:true});
    $('.cq-shop-card-scroll').addEventListener('touchend',event=>{
      const end=event.changedTouches[0];
      if(!swipeStart||!end)return;
      const dx=end.clientX-swipeStart.clientX,dy=end.clientY-swipeStart.clientY;
      swipeStart=null;
      if(Math.abs(dx)>65&&Math.abs(dx)>Math.abs(dy)*2)browseShops(dx<0?1:-1);
    },{passive:true});
    $('[data-shop-card-open]').onclick=()=>{
      const item=cardItem;
      if(!item)return;
      const storefront=shopWebsite(item);
      if(!item.home&&!item.demo&&!storefront)return;
      const trigger=cardTrigger;
      if(storefront&&item.id!=='chaoxi'){window.open(storefront.href,'_blank','noopener,noreferrer');return;}
      returnShopId=item.id;
      try{sessionStorage.setItem(returnShopKey,item.id);}catch{}
      hideShopCard(false,false);
      openRestaurant(item,'map',trigger);
    };
    setResultsExpanded(false);
    dialog.querySelectorAll('[data-map-mode]').forEach(button=>button.onclick=()=>{if(mode===button.dataset.mapMode)return;cleanup();mode=button.dataset.mapMode;open();});
    $('.cq-map-bottom-nav').addEventListener('click',event=>{
      const name=event.target.closest('[data-map-nav]')?.dataset.mapNav;
      if(!name||name==='menu'&&shopReturnSource==='menu'&&!$('[data-restaurant-view]').hidden&&!dialog.classList.contains('cq-external-storefront'))return;
      const frame=dialog.classList.contains('cq-external-storefront')?dialog.querySelector('[data-restaurant-content] iframe'):null;
      if(frame&&name!=='map'){
        setActiveNavigation(name);
        const send=()=>frame.contentWindow?.postMessage({type:'jiaen-shared-map-navigation',page:name},new URL(frame.src).origin);
        if(frame.dataset.ready==='true')send();
        else frame.addEventListener('load',send,{once:true});
        return;
      }
      window.setActiveBottomNav?.(({activities:'gift',orders:'receipt',account:'user'})[name]||name);
      hideRestaurant(true);
      if(name==='map'){void open();return;}
      stopCamera();dialog.close();
      const actions={menu:()=>window.goMenu?.(),activities:()=>window.showStoreActivities?.(),orders:()=>window.orders?.showOrders(),account:()=>window.showMemberAccount?.()};
      actions[name]?.();
    });
    $('[data-map-restaurants]').onclick=()=>open();
    $('[data-map-attractions]').onclick=()=>openNearbyAttractions();
    $('[data-restaurant-back]').onclick=()=>hideRestaurant(true);
    $('[data-map-results-toggle]').onclick=()=>setResultsExpanded(!resultsExpanded);
    $('#cq-map-query').addEventListener('focus',()=>{if(!listOnly)setResultsExpanded(false)});
    window.visualViewport?.addEventListener('resize',syncViewport);
    window.visualViewport?.addEventListener('scroll',syncViewport);
    window.addEventListener('resize',syncViewport);
    $('[data-map-sort]').onchange=event=>{sortMode=event.target.value;renderResults();};
    $('[data-map-radius]').onchange=event=>{radiusMeters=Number(event.target.value);updateRange();search();};
    dialog.addEventListener('cancel',event=>{
      if(disposeShopNavigation){event.preventDefault();closeShopNavigation(true);}
      else if(cardItem){event.preventDefault();hideShopCard(true);}
      else if(!$('[data-restaurant-view]').hidden){event.preventDefault();hideRestaurant(true);}
    });
    window.addEventListener('popstate',()=>{if(shopBackPending){shopBackPending=false;return;}if(!dialog.open)return;if(!$('[data-restaurant-view]').hidden){shopHistory=false;hideRestaurant(false);}else if(!$('[data-qr-view]').hidden){$('[data-qr-back]').onclick();}else{dialog.close();}});
    dialog.addEventListener('close', () => {
      if(dialog.open)return;
      showCoupons=true;couponLookup++;hideShopCard();attractionsPanel?.clear();attractionsActive=false;session++;stopCamera();mountAbort?.abort();searchAbort?.abort();busy=false;
    });
    $('.cq-map-search').addEventListener('submit', event => { event.preventDefault(); hideShopCard(); $('#cq-map-query').blur(); setResultsExpanded(true); search(); });
    $('[data-map-retry]').onclick = () => {open();};
    window.openQrSettings = () => {makeDialog();hideShopCard();leaveAttractions();if(!dialog.open)dialog.showModal();stopCamera();$('[data-map-view]').hidden=true;$('[data-qr-view]').hidden=false;dialog.classList.add('cq-scanning');$('.cq-qr-camera').hidden=true;$('[data-qr-settings]').hidden=false;$('[data-qr-retry]').hidden=true;$('[data-qr-confirm]').hidden=true;$('[data-qr-view] h2').hidden=false;qrStatus('選擇 QR Code 圖片或設定菜單網址。');};
    $('[data-qr-open]').onclick = () => {hideShopCard();leaveAttractions();$('[data-qr-settings]').hidden=true;$('.cq-qr-camera').hidden=false;$('[data-qr-view] h2').hidden=true; $('[data-map-view]').hidden = true; $('[data-qr-view]').hidden = false; dialog.classList.add('cq-scanning'); dialog.scrollTop=0; $('[data-qr-back]').focus(); camera(); };
    $('[data-qr-back]').onclick = () => { stopCamera(); dialog.classList.remove('cq-scanning'); $('[data-qr-view]').hidden = true; $('[data-map-view]').hidden = false; open(); $('[data-qr-open]').focus(); };
    $('[data-qr-retry]').onclick = camera;
    $('[data-qr-focus]').onclick = focusCamera;
    $('[data-qr-file]').onchange = readImage;
    $('[data-qr-manual]').onsubmit = event => { event.preventDefault(); presentURL($('#cq-qr-url').value, false); };
    document.addEventListener('visibilitychange', () => { if (document.hidden) { stopCamera(); if(dialog.open && !$('[data-qr-view]').hidden){ qrStatus('相機已暫停，返回後可重試。'); $('[data-qr-retry]').hidden=false; } } });
    window.addEventListener('pagehide',stopCamera);
  }
  function leaveAttractions(){
    attractionsActive=false;attractionsPanel?.clear();
    $('[data-attractions-view]').hidden=true;$('.cq-map-search-tools').hidden=false;
    $('[data-map-restaurants]').hidden=true;$('[data-map-attractions]').setAttribute('aria-pressed','false');
  }
  async function openNearbyAttractions(){
    makeDialog();
    if(attractionsActive&&dialog.open&&attractionsPanel)return attractionsPanel.context();
    cleanup();listOnly=false;dialog.classList.remove('cq-list-mode','cq-scanning','cq-readonly-menu','cq-demo-mode');
    attractionsActive=true;const activeSession=session;
    $('[data-map-view]').hidden=true;$('[data-qr-view]').hidden=true;$('[data-attractions-view]').hidden=false;$('.cq-map-search-tools').hidden=true;
    $('[data-map-restaurants]').hidden=false;$('[data-map-attractions]').setAttribute('aria-pressed','true');
    if(!dialog.open){dialog.showModal();dialog.focus({preventScroll:true});}syncViewport();
    try{
      if(!attractionsLoading)attractionsLoading=import(new URL('attractions-panel.mjs',qrAssetRoot).href).catch(error=>{attractionsLoading=null;throw error;});
      const {createAttractionsPanel}=await attractionsLoading;
      if(!dialog.open||!attractionsActive||session!==activeSession)return {status:'cancelled',list:[]};
      if(!attractionsPanel)attractionsPanel=createAttractionsPanel({host:$('[data-attractions-view]'),adapter:()=>adapter,active:()=>attractionsActive&&dialog.open});
      return attractionsPanel.context();
    }catch(error){if(attractionsActive&&dialog.open)$('[data-attractions-view]').textContent='景點模組暫時無法載入，請返回餐廳後重試。';return {status:'unavailable',list:[]};}
  }
  function paintMarkerStyle(){
    const style=window.CoffeeCoverLayout?.mapMarkerSettings(markerStyleDraft??window.builder?.getCoverLayout()?.mapMarkers);
    if(!dialog||!style)return;
    dialog.style.setProperty('--cq-map-shop-size',style.size+'px');
    dialog.style.setProperty('--cq-map-shop-border',style.border+'px');
  }
  function paintCouponStyle(){
    if(!dialog)return;
    const style=window.CoffeeCoverLayout?.shopCardSettings(shopCardDraft??window.builder?.getCoverLayout()?.shopCard);
    if(!style?.couponColor)return;
    const rgb=style.couponColor.slice(1).match(/../g).map(hex=>{
      const value=parseInt(hex,16)/255;
      return value<=.04045?value/12.92:((value+.055)/1.055)**2.4;
    });
    const luminance=.2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];
    dialog.style.setProperty('--cq-coupon-color',style.couponColor);
    dialog.style.setProperty('--cq-coupon-ink',luminance>.179?'#000':'#fff');
  }
  async function open() {
    makeDialog(); leaveAttractions(); if(!map)listOnly=false;dialog.classList.toggle('cq-list-mode',listOnly); dialog.classList.remove('cq-scanning'); dialog.classList.remove('cq-readonly-menu'); stopCamera();
    dialog.classList.add('cq-nearby-mode');
    $('.cq-map-search-tools').hidden=false;
    if(!dialog.open)showCoupons=true;
    $('[data-nearby-coupons]').checked=showCoupons;
    paintCouponStyle();
    paintMarkerStyle();
    $('[data-map-view]').hidden=false;$('[data-qr-view]').hidden=true;if(!map)$('[data-map-result-panel]').hidden=true;
    setActiveNavigation('map');
    dialog.classList.add('cq-demo-mode');$('.cq-map-range').hidden=true;
    $('#cq-map-query').placeholder='搜尋店名或類型';
    if(!dialog.open){
      // Native dialog focus must not target a text field or summon a mobile keyboard.
      dialog.showModal();
      dialog.focus({preventScroll:true});
    }
    syncViewport();
    void window.CoffeeLive?.refresh();
    if(map){$('.cq-map-onboarding').hidden=true;map.resize?.();void search();return;}
    $('.cq-map-onboarding').hidden=false;$('.cq-map-location').hidden=true;
    $('[data-map-empty]').hidden=false;
    $('[data-map-empty] h2').textContent='載入街道地圖';
    $('[data-map-empty] p').textContent='載入飯堂地址周邊街道。';
    $('[data-map-retry]').hidden=true;
    if(busy)return;
    const active=++session;busy=true;mountAbort=new AbortController();
    try{
      if(!configured())throw new Error('地圖服務尚未連接');
      center={...ChaoqiMapDemo.center};
      const instance=await adapter.mount($('[data-map-canvas]'),{center,signal:mountAbort.signal,example:true,hideBusinessPOI:true,onInteract:()=>{
        if(disposeShopNavigation)return;
        hideShopCard(false,false);setResultsExpanded(false);$('#cq-map-query').blur();
      }});
      if(active!==session||!dialog.open){instance.destroy?.();return;}
      map=instance;
      initialCamera=instance.captureCamera?.();
      $('[data-nearby-center]').hidden=false;
      $('.cq-map-onboarding').hidden=true;dialog.classList.add('cq-map-ready');
      void search();
    }catch(error){
      if(active!==session)return;
      $('[data-map-empty] h2').textContent='街道地圖暫時無法載入';
      $('[data-map-empty] p').textContent='載入原因：'+String(error?.message||'未知錯誤').replace(/([?&](?:token|key|access_token)=)[^&\s]+/gi,'$1[隱藏]').slice(0,220)+'。請重試；不會以虛構街區替代真實地圖。';
      $('.cq-map-location').hidden=false;$('[data-map-brief]').textContent='地圖尚未完成載入，餐廳圖釘暫不顯示。';
      $('.cq-map-location details').hidden=true;$('[data-map-retry]').hidden=false;
      listOnly=true;dialog.classList.add('cq-list-mode');
      $('[data-map-empty] h2').textContent='地圖暫時不可用，先看店家清單';
      $('[data-map-brief]').textContent='尚未顯示地圖。下方保留飯堂入口與既有示範店家，不代表目前定位或即時營業資訊；QR 圖片／網址仍可使用。';
      await search();setResultsExpanded(true);
      status('店家清單模式；可重試地圖，不會改用其他地圖供應商。');
    }finally{if(active===session)busy=false;}
  }
  function distance(a, b) {
    const rad = n => n * Math.PI / 180;
    const dlat = rad(b.latitude - a.latitude), dlon = rad(b.longitude - a.longitude);
    const h = Math.sin(dlat/2)**2 + Math.cos(rad(a.latitude))*Math.cos(rad(b.latitude))*Math.sin(dlon/2)**2;
    return 6371000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0,1-h)));
  }
  async function search() {
    if(mode==='demo'&&window.ChaoqiMapDemo){
      const query=$('#cq-map-query').value.trim().toLocaleLowerCase();
      const candidates=ChaoqiMapDemo.shops.filter(item=>
        !query||query==='餐廳'||`${item.name} ${item.type}`.toLocaleLowerCase().includes(query));
      if(!dialog.open)return;
      showNearbyResults(candidates);
      status(candidates.length?'':'目前沒有符合搜尋條件的店家。');
      void refreshCouponShops();
      return;
    }
    if (!configured()) { status('地圖與真實店家資料來源尚未設定，無法搜尋。'); return; }
    if (!center || !map) { status('請先同意位置說明並取得目前位置，再搜尋。'); return; }
    const query = $('#cq-map-query').value.trim();
    const searchRadius=radiusMeters;
    searchAbort?.abort(); map.setMarkers([]); results=[]; $('[data-map-results]').replaceChildren(); $('[data-map-result-panel]').hidden=true;
    void refreshCouponShops();
    if (!query) { status('請輸入餐廳名稱或「餐廳」。'); return; }
    const controller = new AbortController(); searchAbort = controller;
    const origin = {...center}; status('正在搜尋真實店家資料…');
    try {
      const records = await adapter.search({query, center:origin, radiusMeters:searchRadius, signal:controller.signal});
      if (controller.signal.aborted || !dialog.open) return;
      if (!Array.isArray(records)) throw new Error('Invalid search results');
      const ids = new Set();
      const matches = records.filter(item => {
        if (!item || item.verified !== true || item.isRestaurant !== true || item.matchesQuery !== true || !item.id || !item.name || !validURL(item.sourceUrl) || !Number.isFinite(item.latitude) || Math.abs(item.latitude)>90 || !Number.isFinite(item.longitude) || Math.abs(item.longitude)>180 || ids.has(item.id) || distance(origin,item)>searchRadius) return false;
        ids.add(item.id); return true;
      }).map(item => ({...item,distanceMeters:Math.round(distance(origin,item))})).sort((a,b)=>a.distanceMeters-b.distanceMeters||a.name.localeCompare(b.name,'zh-Hant')).map((item,index)=>({...item,label:String(index+1)}));
      results=matches;
      map.setMarkers(matches,(item,trigger)=>selectMapMarker(item,trigger));map.setSelected?.(selectedRestaurantId);
      $('[data-map-result-panel]').hidden=false;
      renderResults();
      status(matches.length ? '' : `${searchRadius} 公尺內暫無符合資料；不代表附近沒有餐廳。`);
      void refreshCouponShops();
    } catch { if (!controller.signal.aborted) status('公開 Overpass 店家資料查詢失敗或逾時，請稍後重試；此原型服務不保證可用性。'); }
  }
  function showNearbyResults(items){
    results=items;
    if(cardItem&&!items.some(item=>item.id===cardItem.id))hideShopCard(false,false);
    map?.setMarkers(results,(item,trigger)=>selectMapMarker(item,trigger));map?.setSelected?.(selectedRestaurantId);
    if(map)paintLiveShops();
    $('[data-map-result-panel]').hidden=false;renderResults();
    if(window.frameElement?.ulsPreviewState&&shopCardDraft)showPreviewShopCard();
    else if(dialog.classList.contains('cq-nearby-mode'))restoreShopCard();
  }
  function paintCouponShops(stores){
    for(const marker of dialog.querySelectorAll('.cq-map-marker[data-coupon-store]')){
      const previous=marker.querySelector('.cq-map-coupon-badge');
      if(!stores.has(marker.dataset.couponStore)){
        previous?.remove();
        marker.removeAttribute('aria-description');
      }else if(!previous){
        const ticket=document.createElement('span');
        ticket.className='cq-map-coupon-badge';
        ticket.setAttribute('aria-hidden','true');
        ticket.innerHTML=nearbyIcons.coupon;
        marker.querySelector('.cq-map-marker-badge').append(ticket);
        marker.setAttribute('aria-description','有店家優惠券');
      }
    }
  }
  async function refreshCouponShops(){
    const run=++couponLookup;
    const message=$('[data-coupon-status]');
    message.textContent='';
    paintCouponShops(new Set());
    if(!showCoupons||!dialog.open)return;
    const stores=[...new Set(results.map(item=>item.couponStoreId).filter(Boolean))];
    if(!stores.length)return;
    message.textContent='正在查詢店家優惠券…';
    const offers=await Promise.allSettled(stores.map(async store=>window.CoffeeCoupons.hasOffers(store)));
    if(run!==couponLookup||!showCoupons||!dialog.open)return;
    paintCouponShops(new Set(stores.filter((_,index)=>offers[index].status==='fulfilled'&&offers[index].value)));
    message.textContent=offers.some(offer=>offer.status==='rejected')?'部分店家的優惠券暫時無法查詢。':'';
  }
  function updateRange(){
    $('[data-map-radius]').value=String(radiusMeters);
    map?.setRadius?.(radiusMeters);
  }
  function setResultsExpanded(expanded) {
    resultsExpanded=Boolean(expanded);
    $('[data-map-result-body]').hidden=!resultsExpanded;
    $('[data-map-results-toggle]').setAttribute('aria-expanded',String(resultsExpanded));
    $('[data-map-results-action]').textContent=resultsExpanded?'收合店家':'展開店家';
    $('[data-map-result-panel]').classList.toggle('cq-results-expanded',resultsExpanded);
  }
  function syncViewport() {
    if(!dialog?.open)return;
    // Follow the visible viewport when a phone keyboard or browser toolbar resizes it.
    const viewport=window.visualViewport;
    if(viewport && Number.isFinite(viewport.height)) {
      dialog.style.setProperty('--cq-map-visible-height',`${viewport.height}px`);
      dialog.style.setProperty('--cq-map-viewport-top',`${viewport.offsetTop||0}px`);
    }
    if(dialog.classList.contains('cq-nearby-mode')){
      const shell=$('.cq-map-shell');
      shell.style.setProperty('--cq-nearby-header',$('.cq-map-top').offsetHeight+'px');
      shell.style.setProperty('--cq-nearby-footer',$('.cq-map-bottom-nav').offsetHeight+'px');
    }
    map?.resize?.();
    if(cardItem){paintShopCard();positionShopMarker(cardItem);}
  }
  function numeric(value){return typeof value==='number'&&Number.isFinite(value);}
  function referenceStats(item){
    const seed=[...String(item.id||item.name)].reduce((sum,char)=>sum+char.codePointAt(0),0);
    return {rating:numeric(item.rating)?item.rating:(4+(seed%8)/10).toFixed(1),
      price:numeric(item.price)?item.price:120+(seed%7)*30,
      ratingReference:item.demo===true||item.referenceStats===true||!numeric(item.rating),priceReference:item.demo===true||item.referenceStats===true||!numeric(item.price),
      distance:numeric(item.distanceMeters)?item.distanceMeters:Math.max(0,Math.round(distance(center||window.ChaoqiMapDemo?.center||item,item)))};
  }
  function renderResults(){
    const ordered=[...results].sort((a,b)=>{
      const field=sortMode==='rating'?'rating':sortMode==='price'?'price':null;
      if(field){const av=numeric(a[field])?a[field]:null,bv=numeric(b[field])?b[field]:null;
        if(av===null&&bv!==null)return 1;if(av!==null&&bv===null)return -1;
        if(av!==null&&bv!==null&&av!==bv)return field==='rating'?bv-av:av-bv;
      }
      return a.distanceMeters-b.distanceMeters||a.name.localeCompare(b.name,'zh-Hant');
    });
    $('[data-map-result-summary]').textContent=`${results.length} 家餐廳`;
    $('[data-map-sort-note]').textContent=sortMode==='distance'?'依直線距離排列；資料可能缺漏，請確認營業。':sortMode==='rating'?'未提供星級的店家排在最後，同分依距離排列。':'未提供價格的店家排在最後，同價依距離排列。';
    $('[data-map-sort-note]').hidden=false;
    if(mode==='demo'){
      $('[data-map-result-summary]').textContent=`${results.length} 家店家`;
      $('[data-map-sort-note]').textContent='';
      $('[data-map-sort-note]').hidden=true;
    }
    const list=$('[data-map-results]');list.replaceChildren();
    ordered.forEach(item=>{
      const li=document.createElement('li'),button=document.createElement('button'),badge=document.createElement('span'),copy=document.createElement('span'),name=document.createElement('strong'),meta=document.createElement('small');
      button.type='button';button.dataset.restaurantId=item.id;button.className='cq-result-button';button.setAttribute('aria-pressed',String(item.id===selectedRestaurantId));button.onclick=()=>selectMapMarker(item,button);
      badge.className='cq-map-marker';badge.textContent=item.label;name.textContent=item.name;
      const stats=referenceStats(item);
      meta.textContent=`${stats.ratingReference?'參考 ':''}★ ${stats.rating} · ${stats.priceReference?'參考 ':''}人均 NT$ ${stats.price} · ${stats.distance} 公尺`;
      copy.append(name,meta);button.append(badge,copy);li.append(button);list.append(li);
    });
  }
  function setActiveNavigation(name) {
    const bar=$('.cq-map-bottom-nav');
    const source=document.querySelector('#mobile-nav');
    const sourceButtons=source?.querySelectorAll('.mobilebar > button[data-ul-layer]');
    if(sourceButtons?.length){
      const targets={map:'map',menu:'menu',gift:'activities',receipt:'orders',user:'account'};
      const buttons=Array.from(sourceButtons,original=>{
        const button=original.cloneNode(true);
        button.removeAttribute('onclick');
        button.removeAttribute('data-map-tab');
        button.classList.remove('current');
        button.dataset.mapNav=targets[button.dataset.ulLayer];
        return button;
      });
      bar.replaceChildren(...buttons);
      const layout=window.builder?.getCoverLayout();
      const glass=key=>window.builder?.coverGlassValue(key);
      const height=window.CoffeeCoverLayout.navigationHeight(layout?.navButtons,glass('navGlassIconSize'),glass('navGlassHeight'),layout?.navLabels);
      bar.style.setProperty('--cq-nav-height',height+'px');
      bar.style.setProperty('--cq-nav-width',glass('navGlassWidth')+'%');
      bar.style.setProperty('--coffee-nav-icon-size',glass('navGlassIconSize')+'px');
      window.CoffeeCoverLayout.applyPanelSurface(bar,layout?.panelSurfaces?.['nav-panel']);
      window.CoffeeCoverLayout.applyNavButtons(bar,layout?.navButtons);
    }
    window.CoffeeCoverLayout?.applyNavLabels(bar,window.builder?.getCoverLayout()?.navLabels);
    bar.querySelectorAll('[data-map-nav]').forEach(button=>{if(button.dataset.mapNav===name)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');});
  }
  function lastViewedRestaurant() {
    let id=lastViewedMemoryId;try{id=window.localStorage?.getItem(lastViewedKey)||id;}catch{}
    return window.ChaoqiMapDemo?.shops.find(shop=>shop.id===id)||window.ChaoqiMapDemo?.shops.find(shop=>shop.home)||null;
  }
  function rememberRestaurant(item) {
    lastViewedMemoryId=item.id;
    try{window.localStorage?.setItem(lastViewedKey,item.id);}catch{}
  }
  function openLastViewedMenu() {
    const item=lastViewedRestaurant();
    if(!item||item.home)return false;
    makeDialog();leaveAttractions();stopCamera();
    if(!dialog.open)dialog.showModal();
    dialog.classList.remove('cq-scanning','cq-nearby-mode');dialog.classList.add('cq-readonly-menu');dialog.classList.add('cq-demo-mode');
    $('[data-qr-view]').hidden=true;$('[data-map-view]').hidden=false;
    setActiveNavigation('menu');syncViewport();openRestaurant(item,'menu');return true;
  }
  function restoreShopCard(){
    if(cardItem||!dialog.open)return;
    let id=returnShopId||sharedShopId;
    try{id||=sessionStorage.getItem(returnShopKey);}catch{}
    const item=results.find(shop=>shop.id===id);
    if(!item)return;
    returnShopId=null;
    sharedShopId=null;
    try{sessionStorage.removeItem(returnShopKey);}catch{}
    showShopCard(item,null);
  }
  function selectMapMarker(item,trigger){
    if(item.home){
      returnShopId=item.id;
      try{sessionStorage.setItem(returnShopKey,item.id);}catch{}
      hideShopCard(false,false);
      dialog.close();
      if(!window.openStorefrontFromMap?.())window.goMenu?.();
      return;
    }
    if(item.id==='chaoxi'&&shopWebsite(item)){
      returnShopId=item.id;
      try{sessionStorage.setItem(returnShopKey,item.id);}catch{}
      hideShopCard(false,false);
      openRestaurant(item,'map',trigger);
      return;
    }
    showShopCard(item,trigger);
  }
  function showShopCard(item,trigger){
    if(!dialog.open||!results.some(result=>result.id===item.id))return;
    if(!cardItem)cardCamera=map?.captureCamera?.();
    cardItem=item;
    cardTrigger=trigger;
    markSelectedRestaurant(item.id);
    if(!listOnly)setResultsExpanded(false);
    const card=$('.cq-shop-card');
    card.dataset.shopId=item.id;
    const index=results.findIndex(result=>result.id===item.id);
    $('[data-shop-card-prev]').disabled=index===0;
    $('[data-shop-card-next]').disabled=index===results.length-1;
    renderShopCard(item);
    paintLiveShops();
    window.CoffeeCoupons?.showOnCard($('.cq-shop-card-coupons'),item.couponStoreId,{
      compact:true,onWallet:()=>dialog.close(),
    }).then(()=>{
      if(cardItem===item){paintShopCard();positionShopMarker(item);}
    });
    card.style.animation=trigger?.isConnected||!card.hidden?'none':'';
    card.hidden=false;
    $('.cq-shop-card-scroll').scrollTop=0;
    paintShopCard();
    if(trigger?.isConnected&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
      const from=trigger.getBoundingClientRect(),to=card.getBoundingClientRect();
      if(from.width&&from.height&&to.width&&to.height){
        card.animate([
          {transform:`translate(${from.left+from.width/2-to.left-to.width/2}px, ${from.top+from.height/2-to.top-to.height/2}px) scale(${Math.max(.1,Math.min(1,from.width/to.width))}, ${Math.max(.1,Math.min(1,from.height/to.height))})`,opacity:.7,borderRadius:'50%'},
          {transform:'translate(0, 0) scale(1)',opacity:1,borderRadius:'18px'}
        ],{duration:420,easing:'cubic-bezier(.22,1,.36,1)'}).finished.catch(()=>{});
      }
    }
    positionShopMarker(item);
    if(trigger){
      const open=$('[data-shop-card-open]');
      (open.disabled?$('[data-shop-card-close]'):open).focus({preventScroll:true});
    }
  }
  function paintLiveShops(){
    if(!window.CoffeeLive)return;
    for(const marker of dialog.querySelectorAll('.cq-map-marker[data-live-store]')){
      const stream=window.CoffeeLive.get(marker.dataset.liveStore);
      const previous=marker.querySelector('.cq-live-marker-preview');
      if(!stream){
        previous?.remove();
        if(marker.dataset.liveBaseLabel){
          marker.setAttribute('aria-label',marker.dataset.liveBaseLabel);
          delete marker.dataset.liveBaseLabel;
        }
        marker.removeAttribute('data-live-active');
        continue;
      }
      if(previous?.dataset.cover===stream.cover)continue;
      previous?.remove();
      const preview=document.createElement('span');
      marker.dataset.liveBaseLabel ||= marker.getAttribute('aria-label');
      marker.setAttribute('aria-label',marker.dataset.liveBaseLabel+'，直播中');
      preview.className='cq-live-marker-preview';
      preview.dataset.cover=stream.cover;
      const image=document.createElement('img');
      image.src=stream.cover;
      image.alt='';
      const label=document.createElement('small');
      label.textContent='直播中';
      preview.append(image,label);
      marker.append(preview);
      marker.setAttribute('data-live-active','');
    }
    const slot=$('[data-shop-live]');
    const previous=slot.dataset.streams;
    const stream=window.CoffeeLive.get(cardItem?.liveStore||cardItem?.couponStoreId);
    window.CoffeeLive.fillSlot(slot,stream?[stream]:[],{compact:true});
    if(cardItem&&!$('.cq-shop-card').hidden&&slot.dataset.streams!==previous){
      paintShopCard();
      positionShopMarker(cardItem);
    }
  }
  function renderShopCard(item){
    closeShopNavigation();
    const directions=$('[data-shop-directions]');
    const hasLocation=numeric(item.latitude)&&numeric(item.longitude);
    const canPreview=hasLocation&&map?.setNavigation&&window.CoffeeNavigation;
    directions.disabled=!canPreview;
    directions.title=canPreview?'導航':hasLocation?'地圖暫時無法使用':'未提供地圖位置';
    directions.onclick=canPreview?()=>{
      const activeMap=map;
      const camera=activeMap.captureCamera();
      const panel=$('#cq-shop-navigation');
      panel.hidden=false;
      dialog.classList.add('cq-navigation-mode');
      panel.querySelector('[data-shop-navigation-title]').textContent=item.name;
      const status=panel.querySelector('[data-mini-map-status]');
      status.textContent=item.demo&&!item.home?'此店家為示範資料。':'請選擇路線起點。';
      panel.querySelector('[data-shop-navigation-close]').onclick=()=>closeShopNavigation(true);
      directions.setAttribute('aria-expanded','true');
      activeMap.resize?.();
      const stop=window.CoffeeNavigation.shop(panel,item,activeMap);
      disposeShopNavigation=()=>{
        stop();
        activeMap.resize?.();
        activeMap.restoreCamera(camera);
      };
      panel.querySelector('[data-shop-navigation-close]').focus({preventScroll:true});
    }:null;
    const phone=String(item.phone||'').replace(/[\s().-]/g,'');
    setShopLink($('[data-shop-phone]'),/^\+?\d{7,16}$/.test(phone)?'tel:'+phone:null,'致電','未提供電話');
    const shareStatus=$('[data-shop-share-status]');
    shareStatus.hidden=true;
    shareStatus.replaceChildren();
    $('[data-shop-share]').onclick=()=>shareShop(item,shareStatus);
    const main=$('[data-shop-card-open]');
    const canOpen=Boolean(item.home||item.demo||shopWebsite(item));
    main.disabled=!canOpen;
    main.querySelector('b').hidden=!canOpen;
    main.setAttribute('aria-label',canOpen?`前往${item.name}首頁`:item.name);
    const media=main.querySelector('.cq-shop-card-media');
    const photo=media.querySelector('img');
    media.hidden=!(item.demo&&item.photo);
    if(media.hidden)photo.removeAttribute('src');
    else photo.src=item.photo;
    const fictional=item.demo&&!item.home;
    const type=main.querySelector('.cq-shop-card-type');
    type.textContent=item.home?'':[fictional?'虛構店家':'',item.type].filter(Boolean).join(' · ');
    type.hidden=!type.textContent;
    main.querySelector('strong').textContent=item.name;
    const intro=main.querySelector('.cq-shop-card-intro');
    intro.textContent=item.tagline||item.address||'';
    intro.hidden=!intro.textContent;
    const stats=$('.cq-shop-card-stats');
    stats.replaceChildren();
    const reference=referenceStats(item);
    const facts=[
      [reference.ratingReference?'參考星級':fictional?'示意星級':'星級',`★ ${reference.rating}`],
      [reference.priceReference?'參考人均價格':fictional?'示意人均價格':'人均價格',`NT$ ${reference.price}`],
      [item.demo||item.storefrontUrl?'距測試中心':'距目前位置',`${reference.distance} m`]
    ];
    for(const [label,value] of facts){
      const fact=document.createElement('div');
      const term=document.createElement('dt');
      const detail=document.createElement('dd');
      term.textContent=label;
      detail.textContent=value;
      fact.append(term,detail);
      stats.append(fact);
    }
    const details=$('.cq-shop-card-details');
    details.replaceChildren();
    const hours=item.home?window.merchantAdmin?.getShopSettings()?.hours||item.openingHours:item.openingHours;
    const info=document.createElement('dl');
    info.className='cq-shop-card-contact';
    const row=document.createElement('div'),term=document.createElement('dt'),definition=document.createElement('dd');
    term.textContent='營業時間';
    definition.textContent=hours||'以店家公告為準';
    row.append(term,definition);
    info.append(row);
    details.append(info);
    const menuUrl=validURL(item.menuUrl);
    if(menuUrl){
      const link=document.createElement('a');
      link.className='cq-shop-card-menu-link';
      link.textContent='查看店家菜單';
      link.href=menuUrl.href;
      link.target='_blank';
      link.rel='noopener noreferrer';
      details.append(link);
    }
    const heading=document.createElement('h3');
    const description=document.createElement('p');
    heading.textContent=fictional?'店家特色 · 示意':'店家特色';
    description.textContent=item.description||item.tagline||item.type||'未提供';
    details.append(heading,description);
    if(fictional&&item.menu?.length){
      const heading=document.createElement('h3');
      const menu=document.createElement('ul');
      heading.textContent='招牌菜單 · 示意';
      for(const [name,price] of item.menu){
        const row=document.createElement('li');
        const amount=document.createElement('strong');
        amount.textContent=`NT$ ${price}`;
        row.append(name,amount);
        menu.append(row);
      }
      details.append(heading,menu);
    }
  }
  function setShopLink(link,href,text,missing){
    if(href)link.href=href;
    else link.removeAttribute('href');
    link.setAttribute('aria-disabled',String(!href));
    link.title=href?text:missing;
    link.setAttribute('aria-label',href?text:text+'（'+missing+'）');
  }
  async function shareShop(item,status){
    const url=validURL(item.storefrontUrl)??new URL(location.pathname,location.origin);
    if(!item.storefrontUrl){
      url.searchParams.set('view','nearby');
      url.searchParams.set('shop',item.id);
    }
    try{
      if(navigator.share){await navigator.share({title:item.name,url:url.href});return;}
      await navigator.clipboard.writeText(url.href);
      if(cardItem!==item)return;
      status.textContent='已複製店家連結。';
    }catch(error){
      if(error.name==='AbortError'||cardItem!==item)return;
      const link=document.createElement('a');
      link.href=url.href;
      link.textContent=url.href;
      status.replaceChildren(link);
    }
    status.hidden=false;
  }
  function paintShopCard(){
    if(!dialog?.open||!cardItem)return;
    const {width,height,x,y,transparency,actionWidth,actionHeight,actionColor,headerColor,banners}=window.CoffeeCoverLayout.shopCardSettings(shopCardDraft??window.builder?.getCoverLayout()?.shopCard);
    const card=$('.cq-shop-card');
    const shell=$('.cq-map-shell');
    const areaWidth=shell.clientWidth,areaHeight=shell.clientHeight;
    const navHeight=$('.cq-map-bottom-nav').offsetHeight;
    const geometry=window.CoffeeCoverLayout.shopCardGeometry({areaWidth,areaHeight,navHeight,width,height,x,y});
    for(const [key,value] of Object.entries(geometry)){
      card.style.setProperty('--cq-shop-card-'+key,value+'px');
    }
    card.style.setProperty('--cq-shop-card-alpha',1-transparency/100);
    card.style.setProperty('--cq-shop-action-width',actionWidth+'%');
    card.style.setProperty('--cq-shop-action-height',actionHeight+'px');
    card.toggleAttribute('data-action-color',!!actionColor);
    if(actionColor){const rgb=actionColor.match(/[a-f0-9]{2}/gi).map(value=>parseInt(value,16));card.style.setProperty('--cq-shop-action-ink',(rgb[0]*299+rgb[1]*587+rgb[2]*114)/1000>150?'#1e3d32':'#ffffff');}
    for(const [name,value] of [['--cq-shop-action-color',actionColor],['--cq-shop-header-color',headerColor]]){if(value)card.style.setProperty(name,value);else card.style.removeProperty(name);}
    const banner=$('[data-shop-card-open]');
    const image=banners[cardItem.id];
    const title=image?.title??cardItem.name;
    const intro=image?.intro??cardItem.tagline??'';
    const type=image?.type??(cardItem.home?'':[cardItem.demo?'虛構店家':'',cardItem.type].filter(Boolean).join(' · '));
    const address=image?.address??cardItem.address??'';
    banner.querySelector('.cq-shop-card-type').textContent=type;
    banner.querySelector('.cq-shop-card-type').hidden=!type;
    banner.querySelector('strong').textContent=title;
    banner.querySelector('.cq-shop-card-intro').textContent=intro;
    banner.querySelector('.cq-shop-card-intro').hidden=!intro;
    banner.querySelector('.cq-shop-card-address').textContent=address;
    banner.querySelector('.cq-shop-card-address').hidden=!address;
    banner.style.setProperty('--cq-shop-title-size',(image?.titleSize||19)+'px');
    banner.style.setProperty('--cq-shop-intro-size',(image?.introSize||12)+'px');
    banner.setAttribute('aria-label',banner.disabled?title:`前往${title}首頁`);
    if(image?.photo){
      banner.style.setProperty('--cq-shop-photo','url("'+image.photo+'")');
      banner.style.setProperty('--cq-shop-photo-x',image.photoX+'%');
      banner.style.setProperty('--cq-shop-photo-offset-x',(image.photoX-50)/2+'%');
      banner.style.setProperty('--cq-shop-photo-y',image.photoY+'%');
      banner.style.setProperty('--cq-shop-photo-width',image.photoWidth+'%');
      banner.style.setProperty('--cq-shop-photo-height',image.photoHeight+'px');
      banner.style.setProperty('--cq-shop-photo-scale',String(image.photoScale/100));
      banner.style.setProperty('--cq-shop-photo-shade',String(image.photoShade/100));
      banner.setAttribute('data-shop-photo-active','');
    }else{
      banner.removeAttribute('data-shop-photo-active');
      banner.style.removeProperty('--cq-shop-photo');
    }
  }
  function positionShopMarker(item){
    if(!map||listOnly||disposeShopNavigation)return;
    const card=$('.cq-shop-card');
    const top=Number.parseFloat(card.style.getPropertyValue('--cq-shop-card-top'));
    if(!Number.isFinite(top))return;
    const shell=$('.cq-map-shell').getBoundingClientRect();
    const canvas=$('[data-map-canvas]').getBoundingClientRect();
    const targetY=Math.max(canvas.top+16,shell.top+top-29);
    map.centerShop?.(item,{y:targetY-canvas.top-canvas.height/2});
  }
  function showPreviewShopCard(){
    if(!dialog?.open||$('[data-map-view]').hidden)return;
    const desired=results.find(shop=>shop.id===previewShopId);
    if(cardItem&&(!desired||cardItem===desired)){paintShopCard();return;}
    const item=desired||results.find(shop=>shop.home)||results[0];
    if(item)showShopCard(item,null);
  }
  function hideShopCard(restoreFocus=false,restoreCamera=true){
    closeShopNavigation();
    if(!cardItem)return;
    const card=$('.cq-shop-card'),target=restoreFocus&&cardTrigger?.isConnected?cardTrigger:null;
    if(target&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
      const from=card.getBoundingClientRect(),to=target.getBoundingClientRect();
      card.animate([
        {transform:'translate(0, 0) scale(1)',opacity:1,borderRadius:'18px'},
        {transform:`translate(${to.left+to.width/2-from.left-from.width/2}px, ${to.top+to.height/2-from.top-from.height/2}px) scale(${Math.max(.1,Math.min(1,to.width/from.width))}, ${Math.max(.1,Math.min(1,to.height/from.height))})`,opacity:.4,borderRadius:'50%'}
      ],{duration:300,easing:'cubic-bezier(.4,0,.8,1)'}).finished.catch(()=>{}).finally(()=>{if(!cardItem){card.hidden=true;card.style.animation='';}});
    }else{card.hidden=true;card.style.animation='';}
    markSelectedRestaurant(null);
    if(restoreCamera&&cardCamera)map?.restoreCamera?.(cardCamera);
    if(restoreFocus&&dialog.open){
      const focus=cardTrigger?.getClientRects().length?cardTrigger:$('[data-map-results-toggle]');
      focus.focus({preventScroll:true});
    }
    cardItem=cardCamera=cardTrigger=null;
  }
  function closeShopNavigation(focus=false){
    dialog.classList.remove('cq-navigation-mode');
    disposeShopNavigation?.();
    disposeShopNavigation=undefined;
    $('#cq-shop-navigation').hidden=true;
    const directions=$('[data-shop-directions]');
    directions.setAttribute('aria-expanded','false');
    if(focus)directions.focus({preventScroll:true});
  }
  function markSelectedRestaurant(id){
    selectedRestaurantId=id;
    map?.setSelected?.(id);
    dialog.querySelectorAll('[data-restaurant-id]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.restaurantId===id)));
  }
  function shopWebsite(item){
    return validURL(item.storefrontUrl)||validURL(item.website);
  }
  function openRestaurant(item,source='map',trigger=null){
    if(!dialog.open||(source==='map'&&!results.some(result=>result.id===item.id)))return;
    if(source==='map')rememberRestaurant(item);
    shopReturnSource=source;
    $('[data-restaurant-view]').setAttribute('aria-modal',String(source==='map'));
    markSelectedRestaurant(item.id);
    setResultsExpanded(false);
    if(item.home){
      dialog.close();
      if(!window.openStorefrontFromMap?.())window.goMenu?.();
      return;
    }
    shopReturnFocus=trigger?.isConnected?trigger:$('[data-map-results-toggle]');
    const content=$('[data-restaurant-content]');content.replaceChildren();
    if(item.id==='chaoxi'&&shopWebsite(item)){
      dialog.classList.add('cq-show-storefront','cq-external-storefront');
      const back=$('[data-restaurant-back]');
      back.setAttribute('aria-label','返回巢栖飯堂店家小卡');back.title='返回店家小卡';
      back.innerHTML='←';
      const title=document.createElement('h1');title.id='cq-restaurant-name';title.className='cq-sr-only';title.textContent=item.name;
      const frame=document.createElement('iframe');const embeddedUrl=new URL(shopWebsite(item).href);embeddedUrl.searchParams.set('embedded','shared-map');frame.src=embeddedUrl.href;frame.title=item.name+'店家頁面';frame.loading='eager';
      frame.addEventListener('load',()=>{frame.dataset.ready='true';});
      content.append(title,frame);
      setActiveNavigation('menu');
    }else if(source==='map'&&item.demo){
      const back=$('[data-restaurant-back]');back.setAttribute('aria-label','返回地圖');back.title='返回地圖';
      back.innerHTML='<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6 18 18M18 6 6 18"/></svg>';
      dialog.classList.add('cq-show-storefront');
      ChaoqiMapDemo.renderStorefront(content,item);
    }else{
      const back=$('[data-restaurant-back]');back.setAttribute('aria-label','返回地圖');back.title='返回地圖';
      back.innerHTML='<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6 18 18M18 6 6 18"/></svg>';
      renderRestaurantContent(content,item);
    }
    content.scrollTop=0;
    $('[data-restaurant-view]').hidden=false;
    $('[data-map-view]').inert=true;$('.cq-map-top').inert=true;
    dialog.classList.add('cq-show-restaurant');
    try{history.pushState({...history.state,cqRestaurant:item.id},'',location.href);shopHistory=true;}catch{shopHistory=false;}
    $('[data-restaurant-back]').focus({preventScroll:true});
  }
  function renderRestaurantContent(content,item){
    const title=document.createElement('h1');title.id='cq-restaurant-name';title.textContent=item.name;
    const reference=referenceStats(item);
    const intro=document.createElement('p');intro.className='cq-restaurant-intro';intro.textContent=`距離目前位置 ${reference.distance} 公尺`;
    const facts=document.createElement('dl');
    [[reference.ratingReference?'參考星級':'星級',`★ ${reference.rating}`],[reference.priceReference?'參考人均價格':'人均價格',`NT$ ${reference.price}`],['距離',`${reference.distance} 公尺`],['地址',item.address||'未提供'],['電話',item.phone||'未提供'],['營業時間',item.openingHours||'未提供']].forEach(([label,value])=>{const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=label;dd.textContent=value;facts.append(dt,dd);});
    const note=document.createElement('p');note.className='cq-restaurant-note';note.textContent='星級與人均價格如標示「參考」，為介面示意數值，並非真實評價或店家報價。距離依目前位置估算；請向店家確認營業資訊。';
    const links=document.createElement('div');links.className='cq-restaurant-links';
    [[item.website,'開啟店家官方網站'],[item.menuUrl,'開啟店家菜單'],[item.sourceUrl,'查看 OpenStreetMap 來源']].forEach(([href,label])=>{if(!validURL(href))return;const link=document.createElement('a');link.href=href;link.textContent=label;link.target='_blank';link.rel='noopener noreferrer';links.append(link);});
    content.append(title,intro,facts,note,links);
    if(item.demo){
      ChaoqiMapDemo.renderShop(content,item);
      const disclaimer=document.createElement('p');disclaimer.className='cq-readonly-notice';
      disclaimer.textContent='虛構店家示範，非真實菜單，不能下單。嘉恩咖啡購物袋不受影響。';
      content.prepend(disclaimer);
    }
  }
  function hideRestaurant(goBack){
    if(!dialog)return;
    const wasOpen=!$('[data-restaurant-view]').hidden;
    $('[data-restaurant-view]').hidden=true;
    $('[data-map-view]').inert=false;$('.cq-map-top').inert=false;
    dialog.classList.remove('cq-show-restaurant','cq-show-storefront','cq-external-storefront');
    $('[data-restaurant-content] iframe')?.remove();
    if(goBack&&shopHistory){shopHistory=false;shopBackPending=true;history.back();}
    if(listOnly)setResultsExpanded(true);
    const fromMenu=shopReturnSource==='menu';shopReturnSource='map';
    if(fromMenu){dialog.classList.remove('cq-readonly-menu');if(dialog.open)dialog.close();}
    else if(shopReturnFocus?.isConnected&&dialog.open)shopReturnFocus.focus({preventScroll:true});
    shopReturnFocus=null;
    if(wasOpen&&!fromMenu&&dialog.open)restoreShopCard();
  }
  function validURL(value) { try { const url=new URL(value); return ['http:','https:'].includes(url.protocol) && !url.username && !url.password ? url : null; } catch { return null; } }
  function qrStatus(message) { $('[data-qr-status]').textContent=message; }
  function presentURL(value, scanned) {
    $('[data-qr-confirm]').hidden=true;
    const url=validURL(value);
    if (!url) { qrStatus('只支援不含帳密的 http 或 https 菜單網址；未開啟此內容。'); return false; }
    stopCamera(); $('[data-qr-found]').textContent=url.href; $('[data-qr-link]').href=url.href;
    $('[data-qr-confirm]').hidden=false; qrStatus(scanned ? '已辨識 QR Code。' : '已檢查網址格式。'); return true;
  }
  function loadQrDecoder() {
    if(typeof window.jsQR==='function')return Promise.resolve(window.jsQR);
    if(qrDecoderPromise)return qrDecoderPromise;
    qrDecoderPromise=new Promise((resolve,reject)=>{
      const script=document.createElement('script');script.src=new URL('vendor/jsQR-1.4.0.js',qrAssetRoot);
      const timeout=setTimeout(()=>{script.remove();qrDecoderPromise=null;reject(new Error('decoder-timeout'));},12000);
      script.onload=()=>{clearTimeout(timeout);if(typeof window.jsQR==='function')resolve(window.jsQR);else{qrDecoderPromise=null;reject(new Error('decoder-unavailable'))}};
      script.onerror=()=>{clearTimeout(timeout);script.remove();qrDecoderPromise=null;reject(new Error('decoder-unavailable'))};document.head.append(script);
    });return qrDecoderPromise;
  }
  function pixelCanvas(image) {
    const width=image.videoWidth||image.naturalWidth||image.width,height=image.videoHeight||image.naturalHeight||image.height;
    if(!width||!height)return null;
    const ratio=Math.min(1,960/Math.max(width,height)),canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(width*ratio));canvas.height=Math.max(1,Math.round(height*ratio));
    canvas.getContext('2d',{willReadFrequently:true}).drawImage(image,0,0,canvas.width,canvas.height);return canvas;
  }
  async function getDetector() {
    if(detector)return detector;
    let native=null;
    try{if('BarcodeDetector' in window&&(await window.BarcodeDetector.getSupportedFormats()).includes('qr_code'))native=new window.BarcodeDetector({formats:['qr_code']})}catch{}
    if(!native)await loadQrDecoder();
    return detector={async detect(image){
      if(native){try{return await native.detect(image)}catch{native=null}}
      const decode=await loadQrDecoder(),canvas=pixelCanvas(image);if(!canvas)return [];
      const pixels=canvas.getContext('2d',{willReadFrequently:true}).getImageData(0,0,canvas.width,canvas.height);
      const result=decode(pixels.data,canvas.width,canvas.height,{inversionAttempts:'attemptBoth'});
      return result?.data?[{rawValue:result.data}]:[];
    }};
  }
  // Match the centered object-fit:cover viewport, rather than scanning unseen edges.
  function cameraFrame(video) {
    const vw=video.videoWidth, vh=video.videoHeight;
    const rect=video.getBoundingClientRect();
    if(!vw||!vh||!rect.width||!rect.height)return null;
    const scale=Math.max(rect.width/vw,rect.height/vh);
    const sw=rect.width/scale, sh=rect.height/scale;
    const canvas=document.createElement('canvas');
    const ratio=Math.min(1,960/Math.max(sw,sh));canvas.width=Math.max(1,Math.round(sw*ratio));canvas.height=Math.max(1,Math.round(sh*ratio));
    canvas.getContext('2d').drawImage(video,(vw-sw)/2,(vh-sh)/2,sw,sh,0,0,canvas.width,canvas.height);
    return canvas;
  }
  async function focusCamera(event) {
    const track=stream?.getVideoTracks?.()[0];
    if(!track)return;
    const rect=event.currentTarget.getBoundingClientRect();
    const x=Math.max(0,Math.min(1,(event.clientX-rect.left)/rect.width));
    const y=Math.max(0,Math.min(1,(event.clientY-rect.top)/rect.height));
    const marker=$('[data-qr-focus-marker]');
    marker.style.left=x*100+'%';marker.style.top=y*100+'%';marker.hidden=false;
    setTimeout(()=>{if(marker.isConnected)marker.hidden=true;},700);
    const modes=track.getCapabilities?.()?.focusMode||[];
    const focusMode=modes.includes('single-shot')?'single-shot':modes.includes('continuous')?'continuous':null;
    try{
      if(focusMode&&track.applyConstraints){
        await track.applyConstraints({advanced:[{focusMode,pointsOfInterest:[{x,y}]}]});
        qrStatus('已要求相機重新對焦，請將 QR Code 對準方框。');
        return;
      }
    }catch{/* Some mobile browsers use continuous autofocus without exposing focus controls. */}
    qrStatus('請將 QR Code 對準方框，相機會自動對焦。');
  }
  async function camera() {
    stopCamera(); const epoch=cameraEpoch, active=session;
    $('[data-qr-confirm]').hidden=true; $('[data-qr-retry]').hidden=true; $('[data-qr-settings]').hidden=true;
    if (!navigator.mediaDevices?.getUserMedia) { qrStatus('此環境無法使用相機。請使用支援相機的 HTTPS 瀏覽器。'); $('[data-qr-retry]').hidden=false; return; }
    qrStatus('正在等待相機授權…');
    try {
      // Called immediately in the QR button click, before any awaited operation.
      const pending=navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
      const acquired=await pending;
      if (epoch!==cameraEpoch || !dialog.open || $('[data-qr-view]').hidden || active!==session || document.hidden) { acquired.getTracks().forEach(track=>track.stop()); return; }
      stream=acquired; const video=$('video'); video.srcObject=stream;
      await video.play(); if(epoch!==cameraEpoch)return;
      $('[data-qr-focus]').hidden=false;
      let qr;
      try { qr=await getDetector(); }
      catch { if(epoch===cameraEpoch){stopCamera();qrStatus('QR 辨識元件未載入，請重試相機。');$('[data-qr-retry]').hidden=false;} return; }
      if(epoch!==cameraEpoch)return;
      qrStatus('請將 QR Code 放入鏡頭範圍。');
      let frames=0,errors=0;
      async function scan() {
        if (!stream || epoch!==cameraEpoch) return;
        try { const frame=cameraFrame(video); const codes=frame?await qr.detect(frame):[]; if (!stream || epoch!==cameraEpoch) return; if (codes.some(code=>presentURL(code.rawValue,true))) return; if(++frames%40===0)qrStatus('尚未辨識到 QR Code。請靠近、保持清晰、避免反光，或點按畫面對焦。'); } catch { if(++errors>=3){stopCamera();qrStatus('無法讀取掃描影像，請重試相機。');$('[data-qr-retry]').hidden=false;} }
        if (stream && epoch===cameraEpoch) timer=setTimeout(scan,350);
      }
      scan();
    } catch(error) {
      if(epoch!==cameraEpoch)return;
      stopCamera(); $('[data-qr-retry]').hidden=false;
      const reasons={NotAllowedError:'相機權限未獲允許。請在瀏覽器網站權限中允許相機後重試。',NotFoundError:'找不到可用相機。請連接相機後重試。',NotReadableError:'相機無法讀取，可能正被其他程式使用。請關閉其他相機程式後重試。',OverconstrainedError:'此裝置不支援要求的相機設定，請換一台裝置重試。',SecurityError:'瀏覽器安全設定禁止相機，請檢查網站權限。'};
      qrStatus(reasons[error?.name] || '無法啟動相機，請重試。');
    }
  }
  async function readImage(event) {
    stopCamera(); $('[data-qr-confirm]').hidden=true;
    const file=event.target.files?.[0]; if(!file)return;
    if(file.size>15*1024*1024) { qrStatus('圖片過大，請選擇 15 MB 以下圖片。'); return; }
    let bitmap,imageURL; const active=session, epoch=cameraEpoch;
    try { const qr=await getDetector(); if(typeof createImageBitmap==='function')bitmap=await createImageBitmap(file);else{imageURL=URL.createObjectURL(file);bitmap=await new Promise((resolve,reject)=>{const image=new Image();image.onload=()=>resolve(image);image.onerror=reject;image.src=imageURL;});} const codes=await qr.detect(bitmap); if(epoch!==cameraEpoch || active!==session || !dialog.open || $('[data-qr-view]').hidden)return; if(codes[0])presentURL(codes[0].rawValue,true); else qrStatus('圖片中未辨識到 QR Code，請換一張清晰圖片或貼上網址。'); }
    catch { if(epoch===cameraEpoch && active===session && dialog.open) qrStatus('此瀏覽器無法辨識此圖片。請使用手機內建掃描功能後貼上網址。'); }
    finally { bitmap?.close?.();if(imageURL)URL.revokeObjectURL(imageURL);event.target.value=''; }
  }
  window.openQrSettings=()=>{makeDialog();window.openQrSettings();};
  function installNav() {
    const nav=document.querySelector('#mobile-nav .mobilebar');
    if(dialog?.open)setActiveNavigation($('.cq-map-bottom-nav [aria-current]')?.dataset.mapNav||'map');
    if (!nav || nav.querySelector('[data-map-tab]')) return;
    const button=document.createElement('button'); button.type='button'; button.dataset.mapTab=''; button.innerHTML=icon+'地圖'; button.setAttribute('aria-label','開啟餐廳地圖'); button.onclick=open; nav.prepend(button);
  }
  window.ChaoqiMap=Object.freeze({open, openNearbyAttractions, openAttractionNumber:number=>attractionsPanel?.openNumber(number)||{status:'no_current_list',list:[]}, getAttractionContext:()=>attractionsPanel?.context()||{status:'not_visible',list:[]}, openLastViewedMenu, getLastViewedRestaurantId:()=>lastViewedRestaurant()?.id||null, configure(config) { if(dialog?.open)dialog.close(); if(dialog)cleanup();adapter=config; }, installNav,
    async decodeQrImage(image){return (await getDetector()).detect(image);},
    previewMarkerStyle(style){markerStyleDraft=style;paintMarkerStyle();},
    previewShopCard(style,shopId){shopCardDraft=style;previewShopId=shopId;paintCouponStyle();if(style)showPreviewShopCard();},
    getPreviewShopCardId(){return cardItem?.id||null;}
  });
  function init() { installNav(); if(new URLSearchParams(location.search).get('view')==='nearby'){
    if(adapter||document.readyState==='complete')void open();
    else window.addEventListener('load',open,{once:true});
  } else if(!window.COFFEE_APP_LAUNCH&&!document.body.matches('.coffee-menu-direct, .coffee-cover-view')&&lastViewedRestaurant()&&!lastViewedRestaurant().home)openLastViewedMenu(); const nav=document.getElementById('mobile-nav'); if(nav)new MutationObserver(installNav).observe(nav,{childList:true,subtree:true}); }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init); else init();
})();

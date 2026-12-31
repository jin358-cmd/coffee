import {coffeeActivities} from './coffee-activities-data.mjs?v=1.0.176';

const sheet = document.querySelector('#sheet');
const dialog = document.querySelector('#dialog');
const detailDialog = document.createElement('dialog');
detailDialog.className = 'coffee-activity-viewer';
detailDialog.setAttribute('aria-labelledby', 'coffee-activity-title');
document.body.append(detailDialog);
const dateFormat = new Intl.DateTimeFormat('zh-TW', {dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Taipei'});
const icons = {
  photo: '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="9" r="1.5"/><path d="m4 17 5-5 4 4 3-3 4 4"/>',
  smile: '<circle cx="12" cy="12" r="9"/><path d="M8.5 14a4 4 0 0 0 7 0M9 9h.01M15 9h.01"/>',
  send: '<path d="m22 2-8 20-4-8-8-4 20-8ZM10 14 22 2"/>',
  like: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z"/>',
};
const icon = name => '<svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+icons[name]+'</svg>';
let notices = '';
let photoPreview;
let fullscreenViewer;
let fullscreenFeedKey;
let fullscreenHost;
let activitiesPreview;
const fullscreenHash='#coffee-activities';
const portraitActivities=new Set([
  'strawberry-shortcake','ham-eggs-benedict','iced-matcha-latte',
  'butter-croissant','cappuccino','tiramisu',
]);
let displayPreview;

function activityDisplay(){
  return window.CoffeeCoverLayout.activityDisplayMode(displayPreview??window.builder?.getCoverLayout()?.activityDisplay);
}
function activities(){
  return [...window.CoffeeCoverLayout.storeActivitySettings(activitiesPreview??window.builder?.getCoverLayout()?.activities),...coffeeActivities];
}
const findActivity=id=>activities().find(activity=>activity.id===id);
function activityPhoto(activity,portrait=false){
  if(activity.id.startsWith('custom-')){
    const dish=menu.find(item=>item.id===activity.image);
    return dish?window.menuProductImage(dish).src:'photos/strawberry-shortcake-carousel.webp';
  }
  return 'photos/'+activity.image+(portrait&&portraitActivities.has(activity.image)?'-carousel.webp':'-menu.webp');
}

function getFullscreenViewer(){
  const feed=activities();
  const feedKey=JSON.stringify(feed);
  if(fullscreenViewer&&feedKey===fullscreenFeedKey)return fullscreenViewer;
  if(!window.StoreActivities)return null;
  fullscreenViewer?.destroy();
  fullscreenFeedKey=feedKey;
  if(!fullscreenHost){
    fullscreenHost=document.createElement('div');
    document.body.append(fullscreenHost);
    new MutationObserver(scheduleActivityElements).observe(fullscreenHost,{childList:true,subtree:true});
  }
  applyPhotoSettings();
  const reaction=data=>({mood:data.mood==null?(data.liked?3:null):data.mood-1,bookmarked:data.bookmarked===true});
  fullscreenViewer=window.StoreActivities.mount({
    host:fullscreenHost,hash:fullscreenHash,storeName:'嘉恩咖啡',logoUrl:'icons/icon-192.png',
    activities:feed.map(activity=>({
      id:activity.id,title:activity.title,time:activity.time,body:activity.description,alt:activity.title,
      image:activityPhoto(activity,true),
      menuItemId:activity.image,
    })),
    openProduct:id=>window.openProductFromLive?.(id,'返回活動'),
    productPreview:id=>window.getLiveOrderPreview?.(id),
    openDetails:(activity,button)=>detail(findActivity(activity.id),button,{preserveRoute:true}),
    openComments:(activity,button)=>detail(findActivity(activity.id),button,{preserveRoute:true,discussion:true}),
    openCoupons:showActivityCoupons,
    readCouponAvailability:()=>window.CoffeeCoupons?.hasClaimableOffers('jiaen-coffee'),
    mountLive:window.CoffeeLive?slot=>window.CoffeeLive.showActivitySlot(slot,true):undefined,
    shareUrl:activityUrl,
    readReaction:async id=>reaction(await requestActivity(id)),
    writeReaction:async(id,change)=>reaction(await requestActivity(id,Object.hasOwn(change,'mood')
      ?{type:'mood',value:change.mood===undefined?null:change.mood+1}:{type:'bookmark',active:change.bookmarked})),
  });
  return fullscreenViewer;
}

function showActivityCoupons(){
  window.openSheet('<section class="cq-shop-card-coupons coffee-activity-coupons" data-activity-fullscreen-coupons hidden></section>');
  dialog.classList.add('coffee-activity-coupon-dialog');
  dialog.addEventListener('close',()=>dialog.classList.remove('coffee-activity-coupon-dialog'),{once:true});
  const refresh=()=>void fullscreenViewer?.refreshCoupons();
  dialog.addEventListener('close',refresh,{once:true});
  void window.CoffeeCoupons?.showOnCard(sheet.querySelector('[data-activity-fullscreen-coupons]'),'jiaen-coffee',{
    showStatus:true,onClaim:refresh,
  });
}

function openActivities(content=notices,id){
  notices=content;
  const viewer=activityDisplay()==='fullscreen'?getFullscreenViewer():null;
  if(viewer){
    if(dialog.open)window.closeSheet();
    if(!location.hash.startsWith(fullscreenHash)||id)viewer.open(id);
  }else{
    fullscreenViewer?.close();
    list(content,id);
  }
}
function applyPhotoSettings(){
  const settings=window.CoffeeCoverLayout.activityPhotoSettings(photoPreview??window.builder?.getCoverLayout()?.activityPhoto);
  for(const [key,,,,,unit] of window.CoffeeCoverLayout.activityPhotoFields){
    detailDialog.style.setProperty('--activity-photo-'+key,settings[key]+unit);
    fullscreenHost?.style.setProperty('--activity-photo-'+key,settings[key]+unit);
  }
  const zoom=settings.zoom/100;
  detailDialog.style.setProperty('--activity-photo-zoom',zoom);
  fullscreenHost?.style.setProperty('--activity-photo-zoom',zoom);
  fullscreenHost?.style.setProperty('--activity-order-button-scale',settings.buttonSize/100);
  fullscreenHost?.style.setProperty('--activity-order-button-width',settings.buttonWidth/100);
  fullscreenHost?.toggleAttribute('data-activity-order-hidden',!settings.orderVisible);
  detailDialog.toggleAttribute('data-photo-mist',settings.fade>0&&settings.blur>0);
  scheduleActivityElements();
}
let activityLayoutRefresh=false;
function activityKeyboardTarget(node,enabled){
  if(enabled){
    if(!node.hasAttribute('data-uls-editor-tabstop')){
      node.dataset.ulsEditorTabstop=node.getAttribute('tabindex')??'';
      node.tabIndex=0;
    }
    node.setAttribute('aria-keyshortcuts','ArrowUp ArrowDown ArrowLeft ArrowRight');
  }else if(node.hasAttribute('data-uls-editor-tabstop')){
    const original=node.dataset.ulsEditorTabstop;
    if(original)node.setAttribute('tabindex',original);
    else node.removeAttribute('tabindex');
    node.removeAttribute('data-uls-editor-tabstop');
    node.removeAttribute('aria-keyshortcuts');
  }
}
function activityElementTranslation(key,x,y){
  if(key==='order')return 'calc(-1 * var(--activity-photo-orderX,50%) + '+x+'px) calc(var(--activity-photo-orderY,0px) + '+y+'px)';
  if(key==='orderButton')return 'calc(var(--activity-photo-buttonX,0px) + '+x+'px) calc(var(--activity-photo-buttonY,0px) + '+y+'px)';
  return x+'px '+y+'px';
}
function applyActivityElements(){
  const viewer=fullscreenHost?.querySelector('#activity-viewer');
  if(!viewer)return;
  const settings=window.CoffeeCoverLayout.activityPhotoSettings(photoPreview??window.builder?.getCoverLayout()?.activityPhoto);
  const editor=window.frameElement?.ulsActivityEditor;
  viewer.toggleAttribute('data-uls-activity-edit',Boolean(editor?.enabled));
  for(const [key,,selector] of window.CoffeeCoverLayout.activityElementSpecs){
    if(key.startsWith('card'))continue;
    const item=settings.elements[key];
    for(const node of viewer.querySelectorAll(selector)){
      node.dataset.ulsActivityKey=key;
      node.style.translate=activityElementTranslation(key,item.x,item.y);
      node.style.width=item.width?item.width+'px':'';
      node.style.height=item.height?item.height+'px':'';
      node.style.fontSize=item.fontSize?item.fontSize+'px':'';
      node.toggleAttribute('data-uls-selected',Boolean(editor?.enabled&&editor.selected===key));
      activityKeyboardTarget(node,Boolean(editor?.enabled));
    }
  }
  bindActivityDrag(viewer);
}
function bindActivityDrag(root){
  if(root.hasAttribute('data-uls-drag-bound'))return;
  root.dataset.ulsDragBound='true';
  root.addEventListener('pointerdown',event=>{
    const controls=window.frameElement?.ulsActivityEditor;
    const node=event.target.closest('[data-uls-activity-key]');
    if(!controls?.enabled||!node||!event.isPrimary||event.button!==0)return;
    const key=node.dataset.ulsActivityKey,initial=window.CoffeeCoverLayout.activityPhotoSettings(photoPreview??window.builder?.getCoverLayout()?.activityPhoto).elements[key];
    controls.selected=key;controls.onSelect?.(key);
    for(const other of root.querySelectorAll('[data-uls-selected]'))other.removeAttribute('data-uls-selected');
    node.setAttribute('data-uls-selected','');
    node.focus({preventScroll:true});
    event.preventDefault();event.stopPropagation();
    node.setPointerCapture(event.pointerId);
    const startX=event.clientX,startY=event.clientY;
    let recorded=false;
    const move=point=>{
      if(point.pointerId!==event.pointerId)return;
      const snap=controls.snap;
      const gridX=root.clientWidth/20,gridY=root.clientHeight/20;
      const bound=(value,min,max)=>Math.max(min,Math.min(max,Math.round(value)));
      let x=bound(initial.x+point.clientX-startX,-390,390),y=bound(initial.y+point.clientY-startY,-844,844);
      if(snap){x=bound(Math.round(x/gridX)*gridX,-390,390);y=bound(Math.round(y/gridY)*gridY,-844,844);}
      if(!recorded&&(x!==initial.x||y!==initial.y)){controls.onBeginMove?.();recorded=true;}
      for(const peer of root.querySelectorAll('[data-uls-activity-key="'+key+'"]'))peer.style.translate=activityElementTranslation(key,x,y);
      photoPreview={...photoPreview,elements:{...photoPreview?.elements,[key]:{...initial,x,y}}};
      controls.onMove?.(key,x,y);
    };
    const finish=point=>{
      if(point.pointerId!==event.pointerId)return;
      node.removeEventListener('pointermove',move);
      node.removeEventListener('pointerup',finish);
      node.removeEventListener('pointercancel',finish);
    };
    node.addEventListener('pointermove',move);
    node.addEventListener('pointerup',finish);
    node.addEventListener('pointercancel',finish);
  },true);
  root.addEventListener('click',event=>{
    if(window.frameElement?.ulsActivityEditor?.enabled&&event.target.closest('[data-uls-activity-key]')){
      event.preventDefault();event.stopImmediatePropagation();
    }
  },true);
  root.addEventListener('keydown',event=>{
    const delta={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[event.key];
    const controls=window.frameElement?.ulsActivityEditor;
    const node=event.target.closest('[data-uls-activity-key]');
    if(!delta||!controls?.enabled||!node||event.target.closest('input,textarea,select,[contenteditable="true"]'))return;
    event.preventDefault();event.stopPropagation();
    const key=node.dataset.ulsActivityKey;
    const initial=window.CoffeeCoverLayout.activityPhotoSettings(photoPreview??window.builder?.getCoverLayout()?.activityPhoto).elements[key];
    const step=event.shiftKey?10:1;
    const x=Math.max(-390,Math.min(390,initial.x+delta[0]*step));
    const y=Math.max(-844,Math.min(844,initial.y+delta[1]*step));
    if(x!==initial.x||y!==initial.y)controls.onBeginMove?.();
    controls.selected=key;
    controls.onSelect?.(key);
    for(const other of root.querySelectorAll('[data-uls-selected]'))other.removeAttribute('data-uls-selected');
    for(const peer of root.querySelectorAll('[data-uls-activity-key="'+key+'"]')){
      peer.style.translate=activityElementTranslation(key,x,y);
      peer.setAttribute('data-uls-selected','');
    }
    photoPreview={...photoPreview,elements:{...photoPreview?.elements,[key]:{...initial,x,y}}};
    controls.onMove?.(key,x,y);
  });
}
function applyCardElements(){
  const sheet=dialog.querySelector('#sheet');
  if(!sheet)return;
  const settings=window.CoffeeCoverLayout.activityPhotoSettings(photoPreview??window.builder?.getCoverLayout()?.activityPhoto);
  const editor=window.frameElement?.ulsActivityEditor;
  sheet.toggleAttribute('data-uls-activity-edit',Boolean(editor?.enabled));
  for(const [key,,selector] of window.CoffeeCoverLayout.activityElementSpecs){
    if(!key.startsWith('card'))continue;
    for(const node of sheet.querySelectorAll(selector)){
      const item=settings.elements[key];
      node.dataset.ulsActivityKey=key;
      node.style.translate=item.x+'px '+item.y+'px';
      node.style.width=item.width?item.width+'px':'';
      node.style.height=item.height?item.height+'px':'';
      node.style.fontSize=item.fontSize?item.fontSize+'px':'';
      node.toggleAttribute('data-uls-selected',Boolean(editor?.enabled&&editor.selected===key));
      activityKeyboardTarget(node,Boolean(editor?.enabled));
    }
  }
  bindActivityDrag(sheet);
}
function scheduleActivityElements(){
  if(activityLayoutRefresh)return;
  activityLayoutRefresh=true;
  requestAnimationFrame(()=>{activityLayoutRefresh=false;applyActivityElements();});
}
function highlightUlsElement(key){
  const editor=window.frameElement?.ulsActivityEditor;
  if(editor)editor.selected=key;
  applyActivityElements();
  applyCardElements();
}
function previewLayout({mode,photo,details,id,activities:custom}){
  if(!window.frameElement?.ulsPreviewState)return;
  displayPreview=mode;
  photoPreview=photo;
  activitiesPreview=custom;
  applyPhotoSettings();
  if(id&&mode==='fullscreen'){
    if(detailDialog.open)detailDialog.close();
    openActivities('',id);
    return;
  }
  if(details){
    if(id&&detailDialog.open&&id!==detailDialog.dataset.activityId)detailDialog.close();
    if(!detailDialog.open)detail(findActivity(id)||activities()[0],undefined,{preserveRoute:location.hash.startsWith(fullscreenHash)});
    else detailDialog.querySelector('.coffee-activity-panel').style.removeProperty('--activity-drag-height');
  }else{
    if(detailDialog.open)detailDialog.close();
    openActivities();
  }
}

function activityUrl(id) {
  const url = new URL(location.href);
  url.searchParams.delete('activity');
  if (id) url.searchParams.set('activity', id);
  if (id) url.hash = '';
  return url;
}

function activityCard(activity) {
  const {id,title,time,description}=activity;
  return '<article class="coffee-activity">'+
    '<a data-activity="'+id+'" href="'+esc(activityUrl(id).href)+'"><img src="'+esc(activityPhoto(activity))+'" alt="" loading="lazy">'+
    '<div><h3>'+esc(title)+'</h3><p class="coffee-activity-time">'+esc(time)+'</p><p>'+esc(description)+'</p><span class="coffee-activity-next" aria-hidden="true">&gt;</span></div></a></article>';
}

function list(content = notices, returnTo) {
  notices = content;
  if (new URL(location.href).searchParams.has('activity')) history.replaceState(history.state, '', activityUrl());
  const pageSize = 2;
  const pages = [];
  const feed=activities();
  for (let index=0;index<feed.length;index+=pageSize) {
    pages.push('<div class="coffee-activity-grid coffee-activity-page">'+
      feed.slice(index,index+pageSize).map(activityCard).join('')+'</div>');
  }
  window.openSheet('<div class="sheet-head"><h2>活動</h2></div>'+
    '<div class="coffee-live-slot" data-activity-live hidden></div>'+
    '<section class="cq-shop-card-coupons coffee-activity-coupons" data-activity-list-coupons hidden></section>'+
    '<div class="coffee-activity-carousel" role="region" aria-label="左右滑動瀏覽店家活動" tabindex="0">'+
    pages.join('')+'</div>'+(content?'<div class="ord-body">'+content+'</div>':''),true);
  window.showCoffeeSheetNav?.('gift');
  applyCardElements();
  void window.CoffeeCoupons?.showOnCard(sheet.querySelector('[data-activity-list-coupons]'),'jiaen-coffee',{showStatus:true});
  window.CoffeeLive?.showActivitySlot(sheet.querySelector('[data-activity-live]'));
  const track = sheet.querySelector('.coffee-activity-carousel');
  track.addEventListener('click', event => {
    const link = event.target.closest('[data-activity]');
    if (!link || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    event.preventDefault();
    detail(findActivity(link.dataset.activity), link);
  });
  track.addEventListener('keydown', event => {
    if (!['ArrowLeft','ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    track.scrollBy({left:track.clientWidth*(event.key==='ArrowLeft'?-1:1)});
  });
  if (returnTo) {
    const link = track.querySelector('[data-activity="'+returnTo+'"]');
    if (link) {
      const page = [...track.children].indexOf(link.closest('.coffee-activity-page'));
      track.scrollLeft = page*track.clientWidth;
      link.focus({preventScroll:true});
    }
  }
}
function showFavorites() {
  window.openSheet('<div class="sheet-head"><h2>我的收藏</h2></div><p role="status" data-favorite-status></p><div class="coffee-activity-grid"></div>',true);
  const grid = sheet.querySelector('.coffee-activity-grid');
  const status = sheet.querySelector('[data-favorite-status]');

  async function loadFavorites(returnId) {
    status.textContent = '正在載入收藏…';
    try {
      const {bookmarks} = await requestActivity('bookmarks');
      const saved = new Set(bookmarks);
      grid.innerHTML = activities().filter(activity => saved.has(activity.id)).map(activityCard).join('');
      status.textContent = saved.size?'':'目前還沒有收藏的活動。';
    } catch {
      grid.replaceChildren();
      status.textContent = '暫時無法載入收藏，請稍後再試。';
    }
    if (returnId && grid.isConnected && dialog.open) {
      (grid.querySelector('[data-activity="'+returnId+'"]')||sheet.querySelector('.sheet-head button'))?.focus({preventScroll: true});
    }
  }
  grid.addEventListener('click', event => {
    const link = event.target.closest('[data-activity]');
    if (!link || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    event.preventDefault();
    const id=link.dataset.activity;
    detail(findActivity(id), link, {onReturn:()=>loadFavorites(id)});
  });
  void loadFavorites();
}

function playLikeCelebration() {
  const layer = document.createElement('div');
  layer.className = 'coffee-like-celebration';
  layer.setAttribute('aria-hidden', 'true');
  layer.innerHTML = [
    ['large', '#ff7291', '#b3123e'],
    ['medium', '#ff9eb0', '#dc3154'],
    ['small', '#fc7177', '#b41431'],
  ].map(([size, bright, deep]) => {
    const gradient = 'coffee-like-'+size;
    return '<svg class="coffee-like-heart coffee-like-heart--'+size+'" viewBox="0 0 24 24">'+
      '<defs><linearGradient id="'+gradient+'" x2="75%" y2="100%"><stop stop-color="'+bright+'"/>'+
      '<stop offset="100%" stop-color="'+deep+'"/></linearGradient></defs>'+
      icons.like.replace('<path ', '<path fill="url(#'+gradient+')" ')+'</svg>';
  }).join('');
  const largest = layer.querySelector('.coffee-like-heart--large');
  largest.addEventListener('animationend', () => layer.remove(), {once: true});
  detailDialog.append(layer);
}

function activityApiUrl(path){
  const url = new URL('/api/coffee-activities/'+path,location.origin);
  const release = new URL(location.href).searchParams.get('release');
  if(release)url.searchParams.set('release',release);
  return url;
}
async function requestActivity(id, action) {
  const response = await fetch(activityApiUrl(id), action ? {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(action),
  } : {});
  if(response.status===404&&id.startsWith('custom-'))throw new Error('活動發布到雲端後即可使用互動。');
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || '活動操作未完成，請再試一次。');
  return data;
}

function enableSheetDrag(panel, content) {
  const header = panel.querySelector('.coffee-activity-sheet-head');
  const grip = header.querySelector('.coffee-activity-grip');
  const intro = content.querySelector('.coffee-activity-intro');
  let expanded = false;
  let drag;
  let dragged = false;

  function snap(full) {
    panel.style.removeProperty('--activity-drag-height');
    setState(full);
  }
  function setState(full) {
    expanded = full;
    panel.toggleAttribute('data-full-height', full);
    grip.setAttribute('aria-expanded', String(full));
    grip.setAttribute('aria-label', full?'縮小活動卡片':'展開活動卡片');
    content.tabIndex = full?0:-1;
    intro.tabIndex = full?-1:0;
  }

  header.addEventListener('pointerdown', event => {
    const control = event.target.closest('button');
    if (!event.isPrimary || event.button!==0 || (control && control!==grip)) return;
    drag = {pointer:event.pointerId,y:event.clientY,height:panel.offsetHeight};
    dragged = false;
    (control||header).setPointerCapture(event.pointerId);
  });
  header.addEventListener('pointermove', event => {
    if (drag?.pointer!==event.pointerId) return;
    const delta = event.clientY-drag.y;
    if (!dragged && Math.abs(delta)<8) return;
    dragged = true;
    panel.dataset.dragging = '';
    const available=detailDialog.clientHeight;
    const height=Math.max(Math.min(165,available),Math.min(available,drag.height-delta));
    const ratio=height/available;
    panel.style.setProperty('--activity-drag-height',ratio*100+'%');
    setState(ratio>=.97);
  });
  function finishDrag(event) {
    if (drag?.pointer!==event.pointerId) return;
    drag = null;
    delete panel.dataset.dragging;
    if(event.type==='pointercancel'||expanded)snap(expanded);
  }
  header.addEventListener('pointerup', finishDrag);
  header.addEventListener('pointercancel', finishDrag);
  grip.addEventListener('click', event => {
    if (!event.detail || !dragged) snap(!expanded);
  });
  grip.addEventListener('keydown', event => {
    if (!['ArrowUp','ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    snap(event.key==='ArrowUp');
  });
  const title=intro.querySelector('h2');
  title.tabIndex=0;
  title.setAttribute('role','button');
  title.setAttribute('aria-label','展開完整活動內容');
  title.addEventListener('click',()=>{if(!expanded)snap(true);});
  title.addEventListener('keydown',event=>{if(!expanded&&['Enter',' '].includes(event.key)){event.preventDefault();snap(true);}});
  snap(false);
  return () => snap(true);
}

const commentEmojis = ['😊','❤️','😍','😋','☕','🍰','👍','🎉'];
const activityAvatar = '<img class="coffee-comment-avatar" src="icons/cafe/member.svg" alt="">';

function openCommentPhoto(thumbnail, trigger) {
  const viewer = document.createElement('dialog');
  viewer.className = 'coffee-comment-photo-viewer';
  viewer.setAttribute('aria-label', '留言附圖');
  viewer.innerHTML = '<form method="dialog"><button type="submit" aria-label="關閉照片">×</button></form>'+
    '<img alt="留言附圖"><p role="status" hidden>照片暫時無法載入。</p>';
  const image = viewer.querySelector('img');
  image.addEventListener('error', () => {
    image.hidden = true;
    viewer.querySelector('p').hidden = false;
  });
  image.src = thumbnail.currentSrc || thumbnail.src;
  viewer.addEventListener('close', () => {
    viewer.remove();
    if (detailDialog.open) trigger.focus({preventScroll: true});
  }, {once: true});
  viewer.addEventListener('click', event => {
    if (event.target === viewer) viewer.close();
  });
  detailDialog.append(viewer);
  viewer.showModal();
}

async function prepareCommentPhoto(file) {
  if (!file.type.startsWith('image/')||file.size>12*1024*1024) throw new Error('請選擇 12 MB 以內的圖片。');
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const canvas = document.createElement('canvas');
    const scale = Math.min(1,640/Math.max(img.naturalWidth,img.naturalHeight));
    canvas.width = Math.max(1,Math.round(img.naturalWidth*scale));
    canvas.height = Math.max(1,Math.round(img.naturalHeight*scale));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(img,0,0,canvas.width,canvas.height);
    for (const quality of [.75,.5,.3]) {
      const data = canvas.toDataURL('image/jpeg',quality).split(',')[1];
      if (data?.length<=100000) return data;
    }
    throw new Error('這張圖片壓縮後仍過大，請選擇其他圖片。');
  } finally {
    URL.revokeObjectURL(url);
  }
}

const activityMoods = [
  {label:'很不喜歡', face:'😞', color:'#aa4252', tint:'#f7e7eb'},
  {label:'不太喜歡', face:'🙁', color:'#a35334', tint:'#f9e9e2'},
  {label:'普通', face:'😐', color:'#73622c', tint:'#f7f0d9'},
  {label:'喜歡', face:'🙂', color:'#2b6b50', tint:'#e7f2e9'},
  {label:'很喜歡', face:'😍', color:'#a42654', tint:'#f9e5ed'},
];

function showMoodPicker(value, trigger, saveMood) {
  const picker = document.createElement('dialog');
  picker.className = 'coffee-mood-picker';
  picker.setAttribute('aria-labelledby', 'coffee-mood-title');
  picker.innerHTML = '<form><h2 id="coffee-mood-title">你覺得這個活動怎麼樣？</h2>'+
    '<div class="coffee-mood-preview"><span data-face aria-hidden="true"></span><strong data-mood-label></strong></div>'+
    '<label class="coffee-mood-slider"><span>滑動選擇心情</span>'+
      '<input type="range" min="1" max="5" step="1" value="'+(value??3)+'"></label>'+
    '<div class="coffee-mood-ticks">'+activityMoods.map(({face,label},index)=>
      '<button type="button" data-mood-value="'+(index+1)+'" aria-label="'+label+'">'+face+'</button>').join('')+'</div>'+
    '<p class="coffee-mood-error" role="alert" hidden></p>'+
    '<div class="coffee-mood-actions">'+(value!==null?'<button type="button" class="coffee-mood-remove" data-mood-remove>移除評價</button>':'')+
      '<button type="button" class="btn secondary" data-mood-cancel>取消</button>'+
      '<button type="submit" class="btn primary">確認</button></div></form>';
  const form=picker.querySelector('form');
  const slider=picker.querySelector('input');
  const face=picker.querySelector('[data-face]');
  const output=picker.querySelector('[data-mood-label]');
  const error=picker.querySelector('[role=alert]');
  const ticks=[...picker.querySelectorAll('[data-mood-value]')];
  const controls=[...form.elements];
  let saving=false;
  const dismiss=()=>picker.close();

  function paint() {
    const level=Number(slider.value);
    const {label,face:emoji,color,tint}=activityMoods[level-1];
    face.textContent=emoji;
    output.textContent=label;
    slider.setAttribute('aria-valuetext', label);
    picker.style.setProperty('--mood-color', color);
    picker.style.setProperty('--mood-tint', tint);
    for(const tick of ticks)tick.setAttribute('aria-pressed', String(Number(tick.dataset.moodValue)===level));
  }
  async function confirm(level) {
    if(saving)return;
    saving=true;
    for(const control of controls)control.disabled=true;
    error.hidden=true;
    const message=await saveMood(level);
    if(!picker.open)return;
    if(!message){
      dismiss();
      return;
    }
    saving=false;
    for(const control of controls)control.disabled=false;
    error.textContent=message;
    error.hidden=false;
    slider.focus();
  }
  slider.addEventListener('input',paint);
  for(const tick of ticks)tick.addEventListener('click',()=>{
    slider.value=tick.dataset.moodValue;
    paint();
  });
  form.addEventListener('submit', event=>{
    event.preventDefault();
    void confirm(Number(slider.value));
  });
  picker.querySelector('[data-mood-cancel]').addEventListener('click',dismiss);
  picker.querySelector('[data-mood-remove]')?.addEventListener('click',()=>void confirm(null));
  picker.addEventListener('cancel',event=>{if(saving)event.preventDefault();});
  detailDialog.addEventListener('close',dismiss,{once:true});
  picker.addEventListener('close',()=>{
    detailDialog.removeEventListener('close',dismiss);
    picker.remove();
    if(detailDialog.open&&trigger.isConnected)trigger.focus({preventScroll:true});
  },{once:true});
  document.body.append(picker);
  paint();
  picker.showModal();
  slider.focus();
}

function detail(activity, returnTo, {onReturn,preserveRoute=false,discussion=false}={}) {
  const {id,title,time,description,details,priceText}=activity;
  if(!preserveRoute)history.replaceState(history.state, '', activityUrl(id));
  const photoSrc = esc(activityPhoto(activity,true));
  applyPhotoSettings();
  detailDialog.dataset.activityId=id;
  detailDialog.toggleAttribute('data-discussion',discussion);
  detailDialog.toggleAttribute('data-half-sheet',preserveRoute);
  const orderable=menu.some(dish=>dish.id===activity.image);
  const photoMarkup='<img class="coffee-activity-photo" src="'+photoSrc+'" alt="'+esc(title)+'">';
  detailDialog.innerHTML='<div class="coffee-activity-photo-frame">'+
    '<img class="coffee-activity-photo-backdrop" src="'+photoSrc+'" alt="" aria-hidden="true"><div class="coffee-activity-visual">'+
    (orderable?'<button type="button" class="coffee-activity-order-photo" data-activity-order aria-label="前往餐點詳情：'+esc(title)+'">'+photoMarkup+'</button>':photoMarkup)+'</div></div>'+
    '<div class="coffee-activity-panel">'+
    '<header class="coffee-activity-sheet-head">'+
      '<button class="coffee-activity-grip" type="button" aria-controls="coffee-activity-content"><span></span></button>'+
      '<button class="coffee-activity-close" type="button" aria-label="關閉活動">×</button></header>'+
    '<article id="coffee-activity-content" class="coffee-activity-detail" tabindex="0" aria-label="活動內容">'+
    '<div class="coffee-activity-intro" role="region" aria-label="活動介紹"><div class="coffee-activity-copy">'+
    (discussion?'<div class="coffee-activity-author"><img src="icons/icon-192.png" alt="">嘉恩咖啡</div>':'')+
    '<h2 id="coffee-activity-title" tabindex="-1">'+esc(title)+'</h2>'+
    '<dl class="coffee-activity-facts"><div><dt>活動期間</dt><dd>'+esc(time)+'</dd></div>'+
    '<div><dt>價格／優惠</dt><dd>'+esc(priceText||'以門市公告為準')+'</dd></div></dl>'+
    '<div class="coffee-activity-body">'+[description,details].filter(Boolean).map(text=>'<p>'+esc(text)+'</p>').join('')+'</div></div></div>'+
    '<div class="coffee-activity-actions" role="group" aria-label="活動互動">'+
      '<button type="button" class="activity-social-action" data-reaction="like" aria-label="愛心" title="愛心" aria-haspopup="dialog" aria-pressed="false" disabled>'+window.StoreActivities.socialIcon('heart')+'</button>'+
      '<button type="button" class="activity-social-action" data-comment-focus aria-label="留言" title="留言">'+window.StoreActivities.socialIcon('comment')+'</button>'+
      '<button type="button" class="activity-social-action" data-reaction="bookmark" aria-label="書籤" title="書籤" aria-pressed="false" disabled>'+window.StoreActivities.socialIcon('bookmark')+'</button>'+
      '<button type="button" class="activity-social-action" data-share aria-label="分享" title="分享">'+window.StoreActivities.socialIcon('share')+'</button>'+
    '</div><div class="coffee-activity-extras"><p role="status" data-activity-status></p>'+
    '<label data-share-fallback hidden>活動連結<input type="url" readonly></label>'+
    '<button class="btn secondary" type="button" data-retry hidden>重新載入互動</button>'+
    '<section class="coffee-activity-discussion" aria-labelledby="coffee-discussion-title"><h3 id="coffee-discussion-title">活動留言</h3>'+
      '<div data-comments aria-live="polite"></div></section></div></article>'+
    '<form class="coffee-comment-composer">'+
      '<p data-comment-status role="status"></p>'+
      '<div class="coffee-comment-preview" hidden><img alt="待送出的留言圖片">'+
      '<button type="button" data-photo-remove aria-label="移除圖片">×</button></div>'+
      '<div id="coffee-comment-emojis" class="coffee-comment-emojis" hidden>'+commentEmojis.map(emoji=>
        '<button type="button" data-emoji="'+emoji+'">'+emoji+'</button>').join('')+'</div>'+
      '<div class="coffee-comment-input">'+
        '<textarea name="comment" rows="1" maxlength="300" aria-label="新增公開留言" placeholder="留言…"></textarea>'+
        '<input type="file" accept="image/*" hidden>'+
        '<button type="button" data-photo aria-label="加入圖片">'+icon('photo')+'</button>'+
        '<button type="button" data-emoji-toggle aria-label="表情符號" aria-expanded="false" aria-controls="coffee-comment-emojis">'+icon('smile')+'</button>'+
        '<button type="submit" aria-label="送出留言" disabled>'+icon('send')+'</button>'+
      '</div></form></div>';
  const panel = detailDialog.querySelector('.coffee-activity-panel');
  const article = panel.querySelector('.coffee-activity-detail');
  const expand = enableSheetDrag(panel,article);
  if(discussion)expand();
  const viewport = window.visualViewport;
  const resize = () => {
    if (!viewport) return;
    detailDialog.style.setProperty('--activity-viewport-height',viewport.height+'px');
    detailDialog.style.setProperty('--activity-viewport-top',viewport.offsetTop+'px');
  };
  resize();
  viewport?.addEventListener('resize',resize);
  viewport?.addEventListener('scroll',resize);
  panel.setAttribute('data-sheet-entering','');
  detailDialog.showModal();
  if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
    const entrance=panel.animate([
      {transform:'translateY('+panel.offsetHeight+'px)'},
      {transform:'translateY(0)'}
    ],{duration:460,easing:'cubic-bezier(.2,.82,.25,1)'});
    entrance.finished.catch(()=>{}).finally(()=>panel.removeAttribute('data-sheet-entering'));
  }else panel.removeAttribute('data-sheet-entering');
  void window.CoffeeLive?.refresh();
  const orderPhoto=detailDialog.querySelector('[data-activity-order]');
  if(orderPhoto)orderPhoto.onclick=()=>void window.openProductFromLive?.(activity.image,'返回活動');
  const status = article.querySelector('[data-activity-status]');
  const comments = article.querySelector('[data-comments]');
  const retry = article.querySelector('[data-retry]');
  const like = article.querySelector('[data-reaction=like]');
  const bookmark = article.querySelector('[data-reaction=bookmark]');
  const form = panel.querySelector('form');
  const layout = new ResizeObserver(() => {
    detailDialog.style.setProperty('--activity-panel-visible-height',panel.offsetHeight+'px');
  });
  layout.observe(panel);
  window.CoffeeLive?.mountMini(detailDialog);
  const submit = form.querySelector('[type=submit]');
  const field = form.elements.comment;
  const fileInput = form.querySelector('[type=file]');
  const photoButton = form.querySelector('[data-photo]');
  const preview = form.querySelector('.coffee-comment-preview');
  const emojiToggle = form.querySelector('[data-emoji-toggle]');
  const emojiPicker = form.querySelector('.coffee-comment-emojis');
  const commentStatus = form.querySelector('[data-comment-status]');
  let photo = '';
  let preparingPhoto = false;
  let commentDraft = null;
  let mood = null;
  let loaded = false;
  let busy = false;

  function paint(data) {
    mood=data.mood??(data.liked?4:null);
    const label=mood===null?'':activityMoods[mood-1].label;
    like.setAttribute('aria-pressed',String(mood!==null));
    like.setAttribute('aria-description', (label?label+'，':'')+data.likes+' 個愛心');
    like.title=label||'愛心';
    bookmark.setAttribute('aria-pressed', String(data.bookmarked));
    const rows = data.comments.map(comment => {
      const row = document.createElement('article');
      row.dataset.commentId = comment.id;
      row.innerHTML = activityAvatar+'<div><small></small></div>';
      const body = row.lastElementChild;
      body.firstElementChild.textContent = '訪客 · '+dateFormat.format(comment.created);
      if (comment.body) {
        const message = document.createElement('p');
        message.textContent = comment.body;
        body.append(message);
      }
      if (comment.hasImage) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'coffee-comment-photo-button';
        button.setAttribute('aria-label', '放大留言照片');
        button.setAttribute('aria-haspopup', 'dialog');
        const img = document.createElement('img');
        img.className = 'coffee-comment-photo';
        img.alt = '留言附圖';
        img.loading = 'lazy';
        img.src = activityApiUrl(id+'/comments/'+encodeURIComponent(comment.id)+'/image').href;
        button.append(img);
        button.addEventListener('click', () => openCommentPhoto(img, button));
        body.append(button);
      }
      return row;
    });
    if (!rows.length) rows.push(document.createTextNode('還沒有留言。'));
    if(!rows.length){
      const empty=document.createElement('p');
      empty.textContent='還沒有留言。';
      rows.push(empty);
    }
    comments.replaceChildren(...rows);
  }

  async function update(action, success = '') {
    if (busy) return false;
    busy = true;
    like.disabled = bookmark.disabled = submit.disabled = retry.disabled = true;
    const output = action?.type==='comment'?commentStatus:status;
    output.textContent = action ? '正在儲存…' : '正在載入活動互動…';
    try {
      paint(await requestActivity(id, action));
      loaded = true;
      output.textContent = success;
      return true;
    } catch (error) {
      output.textContent = error instanceof TypeError ? '連線中斷，請再試一次。' : error.message;
      return false;
    } finally {
      busy = false;
      retry.disabled = false;
      retry.hidden = loaded;
      like.disabled = bookmark.disabled = !loaded;
      syncSubmit();
    }
  }

  panel.querySelector('.coffee-activity-close').addEventListener('click', () => detailDialog.close());
  panel.querySelector('h2').focus({preventScroll: true});
  detailDialog.addEventListener('close', () => {
    layout.disconnect();
    viewport?.removeEventListener('resize',resize);
    viewport?.removeEventListener('scroll',resize);
    if (detailDialog.open) return;
    if(!preserveRoute)history.replaceState(history.state, '', activityUrl());
    detailDialog.replaceChildren();
    if (dialog.open && onReturn) void onReturn();
    else if (dialog.open||preserveRoute) returnTo?.focus({preventScroll: true});
  }, {once: true});
  article.querySelector('[data-comment-focus]').addEventListener('click', () => {expand();field.focus();});
  retry.addEventListener('click', () => void update());
  like.addEventListener('click',()=>showMoodPicker(mood,like,async value=>{
    const previous=mood;
    const saved=await update({type:'mood',value},value===null?'已移除評價。':'已儲存評價。');
    if(!saved)return status.textContent;
    detailDialog.querySelector('.coffee-like-celebration')?.remove();
    if(value>=4&&value!==previous&&article.isConnected&&detailDialog.open)playLikeCelebration();
    return '';
  }));
  bookmark.addEventListener('click',()=>{
    const active=bookmark.getAttribute('aria-pressed')!=='true';
    void update({type:'bookmark',active},active?'已加入書籤。':'已移除書籤。');
  });
  function syncSubmit() {
    submit.disabled = busy||!loaded||preparingPhoto||(!field.value.trim()&&!photo);
  }
  function showPhoto(data) {
    photo = data;
    preview.hidden = !data;
    const image = preview.querySelector('img');
    if (data) image.src = 'data:image/jpeg;base64,'+data;
    else image.removeAttribute('src');
    syncSubmit();
  }
  function showEmojis(open) {
    emojiPicker.hidden = !open;
    emojiToggle.setAttribute('aria-expanded',String(open));
  }
  field.addEventListener('input',syncSubmit);
  field.addEventListener('focus',expand);
  emojiToggle.addEventListener('click', () => showEmojis(emojiPicker.hidden));
  emojiPicker.addEventListener('click', event => {
    const emoji = event.target.closest('[data-emoji]')?.dataset.emoji;
    if (!emoji) return;
    const {selectionStart:start,selectionEnd:end} = field;
    if (field.value.length-(end-start)+emoji.length<=field.maxLength) {
      field.setRangeText(emoji,start,end,'end');
    }
    showEmojis(false);
    field.focus();
    syncSubmit();
  });
  form.querySelector('[data-photo-remove]').addEventListener('click',()=>showPhoto(''));
  photoButton.addEventListener('click',()=>fileInput.click());
  fileInput.addEventListener('change',async () => {
    const file = fileInput.files[0];
    fileInput.value = '';
    if (!file) return;
    preparingPhoto = photoButton.disabled = true;
    commentStatus.textContent = '正在處理圖片…';
    syncSubmit();
    try {
      showPhoto(await prepareCommentPhoto(file));
      commentStatus.textContent = '';
    } catch (error) {
      commentStatus.textContent = error instanceof DOMException?'無法讀取這張圖片，請試試 JPG 或 PNG。':error.message;
    } finally {
      preparingPhoto = photoButton.disabled = false;
      syncSubmit();
    }
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (submit.disabled) return;
    const body = field.value.trim();
    const image = photo;
    if (commentDraft?.body!==body||commentDraft.image!==image) {
      commentDraft = {type:'comment',id:crypto.randomUUID(),body,image};
    }
    const sentId = commentDraft.id;
    if (await update(commentDraft,'留言已送出。')) {
      if (field.value.trim()===body) field.value = '';
      if (photo===image) showPhoto('');
      commentDraft = null;
      field.blur();
      expand();
      requestAnimationFrame(() => comments.querySelector('[data-comment-id="'+sentId+'"]')?.scrollIntoView({block:'nearest'}));
      syncSubmit();
    }
  });
  article.querySelector('[data-share]').addEventListener('click', async () => {
    const url = activityUrl(id).href;
    try {
      if (navigator.share) {
        await navigator.share({title, url});
        return;
      }
      await navigator.clipboard.writeText(url);
      status.textContent = '已複製活動連結。';
    } catch (error) {
      if (error.name === 'AbortError') return;
      const fallback = article.querySelector('[data-share-fallback]');
      fallback.hidden = false;
      const input = fallback.querySelector('input');
      input.value = url;
      input.focus();
      input.select();
      status.textContent = '請複製活動連結。';
    }
  });
  void update();
}

detailDialog.addEventListener('click', event => {
  if(event.target.closest('[data-activity-order]'))return;
  if (event.target===detailDialog||event.target.closest('.coffee-activity-photo-frame')) detailDialog.close();
});
dialog.addEventListener('close', () => {
  if (detailDialog.open) detailDialog.close();
});

window.CoffeeActivities = {openList:openActivities,openFavorites:showFavorites,previewLayout,highlightUlsElement,closeFullscreen:()=>fullscreenViewer?.close()};
window.addEventListener('DOMContentLoaded', () => {
  const activity = findActivity(new URL(location.href).searchParams.get('activity'));
  if(location.hash.startsWith(fullscreenHash)){getFullscreenViewer();return;}
  if (activity && !location.hash.startsWith('#merchant/')){
    if(activityDisplay()==='fullscreen'){
      history.replaceState(history.state,'',activityUrl());
      openActivities('',activity.id);
    }else detail(activity);
  }
});

/* v1.4 isolated carousel settings; does not change dish/order records. */
(() => {
'use strict';
const settingsKey=window.RESTAURANT_CAROUSEL_STORAGE_KEY || (window.RESTAURANT_PREVIEW?'chaoxi.restaurant.preview.carousel.v147':'chaoxi.restaurant.carousel.v1.4');
// Campaign defaults and readable slide IDs are intentionally separate. Legacy custom slides stay readable.
const previousDefaultOrder=[0,1,2,3];
const slides=[
 {layout:'classic',eyebrow:'咖啡 · 下午茶搭配',id:'flat-white',title:'馥列白',body:'雙份濃縮佐細緻奶泡，推薦搭配香草莓果千層派。',image:'photos/flat-white-afternoon-tea-carousel.webp'},
 {layout:'right',eyebrow:'甜點 · DESSERT',id:'vanilla-berry-mille-feuille',title:'香草莓果千層派',body:'金黃酥皮夾香草卡士達，莓果酸甜，襯出每一層酥脆。',image:'photos/vanilla-berry-mille-feuille-carousel.webp'},
 {layout:'left',eyebrow:'調酒 · COCKTAIL',id:'negroni',title:'經典尼格羅尼',body:'柑橘香氣與經典苦甜風味。',image:'photos/negroni-carousel.webp'},
 {layout:'right',eyebrow:'飲品 · DRINKS',id:'lemon-soda',title:'蜂蜜檸檬氣泡飲',body:'清爽檸檬，微甜氣泡。',image:'photos/lemon-soda-carousel.webp'},
 {layout:'classic',eyebrow:'輕食 · LIGHT BITES',id:'avocado-egg-toast',title:'酪梨水波蛋酸種吐司',body:'香烤酸種吐司，配上酪梨與嫩滑水波蛋。',image:'photos/avocado-egg-toast-carousel.webp'},
 {layout:'classic',eyebrow:'甜點 · DESSERT',id:'strawberry-shortcake',title:'草莓鮮奶油蛋糕',body:'鮮奶油與草莓夾在柔軟的海綿蛋糕裡。',image:'photos/strawberry-shortcake-carousel.webp'},
 {layout:'classic',eyebrow:'茶飲 · TEA',id:'iced-matcha-latte',title:'冰抹茶拿鐵',body:'清爽抹茶，與鮮奶慢慢融合。',image:'photos/iced-matcha-latte-carousel.webp'},
 {layout:'classic',eyebrow:'輕食 · LIGHT BITES',id:'ham-cheese-croissant',title:'火腿起司可頌三明治',body:'酥香可頌夾火腿、起司與芝麻葉。',image:'photos/ham-cheese-croissant-carousel.webp'},
 {layout:'classic',eyebrow:'早午餐 · BRUNCH',id:'ham-eggs-benedict',title:'火腿班尼迪克蛋',body:'英式馬芬、火腿與水波蛋，淋上滑順的荷蘭醬。',image:'photos/ham-eggs-benedict-carousel.webp'},
 {layout:'classic',eyebrow:'早午餐 · BRUNCH',id:'chicken-breakfast-plate',title:'嫩煎雞腿早午餐盤',body:'嫩煎去骨雞腿，搭配雞蛋、烤馬鈴薯與生菜。',image:'photos/chicken-breakfast-plate-carousel.webp'}
];
const previousStockPhotos=['photos/flat-white.webp','photos/basque-menu.webp','photos/negroni.webp','photos/lemon-soda-menu.webp','photos/avocado-egg-toast-menu.webp','photos/strawberry-shortcake-menu.webp','photos/iced-matcha-latte-menu.webp','photos/ham-cheese-croissant-menu.webp'];
const replacedStockSlides=[
 {eyebrow:'咖啡 · COFFEE',id:'flat-white',title:'馥列白',body:'雙份濃縮佐細緻奶泡，入口柔滑，留下濃郁咖啡香。',image:'photos/flat-white-carousel.webp'},
 {eyebrow:'甜點 · DESSERT',id:'basque',title:'焦香巴斯克乳酪蛋糕',body:'焦糖外層，柔滑乳酪內餡。',image:'photos/basque-carousel.webp'}
];
const allowedSlideIds=Array.from(slides.keys());
const brunchSlideIds=[8,9];
const defaults={campaignRevision:3,count:allowedSlideIds.length,seconds:5,autoplay:true,
 order:[...allowedSlideIds.slice(0,2),...brunchSlideIds,...allowedSlideIds.slice(2,8)]};
const zoomScales={small:1,medium:1.15,large:1.3};
const validZoom=value=>Object.hasOwn(zoomScales,value)?value:'small';
const bounded=(value,min,max,fallback)=>Number.isFinite(Number(value))&&Number(value)>0?Math.min(max,Math.max(min,Math.round(Number(value)))):fallback;
let saved=null;
try { saved=window.COFFEE_ULS_PREVIEW_STATE?.carousel||(window.COFFEE_CUSTOMER_RELEASE||window.COFFEE_MERCHANT_RELEASE)?.carousel||JSON.parse(localStorage.getItem(settingsKey)); } catch {}
if(!saved||typeof saved!=='object'||Array.isArray(saved))saved={};
function cleanCampaignBackup(value){
 if(!value||!Array.isArray(value.order)||!value.order.length||value.order.length>allowedSlideIds.length||new Set(value.order).size!==value.order.length||value.order.some(id=>!allowedSlideIds.includes(id))||!Number.isInteger(value.count)||value.count<1||value.count>value.order.length||!Array.isArray(value.removedIds)||value.removedIds.length>allowedSlideIds.length||new Set(value.removedIds).size!==value.removedIds.length||value.removedIds.some(id=>!allowedSlideIds.includes(id)))return null;
 // Deliberately tiny: never copy image data or text overrides into the recovery record.
 return {order:[...value.order],count:value.count,removedIds:[...value.removedIds]};
}
// Add the brunch photos to existing rotations without reordering or restoring hidden slides.
if(Number(saved.campaignRevision)===2&&Array.isArray(saved.order)){
 const removed=Array.isArray(saved.removedIds)?saved.removedIds:[];
 const order=[...new Set(saved.order.filter(id=>allowedSlideIds.includes(id)&&!removed.includes(id)))];
 if(order.length){
  const additions=brunchSlideIds.filter(id=>!order.includes(id)&&!removed.includes(id));
  const count=bounded(saved.count,1,order.length,order.length);
  order.splice(Math.min(2,count),0,...additions);
  saved={...saved,campaignRevision:defaults.campaignRevision,order,count:count+additions.length};
 }
}
const hasSavedSettings=['campaignRevision','order','count','seconds','autoplay','removedIds','slideOverrides','layout','zoom'].some(key=>Object.hasOwn(saved,key));
const needsCampaignUpdate=hasSavedSettings&&!(Number(saved.campaignRevision)>=defaults.campaignRevision);
let removedIds=Array.isArray(saved.removedIds)?[...new Set(saved.removedIds.filter(id=>allowedSlideIds.includes(id)))]:[];
const hasSavedOrder=Array.isArray(saved.order)&&saved.order.length>0;
const previousOrder=[...new Set((hasSavedOrder?saved.order:previousDefaultOrder).filter(id=>allowedSlideIds.includes(id)))];
let campaignUpdateBackup=cleanCampaignBackup(saved.campaignUpdateBackup);
if(needsCampaignUpdate){
 const prior=cleanCampaignBackup({order:previousOrder.length?previousOrder:previousDefaultOrder,count:bounded(saved.count,1,previousOrder.length||previousDefaultOrder.length,Math.min(6,previousOrder.length||previousDefaultOrder.length)),removedIds});
 const orderChanged=prior.order.length!==defaults.order.length||prior.order.some((id,i)=>id!==defaults.order[i]);
 if(orderChanged||prior.count!==defaults.count||removedIds.some(id=>defaults.order.includes(id)))campaignUpdateBackup=prior;
 removedIds=removedIds.filter(id=>!defaults.order.includes(id));
}
// A campaign revision updates the default rotation once and keeps a recovery order.
const requestedOrder=needsCampaignUpdate||!hasSavedOrder?defaults.order:saved.order;
let availableOrder=[...new Set(requestedOrder.filter(id=>allowedSlideIds.includes(id)&&!removedIds.includes(id)))];
if(!availableOrder.length){const fallback=defaults.order.find(id=>!removedIds.includes(id))??allowedSlideIds.find(id=>!removedIds.includes(id))??defaults.order[0];availableOrder=[fallback];removedIds=removedIds.filter(id=>id!==fallback);}
let settings={...defaults,
 count:needsCampaignUpdate?defaults.count:bounded(saved.count,1,availableOrder.length,Math.min(defaults.count,availableOrder.length)),
 seconds:bounded(saved.seconds,2,60,5),autoplay:saved.autoplay!==false,
 order:[...availableOrder],removedIds,
 slideOverrides:saved.slideOverrides&&typeof saved.slideOverrides==='object'&&!Array.isArray(saved.slideOverrides)?Object.fromEntries(Object.entries(saved.slideOverrides).filter(([id])=>allowedSlideIds.includes(Number(id)))):{},
 layout:['separate','overlay'].includes(saved.layout)?saved.layout:'separate',
 zoom:Object.fromEntries([...new Set([...availableOrder,...Object.keys(saved.zoom||{}).map(Number).filter(id=>allowedSlideIds.includes(id))])].map(id=>[id,validZoom(saved.zoom?.[id])])),
 ...(campaignUpdateBackup?{campaignUpdateBackup}:{})
};
try { if(!window.COFFEE_CUSTOMER_RELEASE&&!window.COFFEE_MERCHANT_RELEASE)localStorage.setItem(settingsKey,JSON.stringify(settings)); } catch {}
let lastRemoval=null,renderRevision=0;
function persistSettings(next,keepUndo=false){try{localStorage.setItem(settingsKey,JSON.stringify(next));settings=next;renderRevision++;if(!keepUndo)lastRemoval=null;return true}catch{toast('此瀏覽器無法保存設定，變更尚未套用');return false}}
const safeImage=v=>window.COFFEE_CLOUD_PHOTO?.(v)||typeof v==='string'&&(/^photos\/[A-Za-z0-9_-]+\.(png|jpe?g|webp)$/.test(v)||/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v)&&v.length<=1800000);
const transitionNames={fade:'柔和淡入淡出','slide-left':'向左滑入','slide-up':'向上滑入',zoom:'輕柔放大',wipe:'水平揭幕'};
const clone=value=>JSON.parse(JSON.stringify(value));
const defaultTextLayer=()=>({enabled:false,text:'',color:'#fff8e9',x:50,y:20,fontSize:26,fontFamily:'sans',fontWeight:700});
const textFont=value=>({sans:'var(--sans)',serif:'var(--serif)',rounded:'"Arial Rounded MT Bold","Noto Sans TC",var(--sans)'}[value]||'var(--sans)');
function cleanTextLayer(value,strict=false){
 const fallback=defaultTextLayer();if(value===undefined)return fallback;
 if(!value||typeof value!=='object'||Array.isArray(value)){if(strict)throw Error('文字層格式不正確');return fallback}
 const valid=typeof value.enabled==='boolean'&&typeof value.text==='string'&&value.text.length<=500&&/^#[0-9a-fA-F]{6}$/.test(value.color)&&Number.isFinite(value.x)&&value.x>=0&&value.x<=100&&Number.isFinite(value.y)&&value.y>=0&&value.y<=100&&Number.isInteger(value.fontSize)&&value.fontSize>=12&&value.fontSize<=60;
 if(!valid){if(strict)throw Error('文字層限 500 字、有效顏色、X/Y 0–100、字級 12–60');return fallback}
 if(value.enabled&&!value.text.trim()){if(strict)throw Error('請輸入文字，或關閉文字層');return fallback}
 const fontFamily=value.fontFamily===undefined?'sans':value.fontFamily,fontWeight=value.fontWeight===undefined?700:value.fontWeight;
 if(!['sans','serif','rounded'].includes(fontFamily)||![400,500,600,700,800].includes(fontWeight)){if(strict)throw Error('請選擇有效字型與字重');return fallback}
 return {enabled:value.enabled,text:value.text,color:value.color.toLowerCase(),x:value.x,y:value.y,fontSize:value.fontSize,fontFamily,fontWeight};
}
function cleanTextLayers(value,legacy,strict=false){const source=Array.isArray(value)?value:[legacy];if(!source.length||source.length>50){if(strict)throw Error('每張輪播可保留 1 至 50 個獨立文字物件');return [cleanTextLayer(legacy)]}return source.map(layer=>cleanTextLayer(layer,strict));}
function effective(id){
 const base=slides[id],o=settings.slideOverrides[id]||{},textLayers=cleanTextLayers(o.textLayers,o.textLayer);
 const replaced=replacedStockSlides[id];
 const revisedStock=Boolean(replaced&&(!o.image||o.image===replaced.image||o.image===previousStockPhotos[id]));
 const copy={};
 for(const key of ['title','body','eyebrow']){
  if(typeof o[key]==='string'&&!(revisedStock&&o[key]===replaced[key]))copy[key]=o[key].slice(0,key==='body'?200:80);
 }
 const customId=typeof o.id==='string'&&/^[-a-zA-Z0-9_]{1,80}$/.test(o.id)&&!(revisedStock&&o.id===replaced.id);
 const customImage=safeImage(o.image)&&o.image!==previousStockPhotos[id]&&!(revisedStock&&o.image===replaced.image);
 return {...base,...copy,id:customId?o.id:base.id,image:customImage?o.image:base.image,
  scale:Number.isFinite(o.scale)?Math.max(0,Math.min(100,o.scale)):33.333,
  x:Number.isFinite(o.x)?Math.max(-50,Math.min(50,o.x)):0,y:Number.isFinite(o.y)?Math.max(-50,Math.min(50,o.y)):0,
  titleSize:Number.isInteger(o.titleSize)?Math.max(10,Math.min(72,o.titleSize)):31,
  bodySize:Number.isInteger(o.bodySize)?Math.max(10,Math.min(36,o.bodySize)):14,
  eyebrowSize:Number.isInteger(o.eyebrowSize)?Math.max(8,Math.min(24,o.eyebrowSize)):10,
  textLayers,textLayer:textLayers[0],transition:Object.hasOwn(transitionNames,o.transition)?o.transition:'fade'};
}
function validateSlide(id,value){
 if(!allowedSlideIds.includes(id)||!value||!safeImage(value.image))throw Error('請選擇有效圖片');
 const y=value.y===undefined?0:value.y,titleSize=value.titleSize===undefined?31:value.titleSize,bodySize=value.bodySize===undefined?14:value.bodySize,eyebrowSize=value.eyebrowSize===undefined?10:value.eyebrowSize;
 for(const k of ['title','body','eyebrow'])if(typeof value[k]!=='string'||value[k].length>(k==='body'?200:80))throw Error('文字格式或長度不正確');
 if(!value.title.trim())throw Error('請填主標題');
 if(!/^[-a-zA-Z0-9_]{1,80}$/.test(value.id)||!window.RESTAURANT_MENU.some(p=>p.id===value.id))throw Error('請選擇有效餐點');
 if(!Number.isFinite(value.scale)||value.scale<0||value.scale>100||!Number.isFinite(value.x)||value.x< -50||value.x>50||!Number.isFinite(y)||y< -50||y>50)throw Error('取景超過範圍');
 if(!Number.isInteger(titleSize)||titleSize<10||titleSize>72||!Number.isInteger(bodySize)||bodySize<10||bodySize>36||!Number.isInteger(eyebrowSize)||eyebrowSize<8||eyebrowSize>24)throw Error('原版標題字級超過範圍');
 const transition=value.transition===undefined?'fade':value.transition;if(!Object.hasOwn(transitionNames,transition))throw Error('請選擇有效照片轉場');
 const textLayers=cleanTextLayers(value.textLayers,value.textLayer,true);
 return {title:value.title,body:value.body,eyebrow:value.eyebrow,image:value.image,id:value.id,scale:value.scale,x:value.x,y,titleSize,bodySize,eyebrowSize,textLayers,textLayer:textLayers[0],transition};
}
function validateImport(payload){
 const v=payload?.settings;
 if(payload?.schema!=='chaoxi.carousel'||payload.schemaVersion!==2||!v||typeof v!=='object'||Array.isArray(v))throw Error('請選擇輪播雙圖層 v2 備份');
 if(!Number.isInteger(v.count)||v.count<1||v.count>allowedSlideIds.length||!Number.isInteger(v.seconds)||v.seconds<2||v.seconds>60||typeof v.autoplay!=='boolean'||!['separate','overlay'].includes(v.layout))throw Error('播放設定格式不正確');
 if(!Array.isArray(v.order)||!v.order.length||v.order.length>allowedSlideIds.length||v.count>v.order.length||new Set(v.order).size!==v.order.length||v.order.some(id=>!allowedSlideIds.includes(id)))throw Error('輪播至少保留一張，張數不得超過未下架項目，順序不可重複');
 const removedIds=v.removedIds===undefined?[]:v.removedIds;if(!Array.isArray(removedIds)||new Set(removedIds).size!==removedIds.length||removedIds.some(id=>!allowedSlideIds.includes(id)||v.order.includes(id)))throw Error('下架清單與輪播順序不符');
 if(!v.slideOverrides||typeof v.slideOverrides!=='object'||Array.isArray(v.slideOverrides))throw Error('逐張資料格式不正確');
 const slideOverrides={};for(const [key,value]of Object.entries(v.slideOverrides)){const id=Number(key);if(String(id)!==key||!allowedSlideIds.includes(id))throw Error('輪播 ID 不正確或已下架');slideOverrides[id]=validateSlide(id,value)}
 return {...defaults,...(cleanCampaignBackup(v.campaignUpdateBackup)?{campaignUpdateBackup:cleanCampaignBackup(v.campaignUpdateBackup)}:{}),count:v.count,seconds:v.seconds,autoplay:v.autoplay,order:[...v.order],removedIds,layout:v.layout,slideOverrides,zoom:Object.fromEntries([...new Set([...v.order,...Object.keys(v.zoom||{}).map(Number).filter(id=>allowedSlideIds.includes(id))])].map(id=>[id,validZoom(v.zoom?.[id])]))};
}
function textMarkup(values){return values.filter(value=>value.enabled).map(value=>'<div class="hero-text-overlay" style="--text-x:'+value.x+'%;--text-y:'+value.y+'%;--text-color:'+value.color+';--text-size:'+value.fontSize+'px;--text-family:'+textFont(value.fontFamily)+';--text-weight:'+value.fontWeight+'">'+esc(value.text)+'</div>').join('')}
function transitionKeyframes(effect){
 switch(effect){
 case 'slide-left':return {incoming:[{transform:'translateX(100%)',opacity:1},{transform:'translateX(0%)',opacity:1}],outgoing:[{transform:'translateX(0%)',opacity:1},{transform:'translateX(-35%)',opacity:0}]};
 case 'slide-up':return {incoming:[{transform:'translateY(100%)',opacity:1},{transform:'translateY(0%)',opacity:1}],outgoing:[{transform:'translateY(0%)',opacity:1},{transform:'translateY(-30%)',opacity:0}]};
 case 'zoom':return {incoming:[{transform:'scale(1.15)',opacity:0},{transform:'scale(1)',opacity:1}],outgoing:[{transform:'scale(1)',opacity:1},{transform:'scale(.94)',opacity:0}]};
 case 'wipe':return {incoming:[{clipPath:'inset(0 100% 0 0)',opacity:1},{clipPath:'inset(0 0% 0 0)',opacity:1}],outgoing:[{opacity:1},{opacity:1}]};
 default:return {incoming:[{opacity:0},{opacity:1}],outgoing:[{opacity:1},{opacity:0}]};
 }
}
function animatePhotoPair(incoming,outgoing,effect){
 if(motion.matches||typeof incoming?.animate!=='function')return [];
 const frames=transitionKeyframes(effect),options={duration:fadeDuration,easing:'ease-in-out',fill:'both'};
 return [incoming.animate(frames.incoming,options),...(outgoing?[outgoing.animate(frames.outgoing,options)]:[])];
}

let index=0,timer=null,paused=false,focusPaused=false,drag=null,keyboardMode=false;
let moving=false,finishTimer=null,queue=[],listeners=null,track=null,fadeAnimations=[],fadeEpoch=0;
const fadeDuration=900;
function cancelFade(){fadeEpoch++;fadeAnimations.forEach(a=>a.cancel());fadeAnimations=[];}
const realSlides=r=>[...r.querySelectorAll('.hero-slide:not([data-carousel-clone])')];
document.addEventListener('keydown',e=>{if(e.key==='Tab')keyboardMode=true});
document.addEventListener('pointerdown',()=>{keyboardMode=false;focusPaused=false});
const motion=matchMedia('(prefers-reduced-motion: reduce)');
const active=()=>settings.order.slice(0,settings.count).map(effective);
const previewMeal=new URLSearchParams(location.search).get('slide');
const previewIndex=previewMeal?active().findIndex(slide=>slide.id===previewMeal):-1;
if(previewIndex>=0){
 index=previewIndex;
 paused=true;
}
const root=()=>document.querySelector('.hero-carousel');
function schedule(){clearTimeout(timer);if(!moving&&!queue.length&&root()&&settings.autoplay&&!paused&&!focusPaused&&!document.hidden&&!builder.isEditing()&&settings.count>1)timer=setTimeout(()=>step(1),settings.seconds*1000)}
function paint(){const r=root();if(!r)return;realSlides(r).forEach((s,i)=>{s.inert=i!==index;s.setAttribute('aria-hidden',String(i!==index))});r.querySelectorAll('.carousel-dots button').forEach((b,i)=>b.setAttribute('aria-pressed',String(i===index)));const b=r.querySelector('.carousel-pause');if(b){b.textContent=paused?'▶':'Ⅱ';b.setAttribute('aria-label',paused?'播放自動輪播':'暫停自動輪播')}}
function position(){if(!track||!root())return;root().classList.remove('carousel-photo-transitioning');track.style.transition='none';track.style.transform='none';realSlides(root()).forEach((slide,i)=>{slide.style.transition='none';slide.style.opacity=i===index?'1':'0';slide.style.zIndex=i===index?'2':'1';slide.style.pointerEvents=i===index?'auto':'none';for(const copy of slide.querySelectorAll('.hero-copy,.hero-text-overlay')){copy.style.transition='none';copy.style.opacity='1';copy.style.visibility=''}const photo=slide.querySelector('.hero-photo-motion');if(photo){photo.style.transition='none';photo.style.transform='none';photo.style.opacity='1';photo.style.clipPath='none'}})}
function settle(){if(!moving)return;clearTimeout(finishTimer);moving=false;cancelFade();position();drain()}
function fade(previous){
 const nodes=realSlides(root()),outgoing=nodes[previous],incoming=nodes[index];
 const oldPhoto=outgoing?.querySelector('.hero-photo-motion'),newPhoto=incoming?.querySelector('.hero-photo-motion');
 if(!oldPhoto||!newPhoto){if(!incoming)index=0;paint();settle();return;}
 position();
 root().classList.add('carousel-photo-transitioning');outgoing.style.opacity='1';incoming.style.opacity='1';outgoing.style.zIndex='1';incoming.style.zIndex='2';
 outgoing.querySelectorAll('.hero-copy,.hero-text-overlay').forEach(copy=>copy.style.visibility='hidden');
 const effect=active()[index].transition,epoch=++fadeEpoch;
 fadeAnimations=animatePhotoPair(newPhoto,oldPhoto,effect);
 if(fadeAnimations.length)Promise.all(fadeAnimations.map(a=>a.finished)).then(()=>{if(epoch===fadeEpoch)settle()},()=>{});
 else { // CSS fallback still targets only the photo wrappers, never text or the whole slide.
  const frames=transitionKeyframes(effect);for(const [node,key]of [[newPhoto,'incoming'],[oldPhoto,'outgoing']]){Object.assign(node.style,frames[key][0]);void node.offsetWidth;node.style.transition='opacity '+fadeDuration+'ms ease-in-out, transform '+fadeDuration+'ms ease-in-out, clip-path '+fadeDuration+'ms ease-in-out';Object.assign(node.style,frames[key][1]);}
 }
 clearTimeout(finishTimer);finishTimer=setTimeout(settle,fadeDuration+300);
}
function drain(){if(moving)return;const command=queue.shift();if(!command){schedule();return}const n=active().length,previous=index;index=command.step!==undefined?(index+command.step+n)%n:command.target;
 if(previous===index){paint();drain();return}
 paint();moving=!motion.matches;
 if(moving)fade(previous);
 else {position();drain()}
}
function enqueue(command){clearTimeout(timer);if(!root()||!track)return;queue.push(command);drain()}
function go(i){const n=active().length;enqueue({target:(i%n+n)%n})}
function step(d){if(d)enqueue({step:d<0?-1:1})}
window.openHeroMeal=()=>{const s=active()[index];if(s.previewOnly){toast('組合內容與價格待確認，暫不開放下單');return;}if(root()?.closest('.coffee-cover'))return;if(s.id)item(s.id);else if(s.layout==='sharing')item('set-two');else if(s.layout==='family')item('set-family')};
window.hero=function({portrait=false,cover=false}={}){
 const entries=active();
 index%=entries.length;
 const photos=entries.map((slide,i)=>{
  const copy=cover?builder.getCoverLayout()?.slides?.[settings.order[i]]:null;
  const {layout,eyebrow,id,textLayers}=slide;
  const title=copy?.title??slide.title,body=copy?.body??slide.body;
  const type=copy?.type||{},style=(key,size)=>esc(window.CoffeeCoverLayout?.typeStyle(type[key],size)||'');
  const shownPrice=copy?.price??(id==='flat-white'?window.RESTAURANT_MENU?.find(meal=>meal.id===id)?.price:null);
  const price=shownPrice==null?'':'<strong class="ul-cover-price" style="'+style('price')+'">'+money(shownPrice)+'</strong>';
  const image=copy?.image??slide.image;
  const source=portrait&&image==='photos/cafe.webp'&&matchMedia('(max-width: 640px)').matches?'photos/cafe-cover.webp':image;
  const src=esc(source);
  return '<article class="hero hero-slide campaign-'+layout+(textLayers.some(layer=>layer.enabled)?' has-text-layer':'')+
   '" role="group" aria-roledescription="投影片" aria-label="'+(i+1)+'／'+entries.length+' '+esc(title)+
   '" aria-hidden="'+(i!==index)+'" data-meal-id="'+(id||'')+'" '+(i!==index?'inert':'')+'>'+
   '<div class="hero-photo-frame" data-carousel-photo="'+settings.order[i]+'" style="--carousel-photo-scale:'+(.5+slide.scale*.015)+
   ';--carousel-photo-x:'+slide.x+'%;--carousel-photo-y:'+slide.y+'%;--carousel-backdrop:url(&quot;'+src+'&quot;)">'+
   '<div class="hero-photo-motion"><img src="'+src+'" alt="'+esc(title)+(image.startsWith('data:')?'':'，AI生成餐點示意，非商家實拍')+'" draggable="false" '+
   (source.endsWith('-carousel.webp')?'data-carousel-portrait ':'')+
   (i?'loading="lazy"':'fetchpriority="high"')+'></div>'+textMarkup(textLayers)+'</div>'+
   '<div class="hero-copy" '+(cover?'data-ul-layer="copy" ':'')+'style="--carousel-title-size:'+slide.titleSize+'px;--carousel-body-size:'+slide.bodySize+
   'px;--carousel-eyebrow-size:'+slide.eyebrowSize+'px"><div class="hero-eyebrow">'+esc(eyebrow)+'</div>'+
   '<h1 style="'+style('title','--carousel-title-size')+'">'+esc(title)+'</h1><p style="'+style('body','--carousel-body-size')+'">'+esc(body)+'</p>'+price+'</div></article>';
 }).join('');
 return '<section class="hero-carousel photo-carousel layout-'+settings.layout+
  '" aria-label="主打餐點廣告輪播" aria-roledescription="輪播" aria-describedby="carousel-instructions" tabindex="0">'+
  '<div class="hero-track">'+photos+'</div>'+
  '<span id="carousel-instructions" class="carousel-sr-only">左右滑動或使用左右方向鍵切換照片，空白鍵暫停或繼續。播放與排序設定可在模板的輪播設定調整。</span></section>';
};
window.goHero=go;window.slideHero=step;window.pauseHero=()=>{paused=!paused;if(!paused)focusPaused=false;paint();schedule()};
window.scheduleHero=schedule;
window.setupHero=function(){clearTimeout(heroTimer);clearTimeout(timer);clearTimeout(finishTimer);cancelFade();listeners?.abort();listeners=new AbortController();const options={signal:listeners.signal};moving=false;queue=[];drag=null;focusPaused=false;track=null;const r=root();if(!r)return;
 track=r.querySelector('.hero-track');
 position(false);paint();void track.offsetWidth;
 track.addEventListener('transitionend',e=>{if(!fadeAnimations.length&&e.target===realSlides(r)[index]&&e.propertyName==='opacity')settle()},options);
 r.addEventListener('pointerdown',e=>{if(e.target.closest('button'))return;drag={x:e.clientX,y:e.clientY,id:e.pointerId};clearTimeout(timer);r.setPointerCapture?.(e.pointerId)},options);
 r.addEventListener('pointerup',e=>{if(!drag||e.pointerId!==drag.id)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;drag=null;if(Math.abs(dx)>40&&Math.abs(dx)>Math.abs(dy)*1.2)step(dx<0?1:-1);else if(Math.abs(dx)<8&&Math.abs(dy)<8){window.openHeroMeal();schedule()}else schedule()},options);
 r.addEventListener('pointercancel',()=>{drag=null;schedule()},options);
 r.addEventListener('keydown',e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();step(e.key==='ArrowRight'?1:-1)}else if(e.key==='Enter'){e.preventDefault();window.openHeroMeal()}else if(e.key===' '){e.preventDefault();window.pauseHero()}},options);
 r.addEventListener('focusin',()=>{focusPaused=keyboardMode;if(focusPaused)clearTimeout(timer)},options);
 r.addEventListener('focusout',()=>{setTimeout(()=>{if(root()!==r)return;focusPaused=keyboardMode&&r.contains(document.activeElement);schedule()},0)},options);
 schedule();
};
motion.addEventListener?.('change',()=>{if(motion.matches&&moving)settle()});
window.openCarouselSettings=()=>openSheet('<div class="sheet-head"><div class="eyebrow">CAROUSEL · V1.4</div><h2>首頁輪播設定</h2></div><p>張數與秒數分開設定，只儲存於此瀏覽器，不變更餐點或訂單。</p><form onsubmit="event.preventDefault();saveCarouselSettings(this)"><label>輪播張數<select name="count">'+settings.order.map((_,i)=>'<option value="'+(i+1)+'" '+(settings.count===i+1?'selected':'')+'>'+(i+1)+' 張</option>').join('')+'</select></label><label>每張停留秒數<input name="seconds" type="number" min="2" max="60" step="1" required value="'+settings.seconds+'"></label><label class="coffee-delivery-switch"><input type="checkbox" role="switch" name="autoplay" '+(settings.autoplay?'checked':'')+'>自動輪播</label><p>預設每 5 秒切換；下架只移除輪播項目，不刪原圖或商品。使用減少動態效果設定時保留切換，關閉照片轉場動畫，文字不跟著照片縮放或移動。</p><button class="btn primary" type="submit">儲存輪播設定</button></form><div class="buttons carousel-backup-actions"><button type="button" onclick="exportCarouselTemplate()">匯出輪播與文字層</button><button type="button" onclick="document.getElementById(\'carousel-import-file\').click()">匯入輪播備份</button><input hidden id="carousel-import-file" type="file" accept="application/json,.json" onchange="importCarouselTemplate(this)"></div><p id="carousel-backup-status" role="status"></p><div class="carousel-settings-controls" role="group" aria-label="輪播播放控制"><button type="button" onclick="slideHero(-1)">上一張</button><button type="button" onclick="pauseHero();openCarouselSettings()">'+(paused?'繼續播放':'暫停播放')+'</button><button type="button" onclick="slideHero(1)">下一張</button></div><h3>輪播順序與逐張編輯</h3><p>另有獨立「封面 B · 圖文卡片」，可從模組庫加入；不會替換此封面。</p><label>原封面排版<select onchange="CHAOXI_CAROUSEL.setLayout(this.value)"><option value="separate" '+(settings.layout==='separate'?'selected':'')+'>文字與照片分開</option><option value="overlay" '+(settings.layout==='overlay'?'selected':'')+'>照片上疊字</option></select></label><p>逐張編輯照片、文字層與五種照片轉場；原圖與點餐連結保留。按儲存才套用。</p>'+(lastRemoval?'<button type="button" class="btn secondary" onclick="undoCarouselRemoval()">復原上次下架</button><p class="small">其他儲存或重新載入後，立即復原記錄會清除。</p>':'')+settings.order.map((idx,pos)=>'<div class="carousel-slide-setting"><div class="carousel-setting-row"><span>'+esc(effective(idx).title)+'</span><button type="button" onclick="openCarouselSlideEditor('+idx+')">逐張編輯</button><button type="button" class="carousel-remove-button" onclick="confirmCarouselRemoval('+idx+')" '+(settings.order.length===1?'disabled':'')+'>下架／刪除</button><button type="button" onclick="reorderCarousel('+pos+',-1)" aria-label="上移'+esc(slides[idx].title)+'" '+(pos===0?'disabled':'')+'>↑</button><button type="button" onclick="reorderCarousel('+pos+',1)" aria-label="下移'+esc(slides[idx].title)+'" '+(pos===settings.order.length-1?'disabled':'')+'>↓</button></div><div class="carousel-crop-preview" data-carousel-photo="'+idx+'" style="--carousel-photo-scale:'+(.5+effective(idx).scale*.015)+';--carousel-photo-x:'+effective(idx).x+'%"><img src="'+esc(effective(idx).image)+'" alt="'+esc(effective(idx).title)+'取景預覽" loading="lazy"></div></div>').join(''));
const openCarouselSettingsOriginal=window.openCarouselSettings;
window.openCarouselSettings=()=>{openCarouselSettingsOriginal();const sheet=document.querySelector('#sheet'),extra=allowedSlideIds.filter(id=>!settings.order.includes(id));if(sheet&&settings.campaignUpdateBackup)sheet.insertAdjacentHTML('beforeend','<section class="carousel-campaign-recovery"><h3>首頁輪播已更新</h3><p>已依新版順序展示輪播照片。原先順序、展示張數與移除清單可恢復；播放設定與自訂圖片文字均保留。</p><button type="button" class="btn secondary" onclick="CHAOXI_CAROUSEL.restoreCampaignUpdate()">恢復更新前設定</button></section>');if(sheet&&extra.length)sheet.insertAdjacentHTML('beforeend','<section class="carousel-available-slides"><h3>可加入的其他輪播</h3><p>新增至設定末尾，不會自動增加目前展示張數。可再調整順序或展示張數。</p>'+extra.map(id=>'<div class="carousel-setting-row"><span>'+esc(effective(id).title)+(settings.removedIds.includes(id)?'（已移除）':'（未加入）')+'</span><button type="button" onclick="CHAOXI_CAROUSEL.addSlide('+id+')">加入輪播設定</button></div>').join('')+'</section>');};
const openCarouselSettingsBase=window.openCarouselSettings;
window.openCarouselSettings=()=>{const prior=document.querySelector(':is(#dialog[open],.ul-docked-editor) #sheet form');const pending=prior?.elements?.count&&prior?.elements?.seconds&&prior?.elements?.autoplay?{count:prior.elements.count.value,seconds:prior.elements.seconds.value,autoplay:prior.elements.autoplay.checked}:null;openCarouselSettingsBase();if(pending){const current=document.querySelector('#sheet form');if(current?.elements?.count){current.elements.count.value=String(Math.min(Number(pending.count),settings.order.length));current.elements.seconds.value=pending.seconds;current.elements.autoplay.checked=pending.autoplay;}}document.querySelectorAll('.carousel-crop-preview[data-carousel-photo]').forEach(frame=>{const slide=effective(Number(frame.dataset.carouselPhoto));frame.style.setProperty('--carousel-photo-y',slide.y+'%')})};
window.setCarouselZoom=(id,value)=>{if(!allowedSlideIds.includes(id))return;const next={...settings,zoom:{...settings.zoom,[id]:validZoom(value)}};if(!persistSettings(next))return;document.querySelectorAll('[data-carousel-photo="'+id+'"]').forEach(frame=>frame.style.setProperty('--carousel-photo-scale',zoomScales[settings.zoom[id]]));};
function updatePlayback({count,seconds,autoplay}){
 if(!Number.isInteger(count)||count<1||count>settings.order.length||!Number.isInteger(seconds)||seconds<2||seconds>60||typeof autoplay!=='boolean'){
  toast('請輸入有效張數與秒數');return false;
 }
 if(!persistSettings({...settings,count,seconds,autoplay}))return false;
 render();
 return true;
}
window.saveCarouselSettings=form=>{
 if(updatePlayback({count:Number(form.elements.count.value),seconds:Number(form.elements.seconds.value),autoplay:form.elements.autoplay.checked})){
  closeSheet();toast('輪播設定已更新');
 }
};
// The old listener kept a reference to its previous function; clear both timers.
document.addEventListener('visibilitychange',()=>{clearTimeout(heroTimer);schedule()});
function reorderSlide(from,to){
 if(!Number.isInteger(from)||!Number.isInteger(to)||from<0||to<0||from===to||
    from>=settings.order.length||to>=settings.order.length)return false;
 const order=[...settings.order];
 const [slide]=order.splice(from,1);
 order.splice(to,0,slide);
 if(!persistSettings({...settings,order}))return false;
 render();
 return true;
}
window.reorderCarousel=(pos,delta)=>{const id=settings.order[pos];if(![-1,1].includes(delta)||!reorderSlide(pos,pos+delta))return;openCarouselSettings();const restore=()=>{const frame=document.querySelector('.carousel-crop-preview[data-carousel-photo="'+id+'"]'),row=frame?.closest('.carousel-slide-setting');if(!row)return;row.scrollIntoView({block:'center',behavior:'instant'});const direction=delta<0?'上移':'下移',button=[...row.querySelectorAll('button')].find(node=>node.getAttribute('aria-label')?.startsWith(direction));(button||row.querySelector('button'))?.focus({preventScroll:true})};if(typeof requestAnimationFrame==='function')requestAnimationFrame(restore);else setTimeout(restore,0)};
window.CHAOXI_CAROUSEL={effective,safeImage,cleanTextLayer,transitionKeyframes,animatePhotoPair,transitionNames:{...transitionNames},validateImport,reorderSlide,updatePlayback,
 restoreCampaignUpdate(){const backup=cleanCampaignBackup(settings.campaignUpdateBackup);if(!backup)return false;const order=backup.order.filter(id=>!backup.removedIds.includes(id));if(!order.length)return false;const next={...settings,campaignRevision:defaults.campaignRevision,order,count:Math.min(backup.count,order.length),removedIds:[...backup.removedIds],zoom:{...settings.zoom,...Object.fromEntries(order.map(id=>[id,validZoom(settings.zoom[id])]))}};delete next.campaignUpdateBackup;if(!persistSettings(next))return false;index=0;closeSheet();render();openCarouselSettings();toast('已恢復更新前順序與張數；不會再次自動套用');return true;},
 addSlide(id){if(!allowedSlideIds.includes(id)||settings.order.includes(id))return false;const next={...settings,order:[...settings.order,id],removedIds:settings.removedIds.filter(value=>value!==id),zoom:{...settings.zoom,[id]:validZoom(settings.zoom[id])}};if(!persistSettings(next))return false;render();openCarouselSettings();toast('已加入設定末尾，請依需要調整順序與展示張數');return true;},
 setLayout(value){if(!['separate','overlay'].includes(value))return;if(!persistSettings({...settings,layout:value})){openCarouselSettings();return;}render();openCarouselSettings();},
 saveSlide(id,value){if(!settings.order.includes(id))throw Error('這張輪播已下架');const clean=validateSlide(id,value);if(!persistSettings({...settings,slideOverrides:{...settings.slideOverrides,[id]:clean}}))throw Error('未能儲存，變更尚未套用');render();},
 exportData:()=>({schema:'chaoxi.carousel',schemaVersion:2,settings:clone(settings)}),
 importData(payload){const next=validateImport(payload);if(!persistSettings(next))throw Error('未能儲存，匯入尚未套用');render();},
 removeSlide(id){
  if(!settings.order.includes(id))throw Error('這張輪播已下架');if(settings.order.length<=1)throw Error('至少保留一張輪播，最後一張不能下架');
  const currentId=settings.order.slice(0,settings.count)[index],snapshot={settings:clone(settings),index};
  const order=settings.order.filter(value=>value!==id),slideOverrides={...settings.slideOverrides},zoom={...settings.zoom};delete slideOverrides[id];delete zoom[id];
  const next={...settings,order,slideOverrides,zoom,count:Math.min(settings.count,order.length),removedIds:[...new Set([...settings.removedIds,id])]};
  if(!persistSettings(next,true))throw Error('下架尚未儲存，原輪播保持不變');lastRemoval=snapshot;const retained=order.slice(0,next.count).indexOf(currentId);index=retained>=0?retained:Math.min(snapshot.index,next.count-1);render();
 },
 undoRemoval(){if(!lastRemoval)return false;const previous=lastRemoval;if(!persistSettings(previous.settings,true))throw Error('復原尚未儲存');lastRemoval=null;index=previous.index;render();return true;},
 canUndoRemoval:()=>!!lastRemoval,
 getSettings:()=>clone(settings),getRenderRevision:()=>renderRevision,getIndex:()=>index,slides};
})();

/* Local meal-card drafts. No network upload, publication, or order mutation. */
(() => {
'use strict';
const sizes=['small','medium','large'];
const badgeTypes=['none','signature','manager','popular','new'];
const approvedR5Images=new Set(["photos/skewer-wide-herb-r5/skewer-chicken-01.png", "photos/skewer-wide-herb-r5/skewer-chicken-02.png", "photos/skewer-wide-herb-r5/skewer-chicken-03.png", "photos/skewer-wide-herb-r5/skewer-chicken-04.png", "photos/skewer-wide-herb-r5/skewer-chicken-05.png", "photos/skewer-wide-herb-r5/skewer-chicken-06.png", "photos/skewer-wide-herb-r5/skewer-chicken-07.png", "photos/skewer-wide-herb-r5/skewer-chicken-08.png", "photos/skewer-wide-herb-r5/skewer-chicken-09.png", "photos/skewer-wide-herb-r5/skewer-meat-01.png", "photos/skewer-wide-herb-r5/skewer-meat-02.png", "photos/skewer-wide-herb-r5/skewer-meat-03.png", "photos/skewer-wide-herb-r5/skewer-meat-04.png", "photos/skewer-wide-herb-r5/skewer-meat-05.png", "photos/skewer-wide-herb-r5/skewer-meat-06.png", "photos/skewer-wide-herb-r5/skewer-meat-07.png", "photos/skewer-wide-herb-r5/skewer-meat-08.png", "photos/skewer-wide-herb-r5/skewer-meat-09.png", "photos/skewer-wide-herb-r5/skewer-meat-10.png", "photos/skewer-wide-herb-r5/skewer-seafood-01.png", "photos/skewer-wide-herb-r5/skewer-seafood-02.png", "photos/skewer-wide-herb-r5/skewer-seafood-03.png", "photos/skewer-wide-herb-r5/skewer-seafood-04.png", "photos/skewer-wide-herb-r5/skewer-seafood-05.png", "photos/skewer-wide-herb-r5/skewer-seafood-06.png", "photos/skewer-wide-herb-r5/skewer-seafood-07.png", "photos/skewer-wide-herb-r5/skewer-vegetable-01.png", "photos/skewer-wide-herb-r5/skewer-vegetable-02.png", "photos/skewer-wide-herb-r5/skewer-vegetable-03.png", "photos/skewer-wide-herb-r5/skewer-vegetable-04.png", "photos/skewer-wide-herb-r5/skewer-vegetable-05.png", "photos/skewer-wide-herb-r5/skewer-vegetable-06.png", "photos/skewer-wide-herb-r5/skewer-vegetable-07.png", "photos/skewer-wide-herb-r5/skewer-vegetable-08.png", "photos/skewer-wide-herb-r5/skewer-classic-01.png", "photos/skewer-wide-herb-r5/skewer-classic-02.png", "photos/skewer-wide-herb-r5/skewer-classic-03.png", "photos/skewer-wide-herb-r5/skewer-classic-04.png", "photos/skewer-wide-herb-r5/skewer-classic-05.png", "photos/skewer-wide-herb-r5/skewer-classic-06.png", "photos/skewer-wide-herb-r5/skewer-classic-07.png", "photos/skewer-wide-herb-r5/skewer-classic-08.png", "photos/skewer-wide-herb-r5/skewer-classic-09.png", "photos/skewer-wide-herb-r5/skewer-special-01.png", "photos/skewer-wide-herb-r5/skewer-special-02.png", "photos/skewer-wide-herb-r5/skewer-special-03.png", "photos/skewer-wide-herb-r5/skewer-special-04.png", "photos/skewer-wide-herb-r5/skewer-special-05.png", "photos/skewer-wide-herb-r5/skewer-special-06.png", "photos/skewer-wide-herb-r5/skewer-special-07.png", "photos/skewer-wide-herb-r5/skewer-special-08.png", "photos/skewer-wide-herb-r5/skewer-special-09.png", "photos/skewer-wide-herb-r5/skewer-special-10.png"]);
const placeholderImage='icons/menu-placeholder.svg';
const validImage=v=>v==='' || v===placeholderImage || window.COFFEE_CLOUD_PHOTO?.(v)|| (typeof v==='string' && v.length<=900000 && (approvedR5Images.has(v)||/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v)||/^photos\/[A-Za-z0-9_-]+\.(webp|png|jpg|jpeg)$/.test(v)));
const text=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.trim().length<=max;
const detailLimits={detailDescription:120,detailEyebrow:40,detailBadge:80,detailOptionHeading:40};
function detailFields(value){
 const result={};
 for(const [key,max] of Object.entries(detailLimits)){
  const raw=value[key]??'';
  if(typeof raw!=='string'||raw.trim().length>max)throw Error('詳細視窗文字超過字數限制或格式不正確。');
  result[key]=raw.trim();
 }
 const focal=value.imageFocal??{x:50,y:50};
 if(!focal||!Number.isInteger(focal.x)||!Number.isInteger(focal.y)||focal.x<0||focal.x>100||focal.y<0||focal.y>100)throw Error('圖片焦點請填 0 至 100 的整數。');
 result.imageFocal={x:focal.x,y:focal.y};
 const scale=value.imageScale??100;
 if(!Number.isInteger(scale)||scale<50||scale>200)throw Error('圖片縮放請填 50 至 200 的整數。');
 result.imageScale=scale;
 const detailImageWidth=value.detailImageWidth??100;
 const detailImageHeight=value.detailImageHeight??300;
 if(!Number.isInteger(detailImageWidth)||detailImageWidth<40||detailImageWidth>100)throw Error('詳情圖片顯示區寬度請填 40 至 100 的整數。');
 if(!Number.isInteger(detailImageHeight)||detailImageHeight<160||detailImageHeight>520)throw Error('詳情圖片顯示區高度請填 160 至 520 的整數。');
 result.detailImageWidth=detailImageWidth;
 result.detailImageHeight=detailImageHeight;
 const detailBadgeBorderVisible=value.detailBadgeBorderVisible??true;
 if(typeof detailBadgeBorderVisible!=='boolean')throw Error('分類標籤框線顯示設定不正確。');
 result.detailBadgeBorderVisible=detailBadgeBorderVisible;
 const detailCategoryVisible=value.detailCategoryVisible??false;
 if(typeof detailCategoryVisible!=='boolean')throw Error('餐點分類顯示設定不正確。');
 result.detailCategoryVisible=detailCategoryVisible;
 return result;
}
// Display-only: never change the canonical category keys or placements.
function categoryMarkup(p,esc){
 if(p.detailCategoryVisible!==true)return '';
 const labels=p.detailBadge?[p.detailBadge]:(p.placements||[]).map(x=>(window.categoryDisplayName?.(x.category)||x.category)+'／'+(window.subcategoryDisplayName?.(x.category,x.subcategory)||x.subcategory));
 return '<div class="placement-tags'+(p.detailBadgeBorderVisible===false?' border-hidden':'')+'">'+labels.map(label=>'<span class="chip">'+esc(label)+'</span>').join('')+'</div>';
}
function validate(value){
 if(value&&Object.hasOwn(value,'thumbnailBadge')&&!badgeTypes.includes(value.thumbnailBadge))throw Error('請選擇有效的縮圖標章。');
 if(!value||!sizes.includes(value.cardSize)||!validImage(value.image))throw Error('卡片尺寸或圖片格式不正確。');
 if(!Array.isArray(value.placements)||!value.placements.length||value.placements.length>12||value.placements.some(x=>!text(x.category,40)||!text(x.subcategory,40)||['全部','原版示範'].includes(x.category.trim())||x.subcategory.trim()==='全部'))throw Error('請填寫分類與子分類（最多 40 字），勿使用「全部／原版示範」保留名稱。');
 if(!Array.isArray(value.options)||!value.options.length||value.options.length>20||value.options.some(x=>!text(x.name,40)||x.price!==null&&(!Number.isSafeInteger(x.price)||x.price<1||x.price>100000)))throw Error('至少保留一個份量／口味；價格請填 1 至 100,000 的整數，或留白待設定。');
 const names=value.options.map(o=>o.name.trim());if(new Set(names).size!==names.length)throw Error('份量／口味名稱不可重複。');
 return {...detailFields(value),...(Object.hasOwn(value,'thumbnailBadge')?{thumbnailBadge:value.thumbnailBadge}:{}),cardSize:value.cardSize,image:value.image,placements:value.placements.map(x=>({category:x.category.trim(),subcategory:x.subcategory.trim()})),options:value.options.map(x=>({name:x.name.trim(),price:x.price}))};
}
let catalogBase;
function rebuildCatalog(menu){
 if(!window.RESTAURANT_CATALOG)return;
 catalogBase ||= structuredClone(window.RESTAURANT_CATALOG.categories);
 const cats=structuredClone(catalogBase);
 for(const p of menu)for(const place of p.placements||[]){let cat=cats.find(c=>c.name===place.category);if(!cat){cat={name:place.category,subcategories:[]};cats.push(cat)}if(!cat.subcategories.some(s=>s.name===place.subcategory))cat.subcategories.push({name:place.subcategory});}
 window.RESTAURANT_CATALOG.categories=cats;
}
function applySaved(state,menu){
 const overrides=state.mealCards;
 if(overrides&&typeof overrides==='object')for(const p of menu){if(!Object.hasOwn(overrides,p.id))continue;try{const v=validate(overrides[p.id]);v.placements=v.placements.map(x=>window.RestoCategoryEditor?.resolvePlacement(x,x)||x);if(Object.hasOwn(v,'thumbnailBadge'))p.thumbnailBadge=v.thumbnailBadge;else delete p.thumbnailBadge;p.placements=structuredClone(v.placements);p.cat=v.placements[0].category;p.cardSize=v.cardSize;p.localImage=v.image;Object.assign(p,detailFields(v));const legacyBundle=p.bundlePeople&&v.options.length===1&&v.options[0].name==='內容待定';p.options=legacyBundle?[{name:p.bundlePeople+' 人份',extra:0}]:v.options.map(o=>({name:o.name,extra:0,localPrice:o.price}));}catch{/* Corrupt records never replace a valid menu item. */}}
 rebuildCatalog(menu);
 window.RestoSkewers?.applySaved(state,menu);
}
async function readImage(file){
 if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>5*1024*1024)throw Error('請選擇 5 MB 以內的 PNG、JPEG 或 WebP 圖片。');
 const url=URL.createObjectURL(file);
 let img;
 try{
  img=await new Promise((resolve,reject)=>{
   const image=new Image();
   image.onload=()=>resolve(image);
   image.onerror=()=>reject(Error('圖片無法解碼，請選擇其他檔案。'));
   image.src=url;
  });
 }finally{URL.revokeObjectURL(url);}
 if(!img.naturalWidth||!img.naturalHeight||img.naturalWidth*img.naturalHeight>40000000)throw Error('圖片解析度過大，請先縮小至 4,000 萬像素以下。');
 const scale=Math.min(1,960/img.naturalWidth,960/img.naturalHeight);
 const canvas=document.createElement('canvas');
 canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));
 canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
 const context=canvas.getContext('2d');
 if(!context)throw Error('此瀏覽器無法處理圖片。');
 context.fillStyle='#fff';
 context.fillRect(0,0,canvas.width,canvas.height);
 context.drawImage(img,0,0,canvas.width,canvas.height);
 const data=canvas.toDataURL('image/jpeg',.8);
 if(!validImage(data))throw Error('縮圖仍過大，請換較小圖片。');
 return data;
}
function assertCartOptions(cart,product,options){
 for(const line of cart.filter(entry=>entry.id===product.id)){
  const name=typeof line.option==='object'?line.option?.name:line.option;
  const previous=product.options.find(option=>option.name===name);
  const updated=options.find(option=>option.name===name);
  if(!updated||updated.price!==window.getDishPrice(product,previous))throw Error('「'+name+'」已在點餐單中，請先移除此項再改名、刪除或調價。');
 }
}
function create({state,menu,render,openSheet,closeSheet,toast,esc,money}){
 let draft=null,search='',token=0,returnToDetail=null,inlineHost=null;
 const html=esc;
 function showEditor(markup){
  if(!inlineHost){openSheet(markup);return;}
  inlineHost.hidden=false;
  inlineHost.innerHTML=markup;
  inlineHost.closest('.ul-studio')?.classList.add('ul-inline-product-active');
 }
 function closeInline(){
  if(!inlineHost)return false;
  inlineHost.replaceChildren();inlineHost.hidden=true;
  inlineHost.closest('.ul-studio')?.classList.remove('ul-inline-product-active');
  inlineHost=null;return true;
 }
 function arrangeInline(){
  if(!inlineHost)return;
  const form=inlineHost.querySelector('#meal-form');
  const left=document.createElement('section'),middle=document.createElement('section'),right=document.createElement('section');
  left.className='meal-inline-left';middle.className='meal-inline-middle';right.className='meal-inline-right';
  left.setAttribute('aria-label','照片與版面調整');middle.setAttribute('aria-label','餐點照片預覽');right.setAttribute('aria-label','商品內容編輯');
  const imageField=form.querySelector('fieldset');
  const frame=imageField.querySelector('.meal-preview-frame');
  middle.append(frame);
  left.append(imageField);
  for(const child of [...form.children])right.append(child);
  form.append(left,middle,right);
 }
 const price=(p,o)=>window.getDishPrice(p,o);
 function source(p){return p.localImage||window.chaoxiPhotoFor?.(p)?.file||window.menuArt(p.img)}
 const categoryName=key=>window.categoryDisplayName?.(key)||key;
 const subcategoryName=(cat,key)=>window.subcategoryDisplayName?.(cat,key)||key;
 function listMarkup(){const q=search.toLocaleLowerCase();const items=menu.filter(p=>[p.name,...p.placements.flatMap(x=>[x.category,x.subcategory,categoryName(x.category),subcategoryName(x.category,x.subcategory)])].join(' ').toLocaleLowerCase().includes(q));return '<div class="meal-list">'+items.map(p=>'<button type="button" class="meal-list-item" data-meal-id="'+html(p.id)+'"><img loading="lazy" src="'+html(source(p))+'" alt=""><span><b>'+html(p.name)+'</b><small>'+html(p.placements.map(x=>categoryName(x.category)+'／'+subcategoryName(x.category,x.subcategory)).join('、'))+'</small><small>'+p.options.length+' 個份量／口味 · 卡片'+({small:'小',medium:'中',large:'大'}[p.cardSize]||'中')+'</small></span><span aria-hidden="true">編輯 ›</span></button>').join('')+'</div><p class="small">'+items.length+' 道餐點 · 僅儲存於此瀏覽器，不會上傳圖片或變更正式售價。</p>';}
 function bindList(){document.querySelectorAll('[data-meal-id]').forEach(b=>b.onclick=()=>api.open(b.dataset.mealId));}
 function openList(){closeInline();draft=null;returnToDetail=null;token++;openSheet('<div class="sheet-head"><div class="eyebrow">TEMPLATE / MEAL CARDS</div><h2>餐點卡片設定</h2><p>圖片、縮圖標章、分類、份量與模擬價格，集中在模板編輯。</p></div><label class="meal-search">搜尋餐點<input id="meal-search" type="search" placeholder="餐點或分類" value="'+html(search)+'"></label><div id="meal-list-body">'+listMarkup()+'</div>');document.querySelector('#meal-search').oninput=e=>{search=e.target.value;document.querySelector('#meal-list-body').innerHTML=listMarkup();bindList()};bindList();}
 function finish(){const back=returnToDetail,wasInline=closeInline();returnToDetail=null;draft=null;token++;if(back)return back();if(!wasInline)openList();return '';}
 function rows(){return draft.options.map((o,i)=>'<div class="meal-option" data-option-row><label>份量／口味<input data-option-name maxlength="40" required value="'+html(o.name)+'"></label><label>模擬價格 NT$<input data-option-price type="number" min="1" max="100000" step="1" inputmode="numeric" placeholder="待設定" value="'+(o.price??'')+'"></label><button type="button" class="meal-remove" data-remove-option="'+i+'" aria-label="移除此份量／口味">×</button></div>').join('');}
 function placementRows(){return draft.placements.map((x,i)=>'<div class="meal-placement" data-placement-row data-category-key="'+html(x.categoryKey||'')+'" data-subcategory-key="'+html(x.subcategoryKey||'')+'"><label>分類<input data-category list="meal-categories" maxlength="40" required value="'+html(x.category)+'"></label><label>子分類<input data-subcategory list="meal-subcategories" maxlength="40" required value="'+html(x.subcategory)+'"></label><button type="button" class="meal-remove" data-remove-place="'+i+'" aria-label="移除此分類">×</button></div>').join('');}
 function collect(){const form=document.querySelector('#meal-form');if(!form||!draft)return;draft.name=form.elements.mealName.value.trim();draft.desc=form.elements.mealDescription.value.trim();draft.cardSize=form.elements.cardSize.value;const badge=form.querySelector?.('[name=thumbnailBadge]');if(badge)draft.thumbnailBadge=badge.value;for(const key of Object.keys(detailLimits)){const field=document.querySelector('[name="'+key+'"]');if(field)draft[key]=field.value;}for(const axis of ['x','y']){const field=document.querySelector('[name="focal-'+axis+'"]');if(field)draft.imageFocal[axis]=field.value.trim()===''?NaN:Number(field.value);}const scale=form.querySelector('[name="image-scale"]');if(scale)draft.imageScale=scale.value.trim()===''?NaN:Number(scale.value);for(const key of ['detailImageWidth','detailImageHeight']){const field=form.elements[key];if(field)draft[key]=field.value.trim()===''?NaN:Number(field.value);}const categoryVisible=form.elements.detailCategoryVisible;if(categoryVisible)draft.detailCategoryVisible=categoryVisible.checked;const borderVisible=form.elements.detailBadgeBorderVisible;if(borderVisible)draft.detailBadgeBorderVisible=borderVisible.checked;if(!menu.find(p=>p.id===draft.id)?.skewer)draft.options=[...form.querySelectorAll('[data-option-row]')].map(row=>{const raw=row.querySelector('[data-option-price]').value.trim();return {name:row.querySelector('[data-option-name]').value,price:raw===''?null:Number(raw)}});draft.placements=[...form.querySelectorAll('[data-placement-row]')].map(row=>({category:row.querySelector('[data-category]').value,subcategory:row.querySelector('[data-subcategory]').value,categoryKey:row.dataset?.categoryKey||'',subcategoryKey:row.dataset?.subcategoryKey||''}));}
 function persistCard(p,next){
  const changed=next.options.length!==p.options.length||next.options.some((o,i)=>o.name!==p.options[i]?.name||o.price!==price(p,p.options[i]));
  const badgeChanged=Object.hasOwn(next,'thumbnailBadge')&&next.thumbnailBadge!==(window.RestoMealBadges?.resolve(p)||p.thumbnailBadge||'none');
  if((changed||badgeChanged)&&window.priceEditor&&!window.priceEditor.canEdit())throw Error('請先啟用模板的本機編輯模式，再調整份量、口味、價格或標章。');
  assertCartOptions(state.cart,p,next.options);
  const cards={...(state.mealCards||{}),[p.id]:next};
  try{localStorage.setItem(window.RESTAURANT_STORAGE_KEY||'chaoxi.restaurant.simulator.v1.2',JSON.stringify({...state,mealCards:cards}));}catch{throw Error('儲存空間不足或瀏覽器禁止儲存。變更尚未套用，請縮小圖片或釋放空間後再試。');}
  state.mealCards=cards;applySaved(state,menu);render();
 }
 function setPrice(id,optionName,value){
  if(!window.priceEditor?.canEdit())throw Error('請先啟用模板的本機編輯模式。');
  const p=menu.find(p=>p.id===id),option=p?.options.find(o=>o.name===optionName);
  if(!p||!option)throw Error('餐點或份量已變更，請重新開啟照片詳情。');
  if(p.skewer)throw Error('串燒價格須使用共用的串燒設定。');
  if(value!==null&&(!Number.isSafeInteger(value)||value<1||value>100000))throw Error('價格請填 1 至 100,000 的整數，或留白待設定。');
  if(value===price(p,option))return false;
  const next=validate({...detailFields(p),...(Object.hasOwn(p,'thumbnailBadge')?{thumbnailBadge:p.thumbnailBadge}:{}),cardSize:p.cardSize||'medium',name:p.name,desc:p.desc||'',image:p.localImage||'',placements:structuredClone(p.placements),options:p.options.map(o=>({name:o.name,price:o.name===optionName?value:price(p,o)}))});
  persistCard(p,{...(state.mealCards?.[id]||{}),...next});return true;
 }
 function setOptions(id,options){
  if(!window.priceEditor?.canEdit())throw Error('請先啟用模板的本機編輯模式。');
  const p=menu.find(p=>p.id===id);if(!p||p.skewer)throw Error('餐點不存在，或請改用串燒口味設定。');
  const next=validate({...detailFields(p),...(Object.hasOwn(p,'thumbnailBadge')?{thumbnailBadge:p.thumbnailBadge}:{}),cardSize:p.cardSize||'medium',name:p.name,desc:p.desc||'',image:p.localImage||'',placements:structuredClone(p.placements),options});
  const previous=p.options.map(o=>({name:o.name,price:price(p,o)}));
  if(JSON.stringify(previous)===JSON.stringify(next.options))return false;
  persistCard(p,{...(state.mealCards?.[id]||{}),...next});return true;
 }
 function setBadge(id,value){
  if(!window.priceEditor?.canEdit())throw Error('請先啟用模板的本機編輯模式。');
  if(!badgeTypes.includes(value))throw Error('請選擇既有標章或移除標章。');
  const p=menu.find(p=>p.id===id);if(!p)throw Error('找不到餐點，請重新開啟照片詳情。');
  if((window.RestoMealBadges?.resolve(p)||p.thumbnailBadge||'none')===value)return false;
  const next=validate({...detailFields(p),thumbnailBadge:value,cardSize:p.cardSize||'medium',name:p.name,desc:p.desc||'',image:p.localImage||'',placements:structuredClone(p.placements),options:p.options.map(o=>({name:o.name,price:price(p,o)}))});
  persistCard(p,{...(state.mealCards?.[id]||{}),...next});return true;
 }
 function status(message){const el=document.querySelector('#meal-status');if(el)el.textContent=message;}
 function detailMarkup(){return '<fieldset><legend>商品與詳細視窗文字</legend><label>餐點名稱<input name="mealName" maxlength="60" required value="'+html(draft.name)+'"></label><label>餐點介紹<textarea name="mealDescription" maxlength="240" rows="3">'+html(draft.desc)+'</textarea></label><p class="small">份量／口味區標題留白時會隱藏。</p>'+'<label class="coffee-delivery-switch"><input type="checkbox" role="switch" name="detailCategoryVisible" '+(draft.detailCategoryVisible?'checked':'')+'> 顯示餐點分類</label><p class="small">圖片下方的餐點分類欄位預設隱藏；開啟後顯示下方名稱，留白沿用分類顯示名稱。不影響分類導覽、分組或訂單。</p>'+Object.entries({detailDescription:'詳細視窗說明',detailEyebrow:'詳細視窗眉題',detailBadge:'餐點分類顯示名稱（只改此餐點）',detailOptionHeading:'份量／口味區標題'}).map(([key,label])=>'<label>'+label+'<input name="'+key+'" maxlength="'+detailLimits[key]+'" placeholder="留白沿用原設定" value="'+html(draft[key])+'"></label>').join('')+'<label class="coffee-delivery-switch"><input type="checkbox" role="switch" name="detailBadgeBorderVisible" '+(draft.detailBadgeBorderVisible?'checked':'')+'> 顯示分類標籤框線</label><p class="small">取消勾選只隱藏框線，分類文字與功能仍會保留。</p></fieldset>';}
 function aiMarkup(){
  const svg=body=>'<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+body+'</svg>';
  return '<div class="meal-ai-toolbar" role="group" aria-label="AI 圖片工具">'+
   '<button type="button" class="meal-ai-button" data-meal-ai-action="repair" aria-label="AI 修編：僅補移位後空白" title="AI 修編：僅補移位後空白" aria-describedby="meal-ai-status">'+svg('<path d="M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5M12 7l1.5 3.5L17 12l-3.5 1.5L12 17l-1.5-3.5L7 12l3.5-1.5z"/>')+'</button>'+
   '<button type="button" class="meal-ai-button" data-meal-ai-action="generate" aria-label="AI 生成照片：以目前圖片為參考" title="AI 生成照片：以目前圖片為參考" aria-describedby="meal-ai-status">'+svg('<path d="M13 4H4v16h16v-9M4 16l5-5 4 4 3-3 4 4M18 2v6m-3-3h6"/><circle cx="8" cy="8" r="1"/>')+'</button></div><p id="meal-ai-status" class="meal-ai-status" role="status" aria-live="polite"></p>';
 }
 function focalMarkup(){
  const controls=[['focal-x','圖片焦點 水平',0,100,1,draft.imageFocal.x,'%'],['focal-y','圖片焦點 垂直',0,100,1,draft.imageFocal.y,'%'],['image-scale','照片尺寸縮放',50,200,1,draft.imageScale,'%'],['detailImageWidth','詳情圖片顯示區寬度',40,100,1,draft.detailImageWidth,'%'],['detailImageHeight','詳情圖片顯示區高度',160,520,1,draft.detailImageHeight,' px']];
  return '<div class="meal-focal-controls">'+controls.map(([name,label,min,max,step,value,unit])=>'<label class="meal-focal-control"><span class="meal-focal-label">'+label+'<output id="meal-'+name+'-value">'+value+unit+'</output></span><span class="meal-focal-inputs"><input name="'+name+'" type="range" min="'+min+'" max="'+max+'" step="'+step+'" value="'+value+'" aria-label="'+label+'滑桿"><input type="number" data-meal-number-for="'+name+'" min="'+min+'" max="'+max+'" step="'+step+'" value="'+value+'" aria-label="'+label+'數值"></span></label>').join('')+'</div><p id="meal-focal-help" class="small">可拖曳滑桿、直接輸入數字，或在數字欄按方向鍵微調。上／右增加，下／左減少。按儲存才套用。</p>';
 }

 function previewFocal(){
  if(!draft)return;const {x,y}=draft.imageFocal,scale=draft.imageScale;
  if(!Number.isInteger(x)||!Number.isInteger(y)||x<0||x>100||y<0||y>100||!Number.isInteger(scale)||scale<50||scale>200)return;
  const preview=document.querySelector('#meal-preview'),frame=document.querySelector('.meal-preview-frame');
  if(preview){preview.style.objectPosition=x+'% '+y+'%';preview.style.transform='scale('+(scale/100)+')';}
  if(frame){frame.style.width=draft.detailImageWidth+'%';frame.style.height=Math.min(420,draft.detailImageHeight)+'px';frame.style.marginInline='auto';}
  for(const [name,value,unit] of [['focal-x',x,'%'],['focal-y',y,'%'],['image-scale',scale,'%'],['detailImageWidth',draft.detailImageWidth,'%'],['detailImageHeight',draft.detailImageHeight,' px']]){
   const range=document.querySelector('[name="'+name+'"]'),number=document.querySelector('[data-meal-number-for="'+name+'"]'),output=document.getElementById('meal-'+name+'-value');
   if(range){range.value=value;range.setAttribute('aria-valuetext',value+unit);}
   if(number&&document.activeElement!==number)number.value=value;
   if(output)output.textContent=value+unit;
  }
 }

 function bindPreviewDrag(){
  const frame=document.querySelector('.meal-preview-frame'),preview=document.querySelector('#meal-preview');if(!frame||!preview)return;
  const points=new Map();let drag=null,pinch=null;preview.draggable=false;
  const distance=()=>{const [a,b]=[...points.values()];return a&&b?Math.hypot(a.x-b.x,a.y-b.y):0};
  const stop=event=>{points.delete(event.pointerId);try{preview.releasePointerCapture(event.pointerId)}catch{}pinch=null;if(points.size===1){const [id,point]=[...points][0];drag={id,x:point.x,y:point.y,focalX:draft.imageFocal.x,focalY:draft.imageFocal.y}}else drag=null;if(!points.size)frame.classList.remove('is-dragging')};
  preview.onpointerdown=event=>{if(event.button!==undefined&&event.button!==0)return;points.set(event.pointerId,{x:event.clientX,y:event.clientY});preview.setPointerCapture?.(event.pointerId);frame.classList.add('is-dragging');if(points.size===1)drag={id:event.pointerId,x:event.clientX,y:event.clientY,focalX:draft.imageFocal.x,focalY:draft.imageFocal.y};else if(points.size===2)pinch={distance:Math.max(1,distance()),scale:draft.imageScale};event.preventDefault()};
  preview.onpointermove=event=>{if(!points.has(event.pointerId))return;points.set(event.pointerId,{x:event.clientX,y:event.clientY});if(points.size>=2&&pinch){const scale=Math.max(50,Math.min(200,Math.round(pinch.scale*distance()/pinch.distance))),field=document.querySelector('[name="image-scale"]');draft.imageScale=scale;if(field)field.value=scale;previewFocal();event.preventDefault();return}if(!drag||event.pointerId!==drag.id)return;const width=Math.max(1,frame.clientWidth),height=Math.max(1,frame.clientHeight),x=Math.max(0,Math.min(100,Math.round(drag.focalX-(event.clientX-drag.x)*100/width))),y=Math.max(0,Math.min(100,Math.round(drag.focalY-(event.clientY-drag.y)*100/height)));draft.imageFocal={x,y};const xField=document.querySelector('[name="focal-x"]'),yField=document.querySelector('[name="focal-y"]');if(xField)xField.value=x;if(yField)yField.value=y;previewFocal();event.preventDefault()};
  preview.onpointerup=stop;preview.onpointercancel=stop;preview.onlostpointercapture=stop;
 }

 function draw(){const p=menu.find(p=>p.id===draft.id);showEditor('<div class="sheet-head"><div class="eyebrow">EDIT MEAL CARD</div><h2>'+html(p.name)+'</h2><p>只在按下儲存後套用。份量選項與卡片視覺尺寸互相獨立。</p></div><form id="meal-form" class="meal-form"><fieldset><legend>餐點圖片</legend><img id="meal-preview" class="meal-preview" style="object-position:'+draft.imageFocal.x+'% '+draft.imageFocal.y+'%" src="'+html(draft.image||source({...p,localImage:''}))+'" alt="餐點圖片預覽">'+aiMarkup()+focalMarkup()+'<label>選擇既有餐點圖片<select id="meal-image-select"><option value="">保留目前圖片</option>'+menu.filter(x=>/^photos\//.test(window.chaoxiPhotoFor?.(x)?.file||'')).map(x=>'<option value="'+html(window.chaoxiPhotoFor(x).file)+'">'+html(x.name)+'</option>').join('')+'</select></label><label>從本機選擇圖片<input id="meal-image-file" type="file" accept="image/png,image/jpeg,image/webp" aria-describedby="meal-upload-size"></label><p class="small" id="meal-upload-size">'+html(window.COFFEE_PHOTO_UPLOAD_HINT)+'</p><p class="small">PNG、JPEG、WebP，最大 5 MB；會在本機縮圖後保存，不會上傳。</p><button type="button" id="meal-image-reset" class="btn secondary">恢復原餐點圖片</button><button type="button" id="meal-image-delete" class="btn secondary">刪除照片</button></fieldset>'+detailMarkup()+'<fieldset><legend>分類與子分類</legend><p class="small">可選既有分類或直接輸入；跨分類餐點可保留多組分類。</p><datalist id="meal-categories">'+window.RESTAURANT_CATALOG.categories.map(x=>'<option value="'+html(categoryName(x.name))+'">').join('')+'</datalist><datalist id="meal-subcategories">'+[...new Set(window.RESTAURANT_CATALOG.categories.flatMap(x=>x.subcategories.map(s=>subcategoryName(x.name,s.name))))].map(x=>'<option value="'+html(x)+'">').join('')+'</datalist><div id="meal-placements">'+placementRows()+'</div><button type="button" id="meal-add-place" class="btn secondary">＋ 新增分類</button></fieldset><fieldset '+(p.skewer?'disabled aria-describedby="meal-skewer-note"':window.priceEditor&&!window.priceEditor.canEdit()?'disabled aria-describedby="meal-price-mode-note"':'')+'><legend>份量／口味與價格</legend><p class="small">例如：大碗、中碗、小碗，每個選項分別定價。留白表示待設定，不能加入點餐單。</p><div id="meal-options">'+rows()+'</div><div class="meal-inline-buttons"><button type="button" id="meal-add-option" class="btn secondary">＋ 新增選項</button><button type="button" id="meal-bowl-options" class="btn secondary">加入大碗／中碗／小碗</button></div></fieldset>'+(p.skewer?'<p id="meal-skewer-note" class="callout">串燒口味、價格、供應與數量請使用專用設定；此處只儲存圖片、分類與卡片外觀。<button type="button" id="meal-skewer-settings" class="btn secondary">取消本次卡片變更並開啟串燒設定</button></p>':'')+''+(window.priceEditor&&!window.priceEditor.canEdit()?'<p id="meal-price-mode-note" class="callout">價格與份量需先啟用本機編輯模式。這不是帳號驗證，也不會修改正式價格。<button type="button" id="meal-enable-price-edit" class="btn secondary">取消未存草稿並啟用本機編輯模式</button></p>':'')+'<fieldset><legend>縮圖標章</legend><label>左上角裝飾標章<select name="thumbnailBadge" aria-describedby="meal-badge-note">'+badgeTypes.map(b=>'<option value="'+b+'" '+(draft.thumbnailBadge===b?'selected':'')+'>'+({none:'無標章',signature:'招牌',popular:'超人氣',manager:'店長推薦',new:'新品'}[b])+'</option>').join('')+'</select></label><p id="meal-badge-note" class="small">純裝飾模擬示範，不代表真實人氣、銷量或店長背書；每道餐點可個別設定。</p></fieldset><fieldset><legend>卡片視覺尺寸</legend><label>菜單上的顯示大小<select name="cardSize">'+sizes.map(s=>'<option value="'+s+'" '+(draft.cardSize===s?'selected':'')+'>'+({small:'小卡',medium:'中卡',large:'大卡'}[s])+'</option>').join('')+'</select></label><p class="small">只改顯示大小，不改份量或價格；小螢幕會自動調整。</p></fieldset><p id="meal-status" role="status" aria-live="polite"></p><p class="small">模擬用途，非正式售價。已在點餐單的選項需先移除才能改名、刪除或調價；歷史訂單保留。</p><div class="meal-save-actions"><button class="btn primary" type="submit">儲存餐點卡片</button><button class="btn secondary" type="button" id="meal-cancel">'+(returnToDetail?'取消並返回餐點詳情':'取消變更')+'</button><button class="btn secondary" type="button" id="meal-delete">刪除餐點</button></div></form>');
 const mealPreview=document.querySelector('#meal-preview');if(mealPreview&&!mealPreview.parentElement?.classList.contains('meal-preview-frame')){const frame=document.createElement('div');frame.className='meal-preview-frame';frame.setAttribute('aria-label','拖曳餐點照片調整構圖');mealPreview.before(frame);frame.append(mealPreview);}arrangeInline();previewFocal();bindPreviewDrag();
 // Deliberate unavailable boundary: no request, generated result, asset write, or adoption.
 document.querySelectorAll('[data-meal-ai-action]').forEach(button=>button.onclick=()=>{const message=document.querySelector('#meal-ai-status');if(message)message.textContent='此功能 API 尚未串接';});
 document.querySelector('#meal-enable-price-edit')?.addEventListener('click',()=>{const id=draft.id,host=inlineHost,onReturn=returnToDetail;window.builder?.toggle();api.open(id,{host,onReturn})});
 document.querySelector('#meal-skewer-settings')?.addEventListener('click',()=>{const id=draft.id;draft=null;token++;window.skewers?.open(id)});
 const form=document.querySelector('#meal-form');for(const name of ['focal-x','focal-y','image-scale','detailImageWidth','detailImageHeight']){const field=document.querySelector('[name="'+name+'"]');field.oninput=field.onchange=()=>{collect();previewFocal()};const number=form.querySelector('[data-meal-number-for="'+name+'"]');number.oninput=number.onchange=()=>{if(number.value===''||!number.validity.valid)return;field.value=number.value;collect();previewFocal()};number.onkeydown=event=>{if(!['ArrowLeft','ArrowRight'].includes(event.key))return;event.preventDefault();if(event.key==='ArrowRight')number.stepUp();else number.stepDown();number.dispatchEvent(new Event('input',{bubbles:true}));};}form.onsubmit=e=>{e.preventDefault();api.save()};document.querySelector('#meal-cancel').onclick=finish;
 form.querySelectorAll('[data-remove-option]').forEach(b=>b.onclick=()=>{collect();if(draft.options.length===1)return status('至少保留一個份量／口味。');draft.options.splice(Number(b.dataset.removeOption),1);draw()});
 form.querySelectorAll('[data-remove-place]').forEach(b=>b.onclick=()=>{collect();if(draft.placements.length===1)return status('至少保留一組分類。');draft.placements.splice(Number(b.dataset.removePlace),1);draw()});
 document.querySelector('#meal-add-option').onclick=()=>{collect();if(draft.options.length>=20)return status('最多 20 個選項。');draft.options.push({name:'',price:null});draw()};
 document.querySelector('#meal-bowl-options').onclick=()=>{collect();for(const name of ['大碗','中碗','小碗'])if(!draft.options.some(x=>x.name===name)&&draft.options.length<20)draft.options.push({name,price:null});draw()};
 document.querySelector('#meal-add-place').onclick=()=>{collect();if(draft.placements.length>=12)return status('最多 12 組分類。');draft.placements.push({category:'',subcategory:''});draw()};
 document.querySelector('#meal-image-select').onchange=e=>{if(!e.target.value)return;collect();token++;draft.image=e.target.value;document.querySelector('#meal-preview').src=draft.image;status('已選擇圖片，儲存後套用。')};
 document.querySelector('#meal-image-reset').onclick=()=>{collect();token++;draft.image='';draw()};document.querySelector('#meal-image-file').onchange=e=>api.upload(e.target);
 document.querySelector('#meal-image-delete').onclick=()=>{collect();token++;draft.image=placeholderImage;draw();status('照片已移除，儲存餐點卡片後套用。');};
 document.querySelector('#meal-delete').onclick=()=>{
  try{if(window.categoryEditor.deleteCard(p.id))finish();}
  catch(error){status(error.message);}
 };

 }
 const api={openList,setPrice,setOptions,setBadge,open(id,{onReturn,host}={}){const p=menu.find(x=>x.id===id);if(!p)return;closeInline();inlineHost=host||null;returnToDetail=typeof onReturn==='function'?onReturn:null;token++;draft={id,...detailFields(p),thumbnailBadge:window.RestoMealBadges?.resolve(p)||(badgeTypes.includes(p.thumbnailBadge)?p.thumbnailBadge:'none'),cardSize:p.cardSize||'medium',name:p.name,desc:p.desc||'',image:p.localImage||'',placements:p.placements.map(x=>({category:categoryName(x.category),subcategory:subcategoryName(x.category,x.subcategory),categoryKey:x.category,subcategoryKey:x.subcategory})),options:p.options.map(o=>({name:o.name,price:price(p,o)}))};draw();},async upload(input){const file=input.files?.[0];input.value='';if(!file)return;const current=++token,id=draft?.id;try{status('正在本機處理圖片…');const data=await readImage(file);if(current!==token||draft?.id!==id||!document.querySelector('#meal-form'))return;draft.image=data;document.querySelector('#meal-preview').src=data;status('圖片已在本機準備好，按儲存才會套用。');}catch(e){if(current===token)status(e.message)}},save(){if(!draft||!document.querySelector('#meal-form'))return;collect();let next;try{next=validate({...draft,placements:draft.placements.map(x=>window.RestoCategoryEditor?.resolvePlacement(x,{category:x.categoryKey,subcategory:x.subcategoryKey})||x)});const p=menu.find(x=>x.id===draft.id);if(!draft.name||draft.name.length>60||draft.desc.length>240)throw Error('請輸入有效的餐點名稱與介紹。');persistCard(p,next);if((draft.name!==p.name||draft.desc!==(p.desc||''))&&window.categoryEditor?.saveCard){window.categoryEditor.saveCard({id:p.id,category:p.placements[0].category,subcategory:p.placements[0].subcategory,name:draft.name,desc:draft.desc});}const note=finish();toast('餐點卡片已儲存在本機，歷史訂單不變'+(note?'；'+note:''));}catch(e){status(e.message)}}};
 for(const event of ['close','uls-editor-close'])document.getElementById('dialog')?.addEventListener(event,()=>{token++;draft=null;returnToDetail=null});
 return api;
}
function createPriceEditor({state,menu,openSheet,toast,esc,money,getSelected,showProduct}){
 let draft=null;
 const canEdit=()=>window.builder?.isEditing()===true;
 function enable(){
  if(canEdit()){showProduct();return true;}
  if(!window.builder?.toggle){toast('本機管理模式目前無法開啟。');return false;}
  window.builder.toggle();
  if(!canEdit()){toast('本機管理模式目前無法開啟。');return false;}
  showProduct();toast('已開啟本機管理模式，可直接修改目前餐點；這不是真管理員驗證。');return true;
 }
 const status=message=>{const el=document.getElementById('detail-price-status');if(el)el.textContent=message;else toast(message)};
 function cancel(){draft=null;showProduct();}
 function openCurrent(){
  if(!canEdit()){toast('請先啟用本機管理模式。');return false;}
  const selected=getSelected(),p=selected?.p,o=p?.options[selected.choice];if(!p||!o)return false;
  const conf=p.skewer?window.RestoSkewers.configuration(state,p.id):null;
  if(p.skewer&&!conf.flavors.includes(o.name))return open();
  draft={id:p.id,option:o.name,mode:'single'};
  openSheet('<div class="sheet-head"><div class="eyebrow">CURRENT PRICE</div><h2>'+esc(p.name)+' · '+esc(o.name)+'</h2><p>直接修改目前選取的份量／口味價格；其他選項不變。</p></div><form id="detail-current-price-form" class="price-editor"><label>目前價格 NT$<input name="price" type="number" min="1" max="100000" step="1" inputmode="numeric" placeholder="待設定" value="'+(window.getDishPrice(p,o)??'')+'"></label><p id="detail-price-status" role="status" aria-live="polite"></p><div class="buttons"><button type="submit" class="btn primary">儲存目前價格</button><button type="button" id="detail-current-price-cancel" class="btn secondary">取消並返回餐點</button></div></form>');
  const form=document.getElementById('detail-current-price-form');form.onsubmit=e=>{e.preventDefault();try{const raw=form.elements.price.value.trim(),value=raw===''?null:Number(raw);if(value!==null&&(!Number.isSafeInteger(value)||value<1||value>100000))throw Error('價格請填 1 至 100,000 的整數，或留白待設定。');let changed;if(p.skewer){const latest=window.RestoSkewers.configuration(state,p.id),next={...latest,flavorPrices:{...latest.flavorPrices,[o.name]:value},price:latest.flavors[0]===o.name?value:latest.price};changed=(latest.flavorPrices[o.name]??null)!==value;if(changed)window.skewers.saveConfig(p.id,next);}else changed=window.mealEditor.setPrice(p.id,o.name,value);draft=null;showProduct();toast(changed?'目前價格已儲存，模板及購物車計價同步；歷史訂單不變':'價格未變更');}catch(error){status(error.message)}};
  document.getElementById('detail-current-price-cancel').onclick=cancel;return true;
 }
 function open(){
  if(!canEdit()){toast('請先啟用模板的本機編輯模式。');return false;}
  const selected=getSelected(),p=selected?.p,o=p?.options[selected.choice];if(!p||!o)return false;
  const conf=p.skewer?window.RestoSkewers.configuration(state,p.id):null;
  draft={id:p.id,option:o.name};
  const rows=p.skewer?window.RestoSkewers.flavors.map(name=>'<div class="meal-option" data-detail-skewer-option><label class="skewer-check"><input type="checkbox" data-detail-option-enabled value="'+esc(name)+'" '+(conf.flavors.includes(name)?'checked':'')+'> '+esc(name)+'</label><label>價格 NT$<input data-detail-option-price type="number" min="1" max="100000" step="1" inputmode="numeric" placeholder="待設定" value="'+(conf.flavorPrices?.[name]??'')+'"></label></div>').join(''):p.options.map(option=>'<div class="meal-option" data-detail-option><label>份量／口味<input data-detail-option-name maxlength="40" required value="'+esc(option.name)+'"></label><label>價格 NT$<input data-detail-option-price type="number" min="1" max="100000" step="1" inputmode="numeric" placeholder="待設定" value="'+(window.getDishPrice(p,option)??'')+'"></label></div>').join('');
  openSheet('<div class="sheet-head"><div class="eyebrow">LOCAL OPTION EDITOR</div><h2>'+esc(p.name)+' · 份量／口味與價格</h2><p>直接編輯此餐點全部選項；計價與購物車共用同一份資料。本機編輯模式不是管理員帳號驗證。</p></div><section class="price-editor"><form id="detail-price-form"><div class="meal-options">'+rows+'</div><p>'+(p.skewer?'勾選支援口味並分別定價；供應、數量及組合內容沿用串燒專用設定。':'可直接改份量／口味名稱與對應價格；至少保留一個選項。')+' 已在點餐單的項目須先移除才能改名、刪除或調價；歷史訂單保留。</p><p id="detail-price-status" role="status" aria-live="polite"></p><div class="buttons"><button type="submit" class="btn primary">儲存全部選項</button><button type="button" id="detail-price-cancel" class="btn secondary">取消並返回餐點</button></div></form></section>');
  const form=document.getElementById('detail-price-form');form.onsubmit=e=>{e.preventDefault();save(form)};document.getElementById('detail-price-cancel').onclick=cancel;return true;
 }
 const badgeLabels={none:'移除標章',signature:'招牌',manager:'店長推薦',popular:'超人氣',new:'新品'};
 function badgeMarkup(p){const kind=window.RestoMealBadges?.resolve(p)||p.thumbnailBadge||'none';return kind!=='none'&&badgeLabels[kind]?'<span class="chip detail-meal-badge" data-detail-badge="'+kind+'" title="純裝飾模擬示範，非真實人氣、銷量或店長背書">'+esc(badgeLabels[kind])+'</span>':'';}
 function badgeControls(p){
  if(!canEdit())return '';const current=window.RestoMealBadges?.resolve(p)||p.thumbnailBadge||'none';
  return '<div class="detail-badge-actions" role="group" aria-label="直接設定此餐點標章">'+Object.entries(badgeLabels).map(([kind,label])=>'<button type="button" class="btn secondary" data-detail-badge-choice="'+kind+'" aria-pressed="'+(current===kind)+'" onclick="priceEditor.setBadge(\''+kind+'\')">'+esc(label)+'</button>').join('')+'</div><p class="small detail-badge-note">本機裝飾標章，非真實人氣、銷量或店長背書；不會修改正式資料。</p>';
 }
 function setBadge(value){
  if(!canEdit()){toast('請先啟用模板的本機編輯模式。');return false;}
  const p=getSelected()?.p;if(!p)return false;
  try{const changed=window.mealEditor.setBadge(p.id,value);showProduct();toast(changed?(value==='none'?'已移除本機標章':'本機標章已儲存，模板與商品卡同步'):'標章未變更');return true;}catch(e){toast(e.message);return false;}
 }
 function openTemplate(){
  if(!canEdit()){toast('請先啟用模板的本機編輯模式。');return false;}
  const selected=getSelected(),p=selected?.p,o=p?.options[selected.choice];if(!p||!o)return false;
  const previous={id:p.id,option:o.name,qty:selected.qty};draft=null;
  window.mealEditor.open(p.id,{onReturn:()=>{
   const meal=menu.find(p=>p.id===previous.id),current=getSelected();if(!meal||!current)return '';
   const found=meal.options.findIndex(o=>o.name===previous.option),rule=meal.skewerConfig?.quantity||{min:1,max:99,step:1};
   const validQty=Number.isInteger(previous.qty)&&previous.qty>=rule.min&&previous.qty<=rule.max&&(previous.qty-rule.min)%rule.step===0;
   current.p=meal;current.choice=found<0?0:found;current.qty=validQty?previous.qty:rule.min;showProduct();
   const note=found<0?'原選項已變更，請重新確認份量或口味':!validQty?'數量規則已變更，請重新確認數量':'';if(note)toast(note);return note;
  }});return true;
 }
 function save(form){
  if(!draft||form!==document.getElementById('detail-price-form'))return false;
  try{
   if(!canEdit())throw Error('本機編輯模式已關閉，價格未變更。');
   const selected=getSelected(),p=menu.find(p=>p.id===draft.id);if(!p||selected?.p.id!==draft.id)throw Error('餐點已變更，請重新開啟餐點詳情。');
   let changed;
   if(p.skewer){
    const conf=window.RestoSkewers.configuration(state,p.id),flavors=[],flavorPrices={};
    for(const row of form.querySelectorAll('[data-detail-skewer-option]')){if(!row.querySelector('[data-detail-option-enabled]').checked)continue;const name=row.querySelector('[data-detail-option-enabled]').value,raw=row.querySelector('[data-detail-option-price]').value.trim(),value=raw===''?null:Number(raw);if(value!==null&&(!Number.isSafeInteger(value)||value<1||value>100000))throw Error(name+'價格請填 1 至 100,000 的整數，或留白待設定。');flavors.push(name);flavorPrices[name]=value;}
    const next={...conf,flavors,flavorPrices,price:flavors.length?flavorPrices[flavors[0]]:null};changed=JSON.stringify(conf)!==JSON.stringify(window.RestoSkewers.validate(p.id,next));if(changed)window.skewers.saveConfig(p.id,next);
   }else{
    const options=[...form.querySelectorAll('[data-detail-option]')].map(row=>{const raw=row.querySelector('[data-detail-option-price]').value.trim();return {name:row.querySelector('[data-detail-option-name]').value,price:raw===''?null:Number(raw)}});
    changed=window.mealEditor.setOptions(p.id,options);
   }
   draft=null;showProduct();toast(changed?'份量／口味與價格已儲存，模板及購物車計價同步；歷史訂單不變':'設定未變更');return true;
  }catch(e){status(e.message);return false;}
 }
 for(const event of ['close','uls-editor-close'])document.getElementById('dialog')?.addEventListener(event,()=>{draft=null});
 return {canEdit,enable,openCurrent,open,openTemplate,save,cancel,setBadge,badgeControls,badgeMarkup};
}
window.RestoMealEditor={create,createPriceEditor,applySaved,validate,validImage,readImage,assertCartOptions,categoryMarkup};
})();

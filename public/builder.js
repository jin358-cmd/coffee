/* Restaurant module editor. Layout and text overrides never mutate order history. */
(() => {
'use strict';
const defaultNavIconSize='17';
const coverGlassPanels=[
 [
  ['glassTransparency','自取／內用透明度','58',0],
  ['glassWidth','自取／內用面板寬度','78',50],
  ['glassHeight','自取／內用面板高度','94',76,160],
 ],
 [
  ['navGlassTransparency','底部導覽透明度','55',0],
  ['navGlassWidth','底部導覽面板寬度','100',80],
  ['navGlassHeight','底部導覽面板高度','62',54,104],
  ['navGlassIconSize','底部導覽圖示尺寸',defaultNavIconSize,12,36],
 ],
];
const productGlassFields=[
 ['productGlassTransparency','點餐頁毛玻璃透明度','26',0],
 ['productGlassWidth','下方點餐面板寬度','96',70],
 ['productGlassHeight','點餐區高度','270',180,720],
];
const coverGlassFields=[...coverGlassPanels.flat(),...productGlassFields];
const defs={
 hero_editorial:{title:'封面 B · 圖文卡片',category:'品牌',group:'hero',fields:[['eyebrow','上方小標','嘉恩咖啡'],['title','主標題','在嘉恩喝一杯'],['body','說明','一張照片，一段分享的故事。'],['image','圖片','photos/cafe.webp'],['mealId','連結餐點','flat-white'],['button','按鍵文字','看看這道菜'],['coverWidth','卡片寬度','100'],['coverHeight','卡片高度','360']]},
 hero:{title:'封面主視覺',category:'品牌',group:'hero',fields:[['title','主標題','馥列白'],['body','說明內文','雙份濃縮與細緻奶泡。'],['button','按鍵文字','看看這道菜']]},
 notice:{title:'公告／自由文字',category:'內容',group:'hero',fields:[['title','公告標題','今日店訊'],['body','公告內文','在這裡加入營業時間、活動或取餐提醒。']]},
 modes:{title:'取餐方式',category:'訂購',group:'modes',fields:[['pickup','自取標題','自取'],['pickupDescription','自取說明','現點現做・到店取餐'],['dineinButtonLabel','內用按鍵名稱','店內用餐'],['deliveryButtonLabel','外送按鍵名稱','外送'],['memberTitle','會員區主標題','嘉恩會員'],['memberSubtitle','會員區說明','會員資訊示意'],['memberTextVisible','會員文字顯示','true'],
  ['headerNameSize','店名 字級','24'],['headerNameFont','店名 字型','sans'],['headerNameX','店名 水平位置','0'],['headerNameY','店名 垂直位置','0'],
  ['headerAddressSize','地址 字級','13'],['headerAddressFont','地址 字型','sans'],['headerAddressX','地址 水平位置','0'],['headerAddressY','地址 垂直位置','0'],
  ['headerTimeSize','取餐時間 字級','13'],['headerTimeFont','取餐時間 字型','sans'],['headerTimeX','取餐時間 水平位置','0'],['headerTimeY','取餐時間 垂直位置','0'],...coverGlassFields]},
 menu_heading:{title:'菜單標題',category:'菜單',group:'menu',fields:[['title','主標題','嘉恩咖啡菜單'],['body','說明內文','咖啡、甜點、調酒與飲品 · 價格僅供測試']]},
 search:{title:'餐點搜尋',category:'菜單',group:'menu',fields:[['placeholder','提示文字','餐點、口味、地方特色…']]},
 categories:{title:'主要分類',category:'菜單',group:'menu',fields:[]},
 subcategories:{title:'細部分類',category:'菜單',group:'menu',fields:[]},
 products:{title:'商品卡片／清單',category:'商品',group:'menu',fields:[]},
 store_info:{title:'頁尾店家資訊',category:'品牌',group:'store_info',fields:[['name','店名','嘉恩咖啡'],['address','地址','台南市永康區竹林街28巷12號'],['phone','電話',''],['hours','營業時間','09:00–19:00']]},
 footer:{title:'頁尾說明／匯出',category:'內容',group:'menu',fields:[['body','頁尾內文','本頁菜單及價格為版型示範。']]},
 merchant_payments:{title:'店家收款與對帳',category:'帳務',group:'modes',fields:[]},
};
const orderButtonTextKeys={pickup:'pickup',dinein:'dineinButtonLabel',delivery:'deliveryButtonLabel'};
const orderTextFields=defs.modes.fields.filter(([key])=>key!=='memberTextVisible'&&!key.startsWith('header')&&!coverGlassFields.some(([glassKey])=>glassKey===key));
const textTargets={
 hero_editorial:{eyebrow:'.editorial-cover-copy small',title:'.editorial-cover-copy h2',body:'.editorial-cover-copy p',button:'.editorial-cover-copy button'},
 notice:{title:'.content-notice h2',body:'.content-notice p'},
 menu_heading:{title:'.menu-head h2',body:'.catalog-note'},
 search:{placeholder:'.catalog-search input'},
 footer:{body:'.catalog-foot span'},
 store_info:{name:'.store-contact h2',address:'.store-contact address',phone:'.store-contact-links a',hours:'.store-contact-links span'},
 modes:{pickup:'.service > :first-child strong',pickupDescription:'.service > :first-child small',
  memberTitle:'.member-name strong',memberSubtitle:'.member-name small',deliveryButtonLabel:'[data-coffee-order="delivery"] strong'},
};
const baseTypes=['hero','hero_editorial','modes','merchant_payments','menu_heading','search','categories','subcategories','products','footer','store_info'];
const sizes={s:'小 · 1/3 寬',m:'中 · 1/2 寬',l:'大 · 2/3 寬',xl:'全寬'};
function create(ctx){
 const {state,menu,save,render,openSheet,closeSheet,toast,esc,icons}=ctx;
 const originals=new Map(menu.map(p=>[p.id,{name:window.RestoCategoryEditor?.originalName(p.id)||p.name,desc:p.desc,tag:p.tag||''}]));
 let editing=false,undoStack=[],redoStack=[],drag=null,dragTarget=null,importPending=null,importEpoch=0;
 const seed=()=>({version:2,modules:baseTypes.map(type=>({id:type,type,size:'xl',visible:['hero_editorial','merchant_payments'].includes(type)?false:type==='hero'?state.tpl.showHero:type==='modes'?state.tpl.showModes:true})).sort((a,b)=>(state.tpl.modules.indexOf(defs[a.type].group)<0?99:state.tpl.modules.indexOf(defs[a.type].group))-(state.tpl.modules.indexOf(defs[b.type].group)<0?99:state.tpl.modules.indexOf(defs[b.type].group))),content:{},dishOverrides:{},dishOrder:menu.map(p=>p.id),legacyOrder:JSON.stringify(state.tpl.modules)});
 const validRecord=v=>v&&typeof v==='object'&&!Array.isArray(v);
 function validate(value){
  if(!validRecord(value)||value.version!==2||!Array.isArray(value.modules)||(value.modules.length>52||value.modules.filter(m=>!['hero_editorial','store_info'].includes(m?.id)).length>50))throw Error('不是支援的 v2 細部模組模版。');
  // Add the independent footer to older templates without changing existing positions.
  if(!value.modules.some(m=>m.id==='store_info'))value={...value,modules:[...value.modules,{id:'store_info',type:'store_info',size:'xl',visible:true}]};
  if(!value.modules.some(m=>m.id==='hero_editorial'))value={...value,modules:[...value.modules,{id:'hero_editorial',type:'hero_editorial',size:'xl',visible:false}]};
  if(!value.modules.some(m=>m.id==='merchant_payments'))value={...value,modules:[...value.modules,{id:'merchant_payments',type:'merchant_payments',size:'xl',visible:false}]};
  const seen=new Set();
  const modules=value.modules.map(m=>{if(!validRecord(m)||!Object.hasOwn(defs,m.type)||!Object.hasOwn(sizes,m.size)||typeof m.id!=='string'||!/^[-a-zA-Z0-9_]{1,60}$/.test(m.id)||['__proto__','constructor','prototype'].includes(m.id)||seen.has(m.id)||typeof m.visible!=='boolean')throw Error('模組 ID、類型、尺寸或顯示設定不正確。');seen.add(m.id);return {id:m.id,type:m.type,size:m.size,visible:m.visible}});
  if(!baseTypes.every(t=>modules.some(m=>m.id===t&&m.type===t)))throw Error('必要模組的資料不可缺少，可改為隱藏。');
  if(modules.some(m=>!baseTypes.includes(m.id)&&m.type!=='notice'))throw Error('僅公告可新增多個副本。');
  const content={};for(const m of modules){const source=value.content?.[m.id];if(!source)continue;if(!validRecord(source))throw Error('內文格式不正確。');content[m.id]={};for(const [key] of defs[m.type].fields)if(Object.hasOwn(source,key)){if(typeof source[key]!=='string'||source[key].length>2000)throw Error('內文長度超過限制。');content[m.id][key]=source[key]}}
  for(const [key,label,,min,max=100] of coverGlassFields){
   const setting=content.modes?.[key];
   if(setting!==undefined&&(!/^[0-9]{1,3}$/.test(setting)||Number(setting)<min||Number(setting)>max)){
    throw Error(label+'需為 '+min+' 至 '+max+(/(?:Height|IconSize)$/.test(key)?' 像素。':'%。'));
   }
  }
  if(content.hero_editorial){const c=content.hero_editorial;if(c.image!==undefined&&!/^photos\/[A-Za-z0-9_-]+\.(?:png|jpe?g|webp)$/.test(c.image))throw Error('獨立封面圖片格式不正確。');if(c.mealId!==undefined&&!menu.some(p=>p.id===c.mealId))throw Error('獨立封面餐點不存在。');if(c.coverWidth!==undefined&&(!/^\d{2,3}$/.test(c.coverWidth)||Number(c.coverWidth)<40||Number(c.coverWidth)>100))throw Error('封面 B 寬度需為 40 至 100%。');if(c.coverHeight!==undefined&&(!/^\d{3}$/.test(c.coverHeight)||Number(c.coverHeight)<220||Number(c.coverHeight)>720))throw Error('封面 B 高度需為 220 至 720 像素。');}
  const dishOverrides={};if(validRecord(value.dishOverrides))for(const [id,fields] of Object.entries(value.dishOverrides)){if(!originals.has(id)||!validRecord(fields))throw Error('商品 ID 不存在。');dishOverrides[id]={};for(const key of ['name','desc','tag'])if(Object.hasOwn(fields,key)){if(typeof fields[key]!=='string'||fields[key].length>(key==='desc'?240:key==='name'?60:50)||key==='name'&&!fields[key].trim())throw Error('商品內文欄位不正確。');dishOverrides[id][key]=fields[key]}}
  const dishOrder=Array.isArray(value.dishOrder)?value.dishOrder:[];if(dishOrder.some(id=>!originals.has(id))||new Set(dishOrder).size!==dishOrder.length)throw Error('商品排序 ID 不正確。');
  const moduleIcons={};for(const key of ['pickup','membership']){const image=value.moduleIcons?.[key];if(image){if(!window.RestoModuleIcons?.valid(image))throw Error('圖示資料不正確。');moduleIcons[key]=image}}
  const moduleIconSizes={};for(const key of ['pickup']){const size=value.moduleIconSizes?.[key]??44;if(!Number.isInteger(size)||size<36||size>56)throw Error('自取圖示尺寸需為 36 至 56 像素。');moduleIconSizes[key]=size}
  const coverLayout=window.CoffeeCoverLayout?.validate(value.coverLayout);
  const typography={};
  for(const m of modules){const type=window.CoffeeCoverLayout?.cleanType(value.typography?.[m.id],Object.keys(m.type==='products'?window.CoffeeCoverLayout.productTypeLabels:textTargets[m.type]||{}));if(type&&Object.keys(type).length)typography[m.id]=type;}
  return {version:2,modules,content,moduleIcons,moduleIconSizes,dishOverrides,coverLayout,typography,dishOrder:[...dishOrder,...menu.map(p=>p.id).filter(id=>!dishOrder.includes(id))],legacyOrder:typeof value.legacyOrder==='string'?value.legacyOrder:JSON.stringify(state.tpl.modules)};
 }
 try{state.builder=state.builder?validate(state.builder):seed()}catch{state.builder=seed();toast('已載入安全預設模組，商品與訂單資料保留')}
 window.RestoCategoryEditor?.migrateNames(state);
 function registerDish(p){if(!p||typeof p.id!=='string'||originals.has(p.id))return;originals.set(p.id,{name:window.RestoCategoryEditor?.originalName(p.id)||p.name,desc:p.desc,tag:p.tag||''});if(state.builder&&!state.builder.dishOrder.includes(p.id))state.builder.dishOrder.push(p.id)}
 function applyDishes(){menu.forEach(registerDish);for(const p of menu){Object.assign(p,originals.get(p.id),state.builder.dishOverrides[p.id]||{})}const ranks=new Map(state.builder.dishOrder.map((id,i)=>[id,i]));menu.sort((a,b)=>ranks.get(a.id)-ranks.get(b.id))}
 applyDishes();
 const snapshot=()=>structuredClone(state.builder);
 function checkpoint(){undoStack.push(snapshot());if(undoStack.length>30)undoStack.shift();redoStack=[]}
 function commit(){applyDishes();save();render()}
 const module=id=>state.builder.modules.find(m=>m.id===id);
 const value=(m,key)=>{
  const saved=state.builder.content[m.id]?.[key];
  const fallback=defs[m.type].fields.find(f=>f[0]===key)?.[2]??'';
  if(m.type==='store_info'&&['address','hours'].includes(key)&&!saved?.trim())return fallback;
  return saved??fallback;
 };
 function moduleTypography(id,key){return state.builder.typography?.[id]?.[key];}
 function moduleTypeControls(m){
  if(m.type==='products')return window.CoffeeCoverLayout.productTypeControls(state.builder.typography?.[m.id],true);
  const targets=textTargets[m.type]||{};
  return defs[m.type].fields.filter(([key])=>Object.hasOwn(targets,key)).map(([key,label])=>
   window.CoffeeCoverLayout.typeControls(key,label,moduleTypography(m.id,key),true)).join('');
 }
 function styledModule(m,html,type=state.builder.typography?.[m.id]){
  if(!type||!Object.keys(type).length)return html;
  const frag=readHtml(html);
  for(const [key,style] of Object.entries(type)){
   const selector=textTargets[m.type]?.[key];
   if(selector)for(const node of frag.querySelectorAll(selector))node.style.cssText+=';'+window.CoffeeCoverLayout.typeStyle(style);
  }
  const holder=document.createElement('div');
  holder.append(frag);
  return holder.innerHTML;
 }
 function bindModuleTypePreview(form){
  const update=()=>{
   const type=window.CoffeeCoverLayout.readType(form);
   for(const field of form.querySelectorAll('[data-ul-type]')){
    const key=field.dataset.ulType,sample=field.querySelector('[data-ul-type-sample]');
    sample.textContent=form.elements[key]?.value||'文字預覽';
    sample.style.cssText=window.CoffeeCoverLayout.typeStyle(type[key]);
   }
  };
  form.addEventListener('input',update);
  update();
 }
 function editorialMarkup(m,override){const get=key=>override?.[key]??value(m,key),image=get('image'),width=Math.max(40,Math.min(100,Number(get('coverWidth'))||100)),height=Math.max(220,Math.min(720,Number(get('coverHeight'))||360));return '<section class="editorial-cover" aria-label="封面 B 圖文卡片" style="width:'+width+'%;min-height:'+height+'px;margin-inline:auto"><div class="editorial-cover-photo"><img src="'+esc(/^photos\/[A-Za-z0-9_-]+\.(?:png|jpe?g|webp)$/.test(image)?image:'photos/cafe.webp')+'" alt="'+esc(get('title'))+'，餐點情境示意" loading="lazy"></div><div class="editorial-cover-copy"><small>'+esc(get('eyebrow'))+'</small><h2>'+esc(get('title'))+'</h2><p>'+esc(get('body'))+'</p><button type="button" class="btn secondary" onclick="item('+esc(JSON.stringify(get('mealId')))+')">'+esc(get('button'))+'</button></div></section>';}
 function persistEditorial(next,nextTpl=state.tpl,recordUndo=true,nextMerchant=state.merchantAdmin,layoutRevision){
  const changes={tpl:nextTpl,builder:next,merchantAdmin:nextMerchant};
  if(layoutRevision){
   changes.ulsLayoutSavedAt=layoutRevision.savedAt??null;
   changes.ulsLayoutReleaseVersion=layoutRevision.releaseVersion??null;
   changes.ulsLayoutLocalCommit=layoutRevision.localCommit??null;
   if(layoutRevision.counter)changes.ulsLocalCommitCounter=layoutRevision.counter;
   if(layoutRevision.cloudVersion)changes.ulsCloudVersion=layoutRevision.cloudVersion;
  }
  try{
   localStorage.setItem(window.RESTAURANT_STORAGE_KEY||'chaoxi.restaurant.simulator.v1.2',JSON.stringify({...state,...changes}));
  }catch{toast('本機儲存失敗，模組變更尚未套用');return false;}
  const dishesChanged=JSON.stringify(next.dishOverrides)!==JSON.stringify(state.builder.dishOverrides)
   ||JSON.stringify(next.dishOrder)!==JSON.stringify(state.builder.dishOrder);
  if(recordUndo)checkpoint();
  Object.assign(state,changes);
  if(dishesChanged)applyDishes();
  render();
  return true;
 }

 function editEditorial(m){const choices=new Map((window.CHAOXI_CAROUSEL?.slides||[]).map(s=>[s.image,s.title]));choices.set(value(m,'image'),'目前選用圖片');openSheet(header('INDEPENDENT COVER B','封面 B · 圖文卡片')+'<p>這是獨立模組，可與原封面同時顯示。改動不會變更原輪播的圖片、文字、順序或張數。</p><div id="editorial-cover-preview">'+styledModule(m,editorialMarkup(m))+'</div><form id="editorial-cover-form" class="builder-form"><label>模組尺寸<select name="size">'+Object.entries(sizes).map(([k,label])=>'<option value="'+k+'" '+(m.size===k?'selected':'')+'>'+label+'</option>').join('')+'</select></label>'+defs.hero_editorial.fields.filter(([key])=>!['image','mealId'].includes(key)).map(([key,label])=>'<label>'+label+(key==='body'?'<textarea name="'+key+'" maxlength="2000">'+esc(value(m,key))+'</textarea>':'<input name="'+key+'" maxlength="120" value="'+esc(value(m,key))+'">')+'</label>').join('')+moduleTypeControls(m)+'<label>獨立封面照片<select name="image">'+[...choices].map(([image,title])=>'<option value="'+esc(image)+'" '+(image===value(m,'image')?'selected':'')+'>'+esc(title)+'</option>').join('')+'</select></label><label>點擊按鍵開啟餐點<select name="mealId">'+menu.map(p=>'<option value="'+esc(p.id)+'" '+(p.id===value(m,'mealId')?'selected':'')+'>'+esc(p.name)+'</option>').join('')+'</select></label><p class="small">手機照片在上、深色文字卡片在下；寬版照片在左、文字在右。可在模組庫獨立加入、隱藏或移動。</p><div class="buttons"><button type="submit" class="btn primary">儲存獨立封面</button><button type="button" class="btn secondary" id="editorial-cover-cancel">取消</button></div></form>');const form=document.getElementById('editorial-cover-form');bindModuleTypePreview(form);form.addEventListener('input',()=>{const content=Object.fromEntries(defs.hero_editorial.fields.map(([key])=>[key,form.elements[key].value]));document.getElementById('editorial-cover-preview').innerHTML=styledModule(m,editorialMarkup(m,content),window.CoffeeCoverLayout.readType(form));document.querySelector('#editorial-cover-preview button').disabled=true;});form.onsubmit=e=>{e.preventDefault();saveModule(m.id,form)};document.getElementById('editorial-cover-cancel').onclick=closeSheet;document.querySelector('#editorial-cover-preview button').disabled=true;}
 function installEditorialSizeControls(){const form=document.getElementById('editorial-cover-form');if(!form||form.dataset.sizeControls==='ready')return;form.dataset.sizeControls='ready';for(const spec of [{name:'coverWidth',min:40,max:100,unit:'%'},{name:'coverHeight',min:220,max:720,unit:' px'}]){const number=form.elements[spec.name];if(!number)continue;number.type='number';number.min=spec.min;number.max=spec.max;number.step=1;number.inputMode='numeric';const slider=document.createElement('input'),output=document.createElement('output');slider.type='range';slider.min=spec.min;slider.max=spec.max;slider.step=1;slider.value=number.value;slider.setAttribute('aria-label',number.closest('label')?.firstChild?.textContent?.trim()+'滑桿');output.textContent=number.value+spec.unit;slider.oninput=()=>{number.value=slider.value;output.textContent=slider.value+spec.unit;number.dispatchEvent(new Event('input',{bubbles:true}))};number.addEventListener('input',()=>{const value=Math.max(spec.min,Math.min(spec.max,Number(number.value)||spec.min));slider.value=value;output.textContent=value+spec.unit});number.closest('label')?.append(output,slider);}}
 const editorialFormObserver=new MutationObserver(installEditorialSizeControls);const sheetRoot=document.getElementById('sheet');if(sheetRoot)editorialFormObserver.observe(sheetRoot,{childList:true,subtree:true});
 function toolbar(){if(!editing)return '';return '<section class="builder-bar" aria-label="模組編輯工具列"><small>編輯中：拖曳把手排序，資料會保留。</small><div class="builder-bar-actions"><button class="btn primary" onclick="builder.toggle()">完成編輯</button><button class="btn secondary" onclick="builder.library()">＋ 模組</button><button class="btn secondary" onclick="builder.undo()" '+(!undoStack.length?'disabled':'')+'>復原</button></div></section>'}
 function readHtml(html){const t=document.createElement('template');t.innerHTML=html;return t.content}
 function changeText(root,selector,text){const e=root.querySelector(selector);if(e)e.textContent=text}
 function syncLegacy(){let changed=false;const order=JSON.stringify(state.tpl.modules);if(state.builder.legacyOrder!==order){const ranks=new Map(state.tpl.modules.map((id,i)=>[id,i]));state.builder.modules.sort((a,b)=>(ranks.get(defs[a.type].group)??9)-(ranks.get(defs[b.type].group)??9));state.builder.legacyOrder=order;changed=true}for(const m of state.builder.modules){if(m.id==='hero'&&m.visible!==state.tpl.showHero){m.visible=state.tpl.showHero;changed=true}if(m.id==='modes'&&m.visible!==state.tpl.showModes){m.visible=state.tpl.showModes;changed=true}}if(changed)save()}
 function draw(blocks,previewId){if(!previewId){syncLegacy();document.body.classList.toggle('builder-editing',editing);}const source=readHtml(blocks.menu()),select=s=>source.querySelector(s)?.outerHTML||'';
 const fragments={hero:blocks.hero(),modes:blocks.modes(),menu_heading:select('.menu-head')+select('.catalog-note'),search:select('.catalog-search'),categories:select('.filters'),subcategories:source.querySelector('.catalog-sections')&&!previewId?'':select('.subfilters')||(editing?'<p class="builder-empty">選擇主要分類後，這裡會顯示子分類。</p>':''),products:select('.catalog-sections')||(select('.catalog-photo-toolbar')+select('.catalog-result')+select('.foodgrid')+select('.load-more')+select('.empty')),footer:select('.catalog-foot')};
 return '<div class="builder-grid">'+state.builder.modules.filter(m=>previewId?m.id===previewId:m.visible||editing).map(m=>{const def=defs[m.type];let content=fragments[m.type]||'';
 if(m.type==='hero_editorial')content=editorialMarkup(m);
 else if(m.type==='merchant_payments')content='<section class="courier-live-module"><div><small>MERCHANT PAYMENTS</small><h2>店家收款與對帳</h2><p>支付商未連線；人工紀錄會清楚標為未驗證。</p></div><a class="btn secondary" href="merchant-payments.html">開啟店家帳務</a></section>';
 else if(m.type==='store_info'){
  const phone=value(m,'phone');
  const phoneNumber=phone.replace(/[^+0-9]/g,'');
  const phoneLink=phoneNumber?'<a href="tel:'+esc(phoneNumber)+'">'+esc(phone)+'</a>':'';
  content='<section class="store-contact" aria-label="店家資訊"><div><span class="store-contact-label">來店資訊</span><h2>'+esc(value(m,'name'))+'</h2></div><address>'+esc(value(m,'address'))+'</address><div class="store-contact-links">'+phoneLink+'<span>營業時間 '+esc(value(m,'hours'))+'</span></div></section>';
 }
 else if(m.type==='notice')content='<section class="content-notice"><span class="eyebrow">NEWS / 店訊</span><h2>'+esc(value(m,'title'))+'</h2><p>'+esc(value(m,'body')).replace(/\n/g,'<br>')+'</p></section>';
 else {const frag=readHtml(content);if(m.type==='hero'&&state.builder.content[m.id]&&!frag.querySelector('.hero-carousel')){changeText(frag,'h1',value(m,'title'));changeText(frag,'.hero p',value(m,'body'));const b=frag.querySelector('.hero-cta');if(b)b.innerHTML=esc(value(m,'button'))+' '+icons('arrow',16)}if(m.type==='modes'){const names=frag.querySelectorAll('.service strong'),descriptions=frag.querySelectorAll('.service small');if(names[0])names[0].textContent=value(m,'pickup');if(descriptions[0])descriptions[0].textContent=value(m,'pickupDescription');if(names[1])names[1].textContent=value(m,'delivery');if(descriptions[1])descriptions[1].textContent=value(m,'deliveryDescription');changeText(frag,'.member-name strong',value(m,'memberTitle'));changeText(frag,'.member-name small',value(m,'memberSubtitle'));const memberName=frag.querySelector('.member-name');if(memberName)memberName.hidden=value(m,'memberTextVisible')==='false';window.RestoModuleIcons?.apply(frag,state.builder.moduleIcons||{},state.builder.moduleIconSizes||{})}if(m.type==='menu_heading'){changeText(frag,'h2',value(m,'title'));changeText(frag,'.catalog-note',value(m,'body'))}if(m.type==='search'){const input=frag.querySelector('input');if(input)input.placeholder=value(m,'placeholder')}if(m.type==='footer')changeText(frag,'.catalog-foot span',value(m,'body'));
 if(m.type==='categories'&&editing){const keys=window.RESTAURANT_CATALOG.categories.map(category=>category.name),filter=frag.querySelector('.filters');for(const button of [...filter?.children||[]]){const key=button.querySelector('.category-label')?.dataset.categoryName,index=keys.indexOf(key);if(index<0)continue;const row=document.createElement('div'),controls=document.createElement('span');row.className='category-inline-order';controls.className='category-inline-order-actions';for(const [delta,label] of [[-1,'上移'],[1,'下移']]){const control=document.createElement('button');control.type='button';control.textContent=delta<0?'↑':'↓';control.disabled=delta<0?index===0:index===keys.length-1;control.setAttribute('aria-label',label+(window.categoryDisplayName?.(key)||key));control.setAttribute('onclick','event.stopPropagation();categoryEditor.moveCategory('+JSON.stringify(key)+','+delta+')');controls.append(control)}button.before(row);row.append(button,controls)}}
 if(m.type==='products'&&editing)for(const card of frag.querySelectorAll('.food')){const id=card.dataset.dishId;const controls=document.createElement('div');controls.className='dish-edit-tools';controls.innerHTML='<button type="button" class="drag-handle" data-drag-dish="'+id+'" aria-label="拖曳排序商品">⠿</button><button onclick="builder.editDish(\''+id+'\')">編輯商品</button><button aria-label="商品前移" onclick="builder.moveDish(\''+id+'\',-1)">↑</button><button aria-label="商品後移" onclick="builder.moveDish(\''+id+'\',1)">↓</button>';card.prepend(controls)}const holder=document.createElement('div');holder.append(frag);content=holder.innerHTML;}
 if(!content&&!editing)return '';return '<section class="builder-block size-'+m.size+(m.visible?' is-visible':' is-hidden')+'" data-module-id="'+m.id+'"'+(m.type==='menu_heading'?' id="menu-anchor"':'')+'>'+ (editing?'<div class="module-tools"><button type="button" class="drag-handle" data-drag-module="'+m.id+'" aria-label="拖曳'+def.title+'">⠿</button><span>'+esc(def.title)+'<small>'+def.category+' · '+m.size.toUpperCase()+'</small></span><button onclick="builder.edit(\''+m.id+'\')">編輯</button><button aria-label="上移'+def.title+'" onclick="builder.move(\''+m.id+'\',-1)">↑</button><button aria-label="下移'+def.title+'" onclick="builder.move(\''+m.id+'\',1)">↓</button><button class="module-visibility" aria-pressed="'+m.visible+'" aria-label="'+(m.visible?'隱藏':'顯示')+def.title+'" onclick="builder.setVisible(\''+m.id+'\', '+!m.visible+')">'+(m.visible?'● 顯示中':'○ 已隱藏')+'</button></div>':'')+(!m.visible&&editing?'<p class="module-hidden-note">已隱藏：訪客不會看到此模組，位置與內容仍保留。</p>':'')+'<div class="module-content"'+(!m.visible?' inert':'')+'>'+styledModule(m,content)+'</div></section>'}).join('')+(editing?'<button class="module-add-tile" onclick="builder.library()">＋ 新增或加回模組</button>':'')+'</div>';
 }
 function header(kicker,title){return '<div class="sheet-head"><div class="eyebrow">'+kicker+'</div><h2>'+title+'</h2></div>'}
 function coverGlassValue(key){return Number(value(module('modes'),key))}
 function orderButtonLabel(key){
  const field=orderButtonTextKeys[key];
  const saved=value(module('modes'),field).trim();
  const text=key==='delivery'&&saved==='外送到府'?'外送':key==='pickup'&&saved==='門店自取'?'自取':saved;
  return Array.from(text).slice(0,12).join('')||orderTextFields.find(([id])=>id===field)[2];
 }
 function readOrderText(){return Object.fromEntries(orderTextFields.map(([key])=>[key,value(module('modes'),key)]));}
 function coverOrderOptions(showDinein=state.builder.coverLayout?.dineinVisible===true,includeHidden=false){
  const buttons=Object.keys(orderButtonTextKeys).map(key=>[key,orderButtonLabel(key)]);
  if(includeHidden)return buttons;
  const visibility=state.builder.coverLayout?.orderButtonVisibility;
  return buttons.filter(([key])=>key==='delivery'&&typeof state.merchantAdmin?.shop?.deliveryEnabled==='boolean'
   ?state.merchantAdmin.shop.deliveryEnabled:visibility?.[key]??(key!=='dinein'||showDinein));
 }
 function readUlsLayout(mode){
  if(mode==='meal')return state.builder.typography?.products||{};
  const fields=mode==='product'?productGlassFields:coverGlassPanels.flat();
  const glass=Object.fromEntries(fields.map(([key])=>[key,coverGlassValue(key)]));
  return mode==='product'?{glass,product:window.CoffeeCoverLayout.cleanDetail(state.builder.coverLayout?.product)}:{glass,coverLayout:state.builder.coverLayout||{positions:{},slides:{}},orderText:readOrderText()};
 }
 const historyLimit=10;
 let historyDatabase,historyPending=Promise.resolve();
 function openLayoutHistory(){
  if(!historyDatabase)historyDatabase=new Promise((resolve,reject)=>{
   const request=indexedDB.open((window.RESTAURANT_STORAGE_KEY||'chaoxi.restaurant.simulator.v1.2')+'.ulsHistory',1);
   request.onupgradeneeded=()=>request.result.createObjectStore('versions',{autoIncrement:true});
   request.onerror=()=>reject(request.error);
   request.onblocked=()=>reject(new Error('版本紀錄暫時無法開啟'));
   request.onsuccess=()=>resolve(request.result);
  }).catch(error=>{historyDatabase=undefined;throw error;});
  return historyDatabase;
 }
 function snapshotUlsLayout(mode){
  return structuredClone({
   mode,savedAt:state.ulsLayoutSavedAt??null,releaseVersion:state.ulsLayoutReleaseVersion??null,
   localCommit:state.ulsLayoutLocalCommit??null,
   layouts:Object.fromEntries(['cover','product','meal'].map(key=>[key,readUlsLayout(key)])),
  });
 }
 function getUlsCloudVersion(){
  const versions=[state.ulsCloudVersion,window.COFFEE_PUBLISHED_RELEASE?.version]
   .filter(value=>typeof value==='string'&&/^\d+\.\d+\.\d+$/.test(value));
  return versions.sort((a,b)=>b.localeCompare(a,undefined,{numeric:true}))[0]??null;
 }
 function nextUlsLocalVersion(){
  const version=getUlsCloudVersion()??ctx.releaseVersion;
  let stored;
  try{stored=JSON.parse(localStorage.getItem(window.RESTAURANT_STORAGE_KEY)||'{}')?.ulsLocalCommitCounter;}catch{}
  const previous=Math.max(0,...[state.ulsLocalCommitCounter,stored].filter(item=>item?.version===version&&Number.isSafeInteger(item.count)).map(item=>item.count));
  return {savedAt:Date.now(),releaseVersion:version,localCommit:previous+1,counter:{version,count:previous+1}};
 }
 function noteUlsPublished({version,publishedAt},submitted){
  if(typeof version!=='string'||!/^\d+\.\d+\.\d+$/.test(version))return false;
  const previous=snapshotUlsLayout('cover');
  const sameDraft=state.builder===submitted.builder&&state.ulsLayoutSavedAt===submitted.savedAt;
  const date=Date.parse(publishedAt);
  const revision=sameDraft?{savedAt:Number.isFinite(date)?date:Date.now(),releaseVersion:version,localCommit:null} : previous;
  if(!persistEditorial(state.builder,state.tpl,false,state.merchantAdmin,{...revision,cloudVersion:version}))return false;
  if(sameDraft&&previous.savedAt!==null)recordUlsVersion(previous);
  return true;
 }
 function recordUlsVersion(version){
  historyPending=historyPending.then(async()=>{
   const db=await openLayoutHistory();
   await new Promise((resolve,reject)=>{
    const transaction=db.transaction('versions','readwrite');
    const store=transaction.objectStore('versions');
    store.add(version);
    const keys=store.getAllKeys();
    keys.onsuccess=()=>{
     for(const key of keys.result.slice(0,-historyLimit))store.delete(key);
    };
    transaction.oncomplete=resolve;
    transaction.onabort=()=>reject(transaction.error);
   });
  }).catch(()=>toast('版面已儲存，版本紀錄暫時無法寫入'));
 }
 async function listUlsVersions(){
  await historyPending;
  const db=await openLayoutHistory();
  const versions=await new Promise((resolve,reject)=>{
   const request=db.transaction('versions').objectStore('versions').getAll();
   request.onsuccess=()=>resolve(request.result.reverse());
   request.onerror=()=>reject(request.error);
  });
  const legacy=state.ulsPreviousLayout;
  if(legacy&&versions.length<historyLimit)versions.push({...legacy,savedAt:null});
  return versions;
 }
 function applyUlsLayout(next,mode,values,preserveOtherPanels=false){
  if(mode==='meal'){
   next.typography={...next.typography,products:values};
   return;
  }
  const glass=mode==='cover'?{navGlassIconSize:defaultNavIconSize,...values.glass}:values.glass;
  next.content.modes={...next.content.modes,...Object.fromEntries(Object.entries(glass).map(([key,value])=>[key,String(value)]))};
  if(mode==='product')next.coverLayout={...next.coverLayout,product:window.CoffeeCoverLayout.cleanDetail(values.product)};
  if(mode==='cover'){
   const previous=next.coverLayout;
   next.coverLayout={...values.coverLayout};
   if(preserveOtherPanels)for(const key of ['product','checkoutBar','menuObjectPositions','addToast','backButton','freeObjectPositions','activityPhoto','liveOrderButton','liveModulePositions','liveModuleSizes','activityDisplay','activities','mapMarkers','shopCard','rewardStamp','rewardStampStyle','rewardCardAppearance']){
    next.coverLayout[key]=previous?.[key];
   }
   Object.assign(next.content.modes,values.orderText);
  }
 }
 function persistUlsLayout(next,mode,restoredVersion){
  const sameLayout=JSON.stringify(next)===JSON.stringify(state.builder);
  const sameVersion=restoredVersion?.savedAt===(state.ulsLayoutSavedAt??null)
   &&(restoredVersion?.releaseVersion??null)===(state.ulsLayoutReleaseVersion??null)
   &&(restoredVersion?.localCommit??null)===(state.ulsLayoutLocalCommit??null);
  if(sameLayout&&(!restoredVersion||sameVersion))return true;
  const previous=snapshotUlsLayout(mode);
  const layoutRevision=restoredVersion??nextUlsLocalVersion();
  if(!persistEditorial(next,state.tpl,true,state.merchantAdmin,layoutRevision))return false;
  recordUlsVersion(previous);
  return true;
 }
 function saveUlsLayout(mode,values){
  if(JSON.stringify(values)===JSON.stringify(readUlsLayout(mode)))return true;
  const next=snapshot();
  applyUlsLayout(next,mode,values,true);
  return persistUlsLayout(next,mode);
 }
 function saveLiveLayout(settings,positions,sizes){
  const next=snapshot();
  next.coverLayout=window.CoffeeCoverLayout.validate({...next.coverLayout,liveOrderButton:settings,liveModulePositions:positions,liveModuleSizes:sizes});
  return persistUlsLayout(next,'live');
 }
 function saveCheckoutBar(settings){
  const next=snapshot();
  next.coverLayout=window.CoffeeCoverLayout.validate({...next.coverLayout,checkoutBar:settings});
  return persistUlsLayout(next,'meal');
 }
 function saveMenuObjectPositions(settings){
  const next=snapshot();
  next.coverLayout=window.CoffeeCoverLayout.validate({...next.coverLayout,menuObjectPositions:settings});
  return persistUlsLayout(next,'meal');
 }
 function saveAddToast(settings){
  const next=snapshot();
  next.coverLayout=window.CoffeeCoverLayout.validate({...next.coverLayout,addToast:settings});
  return persistUlsLayout(next,'meal');
 }
 function saveBackButton(settings){
  const next=snapshot();
  next.coverLayout=window.CoffeeCoverLayout.validate({...next.coverLayout,backButton:settings});
  return persistUlsLayout(next,'layout');
 }
 function saveFreeObjectPositions(settings){
  const next=snapshot();
  next.coverLayout=window.CoffeeCoverLayout.validate({...next.coverLayout,freeObjectPositions:settings});
  return persistUlsLayout(next,'layout');
 }
 function saveActivityPhoto(settings,display){
  const next=snapshot();
  next.coverLayout=window.CoffeeCoverLayout.validate({...next.coverLayout,activityPhoto:settings,activityDisplay:display});
  return persistUlsLayout(next,'activity');
 }
 function saveStoreActivities(activities){
  const next=snapshot();
  next.coverLayout=window.CoffeeCoverLayout.validate({...next.coverLayout,activities});
  return persistUlsLayout(next,'activity');
 }
 function saveMapMarkers(settings){
  const next=snapshot();
  next.coverLayout=window.CoffeeCoverLayout.validate({...next.coverLayout,mapMarkers:settings});
  return persistUlsLayout(next,'map');
 }
 function saveShopCard(settings){
  const next=snapshot();
  next.coverLayout=window.CoffeeCoverLayout.validate({...next.coverLayout,shopCard:settings});
  return persistUlsLayout(next,'map');
 }
 function saveRewardStamp(stamp,style,appearance){
  const next=snapshot();
  next.coverLayout=window.CoffeeCoverLayout.validate({...next.coverLayout,rewardStamp:stamp,rewardStampStyle:style,
   rewardCardAppearance:appearance});
  return persistUlsLayout(next,'rewards');
 }
 function editCoverLayout(mount,mountPanels){
  window.CoffeeCoverLayout.edit({...ctx,mount,mountPanels,coverOrderOptions,moduleTypography,productTypography:state.builder.typography?.products,
   glassFields:coverGlassPanels.flat(),productFields:productGlassFields,coverGlassValue,layout:state.builder.coverLayout,
   orderTextFields,orderButtonTextKeys,orderText:readOrderText(),
   listVersions:listUlsVersions,
   getCloudVersion:getUlsCloudVersion,
   restoreVersion(version){
    const next=snapshot();
    if(version.layouts){
     for(const mode of ['cover','product','meal'])applyUlsLayout(next,mode,version.layouts[mode]);
    }else applyUlsLayout(next,version.mode,version.values,true);
    if(!persistUlsLayout(next,version.mode,version))return false;
    mount.querySelector('.ul-studio')?.ulsAbort?.abort();
    ctx.closeUlsEditor?.({restoreFocus:false});
    editCoverLayout(mount,mountPanels);
    const previewMode=['cover','product','meal'].includes(version.mode)?version.mode:'cover';
    mount.querySelector('[data-ul-preview-select="'+previewMode+'"]')?.click();
    mount.querySelector('[data-ul-history-open]')?.focus({preventScroll:true});
    toast('已還原所選版面');
    return true;
   },
   saveNavigation(navButtons){
    const values=readUlsLayout('cover');
    values.coverLayout={...values.coverLayout,navButtons};
    return saveUlsLayout('cover',values);
   },
   saveProductType:type=>saveUlsLayout('meal',type),
   productLayout:state.builder.coverLayout?.product,
   saveProductGlass:(glass,product)=>saveUlsLayout('product',{glass,product}),
   save:(coverLayout,glass,orderText)=>saveUlsLayout('cover',{glass,coverLayout,orderText}),
  });
 }
 function glassControl(fields,preview){
  return '<div class="coffee-glass-control">'+fields.map(([key,label,,min,max=100])=>
   '<label class="coffee-glass-range"><span>'+label+'</span>'+
   '<input type="range" name="'+key+'" min="'+min+'" max="'+max+'" step="1" aria-label="'+label+
   '" value="'+coverGlassValue(key)+'"><output aria-hidden="true"></output></label>').join('')+
   '<div class="coffee-glass-preview" aria-hidden="true">'+preview+'</div></div>';
 }
 function glassControls(){
  const actions='<div class="coffee-cover-actions">'+
   coverOrderOptions(true,true).map(([id,label])=>'<div class="coffee-glass-sample" data-coffee-order="'+id+'">'+
    '<span class="coffee-cover-icon">'+(id==='delivery'?'<img src="icons/cafe/delivery-motorcycle.svg" alt="">':'<img src="icons/cafe/'+id+'.svg" alt="">')+'</span><strong>'+esc(label)+'</strong></div>').join('')+'</div>';
  const navigation='<div class="coffee-glass-nav-sample">'+
   (ctx.navItems||[]).map(([id,label])=>'<span>'+icons(id,19)+esc(label)+'</span>').join('')+'</div>';
  const navStyle=state.builder.coverLayout?.navButtons?.menu||{};
  const navSurface=state.builder.coverLayout?.panelSurfaces?.['nav-panel']||{};
  const enabled=state.builder.coverLayout?.dineinVisible===true;
  return '<fieldset class="coffee-glass-settings"><legend>點餐頁毛玻璃</legend>'+
   glassControl(productGlassFields,
    '<div class="coffee-product-preview"><strong>馥列白</strong><div class="coffee-product-glass-panel">'+
    '<div class="coffee-product-scroll"><div class="coffee-product-info">雙份濃縮・細緻奶泡'+
    '<div class="coffee-product-preview-options"><span class="coffee-product-glass-control">熱 · NT$150</span>'+
    '<span class="coffee-product-glass-control">冰 · NT$150</span></div></div></div>'+
    '<div class="coffee-product-preview-actions"><div class="product-buy-row"><span class="coffee-product-glass-control">− 1 ＋</span>'+
    '<span class="coffee-product-glass-control">餐點備註</span></div>'+
    '<span class="coffee-product-glass-control product-buy-submit">加入點餐單 · NT$150</span></div></div></div>')+'</fieldset>'+
   '<fieldset class="coffee-glass-settings"><legend>首頁毛玻璃</legend>'+
   '<label class="coffee-delivery-switch"><input type="checkbox" name="dineinVisible" role="switch" '+(enabled?'checked':'')+'> 顯示店內用餐</label>'+
   '<label>外送按鍵名稱<input name="deliveryButtonLabel" maxlength="12" value="'+esc(orderButtonLabel('delivery'))+'"></label>'+
   '<p class="small">外送訂單僅供本機測試，請使用範例收件資料。</p>'+
   glassControl(coverGlassPanels[0],actions)+glassControl(coverGlassPanels[1],navigation)+
   '<div class="coffee-nav-module-settings"><h3>底部導覽外觀</h3><label class="coffee-delivery-switch"><input type="checkbox" name="navBlur" role="switch" '+(navSurface.blur!==false?'checked':'')+'> 毛玻璃特效</label>'+
   '<label>導覽面板背景<select name="navBackground"><option value="default"'+(navSurface.background!=='transparent'?' selected':'')+'>半透明</option><option value="transparent"'+(navSurface.background==='transparent'?' selected':'')+'>完全透明</option></select></label>'+
   '<label>圖示顏色<input type="color" name="navIconColor" value="'+esc(navStyle.iconColor||'#fffdf7')+'"></label>'+
   '<label>文字顏色<input type="color" name="navTextColor" value="'+esc(navStyle.textColor||'#fffdf7')+'"></label></div></fieldset>';
 }
 function edit(id){
  const m=module(id);
  if(!m)return;
  if(m.type==='hero_editorial'){editEditorial(m);return;}
  if(m.type==='hero'&&typeof window.openCarouselSettings==='function'){window.openCarouselSettings();return;}
  const def=defs[m.type];
  const modeEditor=m.type==='modes';
  const inline=modeEditor&&!!document.querySelector('.ul-docked-editor #sheet');
  const fields=def.fields.filter(([key])=>inline?key==='memberTextVisible':key!=='deliveryButtonLabel'&&!coverGlassFields.some(([glassKey])=>glassKey===key)).map(([key,label])=>
   key==='memberTextVisible'?'<label class="coffee-delivery-switch"><input type="checkbox" role="switch" name="'+key+'" '+(value(m,key)!=='false'?'checked':'')+'> '+label+'</label>':
   key.endsWith('Font')&&key.startsWith('header')?'<label>'+label+'<select name="'+key+'">'+[['sans','黑體'],['serif','明體'],['rounded','圓體'],['mono','等寬']].map(([font,name])=>'<option value="'+font+'"'+(value(m,key)===font?' selected':'')+'>'+name+'</option>').join('')+'</select></label>':
   key.startsWith('header')?'<label>'+label+'（px）<input type="number" name="'+key+'" min="'+(key.endsWith('Size')?'12':'-40')+'" max="'+(key.endsWith('Size')?'40':'40')+'" step="1" value="'+esc(value(m,key))+'"></label>':
   '<label>'+label+(key==='body'?'<textarea name="'+key+'" rows="4" maxlength="2000">'+esc(value(m,key))+'</textarea>':
    '<input name="'+key+'" maxlength="120" value="'+esc(value(m,key))+'">')+'</label>').join('');
  openSheet(header('MODULE INSPECTOR',inline?'取餐方式圖示與文字外觀':def.title)+'<form class="builder-form" onsubmit="event.preventDefault();builder.saveModule(&quot;'+id+'&quot;,this)">'+
   (modeEditor&&!inline?glassControls():'')+
   (inline?'':'<label>模組尺寸<select name="size">'+Object.entries(sizes).map(([k,label])=>'<option value="'+k+'" '+(m.size===k?'selected':'')+'>'+label+'</option>').join('')+'</select></label>'+
   '<p class="small">手機寬度下自動使用全寬，內容及功能不受尺寸變動影響。</p>')+fields+moduleTypeControls(m)+
   (modeEditor?window.RestoModuleIcons?.controls(state.builder.moduleIcons||{},state.builder.moduleIconSizes||{})||'':'')+
   (['categories','subcategories','products'].includes(m.type)?'<button type="button" class="btn secondary" onclick="categoryEditor.open()">管理分類／子分類與新增餐點</button>':'')+
   (!def.fields.length?'<p class="callout">此模組由餐點資料產生。商品名稱、說明與標籤可在商品區點「編輯商品」；分類及訂單 ID 保留。</p>':'')+
   '<div class="buttons"><button class="btn primary">儲存變更</button>'+(inline?'':'<button type="button" class="btn secondary" onclick="builder.setVisible(&quot;'+id+'&quot;,'+!m.visible+');builder.edit(&quot;'+id+'&quot;)">'+
   (m.visible?'隱藏模組（保留內容）':'顯示模組')+'</button>')+'</div></form>');
  const form=document.querySelector('#sheet .builder-form');
  bindModuleTypePreview(form);
  if(modeEditor&&!inline){
   const navSample=form.querySelector('.coffee-glass-nav-sample');
   function updateNavPreview(){
    navSample.style.setProperty('--coffee-nav-icon-color',form.elements.navIconColor.value);
    navSample.style.setProperty('--coffee-nav-text-color',form.elements.navTextColor.value);
    navSample.style.setProperty('--coffee-glass-fill',form.elements.navBackground.value==='transparent'?'transparent':'rgb(18 34 26 / .2)');
    navSample.style.backdropFilter=form.elements.navBlur.checked?'blur(8px)':'none';
   }
   for(const field of ['navIconColor','navTextColor','navBackground','navBlur'])form.elements[field].addEventListener('input',updateNavPreview);
   updateNavPreview();
   const deliverySample=form.querySelector('.coffee-glass-sample[data-coffee-order="delivery"]');
   const dineinSample=form.querySelector('.coffee-glass-sample[data-coffee-order="dinein"]');
   function updateOrderPreview(){
    dineinSample.hidden=!form.elements.dineinVisible.checked;
    deliverySample.querySelector('strong').textContent=form.elements.deliveryButtonLabel.value.trim()||'外送';
   }
   form.elements.dineinVisible.addEventListener('change',updateOrderPreview);
   form.elements.deliveryButtonLabel.addEventListener('input',updateOrderPreview);
   updateOrderPreview();
   for(const control of form.querySelectorAll('.coffee-glass-control')){
    const preview=control.querySelector('.coffee-glass-preview');
    for(const slider of control.querySelectorAll('input')){
     const output=slider.parentElement.querySelector('output');
     const height=slider.name.endsWith('Height');
     const iconSize=slider.name==='navGlassIconSize';
     const pixels=height||iconSize;
     const surface=slider.name.startsWith('productGlass')?'--coffee-product-':'--coffee-glass-';
     const property=iconSize?'--coffee-nav-icon-size':surface+(height?'height':slider.name.endsWith('Width')?'width':'transparency');
     function display(){
      output.value=slider.value+(pixels?' px':'%');
      slider.setAttribute('aria-valuetext',pixels?slider.value+' 像素':output.value);
      preview.style.setProperty(property,pixels?slider.value+'px':slider.valueAsNumber/100);
     }
     slider.addEventListener('input',display);
     display();
    }
   }
  }
 }
 function saveModule(id,form){
  const m=module(id),size=form.elements.size?.value??m?.size;
  if(!m||!Object.hasOwn(sizes,size))return;
  const next=snapshot();
  next.modules.find(v=>v.id===id).size=size;
  next.content[id]=Object.fromEntries(defs[m.type].fields.map(([key])=>{
   const field=form.elements[key];
   return [key,!field?value(m,key):key==='memberTextVisible'?String(field.checked):field.value.slice(0,2000)];
  }));
  const iconSize=form.elements['iconSize-pickup'];
  if(m.type==='modes'&&iconSize)next.moduleIconSizes={pickup:Number(iconSize.value)};
  next.typography={...next.typography,[id]:window.CoffeeCoverLayout.readType(form)};
  try{validate(next)}catch(error){toast(error.message);return;}
  const dinein=form.elements.dineinVisible;
  if(m.type==='modes'&&dinein)next.coverLayout={...next.coverLayout,dineinVisible:dinein.checked,orderButtonVisibility:{...next.coverLayout?.orderButtonVisibility,dinein:dinein.checked}};
  if(m.type==='modes'&&form.elements.navIconColor){
   const layout=next.coverLayout||{};
   next.coverLayout={...layout,navButtons:{...layout.navButtons,...Object.fromEntries((ctx.navItems||[]).map(([key])=>[key,{...layout.navButtons?.[key],iconColor:form.elements.navIconColor.value,textColor:form.elements.navTextColor.value}]))},panelSurfaces:{...layout.panelSurfaces,'nav-panel':{...layout.panelSurfaces?.['nav-panel'],blur:form.elements.navBlur.checked,background:form.elements.navBackground.value}}};
  }
  if(persistEditorial(next)){
   closeSheet();
   toast(m.type==='hero_editorial'?'獨立封面已儲存，原封面不變':form.elements.size?'模組內容與尺寸已儲存':'模組外觀已儲存');
  }
 }
 function setVisible(id,visible){const m=module(id);if(!m)return false;if(m.visible===visible)return true;const next=snapshot(),nextTpl={...state.tpl};next.modules.find(v=>v.id===id).visible=visible;if(id==='hero')nextTpl.showHero=visible;if(id==='modes')nextTpl.showModes=visible;if(!persistEditorial(next,nextTpl))return false;toast(visible?'已顯示模組':'已隱藏模組，位置與內容保留');return true;}
 async function importIcon(key,input){if(!['pickup','membership'].includes(key))return;const file=input.files?.[0];input.value='';if(!file)return;try{const data=await window.RestoModuleIcons.read(file);if(input.nodeType&&(!document.contains(input)||!window.isUlsSheetOpen()))return;const next=snapshot();next.moduleIcons={...next.moduleIcons,[key]:data};if(!persistEditorial(next))return;edit('modes');toast('圖示已儲存在此瀏覽器；未上傳伺服器')}catch(e){toast(e.message)}}
 function resetIcon(key){if(!['pickup','membership'].includes(key))return;const next=snapshot();delete (next.moduleIcons||{})[key];if(persistEditorial(next))edit('modes')}
 function hide(id){if(setVisible(id,false)){closeSheet();toast('已移出版面，可從模組庫加回；資料保留')}}
 function add(id){if(setVisible(id,true))library()}
 function addNotice(){if(state.builder.modules.length>=50){toast('最多 50 個模組，請重用現有公告或加回已隱藏模組');return}const next=snapshot(),id='notice-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,6);next.modules.push({id,type:'notice',size:'xl',visible:true});if(persistEditorial(next))edit(id)}
 function mountModules(host,contentHost,showPreview,openEditor){
  const dialog=document.getElementById('dialog');
  let selectedId;
  const select=id=>{
   const item=module(id);
   if(!item)return;
   selectedId=id;
   for(const card of host.querySelectorAll('[data-ul-module]')){
    const selected=card.dataset.ulModule===id;
    card.toggleAttribute('data-ul-editor-selected',selected);
    card.querySelector('[data-ul-preview-module]').setAttribute('aria-pressed',String(selected));
   }
   showPreview({id,size:item.size,sizeLabel:sizes[item.size],visible:item.visible,title:moduleTitle(item)});
  };
  const moduleTitle=m=>(m.type==='notice'&&value(m,'title'))||defs[m.type].title;
  let contentMarkup;
  const refreshLayout=()=>{
   host.innerHTML=state.builder.modules.map((m,index,items)=>{
    const title=esc(moduleTitle(m));
    return '<section class="ma-panel ul-module-card" data-ul-module="'+m.id+'"><h4><button type="button" class="btn secondary" data-ul-preview-module aria-pressed="false">'+title+'</button></h4>'+
     '<label>尺寸<select data-ul-size aria-label="'+title+'尺寸">'+Object.entries(sizes).map(([key,label])=>'<option value="'+key+'" '+(m.size===key?'selected':'')+'>'+label+'</option>').join('')+'</select></label>'+
     '<label class="coffee-delivery-switch"><input type="checkbox" role="switch" data-ul-visible aria-label="顯示'+title+'" '+(m.visible?'checked':'')+'> 顯示</label>'+
     '<div class="ul-module-move"><button class="btn secondary" type="button" data-ul-module-move="-1" aria-label="上移'+title+'" '+(index===0?'disabled':'')+'>↑</button>'+
     '<button class="btn secondary" type="button" data-ul-module-move="1" aria-label="下移'+title+'" '+(index===items.length-1?'disabled':'')+'>↓</button></div></section>';
   }).join('');
  };
  const refreshContent=()=>{
   const markup='<button class="btn primary" type="button" data-ul-add aria-expanded="false">新增公告／自由文字</button>'+
    state.builder.modules.filter(m=>!['hero','modes'].includes(m.type)&&defs[m.type].fields.length).map(m=>
     '<button class="btn secondary" type="button" data-ul-module="'+m.id+'" data-ul-edit aria-expanded="false">編輯 '+esc(moduleTitle(m))+'</button>').join('');
   if(markup===contentMarkup)return;
   contentMarkup=markup;
   contentHost.innerHTML=markup;
  };
  refreshLayout();
  refreshContent();
  host.addEventListener('click',event=>{
   const card=event.target.closest('[data-ul-module]');
   if(!card)return;
   const id=card.dataset.ulModule,button=event.target.closest('[data-ul-module-move]');
   if(button){
    move(id,Number(button.dataset.ulModuleMove));
    refreshLayout();
    host.querySelector('[data-ul-module="'+id+'"] [data-ul-preview-module]')?.focus({preventScroll:true});
   }
   select(id);
  });
  host.addEventListener('change',event=>{
   const control=event.target,id=control.closest('[data-ul-module]')?.dataset.ulModule;
   const current=module(id);
   if(!current)return;
   if(control.matches('[data-ul-visible]')&&!setVisible(id,control.checked))control.checked=current.visible;
   if(control.matches('[data-ul-size]')&&Object.hasOwn(sizes,control.value)){
    if(current.size===control.value){select(id);return;}
    const next=snapshot();
    next.modules.find(m=>m.id===id).size=control.value;
    if(persistEditorial(next))toast('模組尺寸已儲存');
    else control.value=current.size;
   }
   select(id);
  });
  contentHost.addEventListener('click',event=>{
   const button=event.target.closest('button');
   if(button?.matches('[data-ul-add]'))openEditor(button,addNotice);
   else if(button?.matches('[data-ul-edit]'))openEditor(button,()=>edit(button.dataset.ulModule));
  });
  dialog.addEventListener('uls-editor-close',()=>{
   if(!host.isConnected)return;
   const focused=document.activeElement;
   const focusedId=contentHost.contains(focused)?focused.dataset.ulModule:null;
   const addFocused=contentHost.contains(focused)&&focused.hasAttribute('data-ul-add');
   refreshLayout();
   refreshContent();
   if(focusedId)contentHost.querySelector('[data-ul-module="'+focusedId+'"]')?.focus({preventScroll:true});
   if(addFocused)contentHost.querySelector('[data-ul-add]')?.focus({preventScroll:true});
   if(selectedId&&host.closest('.ul-studio').querySelector('.ul-phone').dataset.ulPreviewMode==='module')select(selectedId);
  },{signal:host.closest('.ul-studio').ulsAbort.signal});
 }
 function library(){importEpoch++;importPending=null;openSheet(header('MODULE LIBRARY','模組庫與資料備份')+'<p class="small">分類：品牌／訂購／菜單／商品／內容。移除只是隱藏，不刪除餐點、價格、草稿或訂單。</p><div class="module-library">'+state.builder.modules.map(m=>'<article><span><b>'+esc(defs[m.type].title)+'</b><small>'+defs[m.type].category+' · '+m.size.toUpperCase()+'</small></span><button class="btn secondary" onclick="builder.'+(m.visible?'edit':'add')+'(\''+m.id+'\')">'+(m.visible?'編輯':m.type==='hero_editorial'?'加入獨立封面':'加回')+'</button></article>').join('')+'</div><button class="btn primary" onclick="builder.addNotice()" '+(state.builder.modules.length>=50?'disabled':'')+'>＋ 新增公告／自由文字</button><hr><div class="buttons"><button class="btn secondary" onclick="builder.exportTemplate()">匯出細部模版</button><button class="btn secondary" onclick="document.getElementById(\'builder-import\').click()">匯入細部模版</button><input hidden id="builder-import" type="file" accept=".json" onchange="builder.importTemplate(this)"></div><p class="small">細部模版含版面、模組內文、商品文字與排序；不含訂單、個資或價格。價格仍沿用本機設定。</p><p id="builder-import-status" role="status"></p>',true)}
 function move(id,delta){const items=state.builder.modules,i=items.findIndex(m=>m.id===id),j=i+delta;if(i<0||j<0||j>=items.length)return;const next=snapshot();[next.modules[i],next.modules[j]]=[next.modules[j],next.modules[i]];persistEditorial(next);}
 function reorder(id,target,kind='module'){if(id===target)return;const next=snapshot(),list=kind==='dish'?next.dishOrder:next.modules,entryId=v=>kind==='dish'?v:v.id;const i=list.findIndex(v=>entryId(v)===id),j=list.findIndex(v=>entryId(v)===target);if(i<0||j<0)return;const [entry]=list.splice(i,1);list.splice(j,0,entry);if(persistEditorial(next))toast(kind==='dish'?'商品排序已更新':'模組排序已更新')}

 function moveDish(id,delta){const ids=state.builder.dishOrder,i=ids.indexOf(id),j=i+delta;if(j<0||j>=ids.length)return;reorder(id,ids[j],'dish')}
 function editDish(id){const p=menu.find(p=>p.id===id);if(!p)return;openSheet(header('PRODUCT CONTENT','編輯商品內文')+'<p class="small">商品 ID：'+esc(p.id)+'。既有訂單保留當時名稱與金額，不會被這次文字變更覆寫。</p><form class="builder-form" onsubmit="event.preventDefault();builder.saveDish(\''+id+'\',this)"><label>商品名稱<input name="name" required maxlength="60" value="'+esc(p.name)+'"></label><label>商品說明<textarea name="desc" maxlength="240" rows="4">'+esc(p.desc)+'</textarea></label><label>卡片標籤<input name="tag" maxlength="30" value="'+esc(p.tag||'')+'"></label><p class="small">分類：'+p.placements.map(x=>esc((window.categoryDisplayName?.(x.category)||x.category)+'/'+(window.subcategoryDisplayName?.(x.category,x.subcategory)||x.subcategory))).join('、')+'。圖片與菜名改動後，請自行核對內容相符。</p><div class="buttons"><button class="btn primary">儲存商品內文</button><button class="btn secondary" type="button" onclick="item(\''+id+'\')">口味／價格設定</button></div></form>')}
 function saveDish(id,form){if(!originals.has(id)||!form.elements.name.value.trim())return;const next={...state.builder,dishOverrides:{...state.builder.dishOverrides,[id]:{name:form.elements.name.value.trim().slice(0,60),desc:form.elements.desc.value.slice(0,240),tag:form.elements.tag.value.slice(0,30)}}};try{localStorage.setItem(window.RESTAURANT_STORAGE_KEY||'chaoxi.restaurant.simulator.v1.2',JSON.stringify({...state,builder:next}))}catch{toast('本機儲存失敗，商品內文尚未套用。');return}checkpoint();state.builder=next;applyDishes();render();closeSheet();toast('商品內文已儲存，既有訂單保留')}
 function undo(){if(!undoStack.length)return;const current=snapshot(),next=structuredClone(undoStack.at(-1));next.legacyOrder=JSON.stringify(state.tpl.modules);const nextTpl={...state.tpl,showHero:next.modules.find(m=>m.id==='hero').visible,showModes:next.modules.find(m=>m.id==='modes').visible};if(!persistEditorial(next,nextTpl,false))return;undoStack.pop();redoStack.push(current);render();toast('已復原上一步編輯')}

 function exportTemplate(){const data={schemaVersion:2,template:state.builder};const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='Chaoqi-Module-Template-v1.2.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
 async function importTemplate(input){const f=input.files?.[0];input.value='';if(!f)return;const request=++importEpoch;try{if(f.size>4*1024*1024)throw Error('檔案需小於 4 MB。');const raw=await f.text();if(request!==importEpoch||!document.contains(input)||!window.isUlsSheetOpen())return;const payload=JSON.parse(raw);if(payload.schemaVersion!==2)throw Error('請選擇細部模組 v2 模版。');importPending=validate(payload.template);openSheet(header('IMPORT PREVIEW','確認套用細部模版')+'<p>將套用 '+importPending.modules.length+' 個模組，以及 '+Object.keys(importPending.dishOverrides).length+' 道商品文字設定。現有訂單、購物袋、價格不變。</p><p>目前版面會被這份模版取代，可按「復原」回到上一版。</p><button class="btn primary" onclick="builder.applyImport()">套用模版</button>')}catch(err){if(request!==importEpoch||!document.contains(input)||!window.isUlsSheetOpen())return;const status=document.querySelector('#builder-import-status');if(status)status.textContent='匯入失敗：'+err.message;else toast('匯入失敗：'+err.message)}}
 function applyImport(){if(!importPending||!window.isUlsSheetOpen())return;const next=structuredClone(importPending);next.legacyOrder=JSON.stringify(state.tpl.modules);const nextTpl={...state.tpl,showHero:next.modules.find(m=>m.id==='hero').visible,showModes:next.modules.find(m=>m.id==='modes').visible};if(!persistEditorial(next,nextTpl))return;importPending=null;closeSheet();toast('已套用細部模版')}

 function help(){openSheet(header('HOW TO EDIT','模版操作圖說')+'<ol class="builder-guide"><li>點「編輯模版」顯示每個細部模組的邊框與控制列。</li><li>按住 ⠿ 把手拖到目標模組，放開後排序。手機也可用 ↑↓ 精確移動。</li><li>點「編輯」修改文字，或選 S／M／L／XL 尺寸；手機一律全寬。</li><li>點「顯示中／已隱藏」切換顯示，編輯時仍保留原位置與內容。</li><li>商品區可拖曳商品、編輯名稱／說明／標籤；價格到商品詳情設定。</li><li>用「復原」撤回編輯。完成後切回預覽，測試原本點餐流程。</li></ol><p class="callout">固定標題列、導覽列與訂單核心保留。版面編輯不代表正式訂單、金流或雲端發布。</p><p class="small">完整圖說與架構圖位於 ZIP 的 docs 資料夾。</p>')}
 function toggle(){editing=!editing;closeSheet();render()}
 for(const event of ['close','uls-editor-close'])document.getElementById('dialog')?.addEventListener(event,()=>{importEpoch++;importPending=null});
 // Pointer handles support mouse, pen and touch; content inputs never start a drag.
 document.addEventListener('pointerdown',e=>{if(!editing||e.button>0)return;const handle=e.target.closest('[data-drag-module],[data-drag-dish]');if(!handle)return;e.preventDefault();const kind=handle.dataset.dragDish?'dish':'module';drag={id:handle.dataset.dragDish||handle.dataset.dragModule,kind,x:e.clientX,y:e.clientY,started:false};handle.setPointerCapture?.(e.pointerId)});
 document.addEventListener('pointermove',e=>{if(!drag)return;if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<6&&!drag.started)return;drag.started=true;e.preventDefault();const target=document.elementFromPoint?.(e.clientX,e.clientY)?.closest(drag.kind==='dish'?'[data-dish-id]':'[data-module-id]');document.querySelectorAll('.drop-target').forEach(n=>n.classList.remove('drop-target'));dragTarget=target?.dataset[drag.kind==='dish'?'dishId':'moduleId']||null;if(target&&dragTarget!==drag.id)target.classList.add('drop-target');if(e.clientY<75)window.scrollBy?.(0,-12);else if(e.clientY>innerHeight-75)window.scrollBy?.(0,12)},{passive:false});
 document.addEventListener('pointerup',()=>{if(drag?.started&&dragTarget)reorder(drag.id,dragTarget,drag.kind);drag=null;dragTarget=null;document.querySelectorAll('.drop-target').forEach(n=>n.classList.remove('drop-target'))});
 document.addEventListener('pointercancel',()=>{drag=null;dragTarget=null;document.querySelectorAll('.drop-target').forEach(n=>n.classList.remove('drop-target'))});
 return {moduleTypography,coverGlassValue,coverOrderOptions,editCoverLayout,noteUlsPublished,saveLiveLayout,saveCheckoutBar,saveMenuObjectPositions,saveAddToast,saveBackButton,saveFreeObjectPositions,saveActivityPhoto,saveStoreActivities,saveMapMarkers,saveShopCard,saveRewardStamp,mountModules,getCoverLayout:()=>state.builder.coverLayout,registerDish,refreshDishes:applyDishes,setVisible,importIcon,resetIcon,toolbar,draw,toggle,edit,saveModule,hide,add,addNotice,library,move,reorder,moveDish,editDish,saveDish,undo,exportTemplate,importTemplate,applyImport,help,validate,isEditing:()=>editing};
}
window.RestoBuilder={create,definitions:defs};
})();

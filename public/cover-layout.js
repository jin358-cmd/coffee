(() => {
'use strict';

const navigationLabels={map:'地圖',menu:'菜單',gift:'活動',receipt:'訂單',user:'我的'};
const navigationLabelLimit=12;
function cleanNavLabels(source){
 return Object.fromEntries(Object.keys(navigationLabels).flatMap(key=>{
  const label=typeof source?.[key]==='string'?Array.from(source[key].trim()).slice(0,navigationLabelLimit).join(''):'';
  if(key==='map'&&label==='店家')return [];
  return label&&label!==navigationLabels[key]?[[key,label]]:[];
 }));
}
function applyNavLabels(root,labels){
 for(const node of root.querySelectorAll('[data-ul-nav-label]')){
  const key=node.dataset.ulNavLabel;
  node.textContent=key==='gift'&&labels?.[key]==='店家活動'?'活動':key==='map'&&labels?.[key]==='店家'?'地圖':labels?.[key]??navigationLabels[key];
  if(key==='map'&&node.parentElement.hasAttribute('data-map-tab')){
   node.parentElement.setAttribute('aria-label','開啟餐廳地圖');
  }
 }
}
const navigationSizes={icon:[12,36],text:[9,18]};
const orderLineKeys=['pickup','dinein','delivery'];
const defaultOrderLineColor='#fffdf7';
const orderShadowFields=[
 ['spread','陰影範圍',0,48,0,'px'],
 ['angle','陰影方向',0,359,90,'°'],
 ['distance','陰影距離',0,48,5,'px'],
 ['blur','陰影大小（模糊）',0,64,20,'px'],
];
const panelKeys = ['order-panel','nav-panel'];
const maxPanelBlur=24;
const defaultPanelRadius = 19;
const names = {
 'order-panel':'點餐方式面板','nav-panel':'底部導覽面板','copy':'輪播文字區塊',
 pickup:'自取',dinein:'店內用餐',delivery:'外送',
 ...navigationLabels,
};
const record = value => value && typeof value==='object' && !Array.isArray(value);
const safePhoto = value => window.COFFEE_CLOUD_PHOTO?.(value)||typeof value==='string'&&(
 /^photos\/[A-Za-z0-9_-]+\.(?:png|jpe?g|webp)$/.test(value)||
 value.length<=1800000&&/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(value)
);
const between = (value,min,max) => typeof value==='number' && Number.isFinite(value) && value>=min && value<=max;

const fonts={
 sans:['黑體','var(--sans)'],
 serif:['明體','var(--serif)'],
 rounded:['圓體','"PingFang TC", "Microsoft JhengHei", ui-rounded, sans-serif'],
 mono:['等寬','var(--mono)'],
};
const typeOptions={
 size:{label:'字級',values:[14,16,18,20,22,24,28,32,36,40,48,56,64]},
 weight:{label:'粗細',values:[400,500,600,700,800]},
 font:{label:'字型',values:Object.keys(fonts)},
};
const titleSizes=[10,11,12,13,...typeOptions.size.values];
const typeValues=(key,prop)=>key==='title'&&prop==='size'?titleSizes:typeOptions[prop].values;
const productTypeLabels={title:'餐點名稱',subtitle:'餐點副標',price:'餐點價格'};
function productTypeControls(styles={},sample=false,sliders=false){
 return Object.entries(productTypeLabels).map(([key,label])=>typeControls(key,label,styles[key],sample,sliders)).join('');
}
function cleanType(source,keys){
 if(source===undefined)return {};
 if(!record(source))throw Error('文字樣式格式不正確。');
 const result={};
 for(const key of keys){
  if(!Object.hasOwn(source,key))continue;
  const value=source[key];
  if(!record(value))throw Error('文字樣式格式不正確。');
  const style={};
  for(const prop of Object.keys(typeOptions)){
   if(value[prop]===undefined)continue;
   if(!typeValues(key,prop).includes(value[prop]))throw Error('請選擇有效的字級、粗細與字型。');
   style[prop]=value[prop];
  }
  if(Object.keys(style).length)result[key]=style;
 }
 return result;
}
function typeStyle(style={},sizeVar='font-size'){
 return [
  style.size&&sizeVar+':'+style.size+'px',
  style.weight&&'font-weight:'+style.weight,
  style.font&&'font-family:'+fonts[style.font][1],
 ].filter(Boolean).join(';');
}
function typeControls(key,label,style={},sample=false,useSliders=false){
 return '<details class="ul-type" data-ul-type="'+key+'"><summary>'+label+'樣式</summary><div class="ul-type-grid">'+
  Object.entries(typeOptions).map(([prop,{label:optionLabel}])=>{
   const values=typeValues(key,prop);
   if(useSliders&&prop!=='font')return '<label class="ul-type-range">'+optionLabel+' <output></output><input type="range" min="0" max="'+values.length+
    '" value="'+(values.indexOf(style[prop])+1)+'" aria-label="'+label+optionLabel+'" data-ul-type-property="'+prop+'"></label>';
   return '<label>'+optionLabel+'<select data-ul-type-property="'+prop+'">'+
    '<option value="">預設</option>'+values.map(value=>'<option value="'+value+'" '+(style[prop]===value?'selected':'')+'>'+
    (prop==='font'?fonts[value][0]:prop==='size'?value+' px':value)+'</option>').join('')+'</select></label>';
  }).join('')+
  '</div>'+(sample?'<p data-ul-type-sample></p>':'')+'</details>';
}
function typeValue(control){
 const prop=control.dataset.ulTypeProperty;
 if(control.type==='range')return typeValues(control.closest('[data-ul-type]').dataset.ulType,prop)[control.valueAsNumber-1];
 return control.value===''?undefined:prop==='font'?control.value:Number(control.value);
}
function readType(root){
 const styles={};
 for(const field of root.querySelectorAll('[data-ul-type]')){
  const style={};
  for(const control of field.querySelectorAll('[data-ul-type-property]')){
   const value=typeValue(control);
   if(value!==undefined)style[control.dataset.ulTypeProperty]=value;
  }
  if(Object.keys(style).length)styles[field.dataset.ulType]=style;
 }
 return styles;
}
function showRangeTypeValues(root){
 for(const control of root.querySelectorAll('input[type="range"][data-ul-type-property]')){
  const value=typeValue(control);
  const text=value===undefined?'預設':value+(control.dataset.ulTypeProperty==='size'?' px':'');
  control.parentElement.querySelector('output').value=text;
  control.setAttribute('aria-valuetext',text);
 }
}
function sortHandle(title,esc){
 return '<button type="button" class="btn secondary ul-sort-handle" data-ul-sort-handle aria-label="拖曳排序 '+esc(title)+
  '" aria-keyshortcuts="ArrowUp ArrowDown">⠿</button>';
}
function bindSortPointer(list,reorder){
 const scroller=list.closest('.ul-inspector');
 let drag,frame;
 function hit(){
  const rows=Array.from(list.children).filter(row=>row!==drag.row);
  const index=rows.findIndex(row=>{
   const box=row.getBoundingClientRect();
   return drag.y<box.top+box.height/2;
  });
  drag.to=index<0?rows.length:index;
  const marker=rows[index]||rows.at(-1);
  if(drag.marker)drag.marker.removeAttribute('data-ul-sort-edge');
  drag.marker=marker;
  if(marker&&drag.from!==drag.to)marker.dataset.ulSortEdge=index<0?'after':'before';
 }
 function velocity(){
  const box=scroller?.getBoundingClientRect();
  if(!box||drag.x<box.left||drag.x>box.right||drag.y<box.top||drag.y>box.bottom)return 0;
  const zone=Math.min(44,box.height/4);
  if(drag.y<box.top+zone&&scroller.scrollTop>0)return -Math.ceil((box.top+zone-drag.y)/4);
  if(drag.y>box.bottom-zone&&scroller.scrollTop+scroller.clientHeight<scroller.scrollHeight-1)
   return Math.ceil((drag.y-box.bottom+zone)/4);
  return 0;
 }
 function scroll(){
  frame=undefined;
  if(!drag?.moved||!list.isConnected)return;
  const speed=velocity();
  if(!speed)return;
  scroller.scrollTop+=speed;
  hit();
  frame=requestAnimationFrame(scroll);
 }
 list.addEventListener('pointerdown',event=>{
  const handle=event.target.closest('[data-ul-sort-handle]');
  if(!handle||!event.isPrimary||event.button!==0||drag)return;
  const row=handle.closest('li'),from=Array.from(list.children).indexOf(row);
  drag={id:event.pointerId,row,from,to:from,x:event.clientX,y:event.clientY,startY:event.clientY,moved:false};
  handle.setPointerCapture(event.pointerId);
 });
 list.addEventListener('pointermove',event=>{
  if(drag?.id!==event.pointerId)return;
  drag.x=event.clientX;
  drag.y=event.clientY;
  if(!drag.moved&&Math.abs(drag.startY-drag.y)<5)return;
  drag.moved=true;
  drag.row.setAttribute('data-ul-sort-dragging','');
  hit();
  if(frame===undefined&&velocity())frame=requestAnimationFrame(scroll);
 });
 function finish(event){
  if(drag?.id!==event.pointerId)return;
  const {from,to,moved,row,marker}=drag,box=scroller?.getBoundingClientRect();
  const inside=!box||event.clientX>=box.left&&event.clientX<=box.right&&event.clientY>=box.top&&event.clientY<=box.bottom;
  drag=undefined;
  cancelAnimationFrame(frame);
  frame=undefined;
  row.removeAttribute('data-ul-sort-dragging');
  marker?.removeAttribute('data-ul-sort-edge');
  if(event.type==='pointerup'&&moved&&inside&&from!==to)reorder(from,to,true);
 }
 for(const type of ['pointerup','pointercancel','lostpointercapture'])list.addEventListener(type,finish);
 list.addEventListener('keydown',event=>{
  const handle=event.target.closest('[data-ul-sort-handle]');
  if(!handle||!['ArrowUp','ArrowDown'].includes(event.key))return;
  event.preventDefault();
  const from=Array.from(list.children).indexOf(handle.closest('li'));
  reorder(from,from+(event.key==='ArrowUp'?-1:1),true);
 });
}

function markEditor(studio,key,reveal=false){
 const revealed=new Set();
 const focusEditors=[];
 const editors=[...studio.querySelectorAll('[data-ul-editor-for]')];
 // Reveal the controls dedicated to the selected layer before the shared
 // position controls, which otherwise keep the inspector at its first row.
 const revealOrder=[...editors].sort((a,b)=>{
  const kind=editor=>editor.matches('details')?0:editor.matches('button')?2:1;
  const count=editor=>editor.dataset.ulEditorFor.split(' ').filter(Boolean).length;
  return kind(a)-kind(b)||count(a)-count(b);
 });
 for(const editor of editors){
  const active=editor.dataset.ulEditorFor.split(' ').includes(key);
  editor.toggleAttribute('data-ul-editor-selected',active);
 }
 for(const editor of revealOrder){
  const active=editor.dataset.ulEditorFor.split(' ').includes(key);
  if(!active||!reveal||editor.hidden)continue;
  for(let group=editor.closest('.ul-layout-group');group;group=group.parentElement?.closest('.ul-layout-group'))group.open=true;
  if(editor instanceof HTMLDetailsElement)editor.open=true;
  const pane=editor.closest('.ul-inspector');
  if(!pane||revealed.has(pane))continue;
  revealed.add(pane);
  focusEditors.push([pane,editor]);
 }
 for(const [pane,editor] of focusEditors){
  const box=editor.getBoundingClientRect(),bounds=pane.getBoundingClientRect();
  pane.scrollTop+=box.top-bounds.top-8;
 }
 if(focusEditors.length)setTimeout(()=>{
  for(const [pane,editor] of focusEditors){
   if(!editor.hasAttribute('data-ul-editor-selected'))continue;
   const box=editor.getBoundingClientRect(),bounds=pane.getBoundingClientRect();
   pane.scrollTop+=box.top-bounds.top-8;
  }
 },80);
}

const detailLayers={
 photo:['餐點照片','.coffee-product-photo'],
 title:['餐點名稱','.coffee-product-card > .sheet-head h2'],
 close:['關閉按鍵','#close-dialog'],
 panel:['下方點餐面板','.coffee-product-glass-panel'],
 description:['餐點介紹','.coffee-product-info > .product-content'],
 category:['分類標籤','.coffee-product-info .placement-tags .chip'],
 optionHeading:['規格標題','.option-heading'],
 option:['規格按鍵','.option-row button'],
 optionPrice:['規格價格','.option-row button small'],
 toppings:['加料區塊','.drink-toppings'],
 toppingOption:['加料選項','.drink-topping-options label'],
 quantity:['份數區塊','.product-buy-row .qty'],
 decrease:['減少按鍵','.qty button:first-child'],
 number:['份數數字','.qty strong'],
 increase:['增加按鍵','.qty button:last-child'],
 note:['餐點備註按鍵','.product-buy-note'],
 noteInput:['備註輸入區','#dish-note-field'],
 submit:['加入點餐單按鍵','.product-buy-submit'],
};
const detailNumbers={
 x:['水平位置',-200,200,'px'],y:['垂直位置',-250,250,'px'],
 width:['寬度',0,500,'px'],height:['高度',0,480,'px'],
 size:['字級',0,64,'px'],radius:['圓角',0,48,'px'],borderWidth:['框線粗細',0,10,'px'],
 scale:['照片縮放',50,240,'%'],fade:['下半部漸層範圍',0,50,'%'],fadeStrength:['底部漸層強度',0,100,'%'],blurHeight:['底部模糊高度',0,480,'px'],focalX:['照片焦點水平',0,100,'%'],focalY:['照片焦點垂直',0,100,'%'],
};
const detailLabels={note:'餐點備註',submit:'加入點餐單'};
const detailCardDimensions={
 cardHeight:{label:'點餐卡整體高度',min:65,max:100,defaultValue:92},
 cardWidth:{label:'點餐卡整體寬度',min:75,max:100,defaultValue:100},
 photoWidth:{label:'餐點照片寬度',min:70,max:100,defaultValue:100},
};
const purchaseSizeKeys=['quantity','note','decrease','increase'];
const detailNumberKeys=key=>key==='photo'?['x','y','width','height','radius','scale','focalX','focalY','fade','fadeStrength','blurHeight']:
 key==='panel'?['x','y','radius']:['x','y','width','height','size','radius',...(key==='submit'?['borderWidth']:[])];
function detailNumberSpec(key,prop){
 return key==='photo'&&prop==='height'?['延伸高度',0,1200,'px']:detailNumbers[prop];
}
function detailDefault(prop){
 return {scale:100,focalX:50,fade:8,fadeStrength:100}[prop]??0;
}
function detailOutput(prop,value,unit){
 return value===0&&['width','height','size'].includes(prop)?'預設':value+unit;
}
function cleanDetail(source={}){
 if(!record(source))throw Error('點餐詳情版面格式不正確。');
 const dimensions={};
 for(const [key,{label,min,max}] of Object.entries(detailCardDimensions)){
  const value=source[key];
  if(value===undefined)continue;
  if(!Number.isInteger(value)||!between(value,min,max))throw Error(label+'超出範圍。');
  dimensions[key]=value;
 }
 const layers={},labels={};
 for(const [key,style] of Object.entries(source.layers||{})){
  if(!Object.hasOwn(detailLayers,key)||!record(style))continue;
  const next={};
  for(const prop of detailNumberKeys(key)){
   const value=style[prop];
   if(value===undefined)continue;
   const [,min,max]=detailNumberSpec(key,prop);
   if(!between(value,min,prop==='fade'?100:max))throw Error('點餐詳情的尺寸或位置超出範圍。');
   next[prop]=prop==='fade'?Math.min(50,value):value;
  }
  for(const prop of ['color','background','borderColor']){
   if(style[prop]===undefined)continue;
   if(typeof style[prop]!=='string'||!/^#[a-f\d]{6}$/i.test(style[prop]))throw Error('請選擇有效的顏色。');
   next[prop]=style[prop];
  }
  if(Object.keys(next).length)layers[key]=next;
 }
 for(const key of Object.keys(detailLabels)){
  const label=source.labels?.[key];
  if(typeof label==='string'&&label.trim())labels[key]=label.trim().slice(0,32);
 }
 return {layers,labels,...dimensions};
}
function applyDetail(dialog,settings={},edit=false,selected=''){
 const card=dialog?.querySelector('.coffee-product-card');
 const close=dialog?.querySelector('#close-dialog');
 if(!card||!close)return;
 const {layers,labels,cardHeight=detailCardDimensions.cardHeight.defaultValue,cardWidth=detailCardDimensions.cardWidth.defaultValue,photoWidth=detailCardDimensions.photoWidth.defaultValue}=settings;
 dialog.style.setProperty('--coffee-product-card-height',cardHeight+'dvh');
 dialog.style.setProperty('--coffee-product-card-width',String(cardWidth/100));
 dialog.style.setProperty('--coffee-product-photo-width',String(photoWidth/100));
 card.toggleAttribute('data-coffee-detail-editing',edit);
 for(const [key,[,selector]] of Object.entries(detailLayers)){
  const style=layers?.[key]||{};
  const nodes=key==='close'?[close]:card.querySelectorAll(selector);
  for(const node of nodes){
   node.dataset.coffeeDetailLayer=key;
   if(edit&&!node.matches('button, input, select, textarea, a[href]'))node.tabIndex=0;
   node.toggleAttribute('data-coffee-detail-selected',edit&&key===selected);
   node.toggleAttribute('data-detail-offset',Boolean(style.x||style.y));
   for(const [prop,css] of [['width','width'],['height','height'],['radius','radius'],['size','font'],['borderWidth','border-width']]){
    let value=style[prop];
    if(['radius','borderWidth'].includes(prop)&&value===0)value='0';
    node.toggleAttribute('data-detail-'+css,Boolean(value));
    if(value)node.style.setProperty('--detail-'+css,value+'px');
   }
   for(const prop of ['x','y'])node.style.setProperty('--detail-'+prop,(style[prop]||0)+'px');
   for(const prop of ['color','background','borderColor']){
    node.toggleAttribute('data-detail-'+prop,Boolean(style[prop]));
    if(style[prop])node.style.setProperty('--detail-'+prop,style[prop]);
    else node.style.removeProperty('--detail-'+prop);
   }
   if(key==='photo'){
    const fade=style.fade??detailDefault('fade');
    const strength=style.fadeStrength??detailDefault('fadeStrength');
    node.toggleAttribute('data-detail-fade',fade>0&&strength>0);
    node.style.setProperty('--detail-fade',fade+'%');
    node.style.setProperty('--detail-fade-alpha',String(1-strength/100));
    const blurHeight=style.blurHeight??0;
    node.toggleAttribute('data-detail-blur',blurHeight>0);
    node.style.setProperty('--detail-blur-height',blurHeight+'px');
    const img=node.querySelector('.product-pic');
    img.style.setProperty('--detail-photo-zoom',String((style.scale??detailDefault('scale'))/100));
    img.dataset.detailBaseFocalX??=img.style.objectPosition.split(' ')[0]||'50%';
    img.style.objectPosition=(style.focalX===undefined?img.dataset.detailBaseFocalX:style.focalX+'%')+
     ' '+(style.focalY??detailDefault('focalY'))+'%';
   }
  }
 }
 for(const key of purchaseSizeKeys){
  const width=layers?.[key]?.width;
  const fallback=key==='quantity'||key==='note'?'112px':'1fr';
  card.style.setProperty('--detail-'+key+'-column',width?width+'px':fallback);
 }
 const note=card.querySelector('.product-buy-note');
 if(note)note.textContent=labels?.note||detailLabels.note;
}

function cleanNavButtons(value){
 if(value===undefined)return {};
 if(!record(value))throw Error('導覽按鍵樣式格式不正確。');
 const styles={};
 for(const key of Object.keys(navigationLabels)){
  if(!Object.hasOwn(value,key))continue;
  const source=value[key],style={};
  if(!record(source))throw Error('導覽按鍵樣式格式不正確。');
  for(const [prop,[min,max]] of Object.entries(navigationSizes)){
   if(source[prop]===undefined)continue;
   if(!Number.isInteger(source[prop])||!between(source[prop],min,max))throw Error('導覽圖示或文字尺寸超出範圍。');
   style[prop]=source[prop];
  }
  for(const prop of ['iconColor','textColor']){
   if(source[prop]===undefined)continue;
   if(typeof source[prop]!=='string'||!/^#[0-9a-f]{6}$/i.test(source[prop]))throw Error('導覽圖示或文字顏色格式不正確。');
   style[prop]=source[prop].toLowerCase();
  }
  if(Object.keys(style).length)styles[key]=style;
 }
 return styles;
}
function applyNavButtons(root,styles={}){
 for(const button of root.querySelectorAll('button:is([data-ul-nav-preview],[data-ul-layer])')){
  const key=button.dataset.ulNavPreview||button.dataset.ulLayer;
  if(!Object.hasOwn(navigationLabels,key))continue;
  for(const prop of ['icon','text']){
   const value=styles[key]?.[prop];
   const property='--coffee-nav-button-'+prop+'-size';
   if(value===undefined)button.style.removeProperty(property);
   else button.style.setProperty(property,value+'px');
  }
  for(const prop of ['iconColor','textColor']){
   const property=prop==='iconColor'?'--coffee-nav-icon-color':'--coffee-nav-text-color';
   if(styles[key]?.[prop])button.style.setProperty(property,styles[key][prop]);
   else button.style.removeProperty(property);
  }
 }
}
function navigationHeight(styles,defaultIcon,configured,labels){
 return Math.max(configured,...Object.keys(navigationLabels).map(key=>{
  const text=styles?.[key]?.text??11;
  const icon=styles?.[key]?.icon??defaultIcon;
  // Reserve a second line for the longest label on narrow phones.
  const wraps=Array.from(labels?.[key]??'').length>5||(key==='gift'&&text>13);
  return Math.ceil(icon+text*1.2*(wraps?2:1)+6);
 }));
}

function cleanOrderLines(value){
 if(value===undefined)return {};
 if(!record(value))throw Error('取餐按鍵線條設定格式不正確。');
 const lines={};
 for(const key of [...orderLineKeys,'order-panel']){
  if(!Object.hasOwn(value,key))continue;
  const line=value[key];
  if(!record(line)||typeof line.enabled!=='boolean'||typeof line.color!=='string'||!/^#[0-9a-f]{6}$/i.test(line.color))
   throw Error('取餐按鍵線條需設定開關與有效的顏色。');
  lines[key]={enabled:line.enabled,color:line.color.toLowerCase()};
 }
 return lines;
}

function orderShadowSettings(source){
 return {enabled:source?.enabled!==false,...Object.fromEntries(orderShadowFields.map(([key,,min,max,fallback])=>{
  const value=source?.[key];
  return [key,Number.isInteger(value)&&between(value,min,max)?value:fallback];
 }))};
}

function applyPanelSurface(panel,surface){
 if(!panel)return;
 panel.toggleAttribute('data-panel-clear',surface?.background==='transparent');
 if(typeof surface?.blur==='boolean')panel.dataset.panelBlur=surface.blur?'on':'off';
 else delete panel.dataset.panelBlur;
 const color=surface?.background==='custom'?surface.color??'#ffffff':'';
 panel.style.setProperty('--coffee-panel-color',color);
 panel.toggleAttribute('data-panel-custom',Boolean(color));
 panel.style.setProperty('--coffee-panel-blur',surface?.blurRadius===undefined?'':surface.blurRadius+'px');
}

function applyOrderAppearance(root,{orderButtonLines={},orderPanelShadow,panelSurfaces}={}){
 for(const button of root.querySelectorAll('.coffee-cover-actions, .coffee-cover-actions > button[data-coffee-order]')){
  const line=orderButtonLines[button.dataset.coffeeOrder||'order-panel'];
  if(line){
   button.dataset.ulOrderLine=line.enabled?'on':'off';
   button.style.setProperty('--coffee-order-line-color',line.color);
  }else{
   delete button.dataset.ulOrderLine;
   button.style.removeProperty('--coffee-order-line-color');
  }
 }
 for(const panel of root.querySelectorAll('.coffee-cover-actions')){
  applyPanelSurface(panel,panelSurfaces?.['order-panel']);
  if(!orderPanelShadow){
   panel.style.removeProperty('--coffee-order-panel-shadow');
   continue;
  }
  const {enabled,angle,distance,blur,spread}=orderShadowSettings(orderPanelShadow);
  const radians=angle*Math.PI/180;
  const x=Math.round(distance*Math.cos(radians)*100)/100;
  const y=Math.round(distance*Math.sin(radians)*100)/100;
  const shadow=enabled?`${x}px ${y}px ${blur}px ${spread}px #17261e29`:'0 0 transparent';
  panel.style.setProperty('--coffee-order-panel-shadow',shadow);
 }
}

function cleanOrderVisibility(source){
 return Object.fromEntries(orderLineKeys.filter(key=>typeof source?.[key]==='boolean').map(key=>[key,source[key]]));
}
const checkoutBarStyles={segmented:'優惠券三段式',bevel:'斜面三段式',rounded:'圓角長條',capsule:'膠囊',ticket:'雙側缺口票券'};
function menuObjectPositions(source){
 const result={};
 if(!record(source))return result;
 for(const [key,value] of Object.entries(source).slice(0,400)){
  if(!/^(?:category:[^:]{1,80}(?::(?:icon|label))?|dish:[a-zA-Z0-9_-]{1,80}:(?:card|photo|title|description|price|add))$/.test(key)||!record(value))continue;
  const x=Number(value.x),y=Number(value.y);
  if(Number.isInteger(x)&&Number.isInteger(y)&&between(x,-390,390)&&between(y,-844,844))result[key]={x,y};
 }
 return result;
}
function menuObjectKey(node){
 const category=node.closest('[data-category], .category-rail .filters button');
 if(category){
  const name=category.dataset.category||category.querySelector('[data-category-name]')?.dataset.categoryName;
  if(name){
   const previewPart=node.closest('[data-ul-category-part]')?.dataset.ulCategoryPart;
   if(previewPart)return 'category:'+name+':'+previewPart;
   if(node.closest('.category-icon'))return 'category:'+name+':icon';
   if(node.closest('.category-label'))return 'category:'+name+':label';
   return 'category:'+name;
  }
 }
 const card=node.closest('[data-ul-edit-meal],[data-dish-id]');
 if(!card)return null;
 const id=card.dataset.ulEditMeal||card.dataset.dishId;
 if(!id)return null;
 const preview=node.closest('[data-ul-menu-part]')?.dataset.ulMenuPart;
 const part=preview|| (node.closest('.visual')?'photo':node.closest('.foodtitle')?'title':
  node.closest('.food-desc')?'description':node.closest('.price')?'price':node.closest('.add')?'add':'card');
 return 'dish:'+id+':'+part;
}
function menuObjectTargets(root){
 const selectors='[data-category],.category-rail .filters button,[data-ul-edit-meal],[data-dish-id],'+
  '[data-ul-menu-part],[data-ul-category-part],.food .visual,.food .foodtitle,.food .food-desc,.food .price,.food .add,'+
  '.category-rail .category-icon,.category-rail .category-label';
 return [...root.querySelectorAll(selectors)].map(node=>[menuObjectKey(node),node]).filter(([key])=>key);
}
function applyMenuObjectPositions(root,source){
 if(!root)return;
 const positions=menuObjectPositions(source);
 for(const [key,node] of menuObjectTargets(root)){
  const point=positions[key];
  if(point)node.style.translate=point.x+'px '+point.y+'px';
  else node.style.removeProperty('translate');
 }
}
function addToastSettings(source){
 const x=Number(source?.x),y=Number(source?.y),width=Number(source?.width),height=Number(source?.height),fontSize=Number(source?.fontSize),radius=Number(source?.radius);
 const color=value=>typeof value==='string'&&/^#[0-9a-fA-F]{6}$/.test(value)?value.toLowerCase():null;
 return {x:Number.isInteger(x)&&between(x,5,95)?x:50,
  y:Number.isInteger(y)&&between(y,5,95)?y:76,
  width:Number.isInteger(width)&&between(width,0,400)?width:0,
  height:Number.isInteger(height)&&between(height,0,120)?height:0,
  fontSize:Number.isInteger(fontSize)&&between(fontSize,10,24)?fontSize:13,
  radius:Number.isInteger(radius)&&between(radius,0,60)?radius:24,
  backgroundColor:color(source?.backgroundColor)||'#222c24',
  textColor:color(source?.textColor)||'#fffef0'};
}
function backButtonSettings(source){
 const size=Number(source?.size),border=Number(source?.border);
 return {size:Number.isInteger(size)&&between(size,32,64)?size:44,
  border:Number.isInteger(border)&&between(border,0,5)?border:1};
}
function applyBackButtonSettings(root,source){
 if(!root)return;
 const settings=backButtonSettings(source);
 root.style.setProperty('--coffee-back-button-size',settings.size+'px');
 root.style.setProperty('--coffee-back-button-border',settings.border+'px');
}
function freeObjectPositions(source){
 const result={};
 if(!record(source))return result;
 for(const [selector,point] of Object.entries(source).slice(0,300)){
  if(typeof selector!=='string'||selector.length>300||!selector.startsWith('#')||!record(point))continue;
  const x=Number(point.x),y=Number(point.y),fontSize=Number(point.fontSize),width=Number(point.width),height=Number(point.height);
  if(Number.isInteger(x)&&Number.isInteger(y)&&between(x,-390,390)&&between(y,-844,844))
   result[selector]={x,y,...(point.fontSize!==undefined&&Number.isInteger(fontSize)&&between(fontSize,8,96)?{fontSize}:{}),
    ...(['sans','serif','rounded','mono'].includes(point.fontFamily)?{fontFamily:point.fontFamily}:{}),
    ...(point.width!==undefined&&Number.isInteger(width)&&between(width,16,800)?{width}:{}),
    ...(point.height!==undefined&&Number.isInteger(height)&&between(height,16,844)?{height}:{}),
    ...(point.radius!==undefined&&Number.isInteger(Number(point.radius))&&between(Number(point.radius),0,80)?{radius:Number(point.radius)}:{}),
    ...(typeof point.color==='string'&&/^#[0-9a-f]{6}$/i.test(point.color)?{color:point.color.toLowerCase()}:{}),
    ...(typeof point.background==='string'&&/^#[0-9a-f]{6}$/i.test(point.background)?{background:point.background.toLowerCase()}:{}),
    ...(typeof point.text==='string'&&point.text.trim()&&point.text.length<=120?{text:point.text.trim()}:{})};
 }
 return result;
}
function freeObjectSelector(node){
 if(!(node instanceof Element)||!node.closest('#device,#coffee-orders-page,#coffee-account-page,#dialog,.cq-map-dialog,#coffee-live-player'))return null;
 if(node.closest('.cq-map-canvas .cq-map-marker'))return null;
 const parts=[];
 for(let element=node;element&&element!==document.body;element=element.parentElement){
  if(element.id){
   parts.unshift('#'+CSS.escape(element.id));
   break;
  }
  const tag=element.localName;
  if(!tag)return null;
  const siblings=[...element.parentElement.children].filter(sibling=>sibling.localName===tag);
  parts.unshift(tag+':nth-of-type('+(siblings.indexOf(element)+1)+')');
  if(parts.length>14)return null;
 }
 return parts[0]?.startsWith('#')?parts.join(' > '):null;
}
function applyFreeObjectPositions(root,source){
 for(const [selector,point] of Object.entries(freeObjectPositions(source))){
  try{for(const node of root.querySelectorAll(selector)){
   if(node.matches('.cq-map-canvas .cq-map-marker')){node.style.removeProperty('translate');continue;}
   node.style.translate=point.x+'px '+point.y+'px';
   if(point.fontSize)node.style.fontSize=point.fontSize+'px';
   if(point.fontFamily)node.style.fontFamily=fonts[point.fontFamily][1];
   if(point.width)node.style.width=point.width+'px';
   if(point.height)node.style.height=point.height+'px';
   if(point.radius!==undefined)node.style.borderRadius=point.radius+'px';
   if(point.color)node.style.color=point.color;
   if(point.background)node.style.backgroundColor=point.background;
   if(point.text&&node.childElementCount===0&&!node.closest('#ord-customer-stage-history,.ord-order-row,[data-live-online],[data-live-badge],[data-live-follow],[data-live-product],[data-live-chat-panel]')){
    if(!node.hasAttribute('data-ul-original-text'))node.setAttribute('data-ul-original-text',node.textContent);
    node.textContent=point.text;
   }
  }}
  catch{/* Old layout keys from changed pages are ignored. */}
 }
}
const checkoutBarRanges=[
 ['x','水平位置',0,100,50,'%'],
 ['y','垂直位置',0,100,100,'%'],
 ['width','整條寬度',50,100,96,'%'],
 ['height','整條高度',44,80,48,'px'],
 ['radius','圓角',0,80,10,'px'],
 ['labelSize','份數字級',11,28,17,'px'],
 ['amountSize','金額字級',11,28,18,'px'],
];
const checkoutBarColors={
 labelBackground:'左側背景',amountBackground:'右側背景',
 labelColor:'左側文字顏色',amountColor:'金額文字顏色',dividerColor:'分隔線顏色',
};
const checkoutBarPalettes={
 rounded:['#285748','#193b33','#fffaf0','#fffaf0','#739185'],
 capsule:['#f8f5e9','#e5ede3','#214439','#214439','#a4b5a8'],
 ticket:['#285748','#193b33','#fffaf0','#fffaf0','#739185'],
 segmented:['#087c18','#be2c0d','#fffaf0','#fffaf0','#f0a53d'],
 bevel:['#303030','#e6a043','#fffaf0','#fffaf0','#e6a043'],
};
function checkoutBarSettings(value){
 const style=Object.hasOwn(checkoutBarStyles,value?.style)?value.style:'rounded';
 const ranges=checkoutBarRanges.map(([key,,min,max,fallback])=>[key,between(value?.[key],min,max)?Math.round(value[key]):key==='radius'?(style==='capsule'?40:style==='ticket'?5:style==='bevel'?24:10):fallback]);
 const colors=Object.keys(checkoutBarColors).map(key=>[key,/^#[\da-f]{6}$/i.test(value?.[key])?value[key].toLowerCase():null]);
 return {style,...Object.fromEntries([...ranges,...colors])};
}
function checkoutBarPalette(source){
 const settings=checkoutBarSettings(source);
 return Object.fromEntries(Object.keys(checkoutBarColors).map((key,index)=>[key,settings[key]??checkoutBarPalettes[settings.style][index]]));
}
function checkoutBarContent(icons,count,amount){
 return '<span class="coffee-checkout-label">'+icons('bag',17)+'<span>點餐單，'+count+' 份</span></span>'+
  '<span class="coffee-checkout-amount"><strong>'+amount+'</strong>'+icons('chevron',16)+'</span>';
}
function applyCheckoutBar(root,source){
 const settings=checkoutBarSettings(source);
 root.dataset.checkoutBarStyle=settings.style;
 for(const [key,,,,,unit] of checkoutBarRanges){
  root.style.setProperty('--checkout-bar-'+key,key==='width'?settings.width/100:settings[key]+unit);
 }
 for(const [key,color] of Object.entries(checkoutBarPalette(settings)))root.style.setProperty('--checkout-bar-'+key,color);
}

const copyPanelFields=[
 ['width','背景寬度',20,100,100],
 ['height','背景高度',5,100,28],
 ['y','背景垂直位置',0,100,0],
 ['transparency','背景透明度',0,100,40],
 ['fade','開始淡出位置',0,95,58],
];
const copyPanelColors={top:'#15241d',bottom:'#182620'};
const referenceCopyPanel={width:100,height:29,y:0,transparency:12,fade:58,top:'#1d2821',bottom:'#30342c'};
function copyPanelSettings(source){
 const settings=Object.fromEntries(copyPanelFields.map(([key,,min,max,fallback])=>{
  const value=source?.[key];
  return [key,Number.isInteger(value)&&between(value,min,max)?value:fallback];
 }));
 for(const [key,fallback] of Object.entries(copyPanelColors)){
  const value=source?.[key];
  settings[key]=typeof value==='string'&&/^#[a-f0-9]{6}$/i.test(value)?value.toLowerCase():fallback;
 }
 return settings;
}
function applyCopyPanel(root,source){
 const enabled=Boolean(record(source));
 root.toggleAttribute('data-ul-copy-panel',enabled);
 const {width,height,y,transparency,fade,top,bottom}=copyPanelSettings(source);
 const properties={width:width+'%',height:height+'%',y:y+'%',opacity:1-transparency/100,fade:fade+'%',top,bottom};
 for(const [key,value] of Object.entries(properties)){
  const property='--ul-copy-panel-'+key;
  if(enabled)root.style.setProperty(property,value);
  else root.style.removeProperty(property);
 }
}

function copyFrameSettings(source){
 const color=source?.color;
 const transparency=source?.transparency;
 return {
  color:typeof color==='string'&&/^#[a-f0-9]{6}$/i.test(color)?color.toLowerCase():'#182620',
  transparency:Number.isInteger(transparency)&&between(transparency,0,100)?transparency:30,
 };
}
function applyCopyFrame(root,source){
 const enabled=Boolean(record(source));
 root.toggleAttribute('data-ul-copy-frame',enabled);
 if(!enabled){root.style.removeProperty('--ul-copy-frame-color');return;}
 const {color,transparency}=copyFrameSettings(source);
 const alpha=Math.round((100-transparency)*255/100).toString(16).padStart(2,'0');
 root.style.setProperty('--ul-copy-frame-color',color+alpha);
}

const gradientThemeKey='coffee.uls.gradientThemes.v1';
function readGradientThemes(){
 try{
  const saved=JSON.parse(localStorage.getItem(gradientThemeKey)||'[]');
  return Array.isArray(saved)?saved.filter(theme=>record(theme)&&typeof theme.name==='string'&&record(theme.settings))
   .map(theme=>({name:theme.name,settings:copyPanelSettings(theme.settings)})):[];
 }catch{return [];}
}
function mountGradientThemes(root,getSettings,applySettings){
 const name=root.querySelector('[data-gradient-theme-name]');
 const select=root.querySelector('[data-gradient-theme-select]');
 const sample=root.querySelector('[data-gradient-theme-sample]');
 const info=root.querySelector('[data-gradient-theme-info]');
 const status=root.querySelector('[data-gradient-theme-status]');
 const apply=root.querySelector('[data-gradient-theme-apply]');
 const download=root.querySelector('[data-gradient-theme-export]');
 const fileInput=root.querySelector('[data-gradient-theme-import]');
 let themes=[];
 const selectedTheme=()=>select.value===''?null:themes[Number(select.value)];
 function paintSample(){
  const current=selectedTheme();
  apply.disabled=download.disabled=!current;
  sample.hidden=info.hidden=!current;
  if(!current)return;
  const {top,bottom,fade,transparency}=current.settings;
  sample.style.backgroundImage='linear-gradient(to bottom, '+top+', '+bottom+' '+fade+'%, transparent)';
  sample.style.opacity=1-transparency/100;
  info.textContent=top.toUpperCase()+' → '+bottom.toUpperCase()+' · 透明度 '+transparency+'%';
 }
 function refresh(selected=selectedTheme()?.name){
  themes=readGradientThemes();
  select.replaceChildren(new Option(themes.length?'選擇已儲存的主題':'尚無已儲存主題',''));
  themes.forEach((theme,index)=>select.add(new Option(theme.name,String(index))));
  const index=themes.findIndex(theme=>theme.name===selected);
  select.value=index<0?'':String(index);
  paintSample();
 }
 function addTheme(theme,{imported=false}={}){
  const latest=readGradientThemes();
  const matching=latest.find(item=>item.name.toLocaleLowerCase()===theme.name.toLocaleLowerCase());
  if(matching){
   if(imported&&JSON.stringify(matching.settings)===JSON.stringify(theme.settings)){
    refresh(matching.name);
    status.textContent='這組主題已在清單中。';
    return true;
   }
   if(!imported){
    status.textContent='已有同名主題，請輸入另一個名稱。';
    name.focus();
    return false;
   }
   const names=new Set(latest.map(item=>item.name.toLocaleLowerCase()));
   const base=theme.name;
   let index=2;
   do{
    const suffix='（'+index+++'）';
    theme.name=base.slice(0,60-suffix.length)+suffix;
   }while(names.has(theme.name.toLocaleLowerCase()));
  }
  try{localStorage.setItem(gradientThemeKey,JSON.stringify([...latest,theme]));}
  catch{
   status.textContent='瀏覽器暫時無法儲存漸層主題。';
   return false;
  }
  refresh(theme.name);
  status.textContent=(imported?'已匯入「':'已另存「')+theme.name+'」。';
  return true;
 }
 function saveTheme(){
  const label=name.value.trim();
  if(!label){
   status.textContent='請輸入漸層主題名稱。';
   name.focus();
   return;
  }
  if(addTheme({name:label,settings:copyPanelSettings(getSettings())}))name.value='';
 }
 root.querySelector('[data-gradient-theme-save]').onclick=saveTheme;
 name.onkeydown=event=>{
  if(event.key!=='Enter'||event.isComposing)return;
  event.preventDefault();
  saveTheme();
 };
 select.onchange=paintSample;
 apply.onclick=()=>{
  const current=selectedTheme();
  if(!current)return;
  applySettings(current.settings);
  status.textContent='已套用「'+current.name+'」到預覽，可再微調或儲存版面。';
 };
 download.onclick=()=>{
  const current=selectedTheme();
  if(!current)return;
  const payload={schema:'coffee.uls.gradient-theme',version:1,...current};
  const url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}));
  const link=document.createElement('a');
  link.href=url;
  link.download='coffee-gradient-theme.json';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
 };
 fileInput.onchange=async()=>{
  const file=fileInput.files[0];
  fileInput.value='';
  if(!file)return;
  try{
   if(file.size>16384)throw Error();
   const payload=JSON.parse(await file.text());
   if(!root.isConnected)return;
   const label=typeof payload?.name==='string'?payload.name.trim():'';
   if(payload?.schema!=='coffee.uls.gradient-theme'||payload.version!==1||!label||label.length>60||!record(payload.settings))throw Error();
   const settings=copyPanelSettings(payload.settings);
   if(Object.keys(settings).some(key=>settings[key]!==payload.settings[key]))throw Error();
   addTheme({name:label,settings},{imported:true});
  }catch{status.textContent='請選擇有效的漸層主題 JSON 檔。';}
 };
 root.addEventListener('toggle',()=>{if(root.open)refresh();});
 refresh();
}

function cleanPanelSurfaces(source){
 const surfaces={};
 for(const key of panelKeys){
  const sourcePanel=source?.[key];
  if(!record(sourcePanel))continue;
  const {blur,background,color,blurRadius}=sourcePanel;
  const style={
   ...(typeof blur==='boolean'?{blur}:{}),
   ...(['default','transparent','custom'].includes(background)?{background}:{}),
   ...(typeof color==='string'&&/^#[a-f0-9]{6}$/i.test(color)?{color:color.toLowerCase()}:{}),
   ...(Number.isInteger(blurRadius)&&between(blurRadius,0,maxPanelBlur)?{blurRadius}:{}),
  };
  if(Object.keys(style).length)surfaces[key]=style;
 }
 return surfaces;
}

const liveOrderButtonFields=[
 ['rowWidth','點餐列寬度',192,320,224],
 ['rowHeight','點餐列高度',78,124,78],
 ['rowX','點餐列水平位置',0,100,100,'%'],
 ['rowY','點餐列垂直位置',0,100,0,'%'],
 ['width','點餐按鍵寬度',64,120,82],
 ['height','點餐按鍵高度',40,68,52],
];
function liveOrderButtonSettings(source){
 return {visible:source?.visible!==false,...Object.fromEntries(liveOrderButtonFields.map(([key,,min,max,fallback])=>{
  const value=source?.[key];
  return [key,Number.isInteger(value)&&between(value,min,max)?value:fallback];
 }))};
}
const liveModuleLabels={
 shop:'店家資訊',chat:'留言',like:'愛心',share:'分享',back:'返回鍵',
 badge:'直播狀態',offers:'直播優惠',playback:'示範播放鍵',
};
const liveModuleSizeLimits={
 shop:{width:[112,360],height:[34,100]},
 chat:{width:[160,560],height:[72,320]},
 like:{width:[44,112],height:[44,112]},
 share:{width:[44,112],height:[44,112]},
 back:{width:[34,96],height:[34,96]},
 badge:{width:[56,192],height:[26,72]},
 offers:{width:[160,560],height:[88,320]},
 playback:{width:[44,112],height:[44,112]},
};
function liveModuleSizes(source){
 const sizes={};
 for(const [key,limits] of Object.entries(liveModuleSizeLimits)){
  const size={};
  for(const [axis,[min,max]] of Object.entries(limits)){
   const value=source?.[key]?.[axis];
   if(Number.isInteger(value)&&between(value,min,max))size[axis]=value;
  }
  if(Object.keys(size).length)sizes[key]=size;
 }
 return sizes;
}
function liveModulePositions(source){
 const valid=value=>Number.isInteger(value)&&between(value,0,100);
 return Object.fromEntries(Object.keys(liveModuleLabels).flatMap(key=>{
  const point=source?.[key];
  return valid(point?.x)&&valid(point?.y)?[[key,{x:point.x,y:point.y}]]:[];
 }));
}
const activityPhotoFields=[
 ['width','活動照片寬度',50,100,100,'%'],
 ['height','活動照片高度',40,100,100,'%'],
 ['zoom','活動照片縮放',100,150,100,'%'],
 ['fade','底部漸層高度',0,65,32,'%'],
 ['blur','底部霧化強度',0,32,12,'px'],
 ['cardHeight','下方卡片高度',25,85,50,'%'],
 ['cardRadius','下方卡片圓角',0,48,22,'px'],
 ['orderWidth','點餐列寬度',40,100,100,'%'],
 ['orderHeight','點餐列高度',44,100,54,'px'],
 ['orderX','點餐列水平位置',0,100,50,'%'],
 ['orderY','點餐列上下位置',-100,100,0,'px'],
 ['buttonSize','點餐按鍵大小',70,160,100,'%'],
 ['buttonWidth','點餐按鍵寬度',30,160,100,'%'],
 ['buttonHeight','點餐按鍵高度',24,80,32,'px'],
 ['orderTextSize','點餐列文字大小',10,24,13,'px'],
 ['orderPriceSize','點餐列金額字級',10,28,13,'px'],
 ['buttonTextSize','點餐按鍵文字大小',10,24,12,'px'],
 ['buttonX','點餐按鍵左右位置',-40,40,0,'px'],
 ['buttonY','點餐按鍵上下位置',-30,30,0,'px'],
];
const mapMarkerFields=[
 ['size','地圖標記大小',14,32,18],
 ['border','地圖標記外框粗細',0,4,1],
];
const shopCardFields=[
 ['width','店家小卡寬度',40,100,92,'%'],
 ['height','店家小卡高度',260,720,350,'px'],
 ['x','店家小卡水平位置',0,100,50,'%'],
 ['y','店家小卡垂直位置',0,100,53,'%'],
 ['transparency','店家小卡背景透明度',0,100,0,'%'],
 ['actionWidth','店家按鍵寬度',60,100,100,'%'],
 ['actionHeight','店家按鍵高度',36,80,48,'px'],
];
const shopBannerStores={
 'demo-jiaen-coffee':['嘉恩咖啡','photos/flat-white-afternoon-tea-carousel.webp'],
 chaoxi:['巢栖飯堂','photos/chaoxi-family-set-v149.webp'],
 'demo-coffee':['晨霧咖啡',null],
 'demo-dessert':['晴窗甜點',null],
 'demo-cocktail':['林間酒吧',null],
 'demo-soda':['微光飲品',null],
};
const shopBannerFields=[
 ['photoX','背景圖水平位置',0,100,50,'%'],
 ['photoY','背景圖垂直位置',0,100,50,'%'],
 ['photoWidth','背景圖寬度',40,160,100,'%'],
 ['photoHeight','背景圖顯示區高度',70,400,120,'px'],
 ['photoScale','背景圖縮放',50,300,100,'%'],
 ['photoShade','背景圖遮罩濃度',35,85,52,'%'],
];
function shopCardNumbers(fields,source){
 return Object.fromEntries(fields.map(([key,,min,max,fallback])=>{
  const value=source?.[key];
  return [key,Number.isInteger(value)&&between(value,min,max)?value:fallback];
 }));
}
function shopCardSettings(source){
 const banners=Object.fromEntries(Object.entries(shopBannerStores).map(([id,[,fallback]])=>{
  const legacy=id==='demo-jiaen-coffee'?source:undefined;
  const banner=source?.banners?.[id];
  const photo=banner?.photo===null?null:safePhoto(banner?.photo)?banner.photo:
    safePhoto(legacy?.photo)?legacy.photo:fallback;
  const title=typeof banner?.title==='string'?banner.title.trim().slice(0,60):null;
  const intro=typeof banner?.intro==='string'?banner.intro.trim().slice(0,160):null;
  const type=typeof banner?.type==='string'?banner.type.trim().slice(0,60):null;
  const address=typeof banner?.address==='string'?banner.address.trim().slice(0,120):null;
  const titleSize=Number.isInteger(banner?.titleSize)&&between(banner.titleSize,12,32)?banner.titleSize:19;
  const introSize=Number.isInteger(banner?.introSize)&&between(banner.introSize,10,24)?banner.introSize:12;
  return [id,{...shopCardNumbers(shopBannerFields,banner??legacy),photo,title,intro,type,address,titleSize,introSize}];
 }));
 return {...shopCardNumbers(shopCardFields,source),
  actionColor:/^#[a-f0-9]{6}$/i.test(source?.actionColor)?source.actionColor:null,
  headerColor:/^#[a-f0-9]{6}$/i.test(source?.headerColor)?source.headerColor:null,
  couponColor:typeof source?.couponColor==='string'&&/^#[a-f0-9]{6}$/i.test(source.couponColor)&&source.couponColor.toLowerCase()!=='#a23e19'?source.couponColor:'#ff7a1a',
  banners};
}
function shopCardGeometry({areaWidth,areaHeight,navHeight,width,height,x,y}){
 const cardWidth=Math.min(areaWidth*width/100,620,areaWidth-24);
 const bottom=areaHeight-navHeight-8;
 const minTop=8;
 const cardHeight=Math.min(height,Math.max(0,bottom-minTop));
 const overshoot=Math.min(16,cardWidth*.06);
 const minLeft=-overshoot;
 const maxLeft=areaWidth-cardWidth+overshoot;
 const left=minLeft+(maxLeft-minLeft)*x/100;
 const top=minTop+Math.max(0,bottom-cardHeight-minTop)*y/100;
 const arrow=Math.max(12,Math.min(areaWidth/2-left,cardWidth-12));
 return {width:cardWidth,height:cardHeight,left,top,arrow};
}
function mapMarkerSettings(source){
 return Object.fromEntries(mapMarkerFields.map(([key,,min,max,fallback])=>{
  const value=source?.[key];
  return [key,Number.isInteger(value)&&between(value,min,max)?value:fallback];
 }));
}
const activityElementSpecs=[
 ['photo','活動主照片','.activity-gallery .activity-photo-main'],
 ['back','返回按鍵','.activity-viewer-back'],
 ['live','直播按鍵','.coffee-live-fullscreen > .coffee-live-reopen'],
 ['dots','照片切換按鍵','.activity-dots'],
 ['order','點餐列','.activity-order-strip'],
 ['orderPhoto','點餐列餐點照片','.activity-order-strip > img'],
 ['orderName','點餐列餐點名稱','.activity-order-strip strong'],
 ['orderPrice','點餐列金額','.activity-order-price'],
 ['orderButton','點餐按鍵','.coffee-order-label'],
 ['heart','愛心按鍵','.activity-actions [data-activity="heart"]'],
 ['comment','留言按鍵','.activity-actions [data-activity="comment"]'],
 ['bookmark','書籤按鍵','.activity-actions [data-activity="bookmark"]'],
 ['share','分享按鍵','.activity-actions [data-activity="share"]'],
 ['coupon','優惠券按鍵','.activity-actions [data-activity="coupon"]'],
 ['title','活動標題','.activity-viewer-title-text'],
 ['titleLogo','活動店家圖示','.activity-viewer-caption [data-activity="details"] .activity-viewer-logo'],
 ['excerpt','活動摘要','.activity-viewer-excerpt'],
 ['cardPhoto','卡片照片','.coffee-activity img'],
 ['cardTitle','卡片標題','.coffee-activity h3'],
 ['cardTime','卡片期限','.coffee-activity-time'],
 ['cardDescription','卡片內文','.coffee-activity p:not(.coffee-activity-time)'],
 ['cardOpen','卡片連結','.coffee-activity a'],
];
function activityElementSettings(source){
 return Object.fromEntries(activityElementSpecs.map(([key])=>{
  const value=source?.[key]||{};
  const clean=(field,min,max,fallback)=>Number.isInteger(value[field])&&between(value[field],min,max)?value[field]:fallback;
  return [key,{x:clean('x',-390,390,0),y:clean('y',-844,844,0),
   width:clean('width',0,390,0),height:clean('height',0,200,0),fontSize:clean('fontSize',0,48,0)}];
 }));
}
function activityPhotoSettings(source){
 return {...Object.fromEntries(activityPhotoFields.map(([key,,min,max,fallback])=>{
  const value=source?.[key];
  return [key,Number.isInteger(value)&&between(value,min,max)?value:fallback];
 })),orderVisible:source?.orderVisible!==false,elements:activityElementSettings(source?.elements)};
}
const activityDisplayMode=value=>value==='cards'?'cards':'fullscreen';
const rewardStampNames=Object.freeze({coffee:'咖啡杯',star:'星星',heart:'愛心',leaf:'葉子',flower:'花朵',cake:'蛋糕',gift:'禮物',sun:'太陽',diamond:'鑽石',cherry:'櫻桃'});
const rewardStamp=value=>typeof value==='string'&&Object.hasOwn(rewardStampNames,value)?value:'coffee';
const rewardStampDimensions=[
 ['size','印章大小',28,68,52],
 ['gap','印章間距',0,16,8],
 ['rowGap','點數列距',0,32,8],
 ['columns','每列圖示數',1,10,5],
];
const rewardStampColors=[
 ['earnedColor','已集到印章顏色','#fff0ce'],
 ['unearnedColor','未集到印章顏色','#d0dacf'],
];
function rewardStampStyle(value){
 return Object.fromEntries([
  ...rewardStampDimensions.map(([key,,min,max,fallback])=>{
   const number=value?.[key];
   return [key,Number.isInteger(number)&&between(number,min,max)?number:fallback];
  }),
  ...rewardStampColors.map(([key,,fallback])=>{
   const color=value?.[key];
   return [key,typeof color==='string'&&/^#[a-f0-9]{6}$/i.test(color)?color:fallback];
  }),
 ]);
}
function rewardCardAppearance(value){
 const color=value?.background;
 const textColor=value?.textColor;
 return {
  cover:safePhoto(value?.cover)?value.cover:'photos/flat-white-afternoon-tea-carousel.webp',
  logo:safePhoto(value?.logo)?value.logo:'/icons/icon-192.png',
  background:typeof color==='string'&&/^#[a-f0-9]{6}$/i.test(color)?color:'#305445',
  textColor:typeof textColor==='string'&&/^#[a-f0-9]{6}$/i.test(textColor)?textColor:'#ffffff',
 };
}
function storeActivitySettings(value){
 const activities=new Map();
 for(const item of (Array.isArray(value)?value.slice(0,20):[])){
  if(typeof item?.id!=='string'||!/^custom-[a-f0-9]{32}$/.test(item.id))continue;
  const {id}=item;
  const title=typeof item.title==='string'?item.title.trim().slice(0,80):'';
  const time=typeof item.time==='string'?item.time.trim().slice(0,100):'';
  const description=typeof item.description==='string'?item.description.trim().slice(0,2000):'';
  const priceText=typeof item.priceText==='string'?item.priceText.trim().slice(0,100):'';
  if(title&&time&&description)activities.set(id,{id,title,time,description,
   ...(priceText?{priceText}:{}),
   image:typeof item.image==='string'&&/^[a-z0-9-]{1,80}$/.test(item.image)?item.image:'strawberry-shortcake'});
 }
 return [...activities.values()];
}

function validate(value = {}) {
 if (!record(value)) throw Error('首頁版面格式不正確。');
 const positions={}, slides={};
 for (const [key,placement] of Object.entries(value.positions||{})) {
  if (!Object.hasOwn(names,key)||!record(placement)) throw Error('首頁圖層格式不正確。');
  const {x,y,radius}=placement;
  if ((x!==undefined||y!==undefined)&&(!between(x,0,100)||!between(y,0,100))) throw Error('圖層位置需在預覽範圍內。');
  if (radius!==undefined&&!between(radius,0,48)) throw Error('圓角需為 0 至 48 像素。');
  positions[key]={...(x===undefined?{}:{x,y}),...(radius===undefined?{}:{radius})};
 }
 for (const [key,copy] of Object.entries(value.slides||{})) {
  if (!/^(?:0|[1-9][0-9]?)$/.test(key)||!record(copy)||
   typeof copy.title!=='string'||!copy.title.trim()||copy.title.length>80||
   typeof copy.body!=='string'||copy.body.length>200||
   !((copy.price===null)||(between(copy.price,0,99999)&&Number.isInteger(copy.price)))) throw Error('輪播文字或顯示價格不正確。');
  if(copy.image!==undefined&&!safePhoto(copy.image))throw Error('輪播照片格式不正確。');
  const type=cleanType(copy.type,['title','body','price']);
  slides[key]={title:copy.title,body:copy.body,price:copy.price,...(copy.image?{image:copy.image}:{}),...(Object.keys(type).length?{type}:{})};
 }
 const navButtons=cleanNavButtons(value.navButtons);
 const navLabels=cleanNavLabels(value.navLabels);
 const orderButtonLines=cleanOrderLines(value.orderButtonLines);
 const orderButtonVisibility=cleanOrderVisibility(value.orderButtonVisibility);
 const panelSurfaces=cleanPanelSurfaces(value.panelSurfaces);
 return {positions,slides,...(Object.keys(navButtons).length?{navButtons}:{}),...(Object.keys(orderButtonLines).length?{orderButtonLines}:{}),
  ...(Object.keys(navLabels).length?{navLabels}:{}),
  ...(Object.keys(orderButtonVisibility).length?{orderButtonVisibility}:{}),dineinVisible:value.dineinVisible===true,
  ...(value.orderPanelShadow===undefined?{}:{orderPanelShadow:orderShadowSettings(value.orderPanelShadow)}),
  ...(record(value.copyPanel)?{copyPanel:copyPanelSettings(value.copyPanel)}:{}),
  ...(record(value.copyFrame)?{copyFrame:copyFrameSettings(value.copyFrame)}:{}),
  ...(record(value.checkoutBar)?{checkoutBar:checkoutBarSettings(value.checkoutBar)}:{}),
  ...(value.menuObjectPositions===undefined?{}:{menuObjectPositions:menuObjectPositions(value.menuObjectPositions)}),
  ...(value.addToast===undefined?{}:{addToast:addToastSettings(value.addToast)}),
  ...(value.backButton===undefined?{}:{backButton:backButtonSettings(value.backButton)}),
  ...(value.freeObjectPositions===undefined?{}:{freeObjectPositions:freeObjectPositions(value.freeObjectPositions)}),
  ...(Object.keys(panelSurfaces).length?{panelSurfaces}:{}),
  ...(value.mapMarkers===undefined?{}:{mapMarkers:mapMarkerSettings(value.mapMarkers)}),
  ...(value.shopCard===undefined?{}:{shopCard:shopCardSettings(value.shopCard)}),
  ...(value.rewardStamp===undefined?{}:{rewardStamp:rewardStamp(value.rewardStamp)}),
  ...(value.rewardStampStyle===undefined?{}:{rewardStampStyle:rewardStampStyle(value.rewardStampStyle)}),
  ...(value.rewardCardAppearance===undefined?{}:{rewardCardAppearance:rewardCardAppearance(value.rewardCardAppearance)}),
  ...(value.liveOrderButton===undefined?{}:{liveOrderButton:liveOrderButtonSettings(value.liveOrderButton)}),
  ...(value.liveModulePositions===undefined?{}:{liveModulePositions:liveModulePositions(value.liveModulePositions)}),
  ...(value.liveModuleSizes===undefined?{}:{liveModuleSizes:liveModuleSizes(value.liveModuleSizes)}),
  ...(value.activityDisplay===undefined?{}:{activityDisplay:activityDisplayMode(value.activityDisplay)}),
  ...(value.activities===undefined?{}:{activities:storeActivitySettings(value.activities)}),
  ...(value.activityPhoto===undefined?{}:{activityPhoto:activityPhotoSettings(value.activityPhoto)}),...(value.product===undefined?{}:{product:cleanDetail(value.product)})};
}

function apply(root,positions={}) {
 if (!root) return;
 for (const panel of root.querySelectorAll('[data-ul-panel]')) {
  const buttons=[...panel.querySelectorAll(':scope > button[data-ul-layer]:not([hidden])')];
  panel.style.setProperty('--ul-slots',Math.max(1,buttons.length));
  if(panel.dataset.ulLayer!=='order-panel')buttons.forEach((button,index)=>button.style.setProperty('--ul-slot',index+1));
 }
 for (const node of root.querySelectorAll('[data-ul-layer]')) {
  const {x,y,radius}=positions[node.dataset.ulLayer]||{};
  node.toggleAttribute('data-ul-moved',x!==undefined);
  node.toggleAttribute('data-ul-rounded',radius!==undefined);
  if(x!==undefined){
   node.style.setProperty('--ul-x',x/100);
   node.style.setProperty('--ul-y',y/100);
  }
  if(radius===undefined)node.style.removeProperty('--ul-radius');
  else node.style.setProperty('--ul-radius',radius+'px');
 }
 root.toggleAttribute('data-ul-nav-floating',positions['nav-panel']?.x!==undefined);
}

const previewDevices={
 phone:{label:'手機',width:390,height:844},
 tablet:{label:'平板',width:768,height:1024},
 desktop:{label:'桌機',width:1440,height:900},
};
const alignmentDivisions=20;
const alignmentStorage='jiaen-uls-alignment';
const alignmentOverlay='<span class="ul-alignment-grid" aria-hidden="true"><i class="ul-guide-x" hidden></i><i class="ul-guide-y" hidden></i></span>';

function dragAxis(start,size,space,snapping){
 const travel=Math.max(0,space-size);
 const bounded=Math.max(0,Math.min(travel,start));
 if(!travel)return {position:0,line:null};
 const cell=space/alignmentDivisions;
 let aligned=bounded,line=null,distance=Math.min(6,cell*.34);
 if(snapping)for(const anchor of [size/2,0,size]){
  const nearest=Math.round((bounded+anchor)/cell)*cell;
  const candidate=nearest-anchor;
  const offset=Math.abs(candidate-bounded);
  if(candidate>=0&&candidate<=travel&&offset<distance){aligned=candidate;line=nearest/space*100;distance=offset;}
 }
 return {position:Math.round(aligned/travel*10000)/100,line};
}

function edit({mount,mountPanels,openSheet,closeSheet,esc,icons,toast,navItems,coverOrderOptions,orderTextFields,orderButtonTextKeys,orderText,moduleTypography,productTypography,saveProductType,glassFields,productFields,saveProductGlass,productLayout,coverGlassValue,layout,save,saveNavigation,listVersions,getCloudVersion,restoreVersion}) {
 const carousel=window.CHAOXI_CAROUSEL;
 let settings=carousel?.getSettings();
 if(!settings?.order.length){toast('輪播尚未載入，請重新開啟。');return;}
 let slideIds=settings.order.slice(0,settings.count);
 const draft=structuredClone(layout||{positions:{},slides:{}});
 let orderLines=cleanOrderLines(layout?.orderButtonLines),orderVisibility=cleanOrderVisibility(layout?.orderButtonVisibility);
 let orderLineKey='pickup';
 const detailDraft=cleanDetail(productLayout);
 detailDraft.photoWidth??=detailCardDimensions.photoWidth.defaultValue;
 const panelWidthField=([id])=>id==='productGlassWidth';
 let navStyles=cleanNavButtons(layout?.navButtons),navKey='menu';
 const options=coverOrderOptions(true,true);
 const storedDinein=coverOrderOptions().some(([id])=>id==='dinein');
 const glass=Object.fromEntries(glassFields.map(([id])=>[id,coverGlassValue(id)]));
 const defaults=Object.fromEntries(glassFields.map(([id,,fallback])=>[id,Number(fallback)]));
 const glassPanels=[['glass','點餐方式面板','order-panel'],['navGlass','底部導覽面板','nav-panel']];
 const name=key=>key==='delivery'?coverOrderOptions(true,true).find(([id])=>id===key)[1]:names[key];
 const photos=new Map(carousel.slides.map(slide=>[slide.image,slide.title]));
 const slider=(id,label,min,max,attr)=>'<label>'+label+' <output data-ul-value="'+id+'"></output><input type="range" min="'+min+'" max="'+max+'" step="1" '+attr+'="'+id+'" aria-label="'+label+'"></label>';
 const copyScope=(key,label)=>'<label>'+label+'<select data-ul-copy-scope="'+key+'">'+
  '<option value="single">目前這張</option><option value="all">全部輪播</option></select></label>';
 const handle=(key,label)=>'<button type="button" class="ul-panel-handle" data-ul-handle="'+key+'" aria-label="移動'+label+'">⠿</button>';
 const actions=options.map(([id,label])=>'<button type="button" data-ul-layer="'+id+'" data-coffee-order="'+id+
  '"><span class="coffee-cover-icon">'+(id==='delivery'?'<img src="icons/cafe/delivery-motorcycle.svg" alt="">':'<img src="icons/cafe/'+id+'.svg" alt="">')+'</span><strong style="'+esc(typeStyle(moduleTypography('modes',id==='pickup'?'pickup':id==='delivery'?'deliveryButtonLabel':'')))+'">'+esc(label)+'</strong></button>').join('');
 const navigation=navItems.map(([id,label])=>'<button type="button" data-ul-layer="'+id+'"'+
  (mountPanels?' data-ul-nav-preview="'+id+'"':'')+'>'+icons(id,19)+'<span data-ul-nav-label="'+id+'">'+esc(label)+'</span></button>').join('');
 const html='<section class="ul-studio" data-ul-device="phone" aria-labelledby="ul-studio-title"><header class="ul-studio-header">'+
  '<h2 id="ul-studio-title">首頁輪播版面</h2>'+
  '<div class="ul-device-controls ul-header-devices" role="group" aria-label="預覽裝置">'+
  Object.entries(previewDevices).map(([id,{label}])=>'<button type="button" class="btn secondary" data-ul-device-select="'+id+
   '" aria-label="'+label+'" title="'+label+'" aria-pressed="'+(id==='phone')+'">'+icons(id,19)+'</button>').join('')+
  '</div>'+
  (mountPanels?'<button class="btn secondary" type="button" data-ul-history-open>版本紀錄</button><button class="btn secondary" type="button" data-ul-restore>復原上一個動作</button>':'')+
  '<button class="btn primary" type="button" data-ul-save>儲存版面</button></header>'+
  '<div class="ul-pane-links" role="group" aria-label="工作台欄位"><button type="button" class="btn secondary" data-ul-pane-jump="layout">版面調整</button>'+
  '<button type="button" class="btn secondary" data-ul-pane-jump="preview">畫面預覽</button><button type="button" class="btn secondary" data-ul-pane-jump="content">內容編輯</button></div>'+
  '<div class="ul-studio-grid"><section class="ul-inspector" data-ul-pane="layout" aria-label="版面調整" tabindex="0"><h3 class="ul-pane-heading">版面調整</h3>'+
  '<details class="ul-layout-group" open><summary>圖層位置與圓角</summary>'+
  '<div class="ul-editor-group" data-ul-editor-for="'+Object.keys(names).join(' ')+'">'+
  '<label>選取圖層<select data-ul-target>'+Object.keys(names).map(key=>'<option value="'+key+'">'+esc(name(key))+'</option>').join('')+'</select></label>'+
  slider('x','水平位置',0,100,'data-ul-setting')+slider('y','垂直位置',0,100,'data-ul-setting')+slider('radius','圓角',0,48,'data-ul-setting')+
  '<button type="button" class="btn secondary" data-ul-reset>還原所選圖層</button></div></details>'+
  '<details class="ul-layout-group"><summary>首頁與導覽</summary>'+
  '<details data-ul-copy-panel-editor><summary>首頁漸層（輪播文字背景）</summary>'+
   '<button type="button" class="btn secondary" data-ul-copy-panel-reference>套用上深下淡漸層</button>'+
   copyPanelFields.map(([key,label,min,max])=>slider('copy-panel-'+key,label,min,max,'data-ul-copy-panel-value')).join('')+
   '<label>漸層上方顏色<input type="color" data-ul-copy-panel-color="top"></label>'+
   '<label>漸層下方顏色<input type="color" data-ul-copy-panel-color="bottom"></label>'+
   '<button type="button" class="btn secondary" data-ul-copy-panel-reset>還原背景預設</button>'+
   '<details class="ul-gradient-themes" data-gradient-themes><summary>漸層主題</summary>'+
    '<label>主題名稱<input type="text" maxlength="60" data-gradient-theme-name></label>'+
    '<button type="button" class="btn secondary" data-gradient-theme-save>另存目前漸層</button>'+
    '<label>已儲存主題<select data-gradient-theme-select></select></label>'+
    '<div class="ul-gradient-theme-sample" data-gradient-theme-sample hidden aria-hidden="true"></div>'+
    '<small data-gradient-theme-info hidden></small>'+
    '<button type="button" class="btn secondary" data-gradient-theme-apply>套用主題</button>'+
    '<button type="button" class="btn secondary" data-gradient-theme-export>匯出主題</button>'+
    '<label>匯入主題<input type="file" accept=".json,application/json" data-gradient-theme-import></label>'+
    '<p role="status" data-gradient-theme-status></p></details></details>'+
  glassPanels.map(([prefix,label,key])=>'<details data-ul-surface="'+key+'" data-ul-editor-for="'+(prefix==='navGlass'?'nav-panel '+navItems.map(([id])=>id).join(' '):'order-panel pickup dinein delivery')+'"><summary>'+label+'毛玻璃</summary>'+
   '<label class="coffee-delivery-switch"><input type="checkbox" role="switch" data-ul-surface-blur aria-label="'+label+'毛玻璃特效"> 毛玻璃特效</label>'+
   slider(key+'-blur',label+'模糊程度',0,maxPanelBlur,'data-ul-surface-radius')+
   '<label>背景<select data-ul-surface-background aria-label="'+label+'背景"><option value="default">預設背景</option><option value="transparent">透明背景</option><option value="custom">自訂顏色</option></select></label>'+
   '<label data-ul-surface-color-row hidden>背景顏色<input type="color" data-ul-surface-color aria-label="'+label+'背景顏色"></label>'+
   glassFields.filter(([id])=>id.startsWith(prefix)).map(([id,field,,min,max=100])=>slider(id,field,min,max,'data-ul-glass')).join('')+
   (prefix==='navGlass'?slider('nav-radius','底部導覽圓角',0,48,'data-ul-nav-setting')+
    '<div class="ul-nav-button-settings"><label>底部導覽按鍵<select data-ul-nav-target aria-label="底部導覽按鍵"><option value="all">全部</option>'+
    navItems.map(([id,label])=>'<option value="'+id+'">'+esc(label)+'</option>').join('')+'</select></label>'+
    slider('nav-icon','按鍵圖示大小',...navigationSizes.icon,'data-ul-nav-style')+
    slider('nav-text','按鍵文字大小',...navigationSizes.text,'data-ul-nav-style')+
    '<label>圖示顏色<input type="color" data-ul-nav-color="iconColor" aria-label="底部導覽圖示顏色"></label>'+
    '<label>文字顏色<input type="color" data-ul-nav-color="textColor" aria-label="底部導覽文字顏色"></label>'+
    '<button type="button" class="btn secondary" data-ul-nav-reset>還原此按鍵尺寸</button>'+
    (mountPanels?'<button type="button" class="btn primary" data-ul-nav-save>儲存導覽按鍵尺寸</button>':'')+'</div>':
    '<div class="ul-order-line-settings"><label class="coffee-delivery-switch"><input type="checkbox" role="switch" data-ul-order-panel-line> 顯示面板外框線</label>'+
    '<label>面板外框顏色 <output data-ul-order-panel-color-value></output><input type="color" data-ul-order-panel-color></label></div>'+
    '<div class="ul-order-line-settings"><label>取餐方式按鍵<select data-ul-order-line-target><option value="all">全部</option>'+
    options.map(([key,title])=>'<option value="'+key+'">'+esc(title)+'</option>').join('')+'</select></label>'+
    '<label class="coffee-delivery-switch"><input type="checkbox" role="switch" data-ul-order-visible> <span data-ul-order-visible-label>顯示此按鍵</span></label>'+
    '<label class="coffee-delivery-switch"><input type="checkbox" role="switch" data-ul-order-line-enabled> 顯示按鍵線條</label>'+
    '<label>按鍵線條顏色<input type="color" data-ul-order-line-color value="'+defaultOrderLineColor+'"></label></div>'+
    '<div class="ul-order-line-settings"><label class="coffee-delivery-switch"><input type="checkbox" role="switch" data-ul-order-shadow-enabled> 顯示面板陰影</label>'+
    orderShadowFields.map(([id,label,min,max])=>slider('order-shadow-'+id,label,min,max,'data-ul-order-shadow')).join('')+'</div>')+'</details>').join('')+
  '<details data-ul-copy-frame-editor data-ul-editor-for="copy"><summary>輪播文字框</summary>'+
   '<label>文字框底色<input type="color" data-ul-copy-frame-color></label>'+
   slider('copy-frame-opacity','文字框透明度',0,100,'data-ul-copy-frame-transparency')+
   '<button type="button" class="btn secondary" data-ul-copy-frame-reset>還原文字框底色</button></details>'+
  '<details class="ul-type-tools" data-ul-editor-for="copy"><summary>輪播文字外觀</summary>'+
  copyScope('style','樣式套用範圍')+
  typeControls('title','餐點名稱',{},false,true)+typeControls('body','輪播文案',{},false,true)+typeControls('price','輪播顯示價格',{},false,true)+'</details></details>'+
  (mountPanels?'<details class="ul-layout-group"><summary>餐點與點餐</summary>'+
   '<details data-ul-product-type data-ul-editor-for="meal-card"><summary>餐點卡片文字</summary>'+productTypeControls(productTypography,false,true)+'</details>'+
   '<button type="button" class="btn secondary ul-detail-entry" data-ul-open-detail aria-expanded="false">點餐頁毛玻璃與按鍵設定</button>'+
   '<section data-ul-detail-inspector hidden>'+
   Object.entries(detailCardDimensions).map(([key,{label,min,max}])=>slider(key,label,min,max,'data-ul-detail-size')).join('')+
   productFields.filter(panelWidthField).map(([id,label,,min,max=100])=>slider(id,label,min,max,'data-ul-detail-setting')).join('')+
   slider('photoScale','餐點照片縮放比例',detailNumbers.scale[1],detailNumbers.scale[2],'data-ul-detail-size')+
   '<label>選取點餐圖層<select data-ul-detail-target>'+
   Object.entries(detailLayers).map(([key,[label]])=>'<option value="'+key+'">'+label+'</option>').join('')+'</select></label>'+
   '<div class="ul-detail-purchase-shortcuts" role="group" aria-label="點餐按鍵尺寸">'+
   '<button type="button" class="btn secondary" data-ul-detail-shortcut="quantity" aria-pressed="false">份數按鍵尺寸</button>'+
   '<button type="button" class="btn secondary" data-ul-detail-shortcut="note" aria-pressed="false">餐點備註尺寸</button></div>'+
   '<div data-ul-detail-controls></div><div data-ul-detail-panel-controls>'+
   productFields.filter(field=>!panelWidthField(field)).map(([id,label,,min,max=100])=>slider(id,label,min,max,'data-ul-detail-setting')).join('')+'</div>'+
   '<button type="button" class="btn secondary" data-ul-detail-reset>還原所選圖層</button></section></details>':'')+
  '<button type="button" class="btn secondary" data-ul-reset-all>還原預設版面</button></section>'+
  '<div class="ul-phone" data-ul-pane="preview"><div class="ul-preview-toolbar">'+
   '<button type="button" class="btn secondary" data-ul-copy-panel-open>首頁漸層設定</button>'+
   (mountPanels?'<button type="button" class="btn secondary" data-ul-detail-panel-open>下方點餐面板底色</button>':'')+'</div>'+
  '<div class="ul-preview-settings"><output class="ul-device-dimensions" aria-label="預覽尺寸"></output>'+
  '<div class="ul-alignment-controls" role="group" aria-label="預覽對齊">'+
  '<label class="coffee-delivery-switch"><input type="checkbox" role="switch" data-ul-grid checked> 顯示網格</label>'+
  '<label class="coffee-delivery-switch"><input type="checkbox" role="switch" data-ul-snap checked> 吸附格線</label></div></div><div class="ul-viewport">'+
  '<div class="ul-stage" aria-label="手機輪播預覽"><img class="ul-photo-backdrop" alt=""><img class="ul-photo" alt=""><div class="ul-phone-shade"></div>'+
  '<button type="button" class="ul-copy" data-ul-layer="copy"><small></small><strong></strong><span></span><b></b></button>'+
  '<div class="coffee-cover-actions" data-ul-panel data-ul-layer="order-panel">'+handle('order-panel','點餐方式面板')+actions+alignmentOverlay+'</div>'+
  '<div class="coffee-glass-nav-sample" data-ul-panel data-ul-layer="nav-panel">'+handle('nav-panel','底部導覽面板')+navigation+alignmentOverlay+'</div>'+
  alignmentOverlay+'</div></div><p>在預覽中直接拖曳文字、按鍵，或拉住面板邊緣移動整片面板。</p><p class="ul-warning" role="status" hidden></p></div>'+
  '<section class="ul-inspector" data-ul-pane="content" aria-label="內容編輯" tabindex="0"><h3 class="ul-pane-heading">內容編輯</h3>'+
  (mountPanels?'<details class="ul-inline-order" data-ul-carousel-inline><summary>輪播排序與播放設定</summary>'+
   '<div class="ul-carousel-playback"><label>輪播張數<select data-ul-carousel-count></select></label>'+
   '<label>每張停留秒數<input type="number" min="2" max="60" step="1" data-ul-carousel-seconds></label>'+
   '<label class="coffee-delivery-switch"><input type="checkbox" role="switch" data-ul-carousel-autoplay> 自動輪播</label></div>'+
   '<ol class="ul-sort-list" data-ul-carousel-order></ol></details>':'')+
  '<div class="ul-editor-group" data-ul-editor-for="cover-photo">'+
  '<label>編輯哪一張輪播<select data-ul-slide>'+slideIds.map(id=>'<option value="'+id+'">'+esc(draft.slides[id]?.title??carousel.effective(id).title)+'</option>').join('')+'</select></label>'+
  '<label>輪播照片<select data-ul-photo><option value="">原輪播照片</option>'+
  [...photos].map(([image,title])=>'<option value="'+esc(image)+'">'+esc(title)+'</option>').join('')+
  '<option value="upload" hidden>自訂照片</option></select></label>'+
  '<label>上傳照片<input type="file" accept="image/jpeg,image/png,image/webp" aria-describedby="ul-cover-photo-size" data-ul-upload></label>'+
  '<p id="ul-cover-photo-size" class="small">'+esc(window.COFFEE_PHOTO_UPLOAD_HINT)+'</p><p data-ul-upload-status role="status" hidden></p></div>'+
  '<div class="ul-editor-group" data-ul-editor-for="copy">'+
  copyScope('text','文字套用範圍')+
  '<label>餐點名稱<input data-ul-copy="title" maxlength="80" required></label>'+
  '<label>輪播文案<textarea data-ul-copy="body" rows="3" maxlength="200"></textarea></label>'+
  '<label>輪播顯示價格 NT$<input data-ul-copy="price" inputmode="numeric" type="number" min="0" max="99999" step="1" placeholder="留空時隱藏"></label></div>'+
  (mountPanels?'<section data-ul-detail-content hidden><h3>點餐詳情內容</h3><div data-ul-detail-label></div>'+
   '<button type="button" class="btn secondary" data-ul-detail-edit-meal>編輯目前餐點與照片</button></section>':'')+
  '<p>結帳價格由餐點編輯管理。</p>'+
  '<section class="ul-editor-group" aria-labelledby="ul-order-text-title" data-ul-editor-for="order-panel pickup dinein delivery">'+
  '<h3 class="ul-pane-heading" id="ul-order-text-title">取餐方式文字</h3>'+
  orderTextFields.map(([key,label,fallback])=>'<label>'+label+'<input type="text" data-ul-order-text="'+key+'" maxlength="'+
   (Object.values(orderButtonTextKeys).includes(key)?12:120)+'" value="'+esc(orderText[key])+'" placeholder="'+esc(fallback)+'"></label>').join('')+'</section>'+
  '<section class="ul-editor-group" aria-labelledby="ul-nav-text-title" data-ul-editor-for="nav-panel '+Object.keys(navigationLabels).join(' ')+'">'+
  '<h3 class="ul-pane-heading" id="ul-nav-text-title">底部導覽名稱</h3>'+
   navItems.map(([key,label])=>'<label>'+esc(label)+'名稱<input type="text" data-ul-nav-text="'+key+'" maxlength="'+navigationLabelLimit+
    '" value="'+esc(draft.navLabels?.[key]??'')+'" placeholder="'+esc(label)+'"></label>').join('')+'</section>'+
  '</section></div></section>';
 if(mount)mount.innerHTML=html;
 else openSheet(html,true);
 const studio=(mount||document.querySelector('#sheet')).querySelector('.ul-studio');
 if(mountPanels){
  const steps=[];
  const button=studio.querySelector('[data-ul-restore]');
  button.disabled=true;
  studio.ulsUndo={
   push(restore){if(typeof restore!=='function')return;steps.push(restore);if(steps.length>80)steps.shift();button.disabled=false;},
   undo(){const restore=steps.pop();if(!restore)return;restore();button.disabled=steps.length===0;},
  };
 }
 mountPanels?.(studio);
 const stage=studio.querySelector('.ul-stage');
 const gridToggle=studio.querySelector('[data-ul-grid]');
 const snapToggle=studio.querySelector('[data-ul-snap]');
 stage.style.setProperty('--ul-grid-cell',100/alignmentDivisions+'%');
 const preview=studio.querySelector('[data-ul-pane="preview"]');
 const deviceButtons=[...studio.querySelectorAll('[data-ul-device-select]')];
 const dimensions=studio.querySelector('.ul-device-dimensions');
 const target=studio.querySelector('[data-ul-target]');
 const slideSelect=studio.querySelector('[data-ul-slide]');
 const carouselPanel=studio.querySelector('[data-ul-carousel-inline]');
 let carouselTimer,copyChanged=false;
 slideSelect.value=String(slideIds[carousel.getIndex()]??slideIds[0]);
 const nodes=new Map([...stage.querySelectorAll('[data-ul-layer]')].map(node=>[node.dataset.ulLayer,node]));
 const controls=Object.fromEntries([...studio.querySelectorAll('[data-ul-setting]')].map(input=>[input.dataset.ulSetting,input]));
 const copyFields=Object.fromEntries([...studio.querySelectorAll('[data-ul-copy]')].map(input=>[input.dataset.ulCopy,input]));
 const copyScopes=Object.fromEntries([...studio.querySelectorAll('[data-ul-copy-scope]')].map(input=>[input.dataset.ulCopyScope,input]));
 const batchFields=new Set();
 const titleBlock=nodes.get('copy');
 const photoSelect=studio.querySelector('[data-ul-photo]');
 const uploadInput=studio.querySelector('[data-ul-upload]');
 const uploadStatus=studio.querySelector('[data-ul-upload-status]');
 const saveButton=studio.querySelector('[data-ul-save]');
 const restoreButton=studio.querySelector('[data-ul-restore]');
 const historyButton=studio.querySelector('[data-ul-history-open]');
 historyButton?.addEventListener('click',async()=>{
  const dialog=document.createElement('dialog');
  dialog.className='ul-history-dialog';
  dialog.setAttribute('aria-labelledby','ul-history-title');
  const cloudVersion=getCloudVersion?.();
  dialog.innerHTML='<h2 id="ul-history-title">復原 ULS 版面</h2>'+
   (cloudVersion?'<p>目前雲端版號 v'+esc(cloudVersion)+'</p>':'')+
   '<p>選取版本即可套用。未儲存的調整會清除。</p>'+
   '<p data-ul-history-status role="status">正在讀取版本紀錄…</p>'+
   '<ol data-ul-history></ol><button type="button" class="btn secondary" data-ul-history-close autofocus>關閉</button>';
  studio.append(dialog);
  dialog.querySelector('[data-ul-history-close]').onclick=()=>dialog.close();
  dialog.addEventListener('close',()=>{dialog.remove();historyButton.focus({preventScroll:true});},{once:true});
  dialog.showModal();
  const status=dialog.querySelector('[data-ul-history-status]');
  try{
   const versions=await listVersions();
   if(!dialog.open||!studio.isConnected)return;
   status.textContent=versions.length?'':'目前沒有可還原的版本。儲存版面後可在這裡查看。';
   const list=dialog.querySelector('[data-ul-history]');
   const dateFormat=new Intl.DateTimeFormat('zh-TW',{dateStyle:'medium',timeStyle:'medium'});
   const digits='〇一二三四五六七八九';
   const formatCommit=count=>count<10?digits[count]:count<100
    ?(count<20?'':digits[Math.floor(count/10)])+'十'+(count%10?digits[count%10]:'')
    :String(count);
   for(const version of versions){
    const row=document.createElement('li');
    const button=document.createElement('button');
    button.type='button';
    button.className='btn secondary';
    const time=Number.isFinite(version.savedAt)?dateFormat.format(version.savedAt):'儲存時間未記錄';
    const release=typeof version.releaseVersion==='string'&&/^\d+\.\d+\.\d+$/.test(version.releaseVersion)
     ?'v'+version.releaseVersion:'版號未記錄';
    const local=Number.isSafeInteger(version.localCommit)&&version.localCommit>0?' 之'+formatCommit(version.localCommit):'';
    button.textContent='還原 '+release+local+' · '+time;
    button.onclick=()=>{dialog.close();restoreVersion(version);};
    row.append(button);
    list.append(row);
   }
  }catch{
   status.textContent='暫時無法讀取版本紀錄，請關閉後重試。';
  }
 });
 const warning=studio.querySelector('.ul-warning');
 const glassControls=[...studio.querySelectorAll('[data-ul-glass]')];
 const surfaceControls=[...studio.querySelectorAll('[data-ul-surface]')].map(section=>({
  key:section.dataset.ulSurface,
  blur:section.querySelector('[data-ul-surface-blur]'),
  background:section.querySelector('[data-ul-surface-background]'),
  color:section.querySelector('[data-ul-surface-color]'),
  radius:section.querySelector('[data-ul-surface-radius]'),
  output:section.querySelector('output'),
 }));
 const navRadius=studio.querySelector('[data-ul-nav-setting="nav-radius"]');
 const navTarget=studio.querySelector('[data-ul-nav-target]');
 const navDetails=navTarget.closest('details');
 const navFields=studio.querySelectorAll('[data-ul-nav-style]');
 const navColorFields=studio.querySelectorAll('[data-ul-nav-color]');
 const navReset=studio.querySelector('[data-ul-nav-reset]');
 const selectedNavKeys=()=>navKey==='all'?Object.keys(navigationLabels):[navKey];
 const navTextInputs=[...studio.querySelectorAll('[data-ul-nav-text]')];
 function paintNavText(){
  applyNavLabels(preview,draft.navLabels);
  preview.dispatchEvent(new CustomEvent('ul-nav-text-change',{detail:draft.navLabels}));
 }
 for(const input of navTextInputs)input.addEventListener('input',()=>{
  draft.navLabels=cleanNavLabels({...draft.navLabels,[input.dataset.ulNavText]:input.value});
  if(!Object.keys(draft.navLabels).length)delete draft.navLabels;
  paintNavText();
  paintNav();
 });
 function chooseNav(key,reveal=false){
  if(key!=='all'&&!Object.hasOwn(navigationLabels,key))return;
  navKey=navTarget.value=key;
  if(reveal){
   navDetails.closest('.ul-layout-group').open=true;
   navDetails.open=true;
   navDetails.setAttribute('data-ul-editor-selected','');
   const pane=navDetails.closest('.ul-inspector');
   const box=navDetails.querySelector('.ul-nav-button-settings').getBoundingClientRect();
   const bounds=pane.getBoundingClientRect();
   if(box.top<bounds.top||box.bottom>bounds.bottom)pane.scrollTop+=box.top-bounds.top-8;
  }
  for(const button of preview.querySelectorAll('[data-ul-nav-preview]'))
   button.toggleAttribute('data-ul-nav-selected',key==='all'||button.dataset.ulNavPreview===key);
  paintNav();
 }
 function paintNav(){
  const keys=selectedNavKeys();
  navReset.textContent=navKey==='all'?'還原全部按鍵尺寸':'還原此按鍵尺寸';
  for(const field of navFields){
   const prop=field.dataset.ulNavStyle==='nav-icon'?'icon':'text';
   const fallback=prop==='icon'?glass.navGlassIconSize:11;
   const values=keys.map(key=>navStyles[key]?.[prop]??fallback);
   const value=values[0],mixed=values.some(size=>size!==value);
   field.value=value;
   field.setAttribute('aria-valuetext',mixed?'各按鍵尺寸不同，調整會套用全部':value+' 像素');
   field.parentElement.querySelector('output').value=mixed?'各自設定':value+' px';
  }
  for(const field of navColorFields){
   const prop=field.dataset.ulNavColor;
   field.value=navStyles[keys[0]]?.[prop]??'#fffdf7';
  }
  applyNavButtons(preview,navStyles);
  const height=navigationHeight(navStyles,glass.navGlassIconSize,glass.navGlassHeight,draft.navLabels);
  nodes.get('nav-panel').style.setProperty('--coffee-glass-height',height+'px');
  stage.style.setProperty('--ul-nav-height',height+'px');
 }
 navTarget.onchange=()=>{
  const key=navTarget.value;
  if(['module','product'].includes(preview.dataset.ulPreviewMode))showCarouselPreview();
  chooseNav(key);
 };
 for(const field of navFields)field.oninput=()=>{
  const prop=field.dataset.ulNavStyle==='nav-icon'?'icon':'text';
  for(const key of selectedNavKeys())(navStyles[key]??={})[prop]=field.valueAsNumber;
  paintNav();
  checkOverlap();
 };
 for(const field of navColorFields)field.oninput=()=>{
  for(const key of selectedNavKeys())(navStyles[key]??={})[field.dataset.ulNavColor]=field.value;
  paintNav();
 };
 navReset.onclick=()=>{
  for(const key of selectedNavKeys())delete navStyles[key];
  paintNav();
  checkOverlap();
 };
 studio.querySelector('[data-ul-nav-save]')?.addEventListener('click',()=>{
  if(!saveNavigation(cleanNavButtons(navStyles)))return;
  toast('導覽按鍵尺寸已儲存');
 });
 preview.addEventListener('ul-nav-chosen',event=>chooseNav(event.detail,true));
 const grid=studio.querySelector('.ul-studio-grid');
 const workScroll=studio.closest('.ma-main, #dialog');
 const typeTools=studio.querySelector('.ul-type-tools');
 const productType=studio.querySelector('[data-ul-product-type]');
 const detailControls=[...studio.querySelectorAll('[data-ul-detail-setting]')];
 const detailInspector=studio.querySelector('[data-ul-detail-inspector]');
 const detailSizeInputs=studio.querySelectorAll('[data-ul-detail-size]');
 const photoWidthInput=detailInspector?.querySelector('[data-ul-detail-size="photoWidth"]');
 const photoScaleInput=detailInspector?.querySelector('[data-ul-detail-size="photoScale"]');
 const detailContent=studio.querySelector('[data-ul-detail-content]');
 const detailTarget=studio.querySelector('[data-ul-detail-target]');
 const detailFields=studio.querySelector('[data-ul-detail-controls]');
 const detailLabel=studio.querySelector('[data-ul-detail-label]');
 const panelControls=studio.querySelector('[data-ul-detail-panel-controls]');
 const purchaseShortcuts=studio.querySelectorAll('[data-ul-detail-shortcut]');
 const detailState=()=>Object.fromEntries(detailControls.map(input=>[input.dataset.ulDetailSetting,input.valueAsNumber]));
 let drag,activeOverlay,customPhoto,previewScale=1,deviceChosen=false;
 const tabletWidth=matchMedia('(min-width: 768px) and (max-width: 1180px)');
 const tabletHardware=/iPad/i.test(navigator.userAgent)||
  (navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1)||
  (/Android/i.test(navigator.userAgent)&&!/Mobile/i.test(navigator.userAgent));
 const inTabletLayout=()=>tabletHardware||tabletWidth.matches;
 const defaultDevice=()=>tabletHardware||(tabletWidth.matches&&navigator.maxTouchPoints>0)?'tablet':'phone';
 function previewSize(id){
  const device=previewDevices[id];
  if(id==='tablet'&&inTabletLayout()&&window.innerWidth>window.innerHeight){
   return {...device,width:device.height,height:device.width};
  }
  return device;
 }
 const toolbar=preview.querySelector('.ul-preview-toolbar');
 const previewSettings=preview.querySelector('.ul-preview-settings');
 function outerHeight(element){
  if(!element?.offsetHeight)return 0;
  const style=getComputedStyle(element);
  return element.offsetHeight+parseFloat(style.marginBlockStart)+parseFloat(style.marginBlockEnd);
 }
 function fitPreview(){
  const {width,height}=previewSize(studio.dataset.ulDevice);
  if(!preview.clientWidth)return;
  preview.style.setProperty('--ul-device-width',width+'px');
  preview.style.setProperty('--ul-device-height',height+'px');
  const mode=preview.dataset.ulPreviewMode||'cover';
  const style=getComputedStyle(preview);
  const paddingInline=parseFloat(style.paddingLeft)+parseFloat(style.paddingRight);
  const bottom=Math.min(window.innerHeight,workScroll?.getBoundingClientRect().bottom??window.innerHeight);
  const top=grid.getBoundingClientRect().top+(workScroll?.scrollTop||0);
  const paneHeight=Math.max(220,Math.floor(bottom-top-12));
  grid.style.setProperty('--ul-pane-height',paneHeight+'px');
  const picker=mode==='product'?preview.querySelector('.ul-product-picker'):null;
  const chrome=outerHeight(toolbar)+outerHeight(previewSettings)+outerHeight(picker)+
   parseFloat(style.paddingTop)+parseFloat(style.paddingBottom);
  const heightLimit=Math.max(110,paneHeight-chrome-(mode==='cover'?32:8));
  previewScale=Math.min(1,(preview.clientWidth-paddingInline)/width,heightLimit/height);
  preview.style.setProperty('--ul-preview-scale',previewScale);
  preview.style.setProperty('--ul-screen-width',width*previewScale+'px');
  preview.style.setProperty('--ul-screen-height',height*previewScale+'px');
  dimensions.value=width+' × '+height+' px'+(mode==='module'?'':' · '+Math.round(previewScale*100)+'%');
 }

 function setDevice(id){
  const {label,width,height}=previewSize(id);
  studio.dataset.ulDevice=id;
  stage.style.width=width+'px';
  stage.style.height=height+'px';
  stage.setAttribute('aria-label',label+'輪播預覽');
  for(const button of deviceButtons)button.setAttribute('aria-pressed',String(button.dataset.ulDeviceSelect===id));
  fitPreview();
  checkOverlap();
  select(target.value);
 }
 function showPane(key){
  const pane=grid.querySelector('[data-ul-pane="'+key+'"]');
  grid.scrollLeft+=pane.getBoundingClientRect().left-grid.getBoundingClientRect().left;
 }
 for(const button of deviceButtons)button.addEventListener('click',()=>{
  deviceChosen=true;
  setDevice(button.dataset.ulDeviceSelect);
 });
 for(const button of studio.querySelectorAll('[data-ul-pane-jump]'))button.addEventListener('click',()=>showPane(button.dataset.ulPaneJump));
 preview.addEventListener('ul-view-change',()=>{
  const mode=preview.dataset.ulPreviewMode;
  if(mode==='cover')select(target.value);
  if(detailInspector){
   detailInspector.hidden=detailContent.hidden=mode!=='product';
   studio.querySelector('[data-ul-open-detail]').setAttribute('aria-expanded',String(mode==='product'));
   if(mode==='product'){
    detailInspector.closest('.ul-layout-group').open=true;
    selectDetail(detailTarget.value,false);
   }
  }
  saveButton.hidden=mode==='customer'||mode==='module';
  if(restoreButton)restoreButton.hidden=!mountPanels&&(mode==='customer'||mode==='module');
  const saveLabel=mode==='product'?'儲存點餐詳情':mode==='meal'?'儲存餐點版面':'儲存版面';
  if(mountPanels){saveButton.setAttribute('aria-label',saveLabel);saveButton.title=saveLabel;}
  else saveButton.textContent=saveLabel;
  fitPreview();
  scheduleInlinePlayback();
 });
 const warningObserver=new ResizeObserver(()=>{
  if(!studio.isConnected){warningObserver.disconnect();clearTimeout(carouselTimer);return;}
  const id=deviceChosen?studio.dataset.ulDevice:defaultDevice();
  const {width,height}=previewSize(id);
  if(id!==studio.dataset.ulDevice||stage.style.width!==width+'px'||stage.style.height!==height+'px')setDevice(id);
  else {fitPreview();checkOverlap();}
 });
 warningObserver.observe(preview);
 warningObserver.observe(document.documentElement);
 function applyGlass(){
  stage.style.setProperty('--coffee-glass-height',glass.glassHeight+'px');
  for(const [key,prefix] of [['order-panel','glass'],['nav-panel','navGlass']]){
   const panel=nodes.get(key);
   panel.style.setProperty('--coffee-glass-transparency',glass[prefix+'Transparency']/100);
   panel.style.setProperty('--coffee-glass-width',glass[prefix+'Width']/100);
   panel.style.setProperty('--coffee-glass-height',glass[prefix+'Height']+'px');
  }
  for(const {key,blur,background,color,radius,output} of surfaceControls){
   const surface=draft.panelSurfaces?.[key];
   blur.checked=surface?.blur!==false;
   background.value=surface?.background??'default';
   color.value=surface?.color??'#ffffff';
   color.closest('label').hidden=background.value!=='custom';
   radius.value=surface?.blurRadius??6;
   radius.disabled=!blur.checked;
   output.value=radius.value+' px';
   radius.setAttribute('aria-valuetext',output.value);
   applyPanelSurface(nodes.get(key),surface);
  }
  paintNav();
  preview.style.setProperty('--coffee-nav-icon-size',glass.navGlassIconSize+'px');
  for(const input of glassControls){
   const id=input.dataset.ulGlass;
   input.value=glass[id];
   const pixels=/(?:Height|IconSize)$/.test(id);
   studio.querySelector('[data-ul-value="'+id+'"]').textContent=input.value+(pixels?' px':'%');
   input.setAttribute('aria-valuetext',input.value+(pixels?' 像素':'%'));
  }
 }
 function checkOverlap(){
  const active=[...nodes.values()].filter(node=>node.matches('[data-ul-panel] > button:not([hidden])'));
  const bounds=active.map(node=>[node.dataset.ulLayer,node.getBoundingClientRect()]);
  const conflicts=new Set();
  const overlapThreshold=5*previewScale;
  for(const [index,[key,a]] of bounds.entries()){
   for(const [other,b] of bounds.slice(index+1)){
    if(Math.min(a.right,b.right)-Math.max(a.left,b.left)>overlapThreshold&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>overlapThreshold){
     conflicts.add(name(key));conflicts.add(name(other));
    }
   }
  }
  warning.hidden=conflicts.size===0;
  warning.textContent=warning.hidden?'':'按鍵重疊：'+[...conflicts].join('、')+'。請在預覽中移開按鍵或還原版面。';
  return !warning.hidden;
 }
 const orderLineTarget=studio.querySelector('[data-ul-order-line-target]');
 const orderLineModule=orderLineTarget.closest('details');
 const orderLineEnabled=studio.querySelector('[data-ul-order-line-enabled]');
 const orderLineColor=studio.querySelector('[data-ul-order-line-color]');
 const orderVisible=studio.querySelector('[data-ul-order-visible]');
 const orderVisibleLabel=studio.querySelector('[data-ul-order-visible-label]');
 const panelLine=studio.querySelector('[data-ul-order-panel-line]');
 const panelColor=studio.querySelector('[data-ul-order-panel-color]');
 const panelColorValue=studio.querySelector('[data-ul-order-panel-color-value]');
 const shadowEnabled=studio.querySelector('[data-ul-order-shadow-enabled]');
 const shadowControls=orderShadowFields.map(([key,,,,,unit])=>{
  const id='order-shadow-'+key;
  return {key,unit,input:studio.querySelector('[data-ul-order-shadow="'+id+'"]'),output:studio.querySelector('[data-ul-value="'+id+'"]')};
 });
 const isOrderVisible=key=>orderVisibility[key]??(key!=='dinein'||storedDinein);
 const currentPanelLine=()=>orderLines['order-panel']||{enabled:true,color:defaultOrderLineColor};
 const currentOrderLine=()=>orderLines[orderLineKey]||{
  enabled:draft.positions[orderLineKey]?.radius!==undefined,
  color:defaultOrderLineColor
 };
 function paintOrderLine(){
  const line=currentOrderLine();
  const all=orderLineKey==='all';
  orderLineTarget.value=orderLineKey;
  orderLineEnabled.closest('label').hidden=all;
  orderLineColor.closest('label').hidden=all;
  orderLineEnabled.checked=line.enabled;
  orderLineColor.value=line.color;
  orderVisible.checked=all?orderLineKeys.some(isOrderVisible):isOrderVisible(orderLineKey);
  orderVisibleLabel.textContent=all?'顯示全部按鍵':'顯示此按鍵';
  panelLine.checked=currentPanelLine().enabled;
  panelColor.value=currentPanelLine().color;
  panelColorValue.value=panelColor.value.toUpperCase();
 }
 function updateStage(){
  for(const key of orderLineKeys)nodes.get(key).hidden=!isOrderVisible(key);
  nodes.get('order-panel').hidden=!orderLineKeys.some(isOrderVisible);
  apply(stage,draft.positions);
  applyCopyPanel(stage,draft.copyPanel);
  applyCopyFrame(stage,draft.copyFrame);
  applyOrderAppearance(stage,{orderButtonLines:orderLines,orderPanelShadow:draft.orderPanelShadow,panelSurfaces:draft.panelSurfaces});
  checkOverlap();
 }
 const copyFrameEditor=studio.querySelector('[data-ul-copy-frame-editor]');
 const frameColor=copyFrameEditor.querySelector('[data-ul-copy-frame-color]');
 const frameTransparency=copyFrameEditor.querySelector('[data-ul-copy-frame-transparency]');
 function paintCopyFrameFields(){
  const {color,transparency}=copyFrameSettings(draft.copyFrame);
  frameColor.value=color;
  frameTransparency.value=transparency;
  frameTransparency.parentElement.querySelector('output').value=transparency+'%';
  frameTransparency.setAttribute('aria-valuetext',transparency+'%');
 }
 function updateCopyFrame(settings){
  if(settings)draft.copyFrame=copyFrameSettings(settings);
  else delete draft.copyFrame;
  paintCopyFrameFields();
  showCarouselPreview();
  updateStage();
 }
 copyFrameEditor.oninput=()=>updateCopyFrame({color:frameColor.value,transparency:frameTransparency.valueAsNumber});
 copyFrameEditor.querySelector('[data-ul-copy-frame-reset]').onclick=()=>updateCopyFrame();
 paintCopyFrameFields();
 const copyPanelEditor=studio.querySelector('[data-ul-copy-panel-editor]');
 const copyPanelControls=[...copyPanelEditor.querySelectorAll('[data-ul-copy-panel-value],[data-ul-copy-panel-color]')];
 const copyPanelKey=input=>input.dataset.ulCopyPanelColor??input.dataset.ulCopyPanelValue.slice('copy-panel-'.length);
 function paintCopyPanelFields(){
  const settings=copyPanelSettings(draft.copyPanel);
  for(const input of copyPanelControls){
   input.value=settings[copyPanelKey(input)];
   if(input.type==='range'){
    const text=input.value+'%';
    input.parentElement.querySelector('output').value=text;
    input.setAttribute('aria-valuetext',text);
   }
  }
 }
 function updateCopyPanel(settings){
  if(settings)draft.copyPanel=copyPanelSettings(settings);
  else delete draft.copyPanel;
  paintCopyPanelFields();
  showCarouselPreview();
  updateStage();
 }
 copyPanelEditor.addEventListener('input',event=>{
  const input=event.target;
  if(!copyPanelControls.includes(input))return;
  updateCopyPanel({...draft.copyPanel,[copyPanelKey(input)]:input.type==='range'?input.valueAsNumber:input.value});
 });
 mountGradientThemes(copyPanelEditor.querySelector('[data-gradient-themes]'),()=>draft.copyPanel,updateCopyPanel);
 const referencePanelButton=copyPanelEditor.querySelector('[data-ul-copy-panel-reference]');
 referencePanelButton.onclick=()=>updateCopyPanel(referenceCopyPanel);
 copyPanelEditor.querySelector('[data-ul-copy-panel-reset]').onclick=()=>updateCopyPanel();
 studio.querySelector('[data-ul-copy-panel-open]').onclick=()=>{
  showCarouselPreview();
  copyPanelEditor.closest('.ul-layout-group').open=true;
  copyPanelEditor.open=true;
  showPane('layout');
  referencePanelButton.focus({preventScroll:true});
  referencePanelButton.scrollIntoView({block:'nearest',inline:'nearest'});
 };
 paintCopyPanelFields();
 function paintOrderShadow(){
  const shadow=orderShadowSettings(draft.orderPanelShadow);
  shadowEnabled.checked=shadow.enabled;
  for(const {key,unit,input,output} of shadowControls){
   input.value=shadow[key];
   input.disabled=!shadow.enabled;
   output.value=shadow[key]+(unit==='px'?' px':unit);
   input.setAttribute('aria-valuetext',output.value);
  }
 }
 function setOrderShadow(change){
  draft.orderPanelShadow=orderShadowSettings({...draft.orderPanelShadow,...change});
  paintOrderShadow();
  showCarouselPreview();
  updateStage();
 }
 shadowEnabled.onchange=()=>setOrderShadow({enabled:shadowEnabled.checked});
 for(const {key,input} of shadowControls)input.oninput=()=>setOrderShadow({[key]:input.valueAsNumber});
 orderLineTarget.onchange=()=>{
  const key=orderLineTarget.value;
  showCarouselPreview();
  if(key==='all'){
   orderLineKey=key;
   select('order-panel');
   paintOrderLine();
  }else select(key,true);
 };
 function setOrderVisibility(key,visible){
  const keys=key==='all'?orderLineKeys:[key];
  for(const id of keys)orderVisibility[id]=visible;
  paintOrderLine();
  updateStage();
 }
 orderVisible.onchange=()=>setOrderVisibility(orderLineKey,orderVisible.checked);
 panelLine.onchange=()=>{
  orderLines['order-panel']={...currentPanelLine(),enabled:panelLine.checked};
  updateStage();
 };
 panelColor.oninput=()=>{
  orderLines['order-panel']={...currentPanelLine(),color:panelColor.value};
  panelColorValue.value=panelColor.value.toUpperCase();
  updateStage();
 };
 panelColor.onchange=panelColor.oninput;
 orderLineEnabled.onchange=()=>{
  orderLines[orderLineKey]={...currentOrderLine(),enabled:orderLineEnabled.checked};
  updateStage();
 };
 orderLineColor.oninput=()=>{
  orderLines[orderLineKey]={...currentOrderLine(),color:orderLineColor.value};
  updateStage();
 };
 for(const input of glassControls)input.addEventListener('input',()=>{
  const key=input.dataset.ulGlass;
  glass[key]=input.valueAsNumber;
  if(key.startsWith('navGlass'))showCarouselPreview();
  applyGlass();
  updateStage();
  select(target.value);
 });
 for(const {key,blur,background,color,radius} of surfaceControls){
  const update=change=>{
   draft.panelSurfaces??={};
   draft.panelSurfaces[key]={...draft.panelSurfaces[key],...change};
   if(preview.dataset.ulPreviewMode!=='cover')showCarouselPreview();
   applyGlass();
  };
  blur.onchange=()=>update({blur:blur.checked});
  background.onchange=()=>update({background:background.value});
  color.oninput=()=>update({color:color.value});
  radius.oninput=()=>update({blurRadius:radius.valueAsNumber});
 }
 const savedColorKey='jiaen-uls-saved-colors-v1';
 const validColor=value=>typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value);
 let savedColors=[];
 try{
  const stored=JSON.parse(localStorage.getItem(savedColorKey)||'[]');
  if(Array.isArray(stored))savedColors=[...new Set(stored.filter(validColor).map(value=>value.toLowerCase()))].slice(0,16);
 }catch{}
 const colorPalettes=[];
 function paintSavedColors(){
  for(const {input,swatches} of colorPalettes){
   swatches.replaceChildren();
   for(const color of savedColors){
    const button=document.createElement('button');
    button.type='button';button.className='ul-saved-color';button.style.backgroundColor=color;
    button.title='套用 '+color;button.setAttribute('aria-label','套用常用色 '+color);
    button.onclick=()=>{input.value=color;input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));};
    swatches.append(button);
   }
  }
 }
 for(const input of studio.querySelectorAll('input[type="color"]')){
  const controls=document.createElement('div');controls.className='ul-color-palette';
  const confirm=document.createElement('button');confirm.type='button';confirm.className='btn secondary';confirm.textContent='確認並加入常用色';
  const swatches=document.createElement('div');swatches.className='ul-saved-colors';swatches.setAttribute('aria-label','常用色');
  const status=document.createElement('small');status.setAttribute('role','status');
  confirm.onclick=()=>{
   const color=input.value.toLowerCase();
   if(!validColor(color))return;
   input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));
   savedColors=[color,...savedColors.filter(value=>value!==color)].slice(0,16);
   try{localStorage.setItem(savedColorKey,JSON.stringify(savedColors));status.textContent='已儲存 '+color+'，下次可直接選用。';}
   catch{status.textContent='顏色已套用；此瀏覽器無法儲存常用色。';}
   paintSavedColors();
  };
  controls.append(confirm,swatches,status);
  input.closest('label')?.after(controls);
  colorPalettes.push({input,swatches});
 }
 paintSavedColors();
 for(const input of studio.querySelectorAll('[data-ul-order-text]'))input.addEventListener('input',()=>{
  const key=input.dataset.ulOrderText;
  orderText[key]=input.value;
  const mode=orderLineKeys.find(id=>orderButtonTextKeys[id]===key);
  if(!mode)return;
  nodes.get(mode).querySelector('strong').textContent=Array.from(input.value.trim()).slice(0,12).join('')||input.placeholder;
  if(preview.dataset.ulPreviewMode!=='cover')showCarouselPreview();
  checkOverlap();
 });
 const clamp=(value)=>Math.max(0,Math.min(100,Math.round(value)));
 function container(node){return node.parentElement;}
 function alignmentFor(node){return container(node).querySelector(':scope > .ul-alignment-grid');}
 function showGuides(overlay,x=null,y=null){
  for(const [axis,line] of [['x',x],['y',y]]){
   const guide=overlay.querySelector('.ul-guide-'+axis);
   guide.hidden=line===null;
   if(line!==null)guide.style.setProperty('--ul-guide-line',line+'%');
  }
 }
 function showAlignment(){
  stage.toggleAttribute('data-ul-grid-visible',gridToggle.checked);
 preview.toggleAttribute('data-ul-grid-visible',gridToggle.checked);
 preview.style.setProperty('--ul-grid-cell',100/alignmentDivisions+'%');
  if(!gridToggle.checked&&activeOverlay)showGuides(activeOverlay);
 }
 try{
  const preference=JSON.parse(localStorage.getItem(alignmentStorage)||'{}');
  if(typeof preference?.grid==='boolean')gridToggle.checked=preference.grid;
  if(typeof preference?.snap==='boolean')snapToggle.checked=preference.snap;
 }catch{}
 for(const toggle of [gridToggle,snapToggle])toggle.addEventListener('change',()=>{
  showAlignment();
  try{localStorage.setItem(alignmentStorage,JSON.stringify({grid:gridToggle.checked,snap:snapToggle.checked}));}catch{}
 });
 showAlignment();
 function relative(node){
  const parent=container(node).getBoundingClientRect(),box=node.getBoundingClientRect();
  return {
   x:parent.width>box.width?clamp(100*(box.left-parent.left)/(parent.width-box.width)):0,
   y:parent.height>box.height?clamp(100*(box.top-parent.top)/(parent.height-box.height)):0,
  };
 }
 function select(key,reveal=false){
  if(reveal){
   const workScroll=studio.closest('.ma-main');
   if(workScroll)workScroll.scrollTop=0;
  }
  target.value=key;
  if(orderLineKeys.includes(key)){
   orderLineKey=key;
   paintOrderLine();
   if(reveal){
    orderLineModule.closest('.ul-layout-group').open=true;
    orderLineModule.open=true;
    const pane=orderLineModule.closest('.ul-inspector');
    const box=orderLineModule.getBoundingClientRect(),bounds=pane.getBoundingClientRect();
    pane.scrollTop+=box.top-bounds.top-8;
   }
  }
  if(!preview.dataset.ulPreviewMode||preview.dataset.ulPreviewMode==='cover')
   markEditor(studio,key,reveal&&!Object.hasOwn(navigationLabels,key)&&!orderLineKeys.includes(key));
  if(Object.hasOwn(navigationLabels,key))chooseNav(key,reveal);
  for(const [id,node] of nodes)node.toggleAttribute('data-ul-selected',id===key);
  const node=nodes.get(key),overlay=alignmentFor(node);
  if(activeOverlay!==overlay){
   activeOverlay?.removeAttribute('data-ul-grid-active');
   activeOverlay=overlay;
   activeOverlay.setAttribute('data-ul-grid-active','');
  }
  const saved=draft.positions[key]||{};
  const point=relative(node);
  for(const [id,input] of Object.entries(controls)){
   input.value=String(saved[id]??(id==='radius'?(panelKeys.includes(key)?defaultPanelRadius:12):point[id]));
   studio.querySelector('[data-ul-value="'+id+'"]').textContent=input.value+(id==='radius'?' px':'%');
  }
  navRadius.value=draft.positions['nav-panel']?.radius??defaultPanelRadius;
  const radiusLabel=navRadius.value+' px';
  navRadius.parentElement.querySelector('output').value=radiusLabel;
  navRadius.setAttribute('aria-valuetext',radiusLabel);
 }
 function layoutNode(key,changes){
  draft.positions[key]={...draft.positions[key],...changes};
  updateStage();
  select(key);
 }
 function loadCopy(){
  copyChanged=false;
  batchFields.clear();
  const id=slideSelect.value,slide=carousel.effective(Number(id)),copy=draft.slides[id]||slide;
  const image=draft.slides[id]?.image;
  customPhoto=image&&!photos.has(image)?image:null;
  photoSelect.value=customPhoto?'upload':image??'';
  photoSelect.options[photoSelect.options.length-1].hidden=!customPhoto;
  uploadStatus.hidden=true;
  titleBlock.querySelector('small').textContent=slide.eyebrow;
  copyFields.title.value=copy.title;
  copyFields.body.value=copy.body;
  copyFields.price.value=copy.price??'';
  for(const field of typeTools.querySelectorAll('[data-ul-type]')){
   for(const control of field.querySelectorAll('[data-ul-type-property]')){
    const prop=control.dataset.ulTypeProperty,value=copy.type?.[field.dataset.ulType]?.[prop];
    control.value=control.type==='range'?typeValues(field.dataset.ulType,prop).indexOf(value)+1:value??'';
   }
  }
  paintCopy();
 }
 function selectedPhoto(){return photoSelect.value==='upload'?customPhoto:photoSelect.value||null;}
 function paintCopy(){
  const image=selectedPhoto()||carousel.effective(Number(slideSelect.value)).image;
  const source=image==='photos/cafe.webp'?'photos/cafe-cover.webp':image;
  stage.querySelector('.ul-photo').src=source;
  stage.querySelector('.ul-photo-backdrop').src=source;
  titleBlock.querySelector('strong').textContent=copyFields.title.value;
  titleBlock.querySelector('span').textContent=copyFields.body.value;
  const price=titleBlock.querySelector('b');
  const type=readType(typeTools);
  showRangeTypeValues(typeTools);
  for(const [key,node] of [['title',titleBlock.querySelector('strong')],['body',titleBlock.querySelector('span')],['price',price]])node.style.cssText=typeStyle(type[key]);
  price.hidden=copyFields.price.value==='';
  price.textContent=price.hidden?'':'NT$'+Number(copyFields.price.value).toLocaleString('en-US');
 }
 function saveCopy(){
  if(!copyFields.title.reportValidity()||!copyFields.price.reportValidity())return false;
  const id=slideSelect.value;
  const title=copyFields.title.value.trim(),body=copyFields.body.value.trim(),price=copyFields.price.value===''?null:copyFields.price.valueAsNumber;
  if(!title){toast('請填寫餐點名稱。');copyFields.title.focus();return false;}
  const image=selectedPhoto();
  const type=readType(typeTools);
  const current={title,body,price,image,type};
  writeCopy(id,current);
  if(batchFields.size){
   for(const otherId of settings.order.map(String)){
    if(otherId===id)continue;
    const saved=draft.slides[otherId],base=carousel.effective(Number(otherId));
    const other={title:base.title,body:base.body,price:base.price??null,...saved,type:structuredClone(saved?.type||{})};
    for(const field of batchFields){
     if(field.dataset.ulCopy){
      const key=field.dataset.ulCopy;
      other[key]=current[key];
     }else{
      const key=field.closest('[data-ul-type]').dataset.ulType,prop=field.dataset.ulTypeProperty;
      const style=other.type[key]??={};
      const value=current.type[key]?.[prop];
      if(value===undefined)delete style[prop];
      else style[prop]=value;
      if(!Object.keys(style).length)delete other.type[key];
     }
    }
    writeCopy(otherId,other);
   }
  }
  for(const option of slideSelect.options){
   option.textContent=draft.slides[option.value]?.title??carousel.effective(Number(option.value)).title;
  }
  batchFields.clear();
  copyChanged=false;
  return true;
 }
 function writeCopy(id,{title,body,price,image,type}){
  const base=carousel.effective(Number(id)),hasType=Object.keys(type).length>0;
  if(title===base.title&&body===base.body&&price===(base.price??null)&&!image&&!hasType)delete draft.slides[id];
  else draft.slides[id]={title,body,price,...(image?{image}:{}),...(hasType?{type}:{})};
 }

 let currentSlide=slideSelect.value;
 function chooseSlide(id){
  if(slideSelect.disabled)return false;
  slideSelect.value=currentSlide;
  if(copyChanged&&!saveCopy())return false;
  slideSelect.value=currentSlide=String(id);
  loadCopy();
  scheduleInlinePlayback();
  return true;
 }
 slideSelect.addEventListener('change',()=>chooseSlide(slideSelect.value));
 function showCarouselPreview(){
  studio.querySelector('[data-ul-preview-select="cover"]')?.click();
 }
 function scheduleInlinePlayback(){
  clearTimeout(carouselTimer);
  if(!carouselPanel?.open||!studio.isConnected||!settings.autoplay||slideIds.length<2||preview.dataset.ulPreviewMode!=='cover')return;
  carouselTimer=setTimeout(()=>{
   if(!studio.isConnected)return;
   const focus=document.activeElement;
   const editing=Object.values(copyFields).includes(focus)||typeTools.contains(focus)||focus===photoSelect||focus===uploadInput;
   const index=slideIds.indexOf(Number(currentSlide));
   if(editing||!chooseSlide(slideIds[(index+1)%slideIds.length]))scheduleInlinePlayback();
  },settings.seconds*1000);
 }
 if(carouselPanel){
  const count=carouselPanel.querySelector('[data-ul-carousel-count]');
  const seconds=carouselPanel.querySelector('[data-ul-carousel-seconds]');
  const autoplay=carouselPanel.querySelector('[data-ul-carousel-autoplay]');
  const order=carouselPanel.querySelector('[data-ul-carousel-order]');
  const slideTitle=id=>draft.slides[id]?.title??carousel.effective(id).title;
  function drawCarouselSettings(){
   count.innerHTML=settings.order.map((_,index)=>'<option value="'+(index+1)+'">'+(index+1)+' 張</option>').join('');
   count.value=String(settings.count);
   seconds.value=String(settings.seconds);
   autoplay.checked=settings.autoplay;
   order.innerHTML=settings.order.map((id,index)=>{
    const title=esc(slideTitle(id));
    const move=(delta,label,disabled)=>'<button class="btn secondary" type="button" data-slide-delta="'+delta+
     '" aria-label="'+label+title+'" '+(disabled?'disabled':'')+'>'+(delta<0?'↑':'↓')+'</button>';
    return '<li data-carousel-order-id="'+id+'">'+sortHandle(slideTitle(id),esc)+'<button class="btn secondary ul-slide-order-title" type="button" data-slide-preview '+
     (index>=settings.count?'disabled':'')+'>'+title+'</button><div>'+move(-1,'上移',index===0)+move(1,'下移',index===settings.order.length-1)+'</div></li>';
   }).join('');
  }
  function syncCarouselPreview(returnToCover=true){
   const selected=currentSlide;
   settings=carousel.getSettings();
   slideIds=settings.order.slice(0,settings.count);
   slideSelect.innerHTML=slideIds.map(id=>'<option value="'+id+'">'+esc(slideTitle(id))+'</option>').join('');
   if(!returnToCover&&slideIds.includes(Number(selected)))slideSelect.value=selected;
   currentSlide=slideSelect.value;
   loadCopy();
   drawCarouselSettings();
   if(returnToCover)showCarouselPreview();
   scheduleInlinePlayback();
   preview.dispatchEvent(new Event('ul-preview-saved'));
  }
  const carouselRevision=()=>JSON.stringify([carousel.getSettings(),carousel.getSettings().order.map(id=>carousel.effective(id))]);
  let revision=carouselRevision();
  preview.addEventListener('ul-editors-refreshed',()=>{
   const updatedOptions=coverOrderOptions(true,true);
   for(const [id,label] of updatedOptions){
    const entry=nodes.get(id)?.querySelector('strong');
    if(entry)entry.textContent=label;
    const option=target.querySelector('option[value="'+id+'"]');
    if(option&&id==='delivery')option.textContent=label;
   }
   const next=carouselRevision();
   if(next!==revision&&(!copyChanged||saveCopy()))syncCarouselPreview(false);
   revision=next;
  });
  function canChangeCarousel(){return !slideSelect.disabled&&(!copyChanged||saveCopy());}
  function savePlayback(){
   if(canChangeCarousel()&&carousel.updatePlayback({count:Number(count.value),seconds:seconds.valueAsNumber,autoplay:autoplay.checked})){
    syncCarouselPreview();
   }else drawCarouselSettings();
  }
  for(const field of [count,seconds,autoplay])field.addEventListener('change',savePlayback);
  function moveCarousel(from,to,focusHandle=false){
   if(!canChangeCarousel())return;
   const id=settings.order[from],delta=Math.sign(to-from);
   if(!carousel.reorderSlide(from,to))return;
   syncCarouselPreview();
   const updated=order.querySelector('[data-carousel-order-id="'+id+'"]');
   const focus=focusHandle?updated.querySelector('[data-ul-sort-handle]'):
    updated.querySelector('[data-slide-delta="'+delta+'"]:not(:disabled)')||updated.querySelector('[data-ul-sort-handle]');
   focus?.focus({preventScroll:true});
  }
  bindSortPointer(order,moveCarousel);
  order.addEventListener('click',event=>{
   const button=event.target.closest('[data-slide-preview], [data-slide-delta]'),row=button?.closest('li');
   if(!row)return;
   const id=Number(row.dataset.carouselOrderId);
   if(button.hasAttribute('data-slide-preview')){
    showCarouselPreview();
    chooseSlide(id);
    return;
   }
   const from=settings.order.indexOf(id);
   moveCarousel(from,from+Number(button.dataset.slideDelta));
  });
  carouselPanel.addEventListener('toggle',()=>{
   if(carouselPanel.open){drawCarouselSettings();showCarouselPreview();}
   scheduleInlinePlayback();
  });
  drawCarouselSettings();
 }
 const editCopy=()=>{copyChanged=true;paintCopy();};
 photoSelect.addEventListener('change',editCopy);
 uploadInput.addEventListener('change',async()=>{
  const file=uploadInput.files[0];
  uploadInput.value='';
  if(!file)return;
  uploadStatus.hidden=false;
  uploadStatus.textContent='正在處理照片…';
  saveButton.disabled=uploadInput.disabled=slideSelect.disabled=true;
  try{
   customPhoto=await window.readCarouselImage(file);
   if(!studio.isConnected)return;
   photoSelect.options[photoSelect.options.length-1].hidden=false;
   photoSelect.value='upload';
   editCopy();
   uploadStatus.textContent='照片已更新到預覽。';
  }catch(error){uploadStatus.textContent=error.message;}
  finally{saveButton.disabled=uploadInput.disabled=slideSelect.disabled=false;}
 });
 function editScopedCopy(field,scope){
  if(copyScopes[scope].value==='all')batchFields.add(field);
  else batchFields.delete(field);
  editCopy();
 }
 for(const field of Object.values(copyFields))field.addEventListener('input',()=>editScopedCopy(field,'text'));
 typeTools.addEventListener('input',event=>{
  if(event.target.hasAttribute('data-ul-type-property'))editScopedCopy(event.target,'style');
 });
 for(const scope of Object.values(copyScopes)){
  let previous=scope.value;
  scope.addEventListener('change',()=>{
   if(copyChanged&&!saveCopy())scope.value=previous;
   else previous=scope.value;
  });
 }
 if(productType){
  productType.addEventListener('input',()=>showRangeTypeValues(productType));
  showRangeTypeValues(productType);
 }
 function emitDetail(){
  preview.dispatchEvent(new CustomEvent('ul-detail-style',{detail:{glass:detailState(),style:detailDraft,selected:detailTarget?.value}}));
 }
 function selectDetail(key,reveal=true){
  if(!detailTarget||!Object.hasOwn(detailLayers,key))return;
  detailTarget.value=key;
  detailInspector.dataset.ulEditorFor=detailContent.dataset.ulEditorFor='detail-'+key;
  markEditor(studio,'detail-'+key,reveal);
  panelControls.hidden=key!=='panel';
  for(const button of purchaseShortcuts)button.setAttribute('aria-pressed',String(button.dataset.ulDetailShortcut===key));
  const [label]=detailLayers[key],style=detailDraft.layers[key]||{};
  detailFields.innerHTML=detailNumberKeys(key).filter(prop=>key!=='photo'||!['scale','width'].includes(prop)).map(prop=>{
   const [title,min,max,unit]=detailNumberSpec(key,prop);
   const value=style[prop]??detailDefault(prop);
   const settings=' min="'+min+'" max="'+max+'" value="'+value+'"';
   const slider='<label>'+title+' <output>'+detailOutput(prop,value,unit)+'</output><input type="range" data-detail-value="'+prop+
    '" aria-label="'+label+title+'"'+settings+'></label>';
   if(!purchaseSizeKeys.includes(key)||!['width','height'].includes(prop))return slider;
   const placeholder=key==='quantity'||key==='note'?(prop==='width'?'112':'44'):'預設';
   return '<div class="ul-detail-dimension">'+slider+'<input type="number" inputmode="numeric" aria-label="'+label+title+'數值" data-detail-value="'+prop+
    '" min="'+min+'" max="'+max+'" value="'+(value||'')+'" placeholder="'+placeholder+'"></div>';
  }).join('')+(key==='photo'?'':['color','background',...(key==='submit'?['borderColor']:[])].map(prop=>{
   const title=prop==='borderColor'?'框線顏色':prop==='color'?'文字顏色':key==='panel'?'面板底色':'背景／按鍵顏色';
   const accessibleTitle=key==='panel'&&prop==='background'?label+'底色':label+title;
   const color=style[prop]||(prop==='borderColor'?'#ad7048':prop==='color'?'#fffdf6':key==='panel'?'#172822':'#16392f');
   return '<label>'+title+'<input type="color" data-detail-value="'+prop+'" aria-label="'+accessibleTitle+'" value="'+color+'"></label>';
  }).join(''))+(key==='panel'?'<button type="button" class="btn secondary" data-ul-detail-panel-color-reset>還原面板底色</button>':'');
  if(!detailLabels[key])detailLabel.replaceChildren();
  else detailLabel.innerHTML='<label>按鍵文字<input maxlength="32" data-detail-label-input value="'+esc(detailDraft.labels[key]||'')+
    '" placeholder="'+detailLabels[key]+'"></label>';
  emitDetail();
 }
 function paintDetailSize(input,value){
  input.value=value;
  const legacyWidth=input===photoWidthInput&&detailDraft.layers.photo?.width;
  const text=legacyWidth?legacyWidth+' px':value+'%';
  input.parentElement.querySelector('output').value=text;
  input.setAttribute('aria-valuetext',text);
 }
 if(detailTarget){
  for(const input of detailSizeInputs){
   const key=input.dataset.ulDetailSize;
   const photoScale=input===photoScaleInput;
   const value=photoScale?detailDraft.layers.photo?.scale??detailDefault('scale'):detailDraft[key]??detailCardDimensions[key].defaultValue;
   paintDetailSize(input,value);
   input.oninput=()=>{
    const value=input.valueAsNumber;
    if(photoScale)(detailDraft.layers.photo||={}).scale=value;
    else detailDraft[key]=value;
    if(input===photoWidthInput&&detailDraft.layers.photo)delete detailDraft.layers.photo.width;
    paintDetailSize(input,value);
    emitDetail();
   };
  }
  studio.querySelector('[data-ul-open-detail]').onclick=()=>{
   studio.querySelector('[data-ul-preview-select="product"]').click();
   selectDetail('panel');
  };
  studio.querySelector('[data-ul-detail-panel-open]').onclick=()=>{
   studio.querySelector('[data-ul-open-detail]').click();
   showPane('layout');
   const color=detailFields.querySelector('[data-detail-value="background"]');
   color.focus({preventScroll:true});
   color.scrollIntoView({block:'nearest',inline:'nearest'});
  };
  for(const button of purchaseShortcuts)button.onclick=()=>selectDetail(button.dataset.ulDetailShortcut);
  detailTarget.onchange=()=>selectDetail(detailTarget.value);
  detailFields.oninput=event=>{
   const field=event.target,prop=field.dataset.detailValue;
   if(!prop)return;
   const key=detailTarget.value,style=detailDraft.layers[key]||={};
   if(field.type==='range'||field.type==='number'){
    const value=field.valueAsNumber;
    const [,min,max,unit]=detailNumberSpec(key,prop);
    if(!between(value,min,max)||!Number.isInteger(value))return;
    const slider=detailFields.querySelector('input[type="range"][data-detail-value="'+prop+'"]');
    const number=detailFields.querySelector('input[type="number"][data-detail-value="'+prop+'"]');
    if(field!==slider)slider.value=value;
    if(number&&field!==number)number.value=value||'';
    slider.parentElement.querySelector('output').value=detailOutput(prop,value,unit);
    style[prop]=value;
   }else style[prop]=field.value;
   emitDetail();
  };
  detailFields.onclick=event=>{
   if(!event.target.matches('[data-ul-detail-panel-color-reset]'))return;
   if(detailDraft.layers.panel)delete detailDraft.layers.panel.background;
   selectDetail('panel',false);
   detailFields.querySelector('[data-detail-value="background"]').focus({preventScroll:true});
  };
  detailFields.addEventListener('change',event=>{
   const input=event.target;
   if(input.type!=='number')return;
   const prop=input.dataset.detailValue;
   const slider=detailFields.querySelector('input[type="range"][data-detail-value="'+prop+'"]');
   input.value=slider.valueAsNumber||'';
  });
  detailLabel.oninput=event=>{detailDraft.labels[detailTarget.value]=event.target.value;emitDetail();};
  preview.addEventListener('ul-detail-chosen',event=>selectDetail(event.detail));
  preview.addEventListener('ul-detail-move-begin',event=>{
   const key=event.detail?.key;
   if(!Object.hasOwn(detailLayers,key))return;
   const previous=detailDraft.layers[key]?structuredClone(detailDraft.layers[key]):null;
   studio.ulsUndo?.push(()=>{if(previous)detailDraft.layers[key]=previous;else delete detailDraft.layers[key];selectDetail(key,false);});
  });
  preview.addEventListener('ul-detail-moved',event=>{
   const {key,x,y}=event.detail||{};
   if(!Object.hasOwn(detailLayers,key)||!Number.isInteger(x)||!Number.isInteger(y))return;
   detailDraft.layers[key]={...detailDraft.layers[key],x:Math.max(-200,Math.min(200,x)),y:Math.max(-250,Math.min(250,y))};
   selectDetail(key,false);
  });
  studio.querySelector('[data-ul-detail-reset]').onclick=()=>{
   const key=detailTarget.value;
   delete detailDraft.layers[key];
   delete detailDraft.labels[key];
   if(key==='photo'){
    detailDraft.photoWidth=detailCardDimensions.photoWidth.defaultValue;
    paintDetailSize(photoWidthInput,detailDraft.photoWidth);
    paintDetailSize(photoScaleInput,detailDefault('scale'));
   }
   if(key==='panel')for(const input of detailControls)input.value=productFields.find(([id])=>id===input.dataset.ulDetailSetting)[2];
   paintDetail();
   selectDetail(key);
  };
 }
 function paintDetail(){
  const values=detailState();
  for(const [key,value] of Object.entries(values)){
   const text=value+(key.endsWith('Height')?' px':'%');
   studio.querySelector('[data-ul-value="'+key+'"]').value=text;
   studio.querySelector('[data-ul-detail-setting="'+key+'"]').setAttribute('aria-valuetext',text);
  }
 }
 for(const input of detailControls){
  input.value=coverGlassValue(input.dataset.ulDetailSetting);
  input.addEventListener('input',()=>{
   paintDetail();
   preview.dispatchEvent(new Event('ul-detail-change'));
   emitDetail();
  });
 }
 paintDetail();
 target.addEventListener('change',()=>select(target.value,true));
 const activePositionInputs=new WeakSet();
 const recordPositionInput=(key,input)=>{
  if(activePositionInputs.has(input))return;
  const previous=draft.positions[key]?structuredClone(draft.positions[key]):null;
  studio.ulsUndo?.push(()=>{if(previous)draft.positions[key]=previous;else delete draft.positions[key];updateStage();select(key);});
  if(input.matches(':active'))activePositionInputs.add(input);
 };
 for(const input of [navRadius,...Object.values(controls)]){
  for(const type of ['pointerup','pointercancel','change'])input.addEventListener(type,()=>activePositionInputs.delete(input));
 }
 navRadius.addEventListener('input',()=>{recordPositionInput('nav-panel',navRadius);layoutNode('nav-panel',{radius:navRadius.valueAsNumber});});
 for(const [id,input] of Object.entries(controls))input.addEventListener('input',()=>{
  const key=target.value,point=relative(nodes.get(key));
  recordPositionInput(key,input);
  layoutNode(key,id==='radius'?{radius:input.valueAsNumber}:{...point,[id]:input.valueAsNumber});
 });
 studio.querySelector('[data-ul-reset]').addEventListener('click',()=>{
  const key=target.value,previous=draft.positions[key]?structuredClone(draft.positions[key]):null;
  studio.ulsUndo?.push(()=>{if(previous)draft.positions[key]=previous;else delete draft.positions[key];updateStage();select(key);});
  delete draft.positions[target.value];
  updateStage();
  select(target.value);
 });
 studio.querySelector('[data-ul-reset-all]').addEventListener('click',()=>{
  draft.positions={};
  navStyles={};
  orderLines={};
  orderVisibility={};
  delete draft.orderPanelShadow;
  delete draft.panelSurfaces;
  delete draft.copyPanel;
  paintCopyPanelFields();
  delete draft.copyFrame;
  paintCopyFrameFields();
  delete draft.navLabels;
  for(const input of navTextInputs)input.value='';
  paintNavText();
  paintOrderLine();
  paintOrderShadow();
  Object.assign(glass,defaults);
  applyGlass();
  updateStage();
  select(target.value);
 });
 let suppressNavClick=false;
 stage.addEventListener('pointerdown',event=>{
  suppressNavClick=false;
  const control=event.target.closest('[data-ul-handle], [data-ul-layer]');
  const key=control?.dataset.ulHandle||control?.dataset.ulLayer;
  if(!key||event.button!==0)return;
  const node=nodes.get(key),box=node.getBoundingClientRect();
  select(key);
  drag={key,node,id:event.pointerId,x:event.clientX-box.left,y:event.clientY-box.top,
   previous:draft.positions[key]?structuredClone(draft.positions[key]):null,
   startX:event.clientX,startY:event.clientY,moved:false};
  control.setPointerCapture(event.pointerId);
 });
 stage.addEventListener('pointermove',event=>{
  if(drag?.id!==event.pointerId)return;
  if(!drag.moved&&Math.hypot(event.clientX-drag.startX,event.clientY-drag.startY)<4)return;
  if(!drag.moved){
   const {key,previous}=drag;
   studio.ulsUndo?.push(()=>{if(previous)draft.positions[key]=previous;else delete draft.positions[key];updateStage();select(key);});
  }
  drag.moved=true;
  suppressNavClick=true;
  const {node,key}=drag,overlay=alignmentFor(node),parent=overlay.getBoundingClientRect(),box=node.getBoundingClientRect();
  const snapping=snapToggle.checked&&!event.altKey;
  const x=dragAxis(event.clientX-parent.left-drag.x,box.width,parent.width,snapping);
  const y=dragAxis(event.clientY-parent.top-drag.y,box.height,parent.height,snapping);
  layoutNode(key,{x:x.position,y:y.position});
  showGuides(overlay,x.line,y.line);
 });
 for(const type of ['pointerup','pointercancel','lostpointercapture'])stage.addEventListener(type,()=>{
  if(drag)showGuides(alignmentFor(drag.node));
  drag=null;
 });
 stage.addEventListener('click',event=>{
  if(suppressNavClick&&event.detail>0&&event.target.closest('[data-ul-nav-preview]')){
   event.stopPropagation();
   return;
  }
  const control=event.target.closest('[data-ul-handle], [data-ul-layer]');
  const key=control?.dataset.ulHandle||control?.dataset.ulLayer;
  if(key)select(key,true);
  else if(!key){
   for(const node of nodes.values())node.removeAttribute('data-ul-selected');
   markEditor(studio,'cover-photo',true);
  }
 });
 stage.addEventListener('keydown',event=>{
  const moves={ArrowLeft:[-2,0],ArrowRight:[2,0],ArrowUp:[0,-2],ArrowDown:[0,2]};
  const move=moves[event.key], key=event.target.dataset.ulHandle||event.target.dataset.ulLayer;
  if(!move||!key)return;
  event.preventDefault();
  const previous=draft.positions[key]?structuredClone(draft.positions[key]):null;
  studio.ulsUndo?.push(()=>{if(previous)draft.positions[key]=previous;else delete draft.positions[key];updateStage();select(key);});
  const point=relative(nodes.get(key));
  layoutNode(key,{x:clamp(point.x+move[0]),y:clamp(point.y+move[1])});
 });
 const draftState=()=>JSON.stringify([draft,glass,navStyles,orderLines,orderVisibility,orderText]);
 const productState=()=>productType?JSON.stringify(readType(productType)):'';
 let savedState=draftState();
 let savedProductState=productState();
 const detailSnapshot=()=>JSON.stringify([detailState(),detailDraft]);
 let savedDetailState=detailSnapshot();

 saveButton.addEventListener('click',()=>{
  if(detailControls.length&&preview.dataset.ulPreviewMode==='product'){
   if(saveProductGlass(detailState(),cleanDetail(detailDraft))){
    savedDetailState=detailSnapshot();
    preview.dispatchEvent(new Event('ul-preview-saved'));
    toast('點餐詳情已儲存');
   }
   return;
  }
  if(productType&&preview.dataset.ulPreviewMode==='meal'){
   if(saveProductType(readType(productType))){
    savedProductState=productState();
    preview.dispatchEvent(new Event('ul-preview-saved'));
    toast('餐點版面已儲存');
   }
   return;
  }
  if(!saveCopy())return;
  if(checkOverlap()){warning.scrollIntoView({block:'nearest'});return;}
  if(save(validate({...draft,navButtons:navStyles,orderButtonLines:orderLines,orderButtonVisibility:orderVisibility,dineinVisible:isOrderVisible('dinein')}),glass,orderText)){
   savedState=draftState();
   preview.dispatchEvent(new Event('ul-preview-saved'));
   if(!mount)closeSheet();
   toast('首頁版面已儲存');
  }
 });
 loadCopy();
 paintNavText();
 applyGlass();
 paintOrderLine();
 paintOrderShadow();
 updateStage();
 if(grid.scrollWidth>grid.clientWidth)showPane('preview');
 setDevice(defaultDevice());
 select('order-panel');
}
window.CoffeeCoverLayout={validate,apply,edit,cleanType,typeStyle,typeControls,readType,productTypeControls,productTypeLabels,markEditor,cleanDetail,applyDetail,applyNavButtons,applyNavLabels,applyOrderAppearance,applyPanelSurface,applyCopyPanel,applyCopyFrame,checkoutBarStyles,checkoutBarRanges,checkoutBarColors,checkoutBarSettings,checkoutBarPalette,checkoutBarContent,applyCheckoutBar,menuObjectPositions,menuObjectKey,menuObjectTargets,applyMenuObjectPositions,addToastSettings,backButtonSettings,applyBackButtonSettings,freeObjectPositions,freeObjectSelector,applyFreeObjectPositions,liveOrderButtonFields,liveOrderButtonSettings,liveModuleLabels,liveModulePositions,liveModuleSizeLimits,liveModuleSizes,activityPhotoSettings,activityPhotoFields,activityElementSpecs,activityElementSettings,activityDisplayMode,storeActivitySettings,mapMarkerFields,mapMarkerSettings,shopCardFields,shopCardSettings,shopCardGeometry,shopBannerStores,shopBannerFields,rewardStampNames,rewardStamp,rewardStampDimensions,rewardStampColors,rewardStampStyle,rewardCardAppearance,navigationHeight,sortHandle,bindSortPointer};
})();

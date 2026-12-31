(function(global){
'use strict';
const categories=[
 ['packaging','飲品包材','紙杯、冷飲杯、杯蓋、杯套、吸管、封口膜'],
 ['foodPackaging','食品包材','餐盒、紙碗、蛋糕盒、食品提袋、防油紙'],
 ['cutlery','拋棄餐具','叉匙、餐具組、紙巾、濕巾'],
 ['ingredients','食品原料','麵粉、奶製品、糖、調味料、醬料'],
 ['coffee','咖啡特調','咖啡豆、茶葉、糖漿、風味粉'],
 ['mixers','調飲用品','氣泡水、果汁基底、果泥、飲品配料'],
 ['cleaning','清潔衛生','清潔劑、手套、抹布、垃圾袋'],
 ['tableware','內用杯具','玻璃杯、馬克杯、咖啡杯碟'],
 ['dining','餐具端盤','盤、碗、刀叉、端盤'],
 ['bar','吧台器具','奶缸、雪克杯、濾器、量杯'],
 ['baking','烘焙耗材','烘焙紙、擠花袋、紙托、模具'],
 ['refrigerated','冷藏冷凍','乳酪、冷凍水果、冷凍麵包'],
 ['equipment','機器設備','咖啡設備、廚房機器、替換件'],
];
const catalog=[
 {id:'cup',category:'packaging',name:'12oz 外帶熱飲紙杯',spec:'50 入／條',unit:'條',price:120,stock:2,safety:3,target:10},
 {id:'lid',category:'packaging',name:'90mm 平口杯蓋',spec:'100 入／袋',unit:'袋',price:140,stock:1,safety:2,target:5},
 {id:'box',category:'foodPackaging',name:'牛皮紙餐盒',spec:'900 ml · 50 入／包',unit:'包',price:420,stock:6,safety:3,target:8},
 {id:'creamer',category:'ingredients',name:'奶精球',spec:'50 入／盒',unit:'盒',price:110,stock:1,safety:2,target:4},
 {id:'beans',category:'coffee',name:'義式配方咖啡豆',spec:'500 g／包',unit:'包',price:450,stock:4,safety:2,target:6},
 {id:'tonic',category:'mixers',name:'通寧水',spec:'200 ml · 24 瓶／箱',unit:'箱',price:760,stock:3,safety:1,target:4},
 {id:'gloves',category:'cleaning',name:'丁腈手套',spec:'M 號 · 100 入／盒',unit:'盒',price:240,stock:5,safety:2,target:7},
 {id:'plate',category:'dining',name:'陶瓷甜點盤',spec:'16 cm／個',unit:'個',price:150,stock:12,safety:6,target:16},
 {id:'pitcher',category:'bar',name:'不鏽鋼拉花奶缸',spec:'600 ml／個',unit:'個',price:580,stock:3,safety:1,target:4},
 {id:'paper',category:'baking',name:'烘焙紙',spec:'30 cm × 10 m／卷',unit:'卷',price:130,stock:4,safety:2,target:6},
];
const samplePhotos={
 '紙杯':[1,0],'冷飲杯':[1,1],'杯蓋':[1,2],'杯套':[1,3],'吸管':[1,4],'封口膜':[1,5],
 '餐盒':[1,6],'紙碗':[1,7],'蛋糕盒':[1,8],'食品提袋':[1,9],'防油紙':[1,10],
 '叉匙':[1,11],'餐具組':[1,12],'紙巾':[1,13],'濕巾':[1,14],
 '麵粉':[2,0],'奶製品':[2,1],'糖':[2,2],'調味料':[2,3],'醬料':[2,4],
 '咖啡豆':[2,5],'茶葉':[2,6],'糖漿':[2,7],'風味粉':[2,8],
 '氣泡水':[2,9],'果汁基底':[2,10],'果泥':[2,11],'飲品配料':[2,12],
 '清潔劑':[2,13],'手套':[4,11],'抹布':[2,15],'垃圾袋':[3,0],
 '玻璃杯':[3,1],'馬克杯':[3,2],'咖啡杯碟':[3,3],
 '盤':[3,4],'碗':[3,5],'刀叉':[3,6],'端盤':[3,7],
 '奶缸':[3,8],'雪克杯':[3,9],'濾器':[3,10],'量杯':[3,11],
 '烘焙紙':[3,12],'擠花袋':[3,13],'紙托':[3,14],'模具':[3,15],
 '乳酪':[4,0],'冷凍水果':[4,1],'冷凍麵包':[4,2],
 '咖啡設備':[4,3],'廚房機器':[4,4],'替換件':[4,5],
};
const productSubcategories={
 cup:'紙杯',lid:'杯蓋',box:'餐盒',creamer:'奶製品',beans:'咖啡豆',
 tonic:'氣泡水',gloves:'手套',plate:'盤',pitcher:'奶缸',paper:'烘焙紙',
};
const priceReferences=global.CoffeeProcurementPriceReferences||{};
for(const [category,,list] of categories){
 for(const subcategory of list.split('、')){
  if(catalog.some(item=>item.category===category&&productSubcategories[item.id]===subcategory))continue;
  const name=subcategory;
  const id=category+'-'+subcategory;
  const reference=priceReferences[id];
  catalog.push({id,category,name,spec:reference?.spec||'規格待店家確認',unit:reference?.unit||'件',price:reference?.price??null,priceSamples:reference?.samples||null,stock:null,safety:null,target:null});
  productSubcategories[id]=subcategory;
 }
}
const photoFor=item=>samplePhotos[productSubcategories[item.id]];
const currency=new Intl.NumberFormat('zh-TW',{style:'currency',currency:'TWD',maximumFractionDigits:0});
const money=value=>currency.format(value);
const categoryName=id=>categories.find(([key])=>key===id)?.[1]||'';
const image=(id)=>'<div class="mp-photo mp-photo-'+id+'" aria-hidden="true"></div>';
const categoryIconPaths={
 packaging:'<path d="M5 7h14l-1.5 13h-11L5 7Z"/><path d="M4 7h16M8 4h8M9 11v5m6-5v5"/>',
 foodPackaging:'<path d="M3 9h18l-2 11H5L3 9Zm0 0 3-5h12l3 5M9 4l-2 5m8-5 2 5"/>',
 cutlery:'<path d="M4 3v7c0 2 4 2 4 0V3M6 3v18M15 3c-3 3-3 9 0 10h3V3h-3Zm3 10v8"/>',
 ingredients:'<path d="M12 21V7m0 3c-3 0-5-2-5-5 3 0 5 2 5 5Zm0 4c3 0 5-2 5-5-3 0-5 2-5 5Zm0 4c-3 0-5-2-5-5 3 0 5 2 5 5Z"/><path d="M5 21h14"/>',
 coffee:'<path d="M18 4c-8-2-14 3-14 10 0 5 5 8 10 6 8-3 9-12 4-16Z"/><path d="M16 6c1 4-6 7-5 12"/>',
 mixers:'<path d="M5 4h14l-7 8-7-8Zm7 8v8m-5 0h10M8 7h8"/><circle cx="18" cy="3" r="1"/>',
 cleaning:'<path d="M8 8h8l1 12H7L8 8Zm2 0V5h5v3M9 5l3-2h5m-2 11h-4"/><path d="M18 4h3m-2 3h2"/>',
 tableware:'<path d="M4 6h13v9a6 6 0 0 1-6 6H10a6 6 0 0 1-6-6V6Zm13 2h2a3 3 0 0 1 0 6h-2M3 21h17"/>',
 dining:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><path d="M2 3v5M4 3v5m-2 0h2m16-5v6"/>',
 bar:'<path d="M7 4h10l-1 15H8L7 4Zm-1 0h12M9 9h6M8 19h8M18 7l3-3"/>',
 baking:'<path d="M6 4c0 5 3 9 6 9s6-4 6-9M9 4c0 5 1 9 3 9s3-4 3-9M12 13v8m-3 0h6"/>',
 refrigerated:'<path d="M12 2v20M4 6l16 12M20 6 4 18M9 5l3-3 3 3M9 19l3 3 3-3M4 10l-1-4 4-1m13 9 1 4-4 1"/>',
 equipment:'<circle cx="12" cy="12" r="3"/><path d="M10 2h4l.5 2.5 2 1 2.3-1 2 3.4-1.8 1.7v2.4l1.8 1.7-2 3.4-2.3-1-2 1L14 20h-4l-.5-2.5-2-1-2.3 1-2-3.4L5 12V9.6L3.2 7.9l2-3.4 2.3 1 2-1L10 2Z"/>',
};
const categoryIcon=id=>'<span class="mp-category-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">'+categoryIconPaths[id]+'</svg></span>';
const productImage=item=>{
 const [sheet,index]=photoFor(item)||[4,15];
 return '<div class="mp-product-photo" role="img" aria-label="'+item.name+'商品攝影風格示意圖" style="--mp-sheet:url(./assets/procurement-products-'+sheet+'.webp);--mp-photo-x:'+(index%4*100/3)+'%;--mp-photo-y:'+(Math.floor(index/4)*100/3)+'%"></div>';
};
const button=(label,action,id='',primary=false)=>'<button type="button" class="mp-button'+(primary?' mp-primary':'')+
 '" data-mp="'+action+'" data-id="'+id+'">'+label+'</button>';
const storageKey='jiaen-coffee.procurement-demo.v1';
function readDraft(){
 try{return JSON.parse(localStorage.getItem(storageKey))||{};}catch{return {};}
}
const readQuantity=(value,fallback)=>Number.isInteger(value)&&value>=0&&value<=999?value:fallback;
function inventorySummary(){
 const draft=readDraft(),managed=catalog.filter(item=>item.stock!==null);
 const lowItems=managed.filter(item=>{
  const stock=readQuantity(draft.stock?.[item.id],item.stock);
  const safety=readQuantity(draft.safety?.[item.id],item.safety);
  return stock<=safety;
 });
 return {managed:managed.length,low:lowItems.length,lowItems:lowItems.map(item=>item.name)};
}
function wasteInventoryItems(){
 const draft=readDraft();
 const kinds={ingredients:['ingredient','食材原料'],coffee:['ingredient','飲品原料'],mixers:['ingredient','飲品原料'],refrigerated:['ingredient','冷藏冷凍'],packaging:['supply','包材'],foodPackaging:['supply','包材'],cleaning:['supply','清潔用品'],tableware:['supply','餐具杯具'],dining:['supply','餐具杯具'],bar:['supply','吧台與設備']};
 return catalog.filter(item=>item.stock!==null&&Number.isSafeInteger(item.price)&&item.price>=0).map(item=>{
  const [kind,category]=kinds[item.category]||['supply','其他用品'];
  const lastReceivedAt=(Array.isArray(draft.orders)?draft.orders:[]).flatMap(order=>Array.isArray(order.lines)?order.lines:[]).filter(line=>line.id===item.id&&line.received>0&&line.lastReceivedAt).map(line=>line.lastReceivedAt).sort().at(-1)||'';
  return {id:item.id,name:item.name,unit:item.unit,price:item.price,kind,category,stock:readQuantity(draft.stock?.[item.id],item.stock),lastReceivedAt};
 });
}
function create({esc,icons,storeName,navigate,toast}){
 let draft=readDraft(),category='',subcategory='',query='',lowOnly=false,detail=null,columns=4,budgetLimit=3000,budgetMode='budget',taxonomyCategory='',historyDays=30,issueCategory='',issueSubcategory='',issueItem='';
 const count=item=>readQuantity(draft.stock?.[item.id],item.stock);
 const minCount=item=>readQuantity(draft.min?.[item.id],Math.max(0,(item.safety??0)-1));
 const safety=item=>readQuantity(draft.safety?.[item.id],item.safety);
 const targetCount=item=>readQuantity(draft.target?.[item.id],item.target);
 const low=item=>Number.isInteger(count(item))&&Number.isInteger(safety(item))&&count(item)<=safety(item);
 const orders=()=>Array.isArray(draft.orders)?draft.orders:[];
 const inbound=item=>orders().filter(order=>!['CANCELLED','RECEIVED'].includes(order.status)).flatMap(order=>order.lines).filter(line=>line.id===item.id).reduce((sum,line)=>sum+Math.max(0,line.quantity-(line.received||0)-(line.rejected||0)),0);
 const suggested=item=>Number.isInteger(count(item))?Math.max(0,targetCount(item)-count(item)):0;
 const cartQty=item=>readQuantity(draft.cart?.[item.id],0);
 const cartTotal=()=>catalog.reduce((sum,item)=>sum+(item.price||0)*cartQty(item),0);
 const replenishment=()=>lowItems().map(item=>({item,quantity:Math.max(0,suggested(item)-cartQty(item))})).filter(line=>line.quantity>0);
 const issuable=()=>catalog.filter(item=>item.stock!==null&&!['tableware','dining','bar','equipment'].includes(item.category));
 const issueDate=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const favorite=item=>draft.favorites?.[item.id]===true;
 const displayPrice=item=>item.price===null?'待報價':(item.priceSamples?(item.priceSamples.length>1?'網路參考均價 ':'網路參考價 '):'')+money(item.price)+'／'+item.unit;
 const priceSources=item=>item.priceSamples?'<details class="mp-price-sources"><summary>價格來源 · '+item.priceSamples.length+' 筆</summary><ol>'+
  item.priceSamples.map(sample=>'<li><a href="'+esc(sample.url)+'" target="_blank" rel="noopener noreferrer">'+esc(sample.seller)+' · '+esc(sample.name)+'</a><span>標價 '+money(sample.listedPrice)+(sample.multiplier!==1?'，換算後 '+money(sample.normalizedPrice):'')+'</span></li>').join('')+'</ol></details>':'';
 const lowItems=()=>catalog.filter(low);
 const searchForm=()=>'<form class="mp-search" data-mp-form="search"><label class="mp-search-field">'+icons('search',20)+
  '<input type="search" name="query" aria-label="搜尋耗材、品名或規格" placeholder="搜尋耗材、品名或規格" maxlength="80" value="'+esc(query)+'"></label><button class="mp-button" type="submit">搜尋</button></form>';
 const intro=(title)=>'<header class="mp-heading"><h1>'+title+'</h1><small>品項、庫存與價格皆為示意</small></header>';
 function home(){
  return '<div class="mp-content"><div class="mp-shortcuts">'+
   button(icons('procurementStock',25)+'<span>待補貨<strong>'+lowItems().length+' 項</strong></span>','low')+
   button(icons('procurementCart',25)+'<span>購物車<strong>'+catalog.filter(item=>cartQty(item)>0).length+' 項</strong></span>','cart')+
   button(icons('procurementStock',25)+'<span>耗材領用<strong>查看庫存</strong></span>','issue')+
   '</div>'+searchForm()+'<div class="mp-categories">'+categories.map(([id,label])=>'<button type="button" data-mp="category" data-id="'+id+'">'+
    image(id)+'<span>'+label+icons('chevron',16)+'</span></button>').join('')+'</div><p class="mp-note">示意資料</p></div>';
 }
 function products(){
  const search=query.toLowerCase();
  const selected=categories.find(([id])=>id===category);
  const subcategories=selected?.[2].split('、')||[];
  const matches=catalog.filter(item=>(subcategory==='favorites'?favorite(item):(!category||item.category===category))&&
   (!subcategory||subcategory==='favorites'||productSubcategories[item.id]===subcategory)&&
   [item.name,item.spec,categoryName(item.category)].some(value=>value.toLowerCase().includes(search)));
  const qty=catalog.reduce((total,item)=>total+cartQty(item),0);
  const total=cartTotal();
  return '<div class="mp-shop"><nav class="mp-shop-rail" aria-label="採購大分類">'+
   categories.map(([id,label])=>'<button type="button" data-mp="category" data-id="'+id+'" aria-current="'+(category===id?'true':'false')+'">'+
    categoryIcon(id)+'<span>'+label+'</span></button>').join('')+'</nav><div class="mp-shop-main">'+
   '<div class="mp-subcategories" role="group" aria-label="採購小分類">'+
    [['','全部'],['favorites','♥ 常採購'],...subcategories.map(label=>[label,label])].map(([id,label])=>'<button type="button" data-mp="subcategory" data-id="'+id+
     '" aria-pressed="'+(subcategory===id)+'">'+label+'</button>').join('')+'</div>'+
   '<div class="mp-shop-tools">'+searchForm()+'<div role="group" aria-label="商品圖片版面">'+
    '<button type="button" data-mp="columns" data-count="1" aria-pressed="'+(columns===1)+'">單張</button>'+
    '<button type="button" data-mp="columns" data-count="4" aria-pressed="'+(columns===4)+'">四張</button></div></div>'+
   '<div class="mp-products mp-columns-'+columns+'">'+matches.map(item=>'<article class="mp-card"><div class="mp-card-image">'+productImage(item)+
    '<button type="button" class="mp-favorite" data-mp="favorite" data-id="'+item.id+'" aria-pressed="'+favorite(item)+'" aria-label="'+(favorite(item)?'取消常採購':'加入常採購')+'：'+item.name+'">'+(favorite(item)?'♥':'♡')+'</button></div>'+
    '<div><h2>'+item.name+'</h2><p>'+item.spec+'</p><div class="mp-card-bottom"><strong>'+displayPrice(item)+'</strong>'+
     button('＋','quick-add',item.id,true)+'</div>'+priceSources(item)+(item.stock!==null?'<p class="mp-card-stock'+(low(item)?' is-low':'')+'">現有庫存：<strong>'+count(item)+esc(item.unit)+'</strong></p>':'')+'</div></article>').join('')+
    (matches.length?'':'<p class="mp-empty">目前沒有符合條件的商品。</p>')+'</div></div></div>'+
    (qty?'<button type="button" class="mp-cart-bar" data-mp="cart"><span>購物車 · '+qty+' 件</span><strong>'+money(total)+'</strong>'+icons('chevron',16)+'</button>':'');
 }
 function stockDetail(item){
  const qty=suggested(item)||1;
  return '<button type="button" class="mp-button mp-back" data-mp="inventory" aria-label="返回庫存清單">'+icons('back',20)+'</button>'+
   '<header class="mp-stock-heading">'+productImage(item)+'<div><h1>'+item.name+'</h1><p>規格：'+item.spec+'</p></div></header>'+
   '<div class="mp-stock-stats"><div><span>現有庫存</span><strong>'+count(item)+item.unit+'</strong></div>'+
   '<button type="button" class="mp-safety-trigger" data-mp="min" aria-label="修改'+item.name+'最低庫存"><span>最低庫存</span><strong>'+minCount(item)+item.unit+'</strong><small>點此修改</small></button>'+
   '<button type="button" class="mp-safety-trigger" data-mp="safety" aria-label="修改'+item.name+'安全庫存"><span>安全庫存</span><strong>'+safety(item)+item.unit+'</strong><small>點此修改</small></button>'+
   '<button type="button" class="mp-safety-trigger" data-mp="target" aria-label="修改'+item.name+'目標庫存"><span>目標庫存</span><strong>'+targetCount(item)+item.unit+'</strong><small>點此修改</small></button></div><div data-mp-safety-editor></div>'+
   '<p class="mp-note">上次盤點：'+(draft.countAt?.[item.id]?new Date(draft.countAt[item.id]).toLocaleString('zh-TW'):'尚無本機盤點紀錄')+'</p>'+
   '<p class="mp-stock-status'+(low(item)?' is-low':'')+'">'+(low(item)?'低庫存 · 建議補貨 '+suggested(item)+item.unit+'，在途 '+inbound(item)+item.unit:'庫存正常')+'</p>'+
   '<div class="mp-detail-actions"><form class="mp-operation" data-mp-form="add" data-id="'+item.id+'">'+
   '<p>示意單價 '+money(item.price)+'／'+item.unit+'</p><label>採購數量（'+item.unit+'）<span class="mp-stepper">'+
   '<button type="button" data-mp="decrease" aria-label="減少採購數量">−</button><input type="number" name="quantity" min="1" max="999" value="'+qty+'" readonly required aria-label="採購數量（'+item.unit+'）">'+
   '<button type="button" data-mp="increase" aria-label="增加採購數量">＋</button></span></label>'+
   '<button class="mp-button mp-primary" type="submit">加入購物車</button><p class="mp-purchase-total" aria-live="polite">加入後採購總金額 <strong data-mp-add-total>'+money(cartTotal()+item.price*qty)+'</strong></p></form>'+
   '<form class="mp-operation" data-mp-form="stock" data-id="'+item.id+'"><label>盤點數量（'+item.unit+'）'+
   '<input type="number" name="quantity" min="0" max="999" value="'+count(item)+'" required></label><button class="mp-button" type="submit">更新盤點</button></form></div>'+
   '<p class="mp-note">示意價格與庫存。加入購物車後，品項會保留在本機草稿。</p>';
 }
 function inventory(){
  if(detail)return stockDetail(detail);
  const items=lowOnly?lowItems():catalog.filter(item=>item.stock!==null);
  return intro('庫存管理')+'<div class="mp-stock-stats"><div><span>管理品項</span><strong>'+catalog.filter(item=>item.stock!==null).length+
   '</strong></div><div><span>待補貨</span><strong>'+lowItems().length+'</strong></div><div><span>預估補貨</span><strong>'+
   money(lowItems().reduce((sum,item)=>sum+item.price*suggested(item),0))+'</strong></div></div>'+
   '<div class="mp-stock-filters" role="group" aria-label="庫存篩選"><button type="button" class="mp-button" data-mp="inventory" aria-pressed="'+!lowOnly+
   '">全部</button><button type="button" class="mp-button" data-mp="low" aria-pressed="'+lowOnly+'">待補貨</button>'+button('一鍵補貨','replenish-all','',true)+'</div>'+
   '<div class="mp-stock-list">'+items.map(item=>'<article class="mp-row">'+productImage(item)+'<div><h2>'+item.name+'</h2><p>'+item.spec+
    ' · 現有 '+count(item)+item.unit+'／安全 '+safety(item)+item.unit+'／在途 '+inbound(item)+item.unit+'</p>'+
    (low(item)?'<p class="mp-low">建議補貨 '+suggested(item)+item.unit+'</p>':'')+'</div>'+
    button(low(item)?'補貨':'盤點','detail',item.id,low(item))+'</article>').join('')+(items.length?'':'<p class="mp-empty">目前沒有待補貨品項。</p>')+'</div>';
 }
 function issue(){
  const items=issuable(),groups=categories.filter(([id])=>items.some(item=>item.category===id));
  const subcategories=[...new Set(items.filter(item=>item.category===issueCategory).map(item=>productSubcategories[item.id]))];
  const matches=items.filter(item=>item.category===issueCategory&&productSubcategories[item.id]===issueSubcategory);
  const selected=matches.find(item=>item.id===issueItem);
  const records=Array.isArray(draft.issues)?draft.issues:[];
  return intro('耗材領用')+'<div class="mp-issue"><p class="mp-note">選擇大類、小項目及品項後，點選領用數量。儲存時會扣減本機庫存。</p>'+
   '<div class="mp-issue-heading">1. 大類</div><div class="mp-issue-choices" role="group" aria-label="耗材大類">'+groups.map(([id,label])=>button(label,'issue-category',id,issueCategory===id)).join('')+'</div>'+
   (issueCategory?'<div class="mp-issue-heading">2. 小項目</div><div class="mp-issue-choices" role="group" aria-label="耗材小項目">'+subcategories.map(name=>button(esc(name),'issue-subcategory',name,issueSubcategory===name)).join('')+'</div>':'')+
   (issueSubcategory?'<div class="mp-issue-heading">3. 選擇品項</div><div class="mp-issue-choices" role="group" aria-label="領用品項">'+matches.map(item=>button(esc(item.name)+' · 剩 '+count(item)+esc(item.unit),'issue-item',item.id,issueItem===item.id)).join('')+'</div>':'')+
   (selected?'<form class="mp-issue-form" data-mp-form="issue"><h2>'+esc(selected.name)+'</h2><p>目前庫存 <strong>'+count(selected)+esc(selected.unit)+'</strong> · 安全庫存 '+safety(selected)+esc(selected.unit)+'</p>'+
    '<label>領用日期<input type="date" name="date" value="'+issueDate()+'" required></label><label>領用數量（'+esc(selected.unit)+'）<span class="mp-issue-quantity">'+button('−','issue-decrease','',false)+
    '<input type="number" name="quantity" min="1" max="'+count(selected)+'" step="1" value="1" required aria-label="領用數量">'+button('＋','issue-increase','',false)+'</span></label><p data-issue-remaining>領用後剩 '+Math.max(0,count(selected)-1)+esc(selected.unit)+'</p>'+
    '<label class="mp-issue-check"><input type="checkbox" name="addCart" value="1"> 同時加入採購車補貨</label><button class="mp-button mp-primary" type="submit" '+(count(selected)<1?'disabled':'')+'>確認領用</button></form>':'')+
   '<section class="mp-issue-history"><h2>最近領用</h2>'+(records.length?'<ul>'+records.slice(0,20).map(row=>{
    const item=catalog.find(entry=>entry.id===row.itemId);return '<li><strong>'+esc(item?.name||row.itemId)+'</strong><span>'+esc(row.date)+' · '+esc(row.quantity)+esc(item?.unit||'件')+' · 剩 '+esc(row.stockAfter)+esc(item?.unit||'件')+(row.addedToCart?' · 已加入採購車':'')+'</span></li>';
   }).join('')+'</ul>':'<p class="mp-empty">尚無領用紀錄。</p>')+'</section></div>';
 }
 function cart(){
  const items=catalog.filter(item=>cartQty(item)>0);
  const hasUnknown=items.some(item=>item.price===null);
  const receipt=draft.checkout;
  return intro('暫存購物車')+'<p class="mp-note">本機採購草稿 · 供應商報價與運費待確認</p>'+
   (receipt?.items?.length?'<section class="mp-checkout-result"><h2>已暫存的採購清單</h2><p>暫存編號 '+esc(receipt.id)+' · '+money(receipt.amount)+' · '+esc(new Date(receipt.createdAt).toLocaleString('zh-TW'))+'</p><ul>'+receipt.items.map(line=>{
    const item=catalog.find(entry=>entry.id===line.id);
    return '<li>'+esc(item?.name||line.id)+' · '+line.quantity+esc(item?.unit||'件')+' · '+money(line.quantity*line.price)+'</li>';
   }).join('')+'</ul>'+button('將暫存清單載入購物車','restore-cart')+'<p>暫存不會付款，也不會通知供應商。</p></section>':'')+
   (items.length?'<div class="mp-stock-list">'+items.map(item=>'<article class="mp-row">'+productImage(item)+
    '<div><h2>'+item.name+'</h2><p>'+item.spec+' · '+cartQty(item)+item.unit+' · '+(item.price===null?'待報價':money(item.price*cartQty(item)))+'</p></div>'+
    '<div class="mp-cart-controls"><button type="button" data-mp="cart-decrease" data-id="'+item.id+'" aria-label="減少'+item.name+'數量">−</button><strong>'+cartQty(item)+'</strong><button type="button" data-mp="cart-increase" data-id="'+item.id+'" aria-label="增加'+item.name+'數量">＋</button>'+button('移除','remove',item.id)+'</div></article>').join('')+'</div><div class="mp-total"><span>示意商品小計</span><strong>'+
    money(cartTotal())+'</strong></div>'+(hasUnknown?'<p class="mp-note">待報價品項未計入小計，需取得報價後才能建立測試付款單。</p>':'')+
    '<form class="mp-checkout" data-mp-form="checkout"><h2>暫存採購清單</h2><p>確認後保存品項與數量，之後可回來檢視或載回購物車；不會扣款。</p><button class="mp-button mp-primary" type="submit" '+(hasUnknown?'disabled':'')+'>暫存本次購物車</button></form><form class="mp-checkout" data-mp-form="mock-order"><h2>模擬採購流程</h2><p>建立本機測試採購單，供盤點、出貨及收貨演練；不會通知弘泰或供應商。</p><button class="mp-button" type="submit" '+(hasUnknown?'disabled':'')+'>確認建立模擬採購單</button></form>':'<p class="mp-empty">購物車目前沒有品項。</p>')+
    button('瀏覽採購商品','products');
 }
 const nearSafety=item=>Number.isInteger(count(item))&&Number.isInteger(safety(item))&&count(item)<=safety(item)+1;
 function budgetPlan(limit=budgetLimit){
  let remaining=limit-cartTotal();
  const lines=[],excluded=[];
  const items=catalog.filter(nearSafety).sort((a,b)=>(count(a)<=minCount(a)?0:count(a)<=safety(a)?1:2)-(count(b)<=minCount(b)?0:count(b)<=safety(b)?1:2)||a.id.localeCompare(b.id));
  for(const item of items){
   const need=Math.max(0,suggested(item)-cartQty(item));
   if(!need)continue;
   if(!Number.isSafeInteger(item.price)||item.price<=0){excluded.push(item.name+'：無有效報價');continue;}
   const qty=Math.min(need,Math.floor(remaining/item.price));
   if(qty<=0){excluded.push(item.name+'：剩餘預算不足');continue;}
   lines.push({item,qty,amount:qty*item.price,reason:qty<need?'預算僅能補足部分需求':'補至目標庫存（在途另列參考）'});
   remaining-=qty*item.price;
  }
  return {lines,excluded,remaining};
 }
 function budgetPreview(limit){
  const plan=budgetPlan(limit);
  return '<p>目前購物車 '+money(cartTotal())+'；本次可補 '+plan.lines.length+' 項，預估新增 '+money(plan.lines.reduce((sum,line)=>sum+line.amount,0))+'。</p>'+
   (plan.lines.length?categories.map(([id,label])=>{
    const lines=plan.lines.filter(line=>line.item.category===id);
    return lines.length?'<section class="mp-budget-group"><h2>'+esc(label)+'</h2><ul>'+lines.map(({item,qty})=>'<li>'+esc(item.name)+' · '+qty+esc(item.unit)+'</li>').join('')+'</ul></section>':'';
   }).join(''):'<p>此預算下沒有可加入的補貨品項。</p>');
 }
 function taxonomy(){
  const data=global.CoffeeProcurementTaxonomy;
  if(!data)return intro('分類對映')+'<p class="mp-empty">分類參考資料尚未載入。</p>';
  const mappings=data.sourceMappings.filter(row=>!taxonomyCategory||row.internalCategoryIds.includes(taxonomyCategory));
  return intro('分類對映')+'<p class="mp-note">弘泰十個內部分類與開南網站 59 個來源分類的測試映射。僅供規劃參考，不代表開南合作、供貨或商品授權。</p>'+
   '<div class="mp-taxonomy-choices" role="group" aria-label="弘泰內部分類篩選">'+
   [['','全部'],...data.categories.map(entry=>[entry.id,entry.name])].map(([id,label])=>'<button type="button" data-mp="taxonomy-category" data-id="'+id+'" aria-pressed="'+(taxonomyCategory===id)+'">'+esc(label)+'</button>').join('')+'</div>'+
   '<p>'+mappings.length+' 個來源分類</p><div class="mp-taxonomy-list">'+mappings.map(row=>'<article><strong>'+esc(row.label)+'</strong><span>'+row.internalCategoryIds.map(id=>esc(data.categories.find(entry=>entry.id===id)?.name||id)).join('、')+'</span><a href="'+esc(row.sourceCategoryUrl)+'" target="_blank" rel="noopener noreferrer">查看來源分類 ↗</a></article>').join('')+'</div>'+
   '<details class="mp-taxonomy-brands"><summary>品牌與專區參考 · '+data.brandsAndCollections.length+' 項</summary><p>'+data.brandsAndCollections.map(esc).join('、')+'</p></details>';
 }
 function budget(){
  const near=catalog.filter(item=>nearSafety(item)&&Number.isSafeInteger(item.price)&&item.price>0);
  const groups=categories.map(([id,label])=>({label,items:near.filter(item=>item.category===id)})).filter(group=>group.items.length);
  return intro('預算／手動採購')+'<div class="mp-budget-tabs" role="group" aria-label="採購方式">'+
   '<button type="button" class="mp-button'+(budgetMode==='budget'?' mp-primary':'')+'" data-mp="budget-mode" data-id="budget" aria-pressed="'+(budgetMode==='budget')+'">預算採購</button>'+
   '<button type="button" class="mp-button'+(budgetMode==='manual'?' mp-primary':'')+'" data-mp="budget-mode" data-id="manual" aria-pressed="'+(budgetMode==='manual')+'">手動採購</button></div>'+
   '<p class="mp-note">依分類顯示庫存已達或距安全庫存 1 個採購單位的品項。其他品項可到「商品」選購；價格為示意，不含稅與運費。</p>'+
   (budgetMode==='budget'?'<form class="mp-budget-form" data-mp-form="budget-auto"><label>預算上限（NT$）<input name="budget" type="number" min="1" max="1000000" step="1" value="'+budgetLimit+'" required></label><div class="mp-budget-preview" aria-live="polite">'+budgetPreview(budgetLimit)+'</div><button class="mp-button mp-primary" type="submit">依預算加入購物車</button></form>':
   '<form class="mp-budget-form" data-mp-form="manual-select"><p>接近安全庫存 '+near.length+' 項，請自行選擇數量。</p><div class="mp-budget-groups">'+(groups.length?groups.map(group=>'<section class="mp-budget-group"><h2>'+esc(group.label)+' · '+group.items.length+' 項</h2><div class="mp-stock-list">'+group.items.map(item=>'<label class="mp-row">'+productImage(item)+
    '<span><strong>'+esc(item.name)+'</strong><small>'+money(item.price)+'／'+esc(item.unit)+' · 庫存 '+count(item)+'／安全 '+safety(item)+' · 建議補貨 '+suggested(item)+'</small></span>'+ 
    '<span>採購數量<input type="number" name="qty-'+esc(item.id)+'" min="0" max="999" step="1" value="0" aria-label="'+esc(item.name)+' 採購數量"></span></label>').join('')+'</div></section>').join(''):'<p class="mp-empty">目前沒有接近安全庫存的品項。</p>')+'</div>'+ 
    '<button class="mp-button mp-primary" type="submit">將選定品項加入購物車</button></form>')+button('瀏覽全部商品','products');
 }
 const statusName={STORE_CONFIRMED:'店家已確認（模擬）',HTC_ACCEPTED:'弘泰已接收（模擬）',PREPARING:'備貨中（模擬）',SHIPPED:'已出貨（模擬）',PARTIALLY_RECEIVED:'部分收貨（模擬）',RECEIVED:'已收貨（模擬）',EXCEPTION_CLOSED:'異常結案（模擬）',CANCELLED:'已取消（模擬）'};
 const nextStatus={STORE_CONFIRMED:'HTC_ACCEPTED',HTC_ACCEPTED:'PREPARING',PREPARING:'SHIPPED'};
 function orderHistory(){
  const recent=orders().filter(order=>order.status!=='CANCELLED'&&Date.parse(order.createdAt)>=Date.now()-historyDays*86400000);
  const counts=new Map();
  for(const order of recent)for(const line of order.lines)counts.set(line.id,(counts.get(line.id)||0)+line.quantity);
  const ranking=[...counts].sort((a,b)=>b[1]-a[1]).slice(0,5);
  return intro('採購紀錄')+'<p class="mp-note">此處僅顯示本機建立的模擬採購單；沒有正式派單或供應商接單。</p>'+
   '<div class="mp-history-range" role="group" aria-label="常採購統計期間"><button type="button" data-mp="history-days" data-days="30" aria-pressed="'+(historyDays===30)+'">近 30 日</button><button type="button" data-mp="history-days" data-days="90" aria-pressed="'+(historyDays===90)+'">近 90 日</button></div>'+
   '<div class="mp-order-card"><strong>常採購排行 · '+historyDays+' 日（依模擬採購數量）</strong>'+(ranking.length?'<ol>'+ranking.map(([id,qty])=>'<li>'+esc(catalog.find(item=>item.id===id)?.name||id)+' · '+qty+esc(catalog.find(item=>item.id===id)?.unit||'件')+'</li>').join('')+'</ol>':'<p>這段期間尚無模擬採購紀錄。</p>')+'</div>'+
   '<div class="mp-order-list">'+orders().map(order=>'<article class="mp-order-card"><div><strong>'+esc(order.id)+'</strong><span>'+esc(statusName[order.status]||order.status)+'</span></div><p>'+new Date(order.createdAt).toLocaleString('zh-TW')+' · '+order.lines.length+' 項 · '+money(order.total)+'</p><p>'+order.lines.map(line=>esc(catalog.find(item=>item.id===line.id)?.name||line.id)+' × '+line.quantity).join('、')+'</p>'+
   (nextStatus[order.status]?button('推進到「'+statusName[nextStatus[order.status]]+'」','advance-order',order.id):'')+
   (['SHIPPED','PARTIALLY_RECEIVED'].includes(order.status)?button('登記模擬收貨','receive-order',order.id):'')+
   (['STORE_CONFIRMED','HTC_ACCEPTED','PREPARING'].includes(order.status)?button('取消模擬採購單','cancel-order',order.id):'')+
   (['RECEIVED','EXCEPTION_CLOSED'].includes(order.status)?button('依目前示意價再次加入購物車','reorder',order.id):'')+'</article>').join('')+
   (orders().length?'':'<p class="mp-empty">目前沒有模擬採購紀錄。</p>')+'</div>';
 }
 function receiving(){
  const pending=orders().filter(order=>['SHIPPED','PARTIALLY_RECEIVED'].includes(order.status));
  return intro('模擬收貨')+'<p class="mp-note">實際登記實收數後才會增加本機示意庫存；重複收貨不會再次入庫。</p>'+
   '<div class="mp-order-list">'+pending.map(order=>'<article class="mp-order-card"><strong>'+esc(order.id)+'</strong><p>'+esc(statusName[order.status])+'</p>'+order.lines.filter(line=>line.quantity>(line.received||0)+(line.rejected||0)).map(line=>{
    const item=catalog.find(entry=>entry.id===line.id),outstanding=line.quantity-(line.received||0)-(line.rejected||0);
    return '<form class="mp-receive-form" data-mp-form="receive" data-order="'+esc(order.id)+'" data-id="'+esc(line.id)+'"><label>'+esc(item?.name||line.id)+' · 未結 '+outstanding+esc(item?.unit||'件')+'<input type="number" name="quantity" min="0" max="'+outstanding+'" value="'+outstanding+'" required aria-label="實收數量"></label><label>異常／退回數量<input type="number" name="rejected" min="0" max="'+outstanding+'" value="0" required></label><button class="mp-button mp-primary" type="submit">確認收貨紀錄</button></form>';
   }).join('')+'</article>').join('')+(pending.length?'':'<p class="mp-empty">目前沒有待收貨的模擬採購單。</p>')+'</div>';
 }
 const pages={procurement:home,procurementProducts:products,procurementTaxonomy:taxonomy,procurementInventory:inventory,procurementIssue:issue,procurementBudget:budget,procurementCart:cart,procurementOrders:orderHistory,procurementReceiving:receiving};
 function persist(next){try{localStorage.setItem(storageKey,JSON.stringify(next));draft=next;return true;}catch{toast('目前無法儲存到此瀏覽器');return false;}}
 function save(kind,id,quantity){
  const next={...draft,[kind]:{...draft[kind],[id]:quantity}};
  return persist(next);
 }
 function mount(root,page){
  function render(){root.innerHTML=pages[page]();}
  function updateIssueRemaining(){
   const input=root.querySelector('[data-mp-form="issue"] [name="quantity"]'),remaining=root.querySelector('[data-issue-remaining]');
   const item=issuable().find(entry=>entry.id===issueItem);
   if(input&&remaining&&item){const qty=Number(input.value);remaining.textContent=Number.isSafeInteger(qty)&&qty>=1&&qty<=count(item)?'領用後剩 '+(count(item)-qty)+item.unit:'請輸入有效領用數量';}
  }
  root.addEventListener('click',event=>{
   const target=event.target.closest('[data-mp]');
   if(!target)return;
   switch(target.dataset.mp){
    case 'decrease':
    case 'increase':{
     const input=target.closest('form')?.elements.quantity;
     if(!input)return;
     input.value=Math.max(1,Math.min(999,Number(input.value)+(target.dataset.mp==='increase'?1:-1)));
     const total=target.closest('form')?.querySelector('[data-mp-add-total]');
     if(total)total.textContent=money(cartTotal()+detail.price*Number(input.value));
     break;
    }
    case 'category':
     category=target.dataset.id;subcategory='';query='';
     if(page==='procurementProducts')render();
     else navigate('procurementProducts');
     break;
    case 'issue':navigate('procurementIssue');break;
    case 'issue-category':issueCategory=target.dataset.id;issueSubcategory='';issueItem='';render();break;
    case 'issue-subcategory':issueSubcategory=target.dataset.id;issueItem='';render();break;
    case 'issue-item':issueItem=target.dataset.id;render();break;
    case 'issue-decrease':
    case 'issue-increase':{
     const input=target.closest('form')?.elements.quantity;if(!input)return;
     const max=Number(input.max),step=target.dataset.mp==='issue-increase'?1:-1;
     input.value=String(Math.max(1,Math.min(max,(Number(input.value)||1)+step)));updateIssueRemaining();break;
    }
    case 'subcategory': subcategory=target.dataset.id;render();break;
    case 'favorite':{
     const item=catalog.find(entry=>entry.id===target.dataset.id);
     if(item&&save('favorites',item.id,!favorite(item))){render();toast(favorite(item)?'已加入常採購':'已移出常採購');}
     break;
    }
    case 'columns': columns=Number(target.dataset.count);render();break;
    case 'taxonomy-category': taxonomyCategory=target.dataset.id;render();break;
    case 'history-days': historyDays=Number(target.dataset.days)===90?90:30;render();break;
    case 'cart-decrease':
    case 'cart-increase':{
     const item=catalog.find(entry=>entry.id===target.dataset.id);
     if(!item)return;
     const qty=Math.max(0,Math.min(999,cartQty(item)+(target.dataset.mp==='cart-increase'?1:-1)));
     if(save('cart',item.id,qty))render();
     break;
    }
    case 'budget': navigate('procurementBudget');break;
    case 'budget-mode': budgetMode=target.dataset.id==='manual'?'manual':'budget';render();break;
    case 'orders': navigate('procurementOrders');break;
    case 'receive-order': navigate('procurementReceiving');break;
    case 'restore-cart':{
     const receipt=draft.checkout;if(!Array.isArray(receipt?.items))return;
     const cart={...draft.cart};
     for(const line of receipt.items)if(catalog.some(item=>item.id===line.id))cart[line.id]=Math.max(cartQty({id:line.id}),Math.min(999,line.quantity));
     if(persist({...draft,cart})){render();toast('已將暫存清單載回購物車，請核對數量');}
     break;
    }
    case 'advance-order':{
     const order=orders().find(entry=>entry.id===target.dataset.id),next=order&&nextStatus[order.status];
     if(!next)return;
     const changed=orders().map(entry=>entry.id===order.id?{...entry,status:next}:entry);
     if(persist({...draft,orders:changed})){render();toast('模擬狀態已更新');}
     break;
    }
    case 'cancel-order':{
     const order=orders().find(entry=>entry.id===target.dataset.id);
     if(!order||!['STORE_CONFIRMED','HTC_ACCEPTED','PREPARING'].includes(order.status))return;
     if(persist({...draft,orders:orders().map(entry=>entry.id===order.id?{...entry,status:'CANCELLED'}:entry)})){render();toast('已取消本機模擬採購單；在途量已釋放');}
     break;
    }
    case 'reorder':{
     const order=orders().find(entry=>entry.id===target.dataset.id);
     if(!order||!['RECEIVED','EXCEPTION_CLOSED'].includes(order.status))return;
     const cart={...draft.cart};
     for(const line of order.lines){const item=catalog.find(entry=>entry.id===line.id);if(item&&item.price!==null)cart[line.id]=Math.min(999,(cart[line.id]||0)+line.quantity);}
     if(persist({...draft,cart})){navigate('procurementCart');toast('已按目前示意價格加入購物車，請重新核對');}
     break;
    }
    case 'quick-add':{
     const item=catalog.find(entry=>entry.id===target.dataset.id);
     if(!item)return;
     if(cartQty(item)>=999){toast('同一品項上限為 999');return;}
     if(save('cart',item.id,cartQty(item)+1)){render();toast('已加入 1'+item.unit+' '+item.name+' 到購物車');}
     break;
    }
    case 'min':
     root.querySelector('[data-mp-safety-editor]').innerHTML='<form class="mp-safety-form" data-mp-form="min" data-id="'+detail.id+'">'+
      '<label>最低庫存（'+detail.unit+'）<input type="number" name="quantity" min="0" max="999" value="'+minCount(detail)+'" required></label>'+
      '<button class="mp-button mp-primary" type="submit">儲存最低庫存</button></form>';
     root.querySelector('[data-mp-safety-editor] input').focus();
     break;
    case 'safety':
     root.querySelector('[data-mp-safety-editor]').innerHTML='<form class="mp-safety-form" data-mp-form="safety" data-id="'+detail.id+'">'+
      '<label>安全庫存（'+detail.unit+'）<input type="number" name="quantity" min="0" max="999" value="'+safety(detail)+'" required></label>'+
      '<button class="mp-button mp-primary" type="submit">儲存安全庫存</button></form>';
     root.querySelector('[data-mp-safety-editor] input').focus();
     break;
    case 'target':
     root.querySelector('[data-mp-safety-editor]').innerHTML='<form class="mp-safety-form" data-mp-form="target" data-id="'+detail.id+'">'+
      '<label>目標庫存（'+detail.unit+'）<input type="number" name="quantity" min="0" max="999" value="'+targetCount(detail)+'" required></label>'+
      '<button class="mp-button mp-primary" type="submit">儲存目標庫存</button></form>';
     root.querySelector('[data-mp-safety-editor] input').focus();
     break;
    case 'products': category='';query='';navigate('procurementProducts');break;
    case 'inventory':
    case 'low':
     detail=null;lowOnly=target.dataset.mp==='low';
     if(page==='procurementInventory'){render();root.querySelector('[aria-pressed="true"]').focus();}
     else navigate('procurementInventory');
     break;
    case 'detail':
     detail=catalog.find(item=>item.id===target.dataset.id);
     if(page==='procurementInventory'){render();root.querySelector('[data-mp="inventory"]').focus();}
     else navigate('procurementInventory');
     break;
    case 'cart': navigate('procurementCart');break;
    case 'replenish-all':{
     const lines=replenishment();
     if(!lines.length){toast('目前沒有需要加入的補貨品項');return;}
     const cart={...draft.cart};
     for(const {item,quantity} of lines)cart[item.id]=cartQty(item)+quantity;
     if(persist({...draft,cart})){navigate('procurementCart');toast('已將 '+lines.length+' 項待補貨品項加入購物車，可繼續手動選購');}
     break;
    }
    case 'remove': if(save('cart',target.dataset.id,0))render();break;
   }
  });
  root.addEventListener('input',event=>{
   if(event.target.matches('[data-mp-form="issue"] [name="quantity"]')){updateIssueRemaining();return;}
   if(page!=='procurementBudget'||event.target.name!=='budget')return;
   const limit=Number(event.target.value);
   if(Number.isSafeInteger(limit)&&limit>=1&&limit<=1000000){
    budgetLimit=limit;
    const preview=root.querySelector('.mp-budget-preview');
    if(preview)preview.innerHTML=budgetPreview(limit);
   }
  });
  root.addEventListener('change',event=>{
   if(!event.target.matches('[data-mp-category]'))return;
   category=event.target.value;
   render();
   root.querySelector('[data-mp-category]').focus();
  });
  root.addEventListener('submit',event=>{
   const form=event.target;
   const action=form.dataset.mpForm;
   if(!action)return;
   event.preventDefault();
   const values=new FormData(form);
   if(action==='search'){
    query=String(values.get('query')).trim();
    if(page==='procurementProducts'){subcategory='';render();root.querySelector('input[type="search"]').focus();}
    else{category='';subcategory='';navigate('procurementProducts');}
    return;
   }
   if(action==='issue'){
    const item=issuable().find(entry=>entry.id===issueItem),qty=Number(values.get('quantity')),date=String(values.get('date')||''),addCart=values.get('addCart')==='1';
    const available=item?count(item):null;
    if(!item||!Number.isSafeInteger(available)||!Number.isSafeInteger(qty)||qty<1||qty>available||
      !/^\d{4}-\d{2}-\d{2}$/.test(date)||Number.isNaN(Date.parse(date))||date>issueDate()||addCart&&cartQty(item)+qty>999){toast('請檢查領用日期、數量及庫存');return;}
    const record={id:'ISS-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,6),itemId:item.id,quantity:qty,date,createdAt:new Date().toISOString(),stockBefore:available,stockAfter:available-qty,addedToCart:addCart};
    const next={...draft,stock:{...draft.stock,[item.id]:available-qty},issues:[record,...(Array.isArray(draft.issues)?draft.issues:[])].slice(0,500),
     ...(addCart?{cart:{...draft.cart,[item.id]:cartQty(item)+qty}}:{})};
    if(persist(next)){render();toast('已領用 '+qty+item.unit+' '+item.name+(addCart?'，並加入採購車':''));}
    return;
   }
   if(action==='budget-auto'){
    const limit=Number(values.get('budget'));
    if(!Number.isSafeInteger(limit)||limit<1||limit>1000000){toast('請輸入 1 至 1,000,000 的整數預算');return;}
    budgetLimit=limit;
    const plan=budgetPlan(limit);
    if(!plan.lines.length){toast('此預算下沒有可加入的補貨品項');return;}
    const cart={...draft.cart};
    for(const {item,qty} of plan.lines)cart[item.id]=cartQty(item)+qty;
    if(persist({...draft,cart})){navigate('procurementCart');toast('已依預算加入 '+plan.lines.length+' 項補貨品項，可再手動選購');}
    return;
   }
   if(action==='manual-select'){
    const cart={...draft.cart};
    let selected=0,total=cartTotal();
    for(const item of catalog.filter(nearSafety).filter(entry=>Number.isSafeInteger(entry.price)&&entry.price>0)){
     const qty=Number(values.get('qty-'+item.id));
     if(!Number.isSafeInteger(qty)||qty<0||qty>999||cartQty(item)+qty>999){toast('請檢查品項數量');return;}
     if(qty){cart[item.id]=cartQty(item)+qty;total+=item.price*qty;selected++;}
    }
    if(!selected){toast('請先輸入至少一項採購數量');return;}
    if(persist({...draft,cart})){navigate('procurementCart');toast('已將 '+selected+' 項選定品項加入購物車，合計 '+money(total));}
    return;
   }
   if(action==='mock-order'){
    const items=catalog.filter(entry=>cartQty(entry)>0);
    if(!items.length||items.some(entry=>!Number.isSafeInteger(entry.price)||entry.price<=0)){toast('請先確認品項與價格');return;}
    const order={id:'MOCK-PO-'+Date.now().toString(36).toUpperCase()+'-'+Math.random().toString(36).slice(2,6).toUpperCase(),createdAt:new Date().toISOString(),status:'STORE_CONFIRMED',total:cartTotal(),mock:true,
     lines:items.map(entry=>({id:entry.id,quantity:cartQty(entry),received:0,rejected:0,price:entry.price}))};
    if(persist({...draft,orders:[order,...orders()],cart:{}})){navigate('procurementOrders');toast('已建立本機模擬採購單，未通知供應商');}
    return;
   }
   if(action==='receive'){
    const order=orders().find(entry=>entry.id===form.dataset.order),item=catalog.find(entry=>entry.id===form.dataset.id);
    const qty=Number(values.get('quantity')),rejected=Number(values.get('rejected')),line=order?.lines.find(entry=>entry.id===form.dataset.id);
    if(!order||!item||!['SHIPPED','PARTIALLY_RECEIVED'].includes(order.status)||!line||!Number.isSafeInteger(qty)||!Number.isSafeInteger(rejected)||qty<0||rejected<0||qty+rejected<1||qty+rejected>line.quantity-line.received-line.rejected){toast('收貨數量或狀態不正確');return;}
    const changed=orders().map(entry=>{
     if(entry.id!==order.id)return entry;
     const lines=entry.lines.map(candidate=>candidate.id===item.id?{...candidate,received:candidate.received+qty,rejected:candidate.rejected+rejected,...(qty?{lastReceivedAt:new Date().toISOString()}:{})}:candidate);
     const complete=lines.every(candidate=>candidate.received+candidate.rejected===candidate.quantity);
     return {...entry,lines,status:complete?(lines.some(candidate=>candidate.rejected>0)?'EXCEPTION_CLOSED':'RECEIVED'):'PARTIALLY_RECEIVED'};
    });
    const stock={...draft.stock,[item.id]:(count(item)??0)+qty};
    if(persist({...draft,orders:changed,stock})){render();toast('已記錄實收 '+qty+item.unit+'、異常 '+rejected+item.unit+'；本機庫存已更新');}
    return;
   }
   if(action==='checkout'){
    const items=catalog.filter(entry=>cartQty(entry)>0);
    if(!items.length||items.some(entry=>entry.price===null)){toast('請先確認品項與報價');return;}
    const receipt={id:'DRAFT-'+Date.now().toString(36).toUpperCase()+'-'+Math.random().toString(36).slice(2,6).toUpperCase(),amount:cartTotal(),items:items.map(entry=>({id:entry.id,quantity:cartQty(entry),price:entry.price})),createdAt:new Date().toISOString(),status:'saved_draft'};
    if(!persist({...draft,checkout:receipt,cart:{}}))return;
    render();root.querySelector('.mp-checkout-result')?.scrollIntoView?.({block:'nearest'});
    toast('採購清單已暫存，可隨時返回購物車檢視');
    return;
   }
   const item=catalog.find(entry=>entry.id===form.dataset.id);
   const qty=Number(values.get('quantity'));
   if(!item||!Number.isInteger(qty)||qty<(action==='add'?1:0)||qty>999)return;
   if(action==='stock'&&persist({...draft,stock:{...draft.stock,[item.id]:qty},countAt:{...draft.countAt,[item.id]:new Date().toISOString()}})){
    render();
    root.querySelector('[data-mp-form="stock"] input').focus();
    toast('已更新本機示意庫存');
   }
   if(action==='min'){
    if(qty>safety(item)){toast('最低庫存不能高於安全庫存');return;}
    if(save('min',item.id,qty)){render();root.querySelector('[data-mp="min"]').focus();toast('最低庫存已更新');}
   }
   if(action==='safety'&&(qty<minCount(item)||qty>targetCount(item))){toast('安全庫存須介於最低與目標庫存之間');return;}
   if(action==='safety'&&save('safety',item.id,qty)){
    render();
    root.querySelector('[data-mp="safety"]').focus();
    toast('安全庫存已更新');
   }
   if(action==='target'&&qty<safety(item)){toast('目標庫存不能低於安全庫存');return;}
   if(action==='target'&&save('target',item.id,qty)){
    render();
    root.querySelector('[data-mp="target"]').focus();
    toast('目標庫存已更新');
   }
   if(action==='add'&&cartQty(item)+qty>999){toast('同一品項上限為 999');return;}
   if(action==='add'&&save('cart',item.id,cartQty(item)+qty)){
    detail=null;
    render();
    toast('已加入 '+qty+item.unit+' '+item.name+' 到購物車');
   }
  });
  render();
 }
 function resetInventory(){detail=null;lowOnly=false;}
 return {mount,resetInventory};
}
global.CoffeeMerchantProcurement={create,inventorySummary,wasteInventoryItems};
})(window);

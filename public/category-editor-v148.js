/* Local taxonomy overlays. Canonical keys and historical order snapshots remain unchanged. */
(() => {
'use strict';
const clone=x=>structuredClone(x), reserved=['全部','原版示範'];
const icons=[...window.RestoCategoryIcons?.items.map(item=>item.icon)||[],'🍱','🍽️','🍢','🍜','🍲','🍳','🍗','🥢','🥟','🥪','🥘','🧋','🥡','🍧','🥗','🍰','☕','🍸','🥤','🍹','🥐','🥣'];
let active={},base;
const originalNames=new Map();
const valid=(v,max=40)=>typeof v==='string'&&v.trim().length>0&&v.trim().length<=max&&!reserved.includes(v.trim());
function validate(data){
 if(!data||!Array.isArray(data.categories)||!Array.isArray(data.products))throw Error('分類資料格式不正確');
 const cats=new Set();
 for(const c of data.categories){if(!valid(c.key)||!valid(c.name)||!icons.includes(c.icon)||cats.has(c.key)||!Array.isArray(c.subcategories))throw Error('請填寫有效且不重複的分類與圖示');cats.add(c.key);const subs=new Set();for(const s of c.subcategories){if(!valid(s.key)||!valid(s.name)||subs.has(s.key))throw Error('子分類不可空白或重複');subs.add(s.key);}if(new Set(c.subcategories.map(s=>s.name)).size!==c.subcategories.length)throw Error('子分類名稱不可重複');}
 if(new Set(data.categories.map(c=>c.name)).size!==data.categories.length)throw Error('分類名稱不可重複');
 const ids=new Set();for(const p of data.products){if(!/^local-[a-z0-9-]+$/.test(p.id)||ids.has(p.id)||!valid(p.name,60)||!Array.isArray(p.placements)||p.placements.length!==1)throw Error('餐點資料不正確');ids.add(p.id);const place=p.placements[0],c=data.categories.find(c=>c.key===place.category);if(!c?.subcategories.some(s=>s.key===place.subcategory))throw Error('請先選擇分類及子分類');}
 if(data.deletedProducts!==undefined&&(!Array.isArray(data.deletedProducts)||data.deletedProducts.some(id=>typeof id!=='string'||!id||id.length>128)))throw Error('餐點刪除紀錄格式不正確');
 if(data.names&&Object.values(data.names).some(n=>!valid(n,60)))throw Error('餐點名稱最多 60 字');
 return clone(data);
}
function applySaved(state,menu){
 base ||= clone(window.RESTAURANT_CATALOG.categories);
 let data;try{data=validate(window.ChaoxiCategorySchema?.taxonomy(state.taxonomyV148)||state.taxonomyV148)}catch{data={categories:[],products:[],names:{}}}
 active=data;
 const deleted=new Set(data.deletedProducts);
 for(let index=menu.length-1;index>=0;index--)if(deleted.has(menu[index].id))menu.splice(index,1);
 for(const p of data.products)if(!deleted.has(p.id)&&!menu.some(x=>x.id===p.id))menu.push({...clone(p),cat:p.placements[0].category,price:null,img:'pork.svg',color:'#edcf88',desc:'本機新增餐點',demo:false,options:[{name:'標準份量',extra:0,localPrice:null}]});
 for(const p of menu){if(!originalNames.has(p.id))originalNames.set(p.id,p.name);const name=state.builder?.dishOverrides?.[p.id]?.name||data.names?.[p.id];if(name)p.name=name;}
 for(const c of data.categories){let target=window.RESTAURANT_CATALOG.categories.find(x=>x.name===c.key);if(!target){target={name:c.key,subcategories:[]};window.RESTAURANT_CATALOG.categories.push(target);}for(const s of c.subcategories)if(!target.subcategories.some(x=>x.name===s.key))target.subcategories.push({name:s.key});}
 if(data.categories.length){const rank=new Map(data.categories.map((c,index)=>[c.key,index]));window.RESTAURANT_CATALOG.categories.sort((a,b)=>(rank.get(a.name)??Number.MAX_SAFE_INTEGER)-(rank.get(b.name)??Number.MAX_SAFE_INTEGER));}
 window.ChaoxiCategorySchema?.apply(menu);
}
// Keep the old visible name during migration and retain both values if the stores disagreed.
function migrateNames(state){
 if(!state.builder||!active.names)return;
 const names=Object.entries(active.names).filter(([id])=>originalNames.has(id));
 for(const [id,name] of names){const previous=state.builder.dishOverrides[id]?.name;if(previous&&previous!==name)state.legacyDishNamesV148={...state.legacyDishNamesV148,[id]:{taxonomy:name,template:previous}};state.builder.dishOverrides[id]={...state.builder.dishOverrides[id],name};}
 if(names.length){const moved=new Set(names.map(([id])=>id));state.taxonomyV148={...state.taxonomyV148,names:Object.fromEntries(Object.entries(active.names).filter(([id])=>!moved.has(id)))}};
}
// Ignore accidental display-label keys, but retain all explicitly defined canonical categories.
function categoryEntries(){
 const known=[...(base||[]).map(c=>({key:c.name,name:window.ChaoxiCategorySchema?.display(c.name)||c.name,subcategories:c.subcategories.map(s=>({key:s.name,name:s.name}))})),...(active.categories||[])];
 const byKey=new Map(known.map(c=>[c.key,c]));
 for(const c of window.RESTAURANT_CATALOG?.categories||[])if(!byKey.has(c.name)&&!known.some(x=>x.name===c.name))byKey.set(c.name,{key:c.name,name:window.ChaoxiCategorySchema?.display(c.name)||c.name,subcategories:c.subcategories.map(s=>({key:s.name,name:s.name}))});
 const result=[...byKey.values()],rank=new Map((active.categories||[]).map((c,index)=>[c.key,index]));return rank.size?result.sort((a,b)=>(rank.get(a.key)??Number.MAX_SAFE_INTEGER)-(rank.get(b.key)??Number.MAX_SAFE_INTEGER)):result;
}
function resolveKey(value,entries,current,label){
 value=value.trim();
 const prior=entries.find(x=>x.key===current);if(prior&&(prior.key===value||prior.name===value))return prior.key;
 const matches=entries.filter(x=>x.key===value||x.name===value);
 if(matches.length>1)throw Error(label+'名稱對應多個分類，請從分類管理確認名稱後再儲存。');
 return matches[0]?.key||value;
}
function resolvePlacement(place,hint={}){
 const entries=categoryEntries(),category=resolveKey(place.category,entries,hint.category,'大分類'),cat=entries.find(c=>c.key===category);
 const subs=new Map((cat?.subcategories||[]).map(s=>[s.key,s]));
 const live=window.RESTAURANT_CATALOG?.categories.find(c=>c.name===category);
 for(const s of live?.subcategories||[])if(!subs.has(s.name)&&![...subs.values()].some(x=>x.name===s.name))subs.set(s.name,{key:s.name,name:s.name});
 const subcategory=resolveKey(place.subcategory,[...subs.values()],category===hint.category?hint.subcategory:undefined,'子分類');
 return {category,subcategory:window.ChaoxiCategorySchema?.subcategoryKey(category,subcategory)||subcategory};
}
window.categoryDisplayName=key=>{const canonical=window.ChaoxiCategorySchema?.key(key)||key;return window.ChaoxiCategorySchema&&window.ChaoxiCategorySchema.display(canonical)!==canonical?window.ChaoxiCategorySchema.display(canonical):(active.categories?.find(c=>c.key===canonical)?.name||canonical)};
window.subcategoryDisplayName=(cat,key)=>{
 const saved=active.categories?.find(c=>c.key===cat)?.subcategories.find(s=>s.key===key)?.name;
 return saved&&saved!==key?saved:key===cat?(window.ChaoxiCategorySchema?.display(cat)||key):key;
};
window.categoryDisplayIcon=key=>{const saved=active.categories?.find(c=>c.key===key)?.icon;return window.RestoCategoryIcons?.resolve(key,saved)||saved||({'飯類與便當':'🍱','分享套餐':'🍽️','串燒料理':'🍢'}[key]);};
// Existing meal edits rebuild the base catalog; re-apply taxonomy overlays afterward.
const original=window.RestoMealEditor.applySaved;
window.RestoMealEditor.applySaved=(state,menu)=>{applySaved(state,menu);original(state,menu);applySaved(state,menu)};
function create({state,menu,render,openSheet,toast,esc}){
 let cat='',sub='';
 function snapshot(){const saved=state.taxonomyV148;return {categories:window.RESTAURANT_CATALOG.categories.map(c=>({key:c.name,name:window.categoryDisplayName(c.name),icon:window.categoryIconValue?.(c.name)||window.categoryDisplayIcon(c.name)||'🍽️',subcategories:c.subcategories.map(s=>({key:s.name,name:window.subcategoryDisplayName(c.name,s.name)}))})),products:clone(saved?.products||[]),names:clone(saved?.names||{}),deletedProducts:clone(saved?.deletedProducts||[])};}
 function commit(next,builder=state.builder,mealCards=state.mealCards){
  const nextState={...state,builder,taxonomyV148:validate(next),mealCards};
  localStorage.setItem(window.RESTAURANT_STORAGE_KEY||'chaoxi.restaurant.simulator.v1.2',JSON.stringify(nextState));
  state.taxonomyV148=nextState.taxonomyV148;
  state.builder=builder;
  const changedCards=mealCards!==state.mealCards;
  state.mealCards=mealCards;
  if(changedCards)window.RestoMealEditor.applySaved(state,menu);
  else applySaved(state,menu);
  if(builder)window.builder?.refreshDishes();
  render();
  toast('已儲存在此瀏覽器，未同步至伺服器');
 }
 function saveCard({id,category,subcategory,name,desc='',image,options}){
  name=name.trim();
  desc=desc.trim();
  if(!valid(name,60)||desc.length>240)throw Error('請輸入有效的餐點名稱與介紹。');
  const product=id&&menu.find(item=>item.id===id);
  if(id&&!product)throw Error('找不到要編輯的餐點。');
  const next=snapshot();
  if(!product){
   const group=next.categories.find(item=>item.key===category);
   if(!group?.subcategories.some(item=>item.key===subcategory))throw Error('請先選擇子分類。');
   id='local-'+crypto.randomUUID();
   next.products.push({id,name,placements:[{category,subcategory}]});
  }
  const builder={...state.builder,dishOrder:product?state.builder.dishOrder:[...state.builder.dishOrder,id],
   dishOverrides:{...state.builder.dishOverrides,[id]:{...state.builder.dishOverrides?.[id],name,desc}}};
  delete next.names[id];
  let cards=state.mealCards;
  const previousOptions=product?.options.map(option=>({name:option.name,price:window.getDishPrice(product,option)}));
  const nextOptions=options??previousOptions??[{name:'標準份量',price:null}];
  const optionsChanged=product&&options&&(nextOptions.length!==previousOptions.length||
   nextOptions.some((option,index)=>option.name!==previousOptions[index]?.name||option.price!==previousOptions[index]?.price));
  if(image!==undefined||!product||optionsChanged){
   const card=window.RestoMealEditor.validate({
    ...cards?.[id],cardSize:product?.cardSize||'medium',image:image??product?.localImage??'',
    placements:product?.placements||[{category,subcategory}],
    options:nextOptions,
   });
   if(optionsChanged)window.RestoMealEditor.assertCartOptions(state.cart,product,card.options);
   cards={...cards,[id]:card};
  }
  commit(next,builder,cards);
  return id;
 }
 function deleteCard(id){
  const product=menu.find(item=>item.id===id);
  if(!product)throw Error('找不到要刪除的餐點。');
  if(state.cart?.some(entry=>entry.id===id))throw Error('這道餐點已在點餐單中，請先從點餐單移除。');
  if(!window.confirm('要從菜單刪除「'+product.name+'」嗎？'))return false;
  const next=snapshot();
  next.products=next.products.filter(item=>item.id!==id);
  next.deletedProducts.push(id);
  delete next.names[id];
  const builder=structuredClone(state.builder);
  builder.dishOrder=builder.dishOrder.filter(dishId=>dishId!==id);
  delete builder.dishOverrides[id];
  if(builder.content?.hero_editorial?.mealId===id)delete builder.content.hero_editorial.mealId;
  const cards={...state.mealCards};
  delete cards[id];
  commit(next,builder,cards);
  return true;
 }
 function run(fn){try{fn()}catch(e){const el=document.querySelector('#taxonomy-status');if(el)el.textContent=e.name==='QuotaExceededError'?'儲存空間不足，變更未套用。':e.message}}
 function options(items,current){return items.map(x=>'<option value="'+esc(x.key)+'" '+(x.key===current?'selected':'')+'>'+esc(x.name)+'</option>').join('')}
 function form(id,title,value,icon){return '<form id="'+id+'" class="taxonomy-form"><label>'+title+'<input name="name" required maxlength="40" value="'+esc(value||'')+'"></label>'+(icon?'<label>圖示<select name="icon">'+icons.map(i=>'<option value="'+esc(i)+'" '+(i===icon?'selected':'')+'>'+esc(window.RestoCategoryIcons?.label(i)||i)+'</option>').join('')+'</select></label>':'')+'<button class="btn secondary" type="submit">'+(id.includes('new')?'新增':'儲存')+'</button></form>'}
 function installCategoryOrder(data){const section=document.querySelector('.taxonomy-editor section'),anchor=section?.querySelector('label');if(!section||!anchor)return;const note=document.createElement('p');note.className='small';note.textContent='用上下按鈕調整主要分類順序；儲存後首頁菜單同步，分類穩定 ID 與數量不變。';const list=document.createElement('div');list.className='taxonomy-category-order';for(const [index,item] of data.categories.entries()){const row=document.createElement('div');row.classList.toggle('is-current',item.key===cat);const select=document.createElement('button');select.type='button';select.className='taxonomy-category-select';select.dataset.categorySelect=item.key;select.setAttribute('aria-pressed',String(item.key===cat));const icon=document.createElement('span');icon.setAttribute('aria-hidden','true');icon.innerHTML=window.categoryIcon?.(item.key)||esc(item.icon);select.append(icon,document.createTextNode(item.name));select.onclick=()=>{cat=item.key;sub='';open()};const moves=document.createElement('div');for(const [direction,label] of [[-1,'上移'],[1,'下移']]){const button=document.createElement('button');button.type='button';button.textContent=direction<0?'↑':'↓';button.disabled=direction<0?index===0:index===data.categories.length-1;button.setAttribute('aria-label',label+item.name);button.onclick=()=>run(()=>{const next=snapshot(),from=next.categories.findIndex(value=>value.key===item.key),to=from+direction;if(from<0||to<0||to>=next.categories.length)return;[next.categories[from],next.categories[to]]=[next.categories[to],next.categories[from]];commit(next);open()});moves.append(button)}row.append(select,moves);list.append(row)}section.insertBefore(note,anchor);section.insertBefore(list,anchor);}
 function open(){const data=snapshot();if(!data.categories.some(c=>c.key===cat))cat=data.categories[0]?.key||'';const c=data.categories.find(c=>c.key===cat);if(!c?.subcategories.some(s=>s.key===sub))sub=c?.subcategories[0]?.key||'';const s=c?.subcategories.find(s=>s.key===sub);const products=menu.filter(p=>p.placements.some(x=>x.category===cat&&x.subcategory===sub));
 openSheet('<div class="sheet-head"><div class="eyebrow">LOCAL MENU EDITOR</div><h2>分類與商品管理</h2><p>大類 → 子分類 → 商品連動。僅儲存在此瀏覽器，不會同步至伺服器；訂單紀錄與商品編號保留。</p></div><div class="taxonomy-editor"><section><h3>1. 大分類</h3><label>選擇大分類<select id="taxonomy-category">'+options(data.categories,cat)+'</select></label>'+ (c?form('taxonomy-edit-category','分類名稱',c.name,c.icon):'')+form('taxonomy-new-category','新增大分類','','🍽️')+'</section><section><h3>2. 子分類</h3><label>選擇子分類<select id="taxonomy-subcategory">'+options(c?.subcategories||[],sub)+'</select></label>'+(s?form('taxonomy-edit-subcategory','子分類名稱',s.name):'')+(c?form('taxonomy-new-subcategory','新增子分類',''):'')+'</section><section><h3>3. '+esc(c?.name||'')+' ／ '+esc(s?.name||'請先新增子分類')+'</h3>'+(s?'<form id="taxonomy-new-product" class="taxonomy-form"><label>新增商品名稱<input name="name" maxlength="60" required></label><label>價格 NT$<input name="price" type="number" min="1" max="100000" step="1" inputmode="numeric" placeholder="待設定"></label><button type="submit" class="btn primary">新增商品</button></form>':'')+'<div class="taxonomy-products">'+products.map(p=>'<div><strong>'+esc(p.name)+'</strong><button type="button" class="btn secondary" data-rename-product="'+esc(p.id)+'">改名</button><button type="button" class="btn secondary" data-edit-product="'+esc(p.id)+'">'+(p.skewer?'圖片／串燒設定':'圖片／份量／價格')+'</button></div>').join('')+'</div>'+(products.length?'':'<p>此子分類尚無商品。</p>')+'</section><p id="taxonomy-status" role="status" aria-live="polite"></p></div>');
 installCategoryOrder(data);document.querySelector('#taxonomy-category').onchange=e=>{cat=e.target.value;sub='';open()};document.querySelector('#taxonomy-subcategory').onchange=e=>{sub=e.target.value;open()};
 function bind(id,fn){const el=document.getElementById(id);if(el)el.onsubmit=e=>{e.preventDefault();run(()=>{const next=snapshot();fn(next,el.elements);commit(next);open()})}}
 bind('taxonomy-edit-category',(d,f)=>{Object.assign(d.categories.find(x=>x.key===cat),{name:f.name.value.trim(),icon:f.icon.value})});
 bind('taxonomy-new-category',(d,f)=>{const key=f.name.value.trim();if(d.categories.some(x=>x.key===key))throw Error('分類已存在');d.categories.push({key,name:key,icon:f.icon.value,subcategories:[]});cat=key;sub=''});
 bind('taxonomy-edit-subcategory',(d,f)=>{d.categories.find(x=>x.key===cat).subcategories.find(x=>x.key===sub).name=f.name.value.trim()});
 bind('taxonomy-new-subcategory',(d,f)=>{const key=f.name.value.trim(),c=d.categories.find(x=>x.key===cat);if(c.subcategories.some(x=>x.key===key))throw Error('子分類已存在');c.subcategories.push({key,name:key});sub=key});
 const newProduct=document.getElementById('taxonomy-new-product');
 if(newProduct)newProduct.onsubmit=event=>{
  event.preventDefault();
  run(()=>{
   const price=newProduct.elements.price.value;
   const id=saveCard({category:cat,subcategory:sub,name:newProduct.elements.name.value,
    options:[{name:'標準份量',price:price===''?null:Number(price)}]});
   window.mealEditor.open(id,{onReturn:open});
  });
 };
 document.querySelectorAll('[data-edit-product]').forEach(b=>b.onclick=()=>{const id=b.dataset.editProduct;const p=menu.find(p=>p.id===id);if(p?.skewer&&window.skewers)window.skewers.open(id);else window.mealEditor.open(id)});
 document.querySelectorAll('[data-rename-product]').forEach(b=>b.onclick=()=>rename(b.dataset.renameProduct));
 }
 function rename(id){const p=menu.find(p=>p.id===id);openSheet('<h2>修改商品名稱</h2><form id="taxonomy-rename-product" class="taxonomy-form"><label>商品名稱<input name="name" maxlength="60" required value="'+esc(p.name)+'"></label><button type="submit" class="btn primary">儲存</button><button id="taxonomy-back" type="button" class="btn secondary">取消</button></form><p id="taxonomy-status" role="status"></p>');document.querySelector('#taxonomy-back').onclick=open;document.querySelector('#taxonomy-rename-product').onsubmit=e=>{e.preventDefault();run(()=>{const d=snapshot();const name=e.target.elements.name.value.trim();if(!valid(name,60))throw Error('餐點名稱最多 60 字');if(state.builder){const builder={...state.builder,dishOverrides:{...state.builder.dishOverrides,[id]:{...state.builder.dishOverrides[id],name}}};delete d.names[id];commit(d,builder)}else{d.names[id]=name;commit(d)};open()})}}
 function reorderCategory(key,position){
  let changed=false;
  run(()=>{
   const next=snapshot(),from=next.categories.findIndex(value=>value.key===key);
   if(from<0||!Number.isInteger(position)||position<0||position>=next.categories.length||from===position)return;
   const [category]=next.categories.splice(from,1);
   next.categories.splice(position,0,category);
   commit(next);
   changed=true;
  });
  return changed;
 }
 function moveCategory(key,delta){
  const from=snapshot().categories.findIndex(value=>value.key===key);
  return from>=0&&[-1,1].includes(delta)&&reorderCategory(key,from+delta);
 }
 return {open,moveCategory,reorderCategory,saveCard,deleteCard};
}
window.RestoCategoryEditor={create,applySaved,validate,migrateNames,resolvePlacement,originalName:id=>originalNames.get(id)};
})();


/* v1.4.9 isolated QA overlay. Never load on a production host. */
(() => {
'use strict';
if(window.COFFEE_STAGE !== true)return;
const menu=window.RESTAURANT_MENU, original=window.getDishPrice;
if(!Array.isArray(menu)||typeof original!=='function')return;
const key='chaoxi.v149.test-menu.v1';
let edits={};try{edits=JSON.parse(localStorage.getItem(key)||'{}')}catch{}
const hash=s=>Array.from(s).reduce((a,c)=>(Math.imul(a,31)+c.charCodeAt(0))>>>0,149);
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fallback=p=>p.combo?299:p.skewer?60:100;
const missing=new Set();
for(const p of menu)for(const o of p.options||[])if(original(p,o)==null)missing.add(p.id+'|'+o.name);
function price(p,o=p.options[0]){
const k=p.id+'|'+o.name,real=original(p,o);
if(real!=null)return real;
const v=edits[k]?.price;return Number.isSafeInteger(v)&&v>0?v:fallback(p);
}
window.getDishPrice=price;
const packages=Object.fromEntries(menu.filter(p=>p.bundleItems).map(p=>[p.id,{
 people:p.bundlePeople,proposal:window.menuBundleItems(p).map(({name,quantity})=>name+' × '+quantity).join('、')
}]));
function details(p){const sample=window.ChaoxiMenuExamples.sample(p),v=edits[p.id]||{};return {id:p.id,name:p.name,existingDescription:p.desc||'',dataStatus:'test-example-unverified',ingredientsStatus:'未經店家確認',ingredients:v.ingredients||sample.ingredients,taste:v.taste||sample.taste,pitch:v.pitch||sample.pitch,allergens:sample.allergens,notice:sample.notice,packageProposal:packages[p.id]?.proposal||null};}
const sales=menu.map(p=>({dishId:p.id,units:20+hash(p.id)%181,source:'simulated',period:'2026-11-01/2026-11-14'}));
function top(category,allowedIds=null){
return menu.filter(p=>p.available!==false&&!p.candidate&&(!allowedIds||allowedIds.includes(p.id))&&(p.cat===category||p.placements?.some(x=>x.category===category)||!category))
.map(p=>({p,units:sales.find(s=>s.dishId===p.id).units})).sort((a,b)=>b.units-a.units||a.p.id.localeCompare(b.p.id)).slice(0,5).map(x=>({id:x.p.id,name:x.p.name}));
}
function context(category){const items=top(category);return {source:'simulated',uiDisclosureRequired:true,category,topFive:items,spokenReply:items.length?items.map(x=>x.name).join('、')+'。您想看哪一道？':'這個分類目前沒有可推薦的餐點。',instructions:'依指定分類只說前五名餐點名稱，不說銷售數量。不宣稱真實熱銷；模擬來源由介面持續標示。指定分類或餐點先開頁，opened後才介紹，不再詢問是否開頁；主動建議只描述待顧客選菜，不問是否開頁或加車。沒有導航工具時不可宣稱已開啟。食材未經店家核實，不作過敏原或供應承諾。',details:items.map(x=>details(menu.find(p=>p.id===x.id)))};}
function save(id,value){const next={...edits,[id]:{...edits[id],...value}};localStorage.setItem(key,JSON.stringify(next));edits=next;window.dispatchEvent(new Event('chaoxi-menu-context-change'));}
window.ChaoxiTestMenu={version:'1.5.6-test-examples',sales,missingPrices:[...missing],details,top,context,save,packages,priceSource:(p,o=p.options[0])=>original(p,o)==null?'provisional-test':'existing'};
function exportDescriptions(){const data={schema:'chaoxi.menu-test-descriptions.v1',notice:window.ChaoxiMenuExamples.notice,items:menu.map(p=>{const d=details(p);return {id:p.id,name:p.name,ingredients:d.ingredients,taste:d.taste,pitch:d.pitch};})};const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='chaoxi-menu-test-descriptions.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function importDescriptions(text){if(text.length>1000000)throw Error('檔案超過1MB。');const rows=window.ChaoxiMenuExamples.validateImport(JSON.parse(text));const next={...edits};for(const row of rows){const {id,...v}=row;next[id]={...next[id],...v};}localStorage.setItem(key,JSON.stringify(next));edits=next;window.dispatchEvent(new Event('chaoxi-menu-context-change'));return rows.length;}
window.ChaoxiTestMenu.importDescriptions=importDescriptions;
function panel(){
const d=document.createElement('dialog');d.innerHTML='<form method="dialog"><button>關閉</button></form><h2>測試餐點資料編輯</h2><p>僅此瀏覽器測試資料；不寫入正式訂單或售價。原管理端調價仍優先。</p><select id="qa-dish">'+menu.map(p=>'<option value="'+escape(p.id)+'">'+escape(p.name)+'</option>').join('')+'</select><div id="qa-fields"></div>';
document.body.append(d);
const select=d.querySelector('select'),fields=d.querySelector('#qa-fields');
const help=document.createElement('p');help.textContent='全 '+menu.length+' 道均有示範。僅儲存在此瀏覽器測試草稿，不是跨裝置雲端保存。匯入只更新已存在餐點ID；不新增商品、不改售價。所有內容仍標為未確認，不能作食材或過敏安全依據。';d.append(help);
const out=document.createElement('button');out.type='button';out.textContent='下載全部餐點說明JSON模板';out.onclick=exportDescriptions;d.append(out);
const input=document.createElement('textarea');input.setAttribute('aria-label','餐點說明JSON匯入');input.placeholder='貼上JSON模板，先驗證再匯入';input.maxLength=1000000;d.append(input);
const file=document.createElement('input');file.type='file';file.accept='.json,application/json';file.setAttribute('aria-label','選擇餐點說明JSON檔');file.onchange=async()=>{const f=file.files[0];if(!f)return;if(f.size>1000000){message.textContent='檔案超過1MB，未讀取。';return;}input.value=await f.text();message.textContent='檔案已讀取，請先驗證。';};d.append(file);
const message=document.createElement('p');message.setAttribute('role','status');d.append(message);
for(const [label,apply]of [['驗證JSON',false],['匯入說明至測試草稿',true]]){const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=()=>{try{const count=apply?importDescriptions(input.value):window.ChaoxiMenuExamples.validateImport(JSON.parse(input.value)).length;message.textContent=(apply?'已匯入 ':'驗證通過 ')+count+' 筆（測試範例，未經店家確認）。'+(apply?'請重新啟動語音。':'');if(apply)load();}catch(e){message.textContent='未匯入：'+e.message;}};d.append(b);}
function load(){const p=menu.find(x=>x.id===select.value),v=details(p);fields.innerHTML='<p>原描述：'+escape(v.existingDescription)+'</p>'+p.options.map((o,i)=>'<label>'+escape(o.name)+'<input data-option="'+i+'" type="number" min="1" step="1" value="'+price(p,o)+'" '+(!missing.has(p.id+'|'+o.name)?'disabled':'')+'></label>').join('')+'<p>食材補充（未核實）：</p><textarea id="qa-ingredients" aria-label="測試食材說明" maxlength="600"></textarea><p>口味示範（非實際辣度）：</p><textarea id="qa-taste" aria-label="測試口味說明" maxlength="600"></textarea><p>親切介紹：</p><textarea id="qa-pitch" aria-label="測試推介文字" maxlength="600"></textarea><p>'+escape(v.packageProposal||'')+'</p><button type="button" id="qa-save">儲存本機測試資料</button>';fields.querySelector('#qa-ingredients').value=v.ingredients;fields.querySelector('#qa-taste').value=v.taste;fields.querySelector('#qa-pitch').value=v.pitch;fields.querySelector('#qa-save').onclick=()=>{for(const input of fields.querySelectorAll('input:not(:disabled)')){const n=Number(input.value);if(!Number.isSafeInteger(n)||n<=0){alert('請輸入大於零的整數');return;}}
for(const input of fields.querySelectorAll('input:not(:disabled)'))save(p.id+'|'+p.options[Number(input.dataset.option)].name,{price:Number(input.value)});
save(p.id,{ingredients:fields.querySelector('#qa-ingredients').value,taste:fields.querySelector('#qa-taste').value,pitch:fields.querySelector('#qa-pitch').value});if(typeof window.render==='function')window.render();};}
select.onchange=load;load();d.addEventListener('close',()=>d.remove());d.showModal();
}
window.ChaoxiTestMenu.openEditor=panel;
function mount(){const banner=document.createElement('details');banner.id='chaoxi-qa-disclosure';banner.textContent='測試環境：銷量與缺價補值僅供測試。食材資訊須店家確認。';const summary=document.createElement('summary');summary.textContent='測試資料設定與來源';banner.prepend(summary);const b=document.createElement('button');b.textContent='編輯測試資料';b.onclick=panel;banner.append(b);document.querySelector('#voice-a-test')?.append(banner);
const style=document.createElement('style');style.textContent='#chaoxi-qa-disclosure{background:#fff1cc;color:#523000;padding:10px;font:14px sans-serif}#qa-fields label{display:block}#qa-fields textarea{display:block;width:95%;min-height:70px}';document.head.append(style);
if(typeof window.render==='function')window.render();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount);else mount();
})();

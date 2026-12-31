(function(global){
'use strict';
const fields=[['item','品項'],['category','分類'],['quantity','耗損數量'],['occurredAt','耗損日期'],['reason','原因／備註'],['amount','耗損金額'],['purchasedAt','購買日期']];
const fieldIds=fields.map(([id])=>id);
const defaults=Object.freeze({order:fieldIds,visible:{item:true,category:true,quantity:true,occurredAt:true,reason:true,amount:false,purchasedAt:false}});
const safe=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const key=store=>'jiaen-coffee.merchant-waste.v1.'+store;
const prefsKey=store=>'jiaen-coffee.merchant-waste.fields.v1.'+store;
const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Taipei'});
const validDate=date=>/^\d{4}-\d\d-\d\d$/.test(date)&&Number.isFinite(Date.parse(date))&&new Date(date).toISOString().slice(0,10)===date;
const periods={day:'日',week:'週',month:'月',quarter:'季',year:'年'};
function periodKey(date,period){
 if(!validDate(date))return null;
 if(period==='day')return date;
 if(period==='month')return date.slice(0,7);
 if(period==='quarter')return date.slice(0,4)+' Q'+(Math.floor((Number(date.slice(5,7))-1)/3)+1);
 if(period==='year')return date.slice(0,4);
 const day=new Date(date+'T00:00:00Z');day.setUTCDate(day.getUTCDate()-(day.getUTCDay()+6)%7);
 return day.toISOString().slice(0,10);
}
function statistics(rows,period){
 const groups=new Map();
 for(const row of rows){const key=periodKey(row.occurredAt,period);if(!key)continue;
  const group=groups.get(key)||{period:key,count:0,quantity:0,amount:0,days:new Map()};
  group.count++;group.quantity+=Number(row.quantity)||0;group.amount+=Number(row.amount)||0;groups.set(key,group);
  if(period==='week'){const daily=group.days.get(row.occurredAt)||{period:row.occurredAt,count:0,amount:0};daily.count++;daily.amount+=Number(row.amount)||0;group.days.set(row.occurredAt,daily);}
 }
 return [...groups.values()].sort((a,b)=>b.period.localeCompare(a.period)).map(group=>{
  if(period!=='week')return group;
  const end=new Date(group.period+'T00:00:00Z');end.setUTCDate(end.getUTCDate()+6);
  return {...group,period:group.period+'～'+end.toISOString().slice(0,10),days:[...group.days.values()].sort((a,b)=>a.period.localeCompare(b.period))};
 });
}
function excelXml(value){return safe(value).replace(/&apos;/g,'&#39;');}
function xlsx(rows,period){
 const encode=new TextEncoder(),parts=[];let offset=0;
 const u16=value=>[value&255,value>>>8&255],u32=value=>[value&255,value>>>8&255,value>>>16&255,value>>>24&255];
 const crc32=bytes=>{let crc=-1;for(const byte of bytes){crc^=byte;for(let i=0;i<8;i++)crc=crc>>>1^(crc&1?0xedb88320:0);}return (crc^-1)>>>0;};
 const files=[];
 const add=(name,content)=>{const nameBytes=encode.encode(name),bytes=encode.encode(content),crc=crc32(bytes),start=offset;
  const local=Uint8Array.from([...u32(0x04034b50),...u16(20),...u16(0),...u16(0),...u16(0),...u16(0),...u32(crc),...u32(bytes.length),...u32(bytes.length),...u16(nameBytes.length),...u16(0)]);
  parts.push(local,nameBytes,bytes);offset+=local.length+nameBytes.length+bytes.length;files.push({nameBytes,bytes,crc,start});};
 const sheet=(headers,data)=>'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'+[headers,...data].map((values,index)=>'<row r="'+(index+1)+'">'+values.map(value=>typeof value==='number'&&Number.isFinite(value)?'<c><v>'+value+'</v></c>':'<c t="inlineStr"><is><t>'+excelXml(value)+'</t></is></c>').join('')+'</row>').join('')+'</sheetData></worksheet>';
 add('[Content_Types].xml','<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>');
 add('_rels/.rels','<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>');
 add('xl/workbook.xml','<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="耗損統計" sheetId="1" r:id="rId1"/><sheet name="耗損明細" sheetId="2" r:id="rId2"/></sheets></workbook>');
 add('xl/_rels/workbook.xml.rels','<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/></Relationships>');
 add('xl/worksheets/sheet1.xml',sheet(['期間（'+periods[period]+'）','紀錄筆數','耗損數量（不同單位不合計）','耗損金額（NT$）'],statistics(rows,period).flatMap(group=>[[group.period,group.count,'',group.amount],...(period==='week'?group.days.map(day=>['  '+day.period,day.count,'',day.amount]):[])])));
 add('xl/worksheets/sheet2.xml',sheet(['耗損日期','品項','類型','分類','耗損數量','單位','庫存單價（NT$）','耗損金額（NT$）','購買日期','原因／備註'],rows.map(row=>[row.occurredAt,row.item,row.kind==='ingredient'?'食材':'店內用品',row.category,Number(row.quantity)||0,row.unit,Number(row.unitPrice)||0,Number(row.amount)||0,row.purchasedAt||'',row.reason||''])));
 const centralStart=offset;
 for(const file of files){const header=Uint8Array.from([...u32(0x02014b50),...u16(20),...u16(20),...u16(0),...u16(0),...u16(0),...u16(0),...u32(file.crc),...u32(file.bytes.length),...u32(file.bytes.length),...u16(file.nameBytes.length),...u16(0),...u16(0),...u16(0),...u16(0),...u32(0),...u32(file.start)]);parts.push(header,file.nameBytes);offset+=header.length+file.nameBytes.length;}
 parts.push(Uint8Array.from([...u32(0x06054b50),...u16(0),...u16(0),...u16(files.length),...u16(files.length),...u32(offset-centralStart),...u32(centralStart),...u16(0)]));
 return new Blob(parts,{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}
function read(store){try{const rows=JSON.parse(global.localStorage.getItem(key(store)));return Array.isArray(rows)?rows:[];}catch{return [];}}
function readPrefs(store){
 try{
  const saved=JSON.parse(global.localStorage.getItem(prefsKey(store)));
  const order=[...new Set(Array.isArray(saved?.order)?saved.order.filter(id=>fieldIds.includes(id)):[])];
  return {order:[...order,...fieldIds.filter(id=>!order.includes(id))],visible:Object.fromEntries(fieldIds.map(id=>[id,typeof saved?.visible?.[id]==='boolean'?saved.visible[id]:defaults.visible[id]]))};
 }catch{return {order:[...fieldIds],visible:{...defaults.visible}};}
}
function validate(input,inventory){
 const product=inventory.find(item=>item.id===String(input.itemId||''));
 const quantity=Number(input.quantity),occurredAt=String(input.occurredAt||''),purchasedAt=String(input.purchasedAt||'');
 const reason=String(input.reason||'').trim();
 if(!product||!Number.isSafeInteger(quantity)||quantity<=0||quantity>1000000||!Number.isSafeInteger(product.price)||product.price<0||
  !validDate(occurredAt)||occurredAt>today()||(purchasedAt&&(!validDate(purchasedAt)||purchasedAt>occurredAt))||reason.length>160)return null;
 const amount=Math.round(product.price*quantity);
 if(!Number.isSafeInteger(amount)||amount>100000000)return null;
 return {id:global.crypto?.randomUUID?.()||String(Date.now()),itemId:product.id,kind:product.kind,category:product.category,item:product.name,quantity,unit:product.unit,unitPrice:product.price,amount,purchasedAt,occurredAt,reason,createdAt:new Date().toISOString()};
}
function mount(root,store='jiaen-coffee'){
 if(!root)return;
 let rows=read(store),prefs=readPrefs(store),kind='ingredient',period='month',message='',fieldSettingsOpen=false,drag=null;
 const inventory=global.CoffeeMerchantProcurement?.wasteInventoryItems?.()||[];
 const money=value=>'NT$'+Number(value||0).toLocaleString('zh-TW');
 const available=()=>inventory.filter(item=>item.kind===kind);
 function storePrefs(){try{global.localStorage.setItem(prefsKey(store),JSON.stringify(prefs));}catch{message='欄位設定無法儲存到此瀏覽器。';}}
 function details(form){
  const product=inventory.find(item=>item.id===form.elements.itemId.value);
  const info=root.querySelector('[data-waste-product-info]');
  if(info)info.textContent=product?product.category+' · '+money(product.price)+'／'+product.unit+' · 現有 '+product.stock+product.unit:'請先選擇庫存品項';
  const amount=root.querySelector('[data-waste-amount-value]');
  if(amount)amount.textContent=product&&Number(form.elements.quantity.value)>0?money(Math.round(product.price*Number(form.elements.quantity.value))):'—';
  const received=root.querySelector('[data-waste-last-received]');
  if(received)received.textContent=product?'最近進貨：'+(product.lastReceivedAt?new Date(product.lastReceivedAt).toLocaleDateString('zh-TW',{timeZone:'Asia/Taipei'}):'尚無可查日期'):'最近進貨：請先選擇品項';
 }
 function render(savedForm){
  const total=rows.reduce((sum,row)=>sum+(Number(row.amount)||0),0);
  const summary=statistics(rows,period);
  const itemOptions=available().map(item=>'<option value="'+safe(item.id)+'">'+safe(item.name)+'</option>').join('');
  root.innerHTML='<div class="ma-waste-toolbar"><h2>耗損登記</h2><button type="button" class="ma-waste-tool" data-waste-fields-toggle aria-label="欄位設定" title="欄位設定" aria-expanded="'+fieldSettingsOpen+'" aria-controls="ma-waste-fields">'+
   '<svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/><circle cx="9" cy="7" r="2" fill="currentColor" stroke="none"/><circle cx="15" cy="12" r="2" fill="currentColor" stroke="none"/><circle cx="11" cy="17" r="2" fill="currentColor" stroke="none"/></svg></button>'+
   '<label class="ma-waste-period"><span class="ma-sr-only">檢視期間</span><select data-waste-period aria-label="檢視期間">'+Object.entries(periods).map(([id,label])=>'<option value="'+id+'"'+(period===id?' selected':'')+'>'+label+'</option>').join('')+'</select></label>'+
   '<button type="button" class="ma-waste-tool" data-waste-export aria-label="下載 Excel 統計與明細" title="下載 Excel 統計與明細"'+(rows.length?'':' disabled')+'><svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12m-4-4 4 4 4-4M4 17v3h16v-3"/></svg></button></div>'+
   '<section id="ma-waste-fields" data-waste-fields class="ma-waste-filter" aria-label="欄位設定"'+(fieldSettingsOpen?'':' hidden')+'><p>勾選要顯示的欄位；拖曳把手或使用箭頭調整紀錄欄位順序。</p><div class="ma-waste-field-list">'+prefs.order.map((id,index)=>{
    const label=fields.find(([key])=>key===id)[1];
    return '<div data-waste-row="'+id+'"><button type="button" class="ma-waste-drag" data-waste-drag="'+id+'" aria-label="拖曳 '+label+' 調整順序" title="拖曳排序">⠿</button><label><input type="checkbox" role="switch" data-waste-visible="'+id+'"'+(prefs.visible[id]?' checked':'')+'> '+label+'</label><button type="button" data-waste-move="'+id+'" data-direction="-1" aria-label="'+label+' 上移" title="上移"'+(index===0?' disabled':'')+'>↑</button><button type="button" data-waste-move="'+id+'" data-direction="1" aria-label="'+label+' 下移" title="下移"'+(index===prefs.order.length-1?' disabled':'')+'>↓</button></div>';
   }).join('')+'</div></section>'+
   '<form class="ma-waste-form" data-waste-form><label>類型<select name="kind" data-waste-kind><option value="ingredient"'+(kind==='ingredient'?' selected':'')+'>食材</option><option value="supply"'+(kind==='supply'?' selected':'')+'>店內用品</option></select></label>'+
   '<label>庫存品項<select name="itemId" required><option value="">請選擇</option>'+itemOptions+'</select></label>'+
   '<label>耗損數量<span class="ma-waste-quantity"><button type="button" data-waste-quantity="-1" aria-label="減少耗損數量">−</button><input name="quantity" type="number" min="1" max="1000000" step="1" inputmode="numeric" required><button type="button" data-waste-quantity="1" aria-label="增加耗損數量">＋</button></span></label>'+
   '<label>耗損日期<input name="occurredAt" type="date" value="'+today()+'" max="'+today()+'" required></label>'+
   '<p class="ma-waste-wide" data-waste-product-info>請先選擇庫存品項</p>'+
   (prefs.visible.amount?'<div class="ma-waste-computed">耗損金額 <strong data-waste-amount-value>—</strong><small>由庫存單價自動計算，無須填寫</small></div>':'')+
   (prefs.visible.purchasedAt?'<label>購買日期（選填）<input name="purchasedAt" type="date" max="'+today()+'"></label>':'')+
   '<label class="ma-waste-wide">原因／備註<input name="reason" maxlength="160" placeholder="選填，例如：過期、破損"></label>'+
   '<p class="ma-waste-wide ma-waste-last-received" data-waste-last-received></p>'+
   '<button type="submit">新增耗損紀錄</button></form><p role="status" class="ma-waste-status">'+safe(message)+'</p>'+
   '<div class="ma-waste-summary"><strong>已登記 '+rows.length+' 筆</strong>'+(prefs.visible.amount?'<strong>耗損金額 '+money(total)+'</strong>':'')+'</div>'+
   '<section class="ma-waste-report" aria-label="耗損統計"><div class="ma-waste-report-head"><h3>耗損統計</h3></div><div class="ma-waste-table-wrap"><table><thead><tr><th>期間</th><th>紀錄</th><th>耗損金額</th></tr></thead><tbody>'+summary.map(group=>'<tr><td>'+safe(group.period)+'</td><td>'+group.count+' 筆</td><td>'+money(group.amount)+'</td></tr>'+(period==='week'?group.days.map(day=>'<tr class="ma-waste-day"><td>↳ '+safe(day.period)+'</td><td>'+day.count+' 筆</td><td>'+money(day.amount)+'</td></tr>').join(''):'' )).join('')+(summary.length?'':'<tr><td colspan="3">尚無耗損紀錄</td></tr>')+'</tbody><tfoot><tr><th>合計</th><th>'+rows.length+' 筆</th><th>'+money(total)+'</th></tr></tfoot></table></div></section>'+
   '<div class="ma-waste-list">'+rows.map(row=>'<article>'+prefs.order.filter(id=>prefs.visible[id]).map(id=>{
    const label=fields.find(([key])=>key===id)[1];
    const value=id==='item'?row.item:id==='category'?(row.kind==='ingredient'?'食材':'店內用品')+'／'+row.category:id==='quantity'?row.quantity+row.unit:id==='amount'?money(row.amount):id==='purchasedAt'?(row.purchasedAt||'未記錄'):row[id]||'—';
    return '<div class="ma-waste-record-field" data-field="'+id+'"><span>'+label+'</span><strong>'+safe(value)+'</strong></div>';
   }).join('')+'</article>').join('')+(rows.length?'':'<p>尚無耗損紀錄。</p>')+'</div>';
  const form=root.querySelector('[data-waste-form]');
  if(savedForm){for(const [name,value] of savedForm)if(form.elements[name])form.elements[name].value=value;}
  details(form);
 }
 function capture(){return new FormData(root.querySelector('[data-waste-form]'));}
 root.addEventListener('change',event=>{
  const target=event.target;
  if(target.matches('[data-waste-visible]')){
   const values=capture();prefs.visible[target.dataset.wasteVisible]=target.checked;storePrefs();render(values);return;
  }
  if(target.matches('[data-waste-kind]')){kind=target.value;render();return;}
  if(target.matches('[data-waste-period]')){period=Object.hasOwn(periods,target.value)?target.value:'month';render(capture());return;}
  if(target.matches('[name="itemId"]'))details(target.form);
 });
 root.addEventListener('input',event=>{if(event.target.matches('[name="quantity"]'))details(event.target.form);});
 root.addEventListener('click',event=>{
  const quantityStep=event.target.closest('[data-waste-quantity]');
  if(quantityStep){const input=root.querySelector('[name="quantity"]'),current=Number(input.value)||0,delta=Number(quantityStep.dataset.wasteQuantity);input.value=String(Math.min(1000000,Math.max(1,Math.trunc(current)+delta)));details(input.form);return;}
  if(event.target.closest('[data-waste-fields-toggle]')){
   fieldSettingsOpen=!fieldSettingsOpen;
   root.querySelector('[data-waste-fields]').hidden=!fieldSettingsOpen;
   root.querySelector('[data-waste-fields-toggle]').setAttribute('aria-expanded',String(fieldSettingsOpen));
   return;
  }
  if(event.target.closest('[data-waste-export]')){const url=URL.createObjectURL(xlsx(rows,period)),link=document.createElement('a');link.href=url;link.download='耗損統計-'+period+'-'+today()+'.xlsx';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);return;}
  const target=event.target.closest('[data-waste-move]');if(!target)return;
  const from=prefs.order.indexOf(target.dataset.wasteMove),to=from+Number(target.dataset.direction);
  if(from<0||to<0||to>=prefs.order.length)return;
  const values=capture();[prefs.order[from],prefs.order[to]]=[prefs.order[to],prefs.order[from]];storePrefs();render(values);
 });
 function dragTarget(event){
  if(!drag)return;
  const over=document.elementFromPoint?.(event.clientX,event.clientY)?.closest('[data-waste-row]');
  for(const row of root.querySelectorAll('[data-waste-row]'))delete row.dataset.dropPosition;
  drag.target=over?.dataset.wasteRow||null;
  if(!over||drag.target===drag.id){drag.target=null;return;}
  const box=over.getBoundingClientRect();
  drag.before=!box.height||event.clientY<box.top+box.height/2;
  over.dataset.dropPosition=drag.before?'before':'after';
 }
 function clearDrag(){
  drag?.ghost.remove();
  for(const row of root.querySelectorAll('[data-waste-row]')){delete row.dataset.dropPosition;delete row.dataset.dragging;}
  drag=null;
 }
 root.addEventListener('pointerdown',event=>{
  const handle=event.target.closest('[data-waste-drag]');if(!handle||event.button!==0||drag)return;
  const row=handle.closest('[data-waste-row]'),ghost=document.createElement('div');
  ghost.className='ma-waste-drag-ghost';
  ghost.textContent='⠿ '+fields.find(([id])=>id===handle.dataset.wasteDrag)?.[1];
  document.body.append(ghost);
  drag={id:handle.dataset.wasteDrag,pointerId:event.pointerId,ghost,target:null,before:true};
  row.dataset.dragging='';
  ghost.style.left=event.clientX+12+'px';ghost.style.top=event.clientY+12+'px';
  handle.setPointerCapture?.(event.pointerId);
 });
 root.addEventListener('pointermove',event=>{
  if(!drag||event.pointerId!==drag.pointerId)return;
  drag.ghost.style.left=event.clientX+12+'px';drag.ghost.style.top=event.clientY+12+'px';
  dragTarget(event);
 });
 root.addEventListener('pointerup',event=>{
  if(!drag||event.pointerId!==drag.pointerId)return;
  dragTarget(event);
  const {id,target,before}=drag,from=prefs.order.indexOf(id);
  clearDrag();
  if(from<0||!target)return;
  const values=capture(),next=[...prefs.order];
  next.splice(from,1);
  const index=next.indexOf(target);
  if(index<0)return;
  next.splice(index+(before?0:1),0,id);
  if(next.join('|')===prefs.order.join('|'))return;
  prefs.order=next;storePrefs();render(values);
 });
 root.addEventListener('pointercancel',clearDrag);
 root.addEventListener('submit',event=>{
  const form=event.target.closest('[data-waste-form]');if(!form)return;event.preventDefault();
  const record=validate(Object.fromEntries(new FormData(form)),inventory);
  if(!record){message='請選擇庫存品項並檢查數量與日期；購買日不可晚於耗損日。';render(new FormData(form));return;}
  const next=[record,...rows].slice(0,500);
  try{global.localStorage.setItem(key(store),JSON.stringify(next));rows=next;message='已新增耗損紀錄。';render();}catch{message='此瀏覽器無法儲存耗損紀錄。';root.querySelector('.ma-waste-status').textContent=message;}
 });
 render();
}
global.CoffeeMerchantWaste=Object.freeze({mount,validate,read,readPrefs,statistics,xlsx});
})(window);


import {layers,preferences,configure,downloadPack,packStatus} from './regional.mjs';
const host=document.querySelector('#regional-settings');
let statusSequence=0;
let saveMessage='開關會保存在此瀏覽器；關閉主分類時，子分類暫停使用。';
const saved=value=>{saveMessage=value===false?'設定本次有效，但此瀏覽器無法保存；重新整理後可能還原。':'設定已保存於此瀏覽器。';};
function el(tag,text){const e=document.createElement(tag);if(text)e.textContent=text;return e;}
async function mount(){
 const p=preferences();host.replaceChildren();
 const heading=el('h3','語音功能分類／區域資訊包');host.append(heading);const settingStatus=el('p',saveMessage);settingStatus.setAttribute('role','status');settingStatus.dataset.settingStatus='';host.append(settingStatus);
 const branch=el('input');branch.value=p.branch;branch.maxLength=64;branch.setAttribute('aria-label','分店識別名稱');
 branch.onchange=()=>{if(!/^[a-zA-Z0-9_-]{1,64}$/.test(branch.value)){branch.value=p.branch;return;}saved(configure({branch:branch.value}));settingStatus.textContent=saveMessage;refresh();};
 const region=el('select');for(const [id,name] of [['tainan','臺南市']]){const o=el('option',name);o.value=id;region.append(o);}region.value=p.region;
 region.onchange=()=>{saved(configure({region:region.value}));settingStatus.textContent=saveMessage;refresh();};
 host.append(el('label','分店識別（資料隔離）'),branch,el('label','地區'),region);
 for(const [group,definition]of Object.entries(layers)){
  const fs=el('fieldset'),legend=el('legend',definition.label);fs.append(legend);
  const toggle=(id,label,parentEnabled=true)=>{
   const l=el('label'),c=el('input'),caption=el('span',label),state=el('span');l.className='cq-toggle-row';
   c.type='checkbox';c.className='cq-toggle';c.id='regional-toggle-'+id.replaceAll('.','-');c.setAttribute('role','switch');c.setAttribute('aria-label',label);
   // Keep saved child preferences, but show effective OFF while its parent is off.
   c.checked=parentEnabled&&p.enabled.includes(id);c.disabled=!parentEnabled;c.setAttribute('aria-checked',String(c.checked));
   state.className='cq-toggle-state';state.textContent=c.checked?'ON':'OFF';state.setAttribute('aria-hidden','true');
   c.onchange=()=>{const next=new Set(preferences().enabled);c.checked?next.add(id):next.delete(id);saved(configure({enabled:[...next]}));mount();document.getElementById(c.id)?.focus({preventScroll:true});};
   l.append(caption,c,state);if(!parentEnabled)l.append(el('small','主分類已關閉'));return l;
  };
  fs.append(toggle(group,'啟用'+definition.label+'類'));
  for(const[id,label]of Object.entries(definition.children))fs.append(toggle(group+'.'+id,label,p.enabled.includes(group)));
  host.append(fs);
 }
 const info=el('p');info.id='pack-status';info.setAttribute('role','status');
 const button=el('button','下載／更新已啟用分類資訊包');button.type='button';
 button.onclick=async()=>{button.disabled=true;try{const pack=await downloadPack();info.textContent='已下載 '+pack.records.length+' 筆，可離線查閱資料。';}catch(e){info.textContent=e.message;}finally{button.disabled=false;}};
 const note=el('p','下載／更新是一次性操作，不是自動下載開關。離線包只保存資料。OpenAI／Grok 即時語音仍需要網路。關閉分類後助理不得使用該分類。尚無資料的分類不會自動生成內容。');
 const search=el('input');search.placeholder='本機資料查詢（不使用 AI）';search.setAttribute('aria-label','搜尋已下載資料');const result=el('div');
 const searchButton=el('button','查詢離線包');searchButton.type='button';searchButton.onclick=async()=>{
  const {lookupInformation}=await import('./regional.mjs');result.replaceChildren();
  for(const cat of preferences().enabled.filter(x=>x.includes('.')&&x!=='food.menu')){
   const r=await lookupInformation(cat,search.value);if(r.records)for(const record of r.records){const block=el('p',record.name+'｜'+record.address+'｜'+record.description);result.append(block);}
  }
  if(!result.childElementCount)result.textContent='目前啟用的離線包沒有符合資料。';
 };
 host.append(button,info,note,search,searchButton,result);const credit=document.createElement('p');credit.textContent='官方快照：餐飲目錄、景點、商圈、旅宿、停車場、轉運站、圖書館。不代表即時庫存、營業、空位或班次；餐飲目錄不是本店菜單或食材證明。';const link=document.createElement('a');link.href='https://www.twtainan.net/zh-tw/openapipolicy/';link.textContent='資料授權及來源';link.target='_blank';link.rel='noopener';credit.append(link);host.append(credit);refresh();
}
async function refresh(){const sequence=++statusSequence;const s=await packStatus();if(sequence!==statusSequence)return;const e=document.querySelector('#pack-status');if(e)e.textContent=s.status==='ready'?'目前分店已存 '+s.count+' 筆，下載時間 '+s.downloadedAt:s.status==='storage_unavailable'?'本機資料儲存無法使用，離線包尚未可用。':'此分店尚未下載資料包。';}
mount();



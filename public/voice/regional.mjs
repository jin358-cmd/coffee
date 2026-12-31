
export const layers={
 food:{label:'食',children:{external:'外部餐飲目錄',menu:'本店餐點',chinese:'中餐',western:'西餐',japanese:'日本料理',korean:'韓國料理',international:'異國料理'}},
 clothing:{label:'衣',children:{shopping:'特色服飾與購物'}},
 lodging:{label:'住',children:{hotel:'旅館飯店',homestay:'特色民宿'}},
 transport:{label:'行',children:{transit:'大眾運輸',parking:'停車與交通'}},
 education:{label:'育',children:{culture:'文化與學習'}},
 leisure:{label:'樂',children:{attractions:'景點與旅遊'}}
};
const key='chaoxi.v15.regional.preferences';
const defaults={branch:'chaoxi-main',region:'tainan',enabled:['food','food.menu']};
let pref;try{pref={...defaults,...JSON.parse(localStorage.getItem(key)||'null')}}catch{pref={...defaults}};
const memory=new Map();
export function preferences(){return structuredClone(pref);}
export function configure(next){pref={...pref,...next};let saved=true;try{localStorage.setItem(key,JSON.stringify(pref))}catch{saved=false}window.dispatchEvent(new Event('chaoxi-layer-change'));return saved;}
function db(){return new Promise((resolve,reject)=>{const r=indexedDB.open('chaoxi-v15-information',1);r.onupgradeneeded=()=>r.result.createObjectStore('packs');r.onerror=()=>reject(r.error);r.onsuccess=()=>resolve(r.result);});}
async function readPack(){const id=pref.branch+':'+pref.region;if(memory.has(id))return memory.get(id);const d=await db();return new Promise((resolve,reject)=>{const tx=d.transaction('packs');const r=tx.objectStore('packs').get(id);r.onsuccess=()=>{memory.set(id,r.result);resolve(r.result)};r.onerror=()=>reject(r.error);tx.oncomplete=()=>d.close();});}
export async function downloadPack(){
 if(!navigator.onLine)throw new Error('目前離線，請連線後下載資訊包。');
 const {region,branch}=pref;
 const enabled=pref.enabled.slice();
 const response=await fetch('/data/'+region+'.json',{cache:'no-cache'});
 if(!response.ok)throw new Error('此區域尚未配置經核實的資料包。');
 const raw=await response.json();
 if(raw.region!==region||!Array.isArray(raw.records)||!raw.source)throw new Error('資料包格式無效。');
 const records=raw.records.filter(r=>enabled.includes(r.category)&&enabled.includes(r.category.split('.')[0]));
 const pack={...raw,records,branch,enabled,downloadedAt:new Date().toISOString()};
 const id=branch+':'+region,d=await db();
 await new Promise((resolve,reject)=>{const tx=d.transaction('packs','readwrite');tx.objectStore('packs').put(pack,id);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});
 d.close();memory.set(id,pack);return pack;
}
export async function packStatus(){try{const p=await readPack();return p?{status:'ready',count:p.records.length,downloadedAt:p.downloadedAt,source:p.source,attribution:p.attribution,license:p.license,enabled:p.enabled}:{status:'missing'}}catch{return{status:'storage_unavailable'}};}
export async function lookupInformation(category,query){
 const group=String(category||'').split('.')[0];
 if(!pref.enabled.includes(group)||!pref.enabled.includes(category))return {status:'disabled',category};
 if(category==='food.menu')return {status:'use_menu_context'};
 let p;try{p=await readPack()}catch{return {status:'storage_unavailable'}};if(!p)return {status:'no_local_pack',message:'請先下載此分店的區域資料包，不能編造地點。'};
 if(!p.enabled.includes(category))return {status:'pack_requires_update',message:'這個分類尚未下載，請更新資訊包。'};
 const q=String(query||'').trim().toLowerCase();
 const records=p.records.filter(r=>r.category===category&&(!q||[r.name,r.address,r.description].join(' ').toLowerCase().includes(q))).slice(0,5);
 return {status:records.length?'found':'not_found',records,sources:p.sources||[{url:p.source,attribution:p.attribution,license:p.license}],source:records[0]?.source||p.source,retrievedAt:p.retrievedAt,downloadedAt:p.downloadedAt,offlineData:true,liveAvailability:false,instructions:'這是有日期的資料快照，不保證現時營業、房價或可預訂；無資料不得猜測。進一步網路搜尋尚未配置時須據實說明。'};
}
export function regionalContext(){return JSON.stringify({region:pref.region,branch:pref.branch,enabled:pref.enabled,tools:'lookup_local_information',liveSearchAvailable:false,voiceRequiresInternet:true});}


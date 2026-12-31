import {nearestAttractions,selectNumberedAttraction,formatStraightLineDistance} from './attractions-data.mjs';

// Location lives only in this visible panel session. No coordinate storage or
// provider request precedes the explicit, disclosed location-button gesture.
export function createAttractionsPanel({host,adapter,active,fetcher=fetch,geolocation=navigator.geolocation}) {
 let epoch=0,origin=null,items=[],selected=null,map=null,abort=null,state='location_required',snapshot=null;
 host.innerHTML=`<section class="cq-attractions-controls"><h2>附近景點</h2><p>僅涵蓋臺南市政府觀光旅遊局官方資料，列出資料中距離最近的 5 個，不代表全國完整景點。</p><p>按下定位後，瀏覽器會請求位置權限。座標只在本次頁面記憶體計算直線距離；顯示地圖時 OpenFreeMap 圖磚服務會得知附近範圍，不送到餐廳搜尋服務。語音介紹使用景點公開資訊，不傳送您的精確座標。</p><p>若要語音介紹，請先於語音助理設定的「語音功能分類／區域資訊包」開啟休閒主分類及景點。網站不會自動變更權限。</p><button type="button" data-attraction-locate>同意使用目前位置，顯示最近 5 個</button><button type="button" data-attraction-forget hidden>清除本次位置</button><p data-attraction-status role="status" aria-live="polite">尚未定位，不能判斷附近景點或距離。</p></section><div data-attraction-map class="cq-attractions-map" hidden></div><ol data-attraction-list class="cq-attractions-list" aria-label="臺南官方資料中最近的五個景點"></ol><section data-attraction-detail class="cq-attractions-detail" tabindex="-1" hidden></section>`;
 const $=s=>host.querySelector(s);
 function announce(text){$('[data-attraction-status]').textContent=text;}
 function valid(run){return run===epoch&&active();}
 function clear(){epoch++;abort?.abort();abort=null;map?.destroy?.();map=null;origin=null;items=[];selected=null;snapshot=null;state='location_required';$('[data-attraction-map]').replaceChildren();$('[data-attraction-map]').hidden=true;$('[data-attraction-list]').replaceChildren();$('[data-attraction-detail]').hidden=true;$('[data-attraction-forget]').hidden=true;$('[data-attraction-locate]').disabled=false;announce('尚未定位，不能判斷附近景點或距離。');}
 function context(){if(!active())return {status:'not_visible',list:[]};return {status:state,coverage:'Tainan official snapshot',distanceType:'approximate_straight_line',retrievedAt:snapshot?.retrievedAt||null,list:items.map(item=>publicItem(item,400)),selected:selected?publicItem(selected,1600):null};}
 function publicItem(item,maxDescription=400){return {number:item.number,id:item.id,name:item.name,description:String(item.description||'').slice(0,maxDescription),descriptionExcerpt:String(item.description||'').length>maxDescription,address:item.address,openingHours:item.openingHours,distanceMeters:Math.round(item.distanceMeters),sourceUrl:item.sourceUrl||snapshot?.source,updatedAt:item.updatedAt};}
 function openNumber(number){if(!active()||state!=='ready')return {...context(),status:'no_current_list'};const item=selectNumberedAttraction(items,number);if(!item)return {...context(),status:'invalid_number'};selected=item;map?.setSelected?.(item.id);const detail=$('[data-attraction-detail]');detail.replaceChildren();
  const back=document.createElement('button');back.type='button';back.textContent='返回編號列表';back.onclick=()=>{selected=null;detail.hidden=true;$(`[data-attraction-number="${item.number}"]`)?.focus();};
  const heading=document.createElement('h3');heading.textContent=`${item.number}. ${item.name}`;
  const desc=document.createElement('p');desc.textContent=item.description||'官方資料未提供介紹。';
  const facts=document.createElement('p');facts.textContent=`${item.address||'地址未提供'}｜${formatStraightLineDistance(item.distanceMeters)}（非步行／開車距離）。開放時間：${item.openingHours||'未提供'}。資料可能更新，實際開放狀態未驗證。`;
  const source=document.createElement('a');source.href=item.sourceUrl||snapshot.source;source.textContent='臺南市政府觀光旅遊局資料來源';source.target='_blank';source.rel='noopener noreferrer';
  detail.append(back,heading,desc,facts,source);detail.hidden=false;detail.focus({preventScroll:true});detail.scrollIntoView({block:'nearest'});return context();
 }
 function render(){const list=$('[data-attraction-list]');list.replaceChildren();items.forEach(item=>{const li=document.createElement('li'),button=document.createElement('button'),name=document.createElement('strong'),meta=document.createElement('span');button.type='button';button.dataset.attractionNumber=String(item.number);name.textContent=`${item.number}. ${item.name}`;meta.textContent=`${formatStraightLineDistance(item.distanceMeters)} · ${item.address||'地址未提供'}`;button.append(name,meta);button.onclick=()=>openNumber(item.number);li.append(button);list.append(li);});}
 async function locate(){clear();const run=epoch;state='locating';$('[data-attraction-locate]').disabled=true;announce('等待位置權限與定位。拒絕不會使用示範位置。');
  try{
   if(!geolocation)throw new Error('此瀏覽器無定位功能，無法排列附近景點。');
   const position=await new Promise((resolve,reject)=>geolocation.getCurrentPosition(resolve,reject,{enableHighAccuracy:false,timeout:15000,maximumAge:0}));
   if(!valid(run))return;
   origin={lat:position.coords.latitude,lng:position.coords.longitude};abort=new AbortController();state='loading';announce('已取得位置，正在讀取官方景點資料。');
   const response=await fetcher(new URL('./data/tainan-attractions.json',import.meta.url),{signal:abort.signal});if(!response.ok)throw new Error('官方景點資料暫時無法載入。');const data=await response.json();if(!valid(run))return;
   snapshot=data;items=nearestAttractions(data.records,origin,5);if(!items.length)throw new Error('資料中沒有可核實座標的景點。');state='ready';render();$('[data-attraction-forget]').hidden=false;
   const accuracy=Number.isFinite(position.coords.accuracy)?`定位誤差約 ${Math.round(position.coords.accuracy)} 公尺。`:'';
   announce(`以下為臺南官方資料中最近 ${items.length} 個，約略直線距離，不是路程。${accuracy}資料取得日：${data.retrievedAt||'未提供'}。`);
   const canvas=$('[data-attraction-map]');canvas.hidden=false;
   try{const instance=await adapter().mount(canvas,{center:{latitude:origin.lat,longitude:origin.lng},signal:abort.signal,showRadius:false});if(!valid(run)){instance.destroy?.();return;}map=instance;map.setMarkers(items.map(item=>({...item,latitude:item.lat,longitude:item.lng,label:String(item.number)})),item=>openNumber(item.number));map.fitMarkers?.(items.map(item=>({latitude:item.lat,longitude:item.lng})));}
   catch(error){if(!valid(run))return;canvas.hidden=true;canvas.replaceChildren();announce($('[data-attraction-status]').textContent+' 地圖繪圖暫不可用，仍可使用真實景點編號列表；沒有顯示示範地圖。');}
  }catch(error){if(!valid(run))return;origin=null;items=[];selected=null;state=error?.code===1?'location_denied':'unavailable';announce(error?.code===1?'位置權限未允許，不能判斷附近景點。可在瀏覽器允許後重新按定位。':error?.code===2?'無法取得目前位置，請稍後重試。':error?.code===3?'定位逾時，沒有使用舊位置或示範位置。':String(error?.message||'無法載入景點。'));
  }finally{if(valid(run))$('[data-attraction-locate]').disabled=false;}
 }
 $('[data-attraction-locate]').onclick=locate;$('[data-attraction-forget]').onclick=clear;
 return {context,openNumber,clear};
}

// Memory-only, fixed vocabulary. Never accepts transcript, payload, token or errors.
const stages=new Set(['openai_event','asr','intent','navigation','target','result','food_permission','menu_permission','catalog_count']);
const values=new Set(['speech_started','speech_stopped','committed','transcription_completed','transcription_failed','response_created','response_done','service_error','present','empty','matched_cart','matched_navigation','unmatched','open_item','open_category','open_cart','add_to_cart','missing_function','visible','not_visible','opened','added_to_cart','not_added','failed','other','on','off']);
const rows=[];const listeners=new Set();
export function recordDiagnostic(stage,value){if(!stages.has(stage)||(stage==='catalog_count'?(!Number.isInteger(value)||value<0||value>10000):!values.has(value)))return;rows.push({stage,value});if(rows.length>60)rows.shift();for(const fn of listeners)fn();}
export function diagnosticText(){return '語音導頁診斷（本頁記憶體；無逐字稿／音訊／金鑰）\n'+rows.map((r,i)=>`${i+1}. ${r.stage}: ${r.value}`).join('\n');}
export function clearDiagnostics(){rows.length=0;for(const fn of listeners)fn();}
export function installDiagnostics(panel){
 const d=panel?.ownerDocument;if(!d||panel.querySelector('[data-navigation-diagnostics]'))return;
 const details=d.createElement('details');details.setAttribute('data-navigation-diagnostics','');const summary=d.createElement('summary');summary.textContent='語音導頁診斷';
 const notice=d.createElement('p');notice.textContent='僅保留本頁最近 60 個固定狀態，不記錄說話內容、不儲存或上傳。B 組未新增供應商事件診斷。';
 const pre=d.createElement('pre'),copy=d.createElement('button'),clear=d.createElement('button'),status=d.createElement('span');copy.type=clear.type='button';copy.textContent='複製診斷';clear.textContent='清空';
 const version=()=>{const text=d.querySelector('#voice-version')?.textContent||'';return text.match(/v\d+\.\d+\.\d+/)?.[0]||'版本未知';};
 const render=()=>{pre.textContent=version()+'\n'+diagnosticText();};listeners.add(render);render();
 copy.onclick=async()=>{try{await d.defaultView.navigator.clipboard.writeText(version()+'\n'+diagnosticText());status.textContent='已複製';}catch{status.textContent='無法自動複製，請選取下方診斷文字。';}};clear.onclick=clearDiagnostics;
 details.append(summary,notice,copy,clear,status,pre);panel.append(details);
}

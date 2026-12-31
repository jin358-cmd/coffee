export function isXiaoyiWake(text){
 const s=String(text||'').trim().replace(/[\s，,。.!！?？、]/g,'');
 return s==='我需要你'||s==='我需要妳'||/^(?:小伊(?:在嗎|你在嗎|妳在嗎|你好|您好|哈囉|哈啰|嗨|我需要你|我需要妳)|(?:你好|您好|哈囉|哈啰|嗨)小伊)$/.test(s);
}
// Opt-in, foreground-only recognition; caller owns explicit re-arming. No recording/transcripts are stored.
export function createWakeListener({Recognition,visible,isVoiceActive,onWake,onState,schedule=setTimeout,cancel=clearTimeout}){
 let enabled=false,recognition=null,timer=null,launch=false,retries=0,generation=0;
 const report=(message)=>onState({enabled,listening:!!recognition,message});
 function disable(message='語音呼叫已關閉。'){
  enabled=false;launch=false;generation++;if(timer!==null)cancel(timer);timer=null;
  const old=recognition;recognition=null;old?.abort();report(message);
 }
 function begin(){
  if(!enabled||!visible()||isVoiceActive()){disable('語音呼叫已關閉；只在此頁可見、且語音助理未啟動時待命。');return;}
  const r=new Recognition(),g=generation;recognition=r;
  r.lang='zh-TW';r.continuous=true;r.interimResults=false;r.maxAlternatives=1;
  r.onstart=()=>{if(g===generation&&recognition===r)report('麥克風正在等待「小伊在嗎／小伊你好／你好小伊／哈囉小伊」。');};
  r.onresult=event=>{
   if(g!==generation||recognition!==r||!enabled||!visible()||isVoiceActive())return;
   for(let i=event.resultIndex||0;i<event.results.length;i++){
    if(event.results[i].isFinal&&isXiaoyiWake(event.results[i][0]?.transcript)){
     launch=true;enabled=false;report('已聽到語音呼叫，正在停止語音呼叫辨識後啟動語音助理…');timer=schedule(()=>disable('語音呼叫辨識未能確認停止，請手動啟動語音。'),2000);r.abort();break;
    }
   }
  };
  r.onerror=event=>{if(g!==generation||recognition!==r)return;if(event.error==='aborted'&&launch)return;disable(event.error==='not-allowed'||event.error==='service-not-allowed'?'語音呼叫未取得麥克風／辨識服務權限。請使用手動啟動，或確認權限後重新開啟。':'語音呼叫辨識暫時不可用，請手動啟動語音。');};
  r.onend=()=>{
   if(g!==generation||recognition!==r)return;recognition=null;
   if(launch){if(timer!==null)cancel(timer);timer=null;launch=false;if(visible()&&!isVoiceActive()){report('語音呼叫完成，待語音助理連線；語音呼叫辨識已停止。');onWake();}else disable();return;}
   if(enabled&&visible()&&!isVoiceActive()&&retries++<3){report('瀏覽器中斷辨識，正在重新待命…');timer=schedule(()=>{timer=null;begin();},1000);}
   else disable('瀏覽器已停止語音呼叫待命。請手動啟動或重新開啟語音呼叫。');
  };
  try{r.start();report('正在申請前景語音呼叫辨識…');}catch{disable('此瀏覽器無法開始語音呼叫辨識，請使用手動啟動。');}
 }
 function enable(){if(!Recognition){disable('此瀏覽器不支援語音呼叫，請使用手動啟動。');return;}if(recognition)return;enabled=true;generation++;retries=0;begin();}
 async function pauseForVoice(){
  const old=recognition;if(!old){disable('語音呼叫辨識已暫停。');return true;}
  return new Promise(resolve=>{
   let settled=false;const finish=value=>{if(settled)return;settled=true;cancel(wait);resolve(value);};
   const wait=schedule(()=>finish(false),2000);old.onend=()=>finish(true);
   disable('正在停止語音呼叫辨識…');
  });
 }
 return {enable,disable,pauseForVoice,hidden(){disable('頁面已離開前景，語音呼叫已停止；回來後需重新開啟。');}};
}
export function installWakeControl({panel,document,window,isVoiceActive,canStart,onWake}){
 const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition;
 const box=document.createElement('fieldset'),legend=document.createElement('legend'),toggle=document.createElement('input'),label=document.createElement('label'),hint=document.createElement('p'),state=document.createElement('p');
 legend.textContent='小伊語音呼叫';toggle.type='checkbox';toggle.setAttribute('role','switch');toggle.setAttribute('aria-label','同意開啟本頁前景語音呼叫');toggle.checked=false;toggle.disabled=!Recognition;
 const caption=document.createElement('span');caption.textContent='同意開啟本頁前景語音呼叫';label.append(toggle,caption);
 hint.textContent='需先開啟並允許麥克風；告別或到時結束語音後，會回到前景語音呼叫待命。瀏覽器辨識服務可能將待命期間音訊傳送到其雲端，非純本機；本頁不儲存音訊或逐字稿。只在此頁前景待命，切換分頁、鎖屏或離開即停止；語音呼叫成功後切換至所選 OpenAI／Grok 語音服務，不會與語音呼叫辨識同時運作。若瀏覽器阻擋自動播放，仍須手動啟動。';
 state.setAttribute('role','status');state.textContent=Recognition?'語音呼叫 OFF；手動啟動仍可使用。':'此瀏覽器不支援語音呼叫；請使用手動啟動。';
 box.append(legend,label,hint,state);panel.append(box);
 let consent=false;
 const listener=createWakeListener({Recognition,visible:()=>document.visibilityState==='visible',isVoiceActive,onWake,onState:s=>{toggle.checked=consent;toggle.setAttribute('aria-checked',String(consent));state.textContent=s.message;}});
 toggle.addEventListener('change',()=>{consent=toggle.checked;if(!consent){listener.disable();return;}if(!canStart()){consent=false;listener.disable('請先輸入測試通行碼，再開啟語音呼叫。');return;}listener.enable();});
 document.addEventListener?.('visibilitychange',()=>{if(document.visibilityState!=='visible'){consent=false;listener.hidden();}});
 window.addEventListener('pagehide',()=>{consent=false;listener.hidden();});
 return {suspend:()=>listener.pauseForVoice(),disable:()=>{consent=false;listener.disable();},resume:()=>{if(consent&&document.visibilityState==='visible'&&!isVoiceActive())listener.enable();}};
}

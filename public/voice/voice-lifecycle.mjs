const compact=s=>String(s||'').trim().replace(/[\s，,。.!！?？、]/g,'');
export function goodbyeIntent(text){return /^(?:小伊)?(?:拜拜|掰掰|再見|先這樣|好先這樣|先這樣謝謝|好先這樣謝謝|好了謝謝再見|謝謝拜拜|結束對話|結束語音)$/.test(compact(text));}
export function extensionIntent(text,warned=false){return /^(?:請|幫我)?(?:再)?(?:延長|繼續)(?:一次)?(?:五分鐘|5分鐘)$/.test(compact(text))||(warned&&/^(?:請)?(?:延長|繼續)$/.test(compact(text)));}
export function normalizeSessionSettings(value={}){return {minutes:Math.min(30,Math.max(1,Number.isFinite(Number(value.minutes))?Math.round(Number(value.minutes)):5)),warningSeconds:Math.min(60,Math.max(5,Number.isFinite(Number(value.warningSeconds))?Math.round(Number(value.warningSeconds)):30))};}
export function createVoiceLifecycle({settings=()=>({minutes:5,warningSeconds:30}),now=Date.now,schedule=setTimeout,cancel=clearTimeout,onWarning,onEnd,onFarewell=finish=>finish(),onExtended,onLimit}){
 let active=false,closing=false,deadline=0,extended=false,warned=false,timer=null,warningTimer=null,warningLead=30000,version=0;
 function clear(){if(timer!==null)cancel(timer);if(warningTimer!==null)cancel(warningTimer);timer=warningTimer=null;}
 function stop(){clear();active=closing=false;version++;}
 function end(reason){if(!active)return;clear();active=false;
  if(reason!=='goodbye'){onEnd(reason);return;}
  closing=true;const v=version;const finish=()=>{if(!closing||version!==v)return;stop();onEnd(reason);};
  // A failed/blocked provider must still release the microphone, not wait forever.
  timer=schedule(finish,8000);onFarewell(finish);
 }
 function arm(){clear();warned=false;timer=schedule(()=>end('timeout'),Math.max(0,deadline-now()));warningTimer=schedule(()=>{if(!active)return;if(now()>=deadline)return end('timeout');warned=true;onWarning({seconds:Math.ceil((deadline-now())/1000),canExtend:!extended});},Math.max(0,deadline-now()-warningLead));}
 function ready(){if(active||closing)return;const s=normalizeSessionSettings(settings());active=true;extended=false;deadline=now()+s.minutes*60000;warningLead=Math.min(s.warningSeconds*1000,s.minutes*60000-1000);arm();}
 function extend(){if(!active)return false;if(now()>=deadline){end('timeout');return false;}if(extended){onLimit();return false;}extended=true;deadline+=300000;arm();onExtended();return true;}
 function transcript(text){if(closing)return true;if(!active)return false;if(goodbyeIntent(text)){end('goodbye');return true;}if(extensionIntent(text,warned)){extend();return true;}return false;}
 return {ready,stop,extend,transcript,state:()=>({active,closing,extended,deadline,warned})};
}
export function installSessionSettings({panel,document,storage}){
 const key='chaoxi-voice-session-duration-v1';let saved={};try{saved=JSON.parse(storage.getItem(key)||'{}')}catch{}
 saved=normalizeSessionSettings(saved);
 const box=document.createElement('fieldset'),legend=document.createElement('legend'),minutes=document.createElement('input'),warning=document.createElement('input'),save=document.createElement('button'),status=document.createElement('p');
 legend.textContent='店家語音時長設定（本瀏覽器）';minutes.type=warning.type='number';minutes.min='1';minutes.max='30';minutes.value=String(saved.minutes);minutes.setAttribute('aria-label','每次語音分鐘數');warning.min='5';warning.max='60';warning.value=String(saved.warningSeconds);warning.setAttribute('aria-label','提前提醒秒數');
 const ml=document.createElement('label'),wl=document.createElement('label');ml.textContent='每次語音分鐘數（1–30）';wl.textContent='提前提醒秒數（5–60）';ml.append(minutes);wl.append(warning);save.type='button';save.textContent='保存時長';status.setAttribute('role','status');status.textContent='預設5分鐘、提前30秒提醒；顧客可延長一次5分鐘。僅此瀏覽器保存，下次連線生效，尚未同步其他裝置。';
 save.addEventListener('click',()=>{const m=Number(minutes.value),w=Number(warning.value);if(!Number.isInteger(m)||m<1||m>30||!Number.isInteger(w)||w<5||w>60||w>=m*60){status.textContent='請填有效分鐘與秒數，提醒必須早於結束。';return;}saved={minutes:m,warningSeconds:w};try{storage.setItem(key,JSON.stringify(saved));status.textContent='已保存於此瀏覽器，下次連線生效。'}catch{status.textContent='本次設定有效，但此瀏覽器無法保存。';}});
 box.append(legend,ml,wl,save,status);panel.append(box);return ()=>({...saved});
}

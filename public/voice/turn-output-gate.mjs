// Local fail-closed output ownership; never treats discarded audio as played.
// Grok retains documented server_vad: drain its automatic response before creating ours.
export function createTurnOutputGate({sendRaw,process,silence,allow,failed,automatic=false,timeoutMs=10000}){
 let closed=false,epoch=0,locked=false,handled=true,drain=false,queued=null,credits=0,current=null,timer;
 const rejected=new Set(),finished=new Set(),drainingIds=new Set(),allowed=new Set(),transcripts=new Set();
 const idOf=e=>e.response_id||e.response?.id;
 function mute(){silence();}
 function arm(){clearTimeout(timer);timer=setTimeout(()=>{if(closed)return;close();failed('語音回合等待逾時，已停止播放與連線；請重新啟動後再說一次。');},timeoutMs);}
 function send(event,options){
  if(closed)return;
  if(event.type==='response.create'){
   if(locked){
    queued=event;
    // Map announcements must finish playing before their navigation handler can complete.
    if(options?.announcement){handled=true;flush();}
    return;
   }
   credits++;sendRaw(event);return;
  }
  sendRaw(event);
 }
 function dispatch(event){const at=epoch;return process(event,(e,options)=>{if(!closed&&epoch===at)send(e,options)});}
 function flush(){
  if(closed||!handled||drain)return;
  locked=false;clearTimeout(timer);
  if(queued){const next=queued;queued=null;send(next);}
 }
 function reject(id){
  if(id)rejected.add(id);
  mute();
  if(!automatic)sendRaw({type:'response.cancel',...(id?{response_id:id}:{})});
 }
 async function receive(event){
  if(closed)return;
  const id=idOf(event);
  if(event.type==='input_audio_buffer.speech_started'){
   epoch++;locked=true;handled=false;drain=automatic;queued=null;credits=0;allowed.clear();
   if(current){reject(current);current=null;}else mute();
   clearTimeout(timer);return dispatch(event);
  }
  if((event.type==='input_audio_buffer.speech_stopped'||event.type==='input_audio_buffer.committed')&&locked){arm();return dispatch(event);}
  if(event.type==='conversation.item.input_audio_transcription.completed'){
   if(event.item_id&&transcripts.has(event.item_id))return;if(event.item_id)transcripts.add(event.item_id);
   // Some transports can deliver the final transcript without speech_started.
   if(!locked){
    epoch++;locked=true;handled=false;drain=false;queued=null;credits=0;allowed.clear();
    if(current){reject(current);current=null;}else mute();
    // A final transcript itself proves a new turn if speech_started was absent.
    await dispatch({type:'input_audio_buffer.speech_started',item_id:event.item_id});
    arm();
   }
   arm();const turn=epoch;
   try{await dispatch(event);}catch{if(turn===epoch){close();failed('語音操作處理失敗，已停止連線；請重新啟動。');}return;}
   if(closed||turn!==epoch)return;
   handled=true;flush();return;
  }
  if(event.type==='conversation.item.input_audio_transcription.failed'){
   close();failed('語音辨識未完成，已停止連線；請重新啟動後再說一次。');return;
  }
  if(event.type==='response.created'){
   if(locked||credits===0){if(automatic&&locked&&id)drainingIds.add(id);reject(id);return;}
   credits--;current=id||null;if(id)allowed.add(id);allow();return dispatch(event);
  }
  if(id&&rejected.has(id)){
   if(event.type==='response.done'){
    finished.add(id);if(automatic&&locked&&drainingIds.has(id)){drain=false;flush();}
   }
   return; // No transcript/tool/playback-finished from discarded responses.
  }
  if(event.type.startsWith('response.')||event.type==='output_audio_buffer.stopped'||event.type==='voice.playback.finished'){
   if(locked||!id||!allowed.has(id)||(finished.has(id)&&event.type.startsWith('response.')))return;
   if(event.type==='response.done'){finished.add(id);if(current===id)current=null;}
   // response.done can precede actual playback; completion events must remain deliverable.
  }
  return dispatch(event);
 }
 function close(){if(closed)return;closed=true;epoch++;clearTimeout(timer);queued=null;credits=0;mute();}
 return {send,receive,close,isOpen:()=>!closed&&!locked,canPlay:id=>!closed&&!locked&&Boolean(id)&&allowed.has(id)&&!rejected.has(id)};
}

import test from 'node:test';import assert from 'node:assert/strict';
const pcmSources=[];let pcmStarts=0;const handlers=new Map();const elements=[];const node=()=>{const n={value:'',textContent:'',addEventListener(t,f){this[t]=f},setAttribute(k,v){this[k]=v},append(){},replaceChildren(){},before(){},after(){},focus(){},pause(){this.paused=true},play(){return Promise.resolve()}};elements.push(n);return n};
const start=node(),provider=node(),token=node(),status=node(),audio=node();provider.value='openai';token.value='SYNTHETIC-TEST-NOT-A-REAL-PASSCODE';
const panel={append(){},querySelector:s=>({'button':start,'select':provider,'input':token,'[role=status]':status,'audio':audio}[s])};
globalThis.document={visibilityState:'visible',addEventListener:(name,fn)=>{const list=handlers.get(name)||[];list.push(fn);handlers.set(name,list);},querySelector:s=>s==='#voice-a-test'?panel:null,querySelectorAll:()=>[],createElement:node};
// Synthetic personal labels exercise routing, not real voice classification.
globalThis.localStorage={getItem:k=>k.startsWith('chaoxi-voice-group-')?'female':null,setItem(){}};globalThis.window=new EventTarget();window.innerHeight=800;
let stopped=0,closed=0,upstream=0,micRequests=0,peerChannel;const peers=[],sockets=[],wire=[];
Object.defineProperty(globalThis,'navigator',{value:{mediaDevices:{getUserMedia:async()=>{micRequests++;return {getTracks:()=>[{stop(){stopped++}}]}}}},configurable:true});
class Ctx{state='running';sampleRate=24000;destination={};resume(){return Promise.resolve()}suspend(){this.state='suspended';return Promise.resolve()}close(){this.state='closed';closed++;return Promise.resolve()}createGain(){return {gain:{setTargetAtTime(){}},connect(){}}}createWaveShaper(){return {connect(){}}}createDynamicsCompressor(){return Object.fromEntries(['threshold','knee','ratio','attack','release'].map(k=>[k,{value:0}]).concat([['connect',()=>{}]]))}createBuffer(ch,n,rate){return{duration:n/rate,getChannelData:()=>new Float32Array(n)}}createBufferSource(){return{connect(){},start(){pcmStarts++;pcmSources.push(this)},stop(){this.onended?.()}}}createMediaElementSource(){return {connect(){}}}createMediaStreamSource(){return {connect(){}}}createScriptProcessor(){return {connect(){}}}}
globalThis.AudioContext=Ctx;
globalThis.RTCPeerConnection=class{constructor(){peers.push(this)}addTrack(){}createDataChannel(){peerChannel={readyState:'open',send(x){wire.push(JSON.parse(x))},addEventListener(t,f){this[t]=f}};return peerChannel}async createOffer(){return{sdp:'SYNTHETIC-SDP'}}async setLocalDescription(){}async setRemoteDescription(){}close(){closed++}};
globalThis.WebSocket=class{constructor(){sockets.push(this)}static OPEN=1;readyState=1;bufferedAmount=0;sent=[];send(value){this.sent.push(JSON.parse(value));wire.push(JSON.parse(value))}close(){closed++;this.onclose?.()}};
globalThis.fetch=async()=>{upstream++;return{ok:true,text:async()=> 'SYNTHETIC-SDP',json:async()=>({value:'SYNTHETIC-NOT-A-SECRET'})}};
const recognizers=[];window.SpeechRecognition=class{constructor(){recognizers.push(this)}start(){this.onstart?.()}abort(){this.aborted=true}};
await import('../public/voice/openai-browser.mjs');const {configure,preferences}=await import('../public/voice/regional.mjs');
for(const id of ['openai','grok'])test(id+': actual browser-module context revocation stops mic/transport; no real network',async()=>{
 provider.value=id;provider.change();configure({enabled:['food','food.menu']});const beforeStop=stopped,beforeClose=closed,beforeRequests=upstream;
 await start.click();await new Promise(setImmediate);assert.ok(upstream>beforeRequests);
 configure({enabled:[]});await new Promise(setImmediate);
 assert.ok(stopped>beforeStop);assert.ok(closed>beforeClose);assert.equal(audio.srcObject,null);assert.ok(audio.paused);
 const requests=upstream;await new Promise(setImmediate);assert.equal(upstream,requests,'must not silently restart or reuse revoked context');
 assert.match(status.textContent,/重新啟動/);
 if(id==='openai')peers.at(-1).ontrack({streams:[{late:true}]});else sockets.at(-1).onmessage({data:JSON.stringify({type:'response.output_audio.delta',delta:'AAAA'})});
 assert.equal(audio.srcObject,null,'late provider audio remains stopped');
});
test('provider switch uses same stop path and does not auto-start',async()=>{
 configure({enabled:['food','food.menu']});provider.value='openai';await start.click();const before=upstream,stop=stopped;provider.value='grok';provider.change();assert.equal(upstream,before);assert.ok(stopped>stop);
});
for(const id of ['openai','grok'])test(id+': menu description edits end old context',async()=>{provider.value=id;const before=stopped;await start.click();await new Promise(setImmediate);window.dispatchEvent(new Event('chaoxi-menu-context-change'));assert.ok(stopped>before);assert.match(status.textContent,/重新啟動/);});


test('all Grok choices use top-level session.voice on real session controller with mocked transport',async()=>{
 const {createGrokSession}=await import('../public/voice/grok-browser.mjs');
 const {VOICES}=await import('../public/voice/voice-catalog.mjs');
 for(const voice of VOICES.grok){
  const controller=new AbortController();
  const connection=createGrokSession({voice,token:'mock',stream:{},signal:controller.signal,status(){},failed(message){throw new Error(message)}});
  await new Promise(setImmediate);
  const socket=sockets.at(-1);socket.onopen();
  const update=socket.sent.find(e=>e.type==='session.update');
  assert.equal(update.session.voice,voice);
  assert.equal(update.session.audio.output.voice,undefined);
  controller.abort();connection.close();
 }
});

for(const id of ['openai','grok'])test(id+': configuration acknowledgement proactively greets exactly once using actual provider module',async()=>{
 configure({enabled:['food','food.menu']});provider.value=id;provider.change();await start.click();await new Promise(setImmediate);wire.length=0;
 const message=()=>({data:JSON.stringify({type:'session.updated'})});
 if(id==='openai'){peerChannel.open();peerChannel.message(message());peerChannel.message(message());}else{sockets.at(-1).onopen();sockets.at(-1).onmessage(message());sockets.at(-1).onmessage(message());}
 assert.equal(wire.filter(x=>x.type==='response.create').length,1);assert.ok(wire.some(x=>x.item?.content?.[0]?.text.includes('我是小伊')));provider.change();
});

test('OpenAI session update respects negotiated UTF8 size limit and never claims ready on failure',async()=>{
 provider.value='openai';provider.change();await start.click();
 const peer=peers.at(-1);peer.sctp={maxMessageSize:1};let sent=0;peerChannel.send=()=>sent++;
 peerChannel.open();assert.equal(sent,0);assert.match(status.textContent,/傳輸上限/);assert.match(start.textContent,/啟動/);
});
test('OpenAI readiness waits for session.updated, not just datachannel open',async()=>{
 provider.value='openai';await start.click();const peer=peers.at(-1);peer.sctp={maxMessageSize:16384};let payload;
 peerChannel.send=value=>payload=value;peerChannel.open();assert.equal(JSON.parse(payload).type,'session.update');assert.match(status.textContent,/正在設定/);
 peerChannel.message({data:JSON.stringify({type:'session.updated'})});assert.equal(status.textContent,'已連線，可以說話。');provider.change();
});

test('mixed voice selection stops active transport and explicitly starts correct next provider',async()=>{
 configure({enabled:['food','food.menu']});provider.value='openai';provider.change();
 const voices=elements.find(n=>n['aria-label']==='語音聲音');
 await start.click();await new Promise(setImmediate);
 const previousStops=stopped,previousClosed=closed,previousRequests=upstream;
 voices.value='rex';voices.change();
 assert.equal(provider.value,'grok');assert.ok(stopped>previousStops);assert.ok(closed>previousClosed);
 assert.equal(upstream,previousRequests,'selection must not silently connect');
 assert.match(status.textContent,/B 組 Grok.*原連線已結束/);assert.equal(start.textContent,'啟動 Grok 語音');
 await start.click();await new Promise(setImmediate);const socket=sockets.at(-1);socket.onopen();
 assert.equal(socket.sent.find(e=>e.type==='session.update').session.voice,'rex');
 const requests=upstream,before=stopped;
 voices.value='cedar';voices.change();
 assert.equal(provider.value,'openai');assert.ok(stopped>before);assert.equal(upstream,requests);
 assert.match(status.textContent,/請先預聽.*Cedar/);assert.equal(start.textContent,'啟動 OpenAI 語音');
 const beforeUnconfirmed=upstream;await start.click();assert.equal(upstream,beforeUnconfirmed,'new OpenAI voice must be previewed and confirmed before connecting');
});
test('actual OpenAI browser hook waits for farewell playback then closes peer and mic',async()=>{
 provider.value='openai';provider.change();await start.click();const before=stopped;peerChannel.open();
 const event=x=>peerChannel.message({data:JSON.stringify(x)});
 event({type:'session.updated'});event({type:'response.created',response:{id:'greet'}});event({type:'response.done',response:{id:'greet',status:'completed'}});
 event({type:'conversation.item.input_audio_transcription.completed',item_id:'bye-user',transcript:'好先這樣謝謝'});await new Promise(setImmediate);
 assert.equal(stopped,before);event({type:'response.created',response:{id:'farewell'}});event({type:'response.done',response:{id:'farewell',status:'completed'}});assert.equal(stopped,before);
 event({type:'output_audio_buffer.stopped',response_id:'farewell'});await new Promise(setImmediate);
 assert.ok(stopped>before);assert.match(start.textContent,/啟動/);assert.match(status.textContent,/已結束語音/);
});

for(const cancellation of ['hidden','pagehide','stop'])test('pending manual start is revoked by '+cancellation+' before recognition ends',async()=>{
 document.visibilityState='visible';provider.value='openai';provider.change();
 const wakeToggle=elements.find(n=>n['aria-label']==='同意開啟本頁前景語音呼叫');assert.ok(wakeToggle);
 wakeToggle.checked=true;wakeToggle.change();const recognizer=recognizers.at(-1);assert.ok(recognizer);
 const beforeMic=micRequests,beforeApi=upstream;
 const pendingStart=start.click();assert.equal(recognizer.aborted,true);
 if(cancellation==='hidden'){document.visibilityState='hidden';for(const fn of handlers.get('visibilitychange')||[])fn();}
 else if(cancellation==='pagehide')window.dispatchEvent(new Event('pagehide'));
 else provider.change(); // Production stop() path without page visibility change.
 recognizer.onend?.();await pendingStart;await new Promise(setImmediate);
 assert.equal(micRequests,beforeMic);assert.equal(upstream,beforeApi);
 document.visibilityState='visible';
});
test('foreground eligibility is checked after waiting even without visibility event',async()=>{
 document.visibilityState='visible';provider.change();const wakeToggle=elements.find(n=>n['aria-label']==='同意開啟本頁前景語音呼叫');wakeToggle.checked=true;wakeToggle.change();const recognizer=recognizers.at(-1);const beforeMic=micRequests,beforeApi=upstream;
 const pendingStart=start.click();document.visibilityState='hidden';recognizer.onend();await pendingStart;assert.equal(micRequests,beforeMic);assert.equal(upstream,beforeApi);document.visibilityState='visible';
});
for(const id of ['openai','grok'])for(const visible of [true,false])test(id+': real provider adapter blocks audio before ASR and delayed category render, then releases fresh result (visible='+visible+')',async()=>{
 document.visibilityState='visible';provider.value=id;provider.change();configure({enabled:['food','food.menu']});
 const originalQuery=document.querySelector;let selected='',frames=[];
 window.RESTAURANT_CATALOG={categories:[{name:'飲料'}]};window.RESTAURANT_MENU=[];window.setCat=c=>selected=c;window.closeSheet=()=>{};window.requestAnimationFrame=cb=>frames.push(cb);window.getComputedStyle=()=>({display:visible?'block':'none',visibility:'visible'});
 const board={isConnected:true,closest:()=>null,getClientRects:()=>[{}],querySelector:()=>({}),getBoundingClientRect:()=>({top:30,bottom:300})};
 document.querySelector=s=>s==='.foodgrid'?board:s==='.filters .active [data-category-name]'?{getAttribute:()=>selected}:originalQuery(s);
 await start.click();await new Promise(setImmediate);const sock=sockets.at(-1);
 const event=x=>id==='openai'?peerChannel.message({data:JSON.stringify(x)}):sock.onmessage({data:JSON.stringify(x)});
 if(id==='openai')peerChannel.open();else sock.onopen();
 event({type:'session.updated'});await new Promise(setImmediate);event({type:'response.created',response:{id:'hello'}});event({type:'response.done',response:{id:'hello',status:'completed'}});await new Promise(setImmediate);
 const startPCM=pcmStarts;event({type:'input_audio_buffer.speech_started',item_id:'drinks-user'});event({type:'response.created',response:{id:'premature'}});event({type:'response.output_audio.delta',response_id:'premature',delta:'AAAA'});
 await new Promise(setImmediate);assert.equal(pcmStarts,startPCM);if(id==='openai')assert.equal(audio.muted,true);
 const createsBefore=wire.filter(x=>x.type==='response.create').length;
 event({type:'conversation.item.input_audio_transcription.completed',item_id:'drinks-user',transcript:'幫我介紹飲料'});await new Promise(setImmediate);
 assert.equal(selected,'飲料');assert.equal(wire.filter(x=>x.type==='response.create').length,createsBefore);
 event({type:'response.done',response:{id:'premature',status:'cancelled'}});await new Promise(setImmediate);
 assert.equal(wire.filter(x=>x.type==='response.create').length,createsBefore);
 while(frames.length){frames.shift()();await new Promise(setImmediate);}
 assert.equal(wire.filter(x=>x.type==='response.create').length,createsBefore+1);
 assert.match(wire.at(-1).response.instructions,visible?/先看頁面上的餐點照片/:/未能確認/);
 event({type:'response.created',response:{id:'after-render'}});event({type:'response.output_audio.delta',response_id:'after-render',delta:'AAAA'});await new Promise(setImmediate);
 if(id==='openai')assert.equal(audio.muted,false);else assert.equal(pcmStarts,startPCM+1);
 event({type:'response.output_audio.delta',response_id:'premature',delta:'AAAA'});await new Promise(setImmediate);if(id==='grok')assert.equal(pcmStarts,startPCM+1);
 provider.change();document.querySelector=originalQuery;delete window.RESTAURANT_CATALOG;delete window.RESTAURANT_MENU;
});
for(const id of ['openai','grok'])test(id+': actual adapter ordinary conversation resumes after ASR without page/tool',async()=>{
 document.visibilityState='visible';provider.value=id;provider.change();await start.click();await new Promise(setImmediate);const sock=sockets.at(-1),event=x=>id==='openai'?peerChannel.message({data:JSON.stringify(x)}):sock.onmessage({data:JSON.stringify(x)});
 if(id==='openai')peerChannel.open();else sock.onopen();
 event({type:'session.updated'});await new Promise(setImmediate);event({type:'response.created',response:{id:'hello'}});event({type:'response.done',response:{id:'hello'}});await new Promise(setImmediate);
 event({type:'input_audio_buffer.speech_started',item_id:'chat'});if(id==='grok'){event({type:'response.created',response:{id:'auto'}});event({type:'response.done',response:{id:'auto',status:'cancelled'}});}
 const before=wire.filter(x=>x.type==='response.create').length;
 event({type:'conversation.item.input_audio_transcription.completed',item_id:'chat',transcript:'今天心情很好'});await new Promise(setImmediate);
 assert.equal(wire.filter(x=>x.type==='response.create').length,before+1);event({type:'response.created',response:{id:'normal'}});
 if(id==='openai')assert.equal(audio.muted,false);
 provider.change();
});
test('OpenAI same live adapter session accepts three successive category turns with response lifecycle',async()=>{
 document.visibilityState='visible';provider.value='openai';provider.change();configure({enabled:['food','food.menu']});
 const originalQuery=document.querySelector;let selected='',frames=[];
 window.RESTAURANT_CATALOG={categories:['飲料','麵類','火鍋與熱炒'].map(name=>({name}))};window.RESTAURANT_MENU=[];window.setCat=c=>selected=c;window.closeSheet=()=>{};window.requestAnimationFrame=cb=>frames.push(cb);window.getComputedStyle=()=>({display:'block',visibility:'visible'});
 const board={isConnected:true,closest:()=>null,getClientRects:()=>[{}],querySelector:()=>({}),getBoundingClientRect:()=>({top:30,bottom:300})};document.querySelector=s=>s==='.foodgrid'?board:s==='.filters .active [data-category-name]'?{getAttribute:()=>selected}:originalQuery(s);
 await start.click();await new Promise(setImmediate);const event=x=>peerChannel.message({data:JSON.stringify(x)});peerChannel.open();event({type:'session.updated'});await new Promise(setImmediate);event({type:'response.created',response:{id:'hello-multi'}});event({type:'response.done',response:{id:'hello-multi',status:'completed'}});await new Promise(setImmediate);
 for(const [i,category] of ['飲料','麵類','火鍋與熱炒'].entries()){
  const before=wire.filter(x=>x.type==='response.create').length;
  event({type:'input_audio_buffer.speech_started',item_id:'multi'+i});event({type:'input_audio_buffer.speech_stopped',item_id:'multi'+i});event({type:'input_audio_buffer.committed',item_id:'multi'+i});event({type:'conversation.item.input_audio_transcription.completed',item_id:'multi'+i,transcript:'幫我介紹'+category});await new Promise(setImmediate);
  assert.equal(selected,category);while(frames.length){frames.shift()();await new Promise(setImmediate);}assert.equal(wire.filter(x=>x.type==='response.create').length,before+1);
  event({type:'response.created',response:{id:'multi-response'+i}});event({type:'response.done',response:{id:'multi-response'+i,status:'completed'}});event({type:'output_audio_buffer.stopped',response_id:'multi-response'+i});await new Promise(setImmediate);
 }
 provider.change();document.querySelector=originalQuery;delete window.RESTAURANT_CATALOG;delete window.RESTAURANT_MENU;
});
test('actual OpenAI adapter every override retains its configured session policy and stays under SCTP cap',async()=>{
 document.visibilityState='visible';provider.value='openai';provider.change();const mark=wire.length;
 await start.click();await new Promise(setImmediate);peerChannel.open();
 const event=x=>peerChannel.message({data:JSON.stringify(x)});
 event({type:'session.updated'});await new Promise(setImmediate);
 event({type:'response.created',response:{id:'policy-hello'}});event({type:'response.done',response:{id:'policy-hello'}});
 event({type:'conversation.item.input_audio_transcription.completed',item_id:'policy-bye',transcript:'拜拜'});await new Promise(setImmediate);
 const sent=wire.slice(mark),baseline=sent.find(e=>e.type==='session.update').session.instructions;
 const overrides=sent.filter(e=>e.type==='response.create'&&e.response?.instructions);assert.ok(overrides.length);
 for(const e of overrides){assert.ok(e.response.instructions.startsWith(baseline+'\n\n'));assert.match(e.response.instructions,/禁止詢問是否開頁、是否加入購物車/);assert.ok(new TextEncoder().encode(JSON.stringify(e)).length<16384);}
 provider.change();
});

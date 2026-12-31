import test from 'node:test';
import assert from 'node:assert/strict';
import {createActionEngine,actionTools} from '../public/voice/action-engine.mjs';
function setup(options={}){
 const calls=[],messages=[];let context={status:'ready',list:[{number:1,id:'a',name:'甲'},{number:2,id:'b',name:'乙'}]};
 const engine=createActionEngine({catalog:()=>[],categories:()=>[],openMap:()=>{calls.push('map');return true},openNearbyAttractions:()=>{calls.push('nearby');return {status:'location_required',list:[]}},openAttractionNumber:n=>{calls.push(n);return {...context,selected:context.list.find(x=>x.number===n)}},getAttractionContext:()=>context,...options});
 const send=x=>messages.push(x);const say=(text,id=text)=>engine.handle({type:'conversation.item.input_audio_transcription.completed',transcript:text,item_id:id},send);
 return {engine,calls,messages,send,say,setContext:x=>{context=x}};
}
test('explicit map and nearby commands navigate once without implicit location',async()=>{
 for(const [text,wanted] of [['打開地圖','map'],['請幫我切到地圖分頁','map'],['附近五個景點','nearby'],['幫我找附近5個景點','nearby']]){
  const t=setup();await t.say(text);await t.say(text);assert.deepEqual(t.calls,[wanted]);
  assert.equal(t.engine.pending(),null);
  if(wanted==='nearby')assert.match(JSON.stringify(t.messages),/location_required/);
 }
});
test('numbered selection uses existing visible context; never guesses absent list',async()=>{
 const t=setup();await t.say('打開第二個景點');assert.deepEqual(t.calls,[2]);assert.match(JSON.stringify(t.messages),/selected/);
 const u=setup();await u.say('第二個');assert.deepEqual(u.calls,[2]);
 const absent=setup();absent.setContext({status:'closed',list:[]});await absent.say('第二個');await absent.say('打開第二個景點');assert.deepEqual(absent.calls,[]);assert.match(JSON.stringify(absent.messages),/attraction_list_unavailable/);
});
test('negatives questions quotations and compounds never authorize map navigation',async()=>{
 for(const text of ['不要打開地圖','打開地圖？','他說打開地圖','附近景點有什麼','附近五個景點嗎','打開地圖然後幫我定位','不要打開第二個景點']){
  const t=setup();await t.say(text);assert.deepEqual(t.calls,[],text);
 }
});
test('attraction permissions gate navigation and model context reads',async()=>{
 const t=setup({canReadAttractions:()=>false});await t.say('附近五個景點');assert.deepEqual(t.calls,[]);
 await t.engine.handle({type:'response.function_call_arguments.done',name:'read_attraction_context',call_id:'x',arguments:'{}'},t.send);
 assert.match(JSON.stringify(t.messages),/attractions_permission_disabled/);
 assert.doesNotMatch(JSON.stringify(t.messages),/"甲"/);
});
test('model context tool cannot navigate and deduplicates repeated call ids',async()=>{
 const t=setup();const e={type:'response.function_call_arguments.done',name:'read_attraction_context',call_id:'x',arguments:'{}'};
 await t.engine.handle(e,t.send);await t.engine.handle(e,t.send);
 assert.deepEqual(t.calls,[]);assert.equal(t.messages.filter(m=>m.item?.type==='function_call_output').length,1);
 assert.ok(actionTools.find(x=>x.name==='read_attraction_context'));
 const propose=actionTools.find(x=>x.name==='propose_menu_action');assert.ok(!propose.parameters.properties.action.enum.includes('open_map'));
});
test('spoken announcement must finish playback before map opens; stop cancels it',async()=>{
 const t=setup({announceNavigation:true});const pending=t.say('附近五個景點');assert.deepEqual(t.calls,[]);
 await t.engine.handle({type:'response.created',response:{id:'r'}},t.send);
 await t.engine.handle({type:'response.done',response:{id:'r',status:'completed'}},t.send);assert.deepEqual(t.calls,[]);
 await t.engine.handle({type:'voice.playback.finished',response_id:'r'},t.send);await pending;assert.deepEqual(t.calls,['nearby']);
 const u=setup({announceNavigation:true});const stopped=u.say('打開地圖');u.engine.stop();await stopped;assert.deepEqual(u.calls,[]);
});
test('new speech cancels pending map navigation before playback completion',async()=>{
 const t=setup({announceNavigation:true});const pending=t.say('打開地圖');
 await t.engine.handle({type:'input_audio_buffer.speech_started',item_id:'new'},t.send);await pending;assert.deepEqual(t.calls,[]);
});

test('model cannot smuggle navigation actions through the menu proposal tool',async()=>{
 const t=setup();await t.engine.handle({type:'response.function_call_arguments.done',name:'propose_menu_action',call_id:'smuggle',arguments:JSON.stringify({action:'nearby_attractions'})},t.send);
 await t.say('好');assert.deepEqual(t.calls,[]);assert.equal(t.engine.pending(),null);assert.match(JSON.stringify(t.messages),/unsupported_action/);
});
test('permission revoked while announcement plays prevents attraction access',async()=>{
 let allowed=true;const t=setup({announceNavigation:true,canReadAttractions:()=>allowed});const p=t.say('附近五個景點');allowed=false;
 await t.engine.handle({type:'response.created',response:{id:'r'}},t.send);await t.engine.handle({type:'response.done',response:{id:'r',status:'completed'}},t.send);await t.engine.handle({type:'voice.playback.finished',response_id:'r'},t.send);await p;assert.deepEqual(t.calls,[]);assert.match(JSON.stringify(t.messages),/attractions_permission_disabled/);
});

test('numbered target identity is pinned before announcement, reordered list is rejected',async()=>{
 const t=setup({announceNavigation:true});const p=t.say('打開第二個景點');
 t.setContext({status:'ready',list:[{number:1,id:'b',name:'乙'},{number:2,id:'a',name:'甲'}]});
 await t.engine.handle({type:'response.created',response:{id:'r'}},t.send);await t.engine.handle({type:'response.done',response:{id:'r',status:'completed'}},t.send);await t.engine.handle({type:'voice.playback.finished',response_id:'r'},t.send);await p;
 assert.deepEqual(t.calls,[]);assert.match(JSON.stringify(t.messages),/stale_attraction_list/);
});
test('closed list during announcement is stale, not a different destination',async()=>{
 const t=setup({announceNavigation:true});const p=t.say('第二個');t.setContext({status:'closed',list:[]});
 await t.engine.handle({type:'response.created',response:{id:'r'}},t.send);await t.engine.handle({type:'response.done',response:{id:'r',status:'completed'}},t.send);await t.engine.handle({type:'voice.playback.finished',response_id:'r'},t.send);await p;
 assert.deepEqual(t.calls,[]);assert.match(JSON.stringify(t.messages),/stale_attraction_list/);
});
test('disabled attraction permission returns actionable settings path without toggling',async()=>{
 const t=setup({canReadAttractions:()=>false});await t.say('附近五個景點');
 assert.match(JSON.stringify(t.messages),/語音助理設定→功能分類/);assert.match(JSON.stringify(t.messages),/休閒及景點/);assert.deepEqual(t.calls,[]);
});

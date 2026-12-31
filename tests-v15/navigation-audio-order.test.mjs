import test from 'node:test';import assert from 'node:assert/strict';import {createActionEngine} from '../public/voice/action-engine.mjs';
function setup(extra={}){const log=[],sent=[];const e=createActionEngine({catalog:()=>[],categories:()=>['串燒料理'],openMap:()=>{log.push('open');return true},announceNavigation:true,announcementTimeout:100,...extra});return {e,log,sent,handle:x=>e.handle(x,x=>sent.push(x))};}
test('both provider playback events still gate map navigation and result; response.done alone cannot open',async()=>{for(const eventType of ['output_audio_buffer.stopped','voice.playback.finished']){const t=setup();const done=t.handle({type:'conversation.item.input_audio_transcription.completed',transcript:'打開地圖'});assert.equal(t.sent[0].type,'response.create');assert.match(t.sent[0].response.instructions,/前往/);assert.deepEqual(t.log,[]);await t.handle({type:'response.created',response:{id:'announcement'}});await t.handle({type:'response.done',response:{id:'announcement',status:'completed'}});assert.deepEqual(t.log,[]);await t.handle({type:eventType,response_id:'old'});assert.deepEqual(t.log,[]);await t.handle({type:eventType,response_id:'announcement'});await done;assert.deepEqual(t.log,['open']);assert.ok(t.sent.some(x=>x.item?.content?.[0]?.text.includes('opened')));}});
test('stop or interruption drops queued navigation, preserves no false success',async()=>{for(const interrupt of [false,true]){const t=setup();const done=t.handle({type:'conversation.item.input_audio_transcription.completed',transcript:'打開地圖'});if(interrupt)await t.handle({type:'input_audio_buffer.speech_started'});else t.e.stop();await done;assert.deepEqual(t.log,[]);assert.ok(!t.sent.some(x=>x.item?.content?.[0]?.text.includes('opened')));}});
test('missing playback acknowledgement times out without navigation',async()=>{const t=setup({announcementTimeout:5});await t.handle({type:'conversation.item.input_audio_transcription.completed',transcript:'打開地圖'});assert.deepEqual(t.log,[]);assert.ok(t.sent.some(x=>x.item?.content?.[0]?.text.includes('failed')));});
test('active provider response finishes before requested announcement',async()=>{const t=setup();await t.handle({type:'response.created',response:{id:'old'}});const done=t.handle({type:'conversation.item.input_audio_transcription.completed',transcript:'打開地圖'});assert.equal(t.sent.length,0);await t.handle({type:'response.done',response:{id:'old'}});assert.equal(t.sent[0].type,'response.create');await t.handle({type:'response.created',response:{id:'new'}});await t.handle({type:'voice.playback.finished',response_id:'new'});assert.deepEqual(t.log,[]);await t.handle({type:'response.done',response:{id:'new',status:'completed'}});await done;assert.deepEqual(t.log,['open']);});
test('read-cart and lookup tool continuations cannot overwrite queued announcement or speak before playback completes',async()=>{for(const name of ['read_cart','lookup_local_information']){const t=setup();await t.handle({type:'response.created',response:{id:'auto'}});const done=t.handle({type:'conversation.item.input_audio_transcription.completed',transcript:'打開地圖'});await t.handle({type:'response.function_call_arguments.done',response_id:'auto',call_id:'other',name,arguments:'{}'});assert.equal(t.sent.filter(x=>x.type==='response.create').length,0);await t.handle({type:'response.done',response:{id:'auto'}});const creates=t.sent.filter(x=>x.type==='response.create');assert.equal(creates.length,1);assert.match(creates[0].response.instructions,/前往/);await t.handle({type:'response.created',response:{id:'announce'}});await t.handle({type:'response.function_call_arguments.done',response_id:'announce',call_id:'other2',name,arguments:'{}'});await t.handle({type:'response.done',response:{id:'announce'}});assert.equal(t.sent.filter(x=>x.type==='response.create').length,1);await t.handle({type:'voice.playback.finished',response_id:'announce'});await done;assert.deepEqual(t.log,['open']);assert.equal(t.sent.filter(x=>x.type==='response.create').length,2);}});
test('different late model proposal cannot supersede explicit navigation awaiting playback',async()=>{const t=setup({catalog:()=>[{id:'x',name:'雞肉',options:[]}]});await t.handle({type:'response.created',response:{id:'auto'}});const done=t.handle({type:'conversation.item.input_audio_transcription.completed',item_id:'u1',transcript:'打開地圖'});await t.handle({type:'response.function_call_arguments.done',response_id:'auto',call_id:'late',name:'propose_menu_action',arguments:JSON.stringify({action:'open_item',dish_id:'x'})});await t.handle({type:'response.done',response:{id:'auto',status:'completed'}});await t.handle({type:'response.created',response:{id:'announcement'}});await t.handle({type:'response.done',response:{id:'announcement',status:'completed'}});await t.handle({type:'output_audio_buffer.stopped',response_id:'announcement'});await done;assert.deepEqual(t.log,['open']);assert.equal(t.e.pending(),null);});
test('幫我介紹飲料 opens and verifies page before any client speech request, no confirmation',async()=>{
 const order=[],sent=[];let visible;const e=createActionEngine({catalog:()=>[],categories:()=>['飲料'],announceNavigation:true,openCategory:category=>{order.push('open:'+category);return new Promise(r=>visible=()=>{order.push('visible');r(true)})},show:x=>{if(x)order.push('confirmation')}});
 const send=x=>{sent.push(x);if(x.type==='response.create')order.push('response.create')};
 const done=e.handle({type:'conversation.item.input_audio_transcription.completed',item_id:'u',transcript:'幫我介紹飲料'},send);
 assert.deepEqual(order,['open:飲料']);assert.equal(sent.length,0);
 visible();await done;assert.deepEqual(order,['open:飲料','visible','response.create']);
 assert.ok(sent.some(x=>x.item?.content?.[0]?.text.includes('opened')));assert.ok(!JSON.stringify(sent).includes('awaiting_user_confirmation'));assert.equal(e.pending(),null);
});
test('page-first rendering blocks competing continuation and reports failure honestly',async()=>{
 for(const ok of [true,false]){
  const sent=[];let resolve;const e=createActionEngine({catalog:()=>[{id:'d',name:'愛玉檸檬'}],categories:()=>[],announceNavigation:true,openItem:()=>new Promise(r=>resolve=r),lookup:async()=>({status:'found'})});
  const send=x=>sent.push(x),done=e.handle({type:'conversation.item.input_audio_transcription.completed',item_id:'u',transcript:'幫我介紹愛玉檸檬'},send);
  await e.handle({type:'response.function_call_arguments.done',response_id:'auto',name:'lookup_local_information',call_id:'lookup',arguments:'{}'},send);
  await e.handle({type:'response.done',response:{id:'auto'}},send);
  assert.equal(sent.filter(x=>x.type==='response.create').length,0);
  resolve(ok);await done;
  assert.equal(sent.filter(x=>x.type==='response.create').length,1);
  const result=sent.find(x=>x.item?.content)?.item.content[0].text;
  assert.match(result,ok?/opened/:/failed/);assert.match(sent.at(-1).response.instructions,ok?/頁面可見/:/未能確認/);
 }
});
test('pre-existing provider response cannot delay opening drinks; new client introduction waits until visible and server response ends',async()=>{
 const log=[],sent=[];const e=createActionEngine({catalog:()=>[],categories:()=>['飲料'],announceNavigation:true,openCategory:()=>{log.push('visible');return true}});
 const send=x=>{sent.push(x);if(x.type==='response.create')log.push('client-speech')};
 await e.handle({type:'response.created',response:{id:'auto'}},send);
 await e.handle({type:'conversation.item.input_audio_transcription.completed',item_id:'u',transcript:'幫我介紹飲料'},send);
 assert.deepEqual(log,['visible']);
 await e.handle({type:'response.done',response:{id:'auto',status:'completed'}},send);
 assert.deepEqual(log,['visible','client-speech']);
});
test('owner drinks phrases distinguish category, named item browsing and explicit ordering',async()=>{
 for(const [phrase,expected] of [['幫我介紹飲料','category'],['我要點飲料','category'],['愛玉檸檬','item'],['幫我介紹愛玉檸檬','item'],['我要點愛玉檸檬','cart']]){
  const log=[],e=createActionEngine({catalog:()=>[{id:'drink',name:'愛玉檸檬',options:[{name:'標準'}]}],categories:()=>['飲料'],announceNavigation:true,openCategory:()=>{log.push('category');return true},openItem:()=>{log.push('item');return true},addCart:(id,option,qty)=>{assert.equal(id,'drink');assert.equal(qty,1);log.push('cart');return true},show:x=>assert.equal(x,null)});
  await e.handle({type:'conversation.item.input_audio_transcription.completed',item_id:phrase,transcript:phrase},event=>{if(event.type==='response.create')assert.equal(log[0],expected)});
  assert.deepEqual(log,[expected],phrase);
 }
});
test('rice recommendations first open the photos, then speak only the top five on a follow-up',async()=>{
 for(const transcript of ['可以推薦飯食的餐點嗎？','我要吃，呃可以推薦飯食的餐點嗎？','我想吃飯食，可以推薦嗎？','可以幫我推薦飯食']){
  let displayed;const sent=[],lookups=[];
  const engine=createActionEngine({catalog:()=>[],categories:()=>['飯類與便當'],manualResponse:true,
   openCategory:category=>{assert.equal(category,'飯類與便當');return new Promise(resolve=>displayed=resolve)},
   lookup:async(...args)=>{lookups.push(args);return {status:'found',items:['滷肉飯','雞肉飯','排骨飯','魯肉便當','魚排飯','看不到的第六道'].map(name=>({name}))}},
   addCart:()=>assert.fail('A recommendation must not change the cart')});
  const send=event=>sent.push(event),say=transcript=>engine.handle({type:'conversation.item.input_audio_transcription.completed',transcript},send);
  const pending=say(transcript);
  assert.deepEqual(sent,[]);displayed(true);await pending;
  assert.deepEqual(lookups,[]);
  assert.match(sent.at(-1).response.instructions,/先看頁面上的餐點照片/);
  await engine.handle({type:'response.done'},send);
  await say('可以幫我推薦這個分類的熱銷餐點嗎？');
  assert.deepEqual(lookups,[['food.menu','飯類與便當']]);
  assert.match(sent.at(-1).response.instructions,/只用語音.*滷肉飯.*雞肉飯.*排骨飯.*魯肉便當.*魚排飯/);
  assert.doesNotMatch(sent.at(-1).response.instructions,/看不到的第六道/);
  assert.match(sent.at(-1).response.instructions,/先不問顧客想看哪一道/);
  engine.stop();
 }
});
test('explicit top five may navigate then speak in the same turn',async()=>{
 let shown;const sent=[];
 const engine=createActionEngine({catalog:()=>[],categories:()=>['飯類與便當'],manualResponse:true,
  openCategory:()=>new Promise(resolve=>shown=resolve),
  lookup:async()=>({status:'found',items:[{name:'滷肉飯'}]})});
 const pending=engine.handle({type:'conversation.item.input_audio_transcription.completed',transcript:'可以推薦飯食的熱銷前三名嗎？'},event=>sent.push(event));
 assert.deepEqual(sent,[]);
 shown(true);await pending;
 assert.match(sent.at(-1).response.instructions,/只用語音.*滷肉飯/);
 engine.stop();
});
test('named dish opens, names only actual options, collects quantity, and adds once',async()=>{
 const dish={id:'rice',name:'滷肉飯',options:[{name:'小份'},{name:'大份'}]};
 const sent=[],opened=[],adds=[];let selected=null;
 const engine=createActionEngine({catalog:()=>[dish],categories:()=>['飯類與便當'],manualResponse:true,openBeforeAdd:true,
  openItem:id=>{opened.push(id);selected={dish_id:id};return true},currentSelection:()=>selected,
  addCart:(...args)=>{adds.push(args);return true}});
 const send=e=>sent.push(e);
 const say=async transcript=>{
  await engine.handle({type:'conversation.item.input_audio_transcription.completed',transcript,item_id:transcript},send);
  await engine.handle({type:'response.done'},send);
 };
 await say('好請幫我請幫我到那個滷肉飯好了');
 assert.deepEqual(opened,['rice']);assert.deepEqual(adds,[]);
 assert.match(sent.at(-1).response.instructions,/小份、大份/);
 await say('大份');
 assert.deepEqual(adds,[]);assert.match(sent.at(-1).response.instructions,/需要幾份/);
 await say('我要點兩份');
 await say('我要點兩份');
 assert.deepEqual(adds,[['rice','大份',2,{spice:'',note:''}]]);
 assert.match(sent.at(-1).response.instructions,/已為您加入購物袋/);
});
test('one available option asks quantity and closing the dish revokes a quantity reply',async()=>{
 const dish={id:'rice',name:'滷肉飯',options:[{name:'標準'}]};
 let selected=null;const sent=[],added=[];
 const engine=createActionEngine({catalog:()=>[dish],categories:()=>[],manualResponse:true,
  openItem:id=>{selected={dish_id:id};return true},currentSelection:()=>selected,
  addCart:(...args)=>{added.push(args);return true}});
 const send=e=>sent.push(e);
 const say=async (transcript,item_id)=>{await engine.handle({type:'conversation.item.input_audio_transcription.completed',transcript,item_id},send);await engine.handle({type:'response.done'},send);};
 await say('打開滷肉飯','open');
 assert.match(sent.at(-1).response.instructions,/需要幾份/);
 selected=null;
 await say('我要兩份','closed');
 assert.deepEqual(added,[]);
 await say('打開滷肉飯','again');
 await say('我要兩份','valid');
 assert.deepEqual(added,[['rice','標準',2,{spice:'',note:''}]]);
});
test('a hidden category reports navigation failure without reading out a recommendation',async()=>{
 const dispatched=[];
 const engine=createActionEngine({catalog:()=>[],categories:()=>['飯類與便當'],manualResponse:true,
  openCategory:()=>false,lookup:()=>assert.fail('Do not load a recommendation when the page did not open')});
 await engine.handle({type:'conversation.item.input_audio_transcription.completed',transcript:'可以推薦飯食的餐點嗎？'},event=>dispatched.push(event));
 assert.match(dispatched[0].item.content[0].text,/failed/);
 assert.match(dispatched[1].response.instructions,/先不要朗讀推薦名單/);
});

test('accepting the category offer reads five names, waits three seconds after playback and asks once',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const sent=[];
 const engine=createActionEngine({catalog:()=>[],categories:()=>['飯類與便當'],manualResponse:true,openCategory:()=>true,
  lookup:async()=>({status:'found',items:['滷肉飯','雞肉飯','排骨飯','魯肉便當','魚排飯','第六道'].map(name=>({name}))})});
 const send=e=>sent.push(e),handle=e=>engine.handle(e,send);
 const say=transcript=>handle({type:'conversation.item.input_audio_transcription.completed',transcript});
 await say('可以幫我推薦飯食');
 assert.match(sent.at(-1).response.instructions,/先不提問/);
 await handle({type:'response.done'});
 const categoryOpened=sent.length;
 t.mock.timers.tick(4999);
 assert.equal(sent.length,categoryOpened);
 t.mock.timers.tick(1);
 assert.match(sent.at(-1).response.instructions,/想聽這一類的熱銷前五名/);
 await handle({type:'response.done'});
 await say('好啊');
 assert.match(sent.at(-1).response.instructions,/只用語音.*滷肉飯.*雞肉飯.*排骨飯.*魯肉便當.*魚排飯/);
 assert.doesNotMatch(sent.at(-1).response.instructions,/第六道/);
 await handle({type:'response.created',response:{id:'ranking'}});
 await handle({type:'response.done',response:{id:'ranking',status:'completed'}});
 const before=sent.length;
 t.mock.timers.tick(5000);
 assert.equal(sent.length,before);
 await handle({type:'voice.playback.finished',response_id:'ranking'});
 t.mock.timers.tick(2999);assert.equal(sent.length,before);
 t.mock.timers.tick(1);assert.equal(sent.length,before+1);
 assert.match(sent.at(-1).response.instructions,/只問一句.*開啟哪一道/);
 t.mock.timers.tick(15000);assert.equal(sent.length,before+1);
 engine.stop();
});

test('speech during the ranking pause suppresses the follow-up question',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const sent=[];
 const engine=createActionEngine({catalog:()=>[],categories:()=>['飯類與便當'],manualResponse:true,openCategory:()=>true,
  lookup:async()=>({status:'found',items:[{name:'滷肉飯'}]})});
 const handle=e=>engine.handle(e,data=>sent.push(data));
 await handle({type:'conversation.item.input_audio_transcription.completed',transcript:'推薦飯食的熱銷前三名'});
 await handle({type:'response.created',response:{id:'ranking'}});
 await handle({type:'response.done',response:{id:'ranking',status:'completed'}});
 await handle({type:'output_audio_buffer.stopped',response_id:'ranking'});
 await handle({type:'input_audio_buffer.speech_started'});
 const before=sent.length;
 t.mock.timers.tick(3000);assert.equal(sent.length,before);
 engine.stop();
});

test('dish notes persist before quantity, with quantity, and after adding',async()=>{
 for(const [messages,expected,after] of [
  [['不要香菜','我要點兩份'],'不要香菜',null],
  [['我要兩份，不要小黃瓜'],'不要小黃瓜',null],
  [['我要兩份','幫我備註不要小黃瓜'],'','不要小黃瓜']
 ]){
  const dish={id:'rice',name:'滷肉飯',options:[{name:'標準'}]};
  const adds=[],notes=[],updated=[];let visible=null;
  const engine=createActionEngine({catalog:()=>[dish],categories:()=>[],manualResponse:true,
   openItem:id=>{visible={dish_id:id};return true},currentSelection:()=>visible,
   writeDishNote:(...args)=>{notes.push(args);return true},noteAddedDish:(...args)=>{updated.push(args);return true},
   addCart:(...args)=>{adds.push(args);return true}});
  for(const transcript of ['打開滷肉飯',...messages]){
   await engine.handle({type:'conversation.item.input_audio_transcription.completed',transcript},()=>{});
   await engine.handle({type:'response.done'},()=>{});
  }
  assert.deepEqual(adds,[['rice','標準',2,{spice:'',note:expected}]]);
  assert.deepEqual(notes,expected?[['rice',expected]]:[]);
  assert.deepEqual(updated,after?[['rice',after]]:[]);
 }
});

test('voice prepares the visible quantity for confirmation without adding it',async()=>{
 const p={id:'rice',name:'滷肉飯',options:[{name:'標準'}]};
 const sent=[],staged=[];
 const engine=createActionEngine({catalog:()=>[p],categories:()=>[],manualResponse:true,openItem:()=>true,
  currentSelection:()=>({dish_id:p.id}),stageDishOrder:(...args)=>{staged.push(args);return true},
  addCart:()=>assert.fail('Confirmed quantity is added by the customer button')});
 const send=e=>sent.push(e),say=transcript=>engine.handle({type:'conversation.item.input_audio_transcription.completed',transcript},send);
 await say('打開滷肉飯');await engine.handle({type:'response.done'},send);
 await say('我要兩份');
 assert.deepEqual(staged,[['rice','標準',2]]);
 assert.match(sent.at(-1).response.instructions,/滷肉飯 標準，共2份，請問正確嗎/);
});


test('spoken confirmation acts once on the active, recently staged item',async()=>{
 const p={id:'rice',name:'滷肉飯',options:[{name:'標準'}]};
 let shown=false;
 const confirmed=[],sent=[];
 const engine=createActionEngine({catalog:()=>[p],categories:()=>[],manualResponse:true,
  currentSelection:()=>shown?{dish_id:p.id}:null,openItem:()=>{shown=true;return true},
  stageDishOrder:()=>true,confirmDishOrder:(...args)=>{shown=false;confirmed.push(args);return true},
  addCart:()=>assert.fail('The same path as the product button must confirm the staged order')});
 const send=e=>sent.push(e);
 const say=async transcript=>{
  await engine.handle({type:'conversation.item.input_audio_transcription.completed',transcript},send);
  await engine.handle({type:'response.done'},send);
 };
 await say('是的');
 await say('打開滷肉飯');
 await say('我要兩份，不要香菜');
 assert.deepEqual(confirmed,[]);
 await say('對');
 await say('是的');
 assert.deepEqual(confirmed,[['rice','標準',2,'不要香菜']]);
 assert.ok(sent.some(e=>e.response?.instructions.includes('請問您還需要加點其他餐點嗎')));
});

test('named dish requests open before asking for choices and keep spoken quantity and remarks',async()=>{
 const dish={id:'pork',name:'手切滷肉飯',options:[{name:'標準份量'},{name:'加滷蛋'}]};
 const menu=[dish,{id:'rice',name:'滷肉飯',options:[{name:'標準'}]}];
 const log=[],sent=[];
 let visible=null;
 const engine=createActionEngine({catalog:()=>menu,categories:()=>[],manualResponse:true,openBeforeAdd:true,
  openItem:id=>{log.push(['item',id]);visible=id;return true},currentSelection:()=>({dish_id:visible}),
  stageDishOrder:(...args)=>{log.push(['stage',...args]);return true},
  writeDishNote:(...args)=>{log.push(['note',...args]);return true},
  confirmDishOrder:(...args)=>{log.push(['add',...args]);return true},
  openCart:()=>{log.push(['cart']);return true},
  readCart:()=>({items:[{name:dish.name,option:'加滷蛋',quantity:2,note:'不要香菜'}],total:280})});
 const send=event=>{sent.push(event);if(event.type==='response.create')log.push(['speech']);};
 const say=async transcript=>{
  await engine.handle({type:'conversation.item.input_audio_transcription.completed',transcript},send);
  await engine.handle({type:'response.done'},send);
 };
 for(const phrase of ['我想吃手切滷肉飯','幫我推薦手切滷肉飯','可以推薦手切滷肉飯嗎？','我要點手切滷肉飯']){
  log.length=0;
  await say(phrase);
  assert.deepEqual(log,[['item','pork'],['speech']],phrase);
  assert.match(sent.at(-1).response.instructions,/想選哪一種/);
 }
 log.length=0;visible=null;
 await say('我要點手切滷肉飯兩份，不要香菜');
 assert.deepEqual(log,[['item','pork'],['note','pork','不要香菜'],['speech']]);
 await say('加滷蛋');
 assert.deepEqual(log.at(-2),['stage','pork','加滷蛋',2]);
 await say('對');
 assert.deepEqual(log.at(-2),['add','pork','加滷蛋',2,'不要香菜']);
 for(const phrase of ['我要結帳','我要買單','呃，我要結賬了']){
  log.length=0;
  await say(phrase);
  assert.deepEqual(log,[['cart'],['speech']],phrase);
  assert.match(sent.at(-1).response.instructions,/"quantity":2.*不要香菜.*"total":280/);
 }
 engine.stop();
});


test('魯味 variants open exactly the enabled 滷味與小菜 category',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const opened=[],sent=[];
 const engine=createActionEngine({catalog:()=>[{id:'rice',name:'滷肉飯',options:[{name:'大'},{name:'小'}]}],categories:()=>['滷味與小菜'],manualResponse:true,
  openCategory:category=>{opened.push(category);return true}});
 const send=e=>sent.push(e),say=transcript=>engine.handle({type:'conversation.item.input_audio_transcription.completed',transcript},send);
 await say('我要點滷肉飯');
 await engine.handle({type:'response.done'},send);
 for(const phrase of ['想吃魯味','我想吃滷味','我要吃魯味小菜','魯味']){
  await say(phrase);
  await engine.handle({type:'response.done'},send);
 }
 assert.deepEqual(opened,Array(4).fill('滷味與小菜'));
 await engine.handle({type:'input_audio_buffer.speech_started'},send);
 const count=sent.length;
 t.mock.timers.tick(5000);
 assert.equal(sent.length,count);
 await say('我不想吃魯味');
 assert.equal(opened.length,4);
 engine.stop();
});

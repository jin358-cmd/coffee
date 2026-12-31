import test from 'node:test';import assert from 'node:assert/strict';import {isCheckoutNavigation} from '../public/voice/checkout-intent.mjs';import {createActionEngine} from '../public/voice/action-engine.mjs';
const commands=['結帳','结账','買單','买单','請幫我結帳','可以幫我買單嗎？','CHECK PLEASE','check please','Check please?','Could I have the check please?'];
test('only explicit checkout navigation commands, no informational or negative intents',()=>{for(const s of commands)assert.equal(isCheckoutNavigation(s),true,s);for(const s of ['不要結帳','先不用買單','怎麼結帳？','可以刷卡買單嗎？','結帳要多少錢','what does check please mean','no check please','如果結帳','幫我結帳並付款'])assert.equal(isCheckoutNavigation(s),false,s);});
for(const empty of [false,true])test('multi-turn explicit checkout opens read-only cart page before response, empty='+empty,async()=>{let opens=0;const sent=[];const e=createActionEngine({catalog:()=>[],categories:()=>[],manualResponse:true,announceNavigation:true,openCart:()=>{opens++;return true},readCart:()=>({items:empty?[]:[{id:'a'}]})});let i=0;for(const transcript of commands){const id='c'+i++;await e.handle({type:'input_audio_buffer.speech_started',item_id:id},x=>sent.push(x));await e.handle({type:'conversation.item.input_audio_transcription.completed',item_id:id,transcript},x=>{if(x.type==='response.create')assert.equal(opens,i);sent.push(x);});}assert.equal(opens,commands.length);const results=sent.filter(x=>x.item?.content?.[0]?.text?.startsWith('網站動作結果')).map(x=>JSON.parse(x.item.content[0].text.split('：')[1]));assert.equal(results.length,commands.length);for(const r of results){assert.equal(r.page,'cart');assert.equal(r.empty,empty);assert.equal(r.payment_selected,false);assert.equal(r.order_submitted,false);}e.stop();});
test('cart read OFF blocks checkout navigation, no permission changes',async()=>{let read=false;const e=createActionEngine({catalog:()=>[],categories:()=>[],canReadCart:()=>false,openCart:()=>assert.fail('must not open'),readCart:()=>{read=true;return{}},manualResponse:true});const sent=[];await e.handle({type:'conversation.item.input_audio_transcription.completed',item_id:'u',transcript:'買單'},x=>sent.push(x));assert.equal(read,false);assert.match(JSON.stringify(sent),/cart_read_disabled/);e.stop();});

test('explicit checkout supersedes pending required-option draft without adding it',async()=>{let opened=0;const e=createActionEngine({catalog:()=>[{id:'r',name:'飯',options:[{name:'大'},{name:'小'}]}],categories:()=>[],manualResponse:true,openCart:()=>{opened++;return true},readCart:()=>({items:[]}),addCart:()=>assert.fail('must not resolve old cart draft')});let i=0;for(const transcript of ['我要點飯','check please']){const id=String(i++);await e.handle({type:'input_audio_buffer.speech_started',item_id:id},()=>{});await e.handle({type:'conversation.item.input_audio_transcription.completed',item_id:id,transcript},()=>{});}assert.equal(opened,1);e.stop();});

for(const change of ['permission','stop','speech'])test('cart render '+change+' prevents subsequent snapshot read',async()=>{let finish,allowed=true,reads=0;const sent=[];const e=createActionEngine({catalog:()=>[],categories:()=>[],manualResponse:true,canReadCart:()=>allowed,openCart:()=>new Promise(r=>finish=r),readCart:()=>{reads++;return {items:[{id:'private'}]}}});const pending=e.handle({type:'conversation.item.input_audio_transcription.completed',item_id:'u',transcript:'結帳'},x=>sent.push(x));if(change==='permission')allowed=false;else if(change==='stop')e.stop();else await e.handle({type:'input_audio_buffer.speech_started',item_id:'next'},x=>sent.push(x));finish(true);await pending;assert.equal(reads,0);assert.doesNotMatch(JSON.stringify(sent),/private/);if(change==='permission'){assert.match(JSON.stringify(sent),/cart_read_disabled/);assert.match(JSON.stringify(sent),/page_opened/);assert.ok(!sent.some(x=>x.type==='response.create'&&x.response?.instructions?.startsWith('購物車頁未開啟')));}e.stop();});

test('guided checkout waits while browsing and opens payment only after the actual cart is reviewed',async()=>{
 const dish={id:'rice',name:'滷肉飯',options:[{name:'大碗'}]};
 const sent=[],log=[];
 const cart={consumptionMode:'到店自取',items:[{name:'滷肉飯',option:'大碗',quantity:2,note:'不要香菜'},{name:'雞肉飯',option:'標準份量',quantity:1}],total:250};
 const engine=createActionEngine({catalog:()=>[dish],categories:()=>[],manualResponse:true,
  openItem:()=>true,addCart:()=>true,openCart:()=>{log.push('cart');return true},
  readCart:()=>cart,openPayment:()=>{log.push('payment');return true}});
 const send=e=>sent.push(e);
 const say=async transcript=>{
  await engine.handle({type:'conversation.item.input_audio_transcription.completed',transcript},send);
  await engine.handle({type:'response.done'},send);
 };
 await say('我要點滷肉飯兩份');
 assert.match(sent.at(-1).response.instructions,/還需要加點其他餐點嗎/);
 const before=sent.length;
 await say('我再看一下');
 assert.equal(sent.length,before);
 await say('沒有，先這樣');
 assert.deepEqual(log,[]);
 assert.match(sent.at(-1).response.instructions,/需要為您開啟購物袋/);
 await say('好的');
 assert.deepEqual(log,['cart']);
 const spoken=JSON.parse(sent.at(-1).response.instructions.split('指令：')[1]);
 assert.deepEqual(spoken,{items:[{name:'滷肉飯',quantity:2,option:'大碗',remarks:'不要香菜'},{name:'雞肉飯',quantity:1}],total:250});
 await say('餐點份數及金額都正確');
 assert.deepEqual(log,['cart','payment']);
 assert.match(sent.at(-1).response.instructions,/已為您開啟付款方式頁/);
 await say('對');
 assert.deepEqual(log,['cart','payment']);
});

test('a changed cart invalidates a spoken checkout confirmation',async()=>{
 const cart={items:[{name:'滷肉飯',option:'大碗',quantity:2,note:'不要香菜'}],total:180};
 const sent=[];
 const engine=createActionEngine({catalog:()=>[],categories:()=>[],manualResponse:true,openCart:()=>true,
  readCart:()=>cart,openPayment:()=>assert.fail('Changed cart must be reviewed again')});
 const send=e=>sent.push(e);
 await engine.handle({type:'conversation.item.input_audio_transcription.completed',transcript:'幫我確認購物車內的餐點'},send);
 await engine.handle({type:'response.done'},send);
 cart.items[0].quantity=3;
 cart.total=270;
 await engine.handle({type:'conversation.item.input_audio_transcription.completed',transcript:'對'},send);
 assert.match(sent.at(-1).response.instructions,/購物袋內容已有變更/);
});


test('spoken choice selects the requested payment method, but spoken acceptance does not confirm payment',async()=>{
 const cart={items:[{name:'滷肉飯',quantity:2}],total:430};
 const sent=[],selections=[];
 const engine=createActionEngine({catalog:()=>[],categories:()=>[],manualResponse:true,openCart:()=>true,
  readCart:()=>cart,openPayment:()=>true,selectPayment:method=>{
   selections.push(method);
   return {status:'selected',label:method==='line'?'LINE Pay':'現金',amount:430};
  }});
 const send=e=>sent.push(e),say=async transcript=>{
  await engine.handle({type:'conversation.item.input_audio_transcription.completed',transcript},send);
  await engine.handle({type:'response.done'},send);
 };
 await say('我要用 LINE Pay');
 assert.deepEqual(selections,[]);
 await say('結帳');
 await say('沒問題');
 assert.match(sent.at(-1).response.instructions,/請問您想使用哪一種方式/);
 await say('我要用 LINE Pay');
 assert.deepEqual(selections,['line']);
 assert.match(sent.at(-1).response.instructions,/新臺幣430元.*LINE Pay.*親自按下/);
 const before=sent.length;
 await say('好的');await say('確認');
 assert.equal(sent.length,before);
 await say('我要現金支付');
 assert.deepEqual(selections,['line','cash']);
});

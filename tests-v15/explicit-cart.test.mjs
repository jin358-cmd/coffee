import test from 'node:test';import assert from 'node:assert/strict';import {createActionEngine} from '../public/voice/action-engine.mjs';
const menu=[{id:'chicken',name:'雞肉',options:[{name:'單份'}]},{id:'rice',name:'飯',options:[{name:'大碗'},{name:'小碗'}]}];
function setup(enabled=true){let added=[];let sent=[];let e=createActionEngine({catalog:()=>menu,categories:()=>[],openItem(){},addCart:(...a)=>{added.push(a);return true},canAddCart:()=>enabled});return {e,added,sent,h:x=>e.handle(x,x=>sent.push(x))};}
const asr=(id,transcript)=>({type:'conversation.item.input_audio_transcription.completed',item_id:id,transcript});
const tool=(args)=>({type:'response.function_call_arguments.done',response_id:'r',call_id:'c',name:'propose_menu_action',arguments:JSON.stringify(args)});
const args={action:'add_to_cart',dish_id:'chicken',option:'單份',quantity:2,spice:'中辣',note:'少鹽'};
test('explicit exact command adds once with qty/spice/note and never submits order',async()=>{const t=setup();await t.h(asr('u','幫我加雞肉兩份中辣備註少鹽'));assert.deepEqual(t.added,[['chicken','單份',2,{spice:'中辣',note:'少鹽'}]]);await t.h(tool(args));await t.h(asr('u','幫我加雞肉兩份中辣備註少鹽'));assert.equal(t.added.length,1);assert.ok(t.sent.some(x=>x.item?.content?.[0]?.text.includes('"order_submitted":false')));});
test('tool first and later same-turn explicit transcript execute without second confirmation',async()=>{const t=setup();await t.h({type:'input_audio_buffer.committed',item_id:'u'});await t.h({type:'response.created',response:{id:'r'}});await t.h(tool(args));assert.equal(t.added.length,0);await t.h(asr('u','幫我加雞肉兩份中辣備註少鹽'));assert.equal(t.added.length,1);});
test('missing exact option asks only for required field and reply completes original instruction',async()=>{const t=setup();await t.h(asr('u','幫我加飯兩份'));assert.equal(t.added.length,0);await t.h(asr('u2','大碗'));assert.deepEqual(t.added,[['rice','大碗',2,{spice:'',note:''}]]);});
test('missing quantity defaults to one without clarification or duplicate bare reply',async()=>{const t=setup();await t.h(asr('u','幫我加雞肉'));assert.equal(t.added.length,1);assert.equal(t.added[0][2],1);await t.h(asr('u2','一份'));assert.equal(t.added.length,1);});
test('OFF prevents explicit write, tool-only confirmed cannot write, browsing/negation cannot write',async()=>{for(const phrase of ['幫我加雞肉兩份','看看雞肉','推薦雞肉','不要加雞肉兩份','如果加雞肉兩份']){const t=setup(phrase!=='幫我加雞肉兩份');await t.h(asr('u',phrase));assert.equal(t.added.length,0);}const t=setup();await t.h(tool({...args,confirmed:true}));assert.equal(t.added.length,0);});
test('ambiguous or injected extra instructions are not silently executed',async()=>{for(const phrase of ['幫我加雞肉兩份和飯一份','幫我加雞肉兩份然後付款','幫我加雞肉兩份大辣中辣']){const t=setup();await t.h(asr('u',phrase));assert.equal(t.added.length,0);}});
test('deictic explicit add uses supplied visible UI selection, not model args',async()=>{
 for(const phrase of ['加入購物車','把這個加入購物車','請幫我把這個加入購物車']){
  const added=[];const e=createActionEngine({catalog:()=>menu,categories:()=>[],currentSelection:()=>({dish_id:'rice',option:'大碗',quantity:3}),addCart:(...a)=>{added.push(a);return true}});
  await e.handle(asr('u',phrase),()=>{});assert.deepEqual(added,[['rice','大碗',3,{spice:'',note:''}]]);
 }
});
test('no visible selection, invalid selection, disabled writes, or view-only speech cannot add',async()=>{
 for(const [selection,enabled,phrase] of [[null,true,'加入購物車'],[{dish_id:'rice',option:'不存在',quantity:1},true,'加入購物車'],[{dish_id:'rice',option:'大碗',quantity:0},true,'加入購物車'],[{dish_id:'rice',option:'大碗',quantity:1},false,'加入購物車'],[{dish_id:'rice',option:'大碗',quantity:1},true,'看看這個']]){
  let added=0;const e=createActionEngine({catalog:()=>menu,categories:()=>[],currentSelection:()=>selection,canAddCart:()=>enabled,addCart:()=>{added++;return true}});await e.handle(asr('u',phrase),()=>{});assert.equal(added,0);
 }
});

test('bare exact dish and quantity plus 我要 directly add; descriptive and unsafe text do not',async()=>{
 for(const phrase of ['雞肉兩份','我要雞肉兩份','請給我雞肉兩份']){const t=setup();await t.h(asr('u',phrase));assert.equal(t.added.length,1);assert.equal(t.added[0][2],2);}
 for(const phrase of ['推薦雞肉兩份','看看雞肉兩份','雞肉兩份好吃','雞肉兩份？','不要雞肉兩份','如果雞肉兩份','雞肉兩份然後付款']){const t=setup();await t.h(asr('u',phrase));assert.equal(t.added.length,0);}
});
test('bounded polite explicit add executes once; permission, required fields and informational questions remain guarded',async()=>{
 for(const phrase of ['可以幫我加雞肉兩份嗎？','小伊能不能幫我加入雞肉兩份嗎？']){
  const t=setup();await t.h(asr('u',phrase));assert.equal(t.added.length,1,phrase);assert.equal(t.e.pending(),null);
 }
 for(const phrase of ['可以幫我不要加雞肉兩份嗎？','你覺得加雞肉兩份可以嗎？','他說可以幫我加雞肉兩份嗎？']){
  const t=setup();await t.h(asr('u',phrase));assert.equal(t.added.length,0,phrase);
 }
 const off=setup(false);await off.h(asr('u','可以幫我加雞肉兩份嗎？'));assert.equal(off.added.length,0);
 const missing=setup();await missing.h(asr('u','可以幫我加飯兩份嗎？'));assert.equal(missing.added.length,0);assert.ok(JSON.stringify(missing.sent).includes('choose_exact_option'));
 await missing.h(asr('v','大碗'));assert.equal(missing.added.length,1);
});
test('named order defaults to one after category recommendation and stale proposal cannot restart it',async()=>{
 const t=setup();await t.h(asr('rank','推薦雞肉'));await t.h(asr('order','我要點雞肉'));
 assert.deepEqual(t.added,[['chicken','單份',1,{spice:'',note:''}]]);assert.equal(t.e.pending(),null);
 await t.h(tool({action:'open_item',dish_id:'rice'}));assert.equal(t.added.length,1);assert.ok(JSON.stringify(t.sent).includes('request_already_handled'));
});
test('tool before named default-quantity order waits for transcript and never duplicates',async()=>{
 const t=setup();await t.h({type:'input_audio_buffer.committed',item_id:'u'});await t.h({type:'response.created',response:{id:'r'}});
 await t.h(tool({action:'add_to_cart',dish_id:'chicken',option:'單份',quantity:1}));assert.equal(t.added.length,0);
 await t.h(asr('u','我要點雞肉'));assert.equal(t.added.length,1);assert.equal(t.added[0][2],1);await t.h(asr('u','我要點雞肉'));assert.equal(t.added.length,1);
});
test('named order still asks only unavoidable option and respects disabled writes',async()=>{
 const t=setup();await t.h(asr('u','我要點飯'));assert.equal(t.added.length,0);assert.ok(JSON.stringify(t.sent).includes('choose_exact_option'));
 await t.h(asr('v','小碗'));assert.deepEqual(t.added,[['rice','小碗',1,{spice:'',note:''}]]);
 const off=setup(false);await off.h(asr('u','我要點雞肉'));assert.equal(off.added.length,0);
});
test('different bare dish after required-option draft navigates only, never applies old dish draft',async()=>{
 const dishes=[{id:'rice',name:'飯',options:[{name:'大碗'},{name:'標準'}]},{id:'sesame',name:'麻油雞',options:[{name:'標準'}]}],added=[],opened=[],sent=[];
 const e=createActionEngine({catalog:()=>dishes,categories:()=>[],openItem:id=>{opened.push(id);return true},addCart:(...a)=>{added.push(a);return true}});
 const say=(id,text)=>e.handle(asr(id,text),x=>sent.push(x));
 await say('u','我要點飯');assert.equal(added.length,0);assert.ok(JSON.stringify(sent).includes('choose_exact_option'));
 await say('v','麻油雞');assert.deepEqual(opened,['sesame']);assert.deepEqual(added,[]);
 await say('w','大碗');assert.deepEqual(added,[],'new named selection revokes old draft');
 await say('x','我要點麻油雞');assert.deepEqual(added,[['sesame','標準',1,{spice:'',note:''}]]);
});
test('explicit new named order cannot inherit pending quantity, spice or note',async()=>{
 const dishes=[{id:'rice',name:'飯',options:[{name:'大碗'},{name:'標準'}]},{id:'sesame',name:'麻油雞',options:[{name:'標準'}]}],added=[];
 const e=createActionEngine({catalog:()=>dishes,categories:()=>[],addCart:(...a)=>{added.push(a);return true}});
 await e.handle(asr('u','我要點飯三份微辣備註少鹽'),()=>{});assert.equal(added.length,0);
 await e.handle(asr('v','我要點麻油雞'),()=>{});assert.deepEqual(added,[['sesame','標準',1,{spice:'',note:''}]]);
});

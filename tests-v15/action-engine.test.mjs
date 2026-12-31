
import test from 'node:test';
import assert from 'node:assert/strict';
import {createActionEngine} from '../public/voice/action-engine.mjs';
function setup(){
 let opened=[],cart=[],t=0,shown;const sent=[];let active=true;
 const engine=createActionEngine({catalog:()=>[{id:'dish1',name:'餐點',options:[{name:'普通'}]}],categories:()=>['飯類'],openItem:id=>opened.push(id),openCategory:c=>opened.push(c),addCart:(...a)=>{cart.push(a);return true},active:()=>active,show:x=>shown=x,now:()=>t,lookup:async()=>({status:'disabled'})});
 const send=x=>sent.push(x);
 const propose=(args,id='c1')=>engine.handle({type:'response.function_call_arguments.done',name:'propose_menu_action',call_id:id,arguments:JSON.stringify(args)},send);
 const speak=(text,id='u1')=>engine.handle({type:'conversation.item.input_audio_transcription.completed',item_id:id,transcript:text},send);
 return {engine,opened,cart,sent,propose,speak,tick:()=>t=50000,deactivate:()=>active=false,shown:()=>shown};
}
test('proposal and bare yes never operate; explicit named request does',async()=>{const s=setup();await s.propose({action:'open_item',dish_id:'dish1'});assert.equal(s.opened.length,0);await s.speak('好。');await s.speak('好。');assert.deepEqual(s.opened,[]);await s.speak('打開餐點','explicit');assert.deepEqual(s.opened,['dish1']);});
test('rejection cancels',async()=>{const s=setup();await s.propose({action:'open_category',category:'飯類'});await s.speak('不要');await s.speak('好','u2');assert.equal(s.opened.length,0);});
test('ambiguous or unrelated answer revokes request',async()=>{const s=setup();await s.propose({action:'open_item',dish_id:'dish1'});await s.speak('多少錢');await s.speak('好','u2');assert.equal(s.opened.length,0);});
test('expired request cannot execute',async()=>{const s=setup();await s.propose({action:'open_item',dish_id:'dish1'});s.tick();await s.speak('好');assert.equal(s.opened.length,0);});
test('stop cancels pending and ignores late output',async()=>{const s=setup();await s.propose({action:'open_item',dish_id:'dish1'});s.engine.stop();await s.speak('好');assert.equal(s.opened.length,0);});
test('cart requires exact option and quantity',async()=>{const s=setup();await s.propose({action:'add_to_cart',dish_id:'dish1',quantity:1});await s.speak('好');assert.equal(s.cart.length,0);await s.propose({action:'add_to_cart',dish_id:'dish1',option:'普通',quantity:2},'c2');await s.speak('好','u2');assert.deepEqual(s.cart,[]);await s.speak('幫我加餐點兩份','explicit');assert.deepEqual(s.cart,[['dish1','普通',2,{spice:'',note:''}]]);});
test('duplicate call does not propose twice; no order submit capability',async()=>{const s=setup();await s.propose({action:'checkout'},'c1');assert.equal(s.engine.pending(),null);await s.propose({action:'open_item',dish_id:'bad'},'c2');assert.equal(s.engine.pending(),null);await s.propose({action:'open_item',dish_id:'dish1'},'c3');await s.speak('好');await s.propose({action:'open_item',dish_id:'dish1'},'c3');assert.equal(s.engine.pending(),null);});
test('proposals never render confirmation cards or emit confirmation questions',async()=>{
 const s=setup();for(const action of [{action:'open_item',dish_id:'dish1'},{action:'open_category',category:'飯類'},{action:'add_to_cart',dish_id:'dish1',option:'普通',quantity:1}]){
 await s.propose(action,JSON.stringify(action));assert.equal(s.shown(),null);assert.equal(s.engine.pending(),null);
 }assert.equal(s.opened.length,0);assert.equal(s.cart.length,0);assert.ok(!JSON.stringify(s.sent).includes('awaiting_user_confirmation'));assert.ok(JSON.stringify(s.sent).includes('suggestion_only'));
});
test('stale model suggestions cannot create a bare-yes authorization',async()=>{const s=setup();await s.propose({action:'open_item',dish_id:'dish1'},'c1');await s.propose({action:'add_to_cart',dish_id:'dish1',option:'普通',quantity:2},'c2');await s.speak('好');assert.equal(s.opened.length,0);assert.equal(s.cart.length,0);assert.equal(s.engine.pending(),null);});
test('customer names exact dish after suggestion: opens directly but never adds',async()=>{
 const s=setup();await s.propose({action:'add_to_cart',dish_id:'dish1',option:'普通',quantity:2});await s.speak('餐點');assert.deepEqual(s.opened,['dish1']);assert.deepEqual(s.cart,[]);assert.equal(s.shown(),null);
});

for(const speechEvent of [true,false])test('new ordinary turn revokes pending page navigation without stale completion blocking response (speech='+speechEvent+')',async()=>{
 let finish;const sent=[];
 const engine=createActionEngine({catalog:()=>[],categories:()=>['飲料'],openCategory:()=>new Promise(r=>finish=r),manualResponse:true,announceNavigation:true});
 const send=e=>sent.push(e);
 const old=engine.handle({type:'conversation.item.input_audio_transcription.completed',item_id:'a',transcript:'幫我介紹飲料'},send);
 if(speechEvent)await engine.handle({type:'input_audio_buffer.speech_started',item_id:'b'},send);
 await engine.handle({type:'conversation.item.input_audio_transcription.completed',item_id:'b',transcript:'你好'},send);
 assert.equal(sent.filter(e=>e.type==='response.create').length,1);
 finish(true);await old;
 assert.equal(sent.filter(e=>e.type==='response.create').length,1,'stale page result must not resume old introduction');
 engine.stop();
});

for(const transcript of ['我要点麻油鸡','我要點麻油雞'])test('script variant explicit order '+transcript,async()=>{
 const ops=[];const engine=createActionEngine({catalog:()=>[{id:'m',name:'麻油雞',options:[{name:'標準'}]}],categories:()=>['飲料'],openBeforeAdd:true,openItem:id=>{ops.push(['open',id]);return true},addCart:(id,o,q)=>{ops.push(['add',id,q]);return true}});
 await engine.handle({type:'conversation.item.input_audio_transcription.completed',item_id:'u',transcript},()=>{});assert.deepEqual(ops,[['open','m'],['add','m',1]]);engine.stop();
});
for(const transcript of ['帮我介绍饮料','幫我介紹飲料'])test('script variant category '+transcript,async()=>{const ops=[];const e=createActionEngine({catalog:()=>[],categories:()=>['飲料'],openCategory:c=>{ops.push(c);return true}});await e.handle({type:'conversation.item.input_audio_transcription.completed',item_id:'u',transcript},()=>{});assert.deepEqual(ops,['飲料']);e.stop();});
test('點餐頁 suffix opens named item, never cart',async()=>{const ops=[];const e=createActionEngine({catalog:()=>[{id:'m',name:'麻油雞'}],categories:()=>[],openItem:id=>{ops.push(id);return true},addCart:()=>assert.fail('browsing is not ordering')});await e.handle({type:'conversation.item.input_audio_transcription.completed',item_id:'u',transcript:'幫我開啟麻油雞的點餐頁'},()=>{});assert.deepEqual(ops,['m']);e.stop();});

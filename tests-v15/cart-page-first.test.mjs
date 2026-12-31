import test from 'node:test';import assert from 'node:assert/strict';import {createActionEngine} from '../public/voice/action-engine.mjs';
function setup(){const log=[],sent=[];let resolve,allowed=true;const e=createActionEngine({catalog:()=>[{id:'tw-141',name:'麻油雞',options:[{name:'標準'}]}],categories:()=>['火鍋與熱炒'],openBeforeAdd:true,announceNavigation:true,canAddCart:()=>allowed,openItem:id=>{log.push('open:'+id);return new Promise(r=>resolve=r)},addCart:(id,option,qty)=>{log.push('add:'+id+':'+qty);return true}});return {e,log,sent,handle:event=>e.handle(event,x=>{sent.push(x);if(x.type==='response.create')log.push('speech')}),render:ok=>resolve(ok),disable:()=>allowed=false};}
const asr={type:'conversation.item.input_audio_transcription.completed',item_id:'u',transcript:'我要點麻油雞'};
const tool={type:'response.function_call_arguments.done',name:'propose_menu_action',call_id:'c',response_id:'r',arguments:JSON.stringify({action:'add_to_cart',dish_id:'tw-141',option:'標準',quantity:1})};
test('named order opens visible page before add and speech; early tool and duplicate ASR cannot duplicate',async()=>{
 const t=setup();await t.handle({type:'input_audio_buffer.committed',item_id:'u'});await t.handle({type:'response.created',response:{id:'r'}});await t.handle(tool);assert.deepEqual(t.log,[]);
 const task=t.handle(asr);assert.deepEqual(t.log,['open:tw-141']);await t.handle({...tool,call_id:'late'});assert.equal(t.log.length,1);
 t.render(true);await task;await t.handle(asr);assert.deepEqual(t.log,['open:tw-141','add:tw-141:1']);await t.handle({type:'response.done',response:{id:'r'}});assert.deepEqual(t.log,['open:tw-141','add:tw-141:1','speech']);
 assert.ok(t.sent.some(x=>x.item?.content?.[0]?.text.includes('"page_opened":true')));assert.ok(!JSON.stringify(t.sent).includes('awaiting_user_confirmation'));
});
test('failed page, stop, VAD interruption or revoked cart permission never writes',async()=>{
 for(const mode of ['fail','stop','speech','off']){
  const t=setup(),task=t.handle(asr);assert.equal(t.log[0],'open:tw-141');
  if(mode==='stop')t.e.stop();if(mode==='speech')await t.handle({type:'input_audio_buffer.speech_started',item_id:'new'});if(mode==='off')t.disable();
  t.render(mode!=='fail');await task;assert.ok(!t.log.some(x=>x.startsWith('add:')),mode);assert.ok(!JSON.stringify(t.sent).includes('added_to_cart'),mode);
 }
});

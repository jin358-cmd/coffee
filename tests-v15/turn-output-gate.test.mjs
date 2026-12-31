import test from 'node:test';import assert from 'node:assert/strict';import {createTurnOutputGate} from '../public/voice/turn-output-gate.mjs';
const tick=()=>new Promise(r=>setTimeout(r,15));
test('automatic response drain + delayed render both gate output and discarded audio never reaches playback',async()=>{
 const sent=[],processed=[];let finish,muted=false;const g=createTurnOutputGate({automatic:true,sendRaw:e=>sent.push(e),silence:()=>muted=true,allow:()=>muted=false,failed:assert.fail,process:async(e,send)=>{processed.push(e);if(e.type.includes('transcription.completed')){await new Promise(r=>finish=r);send({type:'response.create'});}}});
 await g.receive({type:'input_audio_buffer.speech_started'});
 await g.receive({type:'response.created',response:{id:'auto'}});
 await g.receive({type:'response.output_audio.delta',response_id:'auto',delta:'AAAA'});
 const pending=g.receive({type:'conversation.item.input_audio_transcription.completed',item_id:'u'});
 finish();await pending;assert.equal(sent.filter(e=>e.type==='response.create').length,0);
 await g.receive({type:'response.done',response:{id:'auto'}});assert.equal(sent.filter(e=>e.type==='response.create').length,1);
 await g.receive({type:'response.created',response:{id:'manual'}});assert.equal(muted,false);
 assert.ok(!processed.some(e=>e.response_id==='auto'||e.response?.id==='auto'));
 await g.receive({type:'response.output_audio.delta',response_id:'auto',delta:'AAAA'});assert.ok(!processed.some(e=>e.response_id==='auto'));
 g.close();
});
test('long speech does not time out, missing ASR after speech stops fails closed, no queued resume',async()=>{
 const failures=[],sent=[];const g=createTurnOutputGate({timeoutMs:5,sendRaw:e=>sent.push(e),silence(){},allow:assert.fail,failed:m=>failures.push(m),process:()=>{}});
 await g.receive({type:'input_audio_buffer.speech_started'});await tick();assert.equal(failures.length,0);
 await g.receive({type:'input_audio_buffer.speech_stopped'});await tick();assert.equal(failures.length,1);
 g.send({type:'response.create'});await g.receive({type:'response.created',response:{id:'late'}});assert.equal(sent.length,0);
});
test('stop/new turn revokes delayed prior render and duplicate ASR does not mute current response',async()=>{
 let finish;const sent=[];let mutes=0;const g=createTurnOutputGate({sendRaw:e=>sent.push(e),silence:()=>mutes++,allow(){},failed:assert.fail,process:async(e,send)=>{if(e.type.includes('transcription.completed')){await new Promise(r=>finish=r);send({type:'response.create'});}}});
 await g.receive({type:'input_audio_buffer.speech_started'});
 const pending=g.receive({type:'conversation.item.input_audio_transcription.completed',item_id:'u'});
 g.close();finish();await pending;assert.equal(sent.length,0);
 const h=createTurnOutputGate({sendRaw:e=>sent.push(e),silence:()=>mutes++,allow(){},failed:assert.fail,process:(e,send)=>{if(e.type.includes('transcription.completed'))send({type:'response.create'})}});
 await h.receive({type:'conversation.item.input_audio_transcription.completed',item_id:'v'});await h.receive({type:'response.created',response:{id:'r'}});
 const n=mutes;await h.receive({type:'conversation.item.input_audio_transcription.completed',item_id:'v'});assert.equal(mutes,n);h.close();
});
test('a map announcement can play and finish while the navigation waits for playback',async()=>{
 const sent=[];let finish;
 const gate=createTurnOutputGate({automatic:true,sendRaw:e=>sent.push(e),silence(){},allow(){},failed:assert.fail,
  process:async(e,send)=>{
   if(e.type.includes('transcription.completed')){
    const played=new Promise(resolve=>finish=resolve);
    send({type:'response.create'},{announcement:true});
    await played;
   }
   if(e.type==='voice.playback.finished')finish();
  }});
 await gate.receive({type:'input_audio_buffer.speech_started'});
 const turn=gate.receive({type:'conversation.item.input_audio_transcription.completed',item_id:'map'});
 await gate.receive({type:'response.created',response:{id:'automatic'}});
 assert.deepEqual(sent,[]);
 await gate.receive({type:'response.done',response:{id:'automatic'}});
 assert.deepEqual(sent,[{type:'response.create'}]);
 await gate.receive({type:'response.created',response:{id:'announce'}});
 await gate.receive({type:'response.done',response:{id:'announce'}});
 await gate.receive({type:'voice.playback.finished',response_id:'announce'});
 await turn;
 gate.close();
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {createOpenAIVoicePreviewHandler} from '../voice-openai-preview.mjs';

const env={OPENAI_API_KEY:'server-only-key',CHAOXI_VOICE_TEST_TOKEN:'passcode'};
const url='https://example.test/api/voice-openai-preview?voice=marin';
const req=(voiceUrl=url,headers={})=>new Request(voiceUrl,{method:'POST',headers:{Origin:'https://example.test',Authorization:'Bearer passcode',...headers}});
test('OpenAI voice preview uses a fixed phrase and keeps its key on the server',async()=>{
 let input;
 const preview=createOpenAIVoicePreviewHandler({upstream:async(upstreamUrl,options)=>{
  assert.equal(upstreamUrl,'https://api.openai.com/v1/audio/speech');
  assert.equal(options.headers.Authorization,'Bearer server-only-key');
  input=JSON.parse(options.body);return new Response(new Uint8Array([1,2,3]),{headers:{'Content-Type':'audio/mpeg'}});
 }});
 const response=await preview(req(),env);
 assert.equal(response.status,200);assert.equal(response.headers.get('Content-Type'),'audio/mpeg');
 assert.equal(input.voice,'marin');assert.match(input.input,/嘉恩咖啡/);
 assert.equal((await response.arrayBuffer()).byteLength,3);
});
test('preview rejects invalid origin, passcode and voice before upstream',async()=>{
 const preview=createOpenAIVoicePreviewHandler({upstream:async()=>{throw Error('unexpected upstream')}});
 assert.equal((await preview(req(url,{Origin:'https://other.test'}),env)).status,403);
 assert.equal((await preview(req(url,{Authorization:'Bearer bad'}),env)).status,401);
 assert.equal((await preview(req('https://example.test/api/voice-openai-preview?voice=eve'),env)).status,400);
 assert.equal((await preview(req(),{})).status,503);
});

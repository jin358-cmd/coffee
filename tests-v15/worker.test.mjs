
import test from 'node:test';import assert from 'node:assert/strict';import worker from '../worker.mjs';
test('static routes use isolated assets binding',async()=>{const r=await worker.fetch(new Request('https://test/'),{ASSETS:{fetch:()=>new Response('v1.5')}});assert.equal(await r.text(),'v1.5')});
test('voice endpoints reject GET and missing secrets without upstream',async()=>{assert.equal((await worker.fetch(new Request('https://test/api/voice-openai'),{})).status,405);assert.equal((await worker.fetch(new Request('https://test/api/voice-openai',{method:'POST'}),{})).status,503)});
test('bad passcode and malformed SDP are rejected',async()=>{const env={OPENAI_API_KEY:'test-only',CHAOXI_VOICE_TEST_TOKEN:'test-only'};assert.equal((await worker.fetch(new Request('https://test/api/voice-openai',{method:'POST'}),env)).status,401);assert.equal((await worker.fetch(new Request('https://test/api/voice-openai',{method:'POST',headers:{Authorization:'Bearer test-only'},body:'bad'}),env)).status,400)});


test('cross-origin voice requests are denied before any provider call',async()=>{const env={OPENAI_API_KEY:'test',CHAOXI_VOICE_TEST_TOKEN:'test'};const r=await worker.fetch(new Request('https://test/api/voice-openai',{method:'POST',headers:{Origin:'https://elsewhere',Authorization:'Bearer test'},body:'v=0'}),env);assert.equal(r.status,403)});
test('oversize SDP is rejected without provider request',async()=>{const env={OPENAI_API_KEY:'test',CHAOXI_VOICE_TEST_TOKEN:'test'};const r=await worker.fetch(new Request('https://test/api/voice-openai',{method:'POST',headers:{Authorization:'Bearer test'},body:'v=0'+'x'.repeat(65536)}),env);assert.equal(r.status,413)});
test('provider error response cannot expose upstream error or API key',async()=>{const original=globalThis.fetch;globalThis.fetch=async()=>new Response('private-provider-detail',{status:401});try{const r=await worker.fetch(new Request('https://test/api/voice-grok',{method:'POST',headers:{Authorization:'Bearer test'}}),{XAI_API_KEY:'test',CHAOXI_VOICE_TEST_TOKEN:'test'});assert.equal(r.status,502);assert.ok(!(await r.text()).includes('private-provider-detail'));}finally{globalThis.fetch=original;}});


test('Grok failures expose only safe diagnostic class and upstream numeric status',async()=>{
 const original=globalThis.fetch;
 try{for(const [status,code] of [[400,'provider_request_rejected'],[401,'provider_authentication_failed'],[403,'provider_permission_denied'],[429,'provider_rate_limited'],[500,'provider_unavailable']]){
 globalThis.fetch=async()=>new Response('SECRET_PROVIDER_BODY',{status});
 const r=await worker.fetch(new Request('https://test/api/voice-grok',{method:'POST',headers:{Authorization:'Bearer test'}}),{XAI_API_KEY:'SECRET_KEY',CHAOXI_VOICE_TEST_TOKEN:'test'});
 assert.equal(r.status,502);assert.equal(r.headers.get('X-Voice-Error'),code);assert.equal(r.headers.get('X-Voice-Upstream-Status'),String(status));assert.equal(r.headers.get('Cache-Control'),'no-store');assert.ok(!(await r.text()).includes('SECRET'));
 }}finally{globalThis.fetch=original;}
});
test('Grok no token and provider network failure have distinct safe classes',async()=>{
 const original=globalThis.fetch;const request=()=>new Request('https://test/api/voice-grok',{method:'POST',headers:{Authorization:'Bearer test'}});const env={XAI_API_KEY:'test',CHAOXI_VOICE_TEST_TOKEN:'test'};
 try {globalThis.fetch=async()=>Response.json({});assert.equal((await worker.fetch(request(),env)).headers.get('X-Voice-Error'),'missing_ephemeral_token');globalThis.fetch=async()=>{throw new Error('PRIVATE_NETWORK_DETAIL')};const r=await worker.fetch(request(),env);assert.equal(r.headers.get('X-Voice-Error'),'provider_connection_failed');assert.ok(!(await r.text()).includes('PRIVATE'));}finally{globalThis.fetch=original;}
});
test('both voice endpoints distinguish upstream 401/403 from site passcode failure',async()=>{
 const old=globalThis.fetch;let calls=0;const env={OPENAI_API_KEY:'SECRET_KEY',XAI_API_KEY:'SECRET_KEY',CHAOXI_VOICE_TEST_TOKEN:'synthetic'};
 try{for(const provider of ['openai','grok']){
  const request=token=>new Request('https://test/api/voice-'+provider,{method:'POST',headers:{Authorization:'Bearer '+token,Origin:'https://test'},body:'v=0'});
  globalThis.fetch=async()=>{calls++;throw new Error('must not call')};
  const before=calls;const denied=await worker.fetch(request('wrong'),env);assert.equal(denied.status,401);assert.equal(denied.headers.get('X-Voice-Error'),null);assert.equal(calls,before);
  for(const [status,code] of [[401,'provider_authentication_failed'],[403,'provider_permission_denied']]){
   globalThis.fetch=async()=>new Response('SECRET_UPSTREAM_BODY',{status});
   const res=await worker.fetch(request('synthetic'),env);assert.equal(res.status,502);assert.equal(res.headers.get('X-Voice-Error'),code);assert.equal(res.headers.get('Cache-Control'),'no-store');assert.ok(!(await res.text()).includes('SECRET'));
  }
 }}finally{globalThis.fetch=old}
});
test('OpenAI initial offer config disables automatic response before browser acknowledgement while retaining chosen voice',async()=>{
 const original=globalThis.fetch;let session;
 globalThis.fetch=async(url,opts)=>{session=JSON.parse(opts.body.get('session'));return new Response('v=0')};
 try{await worker.fetch(new Request('https://test/api/voice-openai?voice=shimmer',{method:'POST',headers:{Authorization:'Bearer synthetic'},body:'v=0'}),{OPENAI_API_KEY:'synthetic',CHAOXI_VOICE_TEST_TOKEN:'synthetic'});
 assert.equal(session.audio.input.turn_detection.create_response,false);assert.equal(session.audio.input.turn_detection.type,'server_vad');assert.equal(session.audio.output.voice,'shimmer');
 }finally{globalThis.fetch=original}
});

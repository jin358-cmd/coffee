import test from 'node:test';import assert from 'node:assert/strict';import {createOpenAICheckHandler} from '../voice-openai-check.mjs';import {installOpenAIConnectionCheck} from '../public/voice/openai-connection-check.mjs';
const env={OPENAI_API_KEY:'SECRET_SERVER_KEY',CHAOXI_VOICE_TEST_TOKEN:'SYNTHETIC_PASS'};
const req=(headers={},method='POST')=>new Request('https://test/api/voice-openai-check',{method,headers:{Origin:'https://test',Authorization:'Bearer SYNTHETIC_PASS',...headers}});
test('method, origin, missing origin, bad passcode and configuration fail without upstream',async()=>{let calls=0;const check=createOpenAICheckHandler({upstream:async()=>{calls++;throw new Error('must not run')}});for(const [r,e,status] of [[req({},'GET'),env,405],[req({Origin:'https://other'}),env,403],[req({Origin:''}),env,403],[req({'Sec-Fetch-Site':'cross-site'}),env,403],[req({Authorization:'wrong'}),env,401],[req(),{},503],[req(),{CHAOXI_VOICE_TEST_TOKEN:'SYNTHETIC_PASS'},503]]){const res=await check(r,e);assert.equal(res.status,status);assert.equal(res.headers.get('Cache-Control'),'no-store');}assert.equal(calls,0);});
test('success validates and discards ephemeral value with no credential/body propagation',async()=>{let options;const check=createOpenAICheckHandler({upstream:async(url,o)=>{assert.equal(url,'https://api.openai.com/v1/realtime/client_secrets');options=o;return Response.json({value:'SECRET_EPHEMERAL',extra:'SECRET_BODY'})}});const res=await check(req(),env);assert.equal(res.status,200);assert.equal(options.headers.Authorization,'Bearer SECRET_SERVER_KEY');assert.ok(options.signal instanceof AbortSignal);assert.equal(options.redirect,'error');assert.deepEqual(JSON.parse(options.body),{expires_after:{anchor:'created_at',seconds:10},session:{type:'realtime',model:'gpt-realtime-2.1'}});const text=await res.text();assert.ok(!text.includes('SECRET'));assert.deepEqual(JSON.parse(text),{status:'ok',scope:'server-to-openai-only',rateLimitScope:'local-isolate'});});
test('upstream 401/403/429/errors produce only fixed safe status, no provider bodies',async()=>{for(const [status,code] of [[401,'provider_authentication_failed'],[403,'provider_permission_denied'],[429,'provider_rate_limited'],[400,'provider_request_rejected'],[500,'provider_unavailable']]){const check=createOpenAICheckHandler({upstream:async()=>new Response('SECRET_DETAIL',{status})});const res=await check(req(),env);assert.equal(res.status,502);const body=await res.text();assert.equal(JSON.parse(body).status,code);assert.ok(!body.includes('SECRET'));}for(const [name,code] of [['Error','provider_connection_failed'],['AbortError','provider_timeout'],['TimeoutError','provider_timeout']]){const check=createOpenAICheckHandler({upstream:async()=>{throw Object.assign(new Error('SECRET_NETWORK_DETAIL'),{name})}});assert.equal((await (await check(req(),env)).json()).status,code);}});
test('invalid, absent, oversized ephemeral response cannot be reported as ready',async()=>{for(const response of [()=>Response.json({}),()=>Response.json({value:0}),()=>new Response('not-json'),()=>new Response('x'.repeat(65537))]){const check=createOpenAICheckHandler({upstream:async()=>response()});const res=await check(req(),env);assert.equal(res.status,502);assert.ok(!['ok'].includes((await res.json()).status));}});
test('isolate-level rolling 1/min quota reserves attempts before await, failures count and expires',async()=>{let time=0,calls=0;const check=createOpenAICheckHandler({now:()=>time,upstream:async()=>{calls++;return new Response('SECRET',{status:403})}});const results=await Promise.all(Array.from({length:2},()=>check(req(),env)));assert.deepEqual(results.map(r=>r.status),[502,429]);assert.equal(calls,1);assert.equal(results[1].headers.get('Retry-After'),'60');time=60001;assert.equal((await check(req(),env)).status,502);assert.equal(calls,2);});
test('frontend uses existing passcode and independent endpoint only, no microphone or call changes',async()=>{const node=()=>({value:'',append(){},setAttribute(){},addEventListener(k,f){this[k]=f},focus(){}});const panel=node(),token=node();let calls=0,resolve;const {button,status}=installOpenAIConnectionCheck({panel,token,document:{createElement:node},fetcher:(url,options)=>{calls++;assert.equal(url,'/api/voice-openai-check');assert.equal(options.headers.Authorization,'Bearer SYNTHETIC_PASS');assert.equal(options.body,undefined);assert.equal(options.cache,'no-store');return new Promise(r=>resolve=r)}});await button.click();assert.equal(calls,0);token.value='SYNTHETIC_PASS';const first=button.click();await button.click();assert.equal(calls,1);assert.equal(button.disabled,true);resolve(Response.json({status:'ok',value:'MUST_NOT_DISPLAY'}));await first;assert.equal(button.disabled,false);assert.match(status.textContent,/尚未測試麥克風/);assert.ok(!status.textContent.includes('MUST_NOT_DISPLAY'));});
test('Worker dispatches protected check route without falling through to static assets',async()=>{const {default:worker}=await import('../worker.mjs');let assets=0;const res=await worker.fetch(req({Authorization:'wrong'}),{...env,ASSETS:{fetch:()=>{assets++;return new Response('incorrect')}}});assert.equal(res.status,401);assert.equal(assets,0);assert.equal((await res.json()).status,'invalid_passcode');});
test('check UI distinguishes site passcode from upstream authentication and permission without raw details',async()=>{
 const node=()=>({value:'SYNTHETIC',append(){},setAttribute(){},addEventListener(k,f){this[k]=f}});
 for(const [code,expected] of [['invalid_passcode',/通行碼無效/],['provider_authentication_failed',/上游 401/],['provider_permission_denied',/上游 403/],['SECRET_UNKNOWN',/未成功/],['toString',/未成功/],['__proto__',/未成功/]]){
  const {button,status}=installOpenAIConnectionCheck({panel:node(),token:node(),document:{createElement:node},fetcher:async()=>Response.json({status:code,detail:'SECRET_BODY'},{status:502})});
  await button.click();assert.match(status.textContent,expected);assert.ok(!status.textContent.includes('SECRET'));
 }
});

test('configured model used without transcripts, navigation, SDP or response generation',async()=>{
 let body;
 const check=createOpenAICheckHandler({upstream:async(url,o)=>{body=JSON.parse(o.body);return Response.json({value:'MOCK'})}});
 await check(req(),{...env,CHAOXI_REALTIME_MODEL:'configured-test-model'});
 assert.deepEqual(body.session,{type:'realtime',model:'configured-test-model'});
});
test('UI advertises usage before click, stays within diagnostics and rejects false success',async()=>{
 const node=()=>({value:'SYNTHETIC',children:[],append(...n){this.children.push(...n)},setAttribute(){},addEventListener(k,f){this[k]=f}});
 const panel=node();let calls=0;
 const {button,status}=installOpenAIConnectionCheck({panel,token:node(),document:{createElement:node},fetcher:async()=>{calls++;return Response.json({status:'ok',value:'SECRET'},{status:502})}});
 assert.equal(calls,0);assert.match(status.textContent,/可能產生供應商用量/);assert.match(status.textContent,/不開麥克風/);
 await button.click();assert.equal(calls,1);assert.match(status.textContent,/未成功/);assert.ok(!status.textContent.includes('SECRET'));
 assert.equal(installOpenAIConnectionCheck({panel:null}),null);
});
test('frontend hook explicitly locates existing diagnostics details without touching Grok',async()=>{
 const {readFile}=await import('node:fs/promises');
 const source=await readFile(new URL('../public/voice/openai-browser.mjs',import.meta.url),'utf8');
 assert.ok(source.includes("installOpenAIConnectionCheck({panel:panel.querySelector('[data-navigation-diagnostics]'),token,document})"));
 assert.ok(source.includes("installGrokConnectionCheck({panel,token,document})"));
 const ui=await readFile(new URL('../public/voice/openai-connection-check.mjs',import.meta.url),'utf8');
 assert.ok(!/getUserMedia|RTCPeerConnection|WebSocket|session.update|response.create|\.play\(/.test(ui));
});

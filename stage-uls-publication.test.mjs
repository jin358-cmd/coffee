import test from 'node:test';
import assert from 'node:assert/strict';
import {CoffeeUlsReleases,ulsPublication} from './uls-publication.mjs';

const origin='https://jiaen-coffee-sandbox.jin358.workers.dev';
const endpoint='/api/uls-publish';
const env={
 COFFEE_SUPABASE_URL:'https://abcdefghijklmnopqrst.supabase.co',COFFEE_SUPABASE_SERVICE_KEY:'sb_secret_test',
 COFFEE_STAGE_ORIGIN:origin,CHAOXI_STAGE_APPROVED_ORIGIN:origin,CHAOXI_STAGE_ENABLED:'true',
 CHAOXI_STAGE_MODE:'public_stage_fixture',MERCHANT_PAYMENT_ORIGIN:origin,
 CHAOXI_STAGE_PAYMENT_ADMIN_LIMIT:{limit:async()=>({success:true})},
 MERCHANT_PAYMENT_STORE:{idFromName:id=>id,get:()=>({fetch:async()=>new Response(null,{status:204})})},
};
const request=(path,body,headers={})=>new Request(origin+path,body===undefined?undefined:{
 method:'POST',body:JSON.stringify(body),
 headers:{Origin:origin,'Content-Type':'application/json','X-Merchant-Store':'jiaen-coffee','CF-Connecting-IP':'192.0.2.8',...headers},
});
const call=(request,options=env)=>ulsPublication(request,options,new URL(request.url));

test('cloud publication requires merchant access, replaces image data, and writes public version last',async t=>{
 const writes=[];
 let failVersion=false;
 let current=null;
 const options={...env,COFFEE_ULS_INITIAL_VERSION:'1.0.225'};
 const publisher=new CoffeeUlsReleases(null,options);
 options.COFFEE_ULS_RELEASES={getByName:()=>publisher};
 t.mock.method(globalThis,'fetch',async(url,options)=>{
  const path=new URL(url).pathname;
  assert.equal(options.headers.apikey,'sb_secret_test');
  assert.equal(options.headers.Authorization,'Bearer sb_secret_test');
  if(options.method==='POST'){
   writes.push({path,body:options.body});
   if(path.endsWith('/current.json'))current=JSON.parse(options.body);
   return new Response(null,{status:failVersion&&path.includes('/releases/')?500:200});
  }
  if(path.startsWith('/storage/v1/bucket/'))return new Response(null,{status:200});
  if(path.endsWith('/current.json'))return current?Response.json(current):Response.json({statusCode:'404'},{status:400});
  if(path.includes('/photos/'))return new Response('test bytes');
  throw Error('unexpected storage request');
 });
 const image='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aYioAAAAASUVORK5CYII=';
 const draft={tpl:{name:'嘉恩咖啡'},builder:{coverLayout:{slides:{0:{image}}}},drinkToppingVisibility:['珍珠','仙草凍']};
 assert.equal((await call(request(endpoint,draft))).status,401);
 assert.equal(writes.length,0);
 assert.equal((await(await call(request(endpoint+'/status'))).json()).ready,true);
 assert.equal((await(await call(request(endpoint+'/status'),{})).json()).ready,false);
 const auth={Authorization:'Bearer merchant-test-code'};
 const publish=()=>call(request(endpoint,draft,auth),options);
 const success=await publish();
 assert.equal(success.status,201);
 assert.equal((await success.json()).version,'1.0.226');
 assert.equal(writes.length,3);
 assert.match(writes[0].path,/\/photos\/[a-f0-9]{64}\.png$/);
 assert.match(writes[1].path,/\/releases\//);
 assert.match(writes[2].path,/\/current\.json$/);
 const release=JSON.parse(writes[2].body);
 assert.deepEqual(release.data.drinkToppingVisibility,draft.drinkToppingVisibility);
 const imgUrl=release.data.builder.coverLayout.slides[0].image;
 assert.match(imgUrl,/^\/api\/uls-publish\/photo\/[a-f0-9]{64}\.png$/);
 assert.equal((await call(request(imgUrl))).headers.get('content-type'),'image/png');
 assert.equal((await call(request(endpoint,{...draft,orders:[{}]},auth))).status,422);
 failVersion=true;
 writes.length=0;
 assert.equal((await publish()).status,502);
 assert.equal(writes.length,2);
 assert.equal(current.version,'1.0.226');
 failVersion=false;
 const [second,third]=await Promise.all([publish(),publish()].map(async response=>(await response).json()));
 assert.equal(second.version,'1.0.227');
 assert.equal(third.version,'1.0.228');
 assert.notEqual(second.revision,third.revision);
 const status=await (await call(request(endpoint+'/status'),options)).json();
 assert.equal(status.version,'1.0.228');
 assert.equal(status.nextVersion,'1.0.229');
});

test('cloud content uses the deployed app version for repeated publications',async t=>{
 let current=null;
 const options={...env,COFFEE_APP_VERSION:'1.1.46'};
 options.COFFEE_ULS_RELEASES={getByName:()=>new CoffeeUlsReleases(null,options)};
 t.mock.method(globalThis,'fetch',async(url,requestOptions)=>{
  const path=new URL(url).pathname;
  if(requestOptions.method==='POST'){
   if(path.endsWith('/current.json'))current=JSON.parse(requestOptions.body);
   return new Response(null,{status:200});
  }
  if(path.startsWith('/storage/v1/bucket/'))return new Response(null,{status:200});
  if(path.endsWith('/current.json'))return current?Response.json(current):new Response(null,{status:404});
  throw Error('unexpected storage request');
 });
 const body={tpl:{name:'嘉恩咖啡'},builder:{coverLayout:{slides:{}}}};
 const auth={Authorization:'Bearer merchant-test-code'};
 const first=await (await call(request(endpoint,body,auth),options)).json();
 const second=await (await call(request(endpoint,body,auth),options)).json();
 assert.equal(first.version,'1.1.46');
 assert.equal(second.version,'1.1.46');
 assert.notEqual(first.revision,second.revision);
 const status=await (await call(request(endpoint+'/status'),options)).json();
 assert.equal(status.version,'1.1.46');
 assert.equal(status.nextVersion,'1.1.46');
});

test('merchant cloud drafts keep a shared revision and reject stale edits',async t=>{
 const files=new Map();
 const options={...env,COFFEE_APP_VERSION:'1.1.46'};
 options.COFFEE_ULS_RELEASES={getByName:()=>new CoffeeUlsReleases(null,options)};
 t.mock.method(globalThis,'fetch',async(url,requestOptions)=>{
  const path=new URL(url).pathname;
  if(requestOptions.method==='POST'){
   files.set(path,requestOptions.body);
   return new Response(null,{status:200});
  }
  if(path.startsWith('/storage/v1/bucket/'))return new Response(null,{status:200});
  const objectPath=path.replace('/object/authenticated/','/object/');
  return files.has(objectPath)?new Response(files.get(objectPath),{status:200}):new Response(null,{status:404});
 });
 const auth={Authorization:'Bearer merchant-test-code'};
 const data={tpl:{name:'嘉恩咖啡'},builder:{coverLayout:{slides:{}}}};
 const published=await (await call(request(endpoint,data,auth),options)).json();
 const draftRequest=(baseRevision,name)=>request(endpoint+'/draft',{baseRevision,data:{...data,tpl:{name}}},auth);
 const first=await call(draftRequest(published.revision,'共用設定'),options);
 assert.equal(first.status,200);
 const revision=(await first.json()).revision;
 assert.equal((await call(draftRequest(published.revision,'舊資料'),options)).status,409);
 const second=await call(draftRequest(revision,'手機更新'),options);
 assert.equal(second.status,200);
 const get=new Request(origin+endpoint+'/draft',{headers:{...auth,'X-Merchant-Store':'jiaen-coffee','CF-Connecting-IP':'192.0.2.8'}});
 const sharedResponse=await call(get,options);
 assert.equal(sharedResponse.status,200,await sharedResponse.clone().text());
 const shared=await sharedResponse.json();
 assert.equal(shared.data.tpl.name,'手機更新');
 assert.equal(shared.publishedRevision,published.revision);
});

test('a merchant session authorizes settings and ULS until logout or a password change', async t=>{
 const { handlePaymentOnboarding, MerchantPaymentStore, merchantSessionEndpoint } = await import('./merchant-payments/index.mjs');
 const { createHash } = await import('node:crypto');
 const passcode='SessionA23',replacement='test-session-replacement-2026';
 const data=new Map();
 const {DatabaseSync}=await import('node:sqlite');
 const db=new DatabaseSync(':memory:');
 t.after(()=>db.close());
 const storeId='jiaen-coffee';
 const options={
  ...env,
  CHAOXI_STAGE_PAYMENT_ADMIN_CODE_HASH:createHash('sha256').update(passcode).digest('hex'),
  MERCHANT_PAYMENT_STORE:{idFromName:id=>id,get:()=>object},
  CHAOXI_STAGE_ATTEMPTS:{getByName:()=>({listMerchantCashReceipts:async()=>[]})}
 };
 const object=new MerchantPaymentStore({storage:{get:key=>data.get(key),put:(key,value)=>data.set(key,value),delete:key=>data.delete(key),
  sql:{exec(query,...args){if(!args.length&&query.startsWith('CREATE TABLE')){db.exec(query);return;}
   const statement=db.prepare(query);if(query.startsWith('SELECT'))return {toArray:()=>statement.all(...args)};
   statement.run(...args);}}}},options);
 const make=(path,{body,cookie,from=origin,store=storeId}={})=>new Request(origin+path,{
  method:body ? 'POST' : 'GET',
  headers:{Origin:from,'Content-Type':'application/json','X-Merchant-Store':store,'CF-Connecting-IP':'192.0.2.8',
   ...(cookie?{Cookie:cookie}:{})},
  ...(body?{body:JSON.stringify(body)}:{})
 });
 const send=(path,args)=>handlePaymentOnboarding(make(path,args),options);
 assert.equal((await send(merchantSessionEndpoint,{body:{action:'login',passcode:'wrongcode1'}})).status,401);
 const login=await send(merchantSessionEndpoint,{body:{action:'login',passcode}});
 assert.equal(login.status,200);
 assert.deepEqual(await login.json(),{authenticated:true});
 const header=login.headers.get('Set-Cookie');
 assert.match(header,/^__Host-coffee-merchant-jiaen-coffee=[a-f0-9]{64}; Path=\/; HttpOnly; Secure; SameSite=Strict; Max-Age=\d+$/);
 const cookie=header.split(';')[0];
 assert.equal((await send('/api/payments/onboarding?view=kitchen',{cookie})).status,200);
 assert.equal((await send('/api/payments/onboarding',{cookie,store:'other'})).status,401);
 assert.equal((await send(merchantSessionEndpoint,{cookie,from:'https://other.test',body:{action:'logout'}})).status,403);
 t.mock.method(globalThis,'fetch',async(url,options)=>new Response(null,{
  status:options.method!=='POST'&&new URL(url).pathname.endsWith('/current.json')?404:200
 }));
 const publication=()=>call(make(endpoint,{body:{tpl:{name:'嘉恩咖啡'},builder:{coverLayout:{slides:{}}}},cookie}),options);
 assert.equal((await publication()).status,201);
 const logout=await send(merchantSessionEndpoint,{cookie,body:{action:'logout'}});
 assert.match(logout.headers.get('Set-Cookie'),/Max-Age=0$/);
 assert.equal((await publication()).status,401);
 const again=await send(merchantSessionEndpoint,{body:{action:'login',passcode}});
 const oldCookie=again.headers.get('Set-Cookie').split(';')[0];
 assert.equal((await send('/api/payments/onboarding/password',{body:{current:passcode,password:replacement}})).status,200);
 assert.deepEqual(await (await send(merchantSessionEndpoint,{cookie:oldCookie})).json(),{authenticated:false});
 assert.equal((await send('/api/payments/onboarding',{cookie:oldCookie})).status,401);
});

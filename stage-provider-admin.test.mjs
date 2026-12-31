import test from 'node:test';
import assert from 'node:assert/strict';
import {stageProviderAdmin} from './stage-provider-admin.mjs';
const origin='https://jiaen-coffee.test';
const path='/api/payments/admin/providers';
test('six owner-session prefs only, read-only verification, fail closed',async()=>{
 const prefs=new Map();
 let writes=0; const audit=new Map();
 const storage={readProviderAudit:actor=>audit.get(actor)??[],appendProviderAudit:(actor,provider,action,outcome,meta)=>{audit.set(actor,[{provider,action,outcome,...meta}]);return true;},readProviderPrefs:actor=>prefs.get(actor)??{},writeProviderPrefs:(actor,id,value)=>{
  writes++; const row={...prefs.get(actor),[id]:value};prefs.set(actor,row);return row;
 }};
 const env={CHAOXI_STAGE_ENABLED:'true',COFFEE_STAGE_ORIGIN: origin, CHAOXI_STAGE_APPROVED_ORIGIN: origin,CHAOXI_STAGE_APPLE_ENABLED:'true',
  CHAOXI_STAGE_WECHAT_ENTITLED:'true',CHAOXI_STAGE_ATTEMPTS:{getByName:name=>{assert.equal(name,'chaoxi-stage-provider-prefs-v1');return storage;}}};
 const r=(url=path,opts={},host=origin)=>stageProviderAdmin(new Request(host+url,opts),env);
 const cookieFor=async()=>{
  const res=await r();assert.match(res.headers.get('set-cookie'),/Secure; HttpOnly; SameSite=Strict; Max-Age=3600/);
  assert.equal((await res.json()).providers.length,6);
  return res.headers.get('set-cookie').split(';')[0];
 };
 const a=await cookieFor(),b=await cookieFor();
 const send=(cookie,data,{url=path,method='PATCH',site=origin}={})=>r(url,{
  method,headers:{cookie,origin:site,'content-type':'application/json'},body:JSON.stringify(data)
 });
 const valid={id:'apple_pay',requestedEnabled:true};
 assert.equal((await send('',valid)).status,409);
 assert.equal((await send(a,valid,{site:'https://example.com'})).status,403);
 assert.equal((await send(a,{...valid,key:'unexpected'})).status,422);
 assert.equal((await send(a,{id:'bogus',requestedEnabled:true})).status,422);
 assert.equal(writes,0);
 const on=await(await send(a,valid)).json();
 assert.equal(on.providers[0].requestedEnabled,true);
 assert.equal(on.providers[0].checkoutEnabled,false);
 assert.equal((await(await r(path,{headers:{cookie:b}})).json()).providers[0].requestedEnabled,false);
 const check=await(await send(a,{id:'apple_pay'},{url:path+'/check',method:'POST'})).json();
 assert.deepEqual(check,{id:'apple_pay',verification:'unverified',checkoutEnabled:false,reason:'merchant_setup_required'});
 const auditPath=path+'/audit';
 const firstAudit=await(await r(auditPath,{headers:{cookie:a}})).json();
 assert.equal(firstAudit.release.length,5);
 assert.equal(firstAudit.session[0].action,'check');
 assert.equal((await(await r(auditPath,{headers:{cookie:b}})).json()).session.length,0);
 assert.equal((await(await r(auditPath)).json()).session.length,0);
 assert.equal((await r(auditPath,{method:'POST'})).status,405);
 assert.equal(writes,1);
 assert.equal((await(await send(a,{id:'apple_pay',requestedEnabled:false})).json()).providers[0].requestedEnabled,false);
 const cathay=await(await send(a,{id:'cathay_virtual_account',requestedEnabled:true})).json();
 assert.equal(cathay.providers.find(p=>p.id==='cathay_virtual_account').requestedEnabled,true);
 assert.equal(cathay.providers.find(p=>p.id==='cathay_virtual_account').checkoutEnabled,false);
 const caps=(await(await r('/api/payments/capabilities')).json()).methods;
 assert.equal(Object.keys(caps).length,6);
 for(const [id,value] of Object.entries(caps)){
  assert.equal(value,false);
  assert.equal((await send(a,{method:id},{url:'/api/payments/checkout',method:'POST'})).status,422);
 }
 assert.equal((await send(a,{},{url:'/api/payments/verify-connection',method:'POST'})).status,422);
 assert.equal((await r(path,{},'https://chaoxi.pmos.space')).status,503);
});

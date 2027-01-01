import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../public/merchant-sync.js',import.meta.url),'utf8');
const flush=()=>new Promise(resolve=>setImmediate(resolve));
function setup({merchant=true,remote='new',startCustomer=false,edited=false}={}){
 const timers=[],listeners={},warnings=[],requests=[];
 const cloud={revision:remote,unavailable:false};
 const state={tpl:{name:'店家'},builder:{},merchantAdmin:{}};
 const location={hash:startCustomer?'':'#merchant/uls',search:'',reloads:0,reload(){this.reloads++;}};
 const session={authenticated:()=>true,check:async()=>true};
 const window={CoffeeMerchantSession:session,COFFEE_MERCHANT_RELEASE:merchant?{}:undefined,
  COFFEE_PUBLISHED_RELEASE:{revision:'old'},CHAOXI_CAROUSEL:{getSettings:()=>({})},
  addEventListener:(name,fn)=>{listeners[name]=fn;}};
 const document={addEventListener:(name,fn)=>{listeners['document:'+name]=fn;},querySelector:()=>null};
 const fetch=async(_url,options)=>{requests.push(options?.method||'GET');if(cloud.unavailable)return {ok:false,status:503,json:async()=>({error:'unavailable'})};if(options?.method==='POST'&&JSON.parse(options.body).baseRevision!==cloud.revision)return {ok:false,status:409,json:async()=>({revision:cloud.revision})};return {ok:true,json:async()=>({revision:cloud.revision})};};
 const local=new Map();const localStorage={getItem:key=>local.get(key)??null,setItem:(key,value)=>local.set(key,value),removeItem:key=>local.delete(key)};
 const ctx={window,document,location,state,fetch,URLSearchParams,AbortSignal,localStorage,navigator:{onLine:true},sessionStorage:{getItem:()=>null,setItem:()=>{}},setTimeout:fn=>{timers.push(fn);return timers.length;},clearTimeout:()=>{},toast:text=>warnings.push(text)};
 vm.runInNewContext(source,ctx);
 if(edited)listeners['document:input']({isTrusted:true,target:{closest:()=>true}});
 return {tick:()=>timers.at(-1)(),listeners,warnings,requests,state,location,cloud,local};
}
test('merchant preview reloads a newer cloud menu when the editor has no unsaved work',async()=>{
 const h=setup();await flush();assert.equal(h.location.reloads,1);assert.deepEqual(h.requests,['GET']);
});
test('merchant preview protects unsaved work when another device updates the cloud',async()=>{
 const h=setup({remote:'old'});await flush();h.state.tpl.name='本機編輯';
 // A changed draft must never be replaced by a background refresh.
 h.cloud.revision='new';h.tick();await flush();assert.equal(h.location.reloads,0);assert.match(h.warnings.at(-1),/雲端(?:菜單|內容)已更新/);
 const dirty=setup({remote:'old'});await flush();dirty.listeners['document:input']({isTrusted:true,target:{closest:()=>true}});
 dirty.cloud.revision='new';dirty.tick();await flush();assert.equal(dirty.location.reloads,0);assert.match(dirty.warnings.at(-1),/雲端(?:菜單|內容)已更新/);
});
test('entering merchant from a customer page reloads the authenticated merchant snapshot',async()=>{
 const h=setup({merchant:false,startCustomer:true});h.location.hash='#merchant/uls';h.tick();await flush();assert.equal(h.location.reloads,1);
});

test('merchant draft survives a connected 503 instead of reloading or claiming sync',async()=>{
 const h=setup({remote:'old'});await flush();
 h.state.tpl.name='離線編輯保留';h.cloud.unavailable=true;h.tick();await flush();
 assert.equal(h.location.reloads,0);
 const pending=JSON.parse(h.local.get('jiaen-coffee.merchant-pending-draft.v1'));
 assert.equal(pending.revision,'old');assert.equal(pending.data.tpl.name,'離線編輯保留');
 assert.match(h.warnings.at(-1),/尚未同步雲端/);
});

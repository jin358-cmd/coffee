import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';

test('dashboard clock ticks and configured interval reloads order data',async()=>{
 const dom=new JSDOM('<main id="dashboard"></main>',{url:'https://example.test/',runScripts:'outside-only',pretendToBeVisual:true});
 const {window}=dom,intervals=new Map();let at=Date.parse('2026-12-30T04:00:00Z'),receiptReads=0;
 window.COFFEE_STAGE=true;window.CoffeeMerchantSession={authenticated:()=>true};
 window.localStorage.setItem('jiaen-coffee.merchant-dashboard-refresh-seconds.v1','5');
 window.setInterval=(callback,ms)=>{intervals.set(ms,callback);return ms;};
 window.clearInterval=()=>{};
 window.eval(readFileSync(new URL('../public/merchant-dashboard.js',import.meta.url),'utf8'));
 const fetchFn=async(path,options={})=>({ok:true,status:200,json:async()=>{
  if(path.includes('dashboard-settings'))return {stage:true,snapshot:{refreshSeconds:5,updatedAt:1}};
  if(path.includes('dashboard-layout'))return {stage:true,snapshot:options.method==='PUT'?{layout:JSON.parse(options.body).layout,updatedAt:1}:null};
  if(path.includes('view=receipts')){receiptReads++;return {receipts:[]};}
  return {stage:true,orders:[]};
 }});
 try{
  const root=window.document.querySelector('#dashboard');
  window.ChaoxiStageDashboard.bind(root,{fetchFn,now:()=>at,storage:window.localStorage,store:'jiaen-coffee'});
  await new Promise(resolve=>setTimeout(resolve,30));
  assert.match(root.querySelector('[data-dash-clock]').textContent,/2026\/12\/30.*12:00:00/);
  const toolbar=root.querySelector('.md-card-column > .md-template-toolbar');
  assert.ok(toolbar);
  assert.equal(root.querySelector('[data-dash="period"]').value,'days3');
  assert.equal(root.querySelector('[data-dash="refresh"]'),null);
  assert.ok(toolbar.contains(root.querySelector('[data-dash-synced]')));
  assert.equal(toolbar.nextElementSibling?.classList.contains('md-grid'),true);
  const initial=receiptReads;
  at+=6000;intervals.get(1000)();
  await new Promise(resolve=>setTimeout(resolve,30));
  assert.equal(receiptReads,initial+1);
  assert.match(root.querySelector('[data-dash-clock]').textContent,/12:00:06/);
  assert.match(root.querySelector('[data-dash-synced]').textContent,/12:00:06/);
 }finally{dom.window.close();}
});

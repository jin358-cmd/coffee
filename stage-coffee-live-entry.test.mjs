import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';
import test from 'node:test';

test('customer activity shows a direct watch card only while the merchant is live',async()=>{
  const dom=new JSDOM('<!doctype html><body><div class="coffee-live-slot" data-activity-live hidden></div></body>',{
    url:'https://coffee.example/',runScripts:'outside-only',pretendToBeVisual:true,
  });
  const {window}=dom;
  let live=false;
  window.fetch=async()=>({ok:true,json:async()=>({streams:live?[{store:'jiaen-coffee',storeName:'嘉恩咖啡',title:'現場直播',cover:'/cover.jpg',videoId:'AbcDefjkl_1',room:1}]:[]})});
  window.StoreActivities={socialIcon:()=>'',animateActivityHeart:()=>{}};
  window.CoffeeCoverLayout={liveModulePositions:()=>({}),liveModuleSizes:()=>({}),
    liveOrderButtonSettings:()=>({visible:true,width:120,height:44,rowWidth:180,rowHeight:48,rowX:50,rowY:50})};
  window.CoffeePhoneLive={chat:()=>window.document.createElement('div')};
  window.crypto.randomUUID=()=> '00000000-0000-4000-8000-000000000001';
  window.ResizeObserver=class{observe(){}disconnect(){}};
  window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  window.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new window.Event('close'));};
  window.eval(readFileSync(new URL('./public/coffee-live.js',import.meta.url),'utf8'));
  const slot=window.document.querySelector('[data-activity-live]');
  slot.getClientRects=()=>[{}];
  window.CoffeeLive.showActivitySlot(slot);
  await window.CoffeeLive.refresh();
  assert.equal(slot.querySelector('button'),null);
  live=true;
  await window.CoffeeLive.refresh();
  const watch=slot.querySelector('.coffee-live-entry');
  assert.equal(watch?.getAttribute('aria-label'),'觀看直播：現場直播');
  assert.equal(slot.querySelector('[data-start-live]'),null);
  watch.click();
  assert.equal(window.document.querySelector('#coffee-live-player')?.open,true);
  window.document.querySelector('#coffee-live-player').close();
  live=false;
  await window.CoffeeLive.refresh();
  assert.equal(slot.querySelector('.coffee-live-entry'),null);
  dom.window.close();
});

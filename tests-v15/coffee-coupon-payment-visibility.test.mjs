import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';

test('ordinary checkout leaves a remembered coupon unselected, while explicit coupon checkout selects it',async()=>{
 const dom=new JSDOM('<div id="coupon"></div>',{url:'https://coffee.example/',runScripts:'outside-only'});
 const {window}=dom;
 window.esc=value=>String(value);
 window.sessionStorage.setItem('coffee.checkout.coupon','SAVE20');
 window.fetch=async()=>Response.json({claims:[{code:'SAVE20',store:'jiaen-coffee',kind:'amount',title:'折抵 20 元',discount:20,used:false,expires:Date.now()+60000}]});
 window.eval(readFileSync(new URL('../public/coffee-coupons.js',import.meta.url),'utf8'));
 const root=window.document.querySelector('#coupon'),items=[{id:'meal',option:'標準'}];
 try{
  await window.CoffeeCoupons.mountCheckout(root,'jiaen-coffee',100,items,()=>{},{autoSelect:false});
  assert.equal(root.querySelector('[data-checkout-coupon]').value,'');
  assert.equal(root.hasAttribute('data-coupon-selected'),false);
  await window.CoffeeCoupons.mountCheckout(root,'jiaen-coffee',100,items,()=>{},{autoSelect:true});
  assert.equal(root.querySelector('[data-checkout-coupon]').value,'SAVE20');
  assert.equal(root.hasAttribute('data-coupon-selected'),true);
 }finally{dom.window.close();}
});

test('merchant can rename a published coupon and update its visible title',async()=>{
 const dom=new JSDOM('<div id="coupons"></div>',{url:'https://coffee.example/',runScripts:'outside-only'});
 const {window}=dom;
 window.esc=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
 const offers=[{id:'test-discount',title:'原名稱',active:true,expires:Date.now()+86400000,kind:'amount',discount:30}];
 const writes=[];
 window.fetch=async(_url,options)=>{
  if(!options.body)return Response.json({offers,choices:[]});
  const input=JSON.parse(options.body);writes.push(input);
  return Response.json({saved:true,title:input.title});
 };
 window.eval(readFileSync(new URL('../public/coffee-coupons.js',import.meta.url),'utf8'));
 const root=window.document.querySelector('#coupons');
 await window.CoffeeCoupons.showMerchant('jiaen-coffee',root);
 root.querySelector('[data-coupon-rename]').click();
 const input=root.querySelector('.coffee-coupon-name-editor input');
 input.value='新名稱';root.querySelector('[data-coupon-save-name]').click();
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(writes[0].action,'rename');
 assert.equal(writes[0].title,'新名稱');
 assert.equal(root.querySelector('[data-coupon-title]').textContent,'新名稱');
 dom.window.close();
});

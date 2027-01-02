import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import test from 'node:test';
import {JSDOM} from 'jsdom';

test('member login stays in the account page while credentials are entered',async()=>{
  const dom=new JSDOM('<main></main>',{url:'https://jiaen-coffee-sandbox.jin358.workers.dev/'});
  const {window}=dom,{document}=window;
  let sheets=0;
  window.showCoffeeAccountPage=markup=>{document.querySelector('main').innerHTML=markup;};
  window.showMemberAccount=()=>{document.querySelector('main').innerHTML='<h2>我的</h2>';};
  const fetch=async url=>Response.json(url.includes('social-providers')?{providers:{google:false,line:false}}:{account:null});
  runInNewContext(readFileSync(new URL('../public/coffee-accounts.js',import.meta.url),'utf8'),{
    window,document,location:window.location,URLSearchParams,fetch,Response,
    openSheet:()=>{sheets++;},esc:value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;'),
  });
  await window.CoffeeAccounts.show('member');
  const form=document.querySelector('[data-coffee-account] form');
  assert.ok(form);
  assert.equal(sheets,0);
  form.elements.username.value='0912345678';
  form.elements.passcode.value='test-password';
  form.elements.passcode.dispatchEvent(new window.Event('input',{bubbles:true}));
  assert.equal(document.querySelector('[data-coffee-account] form'),form);
  assert.equal(form.elements.username.value,'0912345678');
  document.querySelector('[data-account-close]').click();
  assert.equal(document.querySelector('main h2').textContent,'我的');
  dom.window.close();
});

test('Google member only fills profile fields missing from the saved account',async()=>{
  const dom=new JSDOM('<main></main>',{url:'https://jiaen-coffee-sandbox.jin358.workers.dev/'});
  const {window}=dom,{document}=window;
  window.showCoffeeAccountPage=markup=>{document.querySelector('main').innerHTML=markup;};
  const account={id:'member-1',username:'google-subject',name:'Google Name',phone:'',address:'Saved Address'};
  const fetch=async()=>Response.json({account});
  runInNewContext(readFileSync(new URL('../public/coffee-accounts.js',import.meta.url),'utf8'),{
    window,document,location:window.location,URLSearchParams,fetch,Response,
    openSheet:()=>{},esc:value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;'),
  });
  await window.CoffeeAccounts.show('member');
  const form=document.querySelector('[data-coffee-account] form');
  assert.equal(form.querySelector('[name=name]').type,'hidden');
  assert.equal(form.querySelector('[name=address]').type,'hidden');
  assert.equal(form.querySelector('[name=phone]').type,'tel');
  assert.equal(form.querySelector('[name=passcode]'),null);
  assert.ok(document.querySelector('[data-google-import]'));
  dom.window.close();
});

test('phone registration asks for contact details and password without a verification code',async()=>{
  const dom=new JSDOM('<main></main>',{url:'https://jiaen-coffee-sandbox.jin358.workers.dev/'});
  const {window}=dom,{document}=window;
  window.showCoffeeAccountPage=markup=>{document.querySelector('main').innerHTML=markup;};
  const fetch=async url=>Response.json(url.includes('social-providers')?{providers:{google:true,line:false}}:{account:null});
  runInNewContext(readFileSync(new URL('../public/coffee-accounts.js',import.meta.url),'utf8'),{
    window,document,location:window.location,URLSearchParams,fetch,Response,
    openSheet:()=>{},esc:value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;'),
  });
  await window.CoffeeAccounts.show('member',true);
  const form=document.querySelector('[data-coffee-account] form');
  assert.ok(form.elements.username);
  assert.ok(form.elements.name);
  assert.ok(form.elements.address);
  assert.ok(form.elements.passcode);
  assert.equal(form.elements.verificationCode,undefined);
  assert.equal(document.querySelector('[data-send-code]'),null);
  assert.ok(document.querySelector('[data-social="google"]'));
  dom.window.close();
});

import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import test from 'node:test';
import {JSDOM} from 'jsdom';

test('test-card session still shows official member code and carrier with inputs below',async()=>{
  const dom=new JSDOM('<dialog id="dialog" open></dialog>',{url:'https://coffee.example/?rewards-demo=repeat'});
  const {window}=dom;
  const {document}=window;
  window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  window.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new window.Event('close'));};
  const requests=[];
  let profile={exists:true,phone:'0912345678',carrier:'/WHA1254',phonePreviouslyBound:true};
  window.addEventListener=()=>{};
  document.addEventListener=()=>{};
  window.memberInvoiceCarrier=()=>'';
  window.syncMemberInvoiceCarrier=()=>{};
  window.CoffeeAccounts={getMember:async()=>null};
  window.JsBarcode=element=>element.setAttribute('data-rendered','true');
  const fetch=async(url,options={})=>{
    const input=options.body?JSON.parse(options.body):{};
    const action=input.action||'';
    requests.push({url,action});
    if(action==='save-member-identity'||action==='change-member-phone')profile={...profile,...input};
    if(action==='release-member-phone')profile={...profile,phone:''};
    const data=action==='get-member-identity'||action==='save-member-identity'||action==='change-member-phone'||action==='release-member-phone'?profile:
      action==='member-static-qr'?{qr:'<svg viewBox="0 0 1 1"></svg>'}:
      {cards:[{id:'jiaen-coffee',name:'嘉恩咖啡測試集點卡',points:6,expired:false}]};
    return Response.json(data);
  };
  runInNewContext(readFileSync(new URL('../public/coffee-rewards.js',import.meta.url),'utf8'),{
    window,document,location:window.location,URLSearchParams,fetch,Response,
    openSheet:markup=>{document.querySelector('dialog').innerHTML=markup;},
    esc:value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;'),
  });
  await window.CoffeeRewards.showMemberCode(false,'qr');
  await new Promise(resolve=>setImmediate(resolve));
  const qr=document.querySelector('[data-fixed-member-qr]');
  assert.ok(qr.querySelector('img').src.startsWith('data:image/svg+xml'));
  assert.ok(qr.querySelector('img').compareDocumentPosition(qr.querySelector('[data-phone-identity]'))&window.Node.DOCUMENT_POSITION_FOLLOWING);
  assert.equal(qr.querySelector('[data-phone-value]').textContent,'0912345678');
  assert.equal(qr.querySelector('[data-member-phone-form]').hidden,true);
  assert.equal(qr.querySelector('[data-phone-release]').hidden,false);
  qr.querySelector('[data-phone-edit]').click();
  assert.equal(qr.querySelector('[data-member-phone-form]').hidden,false);
  assert.equal(qr.querySelector('[name=phone]').value,'0912345678');
  qr.querySelector('[name=phone]').value='0912345679';
  qr.querySelector('[name=phone]').dispatchEvent(new window.Event('input',{bubbles:true}));
  await new Promise(resolve=>setTimeout(resolve,350));
  assert.equal(qr.querySelector('[data-member-phone-form]').hidden,false);
  assert.equal(qr.querySelector('[data-phone-value]').textContent,'0912345678');
  assert.equal(requests.filter(request=>request.action==='save-member-identity').length,0);
  qr.querySelector('[data-member-phone-form]').dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true}));
  assert.equal(qr.querySelector('[data-phone-warning]').hidden,false);
  assert.equal(requests.filter(request=>request.action==='change-member-phone').length,0);
  qr.querySelector('[data-member-phone-form]').dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true}));
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(qr.querySelector('[data-phone-value]').textContent,'0912345679');
  assert.equal(requests.filter(request=>request.action==='change-member-phone').length,1);
  assert.equal(qr.querySelector('[data-member-phone-form]').hidden,true);
  const unbind=qr.querySelector('[data-phone-release]');
  assert.equal(unbind.textContent,'解除綁定並作廢點數');
  unbind.click();
  let confirmation=qr.querySelector('[data-phone-release-confirm]');
  assert.equal(confirmation.open,true);
  assert.equal(requests.filter(request=>request.action==='release-member-phone').length,0);
  confirmation.querySelector('[data-cancel]').click();
  assert.equal(qr.querySelector('[data-phone-release-confirm]'),null);
  assert.equal(requests.filter(request=>request.action==='release-member-phone').length,0);
  assert.equal(qr.querySelector('[data-phone-value]').textContent,'0912345679');
  unbind.click();
  confirmation=qr.querySelector('[data-phone-release-confirm]');
  assert.equal(confirmation.querySelector('[data-confirm]').textContent,'確認解除並作廢點數');
  confirmation.querySelector('[data-confirm]').click();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(requests.filter(request=>request.action==='release-member-phone').length,1);
  assert.equal(qr.querySelector('[data-phone-value]').textContent,'');
  assert.equal(qr.querySelector('[data-member-phone-form]').hidden,false);
  await window.CoffeeRewards.showMemberCode(false,'qr');
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(document.querySelector('[data-phone-value]').textContent,'');
  assert.equal(document.querySelector('[data-rewards-view="code"]').getAttribute('aria-pressed'),'true');
  await window.CoffeeRewards.showMemberCode(false,'carrier');
  const carrier=document.querySelector('.coffee-member-carrier');
  assert.equal(carrier.querySelector('[data-carrier-barcode]').getAttribute('data-rendered'),'true');
  assert.equal(carrier.querySelector('[data-carrier-barcode]').hasAttribute('hidden'),false);
  assert.equal(carrier.querySelector('[data-carrier-value]').textContent,'/WHA1254');
  assert.equal(carrier.querySelector('form').hidden,true);
  carrier.querySelector('[data-carrier-edit]').click();
  assert.equal(carrier.querySelector('form').hidden,false);
  carrier.querySelector('[name=carrier]').value='/ABC1234';
  carrier.querySelector('form').dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true}));
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(carrier.querySelector('[data-carrier-value]').textContent,'/ABC1234');
  assert.equal(carrier.querySelector('form').hidden,true);
  assert.equal(document.querySelector('[data-rewards-view="carrier"]').getAttribute('aria-pressed'),'true');
  assert.equal(document.querySelectorAll('[data-rewards-view]').length,3);
  assert.ok(requests.some(request=>request.action==='get-member-identity'&&!request.url.includes('demo=repeat')));
  assert.ok(requests.some(request=>request.action==='member-static-qr'&&!request.url.includes('demo=repeat')));
  dom.window.close();
});

test('signed-in member sees account QR without binding a contact phone',async()=>{
  const dom=new JSDOM('<dialog id="dialog" open></dialog>',{url:'https://coffee.example/'});
  const {window}=dom,{document}=window,actions=[];
  window.addEventListener=()=>{};document.addEventListener=()=>{};
  window.memberInvoiceCarrier=()=>'';window.syncMemberInvoiceCarrier=()=>{};
  window.CoffeeAccounts={getMember:async()=>({id:'member-1',phone:'0911169872'})};
  const fetch=async(_url,options={})=>{
    const action=options.body?JSON.parse(options.body).action:'';actions.push(action);
    return Response.json(action==='get-member-identity'?{exists:false,phone:'',carrier:'',phonePreviouslyBound:false}:
      action==='member-static-qr'?{qr:'<svg viewBox="0 0 1 1"></svg>'}:{});
  };
  runInNewContext(readFileSync(new URL('../public/coffee-rewards.js',import.meta.url),'utf8'),{
    window,document,location:window.location,URLSearchParams,fetch,Response,
    openSheet:markup=>{document.querySelector('dialog').innerHTML=markup;},esc:value=>String(value),
  });
  await window.CoffeeRewards.showMemberCode(false,'qr');
  await new Promise(resolve=>setImmediate(resolve));
  const qr=document.querySelector('[data-fixed-member-qr]');
  assert.equal(qr.querySelector('img').hidden,false);
  assert.equal(qr.querySelector('[data-member-phone-form]').hidden,true);
  assert.equal(qr.querySelector('[data-account-code-help]').hidden,false);
  assert.equal(actions.includes('save-member-identity'),false);
  dom.window.close();
});

test('member phone and carrier inputs remain usable when identity loading fails',async()=>{
  const dom=new JSDOM('<dialog id="dialog" open></dialog>',{url:'https://coffee.example/?rewards-demo=repeat'});
  const {window}=dom;
  window.addEventListener=()=>{};
  window.document.addEventListener=()=>{};
  window.memberInvoiceCarrier=()=>'';
  window.syncMemberInvoiceCarrier=()=>{};
  runInNewContext(readFileSync(new URL('../public/coffee-rewards.js',import.meta.url),'utf8'),{
    window,document:window.document,location:window.location,URLSearchParams,
    fetch:async()=>{throw Error('offline');},
    openSheet:markup=>{window.document.querySelector('dialog').innerHTML=markup;},
    esc:value=>String(value),
  });
  await window.CoffeeRewards.showMemberCode(false,'qr');
  assert.ok(window.document.querySelector('[data-member-phone-form] [name=phone]'));
  await window.CoffeeRewards.showMemberCode(false,'carrier');
  assert.ok(window.document.querySelector('.coffee-member-carrier [name=carrier]'));
  dom.window.close();
});

test('mobile carrier barcode renders as SVG without measuring canvas text',()=>{
  const dom=new JSDOM('<svg id="carrier"></svg>',{runScripts:'outside-only'});
  dom.window.eval(readFileSync(new URL('../public/vendor/JsBarcode.code39-3.12.1.min.js',import.meta.url),'utf8'));
  const barcode=dom.window.document.querySelector('#carrier');
  dom.window.JsBarcode(barcode,'/WHA1254',{format:'CODE39',width:2,height:54,margin:10,displayValue:false});
  assert.ok(barcode.querySelectorAll('rect').length>10);
  dom.window.close();
});

test('merchant can look up a phone and confirm a points award',async()=>{
  const dom=new JSDOM('<dialog id="dialog" open></dialog>',{url:'https://coffee.example/'});
  const {window}=dom;const {document}=window;const calls=[];
  window.addEventListener=()=>{};document.addEventListener=()=>{};
  const program={id:'jiaen-coffee',name:'嘉恩咖啡',cardName:'嘉恩咖啡',stores:[{id:'jiaen-coffee',name:'嘉恩咖啡'}],earn:1,minimumSpend:100,validThrough:'',earnTerms:'',rewards:[{id:'tea',name:'紅茶',cost:5,terms:''}]};
  window.CoffeeCoverLayout={
    rewardStampNames:{coffee:'咖啡杯',star:'星星',heart:'愛心',leaf:'葉子',flower:'花朵',cake:'蛋糕',gift:'禮物',sun:'太陽',diamond:'鑽石',cherry:'櫻桃'},
    rewardStamp:value=>value||'coffee',
    rewardStampStyle:value=>({size:52,gap:8,rowGap:8,columns:5,earnedColor:'#fff0ce',unearnedColor:'#d0dacf',...value}),
    rewardCardAppearance:value=>({background:'#305445',textColor:'#ffffff',cover:'',logo:'',...value}),
  };
  const fetch=async(_url,options={})=>{
    const input=options.body?JSON.parse(options.body):null;calls.push(input);
    if(!input)return Response.json({programs:[program]});
    if(input.action==='inspect-member-identity')return Response.json({kind:'phone'});
    if(input.action==='award-member-identity')return Response.json({earned:input.points,points:input.points});
    throw Error('unexpected action '+input.action);
  };
  runInNewContext(readFileSync(new URL('../public/coffee-rewards.js',import.meta.url),'utf8'),{
    window,document,location:window.location,URLSearchParams,fetch,Response,FormData:window.FormData,
    crypto:{randomUUID:()=> 'c57d96c6-f321-4961-a386-fd9f935922a9'},
    openSheet:markup=>{document.querySelector('dialog').innerHTML=markup;},esc:value=>String(value??''),
  });
  await window.CoffeeRewards.showMerchant('jiaen-coffee');
  assert.equal(document.querySelector('[data-action="configure"]').hidden,false);
  assert.equal(document.querySelector('[data-action="points"]').hidden,false);
  assert.equal(document.querySelector('[data-action="points"]').elements.delivery.value,'add-points');
  assert.deepEqual([...document.querySelector('[data-action="points"]').elements.delivery.options].map(option=>option.textContent),
    ['會員手機','顧客掃碼','集點碼']);
  assert.equal(document.querySelector('[data-action="redeem"]').hidden,true);
  const design=document.querySelector('[data-action="configure"]');
  assert.equal(design.querySelectorAll('[name="rewardStamp"]').length,10);
  design.elements.columns.value='4';
  design.elements.cardBackground.value='#f6e2b7';
  design.dispatchEvent(new window.Event('input',{bubbles:true}));
  assert.match(design.querySelector('[data-reward-live-preview]').innerHTML,/--stamp-columns:4/);
  assert.match(design.querySelector('[data-reward-live-preview]').innerHTML,/#f6e2b7/);
  const form=document.querySelector('[data-action="phone"]');
  assert.ok(form);form.elements.phone.value='0912345678';form.elements.points.value='5';
  form.dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true}));
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(calls.at(-1).action,'inspect-member-identity');
  assert.match(form.querySelector('[role=status]').textContent,/已找到會員/);
  form.dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true}));
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(calls.at(-1).action,'award-member-identity');
  assert.equal(calls.at(-1).points,5);
  assert.match(form.querySelector('[role=status]').textContent,/已新增 5 點/);
  dom.window.close();
});

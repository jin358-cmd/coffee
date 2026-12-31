import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';
import {TextEncoder} from 'node:util';

test('waste selects inventory price, computes amount, and keeps optional columns hidden until selected',()=>{
 const dom=new JSDOM('<main id="waste"></main>',{url:'https://example.test/',runScripts:'outside-only'});
 const {window}=dom;
 window.eval(readFileSync(new URL('../public/merchant-procurement.js',import.meta.url),'utf8'));
 window.eval(readFileSync(new URL('../public/merchant-waste.js',import.meta.url),'utf8'));
 const api=window.CoffeeMerchantWaste,root=window.document.querySelector('#waste');
 api.mount(root,'jiaen-coffee');
 let form=root.querySelector('[data-waste-form]');
 assert.equal(root.textContent.includes('尚未扣減庫存'),false);
 root.querySelector('[data-waste-quantity="1"]').click();
 assert.equal(form.elements.quantity.value,'1');
 root.querySelector('[data-waste-quantity="-1"]').click();
 assert.equal(form.elements.quantity.value,'1');
 assert.equal(api.validate({itemId:'cup',quantity:'1.5',occurredAt:'2026-12-22'},window.CoffeeMerchantProcurement.wasteInventoryItems()),null);
 assert.equal(root.querySelector('[data-waste-last-received]').textContent,'最近進貨：請先選擇品項');
 assert.equal(form.elements.amount,undefined);
 assert.equal(form.elements.purchasedAt,undefined);
 assert.equal(api.validate({itemId:'cup',quantity:'2',occurredAt:'2026-12-22'},window.CoffeeMerchantProcurement.wasteInventoryItems()).amount,240);
 form.elements.kind.value='supply';
 form.elements.kind.dispatchEvent(new window.Event('change',{bubbles:true}));
 form=root.querySelector('[data-waste-form]');
 form.elements.itemId.value='cup';
 form.elements.quantity.value='2';
 form.elements.occurredAt.value=new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Taipei'});
 form.dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true}));
 assert.equal(api.read('jiaen-coffee').length,1);
 assert.equal(api.read('jiaen-coffee')[0].amount,240);
 assert.equal(root.querySelector('[data-field="amount"]'),null);
 assert.equal(root.querySelector('[data-field="purchasedAt"]'),null);
 const filter=root.querySelector('[data-waste-visible="amount"]');
 filter.checked=true;filter.dispatchEvent(new window.Event('change',{bubbles:true}));
 assert.match(root.querySelector('[data-field="amount"]').textContent,/240/);
 assert.ok(root.querySelector('[data-waste-amount-value]'));
 const down=root.querySelector('[data-waste-move="item"][data-direction="1"]');
 down.click();
 assert.equal(root.querySelector('.ma-waste-record-field').dataset.field,'category');
 assert.equal(api.readPrefs('jiaen-coffee').order[0],'category');
 const purchaseFilter=root.querySelector('[data-waste-visible="purchasedAt"]');
 purchaseFilter.checked=true;purchaseFilter.dispatchEvent(new window.Event('change',{bubbles:true}));
 assert.ok(root.querySelector('[name="purchasedAt"]'));
 assert.match(root.querySelector('[data-field="purchasedAt"]').textContent,/未記錄/);
 const handle=root.querySelector('[data-waste-drag="reason"]');
 root.ownerDocument.elementFromPoint=()=>root.querySelector('[data-waste-row="category"]');
 handle.dispatchEvent(new window.MouseEvent('pointerdown',{bubbles:true,button:0}));
 root.dispatchEvent(new window.MouseEvent('pointerup',{bubbles:true,clientX:10,clientY:10}));
 assert.equal(api.readPrefs('jiaen-coffee').order[0],'reason');
 dom.window.close();
});

test('waste statistics group by day through year and export an Excel workbook',async()=>{
 const dom=new JSDOM('<main id="waste"></main>',{url:'https://example.test/',runScripts:'outside-only'});
 const {window}=dom;window.Blob=Blob;window.TextEncoder=TextEncoder;
 window.eval(readFileSync(new URL('../public/merchant-waste.js',import.meta.url),'utf8'));
 const api=window.CoffeeMerchantWaste;
 const rows=[{occurredAt:'2026-12-29',item:'杯子',kind:'supply',category:'包材',quantity:2,unit:'條',unitPrice:120,amount:240},
  {occurredAt:'2026-12-30',item:'奶精',kind:'ingredient',category:'食材',quantity:1,unit:'盒',unitPrice:110,amount:110}];
 assert.equal(api.statistics(rows,'day').length,2);
 for(const period of ['week','month','quarter','year']){
  const summary=api.statistics(rows,period);
  assert.equal(summary.length,1);
  assert.equal(summary[0].amount,350);
 }
 const weekly=api.statistics(rows,'week')[0];
 assert.equal(weekly.period,'2026-12-28～2027-01-03');
 assert.equal(weekly.days.map(day=>day.period).join(','),'2026-12-29,2026-12-30');
 const workbook=api.xlsx(rows,'month');
 assert.equal(workbook.type,'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
 const bytes=Buffer.from(await workbook.arrayBuffer());
 assert.equal(bytes.toString('utf8',0,2),'PK');
 assert.ok(bytes.includes(Buffer.from('xl/worksheets/sheet1.xml')));
 assert.ok(bytes.includes(Buffer.from('xl/worksheets/sheet2.xml')));
 assert.ok(bytes.includes(Buffer.from('奶精')));
 dom.window.close();
});

test('waste toolbar uses icon controls and shows the drag insertion point',()=>{
 const dom=new JSDOM('<main id="waste"></main>',{url:'https://example.test/',runScripts:'outside-only'});
 const {window}=dom;
 window.eval(readFileSync(new URL('../public/merchant-waste.js',import.meta.url),'utf8'));
 const root=window.document.querySelector('#waste');
 window.CoffeeMerchantWaste.mount(root);
 const form=root.querySelector('[data-waste-form]');
 assert.deepEqual([...form.children].slice(0,4).map(node=>node.querySelector('select,input')?.name),
  ['kind','itemId','quantity','occurredAt']);
 assert.ok([...form.children].indexOf(form.querySelector('[data-waste-product-info]'))===4);
 const toolbar=root.querySelector('.ma-waste-toolbar');
 assert.equal(toolbar.querySelector('h2').textContent,'耗損登記');
 assert.ok(toolbar.querySelector('[data-waste-fields-toggle]').compareDocumentPosition(toolbar.querySelector('[data-waste-period]'))&window.Node.DOCUMENT_POSITION_FOLLOWING);
 assert.equal(toolbar.querySelector('[data-waste-fields-toggle]').getAttribute('aria-label'),'欄位設定');
 assert.equal(toolbar.querySelector('[data-waste-export]').textContent.trim(),'');
 assert.equal(toolbar.textContent.includes('檢視期間'),true); // Accessible label is still present.
 toolbar.querySelector('[data-waste-fields-toggle]').click();
 assert.equal(root.querySelector('[data-waste-fields]').hidden,false);
 const handle=root.querySelector('[data-waste-drag="reason"]');
 const target=root.querySelector('[data-waste-row="category"]');
 target.getBoundingClientRect=()=>({top:0,height:100});
 root.ownerDocument.elementFromPoint=()=>target;
 handle.dispatchEvent(new window.MouseEvent('pointerdown',{bubbles:true,button:0,clientX:5,clientY:5}));
 assert.ok(window.document.querySelector('.ma-waste-drag-ghost'));
 root.dispatchEvent(new window.MouseEvent('pointermove',{bubbles:true,clientX:20,clientY:20}));
 assert.equal(target.dataset.dropPosition,'before');
 root.dispatchEvent(new window.MouseEvent('pointermove',{bubbles:true,clientX:25,clientY:80}));
 assert.equal(target.dataset.dropPosition,'after');
 root.dispatchEvent(new window.MouseEvent('pointerup',{bubbles:true,clientX:25,clientY:80}));
 assert.equal(window.CoffeeMerchantWaste.readPrefs('jiaen-coffee').order.slice(0,3).join(','),'item,category,reason');
 assert.equal(window.document.querySelector('.ma-waste-drag-ghost'),null);
 dom.window.close();
});

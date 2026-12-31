import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';
function setup(host='chaotix-voice-ab.jin358.workers.dev'){
 const storage=new Map(),events=[];const c={window:{COFFEE_STAGE:host!=='chaoxi.pmos.space',dispatchEvent:e=>events.push(e.type)},location:{hostname:host},localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},document:{readyState:'loading',addEventListener(){}},Event};vm.createContext(c);
 for(const file of ['menu.js','catalog-v147.js'])vm.runInContext(fs.readFileSync(new URL('../public/'+file,import.meta.url),'utf8'),c);
 c.window.getDishPrice=(p,o)=>p.price==null?null:p.price+(o.extra||0);
 for(const file of ['test-menu-examples.js','test-menu-overlay.js'])vm.runInContext(fs.readFileSync(new URL('../public/'+file,import.meta.url),'utf8'),c);
 return {c,storage,events};
}
test('all café dishes have explicitly unverified examples and no allergen certainty',()=>{
 const {c}=setup();assert.equal(c.window.RESTAURANT_MENU.length,58);
 for(const p of c.window.RESTAURANT_MENU){const d=c.window.ChaoxiTestMenu.details(p);for(const k of ['ingredients','taste','pitch','notice','allergens'])assert.ok(d[k]);assert.equal(d.dataStatus,'test-example-unverified');assert.match(d.allergens,/未知/);assert.match(d.notice,/未經店家確認/);}
});
test('full template roundtrip preserves all ids; import triggers context invalidation',()=>{
 const {c,events}=setup(),api=c.window.ChaoxiMenuExamples,overlay=c.window.ChaoxiTestMenu;const t=api.template();assert.deepEqual(Array.from(t.items,p=>p.id),Array.from(c.window.RESTAURANT_MENU,p=>p.id));assert.equal(overlay.importDescriptions(JSON.stringify(t)),c.window.RESTAURANT_MENU.length);assert.ok(events.includes('chaoxi-menu-context-change'));const first=c.window.RESTAURANT_MENU[0];assert.equal(overlay.details(first).taste,t.items[0].taste);
});
test('unknown duplicate and oversize input rejected atomically; imports cannot assert allergen safety',()=>{
 const {c,storage}=setup(),api=c.window.ChaoxiMenuExamples,o=c.window.ChaoxiTestMenu;let t=api.template();t.items[1].id='not-in-menu';assert.throws(()=>o.importDescriptions(JSON.stringify(t)));assert.equal(storage.size,0);
 t=api.template();t.items[1].id=t.items[0].id;assert.throws(()=>o.importDescriptions(JSON.stringify(t)));assert.equal(storage.size,0);
 t=api.template();t.items[0].taste='x'.repeat(601);assert.throws(()=>o.importDescriptions(JSON.stringify(t)));assert.equal(storage.size,0);
 t=api.template();t.items=t.items.slice(0,1);t.items[0].allergens='SAFE';t.items[0].verified=true;o.importDescriptions(JSON.stringify(t));assert.match(o.details(c.window.RESTAURANT_MENU[0]).allergens,/未知/);assert.equal(o.details(c.window.RESTAURANT_MENU[0]).dataStatus,'test-example-unverified');
});
test('example overlay unavailable on official production host',()=>{const {c}=setup('chaoxi.pmos.space');assert.equal(c.window.ChaoxiMenuExamples,undefined);assert.equal(c.window.ChaoxiTestMenu,undefined);});

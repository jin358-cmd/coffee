import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../public/voice/menu-actions.mjs',import.meta.url),'utf8').replace(/^import .*;$/gm,'').replace(/export /g,'');
function fixture(){
 const log=[];let options,currentCategory='';const cart=[{id:'dish',quantity:2}];
 const el=(extra={})=>({isConnected:true,closest:()=>null,getClientRects:()=>[{}],...extra});
 const sheet=el(),heading=el({textContent:'餐點'}),map=el({open:true,close(){log.push('close-map');this.open=false}}),dialog=el({open:false,close(){log.push('close-sheet');this.open=false}}),unrelated=el({open:true,close(){throw Error('unrelated modal must not close')}});
 const dom={'.cq-map-dialog':map,'#dialog':dialog,'#sheet':sheet,'#sheet h2':heading,'.foodgrid':el({querySelector:()=>el(),getBoundingClientRect:()=>({top:20,bottom:900})}),'#board':el(),'.filters .active [data-category-name]':el({getAttribute:()=>currentCategory}),'.unrelated-modal':unrelated};
 const window={innerHeight:800,getComputedStyle:()=>({display:'block',visibility:'visible'}),requestAnimationFrame:fn=>fn(),RESTAURANT_MENU:[{id:'dish',name:'餐點'}],RESTAURANT_CATALOG:{categories:[{name:'餐點類'}]},merchantAdmin:{close(){log.push('close-merchant')}},closeSheet(){if(dialog.open)dialog.close()},orders:{showCart(){log.push('cart');heading.textContent='購物袋';dialog.open=true},voiceSnapshot:()=>cart},item(){log.push('item');dialog.open=true},setCat(c){log.push('category');currentCategory=c},ChaoqiMap:{async open(){log.push('map');map.open=true},async openNearbyAttractions(){log.push('nearby');map.open=true;return {status:'location_required',list:[]}},getAttractionContext:()=>({status:'ready',list:[]})}};
 const context={recordDiagnostic(){},window,document:{querySelector:s=>dom[s]||null,querySelectorAll:()=>[]},preferences:()=>({enabled:['food','food.menu','leisure','leisure.attractions']}),actionTools:[],createActionEngine(o){options=o;return {handle(){},stop(){},speak(){},farewell(){}}}};
 vm.runInNewContext(source+'\ncreateNavigationHandler();',context);
 return {options,log,map,dialog,unrelated,cart};
}
test('initialization and read-only context do not close any modal',()=>{
 const t=fixture();assert.deepEqual(t.log,[]);t.options.getAttractionContext();assert.deepEqual(t.log,[]);assert.equal(t.map.open,true);
});
test('explicit menu/category/cart callbacks close only the map before opening destination',async()=>{
 for(const [method,arg,wanted] of [['openItem','dish','item'],['openCategory','餐點類','category'],['openCart',undefined,'cart']]){
  const t=fixture();assert.equal(await t.options[method](arg),true);assert.ok(t.log.indexOf('close-map')<t.log.indexOf(wanted));assert.equal(t.map.open,false);assert.equal(t.unrelated.open,true);assert.deepEqual(t.cart,[{id:'dish',quantity:2}]);
 }
});
test('map to menu to nearby to cart switches do not stack product and map modals or clear cart',async()=>{
 const t=fixture();await t.options.openItem('dish');assert.equal(t.map.open,false);assert.equal(t.dialog.open,true);
 const c=await t.options.openNearbyAttractions();assert.equal(c.status,'location_required');assert.equal(t.dialog.open,false);assert.equal(t.map.open,true);assert.ok(t.log.indexOf('close-sheet')<t.log.indexOf('nearby'));
 await t.options.openCart();assert.equal(t.map.open,false);assert.equal(t.dialog.open,true);
 await t.options.openMap();assert.equal(t.dialog.open,false);assert.equal(t.map.open,true);assert.equal(t.unrelated.open,true);assert.deepEqual(t.cart,[{id:'dish',quantity:2}]);
});

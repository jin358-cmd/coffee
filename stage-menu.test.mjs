import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {priceStageCart} from './stage-menu.mjs';
import {stageMenuData} from './stage-menu-data.mjs';
import {stageMenuPreview} from './stage-menu-preview.mjs';
import {stageCash} from './stage-cash.mjs';
const origin='https://jiaen-coffee.test';
const env={CHAOXI_STAGE_ENABLED:'true',COFFEE_STAGE_ORIGIN: origin, CHAOXI_STAGE_APPROVED_ORIGIN: origin};
const items=[{id:'flat-white',option:'熱',quantity:2},{id:'basque',option:'一片',quantity:1},{id:'lemon-soda',option:'少冰',quantity:1}];
const post=(path,body,site=origin,from=site,cookie)=>new Request(site+path,{method:'POST',body:JSON.stringify(body),
 headers:{origin:from,'content-type':'application/json',...(cookie?{cookie}:{})}});
test('exact static catalog: 58 dishes and 63 priced options, no speculative fallback',()=>{
 assert.equal(Object.keys(stageMenuData).length,58);
 let variants=0;
 for(const [id,[,o]] of Object.entries(stageMenuData))for(const [option,n] of Object.entries(o)){
  assert.equal(priceStageCart([{id,option,quantity:1}]).amount,n);variants++;
 }
 assert.equal(variants,63);
 for(const [id,options] of Object.entries({
  'iced-americano':{'冰':90,'熱':90},
  'single-origin-americano':{'冰':130,'熱':130},
  'cold-brew':{'瓜地馬拉花神':160,'衣索比亞露西藝妓':160},
  'sicilian-coffee':{'冰':130},
  'cappuccino-pudding':{'熱奶泡':160},
  'dongquan-americano':{'冰':130},
 }))assert.deepEqual(stageMenuData[id][1],options);
 assert.equal(priceStageCart(items).amount,610);
 assert.throws(()=>priceStageCart([{id:'old-restaurant-item',option:'標準',quantity:1}]),/unsupported/);
 assert.throws(()=>priceStageCart([{...items[0],price:1}]),/invalid/);
 assert.throws(()=>priceStageCart([{...items[0],note:'加辣'}]),/invalid/);
 assert.throws(()=>priceStageCart([items[0],items[0]]),/invalid/);
});
test('Apple Pay and TWQR return the same quote without provider submission or origin crossover',async()=>{
 const path='/api/payments/preview';
 const results=[];
 for(const method of ['apple_pay','twqr']){
  const res=await stageMenuPreview(post(path,{method,items}),env);
  assert.equal(res.status,200);
  const data=await res.json();
  assert.equal(data.amount,610);assert.equal(data.next,'merchant_setup_required');
  assert.equal(data.providerSubmitted,false);assert.equal(data.method,method);results.push(data.items);
 }
 assert.deepEqual(...results);
 assert.equal((await stageMenuPreview(post(path,{method:'wechat_pay',items}),env)).status,422);
 assert.equal((await stageMenuPreview(post(path,{method:'apple_pay',items},origin,'https://example.com'),env)).status,403);
 assert.equal((await stageMenuPreview(post(path,{method:'apple_pay',items},'https://chaoxi.pmos.space'),env)).status,503);
 assert.equal(await stageMenuPreview(post('/api/payments/checkout',{method:'apple_pay',items}),env),null);
});
test('all café menu options match the server catalog',()=>{
 const context=vm.createContext({window:{}});
 vm.runInContext(readFileSync(new URL('./public/menu.js',import.meta.url),'utf8'),context);
 for(const dish of context.window.RESTAURANT_MENU)for(const option of dish.options){
  assert.equal(dish.price+option.extra,priceStageCart([{id:dish.id,option:option.name,quantity:1}]).amount);
 }
});
test('cash uses same server amount and rejects stale cart price before any write',async()=>{
 const calls=[];
 const cashEnv={...env,CHAOXI_STAGE_ATTEMPTS:{getByName:()=>({createStageCash:(actor,key,cart)=>{
  calls.push(cart);return {order:cart,replayed:false};
 }})}};
 const path='/api/payments/cash',cookie='__Host-chaoxi-cash='+'a'.repeat(48);
 const request=(expectedAmount)=>stageCash(post(path,{expectedAmount,items,idempotencyKey:'11111111111111111111'},origin,origin,cookie),cashEnv);
 assert.equal((await request(611)).status,422);
 assert.equal(calls.length,0);
 assert.equal((await request(610)).status,201);assert.equal(calls[0].amount,610);
});

test('drink add-ons are canonicalized and keep otherwise identical drinks separate',()=>{
 const drink={id:'flat-white',option:Object.keys(stageMenuData['flat-white'][1])[0],quantity:1};
 const priced=priceStageCart([drink,{...drink,toppings:['粉角','珍珠']}]);
 assert.equal(priced.amount,priceStageCart([drink]).amount*2+15);
 assert.equal(globalThis.CoffeeDrinkToppings.price(undefined,'珍珠'),5);
 assert.equal(globalThis.CoffeeDrinkToppings.price(undefined,'波霸'),10);
 assert.equal(globalThis.CoffeeDrinkToppings.iceApplicable({name:'熱伯爵茶',cat:'飲料',subcategory:'茶飲'},'熱'),false);
 assert.equal(priced.items.length,2);
 assert.deepEqual(priced.items.find(item=>item.toppings).toppings,['珍珠','粉角']);
 assert.throws(()=>priceStageCart([{...drink,toppings:['未知配料']}]),/invalid_cart/);
 assert.throws(()=>priceStageCart([{...drink,toppings:['珍珠','珍珠']}]),/invalid_cart/);
 assert.throws(()=>priceStageCart([{...drink,toppings:['珍珠','粉角']},{...drink,toppings:['粉角','珍珠']}]),/invalid_cart/);
 assert.throws(()=>priceStageCart([{...items[1],toppings:['珍珠']}]),/invalid_cart/);
});

test('drink ice and sugar survive checkout and identify separate drinks',()=>{
 const drink={id:'single-origin-americano',option:'冰',quantity:1};
 const first={...drink,serving:{sugar:'微糖',ice:'去冰'}};
 const second={...drink,serving:{ice:'去冰',sugar:'一分糖'}};
 const cart=priceStageCart([first,second]);
 assert.equal(cart.amount,260);
 assert.equal(cart.items.length,2);
 assert.deepEqual(cart.items.find(item=>item.serving.sugar==='微糖').serving,first.serving);
 assert.deepEqual(cart.items.find(item=>item.serving.sugar==='一分糖').serving,second.serving);
 assert.throws(()=>priceStageCart([first,{...drink,serving:{ice:'去冰',sugar:'微糖'}}]),/invalid_cart/);
 assert.throws(()=>priceStageCart([{...first,option:'熱'}]),/invalid_cart/);
 assert.deepEqual(priceStageCart([{...drink,serving:{ice:'正常冰',sugar:'無糖'}}]).items[0].serving,{ice:'正常冰',sugar:'無糖'});
 assert.throws(()=>priceStageCart([{...drink,serving:{ice:'不指定'}}]),/invalid_cart/);
 assert.throws(()=>priceStageCart([{...items[1],serving:{sugar:'微糖'}}]),/invalid_cart/);
});

test('topping switches exclude coffee and allow tea and specialty drinks',()=>{
 const context=vm.createContext({window:{}});
 vm.runInContext(readFileSync(new URL('./public/menu.js',import.meta.url),'utf8'),context);
 const {canTop,toppingsEnabled,iceApplicable}=globalThis.CoffeeDrinkToppings;
 const menu=context.window.RESTAURANT_MENU;
 const dish=id=>menu.find(item=>item.id===id);
 for(const coffee of menu.filter(item=>item.subcategory==='咖啡')){
  assert.equal(canTop(coffee),false,coffee.id);
  assert.equal(toppingsEnabled(coffee,{drinkToppingOverrides:{[coffee.id]:true}}),false);
 }
 for(const id of ['orange-espresso-tonic','honey-lemon-coffee','salted-cream-cold-brew','iced-matcha-latte']){
  const drink=dish(id);
  assert.equal(canTop(drink),true,id);
  assert.equal(toppingsEnabled(drink,{}),true,id);
  assert.equal(toppingsEnabled(drink,{drinkToppingOverrides:{[id]:true}}),true,id);
  assert.equal(toppingsEnabled(drink,{drinkToppingOverrides:{[id]:false},merchantAdmin:{drinkToppingProducts:{[id]:true}}}),false,id);
 }
 const milkTea={id:'custom-milk-tea',name:'草莓波霸奶茶',cat:'飲料',placements:[{category:'飲料',subcategory:'咖啡'}]};
 assert.equal(canTop(milkTea),true);
 assert.equal(toppingsEnabled(milkTea,{}),true);
 assert.equal(iceApplicable(milkTea,'中杯'),true);
 assert.equal(iceApplicable(milkTea,'標準份量'),true);
 assert.equal(toppingsEnabled(milkTea,{drinkToppingOverrides:{[milkTea.id]:false}}),false);
 const categoryTea={id:'category-tea',name:'伯爵鮮奶',cat:'飲料',placements:[{category:'飲料',subcategory:'茶飲'}]};
 assert.equal(canTop(categoryTea),true);
 assert.equal(iceApplicable(categoryTea,'中杯'),true);
 assert.equal(iceApplicable(dish('flat-white'),'熱'),false);
 assert.equal(canTop(dish('butter-croissant')),false);
});

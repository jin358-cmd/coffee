import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createActionEngine} from '../public/voice/action-engine.mjs';
const ctx=vm.createContext({window:{}});
for(const file of ['menu.js','skewer-v147.js','catalog-v147.js'])vm.runInContext(fs.readFileSync(new URL('../public/'+file,import.meta.url),'utf8'),ctx,{timeout:3000});
const menu=ctx.window.RESTAURANT_MENU;
// Deterministic synthetic event replay, NOT speech recognition or provider validation.
for(const fixture of ['openai-shape','grok-shape'])test(fixture+': actual catalog explicit command and cart replay, no network/order',async()=>{
 const opened=[],cart=[],sent=[];const dish=menu.find(p=>p.options?.length===1&&menu.filter(other=>p.name.includes(other.name)).length===1);assert.ok(dish);
 const engine=createActionEngine({catalog:()=>menu,categories:()=>ctx.window.RESTAURANT_CATALOG.categories.map(c=>c.name),openItem:id=>opened.push(id),openCategory:x=>opened.push(x),addCart:(...a)=>{cart.push(a);return true;}});
 const send=e=>sent.push(e);
 const propose=(a,id)=>engine.handle({type:'response.function_call_arguments.done',name:'propose_menu_action',call_id:id,arguments:JSON.stringify(a)},send);
 const speak=(transcript,id)=>engine.handle({type:'conversation.item.input_audio_transcription.completed',item_id:id,transcript},send);
 await propose({action:'open_item',dish_id:dish.id},'open');assert.equal(opened.length,0);
 await speak('yes','yes1');assert.deepEqual(opened,[]);await speak('打開'+dish.name,'explicit-open');assert.deepEqual(opened,[dish.id]);
 await propose({action:'add_to_cart',dish_id:dish.id,option:dish.options[0].name,quantity:2},'cart');assert.equal(cart.length,0);
 await speak('no','no1');assert.equal(cart.length,0);
 await propose({action:'add_to_cart',dish_id:dish.id,option:dish.options[0].name,quantity:2},'cart2');await speak('yes','yes2');assert.equal(cart.length,0);await speak('幫我加'+dish.name+ '兩份'+dish.options[0].name,'explicit-cart');assert.equal(cart.length,1);
 await speak('yes','yes2');assert.equal(cart.length,1);
 await propose({action:'checkout'},'checkout');assert.equal(engine.pending(),null);
 assert.ok(sent.some(e=>e.item?.output?.includes('unsupported_action')));
 engine.stop();await speak('yes','late');assert.equal(cart.length,1);
});


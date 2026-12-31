import {resolveMenuCategory} from '../public/voice/menu-category.mjs';
import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import fs from 'node:fs';
const read=f=>fs.readFileSync(new URL('../public/'+f,import.meta.url),'utf8');
function load(){const c={window:{}};vm.createContext(c);vm.runInContext(read('menu.js'),c);const before=JSON.parse(JSON.stringify(c.window.RESTAURANT_MENU));vm.runInContext(read('catalog-v147.js'),c);return {w:c.window,before};}
test('category schema retains all café IDs, prices, options and placements',()=>{
 const {w,before}=load();
 assert.deepEqual(JSON.parse(JSON.stringify(w.RESTAURANT_MENU)),before);
 assert.equal(new Set(before.map(p=>p.id)).size,58);
 const categories = Array.from(w.RESTAURANT_CATALOG.categories, c => c.name);
 assert.deepEqual(categories,['輕食','甜點','飲料','特調','沙拉','早午餐','鹹派與烘焙','優格碗']);
 for (const category of categories.slice(3)) {
  const dishes = before.filter(dish => dish.cat === category);
  assert.equal(dishes.length, 6, category);
  for (const dish of dishes) assert.ok(fs.existsSync(new URL('../public/'+dish.img, import.meta.url)), dish.id);
 }
});
test('legacy local categories merge pan aliases without dropping subcategories/products and split old saved hotpot placements',()=>{const {w}=load();const s=w.ChaoxiCategorySchema;const data={categories:[{key:'煎烤與鐵板',name:'煎烤與鐵板',icon:'🍳',subcategories:[{key:'a',name:'a'}]},{key:'煎烤與鐵板小吃',name:'煎烤與鐵板小吃',icon:'🍳',subcategories:[{key:'b',name:'b'}]},{key:'火鍋與熱炒',name:'火鍋與熱炒',icon:'🍲',subcategories:[{key:'個人鍋',name:'個人鍋'},{key:'肉類熱炒',name:'肉類熱炒'}]}],products:[{id:'local-1',placements:[{category:'火鍋與熱炒',subcategory:'個人鍋'}]}]};const migrated=s.taxonomy(data);assert.equal(migrated.categories.filter(c=>c.name==='煎烤鐵板').length,1);assert.equal(migrated.categories[0].subcategories.length,2);assert.equal(migrated.products[0].placements[0].category,'火鍋');assert.equal(data.products[0].placements[0].category,'火鍋與熱炒','original saved data retained');});
test('each category resolves to its canonical café menu key',()=>{
 const {w}=load();
 const categories=w.RESTAURANT_CATALOG.categories.map(c=>c.name);
 for(const name of categories)assert.equal(resolveMenuCategory(name,categories,w.ChaoxiCategorySchema.aliases),name);
});
test('saved legacy source with unknown custom subcategory is retained instead of silently losing dishes',()=>{const {w}=load();const data={categories:[{key:'火鍋與熱炒',name:'火鍋與熱炒',icon:'🍲',subcategories:[{key:'自訂菜',name:'自訂菜'}]}],products:[{id:'local-custom',placements:[{category:'火鍋與熱炒',subcategory:'自訂菜'}]}]};assert.equal(w.ChaoxiCategorySchema.taxonomy(data).products[0].placements[0].category,'火鍋與熱炒');assert.equal(w.ChaoxiCategorySchema.display('火鍋與熱炒'),'待分類（原火鍋與熱炒）');});

test('an old split taxonomy does not override café categories',()=>{
 const {w}=load();
 const categories=w.RESTAURANT_CATALOG.categories.map(c=>c.name);
 for(const legacy of ['咖啡','調酒','飲品'])assert.equal(resolveMenuCategory(legacy,categories,w.ChaoxiCategorySchema.aliases),'飲料');
 assert.equal(w.ChaoxiCategorySchema.subcategoryKey('咖啡','義式咖啡'),'咖啡');
 assert.equal(w.ChaoxiCategorySchema.subcategoryKey('調酒','經典調酒'),'調酒');
 assert.equal(resolveMenuCategory('火鍋',['火鍋與熱炒']),'火鍋與熱炒');
});
test('merging same-display different-key local subcategories retains products through actual editor applySaved',()=>{
 const {w}=load();w.RestoMealEditor={applySaved(){}};const ctx={window:w,structuredClone};vm.createContext(ctx);vm.runInContext(read('category-editor-v148.js'),ctx);
 const old={categories:[{key:'煎烤與鐵板',name:'煎烤與鐵板',icon:'🍳',subcategories:[{key:'a',name:'自訂'}]},{key:'煎烤與鐵板小吃',name:'煎烤與鐵板小吃',icon:'🍳',subcategories:[{key:'b',name:'自訂'}]}],products:[{id:'local-test',name:'測試餐點',placements:[{category:'煎烤與鐵板小吃',subcategory:'b'}]}],names:{}};
 assert.doesNotThrow(()=>w.RestoCategoryEditor.validate(old));const migrated=w.ChaoxiCategorySchema.taxonomy(old);assert.doesNotThrow(()=>w.RestoCategoryEditor.validate(migrated));assert.equal(new Set(migrated.categories[0].subcategories.map(s=>s.name)).size,2);
 w.RestoCategoryEditor.applySaved({taxonomyV148:old},w.RESTAURANT_MENU);const product=w.RESTAURANT_MENU.find(p=>p.id==='local-test');assert.ok(product);assert.equal(product.placements[0].subcategory,'b');assert.equal(product.placements[0].category,'煎、烤與鐵板小吃');assert.equal(old.categories[1].subcategories[0].name,'自訂');
});

test('all approved category labels and legacy unique aliases accept recommendation/introduction category suffixes only',async()=>{
 const {createActionEngine}=await import('../public/voice/action-engine.mjs');const {w}=load();const categories=w.RESTAURANT_CATALOG.categories.map(c=>c.name);
 for(const canonical of categories)for(const label of w.ChaoxiCategorySchema.aliases(canonical))for(const verb of ['介紹','推薦'])for(const suffix of ['餐點類','餐點分類']){
  const opened=[];const engine=createActionEngine({catalog:()=>[],categories:()=>categories,categoryAliases:c=>w.ChaoxiCategorySchema.aliases(c),openCategory:c=>{opened.push(c);return true}});
  await engine.handle({type:'conversation.item.input_audio_transcription.completed',item_id:'u',transcript:'幫我'+verb+label+suffix},()=>{});assert.deepEqual(opened,[canonical],label+suffix);engine.stop();
 }
 for(const transcript of ['幫我介紹不存在餐點類','不要幫我推薦飲料餐點類','幫我推薦飲料餐點類嗎？','如果幫我介紹飲料餐點類','幫我推薦火鍋與熱炒餐點類']){
  const engine=createActionEngine({catalog:()=>[],categories:()=>categories,categoryAliases:c=>w.ChaoxiCategorySchema.aliases(c),openCategory:()=>assert.fail(transcript)});await engine.handle({type:'conversation.item.input_audio_transcription.completed',item_id:'u',transcript},()=>{});engine.stop();
 }
});

import {stageMenuData,stageDrinkIds} from './stage-menu-data.mjs';
import './public/drink-toppings.js';

const drinks=new Set(stageDrinkIds);
const toppingsConfig=globalThis.CoffeeDrinkToppings;

export const spec='jiaen-coffee-v1:simulation_reference';
export function priceStageCart(items){
 if(!Array.isArray(items)||items.length<1||items.length>50)throw Error('invalid_cart');
 const seen=new Set();
 const validated=items.map(row=>{
  if(!row||typeof row!=='object'||Object.keys(row).some(key=>!['id','option','quantity','toppings','serving'].includes(key))||
   typeof row.id!=='string'||typeof row.option!=='string'||!Number.isInteger(row.quantity)||
   row.quantity<1||row.quantity>99)throw Error('invalid_cart');
  const {id,option,quantity}=row;
  const toppings=toppingsConfig.normalize(row.toppings);
  if(!toppings||toppings.length&&!drinks.has(id))throw Error('invalid_cart');
  const serving=toppingsConfig.normalizeServing(row.serving);
  const base=Object.hasOwn(stageMenuData,id)?stageMenuData[id]:null;
  if(!base||!Object.hasOwn(base[1],option))throw Error('unsupported_menu_item');
  if(!serving||(serving.sugar||serving.ice)&&!drinks.has(id)||
   serving.ice&&toppingsConfig.servingTemperature(option,base[0])!=='cold')throw Error('invalid_cart');
  const key=toppingsConfig.itemKey(id,option,toppings,serving);
  if(seen.has(key))throw Error('invalid_cart');
  seen.add(key);
  const [label,options,bundleItems]=base;
  const toppingPrice=toppings.reduce((sum,name)=>sum+toppingsConfig.price(undefined,name),0);
  return {id,option,quantity,label,unitTwd:options[option]+toppingPrice,...(toppings.length?{toppings}:{}),
   ...(Object.keys(serving).length?{serving}:{}),...(bundleItems?{bundleItems:structuredClone(bundleItems)}:{})};
 }).sort((a,b)=>a.id===b.id?(a.option<b.option?-1:a.option>b.option?1:
  (a.toppings||[]).join('|').localeCompare((b.toppings||[]).join('|'))||
  toppingsConfig.servingLabel(a.serving).localeCompare(toppingsConfig.servingLabel(b.serving))):(a.id<b.id?-1:1));
 return {items:validated,amount:validated.reduce((n,i)=>n+i.unitTwd*i.quantity,0)};
}
export const stageItemKey=item=>toppingsConfig.itemKey(item.id,item.option,item.toppings,item.serving);

(() => {
 'use strict';
 const groups=Object.freeze([
  {label:'Q 彈嚼勁類',names:['珍珠','波霸','粉圓','芋圓','地瓜圓','小芋圓','粉粿','粉條','粉角','寒天晶球','蒟蒻']},
  {label:'滑嫩凍類',names:['仙草凍','愛玉凍','茶凍','椰果','蘆薈']},
  {label:'綿密與香濃類',names:['布丁','布丁條','紅豆','芋泥','綠豆','薏仁','奶蓋','冰淇淋']},
  {label:'爆汁與顆粒類',names:['爆爆珠','小紫蘇','奇亞籽']},
 ].map(group=>Object.freeze({...group,names:Object.freeze(group.names)})));
 const names=Object.freeze(groups.flatMap(group=>group.names));
 const smallToppings=new Set(['珍珠','粉圓','小芋圓','粉條','寒天晶球','蒟蒻','茶凍','椰果','紅豆','綠豆','薏仁','爆爆珠','小紫蘇','奇亞籽']);
 const defaultPrices=Object.freeze(Object.fromEntries(names.map(name=>[name,smallToppings.has(name)?5:10])));
 function normalize(values){
  if(values===undefined)return [];
  if(!Array.isArray(values)||values.length>names.length||new Set(values).size!==values.length||values.some(value=>!names.includes(value)))return null;
  return names.filter(name=>values.includes(name));
 }
 const visible=values=>values===undefined?names:normalize(values)||[];
 const temperatures=Object.freeze({
  熱:'hot',熱飲:'hot',熱奶泡:'hot',冰:'cold',冰飲:'cold',正常冰:'cold',少冰:'cold',微冰:'cold',去冰:'cold',
 });
 function temperature(name){
  const value=String(name??'').split(/[／/]/).at(-1).trim();
  return Object.hasOwn(temperatures,value)?temperatures[value]:'';
 }
 const temperatureIcons=Object.freeze({hot:'♨',cold:'❄'});
 const iceOptions=Object.freeze(['去冰','微冰','少冰','正常冰']);
 const sugarOptions=Object.freeze(['無糖','一分糖','微糖','半糖','少糖','全糖']);
 const inCategory=(item,...categories)=>categories.includes(item?.cat)||item?.placements?.some(({category})=>categories.includes(category))===true;
 const beverage=item=>inCategory(item,'飲料','特調');
 const tea=item=>beverage(item)&&(/茶|奶茶|波霸/u.test(String(item.name||''))||
  item.subcategory==='茶飲'||item.placements?.some(({subcategory})=>subcategory==='茶飲')===true);
 function canTop(item){
  if(!beverage(item))return false;
  if(tea(item))return true;
  if(inCategory(item,'咖啡')||item.subcategory==='咖啡'||
   item.placements?.some(({subcategory})=>subcategory==='咖啡'))return false;
  return inCategory(item,'特調')||!/咖啡|美式|濃縮|冷萃|冰釀/u.test(item.name);
 }
 const toppingsEnabled=(item,state)=>canTop(item)&&
  (state.drinkToppingOverrides?.[item.id]??state.merchantAdmin?.drinkToppingProducts?.[item.id]??true)===true;
 function servingTemperature(option,productName){
  return temperature(option)||(/^(冰|冷)|冰沙$/.test(productName)?'cold':/^熱/.test(productName)?'hot':'');
 }
 const iceApplicable=(item,option)=>{
  const temp=servingTemperature(option,item.name);
  return beverage(item)&&(temp==='cold'||!temp&&tea(item));
 };
 function normalizeServing(value){
  if(value===undefined)return {};
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(key=>!['ice','sugar'].includes(key)))return null;
  const {ice,sugar}=value;
  if((ice!==undefined&&!iceOptions.includes(ice))||(sugar!==undefined&&!sugarOptions.includes(sugar)))return null;
  return {...(ice?{ice}:{}),...(sugar?{sugar}:{})};
 }
 function itemKey(id,option,toppings=[],serving){
  const {ice,sugar}=serving||{};
  return JSON.stringify(ice||sugar?[id,option,toppings,ice||'',sugar||'']:[id,option,toppings]);
 }
 const servingLabel=serving=>[serving?.ice,serving?.sugar].filter(Boolean).join(' · ');
 const servingOption=(option,serving)=>serving?.ice&&iceOptions.includes(option)?'冰':option;
 const validPrice=value=>Number.isSafeInteger(value)&&value>=0&&value<=100000;
 const price=(prices,name)=>validPrice(prices?.[name])?prices[name]:(defaultPrices[name]??0);
 globalThis.CoffeeDrinkToppings=Object.freeze({
  groups,names,defaultPrices,normalize,visible,temperature,temperatureIcons,validPrice,price,
  iceOptions,sugarOptions,beverage,tea,canTop,toppingsEnabled,servingTemperature,iceApplicable,normalizeServing,itemKey,servingLabel,servingOption,
  eligible:item=>inCategory(item,'飲料')
 });
})();

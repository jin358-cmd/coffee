/* Owner-approved taxonomy labels; dish/order identity and monetary fields are untouched. */
(()=>{
 const labels={'鹹派與烘焙':'鹹派','優格碗':'優格','飲料':'飲料','飯類與便當':'飯食','麵類':'麵食','夜市與街頭小吃':'夜市小吃','分享套餐':'分享餐','湯品與羹類':'湯品','煎、烤與鐵板小吃':'煎烤鐵板','串燒料理':'串燒','油炸小吃':'炸物','滷味與小菜':'魯味','蒸、煮與水餃類':'水餃','甜點與冰品':'甜點冰品'};
 const extra={'咖啡':'飲料','調酒':'飲料','飲品':'飲料','飯':'飯類與便當','麵':'麵類','魯味小菜':'滷味與小菜','煎烤與鐵板':'煎、烤與鐵板小吃','煎烤與鐵板小吃':'煎、烤與鐵板小吃','魯味與小菜':'滷味與小菜','蒸煮與水餃':'蒸、煮與水餃類'};
 const stable=Object.fromEntries(Object.entries(labels).map(([k,v])=>[v,k]));
 const hot=new Set(['個人鍋','補湯鍋物']),stir=new Set(['海鮮熱炒','肉類熱炒','蔬菜熱炒']);
 const key=(c,sub)=>c==='火鍋與熱炒'?(hot.has(sub)?'火鍋':stir.has(sub)?'熱炒':c):extra[c]||stable[c]||c;
 const skewerSubcategories={
  '雞肉串燒':'肉串燒','牛豬羊肉串燒':'肉串燒','海鮮串燒':'海鮮串','蔬菜串燒':'蔬菜串',
  '台式經典串燒':'特色串/拼盤','特色串燒與拼盤':'特色串/拼盤'
 };
 const beverageSubcategories={'義式咖啡':'咖啡','經典調酒':'調酒'};
 const subcategoryKey=(category,sub)=>{
  const canonical=key(category);
  if(canonical==='飲料'&&Object.hasOwn(beverageSubcategories,sub))return beverageSubcategories[sub];
  return canonical==='串燒料理'&&Object.hasOwn(skewerSubcategories,sub)?skewerSubcategories[sub]:sub;
 };
 const display=c=>c==='火鍋與熱炒'?'待分類（原火鍋與熱炒）':labels[key(c)]||c;
 function places(list){return (list||[]).map(p=>({...p,category:key(p.category,p.subcategory),subcategory:subcategoryKey(p.category,p.subcategory)})).filter((p,i,a)=>a.findIndex(q=>q.category===p.category&&q.subcategory===p.subcategory)===i);}
 function categories(list,tax=false){const result=[];
  for(const c of list||[]){const old=tax?c.key:c.name;const groups=new Map();
   for(const sub of c.subcategories||[]){const name=tax?sub.key:sub.name,k=key(old,name);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(sub);}
   if(!groups.size)groups.set(key(old),[]);
   for(const [k,subs] of groups){let target=result.find(x=>(tax?x.key:x.name)===k);if(!target){target=tax?{...c,key:k,name:labels[k]||((old==='火鍋與熱炒')?display(k):c.name),subcategories:[]}:{...c,name:k,subcategories:[]};result.push(target);}
    for(const sub of subs){
     const oldName=tax?sub.key:sub.name,name=subcategoryKey(k,oldName);
     const prior=target.subcategories.find(s=>(tax?s.key:s.name)===name);
     if(!prior)target.subcategories.push(name===oldName?{...sub}:tax?{...sub,key:name,name}:{...sub,name});
     else if(sub.dishes)prior.dishes=[...new Set([...(prior.dishes||[]),...sub.dishes])];
    }
   }
  }
  if(tax)for(const c of result){const used=new Set();for(const sub of c.subcategories){let name=sub.name;if(used.has(name)){let n=2;const stem=String(name).slice(0,30);do{name=stem+'（'+n+++'）';}while(used.has(name));sub.name=name;}used.add(name);}}
  return result;
 }
 function apply(menu,catalog=window.RESTAURANT_CATALOG){catalog.categories=categories(catalog.categories);for(const p of [...(menu||[]),...(catalog.dishes||[])]){if(p.placements)p.placements=places(p.placements);if(p.cat)p.cat=key(p.cat,p.placements?.[0]?.subcategory);}}
 function taxonomy(data){if(!data||!Array.isArray(data.categories)||!Array.isArray(data.products))return data;return {...data,categories:categories(data.categories,true),products:data.products.map(p=>({...p,placements:places(p.placements)}))};}
 const aliases=c=>[c,display(c),...Object.keys(extra).filter(k=>extra[k]===c)];
 window.ChaoxiCategorySchema={key,subcategoryKey,display,aliases,apply,taxonomy};apply(window.RESTAURANT_MENU);
})();

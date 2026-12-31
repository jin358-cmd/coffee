/* Cosmetic simulator badges only. No popularity, sales or endorsement data. */
(() => {
'use strict';
const labels=Object.freeze({popular:'超人氣',manager:'店長推薦',new:'新品',signature:'招牌'});
const examples=Object.freeze({chicken:'popular','tw-018':'manager'});
const valid=value=>typeof value==='string'&&(value==='none'||Object.hasOwn(labels,value));
function resolve(p){
 // Explicit none removes even a seeded example. Invalid values never enter markup.
 if(Object.hasOwn(p,'thumbnailBadge'))return valid(p.thumbnailBadge)?p.thumbnailBadge:'none';
 return examples[p.id]||'none';
}
window.RestoMealBadges=Object.freeze({resolve,valid,labels});
const previousFood=food;
food=function(p){
 const markup=previousFood(p),kind=resolve(p);
 if(kind==='none')return markup;
 const label=labels[kind],note=label+'：純裝飾模擬示範，非真實人氣、銷量或店長背書';
 return markup
  .replace('<article class="food"','<article data-thumbnail-badge="'+kind+'" class="food"')
  .replace(/(<button class="visual" aria-label=")([^"]*)(")/,(_m,a,b,c)=>a+b+'；'+note+c)
  .replace(/(<button class="visual"[^>]*>)/,'$1<span class="meal-thumbnail-badge meal-thumbnail-badge--'+kind+'" aria-hidden="true"><span>'+label+'</span></span>');
};
})();

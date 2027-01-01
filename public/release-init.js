/* Integration layer for v1.4.6, retains the v1.3 ordering/data implementation. */
(() => {
 const baseRender=render;
 render=function(){
  const scrollTop=document.querySelector('.category-rail')?.scrollTop;
  baseRender();
  window.setupNavigationV14?.();
  const rail=document.querySelector('.category-rail');
  if(rail&&scrollTop!==undefined)rail.scrollTop=scrollTop;
 };
 category='輕食'; subcategory='全部'; menuExpanded=false;
 document.title='嘉恩咖啡 · v1.1.329';
 render();
 if(window.COFFEE_STAGE===true&&new URLSearchParams(location.search).get('delivery-demo')==='1'){
  window.orders.showDeliveryDemo();
 }
})();

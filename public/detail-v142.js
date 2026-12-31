/* v1.4.2 dish-only dialog presentation and scroll lock.
 * Observes actual shared-dialog content; does not replace app functions,
 * mutate cart/order state, or depend on a captured render function.
 */
(() => {
  'use strict';
  let saved=null;
  const bodyProps=['position','top','left','right','width','overflow','padding-right'];
  function capture(style,props){return props.map(name=>[name,style.getPropertyValue(name),style.getPropertyPriority(name)]);}
  function restore(style,values){values.forEach(([name,value,priority])=>value?style.setProperty(name,value,priority):style.removeProperty(name));}
  function lock(){
    if(saved)return;
    const body=document.body,root=document.documentElement;
    saved={x:window.scrollX,y:window.scrollY,body:capture(body.style,bodyProps),root:capture(root.style,['overflow','scroll-behavior'])};
    const gap=Math.max(0,window.innerWidth-root.clientWidth);
    const padding=parseFloat(getComputedStyle(body).paddingRight)||0;
    body.style.setProperty('position','fixed');body.style.setProperty('top',`${-saved.y}px`);
    body.style.setProperty('left',`${-saved.x}px`);body.style.setProperty('right','0');body.style.setProperty('width','100%');body.style.setProperty('overflow','hidden');
    if(gap)body.style.setProperty('padding-right',`${padding+gap}px`);
    root.style.setProperty('overflow','hidden');
    root.classList.add('cq-detail-background-locked');
  }
  function unlock(){
    if(!saved)return;
    const previous=saved;saved=null;
    restore(document.body.style,previous.body);
    restore(document.documentElement.style,previous.root);
    document.documentElement.classList.remove('cq-detail-background-locked');
    // Avoid a pre-existing smooth-scroll rule animating the restored position.
    const old=document.documentElement.style.getPropertyValue('scroll-behavior');
    const priority=document.documentElement.style.getPropertyPriority('scroll-behavior');
    document.documentElement.style.setProperty('scroll-behavior','auto','important');
    window.scrollTo(previous.x,previous.y);
    if(old)document.documentElement.style.setProperty('scroll-behavior',old,priority);else document.documentElement.style.removeProperty('scroll-behavior');
  }
  function init(){
    const dialog=document.getElementById('dialog'),sheet=document.getElementById('sheet');
    if(!dialog||!sheet)return;
    const theme=document.querySelector('meta[name="theme-color"]');
    let priorTheme;
    function syncTheme(active=document.body.matches('.coffee-cover-view, .coffee-menu-hero-visible')||
      dialog.open&&!!sheet.querySelector('.coffee-product-card')){
      if(!theme)return;
      if(active){
        if(priorTheme!==undefined)return;
        priorTheme=theme.content;
        theme.content='#15241d';
      }else if(priorTheme!==undefined){
        theme.content=priorTheme;
        priorTheme=undefined;
      }
    }
    function sync(){
      const dish=!!sheet.querySelector('.product-pic') && !!sheet.querySelector('.product-buy') && !dialog.classList.contains('kitchen-panel') && !dialog.classList.contains('orders-panel');
      if(dialog.classList.contains('cq-dish-detail')!==dish)dialog.classList.toggle('cq-dish-detail',dish);
      if(dish&&dialog.open)lock();else unlock();
      syncTheme();
    }
    const observer=new MutationObserver(sync);
    observer.observe(sheet,{childList:true,subtree:true});
    observer.observe(dialog,{attributes:true,attributeFilter:['open','class']});
    new MutationObserver(()=>syncTheme()).observe(document.body,{attributes:true,attributeFilter:['class']});
    dialog.addEventListener('close',sync);
    window.addEventListener('pagehide',()=>{unlock();syncTheme(false);});
    window.addEventListener('pageshow',sync);
    sync();
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();

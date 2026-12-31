/* v1.4.3 focus-only presentation. Original photo files/src are untouched.
 * Visual review: six photos have right-shifted food; the other 31 remain unchanged.
 * Applies only to menu-card photos and the pre-purchase dish detail photo.
 */
(() => {
  'use strict';
  const rightFocused=new Set(['chicken.webp','greens.webp','meal-set.webp','noodles.webp','pork.webp','seasonal.webp']);
  const selector='.food .visual img, #sheet .product-pic, .hero-slide img';
  function sync(){
    document.querySelectorAll(selector).forEach(img=>{
      let filename='';
      try{filename=new URL(img.getAttribute('src')||'',document.baseURI).pathname.split('/').pop();}catch{}
      if(img.naturalWidth&&img.naturalHeight){const ratio=img.naturalWidth+' / '+img.naturalHeight;img.style.setProperty('--photo-aspect',ratio);img.closest('.visual')?.style.setProperty('--photo-aspect',ratio);}
      const slide=img.closest('.hero-slide');if(slide)slide.style.setProperty('--photo-url','url('+JSON.stringify(img.getAttribute('src'))+')');
      if(rightFocused.has(filename)){
        if(img.dataset.photoFocus!=='right')img.dataset.photoFocus='right';
      }else if(img.dataset.photoFocus){delete img.dataset.photoFocus;}
    });
  }
  function init(){
    sync();
    document.body.addEventListener('load',event=>{if(event.target.matches?.(selector))sync();},true);
    new MutationObserver(sync).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['src']});
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();

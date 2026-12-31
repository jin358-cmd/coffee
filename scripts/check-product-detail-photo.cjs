// Browser regression for full-screen product photos above the order panel.
const assert=require('node:assert/strict');
const {existsSync}=require('node:fs');
const {chromium}=require('playwright');
(async()=>{
 const executablePath=process.env.CHROMIUM_PATH||(existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined);
 const browser=await chromium.launch({headless:true,...(executablePath?{executablePath}:{})});
 try{
  for(const width of [320,390]){
   const page=await browser.newPage({viewport:{width,height:844}});
   await page.goto(process.argv[2]||'http://127.0.0.1:3000/');
   for(const id of ['strawberry-shortcake','ham-eggs-benedict']){
    await page.evaluate(id=>{orderEntry='remote';render();item(id)},id);
    await page.locator('.coffee-product-photo .product-pic').evaluate(img=>img.decode());
    const layout=await page.evaluate(()=>{
     const photo=document.querySelector('.coffee-product-photo');
     const img=photo.querySelector('.product-pic');
     const panel=document.querySelector('.coffee-product-glass-panel');
     const box=element=>element.getBoundingClientRect();
     return {portrait:photo.hasAttribute('data-portrait-photo'),photoTop:box(photo).top,
      photoBottom:box(photo).bottom,imgTop:box(img).top,imgBottom:box(img).bottom,
      panelTop:box(panel).top,panelHeight:box(panel).height,fit:getComputedStyle(img).objectFit};
    });
    assert.equal(layout.portrait,true,`${width}px ${id}: portrait photo flag missing`);
    assert.equal(layout.fit,'cover',`${width}px ${id}: detail photo fit changed`);
    assert.ok(layout.imgTop<layout.photoTop-100,`${width}px ${id}: photo subject was not moved into the visible area`);
    assert.ok(Math.abs(layout.imgBottom-layout.photoBottom)<1,`${width}px ${id}: photo no longer fills the background`);
    assert.ok(layout.panelTop>layout.photoTop+200,`${width}px ${id}: visible photo area collapsed`);
    await page.evaluate(()=>closeSheet());
   }
   await page.close();
  }
  console.log('Product detail photo placement passed at 320px and 390px.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1});

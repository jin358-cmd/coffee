// Browser regression check for the shared dine-in, pickup, and delivery menu layout.
// Requires Playwright and Chromium in the development environment.
const assert=require('node:assert/strict');
const {existsSync}=require('node:fs');
const {chromium}=require('playwright');

(async()=>{
const origin=process.argv[2]||'http://127.0.0.1:3000/';
const executablePath=process.env.CHROMIUM_PATH||(existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined);
const browser=await chromium.launch({headless:true,...(executablePath?{executablePath}:{})});
try{
 for(const width of [320,390]){
  const page=await browser.newPage({viewport:{width,height:844}});
  await page.goto(origin);
  for(const mode of ['remote','shop','delivery']){
   await page.evaluate(mode=>{
    if(mode==='delivery'){orderEntry='delivery';render();}
    else if(mode==='shop')setOrderEntry('shop','01');
    else setOrderEntry('remote');
   },mode);
   const layout=await page.evaluate(()=>{
    const box=element=>element.getBoundingClientRect();
    const top=document.querySelector('#top');
    const slide=document.querySelector('#board .photo-carousel .hero-slide');
    const photo=slide.querySelector('.hero-photo-frame');
    const copy=slide.querySelector('.hero-copy');
    const address=top.querySelector('address');
    const buttons=[...top.querySelectorAll('.coffee-header-fulfillment button')];
    return {
     menuHero:document.body.classList.contains('coffee-menu-hero'),
     topY:box(top).top,topBottom:box(top).bottom,topHeight:box(top).height,topPosition:getComputedStyle(top).position,navY:box(document.querySelector('#mobile-nav .mobilebar')).top,
     photoY:box(photo).top,slideY:box(slide).top,
     gradientTop:getComputedStyle(photo,'::after').top,
     gradient:getComputedStyle(photo,'::after').backgroundImage,
     copyY:box(copy).top,copyBackground:getComputedStyle(copy).backgroundImage,
     address:address&&{whiteSpace:getComputedStyle(address).whiteSpace,height:box(address).height,lineHeight:parseFloat(getComputedStyle(address).lineHeight)},
     identityX:top.querySelector('.coffee-menu-store-identity')?box(top.querySelector('.coffee-menu-store-identity')).left:null,
     time:top.querySelector('.pickup-header')?{color:getComputedStyle(top.querySelector('.pickup-header')).color,size:parseFloat(getComputedStyle(top.querySelector('.pickup-header')).fontSize)}:null,
     buttons:buttons.map(button=>({width:box(button).width,height:box(button).height,left:box(button).left,right:box(button).right})),
    };
   });
   assert.equal(layout.menuHero,true,`${width}px ${mode}: menu hero missing`);
   assert.equal(layout.photoY,layout.slideY,`${width}px ${mode}: photo no longer reaches the top`);
   assert.equal(layout.gradientTop,'0px',`${width}px ${mode}: gradient must start at photo top`);
   assert.match(layout.gradient,/linear-gradient/,`${width}px ${mode}: top gradient missing`);
   assert.equal(layout.copyBackground,'none',`${width}px ${mode}: copy added a separate gradient block`);
   if(mode==='shop')assert.equal(layout.copyY,layout.slideY,`${width}px dine-in: title shifted down`);
   else{
    assert.equal(layout.topPosition,'fixed',`${width}px ${mode}: store info is not pinned`);
    assert.ok(layout.topBottom<=layout.navY&&layout.navY-layout.topBottom<=12,`${width}px ${mode}: store info is not above bottom navigation`);
    assert.equal(layout.copyY,layout.slideY,`${width}px ${mode}: title shifted below photo top`);
    assert.equal(layout.address.whiteSpace,'nowrap',`${width}px ${mode}: address wraps`);
    assert.ok(layout.address.height<=layout.address.lineHeight+1,`${width}px ${mode}: address uses multiple lines`);
    assert.equal(layout.buttons.length,2);
    for(const button of layout.buttons){
     assert.ok(button.width<=44&&button.height<=44,`${width}px ${mode}: fulfillment button grew`);
    }
    assert.ok(layout.buttons[0].left<layout.buttons[1].left&&layout.buttons[1].right<layout.identityX,`${width}px ${mode}: fulfillment icons must lead store details`);
    assert.ok(layout.topHeight<=72,`${width}px ${mode}: store info grew too tall`);
    assert.equal(layout.time.color,'rgb(255, 226, 109)',`${width}px ${mode}: address or pickup time lost yellow emphasis`);
    assert.ok(layout.time.size>=15,`${width}px ${mode}: address or pickup time is too small`);
    await page.evaluate(()=>scrollTo(0,900));
    await page.waitForTimeout(80);
    assert.equal(await page.locator('#top').evaluate(element=>Math.round(element.getBoundingClientRect().top)),Math.round(layout.topY),`${width}px ${mode}: store info scrolls away`);
    await page.evaluate(()=>scrollTo(0,0));
   }
   if(mode==='delivery'){
    await page.evaluate(()=>{state.cart=[{id:menu[0].id,option:menu[0].options[0].name,qty:1}];render();});
    const bars=await page.evaluate(()=>({infoTop:document.querySelector('#top').getBoundingClientRect().top,infoBottom:document.querySelector('#top').getBoundingClientRect().bottom,checkoutTop:document.querySelector('#mobile-nav .coffee-checkout-bar').getBoundingClientRect().top,checkoutBottom:document.querySelector('#mobile-nav .coffee-checkout-bar').getBoundingClientRect().bottom,navTop:document.querySelector('#mobile-nav .mobilebar').getBoundingClientRect().top}));
    assert.ok(bars.checkoutBottom<=bars.infoTop&&bars.infoTop-bars.checkoutBottom<=16,`${width}px ${mode}: checkout bar must sit above store info`);
    assert.equal(bars.infoBottom,bars.navTop,`${width}px ${mode}: store info must sit immediately above navigation`);
   }
  }
  await page.close();
 }
 console.log('Menu hero layout passed at 320px and 390px for dine-in, pickup, and delivery.');
}finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});

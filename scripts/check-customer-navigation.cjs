// Browser regression check for page transitions and map marker animation.
// Requires Playwright and Chromium in the development environment.
const assert=require('node:assert/strict');
const {existsSync}=require('node:fs');
const {chromium}=require('playwright');
(async()=>{
 const executablePath=process.env.CHROMIUM_PATH||(existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined);
 const browser=await chromium.launch({headless:true,...(executablePath?{executablePath}:{})});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844}});
  await page.goto(process.argv[2]||'http://127.0.0.1:3000/');
  await page.locator('#mobile-nav button[data-ul-layer="receipt"]').click();
  assert.equal(await page.locator('#coffee-orders-page').count(),1);
  await page.locator('#mobile-nav button[data-ul-layer="user"]').click();
  await page.waitForTimeout(130);
  assert.equal(await page.locator('#coffee-orders-page').count(),1,'orders page closed before the selection moved');
  assert.equal(await page.locator('#mobile-nav .mobilebar button[aria-current="page"]').getAttribute('data-ul-layer'),'user');
  assert.notEqual(await page.locator('#mobile-nav .mobilebar').evaluate(element=>getComputedStyle(element,'::before').transform),'none');
  await page.waitForTimeout(550);
  assert.equal(await page.locator('#coffee-account-page').count(),1);
  assert.equal(await page.locator('#coffee-orders-page').count(),0);
  await page.locator('#coffee-account-page button[data-ul-layer="map"]').click();
  await page.locator('.cq-map-marker[aria-label*="晨霧咖啡"]').waitFor();
  await page.locator('.cq-map-marker[aria-label*="晨霧咖啡"]').click();
  const card=page.locator('.cq-shop-card');
  await page.waitForTimeout(100);
  assert.equal(await card.evaluate(element=>element.hidden),false);
  assert.equal(await card.evaluate(element=>getComputedStyle(element).animationName),'none','CSS animation overlaps marker expansion');
  await page.waitForTimeout(500);
  assert.equal(await card.evaluate(element=>getComputedStyle(element).animationName),'none','CSS animation restarted after marker expansion');
  assert.equal(await card.evaluate(element=>element.getAnimations().length),0,'marker expansion did not finish');
  await page.locator('.cq-shop-card [data-shop-card-close]').click();
  await page.locator('.cq-map-marker[aria-label*="巢栖飯堂"]').click();
  await page.waitForTimeout(450);
  assert.ok(await card.evaluate(element=>element.getBoundingClientRect().height>=450),'巢栖飯堂 card did not grow');
  await page.locator('.cq-shop-card [data-shop-card-close]').click();
  await page.locator('.cq-map-marker[aria-label*="嘉恩咖啡"]').click();
  assert.equal(await page.locator('#order-entry .coffee-cover').evaluate(element=>getComputedStyle(element).animationName),'storefront-rise');
  assert.ok(await page.locator('#storefront-map-back').evaluate(element=>element.getBoundingClientRect().left>innerWidth/2),'storefront return button is not at the right');
  await page.waitForTimeout(780);
  await page.locator('#storefront-map-back').click();
  await page.locator('.cq-map-marker[aria-label*="嘉恩咖啡"]').waitFor();
  await page.close();
  console.log('Orders navigation and single map card expansion passed.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});

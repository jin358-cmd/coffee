// Browser check for activity order bar positioning, dragging, and one-step undo.
const assert=require('node:assert/strict');
const {existsSync}=require('node:fs');
const {chromium}=require('playwright');
(async()=>{
 const executablePath=process.env.CHROMIUM_PATH||(existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined);
 const browser=await chromium.launch({headless:true,...(executablePath?{executablePath}:{})});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:900}});
  await page.goto(process.argv[2]||'http://127.0.0.1:3000/');
  await page.evaluate(()=>window.merchantAdmin.open('uls'));
  await page.locator('[data-ul-nav-preview="gift"]:visible').first().click();
  await page.evaluate(()=>{const editor=document.querySelector('.ul-activity-photo-editor:has([data-activity-field="orderY"])');editor.parentElement.open=true;editor.open=true;});
  const slider=page.locator('[data-activity-field="orderY"] input[type=range]');
  await slider.waitFor();
  const frame=page.frameLocator('.ul-customer-screen iframe');
  const strip=frame.locator('.activity-order-strip');
  await strip.waitFor();
  const y=()=>strip.evaluate(element=>element.getBoundingClientRect().y);
  const original=await y();
  const value=Number(await slider.inputValue());
  await slider.fill(String(value===-60?-20:-60));
  await page.waitForTimeout(100);
  assert.ok(Math.abs((await y())-original)>20,'vertical slider did not move the order bar');
  await page.locator('[data-ul-restore]').click();
  await page.waitForTimeout(120);
  assert.ok(Math.abs((await y())-original)<1,'slider undo did not restore the order bar');
  const box=await strip.boundingBox();
  await page.mouse.move(box.x+box.width/2,box.y+2);
  await page.mouse.down();
  await page.mouse.move(box.x+box.width/2,box.y-30,{steps:6});
  await page.mouse.up();
  await page.waitForTimeout(100);
  assert.ok(Math.abs((await y())-original)>20,'drag did not move the order bar');
  await page.locator('[data-ul-restore]').click();
  await page.waitForTimeout(120);
  assert.ok(Math.abs((await y())-original)<1,'one undo did not restore the dragged order bar');
  await page.close();
  console.log('Activity order bar slider, drag, and one-step undo passed.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1});

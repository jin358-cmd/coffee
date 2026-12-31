// Browser check for half-height first tap and full-height second tap.
const assert=require('node:assert/strict');
const {existsSync}=require('node:fs');
const {chromium}=require('playwright');
(async()=>{
 const executablePath=process.env.CHROMIUM_PATH||(existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined);
 const browser=await chromium.launch({headless:true,...(executablePath?{executablePath}:{})});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844}});
  await page.goto(process.argv[2]||'http://127.0.0.1:3000/');
  await page.locator('#mobile-nav button[data-ul-layer="gift"]').click();
  await page.locator('#activity-viewer [data-activity="details"]').click();
  const panel=page.locator('.coffee-activity-panel');
  const top=()=>panel.evaluate(element=>element.getBoundingClientRect().top);
  const first=await top();
  await page.waitForTimeout(90);
  const second=await top();
  await page.waitForTimeout(450);
  const half=await top();
  assert.ok(first>=half-2&&second>=half-2,'activity sheet jumped above its half-height stop');
  assert.ok(Math.abs(half-422)<3,'first tap did not stop around half the screen');
  assert.equal(await panel.getAttribute('data-full-height'),null);
  await panel.locator('h2').click();
  await page.waitForTimeout(380);
  assert.ok((await top())<3,'second tap did not expand the sheet to the top');
  assert.equal(await panel.getAttribute('data-full-height'),'');
  await page.close();
  console.log('Activity details half-height then full-height transition passed.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1});

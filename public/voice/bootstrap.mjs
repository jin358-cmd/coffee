
const panel=document.querySelector('#voice-a-test');
if(window.COFFEE_STAGE === true&&window.ChaoxiTestMenu){import('./openai-browser.mjs?v=1.1.281').catch(()=>{panel.querySelector('[role=status]').textContent='語音模組載入失敗，未建立連線。';});}else{panel?.remove();}

if('serviceWorker' in navigator && window.COFFEE_STAGE === true) navigator.serviceWorker.register('/sw.js').catch(()=>{});

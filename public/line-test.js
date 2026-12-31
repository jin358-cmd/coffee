(() => {
  'use strict';
  const order=document.querySelector('[data-line-order]');
  const nearby=document.querySelector('[data-line-map]');
  const signin=document.querySelector('[data-line-signin]');
  const status=document.querySelector('[data-line-status]');
  const visit=new URL(location.href);
  function currentEntry(){
    const params=new URLSearchParams(location.search);
    const value=params.get('table')||'';
    const table=/^[a-z0-9][a-z0-9-]{0,9}$/i.test(value)?value:'';
    return {table,menu:!!table||params.get('view')==='menu'};
  }
  function paintEntry(){
    const {table,menu}=currentEntry();
    const url=new URL('/line/menu',location.origin);
    url.searchParams.set('view','menu');
    if(table)url.searchParams.set('table',table);
    order.href=url.href;
    order.textContent=table?'開始點餐 · '+table.toUpperCase()+' 號桌':'直接看嘉恩咖啡菜單';
    order.className=menu?'line-primary':'line-secondary';
    nearby.className=menu?'line-secondary':'line-primary';
    order.parentElement.prepend(menu?order:nearby);
    return menu?order.href:nearby.href;
  }
  paintEntry();
  const say=message=>{status.textContent=message;};
  if(visit.searchParams.get('signed-out')==='1'){
    say('已登出 LINE 測試站，仍可看地圖和點餐。');
    return;
  }

  async function loadSDK(){
    if(window.liff)return window.liff;
    await new Promise((resolve,reject)=>{
      const script=document.createElement('script');
      script.src='https://static.line-scdn.net/liff/edge/versions/2/sdk.js';
      script.onload=resolve;
      script.onerror=reject;
      document.head.append(script);
    });
    return window.liff;
  }

  async function verify(liff){
    const idToken=liff.getIDToken();
    if(!idToken)throw Error('LINE 登入未提供 ID Token，請確認測試入口已開啟 openid 權限。');
    const response=await fetch('/api/line-mini/session',{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({idToken}),
    });
    const result=await response.json();
    if(!response.ok)throw Error(result.error||'LINE 登入失敗。');
    location.replace(paintEntry());
  }

  async function connect(){
    try{
      const response=await fetch('/api/line-mini/config',{cache:'no-store'});
      const {liffId,signedIn}=await response.json();
      if(!response.ok)throw Error('暫時無法載入 LINE 入口。');
      if(signedIn){location.replace(paintEntry());return;}
      if(!liffId){
        say('LINE 入口尚未登錄，可先在瀏覽器看地圖和試點餐。');
        return;
      }
      const liff=await loadSDK();
      await liff.init({liffId});
      paintEntry();
      if(liff.isLoggedIn()){await verify(liff);return;}
      signin.hidden=false;
      signin.onclick=()=>{
        signin.disabled=true;
        const redirectUri=new URL(location.pathname,location.origin);
        const {table,menu}=currentEntry();
        if(table)redirectUri.searchParams.set('table',table);
        else if(menu)redirectUri.searchParams.set('view','menu');
        try{liff.login({redirectUri:redirectUri.href});}
        catch{
          signin.disabled=false;
          say('無法開啟 LINE 登入，仍可直接試點餐。');
        }
      };
    }catch(error){
      say(error instanceof Error?error.message:'暫時無法開啟 LINE 登入，仍可直接試點餐。');
    }
  }

  void connect();
})();

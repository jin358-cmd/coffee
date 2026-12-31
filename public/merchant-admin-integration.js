/* Merchant admin bridge: shared local data, existing editors, no backend authorization. */
(function (global) {
  'use strict';
  function attach(ctx) {
    const {state,menu,save,render,toast,esc}=ctx;
    const own=(obj,key)=>obj&&Object.hasOwn(obj,key);
    const badKeys=new Set(['__proto__','prototype','constructor']);
    const defaultShop={businessStatus:'open',hours:'09:00–19:00',holidays:'',pauseUntil:'',pickupEnabled:true,deliveryEnabled:false};
    let admin,returnPage='uls';
    function settings(){
      const m=state.merchantAdmin;
      return m&&typeof m==='object'&&!Array.isArray(m)?m:{};
    }
    function ensure(){
      if(!state.merchantAdmin||typeof state.merchantAdmin!=='object'||Array.isArray(state.merchantAdmin))state.merchantAdmin={};
      return state.merchantAdmin;
    }
    function record(type,detail){
      const s=ensure();if(!Array.isArray(s.audit))s.audit=[];
      s.audit.push({at:new Date().toISOString(),type,detail,actor:'本機示範管理',source:'local-simulation'});
    }
    function persistChange(change){
      const before=structuredClone(state.merchantAdmin);
      change();if(save()===false){state.merchantAdmin=before;return {ok:false,error:'瀏覽器無法儲存，變更未套用。請先匯出備份或釋放空間。'};}
      render();return {ok:true};
    }
    function getShopSettings(){return {...defaultShop,...(settings().shop||{})};}
    function validDate(value){if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;const d=new Date(value+'T00:00:00Z');return Number.isFinite(+d)&&d.toISOString().slice(0,10)===value;}
    function saveShopSettings(input){
      if(!input||!['open','paused','closed'].includes(input.businessStatus))return {ok:false,error:'請選擇有效營業狀態。'};
      const hours=String(input.hours||'').trim();
      if(!/^(?:[01]\d|2[0-3]):[0-5]\d\s*[–—-]\s*(?:[01]\d|2[0-3]):[0-5]\d$/.test(hours))return {ok:false,error:'營業時間請使用 10:00–20:00 格式。'};
      const dates=String(input.holidays||'').split(/[\s,，、]+/).filter(Boolean);
      if(dates.some(d=>!validDate(d)))return {ok:false,error:'店休日請填 YYYY-MM-DD，多個日期用逗號或換行分隔。'};
      const pause=String(input.pauseUntil||'');
      if(pause&&!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(pause))return {ok:false,error:'暫停截止時間格式不正確。'};
      if(pause&&(!validDate(pause.slice(0,10))||!Number.isFinite(Date.parse(pause+':00+08:00'))))return {ok:false,error:'暫停截止時間無效。'};
      const next={businessStatus:input.businessStatus,hours,holidays:[...new Set(dates)].join(', '),pauseUntil:pause,pickupEnabled:input.pickupEnabled!==false,deliveryEnabled:input.deliveryEnabled!==false};
      const previousLayout=state.builder?.coverLayout;
      if(state.builder)state.builder.coverLayout={...previousLayout,orderButtonVisibility:{...previousLayout?.orderButtonVisibility,delivery:next.deliveryEnabled}};
      const result=persistChange(()=>{ensure().shop=next;record('shop-settings','更新營業時間、店休與本機接單設定');});
      if(!result.ok&&state.builder)state.builder.coverLayout=previousLayout;
      return result;
    }
    function availability(id){const m=settings().availability;const value=own(m,id)?m[id]:'available';return ['available','soldOut','unlisted'].includes(value)?value:'available';}
    function setAvailability(id,status){
      if(badKeys.has(id)||!menu.some(p=>p.id===id)||!['available','soldOut','unlisted'].includes(status))return {ok:false,error:'餐點或供應狀態無效。'};
      return persistChange(()=>{const s=ensure();if(!s.availability||typeof s.availability!=='object'||Array.isArray(s.availability))s.availability={};s.availability[id]=status;record('product-availability',id+' → '+status);});
    }
    function setDrinkToppings(id,enabled){
      if(badKeys.has(id)||!global.CoffeeDrinkToppings.canTop(menu.find(p=>p.id===id)))return {ok:false,error:'此餐點無法設定加料。'};
      const previous=state.drinkToppingOverrides;
      state.drinkToppingOverrides={...previous,[id]:enabled};
      if(save()===false){
        state.drinkToppingOverrides=previous;
        return {ok:false,error:'瀏覽器無法儲存加料設定。'};
      }
      render();
      return {ok:true};
    }
    function canOrder(id,mode,now=Date.now()){
      const shop=getShopSettings(),status=id?availability(id):'available';
      if(status!=='available')return {ok:false,error:status==='soldOut'?'此餐點今日售完，請選擇其他餐點。':'此餐點已下架，購物袋資料仍保留。'};
      if(shop.businessStatus==='closed')return {ok:false,error:'店家目前店休，購物袋資料仍保留。'};
      if(shop.businessStatus==='paused'&&(!shop.pauseUntil||Date.parse(shop.pauseUntil+':00+08:00')>now))return {ok:false,error:'店家目前暫停接單，購物袋資料仍保留。'};
      if(shop.pauseUntil&&Date.parse(shop.pauseUntil+':00+08:00')>now)return {ok:false,error:'店家暫停接單至 '+shop.pauseUntil.replace('T',' ')+'（台北時間）。'};
      const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(now));
      const value=k=>parts.find(p=>p.type===k)?.value;const today=value('year')+'-'+value('month')+'-'+value('day');
      if(String(shop.holidays).split(/[\s,，、]+/).includes(today))return {ok:false,error:'今天為店休日，購物袋資料仍保留。'};
      if(mode==='pickup'&&!shop.pickupEnabled)return {ok:false,error:'目前暫停自取接單。'};
      if(mode==='delivery'&&!shop.deliveryEnabled)return {ok:false,error:'目前暫停外送接單。'};
      return {ok:true};
    }
    function removeReturn(){document.getElementById('merchant-editor-return')?.remove();}
    function returnToAdmin(){ctx.closeSheet();removeReturn();admin.open(returnPage);}
    function showReturn(page){
      returnPage=page;removeReturn();const bar=document.createElement('div');bar.id='merchant-editor-return';
      bar.className='merchant-editor-return';bar.setAttribute('role','region');bar.setAttribute('aria-label','返回管理端');
      const text=document.createElement('span');text.textContent='正在使用原有編輯器 · 設定共用，僅儲存於本機';
      const button=document.createElement('button');button.type='button';button.className='btn primary';button.textContent='返回'+(page==='products'?'商品與店務':' ULS');button.onclick=returnToAdmin;
      bar.append(text,button);document.body.append(bar);
      const dialogButton=button.cloneNode(true);dialogButton.className='merchant-dialog-return';dialogButton.onclick=returnToAdmin;
      const shell=document.querySelector('#dialog .dialog-shell');shell?.querySelector('.merchant-dialog-return')?.remove();shell?.prepend(dialogButton);
    }
    function editorStart(page){admin.close();showReturn(page);}
    function openTemplate(section='studio',trigger){
      if(section==='coverLayout'){admin.open('uls');return;}
      const handlers={builder:()=>global.builder?.library(),coverModes:()=>global.builder?.edit('modes'),studio:()=>global.studio?.open(trigger?'layout':undefined),brand:()=>global.studio?.open('brand'),carousel:()=>global.openCarouselSettings?.(),category:()=>global.categoryEditor?.open(),skewer:()=>global.skewers?.openList(),meal:()=>global.mealEditor?.openList(),products:()=>global.mealEditor?.openList()};
      if(!handlers[section]){toast('這個編輯器尚未提供');return;}
      if(trigger)ctx.openUlsEditor(trigger,handlers[section]);
      else {editorStart('uls');handlers[section]();}
    }
    function editProduct(id){if(!menu.some(p=>p.id===id))return;editorStart('products');global.mealEditor?.open(id);}
    // Keep management mounted. Native showModal makes the background inert and
    // owns Escape/Tab; its close event handles every dismissal route.
    let kitchenSession=null;
    function finishKitchen(){
      if(!kitchenSession)return;
      const session=kitchenSession;kitchenSession=null;
      session.dialog.removeEventListener('close',finishKitchen);
      session.button.remove();
      if(admin.isOpen()){
        admin.refresh();
        document.querySelector('#chaoxi-merchant-admin .ma-module-tabs [aria-current=page]')?.focus();
      }
    }
    function openKitchen(){
      if(kitchenSession&&kitchenSession.dialog.open)return;
      if(typeof global.orders?.showKitchen!=='function'){toast('店務尚未載入，請重新整理後再試');return;}
      const dialog=document.getElementById('dialog'),shell=dialog?.querySelector('.dialog-shell');
      if(!dialog||!shell){toast('店務面板尚未準備完成');return;}
      finishKitchen();
      const button=document.createElement('button');button.type='button';
      button.className='merchant-kitchen-return';button.textContent='返回管理人 · 店務';
      button.onclick=()=>ctx.closeSheet();
      kitchenSession={dialog,button};dialog.addEventListener('close',finishKitchen);
      shell.prepend(button);
      try{global.orders.showKitchen();button.focus();}catch(error){finishKitchen();toast('無法開啟店務，請重新整理後再試');}
    }
    admin=global.ChaoxiMerchantAdmin.create({...ctx,openKitchen,openTemplate,editProduct,setAvailability,setDrinkToppings,saveShopSettings,getShopSettings});
    const open=admin.open.bind(admin),close=admin.close.bind(admin);
    admin.open=(...args)=>{removeReturn();document.querySelector('.merchant-dialog-return')?.remove();ctx.closeSheet();open(...args);};
    admin.close=(...args)=>{close(...args);};
    return Object.assign(admin,{availability,canOrder,setAvailability,getShopSettings,saveShopSettings,openTemplate,editProduct});
  }
  global.ChaoxiMerchantIntegration={attach};
})(window);

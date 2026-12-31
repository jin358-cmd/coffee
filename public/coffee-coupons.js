(() => {
  'use strict';
  const api='/api/coffee-coupons';
  const dateText=value=>new Intl.DateTimeFormat('zh-TW',{dateStyle:'medium',timeZone:'Asia/Taipei'}).format(value);
  const offerText=offer=>offer.kind==='dish'
    ?'兌換 '+offer.dish.label+'（'+offer.dish.option+'）一份'
    :offer.kind==='dish_discount'?'購買 '+offer.dish.label+'（'+offer.dish.option+'）折抵 NT$'+offer.discount+'，每張券限折一份'
    :'整筆訂單折抵 NT$'+offer.discount+'，訂單金額須高於折抵金額';
  const ticketValue=offer=>offer.kind==='dish'?'送 1 份':'−NT$'+offer.discount;
  const ticketFace=(offer,control='')=>
    '<div class="coffee-coupon-value" data-coupon-kind="'+esc(offer.kind)+'"><small>'+
    (offer.kind==='dish'?'餐點兌換券':offer.kind==='dish_discount'?'餐點折抵券':'現金折抵券')+'</small><strong>'+esc(ticketValue(offer))+'</strong></div>'+
    '<div class="coffee-coupon-info">'+
    (offer.storeName?'<p class="coffee-coupon-store">'+esc(offer.storeName)+'</p>':'')+
    (offer.storeName?'<h3>'+esc(offer.title)+'</h3>':'<h4>'+esc(offer.title)+'</h4>')+
    '<p>'+esc(offer.kind==='dish'||offer.kind==='dish_discount'?offer.dish.label+' · '+offer.dish.option:offerText(offer))+'</p>'+
    '<p>有效至 '+esc(dateText(offer.expires))+'</p>'+control+'</div>';
  const checkoutClaims=new WeakMap();
  const checkoutKey='coffee.checkout.coupon';
  let preferredCoupon='';
  try{preferredCoupon=sessionStorage.getItem(checkoutKey)||'';}catch{}
  function preferCoupon(value){
    preferredCoupon=value;
    try{
      if(value)sessionStorage.setItem(checkoutKey,value);
      else sessionStorage.removeItem(checkoutKey);
    }catch{}
  }
  let claimQueue=Promise.resolve();
  const qrPayload=code=>'COUPON:jiaen-coffee:'+code.toLowerCase();
  let qrScript,decoderScript;
  function loadScript(path){
    return new Promise((resolve,reject)=>{
      const script=document.createElement('script');script.src=path;script.onload=resolve;script.onerror=reject;document.head.append(script);
    });
  }
  async function showQr(claim){
    openSheet('<div class="sheet-head"><h2>出示優惠券</h2></div><section class="coffee-coupon-qr"><h3>'+esc(claim.title)+'</h3><p>'+esc(offerText(claim))+'</p><div data-coupon-qr-image role="img" aria-label="優惠券核銷 QR Code"></div><p>請出示給店員掃描；由店員確認後才會核銷。</p><button type="button" class="btn secondary" data-coupon-wallet-back>返回我的優惠券</button></section>');
    const root=document.querySelector('.coffee-coupon-qr');
    root.querySelector('[data-coupon-wallet-back]').onclick=showWallet;
    try{
      qrScript??=window.ZXing?.BrowserQRCodeSvgWriter?Promise.resolve():loadScript('/vendor/zxing-0.21.3.min.js');
      await qrScript;
      if(root.isConnected)root.querySelector('[data-coupon-qr-image]').append(new window.ZXing.BrowserQRCodeSvgWriter().write(qrPayload(claim.code),220,220));
    }catch{if(root.isConnected)root.querySelector('[data-coupon-qr-image]').textContent='QR Code 暫時無法顯示，請稍後再試。';}
  }
  async function scanCoupon(file){
    const bitmap=typeof createImageBitmap==='function'?await createImageBitmap(file):await new Promise((resolve,reject)=>{
      const image=new Image(),url=URL.createObjectURL(file);
      image.onload=()=>{URL.revokeObjectURL(url);resolve(image);};
      image.onerror=()=>{URL.revokeObjectURL(url);reject(Error('圖片無法讀取'));};image.src=url;
    });
    try{
      if('BarcodeDetector' in window){
        try{
          const codes=await new BarcodeDetector({formats:['qr_code']}).detect(bitmap);
          if(codes.length)return codes[0].rawValue;
        }catch{}
      }
      decoderScript??=window.jsQR?Promise.resolve():loadScript('/vendor/jsQR-1.4.0.js');
      await decoderScript;
      const width=bitmap.width||bitmap.naturalWidth,height=bitmap.height||bitmap.naturalHeight;
      const canvas=document.createElement('canvas'),scale=Math.min(1,1000/Math.max(width,height));
      canvas.width=Math.round(width*scale);canvas.height=Math.round(height*scale);
      const context=canvas.getContext('2d',{willReadFrequently:true});context.drawImage(bitmap,0,0,canvas.width,canvas.height);
      const pixels=context.getImageData(0,0,canvas.width,canvas.height);
      return window.jsQR(pixels.data,canvas.width,canvas.height,{inversionAttempts:'attemptBoth'})?.data||'';
    }finally{bitmap.close?.();}
  }

  async function request({input,store,view,merchant=false}={}){
    const url=new URL(api,location.origin);
    if(store&&!merchant)url.searchParams.set('store',store);
    if(view)url.searchParams.set('view',view);
    const headers={};
    if(merchant)headers['X-Merchant-Store']=store;
    if(input)headers['Content-Type']='application/json';
    const response=await fetch(url,{cache:'no-store',headers,
      ...(input?{method:'POST',body:JSON.stringify(input)}:{})});
    const body=await response.json();
    if(!response.ok)throw Error(body.error||'優惠券服務暫時無法使用。');
    return body;
  }

  async function showOnCard(root,store,{limit,offerId,onWallet,onClaim,headingIcon,headingText='店家優惠券',showStatus=false,compact=false,preferOnClaim=false,hideClaimed=false}={}){
    root.hidden=true;
    root.replaceChildren();
    const load=new AbortController();
    root.couponLoad?.abort();
    root.couponLoad=load;
    if(!store)return;
    const heading='<h3>'+(headingIcon?'<span class="cq-coupon-icon" aria-hidden="true">'+headingIcon+'</span>':'')+esc(headingText)+'</h3>';
    const showMessage=message=>{
      if(!showStatus||load.signal.aborted)return;
      root.innerHTML=heading+'<p role="status"></p>';
      root.lastElementChild.textContent=message;
      root.hidden=false;
    };
    showMessage('正在載入優惠券…');
    try{
      const result=await request({store});
      const offers=result.offers.filter(offer=>(!offerId||offer.id===offerId)&&
        (!hideClaimed||!['claimed','used'].includes(offer.claimStatus)));
      if(load.signal.aborted)return;
      if(!offers.length){showMessage('目前沒有開放的優惠券。');return;}
      root.innerHTML=heading+offers.slice(0,limit).map(offer=>{
        const used=offer.claimStatus==='used', claimed=offer.claimStatus==='claimed';
        const label=used?'已使用':claimed?'查看已領券':'領取優惠券';
        const control='<button type="button" class="coffee-coupon-button" data-coupon-claim="'+esc(offer.id)+'"'+
          (used?' disabled':'')+(claimed?' data-claimed':'')+' aria-label="'+esc(label+' '+offer.title)+'">'+label+'</button>'+
          '<p role="status"></p>';
        if(compact)return '<article class="coffee-coupon-ticket" data-coupon-compact>'+ticketFace(offer,control)+'</article>';
        return '<article class="coffee-coupon-ticket">'+ticketFace(offer)+
          '<div class="coffee-coupon-actions">'+(offer.details?'<details><summary>使用說明</summary><p>'+esc(offer.details)+'</p></details>':'')+
          control+'</div></article>';
      }).join('');
      root.hidden=false;
      root.addEventListener('click',async event=>{
        const button=event.target.closest('[data-coupon-claim]');
        if(!button)return;
        if(button.hasAttribute('data-claimed')){onWallet?.();void showWallet();return;}
        button.disabled=true;
        const status=button.nextElementSibling;
        try{
          const claim=claimQueue.then(()=>request({input:{action:'claim',store,id:button.dataset.couponClaim}}));
          claimQueue=claim.catch(()=>{});
          const coupon=await claim;
          if(preferOnClaim&&!coupon.used)preferCoupon(coupon.code);
          if(load.signal.aborted)return;
          if(hideClaimed){
            root.hidden=true;
            root.replaceChildren();
            onClaim?.(coupon);
            return;
          }
          button.textContent=coupon.used?'已使用':'查看已領券';
          button.setAttribute('aria-label',button.textContent+' '+coupon.title);
          if(!coupon.used){button.setAttribute('data-claimed','');button.disabled=false;}
          status.textContent=coupon.used?'這張券已經核銷。':'已收進「我的優惠券」。';
          onClaim?.();
        }catch(error){status.textContent=error.message;button.disabled=false;}
      },{signal:load.signal});
    }catch{showMessage('優惠券暫時無法載入，請稍後再開啟。');}
  }

  async function showWallet(){
    const returnToMy=!!document.querySelector('#sheet .coffee-member-home');
    openSheet('<div class="sheet-head"><h2>我的優惠券</h2></div><section data-coupon-wallet><p role="status">正在載入優惠券…</p></section>');
    if(returnToMy){
      const dialog=document.querySelector('#dialog');
      dialog.addEventListener('close',function restorePreviousPage(){
        if(document.querySelector('#sheet [data-coupon-wallet]'))window.showMemberAccount();
      },{once:true});
    }
    const root=document.querySelector('[data-coupon-wallet]');
    try{
      const {claims}=await request({view:'wallet'});
      if(!root.isConnected)return;
      if(!claims.length){root.querySelector('p').textContent='還沒有領取優惠券。可以從店家地圖的小卡領券。';return;}
      root.innerHTML=claims.map(claim=>{
        const usable=!claim.used&&claim.expires>Date.now();
        return '<article class="coffee-coupon-ticket"'+(usable?'':' data-coupon-unavailable')+'>'+ticketFace(claim)+
          '<div class="coffee-coupon-actions">'+(claim.details?'<details><summary>使用說明</summary><p>'+esc(claim.details)+'</p></details>':'')+
          (usable?'<p class="coffee-coupon-code">兌換碼 <strong>'+esc(claim.code.toUpperCase())+'</strong></p>'+
            '<button type="button" class="coffee-coupon-button" data-coupon-use="'+esc(claim.code)+'">'+
            (claim.kind==='dish'?'兌換餐點':'使用折抵券')+'</button> '+
            '<button type="button" class="coffee-coupon-button" data-coupon-qr="'+esc(claim.code)+'">出示核銷 QR</button>':
            '<p class="coffee-coupon-state">'+(claim.used?'已使用':'已過期')+'</p>')+'</div></article>';
      }).join('');
      root.addEventListener('click',event=>{
        const qr=event.target.closest('[data-coupon-qr]')?.dataset.couponQr;
        if(qr){const claim=claims.find(item=>item.code===qr);if(claim)void showQr(claim);return;}
        const use=event.target.closest('[data-coupon-use]')?.dataset.couponUse;
        const coupon=use&&claims.find(claim=>claim.code===use);
        if(coupon){preferCoupon(use);window.orders?.checkoutWithCoupon(coupon);}
      });
    }catch(error){if(root.isConnected)root.querySelector('p').textContent=error.message;}
  }

  async function mountCheckout(root,store,total,items,onAmount,{autoSelect=true}={}){
    try{
      const {claims}=await request({view:'wallet'});
      if(!root.isConnected)return;
      const giftOnly=items.length===0;
      const available=claims.filter(claim=>claim.store===store&&!claim.used&&claim.expires>Date.now()&&
        (claim.kind==='dish'||!giftOnly&&total>claim.discount&&
          (claim.kind!=='dish_discount'||items.some(item=>item.id===claim.dish?.id&&item.option===claim.dish.option))));
      if(!available.length){
        root.hidden=false;root.textContent=giftOnly?'優惠券：沒有可兌換的餐點券。':'優惠券：目前沒有可用優惠券。';
        return;
      }
      checkoutClaims.set(root,new Map(available.map(claim=>[claim.code,claim])));
      root.innerHTML='<label>優惠券<select data-checkout-coupon>'+(giftOnly?'':'<option value="">不使用優惠券</option>')+
        available.map(claim=>'<option value="'+esc(claim.code)+'">'+esc(claim.title)+'</option>').join('')+
        '</select></label><div class="coffee-coupon-checkout-summary" role="status" hidden></div>';
      root.hidden=false;
      const select=root.querySelector('[data-checkout-coupon]');
      select.value=giftOnly?(checkoutClaims.get(root).has(preferredCoupon)?preferredCoupon:available[0].code):
        autoSelect&&checkoutClaims.get(root).has(preferredCoupon)?preferredCoupon:'';
      const paint=()=>{
        const coupon=selectedCheckout(root);
        root.toggleAttribute('data-coupon-selected',!!coupon);
        const summary=root.querySelector('[role="status"]');
        summary.hidden=!coupon;
        const due=total-(coupon?.discount||0);
        onAmount?.(due);
        summary.innerHTML=coupon?(coupon.kind==='dish'
          ?'<p>訂單餐點：'+esc(coupon.dish.label)+'（'+esc(coupon.dish.option)+'） × 1 · NT$0</p>'
          :'<p>'+esc(offerText(coupon))+'</p>')+
          '<p>測試訂單應付 <strong>NT$'+due+'</strong></p>'+
          (!giftOnly?'<p>使用優惠券時目前僅支援現金；選「不使用優惠券」可查看其他付款方式。</p>':''):'';
      };
      select.onchange=()=>{preferCoupon(select.value||'__none__');paint();};
      paint();
    }catch{if(root.isConnected){root.hidden=false;root.textContent='優惠券暫時無法讀取，請稍後再試。';}}
  }

  function selectedCheckout(root){
    return checkoutClaims.get(root)?.get(root.querySelector('[data-checkout-coupon]')?.value);
  }

  async function showMerchant(store,mount){
    if(mount)mount.innerHTML='<section data-coupon-admin><p role="status">正在載入優惠券…</p></section>';
    else openSheet('<div class="sheet-head"><h2>店家優惠券</h2></div><section data-coupon-admin><p role="status">正在載入優惠券…</p></section>');
    const root=(mount||document).querySelector('[data-coupon-admin]');
    try{
      const {offers,choices}=await request({merchant:true,store});
      if(!root.isConnected)return;
      root.innerHTML='<form class="meal-form" data-coupon-create><h3>新增優惠券</h3>'+
        '<label>名稱<input name="title" maxlength="70" required></label>'+
        '<label>使用說明<textarea name="details" maxlength="350" rows="2"></textarea></label>'+
        '<label>有效日期<input name="expiresOn" type="date" required></label>'+
        '<label>優惠券類型<select name="kind"><option value="amount">現金折抵券</option><option value="dish">餐點兌換券</option><option value="dish_discount">餐點折抵券</option></select></label>'+
        '<label data-coupon-amount>整筆訂單折抵（NT$）<input name="amount" type="number" min="1" max="10000" required></label>'+
        '<label data-coupon-dish hidden>指定餐點<select name="meal" disabled>'+choices.map(dish=>
          '<option value="'+esc(JSON.stringify([dish.id,dish.option]))+'">'+esc(dish.label+' · '+dish.option)+'</option>').join('')+
        '</select></label><p data-coupon-kind-help>現金折抵券套用於整筆訂單，不指定餐點。</p><button type="submit" class="btn primary">發布優惠券</button><p role="status"></p></form>'+
        '<section class="coffee-reward-staff"><h3>已發布的券</h3>'+
        (offers.map(offer=>'<div class="coffee-coupon-published" data-coupon-offer="'+esc(offer.id)+'"><div class="coffee-coupon-published-info"><strong data-coupon-title>'+esc(offer.title)+'</strong><span>'+esc(dateText(offer.expires))+' 截止</span>'+
          '<div class="coffee-coupon-name-editor" hidden><label>優惠券名稱<input maxlength="70" value="'+esc(offer.title)+'"></label><button type="button" class="btn primary" data-coupon-save-name>儲存名稱</button><button type="button" class="btn secondary" data-coupon-cancel-name>取消</button></div></div>'+
          '<div class="coffee-coupon-published-actions"><button type="button" class="btn secondary" data-coupon-rename>更改名稱</button>'+
          '<button type="button" class="ord-switch" role="switch" aria-label="'+esc('開放領取 '+offer.title)+'" aria-checked="'+offer.active+
          '" data-coupon-toggle="'+esc(offer.id)+'"'+(offer.expires<Date.now()?' disabled':'')+'></button></div></div>').join('')||'<p>目前還沒有優惠券。</p>')+
        '<p data-coupon-toggle-status role="status"></p></section>'+
        '<form class="meal-form coffee-reward-staff" data-coupon-redeem><h3>櫃台核銷</h3>'+
        '<p>請顧客在「我的優惠券」點「出示核銷 QR」，店員拍攝或選取 QR 圖片。</p>'+
        '<label>掃描顧客優惠券 QR<input type="file" accept="image/*" capture="environment" data-coupon-scan></label>'+
        '<p data-coupon-scan-result role="status">掃描後請確認，再核銷。</p>'+
        '<details><summary>無法掃碼時手動輸入</summary><label>優惠券兌換碼<input name="code" maxlength="16" pattern="[a-fA-F0-9]{16}" required autocomplete="off"></label></details>'+
        '<button type="submit" class="btn primary" disabled>確認核銷</button><p role="status"></p></form>';
      const form=root.querySelector('[data-coupon-create]');
      const redeem=root.querySelector('[data-coupon-redeem]');
      const inspected=async code=>{
        const button=redeem.querySelector('button[type="submit"]'),message=redeem.querySelector('[data-coupon-scan-result]');
        button.disabled=true;message.textContent='正在檢查優惠券…';
        try{
          const coupon=await request({merchant:true,store,input:{action:'inspect',code}});
          if(redeem.elements.code.value.trim().toLowerCase()!==code)return;
          message.textContent='可核銷：'+coupon.title+'。'+offerText(coupon)+'。請確認顧客與餐點後再按「確認核銷」。';
          button.disabled=false;
        }catch(error){message.textContent=error.message;}
      };
      redeem.elements.code.addEventListener('input',()=>{
        const code=redeem.elements.code.value.trim().toLowerCase();
        redeem.querySelector('button[type="submit"]').disabled=true;
        if(/^[a-f0-9]{16}$/.test(code))void inspected(code);
      });
      redeem.querySelector('[data-coupon-scan]').addEventListener('change',async event=>{
        const file=event.target.files?.[0],message=redeem.querySelector('[data-coupon-scan-result]');if(!file)return;
        redeem.elements.code.value='';redeem.querySelector('button[type="submit"]').disabled=true;
        message.textContent='正在辨識 QR Code…';
        try{
          const result=await scanCoupon(file),match=/^COUPON:jiaen-coffee:([a-f0-9]{16})$/i.exec(result);
          if(!match)throw Error('這不是本店優惠券 QR Code，請重新拍攝。');
          redeem.elements.code.value=match[1].toLowerCase();
          await inspected(match[1].toLowerCase());
        }catch(error){message.textContent=error.message||'無法辨識 QR Code，請重新拍攝。';}
        event.target.value='';
      });
      form.elements.kind.onchange=()=>{
        const kind=form.elements.kind.value;
        root.querySelector('[data-coupon-dish]').hidden=kind==='amount';
        root.querySelector('[data-coupon-amount]').hidden=kind==='dish';
        form.elements.meal.disabled=kind==='amount';
        form.elements.amount.disabled=kind==='dish';
        root.querySelector('[data-coupon-amount]').firstChild.textContent=kind==='dish_discount'?'指定餐點折抵（NT$）':'整筆訂單折抵（NT$）';
        root.querySelector('[data-coupon-kind-help]').textContent={
          amount:'現金折抵券套用於整筆訂單，不指定餐點。',
          dish:'餐點兌換券免費兌換指定餐點一份。',
          dish_discount:'餐點折抵券只折指定餐點的一份，折抵額須低於該餐點售價。'
        }[kind];
      };
      root.addEventListener('submit',async event=>{
        event.preventDefault();
        const source=event.target;
        const button=source.querySelector('button');
        const status=source.querySelector('[role=status]');
        button.disabled=true;
        try{
          const data=Object.fromEntries(new FormData(source));
          if(source===form){
            if(data.meal)[data.dishId,data.option]=JSON.parse(data.meal);
            await request({merchant:true,store,input:{action:'create',...data}});
            await showMerchant(store,mount);
          }else{
            const result=await request({merchant:true,store,input:{action:'redeem',code:data.code.trim().toLowerCase()}});
            status.textContent='已核銷 '+result.title+'。';
            source.reset();
            source.querySelector('button[type="submit"]').disabled=true;
            source.querySelector('[data-coupon-scan-result]').textContent='掃描後請確認，再核銷。';
          }
        }catch(error){status.textContent=error.message;}
        finally{button.disabled=false;}
      });
      root.addEventListener('click',async event=>{
        const row=event.target.closest('[data-coupon-offer]');
        if(row){
          const editor=row.querySelector('.coffee-coupon-name-editor');
          if(event.target.closest('[data-coupon-rename]')){editor.hidden=false;editor.querySelector('input').focus();return;}
          if(event.target.closest('[data-coupon-cancel-name]')){editor.hidden=true;editor.querySelector('input').value=row.querySelector('[data-coupon-title]').textContent;return;}
          const save=event.target.closest('[data-coupon-save-name]');
          if(save){
            const input=editor.querySelector('input'),title=input.value.trim(),status=root.querySelector('[data-coupon-toggle-status]');
            if(!title||title.length>70){status.textContent='優惠券名稱須為 1～70 字。';return;}
            save.disabled=true;
            try{
              const result=await request({merchant:true,store,input:{action:'rename',id:row.dataset.couponOffer,title}});
              row.querySelector('[data-coupon-title]').textContent=result.title;
              row.querySelector('[data-coupon-toggle]').setAttribute('aria-label','開放領取 '+result.title);
              const offer=offers.find(item=>item.id===row.dataset.couponOffer);if(offer)offer.title=result.title;
              editor.hidden=true;status.textContent='優惠券名稱已更新。';
            }catch(error){status.textContent=error.message;}
            finally{save.disabled=false;}
            return;
          }
        }
        const control=event.target.closest('[data-coupon-toggle]');
        if(!control)return;
        const active=control.getAttribute('aria-checked')!=='true';
        const status=root.querySelector('[data-coupon-toggle-status]');
        control.disabled=true;
        try{
          await request({merchant:true,store,input:{action:'toggle',id:control.dataset.couponToggle,active}});
          control.setAttribute('aria-checked',String(active));
          status.textContent=active?'已開放領取。':'已停止新領取，已領的券仍可在期限內使用。';
        }catch(error){status.textContent=error.message;}
        finally{control.disabled=false;}
      });
    }catch(error){if(root.isConnected)root.querySelector('p').textContent=error.message;}
  }

  window.CoffeeCoupons={showOnCard,showWallet,showMerchant,mountCheckout,selectedCheckout,clearCheckoutSelection(){preferCoupon('');},
    async hasClaimableOffers(store){
      const {offers}=await request({store});
      return offers.some(offer=>!offer.claimStatus&&offer.expires>Date.now());
    },
    async hasOffers(store){return (await request({store})).offers.length>0;}
  };
})();

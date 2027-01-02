(() => {
  'use strict';
  const labels={member:'會員',store:'店家'};
  const available=()=>!window.COFFEE_LINE_TEST&&
    ['jiaen-coffee-sandbox.jin358.workers.dev','127.0.0.1','localhost'].includes(location.hostname);
  async function request(role,input){
    const response=await fetch('/api/coffee-accounts?role='+role,{
      cache:'no-store',
      ...(input?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)}:{}),
    });
    const data=await response.json();
    if(!response.ok)throw Object.assign(Error(data.error||'目前無法使用登錄服務。'),{status:response.status});
    return data.account;
  }
  function page(root,role,account,register,editing=false){
    const title=labels[role];
    const member=role==='member';
    const socialMember=member&&/^(google|line)-/.test(account?.username||'');
    const missingSocialFields=socialMember&&editing&&['name','phone','address'].some(key=>!account[key]);
    const profileField=(key,label,type,max)=>{
      const value=account[key]||'';
      if(missingSocialFields&&value)return '<input type="hidden" name="'+key+'" value="'+esc(value)+'">';
      return '<label>'+label+'<input name="'+key+'" type="'+type+'" autocomplete="'+({name:'name',phone:'tel',address:'street-address'}[key])+'" value="'+esc(value)+'" maxlength="'+max+'"'+(socialMember||!member&&key==='name'?' required':'')+'></label>';
    };
    const heading=text=>'<div class="coffee-account-heading"><h2>'+text+'</h2>'+
      (member?'<button type="button" data-account-close aria-label="關閉會員帳號" title="關閉會員帳號">×</button>':'')+'</div>';
    if(account){
      root.innerHTML=heading(title+'帳號')+'<p>已登入 <strong>'+esc(account.username.startsWith('google-')?'Google 帳號':account.username.startsWith('line-')?'LINE 帳號':account.username)+'</strong></p>'+
        (!member||editing?'<form class="meal-form">'+(missingSocialFields?'<p>Google 登入成功，請只補上尚未儲存的聯絡資料。</p>':'')+
          profileField('name',member?'會員姓名':'店家名稱','text',50)+
          profileField('phone','聯絡電話','tel',30)+
          profileField('address',member?'收件地址':'店家地址','text',120)+
          '<button class="btn primary" type="submit">儲存資料</button>'+
          (member?'<button class="btn secondary" type="button" data-account-edit>取消編輯</button>':'')+'</form>':
          '<button class="btn secondary" type="button" data-account-edit>會員資料</button>')+
        (socialMember&&missingSocialFields?'<button class="btn secondary" type="button" data-google-import>從 Google 帶入聯絡資料（可選）</button>':'')+
        '<p role="status"></p>'+(member?'<section data-recipient-manager><h3>收件人</h3><p>正在載入收件人…</p></section>':'')+
        (member?'':
          '<p>店家登錄編號 '+esc(account.id)+'</p><p class="small">此入口提供店家帳號與資料登錄。點餐、地圖上架及門店管理需另外開通。</p>')+
        '<button class="btn secondary" type="button" data-account-logout>登出'+title+'</button>'+
        (member?'':'<button class="btn secondary" type="button" data-account-back>返回我的</button>');
    }else{
      root.innerHTML=heading(title+(register?'註冊':'登入'))+
        '<form class="meal-form">'+(member?'<h3>或使用手機號碼'+(register?'註冊':'登入')+'</h3>':'')+
        (register?'<label>'+(member?'姓名':'店家名稱')+'<input name="name" maxlength="50" required></label>'+(member?'<label>收件地址<input name="address" maxlength="100" autocomplete="street-address" required></label>':''):'')+
        '<label>'+(member&&register?'手機號碼':'帳號')+'<input name="username" autocapitalize="none" autocomplete="'+(member&&register?'tel':'username')+'" spellcheck="false" '+(member&&register?'type="tel" inputmode="tel" pattern="09[0-9]{8}" minlength="10" maxlength="10" placeholder="09xxxxxxxx"':'minlength="4" maxlength="'+(member?'254':'32')+'"'+(member?' placeholder="手機號碼或電子郵件"':''))+' required></label>'+
        '<label>密碼<input name="passcode" type="password" autocomplete="'+(register?'new-password':'current-password')+
        '" minlength="'+(member?'6':'12')+'" maxlength="128" required></label>'+
        (register?(member?'<p class="small">請填寫姓名、手機號碼、收件地址並設定至少 6 碼密碼；不需簡訊驗證碼。</p>':
          '<p class="small">帳號為 4～32 碼英數，可用 . _ -。密碼至少 12 碼，不可有空白。</p>'):'')+
        '<button class="btn primary" type="submit">'+(register?'建立'+title+'帳號':'登入')+'</button><p data-account-status role="status"></p></form>'+
        (member?'<div class="coffee-social-login" aria-label="Google 會員登入"><p>使用 Google 登入</p><button type="button" data-social="line" disabled>LINE 登入 · 待開通</button><button type="button" data-social="google" disabled></button><small>Google 登入不用本站密碼；姓名可直接帶入。電話與地址可登入後選擇授權讀取，或自行填寫。</small></div>':'')+
        '<button class="btn secondary" type="button" data-account-switch>'+(register?'已有帳號，前往登入':'註冊'+title+'帳號')+'</button>'+
        (member?'':'<button class="btn secondary" type="button" data-account-back>返回我的</button>');
    }
    const form=root.querySelector('form');
    if(member)form?.before(root.querySelector('.coffee-social-login'));
    if(member&&!account){
      fetch('/api/coffee-accounts?role=member&view=social-providers',{cache:'no-store'}).then(response=>response.json()).then(data=>{
        if(!root.isConnected)return;
        for(const provider of ['line','google']){
          const button=root.querySelector('[data-social="'+provider+'"]');
          if(!button)continue;
          button.disabled=!data.providers?.[provider];
          if(provider==='google')button.innerHTML='<svg class="coffee-google-logo" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M21.35 12.24c0-.72-.06-1.24-.2-1.78H12v3.62h5.37a4.62 4.62 0 0 1-2 3.03v2.45h3.23c1.89-1.74 2.75-4.3 2.75-7.32Z"/><path fill="#34A853" d="M12 21.5c2.7 0 4.97-.9 6.63-2.44l-3.23-2.45c-.9.61-2.05.97-3.4.97-2.62 0-4.84-1.76-5.63-4.12H3.04v2.53A10 10 0 0 0 12 21.5Z"/><path fill="#FBBC05" d="M6.37 13.46A6 6 0 0 1 6.06 12c0-.5.11-.99.31-1.46V8.01H3.04A10 10 0 0 0 2 12c0 1.6.38 3.06 1.04 3.99l3.33-2.53Z"/><path fill="#EA4335" d="M12 6.42c1.47 0 2.78.51 3.82 1.5l2.86-2.86A9.56 9.56 0 0 0 12 2.5a10 10 0 0 0-8.96 5.51l3.33 2.53C7.16 8.18 9.38 6.42 12 6.42Z"/></svg><span>Google 登入'+(button.disabled?' · 待開通':'')+'</span>';
          else button.textContent='LINE 登入'+(button.disabled?' · 待開通':'');
          button.onclick=()=>{location.href='/api/coffee-accounts?role=member&social='+provider+'&step=start';};
        }
      }).catch(()=>{});
    }
    const status=root.querySelector('[data-account-status]')||root.querySelector('[role=status]');
    const submit=form?.querySelector('[type=submit]');
    const back=root.querySelector('[data-account-back]');
    if(back)back.onclick=()=>window.showMemberAccount();
    const close=root.querySelector('[data-account-close]');
    if(close)close.onclick=()=>window.showMemberAccount();
    const toggle=root.querySelector('[data-account-switch]');
    if(toggle)toggle.onclick=()=>page(root,role,null,!register);
    const rewards=root.querySelector('[data-account-rewards]');
    if(rewards)rewards.onclick=()=>window.CoffeeRewards.showMember();
    const edit=root.querySelector('[data-account-edit]');
    if(edit)edit.onclick=()=>page(root,role,account,false,!editing);
    const importGoogle=root.querySelector('[data-google-import]');
    if(importGoogle)importGoogle.onclick=()=>{location.href='/api/coffee-accounts?role=member&social=google&step=start&details=1';};
    if(form)form.onsubmit=async event=>{
      event.preventDefault();
      const input={...Object.fromEntries(new FormData(form)),action:account?'profile':register?'register':'login'};
      submit.disabled=true;
      if(toggle)toggle.disabled=true;
      status.textContent='';
      try{
        const result=await request(role,input);
        if(role==='member'){
          if(!account){
          window.clearCheckoutRecipientDraft?.();
          if(!register)window.syncMemberInvoiceCarrier?.('');
          window.CoffeeCoupons?.clearCheckoutSelection();
          }
          await window.CoffeeRewards?.loadIdentity().catch(()=>{});
        }
        if(root.isConnected){
          page(root,role,result,false);
          root.querySelector('[role=status]').textContent=(account?'已儲存資料':register?'帳號已建立並登入':'已登入')+'。';
        }
      }catch(error){
        status.textContent=error.message;
      }finally{
        submit.disabled=false;
        if(toggle)toggle.disabled=false;
      }
    };
    if(member&&account)void mountRecipients(root.querySelector('[data-recipient-manager]'));
    const logout=root.querySelector('[data-account-logout]');
    if(logout)logout.onclick=async()=>{
      logout.disabled=true;
      try{
        await request(role,{action:'logout'});
        if(role==='member'){
          window.clearCheckoutRecipientDraft?.();
          window.syncMemberInvoiceCarrier?.('');
          window.CoffeeCoupons?.clearCheckoutSelection();
        }
        if(root.isConnected)page(root,role,null,false);
      }catch(error){status.textContent=error.message;logout.disabled=false;}
    };
  }
  async function recipientsRequest(input){
    const response=await fetch('/api/coffee-accounts?role=member'+(input?'':'&view=recipients'),{cache:'no-store',credentials:'same-origin',...(input?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)}:{})});
    const result=await response.json();if(!response.ok)throw Error(result.error||'收件人資料暫時無法使用。');return result.recipients;
  }
  const recipientIcon={add:'＋',edit:'✎',remove:'🗑',save:'✓',cancel:'×',default:'★'};
  function recipientButton(action,label,id=''){
    return '<button type="button" class="recipient-icon" data-recipient-action="'+action+'" data-id="'+esc(id)+'" aria-label="'+label+'" title="'+label+'">'+recipientIcon[action]+'</button>';
  }
  async function mountRecipients(root){
    if(!root)return;let rows=[];let editing=null;
    function draw(){
      root.innerHTML='<div class="recipient-heading"><h3>收件人</h3>'+recipientButton('add','新增收件人')+'</div><p role="status"></p>'+
        (rows.length?'<ul class="recipient-list">'+rows.map(row=>'<li><div><strong>'+esc(row.name)+'</strong>'+(row.label?' <small>'+esc(row.label==='家'?'⌂':row.label==='公司'?'▦':'◆')+' '+esc(row.label)+'</small>':'')+'<p>'+esc(row.phone)+'</p><p>'+esc(row.address)+'</p></div><div class="recipient-actions">'+
          recipientButton('edit','編輯收件人',row.id)+recipientButton('remove','刪除收件人',row.id)+'</div></li>').join('')+'</ul>':'<p>尚未新增收件人。</p>')+
        (editing?'<form data-recipient-form class="recipient-editor"><header><button type="button" data-recipient-action="cancel" aria-label="返回收件人清單">‹</button><h3>'+(editing.id?'編輯地址':'新增地址')+'</h3></header><div class="recipient-editor-body"><label class="recipient-editor-row"><strong>收貨人</strong><input name="name" maxlength="48" required autocomplete="name" placeholder="姓名" value="'+esc((editing.name||'').replace(/(先生|女士)$/,''))+'"></label><div class="recipient-salutation" role="group" aria-label="稱謂"><label><input type="radio" name="salutation" value="先生"'+(!editing.name?.endsWith('女士')?' checked':'')+'>先生</label><label><input type="radio" name="salutation" value="女士"'+(editing.name?.endsWith('女士')?' checked':'')+'>女士</label></div><button type="button" class="recipient-import" disabled title="LINE Login 尚待開通">LINE 導入 · 待開通</button><label class="recipient-editor-row"><strong>手機號</strong><input type="tel" name="phone" inputmode="tel" maxlength="30" required autocomplete="tel" placeholder="手機號碼" value="'+esc(editing.phone||'')+'"></label><label class="recipient-editor-row"><strong>地址</strong><input name="address" maxlength="100" required autocomplete="street-address" placeholder="請輸入外送地址" value="'+esc(editing.address||'')+'"></label><label class="recipient-editor-row"><strong>門牌號</strong><input name="unit" maxlength="30" placeholder="例：5 號樓 203 室"></label><div class="recipient-tags"><strong>標籤</strong><div role="group" aria-label="地址標籤">'+['家','公司','學校','其他'].map(label=>'<label><input type="radio" name="label" value="'+label+'"'+((editing.label||'家')===label?' checked':'')+'><span>'+label+'</span></label>').join('')+'</div></div></div><button class="recipient-save" type="submit">保存並使用</button></form>':'');
      document.getElementById('dialog')?.classList.toggle('coffee-recipient-dialog',!!editing);
    }
    try{rows=await recipientsRequest();if(!root.isConnected)return;draw();}catch(error){if(root.isConnected)root.querySelector('p').textContent=error.message;return;}
    root.onclick=async event=>{
      const button=event.target.closest('[data-recipient-action]');if(!button)return;
      const action=button.dataset.recipientAction,row=rows.find(item=>item.id===button.dataset.id);
      if(action==='add'){editing={};draw();root.querySelector('[name=name]')?.focus();return;}
      if(action==='edit'&&row){editing={...row};draw();root.querySelector('[name=name]')?.focus();return;}
      if(action==='cancel'){editing=null;draw();return;}
      if(!row)return;
      if(action==='remove'&&!window.confirm('確定刪除此收件人？'))return;
      button.disabled=true;try{rows=await recipientsRequest({action:action==='remove'?'recipient-delete':'recipient-default',id:row.id});editing=null;draw();}catch(error){root.querySelector('[role=status]').textContent=error.message;button.disabled=false;}
    };
    root.onsubmit=async event=>{
      if(!event.target.matches('[data-recipient-form]'))return;event.preventDefault();event.stopPropagation();
      const form=event.target,button=form.querySelector('[type=submit]');button.disabled=true;
      try{const before=new Set(rows.map(row=>row.id));const input=Object.fromEntries(new FormData(form));input.name=input.name.trim()+input.salutation;input.address=[input.address.trim(),input.unit.trim()].filter(Boolean).join(' ');delete input.salutation;delete input.unit;rows=await recipientsRequest({action:'recipient-save',id:editing.id||'',...input});if(root.dataset.checkout==='true'){const saved=rows.find(row=>row.id===editing.id)||rows.find(row=>!before.has(row.id));if(saved)rows=await recipientsRequest({action:'recipient-default',id:saved.id});for(const key of ['name','phone','address'])window.orders?.setDraft?.(key,input[key]);window.rememberCoffeeDeliveryRecipient?.(input);}editing=null;draw();if(root.dataset.checkout==='true')window.orders?.showCart?.();}
      catch(error){root.querySelector('[role=status]').textContent=error.message;button.disabled=false;}
    };
  }
  async function show(role,register=false){
    if(!available()||!Object.hasOwn(labels,role))return;
    const markup='<section data-coffee-account class="member-account"><p role="status">正在載入帳號…</p></section>';
    if(role==='member'&&typeof window.showCoffeeAccountPage==='function')window.showCoffeeAccountPage(markup);
    else openSheet(markup);
    const root=document.querySelector('[data-coffee-account]');
    try{
      const account=await request(role);
      if(root.isConnected){
        const completeSocialProfile=role==='member'&&/^(google|line)-/.test(account?.username||'')&&
          (!account.name||!account.phone||!account.address);
        page(root,role,account,register,completeSocialProfile);
        const params=new URLSearchParams(location.search);
        if(params.has('socialError'))root.querySelector('[role=status]').textContent=params.get('socialError');
        else if(params.has('socialSuccess')){
          const importState=params.get('profileImport');
          root.querySelector('[role=status]').textContent=importState==='found'?'已登入，並帶入 Google 可提供的聯絡資料。':
            importState==='denied'?'已登入；Google 聯絡資料讀取被拒，可能是授權不足或 Google People API 尚未啟用，請補填缺少的欄位。':
            importState==='empty'?'已登入；Google 未提供可讀取的電話或地址，請補填缺少的欄位。':
            importState==='no_token'||importState==='unavailable'?'已登入；目前無法讀取 Google 聯絡資料，請補填缺少的欄位。':'已登入。';
        }
        if(params.has('socialError')||params.has('socialSuccess')){
          params.delete('socialError');params.delete('socialSuccess');params.delete('profileImport');params.delete('account');
          history.replaceState(null,'',location.pathname+(params.size?'?'+params:''));
        }
      }
    }catch(error){if(root.isConnected)root.querySelector('p').textContent=error.message;}
  }
  async function showRecipient(id='',returnToCart=true){
    if(!available())return;
    const account=await request('member').catch(()=>null);
    if(!account){await show('member');return;}
    openSheet('<section data-recipient-manager data-checkout="'+returnToCart+'" class="member-account"><p>正在載入收貨人…</p></section>');
    const root=document.querySelector('[data-recipient-manager]');
    await mountRecipients(root);
    (id?root?.querySelector('[data-recipient-action="edit"][data-id="'+id+'"]'):root?.querySelector('[data-recipient-action="add"]'))?.click();
  }
  async function getCheckoutRecipients(){
    const rows=await recipientsRequest();
    const account=await request('member');
    const primary=account?[{id:'profile',label:'主要收件人',name:account.name||'',phone:account.phone||'',address:account.address||'',isDefault:!rows.length}]:[];
    return [...primary,...rows];
  }
  window.CoffeeAccounts={available,show,showRecipient,getMember:()=>request('member'),getRecipients:()=>recipientsRequest(),getCheckoutRecipients};
  document.addEventListener('DOMContentLoaded',()=>{
    const role=new URLSearchParams(location.search).get('account');
    if(role&&Object.hasOwn(labels,role))show(role,true);
  });
})();

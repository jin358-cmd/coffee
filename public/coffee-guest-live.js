(() => {
  'use strict';
  const dateTime=new Intl.DateTimeFormat('zh-TW',{timeStyle:'short',timeZone:'Asia/Taipei'});
  const states={accepted:'已接受',connecting:'連接中',live:'直播中',pending:'待審核',short:'未滿 5 分鐘',
    stopped:'已中止',approved:'已上架',withdrawn:'已下架',declined:'未通過'};
  async function request(store,{invite,input,staff=false,replays=false,keepalive=false}={}){
    const query=new URLSearchParams({guest:store});
    if(invite)query.set('invite',invite);
    if(replays)query.set('replays','1');
    const response=await fetch('/api/coffee-live?'+query,{
      cache:'no-store',signal:AbortSignal.timeout(14000),keepalive,
      headers:{...(staff?{'X-Merchant-Store':store}:{}),...(input?{'Content-Type':'application/json'}:{})},
      ...(input?{method:'POST',body:JSON.stringify(input)}:{}),
    });
    const data=await response.json();
    if(!response.ok)throw Object.assign(Error(data.error||'直播邀請暫時無法使用。'),{status:response.status});
    return data;
  }

  function mountStaff(root,store,spotlight=()=>({})){
    if(root.querySelector('[data-guest-live-admin]'))return;
    const panel=document.createElement('section');
    panel.dataset.guestLiveAdmin='';
    panel.className='ma-panel';
    panel.innerHTML='<h3>會員直播邀請</h3><button type="button" class="btn primary" data-guest-invite>產生邀請 QR Code</button> '+
      '<button type="button" class="btn secondary" data-guest-refresh>重新整理審核</button><p role="status"></p>'+
      '<div data-guest-qr hidden><img alt="會員直播邀請 QR Code"><p></p><a target="_blank" rel="noopener noreferrer">開啟邀請</a></div>'+
      '<div data-guest-rooms></div>';
    root.querySelector('[data-live-phone]').after(panel);
    const status=panel.querySelector('[role=status]');
    const list=panel.querySelector('[data-guest-rooms]');
    let busy=false,snapshot='';
    function button(label,action){
      const item=document.createElement('button');
      item.type='button';
      item.className='btn secondary';
      item.textContent=label;
      item.onclick=action;
      return item;
    }
    async function act(input){
      if(busy)return;
      busy=true;
      const buttons=[...panel.querySelectorAll('button')];
      for(const button of buttons)button.disabled=true;
      try{
        const result=await request(store,{staff:true,input});
        if(input.action==='invite'){
          const qr=panel.querySelector('[data-guest-qr]');
          qr.querySelector('img').src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(result.qr);
          qr.querySelector('p').textContent='邀請有效至 '+dateTime.format(result.expires)+'，第一位接受的會員綁定此場。';
          qr.querySelector('a').href=result.url;
          qr.hidden=false;
        }
        status.textContent='已更新。';
        await load();
      }catch(error){status.textContent=error.message;}
      finally{busy=false;for(const button of buttons)button.disabled=false;}
    }
    function render({rooms,choices}){
      list.replaceChildren(...rooms.map(room=>{
        const card=document.createElement('article');
        const title=document.createElement('h4');
        const line=document.createElement('p');
        title.textContent=room.title||'會員直播';
        line.textContent=(states[room.state]||room.state)+' · 會員 '+room.member.slice(-6)+' · '+Math.floor(room.elapsed/1000)+' 秒';
        card.append(title,line);
        const update=(action,fields={})=>void act({action,invite:room.id,...fields});
        if(['connecting','live'].includes(room.state))card.append(button('立即停播',()=>update('stop')));
        if(room.state==='pending'){
          const form=document.createElement('form');
          form.innerHTML='<label>YouTube 回放網址<input name="replay" type="url" maxlength="300" required></label>'+
            '<button type="submit" class="btn primary">核准並上架</button>';
          form.onsubmit=event=>{event.preventDefault();update('approve',{replay:form.elements.replay.value});};
          card.append(form,button('退回',()=>update('decline')));
        }
        if(room.state==='approved'){
          card.append(button('下架回放',()=>update('unpublish')));
          if(room.rewarded){
            const paid=document.createElement('p');
            paid.textContent='已發放不可轉讓的獎勵券。';
            card.append(paid);
          }else{
            const form=document.createElement('form');
            form.className='meal-form';
            form.innerHTML='<label>獎勵類型<select name="kind"><option value="amount">折價券</option><option value="dish">餐點券</option></select></label>'+
              '<label data-amount>金額 NT$<input name="amount" type="number" min="1" max="10000" value="30"></label>'+
              '<label data-dish hidden>餐點<select name="dish"></select></label>'+
              '<label>使用期限<input name="expiresOn" type="date" required></label><button type="submit" class="btn primary">發送獎勵券</button>';
            for(const [index,dish] of choices.entries()){
              form.elements.dish.add(new Option(dish.label+' · '+dish.option,String(index)));
            }
            form.elements.kind.onchange=()=>{
              const dish=form.elements.kind.value==='dish';
              form.querySelector('[data-dish]').hidden=!dish;
              form.querySelector('[data-amount]').hidden=dish;
            };
            form.onsubmit=event=>{
              event.preventDefault();
              const fields=form.elements,dish=choices[fields.dish.value];
              update('reward',{kind:fields.kind.value,amount:fields.amount.value,expiresOn:fields.expiresOn.value,
                dishId:dish?.id,option:dish?.option});
            };
            card.append(form);
          }
        }
        return card;
      }));
    }
    async function load(){
      const result=await request(store,{staff:true});
      if(!root.isConnected)return;
      const signature=JSON.stringify(result.rooms.map(room=>[room.id,room.state,room.rewarded,room.title]));
      if(snapshot!==signature){snapshot=signature;render(result);}
    }
    panel.querySelector('[data-guest-invite]').onclick=()=>void act({action:'invite',...spotlight()});
    panel.querySelector('[data-guest-refresh]').onclick=()=>void load().catch(error=>{status.textContent=error.message;});
    void load().catch(error=>{status.textContent=error.message;});
    const timer=setInterval(()=>{
      if(!root.isConnected){clearInterval(timer);return;}
      if(!busy)void load().catch(()=>{});
    },6000);
  }

  function makeDialog(title){
    const root=document.createElement('dialog');
    root.className='coffee-guest-dialog';
    const heading=document.createElement('h2');
    heading.textContent=title;
    const close=document.createElement('button');
    close.type='button';
    close.className='btn secondary';
    close.textContent='關閉';
    close.onclick=()=>root.close();
    root.append(heading,close);
    document.body.append(root);
    root.addEventListener('close',()=>root.remove(),{once:true});
    root.showModal();
    return root;
  }

  async function openInvite(store,invite){
    const root=makeDialog('店家直播邀請');
    const panel=document.createElement('section');
    root.append(panel);
    const status=document.createElement('p');
    status.setAttribute('role','status');
    panel.append(status);
    const call=(input,keepalive=false)=>request(store,{invite,input,keepalive});
    async function load(){
      let state;
      try{state=await call();}
      catch(error){status.textContent=error.message;return;}
      if(!root.isConnected)return;
      root.querySelector('h2').textContent=state.store+' · 直播邀請';
      if(!state.signedIn){
        status.textContent='請先登入會員。';
        const login=document.createElement('button');
        login.type='button';
        login.className='btn primary';
        login.textContent='會員登入';
        login.onclick=()=>{
          root.close();
          const sheet=document.querySelector('#dialog');
          sheet?.addEventListener('close',()=>void openInvite(store,invite),{once:true});
          window.CoffeeAccounts.show('member');
        };
        panel.append(login);
        return;
      }
      if(state.room.state==='invited'){
        panel.insertAdjacentHTML('afterbegin','<label><input type="checkbox" data-guest-consent> 我同意店家審核並在店家頁展示本場回放。拍攝時避開其他客人的臉和私人對話。</label> '+
          '<button type="button" class="btn primary" data-guest-accept>接受邀請</button>');
        const accept=panel.querySelector('[data-guest-accept]');
        accept.onclick=async()=>{
          if(!panel.querySelector('[data-guest-consent]').checked){status.textContent='請先勾選同意。';return;}
          accept.disabled=true;
          try{await call({action:'accept',consent:true});panel.replaceChildren(status);await load();}
          catch(error){status.textContent=error.message;accept.disabled=false;}
        };
        return;
      }
      if(state.room.state!=='accepted'){
        status.textContent=states[state.room.state]||'這張邀請已使用。';
        return;
      }
      panel.insertAdjacentHTML('afterbegin','<label>直播標題<input maxlength="80" data-guest-title></label>'+
        '<section data-live-phone hidden><p role="status" data-phone-status></p>'+
        '<video class="coffee-phone-preview" muted playsinline autoplay hidden aria-label="手機相機預覽"></video>'+
        '<button class="btn secondary" type="button" data-phone-preview>開啟相機預覽</button> '+
        '<button class="btn primary" type="button" data-phone-start>開始直播</button> '+
        '<button class="btn secondary" type="button" data-phone-stop hidden>結束直播</button></section>');
      const mount=window.CoffeePhoneLive.mount(root,store,()=>({title:panel.querySelector('[data-guest-title]').value}),
        async(input,keepalive)=>{
          const result=await call(input,keepalive);
          if(!input)return {...result,handoff:false};
          if(input.action==='stop'){
            status.textContent=result.state==='pending'?'已送交店家審核。':result.state==='short'?'本場未滿 5 分鐘，未送審。':'直播已中止。';
            root.querySelector('[data-live-phone]').hidden=true;
          }
          return result;
        },()=>void window.CoffeeLive?.refresh(),{guest:true});
      void mount();
    }
    await load();
  }

  async function replaysLink(store){
    const {replays}=await request(store,{replays:true});
    if(!replays.length)return null;
    const link=document.createElement('a');
    link.className='btn secondary';
    link.textContent='過往直播';
    const url=new URL('/?view=menu',location.origin);
    url.searchParams.set('live-replays',store);
    link.href=url.href;
    return link;
  }

  async function openReplays(store){
    const root=makeDialog('過往直播');
    try{
      const {replays}=await request(store,{replays:true});
      for(const replay of replays){
        const paragraph=document.createElement('p');
        const link=document.createElement('a');
        link.href='https://www.youtube.com/watch?v='+encodeURIComponent(replay.videoId);
        link.target='_blank';
        link.rel='noopener noreferrer';
        link.textContent=replay.title;
        paragraph.append(link);
        root.append(paragraph);
      }
    }catch(error){root.append(error.message);}
  }
  window.CoffeeGuestLive=Object.freeze({mountStaff,replaysLink});
  window.addEventListener('DOMContentLoaded',()=>{
    const query=new URLSearchParams(location.search);
    if(query.has('live-invite')&&query.has('live-store'))void openInvite(query.get('live-store'),query.get('live-invite'));
    else if(query.has('live-replays'))void openReplays(query.get('live-replays'));
  });
})();

(() => {
  'use strict';
  const api='/api/coffee-rewards';
  const demoMode=new URLSearchParams(location.search).get('rewards-demo');
  const repeatDemo=demoMode==='repeat';
  const demo=demoMode==='1'||repeatDemo;
  const formatTime=value=>new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',hour:'2-digit',minute:'2-digit'}).format(value);
  const formatDate=value=>new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}).format(value);
  const formatRedemption=value=>new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',dateStyle:'medium',timeStyle:'short'}).format(value);
  const scopeLabel=program=>program.stores.length>1?'同品牌分店共用':'單店集點卡';
  const stampPaths={
    coffee:'<path d="M4 8h12v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V8Zm12 1h2a2.5 2.5 0 0 1 0 5h-2M3 21h16M8 5V3m4 2V3"/>',
    star:'<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3l-5.6 2.9 1.1-6.2-4.5-4.4 6.2-.9Z"/>',
    heart:'<path d="m12 20-7.4-7.4a5 5 0 0 1 7.1-7.1l.3.3.3-.3a5 5 0 0 1 7.1 7.1Z"/>',
    leaf:'<path d="M20 4c-7 0-14 2-14 9a5 5 0 0 0 5 5c7 0 9-7 9-14ZM4 20l10-10"/>',
    flower:'<path d="M12 8c-1.5-6-7.8-2.9-4.4 2.4-6-1-6 6.6 0 5.5-3.4 5.3 2.9 8.4 4.4 2.4 1.5 6 7.8 2.9 4.4-2.4 6 1.1 6-6.5 0-5.5C19.8 5.1 13.5 2 12 8Z"/><circle cx="12" cy="13" r="2.3"/>',
    cake:'<path d="M4 11h16v9H4zM4 15h16M7 11V7m5 4V6m5 5V7M6 6c0-1 1-2 1-2s1 1 1 2M11 5c0-1 1-2 1-2s1 1 1 2M16 6c0-1 1-2 1-2s1 1 1 2"/>',
    gift:'<path d="M3 10h18v11H3zM2 7h20v4H2zM12 7v14M12 7C8 7 5 6 6 4c1-2 4-1 6 3Zm0 0c4 0 7-1 6-3-1-2-4-1-6 3Z"/>',
    sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M19 5l-2 2M7 17l-2 2"/>',
    diamond:'<path d="m7 3-5 7 10 11 10-11-5-7H7ZM2 10h20M7 3l3 7 2 11 2-11 3-7"/>',
    cherry:'<circle cx="7" cy="16" r="4"/><circle cx="17" cy="16" r="4"/><path d="M7 12c0-5 2-8 5-9 3 1 5 4 5 9M12 3c2-2 4-2 6-1"/>',
  };
  const stampIcon=stamp=>'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" '+
    'stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+
    stampPaths[window.CoffeeCoverLayout.rewardStamp(stamp)]+'</svg>';

  async function request(input,store,official=false){
    const headers={};
    if(store)headers['X-Merchant-Store']=store;
    if(input)headers['Content-Type']='application/json';
    const response=await fetch(api+(demo&&!store&&!official?'?demo='+demoMode:''),{cache:'no-store',headers,
      ...(input?{method:'POST',body:JSON.stringify(input)}:{})});
    const data=await response.json();
    if(!response.ok)throw Object.assign(new Error(data.error||'無法使用集點服務，請稍後再試。'),{status:response.status});
    return data;
  }

  let identityLoading;
  let signedInPhone='';
  let signedInMember=false;
  function loadIdentity(){
    if(identityLoading)return identityLoading;
    identityLoading=(async()=>{
      let profile=await request({action:'get-member-identity'},null,true);
      const account=await window.CoffeeAccounts?.getMember?.().catch(()=>null);
      signedInMember=!!account;
      signedInPhone=String(account?.phone||'').replace(/[^0-9]/g,'');
      const saved=window.memberInvoiceCarrier?.()||'';
      if(!profile.exists&&saved){
        try{profile=await request({action:'save-member-identity',carrier:saved},null,true);}
        catch(error){if(error.status!==409)throw error;}
      }
      window.syncMemberInvoiceCarrier?.(profile.carrier);
      return profile;
    })().finally(()=>{identityLoading=undefined;});
    return identityLoading;
  }
  async function saveIdentity(fields){
    await loadIdentity();
    const profile=await request({action:'save-member-identity',...fields},null,true);
    window.syncMemberInvoiceCarrier?.(profile.carrier);
    return profile;
  }
  const expiryLabel=card=>card.validThrough
    ?(card.expired?'已到期 · ':'使用期限至 ')+card.validThrough.replaceAll('-','/')
    :'無使用期限';
  const minimumLabel=program=>program.minimumSpend
    ?'來店消費滿'+program.minimumSpend.toLocaleString('zh-TW')+'元即贈送點數'+program.earn+'點。'
    :'每筆符合條件的消費可獲得 '+program.earn+' 點。';
  const branchNames=program=>program.stores.map(store=>esc(store.name)).join('、');

  function cardAppearance(program,preview){
    if(program.id!=='jiaen-coffee'){
      const colors=preview?.rewardCardAppearance??program.rewardCardAppearance;
      return colors?{background:colors.background||'#604739',textColor:colors.textColor||'#ffffff',cover:'',logo:''}:null;
    }
    return window.CoffeeCoverLayout.rewardCardAppearance({
      ...window.builder?.getCoverLayout()?.rewardCardAppearance,
      ...program.rewardCardAppearance,
      ...preview?.rewardCardAppearance,
    });
  }

  function cardLogo(program,appearance){
    return appearance?.logo
      ?'<img class="coffee-reward-logo" src="'+esc(appearance.logo)+'" alt="">'
      :'<span class="coffee-reward-logo" aria-hidden="true">'+esc(Array.from(program.name)[0])+'</span>';
  }

  function inkColor(color){
    const luminance=color.slice(1).match(/../g).reduce((total,hex,index)=>{
      const value=parseInt(hex,16)/255;
      const linear=value<=.04045?value/12.92:((value+.055)/1.055)**2.4;
      return total+linear*[.2126,.7152,.0722][index];
    },0);
    return luminance>.179?'#000':'#fff';
  }

  function cardSegments(program){
    const costs=(program.rewards||[]).map(reward=>reward.cost).filter(cost=>Number.isSafeInteger(cost)&&cost>0);
    const target=Number.isSafeInteger(program.cardPoints)&&program.cardPoints>=5?program.cardPoints:
      Math.max(5,costs.length?Math.min(...costs):Number.isSafeInteger(program.cost)&&program.cost>0?program.cost:10);
    const threshold=Number.isFinite(target)?target:10;
    const total=Math.max(0,Math.trunc(Number(program.points)||0));
    const count=Math.max(1,Math.ceil(total/threshold));
    return Array.from({length:count},(_,index)=>({index:index+1,threshold,
      points:Math.min(threshold,Math.max(0,total-index*threshold))}));
  }

  function progress(program,preview,segment){
    const layout=program.id==='jiaen-coffee'?window.builder?.getCoverLayout():undefined;
    const stamp=window.CoffeeCoverLayout.rewardStamp(preview?.rewardStamp??program.rewardStamp??layout?.rewardStamp);
    const rawStyle=preview?.rewardStampStyle??program.rewardStampStyle??layout?.rewardStampStyle;
    const {size,gap,rowGap,earnedColor,unearnedColor}=window.CoffeeCoverLayout.rewardStampStyle(rawStyle);
    const nextCost=Math.min(...(program.rewards??[]).map(reward=>reward.cost).filter(cost=>cost>program.points));
    const hasNext=Number.isFinite(nextCost);
    const icon=stampIcon(stamp);
    const visibleStamps=segment?segment.threshold:10;
    const filled=segment?Math.ceil(segment.points/segment.threshold*visibleStamps):program.points;
    const marks=Array.from({length:visibleStamps},(_,index)=>
      '<span class="coffee-reward-stamp"'+(index<filled?' data-earned':'')+'>'+icon+'</span>').join('');
    const style='--stamp-size:'+size+'px;--stamp-gap:'+gap+'px;--stamp-row-gap:'+rowGap+'px;--stamp-earned:'+earnedColor+
      ';--stamp-unearned:'+unearnedColor+';--stamp-ink:'+inkColor(earnedColor)+
      ';--stamp-columns:'+Math.min(rawStyle?.columns??(visibleStamps<=5?visibleStamps:Math.ceil(visibleStamps/2)),visibleStamps);
    return '<span class="coffee-reward-progress"><span class="coffee-reward-points">'+(segment?'第 '+segment.index+' 張 · 已集 <strong>'+segment.points+'</strong> / '+segment.threshold+' 點':'目前已集 <strong>'+program.points+'</strong> 點')+'</span>'+
      (segment?'<small>'+(segment.points===segment.threshold?'已集滿這張卡 · 可繼續集下一張':'再集 '+(segment.threshold-segment.points)+' 點可集滿這張卡')+'</small>':hasNext?'<small>下一個獎勵門檻 '+nextCost+' 點</small>':'')+
      '<span class="coffee-reward-stamps" data-reward-stamp="'+stamp+
      '" style="'+style+'" aria-hidden="true">'+marks+'</span></span>';
  }

  function cardFace(program,preview,segment){
    return '<span class="coffee-reward-identity">'+cardLogo(program,cardAppearance(program,preview))+'<span><strong>'+esc(program.name)+'</strong>'+
      '<small>'+esc(expiryLabel(program))+'</small></span>'+
      (preview===undefined?'<span class="coffee-reward-chevron" aria-hidden="true">›</span>':'')+'</span>'+
      '<span class="coffee-reward-preview">'+esc(program.reward)+'</span>'+progress(program,preview,segment);
  }

  function previewCard(stamp,style,appearance,program){
    const example={id:'jiaen-coffee',name:'嘉恩咖啡集點卡',reward:'紅茶',points:6,cost:5,rewards:[{cost:5},{cost:10}],...program};
    const threshold=Math.max(5,Math.min(30,Number(example.cardPoints)||10));
    return detailCard(example,{rewardStamp:stamp,rewardStampStyle:style,rewardCardAppearance:appearance},{index:1,threshold,points:Math.min(6,threshold)});
  }

  function detailCard(program,preview,segment){
    const appearance=cardAppearance(program,preview);
    const colors=appearance?' style="--reward-card-bg:'+appearance.background+
      ';--reward-card-ink:'+appearance.textColor+';background:'+appearance.background+';color:'+appearance.textColor+'"':'';
    return '<div class="coffee-reward-hero" data-reward-design="'+esc(program.id)+'"'+(segment?' data-card-index="'+segment.index+'"':'')+'>'+
      '<div class="coffee-reward-cover" aria-hidden="true">'+(appearance?.cover?'<img src="'+esc(appearance.cover)+'" alt="">':'')+
      '</div><div class="coffee-reward-hero-body"'+colors+'>'+
      '<div class="coffee-reward-hero-brand">'+cardLogo(program,appearance)+'</div>'+
      '<h2 tabindex="-1">'+esc(program.name)+'</h2><p>'+esc(expiryLabel(program))+'</p>'+
      progress(program,preview,segment)+'</div></div>';
  }

  function renderList(root,cards,focusId){
    const sorted=[...cards].sort((a,b)=>(b.lastEarned??0)-(a.lastEarned??0));
    const entries=sorted.map(program=>({program,segment:cardSegments(program)[0],count:cardSegments(program).length}));
    const totalCards=sorted.reduce((sum,program)=>sum+cardSegments(program).length,0);
    root.innerHTML=(repeatDemo?'<p class="small">測試集點卡 · 可測試集點與兌換，不計入正式會員點數</p>':
      demo?'<p class="small">測試會員 · 初始贈送 6 點</p>':'')+
      (entries.length?'<p class="coffee-reward-count">'+totalCards+' 張集點卡 · '+sorted.length+' 個集點計畫</p>':'<p>目前還沒有可用的集點卡。</p>')+
      '<div class="coffee-reward-list">'+entries.map(({program,segment,count})=>
        '<button type="button" class="coffee-reward-card '+(count>1?'coffee-reward-card-stack':'')+'" data-reward-open="'+esc(program.id)+'" data-reward-card-index="'+segment.index+'" data-reward-design="'+esc(program.id)+'"'+
        (program.rewardCardAppearance?' style="background:'+esc(cardAppearance(program)?.background)+';color:'+esc(cardAppearance(program)?.textColor)+'"':'')+'>'+
        cardFace(program,undefined,segment)+(count>1?'<span class="coffee-reward-stack-count">共 '+count+' 張 ›</span>':'')+'</button>'
      ).join('')+'</div>';
    if(focusId)root.querySelector('[data-reward-open="'+CSS.escape(focusId)+'"]')?.focus();
  }

  function rewardOffer(program,reward){
    const remaining=Math.max(0,reward.cost-program.points);
    const state=program.expired?'已超過使用期限':remaining?'還差 '+remaining+' 點':'可兌換';
    return '<article class="coffee-reward-offer">'+
      '<div><h4>'+esc(reward.name)+'</h4><p>'+reward.cost+' 點 · '+state+'</p></div>'+
      '<button type="button" class="btn primary" data-rewards-redeem="'+esc(reward.id)+'" aria-label="兌換獎勵：'+esc(reward.name)+'"'+
      (remaining||program.expired?' disabled':'')+'>兌換獎勵</button>'+
      (reward.terms?'<p class="small coffee-reward-terms">'+esc(reward.terms)+'</p>':'')+'</article>';
  }

  function renderDetail(root,program,{showRedeemed=false,cardIndex=1}={}){
    const branches={online:'線上兌換','phone-change':'更換／解除綁定作廢',...Object.fromEntries(program.stores.map(store=>[store.id,store.name]))};
    const history=program.history.map(event=>'<li><span>'+esc(branches[event.store]||event.store)+' · '+esc(formatDate(event.created))+'</span>'+
      '<strong>'+(event.store==='phone-change'&&event.delta<0?'作廢 '+Math.abs(event.delta):((event.delta>0?'+':'')+event.delta))+' 點</strong></li>').join('');
    const redeemed=program.redeemed.map(item=>'<li class="coffee-reward-record"><div><strong>'+esc(item.reward)+'</strong><p>'+
      (item.redeemedAt?'兌換時間 '+esc(formatRedemption(item.redeemedAt)):'早期紀錄無兌換時間')+'</p>'+
      (item.code?'<p>待店家確認領取'+(repeatDemo?' · 測試兌換碼 <strong>'+esc(item.code.toUpperCase())+'</strong>':'')+'</p>':
        '<p>已核銷'+(item.store?' · '+esc(branches[item.store]||item.store):'')+'</p>')+
      '</div><strong>'+item.cost+' 點</strong></li>').join('');
    const confirmed=new Set(program.redeemed.filter(item=>item.code||program.points<program.rewards.find(r=>r.id===item.rewardId)?.cost).map(item=>item.rewardId));
    const available=program.rewards.filter(reward=>!confirmed.has(reward.id));
    const segments=cardSegments(program);
    const current=Math.max(1,Math.min(segments.length,cardIndex));
    root.innerHTML='<div class="coffee-reward-detail" data-program="'+esc(program.id)+'"><p class="coffee-reward-count">可用總點數 '+program.points+' 點</p>'+
      '<div class="coffee-reward-card-pages">'+detailCard(program,undefined,segments[current-1])+'</div>'+
      (segments.length>1?'<nav class="coffee-reward-page-nav" aria-label="切換集點卡">'+segments.map(segment=>'<button type="button" data-reward-switch="'+segment.index+'" aria-current="'+(segment.index===current?'true':'false')+'">第 '+segment.index+' 張</button>').join('')+'</nav>':'')+
      (repeatDemo?'':'<section class="coffee-reward-section coffee-card-member-code" data-card-member-code><h3>會員收點碼</h3>'+
        '<p role="status">正在讀取會員收點碼…</p><img alt="會員統一收點 QR Code" hidden><p class="coffee-member-code-id" data-card-phone></p></section>')+
      '<section class="coffee-reward-section coffee-reward-activity" aria-label="這張集點卡的紀錄">'+
      '<details><summary>點數紀錄 <span>'+program.history.length+' 筆</span></summary>'+(history?'<ul>'+history+'</ul>':'<p>目前沒有點數紀錄。</p>')+'</details>'+
      '<details data-redeemed'+(showRedeemed?' open':'')+'><summary>已兌換的獎勵 <span>'+program.redeemed.length+' 筆</span></summary>'+
      (redeemed?'<ul>'+redeemed+'</ul>':'<p>目前沒有已兌換的獎勵。</p>')+'</details></section>'+
      '<section class="coffee-reward-section"><h3>集點獎勵</h3><div class="coffee-reward-offers">'+
      (available.length?available.map(reward=>rewardOffer(program,reward)).join(''):'<p>目前沒有新的可兌換獎勵。</p>')+'</div></section>'+
      '<section class="coffee-reward-section"><h3>集點與使用辦法</h3><p>'+esc(minimumLabel(program))+'</p>'+
      (program.earnTerms?'<p>'+esc(program.earnTerms)+'</p>':'')+
      '<p>確認兌換後會扣點，使用時間記錄在「已兌換的獎勵」。</p>'+ 
      (repeatDemo?'<p>這是測試集點卡，兌換不影響正式會員點數。</p>':'')+
      '<p>'+scopeLabel(program)+' · 適用門店 '+branchNames(program)+'</p></section></div>';
    root.querySelector(showRedeemed?'[data-redeemed] summary':'[data-card-index="'+cardIndex+'"] h2')?.focus();
    const codePanel=root.querySelector('[data-card-member-code]');
    if(codePanel)void (async()=>{
      const status=codePanel.querySelector(':scope > [role=status]');
      const image=codePanel.querySelector('img');
      async function showCode(){
        const result=await request({action:'member-static-qr'});
        if(!codePanel.isConnected)return;
        image.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(result.qr);
        image.hidden=false;
        codePanel.querySelector('[data-card-phone]').textContent=(await loadIdentity()).phone||'';
        status.textContent='請出示給店員掃描；此碼適用已加入的店家集點卡。';
      }
      try{
        const profile=await loadIdentity();
        if(!codePanel.isConnected)return;
        if(profile.phone)await showCode();
        else status.textContent='請先到「集點碼」輸入會員手機號碼。';
      }catch(error){if(codePanel.isConnected)status.textContent=error.message;}
    })();
  }

  function confirmOffer(root,program,reward){
    const dialog=document.createElement('dialog');
    dialog.className='coffee-reward-confirm';
    dialog.setAttribute('aria-label','確認兌換獎勵');
    dialog.innerHTML='<h3>確認兌換 '+esc(reward.name)+'？</h3><p>確認後扣除 '+reward.cost+' 點。</p>'+
      '<p role="status"></p><div><button type="button" class="btn secondary" data-cancel>取消</button>'+
      '<button type="button" class="btn primary" data-confirm>確認兌換</button></div>';
    root.append(dialog);
    const cancel=dialog.querySelector('[data-cancel]');
    const confirm=dialog.querySelector('[data-confirm]');
    const status=dialog.querySelector('[role=status]');
    let code;
    dialog.addEventListener('close',()=>dialog.remove(),{once:true});
    dialog.addEventListener('cancel',event=>{if(confirm.disabled)event.preventDefault();});
    cancel.onclick=()=>dialog.close();
    confirm.onclick=async()=>{
      cancel.disabled=confirm.disabled=true;
      try{
        if(!code){
          const prepared=await request({action:'request-reward',program:program.id,rewardId:reward.id});
          if(prepared.cost!==reward.cost||prepared.reward!==reward.name)throw Error('獎勵內容已更新，請重新開啟集點卡。');
          code=prepared.code;
        }
        const result=await request({action:'confirm-reward',program:program.id,code});
        Object.assign(program,result);
        dialog.close();
        renderDetail(root,program,{showRedeemed:true});
      }catch(error){
        if(error.status===404||error.status===410)code=undefined;
        status.textContent=error.message;
        cancel.disabled=confirm.disabled=false;
      }
    };
    dialog.showModal();
    cancel.focus();
  }

  function memberRewardsPanel(current,content,focus){
    openSheet('<section data-member-rewards-hub><div class="coffee-reward-heading">'+
      '<h2>我的集點卡</h2></div>'+
      '<nav class="coffee-reward-tabs" aria-label="會員集點">'+
      Object.entries({cards:'集點卡',code:'集點碼',carrier:'手機載具'}).map(([id,label])=>
        '<button type="button" class="btn '+(id===current?'primary':'secondary')+'" data-rewards-view="'+id+
        '" aria-pressed="'+(id===current)+'">'+label+'</button>').join('')+'</nav>'+content+'</section>');
    const hub=document.querySelector('[data-member-rewards-hub]');
    for(const button of hub.querySelectorAll('[data-rewards-view]')){
      button.onclick=()=>{
        const next=button.dataset.rewardsView;
        if(next!==current){
          if(next==='cards')showMember(true);
          else showMemberCode(true,next==='carrier'?'carrier':'qr');
        }
      };
    }
    if(focus)hub.querySelector('[aria-pressed="true"]').focus();
    return hub;
  }

  async function showMember(focus=false){
    const hub=memberRewardsPanel('cards','<section data-rewards-member><p role="status">正在載入集點卡…</p></section>',focus);
    const root=hub.querySelector('[data-rewards-member]');
    try{
      const {cards}=await request();
      if(!root.isConnected)return;
      renderList(root,cards);
      hub.querySelector('[data-rewards-view="cards"]').onclick=()=>{
        if(root.querySelector('[data-program]'))renderList(root,cards);
      };
      root.addEventListener('click',async event=>{
        const selected=event.target.closest('[data-reward-open]')?.dataset.rewardOpen;
        if(selected){
          renderDetail(root,cards.find(card=>card.id===selected),{cardIndex:Number(event.target.closest('[data-reward-card-index]')?.dataset.rewardCardIndex)||1});
          return;
        }
        const switchCard=event.target.closest('[data-reward-switch]');
        if(switchCard){const program=cards.find(card=>card.id===root.querySelector('[data-program]')?.dataset.program); if(program)renderDetail(root,program,{cardIndex:Number(switchCard.dataset.rewardSwitch)}); return;}
        const button=event.target.closest('[data-rewards-redeem]');
        if(!button)return;
        const program=cards.find(card=>card.id===button.closest('[data-program]').dataset.program);
        confirmOffer(root,program,program.rewards.find(reward=>reward.id===button.dataset.rewardsRedeem));
      });
    }catch(error){if(root.isConnected)root.querySelector('p').textContent=error.message;}
  }

  async function showMemberCode(focus=false,section='qr'){
    const hub=memberRewardsPanel(section==='carrier'?'carrier':'code','<section class="coffee-member-qr" data-member-qr>'+
      '<p role="status"></p><div class="coffee-member-carrier"></div></section>',focus);
    const root=hub.querySelector('[data-member-qr]');
    const status=root.querySelector('[role=status]');
    const isOpen=()=>root.isConnected&&root.closest('dialog')?.open;
    const editIcon='<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m16 4 4 4-11 11-5 1 1-5L16 4Z"/><path d="m14 6 4 4"/></svg>';
    let profile={phone:'',carrier:''};
    const panel=root.querySelector('.coffee-member-carrier');
      panel.innerHTML='<p data-carrier-preview>尚未設定手機載具號碼。</p><svg data-carrier-barcode role="img" aria-label="發票手機載具條碼" hidden></svg>'+
        '<p class="coffee-member-code-id" data-carrier-identity hidden><span data-carrier-value></span><button type="button" class="coffee-code-edit" data-carrier-edit aria-label="編輯手機載具號碼" title="編輯手機載具號碼">'+editIcon+'</button></p>'+
        '<form class="ord-form"><label>發票手機載具號碼<input name="carrier" maxlength="8" placeholder="/ABC1234" autocapitalize="characters" value="'+esc(profile.carrier)+'"></label>'+
        '<p class="small">手機載具僅用於出示發票條碼。</p><label>匯入載具條碼圖片<input type="file" accept="image/*" data-carrier-import></label>'+
        '<button type="submit" class="btn primary">儲存手機載具</button><p role="status"></p></form>';
      panel.hidden=section!=='carrier';
      const carrierForm=panel.querySelector('form');
      const carrierStatus=carrierForm.querySelector('[role=status]');
      function paintCarrier(){
        const barcode=panel.querySelector('[data-carrier-barcode]');
        const identity=panel.querySelector('[data-carrier-identity]');
        barcode.setAttribute('hidden','');
        identity.hidden=!profile.carrier;
        panel.querySelector('[data-carrier-preview]').hidden=!!profile.carrier;
        carrierForm.hidden=!!profile.carrier;
        if(!profile.carrier)return;
        panel.querySelector('[data-carrier-value]').textContent=profile.carrier;
        try{
          window.JsBarcode(barcode,profile.carrier,{format:'CODE39',width:2,height:54,margin:10,displayValue:false});
          barcode.removeAttribute('hidden');
          carrierStatus.textContent='';
        }catch(error){
          carrierStatus.textContent='手機載具條碼暫時無法顯示，請重新開啟此頁。';
          carrierForm.hidden=false;
        }
      }
      panel.querySelector('[data-carrier-edit]').onclick=()=>{
        carrierForm.hidden=false;
        carrierForm.elements.carrier.value=profile.carrier;
        carrierForm.elements.carrier.focus();
      };
      panel.querySelector('[data-carrier-import]').onchange=async event=>{
        const file=event.target.files?.[0];
        if(!file)return;
        try{
          if(!('BarcodeDetector' in window))throw Error('此瀏覽器不支援圖片辨識，請直接輸入載具號碼。');
          const bitmap=await createImageBitmap(file);
          let codes;
          try{codes=await new BarcodeDetector({formats:['code_39']}).detect(bitmap);}
          finally{bitmap.close();}
          const code=codes.find(item=>/^\/[0-9A-Z.+-]{7}$/.test(item.rawValue))?.rawValue;
          if(!code)throw Error('圖片中找不到有效的手機載具條碼，請換一張清晰圖片。');
          profile=await saveIdentity({carrier:code});
          if(isOpen())paintCarrier();
        }catch(error){carrierStatus.textContent=error.message;}
      };
      carrierForm.onsubmit=async event=>{
        event.preventDefault();
        const form=event.currentTarget;
        const button=form.querySelector('button');
        button.disabled=true;
        try{
          profile=await saveIdentity({carrier:form.elements.carrier.value.trim()});
          if(isOpen())paintCarrier();
        }catch(error){carrierStatus.textContent=error.message;}
        finally{button.disabled=false;}
      };
      status.insertAdjacentHTML('afterend','<section class="coffee-reward-test-code" data-fixed-member-qr><h3>會員固定收點碼</h3>'+
        '<p class="small" data-account-code-help hidden>登入同一會員帳號即可在新裝置使用這張集點碼。聯絡電話請至會員資料修改。</p>'+
        '<p data-fixed-qr-status role="status"></p><img alt="會員統一收點 QR Code" hidden>'+
        '<p class="coffee-member-code-id" data-phone-identity hidden><span data-phone-value></span><button type="button" class="coffee-code-edit" data-phone-edit aria-label="編輯會員手機號碼" title="編輯會員手機號碼">'+editIcon+'</button></p>'+
        '<button type="button" class="btn secondary" data-phone-release hidden>解除綁定並作廢點數</button>'+
        '<form class="ord-form" data-member-phone-form><label>會員手機號碼<input name="phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="09xxxxxxxx" value="'+esc(profile.phone)+'"></label>'+
        '<button type="submit" class="btn primary" data-phone-submit>儲存會員手機號碼</button><p data-phone-warning hidden>更換號碼後，這個會員帳號所有集點卡點數會作廢，新號碼從 0 點開始。此操作無法復原。</p><p role="status"></p></form></section>');
      const fixed=root.querySelector('[data-fixed-member-qr]');
      fixed.hidden=section==='carrier';
      status.hidden=true;
      const phoneForm=fixed.querySelector('[data-member-phone-form]');
      const unbind=fixed.querySelector('[data-phone-release]');
      const phoneSubmit=phoneForm.querySelector('[data-phone-submit]');
      const phoneWarning=phoneForm.querySelector('[data-phone-warning]');
      let confirmedPhone='';
      function resetPhoneConfirmation(){
        confirmedPhone='';
        phoneWarning.hidden=true;
        phoneSubmit.textContent='儲存會員手機號碼';
      }
      phoneForm.elements.phone.addEventListener('input',resetPhoneConfirmation);
      function paintPhone(){
        resetPhoneConfirmation();
        const identity=fixed.querySelector('[data-phone-identity]');
        identity.hidden=signedInMember||!profile.phone;
        phoneForm.hidden=signedInMember||!!profile.phone;
        unbind.hidden=signedInMember||!profile.phone;
        fixed.querySelector('[data-account-code-help]').hidden=!signedInMember;
        unbind.textContent='解除綁定並作廢點數';
        fixed.querySelector('[data-phone-value]').textContent=profile.phone;
      }
      fixed.querySelector('[data-phone-edit]').onclick=()=>{
        resetPhoneConfirmation();
        phoneForm.hidden=false;
        phoneForm.elements.phone.value=signedInPhone&&signedInPhone!==profile.phone?signedInPhone:profile.phone;
        phoneForm.elements.phone.focus();
      };
      unbind.onclick=()=>{
        if(fixed.querySelector('[data-phone-release-confirm]'))return;
        const dialog=document.createElement('dialog');
        dialog.className='coffee-reward-confirm';
        dialog.dataset.phoneReleaseConfirm='';
        dialog.setAttribute('aria-label','確認解除手機綁定');
        dialog.innerHTML='<h3>解除手機綁定？</h3><p>解除後，所有集點卡的原有點數都會作廢，無法復原。之後可用新號碼重新綁定，每張卡都從 0 點開始。</p>'+
          '<p role="status"></p><div><button type="button" class="btn secondary" data-cancel>取消</button>'+
          '<button type="button" class="btn primary" data-confirm>確認解除並作廢點數</button></div>';
        fixed.append(dialog);
        const cancel=dialog.querySelector('[data-cancel]');
        const confirm=dialog.querySelector('[data-confirm]');
        const errorStatus=dialog.querySelector('[role=status]');
        dialog.addEventListener('close',()=>dialog.remove(),{once:true});
        dialog.addEventListener('cancel',event=>{if(confirm.disabled)event.preventDefault();});
        cancel.onclick=()=>dialog.close();
        confirm.onclick=async()=>{
          cancel.disabled=confirm.disabled=true;
          try{
            profile=await request({action:'release-member-phone',confirmForfeit:true},null,true);
            dialog.close();
            if(isOpen()){
              phoneForm.elements.phone.value='';
              paintPhone();showFixed();
              phoneForm.querySelector('[role=status]').textContent='已解除手機號碼綁定，所有集點卡的原點數已作廢。請重新綁定會員手機號碼。';
            }
          }catch(error){errorStatus.textContent=error.message;cancel.disabled=confirm.disabled=false;}
        };
        dialog.showModal();
        cancel.focus();
      };
      phoneForm.onsubmit=async event=>{
        event.preventDefault();
        const form=event.currentTarget;
        const button=form.querySelector('button');
        const phone=form.elements.phone.value.trim();
        const changing=!!phone&&!!(profile.phone||profile.phonePreviouslyBound)&&phone!==profile.phone;
        if(changing&&confirmedPhone!==phone){
          confirmedPhone=phone;
          phoneWarning.hidden=false;
          phoneSubmit.textContent='確認更換並作廢點數';
          form.querySelector('[role=status]').textContent='請確認更換號碼與點數作廢。';
          return;
        }
        button.disabled=true;
        try{
          profile=changing?await request({action:'change-member-phone',phone,confirmForfeit:true},null,true):await saveIdentity({phone});
          if(isOpen()){paintPhone();showFixed();}
        }catch(error){form.querySelector('[role=status]').textContent=error.message;}
        finally{button.disabled=false;}
      };
      const image=fixed.querySelector('img');
      const qrStatus=fixed.querySelector('[data-fixed-qr-status]');
      async function showFixed(){
        image.hidden=true;
        qrStatus.textContent='正在讀取會員收點碼…';
        try{
          const result=await request({action:'member-static-qr'},null,true);
          if(!isOpen())return;
          image.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(result.qr);
          image.hidden=false;
          qrStatus.textContent='請出示給店員掃描。';
        }catch(error){if(isOpen())qrStatus.textContent=error.message;}
      }
      try{
        profile=await loadIdentity();
        if(!isOpen())return;
        const phoneInput=fixed.querySelector('[name=phone]');
        const carrierInput=panel.querySelector('[name=carrier]');
        if(!phoneInput.value)phoneInput.value=profile.phone||signedInPhone||'';
        if(!carrierInput.value)carrierInput.value=profile.carrier||'';
        paintCarrier();
        paintPhone();
        showFixed();
      }catch(error){if(isOpen()){status.hidden=false;status.textContent=error.message;}}
  }

  let carrierReader;
  async function scanMemberImage(image){
    const codes=await window.ChaoqiMap.decodeQrImage(image);
    if(codes.some(item=>item.rawValue?.startsWith('jiaen-reward-member:')))return codes;
    if(!carrierReader){
      carrierReader=new Promise((resolve,reject)=>{
        const script=document.createElement('script');
        script.src='/vendor/zxing-0.21.3.min.js';
        script.onload=()=>{
          const {BrowserMultiFormatReader,DecodeHintType,BarcodeFormat}=window.ZXing;
          resolve(new BrowserMultiFormatReader(new Map([[DecodeHintType.POSSIBLE_FORMATS,[BarcodeFormat.CODE_39]]])));
        };
        script.onerror=()=>{carrierReader=null;reject(new Error('無法載入載具掃描。'));};
        document.head.append(script);
      });
    }
    const reader=await carrierReader;
    if('videoWidth' in image&&!image.videoWidth)return codes;
    try{
      const result=reader.decode(image);
      return [{rawValue:result.getText()}];
    }catch(error){
      if(!['NotFoundException','ChecksumException','FormatException'].some(name=>error.name===name||error.constructor.kind===name))throw error;
      return codes;
    }
  }

  function openMemberScanner({store,program,points,onAward}){
    const dialog=document.createElement('dialog');
    dialog.className='coffee-reward-confirm coffee-member-scanner';
    dialog.setAttribute('aria-label','掃描顧客集點碼');
    dialog.innerHTML='<h3>掃描顧客集點碼</h3><p>'+esc(program.name)+' · '+points+' 點</p>'+
      '<video autoplay muted playsinline hidden aria-label="集點掃碼相機畫面"></video>'+
      '<p role="status"></p><label data-scan-file>從圖片辨識<input type="file" accept="image/*"></label>'+
      '<div><button type="button" class="btn secondary" data-close-scanner>關閉</button>'+
      '<button type="button" class="btn secondary" data-start-scanner>啟動相機</button>'+
      '<button type="button" class="btn primary" data-award hidden>確認加 '+points+' 點</button></div>';
    document.body.append(dialog);
    const video=dialog.querySelector('video');
    const status=dialog.querySelector('[role=status]');
    const file=dialog.querySelector('input');
    const start=dialog.querySelector('[data-start-scanner]');
    const close=dialog.querySelector('[data-close-scanner]');
    const award=dialog.querySelector('[data-award]');
    let stream,timer,epoch=0,selection;
    function stop(){
      epoch++;
      clearTimeout(timer);
      stream?.getTracks().forEach(track=>track.stop());
      stream=video.srcObject=null;
      video.hidden=true;
    }
    const active=run=>run===epoch&&dialog.open&&dialog.isConnected&&!document.hidden;
    async function readCodes(codes){
      const match=codes.map(item=>item.rawValue.match(/^jiaen-reward-member:(?:([a-z0-9][a-z0-9-]{0,47}):)?([a-f0-9]{32})$/)).find(Boolean);
      const carrier=codes.map(item=>item.rawValue.trim().toUpperCase()).find(value=>/^\/[A-Z0-9.+-]{7}$/.test(value));
      if(!match&&!carrier)return false;
      stop();
      const run=epoch;
      if(match&&match[1]&&match[1]!==program.id){
        status.textContent='這張集點碼不適用目前選擇的集點卡。';
        return true;
      }
      status.textContent='正在確認集點碼…';
      try{
        const fields=match?{code:match[2]}:{identity:carrier};
        await request({action:match?'inspect-member-qr':'inspect-member-identity',program:program.id,...fields},store);
        if(!active(run))return true;
        selection={action:match?'award-member-qr':'award-member-identity',...fields,requestId:crypto.randomUUID()};
        award.hidden=false;
        status.textContent='已辨識顧客集點碼，請確認本次加點。';
        award.focus();
      }catch(error){if(active(run))status.textContent=error.message;}
      return true;
    }
    async function camera(){
      stop();
      selection=undefined;
      award.hidden=true;
      const run=epoch;
      status.textContent='正在開啟相機…';
      try{
        const acquired=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
        if(!active(run)){acquired.getTracks().forEach(track=>track.stop());return;}
        stream=video.srcObject=acquired;
        video.hidden=false;
        await video.play();
        if(!active(run))return;
        status.textContent='請將顧客的集點碼放入鏡頭範圍。';
        async function scan(){
          if(!active(run))return;
          try{
            const result=await scanMemberImage(video);
            if(!active(run))return;
            if(await readCodes(result))return;
          }catch{
            if(active(run)){stop();status.textContent='無法辨識相機影像，請重試或選擇圖片。';}
            return;
          }
          if(active(run))timer=setTimeout(scan,300);
        }
        scan();
      }catch{
        if(active(run)){stop();status.textContent='相機無法使用，請確認權限或選擇集點碼圖片。';}
      }
    }
    function onVisibility(){
      if(document.hidden)stop();
    }
    start.onclick=camera;
    close.onclick=()=>dialog.close();
    file.onchange=async()=>{
      const imageFile=file.files?.[0];
      if(!imageFile)return;
      stop();
      selection=undefined;
      award.hidden=true;
      const run=epoch;
      const url=URL.createObjectURL(imageFile);
      try{
        const image=new Image();
        image.src=url;
        await image.decode();
        const result=await scanMemberImage(image);
        if(active(run)&&!await readCodes(result))status.textContent='圖片中沒有辨識到顧客集點碼。';
      }catch{if(active(run))status.textContent='無法讀取這張圖片，請重新選擇。';}
      finally{URL.revokeObjectURL(url);file.value='';}
    };
    award.onclick=async()=>{
      if(!selection)return;
      award.disabled=close.disabled=start.disabled=file.disabled=true;
      try{
        const result=await request({...selection,program:program.id,points},store);
        dialog.close();
        onAward(result);
      }catch(error){
        status.textContent=error.message;
        if([404,409,410].includes(error.status)){selection=undefined;award.hidden=true;}
      }finally{award.disabled=close.disabled=start.disabled=file.disabled=false;}
    };
    dialog.addEventListener('cancel',event=>{if(award.disabled)event.preventDefault();});
    dialog.addEventListener('close',()=>{
      stop();
      document.removeEventListener('visibilitychange',onVisibility);
      dialog.remove();
    },{once:true});
    document.addEventListener('visibilitychange',onVisibility);
    dialog.showModal();
    camera();
  }

  const rewardLimit=20;
  function rewardFields({id='',name='',cost='',terms=''}={}){
    return '<fieldset class="coffee-reward-edit" data-edit-reward="'+esc(id)+'"><legend>獎勵</legend>'+
      '<div class="coffee-reward-fields"><label>獎勵名稱<input data-reward-name maxlength="80" required value="'+esc(name)+'"></label>'+
      '<label>達標點數<input type="number" data-reward-cost min="1" max="100000" required value="'+esc(cost)+'"></label></div>'+
      '<label>獎勵使用辦法<textarea data-reward-terms rows="2" maxlength="500">'+esc(terms)+'</textarea></label>'+
      '<button type="button" class="btn secondary" data-remove-reward>移除獎勵</button></fieldset>';
  }

  function updateRewardButtons(form){
    const entries=form.querySelectorAll('[data-edit-reward]');
    form.querySelector('[data-add-reward]').disabled=entries.length>=rewardLimit;
    for(const row of entries)row.querySelector('[data-remove-reward]').disabled=entries.length===1;
  }

  function updateMerchantForm(form,program){
    if(form.dataset.action==='configure'){
      for(const name of ['cardName','earn','minimumSpend','validThrough','earnTerms']){
        form.elements[name].value=program[name];
      }
      form.elements.cardPoints.value=cardSegments(program)[0].threshold;
      const layout=window.builder?.getCoverLayout?.();
      const stamp=window.CoffeeCoverLayout.rewardStamp(program.rewardStamp??layout?.rewardStamp);
      const style=window.CoffeeCoverLayout.rewardStampStyle(program.rewardStampStyle??layout?.rewardStampStyle);
      const appearance=window.CoffeeCoverLayout.rewardCardAppearance({...layout?.rewardCardAppearance,...program.rewardCardAppearance});
      form.querySelector('[name="rewardStamp"][value="'+stamp+'"]').checked=true;
      for(const key of ['size','gap','rowGap','columns'])form.elements[key].value=key==='columns'&&!program.rewardStampStyle?.columns?
        Math.min(10,cardSegments(program)[0].threshold<=5?cardSegments(program)[0].threshold:Math.ceil(cardSegments(program)[0].threshold/2)):style[key];
      form.elements.cardBackground.value=appearance.background;
      form.elements.cardTextColor.value=appearance.textColor;
      form.querySelector('[data-reward-entries]').innerHTML=program.rewards.map(reward=>rewardFields(reward)).join('');
      updateRewardButtons(form);
      form.querySelector('[data-reward-scope]').textContent='適用門店 '+program.stores.map(store=>store.name).join('、');
    }
    if(form.dataset.action==='earn'){
      form.elements.amount.required=program.minimumSpend>0;
      form.querySelector('[data-earn-rule]').textContent=minimumLabel(program);
    }
  }

  async function showMerchant(store,mount){
    if(mount)mount.innerHTML='<section data-rewards-staff><p role="status">正在載入集點計畫…</p></section>';
    else openSheet('<div class="sheet-head"><h2>會員點數管理</h2></div><section data-rewards-staff><p role="status">正在載入集點計畫…</p></section>');
    const root=(mount||document).querySelector('[data-rewards-staff]');
    try{
      const {programs}=await request(null,store);
      if(!root.isConnected)return;
      if(!programs.length){root.querySelector('p').textContent='這家店尚未加入集點計畫。';return;}
      const options=programs.map(program=>'<option value="'+esc(program.id)+'">'+esc(program.name)+'（'+scopeLabel(program)+'）</option>').join('');
      const programField='<label>集點卡<select name="program">'+options+'</select></label>';
      root.innerHTML='<form class="meal-form coffee-reward-staff" data-action="configure"><h3>集點卡設定</h3>'+programField+
        '<label>集點卡名稱<input name="cardName" maxlength="80" required></label>'+
        '<label>每張卡點數<input type="number" name="cardPoints" min="5" max="30" step="1" required></label>'+
        '<fieldset class="coffee-reward-design"><legend>點數圖示與排列</legend><div class="coffee-reward-icon-choices">'+
        Object.entries(window.CoffeeCoverLayout.rewardStampNames).map(([id,label])=>
          '<label><input type="radio" name="rewardStamp" value="'+id+'" required>'+stampIcon(id)+'<span>'+label+'</span></label>').join('')+'</div>'+
        '<div class="coffee-reward-fields"><label>每列圖示數<input type="number" name="columns" min="1" max="10" step="1" required></label>'+
        '<label>圖示大小（px）<input type="number" name="size" min="28" max="68" step="1" required></label>'+
        '<label>圖示間距（px）<input type="number" name="gap" min="0" max="16" step="1" required></label>'+
        '<label>點數列距（px）<input type="number" name="rowGap" min="0" max="32" step="1" required></label>'+
        '<label>卡片背景顏色<input type="color" name="cardBackground" required></label>'+
        '<label>卡片文字顏色<input type="color" name="cardTextColor" required></label></div>'+
        '<div data-reward-live-preview aria-label="集點卡即時預覽"></div></fieldset>'+
        '<p class="small" data-reward-scope></p><div class="coffee-reward-fields">'+
        '<label>單筆最低實付金額（NT$）<input type="number" name="minimumSpend" min="0" max="1000000" required></label>'+
        '<label>符合條件每筆給幾點<input type="number" name="earn" min="1" max="1000" required></label>'+
        '<label>使用期限<input type="date" name="validThrough" min="2000-01-01" max="9999-12-31"></label></div>'+
        '<p class="small">期限留空即無期限。有設定時，可使用至當日結束（台灣時間）。</p>'+
        '<label>其他集點條件<textarea name="earnTerms" rows="2" maxlength="500"></textarea></label>'+
        '<div data-reward-entries></div>'+
        '<button type="button" class="btn secondary" data-add-reward>＋ 新增獎勵</button>'+
        '<button class="btn primary" type="submit">儲存集點卡設定</button><p role="status"></p></form>'+
        '<form class="meal-form coffee-reward-staff" data-action="earn"><h3>登記點數</h3>'+programField+
        '<p class="small" data-earn-rule></p>'+
        '<label>實付金額（NT$）<input type="number" name="amount" min="0" max="1000000"></label>'+
        '<label>會員代碼<input name="member" maxlength="24" required autocomplete="off" autocapitalize="off" spellcheck="false"></label>'+
        '<label>訂單或收據編號<input name="receipt" maxlength="40" required autocomplete="off"></label>'+
        '<button class="btn primary" type="submit">確認集點</button><p role="status"></p></form>'+
        '<form class="meal-form coffee-reward-staff" data-action="points"><h3>發送 1～10 點</h3>'+programField+
        '<div class="coffee-reward-fields"><label>發送點數<select name="points">'+
        Array.from({length:10},(_,i)=>'<option value="'+(i+1)+'">'+(i+1)+' 點</option>').join('')+
        '</select></label><label>發送方式<select name="delivery"><option value="add-points">會員手機</option>'+
        '<option value="issue-points">顧客掃碼</option>'+
        '<option value="scan-member-qr">集點碼</option></select></label></div>'+
        '<p class="small" data-member-scan-help>可掃描顧客已綁定的手機載具或一次性集點碼。掃碼後由店員確認加點。</p>'+
        '<p class="small" data-scan-help hidden>選好點數，產生 QR Code 給顧客掃描。顧客按「確認領點」就會入帳。</p>'+
        '<div data-direct-member hidden><label>會員手機號碼<input name="member" type="tel" inputmode="tel" maxlength="16" placeholder="09xxxxxxxx" autocomplete="off" disabled></label>'+ 
        '<p class="small">輸入會員已綁定的手機號碼，確認後直接加入點數。</p></div>'+ 
        '<button class="btn primary" type="submit">掃描顧客集點碼</button>'+
        '<button class="btn primary" type="button" data-next-grant hidden>發送下一筆</button><p role="status"></p><div data-grant-qr></div></form>'+
        '<form class="meal-form coffee-reward-staff" data-action="redeem"><h3>核銷獎勵</h3>'+programField+
        '<label>兌換碼<input name="code" maxlength="16" required autocomplete="off" autocapitalize="off" spellcheck="false"></label>'+
        '<label><input type="checkbox" name="testMode" value="true"> 測試集點卡兌換碼</label>'+
        '<button class="btn primary" type="submit">確認核銷</button><p role="status"></p></form>';
      const quick=root.querySelector('[data-action=points]');
      root.prepend(quick);
      root.insertAdjacentHTML('afterbegin','<form class="meal-form coffee-reward-staff" data-action="member-qr-by-phone"><h3>依電話查詢會員固定收點碼</h3>'+
        '<label>已綁定的會員手機號碼<input name="phone" type="tel" inputmode="tel" autocomplete="off" placeholder="09xxxxxxxx" required></label>'+
        '<p class="small">此 QR Code 綁定會員，不含點數；店員掃碼後才選擇發送點數。重新查詢同一會員會得到相同的碼。</p>'+
        '<button class="btn primary" type="submit">顯示會員收點碼</button><p role="status"></p><div data-grant-qr></div></form>');
      root.insertAdjacentHTML('afterbegin','<form class="meal-form coffee-reward-staff" data-action="phone"><h3>輸入電話發送點數</h3>'+programField+
        '<label>會員手機號碼<input name="phone" type="tel" inputmode="tel" autocomplete="off" placeholder="09xxxxxxxx" required></label>'+
        '<label>發送點數<select name="points">'+Array.from({length:10},(_,i)=>'<option value="'+(i+1)+'">'+(i+1)+' 點</option>').join('')+'</select></label>'+
        '<p class="small">會員須先在集點卡綁定這支手機號碼；點數會直接加入該會員選定的集點卡。</p>'+
        '<button class="btn primary" type="submit">查詢會員</button><button class="btn secondary" type="button" data-phone-next hidden>發送下一筆</button><p role="status"></p></form>');
      const phone=root.querySelector('[data-action=phone]');
      const phoneSubmit=phone.querySelector('[type=submit]');
      const phoneNext=phone.querySelector('[data-phone-next]');
      let phoneRequestId,phoneComplete=false,phoneVerified=false;
      function resetPhone(){phoneRequestId=undefined;phoneComplete=false;phoneVerified=false;phoneSubmit.textContent='查詢會員';phoneSubmit.hidden=false;phoneNext.hidden=true;phone.querySelector('[role=status]').textContent='';}
      phoneNext.onclick=()=>{phone.elements.phone.value='';resetPhone();phone.elements.phone.focus();};
      phone.elements.phone.addEventListener('input',resetPhone);
      phone.elements.program.addEventListener('change',resetPhone);
      root.insertAdjacentHTML('afterbegin','<form class="meal-form coffee-reward-staff" data-action="qr-points"><h3>產生電子領點憑證 QR Code</h3>'+programField+
        '<label>提供點數<select name="points">'+Array.from({length:10},(_,i)=>'<option value="'+(i+1)+'">'+(i+1)+' 點</option>').join('')+'</select></label>'+
        '<p class="small">每張 QR Code 只能由一位會員領取，有效時間 10 分鐘。領取後直接加入所選集點卡。</p>'+
        '<button class="btn primary" type="submit">產生 QR Code</button><button class="btn secondary" type="button" data-qr-next hidden>產生下一張</button>'+
        '<p role="status"></p><div data-grant-qr></div></form>');
      const qrForm=root.querySelector('[data-action=qr-points]');
      const qrSubmit=qrForm.querySelector('[type=submit]');
      const qrNext=qrForm.querySelector('[data-qr-next]');
      let qrRequestId,qrComplete=false;
      function resetQr(){qrRequestId=undefined;qrComplete=false;qrSubmit.hidden=false;qrNext.hidden=true;qrForm.querySelector('[role=status]').textContent='';qrForm.querySelector('[data-grant-qr]').replaceChildren();}
      qrNext.onclick=()=>{resetQr();qrForm.elements.points.focus();};
      qrForm.addEventListener('change',resetQr);
      const quickSubmit=quick.querySelector('[type=submit]');
      const quickNext=quick.querySelector('[data-next-grant]');
      let quickId,quickComplete=false;
      function resetQuick(){
        quickId=undefined;
        quickComplete=false;
        quick.querySelector('[data-grant-qr]').replaceChildren();
        quick.querySelector('[role=status]').textContent='';
        quickSubmit.hidden=false;
        quickNext.hidden=true;
      }
      quickNext.onclick=()=>{
        quick.elements.member.value='';
        resetQuick();
        quick.elements.points.focus();
      };
      quick.addEventListener('change',resetQuick);
      const settingsForm=root.querySelector('[data-action=configure]');
      for(const action of ['phone','qr-points','member-qr-by-phone','earn','redeem']){
        root.querySelector('[data-action="'+action+'"]').hidden=true;
      }
      quick.querySelector('h3').textContent='發送點數';
      root.prepend(quick,settingsForm);
      const history=document.createElement('details');
      history.className='coffee-reward-history';
      history.innerHTML='<summary>兌換紀錄</summary>'+programField+'<p role="status"></p><ul></ul>';
      settingsForm.after(history);
      async function loadHistory(){
        const status=history.querySelector('[role=status]');
        const list=history.querySelector('ul');
        const programId=history.querySelector('[name=program]').value;
        status.textContent='正在查詢…';
        try{
          const {items}=await request({action:'redemption-history',program:programId},store);
          if(programId!==history.querySelector('[name=program]').value)return;
          list.replaceChildren();
          for(const item of items){
            const row=document.createElement('li');
            row.textContent=(item.name||'未填姓名')+' · '+(item.phone||'未綁定手機')+' · '+item.reward+' · '+item.cost+' 點 · '+formatDate(item.usedAt);
            list.append(row);
          }
          status.textContent=items.length?'最近 '+items.length+' 筆':'目前沒有兌換紀錄。';
        }catch(error){status.textContent=error.message;}
      }
      history.addEventListener('toggle',()=>{if(history.open)void loadHistory();});
      history.querySelector('[name=program]').addEventListener('change',()=>void loadHistory());
      const forms=[...root.querySelectorAll('form')];
      const current=form=>programs.find(program=>program.id===form.elements.program?.value);
      const design=form=>{
        const program=current(form),layout=window.builder?.getCoverLayout?.();
        const original=window.CoffeeCoverLayout.rewardStampStyle(program?.rewardStampStyle??layout?.rewardStampStyle);
        const style={...original,...Object.fromEntries(['size','gap','rowGap','columns'].map(key=>[key,Number(form.elements[key].value)]))};
        return {rewardStamp:form.querySelector('[name="rewardStamp"]:checked')?.value||'coffee',rewardStampStyle:style,
          rewardCardAppearance:{background:form.elements.cardBackground.value,textColor:form.elements.cardTextColor.value}};
      };
      const paintDesign=()=>{
        const program=current(settingsForm),cardPoints=Number(settingsForm.elements.cardPoints.value);
        settingsForm.querySelector('[data-reward-live-preview]').innerHTML=previewCard(
          design(settingsForm).rewardStamp,design(settingsForm).rewardStampStyle,design(settingsForm).rewardCardAppearance,
          {name:settingsForm.elements.cardName.value||program?.name,cardPoints:Number.isInteger(cardPoints)&&cardPoints>=5?cardPoints:10});
      };
      forms.forEach(form=>updateMerchantForm(form,current(form)));
      paintDesign();
      settingsForm.addEventListener('input',paintDesign);
      root.addEventListener('change',event=>{
        if(event.target.name==='delivery'){
          const {form,value}=event.target;
          const direct=value==='add-points';
          form.querySelector('[data-direct-member]').hidden=!direct;
          form.querySelector('[data-member-scan-help]').hidden=value!=='scan-member-qr';
          form.querySelector('[data-scan-help]').hidden=value!=='issue-points';
          form.elements.member.disabled=!direct;
          form.elements.member.required=direct;
          form.querySelector('[type=submit]').textContent=direct?'確認加點':value==='issue-points'?'產生領點 QR Code':'掃描顧客集點碼';
          return;
        }
        if(event.target.name!=='program')return;
        const {form}=event.target;
        if(!form)return;
        updateMerchantForm(form,current(form));
        if(form===settingsForm)paintDesign();
        form.querySelector('[role=status]').textContent='';
      });
      quick.elements.delivery.value='add-points';
      quick.elements.delivery.dispatchEvent(new window.Event('change',{bubbles:true}));
      const settings=root.querySelector('[data-action=configure]');
      const entries=settings.querySelector('[data-reward-entries]');
      settings.addEventListener('click',event=>{
        const add=event.target.closest('[data-add-reward]');
        if(add&&!add.disabled){
          entries.insertAdjacentHTML('beforeend',rewardFields());
          entries.lastElementChild.querySelector('input').focus();
        }
        const remove=event.target.closest('[data-remove-reward]');
        if(remove&&!remove.disabled){
          const row=remove.closest('[data-edit-reward]');
          const next=row.nextElementSibling??row.previousElementSibling;
          row.remove();
          next?.querySelector('input').focus();
        }
        updateRewardButtons(settings);
      });
      root.addEventListener('submit',async event=>{
        event.preventDefault();
        const form=event.target;
        const button=form.querySelector('[type=submit]');
        const status=form.querySelector('[role=status]');
        status.textContent='';
        button.disabled=true;
        try{
          const data={...Object.fromEntries(new FormData(form)),action:form.dataset.action};
          if(data.action==='member-qr-by-phone'){
            const result=await request({action:data.action,phone:data.phone},store);
            const output=form.querySelector('[data-grant-qr]');
            const image=document.createElement('img');
            image.alt='會員固定收點 QR Code';
            image.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(result.qr);
            output.replaceChildren(image);
            status.textContent='已找到 '+result.phone+' 綁定的會員收點碼；此碼不含點數。';
            return;
          }
          if(data.action==='qr-points'){
            if(qrComplete)return;
            const result=await request({action:'issue-points',program:data.program,points:Number(data.points),
              requestId:qrRequestId??=crypto.randomUUID()},store);
            const output=form.querySelector('[data-grant-qr]');
            const image=document.createElement('img');
            image.alt=result.points+' 點領點 QR Code';
            image.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(result.qr);
            const link=document.createElement('a');
            link.href=result.url;
            link.textContent='開啟領點連結';
            output.replaceChildren(image,link);
            status.textContent=result.points+' 點 · 有效至 '+formatTime(result.expires)+' · 限一位會員領取';
            qrComplete=true;
            qrSubmit.hidden=true;
            qrNext.hidden=false;
            return;
          }
          if(data.action==='phone'){
            if(phoneComplete)return;
            if(!phoneVerified){
              await request({action:'inspect-member-identity',program:data.program,identity:data.phone},store);
              phoneVerified=true;phoneSubmit.textContent='確認發送點數';
              status.textContent='已找到會員 '+data.phone+'，請選擇點數並確認發送。';
              return;
            }
            const result=await request({action:'award-member-identity',program:data.program,identity:data.phone,
              points:Number(data.points),requestId:phoneRequestId??=crypto.randomUUID()},store);
            phoneComplete=true;
            phoneSubmit.hidden=true;
            phoneNext.hidden=false;
            status.textContent=(result.repeated?'這筆已處理。':'已新增 '+result.earned+' 點。')+'會員剩餘 '+result.points+' 點。';
            phoneNext.focus();
            return;
          }
          if(data.action==='points'){
            if(quickComplete)return;
            if(data.delivery==='scan-member-qr'){
              openMemberScanner({
                store,program:current(form),points:Number(data.points),
                onAward(result){
                  quickComplete=true;
                  quickSubmit.hidden=true;
                  quickNext.hidden=false;
                  status.textContent=(result.repeated?'這筆已處理。':'已新增 '+result.earned+' 點。')+'會員剩餘 '+result.points+' 點。';
                  quickNext.focus();
                },
              });
              return;
            }
            const output=form.querySelector('[data-grant-qr]');
            output.replaceChildren();
            const requestId=quickId??=crypto.randomUUID();
            const controls=Array.from(form.elements).filter(control=>control.tagName!=='BUTTON'&&!control.disabled);
            controls.forEach(control=>{control.disabled=true;});
            let result;
            try{
              result=await request({program:data.program,action:data.delivery,points:Number(data.points),requestId,member:data.member},store);
            }finally{controls.forEach(control=>{control.disabled=false;});}
            quickComplete=true;
            quickSubmit.hidden=true;
            quickNext.hidden=false;
            if(data.delivery==='add-points'){
              status.textContent=(result.repeated?'這筆已處理。':'已新增 '+result.earned+' 點。')+'會員剩餘 '+result.points+' 點。';
              return;
            }
            const qr=document.createElement('img');
            qr.alt='一次性領點 QR Code';
            qr.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(result.qr);
            const link=document.createElement('a');
            link.href=result.url;
            link.textContent='開啟領點連結';
            output.append(qr,link);
            status.textContent=result.points+' 點 · 有效至 '+formatTime(result.expires)+' · 限領取一次';
            return;
          }
          if(data.action==='configure'){
            for(const name of ['earn','minimumSpend','cardPoints'])data[name]=Number(data[name]);
            Object.assign(data,design(form));
            for(const key of ['size','gap','rowGap','columns','cardBackground','cardTextColor'])delete data[key];
            data.rewards=Array.from(entries.children,row=>({
              id:row.dataset.editReward||undefined,
              name:row.querySelector('[data-reward-name]').value,
              cost:Number(row.querySelector('[data-reward-cost]').value),
              terms:row.querySelector('[data-reward-terms]').value,
            }));
            const result=await request(data,store);
            const selected=programs.find(program=>program.id===data.program);
            Object.assign(selected,result,{name:result.cardName||selected.name});
            for(const select of root.querySelectorAll('select[name="program"]')){
              const option=Array.from(select.options).find(item=>item.value===data.program);
              if(option)option.textContent=selected.name+'（'+scopeLabel(selected)+'）';
            }
            forms.filter(item=>item===form||item.dataset.action==='earn').forEach(item=>updateMerchantForm(item,current(item)));
            status.textContent='已儲存集點卡設定。';
            return;
          }
          if(data.action==='earn'){
            if(data.amount==='')delete data.amount;
            else data.amount=Number(data.amount);
          }
          if(data.action==='redeem')data.testMode=data.testMode==='true';
          const result=await request(data,store);
          status.textContent=result.repeated?'這筆已處理，剩餘 '+result.points+' 點。':
            (form.dataset.action==='earn'?'已新增 '+result.earned+' 點。':'已核銷 '+result.reward+'。')+'會員剩餘 '+result.points+' 點。';
          if(form.dataset.action==='redeem')form.elements.code.value='';
          else{
            form.elements.receipt.value='';
            form.elements.amount.value='';
          }
        }catch(error){status.textContent=error.message;}
        finally{button.disabled=false;}
      });
    }catch(error){if(root.isConnected)root.querySelector('p').textContent=error.message;}
  }

  function openScan(){
    const testPoint=repeatDemo&&location.hash==='#reward-test-point';
    const match=location.hash.match(/^#reward-points=([a-z0-9][a-z0-9-]{0,47})\.([a-f0-9]{32})$/);
    if(!match&&!testPoint)return false;
    const [,program,code]=match??[];
    const testPoints=new URLSearchParams(location.search).get('test-points')==='5'?5:1;
    const claim=testPoint?{action:'claim-test-point',program:new URLSearchParams(location.search).get('reward-program')||undefined,
      points:testPoints,requestId:crypto.randomUUID()}:{action:'claim-points',program,code};
    openSheet('<section data-claim-points><h2>'+(testPoint?'領取 '+testPoints+' 點測試點數':'領取集點')+'</h2>'+
      (testPoint?'<p>此 QR Code 無使用期限，可重複掃描。每次確認領取 '+testPoints+' 點，點數會加入此瀏覽器的測試集點卡。</p>':'')+
      '<button class="btn primary" type="button" data-claim>確認領點</button>'+
      '<p role="status"></p><button class="btn secondary" type="button" data-claim-card hidden>查看我的集點卡</button></section>');
    const root=document.querySelector('[data-claim-points]');
    const button=root.querySelector('[data-claim]');
    const card=root.querySelector('[data-claim-card]');
    const status=root.querySelector('[role=status]');
    card.onclick=showMember;
    button.onclick=async()=>{
      button.disabled=true;
      status.textContent='正在領取…';
      try{
        await request();
        const result=await request(claim);
        status.textContent=(result.repeated?'這筆已領取。':'已領取 '+result.earned+' 點。')+'目前共有 '+result.points+' 點。';
        button.hidden=true;
        card.hidden=false;
        history.replaceState(history.state,'',location.pathname+location.search);
      }catch(error){
        status.textContent=error.message;
        button.disabled=false;
      }
    };
    return true;
  }

  window.CoffeeRewards={showMember,showMemberCode,showMerchant,loadIdentity,saveIdentity,previewCard,stampIcon,cardSegments};
  window.addEventListener('hashchange',openScan);
  document.addEventListener('DOMContentLoaded',openScan);
})();

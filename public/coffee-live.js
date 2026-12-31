(() => {
  'use strict';
  const api='/api/coffee-live';
  const demo=new URLSearchParams(location.search).get('live-demo')==='1';
  const bindings=new Map();
  const videoId=/^[A-Za-z0-9_-]{11}$/;
  const streamPlayer=/^https:\/\/customer-[a-z0-9]+\.cloudflarestream\.com\/[a-f0-9]{32}\/iframe$/i;
  const platforms={youtube:'YouTube',facebook:'Facebook',instagram:'Instagram',tiktok:'TikTok'};
  const platformName=platform=>platforms[platform]||({douyin:'抖音',twitch:'Twitch',other:'其他 RTMP 平台'})[platform];
  const platformStudios={youtube:'https://studio.youtube.com/',facebook:'https://www.facebook.com/live/producer/',instagram:'https://www.instagram.com/',tiktok:'https://www.tiktok.com/live/'};
  const relayIcons={
    link:'<path d="m10 13 4-4m-6 7-1 1a3.5 3.5 0 0 1-5-5l4-4a3.5 3.5 0 0 1 5 0m2 0 1-1a3.5 3.5 0 0 1 5 5l-4 4a3.5 3.5 0 0 1-5 0"/>',
    external:'<path d="M13 3h8v8m0-8-9 9m8 1v7H4V4h7"/>',
    refresh:'<path d="M20 11a8 8 0 1 0-2 6m2-12v6h-6"/>',
    save:'<path d="M4 3h13l3 3v15H4zM8 3v6h8V3M8 21v-7h8v7"/>',
    add:'<path d="M12 5v14M5 12h14"/>',
    minus:'<path d="M5 12h14"/>',
    play:'<path d="m8 5 12 7-12 7z"/>',
    pause:'<path d="M9 5v14m6-14v14"/>',
    stop:'<rect x="6" y="6" width="12" height="12" rx="2"/>',
    copy:'<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V4H4v12h4"/>',
    close:'<path d="m6 6 12 12M18 6 6 18"/>',
    back:'<path d="m15 5-7 7 7 7"/>',
  };
  function iconify(button,icon,label){
    button.classList.add('coffee-relay-icon');
    button.setAttribute('aria-label',label);
    button.dataset.tip=label;
    button.innerHTML='<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+relayIcons[icon]+'</svg>';
  }
  let streams=[],streamsLoaded=false,pending,timer,framePolling,player,playing,miniTrigger,returnToActivities=false,miniPosition,dismissedLive;
  const miniWindows=new Map();
  const activityLiveEntries=new Set();
  const likedStreams=new Set();
  const followedStores=new Map();
  const announcedStreams=new Map();
  const followPrefix='jiaen-live-follow:';
  let followNotice;
  const viewerCount=new Intl.NumberFormat('zh-TW');
  const viewerStorageKey='jiaen-live-viewer';
  let presence,browserViewer;
  const visible=root=>root.isConnected&&root.getClientRects().length>0;
  const liveIdentity=stream=>stream&&JSON.stringify([stream.store,stream.room,stream.videoId,stream.playerUrl,stream.video]);
  function stopFramePlayback(){clearInterval(framePolling);framePolling=null;}

  function viewerId(){
    if(browserViewer)return browserViewer;
    try{browserViewer=localStorage.getItem(viewerStorageKey);}catch{}
    if(!/^[0-9a-f-]{36}$/.test(browserViewer||'')){
      browserViewer=crypto.randomUUID();
      try{localStorage.setItem(viewerStorageKey,browserViewer);}catch{}
    }
    return browserViewer;
  }

  async function sendPresence(session,active){
    const {url,viewer,connection}=session;
    try{
      const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({viewer,connection,active}),keepalive:!active,signal:AbortSignal.timeout(4500)});
      if(!active||presence!==session)return;
      if(!response.ok)throw Error();
      const {online}=await response.json();
      if(presence===session&&Number.isInteger(online)&&online>=0){
        player.querySelector('[data-live-online]').textContent=viewerCount.format(online)+' 人在線';
      }
    }catch{
      if(active&&presence===session)player.querySelector('[data-live-online]').textContent='— 人在線';
    }
  }

  function stopPresence(){
    const session=presence;
    if(!session)return;
    presence=null;
    clearInterval(session.timer);
    void Promise.resolve(session.pending).then(()=>sendPresence(session,false));
  }

  function startPresence(stream){
    stopPresence();
    if(document.hidden||!Number.isSafeInteger(stream?.room))return;
    const url=api+'?'+new URLSearchParams({viewers:stream.store,room:stream.room});
    const session={url,viewer:viewerId(),connection:crypto.randomUUID()};
    presence=session;
    const ping=()=>{
      if(!session.pending)session.pending=sendPresence(session,true).finally(()=>{session.pending=null;});
    };
    ping();
    session.timer=setInterval(ping,12000);
  }

  const followKey=store=>followPrefix+store;
  function isFollowing(store){
    try{return !!localStorage.getItem(followKey(store));}
    catch{return followedStores.has(store);}
  }
  function getFollows(){
    try{
      const saved=new Map();
      for(let index=0;index<localStorage.length;index++){
        const key=localStorage.key(index);
        if(!key?.startsWith(followPrefix))continue;
        const store=key.slice(followPrefix.length);
        const value=localStorage.getItem(key);
        if(value)saved.set(store,value==='1'?(store==='jiaen-coffee'?'嘉恩咖啡':store):value);
      }
      return saved;
    }catch{return followedStores;}
  }
  function changeFollow(store,name,selected){
    if(selected)followedStores.set(store,name);
    else followedStores.delete(store);
    if(selected&&playing?.store===store)rememberAnnouncement(playing);
    try{
      if(selected)localStorage.setItem(followKey(store),name);
      else localStorage.removeItem(followKey(store));
    }catch{}
    monitorFollows();
    paintFollows();
  }
  function paintFollow(store,selected=isFollowing(store)){
    const button=player.querySelector('[data-live-follow]');
    button.textContent=selected?'已關注':'關注';
    button.setAttribute('aria-pressed',String(selected));
    button.setAttribute('aria-label','關注'+player.querySelector('[data-live-store]').textContent);
    button.title=selected?'取消關注':'關注店家';
  }

  function paintFollows(root=document.querySelector('[data-live-follows]')){
    if(!root)return;
    const rows=[...getFollows()].map(([store,name])=>({store,name,live:!!get(store)}));
    const key=JSON.stringify(rows);
    if(root.dataset.follows===key)return;
    root.dataset.follows=key;
    if(!rows.length){
      const empty=document.createElement('p');
      empty.textContent='目前沒有關注的店家。';
      root.replaceChildren(empty);
      return;
    }
    root.replaceChildren(...rows.map(({store,name,live})=>{
      const row=document.createElement('div');
      const title=document.createElement('strong');
      title.textContent=name;
      row.append(title);
      if(live){
        const enter=document.createElement('button');
        enter.type='button';
        enter.className='btn primary';
        enter.textContent='觀看直播';
        enter.onclick=()=>open(get(store));
        row.append(enter);
      }
      const remove=document.createElement('button');
      remove.type='button';
      remove.className='btn secondary';
      remove.textContent='取消關注';
      remove.setAttribute('aria-label','取消關注'+name);
      remove.onclick=()=>changeFollow(store,name,false);
      row.append(remove);
      return row;
    }));
  }

  function placeFollowNotice(){
    if(!followNotice)return;
    const modal=document.activeElement?.closest('dialog:modal')||[...document.querySelectorAll('dialog:modal')].at(-1);
    const host=modal||document.body;
    if(followNotice.node.parentElement!==host)host.append(followNotice.node);
  }
  function clearFollowNotice(){
    followNotice?.node.remove();
    followNotice=null;
  }
  function announcementKey(stream){return 'jiaen-live-announced:'+stream.store+(stream.demo?':demo':'');}
  function alreadyAnnounced(stream){
    const key=announcementKey(stream);
    try{return sessionStorage.getItem(key)===liveIdentity(stream);}
    catch{return announcedStreams.get(key)===liveIdentity(stream);}
  }
  function rememberAnnouncement(stream){
    const key=announcementKey(stream),identity=liveIdentity(stream);
    announcedStreams.set(key,identity);
    try{sessionStorage.setItem(key,identity);}catch{}
  }
  function syncFollowNotice(items){
    const follows=getFollows();
    if(location.hash.startsWith('#merchant/')){clearFollowNotice();return;}
    const eligible=items.filter(stream=>follows.has(stream.store)&&liveIdentity(stream)!==liveIdentity(playing));
    if(followNotice&&!eligible.some(stream=>liveIdentity(stream)===followNotice.key))clearFollowNotice();
    if(followNotice){placeFollowNotice();return;}
    if(document.hidden)return;
    const stream=eligible.find(item=>!alreadyAnnounced(item));
    if(!stream)return;
    const key=liveIdentity(stream);
    rememberAnnouncement(stream);
    const node=document.createElement('aside');
    node.className='coffee-live-follow-notice';
    node.setAttribute('aria-label','開播通知');
    node.innerHTML='<button type="button" data-watch-follow><strong role="status"></strong><span>觀看直播</span></button>'+
      '<button type="button" data-close-follow aria-label="關閉開播通知">×</button>';
    node.querySelector('strong').textContent=(stream.storeName||follows.get(stream.store))+'開直播了';
    node.querySelector('[data-watch-follow]').onclick=()=>{
      clearFollowNotice();
      open(get(stream.store));
    };
    node.querySelector('[data-close-follow]').onclick=()=>{clearFollowNotice();syncFollowNotice(streams);};
    followNotice={node,key};
    placeFollowNotice();
  }
  function monitorFollows(){
    if(window.frameElement)return;
    if(getFollows().size&&!location.hash.startsWith('#merchant/')){
      watch(document.body,syncFollowNotice);
    }else{
      bindings.delete(document.body);
      clearFollowNotice();
    }
  }

  async function request({store,input,relay=false,phone=false,catalog=false,keepalive=false}={}){
    const response=await fetch(api+(phone?'?phone=1':relay?'?relay=1':catalog?'?catalog=1':demo&&!store?'?demo=1':''),{
      cache:'no-store',signal:AbortSignal.timeout(relay?22000:10000),keepalive,
      headers:{...(store?{'X-Merchant-Store':store}:{}),...(input?{'Content-Type':'application/json'}:{})},
      ...(input?{method:'POST',body:JSON.stringify(input)}:{}),
    });
    const body=await response.json();
    if(!response.ok)throw Object.assign(Error(body.error||'直播服務暫時無法使用。'),{status:response.status});
    return body;
  }

  function paint(root,show){
    if(visible(root))show(streams);
  }

  async function refresh(){
    if(pending)return pending;
    pending=(async()=>{
      let next;
      try{next=(await request()).streams;}
      catch{return;}
      if(!Array.isArray(next))return;
      streams=next;
      streamsLoaded=true;
      for(const [root,show] of bindings){
        if(root.isConnected)paint(root,show);
        else bindings.delete(root);
      }
      if(playing){
        const current=streams.find(stream=>stream.store===playing.store&&stream.videoId===playing.videoId&&stream.playerUrl===playing.playerUrl&&stream.room===playing.room);
        if(!current){
          stopFramePlayback();
          stopPresence();
          player.querySelector('[data-live-online]').textContent='0 人在線';
          const media=player.querySelector('[data-live-media]');
          media.textContent='直播已結束。';
          media.setAttribute('data-ended','');
          player.querySelector('[data-live-footer] .coffee-live-chat')?.remove();
          player.querySelector('[data-live-dock]').hidden=true;
          player.querySelector('[data-live-demo-control]').hidden=true;
          player.querySelector('[data-live-badge]').textContent='已結束';
        }
        playing=current;
        paintSpotlight(current);
      }
      paintFollows();
      paintMini();
    })().finally(()=>{pending=null;});
    return pending;
  }

  function watch(root,show){
    bindings.set(root,show);
    paint(root,show);
    if(visible(root))void refresh();
    if(timer)return;
    timer=setInterval(()=>{
      for(const node of bindings.keys())if(!node.isConnected)bindings.delete(node);
      if(!bindings.size){clearInterval(timer);timer=undefined;return;}
      if(!document.hidden&&(playing||[...bindings.keys()].some(visible)))void refresh();
    },12000);
  }
  document.addEventListener('visibilitychange',()=>{
    paintMini();
    if(document.hidden)stopPresence();
    else if(player?.open&&playing)startPresence(playing);
    if(!document.hidden&&[...bindings.keys()].some(visible))void refresh();
  });
  window.addEventListener('pagehide',stopPresence);
  window.addEventListener('pageshow',event=>{
    if(event.persisted&&player?.open&&playing)startPresence(playing);
  });
  window.addEventListener('storage',event=>{
    if(event.key!==null&&!event.key.startsWith(followPrefix))return;
    if(player?.open&&playing)paintFollow(playing.store);
    monitorFollows();
    paintFollows();
  });
  document.addEventListener('focusin',placeFollowNotice);

  function get(store){return streams.find(stream=>stream.store===store);}
  async function shareLive(stream,player){
    const url=new URL('/?view=menu#coffee-activities',location.origin);
    url.searchParams.set('watch-live',stream.store);
    if(stream.demo)url.searchParams.set('live-demo','1');
    if(navigator.share){
      try{await navigator.share({title:stream.title,url:url.href});return;}
      catch(error){if(error.name==='AbortError')return;}
    }
    try{
      await navigator.clipboard.writeText(url.href);
      player.querySelector('[data-live-share-status]').textContent='已複製直播連結';
    }catch{
      if(!player.open)return;
      const share=player.querySelector('[data-live-share-link]');
      const field=share.querySelector('input');
      field.value=url.href;
      if(!share.open)share.showModal();
      field.select();
    }
  }
  function fitPlayer(){
    if(!player?.open||!window.visualViewport)return;
    player.style.setProperty('--live-viewport-height',window.visualViewport.height+'px');
    player.style.setProperty('--live-viewport-top',window.visualViewport.offsetTop+'px');
  }
  function playerDialog(){
    if(player)return player;
    player=document.createElement('dialog');
    player.id='coffee-live-player';
    player.className='coffee-live-player';
    player.setAttribute('aria-labelledby','coffee-live-title');
    player.innerHTML='<div class="coffee-live-content">'+
      '<div class="coffee-live-stage"><img data-live-stage-cover alt="" aria-hidden="true"><div data-live-media></div></div>'+
      '<header><button type="button" data-live-back data-live-module="back"></button>'+
        '<div class="coffee-live-shop" data-live-module="shop"><div><h2 id="coffee-live-title" data-live-store></h2><span data-live-online>— 人在線</span></div>'+
          '<button type="button" data-live-follow aria-pressed="false">關注</button></div><span data-live-badge data-live-module="badge"></span></header>'+
      '<p class="coffee-live-welcome" data-live-welcome role="status" hidden></p>'+
      '<div class="coffee-live-order-area"><button type="button" data-live-product data-live-module="order" hidden></button></div>'+
      '<button type="button" data-live-demo-control data-live-module="playback" hidden></button>'+
      '<div data-live-footer><section data-live-offers data-live-module="offers" hidden></section><div data-live-dock hidden>'+
        '<div data-live-chat-panel data-live-module="chat"></div>'+
        '<div class="coffee-live-interactions" role="group" aria-label="直播互動">'+
          '<button type="button" data-live-like data-live-module="like" aria-label="愛心" title="愛心" aria-pressed="false">'+window.StoreActivities.socialIcon('heart')+'</button>'+
          '<button type="button" data-live-share data-live-module="share" aria-label="分享直播" title="分享直播">'+window.StoreActivities.socialIcon('share')+'</button>'+
        '</div><p data-live-share-status role="status"></p></div></div></div>'+
      '<nav class="coffee-live-bottom-nav" aria-label="功能選單"></nav>'+
      '<dialog class="coffee-guest-dialog" data-live-share-link aria-label="分享直播"><form method="dialog">'+
        '<label>直播連結 <input type="url" readonly></label><button class="btn secondary">關閉</button></form></dialog>';
    const like=player.querySelector('[data-live-like]');
    like.onclick=()=>{
      if(!playing)return;
      const key=liveIdentity(playing);
      if(likedStreams.has(key))likedStreams.delete(key);
      else likedStreams.add(key);
      like.setAttribute('aria-pressed',String(likedStreams.has(key)));
      window.StoreActivities.animateActivityHeart(player.querySelector('.coffee-live-content'));
    };
    player.querySelector('[data-live-share]').onclick=()=>{if(playing)void shareLive(playing,player);};
    player.querySelector('[data-live-follow]').onclick=()=>{
      if(!playing)return;
      const {store,storeName,title}=playing;
      const selected=player.querySelector('[data-live-follow]').getAttribute('aria-pressed')!=='true';
      changeFollow(store,storeName||title,selected);
      paintFollow(store,selected);
    };
    player.querySelector('[data-live-back]').onclick=()=>player.close();
    player.addEventListener('close',()=>{
      clearTimeout(welcomeTimer);
      player.querySelector('[data-live-welcome]').hidden=true;
      stopFramePlayback();
      stopPresence();
      playing=null;
      player.querySelector('.coffee-live-chat')?.remove();
      player.querySelector('.activity-like-animation')?.remove();
      player.querySelector('[data-live-media]').replaceChildren();
      paintSpotlight(null);
      if(returnToActivities){returnToActivities=false;window.showStoreActivities?.();}
      paintMini();
      if(miniTrigger?.isConnected&&!miniTrigger.parentElement.hidden)miniTrigger.focus({preventScroll:true});
      miniTrigger=null;
    });
    window.coffeeLiveNavigation?.(player.querySelector('nav'),async key=>{
      returnToActivities=false;
      player.close();
      const anchor=await window.switchCoffeeLiveTab?.(key);
      if(anchor?.isConnected)mountMini(anchor);
    });
    const content=player.querySelector('.coffee-live-content');
    const observer=new ResizeObserver(()=>placeLiveModules());
    for(const element of [content,...content.querySelectorAll('header,[data-live-footer],[data-live-module]')])observer.observe(element);
    if(window.COFFEE_ULS_PREVIEW_STATE)enableLivePreviewDrag(content);
    document.body.append(player);
    return player;
  }

  function paintSpotlight(stream){
    const product=player.querySelector('[data-live-product]');
    const offers=player.querySelector('[data-live-offers]');
    const id=stream?.product?.id||'';
    if(product.dataset.dish!==id){
      product.dataset.dish=id;
      product.replaceChildren();
      product.onclick=null;
      const preview=id&&window.getLiveOrderPreview?.(id);
      product.hidden=!preview||player.dataset.liveOrderVisible==='false';
      if(preview){
        const thumbnail=document.createElement('img');
        thumbnail.src=preview.photo;
        thumbnail.alt='';
        const details=document.createElement('span');
        const heading=document.createElement('strong');
        heading.textContent=stream.product.name;
        details.append(heading);
        if(preview.price){
          const price=document.createElement('span');
          price.textContent=preview.price;
          details.append(price);
        }
        const order=document.createElement('span');
        order.className='coffee-order-label';
        order.textContent='點餐';
        product.onclick=async()=>{
          product.disabled=true;
          try{if(await window.openProductFromLive(id))returnToActivities=true;}
          finally{product.disabled=false;}
        };
        product.append(thumbnail,details,order);
      }
    }
    const coupon=stream?.couponId||'';
    const key=coupon?stream.store+'/'+coupon:'';
    if(offers.dataset.offer===key)return;
    offers.dataset.offer=key;
    if(coupon)void window.CoffeeCoupons?.showOnCard(offers,stream.store,{offerId:coupon,limit:1,headingText:'直播優惠',
      compact:true,hideClaimed:true,preferOnClaim:true,
      onClaim:ticket=>window.toast?.(ticket.used?'這張券已經核銷。':'已領券，符合條件時會在內用結帳預選。')});
    else{
      offers.couponLoad?.abort();
      offers.hidden=true;
      offers.replaceChildren();
    }
  }

  function sizeLiveOrder(dialog,settings){
    const {visible,width,height,rowWidth,rowHeight,rowX,rowY}=window.CoffeeCoverLayout.liveOrderButtonSettings(settings);
    dialog.dataset.liveOrderVisible=String(visible);
    const product=dialog.querySelector('[data-live-product]');
    if(product)product.hidden=!visible||!product.childElementCount;
    dialog.style.setProperty('--live-order-row-width',rowWidth+'px');
    dialog.style.setProperty('--live-order-row-height',rowHeight+'px');
    positionLiveOrder(dialog,rowX,rowY);
    dialog.style.setProperty('--live-order-button-width',width+'px');
    dialog.style.setProperty('--live-order-button-height',height+'px');
  }

  function positionLiveOrder(dialog,x,y){
    dialog.style.setProperty('--live-order-row-x',x+'%');
    dialog.style.setProperty('--live-order-row-y',y+'%');
  }

  let livePositions={},previewActions,resizeFrame,resizeTarget;
  const moduleOffsets=new WeakMap();

  function sizeLiveModule(element,size){
    for(const axis of ['width','height']){
      const value=size?.[axis];
      element.toggleAttribute('data-live-'+axis,value!==undefined);
      if(value===undefined)element.style.removeProperty('--live-module-'+axis);
      else element.style.setProperty('--live-module-'+axis,value+'px');
    }
  }

  function sizeLiveModules(dialog,settings){
    const sizes=window.CoffeeCoverLayout.liveModuleSizes(settings);
    for(const element of dialog.querySelectorAll('[data-live-module]:not([data-live-product])')){
      sizeLiveModule(element,sizes[element.dataset.liveModule]);
    }
  }

  function paintResizeFrame(){
    if(!resizeFrame)return;
    resizeFrame.hidden=!player.hasAttribute('data-uls-live-preview')||!resizeTarget?.getClientRects().length;
    if(resizeFrame.hidden)return;
    const area=resizeFrame.parentElement.getBoundingClientRect(),box=resizeTarget.getBoundingClientRect();
    Object.assign(resizeFrame.style,{left:box.left-area.left+'px',top:box.top-area.top+'px',width:box.width+'px',height:box.height+'px'});
  }

  function moduleArea(element){
    if(element.dataset.liveModule==='order')return element.parentElement.getBoundingClientRect();
    const content=player.querySelector('.coffee-live-content');
    const frame=content.getBoundingClientRect();
    const header=getComputedStyle(content.querySelector('header'));
    const left=parseFloat(header.paddingLeft),right=parseFloat(header.paddingRight),top=parseFloat(header.paddingTop);
    return {left:frame.left+left,top:frame.top+top,width:frame.width-left-right,height:frame.height-top-8};
  }

  function placeLiveModules(){
    if(!player?.open)return;
    const content=player.querySelector('.coffee-live-content');
    const area=moduleArea(content);
    player.style.setProperty('--live-available-width',Math.max(0,area.width)+'px');
    player.style.setProperty('--live-available-height',Math.max(0,area.height)+'px');
    for(const element of player.querySelectorAll('[data-live-module]:not([data-live-product])')){
      const point=livePositions[element.dataset.liveModule];
      const previous=moduleOffsets.get(element);
      if(!point&&!element.matches('[data-live-width],[data-live-height]')){
        if(previous){element.style.removeProperty('translate');moduleOffsets.delete(element);}
        continue;
      }
      if(!element.getClientRects().length)continue;
      const box=element.getBoundingClientRect();
      const offset=(start,space,length,origin,previousOffset,percent)=>{
        const travel=Math.max(0,space-length),natural=origin-previousOffset;
        const distance=percent===undefined?Math.min(travel,Math.max(0,natural-start)):travel*percent/100;
        return Math.round(start+distance-natural);
      };
      const x=offset(area.left,area.width,box.width,box.left,previous?.x||0,point?.x);
      const y=offset(area.top,area.height,box.height,box.top,previous?.y||0,point?.y);
      if(x||y){
        if(x!==previous?.x||y!==previous?.y)element.style.translate=x+'px '+y+'px';
        moduleOffsets.set(element,{x,y});
      }else if(previous){
        element.style.removeProperty('translate');
        moduleOffsets.delete(element);
      }
    }
    paintResizeFrame();
  }

  function enableLivePreviewDrag(content){
    let drag,suppressClick;
    resizeFrame=document.createElement('div');
    resizeFrame.className='coffee-live-resize-frame';
    resizeFrame.hidden=true;
    resizeFrame.setAttribute('aria-hidden','true');
    for(const direction of ['n','e','s','w','ne','se','sw','nw']){
      const handle=document.createElement('span');
      handle.dataset.liveResize=direction;
      resizeFrame.append(handle);
    }
    content.append(resizeFrame);
    const percent=(offset,travel,fallback)=>travel>0?Math.round(Math.max(0,Math.min(100,100*offset/travel))):fallback;
    function move(element,left,top){
      const key=element.dataset.liveModule;
      const area=moduleArea(element);
      const box=element.getBoundingClientRect();
      const previous=key==='order'?{
        x:parseInt(player.style.getPropertyValue('--live-order-row-x'),10),
        y:parseInt(player.style.getPropertyValue('--live-order-row-y'),10),
      }:livePositions[key]||{x:50,y:50};
      const x=percent(left-area.left,area.width-box.width,previous.x);
      const y=percent(top-area.top,area.height-box.height,previous.y);
      if(key==='order')positionLiveOrder(player,x,y);
      else livePositions[key]={x,y};
      placeLiveModules();
      return {x,y};
    }
    function resize({element,edge,box,x,y},event){
      const key=element.dataset.liveModule,area=moduleArea(element);
      const {liveOrderButtonFields,liveModuleSizeLimits}=window.CoffeeCoverLayout;
      const limits=key==='order'?Object.fromEntries(liveOrderButtonFields.slice(0,2).map(([key,,min,max])=>[
        key==='rowWidth'?'width':'height',[min,max],
      ])):liveModuleSizeLimits[key];
      const limit=(value,axis,space)=>{
        const [min,max]=limits[axis];
        return Math.round(Math.max(min,Math.min(max,space,value)));
      };
      const horizontal=edge.includes('e')?1:edge.includes('w')?-1:0;
      const vertical=edge.includes('s')?1:edge.includes('n')?-1:0;
      const change={};
      if(horizontal)change.width=limit(box.width+horizontal*(event.clientX-x),'width',area.width-(key==='order'?48:0));
      if(vertical)change.height=limit(box.height+vertical*(event.clientY-y),'height',area.height);
      if(key==='order'){
        for(const [axis,value] of Object.entries(change))player.style.setProperty('--live-order-row-'+axis,value+'px');
      }else{
        const size=Object.fromEntries(['width','height'].filter(axis=>element.hasAttribute('data-live-'+axis))
          .map(axis=>[axis,parseFloat(element.style.getPropertyValue('--live-module-'+axis))]));
        sizeLiveModule(element,{...size,...change});
      }
      const next=element.getBoundingClientRect();
      const left=horizontal<0?box.right-next.width:box.left;
      const top=vertical<0?box.bottom-next.height:box.top;
      const point=move(element,left,top);
      previewActions?.change(key,point,change);
    }
    content.addEventListener('pointerdown',event=>{
      if(!player.hasAttribute('data-uls-live-preview')||!event.isPrimary||event.button!==0)return;
      suppressClick=null;
      const edge=event.target.dataset.liveResize;
      const element=edge?resizeTarget:event.target.closest('[data-live-module]');
      if(!element)return;
      const box=element.getBoundingClientRect();
      resizeTarget=element;
      paintResizeFrame();
      previewActions?.select(element.dataset.liveModule);
      drag={element,edge,box,id:event.pointerId,x:event.clientX,y:event.clientY};
      event.target.setPointerCapture(event.pointerId);
    });
    content.addEventListener('pointermove',event=>{
      if(drag?.id!==event.pointerId)return;
      if(!suppressClick&&Math.hypot(event.clientX-drag.x,event.clientY-drag.y)<5)return;
      if(!suppressClick){
        previewActions?.begin?.(drag.element.dataset.liveModule);
        suppressClick=drag.element;
        drag.element.dataset.liveDragging='';
      }
      if(drag.edge)resize(drag,event);
      else {
        const point=move(drag.element,drag.box.left+event.clientX-drag.x,drag.box.top+event.clientY-drag.y);
        previewActions?.change(drag.element.dataset.liveModule,point);
      }
    });
    function finish(event){
      if(drag?.id!==event.pointerId)return;
      delete drag.element.dataset.liveDragging;
      drag=null;
    }
    for(const type of ['pointerup','pointercancel','lostpointercapture'])content.addEventListener(type,finish);
    content.addEventListener('pointerleave',event=>{if(!suppressClick)finish(event);});
    content.addEventListener('click',event=>{
      if(suppressClick&&event.detail&&event.target.closest('[data-live-module]')===suppressClick){
        event.preventDefault();
        event.stopImmediatePropagation();
      }
      suppressClick=null;
    },true);
    content.addEventListener('keydown',event=>{
      if(!player.hasAttribute('data-uls-live-preview')||!event.target.matches('[data-live-module]'))return;
      const delta={ArrowUp:[0,-12],ArrowDown:[0,12],ArrowLeft:[-12,0],ArrowRight:[12,0]}[event.key];
      if(!delta)return;
      event.preventDefault();
      const box=event.target.getBoundingClientRect();
      resizeTarget=event.target;
      previewActions?.select(event.target.dataset.liveModule);
      previewActions?.begin?.(event.target.dataset.liveModule);
      const point=move(event.target,box.left+delta[0],box.top+delta[1]);
      previewActions?.change(event.target.dataset.liveModule,point);
    });
  }

  let welcomeTimer;
  function showWelcome(dialog,name){
    const banner=dialog.querySelector('[data-live-welcome]');
    clearTimeout(welcomeTimer);
    banner.textContent=(String(name||'').trim().slice(0,24)||'訪客')+'，歡迎進入直播間';
    banner.hidden=false;
    welcomeTimer=setTimeout(()=>{banner.hidden=true;},4500);
  }

  function previewLiveLayout(settings,positions,sizes,actions){
    if(!window.COFFEE_ULS_PREVIEW_STATE)return;
    const dialog=playerDialog();
    sizeLiveOrder(dialog,settings);
    sizeLiveModules(dialog,sizes);
    livePositions=window.CoffeeCoverLayout.liveModulePositions(positions);
    previewActions=actions;
    resizeTarget=dialog.querySelector('[data-live-module="'+actions?.selected+'"]');
    if(dialog.open&&dialog.hasAttribute('data-uls-live-preview')){placeLiveModules();return;}
    dialog.setAttribute('data-uls-live-preview','');
    for(const module of dialog.querySelectorAll('[data-live-module]:not(button)'))module.tabIndex=0;
    dialog.querySelector('[data-live-store]').textContent='嘉恩咖啡';
    dialog.querySelector('[data-live-online]').textContent='1 人在線';
    dialog.querySelector('[data-live-badge]').textContent='預覽';
    iconify(dialog.querySelector('[data-live-back]'),'back','關閉預覽');
    dialog.querySelector('[data-live-back]').onclick=()=>{
      dialog.close();
      previewLiveLobby(settings,positions,sizes,actions);
    };
    const image=document.createElement('img');
    image.src='/photos/flat-white-afternoon-tea-carousel.webp';
    image.alt='';
    dialog.querySelector('[data-live-stage-cover]').src=image.src;
    dialog.querySelector('[data-live-media]').replaceChildren(image);
    paintSpotlight({product:{id:'butter-croissant',name:'奶油可頌'}});
    dialog.querySelector('[data-live-dock]').hidden=false;
    const chat=dialog.querySelector('[data-live-chat-panel]');
    chat.replaceChildren(window.CoffeePhoneLive.chat('',0,false,{overlay:true,preview:true}));
    const offers=dialog.querySelector('[data-live-offers]');
    offers.innerHTML='<strong>直播優惠</strong><p>加購咖啡折 NT$30</p>';
    offers.hidden=false;
    const playback=dialog.querySelector('[data-live-demo-control]');
    iconify(playback,'pause','示範播放鍵');
    playback.hidden=false;
    if(!dialog.open)dialog.showModal();
    showWelcome(dialog,'訪客');
    fitPlayer();
    placeLiveModules();
  }

  function previewLiveLobby(settings,positions,sizes,actions){
    if(!window.COFFEE_ULS_PREVIEW_STATE)return;
    closeOrderButtonPreview();
    window.openSheet('<div class="sheet-head"><h2>店家直播</h2></div><section aria-label="直播觀看入口"><h3>嘉恩咖啡直播間</h3><p>點選觀看，進入直播間預覽。</p><button type="button" class="btn primary" data-ul-live-enter>觀看直播</button></section>');
    document.querySelector('[data-ul-live-enter]').onclick=()=>{
      window.closeSheet();
      previewLiveLayout(settings,positions,sizes,actions);
    };
  }

  function closeOrderButtonPreview(){
    if(player?.open&&player.hasAttribute('data-uls-live-preview'))player.close();
  }

  function open(stream,{fromMini}={}){
    if(!stream)return;
    const dialog=playerDialog();
    if(dialog.hasAttribute('data-uls-live-preview')){
      dialog.removeAttribute('data-uls-live-preview');
      const offers=dialog.querySelector('[data-live-offers]');
      offers.hidden=true;
      offers.replaceChildren();
      for(const module of dialog.querySelectorAll('[data-live-module]:not(button)'))module.removeAttribute('tabindex');
    }
    const layout=window.builder?.getCoverLayout();
    sizeLiveOrder(dialog,layout?.liveOrderButton);
    sizeLiveModules(dialog,layout?.liveModuleSizes);
    livePositions=window.CoffeeCoverLayout.liveModulePositions(layout?.liveModulePositions);
    miniTrigger=fromMini;
    const close=dialog.querySelector('[data-live-back]');
    close.onclick=()=>dialog.close();
    iconify(close,'back',fromMini?'縮小直播':'關閉直播');
    dialog.querySelector('.coffee-live-chat')?.remove();
    const name=dialog.querySelector('[data-live-store]');
    name.textContent=stream.storeName||stream.title;
    name.title=stream.title;
    dialog.querySelector('[data-live-online]').textContent='— 人在線';
    paintFollow(stream.store);
    dialog.querySelector('[data-live-badge]').textContent=stream.demo?'示範':'直播中';
    dialog.querySelector('[data-live-stage-cover]').src=stream.cover;
    const media=dialog.querySelector('[data-live-media]');
    stopFramePlayback();
    const demoControl=dialog.querySelector('[data-live-demo-control]');
    demoControl.hidden=true;
    demoControl.onclick=null;
    media.removeAttribute('data-ended');
    if(stream.demo&&stream.video==='/media/coffee-live-demo.mp4'){
      const video=document.createElement('video');
      video.src=stream.video;
      video.playsInline=true;
      video.muted=true;
      video.autoplay=true;
      video.loop=true;
      video.poster=stream.cover;
      video.preload='metadata';
      media.replaceChildren(video);
      demoControl.hidden=false;
      const sync=()=>iconify(demoControl,video.paused?'play':'pause',video.paused?'播放示範影片':'暫停示範影片');
      video.addEventListener('play',sync);
      video.addEventListener('pause',sync);
      demoControl.onclick=()=>{if(video.paused)void video.play().catch(sync);else video.pause();};
      sync();
    }else if(stream.testFrames){
      const image=document.createElement('img');
      image.alt='手機測試直播即時畫面';
      image.className='coffee-live-test-frame';
      image.src=stream.cover;
      media.replaceChildren(image);
      const poll=async()=>{
        if(!dialog.open||playing!==stream)return;
        try{
          const url=api+'?'+new URLSearchParams({frames:stream.store,room:String(stream.room)});
          const response=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(4000)});
          if(!response.ok)return;
          const {frame}=await response.json();
          if(frame&&playing===stream&&image.isConnected)image.src=frame;
        }catch{/* Keep the last received frame while the connection recovers. */}
      };
      framePolling=setInterval(()=>void poll(),1000);
      queueMicrotask(()=>void poll());
    }else if(videoId.test(stream.videoId||'')||streamPlayer.test(stream.playerUrl||'')){
      const isRelay=streamPlayer.test(stream.playerUrl||'');
      const frame=document.createElement('iframe');
      frame.title=stream.title;
      frame.src=isRelay?stream.playerUrl:'https://www.youtube-nocookie.com/embed/'+stream.videoId+'?playsinline=1';
      frame.allow='encrypted-media; fullscreen; picture-in-picture';
      frame.allowFullscreen=true;
      frame.referrerPolicy='strict-origin-when-cross-origin';
      media.replaceChildren(frame);
    }else return;
    playing=stream;
    if(isFollowing(stream.store))rememberAnnouncement(stream);
    if(followNotice?.key===liveIdentity(stream))clearFollowNotice();
    dialog.querySelector('[data-live-dock]').hidden=false;
    dialog.querySelector('[data-live-like]').setAttribute('aria-pressed',String(likedStreams.has(liveIdentity(stream))));
    dialog.querySelector('[data-live-share-status]').textContent='';
    if(Number.isSafeInteger(stream.room))dialog.querySelector('[data-live-chat-panel]').append(window.CoffeePhoneLive.chat(stream.store,stream.room,false,{overlay:true}));
    if(!dialog.open)dialog.showModal();
    showWelcome(dialog,'訪客');
    void window.CoffeeAccounts?.getMember?.().then(account=>{
      if(playing===stream&&dialog.open)showWelcome(dialog,account?.name||'訪客');
    }).catch(()=>{});
    startPresence(stream);
    fitPlayer();
    paintMini();
    paintSpotlight(stream);
    placeLiveModules();
    void refresh();
  }

  function paintMini(){
    for(const [anchor,mini] of miniWindows)if(!anchor.isConnected){mini.remove();miniWindows.delete(anchor);}
    const candidate=[...miniWindows].findLast(([anchor])=>visible(anchor));
    const ordering=document.querySelector('#dialog[open] .product-buy-submit');
    const canPreview=!player?.open&&!document.hidden&&!ordering;
    const current=get('jiaen-coffee');
    const dismissed=!!current&&liveIdentity(current)===dismissedLive;
    const front=canPreview&&!dismissed?candidate?.[1]:null;
    for(const entry of activityLiveEntries){
      if(!entry.isConnected)activityLiveEntries.delete(entry);
      else {
        entry.hidden=!canPreview||!current||!visible(entry.parentElement);
        entry.toggleAttribute('data-live-active',!!current);
      }
    }
    for(const mini of miniWindows.values()){
      const stream=mini===front&&current;
      mini.hidden=!stream;
      if(stream&&miniPosition)positionMini(mini,miniPosition.x,miniPosition.y);
      const key=stream?JSON.stringify(stream):'';
      if(mini.dataset.liveKey===key)continue;
      mini.dataset.liveKey=key;
      const frame=mini.querySelector('[data-live-mini-media]');
      frame.replaceChildren();
      if(!stream)continue;
      if(stream.demo&&stream.video==='/media/coffee-live-demo.mp4'){
        const video=document.createElement('video');
        video.src=stream.video;
        video.muted=true;
        video.playsInline=true;
        video.loop=true;
        video.autoplay=true;
        video.poster=stream.cover;
        frame.append(video);
      }else if(stream.testFrames){
        const image=document.createElement('img');
        image.src=stream.cover;
        image.alt='手機測試直播';
        frame.append(image);
      }else if(videoId.test(stream.videoId||'')||streamPlayer.test(stream.playerUrl||'')){
        const embed=document.createElement('iframe');
        embed.src=streamPlayer.test(stream.playerUrl||'')?stream.playerUrl+'?autoplay=true&muted=true&controls=false':
          'https://www.youtube-nocookie.com/embed/'+stream.videoId+'?autoplay=1&mute=1&controls=0&playsinline=1';
        embed.title='直播縮圖';
        embed.tabIndex=-1;
        embed.allow='autoplay; encrypted-media';
        embed.referrerPolicy='strict-origin-when-cross-origin';
        frame.append(embed);
      }
    }
  }

  function positionMini(mini,x,y){
    const view=window.visualViewport;
    const left=(view?.offsetLeft||0)+8,top=(view?.offsetTop||0)+8;
    const right=left+(view?.width||window.innerWidth)-16-mini.offsetWidth;
    const bottom=top+(view?.height||window.innerHeight)-68-mini.offsetHeight;
    miniPosition={x:Math.max(left,Math.min(right,x)),y:Math.max(top,Math.min(bottom,y))};
    mini.style.setProperty('--live-mini-x',miniPosition.x+'px');
    mini.style.setProperty('--live-mini-y',miniPosition.y+'px');
  }

  function mountMini(anchor){
    if(!anchor||miniWindows.has(anchor))return;
    const mini=document.createElement('aside');
    mini.className='coffee-live-mini';
    mini.hidden=true;
    mini.innerHTML='<div data-live-mini-media aria-hidden="true"></div><button type="button" class="coffee-live-mini-open" aria-label="展開直播"><span>直播中</span></button>'+
      '<button type="button" class="coffee-live-mini-close" data-mini-close></button>';
    const button=mini.querySelector('.coffee-live-mini-open');
    const dismiss=mini.querySelector('[data-mini-close]');
    iconify(dismiss,'close','關閉直播小窗');
    dismiss.onclick=()=>{
      dismissedLive=liveIdentity(get('jiaen-coffee'));
      paintMini();
      anchor.querySelector('[data-activity-live]:not([hidden]) button')?.focus({preventScroll:true});
    };
    button.title='點一下展開直播，拖曳可移動';
    let drag,moved=false;
    button.onpointerdown=event=>{
      if(!event.isPrimary||event.button!==0)return;
      const box=mini.getBoundingClientRect();
      moved=false;
      drag={pointer:event.pointerId,x:event.clientX,y:event.clientY,left:box.left,top:box.top};
      button.setPointerCapture(event.pointerId);
    };
    button.onpointermove=event=>{
      if(drag?.pointer!==event.pointerId)return;
      const x=event.clientX-drag.x,y=event.clientY-drag.y;
      if(!moved&&Math.hypot(x,y)<6)return;
      moved=true;
      positionMini(mini,drag.left+x,drag.top+y);
    };
    button.onlostpointercapture=()=>{drag=null;};
    button.onclick=event=>{
      if(moved&&event.detail){event.preventDefault();return;}
      open(get('jiaen-coffee'),{fromMini:button});
    };
    button.onkeydown=event=>{
      const delta={ArrowUp:[0,-16],ArrowDown:[0,16],ArrowLeft:[-16,0],ArrowRight:[16,0]}[event.key];
      if(!delta)return;
      event.preventDefault();
      event.stopPropagation();
      const box=mini.getBoundingClientRect();
      positionMini(mini,box.left+delta[0],box.top+delta[1]);
    };
    anchor.append(mini);
    miniWindows.set(anchor,mini);
    anchor.closest('dialog')?.addEventListener('close',paintMini);
    watch(anchor,paintMini);
  }

  function fillSlot(slot,items,{compact=false}={}){
    const key=JSON.stringify(items);
    if(slot.dataset.streams===key)return;
    slot.dataset.streams=key;
    slot.hidden=!items.length;
    slot.replaceChildren(...items.map(stream=>{
      const button=document.createElement('button');
      button.type='button';
      button.className='coffee-live-entry';
      const cover=document.createElement('img');
      cover.src=stream.cover;
      cover.alt='';
      const text=document.createElement('span');
      text.className='coffee-live-entry-text';
      const badge=document.createElement('small');
      badge.className='coffee-live-badge';
      badge.textContent='直播中';
      const title=document.createElement('strong');
      title.textContent=stream.title;
      const subtitle=document.createElement('small');
      subtitle.textContent=stream.storeName;
      text.append(badge,title);
      if(!compact)text.append(subtitle);
      button.append(cover,text);
      button.setAttribute('aria-label','觀看直播：'+stream.title);
      button.onclick=()=>{
        const current=get(stream.store);
        if(current)open(current);
        else void refresh();
      };
      return button;
    }));
  }

  function showLiveLobby(){
    window.openSheet('<div class="sheet-head"><h2>店家直播</h2></div>'+
      '<section data-live-lobby><p role="status">正在確認直播狀態…</p>'+
      '<button class="btn primary" type="button" data-watch-live hidden>觀看直播</button> '+
      '<button class="btn secondary" type="button" data-start-live>開始直播</button></section>');
    const root=document.querySelector('[data-live-lobby]');
    const status=root.querySelector('[role=status]');
    const watchButton=root.querySelector('[data-watch-live]');
    function update(){
      const stream=get('jiaen-coffee');
      watchButton.hidden=!stream;
      status.textContent=stream?(stream.demo?'直播示範':'直播中')+' · '+stream.title:
        streamsLoaded?'目前未開播。':'暫時無法確認直播狀態。';
    }
    watchButton.onclick=()=>{
      const stream=get('jiaen-coffee');
      if(!stream)return;
      window.closeSheet();
      open(stream);
    };
    root.querySelector('[data-start-live]').onclick=()=>window.openStageMerchant('live');
    watch(root,()=>{if(streamsLoaded)update();});
    void refresh().then(()=>{if(root.isConnected)update();});
  }

  function showActivitySlot(slot,compact=false){
    const attachReplays=()=>window.CoffeeGuestLive?.replaysLink('jiaen-coffee').then(link=>{
      if(link&&slot.isConnected){
        const replays=document.createElement('div');
        replays.className=compact?'coffee-live-replays coffee-live-replays-fullscreen':'coffee-live-replays';
        replays.append(link);
        slot.after(replays);
      }
    }).catch(()=>{});
    if(!compact){
      const results=document.createElement('div');
      results.className='coffee-live-slot';
      slot.replaceChildren(results);
      slot.hidden=false;
      watch(slot,items=>fillSlot(results,items));
      attachReplays();
      return;
    }
    const button=document.createElement('button');
    button.type='button';
    button.className=compact?'coffee-live-reopen':'btn secondary coffee-live-list-trigger';
    button.innerHTML='<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">'+
      relayIcons.play+'</svg><span>直播</span>';
    button.onclick=()=>{
      const stream=compact&&get('jiaen-coffee');
      if(stream){
        dismissedLive=null;
        open(stream,{fromMini:button});
      }
    };
    slot.replaceChildren(button);
    if(compact){
      activityLiveEntries.add(slot);
      mountMini(slot.parentElement);
      paintMini();
    }
    attachReplays();
  }

  async function mountMerchant(root,store,login){
    root.innerHTML='<h2>店家直播</h2>'+
      '<button class="ma-button" type="button" data-live-login hidden>店家登入</button>'+
      '<button class="ma-button" type="button" data-live-reload hidden>重新載入設定</button><p role="status"></p>'+
      '<form class="meal-form" hidden><label>直播標題<input name="title" required maxlength="80"></label>'+
      '<label>主打餐點<select name="liveProduct"><option value="">不指定餐點</option></select></label>'+
      '<label>直播間優惠券<select name="liveCoupon"><option value="">不顯示優惠券</option></select></label>'+
      '<label>上傳直播封面<input type="file" accept="image/jpeg,image/png,image/webp" name="cover"></label>'+
      '<img class="coffee-live-preview-cover" alt="直播封面預覽" hidden>'+
      '<button class="btn secondary" type="button" data-live-cover-clear>使用預設封面</button>'+
      '<details><summary>YouTube 觀看連結</summary><label>YouTube 站內播放網址<input type="url" name="url" required maxlength="300" placeholder="https://www.youtube.com/live/…"></label>'+
      '<button class="btn secondary" type="submit" value="save">儲存設定</button>'+
      '<button class="btn primary" type="submit" value="start">顯示 YouTube 直播</button>'+
      '<button class="btn secondary" type="button" data-live-stop>結束站內播放</button></details></form>'+
      '<section data-live-phone hidden><h3>手機直播</h3><p role="status" data-phone-status></p>'+
      '<video class="coffee-phone-preview" muted playsinline autoplay hidden aria-label="手機相機預覽"></video>'+
      '<button class="btn secondary" type="button" data-phone-preview>開啟相機預覽</button> '+
      '<button class="btn primary" type="button" data-phone-start>開始手機直播</button> '+
      '<button class="btn secondary" type="button" data-phone-stop hidden>結束手機直播</button></section>'+
      '<details data-live-relay hidden><summary>平台串接</summary>'+
      '<div class="coffee-relay-platforms" data-relay-platforms></div>'+
      '<p role="status" data-relay-status></p><button type="button" class="btn secondary" data-relay-refresh></button>'+
      '<section data-relay-setup hidden><h4></h4><a class="btn secondary" data-relay-studio target="_blank" rel="noopener noreferrer"></a> '+
      '<button type="button" class="btn secondary" data-relay-close></button>'+
      '<form class="meal-form" data-relay-profile><label>頻道網址<input name="channel" type="url" maxlength="240" placeholder="https://…"></label>'+
      '<button type="submit" class="btn secondary"></button></form>'+
      '<form class="meal-form" data-relay-form><fieldset><legend>推流設定</legend>'+
      '<label>推流網址<input name="server" required maxlength="300" placeholder="rtmps://…"></label>'+
      '<label>串流金鑰<input type="password" name="key" required maxlength="1024" autocomplete="off"></label>'+
      '<button type="submit" class="btn secondary"></button></fieldset></form></section>'+
      '<div data-relay-outputs></div><button type="button" class="btn secondary" data-relay-source>取得 OBS 推流設定</button>'+
      '<fieldset data-relay-credentials hidden><legend>OBS 推流設定</legend><label>伺服器<input name="obsServer" readonly></label>'+
      '<label>串流金鑰<input name="obsKey" type="password" readonly autocomplete="off"></label>'+
      '<button type="button" class="btn secondary" data-relay-copy>複製串流金鑰</button><button type="button" class="btn secondary" data-relay-hide>關閉推流設定</button></fieldset>'+
      '<button type="button" class="btn primary" data-relay-start>開始同步直播</button>'+
      '<button type="button" class="btn secondary" data-relay-stop>結束同步直播</button></details>'+
      '<div data-live-staff-chat></div><a class="ma-button" href="/?view=menu&live-demo=1#coffee-activities">觀看測試直播</a>';
    const form=root.querySelector('form');
    const status=root.querySelector('[role=status]');
    const loginButton=root.querySelector('[data-live-login]');
    const reload=root.querySelector('[data-live-reload]');
    const stop=form.querySelector('[data-live-stop]');
    const preview=form.querySelector('img');
    const staffChat=root.querySelector('[data-live-staff-chat]');
    let record,cover='',busy=false,staffRoom;
    let reloadRelay,reloadPhone,choices;
    const spotlight=()=>({productId:form.elements.liveProduct.value,couponId:form.elements.liveCoupon.value});

    function showChoices(data){
      if(!choices)return;
      const product=form.elements.liveProduct,coupon=form.elements.liveCoupon;
      const fill=(select,label,options,selected)=>{
        select.replaceChildren(new Option(label,''),...options.map(({id,name,title})=>new Option(name||title,id)));
        select.value=options.some(item=>item.id===selected)?selected:'';
      };
      fill(product,'不指定餐點',choices.products,data.productId);
      fill(coupon,'不顯示優惠券',choices.offers,data.couponId);
    }
    function showCover(value){
      cover=value;
      preview.hidden=!value;
      if(value)preview.src=value;
      else preview.removeAttribute('src');
    }
    function showRecord(data){
      record=data;
      form.elements.url.value=data.videoId?'https://www.youtube.com/watch?v='+data.videoId:'';
      form.elements.title.value=data.title;
      showCover(data.cover);
      showChoices(data);
      const syncing=data.active&&['relay','phone'].includes(data.source);
      status.textContent=data.active?({relay:'已開啟多平台同步。',phone:'手機直播中。'})[data.source]||'目前顯示 YouTube 直播。':'目前未顯示直播。';
      form.hidden=false;
      for(const button of form.querySelectorAll('[type=submit]'))button.disabled=syncing;
      stop.disabled=!data.active||syncing;
      const room=data.active&&data.source!=='phone'?(data.chatRoom??data.revision):null;
      if(room!==staffRoom){
        staffRoom=room;
        staffChat.replaceChildren(...(Number.isSafeInteger(room)?[window.CoffeePhoneLive.chat(store,room,true)]:[]));
      }
    }
    async function load(){
      status.textContent='正在讀取直播設定…';
      try{
        const data=await request({store});
        if(!root.isConnected)return;
        loginButton.hidden=reload.hidden=true;
        showRecord(data);
        void request({store,catalog:true}).then(result=>{
          if(!root.isConnected)return;
          choices=result;
          showChoices(record);
        }).catch(()=>{});
        void reloadPhone();
        void reloadRelay();
        window.CoffeeGuestLive?.mountStaff(root,store,spotlight);
      }catch(error){
        if(!root.isConnected)return;
        status.textContent=error.message;
        loginButton.hidden=error.status!==401;
        reload.hidden=false;
      }
    }
    loginButton.onclick=login;
    reload.onclick=load;
    async function submit(action){
      if(busy||!record)return;
      busy=true;
      form.querySelectorAll('button,input').forEach(field=>field.disabled=true);
      try{
        const data=await request({store,input:{action,revision:record.revision,cover,
          url:form.elements.url.value,title:form.elements.title.value,...spotlight()}});
        if(!root.isConnected)return;
        showRecord(data);
        void refresh();
      }catch(error){
        status.textContent=error.message;
        if(error.status===409||error.status===401)reload.hidden=false;
        if(error.status===401)loginButton.hidden=false;
      }finally{
        busy=false;
        form.querySelectorAll('button,input').forEach(field=>field.disabled=false);
        const syncing=record.active&&['relay','phone'].includes(record.source);
        for(const button of form.querySelectorAll('[type=submit]'))button.disabled=syncing;
        stop.disabled=!record.active||syncing;
      }
    }
    form.onsubmit=event=>{event.preventDefault();void submit(event.submitter?.value||'save');};
    stop.onclick=()=>void submit('stop');
    form.querySelector('[data-live-cover-clear]').onclick=()=>showCover('');
    form.elements.cover.onchange=async event=>{
      const input=event.currentTarget,file=input.files[0];
      input.value='';
      if(!file||busy)return;
      busy=true;
      status.textContent='正在處理封面…';
      try{
        const image=await window.readCarouselImage(file);
        if(!root.isConnected)return;
        if(image.length>720000)throw Error('封面過大，請選擇較小的圖片。');
        showCover(image);
        status.textContent='封面已更新到預覽。';
      }catch(error){status.textContent=error.message;}
      finally{busy=false;}
    };
    reloadRelay=mountRelay(root,store,()=>({revision:record.revision,title:form.elements.title.value,cover,...spotlight(),
      active:record.active&&record.source==='relay'}),showRecord);
    reloadPhone=window.CoffeePhoneLive.mount(root,store,()=>({title:form.elements.title.value,cover,...spotlight()}),
      (input,keepalive=false)=>request({store,input,phone:true,keepalive}),()=>{void refresh();});
    await load();
  }

  function mountRelay(root,store,metadata,showRecord){
    const panel=root.querySelector('[data-live-relay]');
    const $=selector=>panel.querySelector(selector);
    const message=$('[data-relay-status]'), form=$('[data-relay-form]');
    const outputList=$('[data-relay-outputs]'), start=$('[data-relay-start]'), stop=$('[data-relay-stop]');
    const source=$('[data-relay-source]'), credentials=$('[data-relay-credentials]');
    const obsServer=$('[name=obsServer]'), obsKey=$('[name=obsKey]');
    const setup=$('[data-relay-setup]'), profile=$('[data-relay-profile]'), studio=$('[data-relay-studio]');
    let configured=false,busy=false,outputs=[],platform,profiles={},available=['youtube'];
    const selected=()=>[...outputList.querySelectorAll('input:checked')].map(input=>input.value);

    for(const [selector,icon,label] of [
      ['[data-relay-refresh]','refresh','重新整理狀態'],['[data-relay-close]','close','關閉串接設定'],
      ['[data-relay-profile] button','save','儲存頻道網址'],['[data-relay-form] button','add','新增推流平台'],
      ['[data-relay-source]','link','取得 OBS 推流設定'],['[data-relay-copy]','copy','複製串流金鑰'],
      ['[data-relay-hide]','close','關閉推流設定'],['[data-relay-start]','play','開始同步直播'],
      ['[data-relay-stop]','stop','結束同步直播'],
    ])iconify($(selector),icon,label);

    const rows=new Map(Object.entries(platforms).map(([id,name])=>{
      const row=document.createElement('div');
      const logo=document.createElement('img');
      const title=document.createElement('span');
      const state=document.createElement('small');
      const button=document.createElement('button');
      logo.src='./icons/live/'+id+'.svg';
      logo.alt='';
      title.textContent=name;
      button.type='button';
      button.className='btn secondary';
      button.setAttribute('aria-expanded','false');
      iconify(button,'link','串接 '+name);
      button.onclick=()=>{
        platform=id;
        setup.hidden=false;
        setup.querySelector('h4').textContent=name;
        studio.href=platformStudios[id];
        iconify(studio,'external','開啟 '+name+' 直播後台');
        profile.elements.channel.value=profiles[id]||'';
        form.reset();
        controls();
        profile.elements.channel.focus();
      };
      row.append(logo,title,state,button);
      $('[data-relay-platforms]').append(row);
      return [id,{state,button}];
    }));

    function controls(){
      form.querySelector('fieldset').disabled=busy||!configured||!available.includes(platform);
      profile.querySelector('button').disabled=busy;
      for(const [id,{state,button}] of rows){
        state.textContent=outputs.some(output=>output.platform===id)?'已設定':!available.includes(id)?'預留':profiles[id]?'已儲存頻道':'尚未串接';
        button.setAttribute('aria-expanded',String(!setup.hidden&&id===platform));
        button.disabled=busy;
      }
      source.disabled=busy||!configured;
      start.disabled=busy||!configured||!selected().length;
      stop.disabled=busy||!configured||(!metadata().active&&!outputs.some(output=>output.enabled));
      for(const input of outputList.querySelectorAll('input'))input.disabled=busy||input.dataset.selectable==='false';
      for(const button of outputList.querySelectorAll('button'))button.disabled=busy||button.dataset.enabled==='true';
    }
    function paint(data){
      configured=data.configured===true;
      if(data.profiles)profiles=data.profiles;
      if(Array.isArray(data.available))available=data.available;
      const old=new Set(outputs.map(output=>output.id)), checked=new Set(selected());
      outputs=data.outputs||[];
      outputList.replaceChildren(...outputs.map(output=>{
        const row=document.createElement('div');
        const label=document.createElement('label');
        const checkbox=document.createElement('input');
        checkbox.type='checkbox';
        checkbox.value=output.id;
        checkbox.dataset.selectable=String(output.selectable);
        checkbox.checked=output.selectable&&(old.has(output.id)?checked.has(output.id):true);
        checkbox.onchange=controls;
        const name=platformName(output.platform);
        label.append(checkbox,' '+name+'（'+output.host+'） · '+(output.enabled?'已啟用轉送':output.selectable?'未啟用':'暫未開放'));
        const remove=document.createElement('button');
        remove.type='button';
        remove.className='btn secondary';
        remove.dataset.enabled=String(output.enabled);
        iconify(remove,'minus','移除 '+name);
        remove.onclick=()=>void run({action:'remove',id:output.id});
        row.append(label,remove);
        return row;
      }));
      controls();
    }
    async function run(input){
      if(busy)return;
      busy=true;
      controls();
      message.textContent='正在讀取推流服務…';
      try{
        const data=await request({store,input,relay:true});
        if(!root.isConnected)return;
        if(input?.action==='profile'){
          profiles[input.platform]=data.channel;
          profile.elements.channel.value=data.channel;
          message.textContent='已儲存頻道網址。';
          return;
        }
        if(input?.action==='source'){
          obsServer.value=data.server;
          obsKey.value=data.key;
          credentials.hidden=false;
          message.textContent='將伺服器和金鑰填入 OBS 的自訂串流設定。';
          return;
        }
        paint(data);
        if(data.record){showRecord(data.record);void refresh();}
        if(!configured)message.textContent='推流服務尚未啟用。';
        else if(input?.action==='start')message.textContent='已啟用所選平台的轉送。請在各平台後台確認是否已開播。';
        else if(input?.action==='stop')message.textContent='已停止多平台同步。可在 OBS 結束推流。';
        else if(input?.action==='add')message.textContent='已新增平台。選擇後按「開始同步直播」。';
        else if(input?.action==='remove')message.textContent='已移除平台。';
        else message.textContent=data.receiving===true?'已收到 OBS 畫面。':data.receiving===false?'等待 OBS 推流。':'暫時無法確認直播來源狀態。';
        if(input?.action==='add')form.elements.key.value='';
      }catch(error){
        message.textContent=error.message;
      }finally{
        busy=false;
        controls();
      }
    }
    $('[data-relay-refresh]').onclick=()=>void run();
    $('[data-relay-close]').onclick=()=>{
      const button=rows.get(platform)?.button;
      setup.hidden=true;
      form.reset();
      controls();
      button?.focus();
    };
    profile.onsubmit=event=>{
      event.preventDefault();
      void run({action:'profile',platform,channel:profile.elements.channel.value});
    };
    source.onclick=()=>void run({action:'source'});
    form.onsubmit=event=>{
      event.preventDefault();
      void run({action:'add',platform,url:form.elements.server.value,key:form.elements.key.value});
    };
    start.onclick=()=>{
      const data=metadata();
      if(!data.title.trim()){message.textContent='請先填寫上方的直播標題。';return;}
      void run({action:'start',ids:selected(),...data});
    };
    stop.onclick=()=>void run({action:'stop'});
    $('[data-relay-copy]').onclick=async()=>{
      try{await navigator.clipboard.writeText(obsKey.value);message.textContent='已複製 OBS 串流金鑰。';}
      catch{message.textContent='無法複製金鑰。請用允許剪貼簿存取的瀏覽器。';}
    };
    $('[data-relay-hide]').onclick=()=>{
      obsServer.value=obsKey.value='';
      credentials.hidden=true;
    };
    return ()=>{panel.hidden=false;return run();};
  }

  window.addEventListener('resize',paintMini);
  window.visualViewport?.addEventListener('resize',()=>{fitPlayer();paintMini();});
  window.visualViewport?.addEventListener('scroll',fitPlayer);
  const sharedStore=new URLSearchParams(location.search).get('watch-live');
  window.addEventListener('DOMContentLoaded',monitorFollows,{once:true});
  window.addEventListener('hashchange',monitorFollows);
  if(sharedStore)window.addEventListener('DOMContentLoaded',async()=>{
    await refresh();
    const stream=get(sharedStore);
    if(stream)open(stream);
    else window.toast?.('這場直播目前未開播。');
  },{once:true});
  window.CoffeeLive=Object.freeze({get,open,watch,refresh,showActivitySlot,fillSlot,mountMerchant,mountMini,paintFollows,updateMini:paintMini,previewLiveLayout,previewLiveLobby,closeOrderButtonPreview});
})();

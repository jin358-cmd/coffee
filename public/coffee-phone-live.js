(() => {
  'use strict';
  const publishPattern=/^https:\/\/customer-[a-z0-9]+\.cloudflarestream\.com\/[A-Za-z0-9_-]+\/webRTC\/publish$/;

  function waitForPeer(peer,event,check,timeout){
    if(check())return Promise.resolve();
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>finish(Error('手機直播連線逾時。')),timeout);
      function finish(error){
        clearTimeout(timer);
        peer.removeEventListener(event,change);
        error?reject(error):resolve();
      }
      function change(){
        if(check())finish();
        else if(['failed','closed'].includes(peer.connectionState))finish(Error('手機直播連線中斷。'));
      }
      peer.addEventListener(event,change);
    });
  }

  function chat(store,room,host=false,{overlay=false,preview=false}={}){
    const panel=document.createElement(overlay?'section':'details');
    panel.className='coffee-live-chat';
    if(overlay)panel.setAttribute('aria-label','直播留言');
    panel.innerHTML=(overlay?'':'<summary>即時留言</summary>')+'<ol aria-label="即時留言紀錄" aria-live="polite" aria-relevant="additions text"></ol>'+
      '<form><input name="body" aria-label="直播留言" placeholder="'+(host?'回覆觀眾…':'向主播發問…')+
      '" maxlength="160" required autocomplete="off" enterkeyhint="send">'+
      (overlay?'<button type="submit" class="coffee-live-send" aria-label="送出直播留言" title="送出留言">'+
        '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="m22 2-8 20-4-8-8-4 20-8ZM10 14 22 2"/></svg></button>':
        '<button type="submit" class="btn primary" aria-label="送出直播留言">送出</button>')+'</form><p role="status"></p>';
    const form=panel.querySelector('form');
    const list=panel.querySelector('ol');
    if(preview){
      list.innerHTML='<li><strong>觀眾</strong> 今天有什麼推薦餐點？</li>';
      form.elements.body.readOnly=true;
      form.onsubmit=event=>event.preventDefault();
      return panel;
    }
    const status=panel.querySelector('[role=status]');
    const send=form.querySelector('button');
    const url='/api/coffee-live?'+new URLSearchParams({chat:store,room});
    let timer,pending=false,sending=false,lastId;
    async function update(input){
      if(input?sending:pending)return;
      if(input)sending=send.disabled=true;
      else pending=true;
      try{
        const response=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(5000),...(input?{
          method:'POST',headers:{'Content-Type':'application/json',...(host?{'X-Merchant-Store':store}:{})},body:JSON.stringify(input),
        }:{})});
        const data=await response.json();
        if(!response.ok)throw Error(data.error);
        const latest=data.messages.at(-1)?.id??0;
        if(lastId===undefined||latest>lastId){
          const newMessages=data.messages.filter(item=>lastId===undefined||item.id>lastId);
          lastId=latest;
          list.append(...newMessages.map(item=>{
            const row=document.createElement('li');
            const name=document.createElement('strong');
            name.textContent=item.name;
            row.append(name,' '+item.body);
            return row;
          }));
          while(list.childElementCount>30)list.firstElementChild.remove();
          list.scrollTop=list.scrollHeight;
        }
        if(input){
          if(form.elements.body.value===input.body)form.reset();
          status.textContent='已送出';
        }else if(!sending&&status.dataset.readError){
          status.textContent='';
          delete status.dataset.readError;
        }
      }catch(error){
        if(input||!sending){
          status.textContent=error.message||'留言暫時無法使用。';
          if(!input)status.dataset.readError='';
        }
      }
      finally{if(input)sending=send.disabled=false;else pending=false;}
    }
    function startPolling(){
      clearInterval(timer);
      if(!panel.isConnected||(!overlay&&!panel.open))return;
      void update();
      timer=setInterval(()=>{if(panel.isConnected)void update();else clearInterval(timer);},3500);
    }
    if(overlay)queueMicrotask(startPolling);
    else panel.ontoggle=startPolling;
    form.onsubmit=event=>{event.preventDefault();void update({body:form.elements.body.value});};
    return panel;
  }

  function mount(root,store,metadata,call,refresh,{guest=false}={}){
    const panel=root.querySelector('[data-live-phone]');
    const preview=panel.querySelector('video');
    const message=panel.querySelector('[data-phone-status]');
    const camera=panel.querySelector('[data-phone-preview]');
    const start=panel.querySelector('[data-phone-start]');
    const stop=panel.querySelector('[data-phone-stop]');
    const admin=root.closest('.ma-root');
    let configured=false,testMode=false,handoff=false,busy=false,live=false,closed=false;
    let media,peer,session,resource,heartbeat,frameTimer,messages,frameBusy=false;

    function controls(){
      camera.disabled=busy||live||handoff;
      camera.textContent=media?'關閉相機預覽':'開啟相機預覽';
      start.disabled=busy||(!configured&&!testMode)||!media||live||handoff;
      stop.hidden=!live&&!handoff;
      stop.disabled=busy;
    }

    function clearMedia(){
      media?.getTracks().forEach(track=>track.stop());
      preview.srcObject=null;
      preview.hidden=true;
      media=undefined;
    }

    async function disconnect({remote=false,keepalive=false}={}){
      const id=session,url=resource;
      clearInterval(heartbeat);
      clearInterval(frameTimer);
      messages?.remove();
      messages=undefined;
      live=false;
      session=resource=undefined;
      peer?.close();
      peer=undefined;
      if(url)void fetch(url,{method:'DELETE',keepalive,redirect:'error'}).catch(()=>{});
      if(id||remote)await call({action:'stop',session:id},keepalive);
      if(!keepalive)refresh();
    }

    function leave(){
      closed=true;
      observer.disconnect();
      window.removeEventListener('pagehide',leave);
      clearMedia();
      void disconnect({keepalive:true}).catch(()=>{});
    }
    const observer=new MutationObserver(()=>{if(!root.isConnected||admin?.hidden)leave();});
    if(admin)observer.observe(admin,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden']});
    root.addEventListener('close',leave,{once:true});
    window.addEventListener('pagehide',leave);

    camera.onclick=async()=>{
      if(media){clearMedia();controls();return;}
      if(!navigator.mediaDevices?.getUserMedia){
        message.textContent='請用支援相機的手機瀏覽器開啟測試站。';
        return;
      }
      busy=true;
      controls();
      try{
        const captured=await navigator.mediaDevices.getUserMedia({
          video:{facingMode:{ideal:'environment'},width:{ideal:540},height:{ideal:960},aspectRatio:{ideal:9/16},frameRate:{ideal:24,max:30}},audio:!testMode,
        });
        if(closed){captured.getTracks().forEach(track=>track.stop());return;}
        media=captured;
        preview.srcObject=media;
        preview.hidden=false;
        message.textContent=configured?'相機已就緒。填寫標題後即可開始。':testMode?'相機已就緒。可開始手機測試直播（僅畫面）。':'相機預覽已就緒。測試站尚未啟用手機推流。';
      }catch{message.textContent='無法開啟相機或麥克風，請確認已允許本站使用。';}
      finally{busy=false;controls();}
    };

    async function ended(text){
      busy=true;
      controls();
      try{
        await disconnect({remote:handoff});
        handoff=false;
        message.textContent=text;
      }catch{message.textContent='影片已停止傳送，站內直播提示會在連線逾時後消失。';}
      finally{clearMedia();busy=false;controls();}
    }

    start.onclick=async()=>{
      if(!media||(!configured&&!testMode)||busy)return;
      if(!preview.videoWidth){message.textContent='相機預覽還在載入，請稍後再開始。';return;}
      if(configured&&preview.videoWidth>=preview.videoHeight){message.textContent='請將手機轉直，確認預覽為直式後再開始直播。';return;}
      const data=metadata();
      if(!data.title.trim()){message.textContent='請先填寫直播標題。';return;}
      busy=true;
      controls();
      message.textContent='正在連接手機直播…';
      try{
        const pending=await call({action:'prepare',...data});
        session=pending.session;
        if(closed){await disconnect({keepalive:true});return;}
        if(pending.testMode){
          const running=await call({action:'start',session});
          live=true;
          messages=chat(store,running.room,!guest);
          panel.append(messages);
          const canvas=document.createElement('canvas');
          const sendFrame=async()=>{
            if(frameBusy||!live||!preview.videoWidth||!preview.videoHeight)return;
            frameBusy=true;
            try{
              canvas.width=320;
              canvas.height=Math.round(320*preview.videoHeight/preview.videoWidth);
              canvas.getContext('2d').drawImage(preview,0,0,canvas.width,canvas.height);
              await call({action:'frame',session,frame:canvas.toDataURL('image/jpeg',.42)});
            }catch{/* The next frame can retry. */}
            finally{frameBusy=false;}
          };
          void sendFrame();
          frameTimer=setInterval(()=>void sendFrame(),850);
          heartbeat=setInterval(()=>void call({action:'renew',session}).catch(()=>void ended('手機測試直播已結束。')),12000);
          message.textContent='手機測試直播中（目前只傳送畫面）。請保持頁面開啟。';
          refresh();
          return;
        }
        if(!guest&&!publishPattern.test(pending.publish))throw Error('手機推流網址無效。');
        const connection=new RTCPeerConnection({iceServers:[{urls:'stun:stun.cloudflare.com:3478'}]});
        peer=connection;
        for(const track of media.getTracks())connection.addTransceiver(track,{direction:'sendonly',streams:[media]});
        await connection.setLocalDescription(await connection.createOffer());
        await waitForPeer(connection,'icegatheringstatechange',()=>connection.iceGatheringState==='complete',7500);
        if(closed)return;
        let sdp;
        if(guest)sdp=(await call({action:'signal',session,sdp:connection.localDescription.sdp})).sdp;
        else{
          const response=await fetch(pending.publish,{method:'POST',headers:{'Content-Type':'application/sdp'},
            body:connection.localDescription.sdp,redirect:'error',signal:AbortSignal.timeout(8000)});
          if(!response.ok)throw Error('直播服務未接受手機畫面。');
          const location=response.headers.get('Location');
          if(location){
            const url=new URL(location,pending.publish);
            if(url.origin===new URL(pending.publish).origin)resource=url.href;
          }
          sdp=await response.text();
        }
        if(closed){await disconnect({keepalive:true});return;}
        await connection.setRemoteDescription({type:'answer',sdp});
        await waitForPeer(connection,'connectionstatechange',()=>connection.connectionState==='connected',9000);
        if(closed)return;
        const running=await call({action:'start',session});
        if(closed)return;
        live=true;
        messages=chat(store,running.room,!guest);
        panel.append(messages);
        message.textContent='手機直播中。請讓這個頁面保持開啟。';
        connection.onconnectionstatechange=()=>{
          if(live&&connection.connectionState==='failed')void ended('連線已中斷，請重新開啟相機。');
        };
        heartbeat=setInterval(()=>{
          if(connection.connectionState==='connected')void call({action:'renew',session}).catch(error=>{
            if(live&&(error.status===401||error.status===409))void ended('手機直播已結束。');
          });
        },12000);
        refresh();
      }catch(error){
        await disconnect().catch(()=>{});
        if(!closed)message.textContent=error.message;
      }finally{busy=false;controls();}
    };

    stop.onclick=()=>void ended('手機直播已結束。');
    return async()=>{
      panel.hidden=false;
      try{
        const state=await call();
        configured=state.configured;
        testMode=Boolean(state.testMode);
        handoff=state.handoff&&!live;
        message.textContent=handoff?'此店有一場手機直播。':configured||testMode?'先開啟相機預覽。':'本站尚未啟用手機推流，目前可測試相機預覽。';
      }catch(error){message.textContent=error.message;}
      controls();
    };
  }

  window.CoffeePhoneLive=Object.freeze({mount,chat});
})();

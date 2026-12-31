import {authorizeStore,readBody} from './merchant-payments/index.mjs';
import {operateRelay,relayConfig,relayReceiving,phonePublishUrl} from './coffee-live-relay.mjs';
import {guestLiveRequest,guestLiveStorage} from './coffee-guest-live.mjs';
import {liveCatalog,liveProduct,readLiveSelection} from './coffee-live-catalog.mjs';

const path='/api/coffee-live';
const videoIdPattern=/^[A-Za-z0-9_-]{11}$/;
const coverPattern=/^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/;
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
const fail=(error,status)=>reply({error},status);
const defaultCover='/photos/flat-white-afternoon-tea-carousel.webp';
const defaultRecord={title:'',videoId:'',cover:'',active:false,revision:0};
const channelHosts={
  youtube:['www.youtube.com','youtube.com','m.youtube.com'],
  facebook:['www.facebook.com','facebook.com','m.facebook.com'],
  instagram:['www.instagram.com','instagram.com'],
  tiktok:['www.tiktok.com','tiktok.com'],
};

function channelUrl(platform,value){
  if(!Object.hasOwn(channelHosts,platform)||typeof value!=='string'||value.length>240)return null;
  if(!value.trim())return '';
  try{
    const url=new URL(value.trim());
    if(url.protocol!=='https:'||!channelHosts[platform].includes(url.hostname)||url.username||url.password||url.port||url.pathname==='/')return null;
    url.hash='';
    return url.href;
  }catch{return null;}
}

function videoId(value){
  if(typeof value!=='string'||value.length>300)return '';
  try{
    const url=new URL(value.trim());
    if(url.protocol!=='https:'||url.username||url.password||url.port)return '';
    const host=url.hostname,segments=url.pathname.split('/').filter(Boolean);
    const id=host==='youtu.be'&&segments.length===1?segments[0]:
      ['www.youtube.com','youtube.com','m.youtube.com'].includes(host)?
        (url.pathname==='/watch'?url.searchParams.get('v'):segments.length===2&&['live','embed'].includes(segments[0])?segments[1]:''):'';
    return videoIdPattern.test(id||'')?id:'';
  }catch{return '';}
}

function coverBytes(cover){
  if(typeof cover!=='string'||cover.length>720000)return null;
  const matched=cover.match(coverPattern);
  if(!matched)return null;
  try{
    const bytes=Uint8Array.from(atob(matched[1]),character=>character.charCodeAt(0));
    return bytes[0]===255&&bytes[1]===216&&bytes.at(-2)===255&&bytes.at(-1)===217?bytes:null;
  }catch{return null;}
}

const storesFor=env=>Array.isArray(env.COFFEE_LIVE_STORES)?env.COFFEE_LIVE_STORES:[];
const liveObject=(env,store)=>env.COFFEE_ACTIVITIES.getByName('live:'+store.id);
const internal=(env,store,resource,options)=>liveObject(env,store).fetch('https://activity.internal/live/'+resource,options);
const phoneConfig=(env,store)=>relayConfig(env,{stream:store?.phoneStream});
const phoneAvailable=record=>record.source!=='phone'||record.phoneExpires>Date.now();
const chatRoom=record=>record.chatRoom??record.revision;
const viewerToken=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

export async function handleCoffeeLive(request,env,url){
  if(!env.COFFEE_ACTIVITIES||url.origin!==env.COFFEE_STAGE_ORIGIN||env.CHAOXI_STAGE_MODE!=='public_stage_fixture'){
    return fail('此站未開放直播。',404);
  }
  const stores=storesFor(env);
  if(url.searchParams.has('guest'))return guestLiveRequest(request,env,url,stores,(store,resource,options)=>internal(env,store,resource,options));
  if(url.searchParams.has('frames')){
    const store=stores.find(item=>item.id===url.searchParams.get('frames'));
    const room=url.searchParams.get('room');
    if(!store||request.method!=='GET'||!/^\d{1,10}$/.test(room||''))return fail('找不到直播畫面。',404);
    return internal(env,store,'frame?room='+room);
  }
  if(url.searchParams.has('viewers')){
    const store=stores.find(item=>item.id===url.searchParams.get('viewers'));
    const room=url.searchParams.get('room');
    if(!store||!/^(0|[1-9]\d{0,9})$/.test(room||'')||(room==='0'&&store!==stores[0]))return fail('找不到直播間。',404);
    if(request.method!=='POST')return fail('不支援此操作。',405);
    if(request.headers.get('Origin')!==url.origin||request.headers.get('Sec-Fetch-Site')==='cross-site')return fail('請在站內觀看直播。',403);
    const data=await readBody(request,{maxBytes:512}).catch(()=>null);
    const {viewer,connection,active}=data??{};
    if(typeof viewer!=='string'||!viewerToken.test(viewer)||typeof connection!=='string'||!viewerToken.test(connection)||
      typeof active!=='boolean')return fail('觀看狀態格式不正確。',422);
    const ip=request.headers.get('CF-Connecting-IP');
    if(ip&&env.COFFEE_ACTIVITY_RATE_LIMIT&&!(await env.COFFEE_ACTIVITY_RATE_LIMIT.limit({key:'live-viewers:'+ip+':'+viewer})).success){
      return fail('請稍候再試。',429);
    }
    return internal(env,store,'viewers?room='+room,{method:'POST',body:JSON.stringify({viewer,connection,active})});
  }
  if(url.searchParams.has('chat')){
    const store=stores.find(item=>item.id===url.searchParams.get('chat'));
    const room=url.searchParams.get('room');
    if(!store||!/^\d{1,10}$/.test(room||'')||(room==='0'&&store!==stores[0]))return fail('找不到直播聊天室。',404);
    if(request.method==='GET')return internal(env,store,'chat?room='+room);
    if(request.method!=='POST')return fail('不支援此操作。',405);
    if(request.headers.get('Origin')!==url.origin||request.headers.get('Sec-Fetch-Site')==='cross-site')return fail('請從本站留言。',403);
    const ip=request.headers.get('CF-Connecting-IP');
    if(ip&&env.COFFEE_ACTIVITY_RATE_LIMIT&&!(await env.COFFEE_ACTIVITY_RATE_LIMIT.limit({key:'live-chat:'+ip})).success){
      return fail('留言太頻繁，請稍候再試。',429);
    }
    const staff=request.headers.has('X-Merchant-Store');
    if(staff&&await authorizeStore(request,env)!==store.id)return fail('請以店家帳號重新登入。',403);
    const data=await readBody(request,{maxBytes:2048}).catch(()=>null);
    const body=typeof data?.body==='string'?data.body.trim():'';
    if(!body||body.length>160)return fail('留言需在 1 至 160 字之間。',422);
    return internal(env,store,'chat?room='+room,{method:'POST',body:JSON.stringify({body,name:staff?store.name:'觀眾'})});
  }
  if(request.headers.has('X-Merchant-Store')){
    if(!['GET','POST'].includes(request.method))return fail('不支援此操作。',405);
    if(request.method==='POST'&&(request.headers.get('Origin')!==url.origin||request.headers.get('Sec-Fetch-Site')==='cross-site')){
      return fail('請從本站操作。',403);
    }
    const id=await authorizeStore(request,env);
    if(typeof id!=='string')return fail('請先登入店家帳號。',id.status);
    const store=stores.find(item=>item.id===id);
    if(!store)return fail('此店未開放直播。',403);
    if(request.method==='GET'&&url.searchParams.has('catalog'))return reply(await liveCatalog(env,id));
    if(url.searchParams.has('phone')){
      const headers={'X-Live-Store':id};
      if(request.method==='GET')return internal(env,store,'phone',{headers});
      const limiter=env.COFFEE_ACTIVITY_RATE_LIMIT;
      const data=await readBody(request,{maxBytes:725000}).catch(()=>null);
      if(!['prepare','start','renew','stop','frame'].includes(data?.action))return fail('手機直播設定格式不正確。',422);
      if(data.action!=='frame'&&limiter&&!(await limiter.limit({key:'phone:'+id})).success)return fail('操作過於頻繁，請稍候再試。',429);
      if(data.action==='prepare'){
        data.title=typeof data.title==='string'?data.title.trim():'';
        if(!data.title||data.title.length>80||(data.cover!==''&&!coverBytes(data.cover)))return fail('請填寫直播標題並檢查封面。',422);
        const selection=await readLiveSelection(data,env,id);
        if(!selection)return fail('請選擇本店餐點及仍可領取的優惠券。',422);
        Object.assign(data,selection);
      }
      return internal(env,store,'phone',{method:'POST',headers,body:JSON.stringify(data)});
    }
    if(url.searchParams.has('relay')){
      if(request.method==='GET')return internal(env,store,'relay',{headers:{'X-Relay-Store':id}});
      const limiter=env.COFFEE_ACTIVITY_RATE_LIMIT;
      if(limiter&&!(await limiter.limit({key:'relay:'+id})).success)return fail('操作過於頻繁，請稍候再試。',429);
      const data=await readBody(request,{maxBytes:725000}).catch(()=>null);
      if(!['source','add','remove','start','stop','profile'].includes(data?.action))return fail('同步直播設定格式不正確。',422);
      if(data.action==='start'){
        data.title=typeof data.title==='string'?data.title.trim():'';
        if(!data.title||data.title.length>80||!Number.isSafeInteger(data.revision)||
          (data.cover!==''&&!coverBytes(data.cover)))return fail('請填寫直播標題並檢查封面。',422);
        if(!Array.isArray(data.ids)||data.ids.length>10)return fail('請選擇要同步的平台。',422);
        const selection=await readLiveSelection(data,env,id);
        if(!selection)return fail('請選擇本店餐點及仍可領取的優惠券。',422);
        Object.assign(data,selection);
      }
      return internal(env,store,'relay',{method:'POST',headers:{'X-Relay-Store':id},body:JSON.stringify(data)});
    }
    if(request.method==='GET')return internal(env,store,'settings');
    const limiter=env.COFFEE_ACTIVITY_RATE_LIMIT;
    if(limiter&&!(await limiter.limit({key:'live:'+id})).success)return fail('操作過於頻繁，請稍候再試。',429);
    const data=await readBody(request,{maxBytes:725000}).catch(()=>null);
    if(!['save','start','stop'].includes(data?.action)||!Number.isSafeInteger(data.revision)){
      return fail('直播設定格式不正確。',422);
    }
    if(data.action!=='stop'){
      const title=typeof data.title==='string'?data.title.trim():'';
      const id=videoId(data.url);
      if(!title||title.length>80||!id)return fail('請輸入直播標題和有效的 YouTube 影片或直播網址。',422);
      if(data.cover!==''&&!coverBytes(data.cover))return fail('封面圖片格式不正確或過大。',422);
      data.title=title;
      data.videoId=id;
      const selection=await readLiveSelection(data,env,store.id);
      if(!selection)return fail('請選擇本店餐點及仍可領取的優惠券。',422);
      Object.assign(data,selection);
    }
    return internal(env,store,'settings',{method:'POST',body:JSON.stringify(data)});
  }
  if(request.method!=='GET')return fail('不支援此操作。',405);
  const cover=url.searchParams.get('cover');
  if(cover){
    const store=stores.find(item=>item.id===cover);
    const revision=url.searchParams.get('v');
    return store&&/^\d+$/.test(revision||'')?internal(env,store,'cover?v='+revision):fail('找不到封面。',404);
  }
  if(url.searchParams.get('demo')==='1'){
    return reply({streams:stores.slice(0,1).map(store=>({store:store.id,storeName:store.name,title:'嘉恩咖啡午後直播示範',
      cover:defaultCover,demo:true,room:0,video:'/media/coffee-live-demo.mp4',
      product:liveProduct(store.id,'butter-croissant'),couponId:'test-dish'}))});
  }
  const results=await Promise.all(stores.map(async store=>{
    const result=await internal(env,store,'public');
    if(!result.ok)throw Error('live_unavailable');
    const data=await result.json();
    if(!data.active)return null;
    const phone=data.source==='phone'?phoneConfig(env,store):null;
    if(data.source==='phone'&&!phone&&!data.phoneTest)return null;
    const relay=data.source==='relay'?relayConfig(env,store):null;
    if(data.source==='relay'&&(!relay||!await relayReceiving(relay).catch(()=>false)))return null;
    return {store:store.id,storeName:store.name,title:data.title,room:data.room,
      product:liveProduct(store.id,data.productId),couponId:data.couponId||undefined,
      ...(data.source==='phone'&&data.phoneTest?{testFrames:true,portrait:true}:relay||phone?{playerUrl:(relay||phone).video+'/iframe',...(phone?{portrait:true}:{})}:{videoId:data.videoId}),
      cover:data.hasCover?path+'?cover='+encodeURIComponent(store.id)+'&v='+data.revision:defaultCover};
  }));
  return reply({streams:results.filter(Boolean)});
}

export async function liveStorage(request,storage,env){
  const url=new URL(request.url),sql=storage.sql;
  sql.exec('CREATE TABLE IF NOT EXISTS live_settings (id INTEGER PRIMARY KEY CHECK(id=1), data TEXT NOT NULL)');
  const read=()=>JSON.parse(sql.exec('SELECT data FROM live_settings WHERE id=1').toArray()[0]?.data??'null')??defaultRecord;
  const write=record=>sql.exec('INSERT INTO live_settings VALUES(1,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data',JSON.stringify(record));
  if(url.pathname==='/live/guests'){
    const store=storesFor(env).find(item=>item.id===request.headers.get('X-Live-Store'));
    return guestLiveStorage(request,{sql,read,write,env,store,config:phoneConfig(env,store),videoId});
  }
  if(url.pathname==='/live/viewers'){
    const record=read();
    const room=url.searchParams.get('room');
    if(room!=='0'&&(!record.active||!phoneAvailable(record)||String(chatRoom(record))!==room))return fail('直播已結束。',404);
    const {viewer,connection,active}=await request.json();
    sql.exec('CREATE TABLE IF NOT EXISTS live_viewers (room INTEGER NOT NULL, connection TEXT NOT NULL, viewer TEXT NOT NULL, expires INTEGER NOT NULL, PRIMARY KEY (room,connection))');
    const now=Date.now();
    sql.exec('DELETE FROM live_viewers WHERE expires<=?',now);
    if(active){
      sql.exec('INSERT INTO live_viewers VALUES(?,?,?,?) ON CONFLICT(room,connection) DO UPDATE SET expires=excluded.expires',
        Number(room),connection,viewer,now+32000);
    }else{
      sql.exec('DELETE FROM live_viewers WHERE room=? AND connection=? AND viewer=?',Number(room),connection,viewer);
    }
    return reply({online:sql.exec('SELECT COUNT(DISTINCT viewer) AS total FROM live_viewers WHERE room=?',Number(room)).toArray()[0].total});
  }
  if(url.pathname==='/live/chat'){
    const record=read();
    const room=url.searchParams.get('room');
    const demo=room==='0';
    if(!demo&&(!record.active||!phoneAvailable(record)||String(chatRoom(record))!==room)){
      return fail('聊天室已關閉。',404);
    }
    sql.exec('CREATE TABLE IF NOT EXISTS live_chat (id INTEGER PRIMARY KEY AUTOINCREMENT, room INTEGER NOT NULL, name TEXT NOT NULL, body TEXT NOT NULL)');
    if(request.method==='POST'){
      const data=await request.json();
      sql.exec('INSERT INTO live_chat (room,name,body) VALUES (?,?,?)',Number(room),data.name,data.body);
      sql.exec('DELETE FROM live_chat WHERE (room=0)=? AND id IN (SELECT id FROM live_chat WHERE (room=0)=? ORDER BY id DESC LIMIT -1 OFFSET 100)',Number(demo),Number(demo));
    }
    return reply({messages:sql.exec('SELECT id,name,body FROM live_chat WHERE room=? ORDER BY id DESC LIMIT 30',Number(room)).toArray().reverse()});
  }
  if(url.pathname==='/live/phone'){
    const store=storesFor(env).find(item=>item.id===request.headers.get('X-Live-Store'));
    const config=phoneConfig(env,store);
    const testMode=!config&&env.CHAOXI_STAGE_MODE==='public_stage_fixture';
    const previous=read();
    if(request.method==='GET')return reply({configured:!!config,testMode,handoff:previous.source==='phone'&&!previous.phoneGuest&&!!previous.phoneSession&&phoneAvailable(previous)});
    const data=await request.json();
    if(data.action==='prepare'){
      if(!config&&!testMode)return fail('本站尚未啟用手機推流。',503);
      if((previous.active&&phoneAvailable(previous))||(previous.source==='phone'&&previous.phoneSession&&phoneAvailable(previous))){
        return fail('已有直播或正在連接。請先結束前一場。',409);
      }
      const publish=config?await phonePublishUrl(config):undefined;
      const session=crypto.randomUUID();
      write({...previous,title:data.title,cover:data.cover,source:'phone',phoneTest:testMode,active:false,
        productId:data.productId,couponId:data.couponId,
        phoneSession:session,phoneGuest:null,phoneExpires:Date.now()+45000,revision:previous.revision+1,chatRoom:previous.revision+1});
      return reply({publish,session,testMode});
    }
    if(previous.source!=='phone'||previous.phoneGuest||!previous.phoneSession||
      (data.action==='stop'?data.session&&previous.phoneSession!==data.session:previous.phoneSession!==data.session||!phoneAvailable(previous))){
      return fail('此手機直播已結束。',409);
    }
    if(data.action==='frame'&&(!previous.phoneTest||!previous.active))return fail('直播尚未開始。',409);
    if(data.action==='start'||data.action==='renew'){
      write({...previous,active:data.action==='start'||previous.active,phoneExpires:Date.now()+45000});
    }else if(data.action==='frame'&&previous.phoneTest&&previous.active){
      if(typeof data.frame!=='string'||data.frame.length>90000||!/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/=]+$/.test(data.frame))return fail('直播畫面格式不正確。',422);
      sql.exec('CREATE TABLE IF NOT EXISTS live_test_frame (room INTEGER PRIMARY KEY, frame TEXT NOT NULL, received INTEGER NOT NULL)');
      const now=Date.now();
      const prior=sql.exec('SELECT received FROM live_test_frame WHERE room=?',previous.revision).toArray()[0];
      if(prior&&now-prior.received<350)return fail('畫面更新過於頻繁。',429);
      sql.exec('INSERT INTO live_test_frame VALUES(?,?,?) ON CONFLICT(room) DO UPDATE SET frame=excluded.frame,received=excluded.received',previous.revision,data.frame,now);
    }else if(data.action==='stop'){
      if(previous.phoneTest){
        sql.exec('CREATE TABLE IF NOT EXISTS live_test_frame (room INTEGER PRIMARY KEY, frame TEXT NOT NULL, received INTEGER NOT NULL)');
        sql.exec('DELETE FROM live_test_frame WHERE room=?',previous.revision);
      }
      write({...previous,active:false,phoneSession:null,phoneExpires:0,revision:previous.revision+1});
    }
    return reply({ok:true,...(data.action==='start'?{room:previous.revision}:{})});
  }
  if(url.pathname==='/live/frame'&&request.method==='GET'){
    const record=read(),room=url.searchParams.get('room');
    if(!record.active||!record.phoneTest||!phoneAvailable(record)||String(chatRoom(record))!==room)return fail('直播已結束。',404);
    sql.exec('CREATE TABLE IF NOT EXISTS live_test_frame (room INTEGER PRIMARY KEY, frame TEXT NOT NULL, received INTEGER NOT NULL)');
    const latest=sql.exec('SELECT frame,received FROM live_test_frame WHERE room=?',Number(room)).toArray()[0];
    return reply(latest?{frame:latest.frame,at:latest.received}:{frame:null});
  }
  if(url.pathname==='/live/relay'){
    const store=storesFor(env).find(item=>item.id===request.headers.get('X-Relay-Store'));
    if(!store)return fail('此店未開放直播。',403);
    const data=request.method==='GET'?{action:'list'}:await request.json();
    sql.exec('CREATE TABLE IF NOT EXISTS live_platform_profiles (platform TEXT PRIMARY KEY, channel TEXT NOT NULL)');
    if(data.action==='profile'){
      const channel=channelUrl(data.platform,data.channel);
      if(channel===null)return fail('請填入該平台的公開頻道網址。',422);
      if(channel)sql.exec('INSERT INTO live_platform_profiles VALUES(?,?) ON CONFLICT(platform) DO UPDATE SET channel=excluded.channel',data.platform,channel);
      else sql.exec('DELETE FROM live_platform_profiles WHERE platform=?',data.platform);
      return reply({channel});
    }
    const config=relayConfig(env,store);
    const profiles=()=>Object.fromEntries(sql.exec('SELECT platform,channel FROM live_platform_profiles').toArray().map(({platform,channel})=>[platform,channel]));
    const available=store.syncPlatforms??Object.keys(channelHosts);
    if(!config)return request.method==='GET'?reply({configured:false,profiles:profiles(),available}):fail('本站尚未啟用推流服務。',503);
    const previous=read();
    if(data.action==='start'&&previous.source==='phone'&&previous.phoneSession&&phoneAvailable(previous))return fail('請先結束手機直播。',409);
    if(data.action==='start'&&data.revision!==previous.revision)return fail('直播設定已更新，請重新載入。',409);
    const result=await operateRelay(config,data);
    if(result.error)return fail(result.error,result.status);
    if(data.action==='start'){
      write({...previous,title:data.title,cover:data.cover,productId:data.productId,couponId:data.couponId,
        active:true,source:'relay',revision:previous.revision+1,chatRoom:previous.revision+1});
    }else if(data.action==='stop'&&previous.active&&previous.source==='relay'){
      write({...previous,active:false,revision:previous.revision+1});
    }
    if(data.action==='start'||data.action==='stop')result.record=read();
    if(data.action==='list')Object.assign(result,{profiles:profiles(),available});
    return reply(result);
  }
  if(request.method==='GET'){
    const record=read();
    switch(url.pathname){
      case '/live/settings':{
        const {phoneSession,phoneGuest,phoneExpires,...settings}=record;
        return reply({...settings,active:settings.active&&phoneAvailable(record)});
      }
      case '/live/public':return reply(record.active&&phoneAvailable(record)?{active:true,title:record.title,videoId:record.videoId,
        productId:record.productId,couponId:record.couponId,source:record.source,phoneTest:record.source==='phone'&&!!record.phoneTest,revision:record.revision,room:chatRoom(record),hasCover:!!record.cover}:{active:false});
      case '/live/cover':{
        const bytes=record.active&&phoneAvailable(record)&&String(record.revision)===url.searchParams.get('v')?coverBytes(record.cover):null;
        return bytes?new Response(bytes,{headers:{'Content-Type':'image/jpeg','Cache-Control':'public, max-age=300',
          'X-Content-Type-Options':'nosniff'}}):fail('找不到封面。',404);
      }
    }
  }
  if(request.method!=='POST'||url.pathname!=='/live/settings')return fail('不支援此操作。',405);
  const data=await request.json();
  return storage.transactionSync(()=>{
    const previous=read();
    if(data.revision!==previous.revision)return fail('設定已在另一個頁面更新，請重新載入再編輯。',409);
    if(previous.active&&previous.source==='relay')return fail('請在「多平台同步」結束這場直播。',409);
    if(previous.source==='phone'&&previous.phoneSession&&phoneAvailable(previous))return fail('請先結束手機直播。',409);
    const next=data.action==='stop'?{...previous,active:false}:{title:data.title,videoId:data.videoId,
      cover:data.cover,productId:data.productId,couponId:data.couponId,active:data.action==='start'||previous.active};
    next.revision=previous.revision+1;
    if(next.active)next.chatRoom=data.action==='start'||data.videoId!==previous.videoId?next.revision:chatRoom(previous);
    write(next);
    return reply(next);
  });
}

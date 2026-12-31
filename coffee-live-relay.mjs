const streamId=/^[0-9a-f]{32}$/i;
const customerHost=/^customer-[a-z0-9]+\.cloudflarestream\.com$/;
const launchPlatforms=new Set(['youtube','facebook','instagram','tiktok']);
const platformHosts={
  youtube:/^(?:[a-z0-9-]+\.)?rtmps?\.youtube\.com$/,
  instagram:/^live-upload(?:-[a-z0-9-]+)?\.instagram\.com$/,
  facebook:/^live-api(?:-s)?\.facebook\.com$/,
  tiktok:/^(?:push|ingest)[a-z0-9.-]*\.(?:tiktok\.com|tiktokcdn\.com|tiktokv\.com)$/,
  douyin:/^(?:push|ingest)[a-z0-9.-]*\.(?:douyin\.com|douyincdn\.com|bytecdn\.cn)$/,
  twitch:/^(?:[a-z0-9-]+\.)?contribute\.live-video\.net$|^live(?:-[a-z0-9-]+)?\.twitch\.tv$/,
};

export function relayConfig(env,store){
  const input=store?.stream;
  if(!streamId.test(env.COFFEE_STREAM_ACCOUNT||'')||!env.COFFEE_STREAM_TOKEN||
    !streamId.test(input?.id||'')||!customerHost.test(input?.host||''))return null;
  return {
    api:`https://api.cloudflare.com/client/v4/accounts/${env.COFFEE_STREAM_ACCOUNT}/stream/live_inputs/${input.id}`,
    video:`https://${input.host}/${input.id}`,
    token:env.COFFEE_STREAM_TOKEN,
    extraHosts:new Set(input.extraHosts||[]),
    platforms:new Set(Array.isArray(store.syncPlatforms)?store.syncPlatforms.filter(id=>launchPlatforms.has(id)):launchPlatforms),
  };
}

function ingestURL(value){
  if(typeof value!=='string'||value.length>300||/\s/.test(value))return null;
  try{
    const url=new URL(value);
    if(!['rtmp:','rtmps:'].includes(url.protocol)||url.username||url.password||url.hash||url.search||
      (url.port&&!['1935','443'].includes(url.port))||!url.pathname)return null;
    return url;
  }catch{return null;}
}

function platformFor(url,config){
  const host=url.hostname.toLowerCase();
  return Object.keys(platformHosts).find(platform=>platformHosts[platform].test(host))||
    (config.extraHosts.has(host)?'other':null);
}

async function streamApi(config,suffix='',method='GET',data){
  const response=await fetch(config.api+suffix,{
    method,redirect:'error',signal:AbortSignal.timeout(4500),
    headers:{Authorization:'Bearer '+config.token,...(data?{'Content-Type':'application/json'}:{})},
    ...(data?{body:JSON.stringify(data)}:{}),
  });
  const result=response.status!==204?await response.json():{success:true};
  if(!response.ok||!result.success)throw Error('stream_request_failed');
  return result.result;
}

export async function relayReceiving(config){
  const response=await fetch(config.video+'/lifecycle',{
    cache:'no-store',redirect:'error',signal:AbortSignal.timeout(3000),
  });
  if(!response.ok)throw Error('stream_status_unavailable');
  return (await response.json()).status==='live';
}

export async function phonePublishUrl(config){
  const url=new URL((await streamApi(config))?.webRTC?.url);
  if(url.origin!==new URL(config.video).origin||!/^\/[a-zA-Z0-9_-]{32,160}\/webRTC\/publish$/.test(url.pathname)||
    url.search||url.hash||url.username||url.password)throw Error('phone_input_unavailable');
  return url.href;
}

async function outputs(config){
  const list=await streamApi(config,'/outputs');
  if(!Array.isArray(list))throw Error('stream_outputs_unavailable');
  return list.flatMap(item=>{
    const url=ingestURL(item.url);
    const platform=url&&platformFor(url,config);
    if(!streamId.test(item.uid||'')||!platform)return [];
    return [{id:item.uid,platform,host:url.hostname,enabled:item.enabled!==false,
      selectable:config.platforms.has(platform)}];
  });
}

const decision=(error,status)=>({error,status});

export async function operateRelay(config,data){
  if(!config)return {configured:false,outputs:[],receiving:false};
  if(data.action==='source'){
    const input=(await streamApi(config))?.rtmps;
    const server=ingestURL(input?.url);
    if(server?.protocol!=='rtmps:'||typeof input.streamKey!=='string'||!input.streamKey)throw Error('stream_input_unavailable');
    return {server:server.href,key:input.streamKey};
  }
  const list=await outputs(config);
  switch(data.action){
    case 'list':return {configured:true,outputs:list,receiving:await relayReceiving(config).catch(()=>null)};
    case 'add':{
      if(!config.platforms.has(data.platform))return decision('目前尚未開放這個同步平台。',422);
      if(list.length>=10)return decision('最多可設定 10 個同步平台。',409);
      const url=ingestURL(typeof data.url==='string'?data.url.trim():data.url);
      const key=typeof data.key==='string'?data.key.trim():'';
      if(!url||platformFor(url,config)!==data.platform||!/^[\x21-\x7e]{1,1024}$/.test(key)){
        return decision('請填入所選平台提供的 RTMP 或 RTMPS 伺服器及串流金鑰。',422);
      }
      await streamApi(config,'/outputs','POST',{url:url.href,streamKey:key,enabled:false});
      return {configured:true,outputs:await outputs(config)};
    }
    case 'remove':{
      const match=list.find(item=>item.id===data.id);
      if(!match)return decision('找不到這個同步平台。',404);
      if(match.enabled)return decision('請先結束同步，再移除平台。',409);
      await streamApi(config,'/outputs/'+match.id,'DELETE');
      return {configured:true,outputs:await outputs(config)};
    }
    case 'start':
    case 'stop':{
      const selected=new Set(data.action==='start'&&Array.isArray(data.ids)?data.ids:[]);
      if(data.action==='start'){
        if(!selected.size||[...selected].some(id=>!list.some(output=>output.id===id&&output.selectable)))return decision('請選擇已開放的同步平台。',422);
        if(!await relayReceiving(config))return decision('尚未收到畫面。請先在 OBS 啟動推流，再重新試一次。',409);
      }
      const changes=list.filter(output=>output.enabled!==selected.has(output.id));
      const results=await Promise.allSettled(changes.map(output=>
        streamApi(config,'/outputs/'+output.id,'PUT',{enabled:selected.has(output.id)})));
      if(results.some(result=>result.status==='rejected')){
        if(data.action==='start'){
          await Promise.allSettled(list.map(output=>streamApi(config,'/outputs/'+output.id,'PUT',{enabled:false})));
        }
        return decision('有平台未能更新。請重新整理狀態，並確認所有平台是否已停止同步。',502);
      }
      return {configured:true,outputs:list.map(output=>({...output,enabled:selected.has(output.id)}))};
    }
    default:return decision('不支援此操作。',422);
  }
}

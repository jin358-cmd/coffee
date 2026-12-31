import coffee from './worker.mjs';
import {readBody} from './merchant-payments/index.mjs';
import {clearLineMemberCookie,lineMemberCookie,lineSettings,readLineMember} from './line-member-session.mjs';
export {ChaoxiStageAttempts,CoffeeActivityStore,CoffeeRewardsStore,MerchantPaymentStore} from './worker.mjs';

const noStore={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const json=(data,status=200,headers={})=>Response.json(data,{status,headers:{...noStore,...headers}});

async function login(request,env,url){
  if(request.method!=='POST')return json({error:'此操作需要 POST。'},405);
  if(request.headers.get('Origin')!==url.origin)return json({error:'請從嘉恩咖啡 LINE 測試站操作。'},403);
  const input=await readBody(request,{maxBytes:8192}).catch(()=>null);
  if(input?.action==='logout')return json({signedIn:false},200,{'Set-Cookie':clearLineMemberCookie()});
  const settings=lineSettings(env);
  if(!settings)return json({error:'LINE 測試入口還未登錄。'},503);
  const token=input?.idToken;
  if(typeof token!=='string'||token.length<20||token.length>8000)return json({error:'找不到 LINE 登入憑證。'},422);
  let response;
  try{
    response=await fetch('https://api.line.me/oauth2/v2.1/verify',{
      method:'POST',body:new URLSearchParams({id_token:token,client_id:settings.channel}),
      signal:AbortSignal.timeout(8000),
    });
  }catch{return json({error:'暫時無法查證 LINE 登入，請稍後重試。'},503);}
  if(response.status>=500||response.status===429)return json({error:'暫時無法查證 LINE 登入，請稍後重試。'},503);
  const profile=await response.json().catch(()=>null);
  if(!response.ok||profile?.iss!=='https://access.line.me'||profile.aud!==settings.channel||
    !Number.isSafeInteger(profile.exp)||profile.exp<=Math.floor(Date.now()/1000)||
    typeof profile.sub!=='string'||! /^[A-Za-z0-9_-]{12,100}$/.test(profile.sub)){
    return json({error:'LINE 登入憑證無效，請重新開啟 LINE 測試入口。'},401);
  }
  return json({signedIn:true},200,{'Set-Cookie':lineMemberCookie(settings,profile.sub)});
}

async function orderingPage(request,env,url){
  const response=await env.ASSETS.fetch(new Request(new URL('/',url),{method:request.method}));
  if(!response.ok||request.method==='HEAD')return response;
  const boot='<base href="/"><script>window.COFFEE_LINE_TEST=true;window.COFFEE_LINE_SIGNED_IN='+
    Boolean(readLineMember(request,env))+';</script>';
  const headers=new Headers(response.headers);
  headers.set('Cache-Control','no-store');
  headers.delete('Content-Length');
  headers.delete('ETag');
  return new HTMLRewriter().on('head',{element(head){head.prepend(boot,{html:true});}})
    .transform(new Response(response.body,{status:response.status,headers}));
}

export default {
  async fetch(request,env,ctx){
    const url=new URL(request.url);
    if(url.pathname==='/api/line-mini/config'&&request.method==='GET'){
      return json({liffId:lineSettings(env)?.id||null,signedIn:Boolean(readLineMember(request,env))});
    }
    if(url.pathname==='/api/line-mini/session')return login(request,env,url);
    if(url.pathname==='/line'||url.pathname==='/'||url.pathname==='/index.html'){
      url.pathname='/line/';
      return Response.redirect(url.href,302);
    }
    if(url.pathname==='/line/'){
      return env.ASSETS.fetch(new Request(new URL('/line-test-entry.html',url),{method:request.method}));
    }
    if(url.pathname==='/line/map'){
      url.pathname='/line/menu';
      url.searchParams.delete('table');
      url.searchParams.set('view','nearby');
      return Response.redirect(url.href,302);
    }
    if(url.pathname==='/line/menu')return orderingPage(request,env,url);
    if(url.pathname==='/download-app'||url.pathname.startsWith('/downloads/'))return json({error:'找不到頁面。'},404);
    return coffee.fetch(request,env,ctx);
  },
};

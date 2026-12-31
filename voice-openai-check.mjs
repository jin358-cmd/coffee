// Official endpoint: https://developers.openai.com/api/reference/resources/realtime/subresources/client_secrets/methods/create
// Creates only a credential, never starts a call or sends audio. TTL is the minimum 10 seconds.
// Best-effort abuse control only: one isolate, not an account-wide/global quota.
export function createOpenAICheckHandler({now=Date.now,upstream=(...args)=>fetch(...args)}={}){
 let attempts=[];
 const headers={'Cache-Control':'no-store','Content-Type':'application/json','X-Content-Type-Options':'nosniff'};
 const reply=(status,code,extra={})=>Response.json({status:code,scope:'server-to-openai-only',rateLimitScope:'local-isolate'}, {status,headers:{...headers,...extra}});
 return async function check(request,env){
  if(request.method!=='POST')return reply(405,'method_not_allowed',{Allow:'POST'});
  if(request.headers.get('Origin')!==new URL(request.url).origin||request.headers.get('Sec-Fetch-Site')==='cross-site')return reply(403,'origin_denied');
  if(!env.CHAOXI_VOICE_TEST_TOKEN)return reply(503,'not_configured');
  if(request.headers.get('Authorization')!=='Bearer '+env.CHAOXI_VOICE_TEST_TOKEN)return reply(401,'invalid_passcode');
  if(!env.OPENAI_API_KEY)return reply(503,'not_configured');
  const t=now();attempts=attempts.filter(at=>t-at<60000);
  if(attempts.length>=1)return reply(429,'check_rate_limited',{'Retry-After':String(Math.max(1,Math.ceil((60000-(t-attempts[0]))/1000)))});
  attempts.push(t); // Reserve before awaiting, including failed checks.
  try{
   const response=await upstream('https://api.openai.com/v1/realtime/client_secrets',{method:'POST',redirect:'error',headers:{Authorization:'Bearer '+env.OPENAI_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({expires_after:{anchor:'created_at',seconds:10},session:{type:'realtime',model:env.CHAOXI_REALTIME_MODEL||'gpt-realtime-2.1'}}),signal:AbortSignal.timeout(12000)});
   if(!response.ok){await response.body?.cancel();return reply(502,response.status===401?'provider_authentication_failed':response.status===403?'provider_permission_denied':response.status===429?'provider_rate_limited':response.status===400?'provider_request_rejected':'provider_unavailable');}
   // Inspect only the expected bounded credential response, then discard it. Never relay it.
   const reader=response.body?.getReader();if(!reader)return reply(502,'missing_ephemeral_token');
   let text='',size=0;const decoder=new TextDecoder();
   while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>65536){await reader.cancel();return reply(502,'invalid_provider_response');}text+=decoder.decode(value,{stream:true});}
   text+=decoder.decode();let value;try{({value}=JSON.parse(text));}catch{return reply(502,'invalid_provider_response');}
   const valid=typeof value==='string'&&value.length>0;text='';value=undefined;
   return valid?reply(200,'ok'):reply(502,'missing_ephemeral_token');
  }catch(error){return reply(502,error?.name==='TimeoutError'||error?.name==='AbortError'?'provider_timeout':'provider_connection_failed');}
 };
}

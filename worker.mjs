import {dispatchFiles} from './dispatch-assets.mjs';
import {handleCoffeeCoupons} from './coffee-coupons.mjs';
import {stageDashboardLayout} from './stage-dashboard-layout.mjs';
import {stageReportLocalOrders} from './stage-report-local-orders.mjs';
import {handleCoffeeRewards} from './coffee-rewards.mjs';
import {handleCoffeeAccounts} from './coffee-accounts.mjs';
export {CoffeeAccounts} from './coffee-accounts.mjs';
export {CoffeeRewardsStore} from './coffee-rewards.mjs';
import {handleCodeBackupStatus} from './code-backup-status.mjs';
import {ulsPublication,publishedUlsPage} from './uls-publication.mjs';
export {CoffeeUlsReleases} from './uls-publication.mjs';
import {handleCoffeeActivity} from './coffee-activity-store.mjs';
import {handleCoffeeLive} from './coffee-live.mjs';
export {CoffeeActivityStore} from './coffee-activity-store.mjs';
import {handlePaymentOnboarding,merchantSessionEndpoint} from './merchant-payments/index.mjs';
export {MerchantPaymentStore} from './merchant-payments/index.mjs';
import {stageWalletSim} from './stage-wallet-sim.mjs';
import {stageMenuPreview} from './stage-menu-preview.mjs';
import {stageCash} from './stage-cash.mjs';
import {stageDeliveryDemo} from './stage-delivery-demo.mjs';
import {stageProviderAdmin} from './stage-provider-admin.mjs';
import {stageLinePay} from './stage-line-pay.mjs';
import {stageFirstBank} from './stage-firstbank.mjs';
import {stageSinopac} from './stage-sinopac.mjs';
import {stageEcpayTwqr} from './stage-ecpay-twqr.mjs';
import {stageInvoiceReadiness} from './stage-invoice-readiness.mjs';
import {stageElectronicHistory} from './stage-electronic-history.mjs';
import {stagePayments} from './stage-payments.mjs';
export {ChaoxiStageAttempts} from './stage-attempts.mjs';
import {createOpenAICheckHandler} from './voice-openai-check.mjs';
import {createOpenAIVoicePreviewHandler} from './voice-openai-preview.mjs';
const checkOpenAI=createOpenAICheckHandler();
const previewOpenAI=createOpenAIVoicePreviewHandler();
import {createGrokCheckHandler} from './voice-grok-check.mjs';
const checkGrok=createGrokCheckHandler();
import { DEFAULT_VOICE, isVoice, voiceSessionConfig } from './public/voice/voice-catalog.mjs';
import { restaurantInstructions } from './public/voice/restaurant-dialog.mjs';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    if(path.startsWith('/api/dispatch/')||path==='/api/courier/')return dispatchAsset(path);
    if(path==='/api/coffee-coupons')return handleCoffeeCoupons(request,env,url);
    if(path==='/api/coffee-rewards')return handleCoffeeRewards(request,env,url);
    if(path==='/api/coffee-accounts')return handleCoffeeAccounts(request,env,url);
    if(path==='/api/code-backup/status')return handleCodeBackupStatus(request,env);
    if(path.startsWith('/api/uls-publish'))return ulsPublication(request,env,url);
    if(path==='/'||path==='/index.html')return dispatchHome(await publishedUlsPage(request,env));
    if (path.startsWith('/api/coffee-activities/')) return handleCoffeeActivity(request, env, url);
    if(path==='/api/coffee-live')return handleCoffeeLive(request,env,url).catch(()=>
      Response.json({error:'直播服務暫時無法使用。'},{status:503,headers:{'Cache-Control':'no-store'}}));
    if(path.startsWith('/api/payments/')){
      const reportLocalOrders=await stageReportLocalOrders(request,env);
      if(reportLocalOrders)return reportLocalOrders;
      const dashboardLayout=await stageDashboardLayout(request,env);
      if(dashboardLayout)return dashboardLayout;
      const invoiceReadiness=await stageInvoiceReadiness(request,env);
      if(invoiceReadiness)return invoiceReadiness;
      const ecpayTwqr=await stageEcpayTwqr(request,env);
      if(ecpayTwqr)return ecpayTwqr;
      if(path===merchantSessionEndpoint||path==='/api/payments/onboarding'||path==='/api/payments/onboarding/password'||path.startsWith('/api/payments/sinopac-sandbox/'))
        return handlePaymentOnboarding(request,env);
      const linePay=await stageLinePay(request,env);
      if(linePay)return linePay;
      const firstBank=await stageFirstBank(request,env);
      if(firstBank)return firstBank;
      const sinopac=await stageSinopac(request,env);
      if(sinopac)return sinopac;
      const history=await stageElectronicHistory(request,env);
      if(history)return history;
      const simulation=await stageWalletSim(request,env);
      if(simulation)return simulation;
      const preview=await stageMenuPreview(request,env);
      if(preview)return preview;
      const deliveryDemo=await stageDeliveryDemo(request,env);
      if(deliveryDemo)return deliveryDemo;
      const cash=await stageCash(request,env);
      if(cash)return cash;
      const settings=await stageProviderAdmin(request,env);
      return settings||stagePayments(request,env);
    }
    if(path==='/api/voice-openai-check')return checkOpenAI(request,env);
    if(path==='/api/voice-openai-preview')return previewOpenAI(request,env);
    if(path==='/api/voice-grok-check')return checkGrok(request,env);
    const openai = path === '/api/voice-openai';
    if (!openai && path !== '/api/voice-grok') return env.ASSETS.fetch(request);
    const headers = { 'Cache-Control': 'no-store' };
    const fail = (status, message) => new Response(message, { status, headers });
    if (request.method !== 'POST') {
      headers.Allow = 'POST';
      return fail(405, 'POST required');
    }
    const origin = request.headers.get('Origin');
    if (origin && origin !== new URL(request.url).origin) return fail(403, 'Cross-origin voice request denied');
    if (request.headers.get('Sec-Fetch-Site') === 'cross-site') return fail(403, 'Cross-site voice request denied');
    const key = openai ? env.OPENAI_API_KEY : env.XAI_API_KEY;
    if (!key || !env.CHAOXI_VOICE_TEST_TOKEN) return fail(503, '語音測試尚未設定');
    if (request.headers.get('Authorization') !== 'Bearer ' + env.CHAOXI_VOICE_TEST_TOKEN) {
      return fail(401, '測試通行碼無效');
    }
    const provider = openai ? 'openai' : 'grok';
    const voice = new URL(request.url).searchParams.get('voice') ?? DEFAULT_VOICE[provider];
    if (!isVoice(provider, voice)) return fail(400, '此供應商不支援所選聲音');
    const upstreamHeaders = { Authorization: 'Bearer ' + key };
    let endpoint = 'https://api.x.ai/v1/realtime/client_secrets';
    let body = JSON.stringify({ expires_after: { seconds: 300 } });
    if (openai) {
      const reader=request.body?.getReader();
      const chunks=[];let size=0;
      if(reader){try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>65536){await reader.cancel();return fail(413,'Voice offer too large');}chunks.push(value);}}catch{return fail(400,'Unable to read voice offer');}}
      const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
      const sdp=new TextDecoder().decode(bytes);
      if (!sdp.startsWith('v=0') || sdp.length > 65536) return fail(400, '語音連線格式無效');
      endpoint = 'https://api.openai.com/v1/realtime/calls';
      body = new FormData();
      body.set('sdp', sdp);
      body.set('session', JSON.stringify({
        type: 'realtime',
        model: env.CHAOXI_REALTIME_MODEL || 'gpt-realtime-2.1',
        instructions: restaurantInstructions,
        audio:{...voiceSessionConfig('openai',voice).audio,input:{turn_detection:{type:'server_vad',create_response:false,interrupt_response:true}}},
      }));
    } else {
      upstreamHeaders['Content-Type'] = 'application/json';
    }
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: upstreamHeaders,
        body,
        signal: AbortSignal.timeout(12000),
      });
      if (!response.ok) {
        // Fixed diagnostic classes only; never relay provider response bodies or keys.
        headers['X-Voice-Error']=response.status===401?'provider_authentication_failed':response.status===403?'provider_permission_denied':response.status===429?'provider_rate_limited':response.status===400?'provider_request_rejected':'provider_unavailable';
        headers['X-Voice-Upstream-Status']=String(response.status);
        return fail(502, '語音服務無法建立工作階段');
      }
      if (openai) {
        return new Response(response.body, { headers: { ...headers, 'Content-Type': 'application/sdp' } });
      }
      const { value } = await response.json();
      if (typeof value !== 'string' || !value) {headers['X-Voice-Error']='missing_ephemeral_token';return fail(502, '語音服務未提供短效憑證');}
      return Response.json({ value }, { headers });
    } catch {
      headers['X-Voice-Error']='provider_connection_failed';
      return fail(502, '語音服務連線失敗');
    }
  },
};

function dispatchAsset(path){
 const body=dispatchFiles[path];
 if(!body)return new Response('Not found',{status:404});
 const type=path.endsWith('.js')?'text/javascript':path.endsWith('.css')?'text/css':path.endsWith('.txt')?'text/plain':'text/html';
 return new Response(body,{headers:{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin',...(path.endsWith('/sw.js')?{'Service-Worker-Allowed':'/'}:{})}});
}
async function dispatchHome(response){
 if(!response.ok||!response.headers.get('Content-Type')?.includes('text/html'))return response;
 const headers=new Headers(response.headers);
 for(const key of ['content-length','etag','content-encoding'])headers.delete(key);
 headers.set('Cache-Control','no-store');
 const html=(await response.text()).replace(/src="\.\/(app|orders|merchant-admin|pwa-install|release-init)\.js\?v=1\.1\.252"/g,'src="/api/dispatch/$1.js?v=1.1.273"')
  .replace('<head>','<head><link rel="stylesheet" href="/api/dispatch/leaflet.css"><link rel="stylesheet" href="/api/dispatch/dispatch.css?v=1.1.273"><script defer src="/api/dispatch/leaflet.js"></script><script defer src="/api/dispatch/dispatch.js?v=1.1.273"></script>');
 return new Response(html,{headers});
}

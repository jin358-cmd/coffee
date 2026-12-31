import { stageOrigin } from './stage-origin.mjs';
import { createHash } from 'node:crypto';
import { linePayStageAllowed, linePayStageStore } from './merchant-payments/stage-orders.mjs';

const headers = {'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const json = (value,status=200) => Response.json(value,{status,headers});
const providers = {
  line: '__Host-chaoxi-line-sandbox',
  sinopac: '__Host-chaoxi-sinopac-sbx',
  firstBank: '__Host-chaoxi-firstbank-sbx',
  ecpay: '__Host-jiaen-ecpay-twqr-stage'
};

export async function stageElectronicHistory(request,env) {
  const url=new URL(request.url);
  if(url.pathname!=='/api/payments/electronic-history')return null;
  const binding=env.MERCHANT_PAYMENT_STORE;
  if(url.origin!==stageOrigin(env)||!linePayStageAllowed(env,linePayStageStore)||typeof binding?.idFromName!=='function')
    return json({error:'stage_unavailable'},503);
  if(request.method!=='GET')return json({error:'method_not_allowed'},405);
  const from=request.headers.get('Origin');
  if((from&&from!==url.origin)||request.headers.get('Sec-Fetch-Site')==='cross-site')return json({error:'origin_denied'},403);
  const cookie=request.headers.get('Cookie')||'';
  const actors={};
  for(const [provider,name] of Object.entries(providers)){
    const value=new RegExp('(?:^|;\\s*)'+name+'=([a-f0-9]{48})(?=;|$)').exec(cookie)?.[1];
    if(value)actors[provider]=createHash('sha256').update(value).digest('hex');
  }
  if(!Object.keys(actors).length)return json({stage:true,orders:[]});
  try{
    const store=binding.get(binding.idFromName('merchant-payments:v1:'+linePayStageStore));
    const result=await store.fetch(new Request('https://merchant-payments.internal/buyer-receipts/'+linePayStageStore,{
      method:'POST',body:JSON.stringify(actors)
    }));
    if(!result.ok)throw Error();
    return json(await result.json());
  }catch{return json({error:'stage_unavailable'},503);}
}

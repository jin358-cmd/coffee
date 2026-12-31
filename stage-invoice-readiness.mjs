import {authorizeStore} from './merchant-payments/index.mjs';

const path='/api/payments/invoice-readiness';
export async function stageInvoiceReadiness(request,env){
 if(new URL(request.url).pathname!==path)return null;
 if(request.method!=='GET')return Response.json({error:'method_not_allowed'},{status:405});
 const store=await authorizeStore(request,env);
 if(typeof store!=='string')return store;
 if(store!=='jiaen-coffee'||!env.MERCHANT_PAYMENT_STORE)return Response.json({error:'not_available'},{status:404});
 try{
  const binding=env.MERCHANT_PAYMENT_STORE;
  return await binding.get(binding.idFromName('merchant-payments:v1:'+store)).fetch(
   new Request('https://merchant-payments.internal/invoice-readiness/'+store,{method:'POST'}));
 }catch{return Response.json({error:'invoice_readiness_unavailable'},{status:503});}
}

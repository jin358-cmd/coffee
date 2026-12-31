import {ecpayCheckMac,verifyEcpayForm} from './ecpay-checkmac.mjs';
export const queryStageURL='https://payment-stage.ecpay.com.tw/Cashier/QueryTradeInfo/V5';
export async function verifyStageConnection(row, config, fetchUpstream=fetch) {
  if(!row||row.merchant!==config.merchant||row.mode!==config.mode)return {state:'unconnected'};
  const fields={MerchantID:config.merchant,MerchantTradeNo:row.trade,TimeStamp:String(Math.floor(Date.now()/1000))};
  fields.CheckMacValue=ecpayCheckMac(fields,config.keys);
  try{
    const res=await fetchUpstream(queryStageURL,{method:'POST',redirect:'error',signal:AbortSignal.timeout(7000),body:new URLSearchParams(fields)});
    if(!res.ok||!res.body)return {state:'failed'};
    const reader=res.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});
    let size=0,raw='';
    for(;;){
      const {done,value}=await reader.read();
      if(done){raw+=decoder.decode();break;}
      size+=value.byteLength;
      if(size>16384){await reader.cancel();return {state:'failed'};}
      raw+=decoder.decode(value,{stream:true});
    }
    const reply=verifyEcpayForm(raw.trim(),config.keys);
    if(!reply)return {state:'failed'};
    if(reply.MerchantID!==config.merchant||reply.MerchantTradeNo!==row.trade||Number(reply.TradeAmt)!==row.amount)return {state:'failed'};
    const method=String(reply.PaymentType||'');
    const expected=row.method==='apple_pay'?'ApplePay':'WeiXin';
    if(!['0','1'].includes(reply.TradeStatus)||!(method===expected||method.startsWith(expected+'_')))return {state:'unconnected'};
    // Genuine outbound Stage query: do not modify orders, accept money, or expose response body.
    return {state:'connected'};
  }catch{return {state:'failed'};}
}

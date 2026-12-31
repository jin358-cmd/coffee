// Shared normalized evidence schema. No gateway or bank submission client.
const immutable=o=>Object.freeze(o);
const domains=immutable({
  environment:['staging','production'],
  mode:['mock','sandbox','live'],
  paymentStatus:['created','pending','authorized','captured','failed','cancelled'],
  refundStatus:['pending','partially_refunded','refunded','failed','cancelled'],
  invoiceStatus:['pending','issued','voided','credited','failed'],
  settlementStatus:['pending','settled','reconciled','failed'],
});
const requiredKeys=['tenantId','storeId','orderId','attemptId'];
const ids=[...requiredKeys,'merchantReference','merchantCode','providerReference','authorizationCode','receiptReference','refundReference','invoiceReference','allowanceReference','settlementReference','settlementBatch'];
const minor=['orderAmountMinor','chargedAmountMinor','refundedAmountMinor','invoiceAmountMinor','taxAmountMinor','allowanceAmountMinor','providerFeeMinor','settlementNetMinor'];
const dates=['occurredAt','capturedAt','refundedAt','invoiceIssuedAt','allowanceIssuedAt','settledAt'];
const allowed=new Set([...ids,...minor,...dates,...Object.keys(domains),'provider','paymentMethod','currency']);
const providerKeys=new Set(['ecpay','line_pay','taiwan_pay','jko_pay','bank_direct','apple_pay','wechat_pay','cash','other']);
const own=(o,k)=>Object.hasOwn(o,k);
function id(value,key){
  if(value==null)return null;
  // Opaque references only, never free text, PAN-shaped standalone IDs, emails or access tokens.
  if(typeof value!=='string'||! /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$/.test(value)||/^\d{13,19}$/.test(value)||
    /^(?:sk|pk)_(?:live|test)_|^eyJ[A-Za-z0-9_-]+\./i.test(value))throw new TypeError('invalid '+key);
  return value;
}
function amount(value,key){
  if(value==null)return null;
  if(!Number.isSafeInteger(value)||(key!=='settlementNetMinor'&&value<0))throw new TypeError('invalid '+key);
  return value===0?0:value;
}
function date(value,key){
  if(value==null)return null;
  if(typeof value!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(value))throw new TypeError('invalid '+key);
  const ms=Date.parse(value);
  if(!Number.isFinite(ms))throw new TypeError('invalid '+key);
  const expected=value.length===20?value.slice(0,-1)+'.000Z':value;
  if(new Date(ms).toISOString()!==expected)throw new TypeError('invalid '+key);
  return expected;
}
export function createFinanceRecord(input){
  if(!input||Object.getPrototypeOf(input)!==Object.prototype||Reflect.ownKeys(input).some(k=>!allowed.has(k)||!own(Object.getOwnPropertyDescriptor(input,k),'value')))throw new TypeError('unexpected finance record field');
  const output={};
  for(const key of ids)output[key]=id(own(input,key)?input[key]:null,key);
  for(const key of requiredKeys)if(output[key]===null)throw new TypeError('missing '+key);
  for(const [key,values] of Object.entries(domains)){
    const value=own(input,key)?input[key]:null;
    if(value!=null&&!values.includes(value))throw new TypeError('invalid '+key);
    output[key]=value??null;
  }
  if(!output.environment||!output.mode||(output.environment==='production')!==(output.mode==='live'))throw new TypeError('invalid environment/mode');
  output.paymentMethod=own(input,'paymentMethod')?input.paymentMethod??null:null;
  if(output.paymentMethod!==null&&!new Set(['cash','apple_pay','wechat_pay','line_pay','taiwan_pay','jkopay']).has(output.paymentMethod))throw new TypeError('invalid paymentMethod');
  output.provider=own(input,'provider')?input.provider??null:null;
  if(output.provider!==null&&!providerKeys.has(output.provider))throw new TypeError('invalid provider');
  output.currency=own(input,'currency')?input.currency??null:null;
  if(output.currency!==null&&!['TWD','JPY','USD','HKD','CNY','SGD','EUR','GBP','KRW','AUD','CAD'].includes(output.currency))throw new TypeError('invalid currency');
  for(const key of minor)output[key]=amount(own(input,key)?input[key]:null,key);
  if(output.currency===null&&minor.some(k=>output[k]!==null))throw new TypeError('currency required for known amounts');
  if(output.refundedAmountMinor!==null&&output.chargedAmountMinor!==null&&output.refundedAmountMinor>output.chargedAmountMinor)throw new TypeError('refund exceeds captured amount');
  for(const key of dates)output[key]=date(own(input,key)?input[key]:null,key);
  // Collision-free structured key; export has separate columns.
  output.recordKey=JSON.stringify(requiredKeys.map(k=>output[k]));
  return immutable(output);
}
const identity=[['recordClass','使用限制'],['environment','環境'],['mode','模式'],['tenantId','租戶編號'],['storeId','門店編號'],['orderId','訂單編號'],['attemptId','付款嘗試編號'],['currency','幣別']];
const payment=[['paymentMethod','支付方式'],['provider','金流業者'],['merchantCode','商家代號'],['merchantReference','商店參考號'],['providerReference','業者交易參考號'],['authorizationCode','授權碼'],['receiptReference','回執編號'],['paymentStatus','付款狀態'],['orderAmountMinor','訂單金額（最小貨幣單位）'],['chargedAmountMinor','實收金額（最小貨幣單位）'],['occurredAt','交易建立時間（UTC）'],['capturedAt','實收時間（UTC）']];
const refund=[['refundReference','退款參考號'],['refundStatus','退款狀態'],['refundedAmountMinor','累計退款（最小貨幣單位）'],['refundedAt','退款時間（UTC）']];
const settlement=[['settlementReference','撥款／結算參考號'],['settlementBatch','撥款批次'],['settlementStatus','撥款／結算狀態'],['providerFeeMinor','交易手續費（最小貨幣單位）'],['settlementNetMinor','撥款淨額（最小貨幣單位）'],['settledAt','撥款時間（UTC）']];
const invoice=[['invoiceReference','發票參考號'],['invoiceStatus','發票狀態'],['invoiceAmountMinor','發票金額（最小貨幣單位）'],['taxAmountMinor','稅額（最小貨幣單位）'],['invoiceIssuedAt','開立時間（UTC）'],['allowanceReference','折讓編號'],['allowanceAmountMinor','折讓金額（最小貨幣單位）'],['allowanceIssuedAt','折讓時間（UTC）']];
const excludeBankIdentifiers=columns=>columns.filter(c=>!['authorizationCode','merchantCode'].includes(c[0]));
const profile=(label,columns)=>immutable({label,columns:immutable(columns.map(([key,label])=>immutable({key,label})))});
export const FINANCE_PROFILES=immutable({
 bank_psp:profile('銀行／金流業者欄位',[...identity,...payment,...refund,...settlement]),
 accounting_invoice:profile('會計／發票欄位',[...identity,...excludeBankIdentifiers(payment),...refund,...invoice,...settlement]),
});
function columnsFor(name){if(typeof name!=='string'||!own(FINANCE_PROFILES,name))throw new TypeError('unknown finance profile');return FINANCE_PROFILES[name].columns;}
function cell(value){
 if(value===null||value===undefined)return '';
 const numeric=typeof value==='number'&&Number.isSafeInteger(value);
 let s=String(value);
 // Reject spreadsheet formulas hidden behind whitespace/control/full-width operator.
 if(!numeric&&/^[\s\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]*[=+\-@＝＋－＠]/u.test(s))s="'"+s;
 if(/^[\t\r\n]/.test(s))s="'"+s;
 return /[",\r\n]/.test(s)?'"'+s.replaceAll('"','""')+'"':s;
}
const csv=rows=>'\uFEFF'+rows.map(row=>row.map(cell).join(',')).join('\r\n')+'\r\n';
export function exportFinanceTemplate(name){return csv([columnsFor(name).map(c=>c.label)]);}
const example=createFinanceRecord({
 environment:'staging',mode:'mock',tenantId:'TEST-TENANT',storeId:'TEST-STORE',
 orderId:'TEST-ORDER-001',attemptId:'TEST-ATTEMPT-001',currency:'TWD',
 occurredAt:'2000-01-01T00:00:00Z',orderAmountMinor:10000,
});
const sample=immutable({...example,recordClass:'測試樣本・禁止送件（不是交易紀錄）'});
// Deliberately no caller-supplied rows nor production/accounting submissions.
export function exportFinanceTestSample(name){
 const columns=columnsFor(name);
 return csv([columns.map(c=>c.label),columns.map(c=>sample[c.key])]);
}

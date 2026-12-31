import {createHash,timingSafeEqual} from 'node:crypto';

// ECPay All-in-One hosted checkout canonicalization, not In-App 2.0.
// Pure local functions: no network, no default or embedded credentials.
const namePattern=/^[A-Za-z][A-Za-z0-9_]{0,63}$/;
const decode=s=>decodeURIComponent(s.replace(/\+/g,' '));
function assertField(name,value,seen){
 const lower=name.toLowerCase();
 if(!namePattern.test(name)||lower==='hashkey'||lower==='hashiv'||(lower==='checkmacvalue'&&name!=='CheckMacValue')||seen.has(lower)
   ||typeof value!=='string'||/[\0\r\n]/u.test(value))throw new Error('ECPAY_FORM_INVALID');
 seen.add(lower);
}
export function readEcpayForm(raw){
 if(typeof raw!=='string'||!raw.length||Buffer.byteLength(raw)>16384)throw new Error('ECPAY_FORM_INVALID');
 const entries=raw.split('&'), seen=new Set(), out=Object.create(null);
 if(entries.length>80)throw new Error('ECPAY_FORM_INVALID');
 for(const item of entries){
  const split=item.indexOf('=');if(split<1)throw new Error('ECPAY_FORM_INVALID');
  let name,value;try{name=decode(item.slice(0,split));value=decode(item.slice(split+1));}catch{throw new Error('ECPAY_FORM_INVALID');}
  assertField(name,value,seen);out[name]=value;
 }
 return out;
}
export function ecpayCheckMac(fields,{hashKey,hashIv}={}){
 if(!fields||typeof fields!=='object'||typeof hashKey!=='string'||typeof hashIv!=='string'||!hashKey||!hashIv)throw new Error('ECPAY_CONFIG_INVALID');
 const entries=Object.entries(fields),seen=new Set();
 if(!entries.length||entries.length>80)throw new Error('ECPAY_FORM_INVALID');
 for(const [name,value] of entries)assertField(name,value,seen);
 const sorted=entries.filter(([n])=>n!=='CheckMacValue').sort(([a],[b])=>{
   a=a.toLowerCase();b=b.toLowerCase();return a<b?-1:a>b?1:0;
 });
 if(!sorted.length)throw new Error('ECPAY_FORM_INVALID');
 const plain='HashKey='+hashKey+'&'+sorted.map(([k,v])=>k+'='+v).join('&')+'&HashIV='+hashIv;
 const canonical=new URLSearchParams([['x',plain]]).toString().slice(2).toLowerCase()
   .replace(/%21/g,'!').replace(/%28/g,'(').replace(/%29/g,')');
 return createHash('sha256').update(canonical).digest('hex').toUpperCase();
}
export function verifyEcpayForm(raw,keys){
 const fields=readEcpayForm(raw), actual=fields.CheckMacValue;
 if(typeof actual!=='string'||!/^[0-9A-F]{64}$/i.test(actual))return null;
 const expected=ecpayCheckMac(fields,keys);
 return timingSafeEqual(Buffer.from(actual,'hex'),Buffer.from(expected,'hex'))?Object.freeze(fields):null;
}

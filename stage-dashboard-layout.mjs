import {stageOrigin} from './stage-origin.mjs';
import {cashStoreName} from './coffee-coupons.mjs';
import {authorizeStore} from './merchant-payments/index.mjs';

const path='/api/payments/dashboard-layout';
const settingsPath='/api/payments/dashboard-settings';
const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
async function readJson(request,maxBytes){
 const reader=request.body?.getReader();if(!reader)throw Error('missing_body');
 const chunks=[];let size=0;
 for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>maxBytes){await reader.cancel();throw Error('oversize');}chunks.push(value);}
 const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
 return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
}
const validLayout=layout=>{
 if(!Array.isArray(layout)||layout.length>32)return false;
 const seen=new Set();
 for(const row of layout){
  if(!row||typeof row!=='object'||typeof row.id!=='string'||
   !/^[A-Za-z][A-Za-z0-9-]{0,63}$/.test(row.id)||seen.has(row.id)||
   (row.source!==undefined&&typeof row.source!=='string')||
   (row.name!==undefined&&(typeof row.name!=='string'||row.name.length>60))||
   (row.note!==undefined&&(typeof row.note!=='string'||row.note.length>160))||
   typeof row.hidden!=='boolean'||!['S','M','L'].includes(row.size)||
   !row.deviceSizes||['phone','tablet','desktop'].some(device=>!['S','M','L'].includes(row.deviceSizes[device])))return false;
  seen.add(row.id);
 }
 return true;
};

export async function stageDashboardLayout(request,env){
 const url=new URL(request.url);
 if(url.pathname!==path&&url.pathname!==settingsPath)return null;
 const origin=stageOrigin(env);
 if(url.origin!==origin||env.CHAOXI_STAGE_APPROVED_ORIGIN!==origin||env.CHAOXI_STAGE_ENABLED!=='true')return reply({error:'unavailable'},503);
 if(!['GET','PUT'].includes(request.method))return reply({error:'method_not_allowed'},405);
 if(request.headers.get('Sec-Fetch-Site')==='cross-site'||request.method==='PUT'&&request.headers.get('Origin')!==origin)return reply({error:'origin_denied'},403);
 const access=await authorizeStore(request,env);if(access!=='jiaen-coffee')return access;
 const storage=env.CHAOXI_STAGE_ATTEMPTS?.getByName?.(cashStoreName);if(!storage)return reply({error:'unavailable'},503);
 if(url.pathname===settingsPath){
  if(request.method==='GET')return reply({stage:true,snapshot:await storage.readDashboardSettings()});
  if(request.headers.get('Content-Type')?.split(';')[0]!=='application/json'||Number(request.headers.get('Content-Length'))>128)return reply({error:'invalid_settings'},422);
  let body;try{body=await readJson(request,128);}catch{return reply({error:'invalid_settings'},422);}
  if(!body||typeof body!=='object'||Array.isArray(body)||!['refreshSeconds','defaultPeriod','tabletColumns','tabletRows'].some(key=>Object.hasOwn(body,key))||
   Object.hasOwn(body,'refreshSeconds')&&![0,5,10,20,30,60].includes(body.refreshSeconds)||
   Object.hasOwn(body,'defaultPeriod')&&!['today','days3','week','month'].includes(body.defaultPeriod)||
   Object.hasOwn(body,'tabletColumns')&&(!Number.isInteger(body.tabletColumns)||body.tabletColumns<1||body.tabletColumns>6)||
   Object.hasOwn(body,'tabletRows')&&(!Number.isInteger(body.tabletRows)||body.tabletRows<0||body.tabletRows>10))return reply({error:'invalid_settings'},422);
  return reply({stage:true,snapshot:await storage.writeDashboardSettings(body)});
 }
 if(request.method==='GET')return reply({stage:true,snapshot:await storage.readDashboardLayout()});
 if(request.headers.get('Content-Type')?.split(';')[0]!=='application/json')return reply({error:'invalid_layout'},422);
 const length=Number(request.headers.get('Content-Length'));if(length>16000)return reply({error:'invalid_layout'},422);
 let body;try{body=await readJson(request,16000);}catch{return reply({error:'invalid_layout'},422);}
 if(body?.orderVersion!==3||!validLayout(body?.layout))return reply({error:'invalid_layout'},422);
 return reply({stage:true,snapshot:await storage.writeDashboardLayout(body.layout)});
}

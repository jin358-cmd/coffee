import {createHash,randomUUID} from 'node:crypto';
import {authorizeStore,readBody} from './merchant-payments/index.mjs';

const endpoint='/api/uls-publish';
const stageHost='https://jiaen-coffee-sandbox.jin358.workers.dev';
const imageName=/^[a-f0-9]{64}\.(?:jpg|png|gif|webp)$/;
const imageData=/^data:image\/(jpeg|png|gif|webp);base64,([A-Za-z0-9+/=]+)$/;
const allowedFields=['tpl','builder','taxonomyV148','mealCards','priceOverrides','drinkToppingPrices','drinkToppingVisibility','menuPhotoColumns','merchantAdmin','carousel'];
const json=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const record=value=>value&&typeof value==='object'&&!Array.isArray(value);
const digest=value=>createHash('sha256').update(value).digest('hex');
const versionPattern=/^\d{1,8}\.\d{1,8}\.\d{1,8}$/;
function releaseVersions(env,release){
 const appVersion=versionPattern.test(env.COFFEE_APP_VERSION)?env.COFFEE_APP_VERSION:null;
 if(appVersion)return {version:appVersion,nextVersion:appVersion};
 const version=versionPattern.test(release?.version)?release.version:null;
 const initial=versionPattern.test(env.COFFEE_ULS_INITIAL_VERSION)?env.COFFEE_ULS_INITIAL_VERSION:'1.0.0';
 const [major,minor,patch]=(version??initial).split('.');
 return {version,nextVersion:[major,minor,Number(patch)+1].join('.')};
}

function destination(env){
 const origin=env.COFFEE_SUPABASE_URL?.replace(/\/$/,'');
 const bucket=env.COFFEE_SUPABASE_BUCKET||'jiaen-publication';
 const folder=env.COFFEE_SUPABASE_FOLDER||'uls';
 if(!origin||!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(origin)||
    !/^[a-z0-9][a-z0-9_-]{1,62}$/.test(bucket)||!/^[-\w]+(?:\/[-\w]+)*$/.test(folder))return null;
 return {origin,bucket,folder};
}
function config(env){
 const target=destination(env),key=env.COFFEE_SUPABASE_SERVICE_KEY?.trim();
 if(!target||!key)return null;
 return {...target,key};
}
function storage(c,object,options={}){
 const path=object===null?(options.method==='POST'?'bucket':'bucket/'+c.bucket):'object/'+(options.method==='POST'?'':'authenticated/')+
  [c.bucket,...c.folder.split('/'),...object.split('/')].map(encodeURIComponent).join('/');
 const headers={apikey:c.key,Authorization:'Bearer '+c.key,...options.headers};
 return fetch(c.origin+'/storage/v1/'+path,{...options,headers,signal:AbortSignal.timeout(12000)});
}
async function write(c,path,body,type){
 const result=await storage(c,path,{method:'POST',body,headers:{'Content-Type':type,'x-upsert':'true','cache-control':'0'}});
 if(!result.ok)throw Error('storage_write_failed');
}
async function missing(response){
 if(response.status===404)return true;
 if(response.ok)return false;
 const error=await response.clone().json().catch(()=>null);
 return String(error?.statusCode)==='404'||['NoSuchKey','NoSuchBucket'].includes(error?.code);
}
async function storageFailure(response){
 const error=await response.json().catch(()=>null);
 const code=error?.code;
 const knownCodes=['AccessDenied','InvalidJWT','InvalidRequest','NoSuchBucket','NoSuchKey'];
 return Object.assign(Error('storage_read_failed'),{upstreamStatus:response.status,
  upstreamCode:knownCodes.includes(code)?code:null});
}
async function readRelease(c,revision){
 const object=/^[a-f0-9]{16}$/.test(revision||'')?'releases/'+revision+'.json':'current.json';
 const response=await storage(c,object,{headers:{'Cache-Control':'no-cache'}});
 if(await missing(response))return null;
 if(!response.ok){
  throw await storageFailure(response);
 }
 return response.json();
}
async function readMerchantDraft(c,release){
 const response=await storage(c,'draft/current.json',{headers:{'Cache-Control':'no-cache'}});
 if(await missing(response))return release;
 if(!response.ok)throw await storageFailure(response);
 const draft=await response.json();
 return draft?.publishedRevision===release?.revision&&record(draft.data)&&typeof draft.revision==='string'?draft:release;
}
async function ensureBucket(c){
 const bucket=await storage(c,null);
 if(bucket.ok)return;
 if(!await missing(bucket))throw Error('storage_write_failed');
 const created=await storage(c,null,{method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({id:c.bucket,name:c.bucket,public:false})});
 if(!created.ok&&!(await storage(c,null)).ok)throw Error('storage_write_failed');
}
function correctImage(type,bytes){
 if(type==='jpeg')return bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
 if(type==='png')return bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
 if(type==='gif')return ['GIF87a','GIF89a'].includes(bytes.toString('ascii',0,6));
 return bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP';
}
function prepare(input){
 if(!record(input)||!record(input.tpl)||!record(input.builder)||
    Object.keys(input).some(key=>!allowedFields.includes(key)))throw Error('invalid_publication');
 if(input.drinkToppingVisibility!==undefined&&(!Array.isArray(input.drinkToppingVisibility)||
    input.drinkToppingVisibility.length>27||input.drinkToppingVisibility.some(name=>typeof name!=='string'||name.length>20)))
  throw Error('invalid_publication');
 const payload={...input};
 if(input.merchantAdmin){
  const {shop,availability,drinkToppingProducts}=input.merchantAdmin;
  if(drinkToppingProducts!==undefined&&(!record(drinkToppingProducts)||Object.entries(drinkToppingProducts).some(([id,enabled])=>
   !/^[a-z0-9-]{1,80}$/.test(id)||enabled!==true)))throw Error('invalid_publication');
  payload.merchantAdmin={shop,availability,...(drinkToppingProducts?{drinkToppingProducts}:{})};
 }
 const images=new Map();
 function clean(value,depth=0){
  if(depth>24)throw Error('invalid_publication');
  if(typeof value==='string'&&value.startsWith('data:image/')){
   const match=imageData.exec(value);
   if(!match)throw Error('invalid_image');
   const [,type,encoded]=match;
   const bytes=Buffer.from(encoded,'base64');
   if(bytes.length>1350000||!correctImage(type,bytes))throw Error('invalid_image');
   const name=digest(bytes)+'.'+(type==='jpeg'?'jpg':type);
   images.set(name,{bytes,type:'image/'+type});
   return endpoint+'/photo/'+name;
  }
  if(Array.isArray(value))return value.map(item=>clean(item,depth+1));
  if(!record(value))return value;
  return Object.fromEntries(Object.entries(value).map(([key,item])=>{
   if(['__proto__','constructor','prototype'].includes(key))throw Error('invalid_publication');
   return [key,clean(item,depth+1)];
  }));
 }
 return {data:clean(payload),images};
}

export async function ulsPublication(request,env,url){
 const c=config(env);
 if(url.origin!==stageHost)return json({error:'unavailable'},404);
 if(url.pathname===endpoint+'/status'&&request.method==='GET'){
  const target=destination(env);
  if(!c)return json({ready:false,...(target?{projectUrl:target.origin,bucket:target.bucket,folder:target.folder}:{})});
  let stage='bucket';
  try{
   const bucket=await storage(c,null);
   if(!bucket.ok&&!await missing(bucket))throw await storageFailure(bucket);
   stage='current_release';
   const release=bucket.ok?await readRelease(c):null;
   return json({ready:true,projectUrl:c.origin,bucket:c.bucket,folder:c.folder,revision:release?.revision??null,...releaseVersions(env,release)});
  }catch(error){
   return json({ready:false,reason:'storage_read_failed',stage,upstreamStatus:error?.upstreamStatus??null,upstreamCode:error?.upstreamCode??null,
    projectUrl:c.origin,bucket:c.bucket,folder:c.folder});
  }
 }
 if(!c)return json({error:'unavailable'},503);
 if(url.pathname===endpoint+'/draft'){
  if(!['GET','POST'].includes(request.method))return json({error:'method_not_allowed'},405);
  if(request.method==='POST'&&(request.headers.get('Origin')!==url.origin||request.headers.get('Sec-Fetch-Site')==='cross-site'))return json({error:'origin_denied'},403);
  if(request.headers.get('X-Merchant-Store')!=='jiaen-coffee')return json({error:'access_denied'},401);
  const identity=await authorizeStore(request,env).catch(()=>null);
  if(identity!=='jiaen-coffee')return identity instanceof Response?identity:json({error:'access_denied'},401);
  if(request.method==='GET'){
   try{const release=await readRelease(c);return json(await readMerchantDraft(c,release));}
   catch{return json({error:'storage_read_failed'},502);}
  }
  if(env.COFFEE_ULS_RELEASES)return env.COFFEE_ULS_RELEASES.getByName('jiaen-coffee').fetch(request);
  return saveMerchantDraft(request,c);
 }
 if(url.pathname.startsWith(endpoint+'/photo/')&&request.method==='GET'){
  const name=url.pathname.slice((endpoint+'/photo/').length);
  if(!imageName.test(name))return json({error:'not_found'},404);
  try{
   const image=await storage(c,'photos/'+name);
   if(!image.ok)return json({error:'not_found'},404);
   const suffix=name.split('.').at(-1);
   return new Response(image.body,{headers:{'Content-Type':'image/'+(suffix==='jpg'?'jpeg':suffix),
    'Cache-Control':'public, max-age=31536000, immutable','X-Content-Type-Options':'nosniff'}});
  }catch{return json({error:'storage_read_failed'},502);}
 }
 if(url.pathname!==endpoint||request.method!=='POST')return json({error:'method_not_allowed'},405);
 if(request.headers.get('Origin')!==url.origin||request.headers.get('Sec-Fetch-Site')==='cross-site')return json({error:'origin_denied'},403);
 if(request.headers.get('X-Merchant-Store')!=='jiaen-coffee')return json({error:'access_denied'},401);
 const identity=await authorizeStore(request,env).catch(()=>null);
 if(identity!=='jiaen-coffee')return identity instanceof Response?identity:json({error:'access_denied'},401);
 if(env.COFFEE_ULS_RELEASES)return env.COFFEE_ULS_RELEASES.getByName('jiaen-coffee').fetch(request);
 return publishUlsRelease(request,env,c);
}

export class CoffeeUlsReleases {
 constructor(_state,env){
  this.env=env;
  this.pending=Promise.resolve();
 }
 fetch(request){
  const result=this.pending.then(()=>new URL(request.url).pathname===endpoint+'/draft'
   ?saveMerchantDraft(request,config(this.env)):publishUlsRelease(request,this.env,config(this.env)));
  this.pending=result.catch(()=>{});
  return result;
 }
}

async function saveMerchantDraft(request,c){
 let input,data,images;
 try{
  input=await readBody(request,{maxBytes:6*1024*1024});
  if(!record(input)||typeof input.baseRevision!=='string')throw Error('invalid_draft');
  ({data,images}=prepare(input.data));
 }catch{return json({error:'invalid_publication'},422);}
 try{
  const release=await readRelease(c);
  const current=await readMerchantDraft(c,release);
  if(input.baseRevision!==current?.revision)return json({error:'version_conflict',revision:current?.revision??null},409);
  await ensureBucket(c);
  for(const [name,image] of images)await write(c,'photos/'+name,image.bytes,image.type);
  const updatedAt=new Date().toISOString();
  const draft={revision:digest(JSON.stringify({updatedAt,data,nonce:randomUUID()})).slice(0,16),publishedRevision:release?.revision??null,updatedAt,data};
  await write(c,'draft/current.json',JSON.stringify(draft),'application/json');
  return json({revision:draft.revision,updatedAt});
 }catch{return json({error:'storage_write_failed'},502);}
}

async function publishUlsRelease(request,env,c){
 let data,images;
 try{({data,images}=prepare(await readBody(request,{maxBytes:6*1024*1024})));}
 catch{return json({error:'invalid_publication'},422);}
 try{
  await ensureBucket(c);
  const {nextVersion:version}=releaseVersions(env,await readRelease(c));
  const publishedAt=new Date().toISOString();
  const revision=digest(JSON.stringify({version,publishedAt,data,nonce:randomUUID()})).slice(0,16);
  for(const [name,image] of images)await write(c,'photos/'+name,image.bytes,image.type);
  const release=JSON.stringify({revision,version,publishedAt,data});
  await write(c,'releases/'+revision+'.json',release,'application/json');
  await write(c,'current.json',release,'application/json');
  return json({revision,...releaseVersions(env,{version}),publishedAt,photos:images.size},201);
 }catch{return json({error:'storage_write_failed'},502);}
}

export async function publishedActivityIds(env,url){
 const c=config(env);
 if(!c||url.origin!==stageHost)return [];
 const release=await readRelease(c,url.searchParams.get('release'));
 const activities=release?.data?.builder?.coverLayout?.activities;
 return Array.isArray(activities)?activities.slice(0,20).map(activity=>activity?.id)
  .filter(id=>typeof id==='string'&&/^custom-[a-f0-9]{32}$/.test(id)):[];
}

export async function publishedUlsPage(request,env){
 const c=config(env);
 const url=new URL(request.url);
 if(!c||request.method!=='GET'||url.origin!==stageHost)return env.ASSETS.fetch(request);
 const assetHeaders=new Headers(request.headers);
 assetHeaders.delete('If-None-Match');
 assetHeaders.delete('If-Modified-Since');
 const page=await env.ASSETS.fetch(new Request(request,{headers:assetHeaders}));
 if(!page.ok||!page.headers.get('Content-Type')?.includes('text/html'))return page;
 try{
  const revisionParam=url.searchParams.get('release');
  const requestedRevision=/^[a-f0-9]{16}$/.test(revisionParam||'')?revisionParam:null;
  const release=await readRelease(c,requestedRevision);
  if(!record(release?.data))return page;
  if(!requestedRevision&&versionPattern.test(env.COFFEE_APP_VERSION))release.version=env.COFFEE_APP_VERSION;
  const layout=release.data.builder?.coverLayout;
  // Restore the bundled carousel for this publication only. Explicit archives and later publications keep their own settings.
  const restoreRevision=env.COFFEE_BUILTIN_CAROUSEL_FOR_RELEASE;
  if(!requestedRevision&&restoreRevision&&release.revision===restoreRevision){
   release.data.carousel={};
   if(record(layout))layout.slides={};
  }
  const classicGradientRevision=env.COFFEE_CLASSIC_COVER_GRADIENT_FOR_RELEASE;
  if(!requestedRevision&&classicGradientRevision&&release.revision===classicGradientRevision&&record(layout)){
   layout.copyPanel={width:100,height:29,y:0,transparency:12,top:'#1d2821',bottom:'#30342c'};
  }
  let merchantDraft=null;
  const merchantRequest=new Request(request,{headers:new Headers(request.headers)});
  merchantRequest.headers.set('X-Merchant-Store','jiaen-coffee');
  if(await authorizeStore(merchantRequest,env).catch(()=>null)==='jiaen-coffee'){
   merchantDraft=await readMerchantDraft(c,release).catch(()=>null);
  }
  const script='<script>window.COFFEE_PUBLISHED_RELEASE='+JSON.stringify(release).replaceAll('<','\\u003c')+';'+
   (merchantDraft?'window.COFFEE_MERCHANT_CLOUD_DRAFT='+JSON.stringify(merchantDraft).replaceAll('<','\\u003c')+';':'')+'</script>';
  const headers=new Headers(page.headers);
  headers.set('Cache-Control','no-store');
  headers.delete('Content-Length');
  headers.delete('ETag');
  return new HTMLRewriter().on('head',{element:head=>head.prepend(script,{html:true})})
   .transform(new Response(page.body,{status:page.status,headers}));
 }catch{return page;}
}

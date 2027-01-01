/* Local write-ahead queue for cash TEST orders. No electronic collection or real payment replay. */
(function(global){
 'use strict';
 const prefix='jiaen-coffee.cash-outbox.v1:';
 const validId=value=>typeof value==='string'&&/^[a-f0-9-]{36}$/i.test(value);
 const validMarker=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
 const clone=value=>JSON.parse(JSON.stringify(value));
 function create({storage,now=Date.now,locks}){
  const inFlight=new Map();
  function read(id){
   if(!validId(id))return null;
   try{const item=JSON.parse(storage.getItem(prefix+id)||'null');return item?.id===id?item:null;}catch{return null;}
  }
  function write(item){
   storage.setItem(prefix+item.id,JSON.stringify(item));
   const saved=read(item.id);
   if(!saved||JSON.stringify(saved)!==JSON.stringify(item))throw Error('local_storage_unavailable');
   return saved;
  }
  function list(){
   const result=[];
   for(let index=0;index<storage.length;index++){const key=storage.key(index);if(key?.startsWith(prefix)){const row=read(key.slice(prefix.length));if(!row)throw Error('local_storage_unavailable');result.push(row);}}
   return result.sort((a,b)=>a.createdAt-b.createdAt);
  }
  function enqueue({id,payload,fingerprint,carrier,auto=true}){
   if(!validId(id)||payload?.idempotencyKey!==id||!Number.isSafeInteger(payload.expectedAmount)||!Array.isArray(payload.items))throw Error('invalid_local_order');
   const existing=read(id);
   if(existing){if(existing.fingerprint!==fingerprint||JSON.stringify(existing.payload)!==JSON.stringify(payload))throw Error('local_order_conflict');return existing;}
   return write({id,payload:clone(payload),fingerprint,carrier,createdAt:now(),state:'pending',attempted:false,auto,attempts:0,nextAt:0});
  }
  function review(id,reason){const row=read(id);if(!row||row.state==='synced')return row;return write({...row,state:'review',reason,auto:false});}
  function fail(id,reason){
   const row=read(id);if(!row||row.state==='synced')return row;
   const attempts=(row.attempts||0)+1;
   return write({...row,state:row.auto?'pending':'review',reason,attempts,nextAt:now()+Math.min(300000,30000*2**Math.min(attempts-1,4))});
  }
  async function perform(id,{initialize,submit,verify}){
   let row=read(id);
   if(!row||row.state==='synced'||row.state==='review')return row;
   let marker;
   try{marker=(await initialize()).sessionMarker;}catch(error){return error?.retryable===false?review(id,'authorization_or_request_denied'):fail(id,'cloud_unavailable');}
   if(!validMarker(marker))return review(id,'session_not_verified');
   if(row.attempted&&row.marker!==marker)return review(id,'session_changed');
   // Do not silently replay an old ambiguous request after its cloud history horizon.
   if(row.attempted&&now()-row.createdAt>=30*86400000)return review(id,'expired_retry_window');
   row=write({...row,state:'pending',attempted:true,marker});
   let result;
   try{result=await submit(row.payload);}catch(error){
    return error?.retryable===false?review(id,error.message||'rejected'):fail(id,'cloud_unavailable');
   }
   if(!verify(result,row.payload))return review(id,'readback_mismatch');
   return write({...row,state:'synced',order:clone(result.order),syncedAt:now(),reason:null,nextAt:0});
  }
  function run(id,actions){
   if(inFlight.has(id))return inFlight.get(id);
   const task=Promise.resolve().then(()=>locks?.request?locks.request(prefix+id,()=>perform(id,actions)):perform(id,actions)).finally(()=>inFlight.delete(id));
   inFlight.set(id,task);return task;
  }
  return {read,list,enqueue,run,review,ready:()=>list().find(item=>item.state==='pending'&&item.auto&&item.nextAt<=now())};
 }
 global.CoffeeOfflineCashQueue={create};
})(globalThis);

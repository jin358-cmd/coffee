import test from 'node:test';
import assert from 'node:assert/strict';
test('download stays assigned to original branch and filters when user switches during fetch',async()=>{
 globalThis.localStorage={getItem:()=>null,setItem:()=>{}};globalThis.window={dispatchEvent:()=>{}};
 Object.defineProperty(globalThis,'navigator',{value:{onLine:true},configurable:true});
 let stored,release;
 globalThis.fetch=()=>new Promise(resolve=>release=()=>resolve({ok:true,json:async()=>({region:'tainan',source:'test',records:[{id:1,category:'leisure.attractions'}]})}));
 globalThis.indexedDB={open:()=>{const req={};queueMicrotask(()=>{req.result={transaction:()=>{const tx={objectStore:()=>({put:(value,key)=>{stored={value,key};queueMicrotask(()=>tx.oncomplete());}})};return tx;},close:()=>{}};req.onsuccess();});return req;}};
 const m=await import('../public/voice/regional.mjs');m.configure({branch:'a',enabled:['leisure','leisure.attractions']});const pending=m.downloadPack();m.configure({branch:'b',enabled:[]});release();await pending;
 assert.equal(stored.key,'a:tainan');assert.equal(stored.value.branch,'a');assert.equal(stored.value.records.length,1);assert.equal(m.preferences().branch,'b');
});

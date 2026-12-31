import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker.mjs';

test('homepage reads the root asset without an index redirect loop',async()=>{
 const paths=[];
 const env={ASSETS:{fetch:request=>{
  paths.push(new URL(request.url).pathname);
  return new Response('<!doctype html><html><head></head><body>首頁</body></html>',{headers:{'Content-Type':'text/html'}});
 }}};
 const response=await worker.fetch(new Request('https://jiaen-coffee-sandbox.jin358.workers.dev/'),env);
 assert.equal(response.status,200);
 assert.equal(response.headers.get('Location'),null);
 assert.deepEqual(paths,['/']);
 assert.match(await response.text(),/首頁/);
});

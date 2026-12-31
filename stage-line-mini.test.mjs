import assert from 'node:assert/strict';
import test from 'node:test';
import mini from './line-mini-worker.mjs';
import {lineMemberCookie,lineSettings,readLineMember} from './line-member-session.mjs';
import {rewardsSession} from './coffee-rewards.mjs';

const env={
 COFFEE_LINE_LIFF_ID:'1234567890-AbcdEfGh',
 COFFEE_LINE_CHANNEL_ID:'1234567890',
 COFFEE_LINE_SESSION_KEY:'1'.repeat(64),
};
const origin='https://line-test.example';
const request=(path,init)=>new Request(origin+path,init);
const post=(body,source=origin)=>request('/api/line-mini/session',{
 method:'POST',headers:{Origin:source,'Content-Type':'application/json'},body:JSON.stringify(body),
});

test('LINE sandbox paths and unconfigured launch avoid collecting login credentials',async()=>{
 const config=await mini.fetch(request('/api/line-mini/config'),{});
 assert.deepEqual(await config.json(),{liffId:null,signedIn:false});
 const signIn=await mini.fetch(post({idToken:'test'.repeat(12)}),{});
 assert.equal(signIn.status,503);
 const redirect=await mini.fetch(request('/?table=03'),{});
 assert.equal(redirect.headers.get('Location'),origin+'/line/?table=03');
 const map=await mini.fetch(request('/line/map?table=03'),{});
 assert.equal(map.headers.get('Location'),origin+'/line/menu?view=nearby');
 const blocked=await mini.fetch(request('/download-app'),{});
 assert.equal(blocked.status,404);
});

test('only a verified same-channel LINE token can sign a member session',async()=>{
 assert.equal((await mini.fetch(post({idToken:'test'.repeat(12)},'https://outside.example'),env)).status,403);
 let verified, spec={iss:'https://access.line.me',sub:'LINE-member-abc123',aud:env.COFFEE_LINE_CHANNEL_ID,exp:Math.floor(Date.now()/1000)+60};
 const original=globalThis.fetch;
 globalThis.fetch=async (url,init)=>{
  verified={url,body:Object.fromEntries(init.body)};
  return Response.json(spec);
 };
 try{
  const signed=await mini.fetch(post({idToken:'test'.repeat(12)}),env);
  assert.equal(signed.status,200);
  assert.equal(verified.url,'https://api.line.me/oauth2/v2.1/verify');
  assert.equal(verified.body.client_id,env.COFFEE_LINE_CHANNEL_ID);
  const cookie=signed.headers.get('Set-Cookie').split(';')[0];
  const member=readLineMember(request('/',{headers:{Cookie:cookie}}),env);
  assert.match(member,/^[a-f0-9]{24}$/);
  assert.equal(rewardsSession(request('/',{headers:{Cookie:cookie}}),env).member,member);
  const fresh=lineMemberCookie(lineSettings(env),spec.sub).split(';')[0];
  assert.equal(readLineMember(request('/',{headers:{Cookie:fresh}}),env),member);
  assert.equal(readLineMember(request('/',{headers:{Cookie:cookie.slice(0,-1)}}),env),null);
  assert.deepEqual(await (await mini.fetch(request('/api/line-mini/config',{headers:{Cookie:cookie}}),env)).json(),
   {liffId:env.COFFEE_LINE_LIFF_ID,signedIn:true});
  spec={...spec,aud:'0987654321'};
  assert.equal((await mini.fetch(post({idToken:'test'.repeat(12)}),env)).status,401);
  const logout=await mini.fetch(post({action:'logout'}),env);
  assert.match(logout.headers.get('Set-Cookie'),/Max-Age=0/);
 }finally{globalThis.fetch=original;}
});

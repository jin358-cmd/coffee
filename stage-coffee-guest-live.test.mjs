import assert from 'node:assert/strict';
import test from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import {StageCoupons} from './coffee-coupons.mjs';
import {handleCoffeeLive,liveStorage} from './coffee-live.mjs';

function database(){
  const db=new DatabaseSync(':memory:');
  return {sql:{exec(query,...values){if(!values.length&&query.trim().split(";").filter(part=>part.trim()).length>1){db.exec(query);return {toArray:()=>[]};}const rows=db.prepare(query).all(...values);return {toArray:()=>rows};}},
    transactionSync(fn){db.exec('BEGIN');try{const value=fn();db.exec('COMMIT');return value;}catch(error){db.exec('ROLLBACK');throw error;}}};
}

test('one invited member can stream and earn a private coupon only after five tracked minutes and store review',async t=>{
  t.mock.timers.enable({apis:['Date'],now:Date.UTC(2027,0,5)});
  const ledger=new StageCoupons(database());
  const activity=database();
  const origin='https://test.coffee.example',store='jiaen-coffee',host='customer-test.cloudflarestream.com';
  const member='a'.repeat(24),other='b'.repeat(24);
  const env={
    COFFEE_STAGE_ORIGIN:origin,COFFEE_ACCOUNTS_TEST_ENABLED:'true',CHAOXI_STAGE_MODE:'public_stage_fixture',
    COFFEE_STREAM_ACCOUNT:'c'.repeat(32),COFFEE_STREAM_TOKEN:'test-key',
    COFFEE_LIVE_STORES:[{id:store,name:'嘉恩咖啡',phoneStream:{id:'d'.repeat(32),host}}],
    COFFEE_ACTIVITIES:{getByName:()=>({fetch:(url,init)=>liveStorage(new Request(url,init),activity,env)})},
    COFFEE_ACCOUNTS:{getByName:()=>({fetch:async(_,init)=>Response.json({account:{id:JSON.parse(init.body).token[0]==='a'?member:other}})})},
    MERCHANT_PAYMENT_STORE:{idFromName:id=>id,get:()=>({fetch:async()=>new Response(null,{status:204})})},
    CHAOXI_STAGE_ATTEMPTS:{getByName:()=>({issueLiveCoupon:(...args)=>ledger.issuePrivate(...args)})},
  };
  let disconnected=0;
  t.mock.method(globalThis,'fetch',async (input,init)=>{
    const url=new URL(input);
    if(url.hostname==='api.cloudflare.com')return Response.json({success:true,result:{webRTC:{url:`https://${host}/${'e'.repeat(64)}/webRTC/publish`}}});
    if(init.method==='DELETE'){disconnected++;return new Response(null,{status:204});}
    assert.equal(init.body,'v=0\r\n');
    return new Response('sdp answer',{status:201,headers:{Location:'/session/test-session'}});
  });
  async function send({staff=false,account='a',invite,data,guest=true,replays=false}={}){
    const url=new URL('/api/coffee-live',origin);
    if(guest)url.searchParams.set('guest',store);
    if(invite)url.searchParams.set('invite',invite);
    if(replays)url.searchParams.set('replays','1');
    const headers=new Headers();
    if(staff){
      headers.set('X-Merchant-Store',store);
      headers.set('Cookie','__Host-coffee-merchant-'+store+'='+'a'.repeat(64));
    }else if(account)headers.set('Cookie','__Host-coffee-account-member='+account.repeat(64));
    if(data){headers.set('Origin',origin);headers.set('Content-Type','application/json');}
    const response=await handleCoffeeLive(new Request(url,{headers,...(data?{method:'POST',body:JSON.stringify(data)}:{})}),env,url);
    return {status:response.status,body:await response.json()};
  }
  const invitation=await send({staff:true,data:{action:'invite'}});
  assert.equal(invitation.status,201);
  assert.ok(invitation.body.qr.includes('<svg'));
  const invite=invitation.body.invite;
  assert.ok(invitation.body.url.includes('live-invite='+invite));
  assert.equal((await send({invite,account:'',data:{action:'accept',consent:true}})).status,401);
  assert.equal((await send({invite,data:{action:'accept',consent:false}})).status,409);
  assert.equal((await send({invite,data:{action:'accept',consent:true}})).body.room.state,'accepted');
  assert.equal((await send({invite,account:'b',data:{action:'accept',consent:true}})).status,404);
  assert.equal((await send({staff:true,data:{action:'approve',invite,replay:'https://youtu.be/AbcDefjkl_1'}})).status,409);
  const reserved=await send({invite,data:{action:'prepare',title:'可頌試吃'}});
  assert.ok(!Object.hasOwn(reserved.body,'publish'));
  const session=reserved.body.session;
  const memberAction=(action,extra={})=>send({invite,data:{action,session,...extra}});
  assert.equal((await memberAction('start')).status,409);
  assert.equal((await memberAction('signal',{sdp:'v=0\r\n'})).body.sdp,'sdp answer');
  assert.equal((await memberAction('start')).status,200);
  assert.equal((await send({guest:false})).body.streams[0].title,'可頌試吃');
  for(let n=0;n<25;n++){
    t.mock.timers.tick(12000);
    assert.equal((await memberAction('renew')).status,200);
  }
  assert.deepEqual((await memberAction('stop')).body,{state:'pending',elapsed:300000});
  assert.equal(disconnected,1);
  assert.equal((await send({guest:false})).body.streams.length,0);
  assert.deepEqual((await send({replays:true})).body.replays,[]);
  const reward={action:'reward',invite,kind:'amount',amount:30,expiresOn:'2027-02-01'};
  assert.equal((await send({staff:true,data:reward})).status,409);
  assert.equal((await send({staff:true,data:{action:'approve',invite,replay:'https://youtu.be/AbcDefjkl_1'}})).status,200);
  assert.equal((await send({replays:true})).body.replays[0].videoId,'AbcDefjkl_1');
  assert.equal((await send({staff:true,data:reward})).status,200);
  assert.equal((await send({staff:true,data:reward})).status,200);
  const wallet=ledger.wallet(member);
  assert.equal(wallet.length,1);
  assert.deepEqual(ledger.wallet(other),[]);
  assert.deepEqual(ledger.list(store,true),[]);
  assert.equal(ledger.redeem(store,wallet[0].code),null);
  assert.equal(ledger.apply(store,wallet[0].code,other,{fulfillment:{table:'03'}}),null);
  assert.equal(ledger.apply(store,wallet[0].code,member,{items:[{}],amount:100,coupon:{},fulfillment:{table:'03'}}).amount,70);
  const expired=(await send({staff:true,data:{action:'invite'}})).body.invite;
  t.mock.timers.tick(600000);
  assert.equal((await send({invite:expired,account:'b',data:{action:'accept',consent:true}})).status,409);
});

test('sandbox invitation can publish camera frames for another device without Stream credentials',async()=>{
  const activity=database(),origin='https://test.coffee.example',store='jiaen-coffee';
  const env={COFFEE_STAGE_ORIGIN:origin,COFFEE_ACCOUNTS_TEST_ENABLED:'true',CHAOXI_STAGE_MODE:'public_stage_fixture',
    COFFEE_LIVE_STORES:[{id:store,name:'嘉恩咖啡'}],
    COFFEE_ACTIVITIES:{getByName:()=>({fetch:(url,init)=>liveStorage(new Request(url,init),activity,env)})},
    COFFEE_ACCOUNTS:{getByName:()=>({fetch:async()=>Response.json({account:{id:'a'.repeat(24)}})})},
    MERCHANT_PAYMENT_STORE:{idFromName:id=>id,get:()=>({fetch:async()=>new Response(null,{status:204})})},
  };
  async function send({staff=false,invite,data,frames,room}={}){
    const url=new URL('/api/coffee-live',origin);
    if(frames){url.searchParams.set('frames',store);url.searchParams.set('room',String(room));}
    else if(invite||staff){url.searchParams.set('guest',store);if(invite)url.searchParams.set('invite',invite);}
    const headers=new Headers(staff?{'X-Merchant-Store':store,Cookie:'__Host-coffee-merchant-'+store+'='+'a'.repeat(64)}:
      invite?{Cookie:'__Host-coffee-account-member='+'a'.repeat(64)}:{});
    if(data){headers.set('Origin',origin);headers.set('Content-Type','application/json');}
    const response=await handleCoffeeLive(new Request(url,{headers,...(data?{method:'POST',body:JSON.stringify(data)}:{})}),env,url);
    return {status:response.status,body:await response.json()};
  }
  const invite=(await send({staff:true,data:{action:'invite'}})).body.invite;
  assert.equal((await send({invite,data:{action:'accept',consent:true}})).status,200);
  const state=await send({invite});
  assert.equal(state.body.testMode,true);
  const prepared=await send({invite,data:{action:'prepare',title:'手機畫面測試'}});
  assert.equal(prepared.body.testMode,true);
  const session=prepared.body.session;
  assert.equal((await send({invite,data:{action:'start',session}})).status,200);
  const live=(await send()).body.streams[0];
  assert.equal(live.testFrames,true);
  assert.deepEqual((await send({frames:true,room:live.room})).body,{frame:null});
  const frame='data:image/jpeg;base64,/9j/2Q==';
  assert.equal((await send({invite,data:{action:'frame',session,frame}})).status,200);
  assert.equal((await send({frames:true,room:live.room})).body.frame,frame);
  assert.equal((await send({invite,data:{action:'stop',session}})).status,200);
  assert.equal((await send({frames:true,room:live.room})).status,404);
});

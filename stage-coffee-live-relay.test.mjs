import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import test from 'node:test';
import {handleCoffeeLive,liveStorage} from './coffee-live.mjs';

test('authorized staff can select upstream live outputs and publish the same video on site without disclosing destination keys',async t=>{
  const db=new DatabaseSync(':memory:');
  const sql={exec(query,...values){const rows=db.prepare(query).all(...values);return {toArray:()=>rows};}};
  const origin='https://coffee.example';
  const input='a'.repeat(32);
  const phoneInput='c'.repeat(32);
  const host='customer-test.cloudflarestream.com';
  const outputs=[];
  let receiving=false;
  const sourceKey='source-secret-key';
  const destinationKey='destination-secret-key';
  const env={
    COFFEE_STAGE_ORIGIN:origin,CHAOXI_STAGE_MODE:'public_stage_fixture',
    COFFEE_STREAM_ACCOUNT:'b'.repeat(32),COFFEE_STREAM_TOKEN:'stream-token',
    COFFEE_LIVE_STORES:[{id:'jiaen-coffee',name:'嘉恩咖啡',stream:{id:input,host},phoneStream:{id:phoneInput,host}}],
    COFFEE_ACTIVITIES:{getByName:()=>({fetch:(url,init)=>liveStorage(new Request(url,init),{sql,transactionSync:fn=>fn()},env)})},
    MERCHANT_PAYMENT_STORE:{
      idFromName:id=>id,
      get:()=>({fetch:async request=>new Response(null,{status:(await request.json()).token==='a'.repeat(64)?204:401})}),
    },
  };
  t.mock.method(globalThis,'fetch',async (value,init)=>{
    const url=new URL(value),method=init.method||'GET';
    if(url.hostname===host)return Response.json({status:receiving?'live':'idle'});
    assert.equal(url.hostname,'api.cloudflare.com');
    assert.equal(init.headers.Authorization,'Bearer stream-token');
    const json=result=>Response.json({success:true,result});
    if(url.pathname.endsWith('/'+phoneInput))return json({webRTC:{url:`https://${host}/${'f'.repeat(64)}/webRTC/publish`}});
    if(url.pathname.endsWith('/'+input))return json({rtmps:{url:'rtmps://live.cloudflare.com:443/live/',streamKey:sourceKey}});
    if(url.pathname.endsWith('/outputs')){
      if(method==='GET')return json(outputs);
      const data=JSON.parse(init.body);
      assert.equal(data.enabled,false);
      const item={...data,uid:String(outputs.length+1).repeat(32)};
      outputs.push(item);
      return json(item);
    }
    const index=outputs.findIndex(output=>url.pathname.endsWith('/'+output.uid));
    assert.ok(index>=0);
    if(method==='DELETE'){outputs.splice(index,1);return new Response(null,{status:204});}
    assert.equal(method,'PUT');
    outputs[index].enabled=JSON.parse(init.body).enabled;
    return json(outputs[index]);
  });
  async function send({data,staff=true,signedIn=staff,relay=staff,phone=false,room,source=origin}={}){
    const url=new URL('/api/coffee-live'+(room?'?chat=jiaen-coffee&room='+room:phone?'?phone=1':relay?'?relay=1':''),origin);
    const headers=new Headers();
    if(staff)headers.set('X-Merchant-Store','jiaen-coffee');
    if(signedIn)headers.set('Cookie','__Host-coffee-merchant-jiaen-coffee='+'a'.repeat(64));
    if(data){headers.set('Content-Type','application/json');headers.set('Origin',source);}
    const response=await handleCoffeeLive(new Request(url,{headers,...(data?{method:'POST',body:JSON.stringify(data)}:{})}),env,url);
    return {status:response.status,body:await response.json()};
  }

  const youtube={action:'add',platform:'youtube',url:'rtmps://a.rtmps.youtube.com/live2',key:destinationKey};
  const instagram={action:'add',platform:'instagram',url:'rtmps://live-upload.instagram.com:443/rtmp/',key:destinationKey};
  assert.equal((await send({data:youtube,signedIn:false})).status,401);
  assert.equal((await send({data:youtube,source:'https://other.example'})).status,403);
  assert.equal((await send({data:{...youtube,url:'rtmps://a.rtmps.youtube.com.example.com/live'}})).status,422);
  assert.equal((await send({data:{...youtube,platform:'other',url:'rtmp://127.0.0.1/live'}})).status,422);
  assert.equal((await send({data:{...youtube,platform:'douyin',url:'rtmps://push-rtmp-l1.douyincdn.com/live'}})).status,422);
  assert.equal((await send({data:{action:'source'}})).body.key,sourceKey);
  assert.equal((await send({data:youtube})).status,200);
  const added=await send({data:instagram});
  assert.deepEqual(added.body.outputs.map(({platform,enabled})=>({platform,enabled})),[
    {platform:'youtube',enabled:false},{platform:'instagram',enabled:false},
  ]);
  assert.ok(!JSON.stringify(added.body).includes(destinationKey));
  const start={action:'start',revision:0,title:'試播',cover:'',ids:[outputs[0].uid]};
  assert.equal((await send({data:start})).status,409);
  assert.deepEqual((await send({staff:false})).body.streams,[]);
  receiving=true;
  const started=await send({data:start});
  assert.equal(started.status,200);
  assert.deepEqual(outputs.map(output=>output.enabled),[true,false]);
  assert.equal((await send({data:{action:'stop',revision:1},relay:false})).status,409);
  const publicResponse=await send({staff:false});
  assert.equal(publicResponse.body.streams[0].playerUrl,`https://${host}/${input}/iframe`);
  assert.ok(!JSON.stringify(publicResponse.body).includes(destinationKey));
  receiving=false;
  assert.deepEqual((await send({staff:false})).body.streams,[]);
  assert.equal((await send({data:{action:'stop'}})).status,200);
  assert.deepEqual(outputs.map(output=>output.enabled),[false,false]);
  assert.equal((await send({data:{action:'remove',id:outputs[0].uid}})).status,200);

  const prepare={action:'prepare',title:'手機試播',cover:''};
  assert.equal((await send({phone:true,data:prepare,signedIn:false})).status,401);
  const reserved=await send({phone:true,data:prepare});
  assert.equal(reserved.status,200);
  const session=reserved.body.session;
  assert.deepEqual((await send({staff:false})).body.streams,[]);
  assert.equal((await send({phone:true,data:prepare})).status,409);
  assert.equal((await send({phone:true,data:{action:'start',session:'another-phone'}})).status,409);
  assert.equal((await send({phone:true,data:{action:'start',session}})).status,200);
  const watched=(await send({staff:false})).body.streams[0];
  assert.equal(watched.playerUrl,`https://${host}/${phoneInput}/iframe`);
  assert.equal(watched.portrait,true);
  assert.ok(!JSON.stringify(watched).includes(session));
  assert.equal((await send({room:watched.room,data:{body:'留言'},source:'https://other.example'})).status,403);
  const guestMessage=await send({room:watched.room,staff:false,data:{body:'有甜點嗎？'}});
  assert.equal(guestMessage.body.messages[0].name,'觀眾');
  const hostReply=await send({room:watched.room,data:{body:'今天有提拉米蘇。'}});
  assert.deepEqual(hostReply.body.messages.map(({name,body})=>[name,body]),[['觀眾','有甜點嗎？'],['嘉恩咖啡','今天有提拉米蘇。']]);
  assert.equal((await send({phone:true,data:{action:'renew',session}})).status,200);
  assert.equal((await send({phone:true,data:{action:'stop',session}})).status,200);
  assert.equal((await send({room:watched.room,staff:false})).status,404);
  assert.deepEqual((await send({staff:false})).body.streams,[]);

  delete env.COFFEE_STREAM_TOKEN;
  assert.equal((await send()).body.configured,false);
  assert.equal((await send({data:youtube})).status,503);
  const profile={action:'profile',platform:'youtube',channel:'https://www.youtube.com/@jnn358'};
  assert.equal((await send({data:profile,signedIn:false})).status,401);
  assert.equal((await send({data:{...profile,channel:'https://www.youtube.com.example.org/@jnn358'}})).status,422);
  assert.deepEqual((await send({data:profile})).body,{channel:profile.channel});
  assert.deepEqual((await send()).body.profiles,{youtube:profile.channel});
  assert.deepEqual((await send({staff:false})).body,{streams:[]});
});

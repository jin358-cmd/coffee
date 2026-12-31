import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import test from 'node:test';
import {handleCoffeeLive,liveStorage} from './coffee-live.mjs';

test('only the authenticated shop can publish a validated live stream, with independent preview and stop states',async()=>{
  const db=new DatabaseSync(':memory:');
  const storage={
    sql:{exec(query,...values){const rows=db.prepare(query).all(...values);return {toArray:()=>rows};}},
    transactionSync(fn){
      db.exec('BEGIN');
      try{const value=fn();db.exec('COMMIT');return value;}
      catch(err){db.exec('ROLLBACK');throw err;}
    },
  };
  const origin='https://coffee.example';
  const env={COFFEE_STAGE_ORIGIN:origin,CHAOXI_STAGE_MODE:'public_stage_fixture',
    COFFEE_LIVE_STORES:[{id:'jiaen-coffee',name:'嘉恩咖啡'}],
    COFFEE_COUPON_STORES:[{id:'jiaen-coffee',name:'嘉恩咖啡'}],
    CHAOXI_STAGE_ATTEMPTS:{getByName:()=>({seedCoupons:async()=>{},listCoupons:async()=>[{id:'test-dish',title:'公開餐點券'}]})},
    COFFEE_ACTIVITIES:{getByName:id=>{
      assert.equal(id,'live:jiaen-coffee');
      return {fetch:(url,init)=>liveStorage(new Request(url,init),storage)};
    }},
    MERCHANT_PAYMENT_STORE:{
      idFromName:id=>id,
      get:()=>({fetch:async request=>new Response(null,{status:(await request.json()).token==='a'.repeat(64)?204:401})}),
    },
  };
  function request({data,staff=false,signedIn=staff,query='',source=origin}={}){
    const url=new URL('/api/coffee-live'+query,origin);
    const headers=new Headers();
    if(staff)headers.set('X-Merchant-Store','jiaen-coffee');
    if(signedIn)headers.set('Cookie','__Host-coffee-merchant-jiaen-coffee='+'a'.repeat(64));
    if(data){headers.set('Origin',source);headers.set('Content-Type','application/json');}
    return handleCoffeeLive(new Request(url,{headers,...(data?{method:'POST',body:JSON.stringify(data)}:{})}),env,url);
  }
  const values={action:'start',revision:0,title:'下午咖啡',url:'https://www.youtube.com/live/AbcDefjkl_1',cover:''};
  assert.equal((await request({staff:true,signedIn:false,data:values})).status,401);
  assert.equal((await request({staff:true,data:values,source:'https://other.example'})).status,403);
  assert.equal((await request({staff:true,data:{...values,url:'https://youtube.com.other.example/live/AbcDefjkl_1'}})).status,422);
  assert.equal((await request({staff:true,data:{...values,productId:'missing'}})).status,422);
  assert.equal((await request({staff:true,data:{...values,couponId:'test-discount'}})).status,422);
  const catalog=(await (await request({staff:true,query:'?catalog=1'})).json());
  assert.ok(catalog.products.some(product=>product.id==='butter-croissant'));
  assert.deepEqual(catalog.offers,[{id:'test-dish',title:'公開餐點券'}]);
  const draft=await request({staff:true,data:{...values,action:'save'}});
  assert.equal((await draft.json()).active,false);
  assert.deepEqual(await (await request()).json(),{streams:[]});
  const live=await request({staff:true,data:{...values,revision:1,productId:'butter-croissant',couponId:'test-dish'}});
  assert.equal((await live.json()).active,true);
  const {streams}=await (await request()).json();
  assert.equal(streams[0].videoId,'AbcDefjkl_1');
  assert.equal(streams[0].title,'下午咖啡');
  assert.deepEqual(streams[0].product,{id:'butter-croissant',name:'奶油可頌'});
  assert.equal(streams[0].couponId,'test-dish');
  assert.ok(!Object.hasOwn(streams[0],'demo'));
  const {room}=streams[0];
  const chat='?chat=jiaen-coffee&room=';
  assert.equal((await request({query:chat+room,data:{body:'哪一款咖啡適合搭可頌？'}})).status,200);
  const staffReply=await request({staff:true,query:chat+room,data:{body:'可以試試馥列白。'}});
  assert.deepEqual((await staffReply.json()).messages.map(({name})=>name),['觀眾','嘉恩咖啡']);
  const demo=(await (await request({query:'?demo=1'})).json()).streams[0];
  assert.equal(demo.demo,true);
  const presence='?viewers=jiaen-coffee&room=';
  const first={viewer:crypto.randomUUID(),connection:crypto.randomUUID(),active:true};
  const duplicate={...first,connection:crypto.randomUUID()};
  const other={...first,viewer:crypto.randomUUID(),connection:crypto.randomUUID()};
  const report=async (data,target=room)=>(await (await request({query:presence+target,data})).json()).online;
  assert.equal((await request({query:presence+room,data:first,source:'https://other.example'})).status,403);
  assert.equal(await report(first),1);
  assert.equal(await report(duplicate),1);
  assert.equal(await report(other),2);
  assert.equal(await report({...first,active:false}),2);
  assert.equal(await report({...duplicate,active:false}),1);
  assert.equal(await report(first,demo.room),1);
  db.prepare('UPDATE live_viewers SET expires=0 WHERE room=?').run(room);
  assert.equal(await report({...first,active:false}),0);
  assert.equal(await report(first,demo.room),1);
  assert.deepEqual((await (await request({query:chat+demo.room})).json()).messages,[]);
  assert.equal((await request({query:chat+demo.room,data:{body:'示範留言'}})).status,200);
  assert.equal((await (await request({query:chat+room})).json()).messages.length,2);
  assert.equal((await request({staff:true,data:{...values,revision:2,action:'save'}})).status,200);
  assert.equal((await (await request()).json()).streams[0].room,room);
  assert.equal((await request({staff:true,data:{action:'stop',revision:1}})).status,409);
  assert.equal((await (await request({staff:true,data:{action:'stop',revision:3}})).json()).active,false);
  assert.equal((await request({query:chat+room})).status,404);
  assert.equal((await request({query:presence+room,data:first})).status,404);
  assert.deepEqual(await (await request()).json(),{streams:[]});
});

test('shop phone can start a sandbox picture stream that another device can watch',async()=>{
  const db=new DatabaseSync(':memory:');
  const storage={sql:{exec(query,...values){const rows=db.prepare(query).all(...values);return {toArray:()=>rows};}}};
  const origin='https://coffee.example',store='jiaen-coffee';
  const env={COFFEE_STAGE_ORIGIN:origin,CHAOXI_STAGE_MODE:'public_stage_fixture',
    COFFEE_LIVE_STORES:[{id:store,name:'嘉恩咖啡'}],
    COFFEE_ACTIVITIES:{getByName:()=>({fetch:(url,init)=>liveStorage(new Request(url,init),storage,env)})},
    MERCHANT_PAYMENT_STORE:{idFromName:id=>id,get:()=>({fetch:async()=>new Response(null,{status:204})})},
  };
  async function send({data,staff=false,query=''}={}){
    const url=new URL('/api/coffee-live'+query,origin);
    const headers=new Headers(staff?{'X-Merchant-Store':store,'Cookie':'__Host-coffee-merchant-'+store+'='+'a'.repeat(64)}:{});
    if(data){headers.set('Origin',origin);headers.set('Content-Type','application/json');}
    const response=await handleCoffeeLive(new Request(url,{headers,...(data?{method:'POST',body:JSON.stringify(data)}:{})}),env,url);
    return {status:response.status,body:await response.json()};
  }
  const phone='?phone=1';
  assert.equal((await send({staff:true,query:phone})).body.testMode,true);
  const prepared=await send({staff:true,query:phone,data:{action:'prepare',title:'手機現場',cover:''}});
  assert.equal(prepared.body.testMode,true);
  const session=prepared.body.session;
  assert.equal((await send({staff:true,query:phone,data:{action:'frame',session,frame:'bad'}})).status,409);
  const started=await send({staff:true,query:phone,data:{action:'start',session}});
  assert.equal(started.status,200);
  const live=(await send()).body.streams[0];
  assert.equal(live.title,'手機現場');
  assert.equal(live.testFrames,true);
  const frames='?frames='+store+'&room='+live.room;
  assert.deepEqual((await send({query:frames})).body,{frame:null});
  assert.equal((await send({staff:true,query:phone,data:{action:'frame',session,frame:'bad'}})).status,422);
  const frame='data:image/jpeg;base64,/9j/2Q==';
  assert.equal((await send({staff:true,query:phone,data:{action:'frame',session,frame}})).status,200);
  assert.equal((await send({query:frames})).body.frame,frame);
  assert.equal((await send({query:frames,data:{action:'frame',session,frame}})).status,404);
  assert.equal((await send({staff:true,query:phone,data:{action:'stop',session}})).status,200);
  assert.equal((await send({query:frames})).status,404);
  assert.deepEqual((await send()).body.streams,[]);
});

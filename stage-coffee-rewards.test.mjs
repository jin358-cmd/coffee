import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import test from 'node:test';
import {CoffeeRewardsStore,handleCoffeeRewards} from './coffee-rewards.mjs';

const origin='https://coffee.example';
const programs=[
  {id:'chain',name:'品牌共用卡',stores:[{id:'north',name:'北店'},{id:'south',name:'南店'}],earn:1,cost:2,reward:'飲品'},
  {id:'solo',name:'單店卡',stores:[{id:'other',name:'另一品牌'}],earn:1,cost:1,reward:'甜點'},
];

function fixture(){
  const objects=new Map();
  const env={COFFEE_REWARD_PROGRAMS:programs,
    COFFEE_REWARDS:{getByName(id){
      if(!objects.has(id)){
        const db=new DatabaseSync(':memory:');
        const storage={
          sql:{exec(query,...values){const rows=db.prepare(query).all(...values);return {toArray:()=>rows};}},
          transactionSync(run){
            db.exec('BEGIN');
            try{const result=run();db.exec('COMMIT');return result;}
            catch(error){db.exec('ROLLBACK');throw error;}
          },
        };
        const object=new CoffeeRewardsStore({storage});
        objects.set(id,{fetch:(url,init)=>object.fetch(new Request(url,init)),db});
      }
      return objects.get(id);
    }},
    MERCHANT_PAYMENT_STORE:{
      idFromName:id=>id,
      get:id=>({fetch:async request=>{
        const {token}=await request.json();
        const store=id.split(':').at(-1);
        const allowed={north:'a',south:'b',other:'c'}[store];
        return new Response(null,{status:allowed&&token===allowed.repeat(64)?204:401});
      }}),
    },
  };
  const url=new URL('/api/coffee-rewards',origin);
  async function call({input,store,cookie,source=origin,demo=false}={}){
    const headers={};
    if(store)headers['X-Merchant-Store']=store;
    if(cookie)headers.Cookie=cookie;
    if(input)headers.Origin=source;
    if(input)headers['Content-Type']='application/json';
    if(demo==='repeat')headers['CF-Connecting-IP']='192.0.2.2';
    const target=demo?new URL(demo==='repeat'?'?demo=repeat':'?demo=1',url):url;
    const response=await handleCoffeeRewards(new Request(target,{headers,...(input?{method:'POST',body:JSON.stringify(input)}:{})}),env,target);
    return {status:response.status,data:await response.json(),cookie:response.headers.get('Set-Cookie')?.split(';')[0]};
  }
  const staff=(store,input)=>call({store,input,cookie:'__Host-coffee-merchant-'+store+'='+{north:'a',south:'b',other:'c'}[store].repeat(64)});
  return {call,staff,objects,env};
}

test('stamp design and card colors persist for member cards',async()=>{
  const {call,staff}=fixture();
  const configured={action:'configure',program:'chain',cardName:'新集點卡',cardPoints:10,earn:1,minimumSpend:0,
    validThrough:'',earnTerms:'',rewards:[{name:'飲品',cost:2,terms:''}],
    rewardStamp:'cake',rewardStampStyle:{size:56,gap:8,rowGap:14,columns:5,earnedColor:'#fff0ce',unearnedColor:'#d0dacf'},
    rewardCardAppearance:{background:'#f6e2b7',textColor:'#203c32'}};
  assert.equal((await staff('north',configured)).status,200);
  const member=await call();
  assert.equal(member.data.cards.find(card=>card.id==='chain').rewardStamp,'cake');
  assert.equal(member.data.cards.find(card=>card.id==='chain').rewardStampStyle.rowGap,14);
  assert.equal(member.data.cards.find(card=>card.id==='chain').rewardCardAppearance.textColor,'#203c32');
  assert.equal((await staff('north',{...configured,rewardStamp:'unknown'})).status,422);
});

test('reusable test claims add one point per scan in an isolated ledger',async()=>{
  const {call,staff,env,objects}=fixture();
  const demo='repeat';
  assert.equal((await call({demo})).status,404);
  Object.assign(env,{COFFEE_REWARD_DEMO_PROGRAM:'chain',COFFEE_STAGE_ORIGIN:origin,
    CHAOXI_STAGE_MODE:'public_stage_fixture',COFFEE_ACTIVITY_RATE_LIMIT:{limit:async()=>({success:true})}});
  const {cookie,data}=await call({demo});
  assert.equal(data.cards[0].points,0);
  assert.deepEqual(data.cards.map(card=>card.id),['chain','solo']);
  const input={action:'claim-test-point',requestId:'b3da7e03-3f13-4e6f-aaf7-db44086df976'};
  assert.equal((await call({demo,input})).status,401);
  assert.equal((await call({demo,cookie,input,source:'https://other.example'})).status,403);
  assert.equal((await call({demo,cookie,input})).data.points,1);
  const retry=await call({demo,cookie,input});
  assert.equal(retry.data.repeated,true);
  assert.equal(retry.data.points,1);
  const second=await call({demo,cookie,input:{...input,requestId:'e0cb8156-c4ee-49f9-9109-0f1f00396d4b'}});
  assert.equal(second.data.points,2);
  assert.equal((await call({demo,cookie,input:{...input,program:'solo',requestId:'797c3c89-14f8-4863-b353-a9d65dfe39de'}})).data.points,1);
  assert.deepEqual((await call({demo,cookie})).data.cards.map(card=>card.points),[2,1]);
  const {data:{code}}=await call({demo,cookie,input:{action:'request-reward',program:'chain',rewardId:'default'}});
  assert.match(code,/^[a-f0-9]{16}$/);
  assert.equal((await call({demo,cookie,input:{action:'confirm-reward',program:'chain',code}})).data.points,0);
  assert.equal((await staff('north',{action:'redeem',program:'chain',code})).status,404);
  assert.equal((await staff('north',{action:'redeem',program:'chain',code,testMode:true})).status,409);
  assert.equal((await call({demo,cookie})).data.cards[0].redeemed[0].store,'online');
  assert.equal((await call({cookie})).data.cards[0].points,0);
  assert.equal(objects.get('chain').db.prepare('SELECT count(*) AS total FROM receipts').get().total,0);
});

test('Jiaen five-point QR can award repeatedly while each confirmation remains retry-safe',async()=>{
  const {call,env}=fixture();
  Object.assign(env,{COFFEE_REWARD_DEMO_PROGRAM:'chain',COFFEE_STAGE_ORIGIN:origin,
    CHAOXI_STAGE_MODE:'public_stage_fixture',COFFEE_ACTIVITY_RATE_LIMIT:{limit:async()=>({success:true})}});
  const {cookie}=await call({demo:'repeat'});
  const claim={action:'claim-test-point',points:5,requestId:'46fbf33b-7028-444f-8098-843ec5a128ab'};
  assert.equal((await call({demo:'repeat',cookie,input:claim})).data.points,5);
  assert.equal((await call({demo:'repeat',cookie,input:claim})).data.repeated,true);
  assert.equal((await call({demo:'repeat',cookie,input:{...claim,requestId:'9e08cfa2-f245-4c4c-818d-b55f2189ef55'}})).data.points,10);
  assert.equal((await call({demo:'repeat',cookie})).data.cards[0].points,10);
  assert.equal((await call()).data.cards[0].points,0);
  assert.equal((await call({demo:'repeat',cookie,input:{...claim,points:10}})).status,422);
});

test('five repeat-scan points unlock Jiaen tea while the Chaoxi card stays separate',async()=>{
  const {call,env}=fixture();
  env.COFFEE_REWARD_PROGRAMS=[
    {id:'jiaen-coffee',name:'嘉恩咖啡集點卡',stores:[{id:'jiaen-coffee',name:'嘉恩咖啡'}],earn:1,cost:5,reward:'紅茶',
      rewards:[{id:'demo-tea',name:'紅茶',cost:5,terms:'紅茶一杯'}]},
    {id:'chaoxi',name:'巢栖飯堂集點卡',stores:[{id:'chaoxi',name:'巢栖飯堂'}],earn:1,cost:5,reward:'紅茶',
      rewards:[{id:'chaoxi-tea',name:'紅茶',cost:5,terms:'紅茶一杯'}]},
  ];
  Object.assign(env,{COFFEE_REWARD_DEMO_PROGRAM:'jiaen-coffee',COFFEE_STAGE_ORIGIN:origin,
    CHAOXI_STAGE_MODE:'public_stage_fixture',COFFEE_ACTIVITY_RATE_LIMIT:{limit:async()=>({success:true})}});
  const {cookie,data}=await call({demo:'repeat'});
  assert.deepEqual(data.cards.map(card=>card.id),['jiaen-coffee','chaoxi']);
  for(let i=0;i<5;i++){
    const claim=await call({demo:'repeat',cookie,input:{action:'claim-test-point',requestId:crypto.randomUUID()}});
    assert.equal(claim.data.points,i+1);
  }
  const cards=(await call({demo:'repeat',cookie})).data.cards;
  assert.deepEqual(cards.map(card=>card.points),[5,0]);
  const {data:{code}}=await call({demo:'repeat',cookie,input:{action:'request-reward',program:'jiaen-coffee',rewardId:'demo-tea'}});
  const confirmed=await call({demo:'repeat',cookie,input:{action:'confirm-reward',program:'jiaen-coffee',code}});
  assert.equal(confirmed.data.points,0);
  assert.equal(confirmed.data.redeemed[0].reward,'紅茶');
  assert.equal((await call({demo:'repeat',cookie})).data.cards[1].points,0);
});

test('new purchase rule replaces legacy defaults and merchant can edit card content',async()=>{
  const {call,staff,env}=fixture();
  const old={action:'configure',program:'chain',earn:3,minimumSpend:0,validThrough:'',earnTerms:'舊規則',reward:'飲品',cost:2,rewardTerms:''};
  assert.equal((await staff('north',old)).status,200);
  env.COFFEE_REWARD_PROGRAMS=[{...programs[0],policyVersion:2,earn:1,minimumSpend:100,
    earnTerms:'點數只限當日同時段同桌消費帳單計算。'}];
  const changed=(await staff('north')).data.programs[0];
  assert.equal(changed.minimumSpend,100);
  assert.equal(changed.earn,1);
  assert.match(changed.earnTerms,/當日同時段/);
  const {cookie,data:{member}}=await call();
  assert.equal((await staff('north',{action:'earn',program:'chain',member,receipt:'BILL-100',amount:99})).status,422);
  assert.equal((await staff('north',{action:'earn',program:'chain',member,receipt:'BILL-100',amount:100})).data.points,1);
  const edit={...old,cardName:'新集點卡名稱',earn:2,minimumSpend:150,earnTerms:'店家更新的條件'};
  assert.equal((await staff('north',edit)).status,200);
  assert.equal((await staff('north')).data.programs[0].cardName,'新集點卡名稱');
  const card=(await call({cookie})).data.cards[0];
  assert.equal(card.name,'新集點卡名稱');
  assert.equal(card.minimumSpend,150);
  assert.equal(card.earnTerms,'店家更新的條件');
  Object.assign(env,{COFFEE_REWARD_DEMO_PROGRAM:'chain',COFFEE_STAGE_ORIGIN:origin,CHAOXI_STAGE_MODE:'public_stage_fixture'});
  const testCard=(await call({demo:'repeat'})).data.cards[0];
  assert.equal(testCard.name,'新集點卡名稱');
  assert.equal(testCard.minimumSpend,150);
  assert.equal(testCard.earnTerms,'店家更新的條件');
});

test('card point version restores ten stamps without resetting other merchant rules',async()=>{
  const {call,staff,env}=fixture();
  const configured={action:'configure',program:'chain',cardName:'自訂集點卡',cardPoints:7,
    earn:3,minimumSpend:80,validThrough:'',earnTerms:'自訂條件',
    rewards:[{name:'飲品',cost:5,terms:''}]};
  assert.equal((await staff('north',configured)).status,200);
  const {cookie}=await call();
  assert.equal((await call({cookie})).data.cards[0].cardPoints,7);
  env.COFFEE_REWARD_PROGRAMS=[{...programs[0],cardPoints:10,cardPointsVersion:1}];
  const card=(await call({cookie})).data.cards[0];
  assert.equal(card.cardPoints,10);
  assert.equal(card.points,0);
  assert.equal(card.cardName,'自訂集點卡');
  assert.equal(card.minimumSpend,80);
  const form=(await staff('north')).data.programs[0];
  assert.equal(form.cardPoints,10);
  assert.equal(form.earn,3);
  assert.equal((await staff('north',{...configured,cardPoints:8})).status,200);
  assert.equal((await call({cookie})).data.cards[0].cardPoints,8);
});

test('brand branches share one ledger, and another brand and unauthorized browser stay isolated',async()=>{
  const {call,staff}=fixture();
  const {cookie,data:{member}}=await call();
  const earn={action:'earn',program:'chain',member,receipt:'ORDER-123'};
  assert.equal((await call({input:earn,store:'north'})).status,401);
  assert.equal((await staff('other',earn)).status,403);
  assert.equal((await staff('north',earn)).data.points,1);
  assert.equal((await staff('north',earn)).data.repeated,true);
  assert.equal((await staff('south',earn)).data.points,2);
  assert.equal((await staff('other',{...earn,program:'solo'})).data.points,1);
  const issue={action:'request-reward',program:'chain'};
  assert.equal((await call({cookie,input:issue,source:'https://other.example'})).status,403);
  const {data:{code}}=await call({cookie,input:issue});
  assert.match(code,/^[a-f0-9]{16}$/);
  assert.equal((await call({cookie,input:issue})).data.code,code);
  const redeem={action:'redeem',program:'chain',code};
  const results=await Promise.all([staff('north',redeem),staff('south',redeem)]);
  assert.deepEqual(results.map(item=>item.status).sort(),[200,409]);
  const {data:{cards}}=await call({cookie});
  assert.deepEqual(cards.map(card=>card.points),[0,1]);
  assert.deepEqual(cards[0].history.map(event=>event.delta),[-2,1,1]);
});

test('expiry and staff retries cannot debit a reward twice',async()=>{
  const {call,staff,objects}=fixture();
  const {cookie,data:{member}}=await call();
  await staff('other',{action:'earn',program:'solo',member,receipt:'BILL-1'});
  const issue={action:'request-reward',program:'solo'};
  const {data:{code:old}}=await call({cookie,input:issue});
  objects.get('solo').db.exec('UPDATE rewards SET expires=0');
  assert.equal((await staff('other',{action:'redeem',program:'solo',code:old})).status,410);
  const {data:{code}}=await call({cookie,input:issue});
  assert.notEqual(code,old);
  const redeem={action:'redeem',program:'solo',code};
  assert.equal((await staff('other',redeem)).data.points,0);
  assert.equal((await staff('other',redeem)).data.repeated,true);
  assert.equal((await call({cookie,input:issue})).status,409);
});

test('merchant rules persist across branches and enforce the purchase minimum and redemption threshold',async()=>{
  const {call,staff}=fixture();
  const {cookie,data:{member}}=await call();
  const settings={action:'configure',program:'chain',earn:3,cost:5,minimumSpend:250,validThrough:'2099-12-31',
    earnTerms:'Set meals qualify',reward:'招牌咖啡',rewardTerms:'請於門市出示兌換碼'};
  assert.equal((await staff('other',settings)).status,403);
  assert.equal((await staff('north',{...settings,validThrough:'2099-02-30'})).status,422);
  assert.equal((await staff('north',settings)).status,200);
  assert.equal((await staff('south')).data.programs[0].earn,3);
  const earn={action:'earn',program:'chain',member,receipt:'SALE-01'};
  assert.equal((await staff('north',earn)).status,422);
  assert.equal((await staff('north',{...earn,amount:249})).status,422);
  assert.equal((await staff('north',{...earn,amount:250})).data.points,3);
  const issue={action:'request-reward',program:'chain'};
  assert.equal((await call({cookie,input:issue})).status,409);
  assert.equal((await staff('south',{...earn,amount:300})).data.points,6);
  const {data:{code,cost,reward}}=await call({cookie,input:issue});
  assert.equal(cost,5);
  assert.equal(reward,'招牌咖啡');
  const redeem={action:'redeem',program:'chain',code};
  const expired={...settings,validThrough:'2000-01-01'};
  assert.equal((await staff('north',expired)).status,200);
  assert.equal((await call({cookie,input:issue})).status,410);
  assert.equal((await staff('north',{...earn,amount:250,receipt:'SALE-02'})).status,410);
  assert.equal((await staff('south',redeem)).status,410);
  assert.equal((await staff('north',{...settings,validThrough:''})).status,200);
  assert.equal((await staff('south',redeem)).data.points,1);
  const {data:{cards}}=await call({cookie});
  assert.equal(cards[0].rewardTerms,settings.rewardTerms);
  assert.equal(cards[0].validThrough,'');
  assert.ok(cards[0].lastEarned>0);
  assert.equal(cards[0].redeemed[0].reward,'招牌咖啡');
  assert.equal(cards[0].redeemed[0].store,'south');
  assert.ok(cards[0].redeemed[0].redeemedAt>0);
  assert.equal(cards[1].minimumSpend,0);
});

test('reward tiers issue distinct codes, share one balance and preserve legacy codes',async()=>{
  const {call,staff}=fixture();
  const {cookie,data:{member}}=await call();
  const earn={action:'earn',program:'chain',member};
  for(let i=0;i<10;i++)await staff('north',{...earn,receipt:'TIER-'+i});
  const issue={action:'request-reward',program:'chain'};
  const legacy=(await call({cookie,input:issue})).data;
  const settings={action:'configure',program:'chain',earn:1,minimumSpend:0,validThrough:'',earnTerms:'',rewards:[
    {id:'waffle',name:'鬆餅',cost:10,terms:'限內用'},
    {name:'紅茶',cost:5,terms:''},
  ]};
  const {data:configured}=await staff('north',settings);
  const [tea,waffle]=configured.rewards;
  assert.equal(tea.name,'紅茶');
  assert.equal(waffle.terms,'限內用');
  assert.ok(tea.id);
  const {data:{cards}}=await call({cookie});
  assert.deepEqual(cards[0].rewards,[tea,waffle]);
  assert.equal((await call({cookie,input:{...issue,rewardId:'missing'}})).status,404);
  const teaCode=(await call({cookie,input:{...issue,rewardId:tea.id}})).data;
  const waffleCode=(await call({cookie,input:{...issue,rewardId:waffle.id}})).data;
  assert.notEqual(teaCode.code,waffleCode.code);
  assert.equal((await call({cookie,input:{...issue,rewardId:tea.id}})).data.code,teaCode.code);
  assert.equal((await staff('south',{action:'redeem',program:'chain',code:legacy.code})).data.points,8);
  assert.equal((await staff('south',{action:'redeem',program:'chain',code:waffleCode.code})).status,409);
  assert.equal((await staff('south',{action:'redeem',program:'chain',code:teaCode.code})).data.points,3);
  assert.equal((await staff('south',{action:'redeem',program:'chain',code:teaCode.code})).data.repeated,true);
  const duplicate={...settings,rewards:[waffle,waffle]};
  assert.equal((await staff('north',duplicate)).status,422);
});

test('a pre-existing reward ledger upgrades with issued codes and configuration intact',async()=>{
  const db=new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE IF NOT EXISTS cards (member TEXT PRIMARY KEY, points INTEGER NOT NULL DEFAULT 0 CHECK(points >= 0));
    CREATE TABLE rewards (code TEXT PRIMARY KEY, member TEXT NOT NULL, cost INTEGER NOT NULL, reward TEXT NOT NULL, expires INTEGER NOT NULL, used_store TEXT);
    CREATE UNIQUE INDEX rewards_pending_member ON rewards(member) WHERE used_store IS NULL;
    CREATE TABLE program_rules (id INTEGER PRIMARY KEY, data TEXT NOT NULL);
    INSERT INTO cards VALUES ('member', 6);
    INSERT INTO rewards VALUES ('code', 'member', 3, 'Coffee', ${Date.now()+60000}, NULL);
    INSERT INTO program_rules VALUES (1, '{"earn":1,"cost":3,"reward":"Coffee","rewardTerms":"In store"}');
  `);
  const storage={
    sql:{exec(query,...values){const rows=db.prepare(query).all(...values);return {toArray:()=>rows};}},
    transactionSync:run=>run(),
  };
  const object=new CoffeeRewardsStore({storage});
  const send=async(action,body)=>(await object.fetch(new Request('https://rewards.internal/'+action,{
    method:'POST',body:JSON.stringify({member:'member',program:programs[0],...body}),
  }))).json();
  const card=await send('card');
  assert.deepEqual(card.rewards,[{id:'default',name:'Coffee',cost:3,terms:'In store'}]);
  assert.equal((await send('request-reward',{rewardId:'default'})).code,'code');
  assert.equal((await send('redeem',{code:'code',store:'north'})).points,3);
});

test('staff can issue or directly award 1–10 points and a scan credits only one member',async()=>{
  const {call,staff,objects}=fixture();
  const first=await call();
  const second=await call();
  const issue={action:'issue-points',program:'chain',receipt:'ISSUE-101',points:7};
  assert.equal((await call({input:issue,store:'north'})).status,401);
  assert.equal((await staff('north',{...issue,points:11})).status,422);
  const {data:{url,qr,points}}=await staff('north',issue);
  assert.equal(points,7);
  assert.match(qr,/^<svg/);
  assert.equal((await staff('north',issue)).data.url,url);
  const code=new URL(url).hash.split('.').at(-1);
  const claim={action:'claim-points',program:'chain',code};
  assert.equal((await staff('north',{...issue,action:'add-points',member:first.data.member})).status,409);
  const awarded=await Promise.all([first,second].map(member=>call({input:claim,cookie:member.cookie})));
  assert.deepEqual(awarded.map(response=>response.status).sort(),[200,409]);
  const winner=awarded[0].status===200?first:second;
  assert.equal((await call({input:claim,cookie:winner.cookie})).data.repeated,true);
  const direct={...issue,action:'add-points',receipt:'ISSUE-102',points:3,member:winner.data.member};
  assert.equal((await staff('north',direct)).data.points,10);
  assert.equal((await staff('north',direct)).data.repeated,true);
  const expired=(await staff('north',{...issue,receipt:'ISSUE-103'})).data.url.split('.').at(-1);
  objects.get('chain').db.prepare('UPDATE point_grants SET expires=0 WHERE code=?').run(expired);
  assert.equal((await call({input:{...claim,code:expired},cookie:winner.cookie})).status,410);
});

test('sandbox demo has a separate identity and receives the initial six points once',async()=>{
  const {call,staff,env}=fixture();
  assert.equal((await call({demo:true})).status,404);
  env.CHAOXI_STAGE_MODE='public_stage_fixture';
  env.COFFEE_REWARD_DEMO_PROGRAM='chain';
  const normal=await call();
  const demo=await call({demo:true,cookie:normal.cookie});
  assert.notEqual(normal.data.member,demo.data.member);
  assert.match(demo.cookie,/^__Host-coffee-rewards-demo=/);
  assert.equal(demo.data.cards.length,1);
  assert.equal(demo.data.cards[0].points,6);
  const rewards=await call({demo:true,cookie:demo.cookie,input:{action:'request-reward',program:'chain'}});
  await staff('north',{action:'redeem',program:'chain',code:rewards.data.code});
  assert.equal((await call({demo:true,cookie:demo.cookie})).data.cards[0].points,4);
  assert.equal((await call({cookie:normal.cookie})).data.cards[0].points,0);
});

test('confirmed reward immediately moves into dated history and staff do not debit it twice',async()=>{
  const {call,staff,env}=fixture();
  const {cookie,data:{member}}=await call();
  await call({cookie,input:{action:'save-member-identity',phone:'0912345678'}});
  env.COFFEE_ACCOUNTS={getByName:()=>({fetch:async(_url,init)=>{
    const {members}=JSON.parse(init.body);
    return Response.json({names:Object.fromEntries(members.map(id=>[id,id===member?'測試會員':''])),phones:{}});
  }})};
  for(const receipt of ['ORDER-1','ORDER-2','ORDER-3'])await staff('north',{action:'earn',program:'chain',member,receipt});
  const {data:{code}}=await call({cookie,input:{action:'request-reward',program:'chain',rewardId:'default'}});
  const confirm={action:'confirm-reward',program:'chain',code};
  const another=await call();
  assert.equal((await call({cookie:another.cookie,input:confirm})).status,404);
  const confirmed=await Promise.all([call({cookie,input:confirm}),call({cookie,input:confirm})]);
  assert.deepEqual(confirmed.map(item=>item.data.points),[1,1]);
  const item=confirmed[0].data.redeemed[0];
  assert.equal(item.code,null);
  assert.equal(item.reward,'飲品');
  assert.ok(item.redeemedAt>0);
  assert.equal((await staff('south',{action:'redeem',program:'chain',code})).status,409);
  const card=(await call({cookie})).data.cards[0];
  assert.deepEqual(card.history.map(event=>event.delta),[-2,1,1,1]);
  assert.equal(card.redeemed[0].redeemedAt,item.redeemedAt);
  assert.equal(card.redeemed[0].code,null);
  assert.equal(card.redeemed[0].store,'online');
  const record=await staff('south',{action:'redemption-history',program:'chain'});
  assert.equal(record.data.items[0].reward,'飲品');
  assert.equal(record.data.items[0].name,'測試會員');
  assert.equal(record.data.items[0].phone,'0912345678');
  assert.equal(record.data.items[0].member,undefined);
  assert.ok(record.data.items[0].usedAt>0);
});

test('quick points is retry-safe without a merchant-entered receipt number',async()=>{
  const {call,staff}=fixture();
  const customer=await call();
  const quick={action:'issue-points',program:'chain',points:6,requestId:'06a210c9-0d11-40be-b793-fa65c24c4cb1'};
  const issued=await staff('north',quick);
  assert.equal(issued.status,200);
  assert.equal((await staff('north',quick)).data.url,issued.data.url);
  assert.equal((await staff('north',{...quick,requestId:'invalid'})).status,422);
  const claim={action:'claim-points',program:'chain',code:issued.data.url.split('.').at(-1)};
  assert.equal((await call({cookie:customer.cookie,input:claim})).data.points,6);
  assert.equal((await staff('north',quick)).status,409);
  const direct={...quick,points:4,requestId:'16a210c9-0d11-40be-b793-fa65c24c4cb1',action:'add-points',member:customer.data.member};
  assert.equal((await staff('north',direct)).data.points,10);
  assert.equal((await staff('north',direct)).data.repeated,true);
});

test('member QR credits exactly once after staff confirmation and the customer sees the new points',async()=>{
  const {call,staff,objects}=fixture();
  const customer=await call();
  const other=await call();
  const open={action:'open-member-qr',program:'chain'};
  assert.equal((await call({input:open})).status,401);
  const {data:qr}=await call({cookie:customer.cookie,input:open});
  assert.equal(qr.points,0);
  assert.match(qr.qr,/^<svg/);
  assert.match(qr.code,/^[a-f0-9]{32}$/);
  assert.ok(qr.expires<=Date.now()+60000);
  assert.equal((await call({cookie:customer.cookie,input:open})).data.code,qr.code);
  const watch={action:'watch-member-qr',program:'chain',code:qr.code};
  assert.equal((await call({cookie:other.cookie,input:watch})).status,404);
  assert.deepEqual((await call({cookie:customer.cookie,input:watch})).data,{pending:true});
  const inspect={action:'inspect-member-qr',program:'chain',code:qr.code};
  assert.equal((await call({input:inspect,store:'north'})).status,401);
  assert.equal((await staff('other',inspect)).status,403);
  assert.equal((await staff('north',{...inspect,program:'solo'})).status,403);
  assert.equal((await staff('north',inspect)).status,200);
  assert.equal((await call({cookie:customer.cookie})).data.cards[0].points,0);
  const confirm={...inspect,action:'award-member-qr',points:4};
  assert.equal((await staff('north',{...confirm,points:11})).status,422);
  assert.equal((await staff('north',{...confirm,points:0})).status,422);
  const [first,second]=await Promise.all([staff('north',confirm),staff('south',confirm)]);
  assert.deepEqual([first.status,second.status].sort(),[200,409]);
  const winner=first.status===200?'north':'south';
  assert.equal((await staff(winner,confirm)).data.repeated,true);
  assert.equal((await staff(winner,{...confirm,points:3})).status,409);
  assert.deepEqual((await call({cookie:customer.cookie,input:watch})).data,{points:4,earned:4});
  const next=(await call({cookie:customer.cookie,input:open})).data;
  assert.notEqual(next.code,qr.code);
  objects.get('chain').db.prepare('UPDATE member_qr SET expires=0 WHERE code=?').run(next.code);
  assert.equal((await staff('north',{...confirm,code:next.code})).status,410);
  assert.equal((await call({cookie:customer.cookie,input:{...watch,code:next.code}})).status,410);
  assert.equal((await call({cookie:customer.cookie})).data.cards[0].points,4);
});

test('linked carrier and phone identify the same member without exposing or authenticating their account',async()=>{
  const {call,staff}=fixture();
  const customer=await call();
  const another=await call();
  const carrier='/ABC1234';
  const phone='0912345678';
  const save={action:'save-member-identity',carrier,phone:'+886 912-345-678'};
  assert.equal((await call({input:save})).status,401);
  assert.deepEqual((await call({cookie:customer.cookie,input:save})).data,{exists:true,carrier,phone,phonePreviouslyBound:true});
  const occupied=await call({cookie:another.cookie,input:save});
  assert.equal(occupied.status,409);
  assert.match(occupied.data.error,/手機號碼仍綁定另一個會員帳號/);
  const scan={action:'inspect-member-identity',program:'chain',identity:carrier};
  assert.equal((await call({store:'north',input:scan})).status,401);
  assert.deepEqual((await staff('north',scan)).data,{kind:'carrier'});
  assert.deepEqual((await staff('north',{...scan,identity:phone})).data,{kind:'phone'});
  const award={...scan,action:'award-member-identity',points:2,requestId:'c57d96c6-f321-4961-a386-fd9f935922a9'};
  assert.equal((await staff('north',award)).data.points,2);
  assert.equal((await staff('north',award)).data.repeated,true);
  assert.equal((await staff('south',{...award,identity:phone,requestId:'02e14150-a98b-4560-8ab1-482ff805be14'})).data.points,4);
  assert.equal((await call({cookie:another.cookie,input:{action:'member-balance',program:'chain'}})).data.points,0);
  assert.equal((await call({cookie:customer.cookie,input:{action:'member-balance',program:'chain'}})).data.points,4);
  assert.equal((await call({cookie:customer.cookie,input:{action:'save-member-identity',carrier:''}})).status,200);
  assert.equal((await staff('north',scan)).status,404);
  assert.equal((await staff('north',{...scan,identity:phone})).status,200);
});

test('phone change requires confirmation, rejects a bound number, and forfeits every card balance',async()=>{
  const {call,staff,objects}=fixture();
  const first=await call();
  const second=await call();
  const oldPhone='0912345678',newPhone='0987654321';
  await call({cookie:first.cookie,input:{action:'save-member-identity',phone:oldPhone}});
  await call({cookie:second.cookie,input:{action:'save-member-identity',phone:newPhone}});
  await call({cookie:first.cookie});
  await call({cookie:first.cookie,input:{action:'member-static-qr',program:'chain'}});
  const oldCode=objects.get('profile:checkout-identities').db.prepare('SELECT code FROM member_fixed_codes').get().code;
  await staff('north',{action:'award-member-identity',program:'chain',identity:oldPhone,points:3,requestId:'c57d96c6-f321-4961-a386-fd9f935922a9'});
  await staff('other',{action:'award-member-identity',program:'solo',identity:oldPhone,points:2,requestId:'02e14150-a98b-4560-8ab1-482ff805be14'});
  const change={action:'change-member-phone',phone:newPhone,confirmForfeit:true};
  assert.equal((await call({cookie:first.cookie,input:{...change,confirmForfeit:false}})).status,422);
  assert.equal((await call({cookie:first.cookie,input:change})).status,409);
  assert.deepEqual((await call({cookie:first.cookie})).data.cards.map(card=>card.points),[3,2]);
  assert.equal((await call({cookie:second.cookie,input:{action:'save-member-identity',phone:''}})).status,409);
  await call({cookie:second.cookie,input:{action:'release-member-phone',confirmForfeit:true}});
  assert.equal((await call({cookie:first.cookie,input:{action:'save-member-identity',phone:newPhone}})).status,409);
  const changed=await call({cookie:first.cookie,input:change});
  assert.equal(changed.status,200);
  assert.equal(changed.data.phone,newPhone);
  const forfeitedCards=(await call({cookie:first.cookie})).data.cards;
  assert.deepEqual(forfeitedCards.map(card=>card.points),[0,0]);
  assert.ok(forfeitedCards.some(card=>card.history.some(event=>event.store==='phone-change'&&event.delta===-3)));
  assert.equal((await staff('north',{action:'inspect-member-identity',program:'chain',identity:oldPhone})).status,404);
  assert.equal((await staff('north',{action:'inspect-member-identity',program:'chain',identity:newPhone})).status,200);
  assert.equal((await staff('north',{action:'inspect-member-qr',program:'chain',code:oldCode})).status,404);
  await call({cookie:first.cookie,input:{action:'member-static-qr',program:'chain'}});
  assert.notEqual(objects.get('profile:checkout-identities').db.prepare('SELECT code FROM member_fixed_codes').get().code,oldCode);
  assert.equal(objects.get('chain').db.prepare("SELECT delta FROM point_events WHERE store='phone-change'").get().delta,-3);
});

test('card owner can release a bound phone with point forfeiture before another device binds it',async()=>{
  const {call,staff}=fixture();
  const original=await call();
  const replacement=await call();
  const phone='0989098468';
  assert.equal((await call({cookie:original.cookie,input:{action:'save-member-identity',phone}})).status,200);
  await staff('north',{action:'award-member-identity',program:'chain',identity:phone,points:3,requestId:'a57d96c6-f321-4961-a386-fd9f935922a9'});
  assert.equal((await call({cookie:replacement.cookie,input:{action:'save-member-identity',phone}})).status,409);
  assert.equal((await call({cookie:replacement.cookie,input:{action:'release-member-phone',confirmForfeit:true}})).status,409);
  assert.equal((await call({cookie:original.cookie,input:{action:'release-member-phone'}})).status,422);
  const released=await call({cookie:original.cookie,input:{action:'release-member-phone',confirmForfeit:true}});
  assert.equal(released.status,200);
  assert.equal(released.data.phone,'');
  assert.equal((await call({cookie:original.cookie})).data.cards[0].points,0);
  const autoRebind=await call({cookie:replacement.cookie,input:{action:'save-member-identity',phone,autoBind:true}});
  assert.equal(autoRebind.status,409);
  assert.match(autoRebind.data.error,/手動儲存/);
  assert.equal((await call({cookie:replacement.cookie,input:{action:'save-member-identity',phone}})).status,200);
  assert.equal((await staff('north',{action:'inspect-member-identity',program:'chain',identity:phone})).status,200);
});

test('releasing the same phone again forfeits newly earned points on every card',async()=>{
  const {call,staff,objects}=fixture();
  const customer=await call();
  const phone='0989098468';
  const award=async(suffix)=>{
    await staff('north',{action:'award-member-identity',program:'chain',identity:phone,points:3,requestId:`a57d96c6-f321-4961-a386-fd9f935922${suffix}`});
    await staff('other',{action:'award-member-identity',program:'solo',identity:phone,points:2,requestId:`02e14150-a98b-4560-8ab1-482ff805be${suffix}`});
  };
  assert.equal((await call({cookie:customer.cookie,input:{action:'save-member-identity',phone}})).status,200);
  await award('a1');
  assert.deepEqual((await call({cookie:customer.cookie})).data.cards.map(card=>card.points),[3,2]);
  assert.equal((await call({cookie:customer.cookie,input:{action:'release-member-phone',confirmForfeit:true}})).status,200);
  assert.deepEqual((await call({cookie:customer.cookie})).data.cards.map(card=>card.points),[0,0]);
  assert.equal((await call({cookie:customer.cookie,input:{action:'change-member-phone',phone,confirmForfeit:true}})).status,200);
  await award('a2');
  assert.deepEqual((await call({cookie:customer.cookie})).data.cards.map(card=>card.points),[3,2]);
  assert.equal((await call({cookie:customer.cookie,input:{action:'release-member-phone',confirmForfeit:true}})).status,200);
  assert.deepEqual((await call({cookie:customer.cookie})).data.cards.map(card=>card.points),[0,0]);
  for(const program of ['chain','solo']){
    const events=objects.get(program).db.prepare("SELECT delta FROM point_events WHERE store='phone-change'").all();
    assert.equal(events.length,2);
    assert.deepEqual(events.map(event=>event.delta),program==='chain'?[-3,-3]:[-2,-2]);
  }
});

test('one phone-bound member QR credits the store selected by staff without changing its code',async()=>{
  const {call,staff,objects}=fixture();
  const customer=await call();
  const other=await call();
  const program='chain';
  const phone='0912345678';
  await call({cookie:customer.cookie});
  assert.equal((await call({cookie:customer.cookie,input:{action:'member-static-qr',program}})).status,409);
  assert.equal((await call({cookie:customer.cookie,input:{action:'save-member-identity',phone}})).status,200);
  const fixed=await call({cookie:customer.cookie,input:{action:'member-static-qr',program}});
  assert.equal(fixed.status,200);
  assert.match(fixed.data.qr,/^<svg/);
  assert.equal((await call({cookie:customer.cookie,input:{action:'member-static-qr',program:'solo'}})).data.qr,fixed.data.qr);
  assert.equal((await staff('north',{action:'member-qr-by-phone',phone})).data.qr,fixed.data.qr);
  assert.equal((await staff('other',{action:'member-qr-by-phone',phone})).data.qr,fixed.data.qr);
  assert.equal((await staff('north',{action:'member-qr-by-phone',phone:'0911111111'})).status,404);
  assert.equal((await call({cookie:other.cookie,input:{action:'member-qr-by-phone',program,phone}})).status,404);
  const code=objects.get('profile:checkout-identities').db.prepare('SELECT code FROM member_fixed_codes').get().code;
  const inspect={action:'inspect-member-qr',program,code};
  assert.deepEqual((await staff('north',inspect)).data,{kind:'member',fixed:true});
  const first={...inspect,action:'award-member-qr',points:3,requestId:'c57d96c6-f321-4961-a386-fd9f935922a9'};
  assert.equal((await staff('north',{...first,requestId:undefined})).status,422);
  assert.equal((await staff('north',first)).data.points,3);
  assert.equal((await staff('north',first)).data.repeated,true);
  const second={...first,points:2,requestId:'02e14150-a98b-4560-8ab1-482ff805be14'};
  assert.equal((await staff('north',second)).data.points,5);
  assert.equal((await staff('north',inspect)).status,200);
  const anotherStore={...second,program:'solo',requestId:'5216ce41-21c7-4f6d-88dc-8738d40cb230'};
  assert.equal((await staff('other',anotherStore)).data.points,2);
  assert.equal((await call({cookie:customer.cookie,input:{action:'member-static-qr',program}})).data.qr,fixed.data.qr);
  assert.equal((await call({cookie:customer.cookie})).data.cards[0].points,5);
  assert.equal((await call({cookie:customer.cookie})).data.cards[1].points,2);
});

import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import test from 'node:test';
import {CoffeeAccounts,handleCoffeeAccounts} from './coffee-accounts.mjs';
import {handleCoffeeCoupons} from './coffee-coupons.mjs';
import {CoffeeRewardsStore,activeRewardsSession,handleCoffeeRewards} from './coffee-rewards.mjs';
import {newPasswordRecord} from './merchant-payments/admin-password.mjs';

const origin='https://coffee.example';
const password='local-fixture-passcode';
test('phone or Google membership, store roles and portable identity',async t=>{
  const db=new DatabaseSync(':memory:');
  const storage={
    sql:{exec(query,...values){
      if(query.startsWith('CREATE TABLE')){db.exec(query);return;}
      const rows=db.prepare(query).all(...values);
      return {toArray:()=>rows};
    }},
    transactionSync(run){
      db.exec('BEGIN');
      try{const result=run();db.exec('COMMIT');return result;}
      catch(e){db.exec('ROLLBACK');throw e;}
    },
  };
  const env={COFFEE_ACCOUNTS_TEST_ENABLED:'true',COFFEE_STAGE_ORIGIN:origin,CHAOXI_STAGE_MODE:'public_stage_fixture',
    COFFEE_ACCOUNTS:{getByName:()=>({fetch:(path,init)=>accounts.fetch(new Request(path,init))})},
    COFFEE_ACCOUNT_RATE_LIMIT:{limit:async()=>({success:true})},
  };
  const accounts=new CoffeeAccounts({storage},env);
  const guest='__Host-coffee-rewards='+'a'.repeat(64);
  async function call(role,input,cookie='',source=origin){
    const url=new URL('/api/coffee-accounts?role='+role,origin);
    const request=new Request(url,{headers:{Cookie:cookie,...(input?{'Content-Type':'application/json',Origin:source,'CF-Connecting-IP':'192.0.2.1'}:{})},
      ...(input?{method:'POST',body:JSON.stringify(input)}:{})});
    const response=await handleCoffeeAccounts(request,env,url);
    return {status:response.status,body:await response.json(),cookies:response.headers.getSetCookie().map(c=>c.split(';')[0])};
  }
  const registration={action:'register',username:'0912111222',name:'測試會員',address:'台南市測試路 1 號',passcode:'six123'};
  const guestMember=(await activeRewardsSession(new Request(origin,{headers:{Cookie:guest}}),env)).member;
  assert.equal((await call('member',registration,guest,'https://other.example')).status,403);
  assert.equal((await call('member',{...registration,name:''},guest)).status,422);
  assert.equal((await call('member',{...registration,username:'test@example.com'},guest)).status,422);
  assert.equal((await call('member',{action:'send-code',username:'0912345678'})).status,410);
  const registered=await call('member',registration,guest);
  assert.equal(registered.status,201);
  assert.equal(registered.body.account.id,guestMember);
  assert.equal(registered.body.account.phone,registration.username);
  assert.equal(registered.body.account.address,registration.address);
  assert.equal((await call('member',registration)).status,409);
  assert.equal((await call('member',{action:'login',username:registration.username,passcode:'wrong-passphrase'})).status,401);
  const login=await call('member',{action:'login',username:registration.username,passcode:'six123'});
  assert.equal(login.status,200);
  assert.equal(login.body.account.id,guestMember);
  assert.notEqual(login.cookies[0],registered.cookies[0]);
  assert.equal((await call('member',undefined,registered.cookies[0])).body.account,null);
  assert.equal((await activeRewardsSession(new Request(origin,{headers:{Cookie:login.cookies[0]}}),env)).member,guestMember);
  let walletMember;
  env.CHAOXI_STAGE_ATTEMPTS={getByName:()=>({couponWallet:async member=>{walletMember=member;return [];}})};
  let walletURL=new URL('/api/coffee-coupons?view=wallet',origin);
  assert.equal((await handleCoffeeCoupons(new Request(walletURL,{headers:{Cookie:login.cookies[0]}}),env,walletURL)).status,200);
  assert.equal(walletMember,guestMember);
  const profile=await call('member',{action:'profile',name:'更新會員名稱'},login.cookies[0]);
  assert.equal(profile.body.account.name,'更新會員名稱');
  assert.equal((await call('member',{action:'profile',name:''},login.cookies[0])).body.account.name,'');
  const phoneAccount=await accounts.register({role:'member',username:'0912345678',
    profile:{name:'測試手機會員',phone:'',address:''}},JSON.stringify(await newPasswordRecord('six123'))).json();
  const phoneLogin=await call('member',{action:'login',username:'0912345678',passcode:'six123'});
  assert.equal(phoneLogin.body.account.id,phoneAccount.account.id);
  const recipient={action:'recipient-save',name:'測試收件人',phone:'0900000001',address:'測試路 1 號',label:'家'};
  assert.equal((await call('member',recipient)).status,401);
  const savedRecipient=await call('member',recipient,login.cookies[0]);
  assert.equal(savedRecipient.status,200);
  assert.equal(savedRecipient.body.recipients[0].isDefault,true);
  assert.equal(savedRecipient.body.recipients[0].label,'家');
  const recipientId=savedRecipient.body.recipients[0].id;
  assert.equal((await call('member',{...recipient,id:recipientId,name:'更新收件人'},phoneLogin.cookies[0])).status,404);
  const editedRecipient=await call('member',{...recipient,id:recipientId,name:'更新收件人',label:'公司'},login.cookies[0]);
  assert.equal(editedRecipient.body.recipients[0].name,'更新收件人');
  assert.equal(editedRecipient.body.recipients[0].label,'公司');
  const secondRecipient=await call('member',{...recipient,name:'第二位'},login.cookies[0]);
  const secondId=secondRecipient.body.recipients.find(row=>row.name==='第二位').id;
  const changedDefault=await call('member',{action:'recipient-default',id:secondId},login.cookies[0]);
  assert.equal(changedDefault.body.recipients[0].id,secondId);
  const recipientURL=new URL('/api/coffee-accounts?role=member&view=recipients',origin);
  assert.equal((await handleCoffeeAccounts(new Request(recipientURL),env,recipientURL)).status,401);
  const recipientRead=await handleCoffeeAccounts(new Request(recipientURL,{headers:{Cookie:login.cookies[0]}}),env,recipientURL);
  assert.equal((await recipientRead.json()).recipients.length,2);
  const deletedRecipient=await call('member',{action:'recipient-delete',id:secondId},login.cookies[0]);
  assert.equal(deletedRecipient.body.recipients.length,1);
  assert.equal(deletedRecipient.body.recipients[0].isDefault,true);
  db.prepare("INSERT INTO accounts VALUES (?,'member',?,?, '', '',?)").run(
    'f'.repeat(24),'886912345678','既有會員',JSON.stringify(await newPasswordRecord(password)),
  );
  const old=await call('member',{action:'login',username:'886912345678',passcode:password});
  assert.equal(old.body.account.name,'既有會員');
  const storeInput={...registration,name:'測試咖啡店',username:'test-store'};
  assert.equal((await call('store',storeInput)).status,422);
  const store=await call('store',{...storeInput,passcode:password});
  assert.equal(store.status,201);
  assert.notEqual(store.body.account.id,guestMember);
  assert.equal((await call('store',{action:'profile',name:'跨角色修改'},login.cookies[0])).status,401);
  assert.equal((await call('store',{action:'profile',name:'已更新店名',address:'測試路 1 號'},store.cookies[0])).body.account.address,'測試路 1 號');
  assert.equal((await call('member',{action:'logout'},login.cookies[0])).status,200);
  assert.equal((await call('member',undefined,login.cookies[0])).body.account,null);
  const rewardDb=new DatabaseSync(':memory:');
  const rewardStorage={
    sql:{exec(query,...values){const rows=rewardDb.prepare(query).all(...values);return {toArray:()=>rows};}},
    transactionSync(run){rewardDb.exec('BEGIN');try{const result=run();rewardDb.exec('COMMIT');return result;}
      catch(error){rewardDb.exec('ROLLBACK');throw error;}},
  };
  const rewards=new CoffeeRewardsStore({storage:rewardStorage});
  env.COFFEE_REWARDS={getByName:()=>({fetch:(path,init)=>rewards.fetch(new Request(path,init))})};
  const firstDevice=await call('member',{action:'login',username:registration.username,passcode:'six123'});
  const rewardsUrl=new URL('/api/coffee-rewards',origin);
  const fixedCode=async cookie=>{
    const response=await handleCoffeeRewards(new Request(rewardsUrl,{method:'POST',headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/json'},
      body:JSON.stringify({action:'member-static-qr'})}),env,rewardsUrl);
    assert.equal(response.status,200);
    return (await response.json()).qr;
  };
  const firstQr=await fixedCode(firstDevice.cookies[0]);
  const secondDevice=await call('member',{action:'login',username:registration.username,passcode:'six123'});
  assert.equal((await call('member',undefined,firstDevice.cookies[0])).body.account,null);
  assert.equal((await call('member',undefined,secondDevice.cookies[0])).body.account.id,guestMember);
  assert.equal((await handleCoffeeRewards(new Request(rewardsUrl,{headers:{Cookie:firstDevice.cookies[0]}}),env,rewardsUrl)).status,401);
  assert.equal((await activeRewardsSession(new Request(origin,{headers:{Cookie:secondDevice.cookies[0]}}),env)).member,guestMember);
  assert.equal(await fixedCode(secondDevice.cookies[0]),firstQr);
  env.COFFEE_ACCOUNTS_TEST_ENABLED='false';
  assert.equal((await call('member',registration)).status,404);
});

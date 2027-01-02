import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import test from 'node:test';
import {CoffeeAccounts,handleCoffeeAccounts} from './coffee-accounts.mjs';

test('Google and LINE login require configured credentials and verified state',async t=>{
  const db=new DatabaseSync(':memory:');
  const storage={
    sql:{exec(query,...values){if(query.startsWith('CREATE TABLE')){db.exec(query);return;}const rows=db.prepare(query).all(...values);return {toArray:()=>rows};}},
    transactionSync(run){db.exec('BEGIN');try{const result=run();db.exec('COMMIT');return result;}catch(error){db.exec('ROLLBACK');throw error;}}
  };
  const accounts=new CoffeeAccounts({storage},{});
  const origin='https://coffee.example';
  const env={COFFEE_ACCOUNTS_TEST_ENABLED:'true',COFFEE_STAGE_ORIGIN:origin,CHAOXI_STAGE_MODE:'public_stage_fixture',
    COFFEE_ACCOUNTS:{getByName:()=>({fetch:(path,init)=>accounts.fetch(new Request(path,init))})}};
  const call=(path,cookie='')=>{const url=new URL(path,origin);return handleCoffeeAccounts(new Request(url,{headers:{Cookie:cookie}}),env,url);};
  assert.deepEqual((await (await call('/api/coffee-accounts?role=member&view=social-providers')).json()).providers,{google:false,line:false});
  for(const [provider,identity,tokenUrl,verifyUrl] of [
    ['google','google-verified-subject','https://oauth2.googleapis.com/token','https://oauth2.googleapis.com/tokeninfo'],
    ['line','line-verified-subject','https://api.line.me/oauth2/v2.1/token','https://api.line.me/oauth2/v2.1/verify'],
  ]){
    env[provider==='google'?'COFFEE_GOOGLE_CLIENT_ID':'COFFEE_LINE_LOGIN_CHANNEL_ID']='client-'+provider;
    env[provider==='google'?'COFFEE_GOOGLE_CLIENT_SECRET':'COFFEE_LINE_LOGIN_CHANNEL_SECRET']='secret-'+provider;
    if(provider==='google'){
      const basic=await call('/api/coffee-accounts?role=member&social=google&step=start');
      assert.equal(new URL(basic.headers.get('Location')).searchParams.get('scope'),'openid profile');
    }
    const start=await call(`/api/coffee-accounts?role=member&social=${provider}&step=start${provider==='google'?'&details=1':''}`);
    assert.equal(start.status,302);
    const state=new URL(start.headers.get('Location')).searchParams.get('state');
    if(provider==='google'){
      const googleStart=new URL(start.headers.get('Location'));
      assert.equal(googleStart.searchParams.get('scope'),'openid profile https://www.googleapis.com/auth/user.phonenumbers.read https://www.googleapis.com/auth/user.addresses.read');
      assert.equal(googleStart.searchParams.get('prompt'),'select_account');
    }
    const pendingCookie=start.headers.get('Set-Cookie').split(';')[0];
    const nonce=JSON.parse(Buffer.from(pendingCookie.split('=')[1].split('.')[0],'base64url').toString()).nonce;
    const tampered=pendingCookie.replace(/.$/,pendingCookie.endsWith('A')?'B':'A');
    assert.equal((await call(`/api/coffee-accounts?role=member&social=${provider}&step=callback&state=${state}&code=abc`,tampered)).headers.get('Location').startsWith('/?account=member&socialError='),true);
    assert.equal((await call(`/api/coffee-accounts?role=member&social=${provider}&step=callback&state=wrong&code=abc`,pendingCookie)).headers.get('Location').startsWith('/?account=member&socialError='),true);
    let peopleCalls=0;
    t.mock.method(globalThis,'fetch',async (url,init)=>{
      if(url===tokenUrl){assert.equal(init.body.get('code'),'valid-code');return Response.json({id_token:'signed-provider-token',access_token:'google-access-token'});}
      if(provider==='google'&&url==='https://people.googleapis.com/v1/people/me?personFields=names,phoneNumbers,addresses'){
        assert.equal(init.headers.Authorization,'Bearer google-access-token');
        if(peopleCalls++)return Response.json({error:'insufficient_permissions'},{status:403});
        return Response.json({names:[{displayName:'People Name'}],phoneNumbers:[{canonicalForm:'+886912345678'}],addresses:[{formattedValue:'台南市北區測試路 1 號'}]});
      }
      assert.equal(url,verifyUrl);
      return Response.json({iss:provider==='google'?'https://accounts.google.com':'https://access.line.me',aud:'client-'+provider,
        nonce,exp:Math.floor(Date.now()/1000)+60,sub:identity,name:'Test Member'});
    });
    const callback=()=>call(`/api/coffee-accounts?role=member&social=${provider}&step=callback&state=${state}&code=valid-code`,pendingCookie);
    const done=await callback();assert.equal(done.status,302);assert.equal(done.headers.get('Location'),'/?account=member&socialSuccess=1'+(provider==='google'?'&profileImport=found':''));
    const session=done.headers.getSetCookie().find(value=>value.startsWith('__Host-coffee-account-member='));
    assert.ok(session);
    const account=(await (await call('/api/coffee-accounts?role=member',session.split(';')[0])).json()).account;
    assert.equal(account?.name,'Test Member',JSON.stringify({session,rows:db.prepare('SELECT id,role,username,name FROM accounts').all(),sessions:db.prepare('SELECT * FROM sessions').all()}));
    if(provider==='google'){
      assert.equal(account.phone,'0912345678');
      assert.equal(account.address,'台南市北區測試路 1 號');
      db.prepare('UPDATE accounts SET phone=?,address=? WHERE id=?').run('0987654321','會員自行修改的地址',account.id);
    }
    const repeated=await callback();assert.equal(repeated.status,302);
    if(provider==='google'){
      assert.equal(repeated.headers.get('Location'),'/?account=member&socialSuccess=1&profileImport=denied');
      const latestSession=repeated.headers.getSetCookie().find(value=>value.startsWith('__Host-coffee-account-member='));
      const retained=(await (await call('/api/coffee-accounts?role=member',latestSession.split(';')[0])).json()).account;
      assert.equal(retained.phone,'0987654321');
      assert.equal(retained.address,'會員自行修改的地址');
    }
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM account_social_identity WHERE provider=?').get(provider).count,1);
    t.mock.restoreAll();
  }
});

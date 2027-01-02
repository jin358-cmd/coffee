import {createHash,randomBytes} from 'node:crypto';
import {newPasswordRecord,validNewPassword,verifyPasswordRecord} from './merchant-payments/admin-password.mjs';
import {readBody} from './merchant-payments/index.mjs';
import {sendRegistrationCode,verificationAttempts,verificationAvailable,verificationChannel,
  verificationCooldown,verificationLifetime,verifyRegistrationCode} from './coffee-registration.mjs';
import {handleSocialLogin,socialProviders} from './coffee-social-login.mjs';

const roles=['member','store'];
const usernamePattern=/^[a-z0-9][a-z0-9._-]{3,31}$/;
const emailPattern=/^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const memberPattern=/^[a-f0-9]{24}$/;
const tokenPattern=/^[a-f0-9]{64}$/;
const challengePattern=/^[a-f0-9]{32}$/;
const codePattern=/^[0-9]{6}$/;
const sendWindow=60*60*1000;
const sendLimit=5;
const sessionSeconds=30*24*60*60;
const dummyPassword={salt:'0'.repeat(32),digest:'0'.repeat(64)};
const signedInCookie=role=>'__Host-coffee-account-'+role;
const cookie=(request,name)=>request.headers.get('Cookie')?.split(';').map(value=>value.trim())
  .find(value=>value.startsWith(name+'='))?.slice(name.length+1)||'';
const cookieHeader=(name,value,age)=>name+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+age;
const digest=value=>createHash('sha256').update(value).digest('hex');
const json=(body,status=200,headers={})=>Response.json(body,{status,headers:{'Cache-Control':'no-store',...headers}});
const error=(message,status)=>json({error:message},status);
const registry=env=>env.COFFEE_ACCOUNTS.getByName('sandbox-directory');
const showAccount=row=>({id:row.id,role:row.role,username:row.username,name:row.name,phone:row.phone,address:row.address});

function accountName(value,role,action){
  if(typeof value!=='string')return '';
  const username=value.trim().toLowerCase();
  if(role==='member'){
    const phone=username.replace(/[\s-]/g,'').replace(/^(?:\+?886)(?=9\d{8}$)/,'0');
    if(/^09\d{8}$|^\+[1-9]\d{7,14}$/.test(phone))return phone;
    if(username.length<=254&&username.indexOf('@')<=64&&emailPattern.test(username))return username;
    if(action==='register')return '';
  }
  return usernamePattern.test(username)?username:'';
}

function enabled(env,url){
  return env.COFFEE_ACCOUNTS&&env.COFFEE_ACCOUNTS_TEST_ENABLED==='true'&&env.CHAOXI_STAGE_MODE==='public_stage_fixture'&&
    env.COFFEE_STAGE_ORIGIN===url.origin;
}

async function accountRequest(env,action,data){
  const response=await registry(env).fetch('https://coffee-accounts.internal/'+action,{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),
  });
  if(response.ok&&['login','social-login'].includes(action)&&env.COFFEE_REWARDS){
    const {account}=await response.clone().json();
    if(account?.role==='member'){
      const targets=(env.COFFEE_REWARD_PROGRAMS||[]).map(program=>program.id);
      for(const target of targets){
        const revoke=await env.COFFEE_REWARDS.getByName(target).fetch('https://rewards.internal/revoke-member-qr',{
          method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({member:account.id}),
        });
        if(!revoke.ok)throw Error('Unable to revoke previous member QR');
      }
    }
  }
  return response;
}

export async function readCoffeeAccount(request,env,role='member'){
  if(!enabled(env,new URL(request.url)))return null;
  const token=cookie(request,signedInCookie(role));
  if(!tokenPattern.test(token))return null;
  const response=await accountRequest(env,'session',{role,token});
  if(!response.ok)throw Error('Unable to read account session');
  return (await response.json()).account;
}

export async function handleCoffeeAccounts(request,env,url){
  if(!enabled(env,url))return error('這個站點未開放測試登錄。',404);
  const role=url.searchParams.get('role');
  if(!roles.includes(role))return error('請選擇會員或店家入口。',422);
  if(request.method==='GET'){
    if(role==='member'&&url.searchParams.has('social'))return handleSocialLogin(request,env,url,accountRequest,
      token=>cookieHeader(signedInCookie('member'),token,sessionSeconds));
    if(role==='member'&&url.searchParams.get('view')==='social-providers')return json({providers:socialProviders(env)});
    if(url.searchParams.get('view')==='recipients'){
      const token=cookie(request,signedInCookie(role));
      if(role!=='member'||!tokenPattern.test(token))return error('請先登入會員。',401);
      return accountRequest(env,'recipients',{role,token});
    }
    return json({account:await readCoffeeAccount(request,env,role)});
  }
  if(request.method!=='POST')return error('不支援此操作。',405);
  if(request.headers.get('Origin')!==url.origin||request.headers.get('Sec-Fetch-Site')==='cross-site')return error('請在本站操作。',403);
  const input=await readBody(request,{maxBytes:4096}).catch(()=>null);
  const action=input?.action;
  const name=signedInCookie(role);
  const token=cookie(request,name);
  if(['recipient-save','recipient-delete','recipient-default'].includes(action)){
    if(role!=='member'||!tokenPattern.test(token))return error('請先登入會員。',401);
    const id=input.id??'';
    if(id&&!/^[a-f0-9]{24}$/.test(id))return error('收件人資料不正確。',422);
    if(action!=='recipient-save'&&!id)return error('找不到收件人。',422);
    if(action==='recipient-save'){
      const recipientName=typeof input.name==='string'?input.name.trim():'';
      const phone=typeof input.phone==='string'?input.phone.trim():'';
      const address=typeof input.address==='string'?input.address.trim():'';
      if(!recipientName||recipientName.length>50||! /^(?:[0-9]{7,12}|[0-9]{4}-[0-9]{3}-[0-9]{3})$/.test(phone)||!address||address.length>100)
        return error('請填寫姓名、有效電話及收件地址。',422);
      const label=typeof input.label==='string'?input.label.trim():'';
      if(label.length>20)return error('收件人標籤最多 20 字。',422);
      return accountRequest(env,action,{role,token,id,name:recipientName,phone,address,label});
    }
    return accountRequest(env,action,{role,token,id});
  }
  if(action==='logout'){
    if(tokenPattern.test(token))await accountRequest(env,'logout',{role,token});
    return json({account:null},200,{'Set-Cookie':cookieHeader(name,'',0)});
  }
  if(role==='member'&&action==='send-code')
    return error('會員註冊已不使用簡訊驗證碼。',410);
  const sending=action==='send-code'&&role==='member';
  if(!sending&&!['register','login','profile'].includes(action))return error('不支援此操作。',422);
  let profile;
  if(action!=='login'&&!sending){
    const display=typeof input.name==='string'?input.name.trim():'';
    const phone=typeof input.phone==='string'?input.phone.trim():'';
    const address=typeof input.address==='string'?input.address.trim():'';
    if((role==='store'&&!display)||display.length>50||phone.length>30||address.length>(role==='member'?100:120)||
      role==='member'&&phone&&!/^(?:[0-9]{7,12}|[0-9]{4}-[0-9]{3}-[0-9]{3})$/.test(phone))return error('請檢查名稱及聯絡資料。',422);
    profile={name:display,phone,address};
  }
  if(action==='profile'){
    if(!tokenPattern.test(token))return error('請先登入。',401);
    return accountRequest(env,'profile',{role,token,profile});
  }
  const ip=request.headers.get('CF-Connecting-IP');
  if(!ip||!env.COFFEE_ACCOUNT_RATE_LIMIT)return error('登錄服務暫時無法使用。',503);
  if(!(await env.COFFEE_ACCOUNT_RATE_LIMIT.limit({key:ip})).success)return error('操作次數過多，請稍後再試。',429);
  const username=accountName(input.username,role,sending?'register':action);
  const validPassword=role==='member'?typeof input.passcode==='string'&&/^[!-~]{6,128}$/.test(input.passcode):validNewPassword(input.passcode);
  if(!username)return error(role==='member'?'請輸入有效的手機號碼或電子郵件。':'帳號須為 4～32 碼英數，可用 . _ -。',422);
  if(role==='member'&&action==='register'){
    if(!/^09\d{8}$/.test(username))return error('請輸入有效的台灣手機號碼。',422);
    if(!profile.name||!profile.address)return error('請填寫姓名與收件地址。',422);
    profile.phone=username;
  }
  if((sending||action==='register')&&await readCoffeeAccount(request,env,role))return error('請先登出目前的帳號。',409);
  if(sending)return accountRequest(env,'send-code',{username});
  if(!validPassword)return error('密碼須為 '+(role==='member'?6:12)+'～128 碼、不可含空白。',422);
  // The browser guest cookie and account login share a member id only during account creation.
  const guest=cookie(request,'__Host-coffee-rewards');
  const member=action==='register'&&role==='member'&&tokenPattern.test(guest)
    ?digest('coffee-rewards:'+guest).slice(0,24):undefined;
  const original=input.username.trim().toLowerCase();
  const legacyName=action==='login'&&original!==username&&usernamePattern.test(original)?original:undefined;
  const response=await accountRequest(env,action,{role,username,legacyName,passcode:input.passcode,profile,member,token});
  if(!response.ok)return response;
  const result=await response.json();
  const output=json({account:result.account},action==='register'?201:200);
  output.headers.append('Set-Cookie',cookieHeader(name,result.token,sessionSeconds));
  if(member)output.headers.append('Set-Cookie',cookieHeader('__Host-coffee-rewards','',0));
  return output;
}

export class CoffeeAccounts {
  constructor(ctx,env={}){
    this.env=env;
    this.storage=ctx.storage;
    this.sql=ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS accounts (
      id TEXT PRIMARY KEY,role TEXT NOT NULL,username TEXT NOT NULL,name TEXT NOT NULL,phone TEXT NOT NULL,
      address TEXT NOT NULL,password TEXT NOT NULL,UNIQUE(role,username)
    ); CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,account TEXT NOT NULL,expires INTEGER NOT NULL
    ); CREATE INDEX IF NOT EXISTS coffee_account_expiry ON sessions(expires);
    CREATE TABLE IF NOT EXISTS account_verification (
      username TEXT PRIMARY KEY,id TEXT NOT NULL,proof TEXT,sent_at INTEGER NOT NULL,expires INTEGER NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,checking_until INTEGER NOT NULL DEFAULT 0
    ); CREATE INDEX IF NOT EXISTS coffee_verification_expiry ON account_verification(expires);
    CREATE TABLE IF NOT EXISTS account_verification_quota (
      username TEXT PRIMARY KEY,window_start INTEGER NOT NULL,sends INTEGER NOT NULL
    ); CREATE INDEX IF NOT EXISTS coffee_verification_window ON account_verification_quota(window_start);
    CREATE TABLE IF NOT EXISTS member_recipients (
      id TEXT PRIMARY KEY,account TEXT NOT NULL,name TEXT NOT NULL,phone TEXT NOT NULL,address TEXT NOT NULL,
      is_default INTEGER NOT NULL DEFAULT 0,created INTEGER NOT NULL
    ); CREATE INDEX IF NOT EXISTS member_recipients_account ON member_recipients(account,created);
    CREATE TABLE IF NOT EXISTS member_recipient_labels (id TEXT PRIMARY KEY,label TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS account_social_identity (
      provider TEXT NOT NULL,subject TEXT NOT NULL,account TEXT NOT NULL,
      PRIMARY KEY(provider,subject)
    );`);
  }
  first(query,...values){return this.sql.exec(query,...values).toArray()[0];}
  bySession(role,token){
    if(typeof token!=='string'||!tokenPattern.test(token))return null;
    return this.first(`SELECT a.* FROM accounts a JOIN sessions s ON s.account = a.id
      WHERE s.token_hash = ? AND s.expires > ? AND a.role = ?`,digest(token),Date.now(),role);
  }
  issue(account,previous){
    const token=randomBytes(32).toString('hex');
    const now=Date.now();
    this.sql.exec('DELETE FROM sessions WHERE expires <= ?',now);
    if(account.role==='member')this.sql.exec('DELETE FROM sessions WHERE account = ?',account.id);
    else if(this.bySession(account.role,previous))this.sql.exec('DELETE FROM sessions WHERE token_hash = ?',digest(previous));
    this.sql.exec('INSERT INTO sessions VALUES (?,?,?)',digest(token),account.id,now+sessionSeconds*1000);
    return json({account:showAccount(account),token});
  }
  async sendCode(username){
    const channel=verificationChannel(username);
    if(!verificationAvailable(this.env,channel)){
      return error('固定測試站尚未設定'+(channel==='sms'?'簡訊':'寄信')+'服務。',503);
    }
    const now=Date.now();
    const id=randomBytes(16).toString('hex');
    const expires=now+verificationLifetime;
    const problem=this.storage.transactionSync(()=>{
      if(this.first("SELECT 1 FROM accounts WHERE role='member' AND username=?",username)){
        return error('帳號已註冊，請登入或使用其他帳號。',409);
      }
      this.sql.exec('DELETE FROM account_verification WHERE expires<=?',now);
      this.sql.exec('DELETE FROM account_verification_quota WHERE window_start<=?',now-sendWindow);
      const previous=this.first('SELECT sent_at,checking_until FROM account_verification WHERE username=?',username);
      if(previous&&(previous.sent_at+verificationCooldown>now||previous.checking_until>now)){
        return error('請稍候再重新傳送驗證碼。',429);
      }
      const quota=this.first('SELECT sends FROM account_verification_quota WHERE username=?',username);
      if(quota?.sends>=sendLimit)return error('此帳號傳送次數已達上限，請稍後再試。',429);
      this.sql.exec(`INSERT INTO account_verification_quota VALUES (?,?,1)
        ON CONFLICT(username) DO UPDATE SET sends=sends+1`,username,now);
      this.sql.exec(`INSERT OR REPLACE INTO account_verification (username,id,sent_at,expires)
        VALUES (?,?,?,?)`,username,id,now,expires);
    });
    if(problem)return problem;
    try{
      const proof=await sendRegistrationCode(this.env,username,id);
      this.sql.exec('UPDATE account_verification SET proof=? WHERE username=? AND id=?',proof,username,id);
    }catch{
      return error('目前無法傳送驗證碼，請稍後再試。',502);
    }
    return json({challengeId:id,channel,expiresAt:expires,retryAt:now+verificationCooldown});
  }
  async verifyAndRegister(data){
    const {username,challengeId,verificationCode}=data;
    const now=Date.now();
    const challenge=this.storage.transactionSync(()=>{
      const row=this.first('SELECT * FROM account_verification WHERE username=? AND id=?',username,challengeId);
      if(!row?.proof||row.expires<=now)return error('驗證碼已失效，請重新傳送。',410);
      if(row.attempts>=verificationAttempts)return error('驗證次數已達上限，請重新傳送。',429);
      if(row.checking_until>now)return error('驗證進行中，請稍後再試。',429);
      this.sql.exec('UPDATE account_verification SET attempts=attempts+1,checking_until=? WHERE username=? AND id=?',
        now+20000,username,challengeId);
      return row;
    });
    if(challenge instanceof Response)return challenge;
    try{
      const password=JSON.stringify(await newPasswordRecord(data.passcode,undefined));
      if(!verificationAvailable(this.env,verificationChannel(username))){
        return error('驗證服務暫時無法使用，請稍後再試。',503);
      }
      const approved=await verifyRegistrationCode(this.env,username,challengeId,challenge.proof,verificationCode);
      if(!approved)return error('驗證碼不正確，請重新輸入。',422);
      return this.storage.transactionSync(()=>{
        const current=this.first('SELECT expires FROM account_verification WHERE username=? AND id=?',username,challengeId);
        if(!current||current.expires<=Date.now())return error('驗證碼已失效，請重新傳送。',410);
        const result=this.register(data,password);
        if(result.ok)this.sql.exec('DELETE FROM account_verification WHERE username=? AND id=?',username,challengeId);
        return result;
      });
    }catch{
      return error('目前無法驗證，請稍後再試。',502);
    }finally{
      this.sql.exec('UPDATE account_verification SET checking_until=0 WHERE username=? AND id=? AND checking_until=?',
        username,challengeId,now+20000);
    }
  }
  register({role,username,profile,token,member},password){
    const id=role==='member'&&memberPattern.test(member||'')?member:randomBytes(12).toString('hex');
    if(this.first('SELECT 1 FROM accounts WHERE id=? OR (role=? AND username=?)',id,role,username)){
      return error('帳號已註冊，請登入或使用其他帳號。',409);
    }
    this.sql.exec('INSERT INTO accounts VALUES (?,?,?,?,?,?,?)',id,role,username,profile.name,profile.phone,profile.address,password);
    return this.issue({id,role,username,...profile},token);
  }
  async fetch(request){
    const action=new URL(request.url).pathname;
    const data=await request.json();
    const {role,username,profile,passcode,token}=data;
    if(action==='/member-names'){
      if(!Array.isArray(data.members)||data.members.length>20||data.members.some(id=>!memberPattern.test(id)))return error('會員資料不正確。',422);
      const names={},phones={};
      for(const id of data.members){
        const account=this.first("SELECT name,phone FROM accounts WHERE id=? AND role='member'",id);
        names[id]=account?.name||'';
        phones[id]=account?.phone||'';
      }
      return json({names,phones});
    }
    if(action==='/session'){
      const account=this.bySession(role,token);
      return json({account:account?showAccount(account):null});
    }
    if(action==='/logout'){
      if(this.bySession(role,token))this.sql.exec('DELETE FROM sessions WHERE token_hash = ?',digest(token));
      return json({account:null});
    }
    if(['/recipients','/recipient-save','/recipient-delete','/recipient-default'].includes(action)){
      const account=this.bySession('member',token);
      if(role!=='member'||!account)return error('請先登入會員。',401);
      const list=()=>this.sql.exec('SELECT id,name,phone,address,is_default FROM member_recipients WHERE account=? ORDER BY is_default DESC,created,id',account.id).toArray().map(row=>({id:row.id,name:row.name,phone:row.phone,address:row.address,isDefault:row.is_default===1,label:this.first('SELECT label FROM member_recipient_labels WHERE id=?',row.id)?.label||''}));
      if(action==='/recipients')return json({recipients:list()});
      return this.storage.transactionSync(()=>{
        const existing=data.id?this.first('SELECT id FROM member_recipients WHERE id=? AND account=?',data.id,account.id):null;
        if(data.id&&!existing)return error('找不到收件人。',404);
        if(action==='/recipient-save'){
          if(existing){this.sql.exec('UPDATE member_recipients SET name=?,phone=?,address=? WHERE id=? AND account=?',data.name,data.phone,data.address,data.id,account.id);this.sql.exec('INSERT INTO member_recipient_labels (id,label) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET label=excluded.label',data.id,data.label||'');}
          else{
            if(list().length>=20)return error('最多可新增 20 位收件人。',409);
            const newId=randomBytes(12).toString('hex');
            this.sql.exec('INSERT INTO member_recipients VALUES (?,?,?,?,?,?,?)',newId,account.id,data.name,data.phone,data.address,list().length?0:1,Date.now());
            this.sql.exec('INSERT INTO member_recipient_labels (id,label) VALUES (?,?)',newId,data.label||'');
          }
        }else if(action==='/recipient-default'){
          this.sql.exec('UPDATE member_recipients SET is_default=0 WHERE account=?',account.id);
          this.sql.exec('UPDATE member_recipients SET is_default=1 WHERE id=? AND account=?',data.id,account.id);
        }else{
          this.sql.exec('DELETE FROM member_recipients WHERE id=? AND account=?',data.id,account.id);
          this.sql.exec('DELETE FROM member_recipient_labels WHERE id=?',data.id);
          const remaining=list();
          if(remaining.length&&!remaining.some(row=>row.isDefault))this.sql.exec('UPDATE member_recipients SET is_default=1 WHERE id=? AND account=?',remaining[0].id,account.id);
        }
        return json({recipients:list()});
      });
    }
    if(action==='/profile'){
      const account=this.bySession(role,token);
      if(!account)return error('請先登入。',401);
      this.sql.exec('UPDATE accounts SET name=?,phone=?,address=? WHERE id=?',profile.name,profile.phone,profile.address,account.id);
      return json({account:showAccount({...account,...profile})});
    }
    if(action==='/send-code')return this.sendCode(username);
    if(action==='/social-login'){
      if(role!==undefined||!['google','line'].includes(data.provider)||typeof data.subject!=='string'||
        data.subject.length<4||data.subject.length>255||typeof data.name!=='string'||data.name.length>50||
        typeof data.phone!=='string'||data.phone.length>30||typeof data.address!=='string'||data.address.length>100||
        data.phone&&!/^[0-9]{7,12}$/.test(data.phone))
        return error('登入身分不正確。',422);
      return this.storage.transactionSync(()=>{
        const linked=this.first('SELECT a.* FROM accounts a JOIN account_social_identity s ON s.account=a.id WHERE s.provider=? AND s.subject=?',data.provider,data.subject);
        if(linked){
          const phone=linked.phone||data.phone,address=linked.address||data.address;
          if(phone!==linked.phone||address!==linked.address)this.sql.exec('UPDATE accounts SET phone=?,address=? WHERE id=?',phone,address,linked.id);
          return this.issue({...linked,phone,address});
        }
        const id=randomBytes(12).toString('hex');
        const socialName=data.provider+'-'+digest(data.subject).slice(0,24);
        this.sql.exec('INSERT INTO accounts VALUES (?,?,?,?,?,?,?)',id,'member',socialName,data.name,data.phone,data.address,'{}');
        this.sql.exec('INSERT INTO account_social_identity VALUES (?,?,?)',data.provider,data.subject,id);
        return this.issue({id,role:'member',username:socialName,name:data.name,phone:data.phone,address:data.address});
      });
    }
    if(action==='/register'){
      const password=JSON.stringify(await newPasswordRecord(passcode,undefined));
      return this.storage.transactionSync(()=>this.register(data,password));
    }
    if(action==='/login'){
      const account=(data.legacyName&&this.first('SELECT * FROM accounts WHERE role=? AND username=?',role,data.legacyName))||
        this.first('SELECT * FROM accounts WHERE role=? AND username=?',role,username);
      const matches=await verifyPasswordRecord(passcode,account?JSON.parse(account.password):dummyPassword);
      return matches&&account?this.storage.transactionSync(()=>this.issue(account,token)):error('帳號或密碼不正確。',401);
    }
    return error('不支援此操作。',404);
  }
}

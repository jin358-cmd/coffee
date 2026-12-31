import {readLineMember} from './line-member-session.mjs';
import {readCoffeeAccount} from './coffee-accounts.mjs';
import {createHash,randomBytes} from 'node:crypto';
import {authorizeStore,readBody} from './merchant-payments/index.mjs';
import QRCode from 'qrcode';

const idPattern=/^[a-z0-9][a-z0-9-]{0,47}$/;
const memberPattern=/^[a-f0-9]{24}$/;
const codePattern=/^[a-f0-9]{16}$/;
const grantPattern=/^[a-f0-9]{32}$/;
const receiptPattern=/^[-A-Z0-9]{4,40}$/;
const quickIdPattern=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const cookieName='__Host-coffee-rewards';
const maxAge=365*24*60*60;
const codeLifetime=10*60*1000;
const memberCodeLifetime=60*1000;
const maxAgeOfMemberQr=24*60*60*1000;
const carrierPattern=/^\/[A-Z0-9.+-]{7}$/;
const phonePattern=/^09\d{8}$/;
const memberProfileName='profile:checkout-identities';
const json=(value,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store'}});
const error=(message,status)=>json({error:message},status);
const defaultRules={minimumSpend:0,validThrough:'',earnTerms:''};
const maxRewards=20;

function normalizeIdentity(value){
  if(typeof value!=='string')return '';
  const raw=value.trim().toUpperCase();
  if(carrierPattern.test(raw))return raw;
  const phone=raw.replace(/[\s-]/g,'').replace(/^\+886(?=9)/,'0');
  return phonePattern.test(phone)?phone:'';
}

function identityLedger(env,action,data){
  return env.COFFEE_REWARDS.getByName(memberProfileName).fetch('https://rewards.internal/'+action,{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),
  });
}

function deadline(value){
  return value?Date.parse(value+'T23:59:59.999+08:00'):Infinity;
}

function readRewards(input){
  if(!Array.isArray(input)||input.length<1||input.length>maxRewards)return null;
  const rewards=[];
  const ids=new Set();
  for(const entry of input){
    if(!entry||typeof entry.name!=='string'||!entry.name.trim()||entry.name.length>80||
      !Number.isSafeInteger(entry.cost)||entry.cost<1||entry.cost>100000||
      typeof entry.terms!=='string'||entry.terms.length>500||
      (entry.id!==undefined&&(typeof entry.id!=='string'||!idPattern.test(entry.id))))return null;
    const id=entry.id??randomBytes(12).toString('hex');
    if(ids.has(id))return null;
    ids.add(id);
    rewards.push({id,name:entry.name.trim(),cost:entry.cost,terms:entry.terms.trim()});
  }
  return rewards.sort((a,b)=>a.cost-b.cost);
}

function readRules(input){
  const {earn,minimumSpend,validThrough,earnTerms,cardName,cardPoints,rewardStamp,rewardStampStyle,rewardCardAppearance}=input;
  const validColor=value=>typeof value==='string'&&/^#[a-f0-9]{6}$/i.test(value);
  const validStyle=rewardStampStyle===undefined||rewardStampStyle&&typeof rewardStampStyle==='object'&&
    Number.isInteger(rewardStampStyle.size)&&rewardStampStyle.size>=28&&rewardStampStyle.size<=68&&
    Number.isInteger(rewardStampStyle.gap)&&rewardStampStyle.gap>=0&&rewardStampStyle.gap<=16&&
    Number.isInteger(rewardStampStyle.rowGap)&&rewardStampStyle.rowGap>=0&&rewardStampStyle.rowGap<=32&&
    Number.isInteger(rewardStampStyle.columns)&&rewardStampStyle.columns>=1&&rewardStampStyle.columns<=10&&
    validColor(rewardStampStyle.earnedColor)&&validColor(rewardStampStyle.unearnedColor);
  const validAppearance=rewardCardAppearance===undefined||rewardCardAppearance&&typeof rewardCardAppearance==='object'&&
    validColor(rewardCardAppearance.background)&&validColor(rewardCardAppearance.textColor);
  if(!Number.isSafeInteger(earn)||earn<1||earn>1000||
    !Number.isSafeInteger(minimumSpend)||minimumSpend<0||minimumSpend>1000000||
    (cardName!==undefined&&(typeof cardName!=='string'||!cardName.trim()||cardName.trim().length>80))||
    (cardPoints!==undefined&&(!Number.isSafeInteger(cardPoints)||cardPoints<5||cardPoints>30))||
    typeof validThrough!=='string'||(validThrough&&(
      !/^[2-9]\d{3}-\d{2}-\d{2}$/.test(validThrough)||
      !Number.isFinite(deadline(validThrough))||
      new Date(deadline(validThrough)+8*3600000).toISOString().slice(0,10)!==validThrough
    ))||
    typeof earnTerms!=='string'||earnTerms.length>500||
    rewardStamp!==undefined&&!['coffee','star','heart','leaf','flower','cake','gift','sun','diamond','cherry'].includes(rewardStamp)||
    !validStyle||!validAppearance)return null;
  const rewards=readRewards(input.rewards===undefined
    ?[{id:'default',name:input.reward,cost:input.cost,terms:input.rewardTerms}]
    :input.rewards);
  return rewards?{earn,minimumSpend,validThrough,earnTerms:earnTerms.trim(),
    ...(cardName===undefined?{}:{cardName:cardName.trim()}),...(cardPoints===undefined?{}:{cardPoints}),
    ...(rewardStamp===undefined?{}:{rewardStamp}),
    ...(rewardStampStyle===undefined?{}:{rewardStampStyle:{size:rewardStampStyle.size,gap:rewardStampStyle.gap,rowGap:rewardStampStyle.rowGap,columns:rewardStampStyle.columns,earnedColor:rewardStampStyle.earnedColor,unearnedColor:rewardStampStyle.unearnedColor}}),
    ...(rewardCardAppearance===undefined?{}:{rewardCardAppearance:{background:rewardCardAppearance.background,textColor:rewardCardAppearance.textColor}}),rewards}:null;
}

function programs(env){
  const config=env.COFFEE_REWARD_PROGRAMS;
  if(!Array.isArray(config))return [];
  return config.filter(program=>idPattern.test(program?.id||'')&&typeof program.name==='string'&&
    Array.isArray(program.stores)&&program.stores.length&&program.stores.every(store=>idPattern.test(store?.id||'')&&typeof store.name==='string')&&
    typeof program.reward==='string'&&Number.isSafeInteger(program.cost)&&program.cost>0&&
    Number.isSafeInteger(program.earn)&&program.earn>0);
}

export function rewardsSession(request,env,demo=false){
  const lineMember=demo?null:readLineMember(request,env);
  if(lineMember)return {token:true,member:lineMember};
  const name=demo?cookieName+'-demo':cookieName;
  const token=request.headers.get('Cookie')?.match(new RegExp('(?:^|;\\s*)'+name+'=([a-f0-9]{64})(?:;|$)'))?.[1];
  const value=token||randomBytes(32).toString('hex');
  const member=createHash('sha256').update((demo?'coffee-rewards-demo:':'coffee-rewards:')+value).digest('hex').slice(0,24);
  return {token,value,member,name};
}

export async function activeRewardsSession(request,env,demo=false){
  const account=demo?null:await readCoffeeAccount(request,env);
  if(account)return {token:true,member:account.id,accountOwned:true};
  if(!demo&&/(?:^|;\s*)__Host-coffee-account-member=[a-f0-9]{64}(?:;|$)/.test(request.headers.get('Cookie')||'')){
    return {token:false,member:'',staleAccount:true};
  }
  return rewardsSession(request,env,demo);
}

export function addRewardsSession(response, session){
  if(!session.token)response.headers.append('Set-Cookie',(session.name??cookieName)+'='+session.value+'; Path=/; Max-Age='+maxAge+'; Secure; HttpOnly; SameSite=Lax');
  return response;
}

async function ledger(env,program,action,data){
  return env.COFFEE_REWARDS.getByName(program.id).fetch('https://rewards.internal/'+action,{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({program,...data}),
  });
}

async function repeatPointDemo(request,env,url,program,all){
  if(!program||url.origin!==env.COFFEE_STAGE_ORIGIN||env.CHAOXI_STAGE_MODE!=='public_stage_fixture'){
    return error('此站未開放此測試領點。',404);
  }
  if(request.method==='GET'&&url.searchParams.get('qr')==='1'){
    const selected=all.find(item=>item.id===(url.searchParams.get('program')||program.id));
    if(!selected)return error('找不到這張測試集點卡。',404);
    const points=Number(url.searchParams.get('points')||1);
    if(![1,5].includes(points))return error('測試點數只支援 1 點或 5 點。',422);
    const target=new URL('/?rewards-demo=repeat#reward-test-point',url.origin);
    if(selected.id!==program.id)target.searchParams.set('reward-program',selected.id);
    if(points===5)target.searchParams.set('test-points','5');
    const image=await QRCode.toString(target.href,{type:'svg',width:480,margin:4,errorCorrectionLevel:'M'});
    return new Response(image,{headers:{'Content-Type':'image/svg+xml','Cache-Control':'public, max-age=3600'}});
  }
  const session=rewardsSession(request,env,true);
  const {member}=session;
  const isolated=async item=>{
    const response=await ledger(env,item,'rules',{});
    if(!response.ok)throw new Error('Unable to read rewards rules');
    return {...item,id:'repeat-point-test:'+item.id,sharedRules:await response.json()};
  };
  if(request.method==='GET'){
    const cards=await Promise.all(all.map(async item=>{
      const result=await ledger(env,await isolated(item),'card',{member});
      if(!result.ok)throw new Error('Unable to read test rewards card');
      const card=await result.json();
      return {...item,...card,name:card.cardName||item.name};
    }));
    return addRewardsSession(json({member,cards}),session);
  }
  const input=await readBody(request,{maxBytes:2048}).catch(()=>null);
  if(!session.token)return error('請重新開啟測試領點頁。',401);
  const selected=all.find(item=>item.id===(input?.program||program.id));
  if(!selected)return error('找不到這張測試集點卡。',404);
  if(input?.action==='request-reward'){
    if(input.rewardId!==undefined&&(typeof input.rewardId!=='string'||!idPattern.test(input.rewardId)))return error('找不到可兌換的獎勵。',404);
    return ledger(env,await isolated(selected),'request-reward',{member,rewardId:input.rewardId});
  }
  if(input?.action==='confirm-reward'){
    if(typeof input.code!=='string'||!codePattern.test(input.code))return error('兌換碼無效。',422);
    return ledger(env,await isolated(selected),'confirm-reward',{member,code:input.code});
  }
  if(input?.action!=='claim-test-point'||typeof input.requestId!=='string'||!quickIdPattern.test(input.requestId))return error('無效的測試領點操作。',422);
  const points=input.points??1;
  if(![1,5].includes(points))return error('測試點數只支援 1 點或 5 點。',422);
  const limiter=env.COFFEE_ACTIVITY_RATE_LIMIT;
  const ip=request.headers.get('CF-Connecting-IP');
  if(!limiter||!ip)return error('測試領點暫時無法使用。',503);
  if(!(await limiter.limit({key:'repeat-point:'+ip})).success)return error('操作過於頻繁，請稍候再掃描。',429);
  return ledger(env,await isolated(selected),'add-points',{member,points,store:selected.stores[0].id,
    receipt:(points===5?'TEST5-':'TEST-')+input.requestId.replaceAll('-','').toUpperCase()});
}

export async function handleCoffeeRewards(request,env,url){
  if(!['GET','POST'].includes(request.method))return error('不支援此操作。',405);
  if(!env.COFFEE_REWARDS)return error('集點服務尚未啟用。',503);
  if(request.method==='POST'&&request.headers.get('Origin')!==url.origin)return error('請從本站操作。',403);
  const all=programs(env);
  if(url.searchParams.get('demo')==='repeat'&&!request.headers.has('X-Merchant-Store')){
    return repeatPointDemo(request,env,url,all.find(program=>program.id===env.COFFEE_REWARD_DEMO_PROGRAM),all);
  }
  if(request.headers.has('X-Merchant-Store')){
    const store=await authorizeStore(request,env);
    if(typeof store!=='string')return error('請先登入店家帳號。',store.status);
    const eligible=all.filter(program=>program.stores.some(branch=>branch.id===store));
    if(request.method==='GET')return json({programs:await Promise.all(eligible.map(async program=>{
      const response=await ledger(env,program,'rules',{});
      if(!response.ok)throw new Error('Unable to read rewards rules');
      const rules=await response.json();
      return {...program,...rules,name:rules.cardName||program.name};
    }))});
    let input;
    try{input=await readBody(request,{maxBytes:65536});}catch{return error('資料格式不正確。',422);}
    const program=eligible.find(item=>item.id===input?.program);
    if(input.action==='member-qr-by-phone'&&eligible.length){
      const identity=normalizeIdentity(input.phone);
      if(!phonePattern.test(identity))return error('請輸入有效的會員手機號碼。',422);
      const result=await identityLedger(env,'find-member-identity',{identity});
      if(!result.ok)return result;
      const {member}=await result.json();
      const response=await identityLedger(env,'get-member-qr',{member});
      if(!response.ok)return response;
      const {code}=await response.json();
      const qr=await QRCode.toString('jiaen-reward-member:'+code,{type:'svg',errorCorrectionLevel:'M'});
      return json({qr,phone:identity});
    }
    if(!program)return error('這家分店未加入此集點計畫。',403);
    if(input.action==='configure'){
      const rules=readRules(input);
      if(!rules)return error('請檢查集點條件、達標點數、使用期限及獎勵欄位。',422);
      return ledger(env,program,'configure',{rules,legacy:input.rewards===undefined});
    }
    if(input.action==='inspect-member-qr'||input.action==='award-member-qr'){
      const {code,points,requestId}=input;
      if(typeof code!=='string'||!grantPattern.test(code))return error('集點碼無效。',422);
      if(input.action==='award-member-qr'&&(!Number.isInteger(points)||points<1||points>10))return error('請選擇 1～10 點。',422);
      if(requestId!==undefined&&!quickIdPattern.test(requestId))return error('發點資料無效。',422);
      const shared=await identityLedger(env,'find-member-qr',{code});
      if(shared.ok){
        const {member}=await shared.json();
        if(input.action==='inspect-member-qr')return json({kind:'member',fixed:true});
        if(!requestId)return error('請重新確認本次發點。',422);
        return ledger(env,program,'award-member-identity',{member,store,receipt:'Q-'+requestId.toUpperCase(),points});
      }
      if(shared.status!==404)return shared;
      return ledger(env,program,input.action,{code,store,points,requestId});
    }
    if(input.action==='inspect-member-identity'||input.action==='award-member-identity'){
      const identity=normalizeIdentity(input.identity);
      if(!identity)return error('請輸入手機號碼或發票載具條碼。',422);
      const result=await identityLedger(env,'find-member-identity',{identity});
      if(!result.ok)return result;
      const {member}=await result.json();
      if(input.action==='inspect-member-identity')return json({kind:carrierPattern.test(identity)?'carrier':'phone'});
      if(!Number.isInteger(input.points)||input.points<1||input.points>10||
        typeof input.requestId!=='string'||!quickIdPattern.test(input.requestId))return error('發點資料不正確。',422);
      return ledger(env,program,'award-member-identity',{member,store,receipt:'Q-'+input.requestId.toUpperCase(),points:input.points});
    }
    if(input.action==='issue-points'||input.action==='add-points'){
      const quick=input.requestId!==undefined;
      if(quick&&(typeof input.requestId!=='string'||!quickIdPattern.test(input.requestId)||input.receipt!==undefined)){
        return error('發點資料無效，請重新產生。',422);
      }
      const receipt=(quick?'Q-'+input.requestId:String(input.receipt||'').trim()).toUpperCase();
      const points=input.points;
      if(!Number.isInteger(points)||points<1||points>10)return error('請選擇 1～10 點。',422);
      if(!receiptPattern.test(receipt))return error('發點編號無效。',422);
      if(input.action==='add-points'){
        const code=String(input.member||'').trim().toLowerCase();
        if(memberPattern.test(code))return ledger(env,program,'add-points',{member:code,store,receipt,points});
        const identity=normalizeIdentity(input.member);
        if(!identity)return error('請輸入有效的會員代碼、手機號碼或手機條碼。',422);
        const result=await identityLedger(env,'find-member-identity',{identity});
        if(!result.ok)return result;
        const {member}=await result.json();
        return ledger(env,program,'award-member-identity',{member,store,receipt,points});
      }
      const response=await ledger(env,program,'issue-points',{store,receipt,points});
      if(!response.ok)return response;
      const {code,expires}=await response.json();
      const claimUrl=new URL('/#reward-points='+program.id+'.'+code,url.origin).href;
      const qr=await QRCode.toString(claimUrl,{type:'svg',errorCorrectionLevel:'M'});
      return json({url:claimUrl,qr,expires,points});
    }
    if(input.action==='earn'){
      const member=String(input.member||'').trim().toLowerCase();
      const receipt=String(input.receipt||'').trim().toUpperCase();
      if(!memberPattern.test(member)||!receiptPattern.test(receipt))return error('請輸入會員代碼與有效的訂單或收據編號。',422);
      const amount=input.amount;
      if(amount!==undefined&&(!Number.isSafeInteger(amount)||amount<0||amount>1000000))return error('請輸入有效的實付金額。',422);
      return ledger(env,program,'earn',{member,store,receipt,amount});
    }
    if(input.action==='redeem'){
      const code=String(input.code||'').trim().toLowerCase();
      if(!codePattern.test(code))return error('請輸入有效的兌換碼。',422);
      if(input.testMode===true){
        if(env.CHAOXI_STAGE_MODE!=='public_stage_fixture')return error('此站未開放測試集點卡核銷。',403);
        const rules=await ledger(env,program,'rules',{});
        if(!rules.ok)return rules;
        return ledger(env,{...program,id:'repeat-point-test:'+program.id,sharedRules:await rules.json()},'redeem',{store,code});
      }
      return ledger(env,program,'redeem',{store,code});
    }
    if(input.action==='redemption-history'){
      const response=await ledger(env,program,'redemption-history',{store});
      if(!response.ok)return response;
      const {items}=await response.json();
      const members=[...new Set(items.map(item=>item.member))];
      if(!members.length)return json({items});
      const identityResponse=await identityLedger(env,'member-contact-list',{members});
      if(!identityResponse.ok)return identityResponse;
      const contacts=(await identityResponse.json()).contacts;
      let names={},phones={};
      if(env.COFFEE_ACCOUNTS){
        const accountResponse=await env.COFFEE_ACCOUNTS.getByName('sandbox-directory').fetch('https://coffee-accounts.internal/member-names',{
          method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({members}),
        });
        if(!accountResponse.ok)return accountResponse;
        ({names,phones}=await accountResponse.json());
      }
      return json({items:items.map(({member,...item})=>({...item,name:names[member]||'',phone:contacts[member]||phones[member]||''}))});
    }
    return error('不支援此操作。',422);
  }

  const demo=url.searchParams.get('demo')==='1';
  if(demo&&(!env.COFFEE_REWARD_DEMO_PROGRAM||env.CHAOXI_STAGE_MODE!=='public_stage_fixture'))return error('此站未開放集點展示。',404);
  const session=await activeRewardsSession(request,env,demo);
  if(session.staleAccount)return error('會員已在另一台裝置登入，請重新登入後使用集點卡。',401);
  const {token,member,accountOwned=false}=session;
  const visible=demo?all.filter(program=>program.id===env.COFFEE_REWARD_DEMO_PROGRAM):all;
  if(request.method==='GET'){
    const cards=await Promise.all(visible.map(async program=>{
      const response=await ledger(env,program,'card',{member,demo});
      if(!response.ok)throw new Error('Unable to read rewards card');
      const card=await response.json();
      return {...program,...card,name:card.cardName||program.name};
    }));
    return addRewardsSession(json({member,cards}),session);
  }
  let input;
  try{input=await readBody(request,{maxBytes:2048});}catch{return error('資料格式不正確。',422);}
  const program=visible.find(item=>item.id===input?.program);
  if(program&&input.action==='claim-points'){
    if(typeof input.code!=='string'||!grantPattern.test(input.code))return error('發點連結無效。',422);
    if(!token)return error('請先開啟集點卡。',401);
    return ledger(env,program,'claim-points',{member,code:input.code});
  }
  if(input?.action==='get-member-identity'){
    if(!token)return addRewardsSession(json({exists:false,carrier:'',phone:''}),session);
    return identityLedger(env,'get-member-identity',{member});
  }
  if(!token)return error('請先開啟集點卡。',401);
  if(program&&input.action==='member-balance')return ledger(env,program,'member-balance',{member});
  if(input?.action==='save-member-identity'){
    const profile={};
    for(const [key,pattern] of [['carrier',carrierPattern],['phone',phonePattern]]){
      if(!Object.hasOwn(input,key))continue;
      const value=normalizeIdentity(input[key]);
      if(input[key]!==''&&!pattern.test(value))return error(key==='carrier'?'請輸入有效的發票手機條碼。':'請輸入有效的台灣手機號碼。',422);
      profile[key]=value||null;
    }
    return identityLedger(env,'save-member-identity',{member,profile,autoBind:input.autoBind===true});
  }
  if(input?.action==='change-member-phone'){
    if(input.confirmForfeit!==true)return error('請先確認更換號碼後，原集點卡點數將作廢。',422);
    const phone=normalizeIdentity(input.phone);
    if(!phonePattern.test(phone))return error('請輸入有效的台灣手機號碼。',422);
    const check=await identityLedger(env,'check-member-phone-change',{member,phone});
    if(!check.ok)return check;
    const {previousPhone,phoneEpoch}=await check.json();
    if(previousPhone===phone)return identityLedger(env,'get-member-identity',{member});
    const changeId=createHash('sha256').update(member+'\0'+phoneEpoch+'\0'+previousPhone+'\0'+phone).digest('hex');
    for(const item of all){
      const result=await ledger(env,item,'forfeit-member-points',{member,changeId});
      if(!result.ok)return result;
    }
    return identityLedger(env,'commit-member-phone-change',{member,phone,previousPhone});
  }
  if(input?.action==='release-member-phone'){
    if(input.confirmForfeit!==true)return error('請先確認解除綁定後，原集點卡點數將作廢。',422);
    const check=await identityLedger(env,'get-member-identity',{member});
    if(!check.ok)return check;
    const {phone,phoneEpoch}=await check.json();
    if(!phone)return error('這張集點卡目前沒有綁定手機號碼。',409);
    const changeId=createHash('sha256').update(member+'\0'+phoneEpoch+'\0'+phone+'\0release').digest('hex');
    for(const item of all){
      const result=await ledger(env,item,'forfeit-member-points',{member,changeId});
      if(!result.ok)return result;
    }
    return identityLedger(env,'commit-member-phone-release',{member,previousPhone:phone});
  }
  if(program&&input.action==='open-member-qr'){
    const response=await ledger(env,program,'open-member-qr',{member});
    if(!response.ok)return response;
    const {code,expires,points}=await response.json();
    const qr=await QRCode.toString('jiaen-reward-member:'+program.id+':'+code,{type:'svg',errorCorrectionLevel:'M'});
    return json({code,expires,points,qr});
  }
  if(input.action==='member-static-qr'){
    const response=await identityLedger(env,'get-member-qr',{member,accountOwned});
    if(!response.ok)return response;
    const {code}=await response.json();
    const qr=await QRCode.toString('jiaen-reward-member:'+code,{type:'svg',errorCorrectionLevel:'M'});
    return json({qr});
  }
  if(program&&input.action==='watch-member-qr'&&typeof input.code==='string'&&grantPattern.test(input.code)){
    return ledger(env,program,'watch-member-qr',{member,code:input.code});
  }
  if(program&&input.action==='confirm-reward'&&typeof input.code==='string'&&codePattern.test(input.code)){
    return ledger(env,program,'confirm-reward',{member,code:input.code});
  }
  if(!program||input.action!=='request-reward')return error('找不到可兌換的獎勵。',404);
  if(input.rewardId!==undefined&&(typeof input.rewardId!=='string'||!idPattern.test(input.rewardId)))return error('找不到可兌換的獎勵。',404);
  return ledger(env,program,'request-reward',{member,rewardId:input.rewardId});
}

export class CoffeeRewardsStore {
  constructor(ctx){
    this.storage=ctx.storage;
    this.sql=ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS cards (member TEXT PRIMARY KEY, points INTEGER NOT NULL DEFAULT 0 CHECK(points >= 0))');
    this.sql.exec('CREATE TABLE IF NOT EXISTS receipts (store TEXT, receipt TEXT, member TEXT NOT NULL, points INTEGER NOT NULL, PRIMARY KEY(store, receipt))');
    this.sql.exec("CREATE TABLE IF NOT EXISTS rewards (code TEXT PRIMARY KEY, member TEXT NOT NULL, cost INTEGER NOT NULL, reward TEXT NOT NULL, expires INTEGER NOT NULL, used_store TEXT, reward_id TEXT NOT NULL DEFAULT 'default')");
    if(!this.sql.exec('PRAGMA table_info(rewards)').toArray().some(column=>column.name==='reward_id')){
      this.sql.exec("ALTER TABLE rewards ADD COLUMN reward_id TEXT NOT NULL DEFAULT 'default'");
    }
    const columns=this.sql.exec('PRAGMA table_info(rewards)').toArray();
    if(!columns.some(column=>column.name==='confirmed_at'))this.sql.exec('ALTER TABLE rewards ADD COLUMN confirmed_at INTEGER');
    if(!columns.some(column=>column.name==='used_at'))this.sql.exec('ALTER TABLE rewards ADD COLUMN used_at INTEGER');
    this.sql.exec('CREATE UNIQUE INDEX IF NOT EXISTS rewards_unconfirmed_tier ON rewards(member, reward_id) WHERE used_store IS NULL AND confirmed_at IS NULL');
    this.sql.exec('DROP INDEX IF EXISTS rewards_pending_tier');
    this.sql.exec('DROP INDEX IF EXISTS rewards_pending_member');
    this.sql.exec('CREATE TABLE IF NOT EXISTS point_events (seq INTEGER PRIMARY KEY, member TEXT NOT NULL, store TEXT NOT NULL, delta INTEGER NOT NULL, created INTEGER NOT NULL)');
    this.sql.exec('CREATE INDEX IF NOT EXISTS point_events_member ON point_events(member, seq DESC)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS program_rules (id INTEGER PRIMARY KEY, data TEXT NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS point_grants (store TEXT NOT NULL, receipt TEXT NOT NULL, code TEXT NOT NULL UNIQUE, points INTEGER NOT NULL, expires INTEGER NOT NULL, PRIMARY KEY(store, receipt))');
    this.sql.exec('CREATE TABLE IF NOT EXISTS member_qr (code TEXT PRIMARY KEY, member TEXT NOT NULL, expires INTEGER NOT NULL, used_store TEXT, earned INTEGER)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS member_static_qr (member TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE)');
    this.sql.exec('CREATE INDEX IF NOT EXISTS member_qr_lookup ON member_qr(member,expires)');
    this.sql.exec('CREATE INDEX IF NOT EXISTS member_qr_expiry ON member_qr(expires)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS checkout_identities (member TEXT PRIMARY KEY, carrier TEXT UNIQUE, phone TEXT UNIQUE)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS member_fixed_codes (member TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS member_phone_history (member TEXT PRIMARY KEY)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS member_phone_epoch (member TEXT PRIMARY KEY, epoch INTEGER NOT NULL DEFAULT 0)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS released_phones (phone TEXT PRIMARY KEY, released_at INTEGER NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS point_forfeits (member TEXT NOT NULL, change_id TEXT NOT NULL, PRIMARY KEY(member,change_id))');
  }

  first(query,...values){return this.sql.exec(query,...values).toArray()[0];}
  points(member){return this.first('SELECT points FROM cards WHERE member = ?',member)?.points;}
  balance(member){return {points:this.points(member)};}
  rules(program){
    const saved=this.first('SELECT data FROM program_rules WHERE id = 1');
    const settings=program.sharedRules??(saved?JSON.parse(saved.data):{});
    const rewards=settings.rewards??(settings.reward===undefined&&program.rewards?program.rewards:[
      {id:'default',name:settings.reward??program.reward,cost:settings.cost??program.cost,terms:settings.rewardTerms??''},
    ]);
    const first=rewards[0];
    const newPolicy=program.policyVersion&&settings.policyVersion!==program.policyVersion;
    const newCardPoints=program.cardPointsVersion&&settings.cardPointsVersion!==program.cardPointsVersion;
    return {...defaultRules,earn:program.earn,minimumSpend:program.minimumSpend??0,validThrough:program.validThrough??'',
      earnTerms:program.earnTerms??'',cardName:program.name,...settings,
      ...(newPolicy?{earn:program.earn,minimumSpend:program.minimumSpend??0,earnTerms:program.earnTerms??''}:{}),
      ...(newCardPoints?{cardPoints:program.cardPoints}:{}),
      rewards,reward:first.name,cost:first.cost,rewardTerms:first.terms};
  }

  async fetch(request){
    const action=new URL(request.url).pathname;
    const data=await request.json();
    return this.storage.transactionSync(()=>{
      if(['/get-member-identity','/save-member-identity','/check-member-phone-change','/commit-member-phone-change','/commit-member-phone-release','/find-member-identity','/get-member-qr','/find-member-qr','/revoke-member-codes','/member-contact-list'].includes(action)){
        return this.identity(action,data);
      }
      if(action==='/configure'){
        const existing=this.rules(data.program);
        if(data.legacy&&existing.rewards.length>1)return error('請重新整理店家頁面後再修改獎勵。',409);
        if(data.legacy)data.rules.rewards[0].id=existing.rewards[0].id;
        data.rules.cardName??=existing.cardName;
        data.rules.cardPoints??=existing.cardPoints;
        data.rules.rewardStamp??=existing.rewardStamp;
        data.rules.rewardStampStyle??=existing.rewardStampStyle;
        data.rules.rewardCardAppearance??=existing.rewardCardAppearance;
        if(data.program.policyVersion)data.rules.policyVersion=data.program.policyVersion;
        if(data.program.cardPointsVersion)data.rules.cardPointsVersion=data.program.cardPointsVersion;
        this.sql.exec('INSERT INTO program_rules VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data',JSON.stringify(data.rules));
        return json(this.rules(data.program));
      }
      const rules=this.rules(data.program);
      if(action==='/rules')return json(rules);
      if(action==='/member-balance')return json(this.balance(data.member));
      if(action==='/forfeit-member-points'){
        if(typeof data.changeId!=='string'||!/^[a-f0-9]{64}$/.test(data.changeId))return error('更換號碼資料不正確。',422);
        if(this.first('SELECT 1 FROM point_forfeits WHERE member = ? AND change_id = ?',data.member,data.changeId))return json({points:this.points(data.member)??0,repeated:true});
        const points=this.points(data.member)??0;
        if(points>0)this.update(data.member,'phone-change',-points);
        this.sql.exec('DELETE FROM rewards WHERE member = ? AND used_store IS NULL',data.member);
        this.sql.exec('DELETE FROM member_qr WHERE member = ?',data.member);
        this.sql.exec('DELETE FROM member_static_qr WHERE member = ?',data.member);
        this.sql.exec('INSERT INTO point_forfeits VALUES (?,?)',data.member,data.changeId);
        return json({points:0,forfeited:points});
      }
      if(action==='/revoke-member-qr'){
        if(!memberPattern.test(data.member||''))return error('會員資料不正確。',422);
        this.sql.exec('DELETE FROM member_qr WHERE member = ?',data.member);
        this.sql.exec('DELETE FROM member_static_qr WHERE member = ?',data.member);
        return json({revoked:true});
      }
      if(action==='/card'){
        this.sql.exec('INSERT OR IGNORE INTO cards (member) VALUES (?)',data.member);
        if(data.demo&&!this.first('SELECT 1 FROM point_events WHERE member = ? LIMIT 1',data.member)){
          this.update(data.member,data.program.stores[0].id,6);
        }
        const history=this.sql.exec('SELECT store, delta, created FROM point_events WHERE member = ? ORDER BY seq DESC LIMIT 12',data.member).toArray();
        const lastEarned=this.first('SELECT created FROM point_events WHERE member = ? AND delta > 0 ORDER BY seq DESC LIMIT 1',data.member)?.created??null;
        const redeemed=this.redemptions(data.member);
        return json({...rules,...this.balance(data.member),history,lastEarned,redeemed,expired:deadline(rules.validThrough)<Date.now()});
      }
      if(action==='/earn')return this.earn(data,rules);
      if(action==='/issue-points')return this.issuePoints(data,rules);
      if(action==='/add-points')return this.addPoints(data,rules);
      if(action==='/award-member-identity'){
        if(deadline(rules.validThrough)<Date.now())return error('這張集點卡已到期。',410);
        this.sql.exec('INSERT OR IGNORE INTO cards (member) VALUES (?)',data.member);
        return this.addPoints(data,rules);
      }
      if(action==='/claim-points')return this.claimPoints(data,rules);
      if(action==='/open-member-qr')return this.openMemberQr(data,rules);
      if(action==='/member-static-qr')return this.memberStaticQr(data,rules);
      if(action==='/watch-member-qr')return this.watchMemberQr(data);
      if(action==='/inspect-member-qr'||action==='/award-member-qr')return this.staffMemberQr(action,data,rules);
      if(action==='/request-reward')return this.requestReward(data,rules);
      if(action==='/confirm-reward')return this.confirmReward(data,rules);
      if(action==='/redeem')return this.redeem(data,rules);
      if(action==='/redemption-history')return this.redemptionHistory();
      return error('不支援此操作。',404);
    });
  }

  identity(action,{member,members,profile,identity,code,phone,previousPhone,autoBind=false,accountOwned=false}){
    if(action==='/member-contact-list'){
      if(!Array.isArray(members)||members.length>20||members.some(id=>!memberPattern.test(id)))return error('會員資料不正確。',422);
      const contacts={};
      for(const id of members)contacts[id]=this.first('SELECT phone FROM checkout_identities WHERE member=?',id)?.phone||'';
      return json({contacts});
    }
    if(action==='/revoke-member-codes'){
      if(!memberPattern.test(member||''))return error('會員資料不正確。',422);
      this.sql.exec('DELETE FROM member_fixed_codes WHERE member = ?',member);
      return json({revoked:true});
    }
    if(action==='/find-member-qr'){
      const match=this.first('SELECT member FROM member_fixed_codes WHERE code = ?',code);
      return match?json(match):error('找不到此會員收點碼。',404);
    }
    if(action==='/get-member-qr'){
      const bound=this.first('SELECT phone FROM checkout_identities WHERE member = ?',member);
      if(!accountOwned&&!bound?.phone)return error('請先綁定會員手機號碼。',409);
      let entry=this.first('SELECT code FROM member_fixed_codes WHERE member = ?',member);
      if(!entry){
        const next=randomBytes(16).toString('hex');
        this.sql.exec('INSERT INTO member_fixed_codes (member,code) VALUES (?,?)',member,next);
        entry={code:next};
      }
      return json(entry);
    }
    if(action==='/find-member-identity'){
      const match=this.first('SELECT member FROM checkout_identities WHERE carrier = ? OR phone = ?',identity,identity);
      return match?json(match):error('找不到已綁定的會員，請顧客先在會員代碼設定資料。',404);
    }
    const previous=this.first('SELECT carrier,phone FROM checkout_identities WHERE member = ?',member);
    const phoneEpoch=this.first('SELECT epoch FROM member_phone_epoch WHERE member = ?',member)?.epoch??0;
    const phonePreviouslyBound=!!previous?.phone||!!this.first('SELECT 1 FROM member_phone_history WHERE member = ?',member);
    if(action==='/get-member-identity')return json({exists:!!previous,carrier:previous?.carrier??'',phone:previous?.phone??'',phonePreviouslyBound,phoneEpoch});
    if(action==='/commit-member-phone-release'){
      if(!previous?.phone||previous.phone!==previousPhone)return error('會員號碼已變更，請重新整理後再試。',409);
      this.sql.exec('UPDATE checkout_identities SET phone=NULL WHERE member=?',member);
      this.sql.exec('INSERT INTO member_phone_epoch VALUES (?,1) ON CONFLICT(member) DO UPDATE SET epoch=epoch+1',member);
      this.sql.exec('INSERT INTO released_phones VALUES (?,?) ON CONFLICT(phone) DO UPDATE SET released_at=excluded.released_at',previousPhone,Date.now());
      this.sql.exec('DELETE FROM member_fixed_codes WHERE member=?',member);
      return json({exists:true,carrier:previous.carrier??'',phone:'',phonePreviouslyBound:true,phoneEpoch:phoneEpoch+1});
    }
    if(action==='/check-member-phone-change'||action==='/commit-member-phone-change'){
      const current=previous?.phone??'';
      if(action==='/commit-member-phone-change'&&current!==previousPhone)return error('會員號碼已變更，請重新整理後再試。',409);
      if(this.first('SELECT 1 FROM checkout_identities WHERE member <> ? AND phone = ?',member,phone))return error('新號碼已綁定另一個集點卡帳號，請先登入該帳號解除綁定。',409);
      if(action==='/check-member-phone-change')return json({previousPhone:current,phoneEpoch});
      this.sql.exec('INSERT INTO checkout_identities VALUES (?,?,?) ON CONFLICT(member) DO UPDATE SET phone=excluded.phone',member,previous?.carrier??null,phone);
      this.sql.exec('INSERT INTO member_phone_epoch VALUES (?,1) ON CONFLICT(member) DO UPDATE SET epoch=epoch+1',member);
      this.sql.exec('DELETE FROM released_phones WHERE phone=?',phone);
      this.sql.exec('DELETE FROM member_fixed_codes WHERE member = ?',member);
      this.sql.exec('INSERT OR IGNORE INTO member_phone_history VALUES (?)',member);
      return json({exists:true,carrier:previous?.carrier??'',phone,phonePreviouslyBound:true,phoneEpoch:phoneEpoch+1});
    }
    const next={carrier:previous?.carrier??null,phone:previous?.phone??null,...profile};
    if(previous?.phone&&profile&&Object.hasOwn(profile,'phone')&&!next.phone)return error('請使用「解除目前綁定」確認點數作廢。',409);
    if(next.phone&&next.phone!==previous?.phone&&((previous?.phone)||this.first('SELECT 1 FROM member_phone_history WHERE member = ?',member))){
      return error('更換號碼請使用集點碼頁面的確認流程。',409);
    }
    if(autoBind&&next.phone&&this.first('SELECT 1 FROM released_phones WHERE phone=?',next.phone))return error('此號碼曾解除綁定，請由會員在集點碼頁面確認後手動儲存。',409);
    if(next.phone&&this.first('SELECT 1 FROM checkout_identities WHERE member <> ? AND phone = ?',member,next.phone))return error('此手機號碼仍綁定另一個會員帳號。請先在原帳號的「我的集點卡 → 集點碼」確認解除綁定，再回此頁重新儲存。',409);
    if(next.carrier&&this.first('SELECT 1 FROM checkout_identities WHERE member <> ? AND carrier = ?',member,next.carrier))return error('這個手機載具條碼已由其他會員綁定。',409);
    this.sql.exec('INSERT INTO checkout_identities VALUES (?,?,?) ON CONFLICT(member) DO UPDATE SET carrier=excluded.carrier,phone=excluded.phone',member,next.carrier,next.phone);
    if(next.phone)this.sql.exec('DELETE FROM released_phones WHERE phone=?',next.phone);
    if(next.phone)this.sql.exec('INSERT OR IGNORE INTO member_phone_history VALUES (?)',member);
    return json({exists:true,carrier:next.carrier??'',phone:next.phone??'',phonePreviouslyBound:phonePreviouslyBound||!!next.phone});
  }

  openMemberQr({member},{validThrough}){
    const now=Date.now();
    const end=deadline(validThrough);
    if(end<now)return error('這張集點卡已到期。',410);
    const points=this.points(member);
    if(points===undefined)return error('請先開啟集點卡。',404);
    this.sql.exec('DELETE FROM member_qr WHERE expires <= ?',now-maxAgeOfMemberQr);
    const active=this.first('SELECT code,expires FROM member_qr WHERE member = ? AND expires > ? AND used_store IS NULL',member,now);
    if(active)return json({...active,points});
    const code=randomBytes(16).toString('hex');
    const expires=Math.min(now+memberCodeLifetime,end+1);
    this.sql.exec('INSERT INTO member_qr (code,member,expires) VALUES (?,?,?)',code,member,expires);
    return json({code,expires,points});
  }

  memberStaticQr({member},{validThrough}){
    if(deadline(validThrough)<Date.now())return error('這張集點卡已到期。',410);
    if(this.points(member)===undefined)return error('請先開啟集點卡。',404);
    let entry=this.first('SELECT code FROM member_static_qr WHERE member = ?',member);
    if(!entry){
      const code=randomBytes(16).toString('hex');
      this.sql.exec('INSERT INTO member_static_qr (member,code) VALUES (?,?)',member,code);
      entry={code};
    }
    return json(entry);
  }

  watchMemberQr({member,code}){
    const entry=this.first('SELECT expires,earned FROM member_qr WHERE member = ? AND code = ?',member,code);
    if(!entry)return error('找不到此集點碼。',404);
    if(entry.earned!==null)return json({...this.balance(member),earned:entry.earned});
    if(entry.expires<=Date.now())return error('集點碼已過期，請重新出示。',410);
    return json({pending:true});
  }

  staffMemberQr(action,{code,store,points,requestId},rules){
    const fixed=this.first('SELECT member FROM member_static_qr WHERE code = ?',code);
    if(fixed){
      if(action==='/inspect-member-qr')return json({kind:'member',fixed:true});
      if(!requestId)return error('請重新確認本次發點。',422);
      return this.addPoints({member:fixed.member,store,points,receipt:'Q-'+requestId.toUpperCase()},rules);
    }
    const {validThrough}=rules;
    const entry=this.first('SELECT member,expires,used_store,earned FROM member_qr WHERE code = ?',code);
    if(!entry)return error('找不到此集點碼，請顧客重新出示。',404);
    if(entry.used_store){
      return action==='/award-member-qr'&&entry.used_store===store&&entry.earned===points
        ?json({...this.balance(entry.member),earned:entry.earned,repeated:true}):error('這張集點碼已使用。',409);
    }
    const now=Date.now();
    if(entry.expires<=now||deadline(validThrough)<now)return error('集點碼已過期，請顧客重新出示。',410);
    if(action==='/inspect-member-qr')return json({expires:entry.expires});
    this.sql.exec('UPDATE member_qr SET used_store = ?, earned = ? WHERE code = ?',store,points,code);
    this.update(entry.member,store,points);
    return json({...this.balance(entry.member),earned:points});
  }

  redemptions(member){
    return this.sql.exec(`SELECT reward,cost,reward_id AS rewardId,used_store AS store,
      COALESCE(confirmed_at,used_at) AS redeemedAt,
      CASE WHEN used_store IS NULL THEN code END AS code
      FROM rewards WHERE member = ? AND (confirmed_at IS NOT NULL OR used_store IS NOT NULL)
      ORDER BY COALESCE(confirmed_at,used_at,0) DESC,rowid DESC`,member).toArray();
  }

  earn({member,store,receipt,amount},{earn:points,minimumSpend,validThrough}){
    const previous=this.first('SELECT member,points FROM receipts WHERE store = ? AND receipt = ?',store,receipt);
    if(previous)return previous.member===member?json({...this.balance(member),earned:previous.points,repeated:true}):error('這張收據已經集點。',409);
    if(deadline(validThrough)<Date.now())return error('這張集點卡已到期。',410);
    if(minimumSpend>0&&!(amount>=minimumSpend))return error('實付金額未達 NT$'+minimumSpend+' 的集點門檻。',422);
    return this.addPoints({member,store,receipt,points},{validThrough});
  }

  addPoints({member,store,receipt,points,claimCode},{validThrough}){
    const previous=this.first('SELECT member,points FROM receipts WHERE store = ? AND receipt = ?',store,receipt);
    if(previous)return previous.member===member?json({...this.balance(member),earned:previous.points,repeated:true}):error('這筆點數已由其他會員領取。',409);
    if(deadline(validThrough)<Date.now())return error('這張集點卡已到期。',410);
    const grant=this.first('SELECT code,expires FROM point_grants WHERE store = ? AND receipt = ?',store,receipt);
    if(grant&&grant.expires>Date.now()&&grant.code!==claimCode)return error('已產生領點 QR Code，請讓顧客掃碼領取。',409);
    if(this.points(member)===undefined)return error('查無會員，請客人在這張卡的頁面出示會員代碼。',404);
    this.sql.exec('INSERT INTO receipts VALUES (?, ?, ?, ?)',store,receipt,member,points);
    this.update(member,store,points);
    return json({...this.balance(member),earned:points});
  }

  issuePoints({store,receipt,points},{validThrough}){
    const now=Date.now();
    if(deadline(validThrough)<now)return error('這張集點卡已到期。',410);
    if(this.first('SELECT 1 FROM receipts WHERE store = ? AND receipt = ?',store,receipt))return error('這筆點數已領取。',409);
    const grant=this.first('SELECT code,points,expires FROM point_grants WHERE store = ? AND receipt = ?',store,receipt);
    if(grant?.expires>now)return grant.points===points?json(grant):error('這筆已有尚未到期的 QR Code。',409);
    const code=randomBytes(16).toString('hex');
    const expires=Math.min(now+codeLifetime,deadline(validThrough)+1);
    this.sql.exec('INSERT INTO point_grants VALUES (?,?,?,?,?) ON CONFLICT(store,receipt) DO UPDATE SET code=excluded.code,points=excluded.points,expires=excluded.expires',store,receipt,code,points,expires);
    return json({code,expires});
  }

  claimPoints({member,code},rules){
    const grant=this.first('SELECT store,receipt,points,expires FROM point_grants WHERE code = ?',code);
    if(!grant)return error('找不到此領點連結。',404);
    const previous=this.first('SELECT 1 FROM receipts WHERE store = ? AND receipt = ?',grant.store,grant.receipt);
    if(grant.expires<=Date.now()&&!previous)return error('領點 QR Code 已過期。',410);
    return this.addPoints({...grant,member,claimCode:code},rules);
  }

  requestReward({member,rewardId},{rewards,validThrough}){
    const now=Date.now();
    if(deadline(validThrough)<now)return error('這張集點卡已到期。',410);
    const tier=rewardId===undefined?rewards[0]:rewards.find(item=>item.id===rewardId);
    if(!tier)return error('找不到可兌換的獎勵。',404);
    const {id,cost,name:reward}=tier;
    const previous=this.first('SELECT code,cost,reward,expires FROM rewards WHERE member = ? AND reward_id = ? AND confirmed_at IS NOT NULL AND used_store IS NULL',member,id);
    if(previous)return json(previous);
    if((this.points(member)??0)<cost)return error('點數不足。',409);
    const pending=this.first('SELECT code,cost,reward,expires FROM rewards WHERE member = ? AND reward_id = ? AND used_store IS NULL AND confirmed_at IS NULL AND expires > ?',member,id,now);
    if(pending&&pending.cost===cost&&pending.reward===reward){
      return json({...pending,expires:Math.min(pending.expires,deadline(validThrough)+1)});
    }
    const code=randomBytes(8).toString('hex');
    const expires=Math.min(now+codeLifetime,deadline(validThrough)+1);
    this.sql.exec('DELETE FROM rewards WHERE member = ? AND used_store IS NULL AND confirmed_at IS NULL AND (reward_id = ? OR expires <= ?)',member,id,now);
    this.sql.exec('INSERT INTO rewards (code,member,cost,reward,expires,reward_id) VALUES (?, ?, ?, ?, ?, ?)',code,member,cost,reward,expires,id);
    return json({code,cost,reward,expires});
  }

  confirmReward({member,code},{validThrough}){
    const entry=this.first('SELECT cost,expires,confirmed_at,used_store FROM rewards WHERE code = ? AND member = ?',code,member);
    if(!entry)return error('找不到這筆兌換，請重新選擇獎勵。',404);
    if(!entry.confirmed_at&&!entry.used_store){
      const now=Date.now();
      if(entry.expires<=now||deadline(validThrough)<now)return error('兌換確認已過期，請重新選擇獎勵。',410);
      if(this.points(member)<entry.cost)return error('點數不足。',409);
      this.sql.exec("UPDATE rewards SET confirmed_at = ?, used_store = 'online', used_at = ? WHERE code = ?",now,now,code);
      this.update(member,'online',-entry.cost);
    }else if(!entry.used_store){
      this.sql.exec("UPDATE rewards SET used_store = 'online', used_at = ? WHERE code = ?",Date.now(),code);
    }
    const history=this.sql.exec('SELECT store,delta,created FROM point_events WHERE member = ? ORDER BY seq DESC LIMIT 12',member).toArray();
    return json({...this.balance(member),redeemed:this.redemptions(member),history});
  }

  redeem({store,code},{validThrough}){
    const entry=this.first('SELECT member,cost,reward,expires,used_store,confirmed_at FROM rewards WHERE code = ?',code);
    if(!entry)return error('找不到此卡的兌換碼。',404);
    if(entry.used_store)return entry.used_store===store
      ?json({...this.balance(entry.member),reward:entry.reward,cost:entry.cost,repeated:true})
      :error('這組兌換碼已經使用。',409);
    const now=Date.now();
    if(!entry.confirmed_at){
      if(deadline(validThrough)<now)return error('這張集點卡已到期。',410);
      if(entry.expires<=now)return error('兌換碼已過期，請客人重新產生。',410);
      if(this.points(entry.member)<entry.cost)return error('點數不足。',409);
      this.update(entry.member,store,-entry.cost);
    }
    this.sql.exec('UPDATE rewards SET used_store = ?, used_at = ? WHERE code = ?',store,now,code);
    return json({...this.balance(entry.member),reward:entry.reward,cost:entry.cost});
  }

  redemptionHistory(){
    const items=this.sql.exec(`SELECT member,reward,cost,COALESCE(used_at,confirmed_at) AS usedAt
      FROM rewards WHERE used_store IS NOT NULL
      ORDER BY COALESCE(used_at,confirmed_at) DESC LIMIT 20`).toArray();
    return json({items});
  }


  update(member,store,delta){
    this.sql.exec('UPDATE cards SET points = points + ? WHERE member = ?',delta,member);
    this.sql.exec('INSERT INTO point_events (member,store,delta,created) VALUES (?, ?, ?, ?)',member,store,delta,Date.now());
  }
}

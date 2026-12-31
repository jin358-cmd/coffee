import QRCode from 'qrcode';
import {authorizeStore,readBody} from './merchant-payments/index.mjs';
import {readCoffeeAccount} from './coffee-accounts.mjs';
import {cashStoreName,liveRewardChoices,offerInput} from './coffee-coupons.mjs';
import {phonePublishUrl} from './coffee-live-relay.mjs';
import {readLiveSelection} from './coffee-live-catalog.mjs';

const inviteId=/^[a-f0-9-]{36}$/;
const tenMinutes=600000;
const fiveMinutes=300000;
const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
const fail=(error,status)=>reply({error},status);

export async function guestLiveRequest(request,env,url,stores,forward){
  const store=stores.find(item=>item.id===url.searchParams.get('guest'));
  if(!store)return fail('找不到店家。',404);
  const invite=url.searchParams.get('invite');
  const staff=request.headers.has('X-Merchant-Store');
  if(!['GET','POST'].includes(request.method))return fail('不支援此操作。',405);
  if(request.method==='POST'&&(request.headers.get('Origin')!==url.origin||request.headers.get('Sec-Fetch-Site')==='cross-site'))return fail('請從本站操作。',403);
  if(url.searchParams.has('replays')&&request.method==='GET')return forward(store,'guests?replays=1',{});
  const account=staff?null:await readCoffeeAccount(request,env);
  if(staff&&await authorizeStore(request,env)!==store.id)return fail('請先登入店家帳號。',401);
  if(!staff&&!inviteId.test(invite||''))return fail('找不到直播邀請。',404);
  if(request.method==='POST'&&!staff&&!account)return fail('請先登入會員。',401);
  const headers={'X-Live-Store':store.id,...(staff?{'X-Live-Staff':'1'}:{}),...(account?{'X-Live-Member':account.id}:{})};
  if(request.method==='GET'){
    return forward(store,'guests'+(invite?'?invite='+invite:''),{headers});
  }
  const limit=env.COFFEE_ACTIVITY_RATE_LIMIT;
  const data=await readBody(request,{maxBytes:100000}).catch(()=>null);
  if(!data||Array.isArray(data))return fail('操作資料不正確。',422);
  if(data.action!=='frame'&&limit&&!(await limit.limit({key:staff?'guest-staff:'+store.id:'guest-member:'+account.id})).success)return fail('操作太頻繁，請稍後再試。',429);
  if(staff&&data.action==='invite'){
    data.selection=await readLiveSelection(data,env,store.id);
    if(!data.selection)return fail('請選擇本店餐點及仍可領取的優惠券。',422);
  }
  if(staff&&data.action==='reward'){
    data.offer=offerInput({...data,title:data.kind==='dish'?'直播獎勵 · 餐點券':'直播獎勵 · 折價券',details:'直播獎勵，限本人下次內用結帳。'});
    if(!data.offer)return fail('請確認餐點、金額和使用期限。',422);
  }
  if(!staff)data.invite=invite;
  const response=await forward(store,'guests',{method:'POST',headers,body:JSON.stringify(data)});
  if(!staff||data.action!=='invite'||!response.ok)return response;
  const result=await response.json();
  const target=new URL('/?view=menu',url.origin);
  target.searchParams.set('live-store',store.id);
  target.searchParams.set('live-invite',result.invite);
  return reply({...result,url:target.href,qr:await QRCode.toString(target.href,{type:'svg',margin:4,width:360})},201);
}

export async function guestLiveStorage(request,{sql,read,write,env,store,config,videoId}){
  const url=new URL(request.url);
  const staff=request.headers.get('X-Live-Staff')==='1';
  const member=request.headers.get('X-Live-Member');
  sql.exec(`CREATE TABLE IF NOT EXISTS live_guests (
    id TEXT PRIMARY KEY, expires INTEGER NOT NULL, member TEXT, consent INTEGER, state TEXT NOT NULL,
    title TEXT, last_beat INTEGER, elapsed INTEGER NOT NULL DEFAULT 0, provider_session TEXT, replay TEXT, rewarded INTEGER NOT NULL DEFAULT 0
  )`);
  sql.exec('CREATE TABLE IF NOT EXISTS live_guest_spotlights (invite TEXT PRIMARY KEY, product TEXT NOT NULL, coupon TEXT NOT NULL)');
  sql.exec('CREATE TABLE IF NOT EXISTS live_test_frame (room INTEGER PRIMARY KEY, frame TEXT NOT NULL, received INTEGER NOT NULL)');
  const first=(statement,...values)=>sql.exec(statement,...values).toArray()[0];
  const now=Date.now(), current=read();
  const setState=(id,state)=>sql.exec('UPDATE live_guests SET state=? WHERE id=?',state,id);
  const describe=row=>({id:row.id,expires:row.expires,state:row.state,title:row.title,elapsed:row.elapsed,
    replay:row.replay,rewarded:!!row.rewarded});
  const prune=()=>{
    sql.exec("UPDATE live_guests SET state='expired' WHERE expires<=? AND state IN ('invited','accepted')",now);
    sql.exec("DELETE FROM live_guests WHERE state='expired' AND expires<?",now-86400000);
    sql.exec('DELETE FROM live_guest_spotlights WHERE invite NOT IN (SELECT id FROM live_guests)');
    if(current.phoneGuest&&current.phoneExpires<=now){
      sql.exec("UPDATE live_guests SET state='stopped' WHERE id=? AND state IN ('connecting','live')",current.phoneGuest);
    }
  };
  const finish=async(row,stopped)=>{
    if(current.phoneGuest!==row.id)return fail('這場直播已結束。',409);
    const elapsed=row.elapsed+(row.state==='live'&&row.last_beat&&current.phoneExpires>now?Math.min(now-row.last_beat,15000):0);
    sql.exec('UPDATE live_guests SET state=?,elapsed=?,provider_session=NULL WHERE id=?',
      stopped?'stopped':elapsed>=fiveMinutes?'pending':'short',elapsed,row.id);
    write({...current,active:false,phoneSession:null,phoneGuest:null,phoneExpires:0,revision:current.revision+1});
    sql.exec('DELETE FROM live_test_frame WHERE room=?',current.revision);
    if(row.provider_session){
      await fetch(row.provider_session,{method:'DELETE',redirect:'error',signal:AbortSignal.timeout(4000)}).catch(()=>{});
    }
    return reply({state:stopped?'stopped':elapsed>=fiveMinutes?'pending':'short',elapsed});
  };
  // All state changes are serialized by the live Durable Object.
  if(request.method==='POST')prune();
  if(request.method==='GET'&&url.searchParams.has('replays')){
    const rows=sql.exec("SELECT title,replay FROM live_guests WHERE state='approved' ORDER BY rowid DESC LIMIT 12").toArray();
    return reply({replays:rows.map(row=>({title:row.title,videoId:row.replay}))});
  }
  if(request.method==='GET'&&staff){
    const rooms=sql.exec("SELECT * FROM live_guests WHERE state NOT IN ('expired','invited') ORDER BY rowid DESC LIMIT 30").toArray();
    return reply({rooms:rooms.map(row=>({...describe(row),member:row.member,
      state:row.id===current.phoneGuest&&current.phoneExpires<=now&&['connecting','live'].includes(row.state)?'stopped':row.state})),
      choices:liveRewardChoices(),configured:!!config});
  }
  const data=request.method==='GET'?{invite:url.searchParams.get('invite')}:await request.json();
  if(staff&&data.action==='invite'){
    const waiting=first("SELECT COUNT(*) AS n FROM live_guests WHERE state IN ('invited','accepted')").n;
    if(waiting>=6)return fail('目前已有六張未使用的邀請。',409);
    const id=crypto.randomUUID();
    sql.exec("INSERT INTO live_guests (id,expires,state) VALUES (?,?,'invited')",id,now+tenMinutes);
    if(data.selection?.productId||data.selection?.couponId){
      sql.exec('INSERT INTO live_guest_spotlights VALUES (?,?,?)',id,data.selection.productId,data.selection.couponId);
    }
    return reply({invite:id,expires:now+tenMinutes});
  }
  const row=inviteId.test(data.invite||'')&&first('SELECT * FROM live_guests WHERE id=?',data.invite);
  if(!row||(!staff&&row.member&&row.member!==member))return fail('此邀請無法使用。',404);
  if(request.method==='GET'){
    if(row.expires<=now&&['invited','accepted','expired'].includes(row.state))return fail('直播邀請已過期。',410);
    const state=row.id===current.phoneGuest&&current.phoneExpires<=now&&['connecting','live'].includes(row.state)?'stopped':row.state;
    return reply({store:store.name,signedIn:!!member,configured:!!config,testMode:!config&&env.CHAOXI_STAGE_MODE==='public_stage_fixture',room:{...describe(row),state}});
  }
  if(staff){
    if(data.action==='stop'&&['connecting','live'].includes(row.state))return finish(row,true);
    if(data.action==='decline'&&row.state==='pending'){setState(row.id,'declined');return reply({saved:true});}
    if(data.action==='unpublish'&&row.state==='approved'){setState(row.id,'withdrawn');return reply({saved:true});}
    if(data.action==='approve'&&row.state==='pending'){
      const replay=videoId(data.replay);
      if(!replay)return fail('請填入店家已審核的 YouTube 回放網址。',422);
      sql.exec("UPDATE live_guests SET state='approved',replay=? WHERE id=?",replay,row.id);
      return reply({saved:true});
    }
    if(data.action==='reward'&&row.state==='approved'&&data.offer){
      if(row.rewarded)return reply({saved:true});
      const ledger=env.CHAOXI_STAGE_ATTEMPTS?.getByName(cashStoreName);
      if(!ledger||!await ledger.issueLiveCoupon(store.id,{...data.offer,id:'live-'+row.id},row.member))return fail('發券暫時無法完成。',503);
      sql.exec('UPDATE live_guests SET rewarded=1 WHERE id=?',row.id);
      return reply({saved:true});
    }
    return fail('這場目前無法執行該操作。',409);
  }
  if(!member)return fail('請先登入會員。',401);
  if(data.action==='accept'){
    if(row.state==='accepted'&&row.member===member&&row.expires>now)return reply({room:describe(row)});
    if(row.state!=='invited'||row.expires<=now||data.consent!==true)return fail('邀請已失效，或尚未同意拍攝與回放。',409);
    sql.exec("UPDATE live_guests SET member=?,consent=?,state='accepted' WHERE id=?",member,now,row.id);
    return reply({room:{...describe(row),state:'accepted'}});
  }
  if(row.member!==member||!row.consent)return fail('請先接受此邀請。',403);
  if(data.action==='prepare'){
    const testMode=!config&&env.CHAOXI_STAGE_MODE==='public_stage_fixture';
    if(!config&&!testMode)return fail('本站尚未啟用手機推流。',503);
    const title=typeof data.title==='string'?data.title.trim():'';
    if(row.state!=='accepted'||row.expires<=now)return fail('這場已開播或邀請已過期。',409);
    if(!title||title.length>80)return fail('請填寫直播標題。',422);
    if((current.active&&(current.source!=='phone'||current.phoneExpires>now))||current.phoneSession&&current.phoneExpires>now){
      return fail('店家已有一場直播。',409);
    }
    const session=crypto.randomUUID();
    const selected=first('SELECT product,coupon FROM live_guest_spotlights WHERE invite=?',row.id);
    sql.exec("UPDATE live_guests SET title=?,state='connecting' WHERE id=?",title,row.id);
    write({...current,title,cover:'',source:'phone',phoneTest:testMode,active:false,phoneGuest:row.id,phoneSession:session,
      productId:selected?.product||'',couponId:selected?.coupon||'',phoneExpires:now+45000,
      revision:current.revision+1,chatRoom:current.revision+1});
    return reply({session,testMode});
  }
  if(current.phoneGuest!==row.id||!current.phoneSession||data.session!==current.phoneSession||current.phoneExpires<=now){
    return fail('這場直播已結束。',409);
  }
  if(data.action==='signal'&&row.state==='connecting'&&!row.provider_session){
    if(typeof data.sdp!=='string'||!data.sdp.startsWith('v=0')||data.sdp.length>24000)return fail('手機連線資料無效。',422);
    const publish=await phonePublishUrl(config);
    const response=await fetch(publish,{method:'POST',headers:{'Content-Type':'application/sdp'},body:data.sdp,
      redirect:'error',signal:AbortSignal.timeout(8000)});
    const location=response.headers.get('Location');
    const resource=location&&new URL(location,publish);
    if(!response.ok||!resource||resource.origin!==new URL(publish).origin)return fail('手機推流服務未完成連線。',503);
    sql.exec('UPDATE live_guests SET provider_session=? WHERE id=?',resource.href,row.id);
    return reply({sdp:await response.text()});
  }
  if(data.action==='start'&&row.state==='connecting'&&(row.provider_session||current.phoneTest)){
    sql.exec("UPDATE live_guests SET state='live',last_beat=? WHERE id=?",now,row.id);
    write({...current,active:true,phoneExpires:now+45000});
    return reply({room:current.revision});
  }
  if(data.action==='frame'&&current.phoneTest&&row.state==='live'){
    const frame=data.frame;
    if(typeof frame!=='string'||frame.length>90000||!/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/=]+$/.test(frame))return fail('直播畫面格式不正確。',422);
    const previous=first('SELECT received FROM live_test_frame WHERE room=?',current.revision);
    if(previous&&now-previous.received<350)return fail('畫面更新過於頻繁。',429);
    sql.exec('INSERT INTO live_test_frame VALUES(?,?,?) ON CONFLICT(room) DO UPDATE SET frame=excluded.frame,received=excluded.received',current.revision,frame,now);
    return reply({ok:true});
  }
  if(data.action==='renew'&&row.state==='live'){
    sql.exec('UPDATE live_guests SET elapsed=elapsed+?,last_beat=? WHERE id=?',Math.min(now-row.last_beat,15000),now,row.id);
    write({...current,phoneExpires:now+45000});
    return reply({ok:true});
  }
  if(data.action==='stop'&&['connecting','live'].includes(row.state))return finish(row,row.state==='connecting');
  return fail('這場目前無法執行該操作。',409);
}

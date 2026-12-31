import {randomBytes} from 'node:crypto';
import {activeRewardsSession,addRewardsSession} from './coffee-rewards.mjs';
import {authorizeStore,readBody} from './merchant-payments/index.mjs';
import {stageMenuData} from './stage-menu-data.mjs';
import {stageItemKey} from './stage-menu.mjs';

const knownStore='jiaen-coffee';
export const cashStoreName='chaoxi-cash-test-v1';
const idPattern=/^(?:[a-f0-9]{24}|test-discount|test-dish)$/;
const codePattern=/^[a-f0-9]{16}$/;
const couponKinds=['amount','dish','dish_discount'];
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
const fail=(error,status)=>json({error},status);
const storeRecords=env=>Array.isArray(env.COFFEE_COUPON_STORES)?env.COFFEE_COUPON_STORES:[];
const findStore=(env,id)=>storeRecords(env).find(store=>store.id===id);
const expiry=value=>{
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return NaN;
  return Date.parse(value+'T23:59:59.999+08:00');
};
function describeDish(id,option){
  const entry=Object.hasOwn(stageMenuData,id)?stageMenuData[id]:null;
  if(!entry||!Object.hasOwn(entry[1],option)||entry[2])return null;
  return {id,option,label:entry[0],unitTwd:0,quantity:1};
}
const choices=()=>Object.entries(stageMenuData).filter(([,entry])=>!entry[2]).flatMap(([id,entry])=>
  Object.keys(entry[1]).map(option=>({id,option,label:entry[0]})));

export function offerInput(input){
  const title=typeof input.title==='string'?input.title.trim():'';
  const details=typeof input.details==='string'?input.details.trim():'';
  const expires=expiry(input.expiresOn);
  if(!title||title.length>70||details.length>350||!Number.isFinite(expires)||expires<=Date.now()||!couponKinds.includes(input.kind))return null;
  const amount=Number(input.amount);
  const dish=input.kind!=='amount'?describeDish(input.dishId,input.option):null;
  if(input.kind!=='amount'&&!dish||input.kind!=='dish'&&(!Number.isSafeInteger(amount)||amount<1||amount>10000)||
    input.kind==='dish_discount'&&amount>=stageMenuData[dish.id][1][dish.option])return null;
  return {title,details,expires,kind:input.kind,discount:input.kind==='dish'?0:amount,dish:dish||null};
}

export const liveRewardChoices=choices;

function demoOffers(env,store){
  const expires=expiry(env.COFFEE_COUPON_TEST_EXPIRES);
  if(store!==knownStore||!findStore(env,store)||!(expires>Date.now()))return [];
  const details='測試站內用、自取及外送演練，適用測試現金結帳流程。';
  return [
    {id:'test-discount',title:'測試券 · 折抵 NT$30',details,kind:'amount',discount:30,dish:null,expires},
    {id:'test-dish',title:'兌換奶油可頌一份',details,kind:'dish',discount:0,dish:describeDish('butter-croissant','一個'),expires},
  ].filter(offer=>offer.kind!=='dish'||offer.dish);
}

export async function publicStoreOffers(env,store){
  const ledger=env.CHAOXI_STAGE_ATTEMPTS?.getByName(cashStoreName);
  if(!ledger||!findStore(env,store))return [];
  await ledger.seedCoupons(store,demoOffers(env,store));
  return ledger.listCoupons(store,false);
}

export async function handleCoffeeCoupons(request,env,url){
  if(!['GET','POST'].includes(request.method))return fail('此操作不支援。',405);
  if(request.method==='POST'&&request.headers.get('Origin')!==url.origin)return fail('請在本站操作。',403);
  const ledger=env.CHAOXI_STAGE_ATTEMPTS?.getByName(cashStoreName);
  if(!ledger)return fail('優惠券服務暫時無法使用。',503);
  const session=await activeRewardsSession(request,env);
  const merchant=request.headers.has('X-Merchant-Store');
  if(session.staleAccount&&!merchant)return fail('會員已在另一台裝置登入，請重新登入後使用優惠券。',401);
  try{
    if(merchant){
      const store=await authorizeStore(request,env);
      if(typeof store!=='string')return fail('請先登入店家帳號。',store.status);
      if(!findStore(env,store))return fail('此店尚未開通優惠券。',403);
      await ledger.seedCoupons(store,demoOffers(env,store));
      if(request.method==='GET')return json({offers:await ledger.listCoupons(store,true),choices:choices()});
      const input=await readBody(request,{maxBytes:2048}).catch(()=>null);
      if(input?.action==='create'){
        const offer=offerInput(input);
        if(!offer)return fail('請確認優惠內容、期限與餐點規格。',422);
        const id=randomBytes(12).toString('hex');
        if(!await ledger.publishCoupon(store,{id,...offer}))return fail('同時最多可開放 8 張優惠券。',409);
        return json({id},201);
      }
      if(input?.action==='toggle'&&idPattern.test(input.id)&&typeof input.active==='boolean'){
        if(!await ledger.toggleCoupon(store,input.id,input.active))return fail('找不到可調整的券，或已達上限。',409);
        return json({saved:true});
      }
      if(input?.action==='rename'&&idPattern.test(input.id)){
        const title=typeof input.title==='string'?input.title.trim():'';
        if(!title||title.length>70)return fail('優惠券名稱須為 1～70 字。',422);
        if(!await ledger.renameCoupon(store,input.id,title))return fail('找不到可更名的優惠券。',404);
        return json({saved:true,title});
      }
      if(input?.action==='redeem'&&codePattern.test(input.code)){
        const result=await ledger.finishCoupon(store,input.code);
        return result?json(result):fail('這張券無法在本店使用，請確認券碼及有效期限。',409);
      }
      if(input?.action==='inspect'&&codePattern.test(input.code)){
        const result=await ledger.inspectCoupon(store,input.code);
        return result?json(result):fail('這張券無法在本店使用，請確認券碼及有效期限。',409);
      }
      return fail('優惠券操作資料不正確。',422);
    }
    if(request.method==='GET'){
      if(url.searchParams.get('view')==='wallet'){
        const claims=session.token?await ledger.couponWallet(session.member):[];
        return json({claims:claims.map(claim=>({...claim,storeName:findStore(env,claim.store)?.name||claim.store}))});
      }
      const store=url.searchParams.get('store');
      if(!findStore(env,store))return json({offers:[]});
      await ledger.seedCoupons(store,demoOffers(env,store));
      const offers=await ledger.listCoupons(store,false);
      if(!session.token||!offers.length)return json({offers});
      const claims=await ledger.couponWallet(session.member,store);
      const redemptions=new Map(claims.map(claim=>[claim.id,claim.used?'used':'claimed']));
      return json({offers:offers.map(offer=>({...offer,claimStatus:redemptions.get(offer.id)}))});
    }
    const input=await readBody(request,{maxBytes:2048}).catch(()=>null);
    if(input?.action!=='claim'||!idPattern.test(input.id)||!findStore(env,input.store))return fail('找不到可領取的優惠券。',404);
    const result=await ledger.claimCoupon(input.store,input.id,session.member);
    return result?addRewardsSession(json(result),session):fail('優惠券已結束或已停止開放。',409);
  }catch{return fail('優惠券服務暫時無法使用。',503);}
}

export class StageCoupons {
  constructor(storage){
    this.storage=storage;
    this.sql=storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS stage_coupon_offers (
      id TEXT PRIMARY KEY, store TEXT NOT NULL, title TEXT NOT NULL, details TEXT NOT NULL, kind TEXT NOT NULL,
      discount INTEGER NOT NULL, dish TEXT, expires INTEGER NOT NULL, active INTEGER NOT NULL DEFAULT 1
    ); CREATE TABLE IF NOT EXISTS stage_coupon_claims (
      code TEXT PRIMARY KEY, offer TEXT NOT NULL, member TEXT NOT NULL, used_by TEXT, UNIQUE(offer,member)
    ); CREATE INDEX IF NOT EXISTS stage_coupon_member ON stage_coupon_claims(member);
    CREATE TABLE IF NOT EXISTS stage_private_coupon (id TEXT PRIMARY KEY);`);
  }

  first(query,...values){return this.sql.exec(query,...values).toArray()[0];}
  describe(row){return {...row,active:row.active===1,dish:row.dish?JSON.parse(row.dish):null};}
  put(store,offer){
    this.sql.exec('INSERT OR IGNORE INTO stage_coupon_offers (id, store, title, details, kind, discount, dish, expires) VALUES (?,?,?,?,?,?,?,?)',
      offer.id,store,offer.title,offer.details,offer.kind,offer.discount,offer.dish?JSON.stringify(offer.dish):null,offer.expires);
  }
  seed(store,offers){
    for(const offer of offers){
      this.put(store,offer);
      if(['test-discount','test-dish'].includes(offer.id))this.sql.exec(
        'UPDATE stage_coupon_offers SET details = ? WHERE store = ? AND id = ? AND details = ?',
        offer.details,store,offer.id,'測試站內用演練，適用櫃台結帳流程。');
    }
  }
  list(store,staff){
    return this.sql.exec('SELECT * FROM stage_coupon_offers WHERE store = ? AND id NOT IN (SELECT id FROM stage_private_coupon) AND (? = 1 OR active = 1 AND expires >= ?) ORDER BY rowid DESC LIMIT ?',
      store,Number(staff),Date.now(),staff?100:8).toArray().map(row=>this.describe(row));
  }
  liveCount(store){
    return this.first('SELECT COUNT(*) AS n FROM stage_coupon_offers WHERE store = ? AND active = 1 AND expires >= ?',store,Date.now()).n;
  }
  publish(store,offer){
    return this.storage.transactionSync(()=>{
      if(this.liveCount(store)>=8)return false;
      this.put(store,offer);
      return true;
    });
  }
  toggle(store,id,active){
    return this.storage.transactionSync(()=>{
      const offer=this.first('SELECT active,expires FROM stage_coupon_offers WHERE store = ? AND id = ? AND id NOT IN (SELECT id FROM stage_private_coupon)',store,id);
      if(!offer||(active&&!offer.active&&(offer.expires<Date.now()||this.liveCount(store)>=8)))return false;
      this.sql.exec('UPDATE stage_coupon_offers SET active = ? WHERE store = ? AND id = ?',Number(active),store,id);
      return true;
    });
  }
  renameCoupon(store,id,title){
    return this.storage.transactionSync(()=>{
      if(!this.first('SELECT id FROM stage_coupon_offers WHERE store = ? AND id = ? AND id NOT IN (SELECT id FROM stage_private_coupon)',store,id))return false;
      this.sql.exec('UPDATE stage_coupon_offers SET title = ? WHERE store = ? AND id = ?',title,store,id);
      return true;
    });
  }
  issuePrivate(store,offer,member){
    return this.storage.transactionSync(()=>{
      const existing=this.first(`SELECT claim.code, claim.member, offer.store FROM stage_coupon_claims claim
        JOIN stage_coupon_offers offer ON offer.id = claim.offer JOIN stage_private_coupon private ON private.id = offer.id
        WHERE offer.id = ?`,offer.id);
      if(existing)return existing.member===member&&existing.store===store?{saved:true}:null;
      if(this.first('SELECT id FROM stage_coupon_offers WHERE id = ?',offer.id))return null;
      this.put(store,offer);
      this.sql.exec('UPDATE stage_coupon_offers SET active = 0 WHERE id = ?',offer.id);
      this.sql.exec('INSERT INTO stage_private_coupon (id) VALUES (?)',offer.id);
      this.sql.exec('INSERT INTO stage_coupon_claims (code,offer,member) VALUES (?,?,?)',randomBytes(8).toString('hex'),offer.id,member);
      return {saved:true};
    });
  }
  claim(store,id,member){
    return this.storage.transactionSync(()=>{
      const row=this.first('SELECT * FROM stage_coupon_offers WHERE id = ? AND store = ? AND expires >= ?',id,store,Date.now());
      if(!row)return null;
      const existing=this.first('SELECT code, used_by FROM stage_coupon_claims WHERE offer = ? AND member = ?',id,member);
      if(!existing&&!row.active)return null;
      if(existing)return {...this.describe(row),code:existing.code,used:!!existing.used_by};
      const code=randomBytes(8).toString('hex');
      this.sql.exec('INSERT INTO stage_coupon_claims (code, offer, member) VALUES (?,?,?)',code,id,member);
      return {...this.describe(row),code,used:false};
    });
  }
  wallet(member,store=null){
    return this.sql.exec(`SELECT offer.*,claim.code,claim.used_by IS NOT NULL AS used FROM stage_coupon_claims claim
      JOIN stage_coupon_offers offer ON offer.id = claim.offer WHERE claim.member = ? AND (? IS NULL OR offer.store = ?)
      ORDER BY claim.rowid DESC LIMIT 40`,member,store,store).toArray().map(row=>this.describe(row));
  }
  usable(store,code,member){
    return this.first(`SELECT offer.*, claim.used_by FROM stage_coupon_claims claim
      JOIN stage_coupon_offers offer ON offer.id = claim.offer
      WHERE claim.code = ? AND offer.store = ? AND offer.expires >= ? AND
        ((? IS NULL AND offer.id NOT IN (SELECT id FROM stage_private_coupon)) OR claim.member = ?)`,
      code,store,Date.now(),member,member);
  }
  markUsed(code,by){this.sql.exec('UPDATE stage_coupon_claims SET used_by = ? WHERE code = ?',by,code);}
  inspect(store,code){
    const row=this.usable(store,code,null);
    if(!row||row.used_by)return null;
    const coupon=this.describe(row);
    return {title:coupon.title,kind:coupon.kind,discount:coupon.discount,dish:coupon.dish,expires:coupon.expires};
  }
  redeem(store,code){
    return this.storage.transactionSync(()=>{
      const row=this.usable(store,code,null);
      if(!row||row.used_by)return null;
      this.markUsed(code,'counter');
      return {title:row.title,discount:row.discount,dish:this.describe(row).dish};
    });
  }
  apply(store,code,member,value){
    const row=this.usable(store,code,member);
    if(!row||row.used_by)return null;
    const coupon=this.describe(row);
    if(coupon.kind!=='dish'&&value.amount<=coupon.discount)return null;
    if(!value.items.length&&coupon.kind!=='dish')return null;
    if(coupon.kind==='dish_discount'&&!value.items.some(item=>item.id===coupon.dish?.id&&item.option===coupon.dish.option))return null;
    if(coupon.kind==='amount'&&value.coupon.noteItem){
      const index=value.items.findIndex(item=>stageItemKey(item)===value.coupon.noteItem);
      if(index<0)return null;
      const items=value.items.slice();
      items[index]={...items[index],note:'優惠券 '+coupon.title+' · 折抵 NT$'+coupon.discount+'（請店員處理）'};
      return {title:coupon.title,discount:0,amount:value.amount,items};
    }
    return {title:coupon.title,discount:coupon.discount,
      amount:value.amount-coupon.discount,
      items:coupon.kind==='dish'?[...value.items,{...coupon.dish,complimentary:true}]:value.items};
  }
}

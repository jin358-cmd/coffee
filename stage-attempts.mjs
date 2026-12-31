import {StageCoupons} from './coffee-coupons.mjs';
import {randomUUID,randomBytes,scryptSync,timingSafeEqual,createHash} from 'node:crypto';
import {DurableObject} from 'cloudflare:workers';
import {stagePaymentVisibleByDefault} from './stage-payment-methods.mjs';
import {WALLET_SIM_METHODS} from './stage-wallet-sim.mjs';
import {receiptQueryRange} from './merchant-payments/receipt-summary.mjs';
const walletMethodsSql=WALLET_SIM_METHODS.map(method=>"'"+method+"'").join(',');
// Test data only: bounded history per browser actor and per fixture namespace.
const ORDER_TTL_MS=30*24*60*60*1000;
const ORDER_ACTOR_CAP=250, ORDER_NAMESPACE_CAP=2000;
const VISIBILITY_ACTOR_CAP=128, VISIBILITY_TTL_MS=30*24*60*60*1000;
const dispatchPublicTask=task=>({status:task.status,latitude:task.latitude,longitude:task.longitude,
 updatedAt:task.updatedAt,locationAt:task.locationAt,times:task.times,photoAvailable:!!task.photo});
export class ChaoxiStageAttempts extends DurableObject {
 constructor(ctx, env){
  super(ctx,env);
  this.store=ctx.storage;
  this.stageEnv=env;
  this.sql=ctx.storage.sql;
  this.coupons=new StageCoupons(ctx.storage);
  this.sql.exec(`CREATE TABLE IF NOT EXISTS attempts (
    id TEXT PRIMARY KEY, trade TEXT NOT NULL UNIQUE, actor TEXT NOT NULL, idem TEXT NOT NULL,
    amount INTEGER NOT NULL CHECK(amount > 0), merchant TEXT NOT NULL, detail TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'awaiting_payment', UNIQUE(actor,idem)
  ); CREATE TABLE IF NOT EXISTS events (
    attempt TEXT NOT NULL, eventKey TEXT NOT NULL, disposition TEXT NOT NULL, providerTrade TEXT NOT NULL,
    PRIMARY KEY(attempt,eventKey)
  ); CREATE TABLE IF NOT EXISTS stage_provider_prefs (
    actor TEXT PRIMARY KEY, prefs TEXT NOT NULL, expires_at INTEGER NOT NULL
  ); CREATE TABLE IF NOT EXISTS stage_provider_audit (
    id TEXT PRIMARY KEY, actor TEXT NOT NULL, at INTEGER NOT NULL, provider TEXT NOT NULL,
    action TEXT NOT NULL, outcome TEXT NOT NULL, device TEXT NOT NULL, browser TEXT NOT NULL
  ); CREATE INDEX IF NOT EXISTS stage_provider_audit_actor_at ON stage_provider_audit(actor,at);
   CREATE TABLE IF NOT EXISTS stage_cash_test_orders (
    id TEXT PRIMARY KEY,actor TEXT NOT NULL,idem TEXT NOT NULL, request_digest TEXT NOT NULL,
    ticket TEXT NOT NULL UNIQUE, amount INTEGER NOT NULL CHECK(amount>=0), items TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'counter_pending' CHECK(status IN ('counter_pending','kitchen_queued')),
    created_at INTEGER NOT NULL, confirmed_at INTEGER, UNIQUE(actor,idem),
    CHECK((status='counter_pending')=(confirmed_at IS NULL))
   );
   CREATE TABLE IF NOT EXISTS stage_wallet_test_orders (
    order_id TEXT PRIMARY KEY, attempt_id TEXT NOT NULL UNIQUE, actor TEXT NOT NULL, idem TEXT NOT NULL,
    request_digest TEXT NOT NULL, method TEXT NOT NULL CHECK(method IN (${walletMethodsSql})),
    amount INTEGER NOT NULL CHECK(amount>0), items TEXT NOT NULL, created_at INTEGER NOT NULL, completed_at INTEGER,
    status TEXT NOT NULL DEFAULT 'simulation_pending' CHECK(status IN ('simulation_pending','simulation_success','simulation_cancel','simulation_failure')),
    device TEXT NOT NULL, browser TEXT NOT NULL, UNIQUE(actor,idem),
    CHECK((status='simulation_pending')=(completed_at IS NULL))
   ); CREATE TABLE IF NOT EXISTS stage_sim_visibility (
    actor TEXT PRIMARY KEY, prefs TEXT NOT NULL, expires_at INTEGER NOT NULL
   ); CREATE INDEX IF NOT EXISTS stage_sim_visibility_expire ON stage_sim_visibility(expires_at);
   CREATE INDEX IF NOT EXISTS stage_cash_actor_created ON stage_cash_test_orders(actor,created_at);
      CREATE INDEX IF NOT EXISTS stage_wallet_actor_created ON stage_wallet_test_orders(actor,created_at);`);
  for (const table of ['stage_cash_test_orders','stage_wallet_test_orders']) {
   if (!this.sql.exec('PRAGMA table_info('+table+')').toArray().some(column=>column.name==='dinein_table')) {
    this.sql.exec('ALTER TABLE '+table+' ADD COLUMN dinein_table TEXT');
   }
  }
  if (!this.sql.exec('PRAGMA table_info(stage_cash_test_orders)').toArray().some(column=>column.name==='kitchen_step')) {
   this.sql.exec('ALTER TABLE stage_cash_test_orders ADD COLUMN kitchen_step INTEGER NOT NULL DEFAULT 0 CHECK(kitchen_step BETWEEN 0 AND 4)');
  }
  const cashColumns=this.sql.exec('PRAGMA table_info(stage_cash_test_orders)').toArray();
  if(!cashColumns.some(column=>column.name==='order_note')){
   this.sql.exec('ALTER TABLE stage_cash_test_orders ADD COLUMN order_note TEXT');
  }
  if(!cashColumns.some(column=>column.name==='coupon_title')){
   this.sql.exec('ALTER TABLE stage_cash_test_orders ADD COLUMN coupon_title TEXT');
  }
  if(!cashColumns.some(column=>column.name==='coupon_discount')){
   this.sql.exec('ALTER TABLE stage_cash_test_orders ADD COLUMN coupon_discount INTEGER');
  }
  if(!cashColumns.some(column=>column.name==='delivery_details')){
   this.sql.exec('ALTER TABLE stage_cash_test_orders ADD COLUMN delivery_details TEXT');
  }
  const cashSchema=this.sql.exec("SELECT sql FROM sqlite_master WHERE type='table' AND name='stage_cash_test_orders'").one().sql;
  if(cashSchema.includes('CHECK(amount>0)')){
   this.store.transactionSync(()=>{
    this.sql.exec(cashSchema.replace(/stage_cash_test_orders/, 'stage_cash_test_orders_expanded').replace('CHECK(amount>0)','CHECK(amount>=0)'));
    this.sql.exec('INSERT INTO stage_cash_test_orders_expanded SELECT * FROM stage_cash_test_orders ORDER BY rowid');
    this.sql.exec('DROP TABLE stage_cash_test_orders');
    this.sql.exec('ALTER TABLE stage_cash_test_orders_expanded RENAME TO stage_cash_test_orders');
    this.sql.exec('CREATE INDEX stage_cash_actor_created ON stage_cash_test_orders(actor,created_at)');
   });
  }
  // Expand older method constraints while preserving test orders.
  const walletSchema=this.sql.exec("SELECT sql FROM sqlite_master WHERE type='table' AND name='stage_wallet_test_orders'").one().sql;
  if(WALLET_SIM_METHODS.some(method=>!walletSchema.includes("'"+method+"'"))){
   this.store.transactionSync(()=>{
    this.sql.exec(`CREATE TABLE stage_wallet_test_orders_expanded (
      order_id TEXT PRIMARY KEY, attempt_id TEXT NOT NULL UNIQUE, actor TEXT NOT NULL, idem TEXT NOT NULL,
      request_digest TEXT NOT NULL, method TEXT NOT NULL CHECK(method IN (${walletMethodsSql})),
      amount INTEGER NOT NULL CHECK(amount>0), items TEXT NOT NULL, created_at INTEGER NOT NULL, completed_at INTEGER,
      status TEXT NOT NULL DEFAULT 'simulation_pending' CHECK(status IN ('simulation_pending','simulation_success','simulation_cancel','simulation_failure')),
      device TEXT NOT NULL, browser TEXT NOT NULL, dinein_table TEXT, UNIQUE(actor,idem),
      CHECK((status='simulation_pending')=(completed_at IS NULL))
     );
     INSERT INTO stage_wallet_test_orders_expanded
     SELECT order_id,attempt_id,actor,idem,request_digest,method,amount,items,created_at,completed_at,status,device,browser,dinein_table
       FROM stage_wallet_test_orders ORDER BY rowid;
     DROP TABLE stage_wallet_test_orders;
     ALTER TABLE stage_wallet_test_orders_expanded RENAME TO stage_wallet_test_orders;
     CREATE INDEX stage_wallet_actor_created ON stage_wallet_test_orders(actor,created_at);`);
   });
  }
 }
 #walletRow(row){
  return {source:'wallet_sandbox_simulation',orderId:row.order_id,attemptId:row.attempt_id,method:row.method,
   items:JSON.parse(row.items),...(row.dinein_table?{fulfillment:{mode:'dinein',table:row.dinein_table}}:{}),amount:row.amount,status:row.status,createdAt:new Date(row.created_at).toISOString(),
   device:row.device,browser:row.browser,confirmationDevice:'unavailable',providerSubmitted:false,
   ...(row.completed_at===null?{}:{completedAt:new Date(row.completed_at).toISOString()})};
 }
 listStageWalletSim(actor){
  return this.sql.exec('SELECT * FROM stage_wallet_test_orders WHERE actor=? AND created_at>? ORDER BY created_at DESC,rowid DESC LIMIT ?',
   actor,Date.now()-ORDER_TTL_MS,ORDER_ACTOR_CAP).toArray().map(row=>this.#walletRow(row));
 }
 listMerchantWalletReceipts(period){
  const [after,before,limit]=receiptQueryRange(period,ORDER_TTL_MS);
  return this.sql.exec('SELECT * FROM stage_wallet_test_orders WHERE created_at>? AND created_at<? ORDER BY created_at DESC,rowid DESC LIMIT ?',
   after,before,limit).toArray().map(row=>this.#walletRow(row));
 }
 createStageWalletSim(actor,idem,value){
  return this.store.transactionSync(()=>{
   const now=Date.now();
   this.sql.exec('DELETE FROM stage_wallet_test_orders WHERE created_at<=?',now-ORDER_TTL_MS);
   const prior=this.sql.exec('SELECT * FROM stage_wallet_test_orders WHERE actor=? AND idem=?',actor,idem).toArray()[0];
   if(prior)return prior.request_digest!==value.requestDigest?{conflict:true}:{order:this.#walletRow(prior),replayed:true};
   if(this.sql.exec('SELECT COUNT(*) AS n FROM stage_wallet_test_orders').one().n>=ORDER_NAMESPACE_CAP||
      this.sql.exec('SELECT COUNT(*) AS n FROM stage_wallet_test_orders WHERE actor=?',actor).one().n>=ORDER_ACTOR_CAP)return {limited:true};
   const device=['desktop','mobile','tablet'].includes(value.device)?value.device:'unknown';
   const browser=['chrome','safari','edge','firefox'].includes(value.browser)?value.browser:'unknown';
   this.sql.exec('INSERT INTO stage_wallet_test_orders(order_id,attempt_id,actor,idem,request_digest,method,amount,items,created_at,device,browser,dinein_table) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',
    value.orderId,value.attemptId,actor,idem,value.requestDigest,value.method,value.amount,JSON.stringify(value.items),now,device,browser,value.fulfillment?.table??null);
   return {order:this.#walletRow(this.sql.exec('SELECT * FROM stage_wallet_test_orders WHERE attempt_id=?',value.attemptId).one()),replayed:false};
  });
 }
 completeStageWalletSim(actor,attemptId,outcome){
  if(!['success','cancel','failure'].includes(outcome))throw Error('invalid_outcome');
  const status='simulation_'+outcome;
  return this.store.transactionSync(()=>{
   const now=Date.now();
   const query='SELECT * FROM stage_wallet_test_orders WHERE actor=? AND attempt_id=? AND created_at>?';
   const row=this.sql.exec(query,actor,attemptId,now-ORDER_TTL_MS).toArray()[0];
   if(!row)return null;
   if(row.status===status)return {order:this.#walletRow(row),replayed:true};
   if(row.status!=='simulation_pending')return {conflict:true};
   this.sql.exec("UPDATE stage_wallet_test_orders SET status=?,completed_at=? WHERE actor=? AND attempt_id=? AND status='simulation_pending'",status,now,actor,attemptId);
   return {order:this.#walletRow(this.sql.exec(query,actor,attemptId,now-ORDER_TTL_MS).one()),replayed:false};
  });
 }
 seedCoupons(store,offers){return this.coupons.seed(store,offers);}
 listCoupons(store,staff){return this.coupons.list(store,staff);}
 publishCoupon(store,offer){return this.coupons.publish(store,offer);}
 toggleCoupon(store,id,active){return this.coupons.toggle(store,id,active);}
 renameCoupon(store,id,title){return this.coupons.renameCoupon(store,id,title);}
 claimCoupon(store,id,member){return this.coupons.claim(store,id,member);}
 issueLiveCoupon(store,offer,member){return this.coupons.issuePrivate(store,offer,member);}
 couponWallet(member,store){return this.coupons.wallet(member,store);}
 finishCoupon(store,code){return this.coupons.redeem(store,code);}
 inspectCoupon(store,code){return this.coupons.inspect(store,code);}
 #cashRow(row){
  return {orderId:row.id,ticket:row.ticket,method:'cash',amount:row.amount,status:row.status,items:JSON.parse(row.items),...(row.delivery_details?{fulfillment:JSON.parse(row.delivery_details)}:row.dinein_table?{fulfillment:{mode:'dinein',table:row.dinein_table}}:{}),
   ...(row.order_note?{note:row.order_note}:{}),
   ...(row.coupon_title?{coupon:{title:row.coupon_title,discount:row.coupon_discount}}:{}),
   createdAt:new Date(row.created_at).toISOString(),
   ...(row.confirmed_at===null?{}:{confirmedAt:new Date(row.confirmed_at).toISOString(),kitchenStep:row.kitchen_step})};
 }
 listStageCash(actor){
  return this.sql.exec('SELECT * FROM stage_cash_test_orders WHERE actor=? AND created_at>? ORDER BY created_at DESC,rowid DESC LIMIT ?',
   actor,Date.now()-ORDER_TTL_MS,ORDER_ACTOR_CAP).toArray().map(row=>this.#cashRow(row));
 }
 async createDeliveryDemoLink(actor,orderId,tokenHash){
  const row=this.sql.exec('SELECT * FROM stage_cash_test_orders WHERE (? IS NULL OR actor=?) AND id=? AND delivery_details IS NOT NULL AND created_at>?',actor,actor,orderId,Date.now()-ORDER_TTL_MS).toArray()[0];
  if(!row||row.status!=='kitchen_queued')return null;
  const current=await this.store.get('delivery-demo-order:'+orderId);
  if(current?.tokenHash)await this.store.delete('delivery-demo-token:'+current.tokenHash);
  const task={orderId,actor:row.actor,tokenHash,status:'assigned',latitude:null,longitude:null,updatedAt:Date.now(),expiresAt:Date.now()+24*60*60*1000,photo:null};
  await this.store.put('delivery-demo-order:'+orderId,task);
  await this.store.put('delivery-demo-token:'+tokenHash,orderId);
  return {order:this.#cashRow(row),task};
 }
 async deliveryDemoTask(tokenHash){
  const id=await this.store.get('delivery-demo-token:'+tokenHash);
  if(!id)return null;
  const task=await this.store.get('delivery-demo-order:'+id);
  if(!task||task.tokenHash!==tokenHash||task.expiresAt<Date.now())return null;
  const row=this.sql.exec('SELECT * FROM stage_cash_test_orders WHERE id=? AND actor=? AND delivery_details IS NOT NULL',task.orderId,task.actor).toArray()[0];
  return row?{order:this.#cashRow(row),task}:null;
 }
 async deliveryDemoByOrder(actor,orderId){
  const row=this.sql.exec('SELECT id FROM stage_cash_test_orders WHERE id=? AND (? IS NULL OR actor=?) AND delivery_details IS NOT NULL',orderId,actor,actor).toArray()[0];
  if(!row)return null;
  const task=await this.store.get('delivery-demo-order:'+orderId);
  return task?.expiresAt>Date.now()?task:null;
 }
 async updateDeliveryDemo(tokenHash,update){
  return this.store.transaction(async tx=>{
   const id=await tx.get('delivery-demo-token:'+tokenHash);
   if(!id)return null;
   const task=await tx.get('delivery-demo-order:'+id);
   if(!task||task.tokenHash!==tokenHash||task.expiresAt<Date.now())return null;
   if(update.status){
    const states=['assigned','picked_up','delivering','delivered'];
    const from=states.indexOf(task.status),to=states.indexOf(update.status);
    if(to!==from&&to!==from+1)return {conflict:true};
    task.status=update.status;
   }
   if(update.location){task.latitude=update.location.latitude;task.longitude=update.location.longitude;}
   if(update.photo)task.photo=update.photo;
   task.updatedAt=Date.now();
   await tx.put('delivery-demo-order:'+task.orderId,task);
   return task;
  });
 }
 async registerCourier(phone,name,password,autoApprove=false){
  const previous=await this.store.get('courier-account:'+phone);
  if(previous?.expiresAt>Date.now())return {exists:true};
  const listed=await this.store.get('courier-account-index')||[];
  const accounts=await Promise.all(listed.map(value=>this.store.get('courier-account:'+value)));
  const phones=listed.filter((value,index)=>accounts[index]?.expiresAt>Date.now());
  if(phones.length>=100)return {limited:true};
  const salt=randomBytes(16).toString('hex'),passwordHash=scryptSync(password,salt,64).toString('hex');
  const account={phone,name,salt,passwordHash,status:autoApprove?'approved':'pending',createdAt:Date.now(),expiresAt:Date.now()+30*24*60*60*1000};
  await this.store.put('courier-account:'+phone,account);
  if(!phones.includes(phone)){phones.push(phone);await this.store.put('courier-account-index',phones.slice(-200));}
  return {phone,name,status:account.status};
 }
 async courierLogin(phone,password){
  const key='courier-login-limit:'+phone,limit=await this.store.get(key)||{count:0,until:0};
  if(limit.until>Date.now()&&limit.count>=6)return {limited:true};
  const account=await this.store.get('courier-account:'+phone);
  const actual=scryptSync(password,account?.salt||'invalid-courier-salt',64);
  const expected=Buffer.from(account?.passwordHash||'00'.repeat(64),'hex');
  const valid=timingSafeEqual(actual,expected)&&account?.expiresAt>Date.now();
  if(!valid){await this.store.put(key,{count:limit.until>Date.now()?limit.count+1:1,until:Date.now()+10*60*1000});return null;}
  await this.store.delete(key);
  const secret=randomBytes(32).toString('hex');
  await this.store.put('courier-session:'+createHash('sha256').update(secret).digest('hex'),{phone,expiresAt:Date.now()+30*24*60*60*1000});
  return {secret,account:{phone,name:account.name,status:account.status}};
 }
 async courierSession(secret){
  const saved=await this.store.get('courier-session:'+createHash('sha256').update(secret).digest('hex'));
  if(!saved||saved.expiresAt<Date.now())return null;
  const account=await this.store.get('courier-account:'+saved.phone);
  return account?.expiresAt>Date.now()?{phone:account.phone,name:account.name,status:account.status}:null;
 }
 async courierLogout(secret){await this.store.delete('courier-session:'+createHash('sha256').update(secret).digest('hex'));}
 async readDashboardLayout(){
  const snapshot=await this.store.get('merchant-dashboard-layout:v1')||null;
  if(!snapshot||snapshot.orderVersion===3)return snapshot;
  const preferred=['cash','testSales','revenue','pendingPayment','wallet','delivery','deliveryAmount','pickup','kitchen','refunds','testSold','lowStock','inventoryItems','waste'];
  const hasCustomPending=snapshot.layout.some(row=>row.source==='pendingPayment');
  const layout=snapshot.layout.filter(row=>(row.id!=='pendingPayment'||!hasCustomPending)&&row.id!=='sold'&&row.source!=='sold');
  for(const id of preferred)if(!layout.some(row=>row.id===id||row.source===id)){
   const size=['cash','testSales','wallet','kitchen','lowStock'].includes(id)?'M':'S';
   layout.push({id,size,deviceSizes:{phone:size,tablet:size,desktop:size},hidden:false});
  }
  layout.sort((a,b)=>{
   const left=preferred.indexOf(a.source||a.id),right=preferred.indexOf(b.source||b.id);
   return (left<0?preferred.length:left)-(right<0?preferred.length:right);
  });
  const migrated={layout,updatedAt:Math.max(Date.now(),(snapshot.updatedAt||0)+1),orderVersion:3};
  await this.store.put('merchant-dashboard-layout:v1',migrated);
  return migrated;
 }
 async writeDashboardLayout(layout){
  const previous=await this.readDashboardLayout();
  const snapshot={layout,updatedAt:Math.max(Date.now(),(previous?.updatedAt||0)+1),orderVersion:3};
  await this.store.put('merchant-dashboard-layout:v1',snapshot);
  return snapshot;
 }
 async readReportLocalOrders(){
  const devices=await this.store.get('merchant-report-local-devices:v1')||[];
  const batches=await Promise.all(devices.map(device=>this.store.get('merchant-report-local:'+device)));
  return batches.flatMap(batch=>Array.isArray(batch)?batch:[]);
 }
 async writeReportLocalOrders(device,orders){
  const key='merchant-report-local:'+device;
  const previous=await this.store.get(key)||[];
  const byId=new Map(previous.map(order=>[order.id,order]));
  for(const order of orders)byId.set(order.id,order);
  const merged=[...byId.values()].sort((a,b)=>b.time-a.time).slice(0,5000);
  const devices=await this.store.get('merchant-report-local-devices:v1')||[];
  if(!devices.includes(device))await this.store.put('merchant-report-local-devices:v1',[...devices,device].slice(-32));
  await this.store.put(key,merged);
  return merged.length;
 }
 async readDashboardSettings(){
  const saved=await this.store.get('merchant-dashboard-settings:v1');
  return {refreshSeconds:[0,5,10,20,30,60].includes(saved?.refreshSeconds)?saved.refreshSeconds:20,
   defaultPeriod:['today','days3','week','month'].includes(saved?.defaultPeriod)?saved.defaultPeriod:'days3',
   tabletColumns:Number.isInteger(saved?.tabletColumns)&&saved.tabletColumns>=1&&saved.tabletColumns<=6?saved.tabletColumns:3,
   tabletRows:Number.isInteger(saved?.tabletRows)&&saved.tabletRows>=0&&saved.tabletRows<=10?saved.tabletRows:0,
   updatedAt:Number.isSafeInteger(saved?.updatedAt)?saved.updatedAt:0};
 }
 async writeDashboardSettings(patch){
  const previous=await this.readDashboardSettings();
  const snapshot={refreshSeconds:patch.refreshSeconds??previous.refreshSeconds,defaultPeriod:patch.defaultPeriod??previous.defaultPeriod,
   tabletColumns:patch.tabletColumns??previous.tabletColumns,tabletRows:patch.tabletRows??previous.tabletRows,
   updatedAt:Math.max(Date.now(),previous.updatedAt+1)};
  await this.store.put('merchant-dashboard-settings:v1',snapshot);
  return snapshot;
 }
 async listCourierAccounts(){
  const phones=await this.store.get('courier-account-index')||[];
  const rows=await Promise.all(phones.map(phone=>this.store.get('courier-account:'+phone)));
  return rows.filter(row=>row?.expiresAt>Date.now()).map(({phone,name,status,createdAt})=>({phone,name,status,createdAt}));
 }
 async approveCourier(phone){
  const account=await this.store.get('courier-account:'+phone);
  if(!account)return null;
  account.status='approved';account.approvedAt=Date.now();
  await this.store.put('courier-account:'+phone,account);
  return {phone,name:account.name,status:account.status};
 }
 async assignCourier(orderId,phone){
  const account=await this.store.get('courier-account:'+phone);
  if(account?.status!=='approved'||account.expiresAt<Date.now())return null;
  const row=this.sql.exec("SELECT * FROM stage_cash_test_orders WHERE id=? AND status='kitchen_queued' AND delivery_details IS NOT NULL AND created_at>?",orderId,Date.now()-ORDER_TTL_MS).toArray()[0];
  if(!row)return null;
  const existing=await this.store.get('delivery-demo-order:'+orderId);
  if(existing?.status==='delivered'||existing?.expiresAt>Date.now())return {conflict:true};
  const task={orderId,actor:row.actor,courierPhone:phone,times:{offered:Date.now()},status:'offered',latitude:null,longitude:null,updatedAt:Date.now(),expiresAt:Date.now()+24*60*60*1000,photo:null};
  await this.store.put('delivery-demo-order:'+orderId,task);
  const key='courier-orders:'+phone,ids=await this.store.get(key)||[];
  if(!ids.includes(orderId)){ids.push(orderId);await this.store.put(key,ids.slice(-50));}
  return {order:this.#cashRow(row),task};
 }
 async dispatchShop(point){
  if(point)await this.store.put('dispatch-shop',point);
  return await this.store.get('dispatch-shop')||null;
 }
 async dispatchPin(actor,id,point){
  const row=this.sql.exec('SELECT id FROM stage_cash_test_orders WHERE actor=? AND id=? AND delivery_details IS NOT NULL AND created_at>?',actor,id,Date.now()-ORDER_TTL_MS).toArray()[0];
  if(!row)return false;
  return this.store.transaction(async tx=>{
   const task=await tx.get('delivery-demo-order:'+id);
   if(task?.status==='delivered')return false;
   await tx.put('destination:'+id,point);return true;
  });
 }
 async dispatchMeta(order){
  return {shop:await this.dispatchShop(),destination:await this.store.get('destination:'+order.orderId),kitchen:await this.store.get('dispatch-times:'+order.orderId)};
 }
 async dispatchRows(actor){
  const orders=actor===null?this.listMerchantCashReceipts():this.listStageCash(actor);
  const rows=[];
  for(const order of orders.filter(item=>item.fulfillment?.mode==='delivery')){
   let task=await this.store.get('delivery-demo-order:'+order.orderId);
   if(task?.expiresAt<Date.now())task=task.status==='delivered'?{status:'delivered',times:task.times}:null;
   rows.push({order,...await this.dispatchMeta(order),task:task?{...dispatchPublicTask(task),courierPhone:actor===null||['accepted','picked_up','delivering'].includes(task.status)?task.courierPhone:null}:null});
  }
  return rows;
 }
 async stampKitchen(id,step){
  await this.store.transaction(async tx=>{
   const key='dispatch-times:'+id,times=await tx.get(key)||{};
   times[step]??=Date.now();await tx.put(key,times);
  });
 }
 async courierAssignedTasks(phone){
  const account=await this.store.get('courier-account:'+phone);
  if(account?.status!=='approved'||account.expiresAt<Date.now())return [];
  const ids=await this.store.get('courier-orders:'+phone)||[];
  const rows=[];
  for(const id of ids){
   const task=await this.store.get('delivery-demo-order:'+id);
   if(!task||task.courierPhone!==phone||task.expiresAt<Date.now())continue;
   const row=this.sql.exec('SELECT * FROM stage_cash_test_orders WHERE id=? AND delivery_details IS NOT NULL',id).toArray()[0];
   if(row){const order=this.#cashRow(row);rows.push({order,task,...await this.dispatchMeta(order)});}
  }
  return rows;
 }
 async updateAssignedCourier(phone,orderId,update){
  return this.store.transaction(async tx=>{
   const task=await tx.get('delivery-demo-order:'+orderId);
   if(!task||task.courierPhone!==phone||task.expiresAt<Date.now())return null;
   if(update.status){
    const states=['offered','accepted','arrived','picked_up','delivering','delivered'];
    const from=states.indexOf(task.status),to=states.indexOf(update.status);
    if(to!==from&&to!==from+1)return {conflict:true};
    task.times??={};task.times[update.status]??=Date.now();
    task.status=update.status;
   }
   if(update.location&&!['accepted','arrived','picked_up','delivering'].includes(task.status))return {conflict:true};
   if(update.location){task.locationAt=Date.now();task.latitude=update.location.latitude;task.longitude=update.location.longitude;}
   if(update.photo)task.photo=update.photo;
   task.updatedAt=Date.now();await tx.put('delivery-demo-order:'+orderId,task);return task;
  });
 }
 listMerchantCashReceipts(period){
  const [after,before,limit]=receiptQueryRange(period,ORDER_TTL_MS);
  return this.sql.exec('SELECT * FROM stage_cash_test_orders WHERE created_at>? AND created_at<? ORDER BY created_at DESC,rowid DESC LIMIT ?',
   after,before,limit).toArray().map(row=>this.#cashRow(row));
 }
 createStageCash(actor,idem,value){
  return this.store.transactionSync(()=>{
   const now=Date.now();
   this.sql.exec('DELETE FROM stage_cash_test_orders WHERE created_at<=?',now-ORDER_TTL_MS);
   const prior=this.sql.exec('SELECT * FROM stage_cash_test_orders WHERE actor=? AND idem=?',actor,idem).toArray()[0];
   if(prior)return prior.request_digest!==value.requestDigest?{conflict:true}:{order:this.#cashRow(prior),replayed:true};
   if(this.sql.exec('SELECT COUNT(*) n FROM stage_cash_test_orders').one().n>=ORDER_NAMESPACE_CAP||
      this.sql.exec('SELECT COUNT(*) n FROM stage_cash_test_orders WHERE actor=?',actor).one().n>=ORDER_ACTOR_CAP)return {limited:true};
   const coupon=value.coupon;
   const priced=coupon?this.coupons.apply(coupon.store,coupon.code,coupon.member,value):value;
   if(coupon&&!priced)return {couponUnavailable:true};
   if(coupon&&priced.amount!==coupon.expectedAmount)return {couponAmountMismatch:true};
   if(!priced.items.length)return {couponUnavailable:true};
   this.sql.exec('INSERT INTO stage_cash_test_orders(id,actor,idem,request_digest,ticket,amount,items,created_at,dinein_table,coupon_title,coupon_discount,order_note,delivery_details) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',
    value.orderId,actor,idem,value.requestDigest,'TEST-'+value.orderId.slice(0,12).toUpperCase(),priced.amount,JSON.stringify(priced.items),now,value.fulfillment?.table??null,
    coupon?priced.title:null,coupon?priced.discount:null,value.note??null,value.fulfillment?.mode==='delivery'?JSON.stringify(value.fulfillment):null);
   if(priced.amount===0)this.sql.exec("UPDATE stage_cash_test_orders SET status='kitchen_queued',confirmed_at=? WHERE id=?",now,value.orderId);
   if(coupon)this.coupons.markUsed(coupon.code,value.orderId);
   return {order:this.#cashRow(this.sql.exec('SELECT * FROM stage_cash_test_orders WHERE id=?',value.orderId).one()),replayed:false};
  });
 }
 confirmStageCash(actor,orderId){
  return this.store.transactionSync(()=>{
   const now=Date.now();
   const query='SELECT * FROM stage_cash_test_orders WHERE (? IS NULL OR actor=?) AND id=? AND created_at>?';
   const params=[actor,actor,orderId,now-ORDER_TTL_MS];
   const row=this.sql.exec(query,...params).toArray()[0];
   if(!row)return null;
   if(row.status==='kitchen_queued')return {order:this.#cashRow(row),replayed:true};
   this.sql.exec("UPDATE stage_cash_test_orders SET status='kitchen_queued',confirmed_at=? WHERE id=? AND status='counter_pending'",now,orderId);
   return {order:this.#cashRow(this.sql.exec(query,...params).one()),replayed:false};
  });
 }
 advanceStageCash(actor,orderId,expectedStep){
  if(!Number.isInteger(expectedStep)||expectedStep<0||expectedStep>3)throw Error('invalid_kitchen_step');
  return this.store.transactionSync(()=>{
   const query="SELECT * FROM stage_cash_test_orders WHERE (? IS NULL OR actor=?) AND id=? AND created_at>?";
   const params=[actor,actor,orderId,Date.now()-ORDER_TTL_MS];
   const row=this.sql.exec(query,...params).toArray()[0];
   if(!row)return null;
   if(row.status!=='kitchen_queued')return {notQueued:true};
   if(row.kitchen_step===expectedStep+1)return {order:this.#cashRow(row),replayed:true};
   if(row.kitchen_step!==expectedStep)return {conflict:true};
   this.sql.exec('UPDATE stage_cash_test_orders SET kitchen_step=? WHERE id=?',expectedStep+1,orderId);
   return {order:this.#cashRow(this.sql.exec(query,...params).one())};
  });
 }
 readStageSimulationVisibility(actor){
  if(!/^[0-9a-f]{64}$/.test(actor))throw Error('invalid_settings');
  const row=this.sql.exec('SELECT prefs FROM stage_sim_visibility WHERE actor=? AND expires_at>?',actor,Date.now()).toArray()[0];
  return row?JSON.parse(row.prefs):{};
 }
 writeStageSimulationVisibility(actor,id,visible){
  if(!/^[0-9a-f]{64}$/.test(actor)||!(id==='cash'||WALLET_SIM_METHODS.includes(id))||typeof visible!=='boolean')throw Error('invalid_settings');
  return this.store.transactionSync(()=>{
   const now=Date.now();
   this.sql.exec('DELETE FROM stage_sim_visibility WHERE expires_at<=?',now);
   const row=this.sql.exec('SELECT prefs FROM stage_sim_visibility WHERE actor=?',actor).toArray()[0];
   const prefs=row?JSON.parse(row.prefs):{};
   const defaultVisible=stagePaymentVisibleByDefault(this.stageEnv,id);
   if(visible===defaultVisible)delete prefs[id];else prefs[id]=visible;
   if(!Object.keys(prefs).length){
    if(row)this.sql.exec('DELETE FROM stage_sim_visibility WHERE actor=?',actor);
    return prefs;
   }
   if(!row&&this.sql.exec('SELECT COUNT(*) AS n FROM stage_sim_visibility').one().n>=VISIBILITY_ACTOR_CAP)return null;
   this.sql.exec(`INSERT INTO stage_sim_visibility (actor,prefs,expires_at) VALUES(?,?,?)
    ON CONFLICT(actor) DO UPDATE SET prefs=excluded.prefs,expires_at=excluded.expires_at`,actor,JSON.stringify(prefs),now+VISIBILITY_TTL_MS);
   return prefs;
  });
 }
 readProviderPrefs(actor) {
  const row=this.sql.exec("SELECT prefs FROM stage_provider_prefs WHERE actor=? AND expires_at>?",actor,Date.now()).toArray()[0];
  return row?JSON.parse(row.prefs):{};
 }
 readProviderAudit(actor){
  const expiry=Date.now();
  return this.sql.exec(`SELECT id,at,provider,action,outcome,device,browser FROM stage_provider_audit
    WHERE actor=? AND EXISTS(SELECT 1 FROM stage_provider_prefs p WHERE p.actor=? AND p.expires_at>?)
    ORDER BY at DESC,rowid DESC LIMIT 20`,actor,actor,expiry).toArray().map(row=>({
     ...row,at:new Date(row.at).toISOString(),confirmationDevice:'unavailable',source:'session'
    }));
 }
 #ensureProviderActor(actor,now){
  this.sql.exec("DELETE FROM stage_provider_audit WHERE actor IN (SELECT actor FROM stage_provider_prefs WHERE expires_at<=?)",now);
  this.sql.exec("DELETE FROM stage_provider_prefs WHERE expires_at<=?",now);
  const row=this.sql.exec('SELECT prefs FROM stage_provider_prefs WHERE actor=?',actor).toArray()[0];
  if(row)return JSON.parse(row.prefs);
  if(this.sql.exec('SELECT COUNT(*) AS n FROM stage_provider_prefs').one().n>=128)return null;
  this.sql.exec("INSERT INTO stage_provider_prefs (actor,prefs,expires_at) VALUES(?,?,?)",actor,'{}',now+3600000);
  return {};
 }
 #recordProviderEvent(actor,provider,action,outcome,meta,now){
  const device=['desktop','mobile','tablet','iphone','ipad','android_phone','android_tablet'].includes(meta?.device)?meta.device:'unknown';
  const browser=['chrome','safari','edge','firefox'].includes(meta?.browser)?meta.browser:'unknown';
  this.sql.exec('INSERT INTO stage_provider_audit VALUES(?,?,?,?,?,?,?,?)',randomUUID(),actor,now,provider,action,outcome,device,browser);
  this.sql.exec(`DELETE FROM stage_provider_audit WHERE actor=? AND id NOT IN
    (SELECT id FROM stage_provider_audit WHERE actor=? ORDER BY at DESC,rowid DESC LIMIT 20)`,actor,actor);
 }
 #verifyProviderId(actor,id){
  const keys=['apple_pay','wechat_pay','line_pay','taiwan_pay','jkopay'];
  if(!/^[0-9a-f]{64}$/.test(actor)||!keys.includes(id))throw Error('invalid_settings');
 }
 appendProviderAudit(actor,id,action,outcome,meta){
  this.#verifyProviderId(actor,id);
  if(action!=='check'||outcome!=='merchant_setup_required')throw Error('invalid_audit_event');
  return this.store.transactionSync(()=>{
   const now=Date.now();
   if(!this.#ensureProviderActor(actor,now))return false;
   this.#recordProviderEvent(actor,id,action,outcome,meta,now);
   return true;
  });
 }
 writeProviderPrefs(actor,id,requestedEnabled,meta) {
  this.#verifyProviderId(actor,id);
  if(typeof requestedEnabled!=='boolean')throw Error('invalid_settings');
  return this.store.transactionSync(()=>{
   const now=Date.now(),prefs=this.#ensureProviderActor(actor,now);
   if(!prefs)return null;
   prefs[id]=requestedEnabled;
   this.sql.exec('UPDATE stage_provider_prefs SET prefs=? WHERE actor=?',JSON.stringify(prefs),actor);
   this.#recordProviderEvent(actor,id,'switch',requestedEnabled?'requested_on':'requested_off',meta,now);
   return prefs;
  });
 }
 create(actor,key,value){
  return this.store.transactionSync(()=>{
   const prior=this.sql.exec('SELECT detail,status FROM attempts WHERE actor=? AND idem=?',actor,key).toArray()[0];
   if(prior){
    const row=JSON.parse(prior.detail);
    return row.requestDigest===value.requestDigest?{...row,status:prior.status}:null;
   }
   if(value.mode==='public_stage_fixture'){
    // Namespace-wide abuse bound independent of browser cookies; drop expired fixture evidence.
    const cutoff=value.createdAt-3600000;
    this.sql.exec("DELETE FROM events WHERE attempt IN (SELECT id FROM attempts WHERE json_extract(detail,'$.createdAt') < ?)",cutoff);
    this.sql.exec("DELETE FROM attempts WHERE json_extract(detail,'$.createdAt') < ?",cutoff);
    if(this.sql.exec('SELECT COUNT(*) AS n FROM attempts').one().n>=25) return {limited:true};
   }
   this.sql.exec('INSERT INTO attempts(id,trade,actor,idem,amount,merchant,detail) VALUES(?,?,?,?,?,?,?)',
    value.id,value.trade,actor,key,value.amount,value.merchant,JSON.stringify(value));
   return {...value,status:'awaiting_payment'};
  });
 }
 readAttempt(actor,id){
  return this.sql.exec("SELECT id,amount,status FROM attempts WHERE actor=? AND id=? AND (json_extract(detail,'$.mode')!='public_stage_fixture' OR json_extract(detail,'$.createdAt')>=?)",actor,id,Date.now()-3600000).toArray()[0]??null;
 }
 verifyActorAttempt(actor,id,method){
  const row=this.sql.exec("SELECT detail FROM attempts WHERE actor=? AND id=? AND json_extract(detail,'$.method')=? AND json_extract(detail,'$.createdAt')>=?",actor,id,method,Date.now()-3600000).toArray()[0];
  if(!row)return null;
  const key='diagnostic:'+id;
  const previous=this.lastDiagnostic?.get(key);
  if(previous&&Date.now()-previous<20000)return {limited:true};
  if(!this.lastDiagnostic)this.lastDiagnostic=new Map();
  if(this.lastDiagnostic.size>=64)this.lastDiagnostic.clear();
  this.lastDiagnostic.set(key,Date.now());
  return JSON.parse(row.detail);
 }
 notify(event){
  return this.store.transactionSync(()=>{
   const row=this.sql.exec('SELECT id,amount,merchant,status,detail FROM attempts WHERE trade=?',event.trade).toArray()[0];
   if(!row||row.amount!==event.amount||row.merchant!==event.merchant||JSON.parse(row.detail).mode!==event.mode) return 'invalid';
   if(this.sql.exec('SELECT 1 FROM events WHERE attempt=? AND eventKey=?',row.id,event.eventKey).toArray().length)return 'duplicate';
   // Record only allowlisted fields; never retain the raw form or customer-related values.
   if(event.mode==='public_stage_fixture' && (event.now-JSON.parse(row.detail).createdAt>3600000||
    this.sql.exec('SELECT COUNT(*) AS n FROM events WHERE attempt=?',row.id).one().n>=5))return 'invalid';
   const disposition=event.mode==='public_stage_fixture'?'public_fixture_callback_received':event.simulated?'stage_simulation_received':event.success?'stage_review_required':'stage_result_received';
   this.sql.exec('INSERT INTO events VALUES(?,?,?,?)',row.id,event.eventKey,disposition,event.providerTrade);
   const rank={awaiting_payment:0,stage_result_received:1,stage_simulation_received:2,stage_review_required:3,public_fixture_callback_received:1};
   if(rank[disposition]>rank[row.status])this.sql.exec('UPDATE attempts SET status=? WHERE id=?',disposition,row.id);
   return disposition;
  });
 }
}



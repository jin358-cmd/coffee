import test from 'node:test';
import assert from 'node:assert/strict';
import {stageDeliveryDemo} from './stage-delivery-demo.mjs';
const origin='https://jiaen-coffee-sandbox.jin358.workers.dev';
const id='a'.repeat(32),cookie='b'.repeat(48);
const memory=new Map();
const order={orderId:id,ticket:'TEST-AAA',amount:150,status:'kitchen_queued',fulfillment:{mode:'delivery',address:'測試地址'}};
const store={
 async createDeliveryDemoLink(actor,orderId,tokenHash){assert.equal(orderId,id);memory.set(tokenHash,{status:'assigned',latitude:null,longitude:null,updatedAt:1});return {order,task:memory.get(tokenHash)};},
 async deliveryDemoTask(tokenHash){return memory.has(tokenHash)?{order,task:memory.get(tokenHash)}:null;},
 async updateDeliveryDemo(tokenHash,update){const task=memory.get(tokenHash);if(!task)return null;Object.assign(task,update,{updatedAt:2});return task;},
 async deliveryDemoByOrder(){return null}
};
const env={COFFEE_STAGE_ORIGIN:origin,CHAOXI_STAGE_ENABLED:'true',CHAOXI_STAGE_APPROVED_ORIGIN:origin,CHAOXI_STAGE_ATTEMPTS:{getByName:()=>store}};
const call=(action,{method='GET',body,headers={}}={})=>stageDeliveryDemo(new Request(origin+'/api/payments/cash/delivery-demo?action='+action,{method,headers,...(body?{body:JSON.stringify(body)}:{})}),env);
test('customer dispatch status reads only the signed in browser orders',async()=>{
 const dispatchStore={...store,async dispatchRows(actor){assert.match(actor,/^[a-f0-9]{64}$/);return [{order,task:null,shop:null,destination:null,kitchen:null}];}};
 const dispatchEnv={...env,CHAOXI_STAGE_ATTEMPTS:{getByName:()=>dispatchStore}};
 const request=(headers={})=>stageDeliveryDemo(new Request(origin+'/api/payments/cash/delivery-demo?action=dispatch-list',{headers}),dispatchEnv);
 assert.equal((await request()).status,401);
 const response=await request({Cookie:'__Host-chaoxi-cash='+cookie});
 assert.equal(response.status,200);
 assert.equal((await response.json()).rows[0].order.orderId,id);
 assert.equal((await call('link',{method:'POST',headers:{Origin:origin,Cookie:'__Host-chaoxi-cash='+cookie},body:{orderId:id}})).status,403);
});
test('courier update rejects an invalid location',async()=>{
 const result=await call('update',{method:'POST',headers:{Origin:origin,Authorization:'Bearer '+ 'c'.repeat(64)},body:{location:{latitude:1000,longitude:0}}});
 assert.equal(result.status,422);
});
test('fixed courier portal separates registration, login and assignment access',async()=>{
 const accounts=new Map(),sessions=new Map();
 const portalStore={...store,
  async registerCourier(phone,name,password,autoApprove){assert.equal(autoApprove,true);accounts.set(phone,{name,password});return {phone,name,status:'approved'};},
  async courierLogin(phone,password){const saved=accounts.get(phone);if(saved?.password!==password)return null;const secret='d'.repeat(64);sessions.set(secret,phone);return {secret,account:{phone,name:saved.name,status:'approved'}};},
  async courierSession(secret){const phone=sessions.get(secret);return phone?{phone,name:accounts.get(phone).name,status:'approved'}:null;},
  async courierAssignedTasks(phone){return phone==='0912345678'?[{order,task:{status:'offered',latitude:null,longitude:null,updatedAt:1,photo:null}}]:[];}
 };
 const portalEnv={...env,CHAOXI_STAGE_MODE:'public_stage_fixture',CHAOXI_STAGE_ATTEMPTS:{getByName:()=>portalStore}};
 const send=(action,{method='GET',body,headers={}}={})=>stageDeliveryDemo(new Request(origin+'/api/payments/cash/delivery-demo?action='+action,{method,headers,...(body?{body:JSON.stringify(body)}:{})}),portalEnv);
 assert.equal((await send('register',{method:'POST',headers:{Origin:origin},body:{phone:'0912345678',name:'測試外送員',password:'strong-password-123'}})).status,201);
 const logged=await send('login',{method:'POST',headers:{Origin:origin},body:{phone:'0912345678',password:'strong-password-123'}});
 assert.equal(logged.status,200);assert.match(logged.headers.get('set-cookie'),/__Host-jiaen-courier=d{64}/);
 const cookie='__Host-jiaen-courier='+'d'.repeat(64);
 assert.equal((await send('tasks',{headers:{Cookie:cookie}})).status,200);
 assert.equal((await send('couriers')).status,401);
});

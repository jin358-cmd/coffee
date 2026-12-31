import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, createHmac, randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { handlePaymentOnboarding, MerchantPaymentStore } from './index.mjs';
import { stageLinePay } from '../stage-line-pay.mjs';
import { stageElectronicHistory } from '../stage-electronic-history.mjs';
const origin = 'https://jiaen-coffee.test';

const path = '/api/payments/line-pay-stage';
const channelSecret = 'fixture-only-merchant-secret';
const adminToken = 'fixture-only-stage-admin-token';
const digest = value => createHash('sha256').update(value).digest('hex');

test('merchant control gates sandbox checkout and durable receipts are bound to the buyer', async t => {
  const settings = new Map();
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const storage = {
    get: key => structuredClone(settings.get(key)),
    put: (key, value) => settings.set(key, structuredClone(value)),
    sql: {
      exec(query, ...params) {
        if (!/^SELECT /i.test(query)) {
          if (params.length) db.prepare(query).run(...params);
          else db.exec(query);
          return;
        }
        const statement = db.prepare(query);
        return { toArray: () => statement.all(...params), one: () => statement.get(...params) };
      }
    }
  };
  const env = {
    CHAOXI_STAGE_ENABLED: 'true',
    COFFEE_STAGE_ORIGIN: origin, CHAOXI_STAGE_APPROVED_ORIGIN: origin,
    CHAOXI_HOSTED_CHECKOUT_DISABLED: 'true',
    MERCHANT_PAYMENT_ORIGIN: origin,
    MERCHANT_PAYMENT_VAULT_KEY: 'a'.repeat(64),
    MERCHANT_PAYMENT_ADMINS: JSON.stringify({ 'jiaen-coffee': digest(adminToken) }),
    MERCHANT_PAYMENT_STORE: {
      idFromName: name => name,
      get: () => new MerchantPaymentStore({ storage }, env)
    }
  };

  const upstream = new Map();
  let nextId = 2018082512345678910n;
  let confirms = 0, refunds = 0;
  t.mock.method(globalThis, 'fetch', async (target, opts) => {
    const url = new URL(target);
    assert.equal(url.origin, 'https://sandbox-api-pay.line.me');
    const payload = opts.body ?? url.search.slice(1);
    const nonce = opts.headers['X-LINE-Authorization-Nonce'];
    assert.equal(opts.headers['X-LINE-Authorization'],
      createHmac('sha256', channelSecret).update(channelSecret + url.pathname + payload + nonce).digest('base64'));
    if (url.pathname.endsWith('/request')) {
      const input = JSON.parse(payload), transactionId = String(nextId++);
      if (input.amount !== 10) {
        assert.deepEqual(input.packages[0].products.map(({ price, quantity }) => [price, quantity]), [[150, 1]]);
        if(input.redirectUrls.confirmUrlType==='NONE')assert.deepEqual(input.redirectUrls,{confirmUrlType:'NONE'});
        else{
          assert.equal(new URL(input.redirectUrls.confirmUrl).searchParams.get('lineOrder'), input.orderId);
          assert.equal(new URL(input.redirectUrls.cancelUrl).searchParams.get('linePay'), 'cancel');
        }
      }
      upstream.set(transactionId, { input, status: '0110' });
      return new Response('{"returnCode":"0000","info":{"transactionId":' + transactionId +
        ',"paymentUrl":{"web":"https://sandbox-web-pay.line.me/example","app":"line://pay/payment/demo-token"}}}');
    }
    const transactionId = url.pathname.match(/\d{19}/)?.[0];
    const entry = upstream.get(transactionId);
    if (url.pathname.endsWith('/check')) return Response.json({ returnCode: entry.status });
    if (url.pathname.endsWith('/confirm')) {
      confirms++;
      assert.deepEqual(JSON.parse(payload), { amount: entry.input.amount, currency: 'TWD' });
      entry.status = '0123';
      return Response.json({ returnCode: '0000', info: {
        orderId: entry.input.orderId, transactionId, payInfo: [{ amount: entry.input.amount }]
      } });
    }
    if (url.pathname.endsWith('/refund')) {
      refunds++;
      assert.deepEqual(JSON.parse(payload), { refundAmount: entry.input.amount });
      return Response.json({ returnCode: '0000', info: { refundAmount: entry.input.amount,
        refundTransactionId: '2018082512345678999' } });
    }
    assert.fail('Unexpected provider route');
  });

  const admin = (action, data, token = adminToken) => handlePaymentOnboarding(new Request(origin + '/api/payments/onboarding', {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json', 'X-Merchant-Store': 'jiaen-coffee', Authorization: 'Bearer ' + token },
    body: JSON.stringify({ provider: 'line_pay', action, ...data })
  }), env);
  const make = (options = {}) => stageLinePay(new Request((options.url || origin) + path, {
    method: options.body ? 'POST' : 'GET',
    headers: { ...(options.body ? { Origin: options.origin || origin, 'Content-Type': 'application/json' } : {}),
      ...(options.cookie ? { Cookie: options.cookie } : {}) },
    body: options.body ? JSON.stringify(options.body) : undefined
  }), env);
  const getSession = async () => {
    const response = await make();
    assert.deepEqual(await response.json(), { available: true });
    return response.headers.get('Set-Cookie').split(';')[0];
  };
  assert.deepEqual(await (await make()).json(), { available: false });
  assert.equal((await make({ url: 'https://chaoxi.pmos.space' })).status, 503);
  assert.equal((await admin('enableStage')).status, 409);
  assert.equal((await admin('configure', { channelId: '1234567890', channelSecret })).status, 200);
  assert.equal((await admin('internal')).status, 200);
  assert.equal((await admin('startSandbox')).status, 200);
  assert.equal((await admin('checkSandbox')).status, 200);
  assert.equal((await admin('enableStage', {}, 'wrong-access-fixture-token')).status, 401);
  const opened = await admin('enableStage');
  const line = (await opened.json()).providers.find(provider => provider.id === 'line_pay');
  assert.equal(line.stageEnabled, true);
  assert.equal(line.enabled, false);

  const cookie = await getSession(), anotherCookie = await getSession();
  assert.notEqual(cookie, anotherCookie);
  const cart = { action: 'start', flow:'in_place', items: [{ id: 'flat-white', option: '熱', quantity: 1 }],
    expectedAmount: 150, idempotencyKey: randomUUID() };
  const send = (body, access = cookie, from = origin) => make({ body, cookie: access, origin: from });
  assert.equal((await send(cart, cookie, 'https://outside.example')).status, 403);
  assert.equal((await send({ ...cart, expectedAmount: 1 })).status, 422);
  assert.equal(upstream.size, 1);
  const first = await send(cart);
  assert.equal(first.status, 201);
  const { order } = await first.json();
  assert.equal(order.transactionId, '2018082512345678911');
  assert.deepEqual(upstream.get(order.transactionId).input.redirectUrls,{confirmUrlType:'NONE'});
  assert.equal(order.paymentAppUrl,'line://pay/payment/demo-token');
  assert.equal(order.credentials, undefined);
  assert.deepEqual(await (await send(cart)).json(), { order });
  assert.equal(upstream.size, 2);

  const another = await (await send({ ...cart, flow:undefined, idempotencyKey: randomUUID() })).json();
  assert.equal(another.order.paymentAppUrl,undefined);
  const verify = { action: 'status', id: order.id, transactionId: order.transactionId, confirm: true };
  assert.equal((await send(verify, anotherCookie)).status, 404);
  assert.equal((await send({ ...verify, transactionId: another.order.transactionId })).status, 409);
  const hold = await send({ ...verify, confirm: false });
  assert.equal((await hold.json()).order.status, 'pending');
  assert.equal(confirms, 1);

  assert.equal((await admin('disableStage')).status, 200);
  assert.deepEqual(await (await make()).json(), { available: false });
  assert.equal((await send({ ...cart, idempotencyKey: randomUUID() })).status, 409);

  // Let the cancellation-only probe's cooldown expire without sleeping.
  const stored = db.prepare('SELECT record FROM line_pay_stage_orders WHERE id=?').get(order.id);
  const past = { ...JSON.parse(stored.record), checkedAt: Date.now() - 2000 };
  db.prepare('UPDATE line_pay_stage_orders SET record=? WHERE id=?').run(JSON.stringify(past), order.id);

  const finished = await send(verify);
  const paid = (await finished.json()).order;
  assert.equal(paid.status, 'verified');
  assert.equal(paid.paymentUrl, undefined);
  assert.equal(paid.paymentAppUrl, undefined);
  assert.deepEqual(await (await send(verify)).json(), { order: paid });
  assert.equal(confirms, 2);
  assert.equal(JSON.parse(db.prepare('SELECT record FROM line_pay_stage_orders WHERE id=?').get(order.id).record).credentials, undefined);

  upstream.get(another.order.transactionId).status = '0121';
  const canceled = await send({ action: 'status', id: another.order.id, confirm: false });
  assert.equal((await canceled.json()).order.status, 'canceled');
  assert.equal(confirms, 2);
  const history=access=>stageElectronicHistory(new Request(origin+'/api/payments/electronic-history',{headers:{Cookie:access}}),env);
  const savedOrders=(await (await history(cookie)).json()).orders;
  assert.deepEqual(savedOrders.map(o=>o.status).sort(),['canceled','verified']);
  assert.ok(savedOrders.every(o=>o.source==='line_pay_sandbox'&&o.method==='line_pay'));
  assert.deepEqual((await (await history(anotherCookie)).json()).orders,[]);
  const refund = (token=adminToken)=>handlePaymentOnboarding(new Request(origin+'/api/payments/onboarding?view=line-refund',{
    method:'POST',headers:{Origin:origin,'Content-Type':'application/json','X-Merchant-Store':'jiaen-coffee',Authorization:'Bearer '+token},
    body:JSON.stringify({orderId:order.id,confirm:true})}),env);
  assert.equal((await refund('wrong-access-fixture-token')).status,401);
  const refunded=await refund();
  assert.equal(refunded.status,200);
  assert.equal((await refunded.json()).order.refundAmount,150);
  assert.equal(refunds,1);
  assert.equal((await refund()).status,200);
  assert.equal(refunds,1,'repeated merchant action must not call LINE Pay again');
  assert.equal((await (await history(cookie)).json()).orders.find(row=>row.orderId===order.id).status,'refunded');
});

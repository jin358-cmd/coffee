import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { handlePaymentOnboarding, MerchantPaymentStore } from '../merchant-payments/index.mjs';
import { firstBankHash } from '../merchant-payments/firstbank.mjs';
import { stageFirstBank } from '../stage-firstbank.mjs';
import { stageElectronicHistory } from '../stage-electronic-history.mjs';
import { stageMenuData } from '../stage-menu-data.mjs';

const origin = 'https://jiaen-coffee.test';
const base = origin + '/api/payments/firstbank-stage';
const bank = 'https://tpay.firstbank.com.tw/PayServerOnline/';
const key = 'CaseSensitiveTestKeyOnly';
const platform = 'TESTPLATFORM';
const access = 'firstbank-admin-test-token-1234';
const sha256 = value => createHash('sha256').update(value).digest('hex');

test('First Bank order inquiry signature matches the published manual example', () => {
  const fields = { PlatFormId: 'FCB001234567801', Amount: '1', PayType: 'WECHAT',
    ReCheckId: '0c200212155505204', OrderId: '20200212155449001' };
  assert.equal(firstBankHash(fields, '6ddf5972a4b24384c4d62fbf53ed8503'),
    'F624B813A7E30997807C6C17ECA2ECE4C931E81388EBBFC3F7774EEC06980B8B');
});

test('First Bank checkout keeps browser return separate from verified payment and shares the merchant receipt', async t => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const storage = {
    get: async () => undefined,
    sql: { exec(statement, ...params) {
      const sql = db.prepare(statement);
      if (!statement.startsWith('SELECT')) return sql.run(...params);
      const rows = sql.all(...params);
      return { toArray: () => rows, one: () => rows[0] };
    } }
  };
  const env = {
    CHAOXI_STAGE_ENABLED: 'true', COFFEE_STAGE_ORIGIN: origin, CHAOXI_STAGE_APPROVED_ORIGIN: origin, MERCHANT_PAYMENT_ORIGIN: origin,
    FIRST_BANK_STAGE_ENABLED: 'true', FIRST_BANK_STAGE_PAY_TYPE: 'TWPAY',
    FIRST_BANK_STAGE_PLATFORM_ID: platform, FIRST_BANK_STAGE_HASH_KEY: key,
    MERCHANT_PAYMENT_ADMINS: JSON.stringify({ 'jiaen-coffee': sha256(access) }),
    MERCHANT_PAYMENT_STORE: { idFromName: name => name, get: () => store },
    CHAOXI_STAGE_ATTEMPTS: { getByName: () => ({
      listMerchantWalletReceipts: async () => [], listMerchantCashReceipts: async () => []
    }) }
  };
  const store = new MerchantPaymentStore({ storage }, env);
  const call = request => stageFirstBank(request, env);
  const session = await call(new Request(base));
  assert.equal((await session.json()).available, true);
  const cookie = session.headers.get('Set-Cookie').split(';')[0];
  const other = (await call(new Request(base))).headers.get('Set-Cookie').split(';')[0];
  env.FIRST_BANK_STAGE_PAY_TYPE = 'ALL';
  assert.equal((await (await call(new Request(base))).json()).available, false);
  env.FIRST_BANK_STAGE_PAY_TYPE = 'TWPAY';
  const post = (input, options = {}) => call(new Request(base, {
    method: 'POST', headers: { Origin: options.origin || origin, Cookie: options.cookie || cookie,
      'CF-Connecting-IP': options.ip || '192.0.2.10', 'Content-Type': 'application/json' },
    body: JSON.stringify(input)
  }));
  const [id, [, options]] = Object.entries(stageMenuData)[0];
  const [option, unit] = Object.entries(options)[0];
  const amount = unit * 2;
  const start = { action: 'start', expectedAmount: amount, items: [{ id, option, quantity: 2 }],
    idempotencyKey: 'firstbank-test-idempotency', fulfillment: { mode: 'dinein', table: 'A03' } };
  assert.equal((await post(start, { origin: 'https://outside.example' })).status, 403);
  assert.equal((await post(start, { ip: '2001:db8::1' })).status, 422);
  assert.equal((await post({ ...start, expectedAmount: amount + 1 })).status, 422);
  const result = await (await post(start)).json();
  const { order, checkout } = result;
  assert.match(order.orderId, /^FB[A-F0-9]{18}$/);
  assert.equal(order.amount, amount);
  assert.equal(order.fulfillment.table, 'A03');
  assert.equal(checkout.action, bank + 'OrderProcessOnline');
  assert.equal(checkout.fields.PayType, 'TWPAY');
  assert.equal(checkout.fields.HashKey, firstBankHash(checkout.fields, key));
  assert.equal(checkout.fields.ClientIP, '192.0.2.10');
  assert.equal(checkout.fields.Amount, String(amount));
  assert.doesNotMatch(JSON.stringify(result), new RegExp(key));
  assert.equal((await (await post(start)).json()).order.orderId, order.orderId);
  assert.equal((await call(new Request(checkout.fields.ResURL, { method: 'POST' }))).status, 303);
  const status = { action: 'status', id: order.orderId };
  assert.equal((await post(status, { cookie: other })).status, 404);
  assert.equal((await (await post(status)).json()).order.status, 'pending');

  const notification = { OrderId: order.orderId, PlatFormId: platform, PayType: 'TWPAY',
    Amount: String(amount), ReCheckId: 'TX-123456789', ReturnType: 'AsynReturn', ToolStatus: '0000',
    TransStatus: '2', ToolDesc: '測試 回傳' };
  const signed = fields => ({ ...fields, HashKey: firstBankHash(fields, key) });
  const notify = fields => call(new Request(base + '/notify', {
    method: 'POST', body: new URLSearchParams(fields)
  }));
  assert.equal((await notify({ ...notification, HashKey: '0'.repeat(64) })).status, 422);
  assert.equal((await notify(signed({ ...notification, Amount: String(amount + 1) }))).status, 422);
  assert.equal((await notify(signed({ ...notification, PayType: 'CREDIT' }))).status, 422);
  assert.equal(await (await notify(signed({ ...notification, TransStatus: '0' }))).text(), 'OK');
  t.mock.method(globalThis, 'fetch', async (url, request) => {
    assert.equal(url, bank + 'ReportProcessOnline');
    const fields = Object.fromEntries(request.body);
    assert.equal(fields.OrderId, order.orderId);
    assert.equal(fields.ReCheckId, notification.ReCheckId);
    assert.equal(fields.HashKey, firstBankHash(fields, key));
    const { OrderId, ...body } = notification;
    return Response.json(signed({ ...body, ReturnType: 'ReportReturn' }));
  });
  assert.equal((await (await post(status)).json()).order.status, 'verified');
  env.FIRST_BANK_STAGE_ENABLED = 'false';
  assert.equal(await (await notify(signed(notification))).text(), 'OK');
  assert.equal(await (await notify(signed({ ...notification, TransStatus: '0' }))).text(), 'OK');
  assert.equal((await (await post(status)).json()).order.status, 'verified');

  const admin = await handlePaymentOnboarding(new Request(origin + '/api/payments/onboarding?view=receipts', {
    headers: { 'X-Merchant-Store': 'jiaen-coffee', Authorization: 'Bearer ' + access }
  }), env);
  assert.equal(admin.status, 200);
  const { receipts: [receipt] } = await admin.json();
  assert.equal(receipt.source, 'first_bank_sandbox');
  assert.equal(receipt.orderId, order.orderId);
  assert.equal(receipt.transactionId, notification.ReCheckId);
  assert.equal(receipt.amount, amount);
  assert.equal(receipt.status, 'verified');
  assert.equal(receipt.apiResults.query.TransStatus, '2');
  assert.doesNotMatch(JSON.stringify(receipt), /HashKey|ClientIP|PlatFormId/);
  const history=session=>stageElectronicHistory(new Request(origin+'/api/payments/electronic-history',{headers:{Cookie:session}}),env);
  const rows=(await (await history(cookie)).json()).orders;
  assert.equal(rows[0].orderId,receipt.orderId);
  assert.equal(rows[0].status,receipt.status);
  assert.equal(rows[0].apiResults,undefined);
  assert.deepEqual((await (await history(other)).json()).orders,[]);
});

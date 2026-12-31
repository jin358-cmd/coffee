import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCipheriv, createDecipheriv, createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { handlePaymentOnboarding, MerchantPaymentStore } from '../merchant-payments/index.mjs';
import { stageSinopac } from '../stage-sinopac.mjs';
import { stageElectronicHistory } from '../stage-electronic-history.mjs';
import { stageMenuData } from '../stage-menu-data.mjs';

const origin = 'https://jiaen-coffee.test';
const path = '/api/payments/sinopac-stage';
const merchant = 'TEST_SHOP';
const access = 'test-admin-long-private-token-1234';
const sandboxMethods = {
  sinopac_google: ['M', 'G'], sinopac_samsung: ['M', 'S'], sinopac_card: ['C', 'ONE'], sinopac_cup: ['C', 'CUP'],
  sinopac_jko: ['W', 'Jko'], sinopac_px: ['W', 'Px'], sinopac_ipass: ['W', 'IPass'], sinopac_plus: ['W', 'Plus']
};
const keys = ['0000000000000001', '0000000000000000', '0000000000000002', '0000000000000000'];
const derivedKey = '00000000000000010000000000000002';
const hash = s => createHash('sha256').update(s).digest('hex').toUpperCase();
const protocolSignature = (body, nonce) => hash(Object.entries(body)
  .filter(([, v]) => (typeof v === 'number' || typeof v === 'string') && String(v).trim())
  .sort(([a], [b]) => a.toLowerCase().localeCompare(b.toLowerCase()))
  .map(([k, v]) => k + '=' + String(v).trim()).join('&') + nonce + derivedKey);

test('bank Sandbox modules sign requests and share authenticated receipts with the merchant', async t => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const storage = {
    get: async () => undefined,
    sql: { exec(statement, ...params) {
      const sql = db.prepare(statement);
      if (statement.startsWith('SELECT')) {
        const rows = sql.all(...params);
        return { toArray: () => rows, one: () => rows[0] };
      }
      sql.run(...params);
    } }
  };
  const orders = new Map();
  const fakeXKey = 'a-test-bank-x-key';
  const config = {
    CHAOXI_STAGE_ENABLED: 'true', COFFEE_STAGE_ORIGIN: origin, CHAOXI_STAGE_APPROVED_ORIGIN: origin, MERCHANT_PAYMENT_ORIGIN: origin,
    SINOPAC_STAGE_APPLE_PAY_ENABLED: 'true', SINOPAC_STAGE_TWQR_ENABLED: 'true',
    SINOPAC_STAGE_ONLINE_METHODS: Object.keys(sandboxMethods).join(','),
    SINOPAC_STAGE_SHOP_NO: merchant, SINOPAC_STAGE_X_KEY_ID: fakeXKey, SINOPAC_STAGE_HASH_KEYS: JSON.stringify(keys),
    MERCHANT_PAYMENT_ADMINS: JSON.stringify({ 'jiaen-coffee': hash(access).toLowerCase(), other: hash(access).toLowerCase() }),
    MERCHANT_PAYMENT_STORE: { idFromName: name => name, get: () => store },
    CHAOXI_STAGE_ATTEMPTS: { getByName: () => ({
      listMerchantWalletReceipts: async () => [], listMerchantCashReceipts: async () => []
    }) }
  };
  const store = new MerchantPaymentStore({ storage }, config);
  let now = Date.UTC(2026, 11, 1, 12);
  t.mock.method(Date, 'now', () => now);
  const providerServices = [];
  let notificationOrderNo;
  let expectedMethod;
  let calls = 0, forged = false, mismatched = false, nonceHttp = 0, transientNonce = false, rejection;
  let mobileLink = 'http://sandbox.sinopac.com/QPay.WebPaySite/Bridge/PayMobile';
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(new URL(url).origin, 'https://apisbx.sinopac.com');
    assert.equal(options.headers['X-KEYID'], fakeXKey);
    assert.equal(options.redirect, 'manual');
    const sent = JSON.parse(options.body);
    if (url.endsWith('Nonce')) {
      if(transientNonce){transientNonce=false;return new Response(null,{status:503});}
      if (nonceHttp) return new Response(null, { status: nonceHttp });
      return Response.json({ Nonce: 'request-nonce-value-' + ++calls });
    }
    providerServices.push(sent.APIService);
    const decoder = createDecipheriv('aes-256-cbc', derivedKey, hash(sent.Nonce).slice(-16));
    const body = JSON.parse(Buffer.concat([decoder.update(Buffer.from(sent.Message, 'hex')), decoder.final()]).toString());
    assert.equal(sent.Sign, protocolSignature(body, sent.Nonce));
    assert.equal(sent.ShopNo, merchant);
    const existing = orders.get(body.OrderNo);
    let result;
    if (sent.APIService === 'OrderCreate') {
      assert.equal(existing, undefined);
      const details = { OrderNo: body.OrderNo, Amount: body.Amount, PayType: body.PayType, TSNo: 'demo' + calls };
      orders.set(body.OrderNo, details);
      assert.equal(body.CurrencyID, 'TWD');
      assert.match(body.ReturnURL, /\/sinopac-stage\/return\?order=SP-/);
      assert.match(body.BackendURL, /\/sinopac-stage\/notify\?order=SP-/);
      if (body.PayType === 'M') {
        assert.equal(body.MobileParam.ChoosePay, sandboxMethods[expectedMethod]?.[1] ?? 'A');
        result = { ...details, MobileParam: { MobilePayURL: mobileLink } };
      } else if (body.PayType === 'C') {
        assert.deepEqual(body.CardParam, { AutoBilling: 'Y', PayTypeSub: sandboxMethods[expectedMethod][1] });
        result = { ...details, CardParam: { CardPayURL: 'https://sandbox.sinopac.com/QPay.WebPaySite/Bridge/PayCard' } };
      } else if (body.PayType === 'W') {
        assert.equal(body.WalletParam.PayTypeSub, sandboxMethods[expectedMethod][1]);
        Object.assign(details, { PayTypeSub: body.WalletParam.PayTypeSub, PayMode: 'Online' });
        result = { ...details, WalletParam: { WalletPayURL: 'https://sandbox.sinopac.com/QPay.WebPaySite/Bridge/PayWallet' } };
      } else {
        assert.equal(body.PayType, 'A');
        assert.equal(body.QRCodeStatus, 'Y');
        assert.match(body.ATMParam.ExpireDate, /^\d{8}$/);
        result = { ...details, QRCodeURL: 'https://sandbox.sinopac.com/QPay.WebPaySite/qr' };
      }
    } else if (sent.APIService === 'OrderPayQuery') {
      assert.equal(body.PayToken, 'sandbox-notification-token');
      result = { PayToken: body.PayToken, TSResultContent: {
        ...orders.get(notificationOrderNo), ShopNo: merchant, APType: 'PayOut', Status: 'S'
      } };
    } else {
      if (existing.PayType === 'W') {
        assert.equal(sent.APIService, 'WalletPayOrderQuery');
        assert.equal(body.PayTypeSub, existing.PayTypeSub);
        assert.equal(body.PayMode, 'Online');
      } else assert.equal(sent.APIService, 'OrderQuery');
      result = { OrderList: [{ ...existing, Amount: existing.Amount + (mismatched ? 1 : 0),
        PayStatus: existing.PayType === 'W' ? 'S' : '1' + existing.PayType + '400' }] };
    }
    Object.assign(result, { Status: rejection ? 'F' : 'S', ShopNo: merchant, Description: rejection || 'S0000' });
    const nonce = 'response-nonce-value-' + calls;
    const cipher = createCipheriv('aes-256-cbc', derivedKey, hash(nonce).slice(-16));
    const Message = Buffer.concat([cipher.update(JSON.stringify(result)), cipher.final()]).toString('hex');
    return Response.json({ Version: '1.0.0', APIService: sent.APIService, ShopNo: merchant, Nonce: nonce, Message,
      Sign: forged ? '0'.repeat(64) : protocolSignature(result, nonce) });
  });
  const get = () => stageSinopac(new Request(origin + path), config);
  const startSession = await get();
  const cookie = startSession.headers.get('Set-Cookie').split(';')[0];
  const other = (await get()).headers.get('Set-Cookie').split(';')[0];
  assert.deepEqual(await startSession.json(), { apple_pay: true, twqr: true,
    ...Object.fromEntries(Object.keys(sandboxMethods).map(method => [method, true])) });
  const post = (data, session = cookie) => stageSinopac(new Request(origin + path, {
    method: 'POST', headers: { Origin: origin, Cookie: session, 'Content-Type': 'application/json' },
    body: JSON.stringify(data)
  }), config);
  const admin = (token, shop = 'jiaen-coffee', suffix = '?view=receipts') => handlePaymentOnboarding(
    new Request(origin + '/api/payments/onboarding' + suffix, { headers: {
      'X-Merchant-Store': shop, ...(token ? { Authorization: 'Bearer ' + token } : {})
    } }), config);
  assert.equal((await admin(null)).status, 401);
  assert.equal((await admin(null, 'jiaen-coffee', '?view=receipt-summary')).status, 401);
  assert.equal((await admin(access, 'other')).status, 403);
  assert.deepEqual((await (await admin(access, 'jiaen-coffee', '')).json()).providers.map(p => p.id),
    ['cash', 'apple_pay', 'line_pay', 'twqr']);
  const [id, [, options]] = Object.entries(stageMenuData)[0];
  const [option, amount] = Object.entries(options)[0];
  const history = session => stageElectronicHistory(new Request(origin + '/api/payments/electronic-history',
    { headers: { Cookie: session } }), config);
  const receipts = [];
  for (const method of ['apple_pay', 'twqr']) {
    const data = { action: 'start', method, items: [{ id, option, quantity: 2 }], expectedAmount: amount * 2,
      idempotencyKey: 'idempotency-test-' + method.replace('_', '-'), fulfillment: { mode: 'dinein', table: 'A03' } };
    assert.equal((await post({ ...data, expectedAmount: 1 })).status, 422);
    const { order } = await (await post(data)).json();
    assert.equal(order.status, 'pending');
    const pendingCustomer = (await (await history(cookie)).json()).orders.find(row => row.orderId === order.orderId);
    const pendingMerchant = (await (await admin(access)).json()).receipts.find(row => row.orderId === order.orderId);
    assert.equal(pendingCustomer.status, 'pending');
    assert.equal(pendingMerchant.status, 'pending');
    if (method === 'apple_pay') assert.equal(order.paymentUrl, 'https://sandbox.sinopac.com/QPay.WebPaySite/Bridge/PayMobile');
    else assert.ok(order.qrUrl);
    const counts = calls;
    assert.equal((await (await post(data)).json()).order.orderId, order.orderId);
    assert.equal(calls, counts);
    assert.equal((await post({ action: 'status', id: order.orderId }, other)).status, 404);
    const callback = await stageSinopac(new Request(origin + path + '/return?order=' + order.orderId, { method: 'POST' }), config);
    assert.equal(callback.status, 303);
    assert.match(callback.headers.get('Location'), /sinopacOrder=SP-/);
    if (method === 'twqr') {
      const notify = () => stageSinopac(new Request(origin + path + '/notify?order=' + order.orderId, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ShopNo: merchant, PayToken: 'sandbox-notification-token' })
      }), config);
      notificationOrderNo = receipts[0].orderId;
      let before = providerServices.length;
      const mismatchedNotification = await notify();
      assert.equal(mismatchedNotification.status, 502);
      assert.deepEqual(providerServices.slice(before), ['OrderPayQuery']);
      assert.equal((await (await post({ action: 'status', id: order.orderId })).json()).order.status, 'pending');
      now += 3001;
      notificationOrderNo = order.orderId;
      before = providerServices.length;
      const notified = await notify();
      assert.deepEqual(providerServices.slice(before), ['OrderPayQuery', 'OrderQuery']);
      assert.deepEqual(await notified.json(), { Status: 'S' });
      before = providerServices.length;
      assert.deepEqual(await (await notify()).json(), { Status: 'S' });
      assert.deepEqual(providerServices.slice(before), []);
    }
    const status = await post({ action: 'status', id: order.orderId });
    const verified = (await status.json()).order;
    assert.equal(verified.status, 'verified');
    assert.equal(verified.paymentUrl, undefined);
    assert.equal(verified.qrUrl, undefined);
    receipts.push(verified);
  }
  const mine=(await (await history(cookie)).json()).orders;
  assert.deepEqual(mine.map(o=>o.orderId).sort(),receipts.map(o=>o.orderId).sort());
  assert.ok(mine.every(o=>o.status==='verified'&&o.source==='sinopac_sandbox'));
  assert.doesNotMatch(JSON.stringify(mine),/apiResults|credentials|paymentUrl|qrUrl/);
  assert.deepEqual((await (await history(other)).json()).orders,[]);
  const savedTime = now;
  const reportView = async suffix => (await admin(access, 'jiaen-coffee', suffix)).json();
  assert.deepEqual(await reportView('?view=receipt-summary'), {
    date: '2026-12-01', resetsAt: Date.UTC(2026, 11, 1, 16), orders: 2, confirmed: 2, pending: 0, incomplete: 0,
    confirmedAmount: amount * 4
  });
  now = Date.UTC(2026, 11, 1, 16);
  assert.equal((await reportView('?view=receipt-summary')).orders, 0);
  assert.deepEqual((await reportView('?view=receipts&range=today')).receipts, []);
  assert.deepEqual((await reportView('?view=receipts&range=1.5')).receipts, []);
  assert.equal((await reportView('?view=receipts&range=4.5')).receipts.length, 2);
  now = savedTime;
  forged = true;
  const invalid = await post({ action: 'start', method: 'apple_pay', items: [{ id, option, quantity: 1 }],
    expectedAmount: amount, idempotencyKey: 'forged-signature-proof' });
  assert.equal(invalid.status, 502);
  assert.equal((await invalid.json()).reason, 'sinopac_signature_invalid');
  forged = false;

  const apple = { action: 'start', method: 'apple_pay', items: [{ id, option, quantity: 1 }], expectedAmount: amount };
  const retry = { ...apple, idempotencyKey: 'nonce-safe-retry-demo' };
  nonceHttp = 499;
  const previousCalls = providerServices.length;
  const blocked = await post(retry);
  assert.equal(blocked.status, 502);
  const diagnostic = await blocked.json();
  assert.equal(diagnostic.phase, 'nonce');
  assert.equal(diagnostic.httpStatus, 499);
  assert.equal(providerServices.length, previousCalls);
  nonceHttp = 0;
  const recovered = (await (await post(retry)).json()).order;
  assert.equal(recovered.orderId, diagnostic.orderId);
  assert.equal(recovered.status, 'pending');
  transientNonce=true;
  const creates=providerServices.length;
  assert.equal((await post({...apple,idempotencyKey:'transient-nonce-retry-demo'})).status,200);
  assert.deepEqual(providerServices.slice(creates),['OrderCreate']);

  rejection = 'E5201';
  const refused = { ...apple, idempotencyKey: 'bank-mobile-link-refused' };
  const firstFailure = await (await post(refused)).json();
  assert.equal(firstFailure.phase, 'create');
  assert.equal(firstFailure.returnCode, 'E5201');
  const requestsAfterFailure = providerServices.length;
  assert.deepEqual(await (await post(refused)).json(), firstFailure);
  assert.equal(providerServices.length, requestsAfterFailure);
  rejection = undefined;

  mobileLink = 'https://funbiz.sinopac.com/QPay.WebPaySite/Bridge/PayMobile';
  const unsafe = await post({ ...apple, idempotencyKey: 'production-url-rejected' });
  assert.equal(unsafe.status, 502);
  assert.equal((await unsafe.json()).reason, 'sinopac_link_invalid');
  mobileLink = 'https://sandbox.sinopac.com/QPay.WebPaySite/Bridge/PayMobile';
  mismatched = true;
  const third = (await (await post({ action: 'start', method: 'apple_pay', items: [{ id, option, quantity: 1 }],
    expectedAmount: amount, idempotencyKey: 'wrong-amount-proof-123' })).json()).order;
  const invalidStatus = await (await post({ action: 'status', id: third.orderId })).json();
  assert.equal(invalidStatus.order.status, 'pending');
  assert.equal(invalidStatus.refreshError, 'sinopac_check_failed');
  const report = await (await admin(access)).json();
  for (const receipt of receipts) {
    const row = report.receipts.find(order => order.orderId === receipt.orderId);
    assert.equal(row.transactionId, receipt.transactionId);
    assert.equal(row.status, receipt.status);
    assert.equal(row.source, 'sinopac_sandbox');
    assert.equal(row.amount, receipt.amount);
    assert.deepEqual(row.items, receipt.items.map(({ id, ...item }) => item));
    assert.equal(row.table, 'A03');
  }
  assert.doesNotMatch(JSON.stringify(report), /PayToken|X-KEY|paymentUrl|qrUrl|fingerprint|request-nonce/);
  mismatched = false;
  for (expectedMethod of Object.keys(sandboxMethods)) {
    const data = { ...apple, method: expectedMethod, idempotencyKey: 'module-test-' + expectedMethod.replace('_', '-') };
    const { order } = await (await post(data)).json();
    assert.equal(order.method, expectedMethod);
    assert.equal(order.status, 'pending');
    assert.match(order.paymentUrl, /^https:\/\/sandbox\.sinopac\.com\//);
    const confirmed = (await (await post({ action: 'status', id: order.orderId })).json()).order;
    assert.equal(confirmed.status, 'verified');
    assert.ok((await (await history(cookie)).json()).orders.some(row => row.orderId === order.orderId && row.method === expectedMethod));
  }
  expectedMethod = 'sinopac_jko';
  rejection = 'E0602';
  const disabled = await post({ ...apple, method: expectedMethod, idempotencyKey: 'bank-wallet-disabled-1' });
  assert.equal(disabled.status, 502);
  const bankError = await disabled.json();
  assert.equal(bankError.returnCode, 'E0602');
  assert.equal(bankError.reason, 'sinopac_rejected');
  const before = providerServices.length;
  await post({ action: 'status', id: bankError.orderId });
  assert.equal(providerServices.length, before);
});

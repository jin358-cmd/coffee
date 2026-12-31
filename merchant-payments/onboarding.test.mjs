import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, createHmac, pbkdf2Sync } from 'node:crypto';
import { handlePaymentOnboarding, MerchantPaymentStore } from './index.mjs';
import { parseLineImport } from '../public/merchant-payments/admin.js';

const origin = 'https://payments.example.com';
const token = 'chaoxi-test-access-token-123456';
const second = 'second-test-access-token-123456';
const digest = value => createHash('sha256').update(value).digest('hex');
const secret = 'sandbox-test-secret-only-123456';
const tx = '2018082512345678910';

test('manual import requires a known non-secret sandbox schema', () => {
  const valid = { schemaVersion: 1, provider: 'line_pay', environment: 'sandbox', channelId: '1234567890' };
  assert.deepEqual(parseLineImport(JSON.stringify(valid)), { channelId: '1234567890' });
  assert.throws(() => parseLineImport(JSON.stringify({ ...valid, channelSecret: secret })));
  assert.throws(() => parseLineImport(JSON.stringify({ ...valid, environment: 'production' })));
  assert.throws(() => parseLineImport(JSON.stringify({ ...valid, url: 'https://example.com' })));
});

test('10-character admin code is limited to the fixed test store and requires throttling', async () => {
  const stage = 'https://jiaen-coffee.test';
  const code = 'Q4x2b7Za91';
  const attempts = [];
  let requests = 0;
  let success = true;
  const env = {
    MERCHANT_PAYMENT_ORIGIN: stage,
    COFFEE_STAGE_ORIGIN: stage, CHAOXI_STAGE_APPROVED_ORIGIN: stage,
    CHAOXI_STAGE_ENABLED: 'true',
    MERCHANT_PAYMENT_ADMINS: JSON.stringify({ 'jiaen-coffee': digest(token) }),
    CHAOXI_STAGE_PAYMENT_ADMIN_CODE_HASH: digest(code),
    CHAOXI_STAGE_PAYMENT_ADMIN_LIMIT: { async limit({ key }) { attempts.push(key); return { success }; } },
    MERCHANT_PAYMENT_STORE: {
      idFromName: name => name,
      get: () => ({ fetch: async () => { requests++; return Response.json({ providers: [] }); } })
    }
  };
  const send = (access, { store = 'jiaen-coffee', host = stage, ip = '192.0.2.10', ...overrides } = {}) =>
    handlePaymentOnboarding(new Request(host + '/api/payments/onboarding', { headers: {
      Authorization: 'Bearer ' + access, 'X-Merchant-Store': store, ...(ip ? { 'CF-Connecting-IP': ip } : {})
    } }), { ...env, ...overrides });
  assert.equal((await send(code)).status, 200);
  assert.equal((await send('Abc678901X')).status, 401);
  assert.equal((await send(code.slice(1))).status, 401);
  assert.equal((await send(code, { store: 'fixture' })).status, 401);
  assert.equal((await send(code, { host: origin, MERCHANT_PAYMENT_ORIGIN: origin })).status, 401);
  assert.equal((await send(code, { CHAOXI_STAGE_PAYMENT_ADMIN_CODE_HASH: undefined })).status, 401);
  assert.equal((await send(code, { CHAOXI_STAGE_PAYMENT_ADMIN_LIMIT: undefined })).status, 503);
  assert.equal((await send(code, { ip: '' })).status, 503);
  success = false;
  const limited = await send(code);
  assert.equal(limited.status, 429);
  assert.deepEqual(await limited.json(), { error: 'too_many_attempts' });
  assert.equal((await send(token)).status, 200);
  assert.equal(requests, 2);
  assert.deepEqual(attempts, Array(3).fill('192.0.2.10'));
});

test('store-level authorization, readback, sandbox verification and manual cash activation', async t => {
  const stores = new Map();
  const env = {
    MERCHANT_PAYMENT_ORIGIN: origin,
    MERCHANT_PAYMENT_ADMINS: JSON.stringify({ chaoxi: digest(token), fixture: digest(second) }),
    MERCHANT_PAYMENT_VAULT_KEY: 'a'.repeat(64),
    MERCHANT_PAYMENT_STORE: {
      idFromName: name => name,
      get(name) {
        if (!stores.has(name)) {
          const data = new Map();
          const storage = { get: key => structuredClone(data.get(key)), put: (key, value) => data.set(key, structuredClone(value)) };
          stores.set(name, { data, object: new MerchantPaymentStore({ storage }, env) });
        }
        return stores.get(name).object;
      }
    }
  };
  const send = (body, store = 'chaoxi', access = token, from = origin) => handlePaymentOnboarding(new Request(origin + '/api/payments/onboarding', {
    method: body ? 'POST' : 'GET',
    headers: { Origin: from, 'X-Merchant-Store': store, Authorization: 'Bearer ' + access, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined
  }), env);
  const command = (provider, action, config) => send({ provider, action, ...config });
  const state = async (response, id) => (await response.json()).providers.find(item => item.id === id);
  assert.equal((await send(undefined, 'fixture')).status, 401);
  assert.equal((await send({ provider: 'cash', action: 'configure' }, 'chaoxi', token, 'https://outside.example')).status, 403);
  assert.equal((await command('cash', 'activate')).status, 409);
  assert.equal((await command('cash', 'configure')).status, 200);
  assert.equal((await command('cash', 'activate')).status, 409);
  assert.equal((await command('cash', 'internal')).status, 200);
  assert.equal((await state(await command('cash', 'activate'), 'cash')).enabled, true);
  assert.equal((await state(await send(undefined, 'fixture', second), 'cash')).enabled, false);
  assert.equal((await state(await command('cash', 'disable'), 'cash')).enabled, false);

  let order;
  let confirmRequests = 0;
  t.mock.method(globalThis, 'fetch', async (target, options) => {
    const url = new URL(target);
    assert.equal(url.origin, 'https://sandbox-api-pay.line.me');
    const nonce = options.headers['X-LINE-Authorization-Nonce'];
    const payload = options.body || url.search.slice(1);
    const signed = createHmac('sha256', secret).update(secret + url.pathname + payload + nonce).digest('base64');
    assert.equal(options.headers['X-LINE-Authorization'], signed);
    if (url.pathname.endsWith('/request')) {
      order = JSON.parse(options.body);
      assert.equal(order.amount, 10);
      return new Response('{"returnCode":"0000","info":{"transactionId":' + tx +
        ',"paymentUrl":{"web":"https://sandbox-web-pay.line.me/example"}}}');
    }
    if (url.pathname.endsWith('/check')) return Response.json({ returnCode: confirmRequests ? '0123' : '0110' });
    if (url.pathname.endsWith('/confirm')) {
      confirmRequests++;
      throw new Error('response lost after simulated confirmation');
    }
    assert.equal(url.searchParams.get('transactionId'), tx);
    return Response.json({ returnCode: '0000', info: [{ orderId: order.orderId, transactionId: tx, payInfo: [{ amount: 10 }] }] });
  });

  const configured = await command('line_pay', 'configure', { channelId: '1234567890', channelSecret: secret });
  assert.equal(configured.status, 200);
  assert.doesNotMatch(await configured.text(), /channelSecret|1234567890|sandbox-test-secret/);
  const saved = stores.get('merchant-payments:v1:chaoxi').data.get('settings').line_pay.credentials;
  assert.match(saved, /^[0-9a-f]+\.[0-9a-f]+\.[0-9a-f]+$/);
  assert.equal((await command('line_pay', 'startSandbox')).status, 409);
  assert.equal((await command('line_pay', 'internal')).status, 200);
  const first = await state(await command('line_pay', 'startSandbox'), 'line_pay');
  assert.equal(first.sandbox.transactionId, tx);
  assert.equal(first.testTrace.status, 'pending');
  assert.deepEqual(first.testTrace.calls, [{
    request: { method: 'POST', path: '/v4/payments/request', body: { amount: 10, currency: 'TWD', orderId: first.sandbox.id } },
    response: { httpStatus: 200, returnCode: '0000', transactionId: tx }
  }]);
  assert.equal((await command('line_pay', 'startSandbox')).status, 409);
  const failed = await command('line_pay', 'checkSandbox');
  assert.equal(failed.status, 502);
  const { testTrace } = await failed.json();
  assert.equal(testTrace.status, 'check_failed');
  assert.deepEqual(testTrace.calls.map(call => call.response), [
    { httpStatus: 200, returnCode: '0110' }, { networkError: true }
  ]);
  assert.deepEqual((await state(await send(), 'line_pay')).testTrace, testTrace);
  const verified = await state(await command('line_pay', 'checkSandbox'), 'line_pay');
  assert.equal(verified.sandbox.status, 'verified');
  assert.equal(verified.sandbox.id, first.sandbox.id);
  assert.equal(verified.sandbox.paymentUrl, undefined);
  assert.equal(verified.testTrace.status, 'verified');
  assert.deepEqual(verified.testRequestTrace, first.testTrace);
  assert.deepEqual(verified.testTrace.calls.map(call => call.response.returnCode), ['0123', '0000']);
  assert.doesNotMatch(JSON.stringify(verified.testTrace), /sandbox-test-secret|1234567890|X-LINE-|paymentUrl|payInfo/);
  assert.equal((await command('line_pay', 'activate')).status, 409);
  assert.equal((await state(await send(), 'line_pay')).enabled, false);
  assert.equal(confirmRequests, 1);
  assert.equal((await command('line_pay', 'configure', { channelId: '1234567890', channelSecret: secret })).status, 200);
  assert.equal((await state(await send(), 'line_pay')).sandbox, null);
});


test('fixed test station preserves the existing merchant password for settings and the bank console', async () => {
  const stage = 'https://jiaen-coffee.test';
  const current = 'Existing-Passphrase-12';
  const replacement = 'Replacement-Passphrase-42';
  const recovery = 'Recovery-Passphrase-18';
  const salt = Buffer.alloc(16, 4);
  const data = new Map([
    ['merchant-admin-password', {
      salt: salt.toString('hex'),
      digest: pbkdf2Sync(current, salt, 100000, 32, 'sha256').toString('hex'),
      usedRecoveryHash: null
    }],
    ['sinopac-sandbox', { credentials: { encrypted: true }, events: [] }]
  ]);
  const env = {
    MERCHANT_PAYMENT_ORIGIN: stage,
    COFFEE_STAGE_ORIGIN: stage, CHAOXI_STAGE_APPROVED_ORIGIN: stage,
    CHAOXI_STAGE_ENABLED: 'true',
    CHAOXI_STAGE_MODE: 'public_stage_fixture',
    CHAOXI_STAGE_PAYMENT_ADMIN_CODE_HASH: digest('Legacy1234'),
    CHAOXI_STAGE_PAYMENT_ADMIN_RECOVERY: digest(recovery) + ':' + (Date.now() + 60000),
    CHAOXI_STAGE_PAYMENT_ADMIN_LIMIT: { limit: async () => ({ success: true }) },
    MERCHANT_PAYMENT_STORE: {
      idFromName: name => name,
      get: () => store
    }
  };
  const store = new MerchantPaymentStore({ storage: {
    get: key => structuredClone(data.get(key)),
    put: (key, value) => data.set(key, structuredClone(value))
  } }, env);
  const send = (path, password, body, from = stage) => handlePaymentOnboarding(new Request(stage + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      Origin: from, 'CF-Connecting-IP': '192.0.2.10', 'X-Merchant-Store': 'jiaen-coffee',
      Authorization: 'Bearer ' + password, 'Content-Type': 'application/json'
    },
    body: body ? JSON.stringify(body) : undefined
  }), env);

  const settings = '/api/payments/onboarding';
  const config = '/api/payments/sinopac-sandbox/config';
  assert.equal((await send(settings, current)).status, 200);
  assert.equal((await send(settings, 'Legacy1234')).status, 401);
  assert.equal((await send(config, 'Legacy1234')).status, 401);
  const read = await send(config, current);
  assert.equal(read.status, 200);
  const details = await read.json();
  assert.equal(details.ready, true);
  assert.equal(Object.hasOwn(details, 'credentials'), false);
  const quick = '/api/payments/sinopac-sandbox/quick-test';
  const start = { action: 'start', method: 'google' };
  assert.equal((await send(quick, current, start, origin)).status, 403);
  assert.equal((await send(quick, 'Legacy1234', start)).status, 401);
  assert.equal((await send(quick, current)).status, 405);
  const change = { current, password: replacement };
  assert.equal((await send(settings + '/password', current, change, origin)).status, 403);
  assert.equal((await send(settings + '/password', current, change)).status, 200);
  assert.equal((await send(settings, current)).status, 401);
  assert.equal((await send(config, replacement)).status, 200);
  assert.equal((await send(settings + '/password', recovery, { current: recovery, password: current })).status, 401);
});

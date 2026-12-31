import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { latestQuickTests, quickTestMethods, quickTestSummary, runQuickTest } from '../merchant-payments/sinopac/quick-tests.mjs';

const modes = {
  google: ['M', 'G'], samsung: ['M', 'S'], jko: ['W', 'Jko'], px: ['W', 'Px'],
  ipass: ['W', 'IPass'], plus: ['W', 'Plus'], easy: ['W', 'Easy'], card: ['C', 'ONE'], cup: ['C', 'CUP'], twqr_pos: ['T', undefined]
};
const urls = { backend: 'https://fixture.example/notify', return: 'https://fixture.example/return' };

test('Sandbox buttons build documented payment and query payloads and only mark matched results as paid', async () => {
  const state = {}, persisted = [], calls = [], orders = new Map();
  const code = 'SANDBOX-SCAN-FIXTURE';
  let paid = false;
  let wrongAmount = false;
  let method;
  const call = async (service, payload) => {
    calls.push({ service, payload });
    const [type, sub] = modes[method];
    const offline = method === 'easy' || method === 'twqr_pos';
    const query = type === 'W' ? 'WalletPayOrderQuery' : 'OrderQuery';
    if (service !== query) {
      assert.equal(persisted.at(-1).quickTests[0].status, 'creating');
      assert.equal(service, offline ? 'OfflineCreate' : 'OrderCreate');
      assert.equal(payload.PayType, type);
      assert.equal(payload.Amount, 10000);
      assert.equal(payload.BackendURL, urls.backend);
      assert.equal(payload.ReturnURL, offline ? undefined : urls.return);
      if (offline) {
        assert.equal(payload.PayTypeSub, sub);
        assert.equal(payload.PayCode, code);
      } else if (type === 'W') assert.equal(payload.WalletParam.PayTypeSub, sub);
      else if (type === 'M') assert.equal(payload.MobileParam.ChoosePay, sub);
      else assert.equal(payload.CardParam.PayTypeSub, sub);
      const order = { OrderNo: payload.OrderNo, TSNo: 'test' + calls.length, PayType: type, PayTypeSub: sub, Amount: payload.Amount };
      orders.set(payload.OrderNo, order);
      return { ...order, Status: 'S', Description: 'S0000', ...(offline ? { PayStatus: 'S' } :
        type === 'W' ? { WalletParam: { WalletPayURL: 'https://bank-wallet.example/sandbox' } } :
        type === 'M' ? { MobileParam: { MobilePayURL: 'http://sandbox.sinopac.com/QPay.WebPaySite/Bridge/PayMobile' } } :
        { CardParam: { CardPayURL: 'https://sandbox.sinopac.com/QPay.WebPaySite/Bridge/PayCard' } }) };
    }
    assert.equal(payload.PayType, type);
    if (type === 'W') {
      assert.equal(payload.PayTypeSub, sub);
      assert.equal(payload.PayMode, offline ? 'Offline' : 'Online');
    }
    const row = orders.get(payload.OrderNo);
    return { Status: 'S', Description: 'S0000', OrderList: [{ ...row, Amount: row.Amount + (wrongAmount ? 1 : 0),
      ...(type === 'W' ? { PayDate: paid ? '202611301145' : '' } : { PayStatus: '1' + type + (paid ? '400' : '200') })
    }] };
  };
  const env = { SINOPAC_WALLET_SANDBOX_ORIGINS: JSON.stringify(Object.fromEntries(
    ['Jko', 'Px', 'IPass', 'Plus'].map(sub => [sub, 'https://bank-wallet.example']))) };
  const run = input => runQuickTest({ call, input, urls, state, env, persist: () => persisted.push(structuredClone(state)) });
  assert.deepEqual(Object.keys(quickTestMethods), Object.keys(modes));
  await assert.rejects(run({ action: 'start', method: 'easy', requestId: randomUUID() }), /沙箱付款碼/);
  for (method of Object.keys(modes)) {
    const input = { action: 'start', method, requestId: randomUUID(), ...(['easy','twqr_pos'].includes(method) ? { payCode: code } : {}) };
    paid = false;
    const startAt = calls.length;
    const result = await run(input);
    assert.equal(result.status, 'pending');
    assert.equal(result.query.status, 'matched');
    assert.equal(calls.length, startAt + 2);
    if (['easy','twqr_pos'].includes(method)) assert.equal(result.paymentUrl, undefined);
    else assert.equal(new URL(result.paymentUrl).protocol, 'https:');
    assert.deepEqual(await run(input), result);
    assert.equal(calls.length, startAt + 2);
    paid = true;
    wrongAmount = true;
    const refresh = { action: 'refresh', method, orderNo: result.orderNo };
    assert.equal((await run(refresh)).status, 'pending');
    wrongAmount = false;
    const complete = await run(refresh);
    assert.equal(complete.status, 'paid');
    assert.equal(complete.paymentUrl, undefined);
    assert.equal(complete.transactionId, result.transactionId);
    assert.equal(calls.length, startAt + 4);
  }
  assert.equal(latestQuickTests(state).length, 10);
  const summaries=quickTestSummary(state);
  assert.equal(Object.keys(summaries).length,10);
  assert.equal(summaries.google.queryStatus,'matched');
  assert.equal(summaries.google.status,'paid');
  assert.doesNotMatch(JSON.stringify(summaries),/requestId|orderNo|transactionId|paymentUrl/);
  assert.deepEqual(quickTestSummary({quickTestResults:summaries}),summaries);
  assert.doesNotMatch(JSON.stringify({ state, records: latestQuickTests(state) }), new RegExp(code));
  assert.ok(latestQuickTests(state).every(r => !Object.hasOwn(r, 'requestId')));
});

test('an ambiguous creation can be read back with the stored order number and does not retry the create call', async () => {
  const state = {};
  const calls = [];
  const call = async (service, payload) => {
    calls.push(service);
    const { OrderNo } = payload;
    if (service === 'OrderCreate') throw new Error('永豐沙箱 HTTP 499，請確認來源 IP 已加入白名單。');
    return { Status: 'S', Description: 'S0000', OrderList: [
      { OrderNo, TSNo: 'sandbox-123', PayType: 'M', Amount: 10000, PayStatus: '1M200' }
    ] };
  };
  const start = { action: 'start', method: 'google', requestId: randomUUID() };
  const run = input => runQuickTest({ input, state, call, urls, persist: async () => {} });
  const result = await run(start);
  assert.equal(result.status, 'create_unavailable');
  assert.equal(result.create.httpStatus, 499);
  assert.deepEqual(await run(start), result);
  const readback = await run({ action: 'refresh', method: 'google', orderNo: result.orderNo });
  assert.equal(readback.status, 'pending');
  assert.deepEqual(calls, ['OrderCreate', 'OrderQuery']);
});

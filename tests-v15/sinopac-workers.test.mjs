import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Miniflare, Response } from 'miniflare';
import { decrypt, encrypt, hashId, sign } from '../merchant-payments/sinopac/client.mjs';

test('the Stage Worker can encrypt a SinoPac Apple Pay order and read it back', async t => {
  const parts = ['0000000000000001', '0000000000000000', '0000000000000002', '0000000000000000'];
  const shop = 'TEST_SHOP';
  const key = hashId(parts);
  const orderId = 'SP-12345678-1234-4234-9234-123456789012';
  const url = 'https://sandbox.sinopac.com/QPay.WebPaySite/Bridge/PayMobile';
  const { compatibility_date: compatibilityDate, compatibility_flags: compatibilityFlags } =
    JSON.parse(readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8'));
  const bankFiles = ['sinopac.mjs', 'sinopac/client.mjs', ...[
    'apple', 'card', 'cup', 'easy', 'google', 'index', 'ipass', 'jko', 'plus', 'protocol', 'px', 'samsung', 'twqr-pos'
  ].map(name => 'sinopac/methods/' + name + '.mjs')];
  const bankModules = Object.fromEntries(bankFiles.map(file => [file, {
    type: 'esm', contents: readFileSync(new URL('../merchant-payments/' + file, import.meta.url), 'utf8')
  }]));
  const entry = `
    import { createSinopacOrder, querySinopacOrder, sinopacStageConfig } from './sinopac.mjs';
    import { decrypt, encrypt } from './sinopac/client.mjs';
    export default { async fetch() {
      const config = sinopacStageConfig(${JSON.stringify({
        SINOPAC_STAGE_APPLE_PAY_ENABLED: 'true', SINOPAC_STAGE_SHOP_NO: shop,
        SINOPAC_STAGE_X_KEY_ID: 'test-key', SINOPAC_STAGE_HASH_KEYS: JSON.stringify(parts)
      })}, 'apple_pay');
      const order = { orderId: ${JSON.stringify(orderId)}, method: 'apple_pay', amount: 90, createdAt: Date.now() };
      const unicode = { PrdtName: '嘉恩咖啡沙箱測試' };
      const encrypted = encrypt(unicode, 'fixture-nonce', config.hashId);
      if (decrypt(encrypted, 'fixture-nonce', config.hashId).PrdtName !== unicode.PrdtName)
        throw new Error('Management Sandbox client corrupted UTF-8');
      const created = await createSinopacOrder(config, order, {
        returnUrl: 'https://test.example/return', notifyUrl: 'https://test.example/notify'
      });
      const queried = await querySinopacOrder(config, { ...order, ...created });
      return Response.json({ created, queried });
    } };
  `;
  const calls = [];
  const worker = new Miniflare({ workers: [{
    config: { name: 'sinopac-checkout-test', compatibilityDate, compatibilityFlags, manifest: {
      mainModule: 'entry.mjs', modules: {
        'entry.mjs': { type: 'esm', contents: entry },
        ...bankModules
      }
    } },
    dev: { outboundService: { type: 'fetcher', handler: async request => {
      assert.equal(new URL(request.url).origin, 'https://apisbx.sinopac.com');
      assert.equal(request.headers.get('X-KEYID'), 'test-key');
      assert.equal(request.method, 'POST');
      const body = await request.json();
      if (request.url.endsWith('/Nonce')) {
        calls.push('Nonce');
        assert.deepEqual(body, { ShopNo: shop });
        return Response.json({ Nonce: 'test-bank-request-nonce' });
      }
      calls.push(body.APIService);
      const sent = decrypt(body.Message, body.Nonce, key);
      assert.equal(sent.OrderNo, orderId);
      assert.equal(body.Sign, sign(sent, body.Nonce, key));
      const row = { OrderNo: orderId, PayType: 'M', Amount: 9000, TSNo: 'TEST123' };
      const data = { ShopNo: shop, Status: 'S', Description: 'S0000' };
      if (body.APIService === 'OrderCreate') {
        assert.equal(sent.PrdtName, '嘉恩咖啡測試訂單');
        assert.equal(sent.MobileParam.ChoosePay, 'A');
        Object.assign(data, row, { MobileParam: { MobilePayURL: url } });
      } else {
        assert.equal(body.APIService, 'OrderQuery');
        data.OrderList = [{ ...row, PayStatus: '1M200' }];
      }
      const nonce = 'test-bank-response-nonce';
      return Response.json({ ShopNo: shop, APIService: body.APIService, Nonce: nonce,
        Sign: sign(data, nonce, key), Message: encrypt(data, nonce, key) });
    } } }
  }] });
  t.after(() => worker.dispose());
  const response = await worker.dispatchFetch('http://localhost/');
  assert.equal(response.status, 200);
  const { created, queried } = await response.json();
  assert.equal(created.paymentUrl, url);
  assert.equal(created.transactionId, 'TEST123');
  assert.deepEqual(queried, { status: 'pending', returnCode: '1M200' });
  assert.deepEqual(calls, ['Nonce', 'OrderCreate', 'Nonce', 'OrderQuery']);
});

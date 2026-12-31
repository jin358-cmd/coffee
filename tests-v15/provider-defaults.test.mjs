import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import worker from '../worker.mjs';
import alternateWorker from '../cloudflare-worker.mjs';
import { createOpenAICheckHandler } from '../voice-openai-check.mjs';
import { checkSandbox, requestSandbox } from '../merchant-payments/line-pay.mjs';

const model = 'gpt-realtime-2.1';
const origin = 'https://stage.example.test';
const env = { OPENAI_API_KEY: 'fixture-key', CHAOXI_VOICE_TEST_TOKEN: 'fixture-token' };
const voiceRequest = (path, body) => new Request(origin + path, {
  method: 'POST', headers: { Origin: origin, Authorization: 'Bearer fixture-token' }, body,
});

test('fixed-stage voice configuration, WebRTC offer, and connection check use the same Realtime model', async t => {
  assert.equal(JSON.parse(await readFile(new URL('../wrangler.jsonc', import.meta.url), 'utf8')).vars.CHAOXI_REALTIME_MODEL, model);
  const sessions = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, 'https://api.openai.com/v1/realtime/calls');
    sessions.push(JSON.parse(options.body.get('session')).model);
    return new Response('v=0');
  });
  for (const entry of [worker, alternateWorker]) {
    assert.equal((await entry.fetch(voiceRequest('/api/voice-openai', 'v=0'), env)).status, 200);
    assert.equal((await entry.fetch(voiceRequest('/api/voice-openai', 'v=0'), {...env, CHAOXI_REALTIME_MODEL: 'fixture-override'})).status, 200);
  }
  assert.deepEqual(sessions, [model, 'fixture-override', model, 'fixture-override']);

  const check = createOpenAICheckHandler({ upstream: async (url, options) => {
    assert.equal(url, 'https://api.openai.com/v1/realtime/client_secrets');
    assert.equal(JSON.parse(options.body).session.model, model);
    return Response.json({ value: 'fixture-ephemeral' });
  }});
  const response = await check(voiceRequest('/api/voice-openai-check'), env);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).status, 'ok');
});

test('LINE Pay uses a 40-second timeout for request, status, confirm, and reconciliation', async t => {
  const transactionId = '1234567890123456789';
  const order = { id: 'fixture-order', amount: 10, transactionId };
  const signal = new AbortController().signal;
  const timeout = t.mock.method(AbortSignal, 'timeout', () => signal);
  const payment = { orderId: order.id, transactionId, payInfo: [{ amount: 10 }], currency: 'TWD' };
  const route = [
    ['/v4/payments/request', { returnCode: '0000', info: { transactionId, paymentUrl: { web: 'https://sandbox-web-pay.line.me/fixture' } } }],
    ['/v4/payments/requests/' + transactionId + '/check', { returnCode: '0110' }],
    ['/v4/payments/' + transactionId + '/confirm', { returnCode: '1198' }],
    ['/v4/payments', { returnCode: '0000', info: [payment] }],
  ];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const [path, response] = route.shift();
    assert.equal(new URL(url).pathname, path);
    assert.equal(options.signal, signal);
    return Response.json(response);
  });
  const credentials = { channelId: 'fixture-id', channelSecret: 'fixture-secret' };
  assert.equal((await requestSandbox(credentials, order, origin)).transactionId, transactionId);
  assert.equal(await checkSandbox(credentials, order), 'verified');
  assert.deepEqual(timeout.mock.calls.map(call => call.arguments[0]), [40_000, 40_000, 40_000, 40_000]);
  assert.equal(route.length, 0);
});

import { createHash, createHmac, randomUUID, randomBytes, createCipheriv, createDecipheriv } from 'node:crypto';
import { requestSandbox, checkSandbox } from './line-pay.mjs';
import { handleLinePayStageOrder, linePayStageAllowed, listLinePayStageReceipts,
  listLinePayKitchenOrders, advanceLinePayKitchenOrder, handleLinePayStageRefund } from './stage-orders.mjs';
import { STAGE_PAYMENT_METHODS } from '../stage-payment-methods.mjs';
import { listStageSimulationReceipts } from '../stage-wallet-sim.mjs';
import { firstBankConfig } from './firstbank.mjs';
import { handleFirstBankOrder, listFirstBankReceipts, listFirstBankKitchenOrders, advanceFirstBankKitchenOrder } from './firstbank-stage-orders.mjs';
import { sinopacStageConfig } from './sinopac.mjs';
import { handleSinopacStageOrder, listSinopacStageReceipts, listSinopacKitchenOrders, advanceSinopacKitchenOrder } from './sinopac-stage-orders.mjs';
import { stageReceiptPeriod, summarizeStageReceipts, taipeiReceiptDay } from './receipt-summary.mjs';
import { activeRecoveryHash, adminPasswordKey, matchesLegacyPassword, matchesStoredPassword,
  newPasswordRecord, validNewPassword } from './admin-password.mjs';
import { handleSinopacStore, sandboxPath, sinopacSandboxAllowed } from './sinopac/index.mjs';
import { PaymentError } from './sinopac/client.mjs';
import {handleEcpayTwqrOrder,listEcpayStageReceipts,listEcpayKitchenOrders,advanceEcpayKitchenOrder} from './ecpay-twqr.mjs';

const endpoint = '/api/payments/onboarding';
const passwordEndpoint = endpoint + '/password';
export const merchantSessionEndpoint = endpoint + '/session';
const sessionMaxAge = 400 * 24 * 60 * 60;
const sessionTokenPattern = /^[a-f0-9]{64}$/;
const sessionCookieName = id => '__Host-coffee-merchant-' + id;
const sessionKey = token => 'admin-session:' + createHash('sha256').update(token).digest('hex');
const sessionProof = (token, generation) => createHmac('sha256', token).update(generation).digest('hex');
function sessionToken(request, id) {
  const prefix = sessionCookieName(id) + '=';
  const value = request.headers.get('Cookie')?.split(';').map(cookie => cookie.trim())
    .find(cookie => cookie.startsWith(prefix))?.slice(prefix.length);
  return sessionTokenPattern.test(value || '') ? value : '';
}
function sessionResponse(id, token) {
  const cookie = sessionCookieName(id) + '=' + token + '; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=' +
    (token ? sessionMaxAge : 0);
  return Response.json({ authenticated: !!token }, { headers: { ...headers, 'Set-Cookie': cookie } });
}
const adminPage = '/merchant-payments/';
const storeIdPattern = /^[a-z0-9][a-z0-9-]{0,47}$/;
const hexKey = /^[a-f0-9]{64}$/;
const labels = { cash: '現金', line_pay: 'LINE Pay', apple_pay: 'Apple Pay', wechat_pay: '微信支付', taiwan_pay: '台灣 Pay', jkopay: '街口支付', twqr: 'TWQR' };
const actions = ['configure', 'internal', 'startSandbox', 'checkSandbox', 'activate', 'disable', 'enableStage', 'disableStage'];
const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
const json = (data, status = 200) => Response.json(data, { status, headers });
const failure = (error, status) => json({ error }, status);
const blank = () => ({ cash: {}, line_pay: {} });

const customPasswordAllowed = (env, id) =>
  linePayStageAllowed(env, id) && env.CHAOXI_STAGE_MODE === 'public_stage_fixture';

function legacyPasswordMatches(token, env, id) {
  if (typeof token !== 'string') return false;
  if (token.length < 24) return /^[A-Za-z0-9]{10}$/.test(token) && linePayStageAllowed(env, id) &&
    matchesLegacyPassword(token, env.CHAOXI_STAGE_PAYMENT_ADMIN_CODE_HASH);
  const admins = JSON.parse(env.MERCHANT_PAYMENT_ADMINS || '{}');
  return matchesLegacyPassword(token, Object.hasOwn(admins, id) ? admins[id] : '');
}

async function limitAdmin(request, env) {
  const ip = request.headers.get('CF-Connecting-IP');
  if (!ip || !env.CHAOXI_STAGE_PAYMENT_ADMIN_LIMIT) return failure('module_unavailable', 503);
  const { success } = await env.CHAOXI_STAGE_PAYMENT_ADMIN_LIMIT.limit({ key: ip });
  return success ? null : failure('too_many_attempts', 429);
}

function adminAccessRequest(env, id, action, body) {
  const binding = env.MERCHANT_PAYMENT_STORE;
  return binding.get(binding.idFromName('merchant-payments:v1:' + id)).fetch(
    new Request('https://merchant-payments.internal/' + action + '/' + id, {
      method: 'POST', body: JSON.stringify(body)
    })
  );
}

export async function authorizeStore(request, env) {
  const id = request.headers.get('X-Merchant-Store') || '';
  const token = request.headers.get('Authorization')?.match(/^Bearer ([!-~]{10,256})$/)?.[1];
  const denied = () => failure('access_denied', 401);
  if (!storeIdPattern.test(id)) return denied();
  const origin = new URL(request.url).origin;
  const source = request.headers.get('Origin');
  if ((source && source !== origin) || request.headers.get('Sec-Fetch-Site') === 'cross-site') return denied();
  if (!token) {
    const session = sessionToken(request, id);
    if (!session || !env.MERCHANT_PAYMENT_STORE || request.method !== 'GET' && source !== origin) return denied();
    const response = await adminAccessRequest(env, id, 'check-admin-session', { token: session });
    return response.status === 204 ? id : response;
  }
  if (customPasswordAllowed(env, id)) {
    const limited = await limitAdmin(request, env);
    if (limited) return limited;
    const response = await adminAccessRequest(env, id, 'authorize-admin', { token });
    return response.status === 204 ? id : response;
  }
  if (token.length < 24) {
    const expected = env.CHAOXI_STAGE_PAYMENT_ADMIN_CODE_HASH;
    if (!/^[A-Za-z0-9]{10}$/.test(token) || !linePayStageAllowed(env, id) || !expected) return denied();
    const limited = await limitAdmin(request, env);
    if (limited) return limited;
  }
  return legacyPasswordMatches(token, env, id) ? id : denied();
}

async function manageSession(request, env) {
  const id = request.headers.get('X-Merchant-Store') || '';
  if (!storeIdPattern.test(id)) return failure('access_denied', 401);
  const token = sessionToken(request, id);
  if (request.method === 'GET') {
    if (!token) return json({ authenticated: false });
    const result = await adminAccessRequest(env, id, 'check-admin-session', { token });
    return result.status === 204 ? sessionResponse(id, token) :
      result.status === 401 ? json({ authenticated: false }) : result;
  }
  let body;
  try { body = await readBody(request, { maxBytes: 2048 }); }
  catch { return failure('invalid_settings', 422); }
  if (body?.action === 'logout') {
    if (token) await adminAccessRequest(env, id, 'remove-admin-session', { token });
    return sessionResponse(id, '');
  }
  if (body?.action !== 'login' || typeof body.passcode !== 'string' || !/^[!-~]{10,256}$/.test(body.passcode))
    return failure('access_denied', 401);
  const limited = await limitAdmin(request, env);
  if (limited) return limited;
  const result = await adminAccessRequest(env, id, 'start-admin-session', { passcode: body.passcode, previous: token });
  if (!result.ok) return result;
  return sessionResponse(id, (await result.json()).token);
}

export async function readBody(request, { maxBytes = 8192, form = false, rejectDuplicateFields = false } = {}) {
  const type = form ? 'application/x-www-form-urlencoded' : 'application/json';
  if (request.headers.get('Content-Type')?.split(';')[0].trim() !== type || !request.body)
    throw new Error('invalid_settings');
  const reader = request.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let size = 0;
  let text = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        text += decoder.decode();
        if (!form) return JSON.parse(text);
        const fields = new URLSearchParams(text);
        const parsed = Object.fromEntries(fields);
        if (rejectDuplicateFields && Object.keys(parsed).length !== fields.size) throw new Error('invalid_settings');
        return parsed;
      }
      size += value.length;
      if (size > maxBytes) {
        await reader.cancel();
        throw new Error('invalid_settings');
      }
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
}

function vault(env, id, value, decrypt = false, provider = 'line-pay') {
  if (!hexKey.test(env.MERCHANT_PAYMENT_VAULT_KEY || '')) throw new Error('vault_unavailable');
  const key = Buffer.from(env.MERCHANT_PAYMENT_VAULT_KEY, 'hex');
  const aad = Buffer.from('merchant-payments:v1:' + id + ':' + provider + ':sandbox');
  if (decrypt) {
    const [iv, tag, ciphertext] = value.split('.').map(part => Buffer.from(part, 'hex'));
    const cipher = createDecipheriv('aes-256-gcm', key, iv);
    cipher.setAAD(aad);
    cipher.setAuthTag(tag);
    return JSON.parse(Buffer.concat([cipher.update(ciphertext), cipher.final()]));
  }
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(aad);
  const ciphertext = Buffer.concat([cipher.update(Buffer.from(JSON.stringify(value), 'utf8')), cipher.final()]);
  return [iv, cipher.getAuthTag(), ciphertext].map(part => part.toString('hex')).join('.');
}

function snapshot(id, state, env) {
  const stage = linePayStageAllowed(env, id);
  const methods = stage ? STAGE_PAYMENT_METHODS : Object.keys(labels).filter(provider => provider !== 'twqr');
  return {
    store: id,
    providers: methods.map(provider => {
      const item = state[provider];
      const firstBankConfigured = stage && provider === 'twqr' && !!firstBankConfig(env);
      return { id: provider, label: labels[provider], available: !!item, configured: !!item?.configured,
        ...(stage && (provider === 'apple_pay' || provider === 'twqr') ?
          { firstBankConfigured, bankSandboxConfigured: !firstBankConfigured && !!sinopacStageConfig(env, provider),
            simulationOnly: !firstBankConfigured && !sinopacStageConfig(env, provider) } : {}),
        internalPassed: !!item?.internalTest, enabled: !!item?.enabled,
        internalTest: item?.internalTest || null, testTrace: item?.testTrace || null,
        testRequestTrace: item?.testRequestTrace || null,
        sandbox: item?.sandbox ? { ...item.sandbox } : null,
        ...(provider === 'line_pay' && stage ? { stageEnabled: item.stageEnabled === true } : {}) };
    })
  };
}

export async function readMerchantCheckoutMethods(storeId, env) {
  if (!storeIdPattern.test(storeId)) throw new Error('invalid_store');
  const binding = env.MERCHANT_PAYMENT_STORE;
  const object = binding.get(binding.idFromName('merchant-payments:v1:' + storeId));
  const response = await object.fetch(new Request('https://merchant-payments.internal/' + storeId));
  if (!response.ok) throw new Error('payment_configuration_unavailable');
  const { providers } = await response.json();
  return providers.filter(provider => provider.enabled).map(({ id, label }) => ({ id, label }));
}

export async function handlePaymentOnboarding(request, env) {
  const url = new URL(request.url);
  if (url.pathname.startsWith(sandboxPath + '/')) return handleSinopacRequest(request, env, url);
  const passwordChange = url.pathname === passwordEndpoint;
  const session = url.pathname === merchantSessionEndpoint;
  if (!session && !passwordChange && url.pathname !== endpoint) return null;
  if (!env.MERCHANT_PAYMENT_ORIGIN || url.origin !== env.MERCHANT_PAYMENT_ORIGIN ||
      typeof env.MERCHANT_PAYMENT_STORE?.idFromName !== 'function') return failure('module_unavailable', 503);
  const origin = request.headers.get('Origin');
  if ((origin && origin !== url.origin) || request.headers.get('Sec-Fetch-Site') === 'cross-site')
    return failure('access_denied', 403);
  if (!['GET', 'POST'].includes(request.method)) return failure('method_not_allowed', 405);
  if (request.method === 'POST' && origin !== url.origin) return failure('access_denied', 403);
  try {
    if (session) return await manageSession(request, env);
    if (passwordChange) {
      if (request.method !== 'POST') return failure('method_not_allowed', 405);
      const id = request.headers.get('X-Merchant-Store') || '';
      if (!customPasswordAllowed(env, id)) return failure('password_unavailable', 404);
      const limited = await limitAdmin(request, env);
      if (limited) return limited;
      let body;
      try { body = await readBody(request, { maxBytes: 2048 }); }
      catch { return failure('invalid_settings', 422); }
      if (typeof body?.current !== 'string' || !/^[!-~]{10,256}$/.test(body.current) || !validNewPassword(body.password))
        return failure('invalid_password', 422);
      return await adminAccessRequest(env, id, 'change-admin-password', body);
    }
    const store = await authorizeStore(request, env);
    if (typeof store !== 'string') return store;
    if (url.searchParams.get('view') === 'line-refund') {
      if (request.method !== 'POST' || !linePayStageAllowed(env, store)) return failure('access_denied', 403);
      let input;
      try { input = await readBody(request, { maxBytes: 1024 }); }
      catch { return failure('invalid_refund', 422); }
      return adminAccessRequest(env, store, 'line-refund', input);
    }
    if (url.searchParams.get('view') === 'kitchen') {
      if (!linePayStageAllowed(env, store) || !env.CHAOXI_STAGE_ATTEMPTS?.getByName) return failure('access_denied', 403);
      const cash = env.CHAOXI_STAGE_ATTEMPTS.getByName('chaoxi-cash-test-v1');
      if (request.method === 'GET') {
        const line=await adminAccessRequest(env,store,'line-kitchen-list',{});
        if(!line.ok)return line;
        return json({stage:true,orders:[...await cash.listMerchantCashReceipts(),...(await line.json()).orders]});
      }
      let input;
      try { input=await readBody(request); }
      catch { return failure('invalid_cash_order',422); }
      const {action,orderId,expectedStep}=input||{};
      const lineOrder=typeof orderId==='string'&&/^CX-[a-f0-9-]{36}$/.test(orderId);
      const bankOrder=typeof orderId==='string'&&(/^SP-[a-f0-9-]{36}$/.test(orderId)||/^FB[A-F0-9]{18}$/.test(orderId)||/^JE\d{8}[A-F0-9]{10}$/.test(orderId));
      if (typeof orderId!=='string'||!(/^[a-f0-9]{32}$/.test(orderId)||lineOrder||bankOrder)||
          !(action==='confirm'&&Object.keys(input).length===2||
            action==='progress'&&Object.keys(input).length===3&&Number.isInteger(expectedStep)&&expectedStep>=0&&expectedStep<4))
        return failure('invalid_cash_order',422);
      if(lineOrder||bankOrder){
        if(action!=='progress')return failure('invalid_cash_order',422);
        return adminAccessRequest(env,store,'line-kitchen-progress',{orderId,expectedStep});
      }
      const result=action==='confirm'?await cash.confirmStageCash(null,orderId):await cash.advanceStageCash(null,orderId,expectedStep);
      if(result?.notQueued||result?.conflict)return failure('kitchen_step_changed',409);
      if(result?.order?.fulfillment?.mode==='delivery'&&action==='progress')await cash.stampKitchen(orderId,expectedStep+1);
      return result?.order?json({stage:true,...result}):failure('order_not_found',404);
    }
    let body;
    if (request.method === 'POST') {
      try { body = await readBody(request); }
      catch { return failure('invalid_settings', 422); }
      if (!body || !actions.includes(body.action) || !['cash', 'line_pay'].includes(body.provider))
        return failure('invalid_settings', 422);
    }
    const binding = env.MERCHANT_PAYMENT_STORE;
    const object = binding.get(binding.idFromName('merchant-payments:v1:' + store));
    const view = url.searchParams.get('view');
    if (request.method === 'GET' && view === 'receipt-summary') {
      if (!linePayStageAllowed(env, store) || !env.CHAOXI_STAGE_ATTEMPTS?.getByName) return failure('access_denied', 403);
      const period = taipeiReceiptDay();
      const [cash, electronic] = await Promise.all([
        env.CHAOXI_STAGE_ATTEMPTS.getByName('chaoxi-cash-test-v1').listMerchantCashReceipts(period),
        object.fetch(new Request('https://merchant-payments.internal/receipt-summary/' + store, {
          method: 'POST', body: JSON.stringify(period)
        }))
      ]);
      if (!electronic.ok) return failure('module_unavailable', 503);
      return json(summarizeStageReceipts(period, cash, await electronic.json()));
    }
    if (request.method === 'GET' && view === 'receipts') {
      if (!linePayStageAllowed(env, store) || !env.CHAOXI_STAGE_ATTEMPTS?.getByName) return failure('access_denied', 403);
      const attempts = env.CHAOXI_STAGE_ATTEMPTS;
      const range = url.searchParams.get('range');
      const period = range === null ? undefined : stageReceiptPeriod(range);
      const before = url.searchParams.get('before');
      if ((range !== null && !period) || (before !== null && (!period ||
          !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z\|[a-z0-9-]{1,100}$/i.test(before))))
        return failure('invalid_settings', 422);
      const [wallet, cash, line] = await Promise.all([
        listStageSimulationReceipts(attempts, null, period),
        attempts.getByName('chaoxi-cash-test-v1').listMerchantCashReceipts(period),
        object.fetch(new Request('https://merchant-payments.internal/receipts/' + store,
          period ? { method: 'POST', body: JSON.stringify(period) } : undefined))
      ]);
      if (!line.ok) return failure('module_unavailable', 503);
      const { orders, bank, firstBank = [], ecpay = [] } = await line.json();
      const encode = (order, source, method) => ({
        orderId: order.orderId, source, method, amount: order.amount, status: order.status,
        createdAt: new Date(order.createdAt).toISOString(),
        ...(order.completedAt || order.confirmedAt || order.verifiedAt ?
          { transactionAt: new Date(order.completedAt || order.confirmedAt || order.verifiedAt).toISOString() } : {}),
        ...(Number.isInteger(order.kitchenStep) ? { kitchenStep: order.kitchenStep } : {}),
        items: order.items.map(({ label, option, quantity, unitTwd, bundleItems, toppings, serving, complimentary, note, instructions }) => ({
          label, option, quantity, unitTwd, ...(bundleItems ? { bundleItems } : {}), ...(toppings?.length ? { toppings } : {}),
          ...(serving ? { serving } : {}), ...(complimentary ? { complimentary: true } : {}),
          ...(note ? { note } : {}), ...(instructions?.length ? { instructions } : {})
        })),
        ...(order.note ? { note: order.note } : {}),
        ...(order.coupon ? { coupon: order.coupon } : {}),
        ...(order.ticket ? { ticket: order.ticket } : {}),
        ...(order.transactionId ? { transactionId: order.transactionId } : {}),
        ...(Number.isSafeInteger(order.refundAmount) && order.refundAmount > 0 ? { refundAmount: order.refundAmount } : {}),
        ...(Number.isSafeInteger(order.refundedAt) ? { refundedAt: new Date(order.refundedAt).toISOString() } : {}),
        ...(order.returnCode ? { returnCode: order.returnCode } : {}),
        ...(order.apiResults ? { apiResults: order.apiResults } : {}),
        ...(order.fulfillment?.mode==='delivery'?{fulfillment:order.fulfillment}:{}),
        ...(order.fulfillment?.table ? { table: order.fulfillment.table } : {}),
        fulfillmentMode: order.fulfillment?.mode || 'pickup'
      });
      const key = order => order.createdAt + '|' + order.orderId;
      const ordersInRange = [
        ...wallet.map(order => encode(order, 'simulation', order.method)),
        ...cash.map(order => encode(order, 'cash_test', 'cash')),
        ...orders.map(order => encode(order, 'line_pay_sandbox', 'line_pay')),
        ...bank.map(order => encode(order, 'sinopac_sandbox', order.method)),
        ...firstBank.map(order => encode(order, 'first_bank_sandbox', 'twqr')),
        ...ecpay.map(order => encode(order, 'ecpay_twqr_sandbox', 'twqr'))
      ].filter(order => !before || key(order) < before)
        .sort((a, b) => key(a) === key(b) ? 0 : key(a) < key(b) ? 1 : -1);
      const receipts = ordersInRange.slice(0, 100);
      return json({ receipts, ...(period ? { next: ordersInRange.length > 100 ? key(receipts.at(-1)) : null } : {}) });
    }
    return await object.fetch(new Request('https://merchant-payments.internal/' + store, {
      method: request.method, body: body ? JSON.stringify(body) : undefined
    }));
  } catch {
    return failure('module_unavailable', 503);
  }
}

async function handleSinopacRequest(request, env, url) {
  if (!sinopacSandboxAllowed(env) || url.origin !== env.MERCHANT_PAYMENT_ORIGIN ||
      typeof env.MERCHANT_PAYMENT_STORE?.idFromName !== 'function') return failure('module_unavailable', 503);
  const [action, callbackStore, callbackId, ...extra] = url.pathname.slice(sandboxPath.length + 1).split('/');
  const callback = action === 'return' || action === 'notify';
  const origin = request.headers.get('Origin');
  let store, input;
  try {
    if (callback) {
      if (!storeIdPattern.test(callbackStore || '') || !/^[a-f0-9-]{36}$/.test(callbackId || '') || extra.length)
        return failure('not_found', 404);
      if (!(request.method === 'POST' || action === 'return' && request.method === 'GET'))
        return failure('method_not_allowed', 405);
      store = callbackStore;
      input = { callbackId, data: request.method === 'GET' ? null : await readBody(request, { form: action === 'return' }) };
    } else {
      if (callbackStore !== undefined || !['config', 'events', 'setup', 'run', 'quick-test'].includes(action)) return failure('not_found', 404);
      const read = action === 'config' || action === 'events';
      if (request.method !== (read ? 'GET' : 'POST')) return failure('method_not_allowed', 405);
      if (origin && origin !== url.origin || request.headers.get('Sec-Fetch-Site') === 'cross-site' || !read && origin !== url.origin)
        return failure('access_denied', 403);
      store = await authorizeStore(request, env);
      if (typeof store !== 'string') return store;
      input = read ? null : await readBody(request, { maxBytes: 32 * 1024 });
    }
  } catch {
    return failure('invalid_settings', 422);
  }
  try { return await adminAccessRequest(env, store, 'sinopac-console/' + action, input); }
  catch { return failure('module_unavailable', 503); }
}

export class MerchantPaymentStore {
  constructor(state, env) {
    this.storage = state.storage;
    this.env = env;
    this.tail = Promise.resolve();
  }

  fetch(request) {
    // A single store may receive clicks from different devices at the same time.
    const result = this.tail.then(() => this.handle(request));
    this.tail = result.catch(() => {});
    return result;
  }

  async handle(request) {
    const path = new URL(request.url).pathname;
    const id = path.split('/').at(-1);
    const sessionAction = path.split('/')[1];
    if(sessionAction==='line-kitchen-list')return json({orders:[...listLinePayKitchenOrders(this.storage),
      ...listSinopacKitchenOrders(this.storage),...listFirstBankKitchenOrders(this.storage),
      ...await listEcpayKitchenOrders(this.storage)]});
    if(sessionAction==='line-kitchen-progress'){
      const {orderId,expectedStep}=await request.json();
      if(typeof orderId!=='string'||!(/^(?:CX|SP)-[a-f0-9-]{36}$/.test(orderId)||/^FB[A-F0-9]{18}$/.test(orderId)||/^JE\d{8}[A-F0-9]{10}$/.test(orderId))||
        !Number.isInteger(expectedStep)||expectedStep<0||expectedStep>3)return failure('invalid_cash_order',422);
      if(orderId.startsWith('CX-'))return advanceLinePayKitchenOrder(this.storage,orderId,expectedStep);
      if(orderId.startsWith('SP-'))return advanceSinopacKitchenOrder(this.storage,orderId,expectedStep);
      if(orderId.startsWith('JE'))return advanceEcpayKitchenOrder(this.storage,orderId,expectedStep);
      return advanceFirstBankKitchenOrder(this.storage,orderId,expectedStep);
    }
    if (['start-admin-session', 'check-admin-session', 'remove-admin-session'].includes(sessionAction)) {
      if (request.method !== 'POST') return failure('method_not_allowed', 405);
      const { token, passcode, previous } = await request.json();
      if (sessionAction === 'remove-admin-session') {
        if (sessionTokenPattern.test(token || '')) await this.storage.delete(sessionKey(token));
        return new Response(null, { status: 204, headers });
      }
      const record = customPasswordAllowed(this.env, id) ? await this.storage.get(adminPasswordKey) : null;
      const admins = JSON.parse(this.env.MERCHANT_PAYMENT_ADMINS || '{}');
      // The credential generation changes after a password reset or a rotated legacy credential.
      const generation = record?.salt || JSON.stringify([Object.hasOwn(admins, id) ? admins[id] : null,
        linePayStageAllowed(this.env, id) ? this.env.CHAOXI_STAGE_PAYMENT_ADMIN_CODE_HASH : null]);
      if (sessionAction === 'check-admin-session') {
        const saved = sessionTokenPattern.test(token || '') && await this.storage.get(sessionKey(token));
        return saved && saved === sessionProof(token, generation) ? new Response(null, { status: 204, headers }) : failure('access_denied', 401);
      }
      const valid = record ? await matchesStoredPassword(passcode, record) : legacyPasswordMatches(passcode, this.env, id);
      if (!valid) return failure('access_denied', 401);
      const next = randomBytes(32).toString('hex');
      await this.storage.put(sessionKey(next), sessionProof(next, generation));
      if (sessionTokenPattern.test(previous || '')) await this.storage.delete(sessionKey(previous));
      return json({ token: next });
    }
    const changePassword = path.startsWith('/change-admin-password/');
    if (changePassword || path.startsWith('/authorize-admin/')) {
      if (!customPasswordAllowed(this.env, id) || request.method !== 'POST') return failure('password_unavailable', 404);
      const record = await this.storage.get(adminPasswordKey);
      const body = await request.json();
      const current = changePassword ? body.current : body.token;
      const valid = record ? await matchesStoredPassword(current, record) : legacyPasswordMatches(current, this.env, id);
      if (!changePassword) return valid ? new Response(null, { status: 204, headers }) : failure('access_denied', 401);
      const recovery = activeRecoveryHash(this.env.CHAOXI_STAGE_PAYMENT_ADMIN_RECOVERY, record);
      if (!valid && !matchesLegacyPassword(current, recovery)) return failure('access_denied', 401);
      if (current === body.password) return failure('password_unchanged', 422);
      await this.storage.put(adminPasswordKey, await newPasswordRecord(body.password, recovery ?? record?.usedRecoveryHash ?? null));
      return json({ changed: true });
    }
    const state = await this.storage.get('settings') || blank();
    if (path.startsWith('/sinopac-console/')) {
      if (request.method !== 'POST') return failure('method_not_allowed', 405);
      try {
        return await handleSinopacStore({ storage: this.storage, env: this.env, store: id,
          action: path.split('/')[2], input: await request.json(),
          seal: value => vault(this.env, id, value, false, 'sinopac'),
          open: value => vault(this.env, id, value, true, 'sinopac')
        });
      } catch (error) {
        return error instanceof PaymentError ? json({ error: error.message }, error.status) :
          failure('module_unavailable', 503);
      }
    }
    if (path.startsWith('/receipts/')) {
      if (!linePayStageAllowed(this.env, id) || !['GET', 'POST'].includes(request.method)) return failure('access_denied', 403);
      const period = request.method === 'POST' ? await request.json() : undefined;
      return json({ orders: listLinePayStageReceipts(this.storage, null, period),
        bank: listSinopacStageReceipts(this.storage, null, period), firstBank: listFirstBankReceipts(this.storage, null, period),
        ecpay:await listEcpayStageReceipts(this.storage,null,period) });
    }
    if (path.startsWith('/receipt-summary/')) {
      if (!linePayStageAllowed(this.env, id) || request.method !== 'POST') return failure('access_denied', 403);
      const period = await request.json();
      return json([
        ...listLinePayStageReceipts(this.storage, null, period),
        ...listSinopacStageReceipts(this.storage, null, period),
        ...listFirstBankReceipts(this.storage, null, period),
        ...await listEcpayStageReceipts(this.storage,null,period)
      ].map(({ amount, status }) => ({ amount, status })));
    }
    if (path.startsWith('/buyer-receipts/')) {
      if (!linePayStageAllowed(this.env,id)||request.method!=='POST')return failure('access_denied',403);
      const actors=await request.json();
      const actor=provider=>Object.hasOwn(actors,provider)&&/^[a-f0-9]{64}$/.test(actors[provider])?actors[provider]:null;
      const line=actor('line'),bank=actor('sinopac'),first=actor('firstBank'),ecpay=actor('ecpay');
      return json({stage:true,orders:[
        ...(line?listLinePayStageReceipts(this.storage,line).map(order=>({...order,source:'line_pay_sandbox',method:'line_pay'})):[]),
        ...(bank?listSinopacStageReceipts(this.storage,bank).map(order=>({...order,source:'sinopac_sandbox'})):[]),
        ...(first?listFirstBankReceipts(this.storage,first).map(order=>({...order,source:'first_bank_sandbox'})):[]),
        ...(ecpay?(await listEcpayStageReceipts(this.storage,ecpay)).map(order=>({...order,source:'ecpay_twqr_sandbox'})):[])
      ]});
    }
    if (path.startsWith('/firstbank/')) {
      if (!linePayStageAllowed(this.env, id) || request.method !== 'POST') return failure('access_denied', 403);
      return handleFirstBankOrder(this.storage, this.env, await request.json());
    }
    if (path.startsWith('/ecpay-twqr/')) {
      if (!linePayStageAllowed(this.env,id) || request.method!=='POST') return failure('access_denied',403);
      return handleEcpayTwqrOrder(this.storage,this.env,await request.json());
    }
    if(path.startsWith('/invoice-readiness/')){
      if(!linePayStageAllowed(this.env,id)||request.method!=='POST')return failure('access_denied',403);
      const records=await this.storage.list({prefix:'ecpay-twqr:',limit:100});
      const orders=[...records.values()].filter(order=>order.cartOrder===true)
        .sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).slice(0,20)
        .map(order=>({orderNo:order.orderNo,amount:order.amount,paymentStatus:order.status,
          invoiceStatus:'not_issued_sandbox',carrierMasked:order.invoiceCarrier?'/••••'+order.invoiceCarrier.slice(-3):'',
          createdAt:order.createdAt}));
      return json({store:id,mode:'direct_turnkey',issuanceEnabled:false,
        prerequisites:{merchantEInvoiceQualification:'awaiting_merchant',invoiceNumberRange:'awaiting_merchant',
          turnkeyRegistration:'awaiting_merchant',transmissionCredentials:'not_configured',
          officialTransmissionSpec:'awaiting_confirmation'},orders});
    }
    if (path.startsWith('/sinopac/')) {
      if (!linePayStageAllowed(this.env, id) || request.method !== 'POST') return failure('access_denied', 403);
      return handleSinopacStageOrder(this.storage, this.env, await request.json());
    }
    if (path.startsWith('/stage/')) {
      if (!linePayStageAllowed(this.env, id) || request.method !== 'POST') return failure('module_unavailable', 503);
      return handleLinePayStageOrder(this.storage, state.line_pay, value => vault(this.env, id, value, true), await request.json(), this.env);
    }
    if (path.startsWith('/line-refund/')) {
      if (!linePayStageAllowed(this.env, id) || request.method !== 'POST') return failure('module_unavailable', 503);
      return handleLinePayStageRefund(this.storage, state.line_pay, value => vault(this.env, id, value, true), await request.json());
    }
    if (request.method === 'GET') return json(snapshot(id, state, this.env));
    const { action, provider, channelId, channelSecret, replace } = await request.json();
    const item = state[provider];
    if (action === 'configure') {
      if (provider === 'line_pay') {
        if (item.sandbox?.status === 'pending' && replace !== true) return failure('finish_pending_test', 409);
        if (typeof channelId !== 'string' || !/^\d{5,32}$/.test(channelId) ||
            typeof channelSecret !== 'string' || !/^[!-~]{16,160}$/.test(channelSecret))
          return failure('invalid_credentials', 422);
        state[provider] = { configured: true, credentials: vault(this.env, id, { channelId, channelSecret }) };
      } else {
        item.configured = true;
      }
    } else if (action === 'enableStage' || action === 'disableStage') {
      if (provider !== 'line_pay' || !linePayStageAllowed(this.env, id)) return failure('module_unavailable', 503);
      if (action === 'enableStage' && item.sandbox?.status !== 'verified') return failure('verify_sandbox_first', 409);
      item.stageEnabled = action === 'enableStage';
    } else if (action === 'disable') {
      item.enabled = false;
    } else if (!item.configured) {
      return failure('configure_first', 409);
    } else if (action === 'internal') {
      item.internalTest = { id: randomUUID(), at: new Date().toISOString() };
    } else if (!item.internalTest) {
      return failure('internal_test_first', 409);
    } else if (action === 'activate') {
      if (provider !== 'cash') return failure('live_provider_unavailable', 409);
      item.enabled = true;
    } else if (provider !== 'line_pay') {
      return failure('invalid_settings', 422);
    } else if (this.env.MERCHANT_PAYMENT_INTERNAL_ONLY === 'true') {
      return failure('internal_preview_only', 409);
    } else if (action === 'startSandbox') {
      if (item.sandbox?.status === 'pending' && replace !== true) return failure('finish_pending_test', 409);
      const order = { id: 'test-' + randomUUID(), amount: 10 };
      const testTrace = { action, at: new Date().toISOString(), orderId: order.id, calls: [] };
      item.testTrace = testTrace;
      try {
        const credentials = vault(this.env, id, item.credentials, true);
        const result = await requestSandbox(credentials, order, this.env.MERCHANT_PAYMENT_ORIGIN + adminPage,
          { trace: call => testTrace.calls.push(call) });
        item.sandbox = { ...order, ...result, status: 'pending' };
        item.stageEnabled = false;
        testTrace.status = 'pending';
        item.testRequestTrace = testTrace;
      } catch (e) {
        testTrace.status = 'request_failed';
        await this.storage.put('settings', state);
        return json({ error: 'sandbox_request_failed', returnCode: e.returnCode, testTrace }, 502);
      }
    } else if (action === 'checkSandbox') {
      if (!item.sandbox || item.sandbox.status !== 'pending') return failure('sandbox_test_first', 409);
      const testTrace = { action, at: new Date().toISOString(), orderId: item.sandbox.id,
        transactionId: item.sandbox.transactionId, calls: [] };
      item.testTrace = testTrace;
      try {
        const credentials = vault(this.env, id, item.credentials, true);
        const status = await checkSandbox(credentials, item.sandbox, { trace: call => testTrace.calls.push(call) });
        item.sandbox.status = status;
        if (status !== 'pending') delete item.sandbox.paymentUrl;
        testTrace.status = status;
      } catch (e) {
        testTrace.status = 'check_failed';
        await this.storage.put('settings', state);
        return json({ error: 'sandbox_check_failed', returnCode: e.returnCode, testTrace }, 502);
      }
    }
    await this.storage.put('settings', state);
    return json(snapshot(id, await this.storage.get('settings'), this.env));
  }
}

export default {
  async fetch(request, env) {
    const response = await handlePaymentOnboarding(request, env);
    if (response) return response;
    return env.ASSETS.fetch(request);
  }
};

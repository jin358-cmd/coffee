import { createCipheriv, createDecipheriv, createHash, timingSafeEqual } from 'node:crypto';
import apple from './sinopac/methods/apple.mjs';
import { sinopacOnlineMethods } from './sinopac/methods/index.mjs';
import { sandboxPaymentLink, walletSandboxOrigins } from './sinopac/methods/protocol.mjs';

// funBIZ API V2.6, sections 4, 5, 8.1, 8.4 and 10.2.
const api = 'https://apisbx.sinopac.com/funBIZ-Sbx/QPay.WebAPI/api/';
const twqr = {
  type: 'A',
  matches: row => row?.PayType === 'A',
  query: orderNo => ({ service: 'OrderQuery', body: { OrderNo: orderNo } }),
  link: row => sandboxPaymentLink(row.QRCodeURL),
  paymentStatus: row => row.PayStatus
};
const variants = Object.freeze({ apple_pay: apple, twqr, ...sinopacOnlineMethods });

export function sinopacStageCheckoutEnabled(env = {}, method) {
  if (!Object.hasOwn(variants, method)) return false;
  if (method === 'apple_pay') return env.SINOPAC_STAGE_APPLE_PAY_ENABLED === 'true';
  if (method === 'twqr') return env.SINOPAC_STAGE_TWQR_ENABLED === 'true';
  return env.SINOPAC_STAGE_ONLINE_METHODS?.split(',').map(id => id.trim()).includes(method) === true;
}

export function sinopacStageCapabilities(env) {
  return Object.fromEntries(Object.keys(variants)
    .filter(method => ['apple_pay', 'twqr'].includes(method) || sinopacStageCheckoutEnabled(env, method))
    .map(method => [method, !!sinopacStageConfig(env, method)]));
}
const hex = /^[0-9a-f]+$/i;
const sha256 = value => createHash('sha256').update(value, 'utf8').digest('hex').toUpperCase();
const iv = nonce => sha256(nonce).slice(-16);
const codeOf = data => typeof data?.Description === 'string' ?
  /^[A-Z]\d{4}/.exec(data.Description)?.[0] : undefined;
const bankError = (reason, phase, details = {}) => Object.assign(new Error(reason), { phase, ...details });

export function sinopacStageConfig(env, method) {
  if (!sinopacStageCheckoutEnabled(env, method)) return null;
  const { SINOPAC_STAGE_SHOP_NO: shop, SINOPAC_STAGE_X_KEY_ID: xKey, SINOPAC_STAGE_HASH_KEYS: rawKeys } = env;
  try {
    const keys = JSON.parse(rawKeys);
    if (!/^[A-Z0-9_-]{1,20}$/i.test(shop || '') || typeof xKey !== 'string' ||
        !/^[!-~]{1,256}$/.test(xKey) || !Array.isArray(keys) || keys.length !== 4 ||
        keys.some(key => typeof key !== 'string' || !/^[0-9a-f]{16}$/i.test(key))) return null;
    const xor = (a, b) => (BigInt('0x' + a) ^ BigInt('0x' + b)).toString(16).padStart(16, '0');
    return { shop, xKey, hashId: (xor(keys[0], keys[1]) + xor(keys[2], keys[3])).toUpperCase(),
      walletOrigins: variants[method].type === 'W' ? walletSandboxOrigins(env, variants[method].sub) : [] };
  } catch {
    return null;
  }
}

function signature(message, nonce, hashId) {
  const fields = Object.entries(message).filter(([, value]) =>
    typeof value === 'number' || typeof value === 'string' && value.trim() !== '');
  fields.sort(([a], [b]) => {
    const x = a.toLowerCase(), y = b.toLowerCase();
    return x < y ? -1 : x > y ? 1 : 0;
  });
  return sha256(fields.map(([key, value]) => key + '=' + String(value).trim()).join('&') + nonce + hashId);
}

async function post(path, body, xKey, phase) {
  let response;
  try {
    response = await fetch(api + path, {
      // Keep the bank credentials on the Sandbox host without requiring fetch_redirect_error.
      method: 'POST', redirect: 'manual',
      headers: { 'Content-Type': 'application/json', 'X-KEYID': xKey },
      body: JSON.stringify(body), signal: AbortSignal.timeout(10000)
    });
  } catch {
    throw bankError('sinopac_network_error', phase);
  }
  if (!response.ok) throw bankError('sinopac_http_error', phase, { httpStatus: response.status });
  try { return await response.json(); }
  catch { throw bankError('sinopac_reply_invalid', phase); }
}

async function call(config, service, message) {
  const { shop, xKey, hashId } = config;
  // The bank requires both calls to use the same approved outbound IP.
  const getNonce=()=>post('Nonce',{ShopNo:shop},xKey,'nonce');
  let nonceReply;
  try { nonceReply=await getNonce(); }
  catch(error){
    // A Nonce request cannot create an order. Retry transient failures before sending OrderCreate.
    if(error.message!=='sinopac_network_error'&&!(error.httpStatus>=500&&error.httpStatus<=599))throw error;
    nonceReply=await getNonce();
  }
  const nonce = nonceReply?.Nonce;
  if (typeof nonce !== 'string' || !/^[!-~]{16,512}$/.test(nonce))
    throw bankError('sinopac_nonce_invalid', 'nonce', {returnCode:codeOf(nonceReply)});
  const cipher = createCipheriv('aes-256-cbc', hashId, iv(nonce));
  const encrypted = Buffer.concat([cipher.update(Buffer.from(JSON.stringify(message), 'utf8')), cipher.final()]).toString('hex').toUpperCase();
  const phase = service === 'OrderCreate' ? 'create' : 'query';
  const reply = await post('Order', { Version: '1.0.0', ShopNo: shop, APIService: service,
    Sign: signature(message, nonce, hashId), Nonce: nonce, Message: encrypted }, xKey, phase);
  if (reply?.ShopNo !== shop || reply.APIService !== service ||
      typeof reply.Nonce !== 'string' || !/^[!-~]{16,512}$/.test(reply.Nonce) ||
      typeof reply.Sign !== 'string' || !/^[0-9a-f]{64}$/i.test(reply.Sign) ||
      typeof reply.Message !== 'string' || reply.Message.length % 32 || !hex.test(reply.Message))
    throw bankError('sinopac_reply_invalid', phase);
  let result;
  try {
    const decipher = createDecipheriv('aes-256-cbc', hashId, iv(reply.Nonce));
    result = JSON.parse(Buffer.concat([decipher.update(Buffer.from(reply.Message, 'hex')), decipher.final()]).toString('utf8'));
  } catch {
    throw bankError('sinopac_decrypt_error', phase);
  }
  if (!result || typeof result !== 'object' || Array.isArray(result) ||
      !timingSafeEqual(Buffer.from(reply.Sign, 'hex'), Buffer.from(signature(result, reply.Nonce, hashId), 'hex')))
    throw bankError('sinopac_signature_invalid', phase);
  if (result.ShopNo !== config.shop) throw bankError('sinopac_order_mismatch', phase);
  if (result.Status !== 'S') throw bankError('sinopac_rejected', phase, { returnCode: codeOf(result) });
  return result;
}

const validTransaction = value => typeof value === 'string' && /^[A-Z0-9_-]{1,20}$/i.test(value);

function checkoutLink(adapter, row, config) {
  const link = adapter.link(row, config.walletOrigins);
  if (link) return adapter === twqr ? { qrUrl: link } : { paymentUrl: link };
  return {};
}

export async function createSinopacOrder(config, order, URLs) {
  const adapter = variants[order.method];
  const amount = order.amount * 100;
  if (!adapter || !Number.isSafeInteger(amount) || amount < 100 || amount > (adapter === twqr ? 3_000_000 : 999_999_900))
    throw new Error('sinopac_amount_invalid');
  const date = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(new Date(order.createdAt)).replaceAll('-', '');
  const methodParams = adapter === twqr ? {
    PayType: 'A', QRCodeStatus: 'Y', QRCodeSize: 350, ATMParam: { ExpireDate: date }
  } : adapter.create();
  if (adapter.type === 'M') methodParams.MobileParam.ExpMinutes = 10;
  const result = await call(config, 'OrderCreate', {
    ShopNo: config.shop, OrderNo: order.orderId, Amount: amount, CurrencyID: 'TWD',
    PrdtName: '嘉恩咖啡測試訂單', ReturnURL: URLs.returnUrl, BackendURL: URLs.notifyUrl, ...methodParams
  });
  if (result.OrderNo !== order.orderId || Number(result.Amount) !== amount ||
      !adapter.matches(result) || !validTransaction(result.TSNo))
    throw bankError('sinopac_order_mismatch', 'create', { returnCode: codeOf(result) });
  const link = checkoutLink(adapter, result, config);
  if (!link.paymentUrl && !link.qrUrl) {
    const raw = adapter === twqr ? result.QRCodeURL : adapter.rawLink(result);
    throw bankError(raw ? 'sinopac_link_invalid' : 'sinopac_link_missing', 'payment_link', {
      returnCode: codeOf(result), transactionId: result.TSNo
    });
  }
  return { transactionId: result.TSNo, ...link, returnCode: codeOf(result) };
}

export async function querySinopacOrder(config, order) {
  const adapter = variants[order.method];
  const { service, body } = adapter.query(order.orderId);
  const payload = adapter === apple ? { OrderNo: body.OrderNo } : body;
  const result = await call(config, service, { ...payload, ShopNo: config.shop });
  const lines = Array.isArray(result.OrderList) ? result.OrderList : [];
  const row = lines.find(item => item?.OrderNo === order.orderId && validTransaction(item.TSNo) &&
    (!order.transactionId || item.TSNo === order.transactionId) &&
    adapter.matches(item, { query: true }) && Number(item.Amount) === order.amount * 100);
  if (!row) throw new Error('sinopac_order_mismatch');
  const code = adapter.paymentStatus(row);
  const type = adapter.type;
  let status;
  if (type === 'W') {
    status = code === 'F' ? 'failed' :
      code === 'S' || /^\d{12}$/.test(String(row.PayDate ?? '')) ? 'verified' : 'pending';
  } else {
    const states = {
      ['1' + type + '200']: 'pending', ['1' + type + '250']: 'expired',
      ['1' + type + '400']: 'verified', ['1' + type + '900']: 'verified',
      ...(type !== 'A' ? { ['1' + type + '350']: 'canceled', ['1' + type + '351']: 'canceled' } : {}),
      ...(type === 'C' ? { '1C300': 'authorized' } : {})
    };
    if (!Object.hasOwn(states, code)) throw new Error('sinopac_status_unknown');
    status = states[code];
  }
  return {
    status, returnCode: /^(?:[SF]|1[ACMW]\d{3})$/.test(code || '') ? code : codeOf(result),
    ...(!order.transactionId ? { transactionId: row.TSNo } : {}),
    ...(status === 'pending' && !order.paymentUrl && !order.qrUrl ? checkoutLink(adapter, row, config) : {})
  };
}

export async function verifySinopacNotification(config, order, payToken) {
  const result = await call(config, 'OrderPayQuery', { ShopNo: config.shop, PayToken: payToken });
  const event = result.TSResultContent;
  if (result.ShopNo !== config.shop || result.PayToken !== payToken ||
      event?.APType !== 'PayOut' || event.ShopNo !== config.shop || event.OrderNo !== order.orderId ||
      event.TSNo !== order.transactionId || !variants[order.method].matches(event, { query: true }) ||
      Number(event.Amount) !== order.amount * 100 || !['S', 'F'].includes(event.Status))
    throw new Error('sinopac_notification_mismatch');
}

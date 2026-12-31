import { createHmac, randomUUID } from 'node:crypto';

const sandbox = 'https://sandbox-api-pay.line.me';

export function lineAuthorization(secret, path, payload, nonce) {
  return createHmac('sha256', secret).update(secret + path + payload + nonce).digest('base64');
}

async function call(credentials, path, body, query = '', trace) {
  const nonce = randomUUID();
  const payload = body ? JSON.stringify(body) : query;
  const method = body ? 'POST' : 'GET';
  let response, result;
  try {
    response = await fetch(sandbox + path + (query ? '?' + query : ''), {
      method,
      redirect: 'manual',
      headers: {
        'Content-Type': 'application/json',
        'X-LINE-ChannelId': credentials.channelId,
        'X-LINE-Authorization-Nonce': nonce,
        'X-LINE-Authorization': lineAuthorization(credentials.channelSecret, path, payload, nonce)
      },
      body: body ? payload : undefined,
      signal: AbortSignal.timeout(40_000)
    });
    if (!response.ok) throw new Error('provider_unavailable');
    result = JSON.parse(await response.text(), (key, value, context) => {
      if (!['transactionId','refundTransactionId'].includes(key) || typeof value !== 'number') return value;
      if (context?.source && /^\d+$/.test(context.source)) return context.source;
      if (Number.isSafeInteger(value)) return String(value);
      throw new Error('unsafe_transaction_id');
    });
    return result;
  } finally {
    if (trace) trace({
      request: { method, path, ...(body ? { body: {
        amount: body.amount, currency: body.currency, ...(body.orderId ? { orderId: body.orderId } : {})
      } } : {}), ...(query ? { query } : {}) },
      response: {
        ...(response ? { httpStatus: response.status } : { networkError: true }),
        ...(typeof result?.returnCode === 'string' && /^\d{4}$/.test(result.returnCode) ? { returnCode: result.returnCode } : {}),
        ...(typeof result?.info?.transactionId === 'string' && /^\d{19}$/.test(result.info.transactionId) ? { transactionId: result.info.transactionId } : {})
      }
    });
  }
}

function rejected(result, message) {
  const error = new Error(message);
  if (/^\d{4}$/.test(result?.returnCode)) error.returnCode = result.returnCode;
  return error;
}

export async function requestSandbox(credentials, order, redirects, { trace } = {}) {
  const products = order.items?.map(item => ({
    id: item.id, name: item.label + '／' + item.option, quantity: item.quantity, price: item.unitTwd
  })) || [{ name: '金流模組測試訂單', quantity: 1, price: order.amount }];
  const redirectUrls = typeof redirects === 'string' ? { confirmUrl: redirects, cancelUrl: redirects } : redirects;
  const result = await call(credentials, '/v4/payments/request', {
    amount: order.amount, currency: 'TWD', orderId: order.id,
    packages: [{ id: 'test', amount: order.amount, products }],
    redirectUrls
  }, '', trace);
  const transactionId = result.info?.transactionId;
  if (result.returnCode !== '0000' || typeof transactionId !== 'string' || !/^\d{19}$/.test(transactionId))
    throw rejected(result, 'provider_rejected');
  const url = new URL(result.info.paymentUrl.web);
  if (url.origin !== 'https://sandbox-web-pay.line.me' || url.username || url.password)
    throw new Error('unexpected_payment_url');
  const app = result.info.paymentUrl.app;
  const paymentAppUrl = redirectUrls.confirmUrlType === 'NONE' && typeof app === 'string' &&
    /^line:\/\/pay\/payment\/[A-Za-z0-9_-]+={0,2}$/.test(app) ? app : undefined;
  return { transactionId, paymentUrl: url.href, ...(paymentAppUrl ? { paymentAppUrl } : {}) };
}

function matchingPayment(info, order) {
  return info?.orderId === order.id && info.transactionId === order.transactionId &&
    Array.isArray(info.payInfo) && info.payInfo.length > 0 &&
    info.payInfo.every(part => Number.isSafeInteger(part.amount) && part.amount >= 0) &&
    info.payInfo.reduce((sum, part) => sum + part.amount, 0) === order.amount &&
    (!info.currency || info.currency === 'TWD');
}

export async function checkSandbox(credentials, order, { confirm = true, trace } = {}) {
  const tx = order.transactionId;
  const check = await call(credentials, '/v4/payments/requests/' + tx + '/check', undefined, '', trace);
  if (check.returnCode === '0000' || check.returnCode === '1145') return 'pending';
  if (check.returnCode === '0121') return 'canceled';
  if (check.returnCode === '0122') return 'failed';
  if (check.returnCode === '0110' && !confirm) return 'pending';
  let confirmed;
  if (check.returnCode === '0110') {
    confirmed = await call(credentials, '/v4/payments/' + tx + '/confirm', { amount: order.amount, currency: 'TWD' }, '', trace);
    if (confirmed.returnCode === '0000' && matchingPayment(confirmed.info, order)) return 'verified';
  }
  if (['0110', '0123'].includes(check.returnCode)) {
    const query = new URLSearchParams({ transactionId: tx, orderId: order.id }).toString();
    const details = await call(credentials, '/v4/payments', undefined, query, trace);
    if (details.returnCode === '0000' && Array.isArray(details.info) &&
        details.info.some(item => matchingPayment(item, order))) return 'verified';
  }
  throw rejected(confirmed?.returnCode !== '0000' && confirmed ? confirmed : check, 'provider_not_verified');
}

export async function refundSandbox(credentials, order, { trace } = {}) {
  if (!/^\d{19}$/.test(order.transactionId || '') || !Number.isSafeInteger(order.amount) || order.amount < 1)
    throw new Error('invalid_refund_order');
  const response = await call(credentials, '/v4/payments/' + order.transactionId + '/refund',
    { refundAmount: order.amount }, '', trace);
  if (response.returnCode !== '0000') throw rejected(response, 'provider_refund_rejected');
  if (response.info?.refundAmount !== undefined && response.info.refundAmount !== order.amount)
    throw new Error('refund_amount_mismatch');
  return { refundAmount: order.amount,
    ...(typeof response.info?.refundTransactionId === 'string' && /^\d{19}$/.test(response.info.refundTransactionId) ?
      { refundTransactionId: response.info.refundTransactionId } : {}) };
}

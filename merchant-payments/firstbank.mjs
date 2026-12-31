import { createHash, timingSafeEqual } from 'node:crypto';
import { isIPv4 } from 'node:net';
import { stageOrigin } from '../stage-origin.mjs';

export const firstBankOrigin = 'https://tpay.firstbank.com.tw';
export const firstBankPath = '/api/payments/firstbank-stage';
export const firstBankOrderId = /^FB[A-F0-9]{18}$/;
const processUrl = firstBankOrigin + '/PayServerOnline/OrderProcessOnline';
const reportUrl = firstBankOrigin + '/PayServerOnline/ReportProcessOnline';
const hashPattern = /^[a-f0-9]{64}$/i;

export function firstBankConfig(env, { existing = false } = {}) {
  const { FIRST_BANK_STAGE_PLATFORM_ID: platform, FIRST_BANK_STAGE_HASH_KEY: key,
    FIRST_BANK_STAGE_PAY_TYPE: payType, FIRST_BANK_STAGE_ENABLED: enabled } = env;
  if ((!existing && enabled !== 'true') || payType !== 'TWPAY' || !/^[a-z0-9_-]{1,40}$/i.test(platform || '') ||
      !/^[!-~]{16,128}$/.test(key || '')) return null;
  return { platform, key, payType, origin: stageOrigin(env) };
}

export function firstBankHash(fields, key) {
  const parts = Object.keys(fields).sort()
    .filter(name => name !== 'HashKey' && fields[name] !== '' && fields[name] != null)
    .map(name => name + '=' + fields[name]);
  return createHash('sha256').update(key + parts.join('&'), 'utf8').digest('hex').toUpperCase();
}

export function firstBankVerified(fields, key) {
  if (!fields || typeof fields.HashKey !== 'string' || !hashPattern.test(fields.HashKey) ||
      Object.values(fields).some(value => !['string', 'number'].includes(typeof value) && value !== null)) return false;
  return timingSafeEqual(Buffer.from(fields.HashKey, 'hex'), Buffer.from(firstBankHash(fields, key), 'hex'));
}

const taipeiTime = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
});
function formatTaipeiTime(time) {
  const p = Object.fromEntries(taipeiTime.formatToParts(time).map(({ type, value }) => [type, value]));
  return p.year + '/' + p.month + '/' + p.day + ' ' + p.hour + ':' + p.minute + ':' + p.second;
}

export function firstBankCheckout(config, order, ip) {
  if (!isIPv4(ip)) throw new Error('first_bank_ipv4_required');
  const time = formatTaipeiTime(order.createdAt);
  const returnUrl = config.origin + firstBankPath + '/return?order=' + order.orderId;
  const fields = {
    PlatFormId: config.platform, PayType: config.payType, OrderId: order.orderId,
    Amount: String(order.amount), ShippingFee: '0', ProductName: '嘉恩咖啡餐點',
    PayTitle: '嘉恩咖啡點餐', ClientIP: ip, TimeZone: '+0800', CreateTime: time, TransTime: time,
    ResURL: returnUrl, NextURL: returnUrl
  };
  return { action: processUrl, fields: { ...fields, HashKey: firstBankHash(fields, config.key) } };
}

export function firstBankResult(config, order, fields, type) {
  if (!firstBankVerified(fields, config.key)) return null;
  const returnType = fields.ReturnType ?? fields.RetutnType;
  if (fields.ReturnType && fields.RetutnType && fields.ReturnType !== fields.RetutnType) return null;
  if (returnType !== type || fields.PlatFormId !== config.platform || fields.PayType !== config.payType ||
      (type === 'AsynReturn' ? fields.OrderId !== order.orderId : fields.OrderId != null && fields.OrderId !== order.orderId) ||
      !/^\d{1,10}$/.test(String(fields.Amount)) || Number(fields.Amount) !== order.amount ||
      !/^[a-z0-9_-]{1,40}$/i.test(fields.ReCheckId || '') ||
      order.transactionId && fields.ReCheckId !== order.transactionId ||
      !/^\d{4}$/.test(String(fields.ToolStatus)) || !/^[0-7]$/.test(String(fields.TransStatus))) return null;
  const returnCode = String(fields.ToolStatus), transStatus = String(fields.TransStatus);
  if (transStatus === '2' && returnCode !== '0000') return null;
  const status = { '1':'canceled', '2':'verified', '3':'refunded', '6':'failed', '7':'amount_mismatch' }[transStatus] || 'pending';
  return { transactionId: fields.ReCheckId, returnCode, transStatus, status };
}

export async function firstBankReport(config, order) {
  const fields = {
    PlatFormId: config.platform, PayType: config.payType, OrderId: order.orderId,
    Amount: String(order.amount), ReCheckId: order.transactionId
  };
  const response = await fetch(reportUrl, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8000),
    body: new URLSearchParams({ ...fields, HashKey: firstBankHash(fields, config.key) })
  });
  if (!response.ok) throw new Error('first_bank_report_unavailable');
  const result = firstBankResult(config, order, await response.json(), 'ReportReturn');
  if (!result) throw new Error('first_bank_invalid_report');
  return result;
}

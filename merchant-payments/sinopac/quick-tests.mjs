import { randomUUID } from 'node:crypto';
import { PaymentError } from './client.mjs';
import { runService } from './services.mjs';
import { sinopacMethods } from './methods/index.mjs';
import { walletSandboxOrigins } from './methods/protocol.mjs';

const testAmount = 100;
const limit = 40;
const requestIdPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const validTransaction = value => typeof value === 'string' && /^[a-z0-9_-]{1,20}$/i.test(value);

export const quickTestMethods = Object.fromEntries(Object.entries(sinopacMethods).map(([id, { label, offline }]) => [id, { label, offline }]));

export function latestQuickTests(state) {
  const seen = new Set();
  return (state?.quickTests || []).filter(test => {
    if (seen.has(test.method)) return false;
    seen.add(test.method);
    return true;
  }).map(({ requestId, ...test }) => test);
}

const resultStatuses = ['created','pending','paid','failed','authorized','create_rejected','create_mismatch','create_unavailable'];
export function quickTestSummary(state) {
  const results = [...Object.values(state?.quickTestResults || {}), ...latestQuickTests(state)];
  return Object.fromEntries(results.filter(row => row && Object.hasOwn(quickTestMethods, row.method) &&
    resultStatuses.includes(row.status)).map(row => [row.method, {
      method: row.method,
      status: row.status,
      updatedAt: row.updatedAt,
      queryStatus: row.queryStatus ?? row.query?.status,
      returnCode: row.returnCode ?? (row.status === 'create_rejected' ? row.create?.returnCode :
        row.query?.returnCode ?? row.create?.returnCode)
    }]));
}

function bankCode(result) {
  return typeof result?.Description === 'string' ? /^[SE]\d{4}/.exec(result.Description)?.[0] : undefined;
}

function queryState(row, adapter) {
  const { type } = adapter;
  const code = adapter.paymentStatus(row);
  if (type === 'W' || type === 'T' && ['S','F'].includes(code)) {
    if (code === 'F') return 'failed';
    if (code === 'S' || /^\d{12}$/.test(String(row.PayDate ?? ''))) return 'paid';
    return 'pending';
  }
  return code === '1C300' && type === 'C' ? 'authorized' :
    [400, 900].some(suffix => code === '1' + type + suffix) ? 'paid' :
    [250, 350, 351].some(suffix => code === '1' + type + suffix) ? 'failed' : 'pending';
}

function providerFailure(error) {
  const bankHttp = error?.httpStatus ?? /永豐沙箱 HTTP ([1-5]\d{2})/.exec(error?.message || '')?.[1];
  return { status: 'unavailable', ...(bankHttp ? { httpStatus: Number(bankHttp) } : {}) };
}

export async function runQuickTest({ call, input, urls, state, persist, env = {} }) {
  const { action, method, requestId, orderNo, payCode } = input || {};
  if (typeof method !== 'string' || !Object.hasOwn(quickTestMethods, method) || !['start', 'refresh'].includes(action))
    throw new PaymentError('請選擇支付方式及測試操作。');
  const adapter = sinopacMethods[method];
  const { offline, sub } = adapter;
  const walletOrigins = walletSandboxOrigins(env, sub);
  const tests = state.quickTests ||= [];
  let test;
  const save = async (publish = false) => {
    test.updatedAt = new Date().toISOString();
    if (publish) state.quickTestResults = quickTestSummary(state);
    await persist();
  };
  if (action === 'start') {
    if (typeof requestId !== 'string' || !requestIdPattern.test(requestId) ||
        offline && (typeof payCode !== 'string' || payCode.length<1 || payCode.length>512 || /['"%\x00-\x1f]/.test(payCode)))
      throw new PaymentError(offline ? '請填入有效的沙箱付款碼。' : '測試請求編號格式有誤。');
    const id = requestId.toLowerCase();
    test = tests.find(row => row.requestId === id);
    if (test) {
      if (test.method !== method) throw new PaymentError('測試請求與支付方式不符。', 409);
      const { requestId: _requestId, ...result } = test;
      return result;
    }
    test = {
      requestId: id, method, amount: testAmount, orderNo: 'SBX' + randomUUID().replaceAll('-', ''),
      createdAt: new Date().toISOString(), status: 'creating'
    };
    tests.unshift(test);
    tests.splice(limit);
    await save();
    const createService = offline ? 'OfflineCreate' : 'OrderCreate';
    const body = { OrderNo: test.orderNo, Amount: testAmount * 100,
      PrdtName: '嘉恩咖啡沙箱測試', ...adapter.create(payCode) };
    try {
      const bank = await runService(call, createService, body, urls);
      test.create = { service: createService, returnCode: bankCode(bank) };
      if (bank.Status !== 'S') {
        test.status = 'create_rejected';
        return await finish();
      }
      if (bank.OrderNo !== test.orderNo || Number(bank.Amount) !== testAmount * 100 ||
          !adapter.matches(bank) || !validTransaction(bank.TSNo)) {
        test.status = 'create_mismatch';
        return await finish();
      }
      test.transactionId = bank.TSNo;
      if (offline) test.create.paymentStatus = ['S', 'F'].includes(bank.PayStatus) ? bank.PayStatus : undefined;
      else test.paymentUrl = adapter.link(bank, walletOrigins);
      test.status = 'created';
    } catch (error) {
      test.create = { service: createService, ...providerFailure(error) };
      test.status = 'create_unavailable';
      return await finish();
    }
    await save();
  } else {
    test = tests.find(row => row.orderNo === orderNo && row.method === method);
    if (!test) throw new PaymentError('找不到這筆測試單。', 404);
  }

  const { service: queryService, body: queryBody } = adapter.query(test.orderNo);
  // WalletPayOrderQuery validation adds the fixed PayType itself.
  if (adapter.type === 'W') delete queryBody.PayType;
  try {
    const data = await runService(call, queryService, queryBody, urls);
    const row = data.Status === 'S' && Array.isArray(data.OrderList) && data.OrderList.find(row =>
      row.OrderNo === test.orderNo && validTransaction(row.TSNo) &&
      (!test.transactionId || row.TSNo === test.transactionId) && Number(row.Amount) === testAmount * 100 &&
      adapter.matches(row, { query: true }));
    test.query = { service: queryService, returnCode: bankCode(data), status: row ? 'matched' : data.Status === 'S' ? 'not_found' : 'rejected' };
    if (row) {
      test.transactionId ||= row.TSNo;
      const paymentStatus = adapter.paymentStatus(row);
      if (/^(?:[SF]|1[CMWT]\d{3})$/.test(paymentStatus || '')) test.query.paymentStatus = paymentStatus;
      if (/^\d{12}$/.test(String(row.PayDate ?? ''))) test.query.paymentDate = String(row.PayDate);
      const status = queryState(row, adapter);
      if (test.status !== 'paid' || status === 'paid') test.status = status;
      if (['paid', 'failed', 'authorized'].includes(test.status)) delete test.paymentUrl;
      else if (!offline && !test.paymentUrl) test.paymentUrl = adapter.link(row, walletOrigins);
    }
  } catch (error) {
    test.query = { service: queryService, ...providerFailure(error) };
  }
  return await finish();

  async function finish() {
    await save(true);
    const { requestId: _requestId, ...result } = test;
    return result;
  }
}

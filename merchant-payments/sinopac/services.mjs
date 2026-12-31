import { isIP } from 'node:net';
import { PaymentError } from './client.mjs';

export const onlineWallets = ['Jko', 'Px', 'IPass', 'Plus'];
export const offlineWallets = [...onlineWallets, 'Easy'];
const cardTypes = ['C', 'P'];
const payTypes = ['A', ...cardTypes, 'M', 'T'];
const record = value => value && typeof value === 'object' && !Array.isArray(value);
const has = (input, field) => input[field] !== undefined && input[field] !== null && input[field] !== '';
const text = max => value => typeof value === 'string' && Array.from(value).length <= max && !/['"%\x00-\x1f]/.test(value);
const pattern = regex => value => typeof value === 'string' && regex.test(value);
const choice = values => value => values.includes(value);
const int = (min, max) => value => Number.isSafeInteger(value) && value >= min && value <= max;
const yesNo = choice(['Y', 'N']);
const orderNo = text(50);
const token = pattern(/^[A-Za-z0-9_-]{1,100}$/);
const date = pattern(/^\d{8}$/);
const time = pattern(/^(?:[01]\d|2[0-3])[0-5]\d$/);
const dateTime = pattern(/^\d{8}(?:[01]\d|2[0-3])[0-5]\d$/);
const amount = value => int(100, 999999900)(value) && value % 100 === 0;
const required = (...fields) => (value, name) => {
  for (const field of fields) if (!has(value, field)) throw new PaymentError(name + ' 需要 ' + field + '。');
};

function fields(input, schema, name) {
  if (!record(input)) throw new PaymentError(name + ' 必須是 JSON 物件。');
  const output = {};
  for (const [field, raw] of Object.entries(input)) {
    if (!Object.hasOwn(schema, field)) throw new PaymentError(name + ' 不支援欄位 ' + field + '。');
    const value = typeof raw === 'string' ? raw.trim() : raw;
    if (value == null || value === '') continue;
    if (typeof schema[field] === 'function') {
      if (!schema[field](value)) throw new PaymentError(field + ' 的格式或可用值有誤。');
      output[field] = value;
    } else {
      output[field] = fields(value, schema[field], field);
    }
  }
  return output;
}

const commonOrder = { OrderNo: orderNo, Amount: amount, PrdtName: text(60), Memo: text(30),
  Param1: text(255), Param2: text(255), Param3: text(255) };
const schedule = { Staging: int(2, 99), DeductTotalNum: int(2, 999),
  PeriodType: choice(['D', 'W', 'M', 'Y']), DeductFreq: int(1, 99) };
const billing = { AutoBilling: yesNo, ExpBillingDays: int(1, 30) };
const cardParam = { ...schedule, ...billing, ExpMinutes: int(1, 30), PayTypeSub: choice(['ONE', 'STAGING', 'BONUS', 'CUP', 'REGULAR']),
  CCToken: text(36), BindNo: text(200), BindToken: text(100), BindAuth: choice(['1']) };
const settlements = { AllotDateS: date, AllotDateE: date };
const pan = pattern(/^(?:[0-9a-f]{32}){1,3}$/i);

const services = {
  OrderCreate: {
    ...commonOrder, PayType: choice([...payTypes, 'W']), QRCodeStatus: yesNo, QRCodeSize: int(350, 800),
    ATMParam: { ExpireDate: date, ExpireTime: time }, CardParam: cardParam,
    MobileParam: { ExpMinutes: int(1, 30), ChoosePay: choice(['A', 'G', 'S']) },
    WalletParam: { PayTypeSub: choice(onlineWallets) }
  },
  OrderUnCapturedQuery: { OrderNo: orderNo },
  OrderMaintain: { OrderNo: orderNo, Command: choice(['P', 'C', 'R', 'E', 'M']), Amount: amount,
    Remark: text(40), RefundToken: token, ExpireDateTime: dateTime, WalletProvider: choice(offlineWallets) },
  OrderQuery: { OrderNo: orderNo, PayType: choice(payTypes), OrderDateTimeS: dateTime, OrderDateTimeE: dateTime,
    PayDateTimeS: dateTime, PayDateTimeE: dateTime, PayFlag: choice(['Y', 'N', 'O']) },
  OrderPayQuery: { PayToken: token },
  BillQuery: { BillDate: date },
  AllotQuery: { ...settlements, PayType: choice(payTypes) },
  RegularQuery: { MasterOrderNo: orderNo },
  OrderBack: { ...commonOrder, ...schedule, ...billing, PayType: choice(cardTypes),
    PayTypeSub: choice(['ONE', 'STAGING', 'BONUS', 'REGULAR']), Pan1: pan, Pan2: pan, Pan3: pan, UserIP: value => typeof value === 'string' && isIP(value) !== 0 },
  WalletPayOrderQuery: { OrderNo: orderNo, OrderDateTimeS: date, OrderDateTimeE: date,
    PayTypeSub: choice(offlineWallets), PayMode: choice(['Online', 'Offline']) },
  AllotTrustQuery: settlements,
  CardBindCreate: { BindNo: text(50) },
  OfflineCreate: { ...commonOrder, PayType: choice(['W', 'T']), PayTypeSub: choice(offlineWallets), PayCode: text(512) }
};

function validateCard(options, payType) {
  if (payType === 'P' && options.PayTypeSub && !['ONE', 'STAGING'].includes(options.PayTypeSub)) {
    throw new PaymentError('信用卡價金支援一次付清與分期。');
  }
  if (options.PayTypeSub === 'STAGING') required('Staging')(options, '分期');
  if (options.PayTypeSub === 'REGULAR') required('DeductTotalNum', 'PeriodType', 'DeductFreq')(options, '定期定額');
  if (options.BindNo || options.BindToken || options.BindAuth) required('BindNo', 'BindToken')(options, '綁卡付款');
}

function validateRange(input, start, end) {
  if (has(input, start) !== has(input, end) || (has(input, start) && input[start] > input[end])) {
    throw new PaymentError(start + ' 與 ' + end + ' 須成對且依日期順序。');
  }
}

export function prepare(service, input, urls) {
  if (!Object.hasOwn(services, service)) throw new PaymentError('此 API 服務未開放。');
  const payload = fields(input, services[service], service);
  if (['OrderCreate', 'OrderBack', 'OfflineCreate'].includes(service)) {
    required('OrderNo', 'Amount', 'PrdtName')(payload, service);
    if (urls.backend) payload.BackendURL = urls.backend;
  }
  if (['OrderCreate', 'OrderBack', 'CardBindCreate'].includes(service)) payload.ReturnURL = urls.return;
  if (['OrderCreate', 'OrderBack'].includes(service)) payload.CurrencyID = 'TWD';
  if (service === 'OrderCreate') {
    required('PayType')(payload, service);
    const paramKey = { A: 'ATMParam', C: 'CardParam', P: 'CardParam', M: 'MobileParam', W: 'WalletParam' }[payload.PayType];
    for (const key of ['ATMParam', 'CardParam', 'MobileParam', 'WalletParam']) {
      if (key !== paramKey && payload[key]) throw new PaymentError('付款方式與 ' + key + ' 不相符。');
    }
    if (payload.PayType === 'A') {
      required('ExpireDate')(payload.ATMParam || {}, '虛擬帳號');
      if (payload.Amount > 3000000) throw new PaymentError('ATM 單筆金額上限為 NT$30,000。');
    }
    if (cardTypes.includes(payload.PayType)) {
      const options = payload.CardParam || {};
      required('AutoBilling')(options, '信用卡');
      validateCard(options, payload.PayType);
    }
    if (payload.PayType === 'W') required('PayTypeSub')(payload.WalletParam || {}, '線上電子支付');
  }
  if (service === 'OrderBack') {
    required('PayTypeSub', 'Pan1', 'Pan2', 'Pan3', 'UserIP')(payload, service);
    validateCard(payload, payload.PayType || 'C');
  }
  if (service === 'OfflineCreate') {
    required('PayCode')(payload, service);
    if (payload.PayType === 'T') {
      if (payload.PayTypeSub) throw new PaymentError('TWQR 不使用電子支付子項目。');
      if (payload.Amount > 3000000) throw new PaymentError('TWQR 單筆金額上限為 NT$30,000。');
    } else {
      required('PayTypeSub')(payload, service);
      payload.PayType = 'W';
    }
  }
  if (service === 'OrderMaintain') {
    required('OrderNo', 'Command')(payload, service);
    if (payload.Command === 'M') required('ExpireDateTime')(payload, service);
  }
  if (service === 'OrderPayQuery') required('PayToken')(payload, service);
  if (service === 'BillQuery') required('BillDate')(payload, service);
  if (service === 'CardBindCreate') required('BindNo')(payload, service);
  if (['AllotQuery', 'AllotTrustQuery'].includes(service)) {
    required('AllotDateS', 'AllotDateE', ...(service === 'AllotQuery' ? ['PayType'] : []))(payload, service);
    validateRange(payload, 'AllotDateS', 'AllotDateE');
  }
  if (['OrderQuery', 'WalletPayOrderQuery'].includes(service)) {
    validateRange(payload, 'OrderDateTimeS', 'OrderDateTimeE');
    if (service === 'WalletPayOrderQuery') {
      required('PayTypeSub')(payload, service);
      payload.PayType = 'W';
      if (!payload.OrderNo && !payload.OrderDateTimeS) throw new PaymentError('請填入訂單編號或交易日期起迄。');
    } else {
      validateRange(payload, 'PayDateTimeS', 'PayDateTimeE');
      if (payload.PayType === 'T') {
        required('OrderNo')(payload, 'TWQR 查單');
        if (['OrderDateTimeS','OrderDateTimeE','PayDateTimeS','PayDateTimeE','PayFlag'].some(field => has(payload,field)))
          throw new PaymentError('TWQR 查單只接受訂單編號與付款方式。');
      }
      if (!payload.OrderNo && !payload.PayType && !payload.OrderDateTimeS && !payload.PayFlag) {
        throw new PaymentError('請填入訂單編號、收款方式、交易日期起迄或付款狀態。');
      }
    }
  }
  return payload;
}

export async function runService(call, service, input, urls) {
  const payload = prepare(service, input, urls);
  if (service === 'OrderMaintain') {
    const { WalletProvider: provider, ...request } = payload;
    const query = provider ? 'WalletPayOrderQuery' : 'OrderQuery';
    const lookup = provider ? { OrderNo: request.OrderNo, PayType: 'W', PayTypeSub: provider } : { OrderNo: request.OrderNo };
    const result = await call(query, lookup);
    const found = result.Status === 'S' && result.OrderList?.some(row => row.OrderNo === request.OrderNo &&
      (provider ? row.PayType === 'W' && row.PayTypeSub === provider : payTypes.includes(row.PayType)));
    if (result.Status !== 'S') throw new PaymentError(result.Description || '銀行未能完成訂單核對。', 502);
    if (!found) throw new PaymentError('無法核對此筆訂單的付款方式。電子支付請指定 WalletProvider。');
    return call(service, request);
  }
  const result = await call(service, payload);
  if (service === 'WalletPayOrderQuery' && Array.isArray(result.OrderList)) {
    result.OrderList = result.OrderList.filter(row => row.PayType === 'W' && row.PayTypeSub === payload.PayTypeSub);
  }
  if (service === 'OrderPayQuery' && (result.TSResultContent?.PayType === 'L' ||
      (result.TSResultContent?.PayType === 'W' && !offlineWallets.includes(result.TSResultContent.PayTypeSub)))) {
    throw new PaymentError('此電子支付訊息的付款子項不在測試範圍。');
  }
  return result;
}

export const checkoutMethods = {
  atm: ['ATM 虛擬帳號／TWQR', 'A'],
  card: ['信用卡一次付清', 'C'],
  cup: ['銀聯卡', 'C', 'CUP'],
  staging: ['信用卡分期', 'C', 'STAGING'],
  bonus: ['信用卡紅利折抵', 'C', 'BONUS'],
  trust: ['信用卡價金一次付清', 'P'],
  trustStaging: ['信用卡價金分期', 'P', 'STAGING'],
  apple: ['Apple Pay', 'M', 'A'],
  google: ['Google Pay', 'M', 'G'],
  samsung: ['Samsung Pay', 'M', 'S'],
  jko: ['街口支付', 'W', 'Jko'],
  px: ['全支付', 'W', 'Px'],
  ipass: ['一卡通 iPASS MONEY', 'W', 'IPass'],
  plus: ['全盈+PAY', 'W', 'Plus']
};

export function checkoutPayload(input) {
  const { method, OrderNo, amount: dollars, title, staging } = input;
  if (!Object.hasOwn(checkoutMethods, method)) throw new PaymentError('請選擇有效的付款方式。');
  const [, PayType, sub] = checkoutMethods[method];
  const payload = {
    OrderNo, Amount: Number.isSafeInteger(dollars) ? dollars * 100 : null, PayType,
    PrdtName: typeof title === 'string' ? Array.from(title.replace(/['"%\x00-\x1f]/g, '').trim()).slice(0, 60).join('') : '',
    QRCodeStatus: 'Y', QRCodeSize: 350
  };
  if (PayType === 'A') {
    const tomorrow = new Date(Date.now() + 86400000);
    payload.ATMParam = { ExpireDate: new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei',
      year: 'numeric', month: '2-digit', day: '2-digit' }).format(tomorrow).replaceAll('-', '') };
  }
  if (cardTypes.includes(PayType)) payload.CardParam = { AutoBilling: 'Y', PayTypeSub: sub, Staging: sub === 'STAGING' ? staging : undefined };
  if (PayType === 'M') payload.MobileParam = { ChoosePay: sub };
  if (PayType === 'W') payload.WalletParam = { PayTypeSub: sub };
  return payload;
}

const $ = id => document.getElementById(id);
const api = '/api/payments/sinopac-sandbox';
const jsonHeaders = { 'Content-Type': 'application/json', 'X-Chaoxi-Sandbox': '1' };
const labels = { Jko: '街口支付', Px: '全支付', IPass: '一卡通 iPASS MONEY', Plus: '全盈+PAY', Easy: '悠遊付' };
let activeRequest;
let cardCheckout;
let replaceCredentials = false;
const store=new URLSearchParams(location.search).get('store') || 'jiaen-coffee';
const cardStatuses = {
  '1C200': '待付款', '1C250': '刷卡逾期', '1C300': '已授權未請款',
  '1C350': '授權失效', '1C351': '已取消授權', '1C400': '請款完成', '1C900': '已撥款'
};
const twd = new Intl.NumberFormat('zh-TW', { style: 'currency', currency: 'TWD', maximumFractionDigits: 0 });

function day(offset = 0) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit',
    day: '2-digit' }).format(Date.now() + offset * 86400000).replaceAll('-', '');
}
function orderNo() { return 'SBX' + crypto.randomUUID().replaceAll('-', '').slice(0, 22) + '1'; }
function order() { return { OrderNo: orderNo(), Amount: 10000, PrdtName: '巢栖飯堂沙箱測試' }; }
function create(PayType, params = {}) {
  return { ...order(), PayType, QRCodeStatus: 'Y', QRCodeSize: 350, ...params };
}

const scenarios = [];
function add(label, service, build, hint, group = '交易與營運 API') {
  scenarios.push({ label, service, build, hint, group });
}
function presets(methods) {
  for (const [label, type, sub] of Object.values(methods)) {
    const params = type === 'A' ? { ATMParam: { ExpireDate: day(1) } }
      : type === 'M' ? { MobileParam: { ExpMinutes: 10, ChoosePay: sub } }
      : type === 'W' ? { WalletParam: { PayTypeSub: sub } }
      : { CardParam: { AutoBilling: 'Y', ...(sub ? { PayTypeSub: sub } : {}),
        ...(sub === 'STAGING' ? { Staging: 3 } : {}) } };
    const hint = type === 'A' ? '銀行約每 5 分鐘自動模擬繳款。將訂單編號尾數改成 9，可測待付款或到期。'
      : type === 'M' ? '請在支援該錢包的裝置開啟付款頁。Apple Pay 和 Google Pay 的環境要求見 V2.6 §4.2。'
      : type === 'W' ? '需啟用此電子支付的測試權限。完成後請用電子支付查單。'
      : '於銀行付款頁使用 V2.6 §9 的測試資料。可將 AutoBilling 改為 N 測請款或取消授權，銀聯卡自動請款。';
    add(label, 'OrderCreate', () => create(type, params), hint, '線上付款');
  }
  add('信用卡定期定額', 'OrderCreate', () => create('C', { CardParam: { AutoBilling: 'Y', PayTypeSub: 'REGULAR', DeductTotalNum: 3, PeriodType: 'M', DeductFreq: 1 } }), '完成首期授權後，可查主單與扣款子單。', '線上付款');
  add('信用卡綁卡後付款', 'OrderCreate', () => create('C', { CardParam: { AutoBilling: 'Y', BindNo: '', BindToken: '' } }), '請填入綁卡授權與 PayToken 回查取得的 BindNo、BindToken。', '線上付款');
  add('信用卡綁卡授權', 'CardBindCreate', () => ({ BindNo: orderNo() }), '開啟綁卡網址並完成授權，再到「回傳通知」取得 BindToken。');
  add('自建刷卡頁', 'OrderBack', () => ({ ...order(), PayType: 'C', PayTypeSub: 'ONE', Pan1: '', Pan2: '', Pan3: '', UserIP: '127.0.0.1', AutoBilling: 'Y' }),
    '請用永豐 §8.10 計算機或官方範例產出綁定商店與該訂單編號的測試卡 Pan1–3，再貼入密文。若回傳 3D 網址，請開啟完成驗證。');
  for (const [sub, label] of Object.entries(labels)) {
    add(label, 'OfflineCreate', () => ({ ...order(), PayTypeSub: sub, PayCode: sub === 'Px' ? 'P1M281A4C00B2JOO1N' : '' }),
      '請使用永豐或電子支付業者提供的沙箱付款條碼。全支付範例出自 V2.6 §9.6。', '門市 POS');
  }
  add('TWQR 門市 POS', 'OfflineCreate', () => ({ ...order(), PayType: 'T', PayCode: '' }),
    'V2.7 §8.14：輸入顧客的 TWQR 付款碼後送永豐；沙箱 PayCode 可填測試值。這不是顯示給顧客掃描的收款 QR。', '門市 POS');
  add('TWQR 原單查詢', 'OrderQuery', () => ({ OrderNo: '', PayType: 'T' }),
    'V2.7 §8.4：填入 TWQR 訂單編號；不帶日期或 PayFlag。');
  add('訂單交易查詢', 'OrderQuery', () => ({ OrderNo: '' }), '適用虛擬帳號、信用卡、行動支付、信用卡價金及 TWQR。');
  add('電子支付訂單查詢', 'WalletPayOrderQuery', () => ({ OrderNo: '', PayTypeSub: 'Jko' }),
    '請帶入訂單的 PayTypeSub。也可使用 OrderDateTimeS／OrderDateTimeE（YYYYMMDD）查詢。');
  add('查詢通知 PayToken', 'OrderPayQuery', () => ({ PayToken: '' }), '請填入回傳表單或通知 JSON 的 PayToken。');
  add('信用卡待請款', 'OrderUnCapturedQuery', () => ({ OrderNo: '' }), '留空可查全部待請款訂單。');
  for (const [label, command] of [['請款', 'P'], ['取消授權／停用虛擬帳號', 'C'], ['退款', 'R'], ['終止定期定額', 'E'], ['延長虛擬帳號期限', 'M']]) {
    add(label, 'OrderMaintain', () => ({ OrderNo: '', Command: command,
      ...(command === 'M' ? { ExpireDateTime: day(1) + '2359' } : {}),
      ...(command === 'R' ? { WalletProvider: '', RefundToken: '' } : {}) }),
    command === 'R' ? '電子支付退款請填 WalletProvider。虛擬帳號需在 120 秒內使用第一次回傳的 RefundToken 再送一次。退款金額 Amount 以分為單位。' : '請使用已處於該操作所需狀態的沙箱訂單。');
  }
  add('定期定額查詢', 'RegularQuery', () => ({ MasterOrderNo: '' }), '填入主單編號可查主單與扣款子單。');
  add('交易對帳檔', 'BillQuery', () => ({ BillDate: day(-1) }), '可查昨天至前 30 天的資料。');
  add('撥款檔', 'AllotQuery', () => ({ AllotDateS: day(-1), AllotDateE: day(-1), PayType: 'C' }), '沙箱撥款資料為銀行模擬。');
  add('信用卡價金撥款檔', 'AllotTrustQuery', () => ({ AllotDateS: day(-1), AllotDateE: day(-1) }), '沙箱撥款資料為銀行模擬。');
}

function safeURL(value) {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    if (url.protocol === 'http:' && ['sandbox.sinopac.com', 'funbiz.sinopac.com'].includes(url.hostname) && !url.port) url.protocol = 'https:';
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}
function link(label, value) {
  const url = safeURL(value);
  if (!url) return;
  const a = document.createElement('a');
  Object.assign(a, { href: url, textContent: label, target: '_blank', rel: 'noopener noreferrer' });
  $('result-actions').append(a);
}
function sandboxCardURL(value, transaction) {
  const address = safeURL(value);
  if (!address) return null;
  const url = new URL(address);
  return url.origin === 'https://sandbox.sinopac.com' &&
    url.pathname.toLowerCase() === '/qpay.webpaysite/bridge/paycard' &&
    transaction && url.searchParams.get('TD') === transaction && url.searchParams.get('TK') ? address : null;
}
function updateCardStatus(status, initial = false) {
  const label = Object.hasOwn(cardStatuses, status) ? cardStatuses[status] + '（' + status + '）' : '付款狀態尚未確認。';
  $('card-status').textContent = initial && !status ? '已建單，請查詢付款狀態。' : label;
  const canOpen = Boolean(cardCheckout.url && (status === '1C200' || (initial && !status)));
  const pay = $('card-pay');
  pay.hidden = !canOpen;
  if (canOpen) pay.href = cardCheckout.url;
  else pay.removeAttribute('href');
  $('card-payment-help').hidden = !canOpen;
  if (initial && !cardCheckout.url) $('card-status').textContent += ' 銀行未回傳此筆訂單可用的沙箱刷卡網址。';
}
function trackCardCheckout(data, result) {
  const { service, input } = activeRequest;
  if (service !== 'OrderCreate' || !['C', 'P'].includes(input.PayType) || result.Status !== 'S') return;
  if (data.OrderNo !== input.OrderNo || data.Amount !== input.Amount || typeof data.TSNo !== 'string' || !data.TSNo) {
    $('result-status').textContent = '銀行回應的單號或金額無法核對。請先用原商戶訂單編號查單。';
    return;
  }
  cardCheckout = { orderNo: data.OrderNo, amount: data.Amount, transaction: data.TSNo, type: input.PayType,
    url: sandboxCardURL(data.CardParam?.CardPayURL, data.TSNo) };
  $('card-order').textContent = cardCheckout.orderNo;
  $('card-transaction').textContent = cardCheckout.transaction;
  $('card-amount').textContent = twd.format(cardCheckout.amount / 100);
  $('card-query').disabled = false;
  updateCardStatus(data.CardParam?.PayStatus ?? data.PayStatus, true);
  $('card-checkout').hidden = false;
  $('card-checkout').focus();
}
function showResult(result) {
  $('result').hidden = false;
  $('result').textContent = JSON.stringify(result, null, 2);
  $('result-status').textContent = (result.Status === 'S' ? 'API 處理成功。請查看付款狀態或查單結果。' : '銀行回覆處理失敗。') +
    (result.Description ? ' ' + result.Description : '');
  const data = result.OrderList?.[0] || result;
  trackCardCheckout(data, result);
  if (activeRequest.service !== 'OrderCreate' && data.CardParam?.PayStatus === '1C200') {
    link('開啟永豐沙箱刷卡頁', sandboxCardURL(data.CardParam.CardPayURL, data.TSNo));
  }
  link('開啟 WebATM', data.ATMParam?.WebAtmURL);
  link('開啟行動支付', data.MobileParam?.MobilePayURL);
  link('開啟電子支付', data.WalletParam?.WalletPayURL);
  link('開啟綁卡頁', data.CardBindURL);
  link('開啟 3D 驗證', data.QPay3DURL);
  const qr = safeURL(data.QRCodeURL);
  link('開啟付款 QR Code', qr);
  if (data.ATMParam?.AtmPayNo) $('payment-info').textContent = '虛擬帳號 ' + data.ATMParam.AtmPayNo;
  if (qr) {
    const image = document.createElement('img');
    Object.assign(image, { src: qr, alt: '銀行回傳的付款 QR Code', referrerPolicy: 'no-referrer' });
    $('payment-info').append(image);
  }
  if (result.RefundToken && activeRequest.service === 'OrderMaintain' && !activeRequest.input.RefundToken) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = '帶入 RefundToken 以確認退款';
    button.addEventListener('click', () => {
      const scenario = scenarios.findIndex(item => item.service === 'OrderMaintain' && item.label === '退款');
      $('scenario').value = String(scenario);
      resetInput();
      $('input').value = JSON.stringify({ ...activeRequest.input, RefundToken: result.RefundToken }, null, 2);
      $('input').focus();
    });
    $('result-actions').append(button);
  }
}

function resetInput() {
  const selected = scenarios[Number($('scenario').value)];
  $('input').value = JSON.stringify(selected.build(), null, 2);
  $('hint').textContent = selected.service + ' · ' + selected.hint;
}
async function request(path, options) {
  const response = await fetch(api + path, { cache: 'no-store', ...options,
    headers: { ...options?.headers, 'X-Merchant-Store': store } });
  const data = await response.json();
  if (response.status === 429) throw new Error('管理端操作次數過多，請稍後再試。');
  if (response.status === 401) throw new Error('請重新解鎖店家金流設定。');
  if (data.error === 'module_unavailable') throw new Error('永豐沙箱目前無法使用。請確認測試站設定。');
  if (!response.ok) throw new Error(data.error || '測試服務未回覆。');
  return data;
}

$('card-query').addEventListener('click', async () => {
  const checkout = cardCheckout;
  if (!checkout) return;
  const control = $('card-query');
  control.disabled = true;
  $('card-status').textContent = '正在向永豐查詢這筆訂單…';
  try {
    const result = await request('/run', { method: 'POST', headers: jsonHeaders,
      body: JSON.stringify({ service: 'OrderQuery', input: { OrderNo: checkout.orderNo, PayType: checkout.type } }) });
    if (checkout !== cardCheckout) return;
    const order = result.Status === 'S' && result.OrderList?.find(row => row.OrderNo === checkout.orderNo &&
      row.TSNo === checkout.transaction && row.Amount === checkout.amount && row.PayType === checkout.type);
    if (!order) throw new Error('銀行尚未回傳可核對的訂單狀態。請稍後用同一筆訂單重查。');
    updateCardStatus(order.CardParam?.PayStatus ?? order.PayStatus);
  } catch (error) {
    if (checkout === cardCheckout) $('card-status').textContent = error.message;
  } finally {
    if (checkout === cardCheckout) control.disabled = false;
  }
});

const quickResults = new Map();
const quickRequests = new Map();
const quickLabels = {
  creating: '已保留測試單號，請回讀結果', created: '已建單，等候銀行回讀',
  pending: '待付款', paid: '銀行已確認付款', failed: '付款失敗、取消或逾期',
  authorized: '已授權，尚未請款', create_rejected: '銀行拒絕建單',
  create_mismatch: '銀行回應與訂單資料不符', create_unavailable: '未取得建單回應，可用原單回讀'
};

function mountQuickTests(config) {
  const target = $('quick-methods');
  target.replaceChildren();
  quickResults.clear();
  quickRequests.clear();
  for (const test of config.quickTests || []) quickResults.set(test.method, test);
  for (const [method, value] of Object.entries(config.quickTestMethods || {})) {
    const card = document.createElement('article');
    card.className = 'quick-method';
    const heading = document.createElement('h3');
    heading.textContent = value.label;
    const status = document.createElement('p');
    status.setAttribute('role', 'status');
    const actions = document.createElement('div');
    actions.className = 'actions';
    const start = document.createElement('button');
    start.type = 'button';
    const refresh = document.createElement('button');
    refresh.type = 'button';
    refresh.textContent = '回讀原單';
    const pay = document.createElement('a');
    pay.textContent = '開啟沙箱付款頁';
    pay.target = '_blank';
    pay.rel = 'noopener noreferrer';
    const details = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = '測試結果 JSON';
    const output = document.createElement('pre');
    details.append(summary, output);
    let barcode;
    card.append(heading);
    if (value.offline) {
      const label = document.createElement('label');
      label.textContent = method === 'twqr_pos' ? '顧客 TWQR 沙箱付款碼 PayCode' : '門市 POS 沙箱付款條碼';
      barcode = document.createElement('input');
      barcode.type = 'password';
      barcode.autocomplete = 'off';
      barcode.maxLength = method === 'twqr_pos' ? 512 : 50;
      label.append(barcode);
      card.append(label);
    }
    actions.append(start, refresh, pay);
    card.append(status, actions, details);
    target.append(card);
    let busy = false;
    const update = (message = '') => {
      const result = quickResults.get(method);
      start.textContent = !result ? '一鍵測試' : '重新建單測試';
      start.setAttribute('aria-label', value.label + ' ' + start.textContent);
      refresh.setAttribute('aria-label', value.label + ' 回讀原單');
      start.disabled = busy || !config.ready;
      refresh.hidden = !result;
      refresh.disabled = busy || !config.ready;
      const bankStatus = result?.query?.paymentStatus || result?.create?.paymentStatus;
      const code = result?.status === 'create_rejected' ? result.create?.returnCode :
        result?.query?.returnCode || result?.create?.returnCode;
      const http = result?.query?.httpStatus || result?.create?.httpStatus;
      const queryNote = { not_found: '銀行暫未查到相符訂單', rejected: '銀行拒絕查單', unavailable: '暫時無法回讀銀行結果' }[result?.query?.status];
      status.textContent = message || (result ? [code === 'E0602' ? '永豐 Sandbox 收款方式未啟用' : quickLabels[result.status] || '等待確認', queryNote,
        result.orderNo, bankStatus, code, http ? 'HTTP ' + http : '', result.amount ? 'NT$' + result.amount : '',
        !value.offline && !result.paymentUrl && ['created', 'pending'].includes(result.status) ? '銀行未提供可用付款網址' : ''].filter(Boolean).join(' · ') :
        config.ready ? '尚未測試' : '請先載入永豐沙箱憑證。');
      const address = ['created', 'pending'].includes(result?.status) && safeURL(result.paymentUrl);
      pay.hidden = !address;
      if (address) pay.href = address;
      else pay.removeAttribute('href');
      details.hidden = !result;
      if (result) {
        const { paymentUrl, ...diagnostics } = result;
        output.textContent = JSON.stringify(diagnostics, null, 2);
      }
    };
    async function run(action) {
      if (busy || !config.ready) return;
      const body = { method, action };
      if (action === 'start') {
        if (barcode && (!barcode.value.trim() || barcode.value.trim().length > barcode.maxLength || /['"%\x00-\x1f]/.test(barcode.value.trim()))) {
          update(method === 'twqr_pos' ? '請填入顧客 TWQR 沙箱付款碼；規格 V2.7 允許測試值。' : '請填入永豐或電子支付提供的沙箱付款條碼。');
          barcode.focus();
          return;
        }
        if (!quickRequests.has(method)) quickRequests.set(method, crypto.randomUUID());
        body.requestId = quickRequests.get(method);
        if (barcode) body.payCode = barcode.value.trim();
      } else {
        body.orderNo = quickResults.get(method)?.orderNo;
        if (!body.orderNo) return;
      }
      busy = true;
      update(action === 'start' ? '正在建單並回讀永豐沙箱…' : '正在回讀同一筆銀行測試單…');
      try {
        const result = await request('/quick-test', { method: 'POST', headers: jsonHeaders, body: JSON.stringify(body) });
        quickResults.set(method, result);
        try { localStorage.setItem('chaoxi.stage.simulation-visibility.updated', String(Date.now())); } catch {}
        if (action === 'start') quickRequests.delete(method);
        if (barcode) barcode.value = '';
        busy = false;
        update();
      } catch (error) {
        busy = false;
        update(error.message);
      }
    }
    start.addEventListener('click', () => void run('start'));
    refresh.addEventListener('click', () => void run('refresh'));
    update();
  }
}

function showConnection(config) {
  mountQuickTests(config);
  $('send').disabled = !config.ready;
  $('merchant-setup').hidden = config.ready;
  $('replace-credentials').hidden = !config.ready;
  $('connection').textContent = config.ready
    ? '已載入沙箱憑證。可建單、查單並接收永豐回傳。'
    : '請先貼上永豐的沙箱開通資料。';
}

async function activateSandbox(credentials) {
  const controls = [$('setup-submit'), $('setup-fields-submit')];
  for (const control of controls) control.disabled = true;
  $('setup-status').textContent = '正在檢查憑證格式…';
  try {
    const config = await request('/setup', { method: 'POST', headers: jsonHeaders,
      body: JSON.stringify({ credentials, replace: replaceCredentials }) });
    $('setup').reset();
    $('setup-by-field').reset();
    if (replaceCredentials) {
      cardCheckout = undefined;
      $('card-checkout').hidden = true;
      for (const id of ['result-actions', 'payment-info', 'result', 'events']) $(id).replaceChildren();
      $('result').hidden = true;
      $('events').hidden = true;
      $('result-status').textContent = '回應會顯示在這裡。';
      $('events-status').textContent = '';
      resetInput();
    }
    replaceCredentials = false;
    showConnection(config);
    $('scenario').focus();
  } catch (error) {
    $('setup-status').textContent = error.message;
  } finally {
    for (const control of controls) control.disabled = false;
  }
}
$('replace-credentials').addEventListener('click', () => {
  if (!confirm('更換後，先前的回傳網址會停用，測試台的通知清單會重置。確定要更換？')) return;
  replaceCredentials = true;
  $('merchant-setup').hidden = false;
  $('credentials').focus();
});
$('setup').addEventListener('submit', event => {
  event.preventDefault();
  void activateSandbox($('credentials').value);
});
$('setup-by-field').addEventListener('submit', event => {
  event.preventDefault();
  const values = Array.from(new FormData(event.currentTarget), ([name, value]) => name + '=' + value.trim());
  void activateSandbox(values.join('\n'));
});

$('request').addEventListener('submit', async event => {
  event.preventDefault();
  $('send').disabled = true;
  $('result-status').textContent = '等待永豐沙箱回應…';
  $('result').hidden = true;
  $('result').textContent = '';
  $('result-actions').replaceChildren();
  $('payment-info').replaceChildren();
  try {
    const input = JSON.parse($('input').value);
    const service = scenarios[Number($('scenario').value)].service;
    activeRequest = { service, input };
    showResult(await request('/run', { method: 'POST', headers: jsonHeaders, body: JSON.stringify(activeRequest) }));
  } catch (error) {
    $('result-status').textContent = error instanceof SyntaxError ? '請檢查請求內容是否為正確的 JSON。' : error.message;
  } finally {
    $('send').disabled = false;
  }
});

$('load-events').addEventListener('click', async () => {
  try {
    const events = await request('/events');
    $('events').hidden = !events.length;
    $('events').textContent = JSON.stringify(events, null, 2);
    $('events-status').textContent = events.length ? '已查詢 ' + events.length + ' 筆通知。' : '目前沒有已驗證的通知。';
  } catch (error) { $('events-status').textContent = error.message; }
});
$('scenario').addEventListener('change', resetInput);
$('reset').addEventListener('click', resetInput);

try {
  const config = await request('/config');
  presets(config.methods);
  for (const group of new Set(scenarios.map(item => item.group))) {
    const options = document.createElement('optgroup');
    options.label = group;
    for (const [index, item] of scenarios.entries()) {
      if (item.group !== group) continue;
      options.append(new Option(item.label, index));
    }
    $('scenario').append(options);
  }
  resetInput();
  showConnection(config);
} catch {
  $('connection').textContent = '請先登入店家金流設定，或重新整理測試台。';
  if(parent===window){
    const login=document.createElement('a');
    login.href='/merchant-payments/';
    login.textContent='前往店家金流設定';
    $('connection').append(' ',login);
  }
  $('reset').disabled = true;
  $('load-events').disabled = true;
}
if (parent !== window) {
  new ResizeObserver(() => parent.postMessage({ type: 'sinopac-sandbox-size', height: document.body.offsetHeight },
    location.origin)).observe(document.body);
}

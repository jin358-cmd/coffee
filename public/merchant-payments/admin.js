import { cathayVirtualAccount } from './cathay-calculator.js?v=1.1.148';

const markup = `
  <h2>店家金流設定</h2>
  <form data-access>
    <label>店家代號<input name="store" pattern="[a-z0-9][a-z0-9-]{0,47}" required placeholder="例：jiaen-coffee" autocapitalize="none"></label>
    <label>店家管理通行碼<input name="token" type="password" minlength="24" maxlength="256" autocomplete="current-password" required></label>
    <button>登入店家</button>
    <button type="button" data-lock hidden>登出店家</button>
  </form>
  <fieldset data-receipts hidden>
    <legend>前台測試單據核對</legend>
    <p data-receipts-login>登入店家金流設定後即可查詢。</p>
    <p data-receipts-summary role="status" hidden></p>
    <div data-receipts-filter hidden>
      <label>單據時間範圍
        <select data-receipts-range>
          <option value="today">今天（台北時間）</option>
          <option value="1">最近 1 小時</option>
          <option value="2">最近 2 小時</option>
          <option value="3">最近 3 小時</option>
          <option value="4">最近 4 小時</option>
          <option value="6">最近 6 小時</option>
          <option value="8">最近 8 小時</option>
          <option value="12">最近 12 小時</option>
          <option value="24">最近 24 小時</option>
          <option value="custom">自訂時數</option>
        </select>
      </label>
      <label data-receipts-custom hidden>最近幾小時（最多 24 小時）
        <input data-receipts-hours type="number" inputmode="decimal" min="0.01" max="24" step="0.01" required>
      </label>
    </div>
    <button type="button" data-receipts-refresh hidden>讀取最新前台單據</button>
    <p data-receipts-status role="status"></p>
    <details data-receipts-details hidden>
      <summary>前台測試單據</summary>
      <ul data-receipts-list></ul>
      <button type="button" data-receipts-more hidden>顯示更多單據</button>
    </details>
  </fieldset>
  <details data-admin-password hidden>
    <summary>設定或變更管理密碼</summary>
    <form data-password method="post" autocomplete="off">
      <label>目前通行碼或重設碼<input name="current" type="password" minlength="10" maxlength="256" autocomplete="current-password" required></label>
      <label>新管理密碼（12 到 128 個英數或符號）<input name="password" type="password" minlength="12" maxlength="128" autocomplete="new-password" required></label>
      <label>再次輸入新管理密碼<input name="confirmPassword" type="password" minlength="12" maxlength="128" autocomplete="new-password" required></label>
      <button>儲存新管理密碼</button>
      <p data-password-status role="status"></p>
    </form>
  </details>
  <div data-payment-modules hidden>
    <section class="payment-admin-panel" aria-labelledby="invoice-heading">
      <h3 id="invoice-heading">單店電子發票準備</h3>
      <p>規劃由店家自行申請電子發票資格，再以嘉恩後端介接財政部 Turnkey。沙箱付款不會開立發票。</p>
      <button type="button" data-invoice-refresh>查看開票準備狀態</button>
      <p data-invoice-status role="status" aria-live="polite"></p>
      <ul data-invoice-checklist hidden></ul>
      <details data-invoice-orders hidden><summary>購物車沙箱訂單與載具記錄</summary><ul></ul></details>
    </section>
    <section class="payment-admin-panel" aria-labelledby="bank-modules-heading">
      <h3 id="bank-modules-heading">銀行 API 模組</h3>
      <div class="payment-bank-list">
        <button type="button" data-module="sinopac"><strong>永豐豐收款</strong><small>信用卡／行動錢包／電子支付／掃碼與虛擬帳號</small><small data-sinopac-readiness></small></button>
        <button type="button" data-module="cathay"><strong>國泰世華虛擬帳號</strong><small>14 碼帳號試算／入金查詢準備</small><small class="payment-indicator" data-state="notice">待銀行核發資料</small></button>
        <button type="button" data-module="taishin"><strong>台新銀行</strong><small>TSPG 信用卡</small><small class="payment-indicator" data-state="inactive">待串接</small></button>
        <button type="button" data-module="tbb"><strong>台灣企銀</strong><small>網路購物 TWQR</small><small class="payment-indicator" data-state="inactive">待串接</small></button>
        <a class="payment-bank-test-link" href="/merchant-payments/ecpay-twqr/"><strong>綠界 TWQR 沙箱</strong><small>公開測試商戶／跳轉與通知實測</small><small class="payment-indicator" data-state="notice">須確認 TWQR 開通</small></a>
      </div>
    </section>
    <section class="payment-admin-panel" aria-labelledby="checkout-entries-heading">
      <h3 id="checkout-entries-heading">前台付款入口</h3>
      <p data-checkout-scope></p>
      <dl data-checkout-entries></dl>
      <div class="payment-quick-actions">
        <button type="button" data-module="line_pay">LINE Pay 設定</button>
        <button type="button" data-module="sinopac">永豐一鍵測試</button>
        <button type="button" data-module="apple_pay">Apple Pay 測試</button>
        <button type="button" data-module="twqr">TWQR 測試</button>
        <button type="button" data-module="other">其他付款設定</button>
      </div>
    </section>
  </div>
  <section data-steps hidden>
    <fieldset data-other-providers>
      <legend>選擇付款方式</legend>
      <label>付款方式<select data-provider></select></label>
    </fieldset>
    <fieldset>
      <legend>2. 付款設定</legend>
      <p data-setup-state></p>
      <form data-config>
        <div data-credentials>
          <label>匯入 LINE Pay 設定檔<input name="file" type="file" accept=".json,application/json"></label>
          <p data-import role="status"></p>
          <label>測試 Channel ID<input name="channelId" inputmode="numeric" pattern="[0-9]{5,32}" autocomplete="off"></label>
          <label>測試 Channel Secret<input name="channelSecret" type="password" minlength="16" maxlength="160" autocomplete="new-password"></label>
        </div>
        <button>儲存設定</button>
      </form>
    </fieldset>
    <fieldset>
      <legend>3. 付款測試</legend>
      <p data-internal-state></p>
      <button type="button" data-action="internal">驗證設定</button>
      <div data-provider-test>
        <p data-sandbox-state></p>
        <button type="button" data-action="startSandbox">建立 LINE Pay 測試單</button>
        <a data-payment-link target="_blank" rel="noopener noreferrer" hidden>開啟 LINE Pay 測試付款頁</a>
        <button type="button" data-action="checkSandbox">查詢並確認測試付款</button>
      </div>
      <details data-test-details>
        <summary>API 測試明細（JSON）</summary>
        <p data-test-status role="status"></p>
        <pre data-test-code hidden></pre>
      </details>
    </fieldset>
    <fieldset data-payment-switches>
      <legend>4. 手動開通</legend>
      <p data-live-state role="status"></p>
      <button type="button" data-action="activate">啟用現金設定</button>
      <button type="button" data-action="disable">停用此付款方式</button>
      <button type="button" data-action="enableStage" hidden>開放購物袋 Sandbox 測試</button>
      <button type="button" data-action="disableStage" hidden>暫停購物袋 Sandbox 測試</button>
    </fieldset>
  </section>
  <p data-status role="status" aria-live="polite"></p>
  <section data-sinopac hidden aria-label="永豐豐收款測試">
    <div data-sinopac-frame></div>
  </section>
  <section data-cathay hidden class="payment-admin-panel cathay-test" aria-labelledby="cathay-heading">
    <h3 id="cathay-heading">國泰世華虛擬帳號測試</h3>
    <p><strong>付款方式：銀行轉帳／虛擬帳號</strong>。顧客在銀行 App 或 ATM 輸入帳號轉帳；目前沒有掃碼付款規格。</p>
    <p>先試算 14 碼帳號的檢查碼。國泰尚未核發本店前 4 碼；此處不會建單或收款。</p>
    <div class="cathay-status-grid">
      <div><strong>虛擬帳號前 4 碼</strong><span>待國泰核發</span></div>
      <div><strong>入金資料查詢</strong><span>待 GlobalMyB2B 專用帳號與權限</span></div>
      <div><strong>結帳付款入口</strong><span>尚未啟用</span></div>
    </div>
    <p><a href="/merchant-payments/cathay-checkout-preview/" target="_blank" rel="noopener">開啟顧客端付款選擇與模擬匯款 ↗</a></p>
    <form data-cathay-form autocomplete="off">
      <label>銀行核發的前 4 碼<input name="prefix" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" placeholder="銀行核發後填入" required></label>
      <label>店家自編 9 碼<input name="merchantDigits" inputmode="numeric" pattern="[0-9]{9}" maxlength="9" placeholder="9 位數字" required></label>
      <div class="cathay-actions"><button type="submit">試算 14 碼帳號</button><button type="button" data-cathay-example>載入規格書範例</button></div>
    </form>
    <output data-cathay-result role="status" aria-live="polite">輸入前 4 碼與店家自編 9 碼後，可檢查末碼算法。</output>
    <p class="cathay-warning">試算結果不代表帳號已開通；請勿轉帳至此頁產生的號碼。</p>
  </section>
  <section data-bank-setup hidden aria-labelledby="payment-bank-heading">
    <fieldset>
      <legend id="payment-bank-heading"></legend>
      <p data-bank-product></p>
      <p data-bank-requirements></p>
      <a data-bank-document target="_blank" rel="noopener noreferrer">查看銀行說明</a>
    </fieldset>
  </section>`;

const bankSetup = {
  taishin: {
    title: '台新銀行 API', product: 'TSPG 信用卡收款（跳轉台新付款頁）',
    requirements: 'REST API v2.18 涵蓋信用卡授權、取消、請款、退貨與查單。待特店測試憑證與權限。',
    documentation: 'https://mcss.taishinbank.com.tw/TSMCS/ManualDownload.aspx'
  },
  tbb: {
    title: '台灣企銀 API', product: '網路購物 TWQR 收款',
    requirements: '待取得網路收款技術規格、測試環境與特店憑證。',
    documentation: 'https://www.tbb.com.tw/zh-tw/digital/payment/acquiring-business/twqr'
  }
};

const checkoutCategories = {
  cash: ['現金支付', '現場收款'], apple_pay: ['Apple Pay', '行動錢包'],
  line_pay: ['LINE Pay', '第三方支付'], twqr: ['TWQR', '掃碼收款'],
  wechat_pay: ['微信支付', '電子支付'], taiwan_pay: ['台灣 Pay', '掃碼支付'], jkopay: ['街口支付', '電子支付']
};

function stageCheckoutMode(provider) {
  if (provider.id === 'cash') return '櫃台待收款測試';
  if (provider.id === 'line_pay') return provider.stageEnabled && provider.configured && provider.sandbox?.status === 'verified' ?
    'LINE Pay 沙箱' : '主按鈕開啟站內模擬';
  if (provider.firstBankConfigured) return '第一銀行 TWQR 沙箱';
  if (provider.bankSandboxConfigured) return provider.id === 'twqr' ? '永豐虛擬帳號掃碼沙箱' : '永豐 Apple Pay 沙箱';
  return '站內模擬';
}

function checkoutIndicator(text, state) {
  const label = document.createElement('strong');
  label.className = 'payment-indicator';
  label.dataset.state = state;
  label.textContent = text;
  return label;
}

const errors = {
  access_denied: '店家代號或管理通行碼不符。',
  too_many_attempts: '短碼嘗試次數過多，請稍候一分鐘再試。',
  module_unavailable: '金流模組尚未啟用，或伺服器目前無法讀取。',
  invalid_credentials: '請檢查商戶測試憑證格式。',
  configure_first: '請先儲存該店的設定。',
  internal_test_first: '請先通過內部讀寫測試。',
  internal_preview_only: '本機預覽只測內部流程。請在 HTTPS 測試站驗證 LINE Pay Sandbox。',
  live_provider_unavailable: '此版尚未開放 LINE Pay 正式收款。',
  finish_pending_test: '還有一筆測試單。請先查詢，或確認要重建測試單。',
  verify_sandbox_first: '請先完成 NT$10 LINE Pay Sandbox 測試，再開放購物袋測試。',
  sandbox_test_first: '請先建立一筆 LINE Pay 測試單。',
  sandbox_request_failed: 'LINE Pay 測試單未建立。請檢查測試憑證及 Sandbox 設定。',
  sandbox_check_failed: 'LINE Pay 測試付款尚未驗證。可再次查詢。',
  invalid_password: '新密碼須為 12 到 128 個英數或符號，請勿包含空格。',
  password_unchanged: '請設定一組不同的新管理密碼。',
  password_unavailable: '這家店尚未開放自訂管理密碼。',
  invalid_settings: '格式不符，請檢查後再試。'
};
const sandboxStatus = { pending: '待付款或確認', verified: 'Sandbox 交易已確認', canceled: '已取消或逾時',
  failed: '付款失敗', request_failed: '建立測試單失敗', check_failed: '查詢或確認失敗' };
const testActions = ['internal', 'startSandbox', 'checkSandbox'];
const receiptMethods = { cash: '現金', apple_pay: 'Apple Pay', line_pay: 'LINE Pay', twqr: 'TWQR',
  wechat_pay: '微信支付', taiwan_pay: '台灣 Pay', jkopay: '街口支付',
  sinopac_google: 'Google Pay', sinopac_samsung: 'Samsung Pay', sinopac_jko: '街口支付',
  sinopac_px: '全支付', sinopac_ipass: '一卡通 iPASS MONEY', sinopac_plus: '全盈+PAY',
  sinopac_easy: '悠遊付', sinopac_card: '信用卡一次付清', sinopac_cup: '銀聯卡' };
const receiptSources = { simulation: '站內模擬', cash_test: '現金測試單',
  line_pay_sandbox: 'LINE Pay Sandbox', sinopac_sandbox: '永豐豐收款 Sandbox', first_bank_sandbox: '第一銀行 TWQR Sandbox' };
const receiptTime = new Intl.DateTimeFormat('zh-TW', {
  timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
});
const receiptStates = { ...sandboxStatus, verified: 'Sandbox 付款已確認', creating: '建立中／待查', request_lost: '未取得付款連結',
  authorized: '已授權，等待請款', refunded: '已退款', amount_mismatch: '付款金額不符', expired: '已逾期', request_failed: '建立測試單失敗',
  counter_pending: '待櫃台收款', kitchen_queued: '已送入測試廚房',
  simulation_pending: '模擬待確認', simulation_success: '模擬成功',
  simulation_cancel: '模擬取消', simulation_failure: '模擬失敗' };

export function parseLineImport(text) {
  const file = JSON.parse(text);
  const keys = ['schemaVersion', 'provider', 'environment', 'channelId'];
  if (!file || Object.keys(file).length !== keys.length || !keys.every(key => Object.hasOwn(file, key)) ||
      file.schemaVersion !== 1 || file.provider !== 'line_pay' || file.environment !== 'sandbox' ||
      typeof file.channelId !== 'string' || !/^\d{5,32}$/.test(file.channelId)) throw new Error('invalid_settings');
  return { channelId: file.channelId };
}

export function mountMerchantPayments(root) {
  root.innerHTML = markup;
  const find = selector => root.querySelector(selector);
  const status = find('[data-status]');
  const select = find('[data-provider]');
  const access = find('[data-access]');
  const passwordDetails = find('[data-admin-password]');
  const passwordForm = find('[data-password]');
  const passwordStatus = find('[data-password-status]');
  const config = find('[data-config]');
  const actions = [...root.querySelectorAll('[data-action]')];
  let store = '';
  const session = window.CoffeeMerchantSession;
  let signingIn = false;
  let model = null;
  const invoiceButton=find('[data-invoice-refresh]');
  invoiceButton.addEventListener('click',async()=>{
    if(!model)return;
    invoiceButton.disabled=true;
    find('[data-invoice-status]').textContent='正在讀取…';
    try{
      const reply=await fetch('/api/payments/invoice-readiness',{headers:{'X-Merchant-Store':store},cache:'no-store'});
      if(reply.status===401)session.invalidate(store);
      if(!reply.ok)throw Error('無法讀取開票準備狀態');
      const data=await reply.json();
      const names={merchantEInvoiceQualification:'店家電子發票資格',invoiceNumberRange:'發票字軌',
        turnkeyRegistration:'Turnkey 傳輸申請',transmissionCredentials:'傳輸帳號或憑證',
        officialTransmissionSpec:'正式傳輸規格確認'};
      const list=find('[data-invoice-checklist]');list.replaceChildren();
      for(const [key,label] of Object.entries(names)){
        const row=document.createElement('li');row.textContent=label+'：待店家取得或確認';list.append(row);
      }
      list.hidden=false;
      const orders=find('[data-invoice-orders]');const rows=orders.querySelector('ul');rows.replaceChildren();
      for(const order of data.orders){
        const row=document.createElement('li');row.textContent=order.orderNo+' · NT$'+order.amount+
          ' · '+(order.carrierMasked||'未填載具')+' · 沙箱未開票';rows.append(row);
      }
      if(!data.orders.length){const row=document.createElement('li');row.textContent='目前沒有購物車沙箱訂單。';rows.append(row);}
      orders.hidden=false;
      find('[data-invoice-status]').textContent='開票功能尚未啟用；資格、字軌、Turnkey 與憑證待完成。';
    }catch(error){find('[data-invoice-status]').textContent=error.message;}
    finally{invoiceButton.disabled=false;}
  });
  let checkoutVisibility;
  const requestedModule = new URLSearchParams(location.search).get('module');
  const initialModule = ['sinopac', 'twqr', 'cathay', 'taishin', 'tbb'].includes(requestedModule) ? requestedModule : 'line_pay';
  let selectedModule = initialModule;
  let busy = false;
  let runningTest = false;
  let testFailure = null;
  const defaultStore = root.getAttribute('store') || (window.COFFEE_STAGE ? 'jiaen-coffee' : '');
  const overview = root.hasAttribute('overview');
  if (overview) find('h2').textContent = '今日測試訂單';
  const sinopac = find('[data-sinopac]');
  const cathay = find('[data-cathay]');
  const sandboxFrame = find('[data-sinopac-frame]');
  const sandboxEvents = new AbortController();
  access.elements.store.value = defaultStore;
  const fixedStage = window.COFFEE_STAGE === true;
  const bankModes = { sinopac: 'full', apple_pay: 'apple', twqr: 'twqr' };
  const bankTitles = { full: '永豐豐收款沙箱測試台', apple: 'Apple Pay · 永豐豐收款沙箱', twqr: 'TWQR · 永豐豐收款沙箱' };
  function renderBankFrame(mode) {
    for (const frame of sandboxFrame.children) frame.hidden = frame.dataset.mode !== mode;
    if (!mode || [...sandboxFrame.children].some(frame => frame.dataset.mode === mode)) return;
    const frame = document.createElement('iframe');
    frame.dataset.mode = mode;
    frame.title = bankTitles[mode];
    frame.src = '/merchant-payments/sinopac/?v=1.1.148&mode=' + mode + '&store=' + encodeURIComponent(store);
    sandboxFrame.append(frame);
  }
  passwordDetails.hidden = !fixedStage || overview;
  if (fixedStage) {
    const field = access.elements.token;
    field.minLength = 10;
    field.removeAttribute('pattern');
    field.title = '請輸入目前的店家管理通行碼或自訂密碼。';
  }

  function render() {
    const bankMode = fixedStage && !overview && bankModes[selectedModule];
    const setup = bankSetup[selectedModule];
    find('[data-payment-modules]').hidden = !model || overview;
    find('[data-steps]').hidden = !model || overview || !!bankMode || !!setup || selectedModule === 'cathay';
    find('[data-other-providers]').hidden = selectedModule !== 'other';
    sinopac.hidden = !model || !bankMode;
    cathay.hidden = !model || selectedModule !== 'cathay';
    find('[data-bank-setup]').hidden = !model || !setup;
    if (model && setup) {
      find('#payment-bank-heading').textContent = setup.title;
      find('[data-bank-product]').textContent = setup.product;
      find('[data-bank-requirements]').textContent = setup.requirements;
      find('[data-bank-document]').href = setup.documentation;
    }
    renderBankFrame(!sinopac.hidden && bankMode);
    for (const tab of root.querySelectorAll('[data-module]')) {
      tab.setAttribute('aria-pressed', String(tab.dataset.module === selectedModule));
      tab.disabled = busy || !!bankModes[tab.dataset.module] && !fixedStage;
    }
    find('[data-lock]').hidden = !model;
    access.elements.store.disabled = !!model || busy;
    access.elements.token.hidden = !!model;
    access.elements.token.disabled = !!model || busy;
    access.elements.token.parentElement.hidden = !!model;
    access.querySelector('button').hidden = !!model;
    access.querySelector('button').disabled = busy || signingIn;
    find('[data-lock]').disabled = busy;
    passwordForm.querySelector('button').disabled = busy;
    const canReadReceipts = !!model?.providers.some(provider => typeof provider.stageEnabled === 'boolean');
    find('[data-receipts]').hidden = !fixedStage || (!!model && !canReadReceipts);
    find('[data-receipts-login]').hidden = !!model;
    receiptsButton.hidden = !canReadReceipts;
    receiptsDetails.hidden = !canReadReceipts;
    receiptsFilter.hidden = !canReadReceipts;
    receiptsSummary.hidden = !canReadReceipts;
    if (!model) return;
    renderCheckoutEntries();
    const current = model.providers.find(provider => provider.id === select.value);
    const line = current.id === 'line_pay';
    const supported = current.available;
    find('[data-payment-switches]').hidden = line && typeof current.stageEnabled !== 'boolean';
    find('[data-credentials]').hidden = !line;
    config.hidden = !supported;
    config.querySelector('button').disabled = busy;
    for (const field of config.querySelectorAll('input')) field.disabled = busy || !line;
    find('[data-setup-state]').textContent = current.firstBankConfigured ? '第一銀行 TWQR Sandbox 已設定，可在前台測試單據中核對。' :
      current.bankSandboxConfigured ? '永豐 Sandbox 已設定，可在前台測試單據中核對。' :
      current.simulationOnly ? '可在測試結帳使用站內模擬。永豐豐收款 Sandbox 待開通。' :
      !supported ? '此支付商的模組尚未安裝。' :
      current.configured ? (line ? '已儲存測試憑證。更換憑證後需重新驗證。' : '已儲存現金設定。') : '待設定。';
    find('[data-internal-state]').textContent = current.internalPassed ? '已通過後端設定寫入與讀回。' : '內部測試待執行。';
    find('[data-provider-test]').hidden = !line;
    const sandbox = current.sandbox;
    find('[data-sandbox-state]').textContent = sandbox ?
      sandboxStatus[sandbox.status] + ' · 訂單 ' + sandbox.id + (sandbox.transactionId ? ' · 交易 ' + sandbox.transactionId : '') : '尚未建立 Sandbox 測試單。';
    const trace = current.testTrace;
    const failure = testFailure?.provider === current.id ? testFailure.message : null;
    const message = current.firstBankConfigured ? '請在前台測試單據查看第一銀行回傳代碼。' :
      current.bankSandboxConfigured ? '請在前台測試單據查看永豐回傳代碼。' :
      current.simulationOnly ? '目前僅提供站內模擬，尚無永豐豐收款 API 測試紀錄。' :
      !supported ? '此付款方式尚未接入，沒有 API 測試紀錄。' :
      runningTest ? '正在執行測試…' : failure || (trace ? sandboxStatus[trace.status] :
      sandbox ? sandboxStatus[sandbox.status] + '。此筆交易尚無 API 呼叫明細。' :
      current.internalPassed ? '已通過巢栖後端讀寫測試。' : '尚未執行測試。');
    find('[data-test-status]').textContent = message;
    const details = {
      ...(current.internalTest ? { internal: { status: 'passed', ...current.internalTest } } : {}),
      ...(trace?.action === 'checkSandbox' && current.testRequestTrace?.orderId === trace.orderId ?
        { sandboxRequest: current.testRequestTrace } : {}),
      ...(trace ? { sandbox: trace } : {})
    };
    const code = find('[data-test-code]');
    code.hidden = !Object.keys(details).length;
    code.textContent = code.hidden ? '' : JSON.stringify(details, null, 2);
    const link = find('[data-payment-link]');
    link.hidden = !sandbox?.paymentUrl;
    if (sandbox?.paymentUrl) link.href = sandbox.paymentUrl;
    else link.removeAttribute('href');
    const stage = line && typeof current.stageEnabled === 'boolean';
    const cash = current.id === 'cash';
    find('[data-action="activate"]').hidden = !cash || current.enabled;
    find('[data-action="disable"]').hidden = !cash || !current.enabled;
    find('[data-action="enableStage"]').hidden = !stage || current.stageEnabled;
    find('[data-action="disableStage"]').hidden = !stage || !current.stageEnabled;
    const live = find('[data-live-state]');
    if (stage) {
      if (current.stageEnabled) live.textContent = '固定測試站購物袋已開放 LINE Pay Sandbox。';
      else if (sandbox?.status === 'verified') live.textContent = 'Sandbox 交易已確認。請按下方按鈕開放購物袋測試。';
      else if (!current.configured) live.textContent = '請先到第 2 區儲存 LINE Pay Sandbox 憑證。';
      else if (!current.internalPassed) live.textContent = '請先到第 3 區執行「驗證設定」。';
      else if (sandbox?.status === 'pending') live.textContent = '在第 3 區完成測試付款後，按下方按鈕查詢這筆交易。確認已付款後會自動開放購物袋測試。';
      else live.textContent = '請到第 3 區建立 LINE Pay 測試單，完成付款並確認結果後即可開通。';
    } else if (line) {
      live.textContent = 'LINE Pay 正式收款目前關閉。';
    } else if (cash) {
      live.textContent = current.enabled ? '現金已啟用。' : current.internalPassed ? '請按下方按鈕啟用現金。' :
        current.configured ? '請先到第 3 區執行「驗證設定」。' : '請先到第 2 區儲存現金設定。';
    } else if (current.firstBankConfigured) {
      live.textContent = '第一銀行 TWQR Sandbox 已設定。請從前台結帳測試，再到第 5 區核對單據。';
    } else if (current.bankSandboxConfigured) {
      live.textContent = '永豐 Sandbox 已設定。請從前台結帳測試，再到第 5 區核對單據。';
    } else if (current.simulationOnly) {
      live.textContent = current.id === 'twqr' ?
        '第一銀行 TWQR 測試需在 Cloudflare 設定憑證與開通變數。目前可使用站內模擬。' :
        '目前可使用站內模擬。永豐 Sandbox 需先完成伺服器端設定。';
    } else {
      live.textContent = '此付款方式尚未開通。';
    }
    const enabledActions = {
      internal: current.configured,
      startSandbox: line && current.internalPassed,
      checkSandbox: line && sandbox?.status === 'pending',
      activate: cash && current.internalPassed && !current.enabled,
      disable: cash && current.enabled,
      enableStage: stage && !current.stageEnabled && ['pending', 'verified'].includes(sandbox?.status),
      disableStage: stage && current.stageEnabled
    };
    for (const button of actions) button.disabled = busy || !enabledActions[button.dataset.action];
    select.disabled = busy;
  }

  function renderCheckoutEntries() {
    const onStage = fixedStage && model.providers.some(provider => typeof provider.stageEnabled === 'boolean');
    find('[data-checkout-scope]').textContent = onStage ? '依此瀏覽器的固定測試站結帳設定顯示。' : '依本店正式付款設定顯示。';
    const providerRows = onStage ? model.providers : model.providers.filter(provider => provider.enabled);
    const list = find('[data-checkout-entries]');
    const bankPayments = model.providers.filter(provider => provider.bankSandboxConfigured)
      .map(provider => provider.id === 'twqr' ? 'TWQR（虛擬帳號掃碼）' : checkoutCategories[provider.id]?.[0] || provider.label);
    const bankReadiness = find('[data-sinopac-readiness]');
    bankReadiness.replaceChildren(checkoutIndicator(bankPayments.length ? '沙箱入口已開放' : '沙箱測試台', bankPayments.length ? 'ready' : 'notice'));
    if (bankPayments.length) bankReadiness.append(' · ' + bankPayments.join('、'));
    list.replaceChildren(...providerRows.map(provider => {
      const [name, category] = checkoutCategories[provider.id] || [provider.label, ''];
      const visible = checkoutVisibility?.[provider.id];
      const nameTag = document.createElement('dt');
      nameTag.textContent = name;
      const detail = document.createElement('dd');
      const sandboxReady = provider.bankSandboxConfigured || provider.firstBankConfigured ||
        provider.id === 'line_pay' && provider.stageEnabled && provider.configured && provider.sandbox?.status === 'verified';
      detail.append(category ? category + ' · ' : '');
      if (onStage) {
        detail.append(visible === true ? '已顯示' : visible === false ? '已隱藏' : '顯示狀態未確認', ' · ');
        const mode = stageCheckoutMode(provider);
        detail.append(checkoutIndicator(sandboxReady ? '沙箱已接通' : mode, sandboxReady ? 'ready' : 'notice'));
        if (sandboxReady) detail.append(' · ' + mode);
      } else {
        detail.append(checkoutIndicator('已啟用', 'ready'));
      }
      return [nameTag, detail];
    }).flat());
    const cathayName = document.createElement('dt');
    cathayName.textContent = '國泰世華虛擬帳號';
    const cathayState = document.createElement('dd');
    cathayState.textContent = '銀行轉帳 · 待核發帳號前 4 碼 · 尚未開放結帳';
    list.append(cathayName, cathayState);
    if (!providerRows.length) find('[data-checkout-scope]').textContent = '目前店家設定沒有已啟用的正式付款入口。';
  }

  async function loadCheckoutVisibility() {
    if (!fixedStage || !model?.providers.some(provider => typeof provider.stageEnabled === 'boolean')) return;
    const session = model;
    try {
      const reply = await fetch('/api/payments/admin/simulation-visibility', { cache: 'no-store', signal: AbortSignal.timeout(5000) });
      if (!reply.ok) return;
      if (reply.status === 401) session.invalidate(store);
      const result = await reply.json();
      if (model !== session || result.stage !== true) return;
      checkoutVisibility = result.visibility;
      renderCheckoutEntries();
    } catch { /* The visibility labels remain unconfirmed. */ }
  }

  const receiptsButton = find('[data-receipts-refresh]');
  const receiptsStatus = find('[data-receipts-status]');
  const receiptsDetails = find('[data-receipts-details]');
  const receiptsList = find('[data-receipts-list]');
  const receiptsFilter = find('[data-receipts-filter]');
  const receiptsSummary = find('[data-receipts-summary]');
  const rangeSelect = find('[data-receipts-range]');
  const hours = find('[data-receipts-hours]');
  const customRange = find('[data-receipts-custom]');
  const moreReceipts = find('[data-receipts-more]');
  const rangeKey = 'chaoxi.stage.receipt-range';
  let nextReceipt, listRange, receiptRequest = 0, summaryRequest = 0, summaryTimer;
  try {
    const saved = JSON.parse(localStorage.getItem(rangeKey));
    if ([...rangeSelect.options].some(option => option.value === saved?.selection)) rangeSelect.value = saved.selection;
    if (saved?.hours > 0 && saved.hours <= 24) hours.value = saved.hours;
  } catch {}
  customRange.hidden = rangeSelect.value !== 'custom';
  const hasStageReceipts = () => model?.providers.some(provider => typeof provider.stageEnabled === 'boolean');
  const money = value => 'NT$' + value.toLocaleString('zh-TW');
  async function refreshSummary() {
    clearTimeout(summaryTimer);
    if (!hasStageReceipts()) return;
    const session = model;
    const request = ++summaryRequest;
    if (!receiptsSummary.textContent) receiptsSummary.textContent = '正在讀取今日測試訂單…';
    try {
      const response = await fetch('/api/payments/onboarding?view=receipt-summary', {
        headers: { 'X-Merchant-Store': store }, cache: 'no-store'
      });
      if (!response.ok) throw new Error();
      const totals = await response.json();
      if (session !== model || request !== summaryRequest) return;
      receiptsSummary.textContent = totals.date.replaceAll('-', '/') + '（台北時間） · 今日測試訂單 ' +
        totals.orders + ' 筆 · 待付款 ' + totals.pending + ' 筆 · 已確認 ' + totals.confirmed +
        ' 筆（' + money(totals.confirmedAmount) + '） · 建單未完成 ' + totals.incomplete + ' 筆';
      summaryTimer = setTimeout(() => {
        void refreshSummary();
        if (listRange === 'today') void refreshReceipts();
      }, Math.max(1000, totals.resetsAt - Date.now() + 1000));
    } catch {
      if (session === model && request === summaryRequest) receiptsSummary.textContent = '暫時無法讀取今日累計。';
    }
  }

  async function refreshReceipts({ append = false } = {}) {
    if (!hasStageReceipts()) return;
    const selection = rangeSelect.value;
    if (!append && selection === 'custom' && !hours.reportValidity()) return;
    const range = append ? listRange : selection === 'custom' ? String(hours.valueAsNumber) : selection;
    if (!append) {
      listRange = range;
      nextReceipt = null;
      moreReceipts.hidden = true;
      try { localStorage.setItem(rangeKey, JSON.stringify({ selection, hours: hours.valueAsNumber })); } catch {}
    }
    const session = model;
    const request = ++receiptRequest;
    receiptsButton.disabled = true;
    moreReceipts.disabled = true;
    receiptsStatus.textContent = '正在讀取前台單據…';
    try {
      const params = new URLSearchParams({ view: 'receipts', range });
      if (append && nextReceipt) params.set('before', nextReceipt);
      const response = await fetch('/api/payments/onboarding?' + params, {
        headers: { 'X-Merchant-Store': store }, cache: 'no-store'
      });
      if (!response.ok) throw new Error();
      const { receipts, next } = await response.json();
      if (session !== model || request !== receiptRequest) return;
      const cards = receipts.map(order => {
        const row = document.createElement('li');
        const entry = document.createElement('details');
        const title = document.createElement('summary');
        const created = Date.parse(order.createdAt);
        const transaction = Date.parse(order.transactionAt);
        title.textContent = [receiptMethods[order.method], receiptSources[order.source],
          receiptStates[order.status] || order.status, 'NT$' + order.amount,
          Number.isFinite(transaction) ? '交易 ' + receiptTime.format(transaction) :
            Number.isFinite(created) ? '建立 ' + receiptTime.format(created) : '時間未提供'].join(' · ');
        const times = document.createElement('p');
        times.textContent = '訂單建立時間 ' + (Number.isFinite(created) ? receiptTime.format(created) : '未提供') +
          (Number.isFinite(transaction) ? ' · 交易結果時間 ' + receiptTime.format(transaction) : '');
        const ids = document.createElement('p');
        ids.textContent = [order.orderId, order.ticket ? '取餐號 ' + order.ticket : '',
          order.transactionId ? '交易 ' + order.transactionId : '', order.table ? '桌號 ' + order.table : '',
          order.returnCode ? '回傳 ' + order.returnCode : ''].filter(Boolean).join(' · ');
        const items = document.createElement('p');
        items.textContent = order.items.map(item => item.label + '／' + item.option + ' × ' + item.quantity +
          (Array.isArray(item.bundleItems) ? '（每份：' + item.bundleItems.map(part => part.label + ' × ' + part.quantity).join('、') + '）' : '')
        ).join('、');
        entry.append(title, times, ids, items);
        row.append(entry);
        if (order.apiResults) {
          const detail = document.createElement('details');
          const heading = document.createElement('summary');
          heading.textContent = (order.source === 'first_bank_sandbox' ? '第一銀行' : '永豐') + ' API 測試明細（JSON）';
          const code = document.createElement('pre');
          code.setAttribute('data-test-code', '');
          code.textContent = JSON.stringify({
            orderId: order.orderId, method: order.method, amount: order.amount, currency: 'TWD',
            transactionId: order.transactionId, ...order.apiResults
          }, null, 2);
          detail.append(heading, code);
          entry.append(detail);
        }
        return row;
      });
      if (append) receiptsList.append(...cards);
      else receiptsList.replaceChildren(...cards);
      receiptsDetails.open = receiptsList.childElementCount > 0;
      nextReceipt = next;
      moreReceipts.hidden = !nextReceipt;
      receiptsStatus.textContent = receiptsList.childElementCount ? '已顯示 ' + receiptsList.childElementCount +
        ' 筆測試單據。' : '這個時間範圍沒有測試單據。';
    } catch {
      if (session === model && request === receiptRequest) receiptsStatus.textContent = '暫時無法讀取單據，請再試一次。';
    } finally {
      if (request === receiptRequest) {
        receiptsButton.disabled = false;
        moreReceipts.disabled = false;
      }
    }
  }
  rangeSelect.addEventListener('change', () => {
    customRange.hidden = rangeSelect.value !== 'custom';
    if (customRange.hidden) void refreshReceipts();
    else hours.focus();
  });
  hours.addEventListener('keydown', event => {
    if (event.key === 'Enter') {
      event.preventDefault();
      if (!receiptsButton.disabled) receiptsButton.click();
    }
  });
  receiptsButton.addEventListener('click', () => {
    void refreshSummary();
    void refreshReceipts();
  });
  moreReceipts.addEventListener('click', () => void refreshReceipts({ append: true }));

  async function run(payload) {
    if (busy) return;
    busy = true;
    const requestStore = store;
    runningTest = testActions.includes(payload?.action);
    if (runningTest) {
      testFailure = null;
      find('[data-test-details]').open = true;
    }
    status.textContent = '處理中…';
    render();
    try {
      const reply = await fetch('/api/payments/onboarding', {
        method: payload ? 'POST' : 'GET',
        headers: { 'X-Merchant-Store': store,
          ...(payload ? { 'Content-Type': 'application/json' } : {}) },
        body: payload ? JSON.stringify(payload) : undefined,
        cache: 'no-store'
      });
      const result = await reply.json();
      if (!root.isConnected || store !== requestStore || !session.authenticated(requestStore)) return;
      if (reply.status === 401) session.invalidate(requestStore);
      if (!reply.ok && runningTest && model && result.testTrace)
        model.providers.find(provider => provider.id === payload.provider).testTrace = result.testTrace;
      if (!reply.ok) throw Object.assign(new Error(result.error), { returnCode: result.returnCode });
      if (!model) {
        select.replaceChildren(...result.providers.map(provider =>
          new Option(provider.label + (provider.firstBankConfigured ? '（第一銀行 Sandbox）' : provider.bankSandboxConfigured ? '（永豐 Sandbox）' :
            provider.simulationOnly ? '（站內模擬）' : provider.available ? '' : '（待接入）'), provider.id)));
        select.value = 'line_pay';
        if (!select.value) {
          selectedModule = 'other';
          select.selectedIndex = 0;
        }
      }
      model = result;
      if (!overview && (!payload || !checkoutVisibility)) void loadCheckoutVisibility();
      if (!payload && hasStageReceipts()) {
        void refreshSummary();
        void refreshReceipts();
      }
      status.textContent = payload ? '已從後端讀回更新結果。' : '已讀取店家設定。';
      if (payload?.action === 'configure') config.reset();
      return true;
    } catch (error) {
      const code = /^\d{4}$/.test(error.returnCode || '') ? '（LINE Pay ' + error.returnCode + '）' : '';
      status.textContent = (errors[error.message] || '操作未完成，請重試。') + code;
      if (runningTest) testFailure = { provider: payload.provider, message: status.textContent };

    } finally {
      busy = false;
      runningTest = false;
      render();
    }
  }

  access.addEventListener('submit', async event => {
    event.preventDefault();
    if (signingIn || busy) return;
    store = access.elements.store.value.trim();
    const passcode = access.elements.token.value.trim();
    access.elements.token.value = '';
    signingIn = true;
    render();
    try {
      await session.login(store, passcode);
      if (root.isConnected) await run();
    } catch (error) {
      status.textContent = error.message;
    } finally {
      signingIn = false;
      render();
    }
  });
  function lock(message = '') {
    store = '';
    model = null;
    checkoutVisibility = undefined;
    clearTimeout(summaryTimer);
    receiptsSummary.textContent = '';
    receiptsStatus.textContent = '';
    receiptsDetails.open = false;
    receiptsList.replaceChildren();
    nextReceipt = null;
    moreReceipts.hidden = true;
    testFailure = null;
    selectedModule = initialModule;
    sandboxFrame.replaceChildren();
    find('[data-test-details]').open = false;
    find('[data-test-code]').textContent = '';
    config.reset();
    passwordForm.reset();
    passwordDetails.open = false;
    passwordStatus.textContent = '';
    access.reset();
    access.elements.store.value = defaultStore;
    find('[data-import]').textContent = '';
    status.textContent = message;
    render();
  }
  find('[data-lock]').addEventListener('click', async () => {
    try { await session.logout(store); }
    catch (error) { status.textContent = error.message; }
  });
  function syncSession(event) {
    const selectedStore = (store || access.elements.store.value).trim();
    if (!selectedStore || event && event.detail.store !== selectedStore || signingIn || !root.isConnected) return;
    if (session.authenticated(selectedStore)) {
      store = selectedStore;
      if (!model) void run();
    } else if (model) lock('已登出店家。');
  }
  window.addEventListener('merchant-session-change', syncSession, { signal: sandboxEvents.signal });
  if (defaultStore) void session.check(defaultStore).then(() => syncSession()).catch(() => {});
  passwordForm.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy) return;
    const selectedStore = (store || access.elements.store.value).trim();
    const { current, password, confirmPassword } = Object.fromEntries(new FormData(passwordForm));
    if (!selectedStore || password !== confirmPassword) {
      passwordStatus.textContent = selectedStore ? '兩次輸入的新密碼不相同。' : '請先填寫上方的店家代號。';
      return;
    }
    busy = true;
    passwordStatus.textContent = '正在更新管理密碼…';
    render();
    try {
      const reply = await fetch('/api/payments/onboarding/password', { method: 'POST',
        headers: { 'X-Merchant-Store': selectedStore, 'Content-Type': 'application/json' },
        body: JSON.stringify({ current, password }), cache: 'no-store' });
      const result = await reply.json();
      if (!reply.ok) throw new Error(result.error);
      try { await session.logout(selectedStore); }
      catch { session.invalidate(selectedStore); }
      lock('已儲存新管理密碼，請用新密碼重新登入。');
      access.elements.store.value = selectedStore;
    } catch (error) {
      passwordForm.elements.current.value = '';
      passwordStatus.textContent = errors[error.message] || '無法更新管理密碼，請稍後重試。';
    } finally {
      busy = false;
      render();
      if (!passwordDetails.open) access.elements.token.focus();
    }
  });
  for (const tab of root.querySelectorAll('[data-module]')) tab.addEventListener('click', () => {
    selectedModule = tab.dataset.module;
    if (selectedModule === 'line_pay') select.value = 'line_pay';
    if (selectedModule === 'other' && select.value === 'line_pay' && [...select.options].some(option => option.value === 'cash')) select.value = 'cash';
    config.reset();
    find('[data-import]').textContent = '';
    render();
  });
  find('[data-cathay-example]').addEventListener('click', () => {
    const form = find('[data-cathay-form]');
    form.elements.prefix.value = '8888';
    form.elements.merchantDigits.value = '043000001';
    find('[data-cathay-result]').textContent = '已載入國泰試算表範例，按「試算 14 碼帳號」驗證算法。範例不能用於收款。';
  });
  find('[data-cathay-form]').addEventListener('submit', event => {
    event.preventDefault();
    const form = event.currentTarget;
    if (!form.reportValidity()) return;
    const example = form.elements.prefix.value === '8888' && form.elements.merchantDigits.value === '043000001';
    find('[data-cathay-result]').textContent = (example ? '規格書範例：' : '檢查碼試算：') +
      cathayVirtualAccount(form.elements.prefix.value, form.elements.merchantDigits.value) + '。尚未啟用收款。';
  });
  if (typeof window !== 'undefined') window.addEventListener('message', event => {
    const frame = [...sandboxFrame.children].find(child => event.source === child.contentWindow);
    if (!model || !root.isConnected || !frame || event.source !== frame.contentWindow || event.origin !== location.origin) return;
    if (event.data?.type === 'sinopac-sandbox-size' && Number.isFinite(event.data.height)) {
      frame.style.height = Math.max(350, Math.min(6000, event.data.height)) + 'px';
    }
  }, { signal: sandboxEvents.signal });
  if (typeof window !== 'undefined') window.addEventListener('storage', event => {
    if (event.key === 'chaoxi.stage.simulation-visibility.updated') void loadCheckoutVisibility();
  }, { signal: sandboxEvents.signal });
  select.addEventListener('change', () => {
    config.reset();
    find('[data-import]').textContent = '';
    render();
  });
  config.elements.file.addEventListener('change', async () => {
    const file = config.elements.file.files?.[0];
    if (!file) return;
    const notice = find('[data-import]');
    const selectedStore = store;
    try {
      if (file.size > 4096) throw new Error();
      const data = parseLineImport(await file.text());
      if (store !== selectedStore || select.value !== 'line_pay') return;
      config.elements.channelId.value = data.channelId;
      notice.textContent = '已帶入測試 Channel ID ' + data.channelId + '。請手動填寫 Channel Secret。';
    } catch {
      notice.textContent = '檔案格式不符。請使用 LINE Pay Sandbox 設定範例。';
    } finally {
      config.elements.file.value = '';
    }
  });
  config.addEventListener('submit', event => {
    event.preventDefault();
    const provider = select.value;
    if (provider === 'cash') return void run({ action: 'configure', provider });
    const channelId = config.elements.channelId.value.trim();
    const channelSecret = config.elements.channelSecret.value.trim();
    if (!channelId || !channelSecret) {
      status.textContent = '請填寫測試 Channel ID 和 Channel Secret。';
      return;
    }
    const pending = model.providers.find(row => row.id === provider)?.sandbox?.status === 'pending';
    if (pending && !confirm('更換憑證會清除這筆待確認的 Sandbox 測試單。要繼續嗎？')) return;
    config.elements.channelSecret.value = '';
    void run({ action: 'configure', provider, channelId, channelSecret, replace: pending });
  });
  for (const button of actions) button.addEventListener('click', async () => {
    if (busy || !model) return;
    const provider = select.value;
    const action = button.dataset.action;
    const current = model.providers.find(row => row.id === provider);
    const replace = action === 'startSandbox' && current.sandbox?.status === 'pending';
    if (replace && !confirm('要以新測試單取代尚未確認的舊單嗎？')) return;
    if (action === 'activate' && !confirm('確定替此店家啟用現金付款設定？')) return;
    if (action === 'enableStage' && current.sandbox?.status === 'pending') {
      if (!await run({ action: 'checkSandbox', provider })) return;
      if (model?.providers.find(row => row.id === provider)?.sandbox?.status !== 'verified') {
        status.textContent = '這筆 Sandbox 測試單尚未確認付款，購物袋測試尚未開放。';
        return;
      }
    }
    await run({ action, provider, replace });
  });
  render();
  return () => {
    sandboxEvents.abort();
    clearTimeout(summaryTimer);
    model = null;
  };
}

if (typeof customElements !== 'undefined' && !customElements.get('merchant-payment-admin')) {
  customElements.define('merchant-payment-admin', class extends HTMLElement {
    connectedCallback() { if (!this.firstElementChild) this.disconnectPayments = mountMerchantPayments(this); }
    disconnectedCallback() {
      this.disconnectPayments?.();
      this.replaceChildren();
    }
  });
}

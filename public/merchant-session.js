(function (global) {
  'use strict';
  const defaultStore = 'jiaen-coffee';
  const states = new Map();
  const checks = new Map();
  const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('coffee-merchant-session') : null;
  const authenticated = (store = defaultStore) => states.get(store) === true;

  function update(store, value) {
    if (states.get(store) === value) return;
    states.set(store, value);
    global.dispatchEvent(new CustomEvent('merchant-session-change', { detail: { store, authenticated: value } }));
  }

  async function request(store, input) {
    const response = await fetch('/api/payments/onboarding/session', {
      credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(8000),
      headers: { 'X-Merchant-Store': store, ...(input ? { 'Content-Type': 'application/json' } : {}) },
      ...(input ? { method: 'POST', body: JSON.stringify(input) } : {})
    });
    const data = await response.json();
    if (!response.ok) {
      throw new Error(response.status === 401 ? '店家管理通行碼不符。' :
        response.status === 429 ? '嘗試次數過多，請稍候再試。' : '目前無法連線到店家登入服務。');
    }
    return data.authenticated === true;
  }

  function check(store = defaultStore) {
    if (checks.has(store)) return checks.get(store);
    const pending = request(store).then(value => {
      if (checks.get(store) === pending) update(store, value);
      return authenticated(store);
    }).finally(() => {
      if (checks.get(store) === pending) checks.delete(store);
    });
    checks.set(store, pending);
    return pending;
  }

  async function change(store, input) {
    await checks.get(store)?.catch(() => {});
    checks.delete(store);
    const value = await request(store, input);
    checks.delete(store);
    update(store, value);
    channel?.postMessage({ store });
    return value;
  }

  function invalidate(store = defaultStore) {
    checks.delete(store);
    update(store, false);
    channel?.postMessage({ store });
  }

  channel?.addEventListener('message', event => {
    const store = event.data?.store;
    if (typeof store !== 'string' || !states.has(store)) return;
    checks.delete(store);
    void check(store).catch(() => {});
  });

  global.CoffeeMerchantSession = {
    authenticated, check, invalidate,
    login: (store, passcode) => change(store, { action: 'login', passcode }),
    logout: (store = defaultStore) => change(store, { action: 'logout' })
  };
})(window);

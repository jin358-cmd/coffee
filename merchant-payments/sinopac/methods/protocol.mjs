const hosts = ['https://sandbox.sinopac.com', 'https://apisbx.sinopac.com'];

export function sandboxPaymentLink(value, walletOrigins = []) {
  if (typeof value !== 'string' || !URL.canParse(value)) return undefined;
  const url = new URL(value);
  if (url.origin === 'http://sandbox.sinopac.com') url.protocol = 'https:';
  if (url.username || url.password) return undefined;
  if ((hosts.includes(url.origin) && url.pathname.toLowerCase().startsWith('/qpay.webpaysite/')) ||
      walletOrigins.includes(url.origin)) return url.href;
}

export function walletSandboxOrigins(env, sub) {
  try {
    const origin = JSON.parse(env.SINOPAC_WALLET_SANDBOX_ORIGINS || '{}')[sub];
    if (typeof origin !== 'string' || !URL.canParse(origin)) return [];
    const url = new URL(origin);
    if (url.origin === origin && url.protocol === 'https:' && !url.port &&
        !['funbiz.sinopac.com', 'api.sinopac.com'].includes(url.hostname)) return [origin];
  } catch {}
  return [];
}

const banks = {
  M: { param: 'MobileParam', url: 'MobilePayURL', create: sub => ({ ChoosePay: sub }) },
  C: { param: 'CardParam', url: 'CardPayURL', create: sub => ({ AutoBilling: 'Y', PayTypeSub: sub }) },
  W: { param: 'WalletParam', url: 'WalletPayURL', create: sub => ({ PayTypeSub: sub }) }
};

export function paymentMethod(label, type, sub, { offline = false } = {}) {
  const family = banks[type];
  const rawLink = row => row[family.param]?.[family.url] ?? row[family.url];
  return Object.freeze({
    label, type, sub, offline,
    create: offline ? payCode => ({ PayTypeSub: sub, PayCode: payCode }) :
      () => ({ PayType: type, [family.param]: family.create(sub) }),
    query: orderNo => type === 'W' ? {
      service: 'WalletPayOrderQuery',
      body: { OrderNo: orderNo, PayType: type, PayTypeSub: sub, PayMode: offline ? 'Offline' : 'Online' }
    } : { service: 'OrderQuery', body: { OrderNo: orderNo, PayType: type } },
    matches(row, { query = false } = {}) {
      if (row?.PayType !== type) return false;
      const actual = row.PayTypeSub ?? row[family.param]?.PayTypeSub ?? (type === 'M' ? row.MobileParam?.ChoosePay : undefined);
      return (actual == null ? type !== 'W' || !query : actual === sub) &&
        (!row.PayMode || row.PayMode === (offline ? 'Offline' : 'Online'));
    },
    rawLink,
    link: (row, walletOrigins) => sandboxPaymentLink(rawLink(row), type === 'W' ? walletOrigins : undefined),
    paymentStatus: row => row.PayStatus ?? row[family.param]?.PayStatus
  });
}

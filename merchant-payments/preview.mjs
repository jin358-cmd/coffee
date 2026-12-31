// Loopback preview for the independent module. All settings are discarded on exit.
import { createServer } from 'node:http';
import { createHash, randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { handlePaymentOnboarding, MerchantPaymentStore } from './index.mjs';

const files = {
  '/': ['index.html', 'text/html'],
  '/merchant-payments/': ['index.html', 'text/html'],
  '/merchant-payments/admin.css': ['admin.css', 'text/css'],
  '/merchant-payments/admin.js': ['admin.js', 'text/javascript']
};
const token = randomBytes(24).toString('hex');
const data = new Map();
const env = {
  MERCHANT_PAYMENT_ADMINS: JSON.stringify({ chaoxi: createHash('sha256').update(token).digest('hex') }),
  MERCHANT_PAYMENT_VAULT_KEY: randomBytes(32).toString('hex'),
  MERCHANT_PAYMENT_INTERNAL_ONLY: 'true',
  MERCHANT_PAYMENT_STORE: { idFromName: name => name, get: () => object }
};
const storage = { get: key => structuredClone(data.get(key)), put: (key, value) => data.set(key, structuredClone(value)) };
const object = new MerchantPaymentStore({ storage }, env);

const server = createServer(async (incoming, outgoing) => {
  try {
    const origin = env.MERCHANT_PAYMENT_ORIGIN;
    if (incoming.headers.host !== new URL(origin).host || !incoming.url.startsWith('/'))
      return outgoing.writeHead(403).end();
    const url = new URL(origin + incoming.url);
    if (url.pathname === '/api/payments/onboarding') {
      const request = new Request(url, {
        method: incoming.method, headers: incoming.headers,
        ...(incoming.method === 'POST' ? { body: incoming, duplex: 'half' } : {})
      });
      const response = await handlePaymentOnboarding(request, env);
      outgoing.writeHead(response.status, Object.fromEntries(response.headers)).end(Buffer.from(await response.arrayBuffer()));
      return;
    }
    if (!Object.hasOwn(files, url.pathname)) return outgoing.writeHead(404).end();
    const [name, type] = files[url.pathname];
    const file = await readFile(new URL('../public/merchant-payments/' + name, import.meta.url));
    outgoing.writeHead(200, { 'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-store' }).end(file);
  } catch {
    outgoing.writeHead(500).end();
  }
});

server.listen(0, '127.0.0.1', () => {
  env.MERCHANT_PAYMENT_ORIGIN = 'http://127.0.0.1:' + server.address().port;
  console.log('本機預覽 ' + env.MERCHANT_PAYMENT_ORIGIN);
  console.log('店家代號 chaoxi');
  console.log('臨時管理通行碼 ' + token);
});

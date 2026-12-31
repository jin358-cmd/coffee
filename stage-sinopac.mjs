import { stageOrigin } from './stage-origin.mjs';
import { createHash, randomBytes } from 'node:crypto';
import { readBody } from './merchant-payments/index.mjs';
import { linePayStageAllowed, linePayStageStore } from './merchant-payments/stage-orders.mjs';
import { sinopacOrderId } from './merchant-payments/sinopac-stage-orders.mjs';

const base = '/api/payments/sinopac-stage';
const header = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
const fail = (error, status) => Response.json({ error }, { status, headers: header });
const cookieName = '__Host-chaoxi-sinopac-sbx';
export async function stageSinopac(req, env) {
  const { origin, pathname, searchParams } = new URL(req.url);
  if (![base, base + '/notify', base + '/return'].includes(pathname)) return null;
  const binding = env.MERCHANT_PAYMENT_STORE;
  if (origin !== stageOrigin(env) || !linePayStageAllowed(env, linePayStageStore) || typeof binding?.idFromName !== 'function')
    return fail('sinopac_unavailable', 503);
  const id = searchParams.get('order');
  if (pathname === base + '/return') {
    if (!['POST', 'GET'].includes(req.method) || !sinopacOrderId.test(id || '')) return fail('invalid_order', 422);
    return new Response(null, { status: 303, headers: { ...header, Location: origin + '/?sinopacOrder=' + id } });
  }
  const session = /(?:^|;\s*)__Host-chaoxi-sinopac-sbx=([a-f0-9]{48})(?=;|$)/.exec(req.headers.get('Cookie') || '')?.[1];
  let input = { action: 'capability' };
  try {
    if (pathname === base + '/notify') {
      if (req.method !== 'POST' || !sinopacOrderId.test(id || '')) return fail('invalid_notification', 422);
      const { ShopNo, ShopNO, PayToken } = await readBody(req);
      if (ShopNo && ShopNO && ShopNo !== ShopNO) return fail('invalid_notification', 422);
      input = { action: 'notify', id, shop: ShopNo ?? ShopNO, payToken: PayToken };
    } else {
      const from = req.headers.get('Origin');
      if (from && from !== origin || req.headers.get('Sec-Fetch-Site') === 'cross-site') return fail('origin_denied', 403);
      if (req.method === 'POST') {
        if (from !== origin) return fail('origin_denied', 403);
        if (!session) return fail('initialize_stage_session', 409);
        input = await readBody(req);
        if (!['start', 'status'].includes(input?.action)) return fail('invalid_order', 422);
        input.actor = createHash('sha256').update(session).digest('hex');
      } else if (req.method !== 'GET') return fail('method_not_allowed', 405);
    }
  } catch { return fail('invalid_order', 422); }
  try {
    const object = binding.get(binding.idFromName('merchant-payments:v1:' + linePayStageStore));
    const response = await object.fetch(new Request('https://merchant-payments.internal/sinopac/' + linePayStageStore, {
      method: 'POST', body: JSON.stringify(input)
    }));
    const headers = { ...header, 'Content-Type': 'application/json; charset=utf-8' };
    if (req.method === 'GET' && response.ok && !session)
      headers['Set-Cookie'] = cookieName + '=' + randomBytes(24).toString('hex') + '; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=86400';
    return new Response(response.body, { status: response.status, headers });
  } catch { return fail('sinopac_unavailable', 503); }
}

import { stageOrigin } from './stage-origin.mjs';
import { createHash, randomBytes } from 'node:crypto';
import { readBody } from './merchant-payments/index.mjs';
import { linePayStageAllowed, linePayStageStore } from './merchant-payments/stage-orders.mjs';
import { firstBankOrderId, firstBankPath } from './merchant-payments/firstbank.mjs';

const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
const fail = (error, status) => Response.json({ error }, { status, headers });
const cookie = '__Host-chaoxi-firstbank-sbx';

export async function stageFirstBank(request, env) {
  const { origin, pathname, searchParams } = new URL(request.url);
  if (![firstBankPath, firstBankPath + '/notify', firstBankPath + '/return'].includes(pathname)) return null;
  const binding = env.MERCHANT_PAYMENT_STORE;
  if (origin !== stageOrigin(env) || !linePayStageAllowed(env, linePayStageStore) || typeof binding?.idFromName !== 'function')
    return fail('first_bank_unavailable', 503);
  const session = /(?:^|;\s*)__Host-chaoxi-firstbank-sbx=([a-f0-9]{48})(?=;|$)/.exec(request.headers.get('Cookie') || '')?.[1];
  let input = { action: 'capability' };
  try {
    if (pathname === firstBankPath + '/return') {
      if (!['GET', 'POST'].includes(request.method)) return fail('method_not_allowed', 405);
      const id = searchParams.get('order') ?? (request.method === 'POST' ?
        (await readBody(request, { form: true, rejectDuplicateFields: true })).OrderId : null);
      if (!firstBankOrderId.test(id || '')) return fail('invalid_order', 422);
      return new Response(null, { status: 303, headers: { ...headers, Location: origin + '/?firstBankOrder=' + id } });
    }
    if (pathname === firstBankPath + '/notify') {
      if (request.method !== 'POST') return fail('method_not_allowed', 405);
      const fields = await readBody(request, { form: true, rejectDuplicateFields: true });
      input = { action: 'notify', id: fields.OrderId, fields };
    } else {
      const from = request.headers.get('Origin');
      if ((from && from !== origin) || request.headers.get('Sec-Fetch-Site') === 'cross-site') return fail('origin_denied', 403);
      if (request.method === 'POST') {
        if (from !== origin) return fail('origin_denied', 403);
        if (!session) return fail('initialize_stage_session', 409);
        input = await readBody(request);
        if (!['start', 'status'].includes(input?.action)) return fail('invalid_order', 422);
        input.actor = createHash('sha256').update(session).digest('hex');
        input.ip = request.headers.get('CF-Connecting-IP');
      } else if (request.method !== 'GET') return fail('method_not_allowed', 405);
    }
  } catch { return fail('invalid_order', 422); }
  try {
    const object = binding.get(binding.idFromName('merchant-payments:v1:' + linePayStageStore));
    const response = await object.fetch(new Request('https://merchant-payments.internal/firstbank/' + linePayStageStore, {
      method: 'POST', body: JSON.stringify(input)
    }));
    const resultHeaders = new Headers(response.headers);
    for (const [key, value] of Object.entries(headers)) resultHeaders.set(key, value);
    if (input.action === 'capability' && response.ok && !session)
      resultHeaders.set('Set-Cookie', cookie + '=' + randomBytes(24).toString('hex') + '; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=86400');
    return new Response(response.body, { status: response.status, headers: resultHeaders });
  } catch { return fail('first_bank_unavailable', 503); }
}

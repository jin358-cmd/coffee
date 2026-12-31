import { stageOrigin } from './stage-origin.mjs';
import { createHash, randomBytes } from 'node:crypto';
import { readBody } from './merchant-payments/index.mjs';
import { linePayStageAllowed, linePayStageStore } from './merchant-payments/stage-orders.mjs';

const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
const fail = (error, status) => Response.json({ error }, { status, headers });
const cookies = /(?:^|;\s*)__Host-chaoxi-line-sandbox=([a-f0-9]{48})(?=;|$)/;

export async function stageLinePay(request, env) {
  const url = new URL(request.url);
  if (url.pathname !== '/api/payments/line-pay-stage') return null;
  const binding = env.MERCHANT_PAYMENT_STORE;
  if (url.origin !== stageOrigin(env) || !linePayStageAllowed(env, linePayStageStore) ||
      typeof binding?.idFromName !== 'function') return fail('line_pay_stage_unavailable', 503);
  const origin = request.headers.get('Origin');
  if ((origin && origin !== url.origin) || request.headers.get('Sec-Fetch-Site') === 'cross-site') {
    return fail('origin_denied', 403);
  }
  if (!['GET', 'POST'].includes(request.method)) return fail('method_not_allowed', 405);
  let input = { action: 'capability' };
  const cookie = cookies.exec(request.headers.get('Cookie') || '')?.[1];
  if (request.method === 'POST') {
    if (origin !== url.origin) return fail('origin_denied', 403);
    if (!cookie) return fail('initialize_stage_session', 409);
    try { input = await readBody(request); }
    catch { return fail('invalid_order', 422); }
    if (!['start', 'status'].includes(input?.action)) return fail('invalid_order', 422);
    input.actor = createHash('sha256').update(cookie).digest('hex');
  }
  try {
    const stub = binding.get(binding.idFromName('merchant-payments:v1:' + linePayStageStore));
    const result = await stub.fetch(new Request('https://merchant-payments.internal/stage/' + linePayStageStore, {
      method: 'POST', body: JSON.stringify(input)
    }));
    if (request.method === 'POST') return new Response(result.body, { status: result.status, headers: {
      ...headers, 'Content-Type': 'application/json; charset=utf-8'
    } });
    const body = await result.json();
    if (!result.ok) return fail('line_pay_stage_unavailable', 503);
    const responseHeaders = { ...headers };
    if (body.available && !cookie) responseHeaders['Set-Cookie'] = '__Host-chaoxi-line-sandbox=' +
      randomBytes(24).toString('hex') + '; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=86400';
    return Response.json(body, { headers: responseHeaders });
  } catch {
    return fail('line_pay_stage_unavailable', 503);
  }
}

import {stageFulfillment} from '../stage-fulfillment.mjs';
import { createHash, randomUUID } from 'node:crypto';
import { priceStageCart } from '../stage-menu.mjs';
import { checkSandbox, requestSandbox, refundSandbox } from './line-pay.mjs';
import { receiptQueryRange } from './receipt-summary.mjs';

import { stageOrigin } from '../stage-origin.mjs';
export const linePayStageStore = 'jiaen-coffee';
const day = 86400000;
const orderPattern = /^CX-[a-f0-9-]{36}$/;
const json = (data, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
const error = (code, status) => json({ error: code }, status);
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

export function linePayStageAllowed(env, store) {
  const origin = stageOrigin(env);
  return !!origin && store === linePayStageStore && env.CHAOXI_STAGE_ENABLED === 'true' &&
    env.MERCHANT_PAYMENT_ORIGIN === origin && env.CHAOXI_STAGE_APPROVED_ORIGIN === origin &&
    env.MERCHANT_PAYMENT_INTERNAL_ONLY !== 'true';
}

function receipt(order) {
  const { id, transactionId, paymentUrl, paymentAppUrl, amount, items, status, createdAt, verifiedAt, refundedAt, refundAmount } = order;
  return { id, transactionId, paymentUrl, paymentAppUrl, amount, items, status, createdAt, verifiedAt, refundedAt, refundAmount, ...stageFulfillment(order) };
}

function initOrders(sql) {
  sql.exec(`CREATE TABLE IF NOT EXISTS line_pay_stage_orders (
    id TEXT PRIMARY KEY, actor TEXT NOT NULL, idem TEXT NOT NULL, created_at INTEGER NOT NULL,
    record TEXT NOT NULL, UNIQUE(actor, idem)
  )`);
}

const kitchenOrder=order=>({orderId:order.id,ticket:'LP-'+order.transactionId.slice(-6),
  amount:order.amount,items:order.items,createdAt:new Date(order.createdAt).toISOString(),
  confirmedAt:new Date(order.verifiedAt).toISOString(),
  status:'kitchen_queued',kitchenStep:order.kitchenStep??0,method:'line_pay',...stageFulfillment(order)});

export function listLinePayKitchenOrders(storage) {
  const {sql}=storage;
  initOrders(sql);
  return sql.exec('SELECT record FROM line_pay_stage_orders WHERE created_at>? ORDER BY created_at DESC LIMIT 250',
    Date.now()-day).toArray().map(({record})=>JSON.parse(record)).filter(order=>order.status==='verified'&&
      typeof order.transactionId==='string'&&/^\d{19}$/.test(order.transactionId)&&
      Number.isSafeInteger(order.verifiedAt)).map(kitchenOrder);
}

export function advanceLinePayKitchenOrder(storage,orderId,expectedStep) {
  const {sql}=storage;
  initOrders(sql);
  const row=sql.exec('SELECT record FROM line_pay_stage_orders WHERE id=? AND created_at>?',orderId,Date.now()-day).toArray()[0];
  if(!row)return error('order_not_found',404);
  const order=JSON.parse(row.record);
  if(order.status!=='verified')return error('payment_not_verified',409);
  const current=order.kitchenStep??0;
  if(current===expectedStep+1)return json({stage:true,order:kitchenOrder(order),replayed:true});
  if(current!==expectedStep)return error('kitchen_step_changed',409);
  order.kitchenStep=current+1;
  sql.exec('UPDATE line_pay_stage_orders SET record=? WHERE id=?',JSON.stringify(order),orderId);
  return json({stage:true,order:kitchenOrder(order)});
}

export function listLinePayStageReceipts(storage, actor = null, period) {
  const { sql } = storage;
  initOrders(sql);
  const [after, before, limit] = receiptQueryRange(period, day);
  return sql.exec('SELECT record FROM line_pay_stage_orders WHERE created_at>? AND created_at<? AND (? IS NULL OR actor=?) ORDER BY created_at DESC,rowid DESC LIMIT ?',
    period ? after - day : after, before, actor, actor, limit).toArray().map(({ record }) => {
    const { id, transactionId, amount, items, status, createdAt, fulfillment, verifiedAt, refundedAt, refundAmount } = JSON.parse(record);
    return { orderId: id, transactionId, amount, items, status, createdAt, fulfillment, verifiedAt, refundedAt, refundAmount };
  }).filter(order=>!period || order.createdAt>=period.start ||
    Number.isSafeInteger(order.refundedAt)&&order.refundedAt>=period.start&&order.refundedAt<period.end);
}

export async function handleLinePayStageRefund(storage, provider, decrypt, input) {
  if (typeof input?.orderId !== 'string' || !orderPattern.test(input.orderId) || input.confirm !== true ||
      Object.keys(input).some(key => !['orderId','confirm'].includes(key))) return error('invalid_refund', 422);
  if (provider?.sandbox?.status !== 'verified' || !provider.credentials) return error('line_pay_stage_unavailable', 409);
  const { sql } = storage;
  initOrders(sql);
  const row = sql.exec('SELECT record FROM line_pay_stage_orders WHERE id=? AND created_at>?',
    input.orderId, Date.now() - day).toArray()[0];
  if (!row) return error('order_not_found', 404);
  const order = JSON.parse(row.record);
  if (order.status === 'refunded') return json({ stage: true, order: receipt(order), replayed: true });
  if (order.status !== 'verified' || !Number.isSafeInteger(order.verifiedAt) ||
      !/^\d{19}$/.test(order.transactionId || '')) return error('refund_not_available', 409);
  const save = () => sql.exec('UPDATE line_pay_stage_orders SET record=? WHERE id=?', JSON.stringify(order), order.id);
  order.status = 'refund_pending';
  save();
  try {
    const result = await refundSandbox(decrypt(provider.credentials), order);
    order.status = 'refunded';
    order.refundedAt = Date.now();
    order.refundAmount = result.refundAmount;
    if (result.refundTransactionId) order.refundTransactionId = result.refundTransactionId;
    save();
    return json({ stage: true, order: receipt(order) });
  } catch {
    // A lost provider response may already have refunded the transaction. Never retry automatically.
    order.status = 'refund_review';
    save();
    return error('refund_requires_review', 502);
  }
}

export async function handleLinePayStageOrder(storage, provider, decrypt, input, env) {
  const available = provider.stageEnabled === true && provider.sandbox?.status === 'verified' && !!provider.credentials;
  const { action, actor } = input;
  if (action === 'capability') return json({ available });
  if (typeof actor !== 'string' || !/^[a-f0-9]{64}$/.test(actor)) return error('initialize_stage_session', 409);
  const { sql } = storage;
  initOrders(sql);
  const now = Date.now();
  const save = order => sql.exec('UPDATE line_pay_stage_orders SET record=? WHERE id=?', JSON.stringify(order), order.id);
  if (action === 'start') {
    if (!available) return error('line_pay_stage_unavailable', 409);
    if (typeof input.idempotencyKey !== 'string' || !/^[A-Za-z0-9-]{20,100}$/.test(input.idempotencyKey) ||
        !Number.isSafeInteger(input.expectedAmount) ||
        (input.flow !== undefined && input.flow !== 'in_place')) return error('invalid_cart', 422);
    let cart;
    try { cart = {...priceStageCart(input.items),...stageFulfillment(input)}; }
    catch (e) { return error(e.message, 422); }
    if (input.expectedAmount !== cart.amount) return error('amount_mismatch', 422);
    sql.exec('DELETE FROM line_pay_stage_orders WHERE created_at<=?', now - day);
    const marker = digest(cart);
    const saved = sql.exec('SELECT record FROM line_pay_stage_orders WHERE actor=? AND idem=?',
      actor, input.idempotencyKey).toArray()[0];
    let order = saved ? JSON.parse(saved.record) : null;
    if (order && order.cartDigest !== marker) return error('idempotency_conflict', 409);
    if (order?.status === 'request_lost') return error('sandbox_request_retry', 409);
    if (order && order.status !== 'creating') return json({ order: receipt(order) });
    if (!order) {
      const total = sql.exec('SELECT COUNT(*) n FROM line_pay_stage_orders').one().n;
      const perActor = sql.exec('SELECT COUNT(*) n FROM line_pay_stage_orders WHERE actor=?', actor).one().n;
      if (total >= 250 || perActor >= 20) return error('line_pay_stage_capacity', 429);
      order = { id: 'CX-' + randomUUID(), createdAt: now, cartDigest: marker, ...cart,
        credentials: provider.credentials, status: 'creating', ...(input.flow ? { flow: input.flow } : {}) };
      sql.exec('INSERT INTO line_pay_stage_orders VALUES(?,?,?,?,?)', order.id, actor,
        input.idempotencyKey, now, JSON.stringify(order));
    }
    const confirmUrl = new URL(stageOrigin(env));
    confirmUrl.search = new URLSearchParams({ linePay: 'confirm', lineOrder: order.id });
    const cancelUrl = new URL(confirmUrl);
    cancelUrl.searchParams.set('linePay', 'cancel');
    try {
      const payment = await requestSandbox(decrypt(order.credentials), order, order.flow === 'in_place' ? { confirmUrlType: 'NONE' } : {
        confirmUrl: confirmUrl.href, cancelUrl: cancelUrl.href
      });
      order = { ...order, ...payment, status: 'pending' };
      save(order);
      return json({ order: receipt(order) }, 201);
    } catch (e) {
      // No payment link was stored or shown for this duplicate provider order.
      if (e.returnCode === '1172') {
        order.status = 'request_lost';
        delete order.credentials;
        save(order);
        return error('sandbox_request_retry', 409);
      }
      return json({ error: 'sandbox_request_failed', returnCode: e.returnCode }, 502);
    }
  }
  if (action !== 'status' || typeof input.id !== 'string' || !orderPattern.test(input.id) ||
      typeof input.confirm !== 'boolean' ||
      (input.transactionId !== undefined && (typeof input.transactionId !== 'string' || !/^\d{19}$/.test(input.transactionId)))) {
    return error('invalid_order', 422);
  }
  const saved = sql.exec('SELECT record FROM line_pay_stage_orders WHERE actor=? AND id=? AND created_at>?',
    actor, input.id, now - day).toArray()[0];
  if (!saved) return error('order_not_found', 404);
  const order = JSON.parse(saved.record);
  if (input.transactionId && input.transactionId !== order.transactionId) return error('transaction_mismatch', 409);
  if (order.status !== 'pending') return json({ order: receipt(order) });
  if (order.checkedAt && now - order.checkedAt < 1000) return json({ order: receipt(order) });
  order.checkedAt = now;
  save(order);
  try {
    order.status = await checkSandbox(decrypt(order.credentials), order, { confirm: input.confirm });
    if (order.status === 'verified') order.verifiedAt = Date.now();
    if (order.status !== 'pending') {
      delete order.credentials;
      delete order.paymentUrl;
      delete order.paymentAppUrl;
    }
    save(order);
    return json({ order: receipt(order) });
  } catch (e) {
    return json({ error: 'sandbox_check_failed', returnCode: e.returnCode }, 502);
  }
}

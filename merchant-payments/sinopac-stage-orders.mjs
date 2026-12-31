import { createHash, randomUUID } from 'node:crypto';
import { priceStageCart } from '../stage-menu.mjs';
import { stageFulfillment } from '../stage-fulfillment.mjs';
import { stageOrigin } from '../stage-origin.mjs';
import { createSinopacOrder, querySinopacOrder, sinopacStageCapabilities, sinopacStageConfig, verifySinopacNotification } from './sinopac.mjs';
import { receiptQueryRange } from './receipt-summary.mjs';

const age = 86400000;
export const sinopacOrderId = /^SP-[a-f0-9-]{36}$/;
const json = (data, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
const error = (value, status) => json({ error: value }, status);
function createFailure(order) {
  const { phase, reason, httpStatus, returnCode } = order.createResult || {};
  return json({ error: 'sinopac_request_failed', orderId: order.orderId, phase, reason, httpStatus, returnCode }, 502);
}
function init(sql) {
  sql.exec(`CREATE TABLE IF NOT EXISTS sinopac_stage_orders (
    id TEXT PRIMARY KEY, actor TEXT NOT NULL, idem TEXT NOT NULL, created_at INTEGER NOT NULL,
    record TEXT NOT NULL, UNIQUE(actor, idem)
  )`);
}
function receipt({ orderId, method, items, amount, status, createdAt, transactionId, fulfillment, returnCode, verifiedAt, kitchenStep }) {
  return { orderId, method, items, amount, status, createdAt, transactionId, fulfillment, returnCode, verifiedAt,
    ...(Number.isInteger(kitchenStep)?{kitchenStep}:{}) };
}

const kitchenOrder=order=>({orderId:order.orderId,ticket:'SP-'+order.orderId.slice(-6).toUpperCase(),
  amount:order.amount,items:order.items,createdAt:new Date(order.createdAt).toISOString(),
  confirmedAt:new Date(order.verifiedAt).toISOString(),status:'kitchen_queued',
  kitchenStep:order.kitchenStep??0,method:order.method,...stageFulfillment(order)});

export function listSinopacKitchenOrders(storage) {
  return listSinopacStageReceipts(storage).filter(order=>order.status==='verified'&&Number.isSafeInteger(order.verifiedAt)).map(kitchenOrder);
}

export function advanceSinopacKitchenOrder({sql},orderId,expectedStep) {
  init(sql);
  const found=sql.exec('SELECT record FROM sinopac_stage_orders WHERE id=? AND created_at>?',orderId,Date.now()-age).toArray()[0];
  if(!found)return error('order_not_found',404);
  const order=JSON.parse(found.record);
  if(order.status!=='verified'||!Number.isSafeInteger(order.verifiedAt))return error('payment_not_verified',409);
  const current=order.kitchenStep??0;
  if(current===expectedStep+1)return json({stage:true,order:kitchenOrder(order),replayed:true});
  if(current!==expectedStep)return error('kitchen_step_changed',409);
  order.kitchenStep=current+1;
  sql.exec('UPDATE sinopac_stage_orders SET record=? WHERE id=?',JSON.stringify(order),orderId);
  return json({stage:true,order:kitchenOrder(order)});
}

export function listSinopacStageReceipts({ sql }, actor = null, period) {
  init(sql);
  const [after, before, limit] = receiptQueryRange(period, age);
  return sql.exec('SELECT record FROM sinopac_stage_orders WHERE created_at>? AND created_at<? AND (? IS NULL OR actor=?) ORDER BY created_at DESC,rowid DESC LIMIT ?',
    after, before, actor, actor, limit).toArray().map(({ record }) => {
    const order = JSON.parse(record);
    return { ...receipt(order), ...(actor===null?{apiResults:{create:order.createResult,query:order.queryResult}}:{}) };
  });
}

export async function handleSinopacStageOrder({ sql }, env, input) {
  const { action, actor } = input;
  if (action === 'capability') return json(sinopacStageCapabilities(env));
  if (action !== 'notify' && (typeof actor !== 'string' || !/^[a-f0-9]{64}$/.test(actor)))
    return error('initialize_stage_session', 409);
  init(sql);
  const now = Date.now();
  const save = order => sql.exec('UPDATE sinopac_stage_orders SET record=? WHERE id=?', JSON.stringify(order), order.orderId);
  const result = (order, metadata = {}) => json({ order: {
    ...receipt(order), ...(order.status === 'pending' ?
      { paymentUrl: order.paymentUrl, qrUrl: order.qrUrl } : {})
  }, ...metadata });
  if (action === 'start') {
    const config = sinopacStageConfig(env, input.method);
    if (!config) return error('sinopac_unavailable', 409);
    if (typeof input.idempotencyKey !== 'string' || !/^[a-z0-9-]{20,100}$/i.test(input.idempotencyKey))
      return error('invalid_order', 422);
    let cart;
    try { cart = { ...priceStageCart(input.items), ...stageFulfillment(input) }; }
    catch { return error('invalid_order', 422); }
    if (input.expectedAmount !== cart.amount) return error('amount_mismatch', 422);
    const fingerprint = createHash('sha256').update(JSON.stringify([input.method, cart])).digest('hex');
    sql.exec('DELETE FROM sinopac_stage_orders WHERE created_at<=?', now-age);
    const prior = sql.exec('SELECT record FROM sinopac_stage_orders WHERE actor=? AND idem=?', actor, input.idempotencyKey).toArray()[0];
    let order;
    if (prior) {
      order = JSON.parse(prior.record);
      if (order.fingerprint !== fingerprint) return error('idempotency_conflict', 409);
      if (!['creating', 'request_failed'].includes(order.status)) return result(order);
      // A Nonce failure happens before OrderCreate. Keep the same order ID on an explicit retry.
      if (order.status !== 'request_failed' || order.createResult?.phase !== 'nonce') return createFailure(order);
      order.status = 'creating';
      save(order);
    } else {
      if (sql.exec('SELECT COUNT(*) n FROM sinopac_stage_orders').one().n >= 250 ||
          sql.exec('SELECT COUNT(*) n FROM sinopac_stage_orders WHERE actor=?', actor).one().n >= 20)
        return error('sinopac_capacity', 429);
      order = { orderId: 'SP-' + randomUUID(), method: input.method, createdAt: now,
        fingerprint, ...cart, status: 'creating' };
      sql.exec('INSERT INTO sinopac_stage_orders VALUES(?,?,?,?,?)', order.orderId, actor,
        input.idempotencyKey, now, JSON.stringify(order));
    }
    const callback = stageOrigin(env) + '/api/payments/sinopac-stage/';
    try {
      Object.assign(order, await createSinopacOrder(config, order, {
        returnUrl: callback + 'return?order=' + order.orderId, notifyUrl: callback + 'notify?order=' + order.orderId
      }), { status: 'pending' });
      order.createResult = { status: 'created', returnCode: order.returnCode };
    } catch (e) {
      Object.assign(order, { status: 'request_failed', returnCode: e.returnCode });
      if (e.transactionId) order.transactionId = e.transactionId;
      order.createResult = { status: 'failed', phase: e.phase,
        reason: /^sinopac_[a-z_]+$/.test(e.message) ? e.message : undefined,
        returnCode: e.returnCode, httpStatus: e.httpStatus };
      save(order);
      return createFailure(order);
    }
    save(order);
    return result(order);
  }
  if (!['status', 'notify'].includes(action) || !sinopacOrderId.test(input.id || '')) return error('invalid_order', 422);
  const where = 'SELECT record FROM sinopac_stage_orders WHERE id=? AND created_at>?';
  const found = action === 'status' ? sql.exec(where + ' AND actor=?', input.id, now-age, actor).toArray()[0] :
    sql.exec(where, input.id, now-age).toArray()[0];
  if (!found) return error('order_not_found', 404);
  const order = JSON.parse(found.record);
  const config = sinopacStageConfig(env, order.method);
  if (action === 'notify' && (!config || input.shop !== config.shop || typeof input.payToken !== 'string' ||
      !/^[a-z0-9_-]{1,100}$/i.test(input.payToken))) return error('invalid_notification', 422);
  const recoverable = order.status === 'request_failed' &&
    ['create', 'payment_link'].includes(order.createResult?.phase) && order.createResult.reason !== 'sinopac_rejected';
  const needsCheck = order.status === 'pending' || order.status === 'authorized' ||
    (recoverable && (action === 'status' || order.transactionId));
  if (needsCheck && config && now - (order.checkedAt || 0) >= 3000) {
    order.checkedAt = now;
    save(order);
    try {
      if (action === 'notify') await verifySinopacNotification(config, order, input.payToken);
      // Only a matching, signed order query can transition the stored receipt to paid.
      Object.assign(order, await querySinopacOrder(config, order));
      if (order.status === 'verified') order.verifiedAt = Date.now();
      order.queryResult = { status: order.status, returnCode: order.returnCode };
      if (order.status !== 'pending') {
        delete order.paymentUrl;
        delete order.qrUrl;
      }
      save(order);
    } catch (cause) {
      order.queryResult = { status: 'check_failed', returnCode: cause.returnCode, httpStatus: cause.httpStatus };
      save(order);
      if (action === 'notify') return error('sinopac_check_failed', 502);
      return result(order, { refreshError: 'sinopac_check_failed' });
    }
  }
  if (action === 'notify')
    return ['verified', 'failed', 'canceled', 'expired'].includes(order.status) ? json({ Status: 'S' }) : json({ Status: 'F' }, 409);
  return result(order);
}

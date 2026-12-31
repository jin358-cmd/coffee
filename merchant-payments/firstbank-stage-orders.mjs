import { createHash, randomBytes } from 'node:crypto';
import { priceStageCart } from '../stage-menu.mjs';
import { stageFulfillment } from '../stage-fulfillment.mjs';
import { firstBankCheckout, firstBankConfig, firstBankOrderId, firstBankReport, firstBankResult } from './firstbank.mjs';
import { receiptQueryRange } from './receipt-summary.mjs';

const retention = 86400000;
const json = (value, status = 200) => Response.json(value, { status, headers: { 'Cache-Control': 'no-store' } });
const error = (value, status) => json({ error: value }, status);
function init(sql) {
  sql.exec(`CREATE TABLE IF NOT EXISTS first_bank_stage_orders (
    id TEXT PRIMARY KEY, actor TEXT NOT NULL, idem TEXT NOT NULL, created_at INTEGER NOT NULL,
    record TEXT NOT NULL, UNIQUE(actor, idem)
  )`);
}
function receipt({ orderId, items, amount, status, createdAt, transactionId, fulfillment, returnCode, verifiedAt, kitchenStep }) {
  return { orderId, method: 'twqr', items, amount, status, createdAt, transactionId, fulfillment, returnCode, verifiedAt,
    ...(Number.isInteger(kitchenStep)?{kitchenStep}:{}) };
}

const kitchenOrder=order=>({orderId:order.orderId,ticket:'FB-'+order.orderId.slice(-6),
  amount:order.amount,items:order.items,createdAt:new Date(order.createdAt).toISOString(),
  confirmedAt:new Date(order.verifiedAt).toISOString(),status:'kitchen_queued',
  kitchenStep:order.kitchenStep??0,method:'twqr',...stageFulfillment(order)});

export function listFirstBankKitchenOrders(storage) {
  return listFirstBankReceipts(storage).filter(order=>order.status==='verified'&&Number.isSafeInteger(order.verifiedAt)).map(kitchenOrder);
}

export function advanceFirstBankKitchenOrder({sql},orderId,expectedStep) {
  init(sql);
  const found=sql.exec('SELECT record FROM first_bank_stage_orders WHERE id=? AND created_at>?',orderId,Date.now()-retention).toArray()[0];
  if(!found)return error('order_not_found',404);
  const order=JSON.parse(found.record);
  if(order.status!=='verified'||!Number.isSafeInteger(order.verifiedAt))return error('payment_not_verified',409);
  const current=order.kitchenStep??0;
  if(current===expectedStep+1)return json({stage:true,order:kitchenOrder(order),replayed:true});
  if(current!==expectedStep)return error('kitchen_step_changed',409);
  order.kitchenStep=current+1;
  sql.exec('UPDATE first_bank_stage_orders SET record=? WHERE id=?',JSON.stringify(order),orderId);
  return json({stage:true,order:kitchenOrder(order)});
}

export function listFirstBankReceipts({ sql }, actor = null, period) {
  if (!sql) return [];
  init(sql);
  const [after, before, limit] = receiptQueryRange(period, retention);
  return sql.exec('SELECT record FROM first_bank_stage_orders WHERE created_at>? AND created_at<? AND (? IS NULL OR actor=?) ORDER BY created_at DESC,rowid DESC LIMIT ?',
    after, before, actor, actor, limit).toArray().map(({ record }) => {
    const order = JSON.parse(record);
    return { ...receipt(order), ...(actor===null?{apiResults:{request:order.requestTrace,notify:order.notifyTrace,query:order.queryTrace}}:{}) };
  });
}

function applyResult(order, result) {
  // A late duplicate or outdated inquiry cannot demote an acknowledged payment.
  if (order.status === 'refunded' || order.status === 'verified' && result.status !== 'refunded') return;
  if (order.status !== 'pending' && result.status === 'pending') return;
  if (result.status === 'verified') order.verifiedAt = Date.now();
  Object.assign(order, result);
}

export async function handleFirstBankOrder({ sql }, env, input) {
  const config = firstBankConfig(env, { existing: ['status', 'notify'].includes(input.action) });
  if (input.action === 'capability') return json({ available: !!config });
  if (input.action === 'notify' && !config) return error('first_bank_unavailable', 503);
  if (input.action !== 'notify' && !/^[a-f0-9]{64}$/.test(input.actor || '')) return error('initialize_stage_session', 409);
  init(sql);
  const now = Date.now();
  const save = order => sql.exec('UPDATE first_bank_stage_orders SET record=? WHERE id=?', JSON.stringify(order), order.orderId);
  if (input.action === 'start') {
    if (!config) return error('first_bank_unavailable', 503);
    if (!/^[a-z0-9-]{20,100}$/i.test(input.idempotencyKey || '')) return error('invalid_order', 422);
    let cart;
    try { cart = { ...priceStageCart(input.items), ...stageFulfillment(input) }; }
    catch { return error('invalid_order', 422); }
    if (input.expectedAmount !== cart.amount || cart.amount < 1) return error('amount_mismatch', 422);
    const fingerprint = createHash('sha256').update(JSON.stringify(cart)).digest('hex');
    sql.exec('DELETE FROM first_bank_stage_orders WHERE created_at<=?', now - retention);
    const prior = sql.exec('SELECT record FROM first_bank_stage_orders WHERE actor=? AND idem=?', input.actor, input.idempotencyKey).toArray()[0];
    let order;
    if (prior) {
      order = JSON.parse(prior.record);
      if (order.fingerprint !== fingerprint) return error('idempotency_conflict', 409);
    } else {
      if (sql.exec('SELECT COUNT(*) n FROM first_bank_stage_orders').one().n >= 250 ||
          sql.exec('SELECT COUNT(*) n FROM first_bank_stage_orders WHERE actor=?', input.actor).one().n >= 20)
        return error('first_bank_capacity', 429);
      order = { orderId: 'FB' + randomBytes(9).toString('hex').toUpperCase(), ...cart, createdAt: now, fingerprint, status: 'pending' };
    }
    if (order.status !== 'pending' || order.transactionId) return json({ order: receipt(order) });
    let checkout;
    try { checkout = firstBankCheckout(config, order, input.ip); }
    catch { return error('first_bank_ipv4_required', 422); }
    if (!prior) {
      const { OrderId, Amount, PayType, ShippingFee } = checkout.fields;
      order.requestTrace = { OrderId, Amount, PayType, ShippingFee };
      sql.exec('INSERT INTO first_bank_stage_orders VALUES(?,?,?,?,?)', order.orderId, input.actor,
        input.idempotencyKey, now, JSON.stringify(order));
    }
    return json({ order: receipt(order), checkout });
  }
  if (!['status', 'notify'].includes(input.action) || !firstBankOrderId.test(input.id || ''))
    return error('invalid_order', 422);
  const where = 'SELECT record FROM first_bank_stage_orders WHERE id=? AND created_at>?';
  const found = (input.action === 'notify' ? sql.exec(where, input.id, now - retention) :
    sql.exec(where + ' AND actor=?', input.id, now - retention, input.actor)).toArray()[0];
  if (!found) return error('order_not_found', 404);
  const order = JSON.parse(found.record);
  if (input.action === 'notify') {
    const result = firstBankResult(config, order, input.fields, 'AsynReturn');
    if (!result) return error('invalid_notification', 422);
    applyResult(order, result);
    order.notifyTrace = { ToolStatus: result.returnCode, TransStatus: result.transStatus, ReCheckId: result.transactionId };
    save(order);
    return new Response('OK', { headers: { 'Cache-Control': 'no-store' } });
  }
  let refreshError;
  if (config && order.status === 'pending' && order.transactionId && now - (order.checkedAt || 0) >= 5000) {
    order.checkedAt = now;
    try {
      const result = await firstBankReport(config, order);
      applyResult(order, result);
      order.queryTrace = { ToolStatus: result.returnCode, TransStatus: result.transStatus, ReCheckId: result.transactionId };
    } catch {
      refreshError = 'first_bank_report_unavailable';
      order.queryTrace = { status: refreshError };
    }
    save(order);
  }
  return json({ order: receipt(order), ...(refreshError ? { refreshError } : {}) });
}

const day = 86_400_000;
const taipeiOffset = 8 * 3_600_000;

export function taipeiReceiptDay(now = Date.now()) {
  const start = Math.floor((now + taipeiOffset) / day) * day - taipeiOffset;
  return { start, end: start + day, date: new Date(start + taipeiOffset).toISOString().slice(0, 10) };
}

export function receiptQueryRange(period, retention) {
  return period ? [period.start - 1, period.end, -1] : [Date.now() - retention, Number.MAX_SAFE_INTEGER, 100];
}

export function stageReceiptPeriod(range, now = Date.now()) {
  if (range === 'archive') return { start: 0, end: now + 1 };
  if (range === 'today') return taipeiReceiptDay(now);
  const periods = {days3:3, week:7, month:30};
  if (Object.hasOwn(periods, range)) {
    const days = periods[range];
    const today = taipeiReceiptDay(now);
    return {start:today.start-(days-1)*day,end:today.end};
  }
  if (!/^\d{1,2}(?:\.\d{1,2})?$/.test(range ?? '') || Number(range) <= 0 || Number(range) > 24) return null;
  return { start: now - Math.round(Number(range) * 3_600_000), end: now + 1 };
}

export function summarizeStageReceipts(period, cash, electronic) {
  const orders = [...cash, ...electronic];
  const confirmed = orders.filter(order => ['verified', 'paid', 'kitchen_queued'].includes(order.status));
  return {
    date: period.date, resetsAt: period.end, orders: orders.length, confirmed: confirmed.length,
    pending: orders.filter(order => ['pending', 'authorized', 'awaiting_provider', 'counter_pending'].includes(order.status)).length,
    incomplete: orders.filter(order => ['creating', 'request_failed', 'request_lost'].includes(order.status)).length,
    confirmedAmount: confirmed.reduce((amount, order) => amount + order.amount, 0)
  };
}

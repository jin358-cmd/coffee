export default Object.freeze({
  label: 'TWQR 門市 POS', type: 'T', offline: true,
  create: payCode => ({ PayType: 'T', PayCode: payCode }),
  query: orderNo => ({ service: 'OrderQuery', body: { OrderNo: orderNo, PayType: 'T' } }),
  matches: row => row?.PayType === 'T',
  paymentStatus: row => row?.PayStatus,
  link: () => undefined
});

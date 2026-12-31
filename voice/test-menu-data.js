/* Test fixture only. Never writes orders, billing, or production catalog prices. */
(() => {
  'use strict';
  if (!['chaotix-voice-ab.jin358.workers.dev', 'localhost', '127.0.0.1'].includes(location.hostname)) return;
  const menu = window.RESTAURANT_MENU || [];
  const defaults = {'飯類與便當':100,'麵類':70,'湯品與羹類':50,'煎、烤與鐵板小吃':65,'油炸小吃':60,'滷味與小菜':40,'蒸、煮與水餃類':65,'早餐與點心':60,'火鍋與熱炒':180,'甜點與冰品':50,'飲料':35,'地方特色小吃':65};
  const prices = {};
  const sales = {};
  const seed = 'chaoxi-test-sales-20261114-v1';
  function hash(value) { let n = 2166136261; for (const c of value) n = Math.imul(n ^ c.charCodeAt(0), 16777619); return n >>> 0; }
  function suggestedPrice(dish) {
    if (/牛肉麵/.test(dish.name)) return 150;
    if (/雞腿飯/.test(dish.name)) return 120;
    if (/滷肉飯|肉燥飯|瓜仔肉飯|雞肉飯/.test(dish.name)) return 50;
    if (/滷蛋|茶葉蛋|鐵蛋/.test(dish.name)) return 15;
    if (/砂鍋|薑母鴨|羊肉爐/.test(dish.name)) return 250;
    return defaults[dish.cat] || 65;
  }
  for (const dish of menu) {
    for (const option of dish.options || []) {
      const price = dish.price;
      if (!(typeof price === 'number' && Number.isSafeInteger(price) && price > 0)) {
        prices[dish.id + '|' + option.name] = suggestedPrice(dish) + (Number.isSafeInteger(option.extra) && option.extra > 0 ? option.extra : 0);
      }
    }
    sales[dish.id] = {dishId:dish.id, units:20 + hash(seed + ':' + dish.id) % 281, source:'synthetic-test', isSimulated:true};
  }
  window.CHAOXI_TEST_DATA = Object.freeze({
    version:'1.0.0', seed, source:'synthetic-test', isSimulated:true,
    label:'模擬銷售資料／暫定測試價格，非真實營業紀錄', currency:'TWD',
    period:{from:'2026-11-01',to:'2026-11-14',timezone:'Asia/Taipei'},
    prices:Object.freeze(prices), sales:Object.freeze(sales),
  });
})();

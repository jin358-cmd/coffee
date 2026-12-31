// Read prices at session start, including existing admin overrides. No API calls.
export function buildMenuContext(root = window) {
  const fixture = root.CHAOXI_TEST_DATA;
  const dishes = root.RESTAURANT_MENU.map(dish => ({
    id:dish.id, name:dish.name, category:dish.cat,
    options:dish.options.map(option => ({name:option.name,price:root.getDishPrice(dish,option)})),
    ...(fixture ? {simulatedUnits:fixture.sales[dish.id]?.units ?? null} : {}),
    ...(root.getDishDetails ? {details:root.getDishDetails(dish)} : {}),
  }));
  const categories=[...new Set(dishes.map(d=>d.category))];
  const categoryTopFive=Object.fromEntries(categories.map(category=>[category,dishes.filter(d=>d.category===category&&Number.isInteger(d.simulatedUnits)).sort((a,b)=>b.simulatedUnits-a.simulatedUnits||a.id.localeCompare(b.id)).slice(0,5).map(d=>({id:d.id,name:d.name}))]));
  return JSON.stringify({currency:'TWD',categoryTopFive,suggestedSets:root.CHAOXI_TEST_SETS||[],
    priceSource:'測試站模擬價格，可由管理者調整；不是正式售價',
    sales:fixture ? {source:fixture.source,isSimulated:true,period:fixture.period,seed:fixture.seed,
      disclosure:'畫面已明確標示測試來源。指定類別時只列 categoryTopFive 的餐點名稱，不讀總銷量或逐次唸來源，不能聲稱真實熱銷；被問來源須回答模擬。最後詢問想開哪一道餐點頁。'} : {source:'unavailable'},
    promotions:[], dishes});
}

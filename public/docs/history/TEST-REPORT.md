# v1.1 測試紀錄
日期：2026-11-04

## PASS：20 項 DOM／互動邏輯測試
驗證工具：jsdom 30.1.3。這是 DOM／JavaScript 模擬，不等同真實瀏覽器視覺驗收。

- App bootstrap without runtime errors
- All 12 supplied categories, 69 subcategories, 218 new dishes plus original 6
- 24 card pagination and load more
- All requested classification paths reference a matching dish
- Category and subgroup filtering
- Regional multiple classification retained
- Search by flavor finds pot noodles
- Pot noodles has original/spicy/kimchi independent unpriced variants
- No prices invented in catalog
- Invalid price blocked by business guard
- Variant draft survives flavor switch and setting independent prices
- Add selected variant qty 2 and mock checkout totals
- Existing order price remains stable after catalog repricing
- Original 6 prices/options intact; original cart/order/refund still work
- Mock cancellation keeps cart, no duplicate order
- Mock pending payment can be resolved once
- Stored data in new key and export available
- Cooking variants use different images and independent prices
- Every catalog product has a local matching SVG
- Original local data copied to v1.1 without overwriting v1

## PASS：靜態交付檢查
- 所有 JS 檔案通過 Node 語法檢查。
- 229 張 SVG 通過 XML 結構檢查，無內嵌 script。
- 243 個 PWA 快取資產路徑全部存在。
- 原六道圖檔保留。新增 218 張商品示意插畫及 4 張烹調變體。
- 已抽查跨分類圖片，並修正鼎邊趖、薑母鴨、鍋燒意麵、海鮮粥、糕渣、雙糕潤等容易混淆的形態。

## PENDING：真實裝置／瀏覽器驗收
- Chromium 因此執行環境無法建立所需 socket 而未啟動；未宣稱手機／平板視覺、觸控及 PWA 安裝離線已通過。
- 請在手機、平板檢查卡片版與清單版；確認各長餐點名稱、分類橫捲、商品詳情、鍵盤及訂單面板。
- PWA 安裝及離線須於 HTTPS 或 localhost 完成首次快取後測試。
- 圖片是概念插畫，配方／份量未由商家驗證；正式上架前須逐品項驗收。

## 非本次範圍
正式串接金流、後端資料庫、正式訂單、發票或 Production 部署。

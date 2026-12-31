# 嘉恩咖啡

嘉恩咖啡是獨立的點餐 PWA。點餐、版型編輯、訂單、店務與測試金流沿用 `jin358-cmd/chaoxi-tw` 的 `deploy/fixed-stage`（`8300103`）。手機封面採用 12 月 10 日首頁截圖的配置，搭配嘉恩的咖啡廳照片與圖示。提供門店自取與店內用餐。

## 本機開發

```sh
npm ci
npm run dev -- --ip 0.0.0.0 --port 8787
npm test
```

Worker 預設付款來源為 `http://localhost:8787`。若環境的預設設定目錄無法寫入，可用 `XDG_CONFIG_HOME=/tmp/jiaen-wrangler-config` 執行 Wrangler 與測試。`npm run generate:menu` 會由 `public/menu.js` 更新菜單 JSON 與結帳伺服器計價資料。照片、菜單和價格是版型示範資料。

## 測試金流

本機使用獨立的 `jiaen-coffee` 商店與本機 Durable Objects。部署驗證時，將 `COFFEE_STAGE_ORIGIN`、`CHAOXI_STAGE_APPROVED_ORIGIN` 和 `MERCHANT_PAYMENT_ORIGIN` 指向同一個嘉恩 HTTPS 來源，再用嘉恩的金流商店資料和各支付商的測試憑證驗收。付款憑證透過 Worker secrets 管理。可先執行 `npm run deploy -- --dry-run` 檢查打包。

## 潮汐地圖

`public/store-directory.json` 提供嘉恩咖啡的搜尋名稱、類別和菜單路徑。潮汐的 `public/map-partner-shops.mjs` 已加入對應登錄，等嘉恩的網址、地址與經緯度確認後即可在地圖結果顯示店家及菜單連結。

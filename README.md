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

## 程式碼雙雲備存與發布驗收

這是開發者發布流程，不是店家菜單發布，也不是訂單備份。先核對來源、執行完整測試與部署預檢，並排除任何憑證或真實顧客資料。從已提交、乾淨的工作目錄執行 `npm run sync:code-version -- --sync`。使用既有已授權的 GitHub Git 認證及由安全憑證管理機制提供的短效 `GOOGLE_DRIVE_ACCESS_TOKEN`，`COFFEE_CODE_BACKUP_FOLDER_ID` 必須是 Owner 自有且僅 Owner 可存取的固定資料夾 ID。不要將 token、私有資料夾 ID 或回執寫入 repo。

同步只接受固定 repo `jin358-cmd/coffee` 和分支 `uls-publish`，使用 Git 追蹤的提交生成 ZIP。重試不覆寫任何已有不同內容的 ZIP、tag 或分支。先讀回 Drive 檔案 metadata 的 SHA-256 和大小，然後原子推送分支與版本 tag 並讀回兩個 refs。指令成功時輸出 JSON 回執，可在私人發布機保存，並由授權的部署程序將 `COFFEE_CODE_BACKUP_FOLDER_ID`、`COFFEE_CODE_BACKUP_RECEIPT` 設定至 Worker 私密設定。部署完成後進入店家後台 ULS → 確認發布 → 程式碼雲端備存 → 查驗備存回執。回執表示指定時間的兩個平台讀回，並非持續監控或當下連線證明。若版號不一致或任一平台失敗，不得部署或顯示通過。避免定期自動重試及消耗 Durable Objects 額度。

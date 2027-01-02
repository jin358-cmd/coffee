# 嘉恩咖啡 v1.1.331

- Google 登入後顯示聯絡資料是否可讀取、無資料或 Google API 拒絕，不再靜默顯示空白。
- 從 Google People API 補讀姓名；會員補填欄位支援瀏覽器自動填入。
- 基本登入只請求姓名授權；電話與地址資料改由登入後可選的獨立授權取得，避免阻擋一般 Google 登入。
- 更新 Google OAuth 設定說明：測試使用者名單及 People API 必須在 Google Cloud 專案設定。
- 更新 Service Worker 快取與資源版本。

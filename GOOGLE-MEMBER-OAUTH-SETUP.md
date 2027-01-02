# 嘉恩咖啡測試站：Google 會員登入設定

此設定只供固定測試站的會員登入使用。測試帳號：`jin358@gmail.com`。

1. 在 Google Cloud Console 選擇或建立測試專案，於 Google Auth Platform 設定 OAuth 同意畫面。若發布狀態為「測試」，將每個要登入的 Google 帳號加入「目標對象 → 測試使用者」；未列入的帳號會在授權前得到 `403 access_denied`。
2. 建立 OAuth 用戶端，應用程式類型選「網頁應用程式」。授權 JavaScript 來源填入：
   `https://jiaen-coffee-sandbox.jin358.workers.dev`
3. 授權重新導向 URI 必須**完全一致**：
   `https://jiaen-coffee-sandbox.jin358.workers.dev/api/coffee-accounts?role=member&social=google&step=callback`
4. 基本 Google 登入只用 `openid profile`。選按「從 Google 帶入聯絡資料」時才額外要求 `https://www.googleapis.com/auth/user.phonenumbers.read` 和 `https://www.googleapis.com/auth/user.addresses.read`，並需在同一 Google Cloud 專案啟用 People API。Google 帳號未提供資料或 People API 無法讀取時，會員仍可登入並手動補填。將用戶端 ID 和密鑰分別設成固定測試 Worker 的 Wrangler secrets `COFFEE_GOOGLE_CLIENT_ID`、`COFFEE_GOOGLE_CLIENT_SECRET`；不要把密鑰寫入程式碼、文件或聊天訊息。
5. 在測試站開啟「我的」→「會員登入」→「Google 登入」，以測試帳號完成授權。成功後確認會員頁顯示已登入，重新整理後仍保持登入；取消授權與不同帳號也應測試。

查看是否已設定（只列名稱）：`npx wrangler secret list -c wrangler.sandbox.jsonc`。目前（2026-12-30）固定測試 Worker 尚未設定上述兩個 secrets，登入按鈕因此顯示待開通。

Google 首次登入目前會建立新的會員帳號，後續同一 Google 帳號會回到同一會員帳號。既有密碼會員帳號的明確綁定仍屬獨立開發項目，實測前不要假定兩者會自動合併。

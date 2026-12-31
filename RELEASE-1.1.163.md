# v1.1.163

- 會員登入新增 Google 與 LINE Login 授權碼流程，驗證平台身分後建立獨立會員帳號與登入工作階段。
- 登入按鈕依平台憑證設定狀態顯示，回跳後顯示登入結果。
- 社群帳號不依電子郵件自動併入既有帳號，避免錯誤連結。

## 平台設定

固定測試站回呼網址：

- Google：`https://jiaen-coffee-sandbox.jin358.workers.dev/api/coffee-accounts?role=member&social=google&step=callback`
- LINE：`https://jiaen-coffee-sandbox.jin358.workers.dev/api/coffee-accounts?role=member&social=line&step=callback`

以 Wrangler secret 設定 `COFFEE_GOOGLE_CLIENT_ID`、`COFFEE_GOOGLE_CLIENT_SECRET`、`COFFEE_LINE_LOGIN_CHANNEL_ID`、`COFFEE_LINE_LOGIN_CHANNEL_SECRET`。LINE Login Channel 須啟用 OpenID Connect 並允許 `openid profile`。Google OAuth 用戶端須允許 `openid email profile`。設定完成後會員登入頁會自動開啟對應按鈕。

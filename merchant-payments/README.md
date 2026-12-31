# 店家金流設定模組 v0.1.0

獨立模組包含管理介面、Cloudflare Worker 後端、SQLite Durable Object、LINE Pay v4 Sandbox 串接和匯入範例。以巢栖為第一個接入專案。其他專案可沿用同一介面，只需調整頁面樣式及店家設定。

## 四步流程

1. 輸入店家代號和管理通行碼，選擇這家店需要的付款方式。
2. 現金直接儲存設定。LINE Pay 可以手動填寫，或匯入 `line-pay-sandbox.example.json` 格式帶入 Channel ID，再填測試 Channel Secret。管理端只讀回「已設定」狀態。
3. 先跑內部寫入和讀回測試。LINE Pay 可建立 NT$10 Sandbox 訂單，開啟官方測試付款頁後回來查詢並確認。同一筆訂單的交易編號、金額及付款結果要吻合。
4. 現金通過內部測試後可手動啟用或停用。巢栖固定測試站的 LINE Pay 測試單確認後，按「開放購物袋 Sandbox 測試」。可在同一頁暫停建立新測試單。

## 巢栖固定測試站實測

登入固定測試站的店家金流設定，使用店家代號 `chaoxi`。開放測試後，將一份有測試價格的餐點加入購物袋，選擇「LINE Pay Sandbox 測試」。核對訂單金額後前往 LINE Pay Sandbox 授權。回到原本的瀏覽器確認畫面顯示「Sandbox 付款已確認」，並比對 19 位交易編號。取消付款則保留購物袋。返回中斷時，可從「我的訂單」重新查詢最近一筆測試付款。

固定測試站可另外啟用 10 碼通行碼。請用密碼管理器產生恰好 10 碼的隨機英數字元，將該通行碼的 SHA-256 小寫十六進位值存入 Worker Secret `CHAOXI_STAGE_PAYMENT_ADMIN_CODE_HASH`。短碼僅適用於 `chaoxi`，每個來源 IP 的短碼操作每分鐘最多 12 次。原有店家管理通行碼仍可使用。

測試單由 Worker 按固定測試站菜單重新計價，保存於店家的 Durable Object。LINE Pay Sandbox 確認付款後，訂單會進入測試站的「製餐／出餐」佇列；尚未付款、取消與失敗的訂單不會進入。測試單不列入正式營收。

## 本機預覽與測試

需 Node.js 22 以上。在套件根目錄執行 `node merchant-payments/preview.mjs`，用終端列出的本機網址、店家代號和臨時管理通行碼登入。預覽可操作現金啟用、匯入和內部讀寫。用虛構的憑證資料即可。預覽只綁本機，結束會清除設定，外部付款呼叫會被阻擋。

執行 `node --test merchant-payments/onboarding.test.mjs`，驗證店家隔離、加密存放、API 讀回、現金開關及 LINE Pay 回應模擬。

## 永豐豐收款 Sandbox 與前台單據

- 固定測試站保留現金、Apple Pay、LINE Pay、TWQR。Apple Pay 和 TWQR 可分別啟用永豐 Sandbox。未開通的項目會顯示站內模擬。
- 依永豐 V2.6 規格，請把測試商店代號、X-KEYID 和四個 Hash 值分別放入 Worker Secret `SINOPAC_STAGE_SHOP_NO`、`SINOPAC_STAGE_X_KEY_ID`、`SINOPAC_STAGE_HASH_KEYS`。Hash 值使用 JSON 陣列，順序為 A1、A2、B1、B2。
- 確認永豐已開通所需的測試付款方式，且 Nonce 與訂單 API 經同一個永豐核准的對外 IP 發送後，再設定 `SINOPAC_STAGE_APPLE_PAY_ENABLED=true` 或 `SINOPAC_STAGE_TWQR_ENABLED=true`。路由固定呼叫永豐測試主機。掃碼、瀏覽器回跳或收到通知時，巢栖一律依永豐的訂單查詢結果認定付款狀態。
- `SINOPAC_STAGE_ONLINE_METHODS` 以逗號列出可透過固定測試站建單的支付模組 ID。結帳顯示開關以瀏覽器為單位。開關與 Sandbox 收款權限分開管理，永豐以 `E0602` 回報商戶尚未啟用的收款方式。
- 如果永豐替電子支付通路回傳第三方 Sandbox 網址，將銀行確認的 HTTPS origin 設入 `SINOPAC_WALLET_SANDBOX_ORIGINS` JSON 物件。欄位名稱對應 `Jko`、`Px`、`IPass`、`Plus`。永豐 Sandbox 的付款頁已內建支援。
- 悠遊付使用 `OfflineCreate`，在管理端輸入沙箱 POS 付款條碼並回讀；購物袋使用線上付款流程。
- 前台完成操作後，可用原瀏覽器的「我的訂單」查詢。店家登入金流設定後，到第 5 區按「讀取最新前台單據」，用同一訂單編號核對品項、規格、份數、金額、桌號、付款狀態與交易編號。

## 安裝至 Cloudflare

- **獨立使用**。把 `merchant-payments/wrangler.example.jsonc` 複製成套件根目錄的 `wrangler.jsonc`，填入預定 HTTPS 網域與 Worker 名稱。部署後開啟 `/merchant-payments/`。
- **接到既有網站**。用 `public/merchant-payments/` 的同一份資產。頁面引入 `admin.css` 和 `admin.js`，插入 `<merchant-payment-admin store="chaoxi"></merchant-payment-admin>`。客製色彩可覆寫 `--payment-ink`、`--payment-border`。Worker 匯入 `handlePaymentOnboarding`，由 `/api/payments/onboarding` 呼叫，並匯出 `MerchantPaymentStore`。依範例新增獨立 Durable Object binding 與 migration。
- 由伺服器設定 `MERCHANT_PAYMENT_ORIGIN`，以及 Cloudflare Secrets `MERCHANT_PAYMENT_VAULT_KEY`（32 位元組隨機值的 64 個小寫十六進位字元）和 `MERCHANT_PAYMENT_ADMINS`（店家代號到管理通行碼 SHA-256 的 JSON）。通行碼使用至少 24 字元的隨機值。店家管理通行碼與支付商憑證分開。不要將通行碼、金鑰或真實商戶資料加入套件或 Git。
- 每家店使用獨立 Durable Object。Cloudflare Vault key 用 AES-256-GCM 加密店家 Sandbox 憑證。備份 Vault key 時，應使用宿主的 Secret 管理方式。
- 宿主在伺服器以可信的店家 ID 呼叫 `readMerchantCheckoutMethods(storeId, env)`，可取得該店手動啟用的付款方式。巢栖購物袋 Sandbox 由獨立開關管理。

LINE Pay 串接依據 [官方 Sandbox 文件](https://developers-pay.line.me/zh/sandbox) 與 [Online API v4](https://developers-pay.line.me/online-api-v4)。

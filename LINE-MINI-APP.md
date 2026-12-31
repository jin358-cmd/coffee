# 嘉恩咖啡 LINE 點餐測試

[LINE 測試站](https://jiaen-coffee-line-test.jin358.workers.dev/line/)預設開附近店家。在還沒有 LINE 測試入口時，可以用[地圖直達連結](https://jiaen-coffee-line-test.jin358.workers.dev/line/map)先驗收小卡、優惠券和點餐流程。附上桌號的入口會直接開菜單。測試站與原嘉恩咖啡測試站使用各自的訂單、優惠券及點數資料。

## 註冊 LINE 入口

1. 在 LINE Developers 建立測試用 LINE MINI App。若目前只需要內部測試，可在測試用 LINE Login channel 建立 LIFF App。
2. Endpoint URL 填 `https://jiaen-coffee-line-test.jin358.workers.dev/line/`，畫面尺寸選 Full，Scope 啟用 `openid`。
3. 記下公開的 LIFF ID 與對應的 Channel ID。分別設為這個 Worker 的 `COFFEE_LINE_LIFF_ID` 與 `COFFEE_LINE_CHANNEL_ID`。
4. 將獨立產生的 32 位元組隨機值以 64 位十六進位字元存至 Worker Secret `COFFEE_LINE_SESSION_KEY`。
5. 在 Android 或 iPhone 的 LINE 掃描 Console 提供的測試 QR Code。桌牌可使用測試 LIFF URL 並附上 `?table=03` 等桌號。

LINE 交付的 ID Token 會由伺服器向 LINE 驗證。點數和領券使用 LINE 會員身分時，可在同一 LINE 帳號的不同裝置上取回測試站紀錄。登入前的訪客測試紀錄仍屬於各自的瀏覽器。

- [LINE MINI App 文件](https://developers.line.biz/en/docs/line-mini-app/)
- [LIFF 開發說明](https://developers.line.biz/en/docs/liff/developing-liff-apps/)

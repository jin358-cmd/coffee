# 嘉恩咖啡 v1.1.200

- 營運看板卡片僅顯示標題與主要筆數或金額，移除卡片小字說明、自訂補充文字及跳轉按鍵。
- 將「正式退款」卡片改為「LINE Pay 測試退款」，依 LINE Pay Sandbox 已確認退款紀錄與退款時間顯示金額。
- 店家退款頁加入已付款 LINE Pay Sandbox 訂單的整筆退款操作。退款須由店家登入後確認；若金流結果不明，停止重送並標示待人工核對。
- 更新頁面與 Service Worker 資源版號。

已部署至固定測試站 `https://jiaen-coffee-sandbox.jin358.workers.dev`。412 項測試與 Wrangler 部署預檢通過；線上頁首、看板資源與 Service Worker 版號核對為 v1.1.200。未登入的退款請求回傳 401。

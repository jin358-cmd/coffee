# 嘉恩咖啡發布規則

- 介面的開啟／關閉設定使用滑動開關，並以可存取的開關狀態呈現。

- 每次發布網站更新時遞增版號。修正及小幅調整遞增修訂版號，例如 `1.5.35` → `1.5.36`。交付同次發布的修改時使用同一個版號。
- 將 `package.json`、`public/index.html` 的頁籤標題和語音診斷版號、`public/app.js` 的頁首版號，以及 `public/release-init.js` 的頁籤標題同步更新。新增對應的 `RELEASE-<版本>.md`，記錄本次變更。
- 更新變更資源的網址版本參數，並同步 `public/index.html` 與 `public/sw.js` 的資源網址。每次發布使用新的 Service Worker 快取名稱。
- 依序通過 `npm test` 和 Wrangler 部署預檢。部署後，以固定測試站實際提供的頁首和資源版本核對成果，再回報此次版本和部署狀態。
- 每次改版都以同一版號將完整原始碼、`RELEASE-<版本>.md` 與可還原的備份上傳 GitHub 和私人 Google Drive，核對兩處都有該版後，再部署到 Cloudflare 或 Vercel。部署後核對線上版號一致。不得只更新部署平台而讓任一備份落後。

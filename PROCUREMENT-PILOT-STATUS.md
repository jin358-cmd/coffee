# 智慧集採測試版實作紀錄

> 更新至 v1.1.15：嘉恩咖啡固定測試站已發布採購介面。分類首頁 13 個大類均有不同的對應照片；商品清單 53 張卡片均有不同的圖片裁切。照片由我們自行生成，分類與商品照片工作已完成，不需要等待供應商照片或照片授權。以下 T01–T12 表格保留 v1.1.10 試點階段的驗收快照，未完成的後端串接不因前端發布而視為完成。

對照文件：`HTC-PROC-20261223-001 v1.0`、`COFFEE-ERP-20261222-001 v1.1`、`HTC-COMMERCE-20261222-001 v1.0`。

## 範圍與版本

- 嘉恩咖啡 `v1.1.10` 試點快照：既有店家管理入口新增分類對映、預算集採、採購紀錄及模擬收貨；該版當時未部署。後續前端版本與照片覆蓋狀態見本文件開頭更新。
- 弘泰 repo：`jin358-cmd/htc`，基準 `main@b130330`；獨立分支 `codex/procurement-pilot`，提交 `1a0bbe12a1c475cd916969d4a261d8a8c12c413d`，已推送並建立 [Draft PR #2](https://github.com/jin358-cmd/htc/pull/2)。未合併。
- 嘉恩 repo：`jin358-cmd/coffee` 遠端預設分支 `uls-publish@372bb6c`；本工作區的 `work` 分支沒有提交歷史，沿用現有檔案修改，沒有可回報的嘉恩提交 SHA。未 push、未合併。
- 弘泰核心是記憶體 mock adapter，嘉恩介面使用瀏覽器本機草稿；目前**兩端尚未透過 API 接通**。示意價格不是正式報價。無正式付款、供應商通知、資料庫遷移或部署。

## 驗收狀態

| 項目 | 狀態 | 本輪證據及待辦 |
|---|---|---|
| T01 repo／路由／基準 | PARTIAL | 已查兩個 repo、基準分支、嘉恩店家路由及 357 項原始測試。嘉恩工作區無提交歷史，尚未比對遠端差異。 |
| T02 分類與映射 | PARTIAL | 弘泰 10 大類、59 來源分類、22 品牌／專區及 18 子類可查，嘉恩分類對映頁可篩選；分類啟停、排序及持久化管理未做。 |
| T03 SKU／規格 | PARTIAL | 弘泰原創示意 SKU 含紙杯 90mm 與相容杯蓋、50 個／條等欄位；尚無正式 offer 審核或完整變體選擇。 |
| T04 補貨與提醒 | PARTIAL | 單元測試覆蓋 2／3／10 條補 8 條、在途 3 條補 5 條、整包／MOQ 及 0 需求；跨日提醒事件去重未做。 |
| T05 預算集採 | PARTIAL | 嘉恩可輸入預算、查看原因與未納入項、加入購物車調整數量；弘泰引擎測試已知費用、MOQ、缺價。尚無正式報價與運費。 |
| T06 手動與歷史 | PARTIAL | 跨類購物車、回購、近 30／90 日模擬採購數量排行；實收量／金額與任意區間排行未做。 |
| T07 確認／冪等 | PARTIAL | 弘泰 mock adapter 有伺服端重新計價、報價防竄改、版本及 request id 去重測試；嘉恩尚未連接該 adapter，僅本機模擬。 |
| T08 出貨／收貨／異常 | PARTIAL | 弘泰 mock 測試取消、出貨、分批收貨、退回、拒收及重播去重；嘉恩可演練出貨、分段收貨與異常數量。沒有真實供應商流程。 |
| T09 租戶與權限 | PARTIAL | 弘泰 in-process API 測試不同 tenant／store 的讀取隔離及未授權拒絕；尚無真實登入、資料庫 RLS 或供應商角色實測。 |
| T10 介面 | PARTIAL | Chromium 320／375／390／1440px 檢查分類、預算、購物車與收貨，無區塊水平溢出；沒有 Android 實機與離線測試。 |
| T11 回歸與外部動作 | PARTIAL | 嘉恩既有測試套件通過；未執行真實付款／通知／部署。語音及點餐的實機全流程仍需驗收。 |
| T12 交付與證據 | PARTIAL | 有弘泰 commit／Draft PR、兩端測試、可重跑 Chromium 腳本及截圖；尚無嘉恩 commit、公開預覽、正式資料契約或 Owner 驗收。 |

## 操作與測試

- 嘉恩店家管理 → 智慧集採 → 「分類對映」「庫存」「預算集採」「購物車」「採購紀錄」「模擬收貨」。
- 弘泰：`cd /workspace/htc/procurement && npm test`。
- 嘉恩：`cd /workspace/coffee && npm test`；`python3 tests-v15/procurement-pilot-browser.py` 需本機 Wrangler 服務及 Playwright／Chromium。
- 截圖：`artifacts/procurement-cart-320.png`、`artifacts/procurement-receiving-320.png`、1440px 對應版本。

## 待接通項目及復原

正式串接前需確認店家登入及 tenant 授權、核准商品與 offer、實際庫存／在途資料來源、稅運費、出貨方和供應商合約。弘泰 mock API 目前沒有可對外呼叫的服務，嘉恩本機草稿不可跨裝置使用。

復原嘉恩測試版可移除 `procurementTaxonomy`、`procurementBudget`、`procurementOrders`、`procurementReceiving` 的店家分頁及對應 `merchant-procurement.js` 測試流程，還原 `v1.1.9` 資源引用；瀏覽器測試資料位於 `jiaen-coffee.procurement-demo.v1`。弘泰獨立分支可停用而不影響 `main`。

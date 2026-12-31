# 嘉恩咖啡 v1.1.281

- 接入嘉恩咖啡的 OpenAI 聲線預聽端點，由 Worker 使用 OpenAI API 產生固定短句音訊；金鑰不送到瀏覽器。
- 語音聲線庫新增頁內預聽與確認選用。OpenAI 新聲線必須播完試聽後確認，才可用於 Realtime 語音連線。
- 延用既有 OpenAI Realtime 代理與語音測試通行碼；測試站須設定 `OPENAI_API_KEY` 與 `CHAOXI_VOICE_TEST_TOKEN` 兩個 Worker Secret 才能實際通話及試聽。

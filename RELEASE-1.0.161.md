# v1.0.161

- 店家直播後台新增多平台同步。可選擇 YouTube、Instagram、TikTok、抖音、Facebook、Twitch 或已核准的其他 RTMP 伺服器，個別設定推流網址與金鑰。
- 店家透過 OBS 推送同一份畫面，從後台選擇同步平台並開始或結束同步。站內使用同一個 Cloudflare Stream 直播來源。
- 測試站需另外啟用 Cloudflare Stream、指定店家專用的 Live Input 並配置 Stream Edit API Token，才會開放實際轉播。

## 推流設定

- Worker 設定 `COFFEE_STREAM_ACCOUNT` 為 Cloudflare 帳號 ID，將具 Stream Edit 權限的 `COFFEE_STREAM_TOKEN` 設為 Worker Secret。
- 在該店的 `COFFEE_LIVE_STORES` 項目加入 `stream: {id, host}`。`id` 使用店家專用的 Live Input UID，`host` 使用 Stream 的 `customer-….cloudflarestream.com` 網域。Live Input 需允許站內播放器觀看，並使用支援 HLS 的 RTMPS 來源。
- 需要其他供應商時，將確認過的推流主機名加入該輸入的 `extraHosts`。此輸入只供本店此功能管理。

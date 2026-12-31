# v1.0.163

- 手機優先的店家直播介面提供相機／麥克風預覽、開始直播與結束直播。手機連線中斷後，站內直播提示會自動消失。
- 店家手機使用 WebRTC 推流，這一模式在嘉恩站內播放。原有的 YouTube 觀看與 OBS 多平台同步收在獨立的設定區。
- 需啟用 Cloudflare Stream 管理授權。將店家專用的 WebRTC Live Input UID 和播放網域設定在 `COFFEE_LIVE_STORES` 的 `phoneStream: {id, host}`，並配置 `COFFEE_STREAM_ACCOUNT` 和 Worker Secret `COFFEE_STREAM_TOKEN`。手機與多平台轉播使用各自專用的 Live Input。
- 手機直播增設可收合的站內即時留言，觀眾可提問，店家可在開播頁用店家身分回覆。
- 外部同步試驗先聚焦 YouTube。

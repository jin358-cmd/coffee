# 嘉恩咖啡 v1.1.330

- Google 會員登入請求電話與地址資料授權，登入驗證後從 Google People API 讀取可取得的資料。
- 新會員自動帶入有效電話與收件地址；既有會員僅補空白欄位，不覆蓋自行修改的資料。
- Google 未提供資料或 People API 不可用時仍可登入並手動補填。
- Google 登入提示文字與 Service Worker 快取版本同步更新。

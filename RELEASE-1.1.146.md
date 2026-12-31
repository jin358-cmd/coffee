# 嘉恩咖啡 v1.1.146

- 依永豐《豐收款 API 開發規格書 V2.7》新增 TWQR 門市 POS 沙箱測試：OfflineCreate PayType=T、PayCode，以及 OrderQuery PayType=T／OrderNo。
- 店家金流設定的豐收款測試台新增 TWQR POS 一鍵測試與手動 JSON 情境，顯示建單及查單回讀。
- TWQR POS 使用顧客付款碼，不是虛擬帳號 QR 收款；購物車既有自助掃碼流程不改用此 POS 介面。
- 未取得永豐 TWQR 商戶權限和成功回應前，不將訂單標記為付款成功。

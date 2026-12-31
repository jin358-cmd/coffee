# v1.0.141

- 新會員須通過手機簡訊或電子郵件的六碼驗證，帳號才會建立。
- 「我的集點卡」整合點數、獎勵、出示集點碼與手機發票載具。

固定測試站的簡訊使用 Twilio Verify，需設定 `TWILIO_ACCOUNT_SID`、`TWILIO_VERIFY_SERVICE_SID` 和 `TWILIO_AUTH_TOKEN`，並將服務設定為六碼且允許台灣簡訊。寄信使用 Resend，需設定 `RESEND_API_KEY`、已驗證網域的 `COFFEE_VERIFICATION_FROM_EMAIL`，以及至少 32 字元的隨機 `COFFEE_REGISTRATION_OTP_KEY`。各通道於服務設定完成後可傳送驗證碼。

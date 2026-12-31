// Curated evidence witnessed on the fixed Stage release; not payment or merchant verification.
export const releaseQa=Object.freeze(['apple_pay','wechat_pay','line_pay','taiwan_pay','jkopay'].map(provider=>Object.freeze({
 id:'release-20261119-'+provider,at:'2026-11-19T10:08:00.000Z',timePrecision:'approximate_minute',
 provider,action:'release_flow_check',outcome:'preferences_persisted_checkout_blocked',
 device:'desktop',browser:'chrome',confirmationDevice:'unavailable',source:'release_qa',
 evidence:'固定測試站（Linux Chromium）：開啟設定並執行站內檢查，顯示商家未驗證；重整後設定仍存在，結帳維持停用且未跳頁。已恢復關閉並重整。時間為約略值。未呼叫金流商或驗證付款。'
})));

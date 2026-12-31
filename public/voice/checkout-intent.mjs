// Explicit navigation only. Never payment selection, submission or a financial operation.
export function isCheckoutNavigation(raw){
 const s=String(raw||'').trim().toLowerCase().replace(/[，。！!、,]/g,'').replace(/\s+/g,' ');
 if(/^(?:check please|the check please|please bring (?:me )?the (?:check|bill)|(?:can|could|may) i have the (?:check|bill)(?: please)?)[?？]?$/.test(s))return true;
 const z=s.replace(/\s/g,'').replace(/结/g,'結').replace(/[账帐賬]/g,'帳').replace(/买/g,'買').replace(/单/g,'單').replace(/帮/g,'幫').replace(/请/g,'請').replace(/吗/g,'嗎').replace(/谢/g,'謝');
 return /^(?:小伊)?[嗯呃]*(?:請|麻煩)?(?:幫我|我要|我想要|我想)?(?:結帳|買單)(?:謝謝|吧|了)?[?？]?$/.test(z)||
  /^(?:小伊)?(?:可以|能不能|能否|可不可以)(?:請)?(?:你)?幫我(?:結帳|買單)(?:嗎|好嗎)?[?？]?$/.test(z);
}

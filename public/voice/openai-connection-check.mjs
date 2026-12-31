export function installOpenAIConnectionCheck({panel,token,document,fetcher=(...args)=>fetch(...args)}){
 if(!panel)return null;
 const box=document.createElement('div'),button=document.createElement('button'),status=document.createElement('p');
 button.type='button';button.textContent='檢查 OpenAI 連線';status.setAttribute('role','status');
 status.textContent='點擊會向 OpenAI 建立一次短效憑證，可能產生供應商用量；本服務節點每分鐘最多一次（非全域限制）。不開麥克風、不啟動或中斷通話，只驗證服務端授權。';box.append(button,status);panel.append(box);
 const labels={ok:'OpenAI 服務端授權檢查成功；僅確認可建立短效憑證，尚未測試麥克風、瀏覽器語音連線與播放。',invalid_passcode:'測試通行碼無效。',origin_denied:'此檢查僅允許從同一個測試站開啟。',not_configured:'OpenAI 測試服務尚未設定。',check_rate_limited:'檢查過於頻繁，請一分鐘後再試。',provider_authentication_failed:'OpenAI API 驗證失敗（上游 401），請管理者檢查 OPENAI 金鑰是否有效。',provider_permission_denied:'OpenAI API 拒絕存取（上游 403），請管理者檢查帳戶、專案及語音服務權限；僅憑狀態碼無法確認原因。',provider_rate_limited:'OpenAI 帳戶額度或速率受限，請管理者確認。',provider_request_rejected:'OpenAI 拒絕建立測試憑證，需檢查 API 設定。',provider_unavailable:'OpenAI 服務暫時不可用。',provider_timeout:'OpenAI 連線檢查逾時。',provider_connection_failed:'伺服器無法連到 OpenAI。',missing_ephemeral_token:'OpenAI 未提供有效短效憑證。',invalid_provider_response:'OpenAI 回應格式不符預期。'};
 let busy=false;
 button.addEventListener('click',async()=>{
  if(busy)return;
  const passcode=token.value.trim();if(!passcode){status.textContent='請先在既有通行碼欄輸入測試通行碼。';token.focus();return;}
  busy=true;button.disabled=true;status.textContent='正在檢查 OpenAI 伺服器連線…';
  try{
   const response=await fetcher('/api/voice-openai-check',{method:'POST',headers:{Authorization:'Bearer '+passcode},credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(14000)});
   const data=await response.json();status.textContent=typeof data?.status==='string'&&Object.hasOwn(labels,data.status)&&!(data.status==='ok'&&!response.ok)?labels[data.status]:'連線檢查未成功，請稍後再試。';
  }catch{status.textContent='無法完成連線檢查，請確認網路後重試。';}
  finally{busy=false;button.disabled=false;}
 });
 return {button,status};
}

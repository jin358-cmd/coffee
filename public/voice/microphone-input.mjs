const deviceError = (name) => Object.assign(new Error(name), {name});
const notFound = new Set(['NotFoundError','DevicesNotFoundError']);
export function microphoneMessage(error){
  const name=error?.name;
  if(notFound.has(name))return '找不到麥克風。請到 Windows「設定 → 系統 → 音效 → 輸入」選擇裝置，再回來點「檢查麥克風」。';
  if(['NotAllowedError','PermissionDeniedError','SecurityError'].includes(name))return '麥克風權限未開啟。請點網址列左側的網站設定，允許此站使用麥克風；也請確認 Windows 隱私設定。';
  if(['NotReadableError','TrackStartError','AbortError'].includes(name))return '無法使用麥克風。請確認裝置已連接，並關閉可能獨佔麥克風的程式，再試一次。';
  if(name==='MicrophoneUnsupportedError')return '此瀏覽器無法使用麥克風，請用最新版 Chrome 或 Edge 開啟 HTTPS 測試站。';
  return '';
}
export async function acquireMicrophone(media, signal){
  if(typeof media?.getUserMedia!=='function')throw deviceError('MicrophoneUnsupportedError');
  try{return await media.getUserMedia({audio:true});}
  catch(error){
    if(!notFound.has(error?.name)||signal?.aborted||typeof media.enumerateDevices!=='function')throw error;
    let choices;
    try{choices=await media.enumerateDevices();}catch{throw error;}
    if(signal?.aborted)throw error;
    const fallback=choices.find(d=>d.kind==='audioinput'&&d.deviceId&&!['default','communications'].includes(d.deviceId));
    if(!fallback)throw error;
    return media.getUserMedia({audio:{deviceId:{exact:fallback.deviceId}}});
  }
}

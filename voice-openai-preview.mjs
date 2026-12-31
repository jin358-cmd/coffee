import {isVoice} from './public/voice/voice-catalog.mjs';

const phrase='您好，歡迎光臨嘉恩咖啡。請問今天想喝什麼？';
const limit=2_000_000;
export function createOpenAIVoicePreviewHandler({upstream=(...args)=>fetch(...args),now=Date.now}={}){
 let attempts=[];
 const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
 const fail=(status,message)=>new Response(message,{status,headers:{...headers,'Content-Type':'text/plain; charset=utf-8'}});
 return async(request,env)=>{
  if(request.method!=='POST')return fail(405,'請使用 POST');
  const url=new URL(request.url);
  if(request.headers.get('Origin')!==url.origin||request.headers.get('Sec-Fetch-Site')==='cross-site')return fail(403,'連線來源無效');
  if(!env.OPENAI_API_KEY||!env.CHAOXI_VOICE_TEST_TOKEN)return fail(503,'OpenAI 語音尚未設定');
  if(request.headers.get('Authorization')!=='Bearer '+env.CHAOXI_VOICE_TEST_TOKEN)return fail(401,'測試通行碼無效');
  const voice=url.searchParams.get('voice');if(!isVoice('openai',voice))return fail(400,'聲線不支援');
  const time=now();attempts=attempts.filter(at=>time-at<60_000);
  if(attempts.length>=12)return fail(429,'試聽次數過多，請稍後再試');
  attempts.push(time);
  try{
   const response=await upstream('https://api.openai.com/v1/audio/speech',{method:'POST',redirect:'error',
    headers:{Authorization:'Bearer '+env.OPENAI_API_KEY,'Content-Type':'application/json'},
    body:JSON.stringify({model:'gpt-4o-mini-tts',voice,input:phrase,response_format:'mp3'}),signal:AbortSignal.timeout(15000)});
   if(!response.ok){await response.body?.cancel();return fail(502,response.status===401?'OpenAI 金鑰驗證失敗':response.status===403?'OpenAI 專案沒有語音權限':'OpenAI 試聽暫時無法使用');}
   if(!response.headers.get('Content-Type')?.startsWith('audio/')){await response.body?.cancel();return fail(502,'試聽音訊格式錯誤');}
   const reader=response.body?.getReader();if(!reader)return fail(502,'試聽沒有音訊');
   let size=0;const chunks=[];
   for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit){await reader.cancel();return fail(502,'試聽音訊過大');}chunks.push(value);}
   if(!size)return fail(502,'試聽沒有音訊');
   return new Response(new Blob(chunks,{type:'audio/mpeg'}),{headers:{...headers,'Content-Type':'audio/mpeg'}});
  }catch{return fail(502,'OpenAI 試聽連線失敗');}
 };
}

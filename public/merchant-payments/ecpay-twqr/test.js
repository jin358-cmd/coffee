const api='/api/payments/ecpay-twqr';
const $=id=>document.getElementById(id);
let orderNo=new URLSearchParams(location.search).get('order')||localStorage.getItem('jiaen-ecpay-twqr-last-order')||'';
async function reply(response){
 const data=await response.json().catch(()=>({error:'invalid_response'}));
 if(!response.ok)throw Error(data.error||'request_failed');
 return data;
}
async function capability(){
 try{
  const result=await reply(await fetch(api+'/capability',{credentials:'same-origin',cache:'no-store'}));
  $('capability').textContent=result.source==='merchant_sandbox'?'已設定專屬沙箱商戶；TWQR 權限仍需以綠界回應確認。':
   '目前使用綠界官方公開測試商戶資料；本站已驗證可建立 TWQR 沙箱訂單。嘉恩自己的正式商戶仍須另行申請開通。';
  $('start').querySelector('button').disabled=false;
 }catch(error){$('capability').textContent='入口尚未可用：'+error.message;}
}
async function status(){
 if(!orderNo){$('result-status').textContent='尚無測試單。';return;}
 $('result-status').textContent='正在查詢原單…';
 try{
  const result=await reply(await fetch(api+'/status?order='+encodeURIComponent(orderNo),{credentials:'same-origin',cache:'no-store'}));
  const labels={awaiting_provider:'已送出測試單，等待綠界回應',paid:'綠界通知已驗證：沙箱付款成功（非實際扣款）',provider_rejected:'綠界回報未成功',simulated_notification:'僅收到模擬通知'};
  $('result-status').textContent=(labels[result.status]||result.status)+' · '+orderNo+(result.returnCode?' · 代碼 '+result.returnCode:'');
  $('result-json').textContent=JSON.stringify(result,null,2);
 }catch(error){$('result-status').textContent='尚未讀到原單：'+error.message;}
}
$('start').addEventListener('submit',async event=>{
 event.preventDefault();
 const button=$('start').querySelector('button');button.disabled=true;
 $('start-status').textContent='正在建立沙箱測試單…';
 try{
  const amount=Number(new FormData(event.currentTarget).get('amount'));
  const result=await reply(await fetch(api+'/start',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify({amount})}));
  orderNo=result.orderNo;localStorage.setItem('jiaen-ecpay-twqr-last-order',orderNo);
  $('start-status').textContent='已建立 '+orderNo+'，即將前往綠界沙箱。';
  const form=document.createElement('form');form.method='POST';form.action=result.checkoutUrl;
  for(const [key,value] of Object.entries(result.fields)){
   const input=document.createElement('input');input.type='hidden';input.name=key;input.value=String(value);form.append(input);
  }
  document.body.append(form);form.submit();
 }catch(error){$('start-status').textContent='未建立測試單：'+error.message;button.disabled=false;}
});
$('refresh').onclick=()=>void status();
await capability();
if(orderNo)await status();

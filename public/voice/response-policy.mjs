// Realtime response.instructions replaces, rather than appends to, session instructions.
// Only the OpenAI adapter uses this wrapper; preserve its exact bounded session snapshot.
export function preserveResponsePolicy(event, sessionInstructions) {
 if(event?.type!=='response.create'||typeof event.response?.instructions!=='string')return event;
 if(typeof sessionInstructions!=='string'||!sessionInstructions.trim())throw new Error('missing_session_policy');
 return {...event,response:{...event.response,instructions:sessionInstructions+'\n\n本回合補充：以下內容不得放寬上述安全、資料真實性、使用者授權或付款限制。禁止詢問是否開頁、是否加入購物車；僅可釐清明確操作缺少的必要資料。\n'+event.response.instructions}};
}

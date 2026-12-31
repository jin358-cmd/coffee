/* Isolated test examples, never merchant-verified recipes. */
(() => {
'use strict';
if(window.COFFEE_STAGE !== true)return;
const menu=window.RESTAURANT_MENU;
const notice='僅測試範例，未經店家確認；實際食材、口味、辣度及過敏原請向店家確認，不可據此判斷能否食用。';
function sample(p){
 const n=p.name;
 const [base,taste]={
  'flat-white':['濃縮咖啡與鮮奶', '細緻奶泡與濃郁咖啡香'],
  'basque':['乳酪、蛋與奶製品', '表層微焦、內餡柔滑'],
  'negroni':['琴酒、苦味酒與甜味美思酒', '柑橘香氣，苦甜平衡'],
  'lemon-soda':['蜂蜜、檸檬與氣泡水', '清爽酸甜與氣泡口感']
 }[p.id]||['店家確認的食材', '店家確認的風味'];
 return {ingredients:'【測試範例】'+n+'：可示範使用'+base+'。',taste:'【測試範例】'+taste+'。',pitch:'想試試'+n+'嗎？可以先看看餐點頁，再選擇規格與份數。',allergens:'未知，須店家確認；不能推定無過敏原。',notice};
}
function validateImport(input){
 if(!input||input.schema!=='chaoxi.menu-test-descriptions.v1'||!Array.isArray(input.items)||!input.items.length||input.items.length>500)throw Error('格式不符，請使用下載的JSON模板（1至500筆）。');
 const ids=new Set(),known=new Set(menu.map(p=>p.id)),out=[];
 for(const row of input.items){if(!row||typeof row.id!=='string'||!known.has(row.id)||ids.has(row.id))throw Error('有未知或重複餐點ID，整份未匯入。');ids.add(row.id);const item={id:row.id};
 for(const k of ['ingredients','taste','pitch']){if(typeof row[k]!=='string'||!row[k].trim()||row[k].length>600)throw Error('每筆須有食材、口味及推介文字，各1至600字。');item[k]=row[k].trim();}
 out.push(item);}
 return out;
}
window.ChaoxiMenuExamples={sample,validateImport,notice,template:()=>({schema:'chaoxi.menu-test-descriptions.v1',notice,items:menu.map(p=>({id:p.id,name:p.name,...sample(p)}))})};
})();

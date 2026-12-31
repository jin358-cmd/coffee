import {speechKey} from './speech-key.mjs';
// Exact, unique aliases only, always anchored to the enabled live catalog.
const key=v=>speechKey(v).replace(/魯/g,'滷').replace(/[，。！!？?、,.\s]/g,'');
const sidebarAliases=Object.freeze({'飯類與便當':['飯食'],'麵類':['麵食'],'滷味與小菜':['滷味','滷味小菜'],'地方特色小吃':['地方小吃']});
export function resolveMenuCategory(value,categories,aliases=()=>[]){
 const q=key(value);
 const matches=categories.filter(c=>[c,...(sidebarAliases[c]||[]),...(globalThis.window?.ChaoxiCategorySchema?.aliases(c)||[]),...aliases(c),...(c==='火鍋與熱炒'&&!categories.includes('火鍋')&&!categories.includes('熱炒')?['火鍋','熱炒','火鍋熱炒','火锅','热炒','火锅与热炒']:[])].some(a=>key(a)===q));
 return matches.length===1?matches[0]:null;
}

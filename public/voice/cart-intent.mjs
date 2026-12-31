import {speechKey} from './speech-key.mjs';
// Ground cart writes in the user's transcript, never in provider confirmation flags.
const compact=s=>speechKey(s).replace(/[\s，。！!,、.]/g,'');
const digit={'一':1,'二':2,'兩':2,'三':3,'四':4,'五':5,'六':6,'七':7,'八':8,'九':9,'十':10};
export function parseCartIntent(raw,menu,draft=null,selection=null){
 let s=compact(raw);
 // A bounded polite imperative is still explicit consent; informational questions are not.
 if(/^(?:小伊)?(?:可以|能不能|能否|可不可以)(?:請)?(?:你)?幫我(?:把|加入|加到|加|點|來)/.test(s)){
  s=s.replace(/^(?:小伊)?(?:可以|能不能|能否|可不可以)(?:請)?(?:你)?/,'').replace(/(?:嗎|好嗎)[?？]?$/,'').replace(/[?？]$/,'');
 }
 if(/^(?:請|麻煩)?(?:幫我|我要)?(?:把)?(?:這個|這道|目前餐點)?(?:加入購物[車袋]|加入點餐單|加到購物[車袋])$/.test(s)){
  if(!selection)return {error:'choose_dish'};
  const p=menu.find(p=>p.id===selection.dish_id);
  if(!p)return {error:'choose_dish'};
  if(!p.options?.some(o=>o.name===selection.option))return {error:'choose_exact_option',options:p.options?.map(o=>o.name)||[]};
  if(!Number.isInteger(selection.quantity)||selection.quantity<1||selection.quantity>99)return {error:'choose_quantity'};
  return {action:{action:'add_to_cart',dish_id:p.id,option:selection.option,quantity:selection.quantity,spice:'',note:typeof selection.note==='string'?selection.note.slice(0,200):''}};
 }
 if(['加入','好','好的','要','可以','確認','確定','yes'].includes(s))return null;
 // Named explicit ordering defaults to one; category/browsing requests remain navigation.
 if(/(?:點|來)/.test(s)&&!/(?:\d{1,3}|[一二兩三四五六七八九十])(?:份|個|串|碗|杯)/.test(s)&&!draft&&!menu.some(p=>s.includes(compact(p.name))))return null;
 if(/[?？]|不要|不用|取消|不加|別加|先別|不能|如果|假設/.test(s))return null;
 const command=/^(?:請|麻煩)?(?:幫我|我要|我想要|我想)?(?:加入購物[車袋]|加到購物[車袋]|加入|加|來|點)(.+)$/.exec(s);
 const suffix=/^(.+?)(?:加入購物[車袋]|加到購物[車袋])$/.exec(s);
 const bareMatch=/^(?:我要|我想要|請給我|給我)?(.+?(?:\d{1,3}|[一二兩三四五六七八九十])(?:份|個|串|碗|杯)(?:.*))$/.exec(s);
 const bare=bareMatch&&menu.some(p=>bareMatch[1].startsWith(compact(p.name)))?bareMatch:null;
 const isFollowup=!!draft&&!command&&!suffix&&!bare;
 if(!command&&!suffix&&!bare&&!draft)return null;
 let body=(command?.[1]||suffix?.[1]||bare?.[1]||s).replace(/(?:謝謝|吧)$/,'');
 const matches=menu.filter(p=>body.includes(compact(p.name)));
 // Keep a shorter name only if it also appears outside any containing name.
 const named=matches.filter(p=>{
  const name=compact(p.name);
  const containing=matches.map(q=>compact(q.name)).filter(other=>other!==name&&other.includes(name));
  return containing.reduce((remaining,other)=>remaining.replaceAll(other,'\u0000'),body).includes(name);
 });
 let p=named.length===1?named[0]:null;
 if(named.length>1)return {error:'ambiguous_dish'};
 // A different named dish is a new selection, not an option answer to the
 // previous order. Let navigation handle a bare name; do not inherit its draft.
 if(isFollowup&&p&&p.id!==draft.dish_id)return null;
 if(p)body=body.replace(compact(p.name),'');
 else if(draft){p=menu.find(p=>p.id===draft.dish_id);body=body.replace(/^(這個|那個|這道|那道)/,'');}
 if(!p)return {error:'choose_dish'};
 let action={action:'add_to_cart',quantity:1,...(isFollowup?draft:{}),dish_id:p.id,note:isFollowup?draft.note||'':'',spice:isFollowup?draft.spice||'':''};
 const note=body.match(/(?:備註|備注|备注)[:：]?(.+)$/);
 if(note){action.note=String(raw).match(/(?:備註|備注|备注)[:：]?(.+)$/)?.[1]||note[1];body=body.slice(0,note.index);if(action.note.length>200)return {error:'invalid_note'};}
 const spices=['不辣','微辣','小辣','中辣','大辣'].filter(x=>body.includes(x));
 if(spices.length>1)return {error:'choose_spice'};
 if(spices.length){action.spice=spices[0];body=body.replace(spices[0],'');}
 const qty=body.match(/(\d{1,3}|[一二兩三四五六七八九十])(?:份|個|串|碗|杯)/);
 if(qty){action.quantity=digit[qty[1]]||Number(qty[1]);body=body.replace(qty[0],'');}
 const opts=(p.options||[]).filter(o=>body.includes(compact(o.name)));
 if(opts.length>1)return {error:'choose_exact_option',options:p.options.map(o=>o.name)};
 if(opts.length){action.option=opts[0].name;body=body.replace(compact(opts[0].name),'');}
 else if(p.options?.length===1)action.option=p.options[0].name;
 // Do not reinterpret browsing, extra dishes or unparsed instructions as consent.
 if(body.replace(/^(的)/,'')!=='')return {error:'clarify_cart_instruction'};
 if(!Number.isInteger(action.quantity)||action.quantity<1||action.quantity>99)return {error:'choose_quantity',draft:action};
 if(!action.option)return {error:'choose_exact_option',options:p.options?.map(o=>o.name)||[],draft:action};
 return {action};
}

// A visible dish supplies the subject. A reply must still supply an actual
// option or quantity before it can advance the ordering conversation.
export function parseDishPageReply(raw,dish,options){
 let text=compact(raw);
 if(/[?？]|不要|不用|取消|別|如果|假設/.test(text))return null;
 text=text.replace(/^(?:好的?|好)?(?:請|麻煩)?(?:幫我|我要|我想要|我想)?(?:點|來|給我|選|要)?/,'')
  .replace(/(?:謝謝|好了|吧)$/,'');
 const name=compact(dish.name);
 if(text.startsWith(name))text=text.slice(name.length);
 const qty=text.match(/(\d{1,3}|[一二兩三四五六七八九十])(?:份|個|串|碗|杯)$/)||
  text.match(/^(\d{1,3}|[一二兩三四五六七八九十])(?:份|個|串|碗|杯)/);
 const quantity=qty?(digit[qty[1]]||Number(qty[1])):null;
 if(qty)text=text.slice(0,qty.index)+text.slice(qty.index+qty[0].length);
 const option=options.find(value=>compact(value)===text);
 if(text&&!option || !option&&!qty)return null;
 return {option,quantity};
}

export function splitDishNote(raw){
 const text=String(raw??'').trim();
 const match=text.match(/(?:^|[，,、；;\s]|(?<=[份個串碗杯]))((?:(?:麻煩|請)?(?:幫我)?(?:加個)?備[註注](?:一下)?[：:]?\s*)(\S.*)|((?:我)?(?:不要|不加)(?![了點買下付結這那推薦])[^？?]+))$/u);
 if(!match||/[？?]/.test(match[0]))return {orderText:text};
 const note=(match[2]||match[3]).trim().replace(/[。！!]+$/,'');
 if(!note||note.length>200)return {orderText:text};
 const prefix=text.slice(0,match.index).trim();
 return {orderText:/^(?:另外|還有|也|順便)$/.test(compact(prefix))?'':prefix,note};
}

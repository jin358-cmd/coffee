import {recordDiagnostic} from './navigation-diagnostics.mjs';

import {createActionEngine,actionTools} from './action-engine.mjs';
import {lookupInformation,preferences} from './regional.mjs';
import {lookupMenuInformation} from './test-menu-context.mjs';
export const navigationTools=actionTools;
function visible(el){
 if(!el||!el.isConnected||el.closest('[hidden],[inert]'))return false;
 const style=window.getComputedStyle(el);
 return style.display!=='none'&&style.visibility!=='hidden'&&el.getClientRects().length>0;
}
function closeMapForNavigation(){const dialog=document.querySelector('.cq-map-dialog');if(dialog?.open===true)dialog.close();}
function visiblePayment(){
 const sheet=document.querySelector('#sheet');
 const marker=sheet?.querySelector('[data-payment-checkout]');
 const title=sheet?.querySelector('h2');
 return document.querySelector('#dialog')?.open===true&&
  (visible(marker)||visible(title)&&['測試結帳','模擬結帳'].includes(title.textContent));
}
async function rendered(){await new Promise(resolve=>window.requestAnimationFrame(()=>window.requestAnimationFrame(resolve)));}

export function createNavigationHandler({active=()=>true,announceNavigation=false,manualResponse=false}={}){
 function visibleCategory(){
  if(document.querySelector('#dialog')?.open||document.querySelector('.cq-map-dialog')?.open||window.merchantAdmin?.isOpen?.())return null;
  const category=document.querySelector('.filters .active [data-category-name]')?.getAttribute('data-category-name');
  const delivery=[...document.querySelectorAll('[data-delivery-category]')];
  const catalog=[...document.querySelectorAll('[data-menu-section]')];
  const activeSection=delivery.find(section=>section.dataset.deliveryCategory===category)||
   catalog.find(section=>section.dataset.menuSection===category);
  const grid=delivery.length||catalog.length?activeSection?.querySelector('.foodgrid'):document.querySelector('.foodgrid');
  const bounds=grid?.getBoundingClientRect();
  return visible(grid)&&grid.querySelector('[data-dish-id]')&&bounds.bottom>0&&bounds.top<window.innerHeight?category||null:null;
 }
 const container=document.querySelector('#voice-action-confirm');
 const engine=createActionEngine({
  catalog:()=>preferences().enabled.includes('food')&&preferences().enabled.includes('food.menu')?(window.RESTAURANT_MENU||[]):[],
  categories:()=>preferences().enabled.includes('food')&&preferences().enabled.includes('food.menu')?(window.RESTAURANT_CATALOG?.categories.map(c=>c.name)||[]):[],
  active,announceNavigation,manualResponse,openBeforeAdd:true,
  canReadAttractions:()=>preferences().enabled.includes('leisure')&&preferences().enabled.includes('leisure.attractions'),
  getAttractionContext:()=>window.ChaoqiMap?.getAttractionContext?.()||{status:'unavailable',list:[]},
  openMap:async()=>{if(!window.ChaoqiMap?.open)return false;window.merchantAdmin?.close?.();window.closeSheet?.();await window.ChaoqiMap.open();await rendered();const dialog=document.querySelector('.cq-map-dialog');return dialog?.open===true&&visible(dialog);},
  openNearbyAttractions:async()=>{if(!window.ChaoqiMap?.openNearbyAttractions)return {status:'unavailable',list:[]};window.merchantAdmin?.close?.();window.closeSheet?.();const context=await window.ChaoqiMap.openNearbyAttractions();await rendered();const dialog=document.querySelector('.cq-map-dialog');return dialog?.open===true&&visible(dialog)?context:false;},
  openAttractionNumber:async number=>{if(!window.ChaoqiMap?.openAttractionNumber)return {status:'unavailable',list:[]};const context=await window.ChaoqiMap.openAttractionNumber(number);await rendered();const dialog=document.querySelector('.cq-map-dialog');return dialog?.open===true&&visible(dialog)?context:false;},
  currentSelection:()=>{
   // Only the currently visible product sheet is a deictic ('this one') target.
   const sheet=document.querySelector('#sheet'),heading=sheet?.querySelector('h2');
   if(document.querySelector('#dialog')?.open!==true||!visible(sheet)||!visible(heading))return null;
   const matches=(window.RESTAURANT_MENU||[]).filter(p=>p.name===heading.textContent);
   if(matches.length!==1)return null;
   const p=matches[0],buttons=[...sheet.querySelectorAll('.option-row button')];
   const selected=buttons.filter(b=>b.getAttribute('aria-pressed')==='true');
   if(selected.length!==1)return null;
   const index=buttons.indexOf(selected[0]),option=p.options?.[index];
   const qty=Number(sheet.querySelector('.product-buy .qty strong')?.textContent);
   if(!option||!Number.isInteger(qty)||qty<1||qty>99)return null;
   const note=sheet.querySelector('.product-note-editor textarea')?.value??sheet.querySelector('.product-note-editor')?.getAttribute('data-saved-note')??'';
   if(typeof note!=='string'||note.length>200)return null;
   return {dish_id:p.id,option:option.name,quantity:qty,note};
  },
  categoryAliases:category=>[window.categoryDisplayName?.(category)].filter(Boolean),
  canReadCart:()=>window.CHAOXI_VOICE_PERMISSIONS?.read!==false,
  canAddCart:()=>window.CHAOXI_VOICE_PERMISSIONS?.add!==false,
  readCart:()=>window.orders?.voiceSnapshot?.()||{status:"unavailable"},
  openCart:async()=>{if(typeof window.orders?.showCart!=='function')return false;closeMapForNavigation();window.merchantAdmin?.close?.();window.orders.showCart();await rendered();return document.querySelector('#dialog')?.open===true&&document.querySelector('#sheet h2')?.textContent==='購物袋'&&visible(document.querySelector('#sheet'));},
  openPayment:async()=>{
   const sheet=document.querySelector('#sheet');
   if(document.querySelector('#dialog')?.open!==true||sheet?.querySelector('h2')?.textContent!=='購物袋'||
      !visible(sheet)||typeof window.orders?.toPayment!=='function')return false;
   window.orders.toPayment();
   await rendered();
   return visiblePayment();
  },
  selectPayment:async method=>{
   if(!visiblePayment())return {status:'not_on_payment'};
   return window.orders?.selectVoicePayment?.(method)||{status:'unavailable'};
  },
  openItem:async id=>{if(typeof window.item!=='function'){recordDiagnostic('target','missing_function');return false;}closeMapForNavigation();window.merchantAdmin?.close?.();window.closeSheet?.();window.item(id);await rendered();const heading=document.querySelector('#sheet h2');const ok=document.querySelector('#dialog')?.open===true&&heading?.textContent===window.RESTAURANT_MENU.find(p=>p.id===id)?.name&&visible(heading);recordDiagnostic('target',ok?'visible':'not_visible');return ok;},
  currentCategory:visibleCategory,
  orderableOptions:p=>{
   const availability=window.merchantAdmin?.availability?.(p.id);
   if(p.candidate||p.available===false||p.contentPending||availability&&availability!=='available')return [];
   return (p.options||[]).filter(o=>{const price=window.getDishPrice?.(p,o);return Number.isSafeInteger(price)&&price>0;}).map(o=>o.name);
  },
  openCategory:async category=>{
   if(typeof window.setCat!=='function'){recordDiagnostic('target','missing_function');return false;}
   closeMapForNavigation();window.merchantAdmin?.close?.();window.closeSheet?.();
   window.setCat(category,{clearSearch:true});
   await rendered();
   const ok=visibleCategory()===category;
   recordDiagnostic('target',ok?'visible':'not_visible');return ok;
  },
  writeDishNote:(id,note)=>window.writeVoiceProductNote?.(id,note)===true,
  noteAddedDish:(id,note)=>window.noteRecentVoiceCart?.(id,note)===true,
  stageDishOrder:(id,option,quantity)=>window.stageVoiceProductOrder?.(id,option,quantity)===true,
  confirmDishOrder:(id,option,quantity,note)=>window.confirmVoiceProductOrder?.(id,option,quantity,note)===true,
  addCart:(id,option,qty,details)=>{
   if(window.CHAOXI_VOICE_PERMISSIONS?.add===false)return false;
   const p=window.RESTAURANT_MENU.find(p=>p.id===id),o=p?.options.find(o=>o.name===option);
   if(!p||!o||p.candidate||p.available===false||p.contentPending)return false;
   return !!window.addVoiceCartItem?.(id,o,qty,details);
  },
  lookup:(category,query)=>category==='food.menu'?lookupMenuInformation(query):lookupInformation(category,query),
  show:action=>{
   if(!container)return;
   container.replaceChildren();container.hidden=true; // Confirmation is spoken, never an extra popup.

  }
 });
 const handler=(event,send)=>{if(event.type==='conversation.item.input_audio_transcription.completed'){const enabled=preferences().enabled;recordDiagnostic('food_permission',enabled.includes('food')?'on':'off');recordDiagnostic('menu_permission',enabled.includes('food.menu')?'on':'off');recordDiagnostic('catalog_count',Math.min(10000,Array.isArray(window.RESTAURANT_MENU)?window.RESTAURANT_MENU.length:0));}return engine.handle(event,send);};handler.handlesCheckoutReply=engine.handlesCheckoutReply;handler.stop=()=>engine.stop();handler.speak=(text,send)=>engine.speak(text,send);handler.farewell=(text,send,done)=>engine.farewell(text,send,done);return handler;
}

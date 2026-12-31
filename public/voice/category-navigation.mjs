export const navigationTools=[{type:'function',name:'request_category_navigation',description:'提議打開餐點分類。網站會要求使用者明確確認；未確認不移動。',parameters:{type:'object',properties:{category:{type:'string'}},required:['category'],additionalProperties:false}}];
export function createNavigationHandler({confirm=category=>Promise.resolve(window.confirm('要前往「'+category+'」分類嗎？')),navigate=category=>window.setCat(category),categories=()=>window.RESTAURANT_CATALOG.categories.map(c=>c.name),active=()=>true}={}){
const seen=new Set();
return async function(event,send){
if(event.type!=='response.function_call_arguments.done'||event.name!=='request_category_navigation'||!event.call_id)return false;
if(seen.has(event.call_id))return true;seen.add(event.call_id);
let result;
try{
const args=JSON.parse(event.arguments);
if(!categories().includes(args.category))result={status:'invalid_category'};
else if(!active())return true;
else if(!await confirm(args.category))result={status:'cancelled'};
else if(!active())return true;
else{await navigate(args.category);result={status:'opened',category:args.category};}
}catch{result={status:'failed'};}
if(active()){send({type:'conversation.item.create',item:{type:'function_call_output',call_id:event.call_id,output:JSON.stringify(result)}});send({type:'response.create'});}
return true;
};}

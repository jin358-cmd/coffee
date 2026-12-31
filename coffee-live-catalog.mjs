import {publicStoreOffers} from './coffee-coupons.mjs';
import {stageMenuData} from './stage-menu-data.mjs';

const choices=Object.entries(stageMenuData).filter(([,entry])=>!entry[2])
  .map(([id,[name]])=>({id,name}));
const storeProducts=new Map([['jiaen-coffee',new Map(choices.map(product=>[product.id,product]))]]);

export function liveProduct(store,id){
  return storeProducts.get(store)?.get(id);
}

export async function liveCatalog(env,store){
  const offers=await publicStoreOffers(env,store);
  return {products:[...(storeProducts.get(store)?.values()||[])],
    offers:offers.map(({id,title})=>({id,title}))};
}

export async function readLiveSelection(input,env,store){
  const {productId='',couponId=''}=input;
  if(typeof productId!=='string'||typeof couponId!=='string'||
    productId&&!liveProduct(store,productId)||couponId&&!/^(?:[a-f0-9]{24}|test-discount|test-dish)$/.test(couponId))return null;
  if(couponId&&!(await publicStoreOffers(env,store)).some(offer=>offer.id===couponId))return null;
  return {productId,couponId};
}

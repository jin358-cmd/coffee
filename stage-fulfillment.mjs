// Only the new dine-in path adds metadata. Old carts/rows retain their serialization.
export function stageFulfillment(input) {
  if (!Object.hasOwn(input, 'fulfillment')) return {};
  const v = input.fulfillment;
  if(v?.mode==='delivery'){
    if(Object.keys(v).length!==4||
      typeof v.name!=='string'||!v.name.trim()||v.name.length>35||
      typeof v.phone!=='string'||! /^(?:[0-9]{7,12}|[0-9]{4}-[0-9]{3}-[0-9]{3})$/.test(v.phone.trim())||
      typeof v.address!=='string'||!v.address.trim()||v.address.length>100)
      throw new Error('invalid_delivery');
    return {fulfillment:{mode:'delivery',name:v.name.trim(),phone:v.phone.trim(),address:v.address.trim()}};
  }
  if (!v || typeof v !== 'object' || Object.keys(v).length !== 2 ||
      v.mode !== 'dinein' || typeof v.table !== 'string' || !/^[A-Z0-9][A-Z0-9-]{0,9}$/.test(v.table))
    throw new Error('invalid_dinein_table');
  return { fulfillment: { mode: 'dinein', table: v.table } };
}

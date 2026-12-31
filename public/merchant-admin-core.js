(function(root,factory){'use strict';if(typeof module==='object'&&module.exports)module.exports=factory();else root.ChaoxiAdminCore=factory();})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const DAY=86400000, OFFSET=28800000;
  const copy=x=>x===undefined?undefined:JSON.parse(JSON.stringify(x));
  const freeze=x=>{if(x&&typeof x==='object'){Object.values(x).forEach(freeze);Object.freeze(x);}return x;};
  const cents=x=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=0?x:null;
  const dollars=x=>cents(x)!==null?cents(x*100):null;
  const add=(a,b)=>a===null||b===null?null:cents(a+b);
  function timestamp(x){if(x===null||x===undefined||x==='')return null;const n=typeof x==='number'?x:Date.parse(x);return Number.isFinite(n)&&Math.abs(n)<=8640000000000000?n:null;}
  function feeSnapshot(config){
    if(!config||typeof config!=='object')throw new Error('Explicit fee configuration required');
    const c=copy(config);
    if(!['string','number'].includes(typeof c.version)||!String(c.version).trim()||cents(c.rateBps)===null||c.rateBps>10000||cents(c.fixedCents)===null||!Array.isArray(c.recipients))throw new Error('Invalid fee configuration');
    let shares=0;const ids=new Set();
    c.recipients.forEach(r=>{if(!r||typeof r.id!=='string'||!r.id||ids.has(r.id)||cents(r.shareBps)===null||r.shareBps>10000)throw new Error('Invalid split recipient');ids.add(r.id);shares+=r.shareBps;});
    if(shares>10000)throw new Error('Split shares exceed 100%');
    return freeze({...c,mode:'estimate-only'});
  }
  function normalizeOrder(raw){
    if(!raw||typeof raw!=='object'||Array.isArray(raw))raw={};
    const o=copy(raw),errors=[];const totalCents=Object.hasOwn(o,'total')?dollars(o.total):cents(o.totalCents);
    if(totalCents===null)errors.push('invalid-total');
    const createdAt=timestamp(o.time??o.createdAt);if(createdAt===null)errors.push('invalid-time');
    let refundedCents=0;
    if(o.refunds!==undefined&&!Array.isArray(o.refunds)){errors.push('invalid-refunds');refundedCents=null;}
    (Array.isArray(o.refunds)?o.refunds:[]).forEach(r=>{if(r&&r.state==='approved'){const value=Object.hasOwn(r,'amountCents')?cents(r.amountCents):dollars(r.amount);refundedCents=add(refundedCents,value);}});
    if(o.status==='refunded'&&refundedCents===0&&totalCents>0){errors.push('missing-refund-ledger');refundedCents=null;}
    if(refundedCents===null||totalCents!==null&&refundedCents>totalCents){errors.push('invalid-refund-total');refundedCents=null;}
    let snapshot=null;if(o.feeSnapshot){try{snapshot=feeSnapshot(o.feeSnapshot);}catch(e){snapshot=freeze(copy(o.feeSnapshot));errors.push('invalid-fee-snapshot');}}
    const components={};for(const k of ['deliveryCustomerCents','deliveryMerchantCents','deliveryCourierCents','discountCents']){components[k]=cents(o[k]);if(o[k]!==undefined&&o[k]!==null&&components[k]===null)errors.push('invalid-'+k);}
    return {...o,...components,id:String(o.id??o.number??''),createdAt,mode:o.mode||'unknown',status:o.status||'unknown',source:o.simulation===true?'simulation':'local',totalCents,refundedCents,settledCents:null,creditedCents:null,errors,audit:Array.isArray(o.audit)?copy(o.audit):[],feeSnapshot:snapshot};
  }
  function dayStart(value){const t=timestamp(value);if(t===null)throw new Error('Invalid date');return Math.floor((t+OFFSET)/DAY)*DAY-OFFSET;}
  function parseDate(value){if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))throw new Error('Use YYYY-MM-DD');const t=Date.parse(value+'T00:00:00+08:00');if(!Number.isFinite(t)||new Date(t+OFFSET).toISOString().slice(0,10)!==value)throw new Error('Invalid calendar date');return t;}
  function periodBounds(kind,anchor=Date.now(),options={}){
    const base=dayStart(anchor),d=new Date(base+OFFSET),y=d.getUTCFullYear(),m=d.getUTCMonth();let start=base,end=base+DAY-1,label=kind;
    const date=(year,month,day)=>{const dt=new Date(0);dt.setUTCFullYear(year,month,day);dt.setUTCHours(0,0,0,0);return dt.getTime()-OFFSET;};
    if(kind==='week'){const ws=options.weekStart??1;if(!Number.isInteger(ws)||ws<0||ws>6)throw new Error('Invalid week start');start=base-((d.getUTCDay()-ws+7)%7)*DAY;end=start+7*DAY-1;label=ws===1?'本週（假設週一為每週起日）':'本週（起日：'+['週日','週一','週二','週三','週四','週五','週六'][ws]+'）';}
    else if(kind==='month'){start=date(y,m,1);end=date(y,m+1,1)-1;}
    else if(kind==='quarter'){start=date(y,Math.floor(m/3)*3,1);end=date(y,Math.floor(m/3)*3+3,1)-1;}
    else if(kind==='year'){start=date(y,0,1);end=date(y+1,0,1)-1;}
    else if(kind==='custom'){start=parseDate(options.start);end=parseDate(options.end)+DAY-1;if(end<start)throw new Error('End precedes start');}
    else if(kind!=='day')throw new Error('Unknown period');
    return {kind,start,end,timezone:'Asia/Taipei',label};
  }
  function filterOrders(orders,options={}){
    if(!Array.isArray(orders))return [];
    return orders.map(normalizeOrder).filter(o=>{
      if(options.period&&(o.createdAt===null||o.createdAt<options.period.start||o.createdAt>options.period.end))return false;
      for(const k of ['status','method','mode','source'])if(options[k]&&options[k]!=='all'&&o[k]!==options[k])return false;
      const query=String(options.query||'').toLowerCase();return !query||[o.id,o.number,o.note,...(Array.isArray(o.lines)?o.lines:[]).map(l=>l?.name)].join(' ').toLowerCase().includes(query);
    }).sort((a,b)=>a.createdAt===null?b.createdAt===null?a.id.localeCompare(b.id):1:b.createdAt===null?-1:(options.sort==='asc'?1:-1)*(a.createdAt-b.createdAt)||a.id.localeCompare(b.id));
  }
  function ratio(amount,bps){return Number((BigInt(amount)*BigInt(bps)+5000n)/10000n);}
  function calculate(raw,config){
    // Current settings cannot reconstruct an order's historical agreement.
    const o=normalizeOrder(raw),snapshot=o.errors.includes('invalid-fee-snapshot')?null:o.feeSnapshot;let grossCents=o.totalCents,refundCents=o.refundedCents;
    const netSalesCents=grossCents===null||refundCents===null?null:o.status==='canceled'?0:grossCents-refundCents;
    const completedIncomeCents=netSalesCents===null?null:['done','refunded'].includes(o.status)?netSalesCents:0;
    const feeCents=!snapshot||netSalesCents===null?null:netSalesCents===0?0:Math.min(netSalesCents,add(ratio(netSalesCents,snapshot.rateBps),snapshot.fixedCents)??netSalesCents);
    const estimatedNetCents=netSalesCents===null||feeCents===null?null:netSalesCents-feeCents;
    // Allocate floors, then distribute remaining whole cents by fractional remainder.
    const splits=(snapshot?.recipients||[]).map(r=>({...r,amountCents:estimatedNetCents===null?null:Number(BigInt(estimatedNetCents)*BigInt(r.shareBps)/10000n)}));
    if(estimatedNetCents!==null){const target=Number(BigInt(estimatedNetCents)*BigInt(snapshot.recipients.reduce((s,r)=>s+r.shareBps,0))/10000n);let left=target-splits.reduce((s,r)=>s+r.amountCents,0);const rank=splits.map((r,i)=>({i,remainder:BigInt(estimatedNetCents)*BigInt(r.shareBps)%10000n})).sort((a,b)=>a.remainder===b.remainder?a.i-b.i:a.remainder>b.remainder?-1:1);rank.forEach(r=>{if(left>0){splits[r.i].amountCents++;left--;}});}
    return {grossCents,refundCents,netSalesCents,completedIncomeCents,feeCents,estimatedNetCents,feeUnknown:!snapshot,deliveryCustomerCents:o.deliveryCustomerCents,deliveryMerchantCents:o.deliveryMerchantCents,deliveryCourierCents:o.deliveryCourierCents,discountCents:o.discountCents,settledCents:null,creditedCents:null,splits,feeSnapshot:snapshot,mode:'estimate-only',valid:o.errors.length===0};
  }
  function summarize(orders,config){
    const result={count:0,completedCount:0,canceledCount:0,invalidCount:0,simulationCount:0,localCount:0,grossCents:0,refundCents:0,netSalesCents:0,completedIncomeCents:0,feeCents:0,estimatedNetCents:0,settledCents:null,creditedCents:null,mode:'estimate-only'};
    for(const k of ['deliveryCustomerCents','deliveryMerchantCents','deliveryCourierCents','discountCents'])result[k]=0;
    (orders||[]).forEach(raw=>{const o=normalizeOrder(raw),c=calculate(raw,config);result.count++;result[o.source+'Count']++;if(['done','refunded'].includes(o.status))result.completedCount++;if(o.status==='canceled')result.canceledCount++;if(!c.valid)result.invalidCount++;for(const k of ['grossCents','refundCents','netSalesCents','completedIncomeCents','feeCents','estimatedNetCents','deliveryCustomerCents','deliveryMerchantCents','deliveryCourierCents','discountCents'])result[k]=add(result[k],c[k]);});return result;
  }
  const transitions=freeze({pending:['new','canceled'],new:['accepted','canceled'],accepted:['preparing','canceled'],preparing:['ready','canceled'],ready:['done','canceled'],out_for_delivery:['done','canceled'],done:[],canceled:[],refunded:[]});
  function audit(o,type,details,options){const at=timestamp(options.at??Date.now());if(at===null)throw new Error('Invalid audit time');o.audit.push({type,at,actor:String(options.actor||'merchant-demo'),reason:String(options.reason||''),simulation:true,...details});return o;}
  function transition(raw,next,options={}){
    const o=normalizeOrder(raw);
    const dispatch=o.mode==='delivery'&&o.status==='ready'&&next==='out_for_delivery';
    if(!dispatch&&!transitions[o.status]?.includes(next))throw new Error('Invalid status transition');
    const from=o.status;
    o.status=next;
    return audit(o,'status',{from,to:next},options);
  }
  function courierContact(fields){
    const name=String(fields?.name??'').trim().slice(0,50);
    const number=String(fields?.phone??'').trim().replace(/[()\s-]/g,'');
    const phone=/^(?:\+[1-9]\d{7,14}|0\d{7,10})$/.test(number)?number:'';
    const address=String(fields?.avatar??'').trim();
    const avatar=address.length<=500&&/^https:\/\/[^\s]+$/i.test(address)?address:'';
    return {name,phone,avatar};
  }
  function refund(raw,amountCents,options={}){const o=normalizeOrder(raw);if(!['done','accepted','preparing','ready'].includes(o.status)||o.totalCents===null||o.refundedCents===null||cents(amountCents)===null||amountCents===0||amountCents>o.totalCents-o.refundedCents)throw new Error('Invalid refund');o.refunds=Array.isArray(o.refunds)?o.refunds:[];const at=timestamp(options.at??Date.now());if(at===null)throw new Error('Invalid refund time');o.refunds.push({amountCents,amount:amountCents/100,state:'approved',time:at,simulation:true,label:String(options.reason||'商家模擬退款')});if(o.refundedCents+amountCents===o.totalCents)o.status='refunded';return normalizeOrder(audit(o,'refund',{amountCents},options));}
  function csv(orders){
    const safe=x=>{let s=String(x??'');if(/^[\s\u0000-\u001f]*[=+@-]/u.test(s)||/^[\t\r\n]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};
    const money=x=>x===null?'待確認':(x/100).toFixed(2);
    const rows=[['列類型','訂單','時間（Asia/Taipei）','模式','狀態','來源','付款方式','配送方式','訂單金額 TWD','退款 TWD','完成訂單估算 TWD','估算費用 TWD','估算淨額 TWD','客付運費 TWD','商家運費 TWD','配送方運費 TWD','折扣 TWD','費率版本','分帳對象 ID','分帳對象','分帳基點','估算分帳 TWD','實際入帳','備註']];
    filterOrders(orders).forEach(o=>{const c=calculate(o),row=['order',o.id,o.createdAt===null?'無效時間':new Date(o.createdAt+OFFSET).toISOString().replace('Z','+08:00'),o.mode,o.status,o.source,o.method||'待確認',o.deliveryMethod||'未提供',money(c.grossCents),money(c.refundCents),money(c.completedIncomeCents),money(c.feeCents),money(c.estimatedNetCents),money(c.deliveryCustomerCents),money(c.deliveryMerchantCents),money(c.deliveryCourierCents),money(c.discountCents),c.feeSnapshot?.version??'待確認','','','','','未核實',o.note];rows.push(row);c.splits.forEach(split=>{const splitRow=Array(row.length).fill('');splitRow[0]='split';splitRow[1]=o.id;splitRow[17]=c.feeSnapshot.version;splitRow[18]=split.id;splitRow[19]=split.name||split.id;splitRow[20]=split.shareBps;splitRow[21]=money(split.amountCents);splitRow[22]='未核實';rows.push(splitRow);});});
    return '\uFEFF'+rows.map(r=>r.map(safe).join(',')).join('\r\n');
  }
  function fixtures(anchor='2026-11-08T12:00:00+08:00'){
    const base=dayStart(anchor),statuses=['new','accepted','preparing','ready','done','canceled','done','done','pending'],modes=['dinein','pickup','delivery'];
    return Array.from({length:45},(_,i)=>{const total=100+(i%13)*37,time=base-(i<9?0:[0,1,3,6,15,35,80,150,300][i%9])*DAY+(9+i%12)*3600000;const o={id:'DEMO-'+String(i+1).padStart(3,'0'),number:'S'+String(i+1).padStart(3,'0'),time,mode:modes[i%3],method:['cash','line','apple','jkopay','taiwan'][i%5],status:statuses[i%9],total,lines:[{id:'demo-meal',name:'示範餐點 '+(i%7+1),price:total,qty:1,refundedQty:0}],simulation:true,note:'模擬資料，不代表真實收款',payment:{verified:false,status:'disconnected_pending'},refunds:[],feeSnapshot:feeSnapshot({version:'demo-v1',rateBps:250,fixedCents:0,recipients:[{id:'merchant',name:'商家',shareBps:8500},{id:'partner',name:'合作方',shareBps:1000},{id:'courier',name:'配送方',shareBps:500}]})};
      if(i%4!==3){Object.assign(o,{deliveryMethod:o.mode==='delivery'?(i%2?'merchant':'courier'):'not-applicable',deliveryCustomerCents:o.mode==='delivery'?3000:0,deliveryMerchantCents:o.mode==='delivery'?1000:0,deliveryCourierCents:o.mode==='delivery'?4000:0,discountCents:i%2?500:0});}
      if(i%9===6)o.refunds=[{amount:37,state:'approved',time:time+3600000,simulation:true}];if(i%9===7){o.status='refunded';o.refunds=[{amount:total,state:'approved',time:time+3600000,simulation:true}];}return o;});
  }
  return freeze({normalizeOrder,periodBounds,filterOrders,summarize,calculate,transition,refund,csv,fixtures,feeSnapshot,transitions,courierContact});
});

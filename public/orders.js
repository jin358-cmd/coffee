(() => {
  'use strict';

  function create({ state, menu, save, render, openSheet, closeSheet, focusMenu, toast, icons, money, esc, getDineInTable, getDineInVisit, chooseCheckoutFulfillment, normalizeInvoiceCarrier, maskInvoiceCarrier, formatDineInTable = table => table }) {
    const localCheckoutPreview = window.COFFEE_LOCAL_CHECKOUT_PREVIEW === true;
    const merchantStore = 'jiaen-coffee';
    const payNames = Object.freeze({ line: 'LINE Pay', apple: 'Apple Pay', ...(localCheckoutPreview?{twqr:'TWQR'}:{}), taiwan: '台灣 Pay', jkopay: '街口支付', cash: '現金' });
    const payHints = { line: '尚未接通 · 不會開啟或扣款', apple: '尚未接通 · 不會開啟或扣款', twqr: '站內模擬 · 不會產生付款碼', taiwan: '尚未接通 · 不會開啟或扣款', jkopay: '尚未接通 · 不會開啟或扣款', cash: '建立模擬訂單 · 現場待收款' };
    // Review-only adapter boundary. No client flag or response can authorize collection.
    const paymentAdapter = Object.freeze({
      version: 1, mode: 'review-only',
      inspect: method => Object.freeze({ method, connected: false, live: false, canCollect: false }),
      request: method => Object.freeze({ status: method === 'cash' ? 'cash_pending' : 'disconnected_pending', verified: false }),
      confirm: () => Object.freeze({ accepted: false, reason: 'server-verification-not-implemented' })
    });
    function paymentLabel(o) { return o.status === 'canceled' ? '已取消 · 未收款' : o.method === 'cash' ? '現金待收款 · 未收款' : '金流未接通 · 未驗證收款'; }
    function paymentConfig() {
      const c=state.paymentConfig;
      return { version:1, adapterKey:typeof c?.adapterKey==='string' && /^[a-z0-9_-]{1,40}$/.test(c.adapterKey) ? c.adapterKey : '', mode:'review-only' };
    }
    state.paymentConfig=paymentConfig();
    const statusText = { pending: '付款待確認', new: '等待接單', accepted: '已接單', preparing: '餐點製作中', ready: '可取餐', done: '已完成', canceled: '已取消', refunded: '已全額退款' };
    const stageLabels = ['等待接單', '已接單', '製餐中', '備餐完成', '已取餐'];
    const stages = ['new', 'accepted', 'preparing', 'ready', 'done'];
    const deliverySteps = [
      {states:['pending','new','accepted','preparing'], label:'店家備餐', icon:'pot'},
      {states:['ready'], label:'等待取餐', icon:'bag'},
      {states:['out_for_delivery'], label:'運送中', icon:'truck'},
      {states:['done'], label:'已送達', icon:'check'},
    ];
    const deliveryStatus = {ready:'備餐完成，等待外送員取餐',out_for_delivery:'外送員運送中',done:'已送達'};
    let payChoice = 'line';
    let payOutcome = 'pending';
    let inCheckout = false;
    let recipientEditing = false;
    let voicePayment = null, voicePaymentRevision = 0;
    let kitchenFilter = 'active';
    if (!state.orders) state.orders = [];
    state.orders.forEach(o => { o.payment = { status:o.status==='canceled'?'canceled':o.method==='cash'?'cash_pending':'disconnected_pending', verified:false }; });
    if (!state.checkoutDraft) state.checkoutDraft = {};
    const safe = value => esc(String(value ?? ''));
    const icon = (name, size = 18) => icons(name, size);
    const delivery = order => order.mode === 'delivery';
    const modeText = mode => mode === 'delivery' ? '外送' : mode === 'dinein' ? '店內點餐' : '到店自取';
    const validTable = value => /^[A-Z0-9][A-Z0-9-]{0,9}$/.test(value);
    const linkedTableCode = window.COFFEE_STAGE === true&&(['/','/index.html'].includes(location.pathname)||window.COFFEE_LINE_TEST===true&&location.pathname==='/line/menu')
      ? (new URLSearchParams(location.search).get('table')||'').trim().toUpperCase() : '';
    const linkedTable = validTable(linkedTableCode) ? linkedTableCode : '';
    const assignedTable = () => linkedTable || getDineInTable?.() || '';
    const tableCode = () => assignedTable() || (getDineInTable?'':String(state.checkoutDraft.table || '').trim().toUpperCase());
    const stageFulfillment = () => state.mode === 'dinein' ? { fulfillment:{ mode:'dinein', table:tableCode() } } : {};
    const sameFulfillment = (o, sent) => sent.fulfillment ? sent.fulfillment.mode==='delivery'?JSON.stringify(o.fulfillment)===JSON.stringify(sent.fulfillment):o.fulfillment?.mode==='dinein'&&o.fulfillment.table===sent.fulfillment.table : !o.fulfillment;
    const cashFulfillment=()=>state.mode==='delivery'?{fulfillment:{mode:'delivery',name:state.checkoutDraft.name.trim(),phone:state.checkoutDraft.phone.trim(),address:state.checkoutDraft.address.trim()}}:stageFulfillment();
    const fulfillmentLabel = o => o.fulfillment?.mode === 'dinein' ? '店內點餐 · 桌號 '+safe(formatDineInTable(o.fulfillment.table)) : o.fulfillment?.mode==='delivery'?'外送 · '+safe(o.fulfillment.address):'';
    const fulfillmentRow = o => fulfillmentLabel(o) ? amountList('用餐方式',fulfillmentLabel(o)) : '';
    const dateText = value => {
      const date = new Date(value ?? NaN);
      return Number.isFinite(+date) ? date.toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', year: 'numeric',
        month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }) : '時間未提供';
    };
    document.getElementById('dialog')?.addEventListener('close', () => { if(!document.getElementById('dialog')?.open)inCheckout=false; });
    document.getElementById('dialog')?.addEventListener('cancel', () => { inCheckout=false; });
    window.addEventListener('popstate', () => { inCheckout=false; closeSheet(); });
    function redraw() { save(); render(); }
    const invoiceCarrier = () => normalizeInvoiceCarrier?.(state.invoiceCarrier)||'';
    function carrierRow(value){
      const masked=maskInvoiceCarrier?.(value);
      return masked?amountList('電子發票載具（測試記錄）',safe(masked)):'';
    }
    function checkoutCarrierRow(){
      return carrierRow(invoiceCarrier());
    }
    // The payment sandboxes do not issue invoices. Associate the carrier locally, without sending it to a payment provider.
    function rememberOrderCarrier(method,id,code){
      if(!id||!code)return;
      const key=method+':'+id;
      const previous=state.orderInvoiceCarriers;
      if(previous&&Object.hasOwn(previous,key))return;
      state.orderInvoiceCarriers={...previous,[key]:code};
      if(save()===false)state.orderInvoiceCarriers=previous;
    }
    function orderCarrierRow(method,id){
      return carrierRow(state.orderInvoiceCarriers?.[method+':'+id]);
    }
    function head(kicker, title, table = '') {
      return '<div class="sheet-head ord-head"><div><div class="eyebrow">' + kicker + '</div><h2>' + title + '</h2></div>'+
        (table?'<span class="ord-cart-table">桌號 '+safe(formatDineInTable(table))+'</span>':'')+'</div>';
    }
    function button(label, handler, style = 'primary', extra = '') {
      return '<button type="button" class="btn ' + style + ' ord-btn" onclick="' + handler + '" ' + extra + '>' + label + '</button>';
    }
    function paymentReturn(pending = false) {
      return pending ? button('返回購物袋','orders.showCart()','secondary') : button('返回菜單','orders.returnToMenu()','secondary');
    }
    function empty(symbol, title, desc, action) {
      return '<div class="ord-empty">' + '<span class="ord-empty-icon">' + icon(symbol, 31) + '</span><h3>' + title + '</h3><p>' + desc + '</p>' + (action || '') + '</div>';
    }
    function cartLines() {
      return state.cart.map((entry, index) => {
        const item = menu.find(m => m.id === entry.id);
        if (!item) return null;
        const options = item.options || [];
        const selected = typeof entry.option === 'object' && entry.option
          ? entry.option
          : typeof entry.option === 'number' ? options[entry.option] : options.find(op => op.name === entry.option);
        const option = selected || options[0] || {};
        const name = option.name || (typeof entry.option === 'string' ? entry.option : '');
        const basePrice=window.getDishPrice(item,option);
        const toppings=window.CoffeeDrinkToppings?.normalize(entry.toppings)||[];
        const toppingUnit=toppings.length&&Number.isSafeInteger(entry.toppingUnit)&&entry.toppingUnit>=0?entry.toppingUnit:0;
        const price=basePrice===null?null:basePrice+toppingUnit;
        return { index, id: item.id, name: item.name, img: item.localImage || window.chaoxiPhotoFor?.(item,option.name)?.file || item.imageVariants?.[option.name] || item.img, option: name, serving:window.CoffeeDrinkToppings?.normalizeServing?.(entry.serving)||{}, spice:String(entry.spice||''), note:String(entry.note||''), price, qty: Number(entry.qty) || 1, ...(toppings.length?{toppings,toppingUnit}:{}), ...(item.skewer&&item.combo?{components:structuredClone(item.skewerConfig?.components||[]),componentSummary:window.RestoSkewers.componentSummary(item,name,menu)}:{}) };
      }).filter(Boolean);
    }
    // Read-only, minimal voice snapshot: no phone, address, customer identity or mutation methods.
    function voiceSnapshot(){
      const lines=cartLines();
      const methods=stageSite?{cash:'現金',apple:'Apple Pay',line:'LINE Pay',twqr:'TWQR'}:payNames;
      return {status:lines.length?'ready':'empty',simulation:true,items:lines.map(({id,name,option,serving,spice,note,price,qty})=>({id,name,option,...(Object.keys(serving).length?{serving}:{}),spice,note,unitPrice:price,quantity:qty})),total:lines.every(l=>Number.isFinite(l.price))?cartTotal(lines):null,currency:'TWD',consumptionMode:modeText(state.mode),paymentMethods:Object.entries(methods).map(([id,label])=>({id,label,connected:false,canCharge:false})),orderSubmitted:false,instructions:'只讀購物袋。核對餐點、規格、數量；詢問內用／自取及付款偏好，但不得代選付款或送單。此為測試結帳；助理可依消費者明確指定預選付款方式；確認付款與送單由消費者親自按下。'};
    }
    function availabilityIssue(lines) { if(!window.merchantAdmin)return '';const shop=window.merchantAdmin.canOrder(null,state.mode);if(!shop.ok)return shop.error;for(const l of lines){const check=window.merchantAdmin.canOrder(l.id,state.mode);if(!check.ok)return check.error;}return ''; }
    function validPrices(lines) { return (!window.merchantAdmin||window.merchantAdmin.canOrder(null,state.mode).ok)&&lines.length===state.cart.length&&lines.every(l=>(!window.merchantAdmin||window.merchantAdmin.canOrder(l.id,state.mode).ok)&&Number.isSafeInteger(l.price)&&l.price>0&&Number.isSafeInteger(l.qty)&&l.qty>0&&l.qty<=99&&(!menu.find(p=>p.id===l.id)?.skewer||window.RestoSkewers.canAdd(menu.find(p=>p.id===l.id),{name:l.option},l.qty,menu))); }
    const checkoutCartMarker=()=>{const {cashQueueId,...draft}=state.checkoutDraft||{};return JSON.stringify([state.mode,state.cart,state.mode==='dinein'&&assignedTable()?
      {...draft,table:tableCode()}:draft]);};
    function cartTotal(lines) { return lines.reduce((sum, l) => sum + l.price * l.qty, 0); }
    function amountList(label, value) {
      return '<div class="ord-pair"><span>' + label + '</span><strong>' + value + '</strong></div>';
    }
    function orderTitle(order) {
      if(delivery(order)&&Object.hasOwn(deliveryStatus,order.status))return deliveryStatus[order.status];
      return statusText[order.status] || '處理中';
    }
    function orderMeta(order) {
      return '<div class="ord-meta"><span>' + modeText(order.mode) + '</span><span>' + dateText(order.time) + '</span></div>';
    }
    function imageTag(line) {
      if (!line.img) return '';
      const direct=window.isDirectMenuImage(line.img);
      const src = direct ? line.img : (/[./]/.test(line.img) && line.img.includes('/') ? line.img : 'art/' + line.img);
      return '<img class="ord-thumb" alt="" src="' + safe(window.menuArt(direct||src.endsWith('.svg') ? src : src + '.svg')) + '">';
    }
    const servingOption=line=>window.CoffeeDrinkToppings?.servingOption?.(line.option,line.serving)??line.option;
    function drinkServingNote(line){
      const label=window.CoffeeDrinkToppings?.servingLabel?.(line.serving);
      return label?'<small>'+safe(label)+'</small>':'';
    }
    function toppingNote(line){return line.toppings?.length?'<small>加料：'+safe(line.toppings.join('、'))+'</small>':'';}
    function hasCustomToppingPrices(line){
      if(!line.toppings?.length)return false;
      const standard=line.toppings.reduce((sum,name)=>sum+window.CoffeeDrinkToppings.price(undefined,name),0);
      return line.toppingUnit!==standard;
    }
    function lineNote(line, showOption=true) { return drinkServingNote(line)+toppingNote(line)+(line.spice?'<small>辣度：'+safe(line.spice)+'</small>':'')+(line.note?'<small>備註：'+safe(line.note)+'</small>':'')+(showOption && line.option ? '<small>' + safe(servingOption(line)) + '</small>' : '')+(line.componentSummary?'<small>'+safe(line.componentSummary)+'</small>':''); }
    function amountFooter(lines) {
      return '<div class="ord-total"><span>應付金額</span><strong>' + money(cartTotal(lines)) + '</strong></div>';
    }
    function switchCartMode(mode){if(window.switchCoffeeCartMode?.(mode))showCart();}
    function cartRows(lines) {
      return lines.map(l => {
        const {minimum,maximum}=quantityRange(l.id);
        const name=safe(l.name);
        return '<div class="ord-cart-row" data-cart-index="'+l.index+'">'+imageTag(l)+
          '<div class="ord-line-info"><h3>'+name+'</h3><div class="ord-line-meta">'+
          '<small>'+l.qty+' 份'+(l.option?' · '+safe(servingOption(l)):'')+'</small><strong>'+money(l.price*l.qty)+'</strong></div>'+lineNote(l,false)+'</div>'+
          '<div class="ord-cart-actions">'+
          '<button type="button" class="ord-remove" aria-label="移除'+name+'" data-cart-action="remove" onclick="orders.removeCartItem('+l.index+')">'+icon('trash',16)+'</button>'+
          '<div class="ord-stepper" role="group" aria-label="'+name+'份數">'+
          '<button type="button" aria-label="減少'+name+'的份數" data-cart-action="decrease" onclick="orders.changeQty('+l.index+',-1)"'+(l.qty<=minimum?' disabled':'')+'>'+icon('minus',15)+'</button>'+
          '<span aria-live="polite">'+l.qty+'</span>'+
          '<button type="button" aria-label="增加'+name+'的份數" data-cart-action="increase" onclick="orders.changeQty('+l.index+',1)"'+(l.qty>=maximum?' disabled':'')+'>'+icon('plus',15)+'</button></div>'+
          '</div></div>';
      }).join('');
    }
    function closeCartPreview() {
      document.getElementById('ord-cart-preview')?.remove();
      document.getElementById('ord-cart-preview-backdrop')?.remove();
      document.body.classList.remove('ord-cart-preview-open');
      window.removeEventListener('resize',positionCartPreview);
      window.removeEventListener('scroll',positionCartPreview,true);
    }
    function positionCartPreview() {
      const panel=document.getElementById('ord-cart-preview');
      if(!panel)return;
      const bars=[...document.querySelectorAll('#mobile-nav .coffee-menu-cart-bar,#mobile-nav .coffee-checkout-bar')];
      const bar=bars.find(node=>node.getClientRects().length&&getComputedStyle(node).display!=='none');
      if(!bar){closeCartPreview();return;}
      panel.style.setProperty('--ord-cart-preview-bottom',Math.max(0,window.innerHeight-bar.getBoundingClientRect().top+4)+'px');
    }
    function showCartPreview() {
      const lines=cartLines();
      if(!lines.length)return showCart();
      closeCartPreview();
      const backdrop=document.createElement('button');
      backdrop.id='ord-cart-preview-backdrop';
      backdrop.type='button';
      backdrop.setAttribute('aria-label','關閉已加入餐點');
      backdrop.onclick=closeCartPreview;
      const panel=document.createElement('section');
      panel.id='ord-cart-preview';
      panel.className='ord-cart-preview';
      panel.setAttribute('role','dialog');
      panel.setAttribute('aria-label','已加入餐點');
      panel.innerHTML='<header><h2>已加入餐點</h2><button type="button" aria-label="關閉已加入餐點" onclick="orders.closeCartPreview()">×</button></header><div class="ord-cart-rows">'+cartRows(lines)+'</div>';
      document.body.append(backdrop,panel);
      document.body.classList.add('ord-cart-preview-open');
      positionCartPreview();
      window.addEventListener('resize',positionCartPreview);
      window.addEventListener('scroll',positionCartPreview,true);
    }
    function showCart(restore) {
      closeCartPreview();
      inCheckout = false;
      if(state.mode==='delivery'&&['name','phone','address'].every(key=>!String(state.checkoutDraft[key]||'').trim())){
        const previous=state.lastDeliveryRecipient;
        if(previous&&typeof previous.name==='string'&&typeof previous.phone==='string'&&typeof previous.address==='string'){
          Object.assign(state.checkoutDraft,{name:previous.name,phone:previous.phone,address:previous.address});
          save();
        }
      }
      const lines = cartLines();
      if (!lines.length) {
        openSheet(head('YOUR BAG', '購物袋') + empty('bag', '購物袋裡還沒有餐點', '想吃什麼？從菜單挑一份餐點開始。', button('去看菜單', 'orders.close()')),false,{inlineCheckout:stageSite});
        if(restore?.focused)document.querySelector('#sheet .ord-empty button')?.focus({preventScroll:true});
        return;
      }
      const draft = state.checkoutDraft;
      const rows = cartRows(lines);
      let form = '<label class="ord-field">整筆訂單備註 <small>選填</small><textarea maxlength="120" rows="1" name="note" placeholder="例：餐具一份" oninput="orders.setDraft(this.name,this.value)">' + safe(draft.note) + '</textarea></label>';
      if (state.mode === 'delivery') {
        const complete=['name','phone','address'].every(key=>String(draft[key]||'').trim());
        const editing=recipientEditing||!complete;
        form += '<div class="ord-field-heading"><b>收件人資料</b>'+
          (editing?'<button class="ord-link" type="button" onclick="CoffeeAccounts.showRecipient()">＋ 新增收件人</button>':
           '<button class="ord-link" type="button" onclick="orders.editRecipient()">更改</button>')+'</div>'+
          (editing?'<label class="ord-field" data-recipient-choice hidden>選擇收件人<select aria-label="選擇收件人"></select></label>':
           '<div class="ord-recipient-summary"><strong>'+safe(draft.name)+'</strong><span>'+safe(draft.phone)+'</span><p>'+safe(draft.address)+'</p></div>')+
          '<div class="ord-recipient-fields"'+(editing?'':' hidden')+'>';
        [['name', '聯絡人', '範例客人'], ['phone', '電話', '0900-000-000'], ['address', '外送地址', '示範市餐桌路 8 號']].forEach(([key, label, hint]) => {
          form += '<label class="ord-field">' + label + '<input ' + (key === 'phone' ? 'type="tel" inputmode="tel" pattern="[0-9]{7,12}|[0-9]{4}-[0-9]{3}-[0-9]{3}"' : 'type="text"') + (editing?' required':'')+' autocomplete="off" maxlength="' + (key === 'address' ? '100' : '35') + '" name="' + key + '" value="' + safe(draft[key]) + '" placeholder="' + hint + '" oninput="orders.setDraft(this.name,this.value)"></label>';
        });
        form+='</div>'+(editing?'<button class="ord-link" type="button" onclick="orders.finishRecipient()">完成收件人資料</button>':'');
      }
      const table=state.mode==='dinein'&&validTable(tableCode())?tableCode():'';
      const pickupBranch=state.mode==='pickup'?state.checkoutDraft.pickup:null;
      const storeHeader=stageSite?'<section class="ord-fulfillment-header"><strong>'+safe(pickupBranch?.branchName||state.tpl?.name||'嘉恩咖啡')+'</strong><p>'+safe(pickupBranch?.branchAddress||document.querySelector('.store-contact address')?.textContent.trim()||'台南市永康區竹林街28巷12號')+'</p>'+(table?'<p>桌號 '+safe(formatDineInTable(table))+'</p>':'')+'</section>':'';
      openSheet((stageSite?'':head('YOUR BAG', '購物袋', table)) + '<div class="ord-body">'+storeHeader+'<div class="ord-strip">' + icon(delivery(state) ? 'truck' : 'store') + '<b>' + modeText(state.mode) + '</b><span>' + lines.reduce((sum,l) => sum + l.qty, 0) + ' 份餐點</span></div><div class="ord-cart-rows">' + rows + '</div><form id="ord-form" novalidate onsubmit="event.preventDefault();orders.toPayment()" class="ord-form">' + form + checkoutCarrierRow() + '<div id="ord-cart-coupon" hidden></div>' + amountFooter(lines) +
        '<p id="ord-cart-checkout-status" class="ord-payment-notice" role="alert" tabindex="-1" hidden></p>'+
        '<button type="submit" class="btn primary ord-btn ord-wide">選擇付款方式 ' + icon('arrow',16) + '</button></form></div>',false,{preserveScroll:!!restore,inlineCheckout:stageSite});
      if(stageSite&&state.mode==='delivery'&&window.CoffeeAccounts?.getCheckoutRecipients){
        const formElement=document.getElementById('ord-form');
        void window.CoffeeAccounts.getCheckoutRecipients().then(recipients=>{
          if(!formElement?.isConnected||!recipients.length)return;
          const choice=formElement.querySelector('[data-recipient-choice]'),select=choice?.querySelector('select');
          if(!choice||!select)return;
          select.innerHTML=recipients.map((recipient,index)=>'<option value="'+index+'">'+safe((recipient.label?recipient.label+' · ':'')+(recipient.name||'會員資料'))+'</option>').join('');
          choice.hidden=!recipientEditing&&['name','phone','address'].every(key=>String(state.checkoutDraft[key]||'').trim())||recipients.length<2;
          function applyRecipient(recipient,onlyEmpty){
            for(const key of ['name','phone','address']){
              const input=formElement.elements.namedItem(key),value=String(recipient[key]||'');
              if(!input||onlyEmpty&&input.value.trim())continue;
              input.value=value;state.checkoutDraft[key]=value;
            }
            save();
          }
          const selected=recipients.findIndex(item=>item.isDefault);
          select.value=String(Math.max(0,selected));
          if(['name','phone','address'].every(key=>!formElement.elements.namedItem(key)?.value.trim())){
            applyRecipient(recipients[Number(select.value)],true);
            if(['name','phone','address'].every(key=>String(state.checkoutDraft[key]||'').trim())){
              recipientEditing=false;showCart();return;
            }
          }
          select.onchange=()=>applyRecipient(recipients[Number(select.value)],false);
        }).catch(()=>{});
      }
      const cartCoupon=document.getElementById('ord-cart-coupon');
      if(stageSite&&cartCoupon&&['pickup','delivery','dinein'].includes(state.mode)){
        if(lines.some(hasCustomToppingPrices)){cartCoupon.hidden=false;cartCoupon.textContent='此訂單含本機自訂加料價格，暫無法使用優惠券。';}
        else void window.CoffeeCoupons?.mountCheckout(cartCoupon,merchantStore,cartTotal(lines),stageCartItems(lines).map(item=>item.id+' · '+item.option),amount=>{const total=cartCoupon.closest('form')?.querySelector('.ord-total strong');if(total)total.textContent=money(amount);});
      }
      if(restore?.focused){
        const row=document.querySelector('[data-cart-index="'+restore.index+'"]')||document.querySelector('.ord-cart-row:last-of-type');
        const control=row?.querySelector('[data-cart-action="'+restore.action+'"]:not(:disabled)')||row?.querySelector('[data-cart-action]:not(:disabled)');
        control?.focus({preventScroll:true});
      }
    }
    function quantityRange(id) {
      const product=menu.find(p=>p.id===id);
      const rule=product?.skewer ? product.skewerConfig?.quantity : null;
      return {product,minimum:rule?.min||1,maximum:Math.min(99,rule?.max||99),step:rule?.step||1};
    }
    function redrawCart(index,action) {
      const focused=document.activeElement?.dataset?.cartAction===action;
      const preview=!!document.getElementById('ord-cart-preview');
      redraw();
      if(preview&&state.cart.length)showCartPreview();
      else if(preview)closeCartPreview();
      else showCart({index,action,focused});
    }
    function removeCartItem(index) {
      if(!Number.isInteger(index)||!state.cart[index])return;
      state.cart.splice(index,1);
      redrawCart(Math.min(index,state.cart.length-1),'remove');
    }
    function changeQty(i, delta) {
      if(delta!==1&&delta!==-1)return;
      const entry=state.cart[i];
      if(!Number.isInteger(i)||!entry)return;
      const {product,minimum,maximum,step}=quantityRange(entry.id);
      const next=entry.qty+delta*step;
      if(next<minimum||delta>0&&next>maximum)return;
      if(delta>0&&product?.skewer){
        const optionName=line=>typeof line.option==='object'?line.option?.name:line.option;
        const name=optionName(entry);
        const total=state.cart.filter(line=>line.id===entry.id&&optionName(line)===name)
          .reduce((sum,line)=>sum+line.qty,step);
        if(!window.RestoSkewers.canAdd(product,{name},total,menu)){toast('數量超出設定範圍，或此口味暫未供應');return;}
      }
      entry.qty=next;
      redrawCart(i,delta<0?'decrease':'increase');
    }
    function setDraft(key, value) {
      if (!['note','name','phone','address'].includes(key)) return;
      state.checkoutDraft[key] = value;
      save();
    }
    function editRecipient(){recipientEditing=true;showCart();}
    function finishRecipient(){
      if(!['name','phone','address'].every(key=>String(state.checkoutDraft[key]||'').trim())){
        return checkoutIssue('請先填妥收件人、電話與地址。');
      }
      recipientEditing=false;showCart();
    }
    function fillExample() {
      Object.assign(state.checkoutDraft, { name: '範例客人', phone: '0900-000-000', address: '示範市餐桌路 8 號' });
      save(); showCart();
    }
    function checkoutIssue(message,field){
      if(!document.getElementById('ord-cart-checkout-status'))showCart();
      const status=document.getElementById('ord-cart-checkout-status');
      if(!status){toast(message);return;}
      status.hidden=false;
      status.textContent=message;
      (field?.isConnected?field:status).focus();
    }
    function toPayment() {
      const lines=cartLines();
      if(!lines.length)return showCart();
      if(state.mode==='dinein'&&!validTable(tableCode())){
        if(chooseCheckoutFulfillment)chooseCheckoutFulfillment();
        else checkoutIssue('請先選擇內用桌號。');
        return;
      }
      const unavailable=availabilityIssue(lines);
      if(unavailable)return checkoutIssue(unavailable);
      if(!validPrices(lines))return checkoutIssue('購物袋有價格、供應或數量已變更的餐點，請確認後再試。');
      const d = state.checkoutDraft;
      if(state.mode==='delivery'){
        const form=document.getElementById('ord-form');
        const missing=['name','phone','address'].find(key=>!d[key]?.trim());
        if(missing)return checkoutIssue('請先填妥收件人、電話與地址。',form?.elements[missing]);
        if(!/^(?:[0-9]{7,12}|[0-9]{4}-[0-9]{3}-[0-9]{3})$/.test(d.phone.trim()))
          return checkoutIssue('請確認收件人的電話格式。',form?.elements.phone);
        window.rememberCoffeeDeliveryRecipient?.(d);
      }
      inCheckout = true; showPayment();
      const title=document.querySelector('#sheet h2');
      if(title){title.tabIndex=-1;title.focus({preventScroll:true});}
    }
    function checkoutWithCoupon(coupon) {
      if(!stageSite||coupon.store!==merchantStore||state.mode!=='dinein'||!validTable(tableCode())){
        toast('優惠券已選取。請先選擇本店內用及桌號，再到結帳使用。');
        return;
      }
      const lines=cartLines();
      if(!lines.length&&coupon.kind!=='dish'){showCart();return;}
      if(coupon.kind==='amount'&&cartTotal(lines)<=coupon.discount){
        showCart();toast('訂單金額須高於優惠券折抵金額。');return;
      }
      if(coupon.kind==='dish_discount'&&!lines.some(line=>line.id===coupon.dish?.id&&line.option===coupon.dish.option)){
        showCart();toast('請先將優惠券指定的餐點加入購物袋。');return;
      }
      if(!validPrices(lines)){toast('請先確認餐點供應與價格。');return;}
      inCheckout=true;showPayment(true);
    }
    // Hosted sandbox checkout only on the independent test Worker. No buyer data is sent.
    ;
    const stageSite=window.COFFEE_STAGE === true&&!localCheckoutPreview;
    const providerSlots=Object.freeze({apple_pay:'Apple Pay',wechat_pay:'微信支付',line_pay:'LINE Pay',taiwan_pay:'台灣 Pay',jkopay:'街口支付',cathay_virtual_account:'國泰世華虛擬帳號'});
    const stageStatuses={
      awaiting_payment:'尚未收到測試結果',
      stage_result_received:'已收到測試結果通知，未確認付款成功',
      stage_simulation_received:'已收到模擬回傳，不代表付款成功',
      stage_review_required:'測試回傳待核對，不會出單或扣款',
      public_fixture_callback_received:'公開測試帳號收到回傳，不作為付款或來源驗證'
    };
    let stageId=null, stageReceiptGeneration=0;
    const matchesStageId=id=>typeof id==='string'&&/^[a-f0-9]{40}$/.test(id);
    function stageProgress(message){
      const node=document.getElementById('ord-stage-status');
      if(node)node.textContent=message;
    }
    const stageCashUrl='/api/payments/cash';
    let cashOutbox=null;
    try{if(stageSite&&window.CoffeeOfflineCashQueue)cashOutbox=window.CoffeeOfflineCashQueue.create({storage:localStorage,locks:navigator.locks});}catch{}
    let cashOutboxTimer=null,cashOutboxRunning=false;
    function outboxActions(){
     return {initialize:()=>cashApi(),submit:payload=>cashApi('','POST',payload),verify:(result,payload)=>validCashOrder(result?.order)&&result.order.amount===payload.expectedAmount&&sameFulfillment(result.order,payload)};
    }
    function outboxMarkup(merchant=false){
     if(!cashOutbox)return '<p role="status">本機保存功能目前不可用，尚未確認待同步筆數。</p>';
     let records;try{records=cashOutbox.list();}catch{return '<p role="status">無法讀取本機待同步訂單，請勿清除儲存空間。</p>';}
     const scoped=records.filter(row=>merchant||!(linkedTable||state.mode==='dinein')||row.payload.fulfillment?.mode==='dinein'&&row.payload.fulfillment.table===tableCode());
     const rows=scoped.filter(row=>row.state!=='synced'),confirmed=scoped.filter(row=>row.state==='synced');
     const receipts=confirmed.length?'<details><summary>本機已核對雲端憑據（'+confirmed.length+' 筆，僅備查，不重複計入報表）</summary>'+confirmed.map(row=>'<p>'+safe(row.order.orderId)+' · '+money(row.order.amount)+' · '+dateText(row.syncedAt)+'</p>').join('')+'</details>':'';
     if(!rows.length)return '<p class="ord-muted">本機現金待同步：0 筆</p>'+receipts;
     return '<section aria-label="本機待同步訂單"><h3>本機待同步／待確認（'+rows.length+' 筆）</h3><p class="ord-muted">僅此裝置可見；未驗證雲端收款。恢復後將安全續傳。</p>'+
      rows.map(row=>'<details><summary>'+safe(row.id.slice(0,8))+' · '+money(row.payload.expectedAmount)+' · '+(row.state==='review'?'待人工核對':'本機已儲存')+'</summary><p>'+dateText(row.createdAt)+'</p><p>'+row.payload.items.map(i=>safe(menu.find(p=>p.id===i.id)?.name||i.id)+' × '+safe(i.quantity)).join('、')+'</p></details>').join('')+'</section>'+receipts;
    }
    function refreshOutboxView(){
     for(const el of document.querySelectorAll('[data-cash-outbox]'))el.innerHTML=outboxMarkup(el.hasAttribute('data-merchant'));
    }
    function scheduleCashOutbox(delay=30000){
     clearTimeout(cashOutboxTimer);
     try{if(!cashOutbox||!cashOutbox.list().some(row=>row.state==='pending'&&row.auto))return;}catch{return;}
     cashOutboxTimer=setTimeout(()=>void drainCashOutbox(),delay);
    }
    async function drainCashOutbox(){
     if(!cashOutbox||cashOutboxRunning||cashRunning||navigator.onLine===false||document.hidden){scheduleCashOutbox(60000);return;}
     let next;try{next=cashOutbox.ready();}catch{return;}if(!next){scheduleCashOutbox();return;}
     cashOutboxRunning=true;
     try{
      const row=await cashOutbox.run(next.id,outboxActions());
      if(row?.state==='synced'){rememberOrderCarrier('cash',row.order.orderId,row.carrier);toast('本機現金訂單已同步並讀回');}
     }catch{toast('本機待同步訂單尚未核對，請保留此裝置資料。');}
     finally{cashOutboxRunning=false;refreshOutboxView();scheduleCashOutbox();}
    }
    if(cashOutbox){
     window.addEventListener('online',()=>scheduleCashOutbox(1000));
     window.addEventListener('focus',()=>scheduleCashOutbox(1000));
     document.addEventListener('visibilitychange',()=>{if(!document.hidden)scheduleCashOutbox(1000);});
     scheduleCashOutbox(1000);
    }
    let cashRunning=false,cashRetry=null,cashPanelGeneration=0,cashStatusTimer,cashPanelTimer,couponLoading=false;
    const merchantSession = () => window.CoffeeMerchantSession;
    const merchantSignedIn = () => merchantSession()?.authenticated(merchantStore)===true;
    function cashNotice(message){
      const node=document.getElementById('ord-stage-cash-message');
      if(node)node.textContent=message;
    }
    async function cashApi(path='',method='GET',data){
      const response=await fetch(stageCashUrl+path,{method,cache:'no-store',credentials:'same-origin',signal:AbortSignal.timeout(8000),
        ...(data?{headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{})});
      let body;try{body=await response.json();}catch{const error=Error('cash_unavailable');error.retryable=response.status===429||response.status>=500;throw error;}
      if(!response.ok||body.stage!==true){const error=Error(body.error||'cash_unavailable');error.retryable=response.status===429||response.status>=500;throw error;}
      return body;
    }
    async function cashManagementApi(path='',method='GET',data){
      if(!merchantSignedIn())return cashApi(path,method,data);
      const response=await fetch('/api/payments/onboarding?view=kitchen',{method,cache:'no-store',credentials:'same-origin',
        signal:AbortSignal.timeout(8000),headers:{'X-Merchant-Store':merchantStore,
          ...(data?{'Content-Type':'application/json'}:{})},
        ...(data?{body:JSON.stringify({action:path.slice(1),...data})}:{})});
      if(!response.ok)throw Error(response.status===401?'cash_access_denied':'cash_unavailable');
      const body=await response.json();
      if(body.stage!==true)throw Error('cash_unavailable');
      return body;
    }
    function cashPanelStatus(message){
      for(const node of document.querySelectorAll('[data-cash-panel-status]'))node.textContent=message;
    }
    async function unlockStageCash(form){
      const field=form.elements.cashToken,passcode=field.value.trim();
      const submit=form.querySelector('button');
      field.value='';
      submit.disabled=true;
      const status=form.parentElement.querySelector('[role="status"]');
      try{
        await merchantSession().login(merchantStore,passcode);
        if(status)status.textContent='';
      }catch(error){
        if(status)status.textContent=error.message;
      }finally{submit.disabled=false;}
    }
    async function lockStageCash(){
      try{await merchantSession().logout(merchantStore);}
      catch(error){cashPanelStatus(error.message);}
    }
    if(stageSite&&merchantSession()&&typeof window.addEventListener==='function'){
      window.addEventListener('merchant-session-change',event=>{
        if(event.detail.store!==merchantStore)return;
        void loadStageCash();
        void loadStageOrderHistory(true);
      });
    }
    function validCashOrder(o){
      return o&&typeof o.orderId==='string'&&/^[\da-z\-]{8,80}$/i.test(o.orderId)&&typeof o.ticket==='string'&&o.ticket.length<=40&&
        Number.isSafeInteger(o.amount)&&Array.isArray(o.items)&&(o.amount>0||(o.amount===0&&o.coupon&&o.items.some(item=>item.complimentary)))&&
        ['counter_pending','kitchen_queued'].includes(o.status)&&
        (o.kitchenStep===undefined||Number.isInteger(o.kitchenStep)&&o.kitchenStep>=0&&o.kitchenStep<=4);
    }
    function stageCartItems(lines,withInstructions=false){
      const grouped=new Map();
      for(const {id,option,qty,toppings=[],serving,note,spice} of lines){
        const key=window.CoffeeDrinkToppings?.itemKey?.(id,option,toppings,serving)??JSON.stringify([id,option,toppings]);
        const item=grouped.get(key)??{id,option,quantity:0,...(toppings.length?{toppings}:{}),
          ...(serving&&Object.keys(serving).length?{serving}:{})};
        item.quantity+=qty;
        if(withInstructions&&(note.trim()||spice)) (item.instructions??=[]).push({quantity:qty,note:note.trim(),spice});
        grouped.set(key,item);
      }
      return [...grouped.values()];
    }
    function cashRowsText(items){
      return items.map(i=>safe(i.label||menu.find(p=>p.id===i.id)?.name||i.id)+' · '+safe(servingOption(i))+' × '+safe(i.quantity)+
        (i.complimentary?' · 優惠贈品 NT$0':'')+(i.note?'<br><small>餐點備註：'+safe(i.note)+'</small>':'')+(i.serving?'<br>'+drinkServingNote(i):'')+(i.toppings?.length?'<br>'+toppingNote(i):'')+(Array.isArray(i.bundleItems)?'<br><small>每份套餐 '+i.bundleItems.map(part=>safe(part.label)+' × '+safe(part.quantity)).join('、')+'</small>':'')
        +(i.instructions||[]).map(line=>'<br><small>'+safe(line.quantity)+' 份 · '+[line.spice,line.note].filter(Boolean).map(safe).join(' · ')+'</small>').join('')
      ).join('<br>');
    }
    function showCashReceipt(o){
      inCheckout=false;
      openSheet(head('CASH TEST TICKET','現金測試訂單憑據')+'<div class="ord-body">'+fulfillmentRow(o)+
        '<p class="ord-payment-notice">測試單，不是發票或收款證明。未實際扣款或列印。</p>'+
        amountList('取號',safe(o.ticket))+amountList('訂單編號',safe(o.orderId))+orderCarrierRow('cash',o.orderId)+(o.coupon?amountList('優惠券',safe(o.coupon.title)+(o.coupon.discount?' · −'+money(o.coupon.discount):'')):'')+amountList('金額',money(o.amount))+
        amountList('建立時間',safe(dateText(o.createdAt)))+amountList('製餐進度','<span data-cash-live-order="'+safe(o.orderId)+'">'+cashProgress(o)+'</span>')+(o.note?amountList('訂單備註',safe(o.note)):'')+'<p>'+cashRowsText(o.items)+'</p>'+
        (o.fulfillment?.mode==='dinein'?'':'<p class="ord-muted">從「訂單」可重新查看訂單憑據。</p>')+paymentReturn()+'</div>');
      watchCashProgress();
    }
    async function createStageCashTicket(){
      if(!stageSite||!canShowStageSimulation('cash')||!inCheckout||cashRunning||!document.getElementById('ord-stage-cash-message'))return;
      if(couponLoading){cashNotice('優惠券載入中，請稍候。');return;}
      const lines=cartLines();
      const couponNode=document.getElementById('ord-checkout-coupon');
      const selectedCoupon=()=>couponNode&&window.CoffeeCoupons?.selectedCheckout(couponNode);
      const coupon=selectedCoupon();
      if(!['pickup','dinein','delivery'].includes(state.mode)){cashNotice('請先選擇取餐方式。');return;}
      const unavailable=availabilityIssue(lines);
      if(unavailable){cashNotice(unavailable);return;}
      if((!lines.length&&coupon?.kind!=='dish')||!validPrices(lines)){cashNotice('購物袋沒有可出單的餐點或兌換券。');return;}
      const note=String(state.checkoutDraft?.note||'').trim();
      const fingerprint=()=>checkoutCartMarker()+'|'+JSON.stringify(selectedCoupon()??null);
      const items=stageCartItems(lines,true),cartFingerprint=fingerprint(),total=cartTotal(lines)-(coupon?.noteIndex===undefined?coupon?.discount||0:0),fulfillment=cashFulfillment();
      if(items.some(item=>item.quantity>99)){cashNotice('同規格最多 99 份。');return;}
      if(cashRetry?.cart!==cartFingerprint){
       const savedKey=state.checkoutDraft?.cashQueueId;
       const saved=cashOutbox?.read(savedKey);
       const reuse=saved?.fingerprint===cartFingerprint;
       cashRetry={cart:cartFingerprint,key:reuse?savedKey:crypto.randomUUID(),carrier:invoiceCarrier()};
      }
      cashRunning=true;
      const pressed=document.getElementById('ord-stage-cash-button');if(pressed)pressed.disabled=true;
      cashNotice('正在建立測試現金訂單…');
      try{
        const payload={items,expectedAmount:total,idempotencyKey:cashRetry.key,...fulfillment,...(note?{note}:{}),
          ...(coupon?{couponCode:coupon.code}:{}),...(coupon?.noteIndex!==undefined?{couponNoteItem:coupon.noteIndex}:{})};
        if(!cashOutbox)throw Error('local_storage_unavailable');
        state.checkoutDraft.cashQueueId=cashRetry.key;
        if(save()===false)throw Error('local_storage_unavailable');
        cashOutbox.enqueue({id:cashRetry.key,payload,fingerprint:cartFingerprint,carrier:cashRetry.carrier,auto:!coupon});
        const queued=await cashOutbox.run(cashRetry.key,outboxActions());
        if(!queued)throw Error('local_storage_unavailable');
        if(queued.state==='review')throw Error(queued.reason||'cash_review_required');
        if(inCheckout&&document.getElementById('ord-stage-cash-message')&&fingerprint()===cartFingerprint){
          const previousCart=state.cart.slice(),previousDraft={...state.checkoutDraft};
          if(queued.state==='synced')rememberOrderCarrier('cash',queued.order.orderId,cashRetry?.carrier);
          state.cart.length=0;state.checkoutDraft={};
          if(save()===false){state.cart.push(...previousCart);state.checkoutDraft=previousDraft;throw Error('local_storage_unavailable');}
          window.CoffeeCoupons?.clearCheckoutSelection();cashRetry=null;render();
          if(queued.state==='synced')showCashReceipt(queued.order);
          else {
           inCheckout=false;
           openSheet(head('LOCAL PENDING','本機已保存現金測試訂單')+'<div class="ord-body"><p role="status">雲端暫時不可用。本機已寫入待同步佇列，並非收款證明。</p>'+amountList('本機編號',safe(queued.id))+amountList('待收款金額',money(total))+'<p>恢復後使用原交易識別碼續傳，核對成功才顯示已同步。</p>'+paymentReturn()+'</div>');
          }
        }
        scheduleCashOutbox();
      }catch(error){
        cashNotice(error.message==='local_storage_unavailable'?'本機儲存無法確認，購物袋保留，請勿重複建立訂單。':error.message==='coupon_unavailable'?'優惠券無法用於此訂單。請確認券的期限與適用門店，或取消使用後再送單。':error.message==='cash_amount_not_verified'?'伺服器金額與畫面不同，未清空購物袋。請先到管理端檢查。':'未確認建立測試單，購物袋保留。可再次按同一按鈕查收建立結果。');
      }finally{
        cashRunning=false;
        const button=document.getElementById('ord-stage-cash-button');
        if(button)button.disabled=!['pickup','dinein'].includes(state.mode);
      }
    }
    const cashNextAction=['接單','開始製餐','完成備餐','取餐'];
    function cashStep(order) {
      return order.status==='counter_pending'?-1:(order.kitchenStep??0);
    }
    function kitchenProgress(step,label) {
      const color=['red','yellow','light-blue','green','check'][Math.max(0,step)];
      return '<span class="ord-kitchen-light" data-light="'+color+'">'+safe(label)+'</span>';
    }
    function cashProgress(order) {
      const step=cashStep(order);
      return kitchenProgress(step,step<0?'櫃台待收款':stageLabels[step]);
    }
    function kitchenModeBadge(mode){
      const labels={delivery:'外送',dinein:'內用',pickup:'自取'};
      const paths={
        delivery:'<path d="M2 6h12v10H2zM14 10h4l3 3v3h-7z"/><circle cx="6" cy="18" r="2"/><circle cx="17" cy="18" r="2"/>',
        dinein:'<path d="M4 3v8m3-8v8m3-8v8M7 11v10M17 3v18M17 3c-3 2-3 6 0 8"/>',
        pickup:'<path d="M4 9h16l-1 12H5L4 9zM9 9V6a3 3 0 0 1 6 0v3"/>'
      };
      return '<span class="ord-kitchen-mode" data-mode="'+mode+'"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+paths[mode]+'</svg>'+labels[mode]+'</span>';
    }
    function cashPanels(){
      return [...document.querySelectorAll('[data-stage-cash-panel]')]
        .filter(node=>!node.closest('[hidden],dialog:not([open])'));
    }
    async function loadStageCash(manual=false){
      clearTimeout(cashPanelTimer);
      const targets=cashPanels();
      if(!stageSite||!targets.length)return;
      const generation=++cashPanelGeneration;
      if(manual){
        for(const target of targets){const note=target.querySelector('[data-cash-refresh-status]');if(note)note.textContent='重讀中…';const button=target.querySelector('.ord-cash-refresh');if(button)button.disabled=true;}
      }
      try{
        const result=await cashManagementApi();
        if(generation!==cashPanelGeneration)return;
        if(!Array.isArray(result.orders)||result.orders.some(o=>!validCashOrder(o)))throw Error();
        for(const target of targets.filter(node=>node.isConnected))renderCashPanel(target,result.orders);
        if(manual)for(const target of targets.filter(node=>node.isConnected)){const note=target.querySelector('[data-cash-refresh-status]');if(note)note.textContent='已重讀訂單';}
      }catch(error){
        if(generation!==cashPanelGeneration)return;
        if(error.message==='cash_access_denied')merchantSession()?.invalidate(merchantStore);
        for(const target of targets.filter(node=>node.isConnected)){
          for(const list of target.querySelectorAll('[data-stage-cash-list]')){delete list.dataset.rendered;list.innerHTML='<li>無法讀取訂單，請重新讀取。</li>';}
          const count=target.querySelector('[data-stage-cash-count]');
          if(count)count.textContent='（讀取失敗）';
        }
        cashPanelStatus(error.message==='cash_access_denied'?'店家登入已失效，請重新登入。':'暫時無法讀取訂單。');
        if(manual)for(const target of targets.filter(node=>node.isConnected)){const note=target.querySelector('[data-cash-refresh-status]');if(note)note.textContent='重讀失敗，請再試一次';}
      }finally{
        if(manual)for(const target of targets.filter(node=>node.isConnected)){const button=target.querySelector('.ord-cash-refresh');if(button)button.disabled=false;}
        if(generation===cashPanelGeneration&&cashPanels().length)cashPanelTimer=setTimeout(refreshCashPanels,15000);
      }
    }
    function refreshCashPanels(){
      if(!cashPanels().length)return;
      if(document.hidden||cashRunning)cashPanelTimer=setTimeout(refreshCashPanels,15000);
      else void loadStageCash();
    }
    function renderCashPanel(target,orders){
      const counter=target.querySelector('[data-stage-cash-list=counter]');
      const queue=target.querySelector('[data-stage-cash-list=queue]');
      const count=target.querySelector('[data-stage-cash-count]');
      const filter=target.dataset.kitchenFilter;
      const rows=kind=>orders.filter(o=>o.status===kind&&(!filter||(filter==='handoff'?cashStep(o)>=3:filter==='closed'?cashStep(o)===4:cashStep(o)<(filter==='production'?3:4))))
        .sort((a,b)=>kind==='kitchen_queued'?(Date.parse(a.confirmedAt||a.createdAt)-Date.parse(b.confirmedAt||b.createdAt))||a.orderId.localeCompare(b.orderId):0).map(o=>{
        const step=cashStep(o),id=safe(o.orderId), ticket=safe(o.ticket);
        const action=step<0?button('確認收現','orders.confirmStageCash(&quot;'+id+'&quot;)','secondary','aria-label="確認收現 '+ticket+'"'):
          cashNextAction[step]?button(cashNextAction[step],'orders.advanceStageCash(&quot;'+id+'&quot;,'+step+')','secondary',
            'aria-label="'+cashNextAction[step]+' '+ticket+'"'):'';
        const mode=o.fulfillment?.mode==='delivery'?'delivery':o.fulfillment?.mode==='dinein'?'dinein':'pickup';
        return '<li class="ord-kitchen-row" data-fulfillment="'+mode+'"><div class="ord-kitchen-row-main"><div class="ord-kitchen-row-title"><b>'+ticket+' · '+money(o.amount)+'</b>'+kitchenModeBadge(mode)+'</div>'+ 
          '<div>訂單編號 '+id+' · '+safe(!o.method||o.method==='cash'?'現金':o.method==='line_pay'?'LINE Pay Sandbox':
            o.method==='apple_pay'?'Apple Pay Sandbox':sinopacTestMethods[o.method]||'電子支付 Sandbox')+'</div><div>建立時間 '+safe(dateText(o.createdAt))+'</div>'+ 
          (o.confirmedAt?'<div>收款確認 '+safe(dateText(o.confirmedAt))+'</div>':'')+
          (fulfillmentLabel(o)?'<div>'+fulfillmentLabel(o)+'</div>':'')+(o.note?'<div>訂單備註：'+safe(o.note)+'</div>':'')+'<p>'+cashRowsText(o.items)+'</p></div>'+
          '<div class="ord-kitchen-row-action">'+cashProgress(o)+action+'</div></li>';
      }).join('');
      function update(list,html){
        if(list.dataset.rendered===html)return;
        list.dataset.rendered=html;
        list.innerHTML=html;
      }
      if(counter)update(counter,rows('counter_pending')||'<li>目前沒有待收款訂單。</li>');
      if(queue){
        update(queue,rows('kitchen_queued')||'<li>'+ (filter==='handoff'?'目前沒有待取餐或已出餐的訂單。':filter==='closed'?'目前沒有已結案的訂單。':'目前沒有待處理的製餐訂單。')+'</li>');
        if(count)count.textContent='（'+orders.filter(o=>o.status==='kitchen_queued'&&cashStep(o)<4).length+' 筆待處理）';
      }
    }
    async function advanceStageCash(orderId,expectedStep){
      if(!stageSite||cashRunning||!(/^[a-f0-9]{32}$/.test(orderId)||/^(?:CX|SP)-[a-f0-9-]{36}$/.test(orderId)||/^FB[A-F0-9]{18}$/.test(orderId))||!document.querySelector('[data-stage-cash-list=queue]'))return;
      cashRunning=true;
      try{
        const {order}=await cashManagementApi('/progress','POST',{orderId,expectedStep});
        if(!validCashOrder(order)||order.orderId!==orderId||order.kitchenStep!==expectedStep+1)throw Error();
        cashPanelStatus('已更新製餐進度為「'+stageLabels[order.kitchenStep]+'」。');
      }catch{
        cashPanelStatus('未確認更新，已重新讀取最新進度。');
      }finally{
        await loadStageCash();
        cashRunning=false;
      }
    }
    async function confirmStageCash(orderId){
      if(!stageSite||cashRunning||typeof orderId!=='string'||!(/^[a-f0-9]{32}$/).test(orderId)||!document.querySelector('#ord-stage-cash-queues [data-stage-cash-list=counter]'))return;
      cashRunning=true;
      try{
        const result=await cashManagementApi('/confirm','POST',{orderId});
        if(!validCashOrder(result.order)||result.order.orderId!==orderId||result.order.status!=='kitchen_queued')throw Error();
        cashPanelStatus(result.replayed?'此單已送廚房，不會重複出單。':'收現已確認，同一筆訂單已送入廚房。');
        await loadStageCash();
      }catch{cashPanelStatus('櫃台未確認收現，請重新讀取訂單狀態。');}
      finally{cashRunning=false;}
    }
    function stageCashContent({queueOnly=false,counterOnly=false,filter=''}={}){
      const panelId=queueOnly?'ord-stage-cash-kitchen':'ord-stage-cash-admin';
      const closed=filter==='closed'||filter==='handoff';
      const refresh='<button type="button" class="btn secondary ord-btn ord-cash-refresh" onclick="orders.loadStageCash(true)" aria-label="重新讀取訂單" title="重新讀取訂單">'+
        '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11a8 8 0 1 0-2.4 6M20 4v6h-6"/></svg></button><span data-cash-refresh-status role="status" aria-live="polite"></span>';
      return '<section id="'+panelId+'" data-stage-cash-panel data-kitchen-filter="'+filter+'" class="ma-panel" aria-label="'+(closed?'出餐進度':queueOnly?'製餐進度':'櫃臺收款')+'">'+
        '<p data-cash-panel-status role="status"></p><div '+(filter?'':'id="ord-stage-cash-queues"')+'>'+
        (queueOnly?'':'<section aria-labelledby="ord-stage-counter-heading"><div class="ord-cash-heading"><h2 id="ord-stage-counter-heading" tabindex="-1">櫃台待收款</h2>'+refresh+'</div><ul class="ord-kitchen-list" data-stage-cash-list="counter" aria-live="polite"><li>正在讀取現金訂單…</li></ul></section>')+
        (counterOnly?'':'<section aria-labelledby="ord-stage-queue-heading"><div class="ord-cash-heading"><h2 id="ord-stage-queue-heading" tabindex="-1">'+
        (closed?'待取餐與已出餐':'製餐佇列')+'<span data-stage-cash-count></span></h2>'+(queueOnly?refresh:'')+'</div>'+
        '<ul class="ord-kitchen-list" data-stage-cash-list="queue" aria-live="polite"><li>正在讀取訂單…</li></ul></section>')+'</div></section>';
    }
    const walletUrl='/api/payments/simulation';
    const walletStates={simulation_pending:'待模擬確認',simulation_success:'模擬成功',simulation_cancel:'模擬取消',simulation_failure:'模擬失敗'};
    let walletBusy=false,currentWallet=null,pendingWallet=null,walletReportGen=0;
    function walletMessage(msg){
      const node=document.getElementById('ord-wallet-note');
      if(node)node.textContent=msg;
    }
    async function walletApi(path='',method='GET',value){
      const r=await fetch(walletUrl+path,{method,cache:'no-store',credentials:'same-origin',signal:AbortSignal.timeout(8000),
        ...(value?{headers:{'Content-Type':'application/json'},body:JSON.stringify(value)}:{})});
      if(!r.ok)throw Error('wallet_simulation_error');
      const result=await r.json();if(result?.stage!==true)throw Error('wallet_simulation_error');
      return result;
    }
    const safeWalletId=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{8,90}$/.test(id);
    const sinopacTestMethods=Object.freeze({sinopac_google:'Google Pay',sinopac_samsung:'Samsung Pay',
      sinopac_jko:'街口支付',sinopac_px:'全支付',sinopac_ipass:'一卡通 iPASS MONEY',sinopac_plus:'全盈+PAY',
      sinopac_easy:'悠遊付',sinopac_card:'信用卡一次付清',sinopac_cup:'銀聯卡'});
    const walletMethods=Object.freeze({apple_pay:providerSlots.apple_pay,wechat_pay:providerSlots.wechat_pay,
      line_pay:providerSlots.line_pay,taiwan_pay:providerSlots.taiwan_pay,jkopay:providerSlots.jkopay,
      twqr:'TWQR',...sinopacTestMethods});
    function validWallet(o){
      return o&&Object.hasOwn(walletMethods,o.method)&&safeWalletId(o.orderId)&&safeWalletId(o.attemptId)&&
        Number.isSafeInteger(o.amount)&&o.amount>0&&Object.hasOwn(walletStates,o.status);
    }
    function renderWallet(o){
      const name=walletMethods[o.method], terminal=o.status!=='simulation_pending';
      const receiptItems=terminal&&Array.isArray(o.items)
        ?'<ul>'+o.items.map(item=>'<li>'+safe(item.label||menu.find(dish=>dish.id===item.id)?.name||item.id)+
          ' · '+safe(servingOption(item))+' × '+safe(item.quantity)+drinkServingNote(item)+toppingNote(item)+'</li>').join('')+'</ul>':'';
      const screen=['wechat_pay','twqr'].includes(o.method)?
        '<div role="img" aria-label="掃碼示意，不可掃描" style="display:grid;place-items:center;border:2px dashed #4e8962;border-radius:14px;min-height:7rem;padding:10px;color:#245f36"><span><strong>▦</strong>  掃碼區示意（不可掃描或付款）</span></div>':
        '<div class="ord-payment-notice">'+safe(name)+' 付款確認示意。未連線至支付服務。</div>';
      openSheet(head('PAYMENT SIMULATION',name+' · 站內模擬')+'<div class="ord-body">'+
        '<p class="ord-payment-notice"><strong>純模擬</strong>：不會扣款或送出餐廳訂單，結果可在嘉恩咖啡查詢。</p>'+
        fulfillmentRow(o)+amountList('訂單編號',safe(o.orderId))+orderCarrierRow('wallet',o.orderId)+amountList('付款嘗試編號',safe(o.attemptId))+
        amountList('訂單金額',money(o.amount))+amountList('模擬結果',walletStates[o.status])+
        (!terminal?screen+'<div class="ord-actions">'+
          button('模擬成功','orders.finishWalletSimulation(\'success\')')+
          button('模擬取消','orders.finishWalletSimulation(\'cancel\')','secondary')+
          button('模擬失敗','orders.finishWalletSimulation(\'failure\')','secondary')+'</div>':
          receiptItems+'<p class="ord-muted">結果已回寫到同一筆訂單，可從「訂單」或「管理端 → 訂單」重新打開憑據。</p>')+
        '<p id="ord-wallet-note" data-attempt-id="'+safe(o.attemptId)+'" role="status"></p>'+
        (terminal?paymentReturn():button('返回付款方式','orders.toPayment()','secondary'))+'</div>');
    }
    async function startWalletSimulation(){
      const info=pendingWallet;
      if(!stageSite||!inCheckout||!info||!canShowStageSimulation(info.method)||walletBusy||!document.getElementById('ord-wallet-note')||checkoutCartMarker()!==info.cartMarker)return;
      walletBusy=true;walletMessage('正在建立獨立測試單…');
      try{
        const partition='?method='+encodeURIComponent(info.method);
        await walletApi(partition);
        const {order}=await walletApi(partition,'POST',{method:info.method,items:info.items,expectedAmount:info.amount,idempotencyKey:info.key,...info.fulfillment});
        if(!validWallet(order)||order.method!==info.method||order.amount!==info.amount||!sameFulfillment(order,info.fulfillment))throw Error();
        if(!inCheckout||!document.getElementById('ord-wallet-note')||checkoutCartMarker()!==info.cartMarker)return;
        rememberOrderCarrier('wallet',order.orderId,info.carrier);
        currentWallet=order;renderWallet(order);
      }catch{walletMessage('未確認建立模擬單，購物袋保留，請稍後重試。');}
      finally{walletBusy=false;}
    }
    async function finishWalletSimulation(outcome){
      const previous=currentWallet, info=pendingWallet;
      const notice=document.getElementById('ord-wallet-note');
      if(!stageSite||!inCheckout||walletBusy||!info||previous?.status!=='simulation_pending'||
        !['success','cancel','failure'].includes(outcome)||notice?.dataset.attemptId!==previous.attemptId)return;
      walletBusy=true;walletMessage('正在回寫模擬結果…');
      try{
        const {order}=await walletApi('/complete?method='+encodeURIComponent(previous.method),'POST',{attemptId:previous.attemptId,outcome});
        if(!validWallet(order)||order.orderId!==previous.orderId||order.attemptId!==previous.attemptId||
          order.status!=='simulation_'+outcome||order.amount!==previous.amount||!sameFulfillment(order,info.fulfillment))throw Error();
        currentWallet=order;
        if(pendingWallet===info)pendingWallet=null;
        if(checkoutCartMarker()===info.cartMarker){
          state.cart.length=0;
          state.checkoutDraft={};
          redraw();
        }
        if(notice.isConnected){inCheckout=false;renderWallet(order);}
      }catch{if(notice.isConnected)walletMessage('模擬結果未確認，購物袋已保留，請稍後重試。');}
      finally{walletBusy=false;}
    }
    async function loadWalletSimReport(){
      const target=document.getElementById('ord-wallet-log');
      if(!stageSite||!target)return;
      const n=++walletReportGen;
      target.textContent='正在讀取站內付款模擬紀錄…';
      try{
        const r=await walletApi('?include=all');
        if(!Array.isArray(r.orders)||r.orders.some(o=>!validWallet(o)))throw Error();
        if(!target.isConnected||n!==walletReportGen)return;
        target.innerHTML=r.orders.length?'<ul>'+r.orders.map(o=>{
          const actual=new Date(o.completedAt||o.createdAt), at=Number.isFinite(actual.getTime())?auditTime.format(actual):'未提供';
          return '<li style="padding:.55rem 0;border-bottom:1px solid #b3bac366"><b>'+safe(walletMethods[o.method])+' · '+walletStates[o.status]+' · '+money(o.amount)+'</b>'+
            '<div>'+safe(at)+' · 測試站／站內模擬</div><div>訂單 '+safe(o.orderId)+' · 嘗試 '+safe(o.attemptId)+'</div>'+
            '<div>發起裝置：'+safe(auditLabel(deviceNames,o.device,'未提供'))+'／'+safe(auditLabel(browserNames,o.browser,'未提供'))+'；付款確認裝置：不適用（純模擬）</div></li>';
        }).join('')+'</ul>':'沒有這個瀏覽器工作階段的模擬紀錄。';
      }catch{if(target.isConnected&&n===walletReportGen)target.textContent='讀取模擬紀錄失敗，請重新讀取。';}
    }
    function walletReportContent(open=false){
      return '<details class="ord-module"'+(open?' open':'')+'><summary>站內付款模擬紀錄</summary>'+
        '<p class="ord-muted">顯示此瀏覽器最近 30 天的模擬紀錄。模擬成功、取消、失敗不會計入實收、報表或發票。</p>'+
        button('重新讀取付款模擬','orders.loadWalletSimReport()','secondary')+
        '<div id="ord-wallet-log" aria-live="polite">待載入站內付款模擬紀錄。</div></details>';
    }
    let previewPending=false, previewGeneration=0;
    function showPaymentPreview(method){
      if(!stageSite||!inCheckout||previewPending||!Object.hasOwn(walletMethods,method)||!canShowStageSimulation(method))return;
      const source=document.getElementById('ord-stage-preview-status'),lines=cartLines();
      if(!source)return;
      const unavailable=availabilityIssue(lines);
      if(unavailable){source.textContent=unavailable;return;}
      if(!lines.length||!validPrices(lines)){source.textContent='購物袋內有不可結帳或沒有價格的餐點。';return;}
      const items=stageCartItems(lines), amount=cartTotal(lines), round=++previewGeneration;
      const cartMarker=checkoutCartMarker();
      previewPending=true;
      const controls=[...document.querySelectorAll('[data-stage-preview]')];controls.forEach(b=>{b.disabled=true;});
      source.textContent='正在向測試後端核對餐點和金額…';
      void (async()=>{
       try{
        const response=await fetch('/api/payments/preview',{method:'POST',credentials:'same-origin',cache:'no-store',
          headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(8000),body:JSON.stringify({method,items})});
        const result=await response.json();
        if(round!==previewGeneration||!source.isConnected||!inCheckout||checkoutCartMarker()!==cartMarker)return;
        if(!response.ok){
          source.textContent='測試後端無法核對這組餐點或規格。購物袋已保留，沒有送出付款。';return;
        }
        if(result.stage!==true||result.method!==method||result.providerSubmitted!==false||
           result.next!=='merchant_setup_required'||!Number.isSafeInteger(result.amount)||result.amount!==amount) {
          source.textContent='測試後端的價格或狀態和畫面不一致。購物袋已保留，沒有送出付款。';return;
        }
        const name=walletMethods[method];
        const stopText=['wechat_pay','twqr'].includes(method)?'下一步顯示不可付款的掃碼示意。':'下一步顯示 '+safe(name)+' 付款確認示意，不會開啟支付服務。';
        pendingWallet={method,items,amount,cartMarker,key:crypto.randomUUID(),fulfillment:cashFulfillment(),carrier:invoiceCarrier()};
        const previewRows='<ul>'+lines.map(l=>'<li>'+safe(l.name)+' · '+safe([servingOption(l),window.CoffeeDrinkToppings?.servingLabel?.(l.serving)].filter(Boolean).join(' · '))+' × '+safe(l.qty)+'</li>').join('')+'</ul>';
        openSheet(head('STAGE PAYMENT PREVIEW',name+' · 站內結帳試跑')+'<div class="ord-body">'+amountList('測試總額（後端已核對）',money(amount))+previewRows+
         '<p class="ord-payment-notice" role="status">'+stopText+'</p><p class="ord-muted">這不是支付商實測：只核對品項、規格和金額，完成模擬後會清空本次購物袋。不送交易、不扣款、不跳頁。</p>'+
         button('進入站內模擬','orders.startWalletSimulation()')+
         button('返回付款方式','orders.toPayment()','secondary')+'<p id="ord-wallet-note" role="status"></p></div>');
       }catch{if(round===previewGeneration&&source.isConnected)source.textContent='測試結帳暫時無法核對，請稍後再試。未送出，購物袋保留。';}
       finally{previewPending=false;controls.forEach(b=>{if(b.isConnected)b.disabled=false;});}
      })();
    }
    const linePayUrl = '/api/payments/line-pay-stage';
    const linePayStorageKey = 'chaoxi-line-pay-sandbox-order';
    const linePayId = id => typeof id === 'string' && /^CX-[a-f0-9-]{36}$/.test(id);
    const linePayTransaction = id => typeof id === 'string' && /^\d{19}$/.test(id);
    const linePayStates = { pending: '等待 LINE Pay 授權或確認', verified: 'Sandbox 付款已確認', canceled: '已取消或逾時', failed: '付款失敗', refund_pending: '退款處理中', refund_review: '退款待人工核對', refunded: '已退款' };
    let linePayBusy = false, linePayRetry = null, lastLinePay = null;
    let linePayWatch = null;
    const linePayPollInterval = 3000, linePayPollWindow = 10 * 60 * 1000;
    const linePayWaiting = '等待 LINE Pay 授權。完成後此頁會自動更新。';
    const sandboxThanks = '謝謝您的點餐，LINE Pay Sandbox 測試付款已確認。';
    function readSandboxReceipt() {
      if(lastLinePay?.status!=='verified'||!document.getElementById('ord-line-pay-verified'))return;
      if(typeof window.SpeechSynthesisUtterance!=='function'||!window.speechSynthesis)return;
      try{
        const message=new window.SpeechSynthesisUtterance(sandboxThanks);
        message.lang='zh-TW';
        window.speechSynthesis.speak(message);
      }catch{}
    }
    if (stageSite) {
      try { lastLinePay = JSON.parse(sessionStorage.getItem(linePayStorageKey)); } catch {}
    }
    function rememberLinePay(value) {
      lastLinePay = value;
      try { sessionStorage.setItem(linePayStorageKey, JSON.stringify(value)); } catch {}
    }
    function linePayNotice(message) {
      const note = document.getElementById('ord-stage-line-pay-status');
      if (note) note.textContent = message;
    }
    async function linePayApi(data) {
      const response = await fetch(linePayUrl, {
        cache: 'no-store', credentials: 'same-origin', signal: AbortSignal.timeout(data ? (data.action==='status'?130000:45000) : 5000),
        ...(data ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) } : {})
      });
      const result = await response.json();
      if (!response.ok) throw Object.assign(new Error(result.error), { returnCode: result.returnCode });
      return result;
    }
    async function loadStageLinePay() {
      const control = document.getElementById('ord-stage-line-pay-button');
      if (!control || control.dataset.linePayMode) return;
      let available = false;
      try {
        available = (await linePayApi()).available === true;
      } catch {}
      if (!control.isConnected || control.dataset.linePayMode) return;
      control.dataset.linePayMode = available ? 'sandbox' : 'simulation';
      control.setAttribute('aria-label', available ? 'LINE Pay 官方 Sandbox' : 'LINE Pay 站內模擬');
      if (!available) control.dataset.stagePreview = 'line_pay';
      control.disabled = false;
      linePayNotice(available ? '' : '點選 LINE Pay 開啟站內付款模擬，不會扣款。');
    }
    function linePayFailure(error, fallback) {
      const message = {
        amount_mismatch: '購物袋金額與伺服器試跑價格不同，購物袋已保留。',
        unsupported_menu_item: '購物袋有餐點或規格未納入固定測試站的付款菜單。',
        invalid_cart: '請確認餐點數量與規格後再測試。',
        invalid_dinein_table: '請返回購物袋，確認桌號。',
        order_not_found: '此工作階段找不到測試單。請回到原本發起付款的瀏覽器查詢。',
        transaction_mismatch: '回跳交易編號與測試單不同。請從原始購物袋查詢。',
        line_pay_stage_unavailable: 'LINE Pay Sandbox 測試尚未開放，或暫時無法連線。',
        sandbox_request_retry: 'LINE Pay 已收到上一筆請求，但付款連結未送出。請再按一次建立新測試單。'
      }[error.message] || fallback;
      return message + (/^\d{4}$/.test(error.returnCode || '') ? '（LINE Pay ' + error.returnCode + '）' : '');
    }
    function showLinePayReceipt(order) {
      const url = order.paymentUrl && URL.canParse(order.paymentUrl) ? new URL(order.paymentUrl) : null;
      const pending = order.status === 'pending';
      const ipadCheckout = isIpadCheckout();
      const app = pending && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) &&
        typeof order.paymentAppUrl === 'string' && /^line:\/\/pay\/payment\/[A-Za-z0-9_-]+={0,2}$/.test(order.paymentAppUrl);
      const link = pending && url?.origin === 'https://sandbox-web-pay.line.me' && !url.username && !url.password
        ? '<a class="btn '+(app?'secondary':'primary')+' ord-btn" href="'+safe(url.href)+
          '" target="'+(ipadCheckout?'_self':'_blank')+'" rel="noopener noreferrer" onclick="orders.launchLinePayWeb(event)">前往 LINE Pay Sandbox</a>' : '';
      const appLink = app ? '<a class="btn primary ord-btn" href="'+safe(order.paymentAppUrl)+
        '" onclick="orders.watchLinePay()">在 LINE App 授權</a>' : '';
      openSheet(head('LINE PAY SANDBOX','LINE Pay 測試付款')+'<div class="ord-body">'+
        fulfillmentRow(order)+amountList('測試訂單',safe(order.id))+orderCarrierRow('line_pay',order.id)+amountList('交易編號',safe(order.transactionId))+
        amountList('訂單建立時間',safe(dateText(order.createdAt)))+
        (order.verifiedAt?amountList('付款確認時間',safe(dateText(order.verifiedAt))):'')+amountList('訂單金額',money(order.amount))+amountList('付款結果',linePayStates[order.status])+
        (Array.isArray(order.items)?'<p>'+cashRowsText(order.items)+'</p>':'')+
        (order.status==='verified'?'<p id="ord-line-pay-verified" role="status">'+sandboxThanks+'</p>'+
          button('朗讀付款結果','orders.readSandboxReceipt()','secondary'):'')+
        '<p class="ord-muted">此紀錄僅供測試。付款確認後會進入製餐佇列，不列入正式營收。</p>'+
        '<div class="ord-actions">'+appLink+link+button('查詢付款結果','orders.showLinePayResult()','secondary')+
        paymentReturn(pending)+'</div><p id="ord-stage-line-pay-status" role="status"'+
        (pending?' data-line-pay-order="'+safe(order.id)+'"':'')+'></p></div>');
    }
    function isIpadCheckout() {
      return /iPad/i.test(navigator.userAgent) || navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
    }
    function launchLinePayWeb(event) {
      if(isIpadCheckout())return;
      watchLinePay();
      if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||event.defaultPrevented)return;
      const popup=window.open('about:blank','_blank','popup,width=520,height=720');
      if(!popup)return;
      popup.opener=null;
      popup.location.replace(event.currentTarget.href);
      event.preventDefault();
    }
    function stopLinePayWatch(watch) {
      if(linePayWatch!==watch)return;
      clearTimeout(watch.timer);
      linePayWatch=null;
    }
    function currentLinePayNotice(notice) {
      return notice?.isConnected && document.getElementById('dialog')?.open;
    }
    function watchLinePay() {
      const notice=document.querySelector('#ord-stage-line-pay-status[data-line-pay-order]');
      if(!currentLinePayNotice(notice)||!linePayId(notice.dataset.linePayOrder))return;
      if(linePayWatch)stopLinePayWatch(linePayWatch);
      const watch={notice,id:notice.dataset.linePayOrder,until:Date.now()+linePayPollWindow};
      linePayWatch=watch;
      notice.textContent=linePayWaiting;
      watch.timer=setTimeout(()=>pollLinePay(watch),linePayPollInterval);
    }
    async function pollLinePay(watch) {
      if(linePayWatch!==watch)return;
      if(!currentLinePayNotice(watch.notice))return stopLinePayWatch(watch);
      if(Date.now()>=watch.until){
        watch.notice.textContent='已暫停自動查詢。您可點選「查詢付款結果」。';
        return stopLinePayWatch(watch);
      }
      if(!document.hidden&&!linePayBusy)
        await refreshLinePayReceipt(watch.id,true,undefined,watch.notice);
      if(linePayWatch===watch)watch.timer=setTimeout(()=>pollLinePay(watch),linePayPollInterval);
    }
    function validLinePayOrder(order) {
      return order && linePayId(order.id) && linePayTransaction(order.transactionId) &&
        Object.hasOwn(linePayStates, order.status) && Number.isSafeInteger(order.amount) && order.amount > 0;
    }
    async function startStageLinePay(voiceReceipt = false) {
      const control = document.getElementById('ord-stage-line-pay-button');
      if (!stageSite || !inCheckout || !control?.dataset.linePayMode || control.disabled || linePayBusy || sinopacBusy || firstBankBusy) return;
      document.getElementById('ord-stage-preview-status')?.replaceChildren();
      if (control.dataset.linePayMode === 'simulation') return showPaymentPreview('line_pay');
      const lines = cartLines(), unavailable = availabilityIssue(lines);
      if (unavailable) return linePayNotice(unavailable);
      if (!lines.length || !validPrices(lines)) return linePayNotice('購物袋沒有可結帳的測試餐點。');
      const items=stageCartItems(lines);
      const marker = checkoutCartMarker(), amount = cartTotal(lines), fulfillment=cashFulfillment();
      if (lastLinePay?.marker === marker && lastLinePay.status === 'pending') {
        if(voiceReceipt)rememberLinePay({...lastLinePay,voiceReceipt:true});
        return showLinePayResult();
      }
      if (linePayRetry?.marker !== marker) linePayRetry = { marker, key: crypto.randomUUID(), carrier: invoiceCarrier() };
      linePayBusy = true;
      control.disabled = true;
      linePayNotice('正在核對金額並建立 LINE Pay Sandbox 測試單…');
      try {
        const { order } = await linePayApi({ action: 'start', ...(isIpadCheckout()?{}:{flow:'in_place'}), items, expectedAmount: amount, idempotencyKey: linePayRetry.key, ...fulfillment });
        if (!validLinePayOrder(order) || order.amount !== amount || !sameFulfillment(order,fulfillment)) throw Error('amount_mismatch');
        rememberOrderCarrier('line_pay',order.id,linePayRetry?.carrier);
        rememberLinePay({ id: order.id, marker, status: order.status, voiceReceipt, createdAt: order.createdAt });
        if (control.isConnected) {
          inCheckout = false;
          showLinePayReceipt(order);
        }
      } catch (error) {
        if (error.message === 'sandbox_request_retry') linePayRetry = null;
        if (control.isConnected) linePayNotice(linePayFailure(error, '無法建立測試單，可以重新查詢。購物袋已保留。'));
      } finally {
        linePayBusy = false;
        if (control.isConnected) control.disabled = false;
      }
    }
    async function showLinePayResult(id = lastLinePay?.id, confirm = true, transactionId) {
      if (!stageSite || !linePayId(id) || linePayBusy) return;
      inCheckout = false;
      const pendingNotice=document.querySelector('#ord-stage-line-pay-status[data-line-pay-order]');
      if(pendingNotice?.dataset.linePayOrder===id&&currentLinePayNotice(pendingNotice)){
        pendingNotice.textContent='正在查詢 LINE Pay Sandbox…';
        return refreshLinePayReceipt(id,confirm,transactionId,pendingNotice);
      }
      openSheet(head('LINE PAY SANDBOX','LINE Pay 測試付款')+'<div class="ord-body">'+
        '<p id="ord-stage-line-pay-status" role="status">正在查詢 LINE Pay Sandbox…</p>'+
        button('查詢付款結果','orders.showLinePayResult()','secondary')+button('返回購物袋','orders.showCart()','secondary')+'</div>');
      const notice = document.getElementById('ord-stage-line-pay-status');
      return refreshLinePayReceipt(id,confirm,transactionId,notice);
    }
    async function refreshLinePayReceipt(id,confirm,transactionId,notice) {
      linePayBusy = true;
      if (lastLinePay?.id !== id) rememberLinePay({ id });
      try {
        const { order } = await linePayApi({ action: 'status', id, confirm, transactionId });
        if (!validLinePayOrder(order) || order.id !== id) throw Error('invalid_order');
        const marker = lastLinePay?.id === id ? lastLinePay.marker : undefined;
        if (order.status === 'verified' && marker === checkoutCartMarker()) {
          state.cart.length = 0;
          state.checkoutDraft = {};
          redraw();
        }
        const voiceReceipt=lastLinePay?.id===id&&lastLinePay.voiceReceipt===true;
        const announce=voiceReceipt&&order.status==='verified'&&currentLinePayNotice(notice);
        rememberLinePay({ id, marker: order.status === 'pending' ? marker : undefined, status: order.status, createdAt: order.createdAt ?? lastLinePay?.createdAt,
          voiceReceipt:voiceReceipt&&order.status==='pending' });
        if (order.status !== 'pending') linePayRetry = null;
        if (currentLinePayNotice(notice)) {
          if(order.status==='pending'&&notice.dataset.linePayOrder===id){
            const message=linePayWatch?.notice===notice?linePayWaiting:'LINE Pay 尚未確認付款。';
            if(notice.textContent!==message)notice.textContent=message;
          }else{
            if(linePayWatch?.notice===notice)stopLinePayWatch(linePayWatch);
            showLinePayReceipt(order);
            if(announce)readSandboxReceipt();
          }
        }
      } catch (error) {
        if (error.message === 'order_not_found' && lastLinePay?.id === id) {
          rememberLinePay(null);
          if(linePayWatch?.notice===notice)stopLinePayWatch(linePayWatch);
        }
        if (currentLinePayNotice(notice)) notice.textContent = linePayFailure(error, '尚無法確認付款，請稍後再查。');
      } finally {
        linePayBusy = false;
      }
    }
    if (stageSite) {
      document.addEventListener('visibilitychange',()=>{
        if(document.hidden||linePayBusy||!linePayWatch)return;
        clearTimeout(linePayWatch.timer);
        void pollLinePay(linePayWatch);
      });
      const url = new URL(location.href);
      const action = url.searchParams.get('linePay');
      const id = url.searchParams.get('lineOrder');
      const providerOrder = url.searchParams.get('orderId');
      const transaction = url.searchParams.get('transactionId') || undefined;
      if (['confirm','cancel'].includes(action)) {
        for (const key of ['linePay','lineOrder','orderId','transactionId']) url.searchParams.delete(key);
        history.replaceState(history.state, '', url);
        if (linePayId(id) && (!providerOrder || providerOrder === id) &&
            (action === 'cancel' || linePayTransaction(transaction))) {
          window.addEventListener('load', () => showLinePayResult(id, action === 'confirm', transaction), { once: true });
        }
      }
    }
    const sinopacApi = '/api/payments/sinopac-stage';
    const ecpayApi='/api/payments/ecpay-twqr';
    let ecpayBusy=false;
    const ecpayOrderId=id=>typeof id==='string'&&/^JE\d{8}[A-F0-9]{10}$/.test(id);
    if(stageSite){
      const returnUrl=new URL(location.href),returned=returnUrl.searchParams.get('ecpayOrder');
      if(returned){
        returnUrl.searchParams.delete('ecpayOrder');
        history.replaceState(history.state,'',returnUrl);
        if(ecpayOrderId(returned))window.addEventListener('load',()=>void showEcpayCartResult(returned),{once:true});
      }
    }
    async function ecpayRequest(action,body){
      const response=await fetch(ecpayApi+'/'+action,{cache:'no-store',credentials:'same-origin',
        signal:AbortSignal.timeout(12000),...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
      const result=await response.json();
      if(!response.ok)throw Error(result.error||'ecpay_unavailable');
      return result;
    }
    async function startEcpayCart(){
      if(!stageSite||!inCheckout||ecpayBusy)return;
      const note=document.getElementById('ord-stage-preview-status'),lines=cartLines();
      if(!note||!lines.length||!validPrices(lines))return;
      if(document.querySelector('#ord-stage-visible-methods')?.closest('[data-coupon-only]')){
        note.textContent='綠界 TWQR 沙箱暫不支援優惠券折抵，請返回購物袋改用一般結帳。';return;
      }
      const marker=checkoutCartMarker(),amount=cartTotal(lines);
      ecpayBusy=true;note.textContent='正在以購物車餐點建立綠界沙箱訂單…';
      try{
        await ecpayRequest('capability');
        const order=await ecpayRequest('start',{items:stageCartItems(lines),expectedAmount:amount,
          invoiceCarrier:invoiceCarrier(),...cashFulfillment()});
        if(!ecpayOrderId(order.orderNo)||order.fields?.TotalAmount!==amount||
          order.checkoutUrl!=='https://payment-stage.ecpay.com.tw/Cashier/AioCheckOut/V5')throw Error('order_mismatch');
        sessionStorage.setItem('jiaen-ecpay-cart:'+order.orderNo,marker);
        const form=document.createElement('form');form.method='POST';form.action=order.checkoutUrl;
        for(const [name,value] of Object.entries(order.fields)){
          const field=document.createElement('input');field.type='hidden';field.name=name;field.value=String(value);form.append(field);
        }
        document.body.append(form);form.submit();
      }catch(error){
        if(note.isConnected)note.textContent=error.message==='amount_mismatch'?
          '餐點金額已變更，請返回購物袋重新確認。':'綠界沙箱建單未完成，購物袋已保留。';
      }finally{ecpayBusy=false;}
    }
    async function showEcpayCartResult(id){
      if(!stageSite||!ecpayOrderId(id)||ecpayBusy)return;
      ecpayBusy=true;inCheckout=false;
      openSheet(head('ECPAY SANDBOX','綠界 TWQR 購物車測試')+'<p id="ord-ecpay-result-status" role="status">正在查詢付款結果…</p>');
      const note=document.getElementById('ord-ecpay-result-status');
      try{
        await ecpayRequest('capability');
        const order=await ecpayRequest('status?order='+encodeURIComponent(id));
        if(order.orderNo!==id||order.cartOrder!==true||!Array.isArray(order.items))throw Error('invalid_order');
        const marker=sessionStorage.getItem('jiaen-ecpay-cart:'+id);
        if(order.status==='paid'&&marker&&marker===checkoutCartMarker()){
          state.cart.length=0;state.checkoutDraft={};redraw();
          sessionStorage.removeItem('jiaen-ecpay-cart:'+id);
        }
        const labels={awaiting_provider:'等待付款通知',paid:'綠界沙箱付款通知已驗證（未實際扣款）',provider_rejected:'付款未成功'};
        openSheet(head('ECPAY SANDBOX','綠界 TWQR 購物車測試')+'<div class="ord-body">'+
          '<p class="ord-payment-notice">沙箱測試，不會實際扣款。</p>'+fulfillmentRow(order)+amountList('訂單編號',safe(id))+
          amountList('訂單金額',money(order.amount))+amountList('付款狀態',safe(labels[order.status]||order.status))+
          (order.invoiceCarrier?carrierRow(order.invoiceCarrier):'')+
          amountList('電子發票','沙箱未開立')+
          '<p>'+cashRowsText(order.items)+'</p>'+button('查詢付款結果',"orders.showEcpayCartResult('"+id+"')",'secondary')+
          '<details><summary>測試回讀 JSON</summary><pre>'+safe(JSON.stringify(order,null,2))+'</pre></details>'+paymentReturn(order.status!=='paid')+'</div>');
      }catch{if(note.isConnected)note.textContent='無法查詢這筆購物車測試單，請回發起付款的瀏覽器查詢。';}
      finally{ecpayBusy=false;}
    }
    const sinopacOrderId = id => typeof id === 'string' && /^SP-[a-f0-9-]{36}$/.test(id);
    const sinopacStates = { pending: '等待永豐 Sandbox 付款', verified: 'Sandbox 付款已確認',
      expired: '付款已逾期', canceled: '付款已取消', failed: '付款失敗',
      authorized: '已授權，等待請款', request_failed: '訂單建立失敗' };
    let sinopacCaps = {}, sinopacBusy = false, sinopacRecent = [];
    const sinopacRetries = new Map();
    const sinopacStorageKey = 'chaoxi-sinopac-sandbox-orders';
    if(stageSite){
      try{
        const saved=JSON.parse(sessionStorage.getItem(sinopacStorageKey));
        if(Array.isArray(saved))sinopacRecent=saved.filter(x=>sinopacOrderId(x?.id)).slice(0,20);
      }catch{}
      const url=new URL(location.href),id=url.searchParams.get('sinopacOrder');
      if(id){
        url.searchParams.delete('sinopacOrder');
        history.replaceState(history.state,'',url);
        if(sinopacOrderId(id))window.addEventListener('load',()=>showSinopacResult(id),{once:true});
      }
    }
    function rememberSinopac(id,marker,createdAt){
      sinopacRecent=[{id,marker,createdAt},...sinopacRecent.filter(x=>x.id!==id)].slice(0,20);
      try{sessionStorage.setItem(sinopacStorageKey,JSON.stringify(sinopacRecent));}catch{}
    }
    async function requestSinopac(body){
      const response=await fetch(sinopacApi,{cache:'no-store',credentials:'same-origin',signal:AbortSignal.timeout(body?42000:5000),
        ...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
      const data=await response.json();
      if(!response.ok)throw Object.assign(new Error(data.error), {
        phase:data.phase,reason:data.reason,httpStatus:data.httpStatus,returnCode:data.returnCode,orderId:data.orderId
      });
      return data;
    }
    async function loadSinopac(){
      try{
        const data=await requestSinopac();
        sinopacCaps=Object.fromEntries(['apple_pay','twqr',...Object.keys(sinopacTestMethods)]
          .filter(id=>data[id]===true).map(id=>[id,true]));
      }
      catch{sinopacCaps={};}
    }
    function safeSinopacUrl(value,method){
      if(!value||!URL.canParse(value))return '';
      const url=new URL(value);
      if(url.protocol!=='https:'||url.username||url.password||url.port)return '';
      const bank=['https://sandbox.sinopac.com','https://apisbx.sinopac.com'].includes(url.origin)&&
        url.pathname.toLowerCase().startsWith('/qpay.webpaysite/');
      // The HTTPS URL was already checked against the per-wallet allowlist by the checkout API.
      const wallet=['sinopac_jko','sinopac_px','sinopac_ipass','sinopac_plus'].includes(method);
      return bank||wallet?url.href:'';
    }
    function sinopacCheckoutFailure(error,method) {
      const code=/^[A-Z]\d{4}$/.test(error.returnCode||'')?'永豐 '+error.returnCode:'';
      const http=Number.isInteger(error.httpStatus)?'HTTP '+error.httpStatus:'';
      const detail=(error.httpStatus===499?'永豐拒絕目前的連線來源，請確認出站 IP 是否已列入沙箱白名單。':
        error.httpStatus===401?'永豐拒絕憑證，請確認測試商店代號與 X-KEYID。':
        error.returnCode==='E0602'?'永豐 Sandbox 尚未啟用 '+stageSimulationMethods[method]+' 收款。':
        error.returnCode==='E5201'?'永豐未能產生 '+stageSimulationMethods[method]+' 付款連結，請確認測試商店設定。':
        error.reason==='sinopac_link_missing'?'永豐已回應建單成功，但缺少付款網址。':
        error.reason==='sinopac_link_invalid'?'永豐回傳的付款網址未通過沙箱網址核對。':
        error.phase==='nonce'&&error.reason==='sinopac_network_error'?'連不上永豐沙箱，尚未送出建單。可按原付款按鈕重試。':
        error.phase==='nonce'?'永豐沙箱未提供建單驗證碼。可按原付款按鈕重試。':
        error.message==='amount_mismatch'?'付款金額與伺服器核算結果不同。':
        error.message==='invalid_order'?'永豐測試結帳無法核對餐點或規格。':
        '無法取得永豐付款連結。請在管理端查核測試單狀態。');
      return detail+'購物袋已保留。'+[code,http,sinopacOrderId(error.orderId)?'訂單 '+error.orderId:'']
        .filter(Boolean).map(value=>' '+value).join(' · ');
    }
    function showSinopacReceipt(order,refreshError){
      const label=stageSimulationMethods[order.method];
      const link=order.status==='pending'?safeSinopacUrl(order.paymentUrl,order.method):'';
      const qr=order.status==='pending'?safeSinopacUrl(order.qrUrl):'';
      const readback={orderId:order.orderId,method:order.method,amount:order.amount,status:order.status,
        createdAt:order.createdAt,transactionId:order.transactionId,returnCode:order.returnCode,
        verifiedAt:order.verifiedAt,...(refreshError?{refreshError}:{})};
      openSheet(head('SINOPAC SANDBOX',safe(label)+' 永豐 Sandbox')+'<div class="ord-body">'+
        fulfillmentRow(order)+amountList('訂單編號',safe(order.orderId))+orderCarrierRow('sinopac',order.orderId)+
        (order.transactionId?amountList('永豐交易編號',safe(order.transactionId)):'')+
        amountList('訂單建立時間',safe(dateText(order.createdAt)))+
        (order.verifiedAt?amountList('付款確認時間',safe(dateText(order.verifiedAt))):'')+amountList('訂單金額',money(order.amount))+amountList('付款狀態',safe(sinopacStates[order.status]||'待查'))+
        (order.returnCode?amountList('永豐回傳代碼',safe(order.returnCode)):'')+
        '<p>'+cashRowsText(order.items)+'</p>'+
        (refreshError?'<p role="status">永豐暫時無法回報最新付款結果，請稍後查詢。</p>':'')+
        (link?'<a class="btn primary" href="'+safe(link)+'" rel="noreferrer">前往 '+safe(label)+' Sandbox 付款</a>':'')+
        (order.status==='pending'&&!link&&!qr?'<p role="status">已找到原單，永豐尚未提供可開啟的付款連結。</p>':'')+
        (qr?'<figure class="ord-twqr-payment-code">'+
          '<img class="ord-twqr-logo" src="/assets/payments/twqr-official.png" alt="TWQR">'+
          '<img class="ord-twqr-qr" src="'+safe(qr)+'" alt="永豐 TWQR 測試付款碼" width="260" height="260" referrerpolicy="no-referrer">'+
          '<figcaption>請用手機 App 掃描付款碼</figcaption>'+
          '<a class="btn secondary" href="'+safe(qr)+'" target="_blank" rel="noopener noreferrer">開啟付款碼</a></figure>':'')+
        (order.method==='twqr'?'<p class="ord-muted">此測試碼由永豐沙箱以虛擬帳號產生，各 App 的掃碼相容性仍待驗證。沙箱可能自動模擬入帳。</p>':'')+
        (['pending','authorized','request_failed'].includes(order.status)?
          button('查詢付款結果',"orders.showSinopacResult('"+order.orderId+"')",'secondary'):'')+
        '<details><summary>測試回讀 JSON</summary><pre class="ord-stage-json">'+safe(JSON.stringify(readback,null,2))+'</pre></details>'+
        paymentReturn(order.status==='pending')+'</div>');
    }
    async function startSinopac(method){
      if(!stageSite||!inCheckout||sinopacBusy||linePayBusy||firstBankBusy||!sinopacCaps[method]||!canShowStageSimulation(method))return;
      const note=document.getElementById('ord-stage-preview-status'),lines=cartLines();
      if(!note||!lines.length||!validPrices(lines))return;
      const items=stageCartItems(lines);
      const marker=checkoutCartMarker(),amount=cartTotal(lines),fulfillment=cashFulfillment();
      const prior=sinopacRetries.get(method);
      const retry=prior?.marker===marker?prior:{marker,key:crypto.randomUUID(),carrier:invoiceCarrier()};
      sinopacRetries.set(method,retry);
      sinopacBusy=true;note.textContent='正在向永豐建立 Sandbox 測試單…';
      linePayNotice('');
      try{
        const {order}=await requestSinopac({action:'start',method,expectedAmount:amount,items,
          idempotencyKey:retry.key,...fulfillment});
        if(!sinopacOrderId(order?.orderId)||order.method!==method||order.amount!==amount||!sameFulfillment(order,fulfillment))
          throw new Error('order_mismatch');
        rememberOrderCarrier('sinopac',order.orderId,retry.carrier);
        rememberSinopac(order.orderId,marker,order.createdAt);
        if(note.isConnected&&marker===checkoutCartMarker()){
          inCheckout=false;
          showSinopacReceipt(order);
          const applePayUrl=method==='apple_pay'&&order.status==='pending'&&safeSinopacUrl(order.paymentUrl);
          if(applePayUrl)location.assign(applePayUrl);
        }
      }catch(error){
        if(note.isConnected){
          note.textContent=sinopacCheckoutFailure(error,method);
          const details=document.createElement('details'),summary=document.createElement('summary'),output=document.createElement('pre');
          summary.textContent='測試錯誤 JSON';output.className='ord-stage-json';
          output.textContent=JSON.stringify({method,phase:error.phase,reason:error.reason,httpStatus:error.httpStatus,
            returnCode:error.returnCode,orderId:error.orderId},null,2);
          details.className='ord-stage-error-json';details.append(summary,output);
          note.parentElement?.querySelector('.ord-stage-error-json')?.remove();
          note.after(details);
          if(sinopacOrderId(error.orderId)&&['create','payment_link'].includes(error.phase)&&error.reason!=='sinopac_rejected'){
            rememberSinopac(error.orderId,marker);
            const query=document.createElement('button');
            query.type='button';query.className='btn secondary ord-btn';
            query.textContent='回讀原單';
            query.addEventListener('click',()=>showSinopacResult(error.orderId));
            note.append(document.createElement('br'),query);
          }
          if(error.phase==='nonce'&&['apple_pay','twqr'].includes(method)){
            const fallback=document.createElement('button');
            fallback.type='button';fallback.className='btn secondary ord-btn';
            fallback.textContent='改用 '+stageSimulationMethods[method]+' 站內模擬';
            fallback.addEventListener('click',()=>showPaymentPreview(method));
            note.append(document.createElement('br'),fallback);
          }
        }
      }finally{sinopacBusy=false;}
    }
    async function showSinopacResult(id){
      if(!stageSite||!sinopacOrderId(id)||sinopacBusy)return;
      sinopacBusy=true;inCheckout=false;
      openSheet(head('SINOPAC SANDBOX','永豐測試付款')+'<p id="ord-stage-sinopac-status" role="status">正在查詢永豐 Sandbox…</p>');
      const note=document.getElementById('ord-stage-sinopac-status');
      try{
        const {order,refreshError}=await requestSinopac({action:'status',id});
        if(order?.orderId!==id||!Array.isArray(order.items)||!Object.hasOwn(sinopacStates,order.status))throw new Error('invalid_order');
        const marker=sinopacRecent.find(x=>x.id===id)?.marker;
        if(order.status==='verified'&&marker===checkoutCartMarker()){
          state.cart.length=0;
          state.checkoutDraft={};
          redraw();
        }
        const canRefresh=['pending','authorized','request_failed'].includes(order.status);
        rememberSinopac(id,canRefresh?marker:undefined,order.createdAt);
        if(!canRefresh&&sinopacRetries.get(order.method)?.marker===marker)sinopacRetries.delete(order.method);
        if(note?.isConnected)showSinopacReceipt(order,refreshError);
      }catch{
        if(note?.isConnected)note.textContent='目前無法取得這筆永豐測試單，請回原先結帳的瀏覽器再查詢。';
      }finally{sinopacBusy=false;}
    }
    const firstBankApi = '/api/payments/firstbank-stage';
    const firstBankCheckoutUrl = 'https://tpay.firstbank.com.tw/PayServerOnline/OrderProcessOnline';
    const firstBankId = id => typeof id === 'string' && /^FB[A-F0-9]{18}$/.test(id);
    const firstBankStates = { pending:'等待第一銀行回報', verified:'Sandbox 付款已確認', canceled:'付款已取消',
      failed:'付款失敗', refunded:'款項已退款', amount_mismatch:'付款金額不符' };
    const firstBankStorageKey = 'chaoxi-firstbank-sandbox-order';
    let firstBankAvailable=false, firstBankBusy=false, firstBankRetry=null, firstBankLast=null;
    if(stageSite){
      try{
        const saved=JSON.parse(sessionStorage.getItem(firstBankStorageKey));
        if(firstBankId(saved?.id))firstBankLast=saved;
      }catch{}
      const url=new URL(location.href),id=url.searchParams.get('firstBankOrder');
      if(id){
        url.searchParams.delete('firstBankOrder');
        history.replaceState(history.state,'',url);
        if(firstBankId(id))window.addEventListener('load',()=>showFirstBankResult(id),{once:true});
      }
    }
    function rememberFirstBank(id,marker,createdAt){
      firstBankLast={id,marker,createdAt};
      try{sessionStorage.setItem(firstBankStorageKey,JSON.stringify(firstBankLast));}catch{}
    }
    async function requestFirstBank(body){
      const response=await fetch(firstBankApi,{cache:'no-store',credentials:'same-origin',signal:AbortSignal.timeout(body?15000:5000),
        ...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
      const data=await response.json();
      if(!response.ok)throw new Error(data.error);
      return data;
    }
    async function loadFirstBank(){
      try{firstBankAvailable=(await requestFirstBank()).available===true;}
      catch{firstBankAvailable=false;}
    }
    function showFirstBankReceipt(order,checkout,refreshError){
      openSheet(head('FIRST BANK SANDBOX','第一銀行 TWQR 測試付款')+'<div class="ord-body">'+
        fulfillmentRow(order)+amountList('訂單編號',safe(order.orderId))+orderCarrierRow('firstbank',order.orderId)+
        (order.transactionId?amountList('第一銀行交易序號',safe(order.transactionId)):'')+
        amountList('訂單建立時間',safe(dateText(order.createdAt)))+
        (order.verifiedAt?amountList('付款確認時間',safe(dateText(order.verifiedAt))):'')+amountList('訂單金額',money(order.amount))+amountList('付款狀態',safe(firstBankStates[order.status]))+
        '<p>'+cashRowsText(order.items)+'</p>'+
        (refreshError?'<p role="status">第一銀行暫時無法提供查詢結果，請稍後再試。</p>':'')+
        '<div id="ord-firstbank-form"></div>'+
        button('查詢付款結果',"orders.showFirstBankResult('"+order.orderId+"')",'secondary')+
        paymentReturn(order.status==='pending')+'</div>');
      if(checkout?.action!==firstBankCheckoutUrl||checkout.fields?.OrderId!==order.orderId||
         checkout.fields.Amount!==String(order.amount)||checkout.fields.PayType!=='TWPAY')return;
      const form=document.createElement('form');
      form.method='post';
      form.action=firstBankCheckoutUrl;
      form.acceptCharset='UTF-8';
      for(const [name,value] of Object.entries(checkout.fields)){
        const field=document.createElement('input');
        field.type='hidden';
        field.name=name;
        field.value=value;
        form.append(field);
      }
      const submit=document.createElement('button');
      submit.type='submit';
      submit.className='btn primary';
      submit.textContent='前往第一銀行測試付款';
      form.append(submit);
      document.getElementById('ord-firstbank-form')?.append(form);
    }
    async function startFirstBank(){
      if(!stageSite||!inCheckout||firstBankBusy||linePayBusy||sinopacBusy||!firstBankAvailable||!canShowStageSimulation('twqr'))return;
      const note=document.getElementById('ord-stage-preview-status'),lines=cartLines();
      if(!note||!lines.length||!validPrices(lines))return;
      const items=stageCartItems(lines);
      const marker=checkoutCartMarker(),amount=cartTotal(lines),fulfillment=cashFulfillment();
      if(firstBankRetry?.marker!==marker)firstBankRetry={marker,key:crypto.randomUUID(),carrier:invoiceCarrier()};
      firstBankBusy=true;
      note.textContent='正在建立第一銀行 Sandbox 測試單…';
      try{
        const {order,checkout}=await requestFirstBank({action:'start',expectedAmount:amount,items,
          idempotencyKey:firstBankRetry.key,...fulfillment});
        if(!firstBankId(order?.orderId)||order.amount!==amount||!sameFulfillment(order,fulfillment))
          throw new Error('order_mismatch');
        rememberOrderCarrier('firstbank',order.orderId,firstBankRetry?.carrier);
        rememberFirstBank(order.orderId,marker,order.createdAt);
        if(!note.isConnected||marker!==checkoutCartMarker())return;
        inCheckout=false;
        if(order.status==='pending')showFirstBankReceipt(order,checkout);
        else{
          firstBankBusy=false;
          await showFirstBankResult(order.orderId);
        }
      }catch(error){
        if(note.isConnected)note.textContent=error.message==='first_bank_ipv4_required'?
          '第一銀行測試規格要求 IPv4，請從支援 IPv4 的連線重試。':'無法建立第一銀行測試單，購物袋已保留。';
      }finally{firstBankBusy=false;}
    }
    async function showFirstBankResult(id){
      if(!stageSite||!firstBankId(id)||firstBankBusy)return;
      firstBankBusy=true;
      inCheckout=false;
      openSheet(head('FIRST BANK SANDBOX','第一銀行 TWQR 測試付款')+
        '<p id="ord-firstbank-status" role="status">正在讀取付款結果…</p>');
      const note=document.getElementById('ord-firstbank-status');
      try{
        const {order,refreshError}=await requestFirstBank({action:'status',id});
        if(order?.orderId!==id||!Array.isArray(order.items)||!Object.hasOwn(firstBankStates,order.status))
          throw new Error('invalid_order');
        const marker=firstBankLast?.id===id?firstBankLast.marker:undefined;
        if(order.status==='verified'&&marker===checkoutCartMarker()){
          state.cart.length=0;
          state.checkoutDraft={};
          redraw();
        }
        if(order.status!=='pending'&&firstBankRetry?.marker===marker)firstBankRetry=null;
        rememberFirstBank(id,order.status==='pending'?marker:undefined,order.createdAt);
        if(note.isConnected)showFirstBankReceipt(order,null,refreshError);
      }catch{
        if(note.isConnected)note.textContent='無法取得這筆第一銀行測試單，請回發起付款的瀏覽器再查詢。';
      }finally{firstBankBusy=false;}
    }
    const stageVisibilityUrl='/api/payments/admin/simulation-visibility';
    const stageSimulationMethods=Object.freeze({cash:'現金',apple_pay:'Apple Pay',line_pay:'LINE Pay',twqr:'TWQR',...sinopacTestMethods});
    const checkoutVisibilityIds=['apple_pay','cash','line_pay','twqr'];
    const twqrPartners=[
      ['台灣 Pay',534,1060],['全支付',771,1063],
      ['全盈+PAY',534,1137],['街口支付',770,1137],
      ['悠遊付',533,1207],['iPASS MONEY',772,1209],
      ['橘子支付',534,1277],['icash Pay',770,1279],
      ['歐付寶',526,1364],['簡單付',762,1355]
    ];
    const brandStyles=Object.freeze({cash:['cash','現'],apple_pay:['apple','A'],wechat_pay:['wechat','微'],line_pay:['line','L'],taiwan_pay:['taiwan','台'],jkopay:['jkopay','街'],twqr:['twqr','QR']});
    const moduleLogoText=Object.freeze({sinopac_google:'G Pay',sinopac_samsung:'SAMSUNG Pay',sinopac_jko:'街口支付',sinopac_px:'全支付',sinopac_ipass:'iPASS MONEY',sinopac_plus:'全盈+PAY',sinopac_easy:'悠遊付',sinopac_card:'VISA',sinopac_cup:'銀聯'});
    const stageVisibilitySignal='chaoxi.stage.simulation-visibility.updated';
    let stageVisibility=null,visibilityOffline=false,sinopacQuickResults={},visibilityRead=null,providerAvailabilityRead=null,visibilitySaving=false,visibilityMessage='';
    function stageBrand(id){
      if(id==='cash')return '<span class="ord-brand cash" aria-hidden="true">現</span>';
      const logoClass={apple_pay:'apple',line_pay:'line',twqr:'twqr',sinopac_jko:'jko',sinopac_px:'px',sinopac_ipass:'ipass',sinopac_plus:'plus',sinopac_easy:'easy',jkopay:'jko',taiwan_pay:'taiwan'}[id];
      return '<span class="ord-payment-logo '+(logoClass?'ord-payment-logo-'+logoClass:'ord-payment-logo-'+id)+'" aria-hidden="true">'+(logoClass?'':safe(moduleLogoText[id]||brandStyles[id]?.[1]||'支付'))+'</span>';
    }
    function canShowStageSimulation(id){return stageVisibility?.[id]===true;}
    const cashVisibilityKey='jiaen-coffee.cash-visibility.last-confirmed.v1';
    async function requestStageVisibility(method='GET',data){
      const response=await fetch(stageVisibilityUrl,{method,cache:'no-store',credentials:'same-origin',signal:AbortSignal.timeout(8000),
        ...(data?{headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{})});
      if(!response.ok){const error=Error('visibility_unavailable');error.retryable=response.status===429||response.status>=500;throw error;}
      const body=await response.json(),result=body?.visibility;
      if(body?.stage!==true||!result||checkoutVisibilityIds.some(key=>typeof result[key]!=='boolean'))throw Error();
      sinopacQuickResults=body.sinopacResults??{};
      try{localStorage.setItem(cashVisibilityKey,JSON.stringify({enabled:result.cash===true,at:Date.now()}));}catch{}
      return Object.fromEntries(Object.keys(stageSimulationMethods).map(key=>[key,result[key]===true]));
    }
    function checkoutBrand(label,x,y,width,height){
      const positionX=x/(1024-width)*100;
      const positionY=y/(1536-height)*100;
      return '<span class="ord-checkout-brand" role="img" aria-label="'+safe(label)+'" style="--brand-x:'+positionX+
        '%;--brand-y:'+positionY+'%;--brand-width:'+1024/width*100+'%;--brand-height:'+1536/height*100+'%;--brand-aspect:'+width+'/'+height+'"></span>';
    }
    function checkoutLogo(id){
      const sprite={
        apple_pay:['Apple Pay',122,554,285,120],apple:['Apple Pay',122,554,285,120],
        line_pay:['LINE Pay',78,766,385,132],line:['LINE Pay',78,766,385,132],
        taiwan:['台灣 Pay',534,1060,218,66],sinopac_jko:['街口支付',770,1137,218,66],jkopay:['街口支付',770,1137,218,66],
        sinopac_px:['全支付',771,1063,218,66],sinopac_ipass:['iPASS MONEY',772,1209,218,66],
        sinopac_plus:['全盈+PAY',534,1137,218,66],sinopac_easy:['悠遊付',533,1207,218,66]
      }[id];
      if(sprite)return checkoutBrand(...sprite);
      if(id==='twqr'||id==='ecpay_twqr')return '<img class="ord-checkout-logo-img" src="/assets/payments/twqr-official.png" alt="" aria-hidden="true">';
      if(id==='sinopac_card')return '<span class="ord-checkout-card-logos" aria-hidden="true"><img src="/assets/payments/visa.svg" alt=""><img src="/assets/payments/mastercard.png" alt=""></span>';
      const files={sinopac_google:'google-pay.svg',sinopac_samsung:'samsung-pay.png',sinopac_cup:'unionpay.png'};
      if(files[id])return '<img class="ord-checkout-logo-img" src="/assets/payments/'+files[id]+'" alt="" aria-hidden="true">';
      if(id==='cash')return '<span class="ord-checkout-cash-icon" aria-hidden="true">'+icon('banknote',24)+'</span><span>現金</span>';
      return '<span aria-hidden="true">'+icon('banknote',24)+'</span>';
    }
    function stageCheckoutCard(id,label,action,content,attrs='',disabled=false){
      if(!canShowStageSimulation(id))return '';
      return '<button type="button" class="ord-checkout-payment" data-checkout-payment="'+id+'" '+attrs+
        ' onclick="'+action+'" aria-label="'+safe(label)+'"'+(disabled?' disabled':'')+'>'+content+'</button>';
    }
    function stageTwqrPartners(){
      if(firstBankAvailable||!canShowStageSimulation('twqr'))return '';
      return '<aside class="ord-twqr-partners" aria-label="TWQR 掃碼說明">'+
        '<p>點選TWQR用下列APP掃碼付款</p>'+
        '<ul>'+twqrPartners.map(([label,x,y])=>'<li>'+checkoutBrand(label,x,y,218,66)+'</li>').join('')+
        '</ul></aside>';
    }
    function renderVisibilityControls(){
      const admin=document.getElementById('ord-stage-visibility-modules');
      const status=document.getElementById('ord-stage-visibility-status');
      if(status)status.textContent=visibilityMessage||'此開關控制這個瀏覽器的 Sandbox 結帳選項。';
      if(admin){
        const rows=visibilityModuleRows();
        if(admin.dataset.rendered!==rows){admin.dataset.rendered=rows;admin.innerHTML=rows;}
        for(const control of admin.querySelectorAll('[data-simulation-visibility]')){
          const id=control.dataset.simulationVisibility;
          const available=!Object.hasOwn(sinopacTestMethods,id)||sinopacCaps[id]===true;
          const visible=canShowStageSimulation(id);
          control.setAttribute('aria-checked',String(visible));
          control.disabled=!stageVisibility||visibilityOffline||visibilitySaving||!available;
          control.closest('article')?.querySelector('small')?.replaceChildren(!available?'待串接 · 結帳隱藏':stageVisibility?(visible?'結帳顯示':'結帳隱藏'):'等待讀取設定');
        }
        const cathay=admin.querySelector('[data-cathay-pref]');
        if(cathay){
          const selected=providers?.cathay_virtual_account?.requestedEnabled===true;
          cathay.setAttribute('aria-checked',String(selected));
          cathay.disabled=!providers||settingsBusy;
          cathay.closest('article')?.querySelector('small')?.replaceChildren(
            selected?'已加入預備模組 · 尚未開通收款':'待銀行核發 · 不顯示於結帳');
        }
      }
      const audit=document.getElementById('ord-sinopac-test-audit');
      if(audit) audit.innerHTML=Object.keys(sinopacTestMethods).filter(id=>Object.hasOwn(sinopacQuickResults,id))
        .map(id=>'<li><b>'+safe(sinopacTestMethods[id])+'</b><div>'+safe(sinopacResultText(sinopacQuickResults[id]))+'</div></li>').join('')||
        '<li class="ord-muted">沒有可顯示的永豐一鍵測試紀錄。</li>';
      const methods=document.getElementById('ord-stage-visible-methods');
      if(!methods)return;
      if(!stageVisibility){
        methods.innerHTML=visibilityMessage?'<p>'+safe(visibilityMessage)+'</p>'+button('重新讀取付款選項','orders.loadStageVisibility()','secondary'):'正在讀取付款選項…';
        return;
      }
      const apple=stageCheckoutCard('apple_pay',sinopacCaps.apple_pay?'Apple Pay 永豐 Sandbox':'Apple Pay 站內模擬',
        sinopacCaps.apple_pay?"orders.startSinopac('apple_pay')":"orders.showPaymentPreview('apple_pay')",
        checkoutLogo('apple_pay'),'data-stage-preview="apple_pay"');
      const giftOnly=!!methods.closest('[data-coupon-only]');
      const cash=stageCheckoutCard('cash',giftOnly?'確認兌換餐點':'現金支付（櫃台付款）','orders.createStageCashTicket()',
        giftOnly?icon('gift',20)+'<span>確認兌換餐點</span>':checkoutLogo('cash'),'id="ord-stage-cash-button"',cashRunning||!['pickup','dinein','delivery'].includes(state.mode));
      const line=stageCheckoutCard('line_pay','LINE Pay Sandbox 測試','orders.startStageLinePay()',
        checkoutLogo('line_pay'),'id="ord-stage-line-pay-button" aria-describedby="ord-stage-line-pay-status"',true);
      const qr=stageCheckoutCard('twqr',firstBankAvailable?'TWQR 第一銀行 Sandbox':sinopacCaps.twqr?'TWQR 永豐 Sandbox':'TWQR 站內模擬',
        firstBankAvailable?'orders.startFirstBank()':sinopacCaps.twqr?"orders.startSinopac('twqr')":"orders.showPaymentPreview('twqr')",
        checkoutLogo('twqr'),'data-stage-preview="twqr"');
      const qrSimulation=qr&&(firstBankAvailable||sinopacCaps.twqr)?
        '<button type="button" class="ord-checkout-payment ord-checkout-simulation" onclick="orders.showPaymentPreview(\'twqr\')" aria-label="TWQR 站內模擬">'+checkoutLogo('twqr')+'<span class="ord-checkout-provider">站內模擬</span></button>':'';
      const ecpay='<button type="button" class="ord-checkout-payment" data-checkout-payment="ecpay_twqr" onclick="orders.startEcpayCart()" aria-label="綠界 TWQR 沙箱購物車測試">'+checkoutLogo('ecpay_twqr')+'<span class="ord-checkout-provider">綠界沙箱</span></button>';
      const grid=cash+apple+qr+line+ecpay;
      const tested=Object.entries(sinopacTestMethods).filter(([id])=>sinopacCaps[id]).map(([id,label])=>
        stageCheckoutCard(id,label+' 永豐 Sandbox',"orders.startSinopac('"+id+"')",
          checkoutLogo(id))).join('');
      const next=grid||tested?'<div class="ord-checkout-grid">'+grid+tested+stageTwqrPartners()+'</div>'+qrSimulation+
        (line?'<p id="ord-stage-line-pay-status" class="ord-muted" role="status">正在讀取 LINE Pay 測試設定…</p>':''):
        '<p class="ord-muted">付款選項已隱藏，可在管理端重新開啟。</p>';
      if(methods.dataset.rendered===next)return;
      methods.dataset.rendered=next;
      methods.innerHTML=next;
      if(line)void loadStageLinePay();
    }
    async function loadStageVisibility(){
      if(!stageSite||visibilitySaving)return;
      if(visibilityRead)return visibilityRead;
      providerAvailabilityRead??=Promise.allSettled([loadSinopac(),loadFirstBank()]).then(()=>{
        providerAvailabilityRead=null;
        renderVisibilityControls();
      });
      visibilityRead=(async()=>{
        try{stageVisibility=await requestStageVisibility();visibilityOffline=false;visibilityMessage='';}
        catch(error){
         stageVisibility=null;visibilityOffline=true;
         let saved;try{saved=JSON.parse(localStorage.getItem(cashVisibilityKey)||'null');}catch{}
         if(error?.retryable!==false&&saved?.enabled===true&&Number.isFinite(saved.at)){
          stageVisibility={cash:true};visibilityMessage='雲端未就緒：使用上次確認的現金選項，本機保存未同步；電子支付暫停。';
         }else visibilityMessage='無法讀取支付顯示設定，請重新讀取。';
        }
        finally{visibilityRead=null;renderVisibilityControls();}
      })();
      return visibilityRead;
    }
    async function setStageVisibility(id,visible){
      if(!stageSite||visibilityOffline||visibilitySaving||!stageVisibility||!Object.hasOwn(stageSimulationMethods,id)||typeof visible!=='boolean')return;
      visibilitySaving=true;visibilityMessage='正在儲存…';renderVisibilityControls();
      try{
        stageVisibility=await requestStageVisibility('PATCH',{id,visible});visibilityOffline=false;
        visibilityMessage='已儲存：'+stageSimulationMethods[id]+(stageVisibility[id]?'已顯示在結帳頁。':'已從結帳頁隱藏。');
        try{localStorage.setItem(stageVisibilitySignal,String(Date.now()));}catch{}
      }catch{visibilityMessage='設定未儲存，請重新讀取後再試。';}
      finally{visibilitySaving=false;renderVisibilityControls();}
    }
    if(stageSite)window.addEventListener('storage',event=>{
      if(event.key===stageVisibilitySignal&&(document.getElementById('ord-stage-visible-methods')||document.getElementById('ord-stage-visibility-modules')))void loadStageVisibility();
    });
    function sinopacResultText(result){
      const testLabels={created:'已建單',pending:'待付款',paid:'付款已確認',failed:'付款失敗或取消',authorized:'已授權',
        create_rejected:'銀行拒絕建單',create_mismatch:'建單資料不符',create_unavailable:'未取得建單回應'};
      const queryLabels={matched:'銀行回讀相符',not_found:'回讀未找到訂單',rejected:'回讀遭拒',unavailable:'無法回讀'};
      return ['永豐',result.returnCode==='E0602'?'Sandbox 收款方式未啟用':testLabels[result.status],queryLabels[result.queryStatus],result.returnCode,
        result.updatedAt?dateText(result.updatedAt):''].filter(Boolean).join(' · ');
    }
    function visibilityModuleRows(){
      const ids=['apple_pay','cash','line_pay','twqr','cathay_virtual_account',...Object.keys(sinopacTestMethods)];
      return ids.map(id=>{
        if(id==='cathay_virtual_account')return '<article class="ord-simulation-module"><span class="ord-brand cash" aria-hidden="true">帳</span>'+
          '<div class="ord-simulation-controls"><b>國泰世華虛擬帳號</b><small>待銀行核發 · 不顯示於結帳</small>'+
          '<button type="button" class="ord-switch" role="switch" aria-checked="false" aria-label="國泰世華虛擬帳號加入預備模組" data-cathay-pref disabled '+
          'onclick="orders.toggleStagePreference(\'cathay_virtual_account\',this.getAttribute(&quot;aria-checked&quot;)===&quot;false&quot;)"></button>'+
          '<a href="/merchant-payments/?module=cathay">帳號試算</a></div></article>';
        const result=sinopacQuickResults[id];
        const detail=result?'<span class="ord-muted">'+safe(sinopacResultText(result))+'</span>':'';
        const brand=stageBrand(id);
        return '<article class="ord-simulation-module">'+brand+
          '<div class="ord-simulation-controls"><b>'+safe(stageSimulationMethods[id])+'</b><small>等待讀取設定</small>'+
          '<button type="button" class="ord-switch" role="switch" aria-checked="false" aria-label="'+safe(stageSimulationMethods[id])+'顯示於結帳" data-simulation-visibility="'+id+
          '" disabled onclick="orders.setStageVisibility(this.dataset.simulationVisibility,this.getAttribute(&quot;aria-checked&quot;)===&quot;false&quot;)"></button>'+detail+'</div></article>';
      }).join('');
    }
    function visibilityModuleContent(open=false){
      return '<details class="ord-module"'+(open?' open':'')+'><summary>測試支付模組</summary><p>已開通的方式可控制結帳顯示；國泰虛擬帳號目前只保存預備設定，不會出現在可付款結帳頁。</p>'+
        '<p id="ord-stage-visibility-status" role="status">載入支付模組…</p>'+
        button('重新讀取顯示設定','orders.loadStageVisibility()','secondary')+
        '<a class="ord-btn secondary" href="/merchant-payments/?module=sinopac">永豐 API JSON 測試台</a>'+
        '<a class="ord-btn secondary" href="/merchant-payments/ecpay-twqr/">綠界 TWQR 沙箱測試</a>'+
        '<div id="ord-stage-visibility-modules" class="ord-simulation-modules">'+visibilityModuleRows()+'</div></details>';
    }
    function stagePanel(){
      if(!stageSite)return '';
      return '<section aria-label="付款方式"><div class="ord-section-label">付款方式</div>'+
        '<p class="ord-payment-notice">可選擇已開放的方式試跑結帳。測試交易不會扣款。</p>'+
        '<div id="ord-checkout-coupon" hidden></div><div id="ord-stage-visible-methods" class="ord-stage-checkout-options" aria-live="polite">正在讀取付款選項…</div>'+
        '<p id="ord-stage-preview-status" role="status"></p><p id="ord-stage-cash-message" role="status"></p>'+
        (firstBankLast?button('查詢第一銀行 TWQR 測試付款',"orders.showFirstBankResult('"+firstBankLast.id+"')",'secondary'):'')+
        (linePayId(lastLinePay?.id)?button('查詢 LINE Pay 測試付款','orders.showLinePayResult()','secondary'):'')+
        (matchesStageId(stageId)?button('查詢歷史測試付款','orders.showStageReceipt()','secondary'):'')+'</section>';
    }
    async function showStageReceipt(){
      if(!stageSite||!matchesStageId(stageId))return;
      const id=stageId, generation=++stageReceiptGeneration;
      inCheckout=false;
      openSheet(head('ECPAY STAGE', '測試付款結果')+'<div class="ord-body"><p id="ord-stage-status" role="status">正在查詢伺服器的測試結果…</p>'+button('重新查詢','orders.showStageReceipt()','secondary')+'<span id="ord-stage-return">'+paymentReturn(true)+'</span><p class="ord-muted">付款頁返回不等於付款成功。正式訂單未建立，購物袋維持原樣。</p></div>');
      try{
        const res=await fetch('/api/payments/'+id,{cache:'no-store',credentials:'same-origin'});
        if(res.status===404){if(generation===stageReceiptGeneration)stageProgress('此瀏覽器找不到這筆測試紀錄。若微信切換了瀏覽器，請回原瀏覽器查詢。');return;}
        if(!res.ok)throw Error();
        const row=await res.json();
        if(row.attemptId!==id||!Object.hasOwn(stageStatuses,row.status)||!Number.isSafeInteger(row.amount)||row.amount<1)throw Error();
        if(generation===stageReceiptGeneration){
          stageProgress(money(row.amount)+' · '+stageStatuses[row.status]);
          const back=document.getElementById('ord-stage-return');
          if(back)back.innerHTML=paymentReturn(row.status==='awaiting_payment');
        }
      }catch{if(generation===stageReceiptGeneration)stageProgress('暫時無法查詢，請稍後按「重新查詢」。');}
    }
    if(stageSite){
      const returned=new URLSearchParams(location.hash.slice(1)).get('stage-payment');
      try{stageId=matchesStageId(returned)?returned:sessionStorage.getItem('chaoxi-last-stage-attempt');}catch{stageId=returned;}
      if(matchesStageId(returned)){
        history.replaceState(null,'',location.pathname+location.search);
        window.addEventListener('load',()=>{showStageReceipt();},{once:true});
      }
    }
    const providerSetup={
      apple_pay:'優先接綠界站內付 Web SDK；待商戶確認資格及完成網域驗證。',
      wechat_pay:'優先找可提供站內 QR 的合作商，顧客在微信 App 確認付款。',
      line_pay:'LINE Pay Sandbox 由「店家金流設定」驗證後開放測試。',
      taiwan_pay:'預留獨立台灣 Pay API，待收單機構提供測試設定。',
      jkopay:'預留獨立街口支付 API，待收單機構提供測試設定。',
      cathay_virtual_account:'已可試算 14 碼檢查碼；待國泰核發前 4 碼及開通 GlobalMyB2B 入金查詢，結帳付款仍關閉。'
    };
    const connectionLights={connected:{color:'#18823d',label:'已連結'},unconnected:{color:'#727983',label:'未連結'},failed:{color:'#c62c38',label:'連結失敗'}};
    const settingsUrl='/api/payments/admin/providers';
    let providers=null, settingsBusy=false, settingsMessage='', stageProviderDetails=null;
    const stageDiagnostics=Object.create(null);
    function readSettings(data){
      if(data?.stage!==true||!Array.isArray(data.providers)||data.providers.length!==6)throw Error('invalid_settings');
      const result=Object.create(null);
      for(const row of data.providers){
        if(!row||!Object.hasOwn(providerSlots,row.id)||Object.hasOwn(result,row.id)||typeof row.requestedEnabled!=='boolean'||row.checkoutEnabled!==false)throw Error('invalid_settings');
        result[row.id]={id:row.id,requestedEnabled:row.requestedEnabled,verification:row.verification};
      }
      return result;
    }
    async function stageSettingsRequest(path='',method='GET',payload){
      const response=await fetch(settingsUrl+path,{method,cache:'no-store',credentials:'same-origin',signal:AbortSignal.timeout(8000),
        ...(payload?{headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}:{})});
      if(!response.ok)throw Error('settings_unavailable');
      return response.json();
    }
    function paymentModuleRows(){
      return Object.entries(providerSlots).filter(([id])=>Object.hasOwn(stageSimulationMethods,id)||id==='cathay_virtual_account').map(([id,name])=>{
        const light=connectionLights[stageDiagnostics[id]?.state]||connectionLights.unconnected;
        return '<article class="ord-pair" style="display:block;border-bottom:1px solid #b3bac366;padding:.65rem 0"><b>'+name+'</b> <span role="status"><span aria-hidden="true" style="color:'+light.color+';font-size:1.1em">●</span> '+light.label+'</span>'+
        '<div class="ord-actions"><span>測試設定</span><button type="button" class="ord-switch" role="switch" aria-label="'+name+'開關" aria-checked="'+
        (providers?.[id]?.requestedEnabled===true)+'"'+((!providers||settingsBusy)?' disabled':'')+
        ' onclick="orders.toggleStagePreference(\''+id+'\',this.getAttribute(&quot;aria-checked&quot;)===&quot;false&quot;)"></button>'+
        button('串接','orders.checkStageProvider(\''+id+'\')','secondary','aria-label="'+name+' 串接"'+((!providers||settingsBusy)?' disabled':''))+'</div>'+
        (stageProviderDetails===id?'<p class="ord-muted">'+safe(stageDiagnostics[id]?.detail||'正在向測試後端檢查…')+'</p><p class="ord-muted">'+providerSetup[id]+'</p>':'')+'</article>';
      }).join('');
    }
    const auditKinds={switch:'儲存開關',release_flow_check:'版本驗收',settings_checked:'串接檢查',connection_check:'串接檢查',check:'串接檢查',
      switch_on:'開啟設定',switch_off:'關閉設定',settings_save:'儲存開關',settings_saved:'儲存開關',settings_updated:'儲存開關',toggle_on:'開啟設定',toggle_off:'關閉設定',checkout_guard:'驗證結帳阻擋',release_validation:'版本驗收',stage_release_qa:'版本驗收'};
    const auditResults={requested_on:'通過：開啟設定',requested_off:'通過：關閉設定',merchant_setup_required:'檢查通過：商戶未開通',preferences_persisted_checkout_blocked:'通過：讀回設定／阻擋付款',check_failed:'失敗',settings_failed:'失敗',pass:'通過',passed:'通過',ok:'通過',success:'通過',failed:'失敗',failure:'失敗',error:'失敗',blocked:'已阻擋',unverified:'未驗證'};
    const deviceNames={desktop:'電腦',mobile:'手機',tablet:'平板',iphone:'iPhone',ipad:'iPad',android:'Android 手機',android_phone:'Android 手機',android_tablet:'Android 平板',windows:'Windows 電腦',mac:'Mac 電腦',macos:'Mac 電腦',linux:'Linux 電腦',unknown:'未提供',unavailable:'未提供'};
    const browserNames={chromium:'Chromium',chrome:'Chrome',safari:'Safari',firefox:'Firefox',edge:'Edge',samsung:'Samsung Internet',in_app:'App 內瀏覽器',other:'其他瀏覽器',unknown:'未提供',unavailable:'未提供'};
    let auditLoading=null;
    const auditTime=new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
    function auditLabel(map,key,fallback){return typeof key==='string'&&Object.hasOwn(map,key)?map[key]:fallback;}
    function auditRows(list,isRelease){
      if(!Array.isArray(list)||!list.length)return '<li class="ord-muted">沒有可顯示的紀錄。</li>';
      return list.slice(0,40).map(r=>{
        const date=new Date(r?.at), valid=Number.isFinite(date.getTime());
        const provider=auditLabel(providerSlots,r?.provider,'未指定方式');
        const action=auditLabel(auditKinds,r?.action,'測試檢查');
        const result=auditLabel(auditResults,r?.outcome,'未提供');
        const text=r?.reasonText||r?.evidence||(r?.outcome==='failed'?'檢查未完成，無法判定商戶是否連線。':'');
        const device=auditLabel(deviceNames,r?.device,'未提供'),browser=auditLabel(browserNames,r?.browser,'未提供');
        return '<li style="padding:.55rem 0;border-bottom:1px solid #b3bac366"><strong>'+safe(provider)+' · '+safe(action)+' · '+safe(result)+'</strong>'+
          '<div>'+safe(valid?auditTime.format(date)+(isRelease?'（約）':''):'時間未提供')+' · '+(isRelease?'測試站版本驗收':'測試站／本工作階段')+'</div>'+
          '<div>發起裝置：'+safe(device)+'／'+safe(browser)+'；付款確認裝置：未提供</div>'+
          (text?'<div>'+safe(String(text).slice(0,240))+'</div>':'')+'</li>';
      }).join('');
    }
    async function loadStagePaymentAudit(){
      if(!stageSite)return;
      const target=document.getElementById('ord-stage-audit-results');
      if(!target)return;
      if(auditLoading?.target===target){await auditLoading.promise;return;}
      const promise=(async()=>{
       target.setAttribute('aria-busy','true');
       try{
        const snap=await stageSettingsRequest('/audit');
        if(snap?.stage!==true||!Array.isArray(snap.release)||!Array.isArray(snap.session))throw Error();
        if(!target.isConnected)return;
        target.querySelector('[data-audit-release]').innerHTML=auditRows(snap.release,true);
        target.querySelector('[data-audit-session]').innerHTML=auditRows(snap.session,false);
       }catch{if(target.isConnected)for(const list of target.querySelectorAll('ul'))list.innerHTML='<li>讀取測試紀錄失敗，請重新讀取。</li>';}
       finally{if(target.isConnected)target.removeAttribute('aria-busy');}
      })();
      auditLoading={target,promise};
      try{await promise;}finally{if(auditLoading?.promise===promise)auditLoading=null;}
    }
    function stageAuditContent(open=false){
      return '<details id="ord-stage-audit" class="ord-module"'+(open?' open':'')+'><summary>金流測試紀錄</summary>'+
        '<p class="ord-muted">這裡顯示測試時間、支付方式、步驟、結果與原因。前後端測通不代表商戶 API 已開通。裝置為發起瀏覽器判斷值，不保證精確型號；不記錄完整瀏覽器識別字串。</p>'+
        button('重新讀取測試紀錄','orders.loadStagePaymentAudit();orders.loadStageVisibility()','secondary')+
        '<details class="ma-panel"><summary>永豐一鍵測試結果</summary><ul id="ord-sinopac-test-audit" aria-live="polite"><li>待載入測試紀錄。</li></ul></details>'+
        '<div id="ord-stage-audit-results"><details class="ma-panel"><summary>版本驗收紀錄</summary><ul data-audit-release aria-live="polite"><li>待載入測試紀錄。</li></ul></details><details class="ma-panel"><summary>本工作階段操作</summary><ul data-audit-session aria-live="polite"><li>待載入測試紀錄。</li></ul></details></div></details>';
    }
    function stageFinanceContent(open=false){
      if(!stageSite)return '';
      return '<details id="ord-stage-finance" class="ord-module"'+(open?' open':'')+'><summary>交易與對帳</summary>'+
        '<p>店家日常只看訂單、支付方式、實收金額與狀態；進到明細才核對回執、退款、撥款與發票。</p>'+
        '<p class="ord-muted">目前沒有可對帳的已付款商戶交易。以下僅提供欄位範本，未包含訂單；不能直接提交銀行、支付商或報稅。</p>'+
        '<div class="ord-actions">'+button('銀行／金流欄位 CSV','orders.downloadStageFinanceTemplate(\'bank_psp\')','secondary')+
        button('會計／發票欄位 CSV','orders.downloadStageFinanceTemplate(\'accounting_invoice\')','secondary')+'</div>'+
        '<p id="ord-stage-finance-status" role="status"></p></details>';
    }
    async function downloadStageFinanceTemplate(profile){
      if(!stageSite||!['bank_psp','accounting_invoice'].includes(profile))return;
      const status=document.getElementById('ord-stage-finance-status');
      try{
        const {exportFinanceTemplate}=await import('./payments/finance-records.mjs');
        const content=exportFinanceTemplate(profile);
        if(typeof content!=='string')throw Error();
        const url=URL.createObjectURL(new Blob([content],{type:'text/csv;charset=utf-8'}));
        const link=document.createElement('a');
        link.href=url;link.download=profile==='bank_psp'?'嘉恩咖啡-測試欄位範本-銀行金流.csv':'嘉恩咖啡-測試欄位範本-會計發票.csv';
        document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),3000);
        if(status)status.textContent='已下載欄位範本，不包含實際訂單。';
      }catch{if(status)status.textContent='欄位範本無法下載，請重新整理後再試。';}
    }
    function stageModuleContent(view='all'){
      if(!stageSite)return '';
      if(view==='records'){
        queueMicrotask(()=>{
          if(!document.getElementById('ord-stage-audit'))return;
          void loadWalletSimReport();void loadStagePaymentAudit();void loadStageVisibility();
        });
        return stageAuditContent(true)+walletReportContent(true);
      }
      queueMicrotask(()=>{
        if(!document.getElementById('ord-stage-visibility-modules'))return;
        void loadStageVisibility();void loadStagePaymentSettings();
        if(view==='all'){void loadWalletSimReport();void loadStagePaymentAudit();}
      });
      return visibilityModuleContent(view==='tests')+(view==='all'?walletReportContent()+stageAuditContent():'')+(view==='tests'?'':'<details class="ord-module"><summary>串接與設定</summary><p class="ord-payment-notice">這裡的測試開關只保存此瀏覽器的設定。</p>'+
        '<p id="ord-stage-settings-banner" role="status">'+safe(settingsMessage||'待載入測試設定')+'</p>'+
        button('重新讀取設定','orders.loadStagePaymentSettings()','secondary')+
        '<div id="ord-stage-module-rows">'+paymentModuleRows()+'</div><p class="ord-muted">登入上方的「店家金流設定」可設定 LINE Pay 憑證、查看永豐 Sandbox 狀態及核對前台測試單據。</p></details>');
    }
    function showStageModule(){
      if(!stageSite)return;
      inCheckout=false;
      window.merchantAdmin?.open('payments');
    }
    function renderStageModuleRows(){
      const node=document.getElementById('ord-stage-module-rows');
      if(node)node.innerHTML=paymentModuleRows();
      const banner=document.getElementById('ord-stage-settings-banner');
      if(banner)banner.textContent=settingsMessage;
      renderVisibilityControls();
    }
    async function runStageSettings(message,fn){
      if(!stageSite||settingsBusy)return;
      settingsBusy=true;settingsMessage=message;renderStageModuleRows();
      try{await fn();}finally{settingsBusy=false;renderStageModuleRows();}
    }
    async function loadStagePaymentSettings(){
      return runStageSettings('正在讀取伺服器的測試設定…',async()=>{
        try{providers=readSettings(await stageSettingsRequest());settingsMessage='已從伺服器讀回 6 種測試設定。';}
        catch{providers=null;settingsMessage='讀取失敗，請按「重新讀取設定」。未啟用任何付款。';}
      });
    }
    async function toggleStagePreference(id,enabled){
      if(!providers||!Object.hasOwn(providerSlots,id)||typeof enabled!=='boolean')return;
      await runStageSettings('正在儲存 '+providerSlots[id]+'…',async()=>{
        try{providers=readSettings(await stageSettingsRequest('','PATCH',{id,requestedEnabled:enabled}));settingsMessage=providerSlots[id]+' 已儲存並讀回；未啟用收款。';}
        catch{settingsMessage='設定未確認儲存，請重新讀取。未啟用收款。';}
      });
      void loadStagePaymentAudit();
    }
    async function checkStageProvider(id){
      if(settingsBusy||!providers||!Object.hasOwn(providerSlots,id))return;
      stageProviderDetails=id;delete stageDiagnostics[id];
      await runStageSettings('正在檢查 '+providerSlots[id]+'…',async()=>{
        try{
          const v=await stageSettingsRequest('/check','POST',{id});
          if(v?.id!==id||v.verification!=='unverified'||v.checkoutEnabled!==false)throw Error('invalid_check');
          stageDiagnostics[id]={state:'unconnected',detail:'前後端已連通；商戶 API 尚未開通。'};
          settingsMessage='已完成 '+providerSlots[id]+' 的前後端檢查。';
        }catch{stageDiagnostics[id]={state:'failed',detail:'未能完成後端檢查，不代表支付商拒絕。'};settingsMessage='檢查失敗，未啟用付款。';}
      });
      void loadStagePaymentAudit();
    }
    function showPayment(withCoupon=false) {
      voicePayment=null;voicePaymentRevision++;
      if(stageSite)payChoice='cash';
      const lines = cartLines();
      const summary = '<div class="ord-check-amount"><small>本次模擬付款</small><strong>' + money(cartTotal(lines)) + '</strong><span>' + modeText(state.mode) + (state.mode==='dinein'?' · 桌號 '+safe(formatDineInTable(tableCode())):'') + ' · ' + lines.reduce((sum,l) => sum + l.qty, 0) + ' 份餐點</span></div>'+checkoutCarrierRow();
      const localToppings=stageSite&&lines.some(hasCustomToppingPrices);
      if(localToppings){
        payOutcome='pending';
        openSheet(head('LOCAL ORDER','本機結帳')+'<div class="ord-body">'+summary+
          '<p class="ord-payment-notice">店家設定的加料價格只儲存在此瀏覽器。這筆訂單將留在本機。</p>'+
          button('建立外送訂單','orders.pay()')+button('返回購物袋','orders.showCart()','secondary')+'</div>',false,{inlineCheckout:true});
        return;
      }
      if(stageSite){
        openSheet('<div class="ord-body ord-stage-checkout" data-payment-checkout'+(state.mode==='delivery'?' data-delivery-checkout':'')+(!lines.length?' data-coupon-only':'')+'><div class="ord-check-amount ord-stage-amount">' +
          '<h2>訂單金額</h2><strong>'+money(cartTotal(lines))+'</strong></div><div data-checkout-member-carrier>'+checkoutCarrierRow()+'</div><p class="ord-payment-notice">Sandbox 與站內模擬不會實際扣款。完成後可到「訂單」查詢。</p>'+stagePanel()+'<div id="ord-voice-payment-review"></div>'+button('返回購物袋','orders.showCart()','secondary')+'</div>',false,{inlineCheckout:true});
        const couponNode=document.getElementById('ord-checkout-coupon');
        const carrierNode=document.querySelector('[data-checkout-member-carrier]');
        void window.CoffeeRewards?.loadIdentity().then(()=>{if(carrierNode.isConnected)carrierNode.innerHTML=checkoutCarrierRow();}).catch(()=>{});
        couponLoading=true;
        void loadStageVisibility().then(async()=>{
          if(!visibilityOffline&&couponNode?.isConnected&&['dinein','pickup','delivery'].includes(state.mode)&&canShowStageSimulation('cash'))
            await window.CoffeeCoupons?.mountCheckout(couponNode,merchantStore,cartTotal(lines),stageCartItems(lines).map(item=>{
              const dish=lines.find(line=>line.id===item.id&&line.option===item.option);
              return {id:item.id,option:item.option,label:(dish?.name??item.id)+' · '+[servingOption(item),window.CoffeeDrinkToppings?.servingLabel?.(item.serving),item.toppings?.join('、')].filter(Boolean).join(' · ')};
            }),amount=>{
              const displayed=couponNode.closest('[data-payment-checkout]')?.querySelector('.ord-stage-amount strong');
              if(displayed)displayed.textContent=money(amount);
            },{autoSelect:withCoupon});
        }).finally(()=>{couponLoading=false;});
        return;
      }
      const methods = Object.keys(payNames).filter(id=>!stageSite||id==='cash').map(id => '<button type="button" class="ord-method ' + (payChoice === id ? 'is-on' : '') + '" onclick="orders.choosePay(\'' + id + '\')" aria-label="' + safe(payNames[id]+'：'+payHints[id]) + '" aria-pressed="' + (payChoice === id) + '"><span class="ord-method-logo">' + checkoutLogo(id) + '</span><small>' + payHints[id] + '</small><i>' + (payChoice === id ? icon('check',14) : '') + '</i></button>').join('');
      const outcomes = [['pending','建立待確認單'],['cancel','取消訂單']].map(([id,label]) => '<button type="button" class="' + (payOutcome === id ? 'is-on' : '') + '" onclick="orders.chooseOutcome(\'' + id + '\')" aria-pressed="' + (payOutcome === id) + '">' + label + '</button>').join('');
      openSheet(head('CHECKOUT', stageSite?'測試結帳':'模擬結帳') + '<div class="ord-body">' + summary + stagePanel() + '<div class="ord-section-label">選擇付款方式</div>' + methods + '<div class="ord-field-heading"><b>模擬操作</b><small>本機模擬</small></div><div class="ord-toggle">' + outcomes + '</div><p class="ord-payment-notice" role="status">本機模擬區不會呼叫金流，也不會扣款。</p>'+(localCheckoutPreview?'':'<button type="button" class="ord-link" onclick="orders.showPaymentSettings(true)">金流接口／設定（審查用）</button>')+'<div id="ord-voice-payment-review"></div><div class="ord-actions">' + button('返回購物袋','orders.showCart()','secondary') + button(payChoice === 'cash' ? '建立現金待收款單' : '建立模擬待確認單','orders.pay()') + '</div></div>');
    }
    const stageVoiceMethods = {
      line: { label: 'LINE Pay Sandbox', selector: '#ord-stage-line-pay-button', begin: () => startStageLinePay(true) },
      apple: { label: 'Apple Pay 測試', selector: '[data-stage-preview="apple_pay"]', begin: () => sinopacCaps.apple_pay?startSinopac('apple_pay'):showPaymentPreview('apple_pay') },
      twqr: { label: 'TWQR 測試', selector: '[data-stage-preview="twqr"]', begin: () => firstBankAvailable?startFirstBank():sinopacCaps.twqr?startSinopac('twqr'):showPaymentPreview('twqr') },
      cash: { label: '櫃台現金測試', selector: '#ord-stage-cash-button', begin: createStageCashTicket }
    };
    async function selectVoicePayment(id) {
      let review=document.getElementById('ord-voice-payment-review');
      if(!inCheckout||!review||!document.getElementById('dialog')?.open)return {status:'not_on_payment'};
      const revision=++voicePaymentRevision;
      voicePayment=null;review.replaceChildren();
      const lines=cartLines(),amount=cartTotal(lines);
      if(!lines.length||!validPrices(lines))return {status:'unavailable'};
      const marker=checkoutCartMarker();
      let method=stageSite?(Object.hasOwn(stageVoiceMethods,id)?stageVoiceMethods[id]:null):
       Object.hasOwn(payNames,id)?{label:payNames[id]+'（模擬）',begin:pay}:null;
      if(!method||stageSite&&id==='cash'&&!['pickup','dinein'].includes(state.mode))return {status:'unavailable'};
      if(stageSite){
        if(id==='line')await loadStageLinePay();
        if(revision!==voicePaymentRevision||!review.isConnected||!inCheckout||marker!==checkoutCartMarker())return {status:'not_on_payment'};
        const control=document.querySelector(method.selector);
        if(!control||control.disabled)return {status:'unavailable'};
        if(id==='line')method={...method,label:control.getAttribute('aria-label')};
      }else{
        choosePay(id);
        review=document.getElementById('ord-voice-payment-review');
      }
      if(!review)return {status:'not_on_payment'};
      voicePayment={begin:method.begin,marker};
      review.innerHTML='<div class="ord-payment-notice" role="status">'+amountList('選定付款方式',safe(method.label))+
       amountList('本次金額',money(amount))+'</div>'+button('確認付款方式','orders.confirmVoicePayment(event)','primary','id="ord-voice-payment-confirm"');
      review.scrollIntoView?.({block:'nearest'});
      return {status:'selected',label:method.label,amount};
    }
    function confirmVoicePayment(event) {
      if(!event?.isTrusted||event.currentTarget?.id!=='ord-voice-payment-confirm'||!voicePayment||!inCheckout||
         !document.getElementById('dialog')?.open)return;
      const payment=voicePayment;
      voicePayment=null;
      event.currentTarget.disabled=true;
      if(payment.marker!==checkoutCartMarker()){toast('購物袋內容已有變更，請重新選擇付款方式。');return;}
      return payment.begin();
    }
    function choosePay(id) { if (inCheckout && payNames[id] && (!stageSite||id==='cash')) { payChoice=id; showPayment(); } }
    function chooseOutcome(id) { if (inCheckout && ['cancel','pending'].includes(id)) { payOutcome=id; showPayment(); } }
    function pay() {
      if(!inCheckout)return;
      const lines=cartLines();
      if(stageSite&&state.mode!=='delivery'&&!lines.some(hasCustomToppingPrices))return;
      if (!lines.length) return showCart();
      const unavailable=availabilityIssue(lines);if(unavailable){inCheckout=false;toast(unavailable);return;}
      if (!validPrices(lines)) { inCheckout=false; toast('價格、供應或數量未就緒，無法建立訂單'); return; }
      inCheckout = false;
      if (payOutcome === 'cancel') {
        payOutcome = 'pending';
        openSheet(head('PAYMENT SIMULATOR', '已取消模擬付款') + empty('bag','餐點已留在購物袋','這次沒有建立餐廳訂單，仍可修改餐點或再次結帳。',paymentReturn()));
        return;
      }
      const time = Date.now();
      const number = String(Math.max(0,...state.orders.map(o => Number(o.number) || 0)) + 1).padStart(3,'0');
      const order = { number, time, mode:state.mode, method:payChoice, total:cartTotal(lines), lines:lines.map(({index,...line}) => ({...line,refundedQty:0})), note:(state.checkoutDraft.note || '').trim(), status:payChoice === 'cash' ? 'new' : 'pending', payment:paymentAdapter.request(payChoice), simulation:true, refunds:[] };
      if(state.mode==='pickup'&&state.checkoutDraft.pickup?.branchId)order.pickupBranch={id:state.checkoutDraft.pickup.branchId,name:state.checkoutDraft.pickup.branchName,address:state.checkoutDraft.pickup.branchAddress};
      if(stageSite&&state.mode==='dinein'&&tableCode())order.table=tableCode();
      const carrier=invoiceCarrier();
      if(carrier)order.invoiceCarrier=carrier;
      if (delivery(order)) order.ship = { name:state.checkoutDraft.name, phone:state.checkoutDraft.phone, address:state.checkoutDraft.address };
      if(state.merchantAdmin?.feeConfig){try{order.feeSnapshot=window.ChaoxiAdminCore.feeSnapshot(state.merchantAdmin.feeConfig);}catch{toast('費率設定不正確，訂單未建立，請先檢查管理端設定');return;}}
      order.audit=[{at:new Date(time).toISOString(),type:'created',actor:'本機模擬點餐',from:null,to:order.status}];
      const previousCart=state.cart.slice(),previousDraft={...state.checkoutDraft};
      state.orders.unshift(order);
      state.cart.length = 0;
      state.checkoutDraft = {};
      if(save()===false){state.orders.shift();state.cart.push(...previousCart);state.checkoutDraft=previousDraft;inCheckout=true;toast('本機資料未能寫入，購物袋保留，尚未建立訂單。');showPayment();return;}
      payOutcome='pending';window.dispatchEvent(new CustomEvent('coffee-local-order-saved'));render(); detail(0, true);
      toast(order.status === 'pending' ? '已保存待確認的模擬訂單' : '已建立模擬訂單 #' + number);
    }
    function refreshOrderButton(handler){return '<button type="button" class="ord-btn secondary ord-refresh" onclick="'+handler+'" aria-label="重新讀取訂單" title="重新讀取訂單"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.35 5.65"/><path d="M20 4v7h-7"/></svg></button><span class="ord-refresh-status" data-order-refresh-status role="status" aria-live="polite"></span>';}
    function stageHistoryContent(merchant=false,{dineInOnly=false,deliveryOnly=false,pickupOnly=false,initialMode='all',initialStatus='all'}={}){
      if(!merchant&&(linkedTable||state.mode==='dinein'))
        return '<section class="ord-stage-history" aria-label="店內訂單"><h2>店內訂單</h2>'+
          (tableCode()?'<p>目前桌號 '+safe(formatDineInTable(tableCode()))+'</p>':'')+
          refreshOrderButton('orders.loadStageOrderHistory()')+
          '<div data-cash-outbox>'+outboxMarkup(false)+'</div>'+
          '<div id="ord-customer-stage-history" aria-live="polite">正在讀取訂單…</div></section>';
      const id=merchant?'ord-merchant-stage-history':'ord-customer-stage-history';
      const title=dineInOnly?'內用訂單':deliveryOnly?'外送訂單':pickupOnly?'自取訂單':'訂單紀錄';
      const orderFilters=merchant&&!dineInOnly&&!deliveryOnly&&!pickupOnly?'<div class="ord-history-filters" role="group" aria-label="訂單篩選">'+
        '<label>付款方式 <select data-history-payment onchange="orders.loadStageOrderHistory(true)"><option value="all">全部付款</option><option value="cash">現金</option><option value="electronic">電子支付（全部）</option>'+
        Object.entries(walletMethods).map(([id,label])=>'<option value="'+safe(id)+'">'+safe(label)+'</option>').join('')+'</select></label>'+
        '<label>用餐方式 <select data-history-mode onchange="orders.loadStageOrderHistory(true)">'+[['all','全部方式'],['dinein','內用'],['pickup','自取'],['delivery','外送']].map(([id,label])=>'<option value="'+id+'"'+(initialMode===id?' selected':'')+'>'+label+'</option>').join('')+'</select></label>'+
        '<label>付款狀態 <select data-history-status onchange="orders.loadStageOrderHistory(true)">'+[['counter_pending','櫃臺待收款'],['all','全部付款狀態'],['payment_pending','電子支付待確認'],['refunds','退款／退刷'],['payment_issues','付款異常／建單失敗'],['canceled','已取消／逾期']].map(([id,label])=>'<option value="'+id+'"'+(initialStatus===id?' selected':'')+'>'+label+'</option>').join('')+'</select></label>'+ 
        '<label>製餐／取餐進度 <select data-history-progress onchange="orders.loadStageOrderHistory(true)">'+[['all','全部進度'],['waiting_acceptance','等待接單'],['accepted','已接單'],['preparing','製餐中'],['ready','備餐完成'],['picked_up','已取餐']].map(([id,label])=>'<option value="'+id+'">'+label+'</option>').join('')+'</select></label>'+refreshOrderButton('orders.loadStageOrderHistory(true)')+'</div>':'';
      return '<section class="ord-stage-history'+(merchant?' ma-panel':'')+'" aria-label="'+title+'">'+
        (merchant?(dineInOnly||deliveryOnly||pickupOnly?'<div class="ord-cash-heading"><h2>'+title+'</h2>'+refreshOrderButton('orders.loadStageOrderHistory(true)')+'</div>':''):'<h2>'+title+'</h2><p class="ord-muted">現金及站內模擬近期查詢為 30 天；舊紀錄保留於店家歷史。支付商 Sandbox 紀錄保留 24 小時。</p>')+
        (merchant?'<p role="status"></p>':
          '<label>訂單日期 <select data-customer-order-date onchange="orders.loadStageOrderHistory()"><option value="all">全部</option><option value="today">今日</option></select></label> ')+
        (merchant?'':refreshOrderButton('orders.loadStageOrderHistory()'))+
        orderFilters+
        '<div data-cash-outbox'+(merchant?' data-merchant':'')+'>'+outboxMarkup(merchant)+'</div>'+
        '<div id="'+id+'"'+(dineInOnly?' data-history-dine-in':deliveryOnly?' data-history-delivery':pickupOnly?' data-history-pickup':'')+' aria-live="polite">正在讀取訂單…</div></section>';
    }
    const electronicStates={line_pay_sandbox:linePayStates,sinopac_sandbox:sinopacStates,first_bank_sandbox:firstBankStates,
      ecpay_twqr_sandbox:{awaiting_provider:'等待綠界付款通知',paid:'綠界付款已確認',provider_rejected:'綠界付款失敗'}};
    const electronicLabels={line_pay_sandbox:'LINE Pay Sandbox',sinopac_sandbox:'永豐 Sandbox',first_bank_sandbox:'第一銀行 Sandbox',ecpay_twqr_sandbox:'綠界 TWQR Sandbox'};
    function validElectronicHistory(o){
      const validId=o?.source==='line_pay_sandbox'&&o.method==='line_pay'&&linePayId(o.orderId)||
        o?.source==='sinopac_sandbox'&&(['twqr','apple_pay'].includes(o.method)||Object.hasOwn(sinopacTestMethods,o.method))&&sinopacOrderId(o.orderId)||
        o?.source==='first_bank_sandbox'&&o.method==='twqr'&&firstBankId(o.orderId)||
        o?.source==='ecpay_twqr_sandbox'&&o.method==='twqr'&&ecpayOrderId(o.orderId);
      return validId&&Number.isSafeInteger(o.amount)&&o.amount>0&&Array.isArray(o.items)&&
        (Object.hasOwn(electronicStates[o.source],o.status)||['creating','request_lost'].includes(o.status));
    }
    function matchesHistoryStatus({o,kind},filter){
      if(filter==='all')return true;
      if(filter==='counter_pending')return o.source==='cash_test'&&o.status==='counter_pending';
      if(filter==='payment_pending')return kind==='electronic'&&['pending','authorized','creating','awaiting_provider'].includes(o.status)||kind==='wallet'&&o.status==='simulation_pending';
      if(filter==='refunds')return ['refund_pending','refund_review','refunded'].includes(o.status);
      if(filter==='payment_issues')return ['failed','provider_rejected','request_failed','request_lost','simulation_failure','amount_mismatch'].includes(o.status);
      if(filter==='canceled')return ['canceled','expired','simulation_cancel'].includes(o.status);
      return false;
    }
    function matchesHistoryProgress({o,kind},filter){
      if(filter==='all')return true;
      const step={waiting_acceptance:0,accepted:1,preparing:2,ready:3,picked_up:4}[filter];
      return step!==undefined&&
        (kind==='cash'&&o.status==='kitchen_queued'||kind==='electronic'&&['verified','paid'].includes(o.status))&&
        (o.kitchenStep??0)===step;
    }
    function stageHistoryRow(o,kind,allStore){
      if(kind==='local'||kind==='archived'){
        const mode=o.fulfillment?.mode==='dinein'?'內用':o.fulfillment?.mode==='delivery'?'外送':'自取';
        const method=o.method==='cash'?'現金':stageSimulationMethods[o.method]||walletMethods[o.method]||o.method||'付款方式待確認';
        const amount=Number.isSafeInteger(o.amount)?money(o.amount):'金額待確認';
        const status=kind==='local'?'本機模擬 · '+({pending:'待確認',new:'待接單',accepted:'已接單',preparing:'製餐中',ready:'備餐完成',done:'已完成',canceled:'已取消',refunded:'已退款'}[o.status]||o.status):'測試紀錄 · '+(o.status||'待確認');
        return '<details class="ord-stage-history-row" data-fulfillment="'+safe(o.fulfillment?.mode||'pickup')+'" data-order-id="'+safe(o.orderId)+'" style="margin-top:.5rem;padding:.65rem;border:1px solid #b3bac366;border-radius:.55rem">'+
          '<summary><span class="ord-history-id">訂單 #'+safe(o.ticket||o.orderId)+'</span><span class="ord-history-method">'+mode+' · '+safe(method)+'</span><strong class="ord-history-amount">'+amount+'</strong><span class="ord-history-status">'+safe(status)+'</span><time class="ord-history-time" datetime="'+safe(o.createdAt||'')+'">下單時間 '+safe(dateText(o.createdAt))+'</time></summary>'+
          '<div class="ord-stage-history-receipt">'+amountList('訂單編號',safe(o.orderId))+amountList('付款方式',safe(method))+amountList('付款狀態',safe(status))+amountList('金額',amount)+'</div></details>';
      }
      const cash=kind==='cash';
      const electronic=kind==='electronic';
      const method=cash?'現金':o.source==='ecpay_twqr_sandbox'?'綠界 TWQR':
        o.source==='first_bank_sandbox'?'第一銀行 TWQR':o.source==='sinopac_sandbox'&&o.method==='twqr'?'永豐 TWQR':
        stageSimulationMethods[o.method]||walletMethods[o.method];
      const paid=electronic&&['verified','paid'].includes(o.status);
      const status=cash?cashProgress(o):paid?
        '付款已確認 · '+kitchenProgress(o.kitchenStep??0,stageLabels[o.kitchenStep??0]||'製餐中'):
        safe(electronic?(electronicStates[o.source][o.status]||
        (o.status==='creating'?'建單中':'未取得付款連結')):walletStates[o.status]);
      const progress=cash?'<span data-cash-live-order="'+safe(o.orderId)+'">'+status+'</span>':status;
      const items=Array.isArray(o.items)?o.items:[];
      const queryMethods={line_pay_sandbox:'showLinePayResult',sinopac_sandbox:'showSinopacResult',first_bank_sandbox:'showFirstBankResult'};
      const query=electronic&&!allStore&&(o.status==='pending'||
        o.source==='sinopac_sandbox'&&['authorized','request_failed'].includes(o.status))?
        button('查詢付款結果',"orders."+queryMethods[o.source]+"('"+safe(o.orderId)+"')",'secondary'):'';
      const mode=o.fulfillment?.mode==='dinein'?'內用':o.fulfillment?.mode==='delivery'?'外送':'自取';
      const acceptedAt=(cash&&o.status==='kitchen_queued'||paid)?
        (o.confirmedAt||o.verifiedAt||o.transactionAt):null;
      const timeLabel=acceptedAt?'接單時間':'下單時間';
      return '<details class="ord-stage-history-row" data-fulfillment="'+(o.fulfillment?.mode==='delivery'?'delivery':o.fulfillment?.mode==='dinein'?'dinein':'pickup')+'" data-order-id="'+safe(o.orderId)+'" style="margin-top:.5rem;padding:.65rem;border:1px solid #b3bac366;border-radius:.55rem">'+
        '<summary><span class="ord-history-id">訂單 #'+safe(o.ticket||o.orderId)+'</span><span class="ord-history-method">'+mode+' · '+safe(method)+'</span><strong class="ord-history-amount">'+money(o.amount)+'</strong><span class="ord-history-status">'+progress+'</span><time class="ord-history-time" datetime="'+safe(acceptedAt||o.createdAt||'')+'">'+timeLabel+' '+safe(dateText(acceptedAt||o.createdAt))+'</time></summary>'+
        '<div class="ord-stage-history-receipt"><p><strong>訂單憑據</strong> · 未實際扣款</p>'+
        fulfillmentRow(o)+amountList('訂單編號',safe(o.orderId))+
        (cash?amountList('櫃台取號',safe(o.ticket)):electronic?
          amountList('來源',safe(electronicLabels[o.source]))+(o.transactionId?amountList('交易編號',safe(o.transactionId)):''):
          (o.attemptId?amountList('付款嘗試編號',safe(o.attemptId)):''))+
        amountList('訂單建立時間',safe(dateText(o.createdAt)))+
        (o.completedAt||o.confirmedAt||o.verifiedAt||o.transactionAt?
          amountList('交易結果時間',safe(dateText(o.completedAt||o.confirmedAt||o.verifiedAt||o.transactionAt))):'')+
        (Number.isSafeInteger(o.refundAmount)&&o.refundAmount>0?amountList('退款金額',money(o.refundAmount)):'')+
        (o.refundedAt?amountList('退款時間',safe(dateText(o.refundedAt))):'')+
        amountList('付款方式',safe(method))+amountList('金額',money(o.amount))+
        (electronic?amountList('付款狀態',safe(electronicStates[o.source][o.status]||o.status)):'')+amountList('訂單狀態',progress)+
        (o.note?amountList('訂單備註',safe(o.note)):'')+
        (items.length?'<p>'+cashRowsText(items)+'</p>':'')+query+'</div></details>';
    }
    async function electronicHistory(){
      const response=await fetch('/api/payments/electronic-history',{cache:'no-store',credentials:'same-origin',signal:AbortSignal.timeout(8000)});
      const data=await response.json();
      if(!response.ok||data.stage!==true||!Array.isArray(data.orders))throw Error();
      return data.orders.filter(validElectronicHistory).map(o=>({o,kind:'electronic'}));
    }
    async function allStoreHistory(){
      const receipts=[];let before='',pages=0;
      do{
        const params=new URLSearchParams({view:'receipts',range:'archive'});if(before)params.set('before',before);
        const response=await fetch('/api/payments/onboarding?'+params,{cache:'no-store',credentials:'same-origin',
          signal:AbortSignal.timeout(20000),headers:{'X-Merchant-Store':merchantStore}});
        if(!response.ok)throw Error(response.status===401?'cash_access_denied':'history_unavailable');
        const data=await response.json();if(!Array.isArray(data.receipts))throw Error();
        receipts.push(...data.receipts);if(++pages>1000||data.next===before&&before)throw Error('history_unavailable');
        before=data.next||'';
      }while(before);
      let local=[];localHistorySyncError=false;
      try{local=await window.merchantAdmin?.syncLocalReportOrders?.()||[];}catch{localHistorySyncError=true;}
      const seen=new Set();
      return [...receipts,...local.map(row=>({orderId:row.id,source:'local_report',method:row.method,status:row.status,amount:row.totalCents/100,
        createdAt:new Date(row.time).toISOString(),items:row.lines.map(line=>({label:line.name,quantity:line.qty,unitTwd:line.unitCents/100})),fulfillmentMode:row.mode}))].flatMap(row=>{
        if(!row?.orderId||seen.has(row.orderId))return [];seen.add(row.orderId);
        const o={...row,fulfillment:row.fulfillment?.mode==='delivery'?row.fulfillment:
          {mode:row.fulfillmentMode||'pickup',...(row.table?{table:row.table}:{})}};
        if(o.source==='local_report')return [{o,kind:'local'}];
        if(o.source==='cash_test'&&validCashOrder(o))return [{o,kind:'cash'}];
        if(o.source==='simulation'&&Object.hasOwn(walletMethods,o.method)&&Object.hasOwn(walletStates,o.status))return [{o,kind:'wallet'}];
        if(validElectronicHistory(o))return [{o,kind:'electronic'}];
        return [{o,kind:'archived'}];
      });
    }
    function watchCashProgress(){
      clearTimeout(cashStatusTimer);
      const dialog=document.getElementById('dialog');
      if(!dialog?.open||dialog.querySelector('#ord-customer-stage-history')||!dialog.querySelector('[data-cash-live-order]'))return;
      cashStatusTimer=setTimeout(async()=>{
        if(dialog.open&&!document.hidden){
          const nodes=[...dialog.querySelectorAll('[data-cash-live-order]')];
          try{
            const {orders}=await cashApi();
            const latest=new Map(orders.filter(validCashOrder).map(order=>[order.orderId,order]));
            for(const node of nodes){
              const order=latest.get(node.dataset.cashLiveOrder);
              if(node.isConnected&&order)node.innerHTML=cashProgress(order);
            }
          }catch{/* Keep the last confirmed status until the next read. */}
        }
        watchCashProgress();
      },6000);
    }
    const stageHistoryReads=new WeakMap();
    const lastHistory=new WeakMap();
    const stageHistoryTimers=new WeakMap();
    const stageHistoryMarkup=new WeakMap();
    const stageHistoryView=new WeakMap();
    const latestOrderGuards=new WeakSet();
    let localHistorySyncError=false;
    async function loadStageOrderHistory(merchant=false,{background=false}={}){
      if(!stageSite)return;
      const target=document.getElementById(merchant?'ord-merchant-stage-history':'ord-customer-stage-history');
      if(!target||target.closest('[hidden], dialog:not([open])'))return;
      clearTimeout(stageHistoryTimers.get(target));
      const schedule=(delay=15000)=>stageHistoryTimers.set(target,setTimeout(()=>{
        if(target.isConnected&&!target.closest('[hidden], dialog:not([open])'))void loadStageOrderHistory(merchant,{background:true});
      },delay));
      if(background&&(document.hidden||navigator.onLine===false)){schedule(60000);return;}
      const ticket={};stageHistoryReads.set(target,ticket);
      const refreshStatus=target.parentElement.querySelector('[data-order-refresh-status]');
      if(!background){
        target.setAttribute('aria-busy','true');
        if(refreshStatus)refreshStatus.textContent='重讀中…';
      }
      const signedIn=merchant&&merchantSignedIn();
      if(!signedIn)localHistorySyncError=false;
      const entries=await Promise.allSettled(signedIn?[allStoreHistory()]:[
        cashApi().then(d=>{if(!Array.isArray(d.orders)||d.orders.some(o=>!validCashOrder(o)))throw Error();return d.orders.map(o=>({o,kind:'cash'}));}),
        walletApi('?include=all').then(d=>{if(!Array.isArray(d.orders)||d.orders.some(o=>!validWallet(o)))throw Error();return d.orders.map(o=>({o,kind:'wallet'}));}),
        electronicHistory()
      ]);
      if(!target.isConnected||stageHistoryReads.get(target)!==ticket)return;
      const orderTime=({o:{createdAt}})=>new Date(createdAt??NaN).getTime()||0;
      const todayOnly=!merchant&&target.parentElement.querySelector('[data-customer-order-date]')?.value==='today';
      const taipeiDate=new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',dateStyle:'short'});
      const today=taipeiDate.format(Date.now());
      const dineIn=!merchant&&(linkedTable||state.mode==='dinein');
      const paymentFilter=merchant?target.parentElement.querySelector('[data-history-payment]')?.value||'all':'all';
      const modeFilter=merchant?target.parentElement.querySelector('[data-history-mode]')?.value||'all':'all';
      const statusFilter=merchant?target.parentElement.querySelector('[data-history-status]')?.value||'all':'all';
      const progressFilter=merchant?target.parentElement.querySelector('[data-history-progress]')?.value||'all':'all';
      const openLatest=merchant&&!target.hasAttribute('data-history-dine-in')&&!target.hasAttribute('data-history-delivery')&&!target.hasAttribute('data-history-pickup');
      if(openLatest&&!latestOrderGuards.has(target)){
        latestOrderGuards.add(target);
        target.addEventListener('toggle',event=>{
          const first=target.querySelector('details[data-order-id]');
          if(event.target===first&&!first.open)first.open=true;
        },true);
      }
      const visit=dineIn?getDineInVisit?.():null;
      let cached=lastHistory.get(target);
      if(!cached||cached.signedIn!==signedIn)cached={signedIn,groups:[],timestamps:[],failures:0};
      const denied=signedIn&&entries[0].reason?.message==='cash_access_denied';
      if(denied){cached.groups=[];cached.timestamps=[];}
      else entries.forEach((r,index)=>{if(r.status==='fulfilled'){cached.groups[index]=r.value;cached.timestamps[index]=Date.now();}});
      cached.failures=entries.some(r=>r.status==='rejected')?cached.failures+1:0;
      lastHistory.set(target,cached);
      const stale=entries.some((r,index)=>r.status==='rejected'&&cached.groups[index]);
      const lastConfirmed=cached.timestamps.filter(Boolean).reduce((oldest,t)=>Math.min(oldest,t),Infinity);
      const scopedRows=cached.groups.flatMap(v=>v||[])
        .filter(entry=>{
          if(merchant)return (!target.hasAttribute('data-history-dine-in')||entry.o.fulfillment?.mode==='dinein')&&
            (!target.hasAttribute('data-history-delivery')||entry.o.fulfillment?.mode==='delivery')&&
            (!target.hasAttribute('data-history-pickup')||(entry.o.fulfillment?.mode||'pickup')==='pickup');
          const {fulfillment}=entry.o;
          if(!dineIn)return fulfillment?.mode!=='dinein';
          if(fulfillment?.mode!=='dinein')return false;
          if(visit?.startedAt>0)return visit.tables.includes(fulfillment.table)&&orderTime(entry)>=visit.startedAt;
          return fulfillment.table===tableCode()&&taipeiDate.format(orderTime(entry))===today;
        })
        .filter(entry=>!todayOnly||taipeiDate.format(orderTime(entry))===today);
      const rows=scopedRows
        .filter(({o,kind})=>paymentFilter==='all'||paymentFilter==='cash'&&o.method==='cash'||paymentFilter==='electronic'&&o.method!=='cash'||o.method===paymentFilter)
        .filter(({o})=>modeFilter==='all'||(o.fulfillment?.mode||'pickup')===modeFilter)
        .filter(entry=>matchesHistoryStatus(entry,statusFilter))
        .filter(entry=>matchesHistoryProgress(entry,progressFilter))
        .sort((a,b)=>orderTime(b)-orderTime(a));
      // Existing tabs had no visit start. Recover only the latest same-day order for their selected table.
      if(dineIn&&!visit?.startedAt)rows.splice(1);
      const authFailed=signedIn&&entries[0].reason?.message==='cash_access_denied';
      if(authFailed)merchantSession()?.invalidate(merchantStore);
      const failed=entries.map((v,i)=>v.status==='rejected'?(signedIn?'全店':['現金','站內模擬','支付商 Sandbox'][i]):'').filter(Boolean);
      const countText=openLatest?'全部訂單 '+scopedRows.length+' 筆 · 目前顯示 '+rows.length+' 筆':(todayOnly?'今日 ':'')+rows.length+' 筆訂單';
      const markup=(stale?'<p role="status">雲端暫時無法完整讀取，保留上次已確認資料'+(Number.isFinite(lastConfirmed)?'（'+dateText(lastConfirmed)+'）':'')+'，不是即時數據。</p>':'')+(localHistorySyncError?'<p role="status">跨裝置本機訂單暫時未同步，請重新讀取。</p>':'')+
        (failed.length?'<p role="status">尚未讀到'+failed.join('與')+'訂單。請按「重新讀取訂單」。</p>':'')+
        (authFailed?'<p role="status">店家登入已失效，請重新登入。</p>':'')+
        (openLatest||rows.length?'<p>'+countText+'</p>':'')+
        (rows.length?rows.map(({o,kind})=>stageHistoryRow(o,kind,signedIn)).join(''):
          (failed.length?'':(dineIn?'<p>本次用餐還沒有已送出的訂單。</p>':todayOnly?'<p>今天還沒有訂單。</p>':merchant&&(statusFilter!=='all'||progressFilter!=='all')?'<p>目前沒有符合狀態篩選的訂單。</p>':'<p>目前還沒有訂單。</p>')));
      if(stageHistoryMarkup.get(target)!==markup){
        const opened=new Set([...target.querySelectorAll('details[open]')].map(row=>row.dataset.orderId));
        const focused=document.activeElement;
        const focusedRow=target.contains(focused)&&focused.closest('details[data-order-id]');
        const focusIndex=focusedRow?[...focusedRow.querySelectorAll('summary, button')].indexOf(focused):-1;
        target.innerHTML=markup;
        stageHistoryMarkup.set(target,markup);
        for(const row of target.querySelectorAll('details[data-order-id]')){
          row.open=opened.has(row.dataset.orderId);
          if(focusedRow&&focusedRow.dataset.orderId===row.dataset.orderId)row.querySelectorAll('summary, button')[focusIndex]?.focus({preventScroll:true});
        }
      }
      if(openLatest){
        const viewKey=paymentFilter+'|'+modeFilter+'|'+statusFilter+'|'+progressFilter+'|'+(rows[0]?.o.orderId||'');
        const changed=stageHistoryView.get(target)!==viewKey;
        const first=target.querySelector('details[data-order-id]');
        for(const row of target.querySelectorAll('details[data-order-id]')){
          if(changed)row.open=row===first;
          else if(row===first)row.open=true;
        }
        stageHistoryView.set(target,viewKey);
      }
      target.removeAttribute('aria-busy');
      if(!background&&refreshStatus)refreshStatus.textContent=failed.length?'部分訂單讀取失敗，請再試一次':'已重讀訂單';
      schedule(cached.failures?Math.min(300000,15000*2**Math.min(cached.failures,4)):15000);
      if(!merchant)watchCashProgress();
    }
    function showOrders() {
      inCheckout = false;
      const dineIn=stageSite&&(linkedTable||state.mode==='dinein');
      const visit=dineIn?getDineInVisit?.():null;
      const visibleLocalOrder=order=>{
        if(!stageSite)return true;
        if(!dineIn)return order.mode!=='dinein'||!order.table;
        if(order.mode!=='dinein'||!order.table)return false;
        return visit?.startedAt>0?visit.tables.includes(order.table)&&order.time>=visit.startedAt:order.table===tableCode();
      };
      const rows = state.orders.map((order,i) => !visibleLocalOrder(order)?'':'<button type="button" class="ord-order-row" onclick="orders.detail(' + i + ')"><div><small>訂單 #' + safe(order.number) + ' · ' + modeText(order.mode) + '</small><h3>' + safe(order.lines.map(l => l.name).join('、')) + '</h3><span>' + dateText(order.time) + ' · ' + money(order.total) + '</span><small>' + paymentLabel(order) + '</small></div><div><b class="ord-pill">' + orderTitle(order) + '</b>' + icon('chevron',14) + '</div></button>').join('');
      const markup=(stageSite?'':head('ORDER HISTORY', '訂單')) + (stageSite?'<div class="ord-body">'+
        (rows||!dineIn?'<section aria-label="外送訂單"><h2>外送訂單</h2>'+rows+
        (!dineIn?button('查看進度','orders.showDeliveryDemo()','secondary'):'')+'</section>':'')+
        stageHistoryContent()+'</div>':(rows ? '<div class="ord-body">' + rows + '</div>' : empty('receipt','還沒有模擬訂單','建立模擬訂單後，就能在這裡追蹤進度。',button('前往點餐','orders.close()'))));
      if(stageSite&&window.showCoffeeOrdersPage)window.showCoffeeOrdersPage(markup);
      else{openSheet(markup);document.getElementById('dialog').classList.add('orders-panel');if(!dineIn)window.showCoffeeSheetNav?.('receipt');}
      if(stageSite)void loadStageOrderHistory();
    }
    if(stageSite){
      document.addEventListener('visibilitychange',()=>{
        const target=document.getElementById('ord-customer-stage-history');
        if(!document.hidden&&target?.closest('dialog')?.open)void loadStageOrderHistory();
      });
    }
    function refundSum(order) {
      return (order.refunds || []).filter(r => r.state === 'approved').reduce((sum,r) => sum+r.amount,0);
    }
    function deliveryPanel(order,demo){
      const step=deliverySteps.findIndex(({states})=>states.includes(order.status));
      const firstLabel={pending:'等待付款',new:'等待接單',accepted:'店家已接單'}[order.status];
      const timeline=step<0?'':'<ol class="ord-delivery-progress" aria-label="外送進度">'+
        deliverySteps.map(({label,icon:glyph},index)=>'<li'+(index===step?' aria-current="step"':'')+
          (index<step?' data-complete':'')+'><span aria-hidden="true">'+icon(index<step?'check':glyph,18)+
          '</span><b>'+(index===0&&firstLabel?firstLabel:label)+'</b></li>').join('')+'</ol>';
      const courier=window.ChaoxiAdminCore.courierContact(order.courier??{name:order.courierName,phone:order.courierPhone});
      const canContact=step>=0&&step<deliverySteps.length-1&&order.status!=='pending'&&courier.phone&&courier.name;
      const actions=canContact?'<div class="ord-courier-actions">'+
        '<a class="btn secondary" href="tel:'+safe(courier.phone)+'" aria-label="致電外送員">'+icon('phone',18)+'致電</a>'+
        '<a class="btn secondary" href="sms:'+safe(courier.phone)+'" aria-label="傳訊息給外送員">'+icon('message',18)+'訊息</a></div>':
        demo&&step<deliverySteps.length-1?'<div class="ord-courier-actions"><button type="button" class="btn secondary" disabled>致電</button>'+
        '<button type="button" class="btn secondary" disabled>訊息</button></div>':'';
      const readyTime=step===0&&order.status!=='pending'&&Number.isFinite(order.prepReadyAt)?
        '<p class="ord-delivery-time">預計備餐完成 '+safe(dateText(order.prepReadyAt))+'</p>':'';
      const caption=order.status==='done'?'配送已完成':courier.name?(demo?'外送員位置僅供參考 · 聯絡功能需有指派電話':'外送員'):'尚未指派外送員';
      const mapPreview='';
      return '<section class="ord-delivery-panel" aria-label="外送追蹤">'+
        (demo?'<p class="ord-delivery-demo-label">外送進度</p>':'')+
        '<h3>'+safe(orderTitle(order))+'</h3>'+readyTime+timeline+
        '<div class="ord-courier-card"><span class="ord-courier-avatar" aria-hidden="true">'+icon('user',24)+
        (courier.avatar?'<img src="'+safe(courier.avatar)+'" alt="" referrerpolicy="no-referrer" onerror="this.remove()">':'')+
        '</span><div class="ord-courier-copy">'+(courier.name?'<strong>'+safe(courier.name)+'</strong>':'')+
        '<small>'+caption+'</small></div>'+actions+'</div>'+mapPreview+'</section>';
    }
    let deliveryMapDispose;
    function closeDeliveryProgress(){
      deliveryMapDispose?.();deliveryMapDispose=undefined;
      document.getElementById('coffee-delivery-page')?.remove();
      document.getElementById('coffee-courier-demo')?.remove();
    }
    function showDeliveryDemo(){
      if(!stageSite)return;
      closeDeliveryProgress();
      document.getElementById('coffee-orders-page')?.remove();
      closeSheet();
      const latest=state.orders.find(order=>delivery(order));
      const page=document.createElement('section');
      page.id='coffee-delivery-page';page.setAttribute('aria-label','外送進度');
      page.innerHTML='<div class="ord-delivery-customer"><div class="coffee-mini-map-canvas" data-delivery-courier-map role="img" aria-label="外送員最新位置地圖"></div><section class="ord-delivery-map-card" aria-label="外送訂單狀態"><h2>外送訂單</h2><p data-delivery-order>'+ 
        (latest?'訂單 #'+safe(latest.number)+' · '+safe(orderTitle(latest)):'目前沒有進行中的外送訂單')+
        '</p><p class="ord-delivery-map-note">這裡是顧客查看進度的頁面；定位由外送員手機提供。</p><p data-delivery-tracking role="status">尚未指派外送員。</p><button type="button" class="ord-btn secondary" data-courier-link disabled>分享外送員測試連結</button><p data-courier-link-status role="status"></p></section></div>'+ 
        '<header class="ord-delivery-map-header"><button type="button" class="ord-delivery-back" onclick="orders.closeDeliveryProgress();orders.showOrders()" aria-label="返回訂單">←</button><strong>外送進度</strong></header>';
      document.body.append(page);
      let customerMap;
      const shop={latitude:23.012010031491034,longitude:120.18650587140326,kind:'end',label:'嘉恩咖啡'};
      void window.CoffeeStreetMap?.mount(page.querySelector('[data-delivery-courier-map]'),{center:shop,example:true,compact:true,showRadius:false}).then(map=>{
        if(!page.isConnected){map.destroy();return;}
        customerMap=map;map.setNavigation({points:[shop]});
      }).catch(()=>{page.querySelector('[data-delivery-courier-map]')?.classList.add('map-unavailable');});
      deliveryMapDispose=()=>customerMap?.destroy();
      void cashApi().then(({orders})=>{
        const order=orders?.filter(o=>validCashOrder(o)&&o.fulfillment?.mode==='delivery')
          .sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt))[0];
        const label=page.querySelector('[data-delivery-order]');
        if(page.isConnected&&order&&label){
          label.textContent='訂單 #'+(order.ticket||order.orderId)+' · '+(stageLabels[cashStep(order)]||'櫃台待收款');
          const share=page.querySelector('[data-courier-link]');share.disabled=order.status!=='kitchen_queued';
          if(share.disabled)page.querySelector('[data-courier-link-status]').textContent='請先由店家確認現金收款，再指派外送員。';
          share.onclick=async()=>{
            try{
              const response=await fetch('/api/payments/cash/delivery-demo?action=link',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','Origin':location.origin},body:JSON.stringify({orderId:order.orderId})});
              const result=await response.json();if(!response.ok||!result.link)throw Error();
              if(navigator.share)await navigator.share({title:'嘉恩咖啡外送員測試任務',url:result.link});
              else{await navigator.clipboard.writeText(result.link);page.querySelector('[data-courier-link-status]').textContent='已複製外送員連結，可傳給另一支手機。';}
            }catch{page.querySelector('[data-courier-link-status]').textContent='分享未完成，請再試一次。';}
          };
          const updateTracking=async()=>{
            if(!page.isConnected)return;
            try{
              if(share.disabled){const current=await cashApi();if(current.orders?.some(item=>item.orderId===order.orderId&&item.status==='kitchen_queued')){share.disabled=false;page.querySelector('[data-courier-link-status]').textContent='店家已確認收款，可分享外送員連結。';}}
              const response=await fetch('/api/payments/cash/delivery-demo?action=status&orderId='+order.orderId,{credentials:'same-origin',cache:'no-store'});
              if(!response.ok)return;
              const {task}=await response.json();if(!page.isConnected||!task)return;
              const names={assigned:'已指派外送員',picked_up:'已取餐',delivering:'配送中',delivered:'已送達'};
              const target=page.querySelector('[data-delivery-tracking]');target.textContent=(names[task.status]||'外送進度更新中')+' · '+new Date(task.updatedAt).toLocaleTimeString('zh-TW');
              if(Number.isFinite(task.latitude)&&Number.isFinite(task.longitude)){
                customerMap?.setNavigation({points:[{latitude:task.latitude,longitude:task.longitude,kind:'courier',label:'外送員最新位置'},shop]});
                const link=document.createElement('a');link.href='https://www.openstreetmap.org/?mlat='+task.latitude+'&mlon='+task.longitude+'#map=16/'+task.latitude+'/'+task.longitude;link.target='_blank';link.rel='noopener noreferrer';link.textContent='查看外送員最新位置';target.append(' · ',link);
              }
            }catch{}
          };
          void updateTracking();const timer=setInterval(()=>{if(!page.isConnected){clearInterval(timer);return;}void updateTracking();},10000);
        }
      }).catch(()=>{});
    }
    function detail(i, fromCheckout = false, demoOrder) {
      const order = demoOrder??state.orders[i]; if (!order) return showOrders();
      inCheckout = false;
      const stage = stages.indexOf(order.status);
      const counter = '<div class="ord-ticket"><small>' + (order.status === 'pending' ? '待確認單號' : delivery(order) ? '外送單號' : '取餐號碼') + '</small><strong>#' + safe(order.number) + '</strong><span class="ord-pill">' + orderTitle(order) + '</span></div>';
      const progress=delivery(order)?deliveryPanel(order,Boolean(demoOrder)):
        stage<0?'':'<ol class="ord-progress">'+stageLabels.map((label,j)=>'<li class="'+(j<=stage?'past':'')+'" '+
          (j===stage?'aria-current="step"':'')+'><i></i>'+label+'</li>').join('')+'</ol>';
      const lines = order.lines.map(l => '<div class="ord-receipt-row"><div><b>' + safe(l.name) + '</b>' + lineNote(l) + (l.refundedQty ? '<small>已退款 ' + l.refundedQty + ' 份</small>' : '') + '</div><span>×' + l.qty + '</span><strong>' + money(l.price*l.qty) + '</strong></div>').join('');
      const history = (order.refunds || []).map(r => '<div class="ord-refund"><span>' + ({requested:'退款申請中',approved:'已模擬退款',denied:'退款申請未通過'})[r.state] + '</span><b>' + money(r.amount) + '</b><small>' + safe(r.label) + '</small></div>').join('');
      let actions = '';
      if (order.status === 'pending') {
        actions = '<p class="ord-payment-notice">金流未接通，尚未收款，也不會送至店家製作。不能以本機設定或測試按鈕改成已付款。</p>' + button('取消待確認單','orders.resolvePending(' + i + ',false)','secondary');
      } else if (stage >= 0 && paymentAdapter.inspect(order.method).canCollect && !order.refunds.some(r=>r.state==='requested') && refundSum(order)<order.total) {
        actions = button('申請模擬退款','orders.requestSheet(' + i + ')','secondary');
      }
      openSheet(head('ORDER DETAILS', '訂單明細') + '<div class="ord-body">' + counter + progress + orderMeta(order) + lines + carrierRow(order.invoiceCarrier) + amountList('付款方式',safe(payNames[order.method] || '舊版模擬方式')) + '<p class="ord-payment-notice">' + paymentLabel(order) + '</p>' + amountList('訂單金額',money(order.total)) + (history ? history + amountList('已退金額',money(refundSum(order))) : '') + (order.note ? '<p class="ord-note">備註 · '+safe(order.note)+'</p>':'') + (order.ship ? '<p class="ord-note">外送 · '+safe(order.ship.address)+'<br>'+safe(order.ship.name)+' · '+safe(order.ship.phone)+'</p>':'') + actions + (fromCheckout ? paymentReturn() : '') + '<button type="button" class="ord-link ord-back" onclick="orders.showOrders()">查看所有訂單</button></div>');
      const dialog=document.getElementById('dialog');
      dialog.classList.add('orders-panel');
      const courierMap=dialog.querySelector('[data-courier-mini-map]');
      if(courierMap){
        let dispose;
        courierMap.ontoggle=()=>{
          if(courierMap.open){
            courierMap.querySelector('.coffee-mini-map-canvas').hidden=false;
            courierMap.querySelector('[data-mini-map-status]').textContent='參考位置。也可以授權定位，在地圖上查看此手機的位置。';
            courierMap.querySelector('[data-mini-map-locate]').textContent='用此手機即時定位';
            dispose=window.CoffeeNavigation?.courier(courierMap);
          }else{
            dispose?.();
            dispose=undefined;
          }
        };
      }
    }
    function resolvePending(i,success) {
      const o=state.orders[i]; if (!o || o.status !== 'pending') return;
      if (success) { toast('金流未接通，無法驗證收款'); return; }
      const previous=o.status;o.status = 'canceled';
      if(!Array.isArray(o.audit))o.audit=[];o.audit.push({at:new Date().toISOString(),type:'status',actor:'本機模擬點餐',from:previous,to:'canceled'});
      o.payment = { status:'canceled', verified:false };
      redraw(); detail(i); toast('已取消待確認訂單，未收款');
    }
    function requestSheet(i) {
      const o=state.orders[i];
      if (!o || !paymentAdapter.inspect(o.method).canCollect || !stages.includes(o.status) || o.refunds.some(r=>r.state==='requested')) return detail(i);
      const remain=o.total-refundSum(o);
      const options = o.lines.map((l,j)=>l.refundedQty<l.qty ? '<option value="' + j + '">退一份 · ' + safe(l.name) + (l.option?'（'+safe([servingOption(l),window.CoffeeDrinkToppings?.servingLabel?.(l.serving)].filter(Boolean).join(' · '))+'）':'') + ' · ' + money(l.price) + '</option>':'').join('');
      openSheet(head('AFTER SALES', '申請模擬退款') + '<div class="ord-body">' + amountList('訂單 #'+safe(o.number)+' 可退餘額',money(remain)) + '<form class="ord-form" onsubmit="event.preventDefault();orders.submitRefund(' + i + ',this)"><label class="ord-field">退款範圍<select name="scope"><option value="all">退回全部剩餘金額 · ' + money(remain) + '</option>' + options + '</select></label><label class="ord-field">原因<select name="reason"><option>餐點缺貨</option><option>修改訂單</option><option>餐點問題</option><option>其他</option></select></label><p class="ord-muted">送出後可在「店家接單」檢視及處理申請。</p><button class="btn primary ord-btn ord-wide">送出模擬退款申請</button></form><button type="button" class="ord-link ord-back" onclick="orders.detail(' + i + ')">返回訂單</button></div>');
    }
    function submitRefund(i,form) {
      const o=state.orders[i];
      if (!o || !paymentAdapter.inspect(o.method).canCollect || !stages.includes(o.status) || o.refunds.some(r=>r.state==='requested')) return;
      const line = form.elements.scope.value==='all' ? -1 : Number(form.elements.scope.value);
      const l=o.lines[line];
      if (line !== -1 && (!l || l.refundedQty>=l.qty)) return;
      const amount=line===-1 ? o.total-refundSum(o) : l.price;
      if (amount<=0 || amount>o.total-refundSum(o)) return;
      o.refunds.push({line,amount,label:(line===-1?'整筆剩餘金額':l.name+' ×1')+' · '+form.elements.reason.value,state:'requested',time:Date.now()});
      redraw(); detail(i); toast('已送出模擬退款申請');
    }
    function sizeKitchenStack(){const stack=document.querySelector('.kitchen-stack'),last=stack?.lastElementChild;if(stack&&last)stack.style.paddingBottom=Math.max(12,stack.clientHeight-last.getBoundingClientRect().height)+'px'}
    window.addEventListener('resize',sizeKitchenStack);
    function showKitchen() {
      inCheckout=false;
      const toggles = '<div class="ord-toggle">' + [['active','待處理'],['closed','已結案']].map(([v,name]) => '<button type="button" class="' + (v===kitchenFilter?'is-on':'') + '" onclick="orders.setKitchenFilter(\'' + v + '\')" aria-pressed="'+(v===kitchenFilter)+'">' + name + '</button>').join('') + '</div>';
      if(stageSite){
        openSheet(head('KITCHEN DESK','製餐進度')+'<div class="ord-body">'+toggles+stageCashContent({queueOnly:true,filter:kitchenFilter})+'</div>',true);
        document.getElementById('dialog').classList.add('kitchen-panel');
        void loadStageCash();
        return;
      }
      const collect=(o) => o.refunds?.some(r=>r.state==='requested') || ['new','accepted','preparing','ready','out_for_delivery'].includes(o.status);
      const visible = state.orders.map((o,i)=>({o,i})).filter(({o})=>kitchenFilter==='active'?collect(o):['done','refunded'].includes(o.status) && !collect(o));
      const cards = visible.map(({o,i}) => {
        const pendingRefund = paymentAdapter.inspect(o.method).canCollect ? o.refunds.find(r=>r.state==='requested') : null;
        const nextAction = {new:'接單',accepted:'開始製餐',preparing:'完成備餐',ready:delivery(o)?'外送員已取餐':'取餐',out_for_delivery:'確認送達'}[o.status];
        const lines = o.lines.map(l => '<li><strong>×'+l.qty+'</strong><span>'+safe(l.name)+(l.option?' <small>· '+safe(servingOption(l))+'</small>':'')+drinkServingNote(l)+(l.componentSummary?' <small>'+safe(l.componentSummary)+'</small>':'')+(l.refundedQty?' <small>· 已退款 '+l.refundedQty+' 份</small>':'')+'</span></li>').join('');
        return '<article class="ord-k-card"><div class="ord-k-title"><b>#'+safe(o.number)+' · '+modeText(o.mode)+'</b>'+
          (stages.includes(o.status)?kitchenProgress(stages.indexOf(o.status),delivery(o)?orderTitle(o):stageLabels[stages.indexOf(o.status)]):
            '<span class="ord-pill">'+orderTitle(o)+'</span>')+'</div><p class="ord-payment-notice">'+paymentLabel(o)+'</p><ol>'+lines+'</ol>' + (o.note ? '<p class="ord-note">備註 · '+safe(o.note)+'</p>':'') + (o.ship?'<p class="ord-note">外送 · '+safe(o.ship.address)+'</p>':'') + (pendingRefund?'<div class="ord-dispute"><b>退款申請 · '+money(pendingRefund.amount)+'</b><p>'+safe(pendingRefund.label)+'</p><div class="ord-actions">'+button('不予退款','orders.reviewRefund('+i+',false)','secondary')+button('同意退款','orders.reviewRefund('+i+',true)')+'</div></div>':'') + (nextAction?'<div class="ord-k-action">'+button(nextAction,'orders.advance('+i+',\''+o.status+'\')')+'</div>':'') + '</article>';
      }).join('');
      openSheet(head('KITCHEN DESK', '製餐進度') + '<div class="ord-body">'+toggles+(cards ? '<div class="kitchen-stack" tabindex="0" aria-label="店務訂單，逐張向上捲動">'+cards+'</div>' : empty('pot', kitchenFilter==='active'?'目前沒有待處理訂單':'目前沒有已結案訂單',kitchenFilter==='active'?'現金模擬訂單會出現在這裡，仍為待收款；未接通的電子付款單不會送進店務。':'完成取餐或送達的訂單會顯示在這裡。'))+'</div>',true);
      document.getElementById('dialog').classList.add('kitchen-panel');
      requestAnimationFrame(sizeKitchenStack);
    }
    function setKitchenFilter(v) { kitchenFilter=v==='closed'?'closed':'active'; showKitchen(); }
    function advance(i,expected) {
      const o=state.orders[i]; if (!o || o.status!==expected) return;
      const j=stages.indexOf(expected);
      const next=delivery(o)&&expected==='ready'?'out_for_delivery':expected==='out_for_delivery'?'done':
        j>=0&&j<stages.length-1?stages[j+1]:null;
      if(!next)return;
      o.status=next;if(!Array.isArray(o.audit))o.audit=[];o.audit.push({at:new Date().toISOString(),type:'status',actor:'原店務本機示範',from:expected,to:o.status}); redraw(); showKitchen(); toast(orderTitle(o));
    }
    function reviewRefund(i,approve) {
      const o=state.orders[i], r=o?.refunds.find(x=>x.state==='requested'); if (!r || !paymentAdapter.inspect(o.method).canCollect) return;
      r.state=approve?'approved':'denied';
      if (approve) {
        if (r.line===-1) o.lines.forEach(l=>l.refundedQty=l.qty);
        else o.lines[r.line].refundedQty += 1;
        if (refundSum(o)>=o.total) o.status='refunded';
      }
      redraw(); showKitchen(); toast(approve?'模擬退款完成':'已回覆退款申請');
    }
    function showPaymentSettings(fromCheckout=false) {
      if(stageSite)return showStageModule(fromCheckout);
      inCheckout=false;
      const config=paymentConfig();
      openSheet(head('PAYMENT ADAPTER', '金流接口／設定') + '<div class="ord-body"><p class="ord-payment-notice">審查用接口 · 全部尚未接通<br>不包含正式收款、帳號申請或商家憑證。</p>' + Object.keys(payNames).map(id=>amountList(payNames[id],id==='cash'?'現場待收款':'未接通')).join('') + '<form class="ord-form" onsubmit="event.preventDefault();orders.savePaymentSettings(this)"><label class="ord-field">預留 adapter 識別碼<input name="adapterKey" maxlength="40" pattern="[a-z0-9_-]{0,40}" autocomplete="off" placeholder="例：merchant_adapter" value="'+safe(config.adapterKey)+'"></label><p class="ord-muted">僅儲存介接規劃名稱（小寫英數、底線或連字號），不是新增付款品牌。請勿填入金鑰、密碼或商家個資。</p><button class="btn secondary ord-btn">儲存審查設定</button></form><p class="ord-muted">擴充契約：inspect → request → confirm。此版本 confirm 一律拒絕；正式版須由伺服器核驗簽章、訂單、金額、幣別及交易唯一性，不能靠本機開關啟用。</p><button class="ord-link" type="button" onclick="'+(fromCheckout?'orders.toPayment()':'studio.open()')+'">'+(fromCheckout?'返回結帳':'返回模板')+'</button></div>');
    }
    function savePaymentSettings(form) {
      const key=String(form.elements.adapterKey.value || '').trim();
      if (key && !/^[a-z0-9_-]{1,40}$/.test(key)) { toast('請使用小寫英數、底線或連字號'); return; }
      state.paymentConfig={version:1,adapterKey:key,mode:'review-only'};
      save(); toast('已儲存審查設定，金流仍未接通');
    }
    function close() { inCheckout=false; closeCartPreview(); closeSheet(); }
    document.addEventListener('keydown',event=>{if(event.key==='Escape')closeCartPreview();});
    document.addEventListener('click',event=>{if(event.target.closest('#mobile-nav .mobilebar'))closeCartPreview();});
    function returnToMenu() {
      close();
      focusMenu?.();
    }
    return { switchCartMode,returnToMenu,checkoutWithCoupon,launchLinePayWeb,watchLinePay,unlockStageCash,lockStageCash,advanceStageCash,startEcpayCart,showEcpayCartResult,startFirstBank,showFirstBankResult,startSinopac,showSinopacResult,readSandboxReceipt,selectVoicePayment,confirmVoicePayment,startStageLinePay,showLinePayResult,showStageReceipt,showPaymentPreview,startWalletSimulation,finishWalletSimulation,loadWalletSimReport,stageModuleContent,stageFinanceContent,loadStagePaymentSettings,loadStagePaymentAudit,downloadStageFinanceTemplate,stageHistoryContent,loadStageOrderHistory,loadStageVisibility,setStageVisibility,createStageCashTicket,loadStageCash,confirmStageCash,stageCashContent,toggleStagePreference,checkStageProvider,voiceSnapshot,paymentAdapter,showPaymentSettings,savePaymentSettings,showCart,showCartPreview,closeCartPreview,showOrders,showKitchen,showDeliveryDemo,closeDeliveryProgress,changeQty,removeCartItem,setDraft,editRecipient,finishRecipient,fillExample,toPayment,choosePay,chooseOutcome,pay,detail,resolvePending,requestSheet,submitRefund,setKitchenFilter,advance,reviewRefund,close };
  }
  window.RestoOrders = { create };
})();

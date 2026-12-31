/* Sample businesses and storefront links on a real street basemap. */
(() => {
  'use strict';
  const shops = [
    {id:'demo-coffee',name:'晨霧咖啡',type:'咖啡廳',photo:'photos/flat-white.webp',icon:'',rating:4.5,price:180,distanceMeters:90,x:220,y:215,color:'#285748',tagline:'現磨咖啡與義式經典。',description:'展示咖啡廳的店家頁面與菜單。',menu:[['馥列白',150]]},
    {id:'demo-dessert',name:'晴窗甜點',type:'甜點店',address:'台南市北區中華北路二段234號',photo:'photos/basque.webp',icon:'',rating:4.7,price:220,distanceMeters:140,x:450,y:180,color:'#535d50',tagline:'每日烘焙甜點。',description:'展示甜點店的店家頁面與菜單。',menu:[['巴斯克乳酪蛋糕',170]]},
    {id:'demo-cocktail',name:'林間酒吧',type:'調酒吧',photo:'photos/negroni.webp',icon:'',rating:4.3,price:360,distanceMeters:210,x:290,y:415,color:'#38544a',tagline:'經典調酒。',description:'展示調酒吧的店家頁面與菜單。',menu:[['尼格羅尼',320]]},
    {id:'demo-soda',name:'微光飲品',type:'飲品店',photo:'photos/lemon-soda.webp',icon:'',rating:4.6,price:150,distanceMeters:280,x:530,y:380,color:'#514f38',tagline:'果香與氣泡。',description:'展示無酒精飲品的店家頁面與菜單。',menu:[['蜂蜜檸檬氣泡飲',140]]},
    {id:'demo-jiaen-coffee',couponStoreId:'jiaen-coffee',name:'嘉恩咖啡',phone:'06-358-2227',type:'咖啡廳首頁',icon:'',rating:4.6,price:180,referenceStats:true,distanceMeters:0,x:350,y:340,color:'#285748',tagline:'咖啡、甜點與輕食。',description:'查看菜單與取餐方式，也可在小卡領取店家優惠。',menu:[],home:true},
    {id:'chaoxi',name:'巢栖飯堂',type:'台灣料理',address:'台南市北區大興街246巷51號',phone:'06-358-2227',
      openingHours:'10:00–20:00',description:'提供台式家常料理。',rating:4.5,price:220,referenceStats:true,distanceMeters:0,
      latitude:23.012010031491034,longitude:120.18650587140326,storefrontUrl:'https://chaotix-voice-ab.jin358.workers.dev/'}
  ].map((shop,i)=>Object.freeze({...shop,latitude:shop.latitude??23.012010031491034+(shop.home?0:(400-shop.y)*0.000006),longitude:shop.longitude??120.18650587140326+(shop.home?0:(shop.x-350)*0.000007),label:String(i+1),demo:!shop.storefrontUrl}));
  function renderShop(content,shop){
    const rating = Number.isFinite(shop.rating) ? `★ ${shop.rating}` : '未提供';
    const averagePrice = Number.isFinite(shop.price) ? `NT$ ${shop.price}` : '未提供';
    content.innerHTML=`<div class="cq-demo-shop-hero" style="--shop-color:${shop.color}"><img class="cq-demo-shop-photo" src="${shop.photo}" alt="${shop.type}示意圖片"><p>虛構店家 · ${shop.type}</p><h1 id="cq-restaurant-name">${shop.name}</h1><p>${shop.tagline}</p></div><div class="cq-demo-shop-body"><div class="cq-demo-shop-stats"><span>${rating}<small>示意星級</small></span><span>${averagePrice}<small>示意人均價格</small></span><span>${shop.distanceMeters} m<small>距測試中心</small></span></div><h2>店家特色 · 示意</h2><p>${shop.description}</p><h2>招牌菜單 <small>示意</small></h2><ul class="cq-demo-menu">${shop.menu.map(([name,price])=>`<li><span>${name}</span><strong>NT$ ${price}</strong></li>`).join('')}</ul></div>`;
  }
  function renderStorefront(content,shop){
    content.innerHTML=`<section class="cq-demo-storefront" style="--shop-color:${shop.color}">
      <img src="${shop.photo}" alt="">
      <div class="cq-demo-storefront-copy">
        <p>虛構店家 · ${shop.type}</p>
        <h1 id="cq-restaurant-name">${shop.name}</h1>
        <p>${shop.tagline}</p>
      </div>
      <div class="cq-demo-storefront-actions">
        <details>
          <summary>查看示意菜單</summary>
          <ul class="cq-demo-menu">${shop.menu.map(([name,price])=>`<li><span>${name}</span><strong>NT$ ${price}</strong></li>`).join('')}</ul>
        </details>
        <small>示範店家不提供點餐</small>
      </div>
    </section>`;
  }
  window.ChaoqiMapDemo=Object.freeze({shops,center:Object.freeze({latitude:23.012010031491034,longitude:120.18650587140326}),renderShop,renderStorefront});
})();

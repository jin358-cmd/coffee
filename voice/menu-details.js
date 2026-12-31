/* Owner-requested test content. No fabricated recipes/allergen guarantees. */
(() => {
  'use strict';
  if (!window.CHAOXI_TEST_DATA) return;
  const key = 'chaoxi.test.menu-details.v1';
  let edits = {};
  try { edits = JSON.parse(localStorage.getItem(key) || '{}'); } catch { /* nonpersistent browser */ }
  const hints = {
    '飯類與便當':'想先選一道主食嗎？可以從這道飯食開始，再依喜好搭配小菜。',
    '麵類':'今天想吃麵嗎？可以先看看這道，再選一份喜歡的小菜搭配。',
    '湯品與羹類':'想搭配一道湯品嗎？可以先看看這道的內容，再決定是否加入。',
    '飲料':'餐點選好了，也可以看看這款飲料，依您的喜好搭配。',
    '甜點與冰品':'想在餐後再選一道點心嗎？這道可以放進您的候選清單。'
  };
  const safe = s => String(s ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  window.getDishDetails = dish => ({
    id:dish.id, name:dish.name, ingredientStatus:'pending-merchant-confirmation',
    ingredients:'食材、調味料與過敏原尚待店家確認，不能據此判斷是否適合過敏或特殊飲食。',
    introduction:hints[dish.cat] || '這道可以加入您的挑選清單。想看詳細內容，或搭配一道主食一起選嗎？',
    ...(edits[dish.id] || {}), source:'test-editorial-draft', verifiedIngredients:false,
  });
  window.renderDishDetails = dish => {
    const d = window.getDishDetails(dish);
    return '<section class="test-dish-details"><h3>餐點介紹</h3><p>'+safe(d.introduction)+'</p><h3>食材說明</h3><p>'+safe(d.ingredients)+'</p><small>測試編輯草案，食材與過敏原待店家確認。</small><details><summary>管理編輯：餐點介紹與食材說明</summary><form onsubmit="event.preventDefault();saveDishDetails(this)" data-dish-id="'+safe(dish.id)+'"><label>介紹<textarea name="introduction" maxlength="800">'+safe(d.introduction)+'</textarea></label><label>食材說明<textarea name="ingredients" maxlength="1200">'+safe(d.ingredients)+'</textarea></label><button type="submit">儲存內容</button><output role="status"></output></form></details></section>';
  };
  window.saveDishDetails = form => {
    const id = form.dataset.dishId;
    const draft = {introduction:form.elements.introduction.value.trim(),ingredients:form.elements.ingredients.value.trim()};
    edits[id]=draft;
    try { localStorage.setItem(key,JSON.stringify(edits));form.querySelector('output').textContent='已儲存在此裝置，重新開啟餐點可檢視；語音重新連線後套用。'; }
    catch { form.querySelector('output').textContent='僅本次暫存，瀏覽器未允許儲存。'; }
  };
  function buildSet(id,name,people,items) {
    return {id,name,people,status:'test-proposal-not-published',isSimulation:true,
      description:'建議搭配草案，份量、食材、供應與正式套餐價待店家確認；不是已上架優惠。',
      items:items.map(([dishId,qty])=>({dishId,qty,name:window.RESTAURANT_MENU.find(d=>d.id===dishId)?.name || dishId})),
    };
  }
  window.CHAOXI_TEST_SETS=[
    buildSet('test-set-two','兩人套餐建議',2,[['pork',1],['chicken',1],['greens',1],['tofu',1],['tea',2]]),
    buildSet('test-set-family','闔家套餐建議',4,[['pork',2],['chicken',1],['noodles',1],['greens',2],['tofu',2],['tea',4]])
  ];
  const panel = document.querySelector('#voice-a-test');
  if (panel) {
    const note=document.createElement('p');note.id='test-data-disclosure';note.setAttribute('role','note');
    note.textContent='測試模式：熱銷排行使用模擬銷量（2026/11/01–11/14），價格為可編輯測試價；非真實營業紀錄。';panel.prepend(note);
    const sets=document.createElement('details');const summary=document.createElement('summary');summary.textContent='兩人／闔家套餐建議（測試草案）';sets.append(summary);
    for(const set of window.CHAOXI_TEST_SETS){const p=document.createElement('p');p.textContent=set.name+'：'+set.items.map(i=>i.name+' × '+i.qty).join('、')+'。'+set.description;sets.append(p);}
    panel.append(sets);
  }
})();

(() => {
  'use strict';

  const nameLimit = 120;
  const standard = {
    name: '嘉恩咖啡', layout: 'cards', view: 'auto',
    modules: ['hero', 'modes', 'menu'], showHero: true, showModes: true
  };
  const blocks = {
    hero: { title: '封面主視覺', tag: 'COVER', flag: 'showHero' },
    modes: { title: '取餐方式', tag: 'SERVICE', flag: 'showModes' },
    menu: { title: '點餐菜單', tag: 'MENU' }
  };
  const views = [
    ['auto', '自動', 'M3 5h14v10H3z M8 19h4 M10 15v4 M17 9h4v11h-6V9z'],
    ['phone', '手機', 'M8 3h8a1.5 1.5 0 0 1 1.5 1.5v15A1.5 1.5 0 0 1 16 21H8a1.5 1.5 0 0 1-1.5-1.5v-15A1.5 1.5 0 0 1 8 3z M10.5 18h3'],
    ['tablet', '平板', 'M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z M18 11v2']
  ];
  const layouts = [
    ['cards', '卡片', 'M3 4h7v7H3z M14 4h7v7h-7z M3 15h7v5H3z M14 15h7v5h-7z'],
    ['list', '清單', 'M3 4h4v4H3z M10 6h11 M3 10h4v4H3z M10 12h11 M3 16h4v4H3z M10 18h11']
  ];
  const svg = (path) => '<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="' + path + '"/></svg>';

  function normalize(value = {}) {
    const ids = Array.isArray(value.modules) ? value.modules : [];
    return {
      name: (typeof value.name === 'string' && value.name.trim().slice(0, nameLimit)) || standard.name,
      layout: layouts.some(([id]) => id === value.layout) ? value.layout : standard.layout,
      view: views.some(([id]) => id === value.view) ? value.view : standard.view,
      modules: [...new Set([...ids, ...standard.modules])].filter(id => Object.hasOwn(blocks, id)),
      showHero: value.showHero !== false, showModes: value.showModes !== false
    };
  }

  function parseTemplate(text) {
    let data;
    try { data = JSON.parse(text); }
    catch { throw new Error('檔案不是有效的 JSON。'); }
    if (data?.schemaVersion !== 1) throw new Error('此模版版本不受支援，請選擇版本 1 的檔案。');
    const tpl = data.template;
    const keys = Object.keys(standard);
    if (Object.keys(data).length !== 2 || !tpl || typeof tpl !== 'object' ||
        Object.keys(tpl).length !== keys.length || keys.some(key => !Object.hasOwn(tpl, key))) {
      throw new Error('模版欄位不完整或含有額外資料。');
    }
    if (typeof tpl.name !== 'string' || !tpl.name.trim() || tpl.name.trim().length > nameLimit ||
        !layouts.some(([id]) => id === tpl.layout) || !views.some(([id]) => id === tpl.view) ||
        typeof tpl.showHero !== 'boolean' || typeof tpl.showModes !== 'boolean') {
      throw new Error('請檢查店名、版型、裝置及區塊設定。');
    }
    if (!Array.isArray(tpl.modules) || tpl.modules.length !== standard.modules.length ||
        !standard.modules.every(id => tpl.modules.includes(id))) {
      throw new Error('首頁編排須完整包含三個區塊，且不可重複。');
    }
    return normalize(tpl);
  }

  function create({ state, save, render, openSheet, closeSheet, toast, defaults }) {
    const base = normalize((defaults && (defaults.tpl || defaults)) || standard);
    const escape = str => String(str).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
    let page = 'look';
    let confirmReset = false;
    state.tpl = normalize({ ...base, ...(state.tpl || {}) });

    function applyView() {
      const { view, layout } = state.tpl;
      document.body.dataset.preview = view;
      document.body.dataset.layout = layout;
    }
    function apply() {
      applyView();
      save();
      render();
    }
    function options(items, field, handler) {
      return '<div class="studio-options" role="group" aria-label="' +
        (field === 'view' ? '裝置預覽' : '菜單版型') + '">' +
        items.map(([id, title, path]) =>
          '<button type="button" id="studio-' + field + '-' + id +
          '" aria-pressed="' + (state.tpl[field] === id) +
          '" onclick="studio.' + handler + '(\'' + id + '\')">' + svg(path) + title + '</button>'
        ).join('') + '</div>';
    }
    let scope;
    function brand() {
      return '<div class="studio-field"><label for="studio-name">餐廳名稱</label>' +
        '<input id="studio-name" type="text" maxlength="120" autocomplete="off" value="' +
        escape(state.tpl.name) + '" oninput="if (!event.isComposing) studio.nameInput(this)" ' +
        'oncompositionend="studio.nameInput(this)" onchange="studio.commitName(this)" ' +
        'onkeydown="if(event.key===\'Enter\' && !event.isComposing) this.blur()"></div>';
    }
    function appearance() {
      return (scope==='layout'?'':brand())+
        '<div class="studio-field"><h3>裝置預覽</h3>' + options(views, 'view', 'setView') +
        '<p>自動模式會依螢幕寬度調整。</p></div><div class="studio-field"><h3>菜單版型</h3>' +
        options(layouts, 'layout', 'setLayout') + '</div>';
    }
    function arrangement() {
      return '<p class="studio-note">用箭頭調整顯示順序，再選擇要保留的區塊。</p>' +
        '<ol class="studio-blocks">' + state.tpl.modules.map((id, index, list) => {
          const item = blocks[id];
          const shown = !item.flag || state.tpl[item.flag];
          const mover = (direction, disabled) => {
            const up = direction < 0;
            const label = (up ? '上移' : '下移') + item.title;
            return '<button type="button" class="studio-move" aria-label="' + label + '" title="' + label +
              '" ' + (disabled ? 'disabled' : '') + ' onclick="studio.moveModule(\'' + id + '\',' + direction + ')">' +
              svg(up ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6') + '</button>';
          };
          const toggle = item.flag ? '<button type="button" class="studio-toggle" id="studio-toggle-' + id +
            '" role="switch" aria-checked="' + shown + '" aria-label="顯示' + item.title +
            '" onclick="studio.toggleModule(\'' + id + '\')"><span></span></button>' : '<span class="studio-required">必備</span>';
          return '<li id="studio-block-' + id + '" tabindex="-1" class="' + (shown ? '' : 'studio-hidden-block') +
            '"><span class="studio-block-num">0' + (index + 1) + '</span><div class="studio-block-title"><strong>' +
            item.title + '</strong><small>' + item.tag + '</small></div><div class="studio-actions">' +
            mover(-1, index === 0) + mover(1, index === list.length - 1) + toggle + '</div></li>';
        }).join('') + '</ol>';
    }
    function inner() {
      if(scope==='brand')return '<div class="studio-fields">'+brand()+'</div>';
      const tab = (key, label) => '<button type="button" id="studio-tab-' + key +
        '" aria-pressed="' + (page === key) + '" onclick="studio.tab(\'' + key + '\')">' + label + '</button>';
      const shortcuts='<button type="button" class="studio-meal-entry" onclick="mealEditor.openList()"><span><b>餐點卡片</b><small>圖片・分類・份量選項・本機模擬價格・卡片尺寸</small></span><span aria-hidden="true">編輯 ›</span></button><button type="button" class="studio-meal-entry" onclick="skewers.openList()"><span><b>串燒候選菜單</b><small>53 道候選菜色・供應・口味・價格・套餐組合</small></span><span aria-hidden="true">設定 ›</span></button><div class="template-entry-actions"><button class="btn secondary" onclick="orders.showPaymentSettings()">金流接口／設定</button><button class="btn secondary" onclick="openQrSettings()">QR Code／菜單網址</button><button class="btn secondary" onclick="openCarouselSettings()">輪播設定</button><button class="btn primary" onclick="builder.toggle()">'+(window.builder?.isEditing()?'完成編輯':'編輯模版')+'</button><button class="btn secondary" onclick="builder.help()">說明</button></div>';
      return (scope==='layout'?'':shortcuts)+'<div class="studio-tabs" role="group" aria-label="模版設定頁籤">' +
        tab('look', '外觀') + tab('order', '首頁編排') + '</div><div class="studio-fields">' +
        (page === 'look' ? appearance() : arrangement()) + '</div>' +
        (confirmReset
          ? '<section class="studio-confirm"><strong>還原餐廳模版？</strong><p>將店名、裝置預覽、菜單版型與首頁編排恢復預設。</p>' +
            '<div><button type="button" id="studio-cancel-reset" onclick="studio.cancelReset()">保留設定</button>' +
            '<button type="button" class="studio-danger" onclick="studio.reset()">確認還原</button></div></section>'
          : '<div class="studio-footer"><button type="button" id="studio-restore" class="studio-link" onclick="studio.askReset()">還原預設</button>' +
            '<button type="button" class="studio-done" onclick="studio.finish()">完成設定 ' + svg('M5 12l4 4 10-10') + '</button></div>' +
            '<div class="studio-transfer"><button type="button" onclick="studio.exportTemplate()">匯出模版</button>' +
            '<button type="button" id="studio-import" onclick="document.getElementById(\'studio-file\').click()">匯入模版</button>' +
            '<input id="studio-file" type="file" accept=".json,application/json" hidden onchange="studio.importTemplate(this)"></div>' +
            '<p class="studio-file-status" role="status" aria-live="polite"></p>');
    }
    function refresh(focusId) {
      const panel = document.querySelector('[data-studio-body]');
      if (!panel) return;
      panel.innerHTML = inner();
      if (focusId) document.getElementById(focusId)?.focus({ preventScroll: true });
    }
    function select(items, field, id) {
      if (!items.some(([key]) => key === id) || state.tpl[field] === id) return;
      state.tpl[field] = id;
      apply();
      refresh('studio-' + field + '-' + id);
    }
    const studio = {
      applyView,
      open(section) {
        scope=section;
        page = 'look';
        confirmReset = false;
        openSheet('<div class="studio-panel"><div class="studio-heading"><div class="studio-kicker">TEMPLATE STUDIO</div>' +
          '<h2>'+(scope==='brand'?'店名與品牌內容':'模版設定')+'</h2><p>變更會儲存在此裝置。</p></div><div data-studio-body>' +
          inner() + '</div></div>');
      },
      tab(key) {
        if (key !== 'look' && key !== 'order') return;
        page = key;
        confirmReset = false;
        refresh('studio-tab-' + key);
      },
      setView(id) { select(views, 'view', id); },
      setLayout(id) { select(layouts, 'layout', id); },
      nameInput(input) {
        const name = input.value.trim().slice(0, nameLimit);
        if (!name || name === state.tpl.name) return;
        state.tpl.name = name;
        apply();
      },
      commitName(input) {
        this.nameInput(input);
        input.value = state.tpl.name;
      },
      toggleModule(id) {
        const flag = blocks[id]?.flag;
        if (!flag) return;
        state.tpl[flag] = !state.tpl[flag];
        apply();
        refresh('studio-toggle-' + id);
      },
      moveModule(id, step) {
        const ids = state.tpl.modules;
        const from = ids.indexOf(id);
        const to = from + step;
        if (from < 0 || ![-1, 1].includes(step) || to < 0 || to >= ids.length) return;
        [ids[to], ids[from]] = [ids[from], ids[to]];
        apply();
        refresh('studio-block-' + id);
        toast(blocks[id].title + '已移到第 ' + (to + 1) + ' 位');
      },
      askReset() { confirmReset = true; refresh('studio-cancel-reset'); },
      cancelReset() { confirmReset = false; refresh('studio-restore'); },
      reset() {
        if (!confirmReset) return;
        state.tpl = normalize(base);
        confirmReset = false;
        apply();
        refresh('studio-restore');
        toast('已還原餐廳模版');
      },
      exportTemplate() {
        const snapshot = { schemaVersion: 1, template: normalize(state.tpl) };
        const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
        const link = document.createElement('a');
        const url = URL.createObjectURL(blob);
        link.href = url;
        link.download = 'chaoqi-restaurant-template-v1.json';
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 30000);
      },
      async importTemplate(input) {
        const file = input.files?.[0];
        input.value = '';
        if (!file) return;
        const status = document.querySelector('.studio-file-status');
        if (!status) return;
        let next;
        try {
          if (file.size > 32 * 1024) throw new Error('模版檔案須小於或等於 32 KB。');
          let text;
          try { text = await file.text(); }
          catch { throw new Error('無法讀取選取的檔案。'); }
          next = parseTemplate(text);
        } catch (error) {
          status.textContent = '匯入失敗：' + error.message;
          return;
        }
        state.tpl = next;
        apply();
        refresh('studio-import');
        toast('已匯入餐廳模版');
      },
      finish() { closeSheet(); }
    };
    window.studio = studio;
    applyView();
    return studio;
  }

  window.RestoStudio = { create };
})();

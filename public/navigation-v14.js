/* v1.4 navigation. Presentation aliases never replace catalog/filter keys. */
(() => {
  'use strict';
  const aliases = Object.freeze({
    '煎、烤與鐵板小吃': '煎烤鐵板',
    '蒸、煮與水餃類': '蒸煮水餃',
    '夜市與街頭小吃': '夜市街食',
    '湯品與羹類': '湯羹類',
    '分享套餐': '分享餐',
    '地方特色小吃': '地方小吃'
  });
  // Studio and builder retain the original render callback. Observe their output too.
  const observer = new MutationObserver(() => window.setupNavigationV14());
  const previousName=window.categoryDisplayName;
  window.categoryDisplayName = name => {const custom=previousName?.(name);return custom&&custom!==name?custom:aliases[name]||String(name)};
  window.setupNavigationV14 = () => {
    // Disconnect while applying our own DOM changes to avoid observer recursion.
    observer.disconnect();
    // Presentation-only removals: retain every catalog record and builder setting.
    if (!document.body.classList.contains('builder-editing')) {
      document.querySelectorAll('[data-module-id="menu_heading"]').forEach(node => node.remove());
    }
    document.querySelectorAll('.filters .category-label').forEach(label => {
      // Keep a full accessible name, including when the visual label is shortened.
      const full = label.dataset.categoryName || label.textContent;
      if (['全部', '原版示範', '地區'].includes(full)) {
        label.closest('button')?.remove();
        return;
      }
      label.dataset.categoryName = full;
      const displayName = window.categoryDisplayName(full);
      if (label.textContent !== displayName) label.textContent = displayName;
      label.closest('button')?.setAttribute('aria-label', displayName);
      label.closest('button')?.setAttribute('title', displayName);
    });
    const subfilters = document.querySelector('.category-content .subfilters');
    if (subfilters) {
      // The category itself resets to all dishes; omit only the redundant chip.
      subfilters.querySelectorAll('button').forEach(button => {
        if (button.textContent.trim() === '全部') button.remove();
      });
      subfilters.closest('[data-module-id="subcategories"]')?.classList.add('sticky-subcategories');
      const active = subfilters.querySelector('.active');
      if (active) {
        // Keep selected chips visible without changing the page's vertical position.
        const start = active.offsetLeft - subfilters.offsetLeft;
        subfilters.scrollLeft = Math.max(0, start - 12);
      }
    }
    window.setupDeliveryNavigation?.();
    const board = document.getElementById('board');
    if (board) observer.observe(board, { childList: true });
  };
})();

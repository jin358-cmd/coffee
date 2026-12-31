(() => {
  'use strict';
  const items = Object.freeze([
    { key: '咖啡', icon: 'coffee', label: '咖啡杯' },
    { key: '甜點', icon: 'dessert', label: '蛋糕' },
    { key: '調酒', icon: 'cocktail', label: '調酒杯' },
    { key: '飲品', icon: 'drinks', label: '氣泡飲' }
  ].map(item => Object.freeze({ ...item, src: 'icons/cafe/' + item.icon + '.webp' })));
  const byIcon = new Map(items.map(item => [item.icon, item]));
  const byCategory = new Map([...items.map(item => [item.key, item.icon]), ['飲料', 'drinks']]);
  window.RestoCategoryIcons = Object.freeze({
    items,
    hasIcon: icon => byIcon.has(icon),
    resolve: (key, saved) => saved || byCategory.get(key),
    label: icon => byIcon.get(icon)?.label || icon,
    render(icon) {
      const item = byIcon.get(icon);
      return item ? '<img class="category-illustration" src="' + item.src + '" width="50" height="50" alt="" decoding="async" draggable="false">' : '';
    }
  });
})();

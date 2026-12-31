import { readFile, writeFile } from 'node:fs/promises';
import vm from 'node:vm';
import './public/drink-toppings.js';

const menu = new URL('./public/menu.js', import.meta.url);
const output = new URL('./stage-menu-data.mjs', import.meta.url);
const catalog = new URL('./public/menu-catalog.json', import.meta.url);
const scope = { window: {} };
vm.runInNewContext(await readFile(menu, 'utf8'), scope, { filename: menu.pathname, timeout: 1000 });

const data = Object.create(null);
for (const dish of scope.window.RESTAURANT_MENU) {
  if (!/^[a-z0-9-]+$/.test(dish.id) || Object.hasOwn(data, dish.id)) {
    throw new Error('Invalid or repeated menu ID: ' + dish.id);
  }
  const options = Object.create(null);
  for (const option of dish.options) {
    const price = dish.price + option.extra;
    if (!option.name || Object.hasOwn(options, option.name) || !Number.isSafeInteger(price) || price < 1) {
      throw new Error('Invalid option for ' + dish.id);
    }
    options[option.name] = price;
  }
  data[dish.id] = [dish.name, options];
}
await writeFile(output, '// Generated from public/menu.js. Sandbox reference prices.\nexport const stageMenuData = '
  + JSON.stringify(data, null, 2) + ';\n\nexport const stageDrinkIds = '
  + JSON.stringify(scope.window.RESTAURANT_MENU.filter(globalThis.CoffeeDrinkToppings.beverage).map(dish => dish.id), null, 2) + ';\n');
await writeFile(catalog, JSON.stringify(scope.window.RESTAURANT_CATALOG, null, 2) + '\n');

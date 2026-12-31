import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test('the release version matches the public site, diagnostic label and asset cache', () => {
  const { version } = JSON.parse(read('package.json'));
  const html = read('public/index.html');
  const cache = read('public/sw.js');
  const label = 'v' + version;

  assert.ok(html.includes('<title>嘉恩咖啡 · ' + label + '</title>'));
  assert.ok(html.includes('id="voice-version">嘉恩 Cloudflare ' + label + ' · '));
  const app = read('public/app.js');
  assert.ok(app.includes("const coffeeRelease='" + version + "'"));
  assert.match(app, /class="version-label">v'\s*\+\s*coffeeRelease/);
  assert.ok(read('public/release-init.js').includes("document.title='嘉恩咖啡 · " + label + "'"));
  assert.ok(cache.split(';', 1)[0].endsWith('-' + label + "'"));
  for (const file of ['app.js', 'release-init.js']) {
    const url = '/' + file + '?v=' + version;
    assert.ok(html.includes('src=".' + url + '"'));
    assert.ok(cache.includes('"' + url + '"'));
  }
  assert.ok(read('RELEASE-' + version + '.md').includes(label));
});

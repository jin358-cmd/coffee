import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../public/map-tab.js',import.meta.url),'utf8');
test('merchant QR settings open without camera permission while customer entry stays camera-only',()=>{
 const nodes=new Map(),node=s=>{if(!nodes.has(s))nodes.set(s,{hidden:true});return nodes.get(s)};let stopped=0,camera=0,cardClosed=0;
 const c={window:{},makeDialog(){},leaveAttractions(){},hideShopCard(){cardClosed++},dialog:{open:true,classList:{add(){}}},stopCamera(){stopped++},$:node,qrStatus(){},camera(){camera++}};vm.createContext(c);
 const start=source.indexOf('    window.openQrSettings = () =>'),end=source.indexOf("    $('[data-qr-open]').onclick",start);
 vm.runInContext(source.slice(start,end),c);c.window.openQrSettings();
 assert.equal(camera,0);assert.equal(stopped,1);assert.equal(cardClosed,1);assert.equal(node('[data-qr-settings]').hidden,false);assert.equal(node('.cq-qr-camera').hidden,true);assert.equal(node('[data-qr-view]').hidden,false);assert.doesNotMatch(source,/data-qr-options/);
});
test('map failure preserves actual provider/render reason instead of claiming every error is tile failure',()=>{
 const adapter=readFileSync(new URL('../public/map-adapter.js',import.meta.url),'utf8');assert.match(adapter,/地圖繪圖初始化失敗/);assert.match(adapter,/event\?\.error\?\.message/);assert.match(source,/載入原因：/);assert.doesNotMatch(source,/OpenFreeMap 街道圖磚未載入/);assert.match(source,/textContent='載入原因/);
});

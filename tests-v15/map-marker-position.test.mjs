import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';

test('舊 ULS 自由位移不得移動地圖店家圓標',()=>{
 const {window}=new JSDOM('<div id="dialog"><div class="cq-map-canvas"><button id="coffee" class="cq-map-marker"></button><button id="cocktail" class="cq-map-marker"></button></div><span id="caption">店家介紹</span></div>',{runScripts:'outside-only'});
 window.eval(readFileSync(new URL('../public/cover-layout.js',import.meta.url),'utf8'));
 const layout=window.CoffeeCoverLayout;
 const coffee=window.document.querySelector('#coffee');
 const cocktail=window.document.querySelector('#cocktail');
 coffee.style.translate='-46px 165px';
 cocktail.style.translate='169px -288px';
 const saved={'#coffee':{x:-46,y:165},'#cocktail':{x:169,y:-288},'#caption':{x:8,y:12}};
 layout.applyFreeObjectPositions(window.document,saved);
 assert.equal(coffee.style.translate,'');
 assert.equal(cocktail.style.translate,'');
 assert.equal(window.document.querySelector('#caption').style.translate,'8px 12px');
 assert.equal(layout.freeObjectSelector(coffee),null);
 window.close();
});

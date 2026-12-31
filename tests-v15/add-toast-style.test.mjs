import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';

test('add to cart notification keeps editable size, radius and safe colors',()=>{
 const dom=new JSDOM('',{url:'https://example.test/',runScripts:'outside-only'});
 const {window}=dom;
 window.eval(readFileSync(new URL('../public/cover-layout.js',import.meta.url),'utf8'));
 const settings=window.CoffeeCoverLayout.addToastSettings({width:260,height:58,fontSize:18,radius:12,backgroundColor:'#AABBCC',textColor:'#123456'});
 assert.deepEqual(JSON.parse(JSON.stringify(settings)),{x:50,y:76,width:260,height:58,fontSize:18,radius:12,backgroundColor:'#aabbcc',textColor:'#123456'});
 const invalid=window.CoffeeCoverLayout.addToastSettings({radius:999,backgroundColor:'red;display:none',textColor:'#fff'});
 assert.equal(invalid.radius,24);
 assert.equal(invalid.backgroundColor,'#222c24');
 assert.equal(invalid.textColor,'#fffef0');
 dom.window.close();
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';

test('live ordering strip visibility survives layout validation and defaults to on',()=>{
 const dom=new JSDOM('',{url:'https://example.test/',runScripts:'outside-only'});
 const {window}=dom;
 window.eval(readFileSync(new URL('../public/cover-layout.js',import.meta.url),'utf8'));
 const layout=window.CoffeeCoverLayout;
 assert.equal(layout.liveOrderButtonSettings().visible,true);
 assert.equal(layout.liveOrderButtonSettings({visible:false}).visible,false);
 assert.equal(layout.validate({positions:{},slides:{},liveOrderButton:{visible:false,rowWidth:240}}).liveOrderButton.visible,false);
 assert.equal(layout.validate({positions:{},slides:{},liveOrderButton:{visible:false,rowWidth:240}}).liveOrderButton.rowWidth,240);
 dom.window.close();
});

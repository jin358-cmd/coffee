import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';
import {VOICES} from '../public/voice/voice-catalog.mjs';
const html=fs.readFileSync(new URL('../public/voice-checklist.html',import.meta.url),'utf8');
const script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
const catalog=JSON.parse(script.match(/const CATALOG=(.*);/)[1]);
function setup(initial={},options={}){
 const make=()=>({value:'',textContent:'',addEventListener(k,f){this[k]=f},focus(){this.focused=true},select(){this.selected=true},append(){},click(){},remove(){}});
 const ids=Object.fromEntries(['storage-warning','result','message','count','result-details','copy','download','share'].map(id=>[id,make()]));
 const radios=catalog.flatMap(v=>['male','female'].map(value=>Object.assign(make(),{name:v.id,value,checked:false})));
 const clear=catalog.map(v=>Object.assign(make(),{dataset:{clear:v.id}}));let stored=JSON.stringify(initial),blob,shared;
 const navigator={clipboard:{writeText:async value=>{if(options.clipboardFailure)throw Error('denied');shared=value}}};
 if(options.share)navigator.share=options.share;
 const context=vm.createContext({document:{getElementById:id=>ids[id],querySelectorAll:s=>s==='input[type=radio]'?radios:clear,createElement:make,body:make()},localStorage:{getItem:()=>{if(options.storageFailure)throw Error('blocked');return stored},setItem:(k,v)=>{if(options.storageFailure)throw Error('blocked');stored=v}},navigator,Blob,URL:{createObjectURL:b=>{blob=b;return 'blob:test'},revokeObjectURL(){}},setTimeout:f=>f()});
 vm.runInContext(script,context);
 return {ids,radios,clear,context,stored:()=>stored,blob:()=>blob,shared:()=>shared};
}
test('catalog exactly matches deployed application, 38 rows and 76 initially unchecked mutually exclusive radios',()=>{
 assert.deepEqual(catalog.map(v=>v.id),['grok','openai'].flatMap(p=>VOICES[p].map(v=>p+':'+v)));
 assert.equal(catalog.length,38);assert.equal(new Set(catalog.map(v=>v.id)).size,38);
 assert.equal((html.match(/type="radio"/g)||[]).length,76);
 assert.equal((html.match(/class="voice-row"/g)||[]).length,38);
 assert.ok(!html.includes(' checked'));
 for(const v of catalog){assert.match(v.label,v.provider==='grok'?/^\(G\)/:/^\(O\)/);assert.equal((html.match(new RegExp('name="'+v.id+'"','g'))||[]).length,2)}
 const s=setup();assert.ok(s.radios.every(r=>!r.checked));assert.equal(s.ids.count.textContent,'已選 0 / 38');
});
test('choosing opposite classification clears first, saves, reloads, clears individually',()=>{
 const s=setup();s.radios[0].change();s.radios[1].change();
 assert.equal(s.radios[0].checked,false);assert.equal(s.radios[1].checked,true);
 assert.equal(s.ids.count.textContent,'已選 1 / 38');
 const restored=setup(JSON.parse(s.stored()));assert.equal(restored.radios[1].checked,true);
 restored.clear[0].click();assert.equal(restored.ids.count.textContent,'已選 0 / 38');
});
test('export round-trip preserves IDs, Unicode, blank results; tampered labels and special characters cannot enter output',()=>{
 const input={'grok:eve':'female','openai:cedar':'male','grok:ara':'<script>alert("x")</script>',evil:'&<>\n女聲',__proto__:'male'};
 const s=setup(input),text=s.ids.result.value;
 assert.match(text,/\(G\) Eve \[grok:eve\]：女聲/);assert.match(text,/\(O\) Cedar \[openai:cedar\]：男聲/);
 assert.match(text,/\[grok:ara\]：未選/);assert.ok(!text.includes('<script>'));assert.ok(!text.includes('evil'));
 const parsed={};for(const line of text.split('\n')){const m=line.match(/\[([^\]]+)\]：(男聲|女聲|未選)$/);if(m&&m[2]!=='未選')parsed[m[1]]=m[2]==='男聲'?'male':'female'}
 assert.deepEqual(parsed,{'grok:eve':'female','openai:cedar':'male'});assert.equal(setup(parsed).ids.result.value,text);
});
test('copy, UTF-8 TXT download, clipboard fallback, share cancellation and no-share fallback',async()=>{
 const s=setup({'grok:eve':'female'});await s.ids.copy.click();assert.equal(s.shared(),s.ids.result.value);
 s.ids.download.click();assert.equal(await s.blob().text(),s.ids.result.value);
 const denied=setup({}, {clipboardFailure:true});await denied.ids.copy.click();assert.equal(denied.ids['result-details'].open,true);assert.equal(denied.ids.result.selected,true);
 const cancel=setup({}, {share:async()=>{const e=Error();e.name='AbortError';throw e}});await cancel.ids.share.click();assert.match(cancel.ids.message.textContent,/取消/);
 const noShare=setup();await noShare.ids.share.click();assert.equal(noShare.ids['result-details'].open,true);
});
test('storage failure still allows selection and export with an explicit persistence warning',()=>{
 const s=setup({}, {storageFailure:true});s.radios[0].change();assert.equal(s.radios[0].checked,true);assert.match(s.ids['storage-warning'].textContent,/無法保存/);assert.match(s.ids.result.value,/已選：1\/38/);
});
test('no backend/telemetry/external assets; CSP blocks connections; mobile layout and safe text rendering',()=>{
 assert.match(html,/connect-src 'none'/);assert.match(html,/form-action 'none'/);assert.match(html,/name="viewport"/);
 assert.ok(!/fetch\(|XMLHttpRequest|sendBeacon|WebSocket|innerHTML|https?:\/\//.test(script));
 assert.ok(!/<(?:script|link|img|iframe)[^>]+(?:src|href)=/i.test(html));
 assert.match(html,/min-height:44px/);assert.match(html,/@media\(max-width:360px\)/);assert.match(html,/env\(safe-area-inset-bottom\)/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('voice panel hidden legacy provider overrides label inline-flex',()=>{
 const css=readFileSync(new URL('../public/voice/v15.css',import.meta.url),'utf8');
 assert.match(css,/#voice-a-test \[hidden\]\{display:none!important\}/);
 const source=readFileSync(new URL('../public/voice/voice-catalog.mjs',import.meta.url),'utf8');
 assert.match(source,/providerLabel\.hidden=true/);
});

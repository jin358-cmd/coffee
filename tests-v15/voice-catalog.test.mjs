import test from 'node:test';
import assert from 'node:assert/strict';
import {VOICES,DEFAULT_VOICE,isVoice,voiceLabel,voiceSessionConfig,installVoiceSelector} from '../public/voice/voice-catalog.mjs';
import worker from '../worker.mjs';
test('official realtime lists are unique, provider isolated, no inferred genders',()=>{
 assert.equal(VOICES.openai.length,10);assert.equal(VOICES.grok.length,28);
 for(const p of ['openai','grok']){
  assert.equal(new Set(VOICES[p]).size,VOICES[p].length);
  assert.ok(isVoice(p,DEFAULT_VOICE[p]));
  for(const v of VOICES[p])assert.match(voiceLabel(p,v),p==='openai'?/^\(O\)/:/^\(G\)/);
 }
 assert.equal(isVoice('openai','eve'),false);assert.equal(isVoice('grok','marin'),false);
 assert.throws(()=>voiceSessionConfig('grok','marin'));
 assert.deepEqual(voiceSessionConfig('grok','ara'),{voice:'ara'});
});
test('all OpenAI selections reach actual worker session, invalid selection never calls upstream',async()=>{
 const original=globalThis.fetch;let calls=0,session;
 globalThis.fetch=async(url,init)=>{calls++;assert.equal(url,'https://api.openai.com/v1/realtime/calls');session=JSON.parse(init.body.get('session'));return new Response('v=0');};
 try{
  const env={OPENAI_API_KEY:'mock',CHAOXI_VOICE_TEST_TOKEN:'mock'};
  for(const v of VOICES.openai){
   const r=await worker.fetch(new Request('https://test/api/voice-openai?voice='+v,{method:'POST',headers:{Authorization:'Bearer mock'},body:'v=0'}),env);
   assert.equal(r.status,200);assert.equal(session.audio.output.voice,v);assert.equal(session.voice,undefined);
  }
  for(const bad of ['eve','','__proto__']){
   const r=await worker.fetch(new Request('https://test/api/voice-openai?voice='+bad,{method:'POST',headers:{Authorization:'Bearer mock'},body:'v=0'}),env);
   assert.equal(r.status,400);
  }
  assert.equal(calls,10);
 }finally{globalThis.fetch=original;}
});


function setupGroups(storage,preview) {
 const created=[];
 const node=tag=>{const n={tag,children:[],value:'',append(...c){this.children.push(...c)},replaceChildren(){this.children=[]},setAttribute(k,v){this[k]=v},removeAttribute(){},pause(){},async play(){},addEventListener(k,f){this[k]=f}};created.push(n);return n};
 const provider={value:'openai'},start={before(){}};const stops=[];
 const select=installVoiceSelector({provider,before:start,stop:m=>stops.push(m),document:{createElement:node},storage,preview});
 const find=label=>created.find(n=>n['aria-label']===label);
 return {created,provider,select,start,stops,category:find('聲線'),review:find('試聽與分類的聲音'),classification:find('個人聽感分類')};
}
test('OpenAI voice requires preview completion and confirmation before activation',async()=>{
 const saved=new Map();const originalCreate=URL.createObjectURL,originalRevoke=URL.revokeObjectURL;
 URL.createObjectURL=()=> 'blob:test-voice';URL.revokeObjectURL=()=>{};
 try{
  const {created,review,select,provider}=setupGroups({getItem:k=>saved.get(k),setItem:(k,v)=>saved.set(k,v)},async()=>new Blob(['audio'],{type:'audio/mpeg'}));
  review.value='cedar';review.change();
  const confirm=created.find(n=>n.tag==='button'&&n.textContent==='確認選用');
  const preview=created.find(n=>n.tag==='button'&&n.textContent==='預聽聲音');
  assert.equal(confirm.disabled,true);await preview.click();assert.equal(confirm.disabled,true);
  created.find(n=>n.tag==='audio').ended();assert.equal(confirm.disabled,false);
  confirm.click();assert.equal(select.value,'cedar');assert.equal(provider.value,'openai');assert.equal(select.isConfirmed(),true);
 }finally{URL.createObjectURL=originalCreate;URL.revokeObjectURL=originalRevoke;}
});
const options=select=>select.children.flatMap(g=>g.children||[]).filter(o=>!o.disabled);
test('two parallel controls only male/female default female; no unheard defaults invented',()=>{
 const {created,category,select,start,review}=setupGroups({getItem:()=>null,setItem(){}});
 assert.deepEqual(category.children.map(o=>o.textContent),['男聲','女聲']);
 assert.equal(category.value,'female');assert.equal(select.value,'marin');assert.equal(start.disabled,false);
 const row=created.find(n=>n.class==='voice-choice-row');
 assert.deepEqual(row.children,[category,select]);assert.match(row.style,/display:grid/);
 assert.equal(options(review).length,38);assert.deepEqual(options(review).map(o=>o.value),[...VOICES.grok,...VOICES.openai]);
 assert.equal(options(review).filter(o=>o.textContent.includes('未分類')).length,0);
 assert.ok(!created.some(n=>/^[12]\. /.test(n.textContent||'')));
 assert.equal(created.find(n=>n.tag==='a').href,'https://www.openai.fm/');
});
test('Grok before OpenAI within chosen class, real provider changes only on choice',()=>{
 // Synthetic user-saved labels. These fixtures are not claims about voice sound.
 const saved=new Map([
 ['chaoxi-voice-group-openai-marin','female'],['chaoxi-voice-group-grok-eve','female'],
 ['chaoxi-voice-group-openai-cedar','male'],['chaoxi-voice-group-grok-rex','male']]);
 const {category,select,provider,stops,start}=setupGroups({getItem:k=>saved.get(k),setItem:(k,v)=>saved.set(k,v)});
 assert.equal(category.value,'female');assert.deepEqual(options(select).map(o=>o.value),['carina', 'luna', 'iris', 'celeste', 'ursa', 'aurora', 'liora', 'ara', 'eve', 'alloy', 'coral', 'sage', 'shimmer', 'marin']);
 assert.equal(provider.value,'openai');assert.equal(start.textContent,'啟動 OpenAI 語音');
 assert.match(options(select)[0].textContent,/^\(G\)/);assert.match(options(select)[9].textContent,/^\(O\)/);
 select.value='marin';select.change();assert.equal(provider.value,'openai');assert.match(stops.at(-1),/A 組 OpenAI/);
 category.value='male';category.change();assert.deepEqual(options(select).map(o=>o.value),['zagan', 'helix', 'orion', 'altair', 'zenith', 'perseus', 'helios', 'lux', 'kepler', 'rigel', 'cosmo', 'sirius', 'lumen', 'castor', 'naksh', 'atlas', 'leo', 'rex', 'sal', 'ash', 'ballad', 'echo', 'verse', 'cedar']);assert.equal(provider.value,'grok');
 assert.deepEqual(voiceSessionConfig(provider.value,select.value),{voice:'zagan'});
});
test('all unclassified voices remain accessible for official audition and personal adjustment',()=>{
 const saved=new Map();const storage={getItem:k=>saved.get(k),setItem:(k,v)=>saved.set(k,v)};
 const {review,classification,category,select,start,created}=setupGroups(storage);
 review.value='marin';review.change();
 assert.equal(created.find(n=>n.tag==='a').href,'https://www.openai.fm/');
 classification.value='female';classification.change();
 assert.equal(category.value,'female');assert.equal(select.value,'marin');assert.equal(start.disabled,false);
 assert.equal(saved.get('chaoxi-voice-group-openai-marin'),'female');
 assert.equal(options(review).length,38);
 assert.ok(created.some(n=>n.textContent?.includes('非官方性別')));
 const again=setupGroups(storage);assert.equal(again.select.value,'marin');
 classification.value='pending';classification.change();
 assert.equal(select.value,'marin');assert.equal(start.disabled,false);assert.equal(options(review).length,38);
});
test('legacy personal labels survive and neutral/pending are unclassified, storage failure safe',()=>{
 const saved=new Map([['chaoxi-voice-group-openai-marin','female'],['chaoxi-voice-group-grok-eve','pending']]);
 const a=setupGroups({getItem:k=>saved.get(k),setItem:(k,v)=>saved.set(k,v)});
 assert.equal(a.select.value,'marin');assert.ok(options(a.review).find(o=>o.value==='eve').textContent.includes('未分類'));
 for(const storage of [{getItem:()=> '__proto__',setItem(){}},{getItem(){throw Error('blocked')},setItem(){throw Error('blocked')}}]){
  const {select,review,classification,category}=setupGroups(storage);
  assert.equal(category.value,'female');assert.equal(select.value,'marin');assert.equal(options(review).length,38);
  classification.value='male';classification.change();assert.equal(select.value,'marin');
 }
});

test('fresh browser retains usable default with explicit unclassified labels; settings can select any voice',()=>{
 const saved=new Map([['chaoxi-voice-group-grok-eve','female'],['chaoxi-voice-group-grok-rex','pending']]);
 const {select,review,created,provider,stops,start}=setupGroups({getItem:k=>saved.get(k),setItem:(k,v)=>saved.set(k,v)});
 review.value='rex';review.change();
 created.find(n=>n.tag==='button'&&n.textContent==='確認選用').click();
 assert.equal(select.value,'rex');assert.equal(provider.value,'grok');assert.equal(start.disabled,false);
 assert.match(options(select).find(o=>o.value==='rex').textContent,/未分類/);
 assert.match(stops.at(-1),/未分類/);assert.equal(saved.get('chaoxi-voice-grok'),'rex');
 const fresh=setupGroups({getItem:()=>null,setItem(){}});
 assert.equal(fresh.select.value,'marin');assert.equal(fresh.start.disabled,false);
 assert.equal(options(fresh.select).length,14);
 assert.ok(options(fresh.select).every(o=>!o.textContent.includes('未分類')));
});

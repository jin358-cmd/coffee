import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';

const source=readFileSync(new URL('../public/merchant-dashboard.js',import.meta.url),'utf8');
const tick=()=>new Promise(resolve=>setTimeout(resolve,20));

test('dashboard size and order reach another device while its editor is open',async()=>{
 let snapshot=null,updatedAt=0;
 const fetchFn=async (path,options={})=>{
  if(path.includes('dashboard-layout')){
   if(options.method==='PUT')snapshot={layout:JSON.parse(options.body).layout,updatedAt:++updatedAt,orderVersion:3};
   return {ok:true,status:200,json:async()=>({stage:true,snapshot})};
  }
  return {ok:true,status:200,json:async()=>path.includes('view=receipts')?{receipts:[]}:{stage:true,orders:[]}};
 };
 const makeDevice=tablet=>{
  const dom=new JSDOM('<main id="dashboard"></main>',{url:'https://example.test/',runScripts:'outside-only',pretendToBeVisual:true});
  const {window}=dom;
  window.COFFEE_STAGE=true;
  window.CoffeeMerchantSession={authenticated:()=>true};
  window.matchMedia=query=>({matches:tablet?query.includes('min-width:621px')||query.includes('min-width:761px'):true});
  window.eval(source);
  window.ChaoxiStageDashboard.bind(window.document.querySelector('#dashboard'),{fetchFn,storage:{getItem:()=>null,setItem:()=>{}},store:'jiaen-coffee'});
  return dom;
 };
 const tablet=makeDevice(true);await tick();
 const desktop=makeDevice(false);await tick();
 try{
  const a=tablet.window.document.querySelector('#dashboard');
  const b=desktop.window.document.querySelector('#dashboard');
  assert.equal(a.querySelector('.md-preview-canvas').dataset.previewDevice,'tablet');
  assert.equal(a.querySelector('.md-preview-canvas').style.zoom,'1');
  assert.equal(b.querySelector('.md-workspace.is-editing'),null);
  assert.equal(b.querySelector('.md-preview-canvas').dataset.previewDevice,'desktop');
  const toolbar=b.querySelector('.md-card-column > .md-template-toolbar');
  assert.ok(toolbar.contains(b.querySelector('.md-device-controls')));
  assert.ok(toolbar.contains(b.querySelector('[data-dash-synced]')));
  assert.equal(toolbar.nextElementSibling?.classList.contains('md-preview-viewport'),true);
  b.querySelector('[data-dash="device"][data-device="phone"]').click();
  assert.equal(b.querySelector('.md-preview-canvas').dataset.previewDevice,'phone');
  assert.equal(b.querySelector('.md-workspace.is-editing'),null);
  b.querySelector('[data-dash="device"][data-device="desktop"]').click();
  a.querySelector('[data-dash="edit"]').click();
  b.querySelector('[data-dash="edit"]').click();
  a.querySelector('[data-dash="device"][data-device="phone"]').click();
  assert.equal(a.querySelector('.md-preview-canvas').dataset.previewDevice,'phone');
  assert.equal(a.querySelector('.md-preview-canvas').style.getPropertyValue('--md-preview-width'),'390px');
  a.querySelector('[data-dash="device"][data-device="tablet"]').click();
  assert.equal(a.querySelector('.md-preview-canvas').dataset.previewDevice,'tablet');
  assert.equal(a.querySelector('.md-preview-canvas').style.getPropertyValue('--md-preview-width'),'820px');
  a.querySelector('[data-dash="device"][data-device="desktop"]').click();
  assert.equal(a.querySelector('.md-preview-canvas').dataset.previewDevice,'desktop');
  assert.equal(a.querySelector('.md-preview-canvas').style.getPropertyValue('--md-preview-width'),'1180px');
  a.querySelector('[data-dash="device"][data-device="tablet"]').click();
  const size=a.querySelector('[data-dash="size"][data-id="cash"]');
  size.value='L';size.dispatchEvent(new tablet.window.Event('change',{bubbles:true}));
  await tick();
  tablet.window.dispatchEvent(new tablet.window.Event('focus'));
  desktop.window.dispatchEvent(new desktop.window.Event('focus'));
  await tick();
  assert.deepEqual(snapshot.layout.find(row=>row.id==='cash').deviceSizes,{phone:'L',tablet:'L',desktop:'L'});
  assert.match(b.querySelector('[data-card="cash"]').className,/md-desktop-l/);
  a.querySelector('[data-dash="down"][data-id="cash"]').click();
  await tick();desktop.window.dispatchEvent(new desktop.window.Event('focus'));await tick();
  assert.equal(b.querySelector('.md-grid [data-card]').dataset.card,'testSales');
 }finally{tablet.window.close();desktop.window.close();}
});

test('tablet grid setting limits visible rows and pages without hiding cards from editing',async()=>{
 const dom=new JSDOM('<main id="dashboard"></main>',{url:'https://example.test/',runScripts:'outside-only',pretendToBeVisual:true});
 const {window}=dom,settings={refreshSeconds:20,defaultPeriod:'days3',tabletColumns:3,tabletRows:0};
 window.COFFEE_STAGE=true;
 window.CoffeeMerchantSession={authenticated:()=>true};
 window.matchMedia=query=>({matches:query.includes('min-width:621px')||query.includes('min-width:761px')});
 window.eval(source);
 const fetchFn=async(path,options={})=>({ok:true,status:200,json:async()=>{
  if(path.includes('dashboard-settings')){
   if(options.method==='PUT')Object.assign(settings,JSON.parse(options.body));
   return {stage:true,snapshot:settings};
  }
  if(path.includes('dashboard-layout'))return {stage:true,snapshot:null};
  return path.includes('view=receipts')?{receipts:[]}:{stage:true,orders:[]};
 }});
 const root=window.document.querySelector('#dashboard');
 window.ChaoxiStageDashboard.bind(root,{fetchFn,storage:window.localStorage,store:'jiaen-coffee'});
 await tick();
 try{
  root.querySelector('[data-dash="edit"]').click();
  const form=root.querySelector('[data-dash-form="tablet-grid"]');
  form.elements.columns.value='2';form.elements.rows.value='2';
  form.dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true}));
  await tick();
  assert.equal(settings.tabletColumns,2);assert.equal(settings.tabletRows,2);
  assert.equal(root.querySelectorAll('.md-grid [data-card]').length>4,true);
  const size=root.querySelector('[data-card="cash"] [data-dash="size"]');
  size.value='L';size.dispatchEvent(new window.Event('change',{bubbles:true}));
  assert.equal(root.querySelector('[data-card="cash"]').style.getPropertyValue('--md-tablet-span'),'4');
  const medium=root.querySelector('[data-card="cash"] [data-dash="size"]');
  medium.value='M';medium.dispatchEvent(new window.Event('change',{bubbles:true}));
  assert.equal(root.querySelector('[data-card="cash"]').style.getPropertyValue('--md-tablet-span'),'2');
  const smaller=root.querySelector('[data-card="cash"] [data-dash="size"]');
  smaller.value='S';smaller.dispatchEvent(new window.Event('change',{bubbles:true}));
  assert.equal(root.querySelector('[data-card="cash"]').style.getPropertyValue('--md-tablet-span'),'2');
  root.querySelector('[data-dash="edit"]').click();
  assert.equal(root.querySelector('.md-preview-canvas').style.getPropertyValue('--md-tablet-columns'),'2');
  assert.equal(root.querySelector('.md-preview-canvas').style.getPropertyValue('--md-tablet-tracks'),'4');
  assert.equal(root.querySelectorAll('.md-grid [data-card]').length,4);
  const first=root.querySelector('.md-grid [data-card]').dataset.card;
  root.querySelector('[data-dash="tablet-next"]').click();
  assert.notEqual(root.querySelector('.md-grid [data-card]').dataset.card,first);
 }finally{dom.window.close();}
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../public/map-adapter.js',import.meta.url),'utf8');
function element(){return {style:{},dataset:{},children:[],attributes:{},classList:{toggle(){}},setAttribute(k,v){this.attributes[k]=v},append(...children){this.children.push(...children)},addEventListener(){}}}
async function mount(style){let adapter,options;const markers=[];
 class Map{constructor(value){options=value}addControl(){}once(type,cb){if(type==='load')queueMicrotask(cb)}on(){}remove(){}resize(){}}
 class Marker{constructor(value){this.element=value.element;markers.push(this)}setLngLat(value){this.coords=value;return this}addTo(){return this}remove(){}}
 const context={URL,DOMException,AbortController,URLSearchParams,setTimeout,clearTimeout,window:{maplibregl:{Map,Marker,AttributionControl:class{}},ChaoqiMap:{configure(value){adapter=value}}},document:{currentScript:{src:'https://test.example/map-adapter.js'},createElement:element},fetch:async()=>({ok:true,json:async()=>style})};vm.runInNewContext(source,context);
 const api=await adapter.mount(element(),{center:{latitude:25,longitude:121},example:true});return {api,options,markers};}
test('orange and gray street colors preserve map geometry, labels and sprite icons',async()=>{
 const style={version:8,sources:{base:{type:'vector',url:'https://tiles.example/tiles.json'}},sprite:'https://tiles.example/sprite',glyphs:'https://tiles.example/{fontstack}/{range}.pbf',layers:[
 {id:'background',type:'background',paint:{'background-color':'#ff0000'}},
 {id:'water',type:'fill','source-layer':'water',source:'base',filter:['==','class','lake'],paint:{'fill-color':['match',['get','class'],'lake','#0000ff','#00ffff'],'fill-opacity':.7}},
 {id:'building',type:'fill',source:'base',paint:{'fill-color':'#ff0','fill-outline-color':'#000'}},
 {id:'road',type:'line','source-layer':'transportation',source:'base',paint:{'line-color':'#f00','line-width':['interpolate',['linear'],['zoom'],10,1,16,3]}},
 {id:'road-casing',type:'line',paint:{'line-color':'#f00'}},
 {id:'road_primary',type:'line','source-layer':'transportation',paint:{'line-color':'#f00'}},
 {id:'road_primary_casing',type:'line',paint:{'line-color':'#f00'}},
 {id:'street-label',type:'symbol','source-layer':'transportation_name',layout:{'text-field':['get','name'],'icon-image':'shield'},paint:{'text-color':'#333','text-halo-color':'#f00','icon-color':'#ff0044','icon-opacity':.9}},
 {id:'shop',type:'symbol','source-layer':'poi',paint:{'text-color':'#f00'}}]};
 const before=structuredClone(style);const {options,api}=await mount(style);assert.equal(options.style,style);assert.equal(style.layers.length,8,'existing POI privacy/filter policy unchanged');
 assert.equal(style.layers[0].paint['background-color'],'#f8f6f3');assert.equal(style.layers[1].paint['fill-color'],'#d9dcdf');assert.equal(style.layers[2].paint['fill-color'],'#e3e0db');assert.equal(style.layers[3].paint['line-color'],'#ffffff');assert.equal(style.layers[4].paint['line-color'],'#c9c5bf');assert.equal(style.layers[5].paint['line-color'],'#f5c99e');assert.equal(style.layers[6].paint['line-color'],'#d59b70');assert.equal(style.layers[7].paint['text-color'],'#413a33');assert.equal(style.layers[7].paint['icon-color'],'#ff0044');assert.equal(style.layers[7].paint['icon-opacity'],.9);
 assert.deepEqual(style.sources,before.sources);assert.equal(style.sprite,before.sprite);assert.equal(style.glyphs,before.glyphs);assert.deepEqual(style.layers[1].filter,before.layers[1].filter);assert.equal(style.layers[1].paint['fill-opacity'],.7);assert.deepEqual(style.layers[3].paint['line-width'],before.layers[3].paint['line-width']);assert.deepEqual(style.layers[7].layout,before.layers[7].layout);api.destroy();
});
test('restaurant markers show category icons while keeping accessible shop names',async()=>{
 const {api,markers}=await mount({layers:[]});
 api.setMarkers([
  {id:'coffee',label:'1',name:'嘉恩',type:'咖啡廳首頁',home:true,latitude:25,longitude:121},
  {id:'other',label:'2',name:'巢栖',latitude:25.001,longitude:121},
 ]);
 const [marker,fallback]=markers.slice(1);
 const [badge]=marker.element.children;
 assert.equal(marker.element.className,'cq-map-marker');
 assert.equal(badge.className,'cq-map-marker-badge cq-map-store-logo');
 assert.equal(badge.children[0].src,'https://test.example/icons/icon-192.png');
 assert.equal(fallback.element.children[0].children[0].src,'https://test.example/icons/cafe/dinein.svg');
 assert.equal(marker.element.attributes['aria-label'],'1 號 嘉恩，開啟店家畫面');
 assert.equal(fallback.element.attributes['aria-label'],'2 號 巢栖，查看店家小卡');
 assert.equal(marker.element.style.filter,undefined);
 assert.doesNotMatch(source,/grayscale\s*\(/);
 assert.equal(marker.element.attributes['aria-pressed'],'false');
 api.destroy();
});
test('published OpenFreeMap style: all vector color paint is covered while sources, geometry and icons stay identical',async()=>{
 const original=JSON.parse(readFileSync(new URL('../public/map-streets-style.json',import.meta.url),'utf8'));
 assert.ok(original.layers.length>80,'exercise the actual published style, not the small fixture');
 const input=structuredClone(original),{options,api}=await mount(input),actual=options.style;
 const expectedLayers=original.layers.filter(layer=>layer['source-layer']!=='poi'&&(layer.type!=='symbol'||layer['source-layer']==='transportation_name'));
 assert.equal(actual.layers.length,expectedLayers.length);
 const colorProperties=new Set(['background-color','fill-color','fill-outline-color','fill-extrusion-color','line-color','text-color','text-halo-color']);
 const palette=new Set(['#f8f6f3','#d9dcdf','#e3e0db','#efedea','#c3c8cd','#c9c5bf','#ffffff','#b7b2ac','#413a33','#d59b70','#f5c99e']);
 let paints=0,labels=0;
 for(let i=0;i<actual.layers.length;i++){
  const result=actual.layers[i],before=expectedLayers[i];
  const structural=value=>Object.fromEntries(Object.entries(value).filter(([key])=>key!=='paint'));
  assert.deepEqual(structural(result),structural(before),before.id+' retains source, zoom, filter, layout and icon-image');
  for(const [key,value] of Object.entries(result.paint||{})){
   if(colorProperties.has(key)){assert.ok(palette.has(value),before.id+' '+key+' is in the orange/gray/white palette');paints++}
   else if(key==='raster-saturation'&&result.type==='raster')assert.equal(value,-1);
   else assert.deepEqual(value,before.paint[key],before.id+' '+key+' unchanged (includes sprite patterns, widths, opacity and extrusion geometry)');
  }
  if(result.paint?.['text-color']){assert.equal(result.paint['text-color'],'#413a33');labels++}
 }
 assert.ok(paints>80);assert.equal(labels,3);assert.deepEqual(Object.fromEntries(Object.entries(actual).filter(([key])=>key!=='layers')),Object.fromEntries(Object.entries(original).filter(([key])=>key!=='layers')),'all style-level sources, glyphs, sprites and metadata unchanged');
 // WCAG luminance: dark gray street labels retain >4.5 contrast even on the darkest palette surface.
 const luminance=hex=>{const rgb=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722};
 assert.ok((luminance('#d59b70')+.05)/(luminance('#413a33')+.05)>4.5);api.destroy();
});

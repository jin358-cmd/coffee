import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const source=readFileSync(new URL('../public/coffee-navigation.js',import.meta.url),'utf8');

test('shop navigation keeps the demo route through stalled GPS, then replaces it with the current route',async()=>{
  const nodes=new Map();
  const frames=[];
  const timers=new Map();
  let onPosition,expiry=0,routeRequests=0;
  const host={
    querySelector(selector){
      if(!nodes.has(selector))nodes.set(selector,{});
      return nodes.get(selector);
    },
    getBoundingClientRect:()=>({bottom:170}),
    closest:()=>({getBoundingClientRect:()=>({top:0})}),
  };
  const position={coords:{longitude:120.1857,latitude:23.0131}};
  const route=[[120.1857,23.0131],[120.18565,23.0123],[120.1865,23.012]];
  const context={
    window:{},AbortController,
    navigator:{geolocation:{getCurrentPosition(success){onPosition=success;}}},
    setTimeout(callback){timers.set(++expiry,callback);return expiry;},
    clearTimeout:id=>timers.delete(id),
    async fetch(){
      routeRequests++;
      return {ok:true,json:async()=>({routes:[{geometry:{type:'LineString',coordinates:route},distance:143,duration:120}]})};
    },
  };
  vm.runInNewContext(source,context);
  const stop=context.window.CoffeeNavigation.shop(host,{
    name:'嘉恩咖啡',latitude:23.012010031491034,longitude:120.18650587140326,
  },{setNavigation:frame=>frames.push(frame)});
  const status=nodes.get('[data-mini-map-status]');
  const locate=nodes.get('[data-mini-map-locate]');
  const demo=nodes.get('[data-mini-map-sample]');
  const follow=nodes.get('[data-shop-follow]');
  assert.match(status.textContent,/^示範路線/);
  assert.equal(frames.at(-1).coordinates.length,5);
  assert.equal(routeRequests,0);
  locate.onclick();
  assert.match(status.textContent,/正在取得目前位置.*示範路線/);
  assert.equal(demo.disabled,false);
  assert.ok(locate.disabled);
  timers.values().next().value();
  assert.match(status.textContent,/暫時無法取得位置.*示範路線/);
  assert.equal(locate.disabled,false);
  onPosition(position);
  assert.equal(routeRequests,0);

  locate.onclick();
  const previousPositionCallback=onPosition;
  demo.onclick();
  previousPositionCallback(position);
  assert.match(status.textContent,/^示範路線/);
  assert.equal(routeRequests,0);

  locate.onclick();
  onPosition(position);
  await new Promise(resolve=>setImmediate(resolve));
  assert.match(status.textContent,/^行車路線/);
  assert.equal(follow.hidden,false);
  assert.equal(frames.at(-1).coordinates,route);
  assert.equal(timers.size,0);
  stop();
  assert.equal(frames.at(-1).fit,false);
});

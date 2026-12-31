import test from 'node:test';import assert from 'node:assert/strict';import {installVoiceContextGuard} from '../public/voice/context-guard.mjs';
test('equivalent preferences do not interrupt; branch change revokes; inactive changes do not start',()=>{
 const target=new EventTarget();let p={branch:'a',region:'tainan',enabled:['food','food.menu']},active=true,stops=0;
 const remove=installVoiceContextGuard({target,preferences:()=>p,isActive:()=>active,stop:()=>{stops++;active=false;}});
 p.enabled.reverse();target.dispatchEvent(new Event('chaoxi-layer-change'));assert.equal(stops,0);
 p.branch='b';target.dispatchEvent(new Event('chaoxi-layer-change'));assert.equal(stops,1);
 p.enabled=[];target.dispatchEvent(new Event('chaoxi-layer-change'));assert.equal(stops,1);remove();
});

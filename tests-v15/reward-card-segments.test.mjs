import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import test from 'node:test';

const window={addEventListener(){}};
const document={addEventListener(){}};
runInNewContext(readFileSync(new URL('../public/coffee-rewards.js',import.meta.url),'utf8'),
  {window,document,location:{search:''},URLSearchParams});
const {cardSegments}=window.CoffeeRewards;

test('unredeemed points start a second card only after passing the card threshold',()=>{
  const card=points=>({points,cost:5,rewards:[{cost:5},{cost:10}]});
  const pointsOf=total=>Array.from(cardSegments(card(total)),({points})=>points);
  assert.deepEqual(pointsOf(5),[5]);
  assert.deepEqual(pointsOf(6),[5,1]);
  assert.deepEqual(pointsOf(10),[5,5]);
  assert.deepEqual(pointsOf(11),[5,5,1]);
  assert.deepEqual(pointsOf(1),[1]);
});

test('configured reward threshold determines the next card',()=>{
  const cards=cardSegments({points:9,cost:5,rewards:[{cost:8}]});
  assert.deepEqual(Array.from(cards,({points,threshold})=>[points,threshold]),[[8,8],[1,8]]);
});

test('card size is independent of reward redemption thresholds',()=>{
  const cards=cardSegments({points:17,cardPoints:8,rewards:[{cost:5},{cost:20}]});
  assert.deepEqual(Array.from(cards,({points,threshold})=>[points,threshold]),[[8,8],[8,8],[1,8]]);
});

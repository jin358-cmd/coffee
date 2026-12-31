import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {isValidCoordinate, straightLineDistanceMeters, nearestAttractions, selectNumberedAttraction, formatStraightLineDistance} from '../public/attractions-data.mjs';
const pack = JSON.parse(readFileSync(new URL('../public/data/tainan-attractions.json', import.meta.url)));

test('official Tainan attraction snapshot has real bounded unique coordinates and attribution', () => {
  assert.equal(pack.recordCount, 566); assert.equal(pack.records.length, 566);
  assert.equal(pack.region, 'tainan'); assert.equal(pack.schemaVersion, 1);
  assert.equal(new Set(pack.records.map(r => r.id)).size, 566);
  assert.match(pack.license, /twtainan.net\/zh-tw\/openapipolicy/);
  assert.match(pack.coverage, /不是全國/);
  assert.equal(pack.sourceSha256.length, 64);
  for (const r of pack.records) {
    assert.ok(isValidCoordinate(r));
    assert.ok(r.lat >= 22.8 && r.lat <= 23.5 && r.lng >= 120 && r.lng <= 120.7);
    assert.ok(r.name && r.source === pack.source && r.attribution === pack.attribution && r.retrievedAt);
  }
  const landmark = pack.records.find(r => r.id === '466');
  assert.equal(landmark.name, '南鯤鯓代天府'); assert.equal(landmark.lat, 23.28647); assert.equal(landmark.lng, 120.14159);
});
test('missing, nonnumeric and invalid origin never silently uses a demo point', () => {
  for (const point of [null, {}, {lat:null,lng:0}, {lat:'23',lng:120}, {lat:NaN,lng:120}, {lat:91,lng:120}]) {
    assert.equal(isValidCoordinate(point), false);
    assert.throws(() => nearestAttractions(pack.records, point), /location_required/);
  }
});
test('great-circle distances are symmetric and handle wraparound and antipodes', () => {
  const a={lat:0,lng:0}, b={lat:0,lng:1};
  assert.equal(straightLineDistanceMeters(a,a),0);
  assert.ok(Math.abs(straightLineDistanceMeters(a,b)-111195)<1);
  assert.equal(straightLineDistanceMeters(a,b),straightLineDistanceMeters(b,a));
  assert.ok(straightLineDistanceMeters({lat:0,lng:179.9},{lat:0,lng:-179.9})<23000);
  assert.ok(Number.isFinite(straightLineDistanceMeters(a,{lat:0,lng:180})));
});
test('nearest five are deterministically numbered without mutating input; selection retains displayed identity', () => {
  const rows=Array.from({length:7},(_,i)=>({id:String(i),name:'A'+i,lat:23+i/100,lng:120}));
  const original=JSON.stringify(rows);
  const ranked=nearestAttractions(rows,{lat:23,lng:120});
  assert.equal(ranked.length,5); assert.deepEqual(ranked.map(r=>r.number),[1,2,3,4,5]);
  assert.equal(selectNumberedAttraction(ranked,2).id,'1');
  assert.equal(selectNumberedAttraction(ranked,6),null);
  assert.equal(selectNumberedAttraction(ranked,'2'),null);
  assert.equal(selectNumberedAttraction(null,1),null);
  assert.equal(JSON.stringify(rows),original);
  assert.ok(ranked.every((r,i)=>!i||r.distanceMeters>=ranked[i-1].distanceMeters));
});
test('bad and duplicate records are excluded, never invented to fill five', () => {
  const a={id:'1',name:'A',lat:23,lng:120};
  assert.equal(nearestAttractions([a,a,{...a,id:'2',lat:null},{...a,id:'3',name:''}],a).length,1);
  assert.deepEqual(nearestAttractions([],a),[]);
  assert.throws(()=>nearestAttractions(null,a),/data_required/);
  assert.throws(()=>nearestAttractions([a],a,6),/limit/);
  assert.equal(formatStraightLineDistance(NaN),'距離未知');
  assert.match(formatStraightLineDistance(1234),/1.2 公里（直線）/);
});

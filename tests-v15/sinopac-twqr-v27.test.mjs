import {test} from 'node:test';
import assert from 'node:assert/strict';
import {prepare} from '../merchant-payments/sinopac/services.mjs';

test('V2.7 TWQR POS uses OfflineCreate and queries by PayType T and order number',()=>{
 const urls={backend:'https://merchant.example/notify'};
 const code='YWhPCKAAAAFylQABwVwyNTQxMjAyNjEwMzAxMDM3NDI4MDcwMDAwMDAwMDE4MDE4MDAwMzcyMDQgICAgICAgICAgICAgIDAwMDE4MDE4MDAwMzcyMDQIMDAwMDAwMDEACDFDNUE0NDlEMg==';
 const created=prepare('OfflineCreate',{OrderNo:'TWQR0001',Amount:50000,PrdtName:'TWQR 支付訂單',PayType:'T',PayCode:code},urls);
 assert.deepEqual(created,{OrderNo:'TWQR0001',Amount:50000,PrdtName:'TWQR 支付訂單',PayType:'T',PayCode:code,BackendURL:urls.backend});
 assert.deepEqual(prepare('OrderQuery',{OrderNo:'TWQR0001',PayType:'T'},{}),{OrderNo:'TWQR0001',PayType:'T'});
 assert.throws(()=>prepare('OrderQuery',{OrderNo:'TWQR0001',PayType:'T',PayFlag:'Y'},{}),/只接受/);
 assert.throws(()=>prepare('OfflineCreate',{OrderNo:'TWQR0001',Amount:50000,PrdtName:'TWQR',PayType:'T',PayTypeSub:'Jko',PayCode:code},{}),/不使用/);
});

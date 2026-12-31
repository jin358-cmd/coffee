import test from 'node:test';import assert from 'node:assert/strict';import {resolveMenuCategory} from '../public/voice/menu-category.mjs';
test('hotpot aliases require actual uniquely enabled canonical category',()=>{
 for(const q of ['火鍋與熱炒','火鍋','熱炒','火锅'])assert.equal(resolveMenuCategory(q,['火鍋與熱炒']),'火鍋與熱炒');
 assert.equal(resolveMenuCategory('火鍋',[]),null);assert.equal(resolveMenuCategory('火鍋',['火鍋','火鍋與熱炒']),'火鍋');
 assert.equal(resolveMenuCategory('火鍋和海鮮',['火鍋與熱炒']),null);
 assert.equal(resolveMenuCategory('夜市街食',['夜市與街頭小吃'],()=>['夜市街食']),'夜市與街頭小吃');
});

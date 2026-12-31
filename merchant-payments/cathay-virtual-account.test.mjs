import test from 'node:test';
import assert from 'node:assert/strict';
import { cathayCheckDigit, cathayVirtualAccount, isCathayVirtualAccount } from './cathay-virtual-account.mjs';

test('matches the 14-digit example in Cathay email and worksheet', () => {
  assert.equal(cathayCheckDigit('8108123456789'), '5');
  assert.equal(cathayVirtualAccount('8888', '043000001'), '88880430000018');
  assert.equal(isCathayVirtualAccount('88880430000018', '8888'), true);
  assert.equal(isCathayVirtualAccount('88880430000017', '8888'), false);
});

test('requires a bank-assigned prefix and exactly nine merchant digits', () => {
  assert.throws(() => cathayVirtualAccount('', '043000001'));
  assert.throws(() => cathayVirtualAccount('8888', '43000001'));
});

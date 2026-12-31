import test from 'node:test';
import assert from 'node:assert/strict';
import {demoAccount,demoAmount,simulatedTransfer} from '../public/merchant-payments/cathay-checkout-preview/simulation.js';
import {isCathayVirtualAccount} from '../public/merchant-payments/cathay-calculator.js';

test('Cathay transfer rehearsal uses the worksheet example and checks the mock amount',()=>{
  assert.equal(demoAccount.length,14);
  assert.ok(isCathayVirtualAccount(demoAccount,'8888'));
  assert.deepEqual(simulatedTransfer(demoAmount),{status:'submitted',amount:150});
  assert.deepEqual(simulatedTransfer(100),{status:'mismatch',amount:100,expected:150});
  assert.deepEqual(simulatedTransfer(0),{status:'invalid'});
});

import {cathayVirtualAccount} from '../cathay-calculator.js';

// Published bank worksheet example only. This is never a payable account.
export const demoAccount=cathayVirtualAccount('8888','043000001');
export const demoAmount=150;

export function simulatedTransfer(amount,expected=demoAmount){
  if(!Number.isSafeInteger(amount)||amount<1)return {status:'invalid'};
  return amount===expected?{status:'submitted',amount}:{status:'mismatch',amount,expected};
}

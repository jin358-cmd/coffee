import { stageOrigin } from './stage-origin.mjs';
import {sinopacStageCheckoutEnabled} from './merchant-payments/sinopac.mjs';
import {quickTestMethods} from './merchant-payments/sinopac/quick-tests.mjs';
import {sinopacSandboxAllowed} from './merchant-payments/sinopac/index.mjs';
import {linePayStageStore} from './merchant-payments/stage-orders.mjs';

// The fixed test site's new checkout options. Historical orders retain their original method.
export const STAGE_PAYMENT_METHODS = Object.freeze(['cash', 'apple_pay', 'line_pay', 'twqr']);
export const SINOPAC_SIM_METHODS = Object.freeze(Object.keys(quickTestMethods).map(method => 'sinopac_' + method));

export async function stageSinopacQuickResults(env) {
  const binding = env.MERCHANT_PAYMENT_STORE;
  if (!sinopacSandboxAllowed(env) || env.MERCHANT_PAYMENT_ORIGIN !== stageOrigin(env) ||
      typeof binding?.idFromName !== 'function') return {};
  try {
    const store = binding.get(binding.idFromName('merchant-payments:v1:' + linePayStageStore));
    const response = await store.fetch(new Request('https://merchant-payments.internal/sinopac-console/checkout-results/' + linePayStageStore,
      {method:'POST',body:'null'}));
    if (!response.ok) throw Error();
    const results = await response.json();
    return Object.fromEntries(Object.keys(quickTestMethods).filter(method=>Object.hasOwn(results,method)).map(method=>['sinopac_'+method,results[method]]));
  } catch {
    throw Error('sinopac_results_unavailable');
  }
}

export function stagePaymentVisibleByDefault(env, method) {
  return !SINOPAC_SIM_METHODS.includes(method) || sinopacStageCheckoutEnabled(env, method);
}

export async function stageSimulationAllowed(env, method) {
  return STAGE_PAYMENT_METHODS.includes(method) ||
    SINOPAC_SIM_METHODS.includes(method) && !sinopacStageCheckoutEnabled(env, method) && Object.hasOwn(await stageSinopacQuickResults(env), method);
}

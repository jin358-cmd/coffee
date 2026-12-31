// The Node tests exercise the Worker fetch handler with injected bindings.
// Durable Object storage and RPC are exercised separately in workerd.
import { registerHooks } from 'node:module';

registerHooks({
 resolve(specifier, context, next) {
  if (specifier === 'cloudflare:workers') {
   return { url: 'data:text/javascript,export class DurableObject {}', shortCircuit: true };
  }
  return next(specifier, context);
 }
});

// Each deployment pins payment requests and provider callbacks to its own origin.
export function stageOrigin(env) {
  const configured = env.COFFEE_STAGE_ORIGIN;
  if (!configured) return null;
  try {
    const url = new URL(configured);
    if (url.origin !== configured) return null;
    if (url.protocol === 'https:' || (url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))) {
      return url.origin;
    }
  } catch {
    return null;
  }
  return null;
}

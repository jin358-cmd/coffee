// Resolve a customer utterance against the current menu before invoking any UI action.
export function resolveVoiceAction({ transcript, pendingItemId, menu }) {
  const text = String(transcript ?? '').trim().replace(/[。！!，,\s]+$/u, '');
  const findItem = (name) => {
    const matches = menu.filter((item) => item.name === name);
    return matches.length === 1 ? matches[0] : undefined;
  };
  if (!text) return { type: 'none' };
  if (/^(不用|不要|取消|先不用)(了|謝謝)?$/u.test(text)) return { type: 'dismiss' };

  if (pendingItemId && /^(?:(?:好(?:的)?|可以|是的|要)(?:[，,\s]*(?:請)?幫我(?:打開|轉過去|切過去))?|(?:請)?幫我(?:打開|轉過去|切過去))$/u.test(text)) {
    return menu.some((item) => item.id === pendingItemId)
      ? { type: 'open-item', itemId: pendingItemId }
      : { type: 'dismiss' };
  }

  const match = text.match(/^(?:(?:好(?:的)?)[，,\s]*)?(?:請)?幫我(?:加|點)([1-9１-９一二兩三四五六七八九十]+)份(.+)$/u)
    ?? text.match(/^(?:(?:好(?:的)?)[，,\s]*)?(?:請)?幫我(?:加|點)(.+?)([1-9１-９一二兩三四五六七八九十]+)份$/u)?.map((value, index, groups) => index === 1 ? groups[2] : index === 2 ? groups[1] : value);
  if (!match) return { type: 'none' };

  const number = match[1].normalize('NFKC');
  const digits = { 一: 1, 二: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };
  const quantity = digits[number] ?? Number(number);
  const item = findItem(match[2].trim());
  if (!item || !Number.isSafeInteger(quantity) || quantity < 1) return { type: 'clarify' };
  if (item.soldOut || item.available === false) return { type: 'unavailable', itemId: item.id };
  if (item.requiresOptions || (item.options?.length ?? 0) > 1) {
    return { type: 'clarify-options', itemId: item.id, quantity };
  }
  return { type: 'add-to-cart', itemId: item.id, quantity };
}

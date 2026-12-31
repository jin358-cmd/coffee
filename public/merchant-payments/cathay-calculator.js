// Cathay United Bank 14-digit account check digit, per the merchant worksheet.
const weights = '4567891234567';

export function cathayCheckDigit(first13) {
  if (!/^\d{13}$/.test(first13)) throw new TypeError('Expected the first 13 account digits');
  const sum = [...first13].reduce((total, digit, index) =>
    total + (Number(digit) * Number(weights[index])) % 10, 0);
  return String((10 - sum % 10) % 10);
}

export function cathayVirtualAccount(prefix, merchantDigits) {
  if (!/^\d{4}$/.test(prefix)) throw new TypeError('Expected the bank-assigned four-digit prefix');
  if (!/^\d{9}$/.test(merchantDigits)) throw new TypeError('Expected nine merchant-assigned digits');
  const first13 = prefix + merchantDigits;
  return first13 + cathayCheckDigit(first13);
}

export function isCathayVirtualAccount(account, prefix) {
  return /^\d{14}$/.test(account) && /^\d{4}$/.test(prefix) &&
    account.startsWith(prefix) && cathayCheckDigit(account.slice(0, 13)) === account[13];
}

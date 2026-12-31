import { PaymentError } from './client.mjs';

const fields = {
  SINOPAC_SHOP_NO: { label: '商店編號（ShopNo）', format: /^[a-z0-9_-]{1,20}$/i },
  SINOPAC_X_KEYID: { label: 'X-Key', format: /^[a-z0-9-]{1,128}$/i },
  ...Object.fromEntries(['A1', 'A2', 'B1', 'B2'].map(label => [
    'SINOPAC_HASH_' + label, { label, format: /^[a-f0-9]{16}$/i }
  ]))
};

export function parseSandboxCredentials(input) {
  if (typeof input !== 'string' || !input.trim()) throw new PaymentError('請貼上永豐沙箱開通資料。');
  const lines = input.normalize('NFKC').split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const credentials = {};
  for (const [index, line] of lines.entries()) {
    const entry = line.match(/^《?([a-z0-9_ -]+|商店編號)》?\s*[:=]\s*(.*)$/i);
    if (!entry) continue;
    const label = entry[1].trim().toUpperCase();
    const name = label === '商店編號' || label === 'SHOPNO' ? 'SINOPAC_SHOP_NO'
      : /^X[ -]?KEY(?:ID)?$/.test(label) ? 'SINOPAC_X_KEYID'
      : /^[AB][12]$/.test(label) ? 'SINOPAC_HASH_' + label : label;
    if (!Object.hasOwn(fields, name)) continue;
    let value = entry[2].trim();
    if (name === 'SINOPAC_X_KEYID') {
      // The bank's notice may put the expiry in parentheses and the key on its own line.
      value = value.replace(/^\([^)]*\)\s*/, '') || lines[index + 1] || '';
    }
    const field = fields[name];
    if (!field.format.test(value)) throw new PaymentError(field.label + ' 的格式有誤。');
    if (Object.hasOwn(credentials, name)) throw new PaymentError(field.label + ' 重複，請一次只貼一間商店的資料。');
    credentials[name] = value;
  }
  const missing = Object.keys(fields).filter(name => !Object.hasOwn(credentials, name));
  if (missing.length) throw new PaymentError('缺少 ' + missing.map(name => fields[name].label).join('、') + '。');
  return credentials;
}

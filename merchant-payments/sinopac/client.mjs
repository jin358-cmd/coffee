import { createCipheriv, createDecipheriv, createHash, timingSafeEqual } from 'node:crypto';

const endpoint = 'https://apisbx.sinopac.com/funBIZ-Sbx/QPay.WebAPI/api/';
const version = '1.0.0';
const sha256 = value => createHash('sha256').update(value).digest('hex').toUpperCase();
const iv = nonce => sha256(nonce).slice(-16);

export class PaymentError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

export function hashId(parts) {
  if (parts.length !== 4 || parts.some(part => !/^[0-9a-f]{16}$/i.test(part))) {
    throw new PaymentError('請設定永豐提供的四組 16 碼十六進位 Hash。', 503);
  }
  return [0, 2].map(i => (BigInt('0x' + parts[i]) ^ BigInt('0x' + parts[i + 1]))
    .toString(16).padStart(16, '0')).join('').toUpperCase();
}

export function sign(payload, nonce, key) {
  const content = Object.entries(payload)
    .filter(([, value]) => value != null && typeof value !== 'object' && String(value).trim() !== '')
    .sort(([a], [b]) => a.toLowerCase() < b.toLowerCase() ? -1 : a.toLowerCase() > b.toLowerCase() ? 1 : 0)
    .map(([name, value]) => name + '=' + String(value).trim()).join('&');
  return sha256(content + nonce + key);
}

export function encrypt(payload, nonce, key) {
  const cipher = createCipheriv('aes-256-cbc', key, iv(nonce));
  return Buffer.concat([cipher.update(Buffer.from(JSON.stringify(payload), 'utf8')), cipher.final()])
    .toString('hex').toUpperCase();
}

export function decrypt(message, nonce, key) {
  if (typeof message !== 'string' || !/^(?:[0-9a-f]{32})+$/i.test(message)) throw new Error('Invalid ciphertext');
  const cipher = createDecipheriv('aes-256-cbc', key, iv(nonce));
  return JSON.parse(Buffer.concat([cipher.update(Buffer.from(message, 'hex')), cipher.final()]).toString('utf8'));
}

export function createClient({ shopNo, keyId, key, fetcher = globalThis.fetch }) {
  async function post(path, body) {
    let response;
    let data;
    try {
      response = await fetcher(endpoint + path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-KEYID': keyId },
        body: JSON.stringify(body),
        redirect: 'manual',
        signal: AbortSignal.timeout(15000)
      });
      data = await response.json().catch(() => null);
    } catch {
      throw new PaymentError('無法連線至永豐沙箱。若剛送出交易，請先用原訂單編號查詢。', 502);
    }
    if (!response.ok || !data || typeof data !== 'object') {
      const hint = response.status === 499 ? '，請確認來源 IP 已加入白名單'
        : response.status === 401 ? '，請確認 X-KEYID 和商店憑證' : '';
      throw Object.assign(new PaymentError('永豐沙箱 HTTP ' + response.status + hint + '。', 502),
        { httpStatus: response.status });
    }
    return data;
  }

  return async (service, input) => {
    const payload = { ...input, ShopNo: shopNo };
    const { Nonce: nonce } = await post('Nonce', { ShopNo: shopNo });
    if (typeof nonce !== 'string' || !nonce) throw new PaymentError('永豐沙箱未回傳 Nonce，請確認商店代號。', 502);
    const envelope = await post('Order', {
      Version: version, ShopNo: shopNo, APIService: service, Nonce: nonce,
      Sign: sign(payload, nonce, key), Message: encrypt(payload, nonce, key)
    });
    try {
      if (envelope.ShopNo !== shopNo || envelope.APIService !== service ||
          typeof envelope.Nonce !== 'string' || typeof envelope.Sign !== 'string' ||
          !/^[0-9a-f]{64}$/i.test(envelope.Sign)) throw new Error('Invalid envelope');
      const data = decrypt(envelope.Message, envelope.Nonce, key);
      const actual = Buffer.from(envelope.Sign, 'hex');
      const expected = Buffer.from(sign(data, envelope.Nonce, key), 'hex');
      if (!timingSafeEqual(actual, expected) || (data.ShopNo != null && data.ShopNo !== shopNo)) {
        throw new Error('Invalid response signature');
      }
      return data;
    } catch {
      throw new PaymentError('永豐沙箱回應未通過解密、簽章或商店驗證。', 502);
    }
  };
}

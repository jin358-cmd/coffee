import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

const digestPattern = /^[a-f0-9]{64}$/;
export const adminPasswordKey = 'merchant-admin-password';
export const validNewPassword = value => typeof value === 'string' && /^[!-~]{12,128}$/.test(value);

export function matchesLegacyPassword(value, expected) {
  return typeof value === 'string' && typeof expected === 'string' && digestPattern.test(expected) &&
    timingSafeEqual(createHash('sha256').update(value).digest(), Buffer.from(expected, 'hex'));
}

async function derive(password, salt) {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' }, material, 256);
  return Buffer.from(bits);
}

export async function matchesStoredPassword(password, record) {
  return validNewPassword(password) && verifyPasswordRecord(password, record);
}

export async function verifyPasswordRecord(password, record) {
  if (!/^[a-f0-9]{32}$/.test(record.salt) || !digestPattern.test(record.digest)) return false;
  return timingSafeEqual(await derive(password, Buffer.from(record.salt, 'hex')), Buffer.from(record.digest, 'hex'));
}

export async function newPasswordRecord(password, usedRecoveryHash) {
  const salt = randomBytes(16);
  const digest = await derive(password, salt);
  return { salt: salt.toString('hex'), digest: digest.toString('hex'), usedRecoveryHash };
}

export function activeRecoveryHash(value, record) {
  const match = value?.match(/^([a-f0-9]{64}):(\d{10,13})$/);
  if (!match || Number(match[2]) <= Date.now() || match[1] === record?.usedRecoveryHash) return null;
  return match[1];
}

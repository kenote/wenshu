import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'

const scryptAsync = promisify(scrypt) as (
  password: string,
  salt: Buffer,
  keylen: number,
  options: { N: number; r: number; p: number },
) => Promise<Buffer>

const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1 }
const KEY_LENGTH = 64

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16)
  const derived = await scryptAsync(password, salt, KEY_LENGTH, SCRYPT_PARAMS)
  return [
    'scrypt',
    String(SCRYPT_PARAMS.N),
    String(SCRYPT_PARAMS.r),
    String(SCRYPT_PARAMS.p),
    salt.toString('hex'),
    derived.toString('hex'),
  ].join('$')
}

function fromHex(value: string): Buffer | null {
  if (value.length === 0 || value.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(value)) {
    return null
  }
  return Buffer.from(value, 'hex')
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$')
  if (parts.length !== 6 || parts[0] !== 'scrypt') {
    return false
  }

  const n = Number(parts[1])
  const r = Number(parts[2])
  const p = Number(parts[3])
  if (!Number.isInteger(n) || !Number.isInteger(r) || !Number.isInteger(p) || n <= 1 || r <= 0 || p <= 0) {
    return false
  }

  const salt = fromHex(parts[4] ?? '')
  const expected = fromHex(parts[5] ?? '')
  if (!salt || !expected) {
    return false
  }

  let derived: Buffer
  try {
    derived = await scryptAsync(password, salt, expected.length, { N: n, r, p })
  } catch {
    return false
  }

  if (derived.length !== expected.length) {
    return false
  }
  return timingSafeEqual(derived, expected)
}

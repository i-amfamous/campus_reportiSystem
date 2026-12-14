import argon2 from 'argon2';
import crypto from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(crypto.scrypt) as (
  password: string | Buffer,
  salt: string | Buffer,
  keylen: number,
  options: crypto.ScryptOptions,
) => Promise<Buffer>;

/**
 * Password hashing with argon2id (OWASP-recommended KDF).
 * Format: `$argon2id$v=19$m=<memory>,t=<time>,p=<parallelism>$<base64salt>$<base64hash>`.
 * Default parameters: m=65536 (64MB), t=3, p=2 – resistant to GPU/ASIC attacks.
 *
 * Falls back to verifying scrypt hashes for existing accounts migrating from the
 * previous system. New passwords are always hashed with argon2id.
 */
export async function hashPassword(password: string): Promise<string> {
  const hashed = await argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: 65536,
    timeCost: 3,
    parallelism: 2,
  });
  return hashed;
}

/**
 * Verifies a password against a stored hash.
 * Supports both argon2id (new) and scrypt (legacy) hash formats.
 * Returns true if the password matches either format.
 */
export async function verifyPassword(
  password: string,
  storedHash: string | null,
): Promise<boolean> {
  if (!storedHash) return false;

  // Try argon2id first (new hashes)
  try {
    const valid = await argon2.verify(storedHash, password);
    if (valid) return true;
  } catch {
    // argon2 verify threw – not an argon2 hash, try scrypt below
  }

  // Try scrypt (legacy hashes from before the migration)
  if (storedHash.startsWith('scrypt$')) {
    const parts = storedHash.split('$');
    if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
    const [, nRaw, rRaw, pRaw, saltHex, hashHex] = parts as [
      string,
      string,
      string,
      string,
      string,
      string,
    ];
    const N = Number(nRaw);
    const r = Number(rRaw);
    const p = Number(pRaw);
    if (!Number.isFinite(N) || !Number.isFinite(r) || !Number.isFinite(p))
      return false;
    const salt = Buffer.from(saltHex, 'hex');
    const expected = Buffer.from(hashHex, 'hex');
    try {
      const derived = await scrypt(password.normalize('NFKC'), salt, expected.length, {
        N,
        r,
        p,
        maxmem: 256 * 1024 * 1024,
      });
      return crypto.timingSafeEqual(derived, expected);
    } catch {
      return false;
    }
  }

  // Unknown hash format
  return false;
}

/** URL-safe random token used for verification, reset and invitation links. */
export function generateToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

/** Deterministic hash of a token (tokens are stored hashed, never in plaintext). */
export function hashToken(token: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(token).digest('hex');
}

/** Constant-time comparison of two hex digests. */
export function safeCompare(a: string, b: string): boolean {
  const bufferA = Buffer.from(a);
  const bufferB = Buffer.from(b);
  if (bufferA.length !== bufferB.length) return false;
  return crypto.timingSafeEqual(bufferA, bufferB);
}

/** Random hex token used as a session cookie value. */
export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function sha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

/**
 * Encrypt a one-time secret before it is written to the notification outbox.
 * AES-256-GCM keeps credentials unreadable in the database while still
 * allowing the delivery worker to render the message, including on retries.
 */
export function sealSecret(value: string, secret: string): string {
  const iv = crypto.randomBytes(12);
  const key = crypto.createHash('sha256').update(secret).digest();
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return [
    'v1',
    iv.toString('base64url'),
    cipher.getAuthTag().toString('base64url'),
    encrypted.toString('base64url'),
  ].join(':');
}

/** Returns null when the sealed value is missing, corrupt or tampered with. */
export function openSecret(sealed: string, secret: string): string | null {
  const [version, ivPart, tagPart, dataPart] = sealed.split(':');
  if (version !== 'v1' || !ivPart || !tagPart || !dataPart) return null;
  try {
    const key = crypto.createHash('sha256').update(secret).digest();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivPart, 'base64url'));
    decipher.setAuthTag(Buffer.from(tagPart, 'base64url'));
    return Buffer.concat([
      decipher.update(Buffer.from(dataPart, 'base64url')),
      decipher.final(),
    ]).toString('utf8');
  } catch {
    return null;
  }
}

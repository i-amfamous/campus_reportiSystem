import { createPublicKey, verify as verifySignature } from 'node:crypto';
import { getConfig } from '../../config/env';
import { badRequest, unauthenticated } from '../../lib/errors';

interface GoogleJwk {
  kid: string;
  kty: string;
  alg?: string;
  use?: string;
  n: string;
  e: string;
}

interface GoogleClaims {
  iss?: string;
  aud?: string | string[];
  azp?: string;
  sub?: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
  exp?: number;
  iat?: number;
}

let cachedKeys: { keys: GoogleJwk[]; expiresAt: number } | null = null;

async function getGoogleKeys(forceRefresh = false): Promise<GoogleJwk[]> {
  if (!forceRefresh && cachedKeys && cachedKeys.expiresAt > Date.now()) return cachedKeys.keys;

  const response = await fetch('https://www.googleapis.com/oauth2/v3/certs');
  if (!response.ok) throw unauthenticated('Google sign-in is temporarily unavailable. Please try again.');
  const body = (await response.json()) as { keys?: GoogleJwk[] };
  if (!Array.isArray(body.keys)) throw unauthenticated('Google sign-in could not be verified.');
  const maxAge = Number(response.headers.get('cache-control')?.match(/max-age=(\d+)/)?.[1] ?? 3600);
  cachedKeys = { keys: body.keys, expiresAt: Date.now() + Math.max(60, maxAge) * 1000 };
  return cachedKeys.keys;
}

/** Verify Google's signed OpenID Connect ID token and return trusted claims. */
export async function verifyGoogleCredential(credential: string): Promise<Required<Pick<GoogleClaims, 'email' | 'name' | 'sub'>>> {
  const clientId = getConfig().GOOGLE_CLIENT_ID;
  if (!clientId) throw badRequest('Google sign-in has not been configured for this deployment.');

  const parts = credential.split('.');
  if (parts.length !== 3) throw unauthenticated('Google sign-in could not be verified.');

  let header: { alg?: string; kid?: string };
  let claims: GoogleClaims;
  const [encodedHeader, encodedClaims, encodedSignature] = parts;
  try {
    header = JSON.parse(Buffer.from(encodedHeader!, 'base64url').toString('utf8')) as typeof header;
    claims = JSON.parse(Buffer.from(encodedClaims!, 'base64url').toString('utf8')) as GoogleClaims;
  } catch {
    throw unauthenticated('Google sign-in could not be verified.');
  }

  if (header.alg !== 'RS256' || !header.kid) throw unauthenticated('Google sign-in could not be verified.');
  let jwk = (await getGoogleKeys()).find((key) => key.kid === header.kid);
  if (!jwk) jwk = (await getGoogleKeys(true)).find((key) => key.kid === header.kid);
  if (!jwk || jwk.kty !== 'RSA' || (jwk.alg && jwk.alg !== 'RS256')) {
    throw unauthenticated('Google sign-in could not be verified.');
  }

  const validSignature = verifySignature(
    'RSA-SHA256',
    Buffer.from(`${encodedHeader}.${encodedClaims}`),
    createPublicKey({ key: { kty: jwk.kty, n: jwk.n, e: jwk.e } as never, format: 'jwk' }),
    Buffer.from(encodedSignature!, 'base64url'),
  );
  const audienceMatches = Array.isArray(claims.aud)
    ? claims.aud.includes(clientId) && claims.azp === clientId
    : claims.aud === clientId;
  const now = Math.floor(Date.now() / 1000);
  if (
    !validSignature ||
    !audienceMatches ||
    !['accounts.google.com', 'https://accounts.google.com'].includes(claims.iss ?? '') ||
    !claims.exp || claims.exp <= now ||
    !claims.iat || claims.iat > now + 60 ||
    claims.email_verified !== true ||
    !claims.email || !claims.sub
  ) {
    throw unauthenticated('Google sign-in could not be verified.');
  }

  return { email: claims.email, name: claims.name ?? claims.email, sub: claims.sub };
}

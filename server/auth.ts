import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import type { UserProfile } from '../src/types/erp';
import type { StoredUserRow } from './turso';

export const SESSION_COOKIE_NAME = 'erp360_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export interface SessionClaims {
  uid: string;
  mode: 'turso';
  iat: number;
  exp: number;
}

function getSessionSecret(): string {
  const g = globalThis as typeof globalThis & { __360ErpSessionSecret?: string };
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 8) {
    return process.env.SESSION_SECRET.trim();
  }
  const tursoToken = (process.env.TURSO_TOKEN || '').trim();
  const tursoUrl = (process.env.TURSO_URL || '').trim();
  if (tursoToken) {
    return createHmac('sha256', '360erp-deterministic-session-key-v2')
      .update(`${tursoUrl}|${tursoToken}`)
      .digest('hex');
  }
  if (!g.__360ErpSessionSecret) {
    g.__360ErpSessionSecret = randomBytes(32).toString('hex');
  }
  return g.__360ErpSessionSecret;
}

export function hashPassword(plain: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(plain, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPasswordHash(plain: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, hexHash] = parts;
  if (!salt || !hexHash) return false;
  try {
    const candidate = scryptSync(plain, salt, 64);
    const expected = Buffer.from(hexHash, 'hex');
    if (candidate.length !== expected.length) return false;
    return timingSafeEqual(candidate, expected);
  } catch {
    return false;
  }
}

export function verifyLegacyPlaintext(plain: string, storedPlain: string): boolean {
  const a = createHash('sha256').update(plain).digest();
  const b = createHash('sha256').update(storedPlain).digest();
  return timingSafeEqual(a, b);
}

export function sanitizeUser(row: StoredUserRow | UserProfile): UserProfile {
  return {
    uid: row.uid,
    name: row.name,
    email: row.email,
    role: row.role,
    brandAccess: row.brandAccess,
    permissions: row.permissions,
    status: row.status,
  };
}

function signPayload(b64Payload: string): string {
  return createHmac('sha256', getSessionSecret()).update(b64Payload).digest('base64url');
}

export function createSessionToken(uid: string, mode: 'turso' = 'turso'): string {
  const now = Date.now();
  const claims: SessionClaims = {
    uid,
    mode,
    iat: now,
    exp: now + SESSION_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(claims), 'utf8').toString('base64url');
  const sig = signPayload(encoded);
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string | null | undefined): SessionClaims | null {
  if (!token || !token.includes('.')) return null;
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return null;
  const expectedSig = signPayload(encoded);
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionClaims;
    if (!parsed.uid || !parsed.exp || Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function parseCookieHeader(cookieHeader: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

export function getSessionFromRequest(req: Request): SessionClaims | null {
  const cookies = parseCookieHeader(req.headers.get('cookie'));
  return verifySessionToken(cookies[SESSION_COOKIE_NAME]);
}

function isRequestHttps(req: Request): boolean {
  const proto = req.headers.get('x-forwarded-proto');
  if (proto) return proto.split(',')[0].trim().toLowerCase() === 'https';
  try {
    return new URL(req.url).protocol === 'https:';
  } catch {
    return false;
  }
}

export function buildSessionCookie(req: Request, token: string): string {
  const maxAge = Math.floor(SESSION_TTL_MS / 1000);
  if (isRequestHttps(req)) {
    return `${SESSION_COOKIE_NAME}=${encodeURIComponent(
      token
    )}; Path=/; HttpOnly; SameSite=None; Secure; Partitioned; Max-Age=${maxAge}`;
  }
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(
    token
  )}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`;
}

export function buildClearSessionCookie(req: Request): string {
  if (isRequestHttps(req)) {
    return `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=None; Secure; Partitioned; Max-Age=0`;
  }
  return `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}

export function isCsrfSafe(req: Request): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;
  if (req.headers.get('x-requested-with') === 'XMLHttpRequest') return true;

  const origin = req.headers.get('origin');
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host');
  if (!origin || !host) return false;
  try {
    const originHost = new URL(origin).host;
    return originHost === host;
  } catch {
    return false;
  }
}

export function signScopedToken<T extends Record<string, unknown>>(
  payload: T,
  scope: string,
  ttlMs = 30 * 60 * 1000
): string {
  const envelope = {
    ...payload,
    __scope: scope,
    __exp: Date.now() + ttlMs,
  };
  const encoded = Buffer.from(JSON.stringify(envelope), 'utf8').toString('base64url');
  const sig = createHmac('sha256', getSessionSecret())
    .update(`${scope}:${encoded}`)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyScopedToken<T extends Record<string, unknown>>(
  token: string,
  expectedScope: string
): T | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  try {
    const expectedSig = createHmac('sha256', getSessionSecret())
      .update(`${expectedScope}:${encoded}`)
      .digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

    const decoded = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as T & {
      __scope?: string;
      __exp?: number;
    };
    if (decoded.__scope !== expectedScope) return null;
    if (typeof decoded.__exp !== 'number' || decoded.__exp < Date.now()) return null;
    return decoded;
  } catch {
    return null;
  }
}


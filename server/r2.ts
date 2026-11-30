import { createHash, createHmac } from 'node:crypto';

export interface R2Config {
  endpoint: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
}

export interface NormalizedR2Target {
  baseOrigin: string;
  bucket: string;
  key: string;
  requestUrl: string;
  canonicalUri: string;
  host: string;
}

export const MAX_R2_FILE_BYTES = 4 * 1024 * 1024; // 4 MB raw (~5.3 MB base64) safely under Netlify's 6 MB limit

const ALLOWED_EXTENSIONS = new Set([
  'pdf',
  'png',
  'jpg',
  'jpeg',
  'webp',
  'gif',
  'xlsx',
  'xls',
  'csv',
  'doc',
  'docx',
  'txt',
]);

const EXTENSION_MIME_MAP: Record<string, string> = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  xls: 'application/vnd.ms-excel',
  csv: 'text/csv; charset=utf-8',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  txt: 'text/plain; charset=utf-8',
};

export function getR2Config(): R2Config {
  return {
    endpoint: (process.env.R2_ENDPOINT || '').trim(),
    bucket: (process.env.R2_BUCKET || '').trim(),
    accessKeyId: (process.env.R2_ACCESS_KEY_ID || '').trim(),
    secretAccessKey: (process.env.R2_SECRET_ACCESS_KEY || '').trim(),
  };
}

function isNetlifyRuntime(): boolean {
  return Boolean(process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME);
}

export function isRealR2Configured(): boolean {
  const cfg = getR2Config();
  return Boolean(cfg.endpoint && cfg.bucket && cfg.accessKeyId && cfg.secretAccessKey);
}

export function isR2Configured(): boolean {
  return isNetlifyRuntime() ? isRealR2Configured() : true;
}

type MockR2Store = Map<string, { body: Buffer; contentType: string }>;

function getMockR2Store(): MockR2Store {
  const g = globalThis as typeof globalThis & { __360ErpMockR2?: MockR2Store };
  if (!g.__360ErpMockR2) {
    g.__360ErpMockR2 = new Map();
    console.warn('[AI Studio] R2 credentials not set — using in-memory document vault fallback');
  }
  return g.__360ErpMockR2;
}

export function sanitizeFileName(rawName: string): { safeName: string; ext: string } {
  const base = rawName.split(/[/\\]/).pop() || 'document';
  const cleaned = base
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/\.{2,}/g, '.')
    .replace(/^\.+/, '')
    .slice(0, 120);
  const parts = cleaned.split('.');
  const ext = parts.length > 1 ? (parts.pop() || '').toLowerCase() : '';
  return {
    safeName: cleaned || 'document',
    ext,
  };
}

export function validateUploadMeta(
  fileName: string,
  mimeType: string | undefined,
  byteLength: number
): { ok: true; safeName: string; ext: string; mimeType: string } | { ok: false; error: string } {
  if (byteLength <= 0) {
    return { ok: false, error: 'Uploaded file is empty.' };
  }
  if (byteLength > MAX_R2_FILE_BYTES) {
    return {
      ok: false,
      error: 'File exceeds 4 MB limit for serverless R2 transfer. Please compress PDF/image or split large spreadsheets.',
    };
  }
  const { safeName, ext } = sanitizeFileName(fileName);
  if (!ext || !ALLOWED_EXTENSIONS.has(ext)) {
    return {
      ok: false,
      error: `Unsupported file type ".${ext || 'unknown'}". Allowed: PDF, PNG, JPG, WEBP, GIF, XLSX, XLS, CSV, DOC, DOCX, TXT.`,
    };
  }
  const resolvedMime =
    (mimeType && mimeType.trim() && !mimeType.includes('javascript') && !mimeType.includes('html')
      ? mimeType.trim()
      : '') ||
    EXTENSION_MIME_MAP[ext] ||
    'application/octet-stream';

  return { ok: true, safeName, ext, mimeType: resolvedMime };
}

export function normalizeR2Target(
  endpointRaw: string,
  bucketRaw: string,
  objectKeyRaw: string
): NormalizedR2Target {
  const url = new URL(endpointRaw.trim());
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error('R2_ENDPOINT must start with https://');
  }
  const cleanBucket = bucketRaw.trim().replace(/^\/+|\/+$/g, '');
  if (!cleanBucket) {
    throw new Error('R2_BUCKET is required.');
  }

  // Strip trailing bucket segment if the user pasted "...r2.cloudflarestorage.com/360-management" as R2_ENDPOINT
  let basePath = url.pathname.replace(/\/+$/g, '');
  if (basePath.toLowerCase() === `/${cleanBucket.toLowerCase()}`) {
    basePath = '';
  }

  const cleanKey = objectKeyRaw
    .replace(/^\/+/g, '')
    .split('/')
    .filter((seg) => seg && seg !== '.' && seg !== '..')
    .join('/');

  const encodedPathSegments = [cleanBucket, ...cleanKey.split('/')]
    .filter(Boolean)
    .map((seg) => encodeURIComponent(seg));
  const canonicalUri = `${basePath}/${encodedPathSegments.join('/')}`.replace(/\/{2,}/g, '/');
  const baseOrigin = url.origin;

  return {
    baseOrigin,
    bucket: cleanBucket,
    key: cleanKey,
    canonicalUri,
    requestUrl: `${baseOrigin}${canonicalUri}`,
    host: url.host,
  };
}

function sha256Hex(data: Buffer | string): string {
  return createHash('sha256').update(data).digest('hex');
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return createHmac('sha256', key).update(data, 'utf8').digest();
}

export interface SignedR2Request {
  url: string;
  headers: Record<string, string>;
}

export function signR2Request(params: {
  method: 'PUT' | 'GET' | 'DELETE';
  config: R2Config;
  key: string;
  body?: Buffer;
  contentType?: string;
  now?: Date;
}): SignedR2Request {
  const { method, config, key, body, contentType, now = new Date() } = params;
  const target = normalizeR2Target(config.endpoint, config.bucket, key);

  const iso = now.toISOString().replace(/[:-]|\.\d{3}/g, ''); // YYYYMMDDTHHMMSSZ
  const dateStamp = iso.slice(0, 8);
  const region = 'auto';
  const service = 's3';

  const payloadHash = body ? sha256Hex(body) : sha256Hex('');

  const headerPairs: [string, string][] = [
    ['host', target.host],
    ['x-amz-content-sha256', payloadHash],
    ['x-amz-date', iso],
  ];
  if (contentType && method === 'PUT') {
    headerPairs.push(['content-type', contentType]);
  }
  headerPairs.sort((a, b) => a[0].localeCompare(b[0]));

  const canonicalHeaders = headerPairs.map(([k, v]) => `${k}:${v.trim()}\n`).join('');
  const signedHeaders = headerPairs.map(([k]) => k).join(';');

  const canonicalRequest = [
    method,
    target.canonicalUri,
    '', // empty query string
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    iso,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = hmacSha256(`AWS4${config.secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, region);
  const kService = hmacSha256(kRegion, service);
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = createHmac('sha256', kSigning).update(stringToSign, 'utf8').digest('hex');

  const authorization = `AWS4-HMAC-SHA256 Credential=${config.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const outHeaders: Record<string, string> = {
    Authorization: authorization,
    'x-amz-date': iso,
    'x-amz-content-sha256': payloadHash,
  };
  if (contentType && method === 'PUT') {
    outHeaders['Content-Type'] = contentType;
  }

  return {
    url: target.requestUrl,
    headers: outHeaders,
  };
}

export async function uploadObjectToR2(params: {
  key: string;
  body: Buffer;
  contentType: string;
}): Promise<void> {
  if (!isRealR2Configured()) {
    if (isNetlifyRuntime()) {
      throw new Error('Cloudflare R2 credentials are required in production.');
    }
    getMockR2Store().set(params.key, {
      body: Buffer.from(params.body),
      contentType: params.contentType,
    });
    return;
  }
  const config = getR2Config();
  const signed = signR2Request({
    method: 'PUT',
    config,
    key: params.key,
    body: params.body,
    contentType: params.contentType,
  });

  const res = await fetch(signed.url, {
    method: 'PUT',
    headers: signed.headers,
    body: new Uint8Array(params.body),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Cloudflare R2 upload failed (${res.status}): ${errText.slice(0, 200)}`);
  }
}

export async function getObjectFromR2(
  key: string
): Promise<{ body: ArrayBuffer; contentType: string }> {
  if (!isRealR2Configured()) {
    if (isNetlifyRuntime()) {
      throw new Error('Cloudflare R2 credentials are required in production.');
    }
    const entry = getMockR2Store().get(key);
    if (!entry) {
      throw new Error('Document file not found in session storage.');
    }
    const copy = new Uint8Array(entry.body).buffer;
    return {
      body: copy,
      contentType: entry.contentType,
    };
  }
  const config = getR2Config();
  const signed = signR2Request({
    method: 'GET',
    config,
    key,
  });
  const res = await fetch(signed.url, {
    method: 'GET',
    headers: signed.headers,
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Cloudflare R2 download failed (${res.status}): ${errText.slice(0, 200)}`);
  }
  return {
    body: await res.arrayBuffer(),
    contentType: res.headers.get('content-type') || 'application/octet-stream',
  };
}

export async function deleteObjectFromR2(key: string): Promise<void> {
  if (!isRealR2Configured()) {
    if (isNetlifyRuntime()) {
      throw new Error('Cloudflare R2 credentials are required in production.');
    }
    getMockR2Store().delete(key);
    return;
  }
  const config = getR2Config();
  const signed = signR2Request({
    method: 'DELETE',
    config,
    key,
  });
  const res = await fetch(signed.url, {
    method: 'DELETE',
    headers: signed.headers,
  });
  if (!res.ok && res.status !== 404) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Cloudflare R2 delete failed (${res.status}): ${errText.slice(0, 200)}`);
  }
}

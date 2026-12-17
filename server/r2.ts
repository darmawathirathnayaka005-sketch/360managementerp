import { createHash, createHmac } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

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

/**
 * Direct-to-R2 presigned PUTs and local streaming uploads have no artificial size cap.
 * (Kept exported as Infinity for any caller checking the limit.)
 */
export const MAX_R2_FILE_BYTES = Number.POSITIVE_INFINITY;

// Block active scripts, executables, and XSS-capable markup formats while allowing all business, archive, CAD, media & document files.
const BLOCKED_EXTENSIONS = new Set([
  'exe',
  'bat',
  'cmd',
  'com',
  'msi',
  'scr',
  'pif',
  'sh',
  'bash',
  'zsh',
  'ps1',
  'vbs',
  'vbe',
  'js',
  'mjs',
  'cjs',
  'jsx',
  'ts',
  'tsx',
  'html',
  'htm',
  'xhtml',
  'svg',
  'svgz',
  'php',
  'phtml',
  'asp',
  'aspx',
  'jsp',
  'cgi',
  'pl',
  'py',
  'rb',
  'jar',
  'war',
  'hta',
  'dll',
  'sys',
  'drv',
  'app',
  'dmg',
  'pkg',
  'deb',
  'rpm',
  'reg',
  'lnk',
]);

const SAFE_INLINE_EXTENSIONS = new Set([
  'pdf',
  'png',
  'jpg',
  'jpeg',
  'webp',
  'gif',
  'mp4',
  'webm',
  'mp3',
  'wav',
]);

const EXTENSION_MIME_MAP: Record<string, string> = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  bmp: 'image/bmp',
  tif: 'image/tiff',
  tiff: 'image/tiff',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  xls: 'application/vnd.ms-excel',
  csv: 'text/csv; charset=utf-8',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  txt: 'text/plain; charset=utf-8',
  rtf: 'application/rtf',
  json: 'application/json',
  zip: 'application/zip',
  rar: 'application/vnd.rar',
  '7z': 'application/x-7z-compressed',
  tar: 'application/x-tar',
  gz: 'application/gzip',
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
  avi: 'video/x-msvideo',
  mkv: 'video/x-matroska',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  m4a: 'audio/mp4',
  psd: 'image/vnd.adobe.photoshop',
  ai: 'application/postscript',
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

function getLocalVaultBaseDir(): string {
  const dir = path.resolve(process.cwd(), '.tmp-vault');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

export function resolveLocalVaultPath(key: string): string {
  const baseDir = getLocalVaultBaseDir();
  const keyHash = createHash('sha256').update(key).digest('hex').slice(0, 32);
  const { safeName } = sanitizeFileName(key);
  const fileName = `${keyHash}_${safeName}`;
  const resolved = path.resolve(baseDir, fileName);
  if (!resolved.startsWith(baseDir + path.sep)) {
    throw new Error('Invalid storage path.');
  }
  return resolved;
}

export async function writeLocalVaultStream(
  key: string,
  readable: NodeJS.ReadableStream
): Promise<{ bytesWritten: number; path: string }> {
  const finalPath = resolveLocalVaultPath(key);
  const tempPath = `${finalPath}.part-${Date.now()}`;
  const baseDir = getLocalVaultBaseDir();
  if (!tempPath.startsWith(baseDir + path.sep)) {
    throw new Error('Invalid temporary storage path.');
  }

  let bytesWritten = 0;
  const writeStream = fs.createWriteStream(tempPath);
  readable.on('data', (chunk: Buffer | string) => {
    bytesWritten += Buffer.isBuffer(chunk) ? chunk.length : Buffer.byteLength(chunk);
  });

  try {
    await pipeline(readable, writeStream);
    await fs.promises.rename(tempPath, finalPath);
    return { bytesWritten, path: finalPath };
  } catch (err) {
    await fs.promises.unlink(tempPath).catch(() => {});
    throw err;
  }
}

export function openLocalVaultWebStream(
  key: string
): { stream: ReadableStream<Uint8Array>; size: number } {
  const filePath = resolveLocalVaultPath(key);
  if (!fs.existsSync(filePath)) {
    throw new Error('Document file not found in local vault storage.');
  }
  const stat = fs.statSync(filePath);
  const nodeStream = fs.createReadStream(filePath);
  const webStream = Readable.toWeb(nodeStream) as unknown as ReadableStream<Uint8Array>;
  return { stream: webStream, size: stat.size };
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

export function isSafeInlinePreview(fileName: string, mimeType: string): boolean {
  const { ext } = sanitizeFileName(fileName);
  if (!SAFE_INLINE_EXTENSIONS.has(ext)) return false;
  const lowerMime = (mimeType || '').toLowerCase();
  if (
    lowerMime.includes('html') ||
    lowerMime.includes('svg') ||
    lowerMime.includes('javascript') ||
    lowerMime.includes('ecmascript')
  ) {
    return false;
  }
  return true;
}

export function validateUploadMeta(
  fileName: string,
  mimeType: string | undefined,
  byteLength: number
): { ok: true; safeName: string; ext: string; mimeType: string } | { ok: false; error: string } {
  if (!Number.isFinite(byteLength) || byteLength <= 0) {
    return { ok: false, error: 'Uploaded file is empty.' };
  }
  const { safeName, ext } = sanitizeFileName(fileName);
  if (ext && BLOCKED_EXTENSIONS.has(ext)) {
    return {
      ok: false,
      error: `Executable or active script files (".${ext}") are blocked for workspace security.`,
    };
  }
  const rawMime = (mimeType || '').trim().toLowerCase();
  const isUnsafeMime =
    rawMime.includes('javascript') ||
    rawMime.includes('ecmascript') ||
    rawMime.includes('text/html') ||
    rawMime.includes('xhtml') ||
    rawMime.includes('image/svg');

  const resolvedMime =
    (rawMime && !isUnsafeMime ? mimeType!.trim() : '') ||
    (ext ? EXTENSION_MIME_MAP[ext] : '') ||
    'application/octet-stream';

  return { ok: true, safeName, ext, mimeType: resolvedMime };
}

function encodeRfc3986(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`
  );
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
    .map((seg) => encodeRfc3986(seg));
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
    '',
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

/**
 * Generates an AWS SigV4 presigned URL for direct browser-to-R2 PUT uploads or GET downloads.
 * Supports arbitrarily large files (bypasses Netlify's 6 MB serverless body cap completely).
 */
export function createPresignedR2Url(params: {
  method: 'PUT' | 'GET';
  config: R2Config;
  key: string;
  expiresSeconds?: number;
  responseContentDisposition?: string;
  responseContentType?: string;
  now?: Date;
}): string {
  const {
    method,
    config,
    key,
    expiresSeconds = 900,
    responseContentDisposition,
    responseContentType,
    now = new Date(),
  } = params;
  const target = normalizeR2Target(config.endpoint, config.bucket, key);

  const iso = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = iso.slice(0, 8);
  const region = 'auto';
  const service = 's3';
  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const clampedExpires = Math.max(30, Math.min(86400, Math.round(expiresSeconds)));

  const queryEntries: [string, string][] = [
    ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'],
    ['X-Amz-Credential', `${config.accessKeyId}/${credentialScope}`],
    ['X-Amz-Date', iso],
    ['X-Amz-Expires', String(clampedExpires)],
    ['X-Amz-SignedHeaders', 'host'],
  ];

  if (method === 'GET' && responseContentDisposition) {
    queryEntries.push(['response-content-disposition', responseContentDisposition]);
  }
  if (method === 'GET' && responseContentType) {
    queryEntries.push(['response-content-type', responseContentType]);
  }

  const encodedQuery = queryEntries
    .map(([k, v]) => [encodeRfc3986(k), encodeRfc3986(v)] as const)
    .sort((a, b) => (a[0] === b[0] ? a[1].localeCompare(b[1]) : a[0].localeCompare(b[0])));

  const canonicalQueryString = encodedQuery.map(([k, v]) => `${k}=${v}`).join('&');
  const canonicalHeaders = `host:${target.host}\n`;
  const signedHeaders = 'host';

  const canonicalRequest = [
    method,
    target.canonicalUri,
    canonicalQueryString,
    canonicalHeaders,
    signedHeaders,
    'UNSIGNED-PAYLOAD',
  ].join('\n');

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

  return `${target.requestUrl}?${canonicalQueryString}&X-Amz-Signature=${signature}`;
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
    const safePath = resolveLocalVaultPath(params.key);
    await fs.promises.writeFile(safePath, params.body);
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
    const safePath = resolveLocalVaultPath(key);
    if (!fs.existsSync(safePath)) {
      throw new Error('Document file not found in local vault storage.');
    }
    const buf = await fs.promises.readFile(safePath);
    const copy = new Uint8Array(buf).buffer;
    return {
      body: copy,
      contentType: 'application/octet-stream',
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
    const safePath = resolveLocalVaultPath(key);
    await fs.promises.unlink(safePath).catch(() => {});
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

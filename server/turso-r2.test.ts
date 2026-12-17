import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSchemaMigrationStatements, isTursoConfigured } from './turso';
import {
  createPresignedR2Url,
  isR2Configured,
  isSafeInlinePreview,
  MAX_R2_FILE_BYTES,
  normalizeR2Target,
  resolveLocalVaultPath,
  sanitizeFileName,
  signR2Request,
  validateUploadMeta,
} from './r2';

test('buildSchemaMigrationStatements emits ALTER TABLE for legacy employees missing ownerId and payloadJson', () => {
  const statements = buildSchemaMigrationStatements({
    employees: ['id', 'empNo', 'name', 'brand'],
  });
  const sqls = statements.map((s) => s.sql);
  assert.deepEqual(sqls, [
    'ALTER TABLE employees ADD COLUMN ownerId TEXT',
    'ALTER TABLE employees ADD COLUMN payloadJson TEXT',
  ]);
});

test('buildSchemaMigrationStatements is case-insensitive and skips complete tables', () => {
  const statements = buildSchemaMigrationStatements({
    employees: ['id', 'OWNERID', 'empno', 'name', 'brand', 'payloadjson'],
    users: ['id', 'name', 'email', 'role', 'brand', 'brandAccess', 'status', 'password', 'passwordHash', 'permissions'],
  });
  assert.equal(statements.length, 0);
});

test('buildSchemaMigrationStatements repairs missing columns across users and documents tables', () => {
  const statements = buildSchemaMigrationStatements({
    users: ['id', 'name', 'email', 'password'],
    documents: ['id', 'title'],
  });
  const sqls = statements.map((s) => s.sql);
  assert.ok(sqls.includes('ALTER TABLE users ADD COLUMN passwordHash TEXT'));
  assert.ok(sqls.includes('ALTER TABLE users ADD COLUMN permissions TEXT'));
  assert.ok(sqls.includes('ALTER TABLE documents ADD COLUMN r2Key TEXT'));
  assert.ok(sqls.includes('ALTER TABLE documents ADD COLUMN payloadJson TEXT'));
});

test('normalizeR2Target handles endpoints with or without trailing bucket path cleanly', () => {
  const withoutBucket = normalizeR2Target(
    'https://exampleaccount.r2.cloudflarestorage.com',
    '360-management',
    'CYN/2026-11/DOC-123_report.pdf'
  );
  const withBucket = normalizeR2Target(
    'https://exampleaccount.r2.cloudflarestorage.com/360-management/',
    '360-management',
    'CYN/2026-11/DOC-123_report.pdf'
  );

  assert.equal(
    withoutBucket.requestUrl,
    'https://exampleaccount.r2.cloudflarestorage.com/360-management/CYN/2026-11/DOC-123_report.pdf'
  );
  assert.equal(withBucket.requestUrl, withoutBucket.requestUrl);
  assert.equal(withoutBucket.canonicalUri, '/360-management/CYN/2026-11/DOC-123_report.pdf');
});

test('sanitizeFileName and validateUploadMeta support unlimited file sizes and block dangerous scripts/executables', () => {
  const cleaned = sanitizeFileName('../../etc/passwd/../Q4 Ledger (2026).xlsx');
  assert.equal(cleaned.ext, 'xlsx');
  assert.ok(!cleaned.safeName.includes('/'));

  assert.equal(MAX_R2_FILE_BYTES, Number.POSITIVE_INFINITY);

  const okPdf = validateUploadMeta('invoice-001.pdf', 'application/pdf', 2048);
  assert.equal(okPdf.ok, true);

  const okExcel = validateUploadMeta('payroll.xlsx', undefined, 4096);
  assert.equal(okExcel.ok, true);
  if (okExcel.ok) {
    assert.equal(
      okExcel.mimeType,
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
  }

  // Unrestricted large sizes (e.g. 250 MB video, 2 GB archive) are allowed
  const largeVideo = validateUploadMeta('site-walkthrough.mp4', 'video/mp4', 250 * 1024 * 1024);
  assert.equal(largeVideo.ok, true);
  const largeArchive = validateUploadMeta('audit-backup.zip', 'application/zip', 2 * 1024 * 1024 * 1024);
  assert.equal(largeArchive.ok, true);

  // Empty files rejected
  assert.equal(validateUploadMeta('empty.pdf', 'application/pdf', 0).ok, false);

  // Dangerous executables & XSS-capable scripts rejected
  assert.equal(validateUploadMeta('malware.exe', 'application/octet-stream', 100).ok, false);
  assert.equal(validateUploadMeta('xss.svg', 'image/svg+xml', 100).ok, false);
  assert.equal(validateUploadMeta('phish.html', 'text/html', 100).ok, false);
  assert.equal(validateUploadMeta('script.js', 'application/javascript', 100).ok, false);

  // Safe inline preview check
  assert.equal(isSafeInlinePreview('invoice.pdf', 'application/pdf'), true);
  assert.equal(isSafeInlinePreview('archive.zip', 'application/zip'), false);
  assert.equal(isSafeInlinePreview('diagram.svg', 'image/svg+xml'), false);
});

test('createPresignedR2Url produces valid SigV4 presigned PUT/GET URLs and resolveLocalVaultPath blocks traversal', () => {
  const fixedDate = new Date('2026-11-30T10:00:00.000Z');
  const cfg = {
    endpoint: 'https://testacct.r2.cloudflarestorage.com',
    bucket: '360-management',
    accessKeyId: 'test-access-key',
    secretAccessKey: 'test-secret-key',
  };

  const putUrl = createPresignedR2Url({
    method: 'PUT',
    config: cfg,
    key: '360erp/ceynex/2026-11/DOC-1-huge-video.mp4',
    expiresSeconds: 3600,
    now: fixedDate,
  });
  assert.ok(putUrl.startsWith('https://testacct.r2.cloudflarestorage.com/360-management/360erp/ceynex/2026-11/DOC-1-huge-video.mp4?'));
  assert.ok(putUrl.includes('X-Amz-Algorithm=AWS4-HMAC-SHA256'));
  assert.ok(putUrl.includes('X-Amz-Expires=3600'));
  assert.ok(putUrl.includes('X-Amz-SignedHeaders=host'));
  assert.ok(putUrl.includes('&X-Amz-Signature='));

  const getUrl = createPresignedR2Url({
    method: 'GET',
    config: cfg,
    key: '360erp/ceynex/2026-11/DOC-1-huge-video.mp4',
    expiresSeconds: 180,
    responseContentDisposition: 'attachment; filename="huge-video.mp4"',
    now: fixedDate,
  });
  assert.ok(getUrl.includes('response-content-disposition='));

  const safePath = resolveLocalVaultPath('../../../../etc/passwd');
  assert.ok(safePath.includes('.tmp-vault'));
  assert.ok(!safePath.endsWith('/etc/passwd'));
});

test('signR2Request generates deterministic AWS4-HMAC-SHA256 Authorization headers', () => {
  const fixedDate = new Date('2026-11-30T10:00:00.000Z');
  const signed = signR2Request({
    method: 'PUT',
    config: {
      endpoint: 'https://testacct.r2.cloudflarestorage.com',
      bucket: '360-management',
      accessKeyId: 'test-access-key',
      secretAccessKey: 'test-secret-key',
    },
    key: 'General/2026-11/DOC-1_receipt.png',
    body: Buffer.from('hello-r2', 'utf8'),
    contentType: 'image/png',
    now: fixedDate,
  });

  assert.equal(
    signed.url,
    'https://testacct.r2.cloudflarestorage.com/360-management/General/2026-11/DOC-1_receipt.png'
  );
  assert.equal(signed.headers['x-amz-date'], '20261130T100000Z');
  assert.equal(signed.headers['Content-Type'], 'image/png');
  assert.ok(
    signed.headers.Authorization.startsWith(
      'AWS4-HMAC-SHA256 Credential=test-access-key/20261130/auto/s3/aws4_request, SignedHeaders=content-type;host;x-amz-content-sha256;x-amz-date, Signature='
    )
  );
});

test('isTursoConfigured and isR2Configured require real env vars under Netlify and fall back locally', () => {
  const prevNetlify = process.env.NETLIFY;
  const prevAws = process.env.AWS_LAMBDA_FUNCTION_NAME;
  const prevUrl = process.env.TURSO_URL;
  const prevTok = process.env.TURSO_TOKEN;
  const prevR2 = process.env.R2_ENDPOINT;

  try {
    delete process.env.NETLIFY;
    delete process.env.AWS_LAMBDA_FUNCTION_NAME;
    delete process.env.TURSO_URL;
    delete process.env.TURSO_TOKEN;
    delete process.env.R2_ENDPOINT;

    assert.equal(isTursoConfigured(), true);
    assert.equal(isR2Configured(), true);

    process.env.NETLIFY = 'true';
    assert.equal(isTursoConfigured(), false);
    assert.equal(isR2Configured(), false);
  } finally {
    if (prevNetlify === undefined) delete process.env.NETLIFY;
    else process.env.NETLIFY = prevNetlify;
    if (prevAws === undefined) delete process.env.AWS_LAMBDA_FUNCTION_NAME;
    else process.env.AWS_LAMBDA_FUNCTION_NAME = prevAws;
    if (prevUrl === undefined) delete process.env.TURSO_URL;
    else process.env.TURSO_URL = prevUrl;
    if (prevTok === undefined) delete process.env.TURSO_TOKEN;
    else process.env.TURSO_TOKEN = prevTok;
    if (prevR2 === undefined) delete process.env.R2_ENDPOINT;
    else process.env.R2_ENDPOINT = prevR2;
  }
});

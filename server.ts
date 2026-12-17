import 'dotenv/config';
import express, { type Request as ExpressRequest, type Response as ExpressResponse } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { handleApiRequest } from './server/apiRouter';
import { getSessionFromRequest, isCsrfSafe, verifyScopedToken } from './server/auth';
import { writeLocalVaultStream } from './server/r2';
import { ALL_MODULE_IDS } from './src/types/erp';

const PORT = Number(process.env.PORT) || 3000;
const ROOT_DIR = process.cwd();
const MODULE_SET = new Set<string>(ALL_MODULE_IDS);

function buildHeaderOnlyWebRequest(req: ExpressRequest): Request {
  const protocol = req.headers['x-forwarded-proto']?.toString().split(',')[0].trim() || req.protocol || 'http';
  const host = req.headers['x-forwarded-host']?.toString() || req.headers.host || `localhost:${PORT}`;
  const fullUrl = `${protocol}://${host}${req.originalUrl}`;
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) {
    const lower = k.toLowerCase();
    if (lower === 'content-length' || lower === 'transfer-encoding') continue;
    if (Array.isArray(v)) {
      v.forEach((item) => headers.append(k, item));
    } else if (v !== undefined) {
      headers.set(k, v);
    }
  }
  return new Request(fullUrl, { method: req.method.toUpperCase(), headers });
}

async function toWebRequest(req: ExpressRequest): Promise<Request> {
  const protocol = req.headers['x-forwarded-proto']?.toString().split(',')[0].trim() || req.protocol || 'http';
  const host = req.headers['x-forwarded-host']?.toString() || req.headers.host || `localhost:${PORT}`;
  const fullUrl = `${protocol}://${host}${req.originalUrl}`;

  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) {
    const lower = k.toLowerCase();
    if (lower === 'content-length' || lower === 'transfer-encoding') continue;
    if (Array.isArray(v)) {
      v.forEach((item) => headers.append(k, item));
    } else if (v !== undefined) {
      headers.set(k, v);
    }
  }

  const method = req.method.toUpperCase();
  let body: BodyInit | undefined;
  if (method !== 'GET' && method !== 'HEAD') {
    if (typeof req.body === 'string') {
      body = req.body;
    } else if (req.body && Object.keys(req.body).length > 0) {
      body = JSON.stringify(req.body);
    }
  }

  return new Request(fullUrl, {
    method,
    headers,
    body,
  });
}

async function sendWebResponse(webRes: Response, res: ExpressResponse): Promise<void> {
  res.status(webRes.status);
  const setCookies = typeof webRes.headers.getSetCookie === 'function' ? webRes.headers.getSetCookie() : [];
  if (setCookies.length > 0) {
    res.setHeader('Set-Cookie', setCookies);
  }
  webRes.headers.forEach((value, key) => {
    if (key.toLowerCase() === 'set-cookie') return;
    res.setHeader(key, value);
  });
  if (!webRes.body) {
    res.end();
    return;
  }
  const nodeReadable = Readable.fromWeb(webRes.body as Parameters<typeof Readable.fromWeb>[0]);
  await pipeline(nodeReadable, res);
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  // Direct streaming binary upload for arbitrarily large files (no RAM buffering, no size cap)
  app.put('/api/documents/upload-binary', async (req, res) => {
    try {
      const headerReq = buildHeaderOnlyWebRequest(req);
      if (!isCsrfSafe(headerReq)) {
        res.status(403).json({ error: 'Cross-origin upload request blocked.' });
        return;
      }
      const session = getSessionFromRequest(headerReq);
      if (!session) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const token = typeof req.query.token === 'string' ? req.query.token : '';
      const claims = verifyScopedToken<{ ownerId: string; r2Key: string }>(token, 'doc-upload');
      if (!claims || claims.ownerId !== session.uid || !claims.r2Key) {
        res.status(403).json({ error: 'Upload token expired or invalid.' });
        return;
      }

      const result = await writeLocalVaultStream(claims.r2Key, req);
      res.status(200).json({ ok: true, bytesWritten: result.bytesWritten });
    } catch (err) {
      if (!res.headersSent) {
        res.status(500).json({ error: err instanceof Error ? err.message : 'Binary upload failed.' });
      }
    }
  });

  app.use(express.json({ limit: '50mb' }));

  app.use('/api', async (req, res) => {
    try {
      const webReq = await toWebRequest(req);
      const webRes = await handleApiRequest(webReq);
      await sendWebResponse(webRes, res);
    } catch (err) {
      if (!res.headersSent) {
        res.status(500).json({ error: err instanceof Error ? err.message : 'Server error' });
      }
    }
  });

  const isProd = process.env.NODE_ENV === 'production';

  // Redirect legacy /*.html module URLs cleanly to /<tab> in all environments
  app.use((req, res, next) => {
    const cleanPath = req.path.replace(/^\/+|\/+$/g, '').toLowerCase();
    if (cleanPath.endsWith('.html')) {
      const stripped = cleanPath.replace(/\.html$/i, '');
      if (MODULE_SET.has(stripped)) {
        const qs = req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '';
        res.redirect(301, `/${stripped}${qs}`);
        return;
      }
    }
    next();
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'mpa',
    });

    // Map clean non-.html routes (/dashboard, /banking, etc.) to <tab>/index.html
    app.use((req, res, next) => {
      const cleanPath = req.path.replace(/^\/+|\/+$/g, '').toLowerCase();
      if (MODULE_SET.has(cleanPath)) {
        const htmlFile = path.join(ROOT_DIR, cleanPath, 'index.html');
        if (fs.existsSync(htmlFile)) {
          const rawHtml = fs.readFileSync(htmlFile, 'utf-8');
          vite
            .transformIndexHtml(req.originalUrl, rawHtml)
            .then((transformed) => {
              res.status(200).setHeader('Content-Type', 'text/html').end(transformed);
            })
            .catch(next);
          return;
        }
      }
      next();
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.join(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res) => {
      const cleanPath = req.path.replace(/^\/+|\/+$/g, '').toLowerCase();
      if (MODULE_SET.has(cleanPath)) {
        const target = path.join(distDir, cleanPath, 'index.html');
        if (fs.existsSync(target)) {
          res.sendFile(target);
          return;
        }
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`360management ERP server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();

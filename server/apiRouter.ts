import { randomUUID } from 'node:crypto';
import { buildManpowerAndBrandEmployees } from '../src/data/seedData';
import type {
  AttendanceRecord,
  BrandDefinition,
  ClientRecord,
  DocumentCategory,
  DocumentRecord,
  EmployeeRecord,
  ERPDataSnapshot,
  ErpSettings,
  ExpenseRecord,
  JournalEntry,
  LedgerAccount,
  ModuleId,
  PayrollRun,
  ReconciliationReport,
  RecurringObligation,
  SaleRecord,
  ServiceTask,
  UserProfile,
  VendorRecord,
} from '../src/types/erp';
import { ALL_MODULE_IDS } from '../src/types/erp';
import { hasModulePermission, isBrandAllowed } from '../src/utils/accounting';
import {
  buildClearSessionCookie,
  buildSessionCookie,
  createSessionToken,
  getSessionFromRequest,
  hashPassword,
  isCsrfSafe,
  sanitizeUser,
  signScopedToken,
  verifyLegacyPlaintext,
  verifyPasswordHash,
  verifyScopedToken,
} from './auth';
import {
  createPresignedR2Url,
  deleteObjectFromR2,
  getR2Config,
  isR2Configured,
  isRealR2Configured,
  isSafeInlinePreview,
  openLocalVaultWebStream,
  uploadObjectToR2,
  validateUploadMeta,
} from './r2';
import {
  ensureSchema,
  isRealTursoConfigured,
  isTursoConfigured,
  loadSnapshotFromTurso,
  mapDbUserRow,
  seedDefaultsIfEmpty,
  seedLocalPreviewIfEmpty,
  tursoBatch,
  tursoExecute,
} from './turso';

function jsonResponse(
  body: unknown,
  status = 200,
  headers: Record<string, string> = {}
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...headers,
    },
  });
}

function cleanId(raw: unknown, prefix: string): string {
  if (typeof raw === 'string' && raw.trim()) {
    return raw.trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  }
  const suffix = randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase();
  return `${prefix}-${suffix}`;
}

async function readJsonBody<T>(req: Request): Promise<T | null> {
  try {
    const text = await req.text();
    if (!text) return null;
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

async function insertAudit(
  action: string,
  brand: string,
  details: string,
  userName: string
): Promise<void> {
  const id = cleanId(undefined, 'AUD');
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const timestamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(
    now.getHours()
  )}:${pad(now.getMinutes())}`;
  try {
    await tursoExecute(
      `INSERT INTO audit_history (id, timestamp, action, brand, details, userName) VALUES (?,?,?,?,?,?)`,
      [id, timestamp, action, brand.slice(0, 100), details.slice(0, 400), userName.slice(0, 120)]
    );
  } catch {
    // Non-blocking audit log write
  }
}

interface AuthContext {
  user: UserProfile;
  mode: 'turso';
}

async function requireTursoSession(
  req: Request,
  requiredModule?: ModuleId
): Promise<AuthContext | Response> {
  const session = getSessionFromRequest(req);
  if (!session) {
    return jsonResponse({ error: 'Authentication required.' }, 401);
  }
  if (session.mode !== 'turso' || !isTursoConfigured()) {
    return jsonResponse({ error: 'Active cloud session required.' }, 401);
  }

  await ensureSchema();
  const userRes = await tursoExecute(
    `SELECT id, name, email, role, brand, brandAccess, status, permissions FROM users WHERE id = ? LIMIT 1`,
    [session.uid]
  );
  if (userRes.rows.length === 0) {
    return jsonResponse({ error: 'User account not found.' }, 401);
  }

  const mapped = mapDbUserRow(userRes.rows[0]);
  if (mapped.status !== 'Active') {
    return jsonResponse({ error: 'Account is inactive. Contact administrator.' }, 403);
  }

  const user = sanitizeUser(mapped);
  if (requiredModule && !hasModulePermission(user, requiredModule)) {
    return jsonResponse({ error: `Permission denied for module: ${requiredModule}` }, 403);
  }

  return { user, mode: 'turso' };
}

async function ensureBootstrapIfNeeded(): Promise<void> {
  if (!isTursoConfigured()) return;
  await seedLocalPreviewIfEmpty(hashPassword);

  const envEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const envPass = process.env.ADMIN_PASSWORD || '';
  if (isRealTursoConfigured() && envEmail && envPass.length >= 6) {
    await ensureSchema();
    const existing = await tursoExecute(`SELECT id FROM users LIMIT 1`);
    if (existing.rows.length === 0) {
      const uid = 'USR-ADMIN-01';
      const name = (process.env.ADMIN_NAME || 'Administrator').trim().slice(0, 120);
      await tursoExecute(
        `INSERT OR IGNORE INTO users (id, name, email, role, brand, brandAccess, status, password, passwordHash, permissions)
         VALUES (?,?,?,?,?,?,?,?,?,?)`,
        [uid, name, envEmail, 'admin', 'All Brands', 'All Brands', 'Active', null, hashPassword(envPass), ALL_MODULE_IDS.join(',')]
      );
      await seedDefaultsIfEmpty(uid);
    }
  }
}

export async function handleApiRequest(req: Request): Promise<Response> {
  const url = new URL(req.url);
  let pathname = url.pathname;
  if (pathname.startsWith('/.netlify/functions/api')) {
    pathname = `/api${pathname.slice('/.netlify/functions/api'.length)}`;
  }

  const method = req.method.toUpperCase();

  if (!isCsrfSafe(req)) {
    return jsonResponse({ error: 'Invalid request origin or missing CSRF header.' }, 403);
  }

  try {
    // 1. Health & Auth Status
    if (pathname === '/api/health' && method === 'GET') {
      return jsonResponse({
        ok: true,
        tursoConfigured: isTursoConfigured(),
        r2Configured: isR2Configured(),
      });
    }

    if (pathname === '/api/auth/status' && method === 'GET') {
      const configured = isTursoConfigured();
      const r2Configured = isR2Configured();
      if (configured) {
        try {
          await ensureBootstrapIfNeeded();
        } catch {
          // ignore status bootstrap error
        }
      }
      return jsonResponse({ tursoConfigured: configured, r2Configured, needsAdminSetup: false });
    }

    // 2. First-run Admin Claim Setup (only when Turso has no password-protected users yet)
    if (pathname === '/api/auth/setup' && method === 'POST') {
      if (!isTursoConfigured()) {
        return jsonResponse({ error: 'Cloud database configuration is incomplete.' }, 400);
      }
      await ensureSchema();
      const existing = await tursoExecute(`SELECT id, password, passwordHash FROM users`);
      const alreadyInitialized = existing.rows.some((r) => Boolean(r.passwordHash || r.password));
      if (alreadyInitialized) {
        return jsonResponse(
          { error: 'Workspace administrator is already configured. Please sign in.' },
          403
        );
      }

      const body = await readJsonBody<{ name?: string; email?: string; password?: string }>(req);
      const name = String(body?.name || '').trim().slice(0, 120);
      const email = String(body?.email || '').trim().toLowerCase().slice(0, 160);
      const password = String(body?.password || '');

      if (!name || !email.includes('@') || password.length < 6) {
        return jsonResponse(
          { error: 'Provide full name, valid email address, and password (minimum 6 characters).' },
          400
        );
      }

      const uid = 'USR-ADMIN-01';
      const passwordHash = hashPassword(password);
      const allPerms = ALL_MODULE_IDS.join(',');

      await tursoExecute(
        `INSERT OR REPLACE INTO users (id, name, email, role, brand, brandAccess, status, password, passwordHash, permissions)
         VALUES (?,?,?,?,?,?,?,?,?,?)`,
        [uid, name, email, 'admin', 'All Brands', 'All Brands', 'Active', null, passwordHash, allPerms]
      );

      await seedDefaultsIfEmpty(uid);
      const snapshot = await loadSnapshotFromTurso(uid);
      const user = sanitizeUser({
        uid,
        name,
        email,
        role: 'admin',
        brandAccess: 'All Brands',
        permissions: allPerms,
        status: 'Active',
      });

      const token = createSessionToken(uid, 'turso');
      await insertAudit('System Setup', 'Admin', `Claimed initial administrator account (${email})`, name);

      return jsonResponse(
        { mode: 'turso', user, snapshot },
        200,
        { 'Set-Cookie': buildSessionCookie(req, token) }
      );
    }

    // 3. Email + Password Sign In (Portal flow backed by server-verified scrypt hashes)
    if (pathname === '/api/auth/login' && method === 'POST') {
      if (!isTursoConfigured()) {
        return jsonResponse(
          { error: 'Cloud workspace database is not configured yet. Please contact your administrator.' },
          503
        );
      }
      await ensureBootstrapIfNeeded();
      await ensureSchema();
      const body = await readJsonBody<{ email?: string; password?: string }>(req);
      const email = String(body?.email || '').trim().toLowerCase();
      const password = String(body?.password || '');
      if (!email || !password) {
        return jsonResponse({ error: 'Email and password are required.' }, 400);
      }

      const res = await tursoExecute(
        `SELECT id, name, email, role, brand, brandAccess, status, password, passwordHash, permissions
         FROM users WHERE lower(trim(email)) = ? LIMIT 1`,
        [email]
      );

      if (res.rows.length === 0) {
        return jsonResponse({ error: 'Invalid email address or password.' }, 401);
      }

      const row = mapDbUserRow(res.rows[0]);
      if (row.status !== 'Active') {
        return jsonResponse({ error: 'This user account is inactive.' }, 403);
      }

      let valid = false;
      if (row.passwordHash) {
        valid = verifyPasswordHash(password, row.passwordHash);
      } else if (row.password) {
        valid = verifyLegacyPlaintext(password, row.password);
        if (valid) {
          // Transparently upgrade legacy plaintext password row to salted scrypt hash
          const upgradedHash = hashPassword(password);
          await tursoExecute(
            `UPDATE users SET passwordHash = ?, password = NULL, role = ?, brandAccess = ? WHERE id = ?`,
            [upgradedHash, row.role, row.brandAccess, row.uid]
          );
        }
      }

      if (!valid) {
        return jsonResponse({ error: 'Invalid email address or password.' }, 401);
      }

      // Ensure core COA/brands exist on fresh or imported DBs without touching existing records
      await seedDefaultsIfEmpty(row.uid);

      // Ensure Admin always preserves full module access including newly added modules
      const syncedPerms =
        row.role === 'admin' ? ALL_MODULE_IDS.join(',') : row.permissions;
      if (row.role === 'admin' && row.permissions !== syncedPerms) {
        await tursoExecute(`UPDATE users SET permissions = ? WHERE id = ?`, [syncedPerms, row.uid]);
      }

      const user = sanitizeUser({ ...row, permissions: syncedPerms });
      const snapshot = await loadSnapshotFromTurso(user.uid);
      const token = createSessionToken(user.uid, 'turso');
      await insertAudit('Sign In', 'System', `Signed in (${user.email})`, user.name);

      return jsonResponse(
        { mode: 'turso', user, snapshot },
        200,
        { 'Set-Cookie': buildSessionCookie(req, token) }
      );
    }

    // 4. Logout
    if (pathname === '/api/auth/logout' && method === 'POST') {
      return jsonResponse(
        { ok: true },
        200,
        { 'Set-Cookie': buildClearSessionCookie(req) }
      );
    }

    // 5. Session Restore (`GET /api/auth/me`)
    if (pathname === '/api/auth/me' && method === 'GET') {
      const session = getSessionFromRequest(req);
      if (!session || session.mode !== 'turso' || !isTursoConfigured()) {
        return jsonResponse({ mode: 'none', user: null });
      }

      await ensureSchema();
      const res = await tursoExecute(
        `SELECT id, name, email, role, brand, brandAccess, status, permissions FROM users WHERE id = ? LIMIT 1`,
        [session.uid]
      );
      if (res.rows.length === 0) {
        return jsonResponse({ mode: 'none', user: null });
      }
      const mapped = mapDbUserRow(res.rows[0]);
      if (mapped.status !== 'Active') {
        return jsonResponse({ mode: 'none', user: null });
      }
      const user = sanitizeUser({
        ...mapped,
        permissions: mapped.role === 'admin' ? ALL_MODULE_IDS.join(',') : mapped.permissions,
      });
      const snapshot = await loadSnapshotFromTurso(user.uid);
      return jsonResponse({ mode: 'turso', user, snapshot });
    }

    // 7. Full Bootstrap Snapshot Refresh
    if (pathname === '/api/bootstrap' && method === 'GET') {
      const auth = await requireTursoSession(req);
      if (auth instanceof Response) return auth;
      const snapshot = await loadSnapshotFromTurso(auth.user.uid);
      return jsonResponse({ user: auth.user, snapshot });
    }

    // --- Brands ---
    if (pathname === '/api/brands/save' && method === 'POST') {
      const auth = await requireTursoSession(req, 'brands');
      if (auth instanceof Response) return auth;
      const input = await readJsonBody<Partial<BrandDefinition>>(req);
      if (!input?.name || !input?.code) return jsonResponse({ error: 'Brand name and code required.' }, 400);
      const id = cleanId(input.id, 'BRD');
      const record: BrandDefinition = {
        ...input,
        id,
        ownerId: auth.user.uid,
        name: input.name.trim().slice(0, 100),
        code: input.code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12),
        subtitle: (input.subtitle || '').trim().slice(0, 180),
        subtitleSi: (input.subtitleSi || '').trim().slice(0, 180),
        desc: (input.desc || '').trim().slice(0, 400),
      };
      await tursoExecute(
        `INSERT OR REPLACE INTO brands (id, ownerId, name, code, payloadJson) VALUES (?,?,?,?,?)`,
        [id, record.ownerId, record.name, record.code, JSON.stringify(record)]
      );
      await insertAudit(input.id ? 'Update Brand' : 'Create Brand', record.name, `${record.name} (${record.code})`, auth.user.name);
      return jsonResponse({ ok: true, record });
    }

    if (pathname === '/api/brands/delete' && method === 'POST') {
      const auth = await requireTursoSession(req, 'brands');
      if (auth instanceof Response) return auth;
      const body = await readJsonBody<{ id?: string }>(req);
      if (!body?.id) return jsonResponse({ error: 'Brand id required.' }, 400);
      await tursoExecute(`DELETE FROM brands WHERE id = ?`, [body.id]);
      await insertAudit('Delete Brand', 'General', `Deleted brand ${body.id}`, auth.user.name);
      return jsonResponse({ ok: true });
    }

    // --- Clients ---
    if (pathname === '/api/clients/save' && method === 'POST') {
      const auth = await requireTursoSession(req, 'clients');
      if (auth instanceof Response) return auth;
      const input = await readJsonBody<Partial<ClientRecord>>(req);
      if (!input?.name || !input?.brand) return jsonResponse({ error: 'Client name and brand required.' }, 400);
      const id = cleanId(input.id, 'CLI');
      const record: ClientRecord = {
        ...input,
        id,
        ownerId: auth.user.uid,
        brand: input.brand,
        name: input.name.trim().slice(0, 140),
      };
      await tursoExecute(
        `INSERT OR REPLACE INTO clients (id, ownerId, brand, name, payloadJson) VALUES (?,?,?,?,?)`,
        [id, record.ownerId, record.brand, record.name, JSON.stringify(record)]
      );
      await insertAudit(input.id ? 'Update Client' : 'Add Client', record.brand, `${record.name} (${id})`, auth.user.name);
      return jsonResponse({ ok: true, id, record });
    }

    if (pathname === '/api/clients/delete' && method === 'POST') {
      const auth = await requireTursoSession(req, 'clients');
      if (auth instanceof Response) return auth;
      const body = await readJsonBody<{ id?: string }>(req);
      if (!body?.id) return jsonResponse({ error: 'Client id required.' }, 400);
      await tursoExecute(`DELETE FROM clients WHERE id = ?`, [body.id]);
      await insertAudit('Delete Client', 'General', `Deleted client ${body.id}`, auth.user.name);
      return jsonResponse({ ok: true });
    }

    // --- Vendors ---
    if (pathname === '/api/vendors/save' && method === 'POST') {
      const auth = await requireTursoSession(req, 'vendors');
      if (auth instanceof Response) return auth;
      const input = await readJsonBody<Partial<VendorRecord>>(req);
      if (!input?.name || !input?.brand) return jsonResponse({ error: 'Vendor name and brand required.' }, 400);
      const id = cleanId(input.id, 'VND');
      const record: VendorRecord = {
        ...input,
        id,
        ownerId: auth.user.uid,
        brand: input.brand,
        name: input.name.trim().slice(0, 140),
        vendorType: input.vendorType || 'Company',
      };
      await tursoExecute(
        `INSERT OR REPLACE INTO vendors (id, ownerId, brand, name, payloadJson) VALUES (?,?,?,?,?)`,
        [id, record.ownerId, record.brand, record.name, JSON.stringify(record)]
      );
      await insertAudit(input.id ? 'Update Vendor' : 'Add Vendor', record.brand, `${record.name} (${record.vendorType})`, auth.user.name);
      return jsonResponse({ ok: true, record });
    }

    if (pathname === '/api/vendors/delete' && method === 'POST') {
      const auth = await requireTursoSession(req, 'vendors');
      if (auth instanceof Response) return auth;
      const body = await readJsonBody<{ id?: string }>(req);
      if (!body?.id) return jsonResponse({ error: 'Vendor id required.' }, 400);
      await tursoExecute(`DELETE FROM vendors WHERE id = ?`, [body.id]);
      await insertAudit('Delete Vendor', 'General', `Deleted vendor ${body.id}`, auth.user.name);
      return jsonResponse({ ok: true });
    }

    // --- Tasks ---
    if (pathname === '/api/tasks/save' && method === 'POST') {
      const auth = await requireTursoSession(req, 'tasks');
      if (auth instanceof Response) return auth;
      const input = await readJsonBody<Partial<ServiceTask>>(req);
      if (!input?.title || !input?.client || !input?.brand) {
        return jsonResponse({ error: 'Task title, client, and brand required.' }, 400);
      }
      const id = cleanId(input.id, 'TSK');
      const record: ServiceTask = {
        id,
        ownerId: input.ownerId || auth.user.uid,
        brand: input.brand,
        title: input.title.trim().slice(0, 180),
        client: input.client.trim().slice(0, 140),
        status: input.status || 'Pending',
        priority: input.priority || 'Medium',
        creatorId: input.creatorId || auth.user.uid,
        creatorName: input.creatorName || auth.user.name,
        startDate: input.startDate || '',
        deadline: input.deadline || '',
        fee: Math.max(0, Number(input.fee) || 0),
        notes: input.notes || '',
        assignee: typeof input.assignee === 'string' ? input.assignee.trim().slice(0, 120) : '',
        healthOverride: input.healthOverride,
        nextDecision:
          typeof input.nextDecision === 'string' ? input.nextDecision.trim().slice(0, 300) : '',
        estimatedHours: Math.max(0, Number(input.estimatedHours) || 0),
        loggedHours: Math.max(0, Number(input.loggedHours) || 0),
        stages: Array.isArray(input.stages) ? input.stages.slice(0, 25) : [],
        progressNotes: Array.isArray(input.progressNotes) ? input.progressNotes.slice(0, 50) : [],
        actionItems: Array.isArray(input.actionItems) ? input.actionItems.slice(0, 40) : [],
        decisionNotes: Array.isArray(input.decisionNotes) ? input.decisionNotes.slice(0, 40) : [],
      };
      await tursoExecute(
        `INSERT OR REPLACE INTO tasks (id, brand, title, client, status, creatorId, creatorName, deadline, fee, amountPaid, payloadJson)
         VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
        [
          id,
          record.brand,
          record.title,
          record.client,
          record.status,
          record.creatorId,
          record.creatorName,
          record.deadline,
          record.fee,
          0,
          JSON.stringify(record),
        ]
      );
      await insertAudit(input.id ? 'Update Task' : 'Create Task', record.brand, `${record.title} — ${record.client}`, auth.user.name);
      return jsonResponse({ ok: true, record });
    }

    if (pathname === '/api/tasks/delete' && method === 'POST') {
      const auth = await requireTursoSession(req, 'tasks');
      if (auth instanceof Response) return auth;
      const body = await readJsonBody<{ id?: string }>(req);
      if (!body?.id) return jsonResponse({ error: 'Task id required.' }, 400);
      await tursoExecute(`DELETE FROM tasks WHERE id = ?`, [body.id]);
      await insertAudit('Delete Task', 'General', `Deleted task ${body.id}`, auth.user.name);
      return jsonResponse({ ok: true });
    }

    // --- Sales ---
    if (pathname === '/api/sales/save' && method === 'POST') {
      const auth = await requireTursoSession(req, 'sales');
      if (auth instanceof Response) return auth;
      const input = await readJsonBody<Partial<SaleRecord>>(req);
      const amt = Number(input?.amount) || 0;
      if (!input?.client || !input?.brand || amt <= 0) {
        return jsonResponse({ error: 'Client, brand, and positive amount required.' }, 400);
      }
      if (!isBrandAllowed(auth.user, input.brand)) {
        return jsonResponse({ error: `Access denied for brand ${input.brand}.` }, 403);
      }
      const prefix =
        input.entryType === 'client_advance' ? 'ADV' : input.entryType === 'payment' ? 'PAY' : 'INV';
      const id = cleanId(input.id, prefix);
      const splitLines = Array.isArray(input.splitLines) && input.splitLines.length > 0 ? input.splitLines : undefined;
      const record: SaleRecord = {
        id,
        ownerId: input.ownerId || auth.user.uid,
        brand: input.brand,
        client: input.client.trim().slice(0, 140),
        description: (input.description || '').trim().slice(0, 240),
        entryType: input.entryType || 'direct_sale',
        amount: amt,
        account: input.account || '1010',
        ledgerCode: input.ledgerCode || '4010',
        method: input.method || 'Bank Transfer',
        taskId: input.taskId || '',
        invoiceRef: (input.invoiceRef || '').trim().slice(0, 64),
        date: input.date || new Date().toISOString().split('T')[0],
        dueDate: input.dueDate || '',
        reconciled: input.reconciled === 1 ? 1 : input.reconciled === 2 ? 2 : 0,
        creatorName: input.creatorName || auth.user.name,
        splitLines,
      };
      if (!splitLines && record.account === record.ledgerCode) {
        return jsonResponse({ error: 'Debit and Credit accounts cannot be identical.' }, 400);
      }
      if (splitLines) {
        const drSum = splitLines.filter((l) => l.side === 'DR').reduce((s, l) => s + (Number(l.amount) || 0), 0);
        const crSum = splitLines.filter((l) => l.side === 'CR').reduce((s, l) => s + (Number(l.amount) || 0), 0);
        if (Math.abs(drSum - crSum) > 0.01) {
          return jsonResponse({ error: 'Split journal lines must balance (Total Debits must equal Total Credits).' }, 400);
        }
      }
      await tursoExecute(
        `INSERT OR REPLACE INTO sales (id, brand, client, amount, account, taskId, ledgerCode, date, reconciled, creatorName, method, payloadJson)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
        [
          id,
          record.brand,
          record.client,
          record.amount,
          record.account,
          record.taskId || '',
          record.ledgerCode,
          record.date,
          record.reconciled,
          record.creatorName,
          record.method,
          JSON.stringify(record),
        ]
      );
      await insertAudit(input.id ? 'Update Sale' : `Post ${record.entryType}`, record.brand, `${id} for ${record.client} — Rs. ${record.amount.toLocaleString()}`, auth.user.name);
      return jsonResponse({ ok: true, record });
    }

    if (pathname === '/api/sales/delete' && method === 'POST') {
      const auth = await requireTursoSession(req, 'sales');
      if (auth instanceof Response) return auth;
      const body = await readJsonBody<{ id?: string }>(req);
      if (!body?.id) return jsonResponse({ error: 'Sale id required.' }, 400);
      await tursoExecute(`DELETE FROM sales WHERE id = ?`, [body.id]);
      await insertAudit('Delete Sale', 'General', `Reversed & deleted ${body.id}`, auth.user.name);
      return jsonResponse({ ok: true });
    }

    // --- Expenses ---
    if (pathname === '/api/expenses/save' && method === 'POST') {
      const auth = await requireTursoSession(req, 'expenses');
      if (auth instanceof Response) return auth;
      const input = await readJsonBody<Partial<ExpenseRecord>>(req);
      const amt = Number(input?.amount) || 0;
      if (!input?.title || !input?.brand || amt <= 0) {
        return jsonResponse({ error: 'Expense title, brand, and positive amount required.' }, 400);
      }
      if (!isBrandAllowed(auth.user, input.brand)) {
        return jsonResponse({ error: `Access denied for brand ${input.brand}.` }, 403);
      }
      const prefix =
        input.entryType === 'bill'
          ? 'BILL'
          : input.entryType === 'vendor_advance'
          ? 'VADV'
          : input.entryType === 'staff_advance'
          ? 'SADV'
          : 'EXP';
      const id = cleanId(input.id, prefix);
      const splitLines = Array.isArray(input.splitLines) && input.splitLines.length > 0 ? input.splitLines : undefined;
      const record: ExpenseRecord = {
        id,
        ownerId: input.ownerId || auth.user.uid,
        title: input.title.trim().slice(0, 180),
        vendor: (input.vendor || '').trim().slice(0, 140),
        brand: input.brand,
        category: input.category || 'Operational',
        entryType: input.entryType || 'expense',
        amount: amt,
        account: input.account || '1010',
        ledgerCode: input.ledgerCode || '6040',
        method: input.method || 'Bank Transfer',
        billRef: (input.billRef || '').trim().slice(0, 64),
        date: input.date || new Date().toISOString().split('T')[0],
        dueDate: input.dueDate || '',
        reconciled: input.reconciled === 1 ? 1 : input.reconciled === 2 ? 2 : 0,
        creatorName: input.creatorName || auth.user.name,
        splitLines,
      };
      if (!splitLines && record.account === record.ledgerCode) {
        return jsonResponse({ error: 'Debit and Credit accounts cannot be identical.' }, 400);
      }
      if (splitLines) {
        const drSum = splitLines.filter((l) => l.side === 'DR').reduce((s, l) => s + (Number(l.amount) || 0), 0);
        const crSum = splitLines.filter((l) => l.side === 'CR').reduce((s, l) => s + (Number(l.amount) || 0), 0);
        if (Math.abs(drSum - crSum) > 0.01) {
          return jsonResponse({ error: 'Split journal lines must balance (Total Debits must equal Total Credits).' }, 400);
        }
      }
      await tursoExecute(
        `INSERT OR REPLACE INTO expenses (id, title, brand, category, amount, account, ledgerCode, date, reconciled, creatorName, method, payloadJson)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
        [
          id,
          record.title,
          record.brand,
          record.category,
          record.amount,
          record.account,
          record.ledgerCode,
          record.date,
          record.reconciled,
          record.creatorName,
          record.method,
          JSON.stringify(record),
        ]
      );
      await insertAudit(input.id ? 'Update Expense' : `Post ${record.entryType}`, record.brand, `${record.title} — Rs. ${record.amount.toLocaleString()}`, auth.user.name);
      return jsonResponse({ ok: true, record });
    }

    if (pathname === '/api/expenses/delete' && method === 'POST') {
      const auth = await requireTursoSession(req, 'expenses');
      if (auth instanceof Response) return auth;
      const body = await readJsonBody<{ id?: string }>(req);
      if (!body?.id) return jsonResponse({ error: 'Expense id required.' }, 400);
      await tursoExecute(`DELETE FROM expenses WHERE id = ?`, [body.id]);
      await insertAudit('Delete Expense', 'General', `Reversed & deleted ${body.id}`, auth.user.name);
      return jsonResponse({ ok: true });
    }

    // --- Recurring Bills ---
    if (pathname === '/api/recurring-bills/save' && method === 'POST') {
      const auth = await requireTursoSession(req, 'expenses');
      if (auth instanceof Response) return auth;
      const input = await readJsonBody<Partial<RecurringObligation>>(req);
      if (!input?.title || !input?.brand) {
        return jsonResponse({ error: 'Recurring bill title and brand required.' }, 400);
      }
      const id = cleanId(input.id, 'REC');
      const record: RecurringObligation = {
        id,
        ownerId: input.ownerId || auth.user.uid,
        title: input.title.trim().slice(0, 180),
        vendor: (input.vendor || '').trim().slice(0, 140),
        brand: input.brand,
        category: input.category || 'Operational',
        amount: Math.max(0.01, Number(input.amount) || 0),
        ledgerCode: input.ledgerCode || '6040',
        payAccount: input.payAccount || '1010',
        frequency: input.frequency || 'Monthly',
        dueDayOfMonth: Math.min(31, Math.max(1, Number(input.dueDayOfMonth) || 1)),
        notifyDaysBefore: Math.min(90, Math.max(0, Number(input.notifyDaysBefore) || 5)),
        nextDueDate: input.nextDueDate || new Date().toISOString().split('T')[0],
        lastPaidDate: input.lastPaidDate || '',
        isActive: input.isActive !== false,
        notes: (input.notes || '').trim().slice(0, 300),
      };
      await tursoExecute(
        `INSERT OR REPLACE INTO recurring_bills (id, ownerId, brand, title, nextDueDate, payloadJson) VALUES (?,?,?,?,?,?)`,
        [id, record.ownerId, record.brand, record.title, record.nextDueDate, JSON.stringify(record)]
      );
      await insertAudit(input.id ? 'Update Fixed Payment' : 'Add Fixed Payment', record.brand, `${record.title} — Next due ${record.nextDueDate}`, auth.user.name);
      return jsonResponse({ ok: true, record });
    }

    if (pathname === '/api/recurring-bills/delete' && method === 'POST') {
      const auth = await requireTursoSession(req, 'expenses');
      if (auth instanceof Response) return auth;
      const body = await readJsonBody<{ id?: string }>(req);
      if (!body?.id) return jsonResponse({ error: 'Recurring bill id required.' }, 400);
      await tursoExecute(`DELETE FROM recurring_bills WHERE id = ?`, [body.id]);
      await insertAudit('Delete Fixed Payment', 'General', `Deleted schedule ${body.id}`, auth.user.name);
      return jsonResponse({ ok: true });
    }

    // --- Journals ---
    if (pathname === '/api/journals/save' && method === 'POST') {
      const auth = await requireTursoSession(req, 'journals');
      if (auth instanceof Response) return auth;
      const input = await readJsonBody<Partial<JournalEntry>>(req);
      const amt = Number(input?.amount) || 0;
      if (!input?.description || !input?.brand || amt <= 0) {
        return jsonResponse({ error: 'Journal narration, brand, and positive amount required.' }, 400);
      }
      if (input.brand !== 'All Brands' && input.brand !== 'General' && !isBrandAllowed(auth.user, input.brand)) {
        return jsonResponse({ error: `Access denied for brand ${input.brand}.` }, 403);
      }
      const id = cleanId(input.id, 'JRN');
      const splitLines = Array.isArray(input.splitLines) && input.splitLines.length > 0 ? input.splitLines : undefined;
      const record: JournalEntry = {
        id,
        ownerId: input.ownerId || auth.user.uid,
        date: input.date || new Date().toISOString().split('T')[0],
        brand: input.brand,
        description: input.description.trim().slice(0, 240),
        drLedger: input.drLedger || '1010',
        crLedger: input.crLedger || '3000',
        amount: amt,
        creatorName: input.creatorName || auth.user.name,
        splitLines,
      };
      if (!splitLines && record.drLedger === record.crLedger) {
        return jsonResponse({ error: 'Debit and Credit accounts cannot be identical.' }, 400);
      }
      if (splitLines) {
        const drSum = splitLines.filter((l) => l.side === 'DR').reduce((s, l) => s + (Number(l.amount) || 0), 0);
        const crSum = splitLines.filter((l) => l.side === 'CR').reduce((s, l) => s + (Number(l.amount) || 0), 0);
        if (Math.abs(drSum - crSum) > 0.01) {
          return jsonResponse({ error: 'Split journal lines must balance (Total Debits must equal Total Credits).' }, 400);
        }
      }
      await tursoExecute(
        `INSERT OR REPLACE INTO journal_entries (id, date, brand, description, drLedger, crLedger, amount, creatorName, payloadJson)
         VALUES (?,?,?,?,?,?,?,?,?)`,
        [
          id,
          record.date,
          record.brand,
          record.description,
          record.drLedger,
          record.crLedger,
          record.amount,
          record.creatorName,
          JSON.stringify(record),
        ]
      );
      await insertAudit(input.id ? 'Update Journal' : 'Post Journal', record.brand, `${id}: ${record.description} — Rs. ${record.amount.toLocaleString()}`, auth.user.name);
      return jsonResponse({ ok: true, record });
    }

    if (pathname === '/api/journals/delete' && method === 'POST') {
      const auth = await requireTursoSession(req, 'journals');
      if (auth instanceof Response) return auth;
      const body = await readJsonBody<{ id?: string }>(req);
      if (!body?.id) return jsonResponse({ error: 'Journal id required.' }, 400);
      await tursoExecute(`DELETE FROM journal_entries WHERE id = ?`, [body.id]);
      await insertAudit('Delete Journal', 'General', `Deleted journal ${body.id}`, auth.user.name);
      return jsonResponse({ ok: true });
    }

    // --- Chart of Accounts ---
    if (pathname === '/api/ledgers/save' && method === 'POST') {
      const auth = await requireTursoSession(req, 'ledgers');
      if (auth instanceof Response) return auth;
      const input = await readJsonBody<Partial<LedgerAccount> & { originalCode?: string }>(req);
      const code = (input?.originalCode || input?.code || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
      if (!code || !input?.name) {
        return jsonResponse({ error: 'Ledger code and name required.' }, 400);
      }
      const record: LedgerAccount = {
        code,
        ownerId: input.ownerId || auth.user.uid,
        name: input.name.trim().slice(0, 120),
        category: input.category || 'Expense',
        brand: input.brand || 'All Brands',
        openingBalance: Number(input.openingBalance) || 0,
        parentCode: input.parentCode || '',
      };
      await tursoExecute(
        `INSERT OR REPLACE INTO ledgers (code, name, category, brand, balance, parentCode, payloadJson) VALUES (?,?,?,?,?,?,?)`,
        [record.code, record.name, record.category, record.brand, record.openingBalance, record.parentCode || '', JSON.stringify(record)]
      );
      await insertAudit(input.originalCode ? 'Update Ledger' : 'Create Ledger', record.brand, `${record.code} — ${record.name}`, auth.user.name);
      return jsonResponse({ ok: true, record });
    }

    if (pathname === '/api/ledgers/delete' && method === 'POST') {
      const auth = await requireTursoSession(req, 'ledgers');
      if (auth instanceof Response) return auth;
      const body = await readJsonBody<{ code?: string }>(req);
      if (!body?.code) return jsonResponse({ error: 'Ledger code required.' }, 400);
      await tursoExecute(`DELETE FROM ledgers WHERE code = ?`, [body.code]);
      await insertAudit('Delete Ledger', 'All Brands', `Deleted ledger code ${body.code}`, auth.user.name);
      return jsonResponse({ ok: true });
    }

    // --- Bank Reconciliation ---
    if (pathname === '/api/reconcile/toggle' && method === 'POST') {
      const auth = await requireTursoSession(req, 'reconciliation');
      if (auth instanceof Response) return auth;
      const body = await readJsonBody<{ type?: 'sales' | 'expenses'; id?: string; reconciled?: 0 | 1 }>(req);
      if (!body?.id || (body.type !== 'sales' && body.type !== 'expenses')) {
        return jsonResponse({ error: 'Invalid reconcile payload.' }, 400);
      }
      const table = body.type === 'sales' ? 'sales' : 'expenses';
      const status = body.reconciled === 1 ? 1 : 0;
      const existingRes = await tursoExecute(`SELECT payloadJson FROM ${table} WHERE id = ? LIMIT 1`, [body.id]);
      let nextPayloadJson: string | null = null;
      if (existingRes.rows[0] && typeof existingRes.rows[0].payloadJson === 'string') {
        try {
          const parsed = JSON.parse(existingRes.rows[0].payloadJson);
          parsed.reconciled = status;
          nextPayloadJson = JSON.stringify(parsed);
        } catch {
          nextPayloadJson = null;
        }
      }
      await tursoExecute(
        nextPayloadJson
          ? `UPDATE ${table} SET reconciled = ?, payloadJson = ? WHERE id = ?`
          : `UPDATE ${table} SET reconciled = ? WHERE id = ?`,
        nextPayloadJson ? [status, nextPayloadJson, body.id] : [status, body.id]
      );
      return jsonResponse({ ok: true });
    }

    if (pathname === '/api/reconcile/finish' && method === 'POST') {
      const auth = await requireTursoSession(req, 'reconciliation');
      if (auth instanceof Response) return auth;
      const body = await readJsonBody<{
        report?: ReconciliationReport;
        saleIds?: string[];
        expenseIds?: string[];
      }>(req);
      if (!body?.report) return jsonResponse({ error: 'Reconciliation report required.' }, 400);
      const r = { ...body.report, id: cleanId(body.report.id, 'REC') };
      const saleIdSet = new Set(body.saleIds || []);
      const expenseIdSet = new Set(body.expenseIds || []);
      const ops: { sql: string; args: unknown[] }[] = [];

      if (saleIdSet.size > 0) {
        const salesRows = await tursoExecute(`SELECT id, payloadJson FROM sales`);
        for (const row of salesRows.rows) {
          const sid = String(row.id || '');
          if (!saleIdSet.has(sid)) continue;
          let nextPayload: string | null = null;
          if (typeof row.payloadJson === 'string' && row.payloadJson.trim()) {
            try {
              const parsed = JSON.parse(row.payloadJson);
              parsed.reconciled = 2;
              nextPayload = JSON.stringify(parsed);
            } catch {
              nextPayload = null;
            }
          }
          ops.push(
            nextPayload
              ? { sql: `UPDATE sales SET reconciled = ?, payloadJson = ? WHERE id = ?`, args: [2, nextPayload, sid] }
              : { sql: `UPDATE sales SET reconciled = ? WHERE id = ?`, args: [2, sid] }
          );
        }
      }

      if (expenseIdSet.size > 0) {
        const expRows = await tursoExecute(`SELECT id, payloadJson FROM expenses`);
        for (const row of expRows.rows) {
          const eid = String(row.id || '');
          if (!expenseIdSet.has(eid)) continue;
          let nextPayload: string | null = null;
          if (typeof row.payloadJson === 'string' && row.payloadJson.trim()) {
            try {
              const parsed = JSON.parse(row.payloadJson);
              parsed.reconciled = 2;
              nextPayload = JSON.stringify(parsed);
            } catch {
              nextPayload = null;
            }
          }
          ops.push(
            nextPayload
              ? { sql: `UPDATE expenses SET reconciled = ?, payloadJson = ? WHERE id = ?`, args: [2, nextPayload, eid] }
              : { sql: `UPDATE expenses SET reconciled = ? WHERE id = ?`, args: [2, eid] }
          );
        }
      }

      ops.push({
        sql: `INSERT OR REPLACE INTO reconciliation_reports (id, account, date, statementBalance, clearedBalance, payloadJson)
              VALUES (?,?,?,?,?,?)`,
        args: [r.id, r.account, r.date, r.statementBalance, r.clearedBalance, JSON.stringify(r)],
      });
      await tursoBatch(ops);
      await insertAudit('Reconciliation', 'All Brands', `Reconciled ${r.account} (${r.accountName}) — ${r.clearedCount} items`, auth.user.name);
      return jsonResponse({ ok: true, report: r });
    }

    // --- Employees & Manpower ---
    if (pathname === '/api/employees/save' && method === 'POST') {
      const auth = await requireTursoSession(req, 'attendance');
      if (auth instanceof Response) return auth;
      const input = await readJsonBody<Partial<EmployeeRecord>>(req);
      if (!input?.name || !input?.empNo || !input?.brand) {
        return jsonResponse({ error: 'Employee number, name, and brand required.' }, 400);
      }
      const id = cleanId(input.id, 'EMP');
      const record: EmployeeRecord = {
        ...input,
        id,
        ownerId: input.ownerId || auth.user.uid,
        empNo: input.empNo.trim().slice(0, 32),
        name: input.name.trim().slice(0, 140),
        brand: input.brand,
        department: input.department || 'Operations',
        designation: input.designation || 'Associate',
        employmentType: input.employmentType || 'Manpower',
        basicSalary: Math.max(0, Number(input.basicSalary) || 0),
        allowances: Math.max(0, Number(input.allowances) || 0),
        otMultiplier: Math.min(5, Math.max(1, Number(input.otMultiplier) || 1.5)),
        epfEligible: input.epfEligible !== false,
        joinDate: input.joinDate || new Date().toISOString().split('T')[0],
        status: input.status || 'Active',
      };
      await tursoExecute(
        `INSERT OR REPLACE INTO employees (id, ownerId, empNo, name, brand, payloadJson) VALUES (?,?,?,?,?,?)`,
        [id, record.ownerId, record.empNo, record.name, record.brand, JSON.stringify(record)]
      );
      await insertAudit(input.id ? 'Update Employee' : 'Add Employee', record.brand, `${record.empNo} ${record.name}`, auth.user.name);
      return jsonResponse({ ok: true, record });
    }

    if (pathname === '/api/employees/delete' && method === 'POST') {
      const auth = await requireTursoSession(req, 'attendance');
      if (auth instanceof Response) return auth;
      const body = await readJsonBody<{ id?: string }>(req);
      if (!body?.id) return jsonResponse({ error: 'Employee id required.' }, 400);
      await tursoExecute(`DELETE FROM employees WHERE id = ?`, [body.id]);
      await insertAudit('Delete Employee', 'General', `Removed employee ${body.id}`, auth.user.name);
      return jsonResponse({ ok: true });
    }

    if (pathname === '/api/employees/seed-manpower' && method === 'POST') {
      const auth = await requireTursoSession(req, 'attendance');
      if (auth instanceof Response) return auth;
      const roster = buildManpowerAndBrandEmployees(auth.user.uid);
      const existingRes = await tursoExecute(`SELECT id FROM employees`);
      const existingIds = new Set(existingRes.rows.map((r) => String(r.id)));
      const missing = roster.filter((e) => !existingIds.has(e.id));
      for (let i = 0; i < missing.length; i += 50) {
        await tursoBatch(
          missing.slice(i, i + 50).map((e) => ({
            sql: `INSERT OR IGNORE INTO employees (id, ownerId, empNo, name, brand, payloadJson) VALUES (?,?,?,?,?,?)`,
            args: [e.id, e.ownerId, e.empNo, e.name, e.brand, JSON.stringify(e)],
          }))
        );
      }
      if (missing.length > 0) {
        await insertAudit('Seed Manpower Roster', 'Hire Now Lanka', `Imported ${missing.length} employee records`, auth.user.name);
      }
      return jsonResponse({ ok: true, insertedCount: missing.length, records: missing });
    }

    // --- Attendance ---
    if (pathname === '/api/attendance/save' && method === 'POST') {
      const auth = await requireTursoSession(req, 'attendance');
      if (auth instanceof Response) return auth;
      const input = await readJsonBody<Partial<AttendanceRecord>>(req);
      if (!input?.date || !input?.employeeId) {
        return jsonResponse({ error: 'Attendance date and employeeId required.' }, 400);
      }
      const id = cleanId(input.id || `ATT-${input.date}-${input.employeeId}`, 'ATT');
      const record: AttendanceRecord = {
        id,
        ownerId: input.ownerId || auth.user.uid,
        date: input.date,
        employeeId: input.employeeId,
        employeeName: (input.employeeName || '').slice(0, 140),
        brand: input.brand || '',
        status: input.status || 'Present',
        checkIn: input.checkIn || '08:00',
        checkOut: input.checkOut || '17:00',
        regularHours: Math.min(24, Math.max(0, Number(input.regularHours) || 0)),
        otHours: Math.min(24, Math.max(0, Number(input.otHours) || 0)),
        notes: (input.notes || '').slice(0, 240),
      };
      await tursoExecute(
        `INSERT OR REPLACE INTO attendance (id, ownerId, date, employeeId, brand, payloadJson) VALUES (?,?,?,?,?,?)`,
        [id, record.ownerId, record.date, record.employeeId, record.brand, JSON.stringify(record)]
      );
      return jsonResponse({ ok: true, record });
    }

    if (pathname === '/api/attendance/bulk' && method === 'POST') {
      const auth = await requireTursoSession(req, 'attendance');
      if (auth instanceof Response) return auth;
      const body = await readJsonBody<{ records?: AttendanceRecord[] }>(req);
      const records = Array.isArray(body?.records) ? body.records : [];
      for (let i = 0; i < records.length; i += 50) {
        await tursoBatch(
          records.slice(i, i + 50).map((r) => ({
            sql: `INSERT OR REPLACE INTO attendance (id, ownerId, date, employeeId, brand, payloadJson) VALUES (?,?,?,?,?,?)`,
            args: [r.id, auth.user.uid, r.date, r.employeeId, r.brand, JSON.stringify(r)],
          }))
        );
      }
      await insertAudit('Bulk Attendance', records[0]?.brand || 'All Brands', `Marked ${records.length} attendance records`, auth.user.name);
      return jsonResponse({ ok: true });
    }

    // --- Payroll ---
    if (pathname === '/api/payroll/save' && method === 'POST') {
      const auth = await requireTursoSession(req, 'payroll');
      if (auth instanceof Response) return auth;
      const run = await readJsonBody<PayrollRun>(req);
      if (!run?.id || !run?.month || !run?.brand) {
        return jsonResponse({ error: 'Payroll run payload required.' }, 400);
      }
      await tursoExecute(
        `INSERT OR REPLACE INTO payroll_runs (id, ownerId, month, brand, payloadJson) VALUES (?,?,?,?,?)`,
        [run.id, auth.user.uid, run.month, run.brand, JSON.stringify(run)]
      );
      await insertAudit('Payroll Run', run.brand, `${run.id} (${run.month}) — Net Rs. ${run.totalNetPay.toLocaleString()}`, auth.user.name);
      return jsonResponse({ ok: true, record: run });
    }

    if (pathname === '/api/payroll/delete' && method === 'POST') {
      const auth = await requireTursoSession(req, 'payroll');
      if (auth instanceof Response) return auth;
      const body = await readJsonBody<{ id?: string }>(req);
      if (!body?.id) return jsonResponse({ error: 'Payroll run id required.' }, 400);
      await tursoExecute(`DELETE FROM payroll_runs WHERE id = ?`, [body.id]);
      return jsonResponse({ ok: true });
    }

    // --- Settings ---
    if (pathname === '/api/settings/save' && method === 'POST') {
      const auth = await requireTursoSession(req, 'settings');
      if (auth instanceof Response) return auth;
      const settings = await readJsonBody<ErpSettings>(req);
      if (!settings?.companyName) return jsonResponse({ error: 'Company name required.' }, 400);
      const id = settings.id || 'default';
      await tursoExecute(
        `INSERT OR REPLACE INTO settings (id, ownerId, payloadJson) VALUES (?,?,?)`,
        [id, auth.user.uid, JSON.stringify({ ...settings, id, ownerId: auth.user.uid })]
      );
      await insertAudit('Update Settings', 'Admin', `Updated settings for ${settings.companyName}`, auth.user.name);
      return jsonResponse({ ok: true });
    }

    // --- User Control (Admin Only + Scrypt Password Hashing) ---
    if (pathname === '/api/users/save' && method === 'POST') {
      const auth = await requireTursoSession(req, 'users');
      if (auth instanceof Response) return auth;
      const input = await readJsonBody<
        Partial<UserProfile> & { password?: string }
      >(req);

      const name = String(input?.name || '').trim().slice(0, 120);
      const email = String(input?.email || '').trim().toLowerCase().slice(0, 160);
      if (!name || !email.includes('@')) {
        return jsonResponse({ error: 'Valid name and email address are required.' }, 400);
      }

      const isEdit = Boolean(input?.uid);
      const uid = cleanId(input?.uid, 'USR');
      const rawPassword = typeof input?.password === 'string' ? input.password : '';
      if (!isEdit && rawPassword.length < 6) {
        return jsonResponse({ error: 'Password must be at least 6 characters when creating a user.' }, 400);
      }
      if (isEdit && rawPassword.length > 0 && rawPassword.length < 6) {
        return jsonResponse({ error: 'New password must be at least 6 characters.' }, 400);
      }

      const existingRes = isEdit
        ? await tursoExecute(`SELECT passwordHash FROM users WHERE id = ? LIMIT 1`, [uid])
        : { rows: [] };
      const existingHash = existingRes.rows[0]?.passwordHash
        ? String(existingRes.rows[0].passwordHash)
        : null;
      const nextHash = rawPassword ? hashPassword(rawPassword) : existingHash;

      const role = input?.role || 'staff';
      const brandAccess = String(input?.brandAccess || 'All Brands');
      const permissions =
        role === 'admin' ? ALL_MODULE_IDS.join(',') : String(input?.permissions || 'dashboard,tasks');
      const status = input?.status === 'Inactive' ? 'Inactive' : 'Active';

      await tursoExecute(
        `INSERT OR REPLACE INTO users (id, name, email, role, brand, brandAccess, status, password, passwordHash, permissions)
         VALUES (?,?,?,?,?,?,?,?,?,?)`,
        [uid, name, email, role, brandAccess, brandAccess, status, null, nextHash, permissions]
      );

      const user = sanitizeUser({ uid, name, email, role, brandAccess, permissions, status });
      await insertAudit(isEdit ? 'Update User' : 'Add User', 'Admin', `${name} (${role})`, auth.user.name);
      return jsonResponse({ ok: true, user });
    }

    if (pathname === '/api/users/delete' && method === 'POST') {
      const auth = await requireTursoSession(req, 'users');
      if (auth instanceof Response) return auth;
      const body = await readJsonBody<{ uid?: string }>(req);
      if (!body?.uid) return jsonResponse({ error: 'User uid required.' }, 400);
      if (body.uid === auth.user.uid) {
        return jsonResponse({ error: 'You cannot delete your own active session account.' }, 400);
      }
      await tursoExecute(`DELETE FROM users WHERE id = ?`, [body.uid]);
      await insertAudit('Delete User', 'Admin', `Removed user ${body.uid}`, auth.user.name);
      return jsonResponse({ ok: true });
    }

    // --- Full JSON Restore (Admin Only) ---
    if (pathname === '/api/restore' && method === 'POST') {
      const auth = await requireTursoSession(req, 'users');
      if (auth instanceof Response) return auth;
      const snap = await readJsonBody<Partial<ERPDataSnapshot>>(req);
      if (!snap || !Array.isArray(snap.ledgers)) {
        return jsonResponse({ error: 'Invalid backup JSON payload.' }, 400);
      }

      const ops: { sql: string; args: unknown[] }[] = [];
      for (const l of snap.ledgers || []) {
        ops.push({
          sql: `INSERT OR REPLACE INTO ledgers (code, name, category, brand, balance, parentCode, payloadJson) VALUES (?,?,?,?,?,?,?)`,
          args: [l.code, l.name, l.category, l.brand, l.openingBalance || 0, l.parentCode || '', JSON.stringify(l)],
        });
      }
      for (const b of snap.brands || []) {
        ops.push({
          sql: `INSERT OR REPLACE INTO brands (id, ownerId, name, code, payloadJson) VALUES (?,?,?,?,?)`,
          args: [b.id, auth.user.uid, b.name, b.code, JSON.stringify(b)],
        });
      }
      for (const c of snap.clients || []) {
        ops.push({
          sql: `INSERT OR REPLACE INTO clients (id, ownerId, brand, name, payloadJson) VALUES (?,?,?,?,?)`,
          args: [c.id, auth.user.uid, c.brand, c.name, JSON.stringify(c)],
        });
      }
      for (const v of snap.vendors || []) {
        ops.push({
          sql: `INSERT OR REPLACE INTO vendors (id, ownerId, brand, name, payloadJson) VALUES (?,?,?,?,?)`,
          args: [v.id, auth.user.uid, v.brand, v.name, JSON.stringify(v)],
        });
      }
      for (const t of snap.tasks || []) {
        ops.push({
          sql: `INSERT OR REPLACE INTO tasks (id, brand, title, client, status, creatorId, creatorName, deadline, fee, amountPaid, payloadJson) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
          args: [t.id, t.brand, t.title, t.client, t.status, t.creatorId || auth.user.uid, t.creatorName || auth.user.name, t.deadline || '', t.fee || 0, 0, JSON.stringify(t)],
        });
      }
      for (const s of snap.sales || []) {
        ops.push({
          sql: `INSERT OR REPLACE INTO sales (id, brand, client, amount, account, taskId, ledgerCode, date, reconciled, creatorName, method, payloadJson) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
          args: [s.id, s.brand, s.client, s.amount, s.account, s.taskId || '', s.ledgerCode, s.date, s.reconciled || 0, s.creatorName, s.method, JSON.stringify(s)],
        });
      }
      for (const e of snap.expenses || []) {
        ops.push({
          sql: `INSERT OR REPLACE INTO expenses (id, title, brand, category, amount, account, ledgerCode, date, reconciled, creatorName, method, payloadJson) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
          args: [e.id, e.title, e.brand, e.category, e.amount, e.account, e.ledgerCode, e.date, e.reconciled || 0, e.creatorName, e.method, JSON.stringify(e)],
        });
      }
      for (const j of snap.journals || []) {
        ops.push({
          sql: `INSERT OR REPLACE INTO journal_entries (id, date, brand, description, drLedger, crLedger, amount, creatorName, payloadJson) VALUES (?,?,?,?,?,?,?,?,?)`,
          args: [j.id, j.date, j.brand, j.description, j.drLedger, j.crLedger, j.amount, j.creatorName, JSON.stringify(j)],
        });
      }
      for (const rb of snap.recurringBills || []) {
        ops.push({
          sql: `INSERT OR REPLACE INTO recurring_bills (id, ownerId, brand, title, nextDueDate, payloadJson) VALUES (?,?,?,?,?,?)`,
          args: [rb.id, auth.user.uid, rb.brand, rb.title, rb.nextDueDate, JSON.stringify(rb)],
        });
      }
      for (const emp of snap.employees || []) {
        ops.push({
          sql: `INSERT OR REPLACE INTO employees (id, ownerId, empNo, name, brand, payloadJson) VALUES (?,?,?,?,?,?)`,
          args: [emp.id, auth.user.uid, emp.empNo, emp.name, emp.brand, JSON.stringify(emp)],
        });
      }

      for (let i = 0; i < ops.length; i += 50) {
        await tursoBatch(ops.slice(i, i + 50));
      }

      await insertAudit('Restore Backup', 'Admin', `Restored ${ops.length} records from JSON backup`, auth.user.name);
      return jsonResponse({ ok: true });
    }

    // --- Document Vault ---
    if (pathname === '/api/documents/upload' && method === 'POST') {
      const auth = await requireTursoSession(req, 'documents');
      if (auth instanceof Response) return auth;
      if (!isR2Configured()) {
        return jsonResponse(
          {
            error: 'Document storage service is not configured yet. Please contact your administrator.',
          },
          503
        );
      }

      const body = await readJsonBody<{
        title?: string;
        groupName?: string;
        brand?: string;
        category?: DocumentCategory;
        fileName?: string;
        mimeType?: string;
        contentBase64?: string;
        linkedEntityType?: DocumentRecord['linkedEntityType'];
        linkedEntityId?: string;
        notes?: string;
      }>(req);

      if (!body?.fileName || !body?.contentBase64) {
        return jsonResponse({ error: 'File name and file payload are required.' }, 400);
      }

      const base64Clean = body.contentBase64.includes(',')
        ? body.contentBase64.split(',').pop() || ''
        : body.contentBase64;
      const fileBuffer = Buffer.from(base64Clean, 'base64');
      const check = validateUploadMeta(body.fileName, body.mimeType, fileBuffer.byteLength);
      if (!check.ok) {
        return jsonResponse({ error: check.error }, 400);
      }

      const brand = (body.brand || 'All Brands').trim().slice(0, 80);
      if (brand !== 'All Brands' && !isBrandAllowed(auth.user, brand)) {
        return jsonResponse({ error: `You are not authorized to upload files for ${brand}.` }, 403);
      }

      const id = cleanId(undefined, 'DOC');
      const brandSlug = brand.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'general';
      const now = new Date();
      const yyyyMm = now.toISOString().slice(0, 7);
      const r2Key = `360erp/${brandSlug}/${yyyyMm}/${id}-${check.safeName}`;

      await uploadObjectToR2({
        key: r2Key,
        body: fileBuffer,
        contentType: check.mimeType,
      });

      const pad = (n: number) => String(n).padStart(2, '0');
      const uploadedAt = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(
        now.getHours()
      )}:${pad(now.getMinutes())}`;

      const groupName = (body.groupName || body.category || 'General Archive').trim().slice(0, 120) || 'General Archive';

      const record: DocumentRecord = {
        id,
        ownerId: auth.user.uid,
        brand,
        title: (body.title || check.safeName).trim().slice(0, 180),
        groupName,
        fileName: check.safeName,
        mimeType: check.mimeType,
        sizeBytes: fileBuffer.byteLength,
        r2Key,
        category: body.category || 'General Document',
        linkedEntityType: body.linkedEntityType || 'general',
        linkedEntityId: (body.linkedEntityId || '').trim().slice(0, 80),
        notes: (body.notes || '').trim().slice(0, 400),
        uploadedBy: auth.user.name,
        uploadedAt,
      };

      await tursoExecute(
        `INSERT OR REPLACE INTO documents (id, ownerId, brand, title, groupName, fileName, mimeType, sizeBytes, r2Key, category, linkedEntityType, linkedEntityId, uploadedBy, uploadedAt, payloadJson)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [
          record.id,
          record.ownerId,
          record.brand,
          record.title,
          record.groupName,
          record.fileName,
          record.mimeType,
          record.sizeBytes,
          record.r2Key,
          record.category,
          record.linkedEntityType || 'general',
          record.linkedEntityId || '',
          record.uploadedBy,
          record.uploadedAt,
          JSON.stringify(record),
        ]
      );

      await insertAudit(
        'Upload Document',
        record.brand,
        `${record.title} [${record.groupName}] (${record.fileName}, ${Math.max(1, Math.round(record.sizeBytes / 1024))} KB)`,
        auth.user.name
      );

      return jsonResponse({ ok: true, record });
    }

    if (pathname === '/api/documents/presign' && method === 'POST') {
      const auth = await requireTursoSession(req, 'documents');
      if (auth instanceof Response) return auth;

      if (!isR2Configured()) {
        return jsonResponse(
          {
            error: 'Document storage service is not configured yet. Please contact your administrator.',
          },
          503
        );
      }

      const body = await readJsonBody<{
        title?: string;
        groupName?: string;
        brand?: string;
        category?: DocumentCategory;
        fileName?: string;
        mimeType?: string;
        sizeBytes?: number;
        linkedEntityType?: DocumentRecord['linkedEntityType'];
        linkedEntityId?: string;
        notes?: string;
      }>(req);

      const sizeBytes = Number(body?.sizeBytes);
      if (!body?.fileName || !Number.isFinite(sizeBytes) || sizeBytes <= 0) {
        return jsonResponse({ error: 'Valid file name and file size are required.' }, 400);
      }

      const check = validateUploadMeta(body.fileName, body.mimeType, sizeBytes);
      if (!check.ok) {
        return jsonResponse({ error: check.error }, 400);
      }

      const brand = (body.brand || 'All Brands').trim().slice(0, 80);
      if (brand !== 'All Brands' && !isBrandAllowed(auth.user, brand)) {
        return jsonResponse({ error: `You are not authorized to upload files for ${brand}.` }, 403);
      }

      const id = cleanId(undefined, 'DOC');
      const brandSlug =
        brand.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'general';
      const now = new Date();
      const yyyyMm = now.toISOString().slice(0, 7);
      const r2Key = `360erp/${brandSlug}/${yyyyMm}/${id}-${check.safeName}`;
      const groupName =
        (body.groupName || body.category || 'General Archive').trim().slice(0, 120) ||
        'General Archive';

      const pendingRecord = {
        id,
        ownerId: auth.user.uid,
        brand,
        title: (body.title || check.safeName).trim().slice(0, 180),
        groupName,
        fileName: check.safeName,
        mimeType: check.mimeType,
        sizeBytes: Math.round(sizeBytes),
        r2Key,
        category: body.category || 'General Document',
        linkedEntityType: body.linkedEntityType || 'general',
        linkedEntityId: (body.linkedEntityId || '').trim().slice(0, 80),
        notes: (body.notes || '').trim().slice(0, 400),
        uploadedBy: auth.user.name,
      };

      const uploadToken = signScopedToken(pendingRecord, 'doc-upload', 60 * 60 * 1000);

      if (isRealR2Configured()) {
        const uploadUrl = createPresignedR2Url({
          method: 'PUT',
          config: getR2Config(),
          key: r2Key,
          expiresSeconds: 3600,
        });
        return jsonResponse({
          ok: true,
          strategy: 'r2_presigned',
          uploadUrl,
          uploadToken,
          contentType: check.mimeType,
        });
      }

      return jsonResponse({
        ok: true,
        strategy: 'local_stream',
        uploadUrl: `/api/documents/upload-binary?token=${encodeURIComponent(uploadToken)}`,
        uploadToken,
        contentType: check.mimeType,
      });
    }

    if (pathname === '/api/documents/complete' && method === 'POST') {
      const auth = await requireTursoSession(req, 'documents');
      if (auth instanceof Response) return auth;

      const body = await readJsonBody<{ uploadToken?: string; actualSizeBytes?: number }>(req);
      if (!body?.uploadToken) {
        return jsonResponse({ error: 'Upload token is required.' }, 400);
      }

      const pending = verifyScopedToken<{
        id: string;
        ownerId: string;
        brand: string;
        title: string;
        groupName: string;
        fileName: string;
        mimeType: string;
        sizeBytes: number;
        r2Key: string;
        category: DocumentCategory;
        linkedEntityType: DocumentRecord['linkedEntityType'];
        linkedEntityId: string;
        notes: string;
        uploadedBy: string;
      }>(body.uploadToken, 'doc-upload');

      if (!pending || pending.ownerId !== auth.user.uid) {
        return jsonResponse({ error: 'Upload session expired or invalid. Please retry upload.' }, 403);
      }

      if (pending.brand !== 'All Brands' && !isBrandAllowed(auth.user, pending.brand)) {
        return jsonResponse({ error: 'Access denied for this brand.' }, 403);
      }

      const now = new Date();
      const pad = (n: number) => String(n).padStart(2, '0');
      const uploadedAt = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(
        now.getHours()
      )}:${pad(now.getMinutes())}`;

      const finalSize =
        typeof body.actualSizeBytes === 'number' &&
        Number.isFinite(body.actualSizeBytes) &&
        body.actualSizeBytes > 0
          ? Math.round(body.actualSizeBytes)
          : pending.sizeBytes;

      const record: DocumentRecord = {
        id: pending.id,
        ownerId: pending.ownerId,
        brand: pending.brand,
        title: pending.title,
        groupName: pending.groupName,
        fileName: pending.fileName,
        mimeType: pending.mimeType,
        sizeBytes: finalSize,
        r2Key: pending.r2Key,
        category: pending.category,
        linkedEntityType: pending.linkedEntityType || 'general',
        linkedEntityId: pending.linkedEntityId || '',
        notes: pending.notes || '',
        uploadedBy: pending.uploadedBy || auth.user.name,
        uploadedAt,
      };

      await tursoExecute(
        `INSERT OR REPLACE INTO documents (id, ownerId, brand, title, groupName, fileName, mimeType, sizeBytes, r2Key, category, linkedEntityType, linkedEntityId, uploadedBy, uploadedAt, payloadJson)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [
          record.id,
          record.ownerId,
          record.brand,
          record.title,
          record.groupName,
          record.fileName,
          record.mimeType,
          record.sizeBytes,
          record.r2Key,
          record.category,
          record.linkedEntityType || 'general',
          record.linkedEntityId || '',
          record.uploadedBy,
          record.uploadedAt,
          JSON.stringify(record),
        ]
      );

      await insertAudit(
        'Upload Document',
        record.brand,
        `${record.title} [${record.groupName}] (${record.fileName}, ${
          record.sizeBytes >= 1024 * 1024
            ? `${(record.sizeBytes / (1024 * 1024)).toFixed(2)} MB`
            : `${Math.max(1, Math.round(record.sizeBytes / 1024))} KB`
        })`,
        auth.user.name
      );

      return jsonResponse({ ok: true, record });
    }

    if (pathname === '/api/documents/update' && method === 'POST') {
      const auth = await requireTursoSession(req, 'documents');
      if (auth instanceof Response) return auth;
      const body = await readJsonBody<{
        id?: string;
        groupName?: string;
        title?: string;
        notes?: string;
      }>(req);
      if (!body?.id) return jsonResponse({ error: 'Document id required.' }, 400);

      const existing = await tursoExecute(`SELECT * FROM documents WHERE id = ? LIMIT 1`, [body.id]);
      const row = existing.rows[0];
      if (!row) return jsonResponse({ error: 'Document not found.' }, 404);

      const brand = String(row.brand || 'All Brands');
      if (brand !== 'All Brands' && !isBrandAllowed(auth.user, brand)) {
        return jsonResponse({ error: 'Access denied for this brand document.' }, 403);
      }

      let parsed: Partial<DocumentRecord> = {};
      if (typeof row.payloadJson === 'string') {
        try {
          parsed = JSON.parse(row.payloadJson) as Partial<DocumentRecord>;
        } catch {
          parsed = {};
        }
      }

      const nextGroupName =
        (body.groupName !== undefined ? body.groupName : String(row.groupName || parsed.groupName || 'General Archive'))
          .trim()
          .slice(0, 120) || 'General Archive';
      const nextTitle =
        (body.title !== undefined ? body.title : String(row.title || parsed.title || 'Document'))
          .trim()
          .slice(0, 180) || 'Document';
      const nextNotes =
        body.notes !== undefined ? body.notes.trim().slice(0, 400) : String(parsed.notes || '');

      const updated: DocumentRecord = {
        id: String(row.id),
        ownerId: String(row.ownerId || parsed.ownerId || auth.user.uid),
        brand,
        title: nextTitle,
        groupName: nextGroupName,
        fileName: String(row.fileName || parsed.fileName || 'file'),
        mimeType: String(row.mimeType || parsed.mimeType || 'application/octet-stream'),
        sizeBytes: Number(row.sizeBytes ?? parsed.sizeBytes ?? 0) || 0,
        r2Key: String(row.r2Key || parsed.r2Key || ''),
        category: parsed.category || (row.category as DocumentCategory) || 'General Document',
        linkedEntityType: (row.linkedEntityType as DocumentRecord['linkedEntityType']) || parsed.linkedEntityType || 'general',
        linkedEntityId: String(row.linkedEntityId || parsed.linkedEntityId || ''),
        notes: nextNotes,
        uploadedBy: String(row.uploadedBy || parsed.uploadedBy || auth.user.name),
        uploadedAt: String(row.uploadedAt || parsed.uploadedAt || ''),
      };

      await tursoExecute(
        `UPDATE documents SET title = ?, groupName = ?, payloadJson = ? WHERE id = ?`,
        [updated.title, updated.groupName, JSON.stringify(updated), updated.id]
      );

      await insertAudit(
        'Regroup Document',
        brand,
        `Moved "${updated.title}" to group "${updated.groupName}"`,
        auth.user.name
      );

      return jsonResponse({ ok: true, record: updated });
    }

    if (pathname === '/api/documents/download' && method === 'GET') {
      const auth = await requireTursoSession(req, 'documents');
      if (auth instanceof Response) return auth;
      const docId = url.searchParams.get('id')?.trim();
      if (!docId) return jsonResponse({ error: 'Document id required.' }, 400);

      const res = await tursoExecute(`SELECT * FROM documents WHERE id = ? LIMIT 1`, [docId]);
      if (res.rows.length === 0) {
        return jsonResponse({ error: 'Document record not found.' }, 404);
      }
      const row = res.rows[0];
      const brand = String(row.brand || 'All Brands');
      if (brand !== 'All Brands' && !isBrandAllowed(auth.user, brand)) {
        return jsonResponse({ error: 'Access denied for this brand document.' }, 403);
      }

      const r2Key = String(row.r2Key || '');
      const fileName = String(row.fileName || 'document');
      const mimeType = String(row.mimeType || 'application/octet-stream');
      if (!r2Key) {
        return jsonResponse({ error: 'Storage object key missing.' }, 404);
      }

      const wantsInline = url.searchParams.get('inline') === '1';
      const allowInline = wantsInline && isSafeInlinePreview(fileName, mimeType);
      const safeHeaderFileName = fileName.replace(/["\r\n]/g, '_');
      const disposition = `${allowInline ? 'inline' : 'attachment'}; filename="${safeHeaderFileName}"`;

      if (isRealR2Configured()) {
        const signedGetUrl = createPresignedR2Url({
          method: 'GET',
          config: getR2Config(),
          key: r2Key,
          expiresSeconds: 180,
          responseContentDisposition: disposition,
          responseContentType: mimeType,
        });
        return new Response(null, {
          status: 302,
          headers: {
            Location: signedGetUrl,
            'Cache-Control': 'private, no-store',
          },
        });
      }

      try {
        const { stream, size } = openLocalVaultWebStream(r2Key);
        return new Response(stream, {
          status: 200,
          headers: {
            'Content-Type': mimeType || 'application/octet-stream',
            'Content-Length': String(size),
            'Content-Disposition': disposition,
            'X-Content-Type-Options': 'nosniff',
            'Cache-Control': 'private, no-store',
          },
        });
      } catch {
        return jsonResponse({ error: 'Stored file payload was not found.' }, 404);
      }
    }

    if (pathname === '/api/documents/delete' && method === 'POST') {
      const auth = await requireTursoSession(req, 'documents');
      if (auth instanceof Response) return auth;
      const body = await readJsonBody<{ id?: string }>(req);
      if (!body?.id) return jsonResponse({ error: 'Document id required.' }, 400);

      const existing = await tursoExecute(`SELECT brand, title, r2Key FROM documents WHERE id = ? LIMIT 1`, [
        body.id,
      ]);
      const row = existing.rows[0];
      if (!row) {
        return jsonResponse({ error: 'Document not found.' }, 404);
      }
      const brand = String(row.brand || 'All Brands');
      if (brand !== 'All Brands' && !isBrandAllowed(auth.user, brand)) {
        return jsonResponse({ error: 'Access denied for this brand document.' }, 403);
      }

      const r2Key = String(row.r2Key || '');
      if (r2Key) {
        await deleteObjectFromR2(r2Key);
      }
      await tursoExecute(`DELETE FROM documents WHERE id = ?`, [body.id]);
      await insertAudit(
        'Delete Document',
        brand,
        `Deleted document ${String(row.title || body.id)}`,
        auth.user.name
      );
      return jsonResponse({ ok: true });
    }

    return jsonResponse({ error: `Route not found: ${method} ${pathname}` }, 404);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Internal server error';
    return jsonResponse({ error: message }, 500);
  }
}

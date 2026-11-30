import {
  buildManpowerAndBrandEmployees,
  createSeedData,
  getDefaultBrands,
  getDefaultChartOfAccounts,
  getDefaultSettings,
} from '../src/data/seedData';
import type {
  AttendanceRecord,
  AuditLog,
  BrandDefinition,
  ClientRecord,
  DocumentRecord,
  EmployeeRecord,
  ERPDataSnapshot,
  ErpSettings,
  ExpenseRecord,
  JournalEntry,
  LedgerAccount,
  PayrollRun,
  ReconciliationReport,
  RecurringObligation,
  SaleRecord,
  ServiceTask,
  UserProfile,
  UserRole,
  VendorRecord,
} from '../src/types/erp';
import { ALL_MODULE_IDS } from '../src/types/erp';

type TursoArg =
  | { type: 'null' }
  | { type: 'integer'; value: string }
  | { type: 'float'; value: number }
  | { type: 'text'; value: string };

export interface TursoQueryResult {
  columns: string[];
  rows: Record<string, unknown>[];
}

function getTursoConfig() {
  const url = (process.env.TURSO_URL || '').trim();
  const token = (process.env.TURSO_TOKEN || '').trim();
  return { url, token };
}

export function isNetlifyRuntime(): boolean {
  return Boolean(process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME);
}

export function isRealTursoConfigured(): boolean {
  const { url, token } = getTursoConfig();
  return Boolean(url && token);
}

export function isTursoConfigured(): boolean {
  return isNetlifyRuntime() ? isRealTursoConfigured() : true;
}

type MockTableMap = Map<string, Record<string, unknown>>;
type MockDbStore = Map<string, MockTableMap>;

function getMockDb(): MockDbStore {
  const g = globalThis as typeof globalThis & { __360ErpMockDb?: MockDbStore };
  if (!g.__360ErpMockDb) {
    g.__360ErpMockDb = new Map();
    console.warn('[AI Studio] TURSO_URL/TURSO_TOKEN not set — using in-memory database fallback');
  }
  return g.__360ErpMockDb;
}

function getOrCreateMockTable(tableName: string): MockTableMap {
  const db = getMockDb();
  let tbl = db.get(tableName);
  if (!tbl) {
    tbl = new Map();
    db.set(tableName, tbl);
  }
  return tbl;
}

function parseSqlLiteralOrArg(token: string, args: unknown[], argIdxRef: { i: number }): unknown {
  const trimmed = token.trim();
  if (trimmed === '?') {
    const val = args[argIdxRef.i];
    argIdxRef.i += 1;
    return val === undefined ? null : val;
  }
  if (/^null$/i.test(trimmed)) return null;
  if (/^-?\d+(\.\d+)?$/.test(trimmed)) return Number(trimmed);
  if ((trimmed.startsWith("'") && trimmed.endsWith("'")) || (trimmed.startsWith('"') && trimmed.endsWith('"'))) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

function splitTopLevelCommas(input: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (ch === "'" && !inDouble) inSingle = !inSingle;
    else if (ch === '"' && !inSingle) inDouble = !inDouble;
    if (ch === ',' && !inSingle && !inDouble) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

function executeMockStatement(rawSql: string, args: unknown[] = []): TursoQueryResult {
  const sql = rawSql.replace(/\s+/g, ' ').trim();

  if (/^CREATE TABLE IF NOT EXISTS /i.test(sql)) {
    const match = sql.match(/^CREATE TABLE IF NOT EXISTS ([a-zA-Z0-9_]+)/i);
    if (match) getOrCreateMockTable(match[1]);
    return { columns: [], rows: [] };
  }

  if (/^PRAGMA table_info\(/i.test(sql)) {
    const match = sql.match(/^PRAGMA table_info\(([a-zA-Z0-9_]+)\)/i);
    const tbl = match?.[1] || '';
    const pkCol = tbl === 'ledgers' ? 'code' : 'id';
    const expected = EXPECTED_TABLE_COLUMNS[tbl] || [];
    const cols = [pkCol, ...expected.map((c) => c.name)];
    return {
      columns: ['name'],
      rows: cols.map((name) => ({ name })),
    };
  }

  if (/^ALTER TABLE /i.test(sql)) {
    return { columns: [], rows: [] };
  }

  const insertMatch = sql.match(
    /^INSERT\s+(?:OR\s+(REPLACE|IGNORE)\s+)?INTO\s+([a-zA-Z0-9_]+)\s*\(([^)]+)\)\s*VALUES\s*\((.+)\)$/i
  );
  if (insertMatch) {
    const mode = (insertMatch[1] || 'REPLACE').toUpperCase();
    const tableName = insertMatch[2];
    const colNames = insertMatch[3].split(',').map((c) => c.trim());
    const valTokens = splitTopLevelCommas(insertMatch[4]);
    const tbl = getOrCreateMockTable(tableName);
    const argIdxRef = { i: 0 };
    const row: Record<string, unknown> = {};
    colNames.forEach((col, idx) => {
      row[col] = parseSqlLiteralOrArg(valTokens[idx] ?? 'NULL', args, argIdxRef);
    });
    const pkCol = tableName === 'ledgers' ? 'code' : 'id';
    const pkVal = String(row[pkCol] ?? '');
    if (mode === 'IGNORE' && tbl.has(pkVal)) {
      return { columns: [], rows: [] };
    }
    tbl.set(pkVal, row);
    return { columns: [], rows: [] };
  }

  const updateMatch = sql.match(
    /^UPDATE\s+([a-zA-Z0-9_]+)\s+SET\s+(.+?)\s+WHERE\s+([a-zA-Z0-9_]+)\s*=\s*\?$/i
  );
  if (updateMatch) {
    const tableName = updateMatch[1];
    const setParts = splitTopLevelCommas(updateMatch[2]);
    const whereCol = updateMatch[3];
    const tbl = getOrCreateMockTable(tableName);
    const argIdxRef = { i: 0 };
    const updates: [string, unknown][] = setParts.map((part) => {
      const eqIdx = part.indexOf('=');
      const col = part.slice(0, eqIdx).trim();
      const rhs = part.slice(eqIdx + 1).trim();
      return [col, parseSqlLiteralOrArg(rhs, args, argIdxRef)];
    });
    const whereVal = args[argIdxRef.i];
    for (const row of tbl.values()) {
      if (String(row[whereCol]) === String(whereVal)) {
        for (const [col, val] of updates) {
          row[col] = val;
        }
      }
    }
    return { columns: [], rows: [] };
  }

  const deleteMatch = sql.match(/^DELETE\s+FROM\s+([a-zA-Z0-9_]+)\s+WHERE\s+([a-zA-Z0-9_]+)\s*=\s*\?$/i);
  if (deleteMatch) {
    const tableName = deleteMatch[1];
    const whereCol = deleteMatch[2];
    const tbl = getOrCreateMockTable(tableName);
    const target = String(args[0] ?? '');
    for (const [k, row] of tbl.entries()) {
      if (String(row[whereCol]) === target) {
        tbl.delete(k);
      }
    }
    return { columns: [], rows: [] };
  }

  const selectMatch = sql.match(
    /^SELECT\s+(.+?)\s+FROM\s+([a-zA-Z0-9_]+)(?:\s+WHERE\s+(.+?))?(?:\s+ORDER\s+BY\s+([a-zA-Z0-9_]+)\s+(ASC|DESC))?(?:\s+LIMIT\s+(\d+))?$/i
  );
  if (selectMatch) {
    const selectColsRaw = selectMatch[1].trim();
    const tableName = selectMatch[2];
    const whereClause = selectMatch[3]?.trim();
    const orderCol = selectMatch[4]?.trim();
    const orderDir = (selectMatch[5] || 'ASC').toUpperCase();
    const limit = selectMatch[6] ? Number.parseInt(selectMatch[6], 10) : undefined;

    const tbl = getOrCreateMockTable(tableName);
    let rows = Array.from(tbl.values()).map((r) => ({ ...r }));

    if (whereClause) {
      if (/^lower\(trim\(email\)\)\s*=\s*\?$/i.test(whereClause)) {
        const needle = String(args[0] ?? '').trim().toLowerCase();
        rows = rows.filter((r) => String(r.email ?? '').trim().toLowerCase() === needle);
      } else {
        const eqMatch = whereClause.match(/^([a-zA-Z0-9_]+)\s*=\s*\?$/);
        if (eqMatch) {
          const col = eqMatch[1];
          const val = String(args[0] ?? '');
          rows = rows.filter((r) => String(r[col] ?? '') === val);
        }
      }
    }

    if (orderCol) {
      rows.sort((a, b) => {
        const av = a[orderCol] ?? '';
        const bv = b[orderCol] ?? '';
        const cmp =
          typeof av === 'number' && typeof bv === 'number'
            ? av - bv
            : String(av).localeCompare(String(bv));
        return orderDir === 'DESC' ? -cmp : cmp;
      });
    }

    if (limit !== undefined) {
      rows = rows.slice(0, limit);
    }

    if (selectColsRaw === '*') {
      const columns = rows[0] ? Object.keys(rows[0]) : [];
      return { columns, rows };
    }

    const reqCols = selectColsRaw.split(',').map((c) => c.trim());
    const projected = rows.map((r) => {
      const out: Record<string, unknown> = {};
      for (const c of reqCols) {
        out[c] = r[c] ?? null;
      }
      return out;
    });
    return { columns: reqCols, rows: projected };
  }

  throw new Error(`Unsupported mock SQL statement: ${sql}`);
}

function encodeArg(val: unknown): TursoArg {
  if (val === null || val === undefined) {
    return { type: 'null' };
  }
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) return { type: 'float', value: 0 };
    if (Number.isInteger(val)) return { type: 'integer', value: String(val) };
    return { type: 'float', value: val };
  }
  if (typeof val === 'boolean') {
    return { type: 'integer', value: val ? '1' : '0' };
  }
  return { type: 'text', value: String(val) };
}

function decodeCell(cell: { type?: string; value?: unknown } | undefined): unknown {
  if (!cell || cell.type === 'null' || cell.value === undefined) return null;
  if (cell.type === 'integer') return Number.parseInt(String(cell.value), 10);
  if (cell.type === 'float') return Number(cell.value);
  return cell.value;
}

export async function tursoBatch(
  statements: { sql: string; args?: unknown[] }[]
): Promise<TursoQueryResult[]> {
  if (!isRealTursoConfigured()) {
    if (isNetlifyRuntime()) {
      throw new Error(
        'Turso database environment variables (TURSO_URL and TURSO_TOKEN) are required in production.'
      );
    }
    return statements.map((stmt) => executeMockStatement(stmt.sql, stmt.args || []));
  }

  const { url, token } = getTursoConfig();
  const pipelineUrl = url.endsWith('/v2/pipeline')
    ? url
    : `${url.replace(/\/+$/, '')}/v2/pipeline`;

  const requests: unknown[] = statements.map((stmt) => ({
    type: 'execute',
    stmt: {
      sql: stmt.sql,
      args: (stmt.args || []).map(encodeArg),
    },
  }));
  requests.push({ type: 'close' });

  const response = await fetch(pipelineUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ requests }),
  });

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(`Turso HTTP ${response.status}: ${text.slice(0, 240)}`);
  }

  const json = (await response.json()) as {
    results?: {
      type: 'ok' | 'error';
      error?: { message?: string };
      response?: {
        result?: {
          cols?: { name: string }[];
          rows?: { type?: string; value?: unknown }[][];
        };
      };
    }[];
  };

  const results = json.results || [];
  const out: TursoQueryResult[] = [];
  for (let i = 0; i < statements.length; i++) {
    const res = results[i];
    if (!res) continue;
    if (res.type === 'error') {
      throw new Error(res.error?.message || 'Turso statement failed.');
    }
    const cols = (res.response?.result?.cols || []).map((c) => c.name);
    const rawRows = res.response?.result?.rows || [];
    const rows = rawRows.map((row) => {
      const obj: Record<string, unknown> = {};
      cols.forEach((colName, idx) => {
        obj[colName] = decodeCell(row[idx]);
      });
      return obj;
    });
    out.push({ columns: cols, rows });
  }
  return out;
}

export async function tursoExecute(sql: string, args: unknown[] = []): Promise<TursoQueryResult> {
  const [first] = await tursoBatch([{ sql, args }]);
  return first || { columns: [], rows: [] };
}

let schemaReadyPromise: Promise<void> | null = null;

export const EXPECTED_TABLE_COLUMNS: Record<string, { name: string; definition: string }[]> = {
  users: [
    { name: 'name', definition: 'TEXT' },
    { name: 'email', definition: 'TEXT' },
    { name: 'role', definition: "TEXT DEFAULT 'staff'" },
    { name: 'brand', definition: 'TEXT' },
    { name: 'brandAccess', definition: 'TEXT' },
    { name: 'status', definition: "TEXT DEFAULT 'Active'" },
    { name: 'password', definition: 'TEXT' },
    { name: 'passwordHash', definition: 'TEXT' },
    { name: 'permissions', definition: 'TEXT' },
  ],
  brands: [
    { name: 'ownerId', definition: 'TEXT' },
    { name: 'name', definition: 'TEXT' },
    { name: 'code', definition: 'TEXT' },
    { name: 'payloadJson', definition: 'TEXT' },
  ],
  clients: [
    { name: 'ownerId', definition: 'TEXT' },
    { name: 'brand', definition: 'TEXT' },
    { name: 'name', definition: 'TEXT' },
    { name: 'payloadJson', definition: 'TEXT' },
  ],
  vendors: [
    { name: 'ownerId', definition: 'TEXT' },
    { name: 'brand', definition: 'TEXT' },
    { name: 'name', definition: 'TEXT' },
    { name: 'payloadJson', definition: 'TEXT' },
  ],
  tasks: [
    { name: 'brand', definition: 'TEXT' },
    { name: 'title', definition: 'TEXT' },
    { name: 'client', definition: 'TEXT' },
    { name: 'status', definition: 'TEXT' },
    { name: 'creatorId', definition: 'TEXT' },
    { name: 'creatorName', definition: 'TEXT' },
    { name: 'deadline', definition: 'TEXT' },
    { name: 'fee', definition: 'REAL' },
    { name: 'amountPaid', definition: 'REAL DEFAULT 0' },
    { name: 'payloadJson', definition: 'TEXT' },
  ],
  sales: [
    { name: 'brand', definition: 'TEXT' },
    { name: 'client', definition: 'TEXT' },
    { name: 'amount', definition: 'REAL' },
    { name: 'account', definition: 'TEXT' },
    { name: 'taskId', definition: 'TEXT' },
    { name: 'ledgerCode', definition: 'TEXT' },
    { name: 'date', definition: 'TEXT' },
    { name: 'reconciled', definition: 'INTEGER DEFAULT 0' },
    { name: 'creatorName', definition: 'TEXT' },
    { name: 'method', definition: "TEXT DEFAULT 'Bank Transfer'" },
    { name: 'payloadJson', definition: 'TEXT' },
  ],
  expenses: [
    { name: 'title', definition: 'TEXT' },
    { name: 'brand', definition: 'TEXT' },
    { name: 'category', definition: 'TEXT' },
    { name: 'amount', definition: 'REAL' },
    { name: 'account', definition: 'TEXT' },
    { name: 'ledgerCode', definition: 'TEXT' },
    { name: 'date', definition: 'TEXT' },
    { name: 'reconciled', definition: 'INTEGER DEFAULT 0' },
    { name: 'creatorName', definition: 'TEXT' },
    { name: 'method', definition: "TEXT DEFAULT 'Bank Transfer'" },
    { name: 'payloadJson', definition: 'TEXT' },
  ],
  journal_entries: [
    { name: 'date', definition: 'TEXT' },
    { name: 'brand', definition: 'TEXT' },
    { name: 'description', definition: 'TEXT' },
    { name: 'drLedger', definition: 'TEXT' },
    { name: 'crLedger', definition: 'TEXT' },
    { name: 'amount', definition: 'REAL' },
    { name: 'creatorName', definition: 'TEXT' },
    { name: 'payloadJson', definition: 'TEXT' },
  ],
  ledgers: [
    { name: 'name', definition: 'TEXT' },
    { name: 'category', definition: 'TEXT' },
    { name: 'brand', definition: 'TEXT' },
    { name: 'balance', definition: 'REAL DEFAULT 0' },
    { name: 'parentCode', definition: 'TEXT' },
    { name: 'payloadJson', definition: 'TEXT' },
  ],
  reconciliation_reports: [
    { name: 'account', definition: 'TEXT' },
    { name: 'date', definition: 'TEXT' },
    { name: 'statementBalance', definition: 'REAL' },
    { name: 'clearedBalance', definition: 'REAL' },
    { name: 'payloadJson', definition: 'TEXT' },
  ],
  recurring_bills: [
    { name: 'ownerId', definition: 'TEXT' },
    { name: 'brand', definition: 'TEXT' },
    { name: 'title', definition: 'TEXT' },
    { name: 'nextDueDate', definition: 'TEXT' },
    { name: 'payloadJson', definition: 'TEXT' },
  ],
  employees: [
    { name: 'ownerId', definition: 'TEXT' },
    { name: 'empNo', definition: 'TEXT' },
    { name: 'name', definition: 'TEXT' },
    { name: 'brand', definition: 'TEXT' },
    { name: 'payloadJson', definition: 'TEXT' },
  ],
  attendance: [
    { name: 'ownerId', definition: 'TEXT' },
    { name: 'date', definition: 'TEXT' },
    { name: 'employeeId', definition: 'TEXT' },
    { name: 'brand', definition: 'TEXT' },
    { name: 'payloadJson', definition: 'TEXT' },
  ],
  payroll_runs: [
    { name: 'ownerId', definition: 'TEXT' },
    { name: 'month', definition: 'TEXT' },
    { name: 'brand', definition: 'TEXT' },
    { name: 'payloadJson', definition: 'TEXT' },
  ],
  documents: [
    { name: 'ownerId', definition: 'TEXT' },
    { name: 'brand', definition: 'TEXT' },
    { name: 'title', definition: 'TEXT' },
    { name: 'groupName', definition: 'TEXT' },
    { name: 'fileName', definition: 'TEXT' },
    { name: 'mimeType', definition: 'TEXT' },
    { name: 'sizeBytes', definition: 'INTEGER DEFAULT 0' },
    { name: 'r2Key', definition: 'TEXT' },
    { name: 'category', definition: 'TEXT' },
    { name: 'linkedEntityType', definition: 'TEXT' },
    { name: 'linkedEntityId', definition: 'TEXT' },
    { name: 'uploadedBy', definition: 'TEXT' },
    { name: 'uploadedAt', definition: 'TEXT' },
    { name: 'payloadJson', definition: 'TEXT' },
  ],
  settings: [
    { name: 'ownerId', definition: 'TEXT' },
    { name: 'payloadJson', definition: 'TEXT' },
  ],
  audit_history: [
    { name: 'timestamp', definition: 'TEXT' },
    { name: 'action', definition: 'TEXT' },
    { name: 'brand', definition: 'TEXT' },
    { name: 'details', definition: 'TEXT' },
    { name: 'userName', definition: 'TEXT' },
  ],
};

export function buildSchemaMigrationStatements(
  existingColumnsByTable: Record<string, string[]>
): { sql: string }[] {
  const alters: { sql: string }[] = [];
  for (const [tableName, expectedCols] of Object.entries(EXPECTED_TABLE_COLUMNS)) {
    const existing = existingColumnsByTable[tableName];
    if (!existing) continue;
    const existingLower = new Set(existing.map((c) => c.trim().toLowerCase()));
    for (const col of expectedCols) {
      if (!existingLower.has(col.name.toLowerCase())) {
        alters.push({
          sql: `ALTER TABLE ${tableName} ADD COLUMN ${col.name} ${col.definition}`,
        });
      }
    }
  }
  return alters;
}

export async function ensureSchema(): Promise<void> {
  if (!isTursoConfigured()) return;
  if (!schemaReadyPromise) {
    schemaReadyPromise = (async () => {
      await tursoBatch([
        {
          sql: `CREATE TABLE IF NOT EXISTS users (
            id TEXT PRIMARY KEY,
            name TEXT,
            email TEXT,
            role TEXT DEFAULT 'staff',
            brand TEXT,
            brandAccess TEXT,
            status TEXT DEFAULT 'Active',
            password TEXT,
            passwordHash TEXT,
            permissions TEXT
          )`,
        },
        { sql: `CREATE TABLE IF NOT EXISTS brands (id TEXT PRIMARY KEY, ownerId TEXT, name TEXT, code TEXT, payloadJson TEXT)` },
        { sql: `CREATE TABLE IF NOT EXISTS clients (id TEXT PRIMARY KEY, ownerId TEXT, brand TEXT, name TEXT, payloadJson TEXT)` },
        { sql: `CREATE TABLE IF NOT EXISTS vendors (id TEXT PRIMARY KEY, ownerId TEXT, brand TEXT, name TEXT, payloadJson TEXT)` },
        { sql: `CREATE TABLE IF NOT EXISTS tasks (id TEXT PRIMARY KEY, brand TEXT, title TEXT, client TEXT, status TEXT, creatorId TEXT, creatorName TEXT, deadline TEXT, fee REAL, amountPaid REAL DEFAULT 0, payloadJson TEXT)` },
        { sql: `CREATE TABLE IF NOT EXISTS sales (id TEXT PRIMARY KEY, brand TEXT, client TEXT, amount REAL, account TEXT, taskId TEXT, ledgerCode TEXT, date TEXT, reconciled INTEGER DEFAULT 0, creatorName TEXT, method TEXT DEFAULT 'Bank Transfer', payloadJson TEXT)` },
        { sql: `CREATE TABLE IF NOT EXISTS expenses (id TEXT PRIMARY KEY, title TEXT, brand TEXT, category TEXT, amount REAL, account TEXT, ledgerCode TEXT, date TEXT, reconciled INTEGER DEFAULT 0, creatorName TEXT, method TEXT DEFAULT 'Bank Transfer', payloadJson TEXT)` },
        { sql: `CREATE TABLE IF NOT EXISTS journal_entries (id TEXT PRIMARY KEY, date TEXT, brand TEXT, description TEXT, drLedger TEXT, crLedger TEXT, amount REAL, creatorName TEXT, payloadJson TEXT)` },
        { sql: `CREATE TABLE IF NOT EXISTS ledgers (code TEXT PRIMARY KEY, name TEXT, category TEXT, brand TEXT, balance REAL DEFAULT 0, parentCode TEXT, payloadJson TEXT)` },
        { sql: `CREATE TABLE IF NOT EXISTS reconciliation_reports (id TEXT PRIMARY KEY, account TEXT, date TEXT, statementBalance REAL, clearedBalance REAL, payloadJson TEXT)` },
        { sql: `CREATE TABLE IF NOT EXISTS recurring_bills (id TEXT PRIMARY KEY, ownerId TEXT, brand TEXT, title TEXT, nextDueDate TEXT, payloadJson TEXT)` },
        { sql: `CREATE TABLE IF NOT EXISTS employees (id TEXT PRIMARY KEY, ownerId TEXT, empNo TEXT, name TEXT, brand TEXT, payloadJson TEXT)` },
        { sql: `CREATE TABLE IF NOT EXISTS attendance (id TEXT PRIMARY KEY, ownerId TEXT, date TEXT, employeeId TEXT, brand TEXT, payloadJson TEXT)` },
        { sql: `CREATE TABLE IF NOT EXISTS payroll_runs (id TEXT PRIMARY KEY, ownerId TEXT, month TEXT, brand TEXT, payloadJson TEXT)` },
        { sql: `CREATE TABLE IF NOT EXISTS documents (id TEXT PRIMARY KEY, ownerId TEXT, brand TEXT, title TEXT, groupName TEXT, fileName TEXT, mimeType TEXT, sizeBytes INTEGER DEFAULT 0, r2Key TEXT, category TEXT, linkedEntityType TEXT, linkedEntityId TEXT, uploadedBy TEXT, uploadedAt TEXT, payloadJson TEXT)` },
        { sql: `CREATE TABLE IF NOT EXISTS settings (id TEXT PRIMARY KEY, ownerId TEXT, payloadJson TEXT)` },
        { sql: `CREATE TABLE IF NOT EXISTS audit_history (id TEXT PRIMARY KEY, timestamp TEXT, action TEXT, brand TEXT, details TEXT, userName TEXT)` },
      ]);

      // Inspect every table via PRAGMA table_info and auto-add any missing columns from legacy schemas
      const tableNames = Object.keys(EXPECTED_TABLE_COLUMNS);
      const pragmaResults = await tursoBatch(
        tableNames.map((tbl) => ({ sql: `PRAGMA table_info(${tbl})` }))
      );
      const existingByTable: Record<string, string[]> = {};
      tableNames.forEach((tbl, idx) => {
        const res = pragmaResults[idx];
        existingByTable[tbl] = (res?.rows || [])
          .map((r) => String(r.name || ''))
          .filter(Boolean);
      });

      const alterStatements = buildSchemaMigrationStatements(existingByTable);
      if (alterStatements.length > 0) {
        for (let i = 0; i < alterStatements.length; i += 40) {
          await tursoBatch(alterStatements.slice(i, i + 40));
        }
      }
    })().catch((err) => {
      schemaReadyPromise = null;
      throw err;
    });
  }
  await schemaReadyPromise;
}

export interface StoredUserRow extends UserProfile {
  password?: string | null;
  passwordHash?: string | null;
}

export function mapDbUserRow(row: Record<string, unknown>): StoredUserRow {
  const rawRole = String(row.role || '').toLowerCase();
  const perms = String(row.permissions || 'dashboard,tasks');
  const inferredAdmin = perms.includes('users') || rawRole === 'admin';
  const role: UserRole =
    rawRole === 'admin' || rawRole === 'accountant' || rawRole === 'manager' || rawRole === 'staff'
      ? (rawRole as UserRole)
      : inferredAdmin
      ? 'admin'
      : 'staff';

  return {
    uid: String(row.id || ''),
    name: String(row.name || 'ERP User'),
    email: String(row.email || ''),
    role,
    brandAccess: String(row.brandAccess || row.brand || 'All Brands'),
    permissions: role === 'admin' && !row.permissions ? ALL_MODULE_IDS.join(',') : perms,
    status: row.status === 'Inactive' ? 'Inactive' : 'Active',
    password: row.password ? String(row.password) : null,
    passwordHash: row.passwordHash ? String(row.passwordHash) : null,
  };
}

function parseJsonPayload<T>(raw: unknown): Partial<T> {
  if (typeof raw !== 'string' || !raw.trim()) return {};
  try {
    return JSON.parse(raw) as Partial<T>;
  } catch {
    return {};
  }
}

export async function seedDefaultsIfEmpty(ownerId: string): Promise<void> {
  await ensureSchema();
  const [ledgerRes, brandRes, settingsRes, empRes] = await tursoBatch([
    { sql: 'SELECT code FROM ledgers LIMIT 1' },
    { sql: 'SELECT id FROM brands LIMIT 1' },
    { sql: 'SELECT id FROM settings LIMIT 1' },
    { sql: 'SELECT id FROM employees LIMIT 1' },
  ]);

  const ops: { sql: string; args: unknown[] }[] = [];

  if (ledgerRes.rows.length === 0) {
    for (const l of getDefaultChartOfAccounts(ownerId)) {
      ops.push({
        sql: `INSERT OR IGNORE INTO ledgers (code, name, category, brand, balance, parentCode, payloadJson) VALUES (?,?,?,?,?,?,?)`,
        args: [l.code, l.name, l.category, l.brand, l.openingBalance, l.parentCode || '', JSON.stringify(l)],
      });
    }
  }

  if (brandRes.rows.length === 0) {
    for (const b of getDefaultBrands(ownerId)) {
      ops.push({
        sql: `INSERT OR IGNORE INTO brands (id, ownerId, name, code, payloadJson) VALUES (?,?,?,?,?)`,
        args: [b.id, ownerId, b.name, b.code, JSON.stringify(b)],
      });
    }
  }

  if (settingsRes.rows.length === 0) {
    const defSet = getDefaultSettings(ownerId);
    ops.push({
      sql: `INSERT OR IGNORE INTO settings (id, ownerId, payloadJson) VALUES (?,?,?)`,
      args: [defSet.id, ownerId, JSON.stringify(defSet)],
    });
  }

  if (empRes.rows.length === 0) {
    for (const emp of buildManpowerAndBrandEmployees(ownerId)) {
      ops.push({
        sql: `INSERT OR IGNORE INTO employees (id, ownerId, empNo, name, brand, payloadJson) VALUES (?,?,?,?,?,?)`,
        args: [emp.id, ownerId, emp.empNo, emp.name, emp.brand, JSON.stringify(emp)],
      });
    }
  }

  // Commit in chunks to keep Turso HTTP request payloads fast and small
  for (let i = 0; i < ops.length; i += 60) {
    await tursoBatch(ops.slice(i, i + 60));
  }
}

export async function seedLocalPreviewIfEmpty(hashPasswordFn: (plain: string) => string): Promise<void> {
  if (isRealTursoConfigured() || isNetlifyRuntime()) return;
  await ensureSchema();
  const existingUsers = await tursoExecute('SELECT id FROM users LIMIT 1');
  if (existingUsers.rows.length > 0) return;

  const ownerId = 'USR-ADMIN-01';
  const seed = createSeedData(ownerId);
  const devPassword = (process.env.DEV_DEMO_PASSWORD || 'admin123').trim() || 'admin123';
  const devHash = hashPasswordFn(devPassword);

  const ops: { sql: string; args: unknown[] }[] = [];
  for (const u of seed.users) {
    ops.push({
      sql: `INSERT OR IGNORE INTO users (id, name, email, role, brand, brandAccess, status, password, passwordHash, permissions) VALUES (?,?,?,?,?,?,?,?,?,?)`,
      args: [u.uid, u.name, u.email, u.role, u.brandAccess, u.brandAccess, u.status, null, devHash, u.permissions],
    });
  }
  for (const l of seed.ledgers) {
    ops.push({
      sql: `INSERT OR IGNORE INTO ledgers (code, name, category, brand, balance, parentCode, payloadJson) VALUES (?,?,?,?,?,?,?)`,
      args: [l.code, l.name, l.category, l.brand, l.openingBalance, l.parentCode || '', JSON.stringify(l)],
    });
  }
  for (const b of seed.brands) {
    ops.push({
      sql: `INSERT OR IGNORE INTO brands (id, ownerId, name, code, payloadJson) VALUES (?,?,?,?,?)`,
      args: [b.id, ownerId, b.name, b.code, JSON.stringify(b)],
    });
  }
  for (const c of seed.clients) {
    ops.push({
      sql: `INSERT OR IGNORE INTO clients (id, ownerId, brand, name, payloadJson) VALUES (?,?,?,?,?)`,
      args: [c.id, ownerId, c.brand, c.name, JSON.stringify(c)],
    });
  }
  for (const v of seed.vendors) {
    ops.push({
      sql: `INSERT OR IGNORE INTO vendors (id, ownerId, brand, name, payloadJson) VALUES (?,?,?,?,?)`,
      args: [v.id, ownerId, v.brand, v.name, JSON.stringify(v)],
    });
  }
  for (const t of seed.tasks) {
    ops.push({
      sql: `INSERT OR IGNORE INTO tasks (id, brand, title, client, status, creatorId, creatorName, deadline, fee, amountPaid, payloadJson) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      args: [t.id, t.brand, t.title, t.client, t.status, t.creatorId, t.creatorName, t.deadline, t.fee, 0, JSON.stringify(t)],
    });
  }
  for (const s of seed.sales) {
    ops.push({
      sql: `INSERT OR IGNORE INTO sales (id, brand, client, amount, account, taskId, ledgerCode, date, reconciled, creatorName, method, payloadJson) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
      args: [s.id, s.brand, s.client, s.amount, s.account, s.taskId || '', s.ledgerCode, s.date, s.reconciled, s.creatorName, s.method, JSON.stringify(s)],
    });
  }
  for (const e of seed.expenses) {
    ops.push({
      sql: `INSERT OR IGNORE INTO expenses (id, title, brand, category, amount, account, ledgerCode, date, reconciled, creatorName, method, payloadJson) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
      args: [e.id, e.title, e.brand, e.category, e.amount, e.account, e.ledgerCode, e.date, e.reconciled, e.creatorName, e.method, JSON.stringify(e)],
    });
  }
  for (const j of seed.journals) {
    ops.push({
      sql: `INSERT OR IGNORE INTO journal_entries (id, date, brand, description, drLedger, crLedger, amount, creatorName, payloadJson) VALUES (?,?,?,?,?,?,?,?,?)`,
      args: [j.id, j.date, j.brand, j.description, j.drLedger, j.crLedger, j.amount, j.creatorName, JSON.stringify(j)],
    });
  }
  for (const r of seed.reconciliations) {
    ops.push({
      sql: `INSERT OR IGNORE INTO reconciliation_reports (id, account, date, statementBalance, clearedBalance, payloadJson) VALUES (?,?,?,?,?,?)`,
      args: [r.id, r.account, r.date, r.statementBalance, r.clearedBalance, JSON.stringify(r)],
    });
  }
  for (const rb of seed.recurringBills) {
    ops.push({
      sql: `INSERT OR IGNORE INTO recurring_bills (id, ownerId, brand, title, nextDueDate, payloadJson) VALUES (?,?,?,?,?,?)`,
      args: [rb.id, ownerId, rb.brand, rb.title, rb.nextDueDate, JSON.stringify(rb)],
    });
  }
  for (const emp of seed.employees) {
    ops.push({
      sql: `INSERT OR IGNORE INTO employees (id, ownerId, empNo, name, brand, payloadJson) VALUES (?,?,?,?,?,?)`,
      args: [emp.id, ownerId, emp.empNo, emp.name, emp.brand, JSON.stringify(emp)],
    });
  }
  for (const att of seed.attendance) {
    ops.push({
      sql: `INSERT OR IGNORE INTO attendance (id, ownerId, date, employeeId, brand, payloadJson) VALUES (?,?,?,?,?,?)`,
      args: [att.id, ownerId, att.date, att.employeeId, att.brand, JSON.stringify(att)],
    });
  }
  for (const pr of seed.payrollRuns) {
    ops.push({
      sql: `INSERT OR IGNORE INTO payroll_runs (id, ownerId, month, brand, payloadJson) VALUES (?,?,?,?,?)`,
      args: [pr.id, ownerId, pr.month, pr.brand, JSON.stringify(pr)],
    });
  }
  ops.push({
    sql: `INSERT OR IGNORE INTO settings (id, ownerId, payloadJson) VALUES (?,?,?)`,
    args: [seed.settings.id, ownerId, JSON.stringify(seed.settings)],
  });
  for (const aud of seed.auditHistory) {
    ops.push({
      sql: `INSERT OR IGNORE INTO audit_history (id, timestamp, action, brand, details, userName) VALUES (?,?,?,?,?,?)`,
      args: [aud.id, aud.timestamp, aud.action, aud.brand, aud.details, aud.userName],
    });
  }
  for (let i = 0; i < ops.length; i += 60) {
    await tursoBatch(ops.slice(i, i + 60));
  }
}

export async function loadSnapshotFromTurso(ownerId: string): Promise<ERPDataSnapshot> {
  await ensureSchema();
  const [
    usersRes,
    brandsRes,
    clientsRes,
    vendorsRes,
    tasksRes,
    salesRes,
    expensesRes,
    journalsRes,
    ledgersRes,
    reconRes,
    recBillsRes,
    empRes,
    attRes,
    payrollRes,
    docsRes,
    settingsRes,
    auditRes,
  ] = await tursoBatch([
    { sql: 'SELECT id, name, email, role, brand, brandAccess, status, permissions FROM users ORDER BY name ASC' },
    { sql: 'SELECT * FROM brands' },
    { sql: 'SELECT * FROM clients' },
    { sql: 'SELECT * FROM vendors' },
    { sql: 'SELECT * FROM tasks ORDER BY deadline ASC' },
    { sql: 'SELECT * FROM sales ORDER BY date DESC' },
    { sql: 'SELECT * FROM expenses ORDER BY date DESC' },
    { sql: 'SELECT * FROM journal_entries ORDER BY date DESC' },
    { sql: 'SELECT * FROM ledgers ORDER BY code ASC' },
    { sql: 'SELECT * FROM reconciliation_reports ORDER BY date DESC' },
    { sql: 'SELECT * FROM recurring_bills ORDER BY nextDueDate ASC' },
    { sql: 'SELECT * FROM employees ORDER BY empNo ASC' },
    { sql: 'SELECT * FROM attendance ORDER BY date DESC LIMIT 1000' },
    { sql: 'SELECT * FROM payroll_runs ORDER BY month DESC' },
    { sql: 'SELECT * FROM documents ORDER BY uploadedAt DESC LIMIT 1000' },
    { sql: 'SELECT * FROM settings LIMIT 1' },
    { sql: 'SELECT * FROM audit_history ORDER BY timestamp DESC LIMIT 500' },
  ]);

  const users: UserProfile[] = usersRes.rows.map((r) => {
    const mapped = mapDbUserRow(r);
    return {
      uid: mapped.uid,
      name: mapped.name,
      email: mapped.email,
      role: mapped.role,
      brandAccess: mapped.brandAccess,
      permissions: mapped.permissions,
      status: mapped.status,
    };
  });

  const brands: BrandDefinition[] =
    brandsRes.rows.length > 0
      ? brandsRes.rows.map((r) => {
          const p = parseJsonPayload<BrandDefinition>(r.payloadJson);
          return {
            ...p,
            id: String(r.id || p.id || ''),
            ownerId: String(r.ownerId || p.ownerId || ownerId),
            name: String(r.name || p.name || ''),
            code: String(r.code || p.code || ''),
            subtitle: p.subtitle || '',
            desc: p.desc || '',
          };
        })
      : getDefaultBrands(ownerId);

  const clients: ClientRecord[] = clientsRes.rows.map((r) => {
    const p = parseJsonPayload<ClientRecord>(r.payloadJson);
    return {
      ...p,
      id: String(r.id || p.id || ''),
      ownerId: String(r.ownerId || p.ownerId || ownerId),
      brand: String(r.brand || p.brand || brands[0]?.name || ''),
      name: String(r.name || p.name || ''),
    };
  });

  const vendors: VendorRecord[] = vendorsRes.rows.map((r) => {
    const p = parseJsonPayload<VendorRecord>(r.payloadJson);
    return {
      ...p,
      id: String(r.id || p.id || ''),
      ownerId: String(r.ownerId || p.ownerId || ownerId),
      brand: String(r.brand || p.brand || 'All Brands'),
      name: String(r.name || p.name || ''),
      vendorType: p.vendorType || 'Company',
    };
  });

  const tasks: ServiceTask[] = tasksRes.rows.map((r) => {
    const p = parseJsonPayload<ServiceTask>(r.payloadJson);
    return {
      ...p,
      id: String(r.id || p.id || ''),
      ownerId: String(p.ownerId || r.creatorId || ownerId),
      brand: String(r.brand || p.brand || ''),
      title: String(r.title || p.title || ''),
      client: String(r.client || p.client || ''),
      status: (r.status as ServiceTask['status']) || p.status || 'Pending',
      creatorId: String(r.creatorId || p.creatorId || ownerId),
      creatorName: String(r.creatorName || p.creatorName || ''),
      deadline: String(r.deadline || p.deadline || ''),
      fee: Number(r.fee ?? p.fee ?? 0) || 0,
      stages: Array.isArray(p.stages) ? p.stages : [],
      progressNotes: Array.isArray(p.progressNotes) ? p.progressNotes : [],
    };
  });

  const sales: SaleRecord[] = salesRes.rows.map((r) => {
    const p = parseJsonPayload<SaleRecord>(r.payloadJson);
    const rec = Number(r.reconciled ?? p.reconciled ?? 0);
    return {
      ...p,
      id: String(r.id || p.id || ''),
      ownerId: String(p.ownerId || ownerId),
      brand: String(r.brand || p.brand || ''),
      client: String(r.client || p.client || ''),
      amount: Number(r.amount ?? p.amount ?? 0) || 0,
      account: String(r.account || p.account || '1010'),
      ledgerCode: String(r.ledgerCode || p.ledgerCode || '4010'),
      taskId: String(r.taskId || p.taskId || ''),
      date: String(r.date || p.date || ''),
      method: (r.method as SaleRecord['method']) || p.method || 'Bank Transfer',
      reconciled: rec === 1 ? 1 : rec === 2 ? 2 : 0,
      creatorName: String(r.creatorName || p.creatorName || ''),
      entryType: p.entryType || 'direct_sale',
      splitLines: Array.isArray(p.splitLines) ? p.splitLines : undefined,
    };
  });

  const expenses: ExpenseRecord[] = expensesRes.rows.map((r) => {
    const p = parseJsonPayload<ExpenseRecord>(r.payloadJson);
    const rec = Number(r.reconciled ?? p.reconciled ?? 0);
    return {
      ...p,
      id: String(r.id || p.id || ''),
      ownerId: String(p.ownerId || ownerId),
      title: String(r.title || p.title || ''),
      brand: String(r.brand || p.brand || ''),
      category: (r.category as ExpenseRecord['category']) || p.category || 'Operational',
      amount: Number(r.amount ?? p.amount ?? 0) || 0,
      account: String(r.account || p.account || '1010'),
      ledgerCode: String(r.ledgerCode || p.ledgerCode || '6040'),
      date: String(r.date || p.date || ''),
      method: (r.method as ExpenseRecord['method']) || p.method || 'Bank Transfer',
      reconciled: rec === 1 ? 1 : rec === 2 ? 2 : 0,
      creatorName: String(r.creatorName || p.creatorName || ''),
      entryType: p.entryType || 'expense',
      splitLines: Array.isArray(p.splitLines) ? p.splitLines : undefined,
    };
  });

  const journals: JournalEntry[] = journalsRes.rows.map((r) => {
    const p = parseJsonPayload<JournalEntry>(r.payloadJson);
    return {
      ...p,
      id: String(r.id || p.id || ''),
      ownerId: String(p.ownerId || ownerId),
      date: String(r.date || p.date || ''),
      brand: String(r.brand || p.brand || ''),
      description: String(r.description || p.description || ''),
      drLedger: String(r.drLedger || p.drLedger || ''),
      crLedger: String(r.crLedger || p.crLedger || ''),
      amount: Number(r.amount ?? p.amount ?? 0) || 0,
      creatorName: String(r.creatorName || p.creatorName || ''),
      splitLines: Array.isArray(p.splitLines) ? p.splitLines : undefined,
    };
  });

  const ledgers: LedgerAccount[] =
    ledgersRes.rows.length > 0
      ? ledgersRes.rows.map((r) => {
          const p = parseJsonPayload<LedgerAccount>(r.payloadJson);
          return {
            code: String(r.code || p.code || ''),
            ownerId: String(p.ownerId || ownerId),
            name: String(r.name || p.name || ''),
            category: (r.category as LedgerAccount['category']) || p.category || 'Expense',
            brand: String(r.brand || p.brand || 'All Brands'),
            openingBalance: Number(p.openingBalance ?? r.balance ?? 0) || 0,
            parentCode: String(r.parentCode || p.parentCode || ''),
          };
        })
      : getDefaultChartOfAccounts(ownerId);

  const reconciliations: ReconciliationReport[] = reconRes.rows.map((r) => {
    const p = parseJsonPayload<ReconciliationReport>(r.payloadJson);
    return {
      id: String(r.id || p.id || ''),
      ownerId: String(p.ownerId || ownerId),
      account: String(r.account || p.account || ''),
      accountName: String(p.accountName || r.account || ''),
      date: String(r.date || p.date || ''),
      statementBalance: Number(r.statementBalance ?? p.statementBalance ?? 0) || 0,
      clearedBalance: Number(r.clearedBalance ?? p.clearedBalance ?? 0) || 0,
      clearedCount: Number(p.clearedCount ?? 0) || 0,
      creatorName: String(p.creatorName || 'ERP User'),
    };
  });

  const recurringBills: RecurringObligation[] = recBillsRes.rows.map((r) => {
    const p = parseJsonPayload<RecurringObligation>(r.payloadJson);
    return {
      ...p,
      id: String(r.id || p.id || ''),
      ownerId: String(r.ownerId || p.ownerId || ownerId),
      title: String(r.title || p.title || ''),
      brand: String(r.brand || p.brand || 'All Brands'),
      category: p.category || 'Operational',
      amount: Number(p.amount ?? 0) || 0,
      ledgerCode: p.ledgerCode || '6040',
      payAccount: p.payAccount || '1010',
      frequency: p.frequency || 'Monthly',
      dueDayOfMonth: Number(p.dueDayOfMonth ?? 25) || 25,
      notifyDaysBefore: Number(p.notifyDaysBefore ?? 7) || 7,
      nextDueDate: String(r.nextDueDate || p.nextDueDate || ''),
      isActive: p.isActive !== false,
    };
  });

  const employees: EmployeeRecord[] = empRes.rows.map((r) => {
    const p = parseJsonPayload<EmployeeRecord>(r.payloadJson);
    return {
      ...p,
      id: String(r.id || p.id || ''),
      ownerId: String(r.ownerId || p.ownerId || ownerId),
      empNo: String(r.empNo || p.empNo || ''),
      name: String(r.name || p.name || ''),
      brand: String(r.brand || p.brand || ''),
      department: p.department || 'Operations',
      designation: p.designation || 'Associate',
      employmentType: p.employmentType || 'Manpower',
      basicSalary: Number(p.basicSalary ?? 0) || 0,
      allowances: Number(p.allowances ?? 0) || 0,
      otMultiplier: Number(p.otMultiplier ?? 1.5) || 1.5,
      epfEligible: p.epfEligible !== false,
      joinDate: p.joinDate || '2025-01-01',
      status: p.status || 'Active',
    };
  });

  const attendance: AttendanceRecord[] = attRes.rows.map((r) => {
    const p = parseJsonPayload<AttendanceRecord>(r.payloadJson);
    return {
      ...p,
      id: String(r.id || p.id || ''),
      ownerId: String(r.ownerId || p.ownerId || ownerId),
      date: String(r.date || p.date || ''),
      employeeId: String(r.employeeId || p.employeeId || ''),
      employeeName: p.employeeName || '',
      brand: String(r.brand || p.brand || ''),
      status: p.status || 'Present',
      regularHours: Number(p.regularHours ?? 8) || 0,
      otHours: Number(p.otHours ?? 0) || 0,
    };
  });

  const payrollRuns: PayrollRun[] = payrollRes.rows.map((r) => {
    const p = parseJsonPayload<PayrollRun>(r.payloadJson);
    return {
      ...p,
      id: String(r.id || p.id || ''),
      ownerId: String(r.ownerId || p.ownerId || ownerId),
      month: String(r.month || p.month || ''),
      brand: String(r.brand || p.brand || ''),
      generatedDate: p.generatedDate || '',
      employeeCount: Number(p.employeeCount ?? 0) || 0,
      totalBasic: Number(p.totalBasic ?? 0) || 0,
      totalAllowances: Number(p.totalAllowances ?? 0) || 0,
      totalOtPay: Number(p.totalOtPay ?? 0) || 0,
      totalGross: Number(p.totalGross ?? 0) || 0,
      totalEpfEmployee: Number(p.totalEpfEmployee ?? 0) || 0,
      totalAdvanceDeduction: Number(p.totalAdvanceDeduction ?? 0) || 0,
      totalNetPay: Number(p.totalNetPay ?? 0) || 0,
      totalEpfEmployer: Number(p.totalEpfEmployer ?? 0) || 0,
      totalEtfEmployer: Number(p.totalEtfEmployer ?? 0) || 0,
      postedToAccounting: Boolean(p.postedToAccounting),
      creatorName: p.creatorName || 'ERP User',
      lines: Array.isArray(p.lines) ? p.lines : [],
    };
  });

  const settingsRow = settingsRes.rows[0];
  const settings: ErpSettings = settingsRow
    ? {
        ...getDefaultSettings(ownerId),
        ...parseJsonPayload<ErpSettings>(settingsRow.payloadJson),
      }
    : getDefaultSettings(ownerId);

  const auditHistory: AuditLog[] = auditRes.rows.map((r) => ({
    id: String(r.id || ''),
    ownerId,
    timestamp: String(r.timestamp || ''),
    action: String(r.action || ''),
    brand: String(r.brand || 'General'),
    details: String(r.details || ''),
    userName: String(r.userName || 'System'),
  }));

  const documents: DocumentRecord[] = docsRes.rows.map((r) => {
    const p = parseJsonPayload<DocumentRecord>(r.payloadJson);
    const fallbackGroup = String(r.groupName || p.groupName || p.category || r.category || 'General Archive');
    return {
      ...p,
      id: String(r.id || p.id || ''),
      ownerId: String(r.ownerId || p.ownerId || ownerId),
      brand: String(r.brand || p.brand || 'All Brands'),
      title: String(r.title || p.title || r.fileName || 'Document'),
      groupName: fallbackGroup,
      fileName: String(r.fileName || p.fileName || 'file'),
      mimeType: String(r.mimeType || p.mimeType || 'application/octet-stream'),
      sizeBytes: Number(r.sizeBytes ?? p.sizeBytes ?? 0) || 0,
      r2Key: String(r.r2Key || p.r2Key || ''),
      category: p.category || (r.category as DocumentRecord['category']) || 'General Document',
      linkedEntityType: (r.linkedEntityType as DocumentRecord['linkedEntityType']) || p.linkedEntityType || 'general',
      linkedEntityId: String(r.linkedEntityId || p.linkedEntityId || ''),
      notes: p.notes || '',
      uploadedBy: String(r.uploadedBy || p.uploadedBy || 'ERP User'),
      uploadedAt: String(r.uploadedAt || p.uploadedAt || ''),
    };
  });

  return {
    users,
    brands,
    clients,
    vendors,
    tasks,
    sales,
    expenses,
    journals,
    ledgers,
    reconciliations,
    recurringBills,
    employees,
    attendance,
    payrollRuns,
    documents,
    settings,
    auditHistory,
  };
}

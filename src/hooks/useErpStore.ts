import { useCallback, useEffect, useMemo, useState } from 'react';
import { createSeedData } from '../data/seedData';
import {
  ALL_MODULE_IDS,
  type AttendanceRecord,
  type BrandDefinition,
  type ClientRecord,
  type DocumentCategory,
  type DocumentRecord,
  type EmployeeRecord,
  type ERPDataSnapshot,
  type ErpSettings,
  type ExpenseRecord,
  type JournalEntry,
  type LedgerAccount,
  type PayrollRun,
  type ReconciliationReport,
  type RecurringObligation,
  type SaleRecord,
  type ServiceTask,
  type SplitAllocationLine,
  type TaskProgressNote,
  type UserProfile,
  type VendorRecord,
} from '../types/erp';
import {
  advanceDueDate,
  buildPayrollPostingLines,
  computeLedgerBalances,
  computePayrollPreview,
  computeTasksWithPayments,
  computeUpcomingReminders,
  getExpensePostingLines,
  getSalePostingLines,
  getTodayISO,
  resolveAccountingLinks,
  validateBalancedSplits,
  type PayrollSettlementMode,
} from '../utils/accounting';

import { IDLE_STORAGE_KEY } from '../utils/inactivity';

export interface ToastMessage {
  id: number;
  text: string;
  type: 'success' | 'error';
}

export interface UploadProgressInfo {
  loaded: number;
  total: number;
  percent: number;
}

export interface UploadDocumentInput {
  title: string;
  groupName?: string;
  brand: string;
  category: DocumentCategory;
  file: File;
  linkedEntityType?: 'sale' | 'expense' | 'task' | 'employee' | 'general';
  linkedEntityId?: string;
  notes?: string;
  onProgress?: (progress: UploadProgressInfo) => void;
}

function makeId(prefix: string): string {
  const rand = Math.floor(1000 + Math.random() * 9000);
  const suffix = Date.now().toString(36).slice(-4).toUpperCase();
  return `${prefix}-${rand}${suffix}`;
}

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_');
  return cleaned.slice(0, 120) || makeId('DOC');
}

async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
  };
  const res = await fetch(url, {
    credentials: 'include',
    ...options,
    headers: {
      ...headers,
      ...(options.headers as Record<string, string> | undefined),
    },
  });
  const text = await res.text();
  let parsed: Record<string, unknown> = {};
  try {
    parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    parsed = {};
  }
  if (!res.ok) {
    const msg =
      typeof parsed.error === 'string' && parsed.error
        ? parsed.error
        : `Request failed (${res.status})`;
    throw new Error(msg);
  }
  return parsed as T;
}

export function useErpStore() {
  const [authReady, setAuthReady] = useState(false);
  const [mode, setMode] = useState<'none' | 'turso'>('none');
  const [tursoConfigured, setTursoConfigured] = useState(false);
  const [r2Configured, setR2Configured] = useState(false);
  const [needsAdminSetup, setNeedsAdminSetup] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [data, setData] = useState<ERPDataSnapshot>(() => createSeedData('system-admin'));
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [syncing, setSyncing] = useState(false);

  const notify = useCallback((text: string, type: 'success' | 'error' = 'success') => {
    setToast({ id: Date.now(), text, type });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  // Boot check: restore active signed HttpOnly cloud session reliably across pages & reloads
  useEffect(() => {
    let cancelled = false;
    const boot = async () => {
      const fetchAuth = () =>
        Promise.all([
          apiFetch<{
            tursoConfigured: boolean;
            r2Configured?: boolean;
            needsAdminSetup: boolean;
          }>('/api/auth/status'),
          apiFetch<{
            mode: 'none' | 'turso';
            user: UserProfile | null;
            snapshot?: ERPDataSnapshot;
          }>('/api/auth/me'),
        ]);

      try {
        let result;
        try {
          result = await fetchAuth();
        } catch {
          // Retry once cleanly in case of transient cold-start or network hiccup on navigation/reload
          await new Promise((r) => setTimeout(r, 350));
          result = await fetchAuth();
        }
        const [statusRes, meRes] = result;
        if (cancelled) return;
        setTursoConfigured(Boolean(statusRes.tursoConfigured));
        setR2Configured(Boolean(statusRes.r2Configured));
        setNeedsAdminSetup(Boolean(statusRes.needsAdminSetup));

        if (meRes.mode === 'turso' && meRes.user && meRes.snapshot) {
          if (typeof window !== 'undefined') {
            try {
              localStorage.setItem(IDLE_STORAGE_KEY, String(Date.now()));
            } catch {
              // ignore storage errors
            }
          }
          setCurrentUser(meRes.user);
          setData({
            ...meRes.snapshot,
            documents: meRes.snapshot.documents || [],
          });
          setMode('turso');
        } else {
          setMode('none');
          setCurrentUser(null);
        }
      } catch {
        if (!cancelled) {
          setMode('none');
          setCurrentUser(null);
        }
      } finally {
        if (!cancelled) {
          setAuthReady(true);
        }
      }
    };
    void boot();
    return () => {
      cancelled = true;
    };
  }, []);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    setAuthError(null);
    setSyncing(true);
    try {
      const res = await apiFetch<{
        mode: 'turso';
        user: UserProfile;
        snapshot: ERPDataSnapshot;
      }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem(IDLE_STORAGE_KEY, String(Date.now()));
        } catch {
          // ignore
        }
      }
      setCurrentUser(res.user);
      setData({
        ...res.snapshot,
        documents: res.snapshot.documents || [],
      });
      setMode('turso');
      setNeedsAdminSetup(false);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setSyncing(false);
    }
  }, []);

  const claimAdminAccount = useCallback(
    async (name: string, email: string, password: string) => {
      setAuthError(null);
      setSyncing(true);
      try {
        const res = await apiFetch<{
          mode: 'turso';
          user: UserProfile;
          snapshot: ERPDataSnapshot;
        }>('/api/auth/setup', {
          method: 'POST',
          body: JSON.stringify({ name, email, password }),
        });
        if (typeof window !== 'undefined') {
          try {
            localStorage.setItem(IDLE_STORAGE_KEY, String(Date.now()));
          } catch {
            // ignore
          }
        }
        setCurrentUser(res.user);
        setData({
          ...res.snapshot,
          documents: res.snapshot.documents || [],
        });
        setMode('turso');
        setNeedsAdminSetup(false);
        notify('Administrator account created and workspace synchronized.');
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Failed to initialize administrator.');
      } finally {
        setSyncing(false);
      }
    },
    [notify]
  );

  const logout = useCallback(async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore network failure during logout
    }
    if (typeof window !== 'undefined') {
      try {
        localStorage.removeItem(IDLE_STORAGE_KEY);
      } catch {
        // ignore
      }
    }
    setCurrentUser(null);
    setMode('none');
  }, []);

  const refreshSnapshot = useCallback(async () => {
    if (mode !== 'turso') return;
    try {
      const res = await apiFetch<{ user: UserProfile; snapshot: ERPDataSnapshot }>('/api/bootstrap');
      setData({
        ...res.snapshot,
        documents: res.snapshot.documents || [],
      });
      setCurrentUser(res.user);
    } catch {
      // Silent background sync failure
    }
  }, [mode]);

  const ownerId = currentUser?.uid || 'system-admin';
  const actorName = currentUser?.name || 'Admin';

  const requireAuthenticated = useCallback((): boolean => {
    if (mode !== 'turso' || !currentUser) {
      notify('Please sign in with an active workspace session.', 'error');
      return false;
    }
    return true;
  }, [currentUser, mode, notify]);

  // Derived double-entry ledger balances, tasks, and reminders
  const computedLedgers = useMemo(
    () => computeLedgerBalances(data.ledgers, data.sales, data.expenses, data.journals),
    [data.ledgers, data.sales, data.expenses, data.journals]
  );

  const computedTasks = useMemo(
    () => computeTasksWithPayments(data.tasks, data.sales),
    [data.tasks, data.sales]
  );

  const upcomingReminders = useMemo(
    () =>
      computeUpcomingReminders(
        data.recurringBills,
        computedTasks,
        data.sales,
        data.expenses
      ),
    [data.recurringBills, computedTasks, data.sales, data.expenses]
  );

  // --- Brands CRUD ---
  const saveBrand = useCallback(
    async (input: Omit<BrandDefinition, 'id' | 'ownerId'> & { id?: string }) => {
      if (!requireAuthenticated()) return;
      const isEdit = Boolean(input.id);
      const id = input.id || makeId('BRD');
      const existing = data.brands.find((b) => b.id === id);
      const cleanName = input.name.trim().slice(0, 80);
      const cleanCode = input.code.trim().toUpperCase().slice(0, 16);
      if (!cleanName || !cleanCode) {
        notify('Brand name and code are required.', 'error');
        return;
      }
      const record: BrandDefinition = {
        id,
        ownerId: existing?.ownerId || ownerId,
        name: cleanName,
        code: cleanCode,
        subtitle: (input.subtitle || '').trim().slice(0, 160),
        subtitleSi: (input.subtitleSi || '').trim().slice(0, 200),
        desc: (input.desc || '').trim().slice(0, 500),
        defaultIncomeLedger: input.defaultIncomeLedger || '4010',
        defaultExpenseLedger: input.defaultExpenseLedger || '6010',
        defaultBankLedger: input.defaultBankLedger || '1010',
        defaultSalaryLedger:
          input.defaultSalaryLedger ||
          existing?.defaultSalaryLedger ||
          (cleanName === 'Hire Now Lanka' ? '5020' : '6010'),
        defaultOtLedger: input.defaultOtLedger || existing?.defaultOtLedger || '6012',
        workingDaysPerMonth: Math.min(31, Math.max(1, Number(input.workingDaysPerMonth) || 26)),
        workingHoursPerDay: Math.min(24, Math.max(1, Number(input.workingHoursPerDay) || 8)),
        otMultiplier: Math.min(5, Math.max(1, Number(input.otMultiplier) || 1.5)),
        epfEmployeePct: Math.min(50, Math.max(0, Number(input.epfEmployeePct) ?? 8)),
        epfEmployerPct: Math.min(50, Math.max(0, Number(input.epfEmployerPct) ?? 12)),
        etfEmployerPct: Math.min(50, Math.max(0, Number(input.etfEmployerPct) ?? 3)),
        invoicePrefix: (input.invoicePrefix || `${cleanCode}-INV`).slice(0, 20),
        paymentTermsDays: Math.min(365, Math.max(0, Number(input.paymentTermsDays) || 14)),
      };

      try {
        const res = await apiFetch<{ record: BrandDefinition }>('/api/brands/save', {
          method: 'POST',
          body: JSON.stringify(record),
        });
        setData((prev) => ({
          ...prev,
          brands: isEdit
            ? prev.brands.map((b) => (b.id === id ? res.record : b))
            : [...prev.brands, res.record],
        }));
        notify(isEdit ? 'Brand configuration updated.' : 'New brand added.');
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Failed to save brand.', 'error');
      }
    },
    [data.brands, notify, ownerId, requireAuthenticated]
  );

  const deleteBrand = useCallback(
    async (id: string) => {
      if (!requireAuthenticated()) return;
      if (data.brands.length <= 1) {
        notify('At least one active brand is required.', 'error');
        return;
      }
      try {
        await apiFetch('/api/brands/delete', { method: 'POST', body: JSON.stringify({ id }) });
        setData((prev) => ({ ...prev, brands: prev.brands.filter((b) => b.id !== id) }));
        notify('Brand deleted.');
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Failed to delete brand.', 'error');
      }
    },
    [data.brands.length, notify, requireAuthenticated]
  );

  // --- Clients CRUD ---
  const saveClient = useCallback(
    async (input: Omit<ClientRecord, 'id' | 'ownerId'> & { id?: string }): Promise<string | null> => {
      if (!requireAuthenticated()) return null;
      const isEdit = Boolean(input.id);
      const id = input.id || makeId('CLI');
      const existing = data.clients.find((c) => c.id === id);
      const record: ClientRecord = {
        id,
        ownerId: existing?.ownerId || ownerId,
        brand: input.brand,
        name: input.name.trim().slice(0, 140),
        contactPerson: input.contactPerson?.trim().slice(0, 120) || '',
        email: input.email?.trim().slice(0, 160) || '',
        phone: input.phone?.trim().slice(0, 40) || '',
        address: input.address?.trim().slice(0, 240) || '',
        brn: input.brn?.trim().slice(0, 60) || '',
        paymentTermsDays: Math.min(365, Math.max(0, Number(input.paymentTermsDays ?? 14))),
        notes: input.notes?.trim().slice(0, 500) || '',
      };

      try {
        const res = await apiFetch<{ id: string; record: ClientRecord }>('/api/clients/save', {
          method: 'POST',
          body: JSON.stringify(record),
        });
        setData((prev) => ({
          ...prev,
          clients: isEdit
            ? prev.clients.map((c) => (c.id === id ? res.record : c))
            : [res.record, ...prev.clients],
        }));
        notify(isEdit ? 'Client updated.' : 'Client added.');
        return res.id;
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Failed to save client.', 'error');
        return null;
      }
    },
    [data.clients, notify, ownerId, requireAuthenticated]
  );

  const deleteClient = useCallback(
    async (id: string) => {
      if (!requireAuthenticated()) return;
      try {
        await apiFetch('/api/clients/delete', { method: 'POST', body: JSON.stringify({ id }) });
        setData((prev) => ({ ...prev, clients: prev.clients.filter((c) => c.id !== id) }));
        notify('Client removed.');
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Failed to delete client.', 'error');
      }
    },
    [notify, requireAuthenticated]
  );

  // --- Vendors CRUD ---
  const saveVendor = useCallback(
    async (input: Omit<VendorRecord, 'id' | 'ownerId'> & { id?: string }) => {
      if (!requireAuthenticated()) return;
      const isEdit = Boolean(input.id);
      const id = input.id || makeId('VND');
      const existing = data.vendors.find((v) => v.id === id);
      const record: VendorRecord = {
        id,
        ownerId: existing?.ownerId || ownerId,
        brand: input.brand,
        name: input.name.trim().slice(0, 140),
        vendorType: input.vendorType || 'Company',
        contactPerson: input.contactPerson?.trim().slice(0, 120) || '',
        email: input.email?.trim().slice(0, 160) || '',
        phone: input.phone?.trim().slice(0, 40) || '',
        address: input.address?.trim().slice(0, 240) || '',
        brn: input.brn?.trim().slice(0, 60) || '',
        bankDetails: input.bankDetails?.trim().slice(0, 200) || '',
        paymentTermsDays: Math.min(365, Math.max(0, Number(input.paymentTermsDays ?? 14))),
      };

      try {
        const res = await apiFetch<{ record: VendorRecord }>('/api/vendors/save', {
          method: 'POST',
          body: JSON.stringify(record),
        });
        setData((prev) => ({
          ...prev,
          vendors: isEdit
            ? prev.vendors.map((v) => (v.id === id ? res.record : v))
            : [res.record, ...prev.vendors],
        }));
        notify(isEdit ? 'Vendor updated.' : 'Vendor added.');
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Failed to save vendor.', 'error');
      }
    },
    [data.vendors, notify, ownerId, requireAuthenticated]
  );

  const deleteVendor = useCallback(
    async (id: string) => {
      if (!requireAuthenticated()) return;
      try {
        await apiFetch('/api/vendors/delete', { method: 'POST', body: JSON.stringify({ id }) });
        setData((prev) => ({ ...prev, vendors: prev.vendors.filter((v) => v.id !== id) }));
        notify('Vendor removed.');
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Failed to delete vendor.', 'error');
      }
    },
    [notify, requireAuthenticated]
  );

  // --- Tasks CRUD ---
  const saveTask = useCallback(
    async (
      input: Omit<ServiceTask, 'id' | 'ownerId' | 'creatorId' | 'creatorName'> & { id?: string }
    ) => {
      if (!requireAuthenticated()) return;
      const isEdit = Boolean(input.id);
      const id = input.id || makeId('TSK');
      const existing = data.tasks.find((t) => t.id === id);
      const cleanStages = (input.stages || existing?.stages || []).slice(0, 25);
      const cleanNotes = (input.progressNotes || existing?.progressNotes || []).slice(0, 50);

      const cleanActionItems = (input.actionItems ?? existing?.actionItems ?? []).slice(0, 40);
      const cleanDecisionNotes = (input.decisionNotes ?? existing?.decisionNotes ?? []).slice(0, 40);

      const record: ServiceTask = {
        id,
        ownerId: existing?.ownerId || ownerId,
        brand: input.brand,
        title: input.title.trim().slice(0, 180),
        client: input.client.trim().slice(0, 140),
        status: input.status,
        priority: input.priority || existing?.priority || 'Medium',
        creatorId: existing?.creatorId || ownerId,
        creatorName: existing?.creatorName || actorName,
        startDate: input.startDate || existing?.startDate || getTodayISO(),
        deadline: input.deadline,
        fee: Math.max(0, Number(input.fee) || 0),
        notes: input.notes?.trim().slice(0, 1000) || '',
        assignee:
          input.assignee !== undefined
            ? input.assignee.trim().slice(0, 120)
            : existing?.assignee || '',
        healthOverride:
          input.healthOverride !== undefined ? input.healthOverride : existing?.healthOverride,
        nextDecision:
          input.nextDecision !== undefined
            ? input.nextDecision.trim().slice(0, 300)
            : existing?.nextDecision || '',
        estimatedHours:
          input.estimatedHours !== undefined
            ? Math.max(0, Number(input.estimatedHours) || 0)
            : existing?.estimatedHours || 0,
        loggedHours:
          input.loggedHours !== undefined
            ? Math.max(0, Number(input.loggedHours) || 0)
            : existing?.loggedHours || 0,
        stages: cleanStages,
        progressNotes: cleanNotes,
        actionItems: cleanActionItems,
        decisionNotes: cleanDecisionNotes,
      };

      try {
        const res = await apiFetch<{ record: ServiceTask }>('/api/tasks/save', {
          method: 'POST',
          body: JSON.stringify(record),
        });
        setData((prev) => ({
          ...prev,
          tasks: isEdit
            ? prev.tasks.map((t) => (t.id === id ? res.record : t))
            : [res.record, ...prev.tasks],
        }));
        notify(isEdit ? 'Service task updated.' : 'Service task created.');
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Failed to save task.', 'error');
      }
    },
    [actorName, data.tasks, notify, ownerId, requireAuthenticated]
  );

  const appendTaskProgressNote = useCallback(
    async (taskId: string, noteText: string) => {
      const target = data.tasks.find((t) => t.id === taskId);
      if (!target || !noteText.trim()) return;
      const now = new Date();
      const pad = (n: number) => String(n).padStart(2, '0');
      const timestamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(
        now.getHours()
      )}:${pad(now.getMinutes())}`;
      const newNote: TaskProgressNote = {
        id: makeId('PN'),
        timestamp,
        author: actorName,
        note: noteText.trim().slice(0, 400),
      };
      const nextNotes = [newNote, ...(target.progressNotes || [])].slice(0, 50);
      await saveTask({
        ...target,
        progressNotes: nextNotes,
      });
    },
    [actorName, data.tasks, saveTask]
  );

  const deleteTask = useCallback(
    async (id: string) => {
      if (!requireAuthenticated()) return;
      try {
        await apiFetch('/api/tasks/delete', { method: 'POST', body: JSON.stringify({ id }) });
        setData((prev) => ({ ...prev, tasks: prev.tasks.filter((t) => t.id !== id) }));
        notify('Service task deleted.');
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Failed to delete task.', 'error');
      }
    },
    [notify, requireAuthenticated]
  );

  // --- Sales, Invoices & Client Advances (with optional Multi-Account Split Lines) ---
  const saveSale = useCallback(
    async (
      input: Omit<SaleRecord, 'id' | 'ownerId' | 'reconciled' | 'creatorName'> & {
        id?: string;
        reconciled?: 0 | 1 | 2;
      }
    ) => {
      if (!requireAuthenticated()) return;
      const prefix =
        input.entryType === 'client_advance'
          ? 'ADV'
          : input.entryType === 'payment'
          ? 'PAY'
          : 'INV';
      const id = input.id || makeId(prefix);
      const existing = data.sales.find((s) => s.id === id);
      const isEdit = Boolean(existing);

      const splitLines: SplitAllocationLine[] | undefined =
        Array.isArray(input.splitLines) && input.splitLines.length > 0
          ? input.splitLines
          : undefined;
      let resolvedAmount = Number(input.amount) || 0;
      let resolvedDr = input.account;
      let resolvedCr = input.ledgerCode;

      if (splitLines) {
        const validation = validateBalancedSplits(splitLines);
        if (!validation.isBalanced) {
          notify(
            `Split entry must balance: Debits (${validation.totalDr}) != Credits (${validation.totalCr}).`,
            'error'
          );
          return;
        }
        resolvedAmount = validation.totalDr;
        const firstDr = splitLines.find((l) => l.side === 'DR');
        const firstCr = splitLines.find((l) => l.side === 'CR');
        if (firstDr) resolvedDr = firstDr.ledgerCode;
        if (firstCr) resolvedCr = firstCr.ledgerCode;
      }

      if (resolvedAmount <= 0) {
        notify('Amount must be greater than zero.', 'error');
        return;
      }

      if (!splitLines && resolvedDr === resolvedCr) {
        notify('Debit and Credit accounts cannot be identical. Please choose two distinct ledgers.', 'error');
        return;
      }

      const ledgerSet = new Set(data.ledgers.map((l) => l.code));
      if (ledgerSet.size > 0) {
        const codesToCheck = splitLines
          ? splitLines.map((l) => l.ledgerCode)
          : [resolvedDr, resolvedCr];
        const missingCode = codesToCheck.find((code) => !ledgerSet.has(code));
        if (missingCode) {
          notify(`Ledger account "${missingCode}" does not exist in Chart of Accounts.`, 'error');
          return;
        }
      }

      const record: SaleRecord = {
        id,
        ownerId: existing?.ownerId || ownerId,
        brand: input.brand,
        client: input.client.trim().slice(0, 140),
        description: input.description?.trim().slice(0, 240) || '',
        entryType: input.entryType || existing?.entryType || 'direct_sale',
        amount: resolvedAmount,
        account: resolvedDr,
        ledgerCode: resolvedCr,
        method: input.method,
        taskId: input.taskId || '',
        invoiceRef: input.invoiceRef?.trim().slice(0, 64) || '',
        date: input.date,
        dueDate: input.dueDate || '',
        reconciled: existing?.reconciled ?? input.reconciled ?? 0,
        creatorName: existing?.creatorName || actorName,
        splitLines,
      };

      try {
        const res = await apiFetch<{ record: SaleRecord }>('/api/sales/save', {
          method: 'POST',
          body: JSON.stringify(record),
        });
        setData((prev) => ({
          ...prev,
          sales: prev.sales.some((s) => s.id === res.record.id)
            ? prev.sales.map((s) => (s.id === res.record.id ? res.record : s))
            : [res.record, ...prev.sales],
        }));
        notify(isEdit ? 'Entry updated in ledgers.' : 'Transaction posted to ledgers.');
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Failed to save transaction.', 'error');
      }
    },
    [actorName, data.ledgers, data.sales, notify, ownerId, requireAuthenticated]
  );

  const deleteSale = useCallback(
    async (id: string) => {
      if (!requireAuthenticated()) return;
      try {
        await apiFetch('/api/sales/delete', { method: 'POST', body: JSON.stringify({ id }) });
        setData((prev) => ({ ...prev, sales: prev.sales.filter((s) => s.id !== id) }));
        notify('Transaction reversed and removed.');
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Failed to delete sale.', 'error');
      }
    },
    [notify, requireAuthenticated]
  );

  // --- Expenses, Vendor Bills & Outward Advances ---
  const saveExpense = useCallback(
    async (
      input: Omit<ExpenseRecord, 'id' | 'ownerId' | 'reconciled' | 'creatorName'> & {
        id?: string;
        reconciled?: 0 | 1 | 2;
      }
    ) => {
      if (!requireAuthenticated()) return;
      const prefix =
        input.entryType === 'bill'
          ? 'BILL'
          : input.entryType === 'vendor_advance'
          ? 'VADV'
          : input.entryType === 'staff_advance'
          ? 'SADV'
          : 'EXP';
      const id = input.id || makeId(prefix);
      const existing = data.expenses.find((e) => e.id === id);
      const isEdit = Boolean(existing);

      const splitLines: SplitAllocationLine[] | undefined =
        Array.isArray(input.splitLines) && input.splitLines.length > 0
          ? input.splitLines
          : undefined;
      let resolvedAmount = Number(input.amount) || 0;
      let resolvedDr = input.ledgerCode;
      let resolvedCr = input.account;

      if (splitLines) {
        const validation = validateBalancedSplits(splitLines);
        if (!validation.isBalanced) {
          notify(
            `Split entry must balance: Debits (${validation.totalDr}) != Credits (${validation.totalCr}).`,
            'error'
          );
          return;
        }
        resolvedAmount = validation.totalDr;
        const firstDr = splitLines.find((l) => l.side === 'DR');
        const firstCr = splitLines.find((l) => l.side === 'CR');
        if (firstDr) resolvedDr = firstDr.ledgerCode;
        if (firstCr) resolvedCr = firstCr.ledgerCode;
      }

      if (resolvedAmount <= 0) {
        notify('Amount must be greater than zero.', 'error');
        return;
      }

      if (!splitLines && resolvedDr === resolvedCr) {
        notify('Debit and Credit accounts cannot be identical. Please choose two distinct ledgers.', 'error');
        return;
      }

      const ledgerSet = new Set(data.ledgers.map((l) => l.code));
      if (ledgerSet.size > 0) {
        const codesToCheck = splitLines
          ? splitLines.map((l) => l.ledgerCode)
          : [resolvedDr, resolvedCr];
        const missingCode = codesToCheck.find((code) => !ledgerSet.has(code));
        if (missingCode) {
          notify(`Ledger account "${missingCode}" does not exist in Chart of Accounts.`, 'error');
          return;
        }
      }

      const record: ExpenseRecord = {
        id,
        ownerId: existing?.ownerId || ownerId,
        title: input.title.trim().slice(0, 180),
        vendor: input.vendor?.trim().slice(0, 140) || '',
        brand: input.brand,
        category: input.category,
        entryType: input.entryType || existing?.entryType || 'expense',
        amount: resolvedAmount,
        account: resolvedCr,
        ledgerCode: resolvedDr,
        method: input.method,
        billRef: input.billRef?.trim().slice(0, 64) || '',
        date: input.date,
        dueDate: input.dueDate || '',
        reconciled: existing?.reconciled ?? input.reconciled ?? 0,
        creatorName: existing?.creatorName || actorName,
        splitLines,
      };

      try {
        const res = await apiFetch<{ record: ExpenseRecord }>('/api/expenses/save', {
          method: 'POST',
          body: JSON.stringify(record),
        });
        setData((prev) => ({
          ...prev,
          expenses: prev.expenses.some((e) => e.id === res.record.id)
            ? prev.expenses.map((e) => (e.id === res.record.id ? res.record : e))
            : [res.record, ...prev.expenses],
        }));
        notify(isEdit ? 'Expense updated in ledgers.' : 'Entry posted to ledgers.');
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Failed to save expense.', 'error');
      }
    },
    [actorName, data.expenses, data.ledgers, notify, ownerId, requireAuthenticated]
  );

  const deleteExpense = useCallback(
    async (id: string) => {
      if (!requireAuthenticated()) return;
      try {
        await apiFetch('/api/expenses/delete', { method: 'POST', body: JSON.stringify({ id }) });
        setData((prev) => ({ ...prev, expenses: prev.expenses.filter((e) => e.id !== id) }));
        notify('Expense reversed and removed.');
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Failed to delete expense.', 'error');
      }
    },
    [notify, requireAuthenticated]
  );

  // --- Recurring Fixed Obligations ---
  const saveRecurringBill = useCallback(
    async (input: Omit<RecurringObligation, 'id' | 'ownerId'> & { id?: string }) => {
      if (!requireAuthenticated()) return;
      const isEdit = Boolean(input.id);
      const id = input.id || makeId('REC');
      const existing = data.recurringBills.find((b) => b.id === id);
      const record: RecurringObligation = {
        id,
        ownerId: existing?.ownerId || ownerId,
        title: input.title.trim().slice(0, 180),
        vendor: input.vendor?.trim().slice(0, 140) || '',
        brand: input.brand,
        category: input.category,
        amount: Math.max(0.01, Number(input.amount) || 0),
        ledgerCode: input.ledgerCode,
        payAccount: input.payAccount,
        frequency: input.frequency,
        dueDayOfMonth: Math.min(31, Math.max(1, Number(input.dueDayOfMonth) || 1)),
        notifyDaysBefore: Math.min(90, Math.max(0, Number(input.notifyDaysBefore) || 5)),
        nextDueDate: input.nextDueDate,
        lastPaidDate: input.lastPaidDate || existing?.lastPaidDate || '',
        isActive: input.isActive,
        notes: input.notes?.trim().slice(0, 300) || '',
      };

      try {
        const res = await apiFetch<{ record: RecurringObligation }>('/api/recurring-bills/save', {
          method: 'POST',
          body: JSON.stringify(record),
        });
        setData((prev) => ({
          ...prev,
          recurringBills: isEdit
            ? prev.recurringBills.map((b) => (b.id === id ? res.record : b))
            : [res.record, ...prev.recurringBills],
        }));
        notify(isEdit ? 'Fixed payment schedule updated.' : 'Recurring payment obligation added.');
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Failed to save fixed payment.', 'error');
      }
    },
    [data.recurringBills, notify, ownerId, requireAuthenticated]
  );

  const deleteRecurringBill = useCallback(
    async (id: string) => {
      if (!requireAuthenticated()) return;
      try {
        await apiFetch('/api/recurring-bills/delete', {
          method: 'POST',
          body: JSON.stringify({ id }),
        });
        setData((prev) => ({
          ...prev,
          recurringBills: prev.recurringBills.filter((b) => b.id !== id),
        }));
        notify('Recurring obligation removed.');
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Failed to remove schedule.', 'error');
      }
    },
    [notify, requireAuthenticated]
  );

  const payRecurringBill = useCallback(
    async (bill: RecurringObligation) => {
      const today = getTodayISO();
      await saveExpense({
        title: `${bill.title} (${today.slice(0, 7)})`,
        vendor: bill.vendor || '',
        brand: bill.brand,
        category: bill.category,
        entryType: 'expense',
        amount: bill.amount,
        account: bill.payAccount,
        ledgerCode: bill.ledgerCode,
        method: 'Bank Transfer',
        billRef: bill.id,
        date: today,
      });
      const nextDueDate = advanceDueDate(bill.nextDueDate, bill.frequency, bill.dueDayOfMonth);
      await saveRecurringBill({
        ...bill,
        lastPaidDate: today,
        nextDueDate,
      });
    },
    [saveExpense, saveRecurringBill]
  );

  // --- General Journals ---
  const saveJournal = useCallback(
    async (input: Omit<JournalEntry, 'id' | 'ownerId' | 'creatorName'> & { id?: string }) => {
      if (!requireAuthenticated()) return;
      const splitLines: SplitAllocationLine[] | undefined =
        Array.isArray(input.splitLines) && input.splitLines.length > 0
          ? input.splitLines
          : undefined;
      let resolvedAmount = Number(input.amount) || 0;
      let drLedger = input.drLedger;
      let crLedger = input.crLedger;

      if (splitLines) {
        const validation = validateBalancedSplits(splitLines);
        if (!validation.isBalanced) {
          notify(
            `Journal debits (${validation.totalDr}) must equal credits (${validation.totalCr}).`,
            'error'
          );
          return;
        }
        resolvedAmount = validation.totalDr;
        const firstDr = splitLines.find((l) => l.side === 'DR');
        const firstCr = splitLines.find((l) => l.side === 'CR');
        if (firstDr) drLedger = firstDr.ledgerCode;
        if (firstCr) crLedger = firstCr.ledgerCode;
      } else {
        if (drLedger === crLedger) {
          notify('Debit and Credit ledgers cannot be the same.', 'error');
          return;
        }
        if (resolvedAmount <= 0) {
          notify('Journal amount must be greater than zero.', 'error');
          return;
        }
      }

      const id = input.id || makeId('JRN');
      const existing = data.journals.find((j) => j.id === id);
      const isEdit = Boolean(existing);
      const record: JournalEntry = {
        id,
        ownerId: existing?.ownerId || ownerId,
        date: input.date,
        brand: input.brand,
        description: input.description.trim().slice(0, 240),
        drLedger,
        crLedger,
        amount: resolvedAmount,
        creatorName: existing?.creatorName || actorName,
        splitLines,
      };

      try {
        const res = await apiFetch<{ record: JournalEntry }>('/api/journals/save', {
          method: 'POST',
          body: JSON.stringify(record),
        });
        setData((prev) => ({
          ...prev,
          journals: prev.journals.some((j) => j.id === res.record.id)
            ? prev.journals.map((j) => (j.id === res.record.id ? res.record : j))
            : [res.record, ...prev.journals],
        }));
        notify(isEdit ? 'Journal entry updated.' : 'Journal entry posted.');
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Failed to post journal.', 'error');
      }
    },
    [actorName, data.journals, notify, ownerId, requireAuthenticated]
  );

  const deleteJournal = useCallback(
    async (id: string) => {
      if (!requireAuthenticated()) return;
      try {
        await apiFetch('/api/journals/delete', { method: 'POST', body: JSON.stringify({ id }) });
        setData((prev) => ({ ...prev, journals: prev.journals.filter((j) => j.id !== id) }));
        notify('Journal entry deleted.');
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Failed to delete journal.', 'error');
      }
    },
    [notify, requireAuthenticated]
  );

  // --- Chart of Accounts ---
  const saveLedger = useCallback(
    async (input: Omit<LedgerAccount, 'ownerId'> & { originalCode?: string }) => {
      if (!requireAuthenticated()) return;
      const code = input.code.trim().replace(/[^a-zA-Z0-9_-]/g, '');
      if (!code) {
        notify('Ledger code must contain letters or numbers.', 'error');
        return;
      }
      const isEdit = Boolean(input.originalCode);
      const existing = data.ledgers.find((l) => l.code === (input.originalCode || code));
      if (!isEdit && existing) {
        notify(`Ledger code ${code} already exists.`, 'error');
        return;
      }

      const record: LedgerAccount = {
        code: isEdit && input.originalCode ? input.originalCode : code,
        ownerId: existing?.ownerId || ownerId,
        name: input.name.trim().slice(0, 120),
        category: input.category,
        brand: input.brand,
        openingBalance: Number(input.openingBalance) || 0,
        parentCode: input.parentCode || '',
      };

      try {
        const res = await apiFetch<{ record: LedgerAccount }>('/api/ledgers/save', {
          method: 'POST',
          body: JSON.stringify({ ...record, originalCode: input.originalCode }),
        });
        setData((prev) => ({
          ...prev,
          ledgers: isEdit
            ? prev.ledgers.map((l) => (l.code === res.record.code ? res.record : l))
            : [...prev.ledgers, res.record],
        }));
        notify(isEdit ? 'Ledger account updated.' : 'Ledger account added.');
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Failed to save ledger.', 'error');
      }
    },
    [data.ledgers, notify, ownerId, requireAuthenticated]
  );

  const deleteLedger = useCallback(
    async (code: string) => {
      if (!requireAuthenticated()) return;
      const inUse =
        data.sales.some(
          (s) =>
            s.account === code ||
            s.ledgerCode === code ||
            s.splitLines?.some((l) => l.ledgerCode === code)
        ) ||
        data.expenses.some(
          (e) =>
            e.account === code ||
            e.ledgerCode === code ||
            e.splitLines?.some((l) => l.ledgerCode === code)
        ) ||
        data.journals.some(
          (j) =>
            j.drLedger === code ||
            j.crLedger === code ||
            j.splitLines?.some((l) => l.ledgerCode === code)
        );
      if (inUse) {
        notify('Cannot delete ledger with posted transactions.', 'error');
        return;
      }
      try {
        await apiFetch('/api/ledgers/delete', { method: 'POST', body: JSON.stringify({ code }) });
        setData((prev) => ({ ...prev, ledgers: prev.ledgers.filter((l) => l.code !== code) }));
        notify('Ledger account deleted.');
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Failed to delete ledger.', 'error');
      }
    },
    [data.expenses, data.journals, data.sales, notify, requireAuthenticated]
  );

  // --- Bank Reconciliation ---
  const toggleReconcileItem = useCallback(
    async (type: 'sales' | 'expenses', id: string, checked: boolean) => {
      if (!requireAuthenticated()) return;
      const nextStatus: 0 | 1 = checked ? 1 : 0;
      const rollbackStatus: 0 | 1 = checked ? 0 : 1;
      setData((prev) => ({
        ...prev,
        [type]: prev[type].map((item) =>
          item.id === id ? { ...item, reconciled: nextStatus } : item
        ),
      }));
      try {
        await apiFetch('/api/reconcile/toggle', {
          method: 'POST',
          body: JSON.stringify({ type, id, reconciled: nextStatus }),
        });
      } catch (err) {
        setData((prev) => ({
          ...prev,
          [type]: prev[type].map((item) =>
            item.id === id ? { ...item, reconciled: rollbackStatus } : item
          ),
        }));
        notify(err instanceof Error ? err.message : 'Failed to update reconciliation tick.', 'error');
      }
    },
    [notify, requireAuthenticated]
  );

  const finishReconciliation = useCallback(
    async (
      accountCode: string,
      accountName: string,
      statementBalance: number,
      clearedBalance: number
    ) => {
      if (!requireAuthenticated()) return;
      if (Math.abs(statementBalance - clearedBalance) >= 0.01) {
        notify('Variance must be Rs. 0.00 to finish reconciliation.', 'error');
        return;
      }
      const tickedSales = data.sales.filter(
        (s) =>
          s.reconciled === 1 &&
          getSalePostingLines(s).some((ln) => ln.ledgerCode === accountCode)
      );
      const tickedExpenses = data.expenses.filter(
        (e) =>
          e.reconciled === 1 &&
          getExpensePostingLines(e).some((ln) => ln.ledgerCode === accountCode)
      );
      const clearedCount = tickedSales.length + tickedExpenses.length;
      if (clearedCount === 0) {
        notify('Tick at least one transaction to reconcile.', 'error');
        return;
      }

      const saleIds = tickedSales.map((s) => s.id);
      const expenseIds = tickedExpenses.map((e) => e.id);
      const saleIdSet = new Set(saleIds);
      const expenseIdSet = new Set(expenseIds);

      const report: ReconciliationReport = {
        id: makeId('REC'),
        ownerId,
        account: accountCode,
        accountName,
        date: getTodayISO(),
        statementBalance,
        clearedBalance,
        clearedCount,
        creatorName: actorName,
      };

      try {
        const res = await apiFetch<{ report: ReconciliationReport }>('/api/reconcile/finish', {
          method: 'POST',
          body: JSON.stringify({
            report,
            saleIds,
            expenseIds,
          }),
        });
        report.id = res.report.id;
        setData((prev) => ({
          ...prev,
          sales: prev.sales.map((s) => (saleIdSet.has(s.id) ? { ...s, reconciled: 2 } : s)),
          expenses: prev.expenses.map((e) =>
            expenseIdSet.has(e.id) ? { ...e, reconciled: 2 } : e
          ),
          reconciliations: [report, ...prev.reconciliations],
        }));
        notify('Bank statement reconciliation completed.');
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Failed to finalize reconciliation.', 'error');
      }
    },
    [actorName, data.expenses, data.sales, notify, ownerId, requireAuthenticated]
  );

  // --- Employees & 100+ Manpower Workforce ---
  const saveEmployee = useCallback(
    async (input: Omit<EmployeeRecord, 'id' | 'ownerId'> & { id?: string }) => {
      if (!requireAuthenticated()) return;
      const isEdit = Boolean(input.id);
      const id = input.id || makeId('EMP');
      const existing = data.employees.find((e) => e.id === id);
      const record: EmployeeRecord = {
        id,
        ownerId: existing?.ownerId || ownerId,
        empNo: input.empNo.trim().slice(0, 32),
        name: input.name.trim().slice(0, 140),
        nic: input.nic?.trim().slice(0, 30) || '',
        brand: input.brand,
        department: input.department.trim().slice(0, 80) || 'Operations',
        designation: input.designation.trim().slice(0, 100) || 'Associate',
        employmentType: input.employmentType || 'Manpower',
        basicSalary: Math.max(0, Number(input.basicSalary) || 0),
        allowances: Math.max(0, Number(input.allowances) || 0),
        otMultiplier: Math.min(5, Math.max(1, Number(input.otMultiplier) || 1.5)),
        epfEligible: Boolean(input.epfEligible),
        bankName: input.bankName?.trim().slice(0, 80) || '',
        bankAccount: input.bankAccount?.trim().slice(0, 60) || '',
        phone: input.phone?.trim().slice(0, 40) || '',
        joinDate: input.joinDate || getTodayISO(),
        status: input.status || 'Active',
      };

      try {
        const res = await apiFetch<{ record: EmployeeRecord }>('/api/employees/save', {
          method: 'POST',
          body: JSON.stringify(record),
        });
        setData((prev) => ({
          ...prev,
          employees: isEdit
            ? prev.employees.map((e) => (e.id === id ? res.record : e))
            : [...prev.employees, res.record],
        }));
        notify(isEdit ? 'Employee profile updated.' : 'Employee added to payroll roster.');
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Failed to save employee.', 'error');
      }
    },
    [data.employees, notify, ownerId, requireAuthenticated]
  );

  const deleteEmployee = useCallback(
    async (id: string) => {
      if (!requireAuthenticated()) return;
      try {
        await apiFetch('/api/employees/delete', { method: 'POST', body: JSON.stringify({ id }) });
        setData((prev) => ({ ...prev, employees: prev.employees.filter((e) => e.id !== id) }));
        notify('Employee removed.');
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Failed to remove employee.', 'error');
      }
    },
    [notify, requireAuthenticated]
  );

  const seedManpowerRoster = useCallback(async () => {
    if (!requireAuthenticated()) return;
    setSyncing(true);
    try {
      const res = await apiFetch<{ insertedCount: number; records: EmployeeRecord[] }>(
        '/api/employees/seed-manpower',
        { method: 'POST' }
      );
      if (res.insertedCount === 0) {
        notify('100+ employee roster is already loaded.');
      } else {
        setData((prev) => ({ ...prev, employees: [...prev.employees, ...res.records] }));
        notify(`Imported ${res.insertedCount} employees into workforce roster.`);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to import roster.', 'error');
    } finally {
      setSyncing(false);
    }
  }, [notify, requireAuthenticated]);

  // --- Attendance ---
  const saveAttendance = useCallback(
    async (input: Omit<AttendanceRecord, 'id' | 'ownerId'> & { id?: string }) => {
      if (!requireAuthenticated()) return;
      const id = sanitizeId(input.id || `ATT-${input.date}-${input.employeeId}`);
      const existing = data.attendance.find((a) => a.id === id);
      const record: AttendanceRecord = {
        id,
        ownerId: existing?.ownerId || ownerId,
        date: input.date,
        employeeId: input.employeeId,
        employeeName: input.employeeName.slice(0, 140),
        brand: input.brand,
        status: input.status,
        checkIn: input.checkIn || '08:00',
        checkOut: input.checkOut || '17:00',
        regularHours: Math.min(24, Math.max(0, Number(input.regularHours) || 0)),
        otHours: Math.min(24, Math.max(0, Number(input.otHours) || 0)),
        notes: input.notes?.slice(0, 240) || '',
      };

      try {
        await apiFetch('/api/attendance/save', { method: 'POST', body: JSON.stringify(record) });
        setData((prev) => {
          const exists = prev.attendance.some((a) => a.id === id);
          return {
            ...prev,
            attendance: exists
              ? prev.attendance.map((a) => (a.id === id ? record : a))
              : [record, ...prev.attendance],
          };
        });
        notify(`Attendance saved for ${record.employeeName}.`);
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Failed to save attendance.', 'error');
      }
    },
    [data.attendance, notify, ownerId, requireAuthenticated]
  );

  const bulkMarkAttendance = useCallback(
    async (
      date: string,
      employees: EmployeeRecord[],
      status: AttendanceRecord['status'],
      regularHours: number,
      otHours: number
    ) => {
      if (!requireAuthenticated()) return;
      if (employees.length === 0) return;
      const records: AttendanceRecord[] = employees.map((emp) => ({
        id: sanitizeId(`ATT-${date}-${emp.id}`),
        ownerId,
        date,
        employeeId: emp.id,
        employeeName: emp.name.slice(0, 140),
        brand: emp.brand,
        status,
        checkIn: status === 'Absent' || status === 'Leave' ? '' : '08:00',
        checkOut: status === 'Absent' || status === 'Leave' ? '' : otHours > 0 ? '18:30' : '17:00',
        regularHours,
        otHours,
        notes: '',
      }));

      setSyncing(true);
      try {
        await apiFetch('/api/attendance/bulk', {
          method: 'POST',
          body: JSON.stringify({ records }),
        });
        const byId = new Map(records.map((r) => [r.id, r]));
        setData((prev) => {
          const retained = prev.attendance.filter((a) => !byId.has(a.id));
          return { ...prev, attendance: [...records, ...retained] };
        });
        notify(`Marked ${records.length} employees as ${status} for ${date}.`);
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Bulk attendance update failed.', 'error');
      } finally {
        setSyncing(false);
      }
    },
    [notify, ownerId, requireAuthenticated]
  );

  // --- Payroll & EPF/ETF ---
  const generatePayrollRun = useCallback(
    async (month: string, brand: string) => {
      if (!requireAuthenticated()) return;
      const brandDef = data.brands.find((b) => b.name === brand);
      const preview = computePayrollPreview(
        data.employees,
        data.attendance,
        month,
        brand,
        brandDef,
        data.settings,
        data.expenses
      );
      if (preview.lines.length === 0) {
        notify('No active employees found for this brand.', 'error');
        return;
      }

      const codeSlug = sanitizeId(brandDef?.code || brand.slice(0, 6).toUpperCase());
      const id = sanitizeId(`PR-${month}-${codeSlug}`);
      const existing = data.payrollRuns.find((p) => p.id === id);

      const run: PayrollRun = {
        id,
        ownerId: existing?.ownerId || ownerId,
        month,
        brand,
        generatedDate: getTodayISO(),
        employeeCount: preview.lines.length,
        totalBasic: preview.totalBasic,
        totalAllowances: preview.totalAllowances,
        totalOtPay: preview.totalOtPay,
        totalGross: preview.totalGross,
        totalEpfEmployee: preview.totalEpfEmployee,
        totalAdvanceDeduction: preview.totalAdvanceDeduction,
        totalNetPay: preview.totalNetPay,
        totalEpfEmployer: preview.totalEpfEmployer,
        totalEtfEmployer: preview.totalEtfEmployer,
        postedToAccounting: existing?.postedToAccounting || false,
        journalRef: existing?.journalRef || '',
        expenseRef: existing?.expenseRef || '',
        creatorName: actorName,
        lines: preview.lines.slice(0, 500),
      };

      try {
        await apiFetch('/api/payroll/save', { method: 'POST', body: JSON.stringify(run) });
        setData((prev) => ({
          ...prev,
          payrollRuns: existing
            ? prev.payrollRuns.map((p) => (p.id === id ? run : p))
            : [run, ...prev.payrollRuns],
        }));
        notify(`Payroll generated for ${brand} (${run.employeeCount} employees).`);
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Failed to save payroll run.', 'error');
      }
    },
    [
      actorName,
      data.attendance,
      data.brands,
      data.employees,
      data.expenses,
      data.payrollRuns,
      data.settings,
      notify,
      ownerId,
      requireAuthenticated,
    ]
  );

  const postPayrollToAccounting = useCallback(
    async (
      run: PayrollRun,
      payAccountCode?: string,
      mode: PayrollSettlementMode = 'direct_bank'
    ) => {
      if (!requireAuthenticated()) return;
      if (run.postedToAccounting) {
        notify('This payroll run is already posted to accounting ledgers.', 'error');
        return;
      }
      const today = getTodayISO();
      const brandDef = data.brands.find((b) => b.name === run.brand);
      const plan = buildPayrollPostingLines(run, {
        mode,
        bankAccountCode: payAccountCode,
        brandDef,
        settings: data.settings,
        ledgers: data.ledgers,
      });

      if (plan.splitLines.length === 0 || plan.totalDebit <= 0) {
        notify('Payroll run has no non-zero amounts to post.', 'error');
        return;
      }

      const check = validateBalancedSplits(plan.splitLines);
      if (!check.isBalanced) {
        notify(
          `Payroll split posting is unbalanced (DR ${check.totalDr} vs CR ${check.totalCr}).`,
          'error'
        );
        return;
      }

      let refId = '';
      let expRef = '';
      let jrnRef = '';

      if (mode === 'direct_bank') {
        expRef = makeId('PAYEXP');
        refId = expRef;
        await saveExpense({
          id: expRef,
          title: `${run.brand} Payroll, OT & EPF/ETF (${run.month})`,
          vendor: `${run.brand} Workforce (${run.employeeCount} staff)`,
          brand: run.brand,
          category: 'Payroll',
          entryType: 'expense',
          amount: plan.totalDebit,
          account: plan.netSettlementCode,
          ledgerCode: plan.salaryExpenseCode,
          method: 'Bank Transfer',
          billRef: run.id,
          date: today,
          splitLines: plan.splitLines,
        });
      } else {
        jrnRef = makeId('PAYJRN');
        refId = jrnRef;
        await saveJournal({
          id: jrnRef,
          date: today,
          brand: run.brand,
          description: `${run.brand} Payroll, OT & Statutory Accrual (${run.month} · ${run.id})`,
          drLedger: plan.salaryExpenseCode,
          crLedger: plan.netSettlementCode,
          amount: plan.totalDebit,
          splitLines: plan.splitLines,
        });
      }

      const updatedRun: PayrollRun = {
        ...run,
        postedToAccounting: true,
        expenseRef: expRef || undefined,
        journalRef: jrnRef || refId,
      };
      try {
        await apiFetch('/api/payroll/save', { method: 'POST', body: JSON.stringify(updatedRun) });
      } catch {
        // Expense/journal already persisted
      }
      setData((prev) => ({
        ...prev,
        payrollRuns: prev.payrollRuns.map((p) => (p.id === run.id ? updatedRun : p)),
      }));
      notify(
        mode === 'accrued_payable'
          ? `Payroll accrued to ${plan.netSettlementCode}, EPF (${plan.epfPayableCode}), and ETF (${plan.etfPayableCode}).`
          : `Payroll, OT (${plan.otExpenseCode}), EPF & ETF posted to Chart of Accounts.`
      );
    },
    [
      data.brands,
      data.ledgers,
      data.settings,
      notify,
      requireAuthenticated,
      saveExpense,
      saveJournal,
    ]
  );

  const settlePayrollLiability = useCallback(
    async (params: {
      kind: 'salaries' | 'epf' | 'etf';
      amount: number;
      payAccountCode: string;
      brand: string;
      month?: string;
    }) => {
      if (!requireAuthenticated()) return;
      const amt = Number(params.amount) || 0;
      if (amt <= 0) {
        notify('Settlement amount must be greater than zero.', 'error');
        return;
      }
      const links = resolveAccountingLinks(data.settings, data.ledgers);
      const debitLedger =
        params.kind === 'epf'
          ? links.epfPayableCode
          : params.kind === 'etf'
          ? links.etfPayableCode
          : links.salariesPayableCode;
      const titlePrefix =
        params.kind === 'epf'
          ? 'EPF Statutory Remittance (20%)'
          : params.kind === 'etf'
          ? 'ETF Statutory Remittance (3%)'
          : 'Net Salaries Payable Settlement';
      const today = getTodayISO();
      await saveExpense({
        title: `${titlePrefix}${params.month ? ` (${params.month})` : ''}`,
        vendor:
          params.kind === 'salaries' ? `${params.brand} Staff` : 'EPF / ETF Statutory Authority',
        brand: params.brand || 'All Brands',
        category: params.kind === 'salaries' ? 'Payroll' : 'Tax & Statutory',
        entryType: 'bill_payment',
        amount: amt,
        account: params.payAccountCode || links.defaultBankCode,
        ledgerCode: debitLedger,
        method: 'Bank Transfer',
        billRef: `${params.kind.toUpperCase()}-${params.month || today.slice(0, 7)}`,
        date: today,
      });
    },
    [data.ledgers, data.settings, notify, requireAuthenticated, saveExpense]
  );

  const deletePayrollRun = useCallback(
    async (id: string) => {
      if (!requireAuthenticated()) return;
      try {
        await apiFetch('/api/payroll/delete', { method: 'POST', body: JSON.stringify({ id }) });
        setData((prev) => ({ ...prev, payrollRuns: prev.payrollRuns.filter((p) => p.id !== id) }));
        notify('Payroll run deleted.');
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Failed to delete payroll run.', 'error');
      }
    },
    [notify, requireAuthenticated]
  );

  // --- Document Vault (Unrestricted File Size via Presigned Direct R2 / Streaming Upload) ---
  const uploadDocument = useCallback(
    async (input: UploadDocumentInput): Promise<DocumentRecord | null> => {
      if (!requireAuthenticated()) return null;
      setSyncing(true);
      try {
        const presign = await apiFetch<{
          ok: boolean;
          strategy: 'r2_presigned' | 'local_stream';
          uploadUrl: string;
          uploadToken: string;
          contentType: string;
        }>('/api/documents/presign', {
          method: 'POST',
          body: JSON.stringify({
            title: input.title,
            groupName: input.groupName,
            brand: input.brand,
            category: input.category,
            fileName: input.file.name,
            mimeType: input.file.type || 'application/octet-stream',
            sizeBytes: input.file.size,
            linkedEntityType: input.linkedEntityType,
            linkedEntityId: input.linkedEntityId,
            notes: input.notes,
          }),
        });

        const uploadBinaryWithProgress = () =>
          new Promise<{ status: number; responseText: string }>((resolve, reject) => {
            const xhr = new XMLHttpRequest();
            xhr.open('PUT', presign.uploadUrl, true);
            if (presign.strategy === 'local_stream') {
              xhr.withCredentials = true;
              xhr.setRequestHeader('X-Requested-With', 'XMLHttpRequest');
            }
            if (presign.contentType) {
              xhr.setRequestHeader('Content-Type', presign.contentType);
            }
            xhr.upload.onprogress = (evt) => {
              const total = evt.lengthComputable && evt.total > 0 ? evt.total : input.file.size;
              const loaded = Math.min(evt.loaded, total);
              const percent = total > 0 ? Math.min(99, Math.round((loaded / total) * 100)) : 0;
              input.onProgress?.({ loaded, total, percent });
            };
            xhr.onload = () => {
              resolve({ status: xhr.status, responseText: xhr.responseText || '' });
            };
            xhr.onerror = () => {
              reject(new Error('NETWORK_OR_CORS_ERROR'));
            };
            xhr.onabort = () => {
              reject(new Error('Upload was cancelled.'));
            };
            xhr.send(input.file);
          });

        let putSucceeded = false;
        try {
          const putResult = await uploadBinaryWithProgress();
          if (putResult.status >= 200 && putResult.status < 300) {
            putSucceeded = true;
          } else {
            let errMsg = `Direct storage transfer failed (${putResult.status}).`;
            try {
              const parsed = JSON.parse(putResult.responseText) as { error?: string };
              if (parsed.error) errMsg = parsed.error;
            } catch {
              // ignore non-json storage error body
            }
            throw new Error(errMsg);
          }
        } catch (putErr) {
          const isCorsOrNetwork =
            putErr instanceof Error && putErr.message === 'NETWORK_OR_CORS_ERROR';
          // Graceful fallback to JSON route for small files if R2 bucket CORS hasn't been enabled yet
          if (
            isCorsOrNetwork &&
            presign.strategy === 'r2_presigned' &&
            input.file.size <= 3.8 * 1024 * 1024
          ) {
            const contentBase64 = await new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () =>
                resolve(typeof reader.result === 'string' ? reader.result : '');
              reader.onerror = () => reject(new Error('Unable to read file for fallback upload.'));
              reader.readAsDataURL(input.file);
            });
            const legacyRes = await apiFetch<{ record: DocumentRecord }>('/api/documents/upload', {
              method: 'POST',
              body: JSON.stringify({
                title: input.title,
                groupName: input.groupName,
                brand: input.brand,
                category: input.category,
                fileName: input.file.name,
                mimeType: input.file.type || 'application/octet-stream',
                contentBase64,
                linkedEntityType: input.linkedEntityType,
                linkedEntityId: input.linkedEntityId,
                notes: input.notes,
              }),
            });
            input.onProgress?.({ loaded: input.file.size, total: input.file.size, percent: 100 });
            setData((prev) => ({
              ...prev,
              documents: [legacyRes.record, ...(prev.documents || [])],
            }));
            notify(`Uploaded "${legacyRes.record.fileName}" to Document Vault.`);
            return legacyRes.record;
          }
          if (isCorsOrNetwork && presign.strategy === 'r2_presigned') {
            throw new Error(
              'Direct R2 transfer blocked by bucket CORS policy. Please enable PUT access for your app origin in Cloudflare R2 Bucket Settings -> CORS Policy.'
            );
          }
          throw putErr;
        }

        if (!putSucceeded) {
          throw new Error('File transfer did not complete.');
        }

        const completed = await apiFetch<{ record: DocumentRecord }>('/api/documents/complete', {
          method: 'POST',
          body: JSON.stringify({
            uploadToken: presign.uploadToken,
            actualSizeBytes: input.file.size,
          }),
        });

        input.onProgress?.({ loaded: input.file.size, total: input.file.size, percent: 100 });
        setData((prev) => ({
          ...prev,
          documents: [completed.record, ...(prev.documents || [])],
        }));
        notify(`Uploaded "${completed.record.fileName}" to Document Vault.`);
        return completed.record;
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Failed to upload file.', 'error');
        return null;
      } finally {
        setSyncing(false);
      }
    },
    [notify, requireAuthenticated]
  );

  const updateDocumentMeta = useCallback(
    async (id: string, patch: { groupName?: string; title?: string; notes?: string }) => {
      if (!requireAuthenticated()) return;
      try {
        const res = await apiFetch<{ record: DocumentRecord }>('/api/documents/update', {
          method: 'POST',
          body: JSON.stringify({ id, ...patch }),
        });
        setData((prev) => ({
          ...prev,
          documents: (prev.documents || []).map((d) => (d.id === id ? res.record : d)),
        }));
        notify(`Moved "${res.record.title}" to "${res.record.groupName}".`);
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Failed to update document group.', 'error');
      }
    },
    [notify, requireAuthenticated]
  );

  const deleteDocument = useCallback(
    async (id: string) => {
      if (!requireAuthenticated()) return;
      try {
        await apiFetch('/api/documents/delete', {
          method: 'POST',
          body: JSON.stringify({ id }),
        });
        setData((prev) => ({
          ...prev,
          documents: (prev.documents || []).filter((d) => d.id !== id),
        }));
        notify('Document removed from Document Vault.');
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Failed to delete document.', 'error');
      }
    },
    [notify, requireAuthenticated]
  );

  // --- Settings ---
  const saveSettings = useCallback(
    async (input: Omit<ErpSettings, 'id' | 'ownerId'>) => {
      if (!requireAuthenticated()) return;
      const id = data.settings?.id || 'default';
      const record: ErpSettings = {
        ...input,
        id,
        ownerId: data.settings?.ownerId || ownerId,
        companyName: input.companyName.trim().slice(0, 160),
        currency: input.currency.trim().slice(0, 12) || 'LKR',
      };

      try {
        await apiFetch('/api/settings/save', { method: 'POST', body: JSON.stringify(record) });
        setData((prev) => ({ ...prev, settings: record }));
        notify('System settings saved.');
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Failed to save settings.', 'error');
      }
    },
    [data.settings, notify, ownerId, requireAuthenticated]
  );

  const toggleReconcilableLedger = useCallback(
    async (code: string, include: boolean) => {
      const resolved = resolveAccountingLinks(data.settings, data.ledgers);
      const nextSet = new Set(resolved.reconcilableAccounts);
      if (include) nextSet.add(code);
      else nextSet.delete(code);
      await saveSettings({
        ...data.settings,
        accountingLinks: {
          ...(data.settings.accountingLinks || {}),
          reconcilableAccounts: Array.from(nextSet),
        },
      });
    },
    [data.ledgers, data.settings, saveSettings]
  );

  // --- Users & Backup ---
  const saveUser = useCallback(
    async (input: Omit<UserProfile, 'uid'> & { uid?: string; password?: string }) => {
      if (!requireAuthenticated()) return;
      const isEdit = Boolean(input.uid);
      const role = input.role;
      const permissions = role === 'admin' ? ALL_MODULE_IDS.join(',') : input.permissions;

      try {
        const res = await apiFetch<{ user: UserProfile }>('/api/users/save', {
          method: 'POST',
          body: JSON.stringify({
            uid: input.uid,
            name: input.name,
            email: input.email,
            role,
            brandAccess: input.brandAccess,
            permissions,
            status: input.status,
            password: input.password,
          }),
        });
        setData((prev) => ({
          ...prev,
          users: isEdit
            ? prev.users.map((u) => (u.uid === res.user.uid ? res.user : u))
            : [...prev.users, res.user],
        }));
        if (currentUser?.uid === res.user.uid) {
          setCurrentUser(res.user);
        }
        void refreshSnapshot();
        notify(isEdit ? 'User permissions updated.' : 'User added.');
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Failed to save user.', 'error');
      }
    },
    [currentUser?.uid, notify, refreshSnapshot, requireAuthenticated]
  );

  const deleteUser = useCallback(
    async (uid: string) => {
      if (!requireAuthenticated()) return;
      if (uid === currentUser?.uid) {
        notify('You cannot remove your own active account.', 'error');
        return;
      }
      try {
        await apiFetch('/api/users/delete', { method: 'POST', body: JSON.stringify({ uid }) });
        setData((prev) => ({ ...prev, users: prev.users.filter((u) => u.uid !== uid) }));
        notify('User removed.');
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Failed to remove user.', 'error');
      }
    },
    [currentUser?.uid, notify, requireAuthenticated]
  );

  const backupJSON = useCallback(() => {
    const json = JSON.stringify(data, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `360management_Backup_${getTodayISO()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    notify('JSON database backup downloaded.');
  }, [data, notify]);

  const restoreJSON = useCallback(
    async (rawJson: string) => {
      if (!requireAuthenticated()) return;
      try {
        const parsed = JSON.parse(rawJson) as Partial<ERPDataSnapshot>;
        if (!parsed || !Array.isArray(parsed.ledgers)) {
          notify('Invalid backup file format.', 'error');
          return;
        }
        const next: ERPDataSnapshot = {
          users: parsed.users || data.users,
          brands: parsed.brands || data.brands,
          clients: parsed.clients || [],
          vendors: parsed.vendors || [],
          tasks: parsed.tasks || [],
          sales: parsed.sales || [],
          expenses: parsed.expenses || [],
          journals: parsed.journals || [],
          ledgers: parsed.ledgers,
          reconciliations: parsed.reconciliations || [],
          recurringBills: parsed.recurringBills || [],
          employees: parsed.employees || [],
          attendance: parsed.attendance || [],
          payrollRuns: parsed.payrollRuns || [],
          documents: parsed.documents || [],
          settings: parsed.settings || data.settings,
          auditHistory: parsed.auditHistory || [],
        };

        setSyncing(true);
        await apiFetch('/api/restore', { method: 'POST', body: JSON.stringify(next) });
        await refreshSnapshot();
        setSyncing(false);
        notify('Backup restored into cloud workspace.');
      } catch (err) {
        setSyncing(false);
        notify(err instanceof Error ? err.message : 'Failed to restore backup file.', 'error');
      }
    },
    [data.brands, data.settings, data.users, notify, refreshSnapshot, requireAuthenticated]
  );

  return {
    authReady,
    mode,
    tursoConfigured,
    r2Configured,
    needsAdminSetup,
    authError,
    syncing,
    currentUser,
    data,
    computedLedgers,
    computedTasks,
    upcomingReminders,
    toast,
    notify,
    signInWithEmail,
    claimAdminAccount,
    logout,
    saveBrand,
    deleteBrand,
    saveClient,
    deleteClient,
    saveVendor,
    deleteVendor,
    saveTask,
    appendTaskProgressNote,
    deleteTask,
    saveSale,
    deleteSale,
    saveExpense,
    deleteExpense,
    saveRecurringBill,
    deleteRecurringBill,
    payRecurringBill,
    saveJournal,
    deleteJournal,
    saveLedger,
    deleteLedger,
    toggleReconcileItem,
    finishReconciliation,
    saveEmployee,
    deleteEmployee,
    seedManpowerRoster,
    saveAttendance,
    bulkMarkAttendance,
    generatePayrollRun,
    postPayrollToAccounting,
    settlePayrollLiability,
    deletePayrollRun,
    uploadDocument,
    updateDocumentMeta,
    deleteDocument,
    saveSettings,
    toggleReconcilableLedger,
    saveUser,
    deleteUser,
    backupJSON,
    restoreJSON,
  };
}

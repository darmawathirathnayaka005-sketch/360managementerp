import {
  EXPENSE_ENTRY_TYPES,
  SALE_ENTRY_TYPES,
  type AccountingLinkSettings,
  type AttendanceRecord,
  type BrandDefinition,
  type BrandName,
  type ComputedLedger,
  type ComputedTask,
  type CustomTransactionType,
  type EmployeeRecord,
  type ErpSettings,
  type ExpenseEntryType,
  type ExpenseRecord,
  type JournalEntry,
  type LedgerAccount,
  type LedgerCategory,
  type ModuleId,
  type PayrollRun,
  type PayrollSlipLine,
  type RecurringFrequency,
  type RecurringObligation,
  type SaleEntryType,
  type SaleRecord,
  type ServiceTask,
  type SplitAllocationLine,
  type UserProfile,
} from '../types/erp';

export function isDebitNormal(category: LedgerCategory): boolean {
  return category === 'Asset' || category === 'Expense';
}

export function roundMoney(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

export function formatLKR(amount: number, showSign = false): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const absFormatted = Math.abs(safe).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  if (safe < 0) return `-Rs. ${absFormatted}`;
  if (showSign && safe > 0) return `+Rs. ${absFormatted}`;
  return `Rs. ${absFormatted}`;
}

export function getTodayISO(): string {
  return new Date().toISOString().split('T')[0];
}

export function daysBetween(fromIso: string, toIso: string): number {
  if (!fromIso || !toIso) return 0;
  const a = new Date(`${fromIso.slice(0, 10)}T00:00:00Z`).getTime();
  const b = new Date(`${toIso.slice(0, 10)}T00:00:00Z`).getTime();
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((b - a) / 86400000);
}

export function advanceDueDate(
  currentIso: string,
  frequency: RecurringFrequency,
  dueDayOfMonth: number
): string {
  const base = currentIso ? new Date(`${currentIso.slice(0, 10)}T00:00:00Z`) : new Date();
  const year = base.getUTCFullYear();
  const month = base.getUTCMonth();
  const addMonths = frequency === 'Monthly' ? 1 : frequency === 'Quarterly' ? 3 : 12;
  const nextMonthStart = new Date(Date.UTC(year, month + addMonths, 1));
  const lastDayOfTargetMonth = new Date(
    Date.UTC(nextMonthStart.getUTCFullYear(), nextMonthStart.getUTCMonth() + 1, 0)
  ).getUTCDate();
  const clampedDay = Math.min(Math.max(1, dueDayOfMonth || 1), lastDayOfTargetMonth);
  const result = new Date(
    Date.UTC(nextMonthStart.getUTCFullYear(), nextMonthStart.getUTCMonth(), clampedDay)
  );
  return result.toISOString().split('T')[0];
}

export interface ResolvedAccountingLinks {
  reconcilableAccounts: string[];
  arAccountCode: string;
  vendorAdvanceAccountCode: string;
  staffAdvanceAccountCode: string;
  apAccountCode: string;
  clientAdvanceAccountCode: string;
  salariesExpenseCode: string;
  manpowerWagesExpenseCode: string;
  otExpenseCode: string;
  epfEmployerExpenseCode: string;
  etfEmployerExpenseCode: string;
  epfPayableCode: string;
  etfPayableCode: string;
  salariesPayableCode: string;
  defaultBankCode: string;
  defaultTypeMappings: Record<string, { drLedger?: string; crLedger?: string }>;
}

function pickExistingLedgerCode(
  ledgers: LedgerAccount[],
  configured: string | undefined,
  fallbacks: string[],
  categoryHint?: LedgerCategory
): string {
  if (ledgers.length === 0) {
    return configured || fallbacks[0] || '';
  }
  const byCode = new Map(ledgers.map((l) => [l.code, l]));
  if (configured && byCode.has(configured)) return configured;
  for (const fb of fallbacks) {
    if (fb && byCode.has(fb)) return fb;
  }
  if (categoryHint) {
    const firstCat = ledgers.find((l) => l.category === categoryHint);
    if (firstCat) return firstCat.code;
  }
  return configured || fallbacks[0] || ledgers[0]?.code || '';
}

export function getReconcilableLedgers<T extends LedgerAccount>(
  ledgers: T[],
  settings?: ErpSettings
): T[] {
  const configuredCodes = settings?.accountingLinks?.reconcilableAccounts;
  if (Array.isArray(configuredCodes) && configuredCodes.length > 0) {
    const codeSet = new Set(configuredCodes);
    const matched = ledgers.filter((l) => codeSet.has(l.code));
    if (matched.length > 0) {
      return matched;
    }
  }

  const assetLedgers = ledgers.filter((l) => l.category === 'Asset');
  const hasAssetChildrenOf1000 = assetLedgers.some((l) => l.parentCode === '1000');

  const detected = assetLedgers.filter((l) => {
    if (l.parentCode === '1000') return true;
    const maybeComputed = l as Partial<ComputedLedger>;
    const hasActivityOrBalance =
      (Number(l.openingBalance) || 0) !== 0 ||
      (Number(maybeComputed.balance) || 0) !== 0 ||
      (Number(maybeComputed.debitTotal) || 0) !== 0 ||
      (Number(maybeComputed.creditTotal) || 0) !== 0;

    if (l.code === '1000') {
      return !hasAssetChildrenOf1000 || hasActivityOrBalance;
    }
    if (l.code.startsWith('10')) return true;
    if (
      /(cash|bank|petty|treasury|cheque|undeposited)/i.test(l.name) &&
      !['1100', '1200', '1300', '1500', '1550'].includes(l.code)
    ) {
      return true;
    }
    return false;
  });

  if (detected.length > 0) return detected;
  return assetLedgers;
}

export function resolveAccountingLinks(
  settings: ErpSettings | undefined,
  ledgers: LedgerAccount[]
): ResolvedAccountingLinks {
  const cfg = settings?.accountingLinks;
  const reconcilable = getReconcilableLedgers(ledgers, settings).map((l) => l.code);
  const defaultBankCode = pickExistingLedgerCode(
    ledgers,
    cfg?.defaultBankCode,
    [...reconcilable, '1010', '1020', '1000'],
    'Asset'
  );
  const salariesExpenseCode = pickExistingLedgerCode(
    ledgers,
    cfg?.salariesExpenseCode,
    ['6010', '5020', '6000'],
    'Expense'
  );
  const manpowerWagesExpenseCode = pickExistingLedgerCode(
    ledgers,
    cfg?.manpowerWagesExpenseCode,
    ['5020', salariesExpenseCode, '5010', '6010'],
    'Expense'
  );
  const otExpenseCode = pickExistingLedgerCode(
    ledgers,
    cfg?.otExpenseCode,
    ['6012', salariesExpenseCode, '6010', '5020'],
    'Expense'
  );
  const epfEmployerExpenseCode = pickExistingLedgerCode(
    ledgers,
    cfg?.epfEmployerExpenseCode,
    ['6015', salariesExpenseCode, '6010'],
    'Expense'
  );
  const etfEmployerExpenseCode = pickExistingLedgerCode(
    ledgers,
    cfg?.etfEmployerExpenseCode,
    ['6015', epfEmployerExpenseCode, salariesExpenseCode, '6010'],
    'Expense'
  );
  const epfPayableCode = pickExistingLedgerCode(
    ledgers,
    cfg?.epfPayableCode,
    ['2100', '2200', '2000'],
    'Liability'
  );
  const etfPayableCode = pickExistingLedgerCode(
    ledgers,
    cfg?.etfPayableCode,
    ['2110', epfPayableCode, '2100', '2000'],
    'Liability'
  );
  const salariesPayableCode = pickExistingLedgerCode(
    ledgers,
    cfg?.salariesPayableCode,
    ['2120', '2200', '2000'],
    'Liability'
  );

  return {
    reconcilableAccounts: reconcilable,
    arAccountCode: pickExistingLedgerCode(ledgers, cfg?.arAccountCode, ['1100'], 'Asset'),
    vendorAdvanceAccountCode: pickExistingLedgerCode(ledgers, cfg?.vendorAdvanceAccountCode, ['1200'], 'Asset'),
    staffAdvanceAccountCode: pickExistingLedgerCode(ledgers, cfg?.staffAdvanceAccountCode, ['1300'], 'Asset'),
    apAccountCode: pickExistingLedgerCode(ledgers, cfg?.apAccountCode, ['2000'], 'Liability'),
    clientAdvanceAccountCode: pickExistingLedgerCode(ledgers, cfg?.clientAdvanceAccountCode, ['2050'], 'Liability'),
    salariesExpenseCode,
    manpowerWagesExpenseCode,
    otExpenseCode,
    epfEmployerExpenseCode,
    etfEmployerExpenseCode,
    epfPayableCode,
    etfPayableCode,
    salariesPayableCode,
    defaultBankCode,
    defaultTypeMappings: cfg?.defaultTypeMappings || {},
  };
}

export interface TransactionTypeOption {
  id: string;
  label: string;
  hint: string;
  isCustom?: boolean;
  customConfig?: CustomTransactionType;
}

export function getAllSaleTransactionTypes(settings?: ErpSettings): TransactionTypeOption[] {
  const custom = (settings?.customTransactionTypes || [])
    .filter((t) => t.scope === 'sale')
    .map((t) => ({
      id: t.id,
      label: t.label,
      hint: t.hint || `DR ${t.drLedger} / CR ${t.crLedger}`,
      isCustom: true,
      customConfig: t,
    }));
  const builtins: TransactionTypeOption[] = SALE_ENTRY_TYPES.map((t) => {
    const ov = settings?.accountingLinks?.defaultTypeMappings?.[t.id];
    const hint =
      ov && (ov.drLedger || ov.crLedger)
        ? `DR ${ov.drLedger || 'Auto'} / CR ${ov.crLedger || 'Auto'} (Custom Default)`
        : t.hint;
    return { ...t, hint, isCustom: false };
  });
  return [...builtins, ...custom];
}

export function getAllExpenseTransactionTypes(settings?: ErpSettings): TransactionTypeOption[] {
  const custom = (settings?.customTransactionTypes || [])
    .filter((t) => t.scope === 'expense')
    .map((t) => ({
      id: t.id,
      label: t.label,
      hint: t.hint || `DR ${t.drLedger} / CR ${t.crLedger}`,
      isCustom: true,
      customConfig: t,
    }));
  const builtins: TransactionTypeOption[] = EXPENSE_ENTRY_TYPES.map((t) => {
    const ov = settings?.accountingLinks?.defaultTypeMappings?.[t.id];
    const hint =
      ov && (ov.drLedger || ov.crLedger)
        ? `DR ${ov.drLedger || 'Auto'} / CR ${ov.crLedger || 'Auto'} (Custom Default)`
        : t.hint;
    return { ...t, hint, isCustom: false };
  });
  return [...builtins, ...custom];
}

export function resolveAutoSaleLedgers(
  entryType: SaleEntryType,
  opts: {
    bankAccountCode?: string;
    incomeLedgerCode?: string;
    settings?: ErpSettings;
    ledgers?: LedgerAccount[];
  }
): { account: string; ledgerCode: string } {
  const links = opts.ledgers
    ? resolveAccountingLinks(opts.settings, opts.ledgers)
    : {
        arAccountCode: opts.settings?.accountingLinks?.arAccountCode || '1100',
        clientAdvanceAccountCode: opts.settings?.accountingLinks?.clientAdvanceAccountCode || '2050',
        defaultBankCode: opts.settings?.accountingLinks?.defaultBankCode || '1010',
        defaultTypeMappings: opts.settings?.accountingLinks?.defaultTypeMappings || {},
      };
  const bank = opts.bankAccountCode || links.defaultBankCode || '1010';
  const income = opts.incomeLedgerCode || '4010';

  const custom = (opts.settings?.customTransactionTypes || []).find(
    (t) => t.scope === 'sale' && t.id === entryType
  );
  if (custom) {
    return {
      account: custom.drLedger || bank,
      ledgerCode: custom.crLedger || income,
    };
  }

  let base: { account: string; ledgerCode: string };
  switch (entryType) {
    case 'invoice':
      base = { account: links.arAccountCode, ledgerCode: income };
      break;
    case 'payment':
      base = { account: bank, ledgerCode: links.arAccountCode };
      break;
    case 'client_advance':
      base = { account: bank, ledgerCode: links.clientAdvanceAccountCode };
      break;
    case 'apply_advance':
      base = { account: links.clientAdvanceAccountCode, ledgerCode: income };
      break;
    case 'direct_sale':
    default:
      base = { account: bank, ledgerCode: income };
      break;
  }

  const ov = links.defaultTypeMappings[entryType];
  if (ov) {
    return {
      account: ov.drLedger || base.account,
      ledgerCode: ov.crLedger || base.ledgerCode,
    };
  }
  return base;
}

export function resolveAutoExpenseLedgers(
  entryType: ExpenseEntryType,
  opts: {
    bankAccountCode?: string;
    expenseLedgerCode?: string;
    settings?: ErpSettings;
    ledgers?: LedgerAccount[];
  }
): { ledgerCode: string; account: string } {
  const links = opts.ledgers
    ? resolveAccountingLinks(opts.settings, opts.ledgers)
    : {
        apAccountCode: opts.settings?.accountingLinks?.apAccountCode || '2000',
        vendorAdvanceAccountCode: opts.settings?.accountingLinks?.vendorAdvanceAccountCode || '1200',
        staffAdvanceAccountCode: opts.settings?.accountingLinks?.staffAdvanceAccountCode || '1300',
        defaultBankCode: opts.settings?.accountingLinks?.defaultBankCode || '1010',
        defaultTypeMappings: opts.settings?.accountingLinks?.defaultTypeMappings || {},
      };
  const bank = opts.bankAccountCode || links.defaultBankCode || '1010';
  const expense = opts.expenseLedgerCode || '6040';

  const custom = (opts.settings?.customTransactionTypes || []).find(
    (t) => t.scope === 'expense' && t.id === entryType
  );
  if (custom) {
    return {
      ledgerCode: custom.drLedger || expense,
      account: custom.crLedger || bank,
    };
  }

  let base: { ledgerCode: string; account: string };
  switch (entryType) {
    case 'bill':
      base = { ledgerCode: expense, account: links.apAccountCode };
      break;
    case 'bill_payment':
      base = { ledgerCode: links.apAccountCode, account: bank };
      break;
    case 'vendor_advance':
      base = { ledgerCode: links.vendorAdvanceAccountCode, account: bank };
      break;
    case 'apply_vendor_advance':
      base = { ledgerCode: expense, account: links.vendorAdvanceAccountCode };
      break;
    case 'staff_advance':
      base = { ledgerCode: links.staffAdvanceAccountCode, account: bank };
      break;
    case 'expense':
    default:
      base = { ledgerCode: expense, account: bank };
      break;
  }

  const ov = links.defaultTypeMappings[entryType];
  if (ov) {
    return {
      ledgerCode: ov.drLedger || base.ledgerCode,
      account: ov.crLedger || base.account,
    };
  }
  return base;
}

/**
 * Automated double-entry mapping for Sales, Invoices, Payments & Client Advances.
 * SaleRecord always posts: DR s.account / CR s.ledgerCode.
 */
export function getAutoSaleLedgers(
  entryType: SaleEntryType,
  bankAccountCode: string,
  incomeLedgerCode: string,
  settings?: ErpSettings,
  ledgers?: LedgerAccount[]
): { account: string; ledgerCode: string } {
  return resolveAutoSaleLedgers(entryType, {
    bankAccountCode,
    incomeLedgerCode,
    settings,
    ledgers,
  });
}

/**
 * Automated double-entry mapping for Expenses, Vendor Bills, Vendor Advances & Staff Advances.
 * ExpenseRecord always posts: DR e.ledgerCode / CR e.account.
 */
export function getAutoExpenseLedgers(
  entryType: ExpenseEntryType,
  bankAccountCode: string,
  expenseLedgerCode: string,
  settings?: ErpSettings,
  ledgers?: LedgerAccount[]
): { ledgerCode: string; account: string } {
  return resolveAutoExpenseLedgers(entryType, {
    bankAccountCode,
    expenseLedgerCode,
    settings,
    ledgers,
  });
}

export function getSalePostingLines(s: SaleRecord): SplitAllocationLine[] {
  if (Array.isArray(s.splitLines) && s.splitLines.length > 0) {
    return s.splitLines.filter((l) => l.ledgerCode && Number(l.amount) > 0);
  }
  const amt = Number(s.amount) || 0;
  return [
    { ledgerCode: s.account, side: 'DR', amount: amt },
    { ledgerCode: s.ledgerCode, side: 'CR', amount: amt },
  ];
}

export function getExpensePostingLines(e: ExpenseRecord): SplitAllocationLine[] {
  if (Array.isArray(e.splitLines) && e.splitLines.length > 0) {
    return e.splitLines.filter((l) => l.ledgerCode && Number(l.amount) > 0);
  }
  const amt = Number(e.amount) || 0;
  return [
    { ledgerCode: e.ledgerCode, side: 'DR', amount: amt },
    { ledgerCode: e.account, side: 'CR', amount: amt },
  ];
}

export function getJournalPostingLines(j: JournalEntry): SplitAllocationLine[] {
  if (Array.isArray(j.splitLines) && j.splitLines.length > 0) {
    return j.splitLines.filter((l) => l.ledgerCode && Number(l.amount) > 0);
  }
  const amt = Number(j.amount) || 0;
  return [
    { ledgerCode: j.drLedger, side: 'DR', amount: amt },
    { ledgerCode: j.crLedger, side: 'CR', amount: amt },
  ];
}

export function validateBalancedSplits(lines: SplitAllocationLine[]): {
  totalDebits: number;
  totalCredits: number;
  totalDr: number;
  totalCr: number;
  difference: number;
  isBalanced: boolean;
} {
  const valid = lines.filter((l) => l.ledgerCode && Number(l.amount) > 0);
  const totalDebits = roundMoney(
    valid.filter((l) => l.side === 'DR').reduce((sum, l) => sum + Number(l.amount), 0)
  );
  const totalCredits = roundMoney(
    valid.filter((l) => l.side === 'CR').reduce((sum, l) => sum + Number(l.amount), 0)
  );
  const difference = roundMoney(totalDebits - totalCredits);
  return {
    totalDebits,
    totalCredits,
    totalDr: totalDebits,
    totalCr: totalCredits,
    difference,
    isBalanced: totalDebits > 0 && Math.abs(difference) < 0.01,
  };
}

/**
 * Pure double-entry ledger balance computation.
 * Computes live balances deterministically from opening balances + all posted transactions
 * (including multi-account split allocations) so editing or deleting any transaction never drifts totals.
 */
export function computeLedgerBalances(
  ledgers: LedgerAccount[],
  sales: SaleRecord[],
  expenses: ExpenseRecord[],
  journals: JournalEntry[]
): ComputedLedger[] {
  const map = new Map<string, ComputedLedger>();

  for (const l of ledgers) {
    const opening = Number(l.openingBalance) || 0;
    map.set(l.code, {
      ...l,
      openingBalance: opening,
      balance: opening,
      debitTotal: isDebitNormal(l.category) ? Math.max(0, opening) : Math.max(0, -opening),
      creditTotal: !isDebitNormal(l.category) ? Math.max(0, opening) : Math.max(0, -opening),
    });
  }

  const applyPosting = (code: string, amount: number, side: 'DR' | 'CR') => {
    const entry = map.get(code);
    if (!entry || !Number.isFinite(amount) || amount <= 0) return;

    if (side === 'DR') {
      entry.debitTotal = roundMoney(entry.debitTotal + amount);
      entry.balance = roundMoney(
        entry.balance + (isDebitNormal(entry.category) ? amount : -amount)
      );
    } else {
      entry.creditTotal = roundMoney(entry.creditTotal + amount);
      entry.balance = roundMoney(
        entry.balance + (isDebitNormal(entry.category) ? -amount : amount)
      );
    }
  };

  for (const s of sales) {
    for (const ln of getSalePostingLines(s)) {
      applyPosting(ln.ledgerCode, Number(ln.amount) || 0, ln.side);
    }
  }

  for (const e of expenses) {
    for (const ln of getExpensePostingLines(e)) {
      applyPosting(ln.ledgerCode, Number(ln.amount) || 0, ln.side);
    }
  }

  for (const j of journals) {
    for (const ln of getJournalPostingLines(j)) {
      applyPosting(ln.ledgerCode, Number(ln.amount) || 0, ln.side);
    }
  }

  return Array.from(map.values()).sort((a, b) => a.code.localeCompare(b.code));
}

export function computeLedgerBalancesAsOf(
  ledgers: LedgerAccount[],
  sales: SaleRecord[],
  expenses: ExpenseRecord[],
  journals: JournalEntry[],
  asOfDate?: string
): ComputedLedger[] {
  if (!asOfDate) {
    return computeLedgerBalances(ledgers, sales, expenses, journals);
  }
  const filteredSales = sales.filter((s) => !s.date || s.date <= asOfDate);
  const filteredExpenses = expenses.filter((e) => !e.date || e.date <= asOfDate);
  const filteredJournals = journals.filter((j) => !j.date || j.date <= asOfDate);
  return computeLedgerBalances(ledgers, filteredSales, filteredExpenses, filteredJournals);
}

export interface AccountingIntegrityIssue {
  code: 'OPENING_IMBALANCE' | 'UNBALANCED_VOUCHER' | 'ORPHAN_LEDGER' | 'SELF_POSTING' | 'EQUATION_MISMATCH';
  severity: 'error' | 'warning';
  voucherId?: string;
  message: string;
}

export interface AccountingIntegrityReport {
  isHealthy: boolean;
  totalTransactionsChecked: number;
  openingDebits: number;
  openingCredits: number;
  openingBalanceDiff: number;
  trialBalanceDiff: number;
  equationDiff: number;
  unbalancedCount: number;
  orphanLedgerCount: number;
  selfPostingCount: number;
  issues: AccountingIntegrityIssue[];
}

export function computeAccountingIntegrity(
  ledgers: LedgerAccount[],
  sales: SaleRecord[],
  expenses: ExpenseRecord[],
  journals: JournalEntry[]
): AccountingIntegrityReport {
  const issues: AccountingIntegrityIssue[] = [];
  const ledgerCodes = new Set(ledgers.map((l) => l.code));

  // 1. Verify Opening Balances Equilibrium (DR Openings == CR Openings)
  let openingDebits = 0;
  let openingCredits = 0;
  for (const l of ledgers) {
    const ob = roundMoney(Number(l.openingBalance) || 0);
    if (ob === 0) continue;
    if (isDebitNormal(l.category)) {
      if (ob >= 0) openingDebits = roundMoney(openingDebits + ob);
      else openingCredits = roundMoney(openingCredits + Math.abs(ob));
    } else {
      if (ob >= 0) openingCredits = roundMoney(openingCredits + ob);
      else openingDebits = roundMoney(openingDebits + Math.abs(ob));
    }
  }
  const openingBalanceDiff = roundMoney(openingDebits - openingCredits);
  if (Math.abs(openingBalanceDiff) >= 0.01) {
    issues.push({
      code: 'OPENING_IMBALANCE',
      severity: 'error',
      message: `Opening balances are out of balance by ${formatLKR(Math.abs(openingBalanceDiff))} (DR ${formatLKR(openingDebits)} vs CR ${formatLKR(openingCredits)}). Adjust Opening Equity (3000) or account opening balances.`,
    });
  }

  let unbalancedCount = 0;
  let orphanLedgerCount = 0;
  let selfPostingCount = 0;

  const inspectVoucher = (id: string, kind: string, lines: SplitAllocationLine[]) => {
    const check = validateBalancedSplits(lines);
    if (!check.isBalanced) {
      unbalancedCount += 1;
      issues.push({
        code: 'UNBALANCED_VOUCHER',
        severity: 'error',
        voucherId: id,
        message: `${kind} ${id} is unbalanced: DR ${formatLKR(check.totalDebits)} vs CR ${formatLKR(check.totalCredits)}.`,
      });
    }
    for (const ln of lines) {
      if (!ledgerCodes.has(ln.ledgerCode)) {
        orphanLedgerCount += 1;
        issues.push({
          code: 'ORPHAN_LEDGER',
          severity: 'error',
          voucherId: id,
          message: `${kind} ${id} posts to missing ledger code "${ln.ledgerCode}".`,
        });
      }
    }
    if (
      lines.length === 2 &&
      lines[0].ledgerCode === lines[1].ledgerCode &&
      lines[0].side !== lines[1].side
    ) {
      selfPostingCount += 1;
      issues.push({
        code: 'SELF_POSTING',
        severity: 'warning',
        voucherId: id,
        message: `${kind} ${id} debits and credits the same account (${lines[0].ledgerCode}).`,
      });
    }
  };

  for (const s of sales) inspectVoucher(s.id, 'Sale/Receipt', getSalePostingLines(s));
  for (const e of expenses) inspectVoucher(e.id, 'Expense/Bill', getExpensePostingLines(e));
  for (const j of journals) inspectVoucher(j.id, 'Journal', getJournalPostingLines(j));

  const computed = computeLedgerBalances(ledgers, sales, expenses, journals);
  const tb = computeTrialBalance(computed);
  const bs = computeBalanceSheet(computed);
  const equationDiff = roundMoney(bs.totalAssets - bs.totalLiabilitiesAndEquity);

  if (Math.abs(equationDiff) >= 0.01) {
    issues.push({
      code: 'EQUATION_MISMATCH',
      severity: 'error',
      message: `Balance Sheet equation variance of ${formatLKR(Math.abs(equationDiff))} detected (Assets ${formatLKR(bs.totalAssets)} vs L+E ${formatLKR(bs.totalLiabilitiesAndEquity)}).`,
    });
  }

  const hasErrors = issues.some((i) => i.severity === 'error');
  return {
    isHealthy: !hasErrors && tb.isBalanced && bs.isBalanced,
    totalTransactionsChecked: sales.length + expenses.length + journals.length,
    openingDebits,
    openingCredits,
    openingBalanceDiff,
    trialBalanceDiff: tb.difference,
    equationDiff,
    unbalancedCount,
    orphanLedgerCount,
    selfPostingCount,
    issues,
  };
}

export interface TrialBalanceRow {
  code: string;
  name: string;
  category: LedgerCategory;
  debit: number;
  credit: number;
}

export interface TrialBalanceReport {
  rows: TrialBalanceRow[];
  totalDebits: number;
  totalCredits: number;
  difference: number;
  isBalanced: boolean;
}

export function computeTrialBalance(computedLedgers: ComputedLedger[]): TrialBalanceReport {
  const rows: TrialBalanceRow[] = [];
  let totalDebits = 0;
  let totalCredits = 0;

  for (const l of computedLedgers) {
    const bal = roundMoney(l.balance);
    if (bal === 0 && l.debitTotal === 0 && l.creditTotal === 0) continue;

    let debit = 0;
    let credit = 0;

    if (isDebitNormal(l.category)) {
      if (bal >= 0) debit = bal;
      else credit = Math.abs(bal);
    } else {
      if (bal >= 0) credit = bal;
      else debit = Math.abs(bal);
    }

    totalDebits = roundMoney(totalDebits + debit);
    totalCredits = roundMoney(totalCredits + credit);
    rows.push({
      code: l.code,
      name: l.name,
      category: l.category,
      debit,
      credit,
    });
  }

  const difference = roundMoney(totalDebits - totalCredits);
  return {
    rows,
    totalDebits,
    totalCredits,
    difference,
    isBalanced: Math.abs(difference) < 0.01,
  };
}

export interface ProfitAndLossLine {
  code: string;
  name: string;
  amount: number;
}

export interface ProfitAndLossReport {
  incomeLines: ProfitAndLossLine[];
  totalIncome: number;
  directCostLines: ProfitAndLossLine[];
  totalDirectCosts: number;
  grossProfit: number;
  operatingExpenseLines: ProfitAndLossLine[];
  totalOperatingExpenses: number;
  totalExpenses: number;
  netProfit: number;
  netMarginPct: number;
}

export function computeProfitAndLoss(
  sales: SaleRecord[],
  expenses: ExpenseRecord[],
  journals: JournalEntry[],
  ledgers: LedgerAccount[],
  options?: { brand?: string; startDate?: string; endDate?: string }
): ProfitAndLossReport {
  const brandFilter = options?.brand && options.brand !== 'ALL' ? options.brand : null;
  const startDate = options?.startDate || '';
  const endDate = options?.endDate || '';

  const inRange = (date: string) => {
    if (startDate && date < startDate) return false;
    if (endDate && date > endDate) return false;
    return true;
  };

  const ledgerByCode = new Map(ledgers.map((l) => [l.code, l]));
  const incomeMap = new Map<string, number>();
  const expenseMap = new Map<string, number>();

  const applyPnlLine = (code: string, side: 'DR' | 'CR', amt: number) => {
    const l = ledgerByCode.get(code);
    const cat = l?.category;
    if (cat === 'Income' || (!cat && code.startsWith('4'))) {
      incomeMap.set(code, roundMoney((incomeMap.get(code) || 0) + (side === 'CR' ? amt : -amt)));
    } else if (cat === 'Expense' || (!cat && (code.startsWith('5') || code.startsWith('6')))) {
      expenseMap.set(code, roundMoney((expenseMap.get(code) || 0) + (side === 'DR' ? amt : -amt)));
    }
  };

  for (const s of sales) {
    if (brandFilter && s.brand !== brandFilter) continue;
    if (!inRange(s.date)) continue;
    for (const ln of getSalePostingLines(s)) {
      applyPnlLine(ln.ledgerCode, ln.side, Number(ln.amount) || 0);
    }
  }

  for (const e of expenses) {
    if (brandFilter && e.brand !== brandFilter) continue;
    if (!inRange(e.date)) continue;
    for (const ln of getExpensePostingLines(e)) {
      applyPnlLine(ln.ledgerCode, ln.side, Number(ln.amount) || 0);
    }
  }

  for (const j of journals) {
    if (brandFilter && j.brand !== brandFilter) continue;
    if (!inRange(j.date)) continue;
    for (const ln of getJournalPostingLines(j)) {
      applyPnlLine(ln.ledgerCode, ln.side, Number(ln.amount) || 0);
    }
  }

  const incomeLines: ProfitAndLossLine[] = Array.from(incomeMap.entries())
    .filter(([, amount]) => amount !== 0)
    .map(([code, amount]) => ({
      code,
      name: ledgerByCode.get(code)?.name || `Income Account ${code}`,
      amount,
    }))
    .sort((a, b) => a.code.localeCompare(b.code));

  const directCostLines: ProfitAndLossLine[] = [];
  const operatingExpenseLines: ProfitAndLossLine[] = [];

  for (const [code, amount] of expenseMap.entries()) {
    if (amount === 0) continue;
    const line: ProfitAndLossLine = {
      code,
      name: ledgerByCode.get(code)?.name || `Expense Account ${code}`,
      amount,
    };
    if (ledgerByCode.get(code)?.parentCode === '5000' || code.startsWith('5')) {
      directCostLines.push(line);
    } else {
      operatingExpenseLines.push(line);
    }
  }

  directCostLines.sort((a, b) => a.code.localeCompare(b.code));
  operatingExpenseLines.sort((a, b) => a.code.localeCompare(b.code));

  const totalIncome = roundMoney(incomeLines.reduce((acc, l) => acc + l.amount, 0));
  const totalDirectCosts = roundMoney(directCostLines.reduce((acc, l) => acc + l.amount, 0));
  const grossProfit = roundMoney(totalIncome - totalDirectCosts);
  const totalOperatingExpenses = roundMoney(
    operatingExpenseLines.reduce((acc, l) => acc + l.amount, 0)
  );
  const totalExpenses = roundMoney(totalDirectCosts + totalOperatingExpenses);
  const netProfit = roundMoney(totalIncome - totalExpenses);
  const netMarginPct = totalIncome > 0 ? roundMoney((netProfit / totalIncome) * 100) : 0;

  return {
    incomeLines,
    totalIncome,
    directCostLines,
    totalDirectCosts,
    grossProfit,
    operatingExpenseLines,
    totalOperatingExpenses,
    totalExpenses,
    netProfit,
    netMarginPct,
  };
}

export interface BalanceSheetReport {
  assets: ComputedLedger[];
  totalAssets: number;
  liabilities: ComputedLedger[];
  totalLiabilities: number;
  equity: ComputedLedger[];
  currentNetIncome: number;
  totalEquity: number;
  totalLiabilitiesAndEquity: number;
  isBalanced: boolean;
}

export function computeBalanceSheet(computedLedgers: ComputedLedger[]): BalanceSheetReport {
  const assets = computedLedgers.filter((l) => l.category === 'Asset');
  const liabilities = computedLedgers.filter((l) => l.category === 'Liability');
  const equity = computedLedgers.filter((l) => l.category === 'Equity');
  const income = computedLedgers.filter((l) => l.category === 'Income');
  const expenses = computedLedgers.filter((l) => l.category === 'Expense');

  const totalAssets = roundMoney(assets.reduce((sum, l) => sum + l.balance, 0));
  const totalLiabilities = roundMoney(liabilities.reduce((sum, l) => sum + l.balance, 0));
  const baseEquity = roundMoney(equity.reduce((sum, l) => sum + l.balance, 0));
  const totalIncome = roundMoney(income.reduce((sum, l) => sum + l.balance, 0));
  const totalExpenses = roundMoney(expenses.reduce((sum, l) => sum + l.balance, 0));
  const currentNetIncome = roundMoney(totalIncome - totalExpenses);
  const totalEquity = roundMoney(baseEquity + currentNetIncome);
  const totalLiabilitiesAndEquity = roundMoney(totalLiabilities + totalEquity);

  return {
    assets,
    totalAssets,
    liabilities,
    totalLiabilities,
    equity,
    currentNetIncome,
    totalEquity,
    totalLiabilitiesAndEquity,
    isBalanced: Math.abs(totalAssets - totalLiabilitiesAndEquity) < 0.01,
  };
}

export function computeTasksWithPayments(
  tasks: ServiceTask[],
  sales: SaleRecord[],
  todayIso = getTodayISO(),
  arAccountCode = '1100'
): ComputedTask[] {
  const paidByTask = new Map<string, number>();
  for (const s of sales) {
    if (!s.taskId) continue;
    // Unpaid A/R invoices and advance recognition transfers should not double-count cash received
    if (s.entryType === 'invoice' || s.entryType === 'apply_advance') continue;
    let collected = Number(s.amount) || 0;
    if (Array.isArray(s.splitLines) && s.splitLines.length > 0) {
      const nonArDebits = s.splitLines
        .filter((ln) => ln.side === 'DR' && ln.ledgerCode !== arAccountCode)
        .reduce((sum, ln) => roundMoney(sum + (Number(ln.amount) || 0)), 0);
      collected = nonArDebits;
    }
    if (collected > 0) {
      paidByTask.set(s.taskId, roundMoney((paidByTask.get(s.taskId) || 0) + collected));
    }
  }

  return tasks.map((t) => {
    const fee = Number(t.fee) || 0;
    const amountPaid = paidByTask.get(t.id) || 0;
    const balanceDue = roundMoney(Math.max(0, fee - amountPaid));
    const paymentProgress = fee > 0 ? Math.min(100, roundMoney((amountPaid / fee) * 100)) : 0;
    const stages = Array.isArray(t.stages) ? t.stages : [];
    const completedStages = stages.filter((st) => st.status === 'Completed').length;
    const stageProgress =
      stages.length > 0
        ? roundMoney((completedStages / stages.length) * 100)
        : t.status === 'Completed'
        ? 100
        : t.status === 'Review'
        ? 75
        : t.status === 'In Progress'
        ? 45
        : 0;
    const daysLeft = t.deadline ? daysBetween(todayIso, t.deadline) : 0;

    return {
      ...t,
      stages,
      progressNotes: Array.isArray(t.progressNotes) ? t.progressNotes : [],
      amountPaid,
      balanceDue,
      paymentProgress,
      stageProgress,
      daysLeft,
    };
  });
}

export interface ClientBalanceSummary {
  totalBilled: number;
  totalCashReceived: number;
  receivableDue: number;
  advancesHeld: number;
}

export function computeClientBalanceSummary(
  clientName: string,
  tasks: ComputedTask[],
  sales: SaleRecord[],
  accountingLinks?: AccountingLinkSettings
): ClientBalanceSummary {
  const arCode = accountingLinks?.arAccountCode || '1100';
  const advCode = accountingLinks?.clientAdvanceAccountCode || '2050';
  const target = clientName.trim().toLowerCase();
  const cSales = sales.filter((s) => s.client.trim().toLowerCase() === target);
  const cTasks = tasks.filter((t) => t.client.trim().toLowerCase() === target);

  let invoicedAr = 0;
  let paidAr = 0;
  let advReceived = 0;
  let advApplied = 0;
  let totalCashReceived = 0;
  let totalDirectIncome = 0;

  for (const s of cSales) {
    const lines = getSalePostingLines(s);
    const arDr = lines.filter((l) => l.ledgerCode === arCode && l.side === 'DR').reduce((sum, l) => sum + l.amount, 0);
    const arCr = lines.filter((l) => l.ledgerCode === arCode && l.side === 'CR').reduce((sum, l) => sum + l.amount, 0);
    const advCr = lines.filter((l) => l.ledgerCode === advCode && l.side === 'CR').reduce((sum, l) => sum + l.amount, 0);
    const advDr = lines.filter((l) => l.ledgerCode === advCode && l.side === 'DR').reduce((sum, l) => sum + l.amount, 0);

    invoicedAr = roundMoney(invoicedAr + (arDr > 0 ? arDr : s.entryType === 'invoice' ? s.amount : 0));
    paidAr = roundMoney(paidAr + (arCr > 0 ? arCr : s.entryType === 'payment' ? s.amount : 0));
    advReceived = roundMoney(advReceived + (advCr > 0 ? advCr : s.entryType === 'client_advance' ? s.amount : 0));
    advApplied = roundMoney(advApplied + (advDr > 0 ? advDr : s.entryType === 'apply_advance' ? s.amount : 0));

    if (s.entryType !== 'invoice' && s.entryType !== 'apply_advance') {
      totalCashReceived = roundMoney(totalCashReceived + (Number(s.amount) || 0));
    }
    if (!s.entryType || s.entryType === 'direct_sale') {
      totalDirectIncome = roundMoney(totalDirectIncome + (Number(s.amount) || 0));
    }
  }

  const taskBalanceDue = cTasks.reduce((sum, t) => sum + t.balanceDue, 0);
  const arBalance = Math.max(0, roundMoney(invoicedAr - paidAr));
  const advancesHeld = Math.max(0, roundMoney(advReceived - advApplied));
  const receivableDue = Math.max(arBalance, taskBalanceDue);
  const totalBilled = roundMoney(invoicedAr + totalDirectIncome);

  return {
    totalBilled,
    totalCashReceived,
    receivableDue,
    advancesHeld,
  };
}

export interface VendorBalanceSummary {
  totalBilled: number;
  totalPaid: number;
  apPayable: number;
  advancesPaid: number;
}

export function computeVendorBalanceSummary(
  vendorName: string,
  expenses: ExpenseRecord[],
  accountingLinks?: AccountingLinkSettings
): VendorBalanceSummary {
  const apCode = accountingLinks?.apAccountCode || '2000';
  const vAdvCode = accountingLinks?.vendorAdvanceAccountCode || '1200';
  const target = vendorName.trim().toLowerCase();
  const vExp = expenses.filter((e) => (e.vendor || '').trim().toLowerCase() === target);

  let billedAp = 0;
  let paidAp = 0;
  let advPaid = 0;
  let advSettled = 0;
  let totalBilled = 0;
  let totalPaid = 0;

  for (const e of vExp) {
    const lines = getExpensePostingLines(e);
    const apCr = lines.filter((l) => l.ledgerCode === apCode && l.side === 'CR').reduce((sum, l) => sum + l.amount, 0);
    const apDr = lines.filter((l) => l.ledgerCode === apCode && l.side === 'DR').reduce((sum, l) => sum + l.amount, 0);
    const advDr = lines.filter((l) => l.ledgerCode === vAdvCode && l.side === 'DR').reduce((sum, l) => sum + l.amount, 0);
    const advCr = lines.filter((l) => l.ledgerCode === vAdvCode && l.side === 'CR').reduce((sum, l) => sum + l.amount, 0);

    billedAp = roundMoney(billedAp + (apCr > 0 ? apCr : e.entryType === 'bill' ? e.amount : 0));
    paidAp = roundMoney(paidAp + (apDr > 0 ? apDr : e.entryType === 'bill_payment' ? e.amount : 0));
    advPaid = roundMoney(advPaid + (advDr > 0 ? advDr : e.entryType === 'vendor_advance' ? e.amount : 0));
    advSettled = roundMoney(advSettled + (advCr > 0 ? advCr : e.entryType === 'apply_vendor_advance' ? e.amount : 0));

    if (e.entryType !== 'bill_payment' && e.entryType !== 'vendor_advance') {
      totalBilled = roundMoney(totalBilled + (Number(e.amount) || 0));
    }
    if (e.entryType !== 'bill' && e.entryType !== 'apply_vendor_advance') {
      totalPaid = roundMoney(totalPaid + (Number(e.amount) || 0));
    }
  }

  return {
    totalBilled,
    totalPaid,
    apPayable: Math.max(0, roundMoney(billedAp - paidAp)),
    advancesPaid: Math.max(0, roundMoney(advPaid - advSettled)),
  };
}

export interface GeneralLedgerEntryRow {
  date: string;
  ref: string;
  source: 'Sale/Invoice' | 'Expense/Bill' | 'Journal';
  party: string;
  description: string;
  brand: string;
  debit: number;
  credit: number;
  runningBalance: number;
}

export interface GeneralLedgerAccountReport {
  account: ComputedLedger;
  openingBalance: number;
  entries: GeneralLedgerEntryRow[];
  totalDebits: number;
  totalCredits: number;
  closingBalance: number;
}

export function computeGeneralLedgerDetail(
  ledgers: ComputedLedger[],
  sales: SaleRecord[],
  expenses: ExpenseRecord[],
  journals: JournalEntry[],
  options?: { accountCode?: string; brand?: string; startDate?: string; endDate?: string }
): GeneralLedgerAccountReport[] {
  const brandFilter = options?.brand && options.brand !== 'ALL' ? options.brand : null;
  const startDate = options?.startDate || '';
  const endDate = options?.endDate || '';
  const targetAccount = options?.accountCode && options.accountCode !== 'ALL' ? options.accountCode : null;

  const targetLedgers = targetAccount
    ? ledgers.filter((l) => l.code === targetAccount)
    : ledgers;

  const reports: GeneralLedgerAccountReport[] = [];

  for (const ledger of targetLedgers) {
    const rawRows: Omit<GeneralLedgerEntryRow, 'runningBalance'>[] = [];

    for (const s of sales) {
      if (brandFilter && s.brand !== brandFilter) continue;
      for (const ln of getSalePostingLines(s)) {
        if (ln.ledgerCode !== ledger.code) continue;
        rawRows.push({
          date: s.date,
          ref: s.id,
          source: 'Sale/Invoice',
          party: s.client,
          description: ln.memo || s.description || `Sale entry (${s.entryType || 'direct_sale'})`,
          brand: s.brand,
          debit: ln.side === 'DR' ? Number(ln.amount) || 0 : 0,
          credit: ln.side === 'CR' ? Number(ln.amount) || 0 : 0,
        });
      }
    }

    for (const e of expenses) {
      if (brandFilter && e.brand !== brandFilter) continue;
      for (const ln of getExpensePostingLines(e)) {
        if (ln.ledgerCode !== ledger.code) continue;
        rawRows.push({
          date: e.date,
          ref: e.id,
          source: 'Expense/Bill',
          party: e.vendor || e.brand,
          description: ln.memo ? `${e.title} (${ln.memo})` : e.title,
          brand: e.brand,
          debit: ln.side === 'DR' ? Number(ln.amount) || 0 : 0,
          credit: ln.side === 'CR' ? Number(ln.amount) || 0 : 0,
        });
      }
    }

    for (const j of journals) {
      if (brandFilter && j.brand !== brandFilter) continue;
      for (const ln of getJournalPostingLines(j)) {
        if (ln.ledgerCode !== ledger.code) continue;
        rawRows.push({
          date: j.date,
          ref: j.id,
          source: 'Journal',
          party: j.brand,
          description: ln.memo ? `${j.description} (${ln.memo})` : j.description,
          brand: j.brand,
          debit: ln.side === 'DR' ? Number(ln.amount) || 0 : 0,
          credit: ln.side === 'CR' ? Number(ln.amount) || 0 : 0,
        });
      }
    }

    rawRows.sort((a, b) => a.date.localeCompare(b.date) || a.ref.localeCompare(b.ref));

    const debitNormal = isDebitNormal(ledger.category);
    let running = brandFilter ? 0 : Number(ledger.openingBalance) || 0;

    // Roll forward prior to startDate
    const visibleRows: GeneralLedgerEntryRow[] = [];
    let periodStartBalance = running;
    let totalDebits = 0;
    let totalCredits = 0;

    for (const r of rawRows) {
      const delta = debitNormal ? r.debit - r.credit : r.credit - r.debit;
      if (startDate && r.date < startDate) {
        periodStartBalance = roundMoney(periodStartBalance + delta);
        running = periodStartBalance;
        continue;
      }
      if (endDate && r.date > endDate) {
        continue;
      }
      running = roundMoney(running + delta);
      totalDebits = roundMoney(totalDebits + r.debit);
      totalCredits = roundMoney(totalCredits + r.credit);
      visibleRows.push({
        ...r,
        runningBalance: running,
      });
    }

    if (targetAccount || visibleRows.length > 0 || periodStartBalance !== 0) {
      reports.push({
        account: ledger,
        openingBalance: periodStartBalance,
        entries: visibleRows,
        totalDebits,
        totalCredits,
        closingBalance: running,
      });
    }
  }

  return reports;
}

export interface AgingRow {
  party: string;
  brand: string;
  current: number;
  days1to30: number;
  days31to60: number;
  days61to90: number;
  days90plus: number;
  total: number;
}

export interface AgingReport {
  rows: AgingRow[];
  totals: AgingRow;
}

function emptyAgingRow(party: string, brand: string): AgingRow {
  return {
    party,
    brand,
    current: 0,
    days1to30: 0,
    days31to60: 0,
    days61to90: 0,
    days90plus: 0,
    total: 0,
  };
}

function addAgingBucket(row: AgingRow, amount: number, daysOverdue: number) {
  if (amount <= 0) return;
  if (daysOverdue <= 0) row.current = roundMoney(row.current + amount);
  else if (daysOverdue <= 30) row.days1to30 = roundMoney(row.days1to30 + amount);
  else if (daysOverdue <= 60) row.days31to60 = roundMoney(row.days31to60 + amount);
  else if (daysOverdue <= 90) row.days61to90 = roundMoney(row.days61to90 + amount);
  else row.days90plus = roundMoney(row.days90plus + amount);
  row.total = roundMoney(row.total + amount);
}

export function computeARAgingReport(
  sales: SaleRecord[],
  asOfDate = getTodayISO(),
  brand = 'ALL',
  arAccountCode = '1100'
): AgingReport {
  const brandFilter = brand && brand !== 'ALL' ? brand : null;
  const invoicesByClient = new Map<string, { sale: SaleRecord; openBasis: number }[]>();
  const paymentsByClient = new Map<string, number>();

  for (const s of sales) {
    if (brandFilter && s.brand !== brandFilter) continue;
    if (asOfDate && s.date && s.date > asOfDate) continue;
    const key = s.client.trim() || 'Unknown Client';
    const lines = getSalePostingLines(s);
    const arDr = lines.filter((l) => l.ledgerCode === arAccountCode && l.side === 'DR').reduce((sum, l) => sum + l.amount, 0);
    const arCr = lines.filter((l) => l.ledgerCode === arAccountCode && l.side === 'CR').reduce((sum, l) => sum + l.amount, 0);

    if (arDr > 0 || s.entryType === 'invoice') {
      const list = invoicesByClient.get(key) || [];
      list.push({ sale: s, openBasis: arDr > 0 ? arDr : s.amount });
      invoicesByClient.set(key, list);
    }
    if (arCr > 0 || s.entryType === 'payment') {
      paymentsByClient.set(key, roundMoney((paymentsByClient.get(key) || 0) + (arCr > 0 ? arCr : s.amount)));
    }
  }

  const rows: AgingRow[] = [];
  const totals = emptyAgingRow('TOTAL', 'All');

  for (const [client, invoices] of invoicesByClient.entries()) {
    const sorted = [...invoices].sort((a, b) => a.sale.date.localeCompare(b.sale.date));
    let remainingCredit = paymentsByClient.get(client) || 0;
    const row = emptyAgingRow(client, sorted[0]?.sale.brand || 'All Brands');

    for (const item of sorted) {
      let openAmt = item.openBasis;
      if (remainingCredit > 0) {
        const offset = Math.min(openAmt, remainingCredit);
        openAmt = roundMoney(openAmt - offset);
        remainingCredit = roundMoney(remainingCredit - offset);
      }
      if (openAmt > 0.01) {
        const refDate = item.sale.dueDate || item.sale.date;
        const overdue = daysBetween(refDate, asOfDate);
        addAgingBucket(row, openAmt, overdue);
      }
    }

    if (row.total > 0.01) {
      rows.push(row);
      totals.current = roundMoney(totals.current + row.current);
      totals.days1to30 = roundMoney(totals.days1to30 + row.days1to30);
      totals.days31to60 = roundMoney(totals.days31to60 + row.days31to60);
      totals.days61to90 = roundMoney(totals.days61to90 + row.days61to90);
      totals.days90plus = roundMoney(totals.days90plus + row.days90plus);
      totals.total = roundMoney(totals.total + row.total);
    }
  }

  rows.sort((a, b) => b.total - a.total);
  return { rows, totals };
}

export function computeAPAgingReport(
  expenses: ExpenseRecord[],
  asOfDate = getTodayISO(),
  brand = 'ALL',
  apAccountCode = '2000'
): AgingReport {
  const brandFilter = brand && brand !== 'ALL' ? brand : null;
  const billsByVendor = new Map<string, { expense: ExpenseRecord; openBasis: number }[]>();
  const paymentsByVendor = new Map<string, number>();

  for (const e of expenses) {
    if (brandFilter && e.brand !== brandFilter) continue;
    if (asOfDate && e.date && e.date > asOfDate) continue;
    const key = (e.vendor || e.title).trim() || 'Unknown Vendor';
    const lines = getExpensePostingLines(e);
    const apCr = lines.filter((l) => l.ledgerCode === apAccountCode && l.side === 'CR').reduce((sum, l) => sum + l.amount, 0);
    const apDr = lines.filter((l) => l.ledgerCode === apAccountCode && l.side === 'DR').reduce((sum, l) => sum + l.amount, 0);

    if (apCr > 0 || e.entryType === 'bill') {
      const list = billsByVendor.get(key) || [];
      list.push({ expense: e, openBasis: apCr > 0 ? apCr : e.amount });
      billsByVendor.set(key, list);
    }
    if (apDr > 0 || e.entryType === 'bill_payment') {
      paymentsByVendor.set(key, roundMoney((paymentsByVendor.get(key) || 0) + (apDr > 0 ? apDr : e.amount)));
    }
  }

  const rows: AgingRow[] = [];
  const totals = emptyAgingRow('TOTAL', 'All');

  for (const [vendor, bills] of billsByVendor.entries()) {
    const sorted = [...bills].sort((a, b) => a.expense.date.localeCompare(b.expense.date));
    let remainingDebit = paymentsByVendor.get(vendor) || 0;
    const row = emptyAgingRow(vendor, sorted[0]?.expense.brand || 'All Brands');

    for (const item of sorted) {
      let openAmt = item.openBasis;
      if (remainingDebit > 0) {
        const offset = Math.min(openAmt, remainingDebit);
        openAmt = roundMoney(openAmt - offset);
        remainingDebit = roundMoney(remainingDebit - offset);
      }
      if (openAmt > 0.01) {
        const refDate = item.expense.dueDate || item.expense.date;
        const overdue = daysBetween(refDate, asOfDate);
        addAgingBucket(row, openAmt, overdue);
      }
    }

    if (row.total > 0.01) {
      rows.push(row);
      totals.current = roundMoney(totals.current + row.current);
      totals.days1to30 = roundMoney(totals.days1to30 + row.days1to30);
      totals.days31to60 = roundMoney(totals.days31to60 + row.days31to60);
      totals.days61to90 = roundMoney(totals.days61to90 + row.days61to90);
      totals.days90plus = roundMoney(totals.days90plus + row.days90plus);
      totals.total = roundMoney(totals.total + row.total);
    }
  }

  rows.sort((a, b) => b.total - a.total);
  return { rows, totals };
}

export interface DailyTransactionItem {
  id: string;
  date: string;
  type: 'Sale' | 'Expense' | 'Journal';
  brand: string;
  party: string;
  title: string;
  amount: number;
  impact: 'inflow' | 'outflow' | 'neutral';
  drAccount: string;
  crAccount: string;
}

export interface DailyMonitorGroup {
  date: string;
  inflow: number;
  outflow: number;
  net: number;
  items: DailyTransactionItem[];
}

export function computeDailyTransactions(
  sales: SaleRecord[],
  expenses: ExpenseRecord[],
  journals: JournalEntry[],
  daysLimit = 30,
  reconcilableCodes?: string[]
): DailyMonitorGroup[] {
  const byDate = new Map<string, DailyTransactionItem[]>();
  const cashSet =
    Array.isArray(reconcilableCodes) && reconcilableCodes.length > 0
      ? new Set(reconcilableCodes)
      : null;

  const classifyCashImpact = (
    lines: SplitAllocationLine[],
    fallback: 'inflow' | 'outflow' | 'neutral'
  ): 'inflow' | 'outflow' | 'neutral' => {
    if (!cashSet) return fallback;
    let netCash = 0;
    for (const ln of lines) {
      if (!cashSet.has(ln.ledgerCode)) continue;
      netCash = roundMoney(netCash + (ln.side === 'DR' ? ln.amount : -ln.amount));
    }
    if (netCash > 0.005) return 'inflow';
    if (netCash < -0.005) return 'outflow';
    return 'neutral';
  };

  const push = (item: DailyTransactionItem) => {
    const list = byDate.get(item.date) || [];
    list.push(item);
    byDate.set(item.date, list);
  };

  for (const s of sales) {
    const isCashIn = s.entryType !== 'invoice' && s.entryType !== 'apply_advance';
    const lines = getSalePostingLines(s);
    const drCodes = Array.from(new Set(lines.filter((l) => l.side === 'DR').map((l) => l.ledgerCode))).join('+');
    const crCodes = Array.from(new Set(lines.filter((l) => l.side === 'CR').map((l) => l.ledgerCode))).join('+');
    push({
      id: s.id,
      date: s.date,
      type: 'Sale',
      brand: s.brand,
      party: s.client,
      title: s.description || (s.entryType === 'client_advance' ? 'Client Advance Deposit' : 'Sales Entry'),
      amount: s.amount,
      impact: classifyCashImpact(lines, isCashIn ? 'inflow' : 'neutral'),
      drAccount: drCodes || s.account,
      crAccount: crCodes || s.ledgerCode,
    });
  }

  for (const e of expenses) {
    const isCashOut = e.entryType !== 'bill' && e.entryType !== 'apply_vendor_advance';
    const lines = getExpensePostingLines(e);
    const drCodes = Array.from(new Set(lines.filter((l) => l.side === 'DR').map((l) => l.ledgerCode))).join('+');
    const crCodes = Array.from(new Set(lines.filter((l) => l.side === 'CR').map((l) => l.ledgerCode))).join('+');
    push({
      id: e.id,
      date: e.date,
      type: 'Expense',
      brand: e.brand,
      party: e.vendor || e.brand,
      title: e.title,
      amount: e.amount,
      impact: classifyCashImpact(lines, isCashOut ? 'outflow' : 'neutral'),
      drAccount: drCodes || e.ledgerCode,
      crAccount: crCodes || e.account,
    });
  }

  for (const j of journals) {
    const lines = getJournalPostingLines(j);
    const drCodes = Array.from(new Set(lines.filter((l) => l.side === 'DR').map((l) => l.ledgerCode))).join('+');
    const crCodes = Array.from(new Set(lines.filter((l) => l.side === 'CR').map((l) => l.ledgerCode))).join('+');
    push({
      id: j.id,
      date: j.date,
      type: 'Journal',
      brand: j.brand,
      party: j.brand,
      title: j.description,
      amount: j.amount,
      impact: classifyCashImpact(lines, 'neutral'),
      drAccount: drCodes || j.drLedger,
      crAccount: crCodes || j.crLedger,
    });
  }

  return Array.from(byDate.entries())
    .sort(([a], [b]) => b.localeCompare(a))
    .slice(0, daysLimit)
    .map(([date, items]) => {
      const inflow = roundMoney(
        items.filter((i) => i.impact === 'inflow').reduce((s, i) => s + i.amount, 0)
      );
      const outflow = roundMoney(
        items.filter((i) => i.impact === 'outflow').reduce((s, i) => s + i.amount, 0)
      );
      return {
        date,
        inflow,
        outflow,
        net: roundMoney(inflow - outflow),
        items,
      };
    });
}

export interface ReminderAlert {
  id: string;
  kind: 'recurring_bill' | 'task_deadline' | 'ar_invoice' | 'ap_bill';
  severity: 'overdue' | 'urgent' | 'upcoming';
  title: string;
  subtitle: string;
  brand: string;
  dueDate: string;
  daysLeft: number;
  amount: number;
  sourceId: string;
}

export function computeUpcomingReminders(
  recurringBills: RecurringObligation[],
  tasks: ComputedTask[],
  sales: SaleRecord[],
  expenses: ExpenseRecord[],
  todayIso = getTodayISO()
): ReminderAlert[] {
  const alerts: ReminderAlert[] = [];

  for (const b of recurringBills) {
    if (!b.isActive || !b.nextDueDate) continue;
    const daysLeft = daysBetween(todayIso, b.nextDueDate);
    const threshold = Math.max(0, Number(b.notifyDaysBefore) || 5);
    if (daysLeft <= threshold) {
      alerts.push({
        id: `REM-BILL-${b.id}`,
        kind: 'recurring_bill',
        severity: daysLeft < 0 ? 'overdue' : daysLeft <= 2 ? 'urgent' : 'upcoming',
        title: b.title,
        subtitle: `${b.frequency} fixed obligation${b.vendor ? ` · ${b.vendor}` : ''}`,
        brand: b.brand,
        dueDate: b.nextDueDate,
        daysLeft,
        amount: b.amount,
        sourceId: b.id,
      });
    }
  }

  for (const t of tasks) {
    if (t.status === 'Completed' || !t.deadline) continue;
    const daysLeft = daysBetween(todayIso, t.deadline);
    if (daysLeft <= 7) {
      alerts.push({
        id: `REM-TSK-${t.id}`,
        kind: 'task_deadline',
        severity: daysLeft < 0 ? 'overdue' : daysLeft <= 2 ? 'urgent' : 'upcoming',
        title: t.title,
        subtitle: `${t.client} · ${t.status}`,
        brand: t.brand,
        dueDate: t.deadline,
        daysLeft,
        amount: t.balanceDue,
        sourceId: t.id,
      });
    }
  }

  // Match A/R payments FIFO against client invoices so fully paid invoices do not trigger false alerts
  const clientPayments = new Map<string, number>();
  const clientInvoices = new Map<string, SaleRecord[]>();
  for (const s of sales) {
    const key = s.client.trim().toLowerCase() || 'unknown';
    if (s.entryType === 'payment') {
      clientPayments.set(key, roundMoney((clientPayments.get(key) || 0) + (Number(s.amount) || 0)));
    } else if (s.entryType === 'invoice') {
      const list = clientInvoices.get(key) || [];
      list.push(s);
      clientInvoices.set(key, list);
    }
  }
  for (const [key, invList] of clientInvoices.entries()) {
    const sorted = [...invList].sort((a, b) => a.date.localeCompare(b.date));
    let paidPool = clientPayments.get(key) || 0;
    for (const s of sorted) {
      let openAmt = Number(s.amount) || 0;
      if (paidPool > 0) {
        const applied = Math.min(openAmt, paidPool);
        openAmt = roundMoney(openAmt - applied);
        paidPool = roundMoney(paidPool - applied);
      }
      if (openAmt <= 0.01 || !s.dueDate) continue;
      const daysLeft = daysBetween(todayIso, s.dueDate);
      if (daysLeft <= 5) {
        alerts.push({
          id: `REM-INV-${s.id}`,
          kind: 'ar_invoice',
          severity: daysLeft < 0 ? 'overdue' : daysLeft <= 2 ? 'urgent' : 'upcoming',
          title: `Invoice Due: ${s.client}`,
          subtitle: `${s.id} · ${s.description || 'Client Receivable'}`,
          brand: s.brand,
          dueDate: s.dueDate,
          daysLeft,
          amount: openAmt,
          sourceId: s.id,
        });
      }
    }
  }

  // Match A/P bill payments FIFO against vendor bills so settled bills do not trigger false alerts
  const vendorPayments = new Map<string, number>();
  const vendorBills = new Map<string, ExpenseRecord[]>();
  for (const e of expenses) {
    const key = (e.vendor || e.title).trim().toLowerCase() || 'unknown';
    if (e.entryType === 'bill_payment') {
      vendorPayments.set(key, roundMoney((vendorPayments.get(key) || 0) + (Number(e.amount) || 0)));
    } else if (e.entryType === 'bill') {
      const list = vendorBills.get(key) || [];
      list.push(e);
      vendorBills.set(key, list);
    }
  }
  for (const [key, billList] of vendorBills.entries()) {
    const sorted = [...billList].sort((a, b) => a.date.localeCompare(b.date));
    let paidPool = vendorPayments.get(key) || 0;
    for (const e of sorted) {
      let openAmt = Number(e.amount) || 0;
      if (paidPool > 0) {
        const applied = Math.min(openAmt, paidPool);
        openAmt = roundMoney(openAmt - applied);
        paidPool = roundMoney(paidPool - applied);
      }
      if (openAmt <= 0.01 || !e.dueDate) continue;
      const daysLeft = daysBetween(todayIso, e.dueDate);
      if (daysLeft <= 5) {
        alerts.push({
          id: `REM-AP-${e.id}`,
          kind: 'ap_bill',
          severity: daysLeft < 0 ? 'overdue' : daysLeft <= 2 ? 'urgent' : 'upcoming',
          title: `Vendor Bill Due: ${e.title}`,
          subtitle: `${e.id}${e.vendor ? ` · ${e.vendor}` : ''}`,
          brand: e.brand,
          dueDate: e.dueDate,
          daysLeft,
          amount: openAmt,
          sourceId: e.id,
        });
      }
    }
  }

  return alerts.sort((a, b) => a.daysLeft - b.daysLeft);
}

export interface PayrollPreviewResult {
  lines: PayrollSlipLine[];
  totalBasic: number;
  totalAllowances: number;
  totalOtPay: number;
  totalGross: number;
  totalEpfEmployee: number;
  totalAdvanceDeduction: number;
  totalNetPay: number;
  totalEpfEmployer: number;
  totalEtfEmployer: number;
}

export function computePayrollPreview(
  employees: EmployeeRecord[],
  attendance: AttendanceRecord[],
  month: string,
  brand: string,
  brandDef: BrandDefinition | undefined,
  settings: ErpSettings,
  expenses: ExpenseRecord[]
): PayrollPreviewResult {
  const workingDays = brandDef?.workingDaysPerMonth || settings.defaultWorkingDaysPerMonth || 26;
  const workingHours = brandDef?.workingHoursPerDay || settings.defaultWorkingHoursPerDay || 8;
  const defaultOtMult = brandDef?.otMultiplier || settings.defaultOtMultiplier || 1.5;
  const epfEmpPct = brandDef?.epfEmployeePct ?? settings.epfEmployeePct ?? 8;
  const epfErPct = brandDef?.epfEmployerPct ?? settings.epfEmployerPct ?? 12;
  const etfErPct = brandDef?.etfEmployerPct ?? settings.etfEmployerPct ?? 3;

  const targetEmployees = employees.filter(
    (e) => e.status === 'Active' && (brand === 'ALL' || e.brand === brand)
  );

  const monthAttendance = attendance.filter((a) => (a.date || '').startsWith(month));
  const monthAdvances = expenses.filter(
    (e) => e.entryType === 'staff_advance' && (e.date || '').startsWith(month)
  );
  const remainingAdvanceById = new Map<string, number>(
    monthAdvances.map((adv) => [adv.id, Math.max(0, roundMoney(Number(adv.amount) || 0))])
  );

  const doesAdvanceMatchEmployee = (adv: ExpenseRecord, emp: EmployeeRecord): boolean => {
    const hay = `${adv.vendor || ''} ${adv.title || ''}`.toLowerCase();
    const explicitEmpTokens = hay.match(/\b[a-z]{2,6}-\d{2,4}\b/g);
    const empCode = emp.empNo.toLowerCase();
    if (explicitEmpTokens && explicitEmpTokens.length > 0) {
      return explicitEmpTokens.includes(empCode);
    }
    const empName = emp.name.trim().toLowerCase();
    return Boolean(empName && hay.includes(empName));
  };

  const lines: PayrollSlipLine[] = targetEmployees.map((emp) => {
    const empAtt = monthAttendance.filter((a) => a.employeeId === emp.id);
    let daysWorked = 0;
    let regularHours = 0;
    let otHours = 0;

    if (empAtt.length > 0) {
      for (const a of empAtt) {
        if (a.status === 'Present') daysWorked += 1;
        else if (a.status === 'Half Day') daysWorked += 0.5;
        regularHours = roundMoney(regularHours + (Number(a.regularHours) || 0));
        otHours = roundMoney(otHours + (Number(a.otHours) || 0));
      }
    } else {
      // If daily logs aren't individually entered yet, default to full standard schedule with 0 OT
      daysWorked = workingDays;
      regularHours = workingDays * workingHours;
      otHours = 0;
    }

    const hourlyRate =
      workingDays > 0 && workingHours > 0 ? emp.basicSalary / (workingDays * workingHours) : 0;
    const otMult = emp.otMultiplier || defaultOtMult;
    const otPay = roundMoney(hourlyRate * otMult * otHours);
    const grossSalary = roundMoney(emp.basicSalary + emp.allowances + otPay);
    const epfEmployee = emp.epfEligible ? roundMoney((emp.basicSalary * epfEmpPct) / 100) : 0;
    const epfEmployer = emp.epfEligible ? roundMoney((emp.basicSalary * epfErPct) / 100) : 0;
    const etfEmployer = emp.epfEligible ? roundMoney((emp.basicSalary * etfErPct) / 100) : 0;

    const maxDeductible = Math.max(0, roundMoney(grossSalary - epfEmployee));
    let advanceDeduction = 0;
    for (const adv of monthAdvances) {
      const remAdv = remainingAdvanceById.get(adv.id) || 0;
      if (remAdv <= 0 || advanceDeduction >= maxDeductible) continue;
      if (!doesAdvanceMatchEmployee(adv, emp)) continue;
      const take = roundMoney(Math.min(remAdv, maxDeductible - advanceDeduction));
      if (take > 0) {
        advanceDeduction = roundMoney(advanceDeduction + take);
        remainingAdvanceById.set(adv.id, roundMoney(remAdv - take));
      }
    }
    const netSalary = roundMoney(Math.max(0, grossSalary - epfEmployee - advanceDeduction));

    return {
      employeeId: emp.id,
      empNo: emp.empNo,
      employeeName: emp.name,
      brand: emp.brand,
      department: emp.department,
      designation: emp.designation,
      daysWorked,
      regularHours,
      otHours,
      basicSalary: emp.basicSalary,
      allowances: emp.allowances,
      otPay,
      grossSalary,
      epfEmployee,
      advanceDeduction,
      netSalary,
      epfEmployer,
      etfEmployer,
    };
  });

  return {
    lines,
    totalBasic: roundMoney(lines.reduce((s, l) => s + l.basicSalary, 0)),
    totalAllowances: roundMoney(lines.reduce((s, l) => s + l.allowances, 0)),
    totalOtPay: roundMoney(lines.reduce((s, l) => s + l.otPay, 0)),
    totalGross: roundMoney(lines.reduce((s, l) => s + l.grossSalary, 0)),
    totalEpfEmployee: roundMoney(lines.reduce((s, l) => s + l.epfEmployee, 0)),
    totalAdvanceDeduction: roundMoney(lines.reduce((s, l) => s + l.advanceDeduction, 0)),
    totalNetPay: roundMoney(lines.reduce((s, l) => s + l.netSalary, 0)),
    totalEpfEmployer: roundMoney(lines.reduce((s, l) => s + l.epfEmployer, 0)),
    totalEtfEmployer: roundMoney(lines.reduce((s, l) => s + l.etfEmployer, 0)),
  };
}

export type PayrollSettlementMode = 'direct_bank' | 'accrued_payable';

export interface PayrollPostingPlan {
  splitLines: SplitAllocationLine[];
  totalDebit: number;
  totalCredit: number;
  salaryExpenseCode: string;
  otExpenseCode: string;
  epfEmployerExpenseCode: string;
  etfEmployerExpenseCode: string;
  epfPayableCode: string;
  etfPayableCode: string;
  staffAdvanceCode: string;
  netSettlementCode: string;
}

export function buildPayrollPostingLines(
  run: PayrollRun,
  opts: {
    mode?: PayrollSettlementMode;
    bankAccountCode?: string;
    brandDef?: BrandDefinition;
    settings?: ErpSettings;
    ledgers: LedgerAccount[];
  }
): PayrollPostingPlan {
  const mode = opts.mode || 'direct_bank';
  const links = resolveAccountingLinks(opts.settings, opts.ledgers);
  const byCode = new Map(opts.ledgers.map((l) => [l.code, l]));

  const defaultBrandSalary =
    opts.brandDef?.defaultSalaryLedger && byCode.has(opts.brandDef.defaultSalaryLedger)
      ? opts.brandDef.defaultSalaryLedger
      : run.brand === 'Hire Now Lanka'
      ? links.manpowerWagesExpenseCode
      : links.salariesExpenseCode;

  const otExpenseCode =
    opts.brandDef?.defaultOtLedger && byCode.has(opts.brandDef.defaultOtLedger)
      ? opts.brandDef.defaultOtLedger
      : links.otExpenseCode;

  const epfEmployerExpenseCode = links.epfEmployerExpenseCode;
  const etfEmployerExpenseCode = links.etfEmployerExpenseCode;
  const epfPayableCode = links.epfPayableCode;
  const etfPayableCode = links.etfPayableCode;
  const staffAdvanceCode = links.staffAdvanceAccountCode;
  const netSettlementCode =
    mode === 'accrued_payable'
      ? links.salariesPayableCode
      : (opts.bankAccountCode && byCode.has(opts.bankAccountCode)
          ? opts.bankAccountCode
          : opts.brandDef?.defaultBankLedger && byCode.has(opts.brandDef.defaultBankLedger)
          ? opts.brandDef.defaultBankLedger
          : links.defaultBankCode);

  const lines: SplitAllocationLine[] = [];
  const basicAndAllow = roundMoney(run.totalBasic + run.totalAllowances);
  const otPay = roundMoney(run.totalOtPay || 0);
  const epfEmp = roundMoney(run.totalEpfEmployee || 0);
  const epfEr = roundMoney(run.totalEpfEmployer || 0);
  const etfEr = roundMoney(run.totalEtfEmployer || 0);
  const advDed = roundMoney(run.totalAdvanceDeduction || 0);
  let netPay = roundMoney(run.totalNetPay || 0);

  if (basicAndAllow > 0) {
    lines.push({
      ledgerCode: defaultBrandSalary,
      side: 'DR',
      amount: basicAndAllow,
      memo: `Basic Salaries & Allowances (${run.month} · ${run.brand})`,
    });
  }
  if (otPay > 0) {
    lines.push({
      ledgerCode: otExpenseCode,
      side: 'DR',
      amount: otPay,
      memo: `Overtime (OT) Pay (${run.month} · ${run.brand})`,
    });
  }
  if (epfEr > 0) {
    lines.push({
      ledgerCode: epfEmployerExpenseCode,
      side: 'DR',
      amount: epfEr,
      memo: `Employer EPF 12% Contribution (${run.month})`,
    });
  }
  if (etfEr > 0) {
    lines.push({
      ledgerCode: etfEmployerExpenseCode,
      side: 'DR',
      amount: etfEr,
      memo: `Employer ETF 3% Contribution (${run.month})`,
    });
  }

  const totalEpfPayable = roundMoney(epfEmp + epfEr);
  if (totalEpfPayable > 0) {
    lines.push({
      ledgerCode: epfPayableCode,
      side: 'CR',
      amount: totalEpfPayable,
      memo: `EPF Payable (8% Employee + 12% Employer · ${run.month})`,
    });
  }
  if (etfEr > 0) {
    lines.push({
      ledgerCode: etfPayableCode,
      side: 'CR',
      amount: etfEr,
      memo: `ETF Payable (3% Employer · ${run.month})`,
    });
  }
  if (advDed > 0) {
    lines.push({
      ledgerCode: staffAdvanceCode,
      side: 'CR',
      amount: advDed,
      memo: `Staff Salary Advance Recovery (${run.month})`,
    });
  }

  const totalDr = roundMoney(basicAndAllow + otPay + epfEr + etfEr);
  const crBeforeNet = roundMoney(totalEpfPayable + etfEr + advDed);
  const expectedNet = roundMoney(totalDr - crBeforeNet);
  if (Math.abs(expectedNet - netPay) > 0 && Math.abs(expectedNet - netPay) <= 0.05) {
    netPay = expectedNet;
  }

  if (netPay > 0) {
    lines.push({
      ledgerCode: netSettlementCode,
      side: 'CR',
      amount: netPay,
      memo:
        mode === 'accrued_payable'
          ? `Net Salaries Payable Accrued (${run.month} · ${run.brand})`
          : `Net Salary Bank/Cash Disbursement (${run.month} · ${run.brand})`,
    });
  } else if (totalDr > crBeforeNet) {
    // Handle edge case where rounding left residual credit needed
    lines.push({
      ledgerCode: netSettlementCode,
      side: 'CR',
      amount: roundMoney(totalDr - crBeforeNet),
      memo: `Net Salary Rounding Settlement (${run.month})`,
    });
  }

  const check = validateBalancedSplits(lines);
  return {
    splitLines: lines,
    totalDebit: check.totalDebits,
    totalCredit: check.totalCredits,
    salaryExpenseCode: defaultBrandSalary,
    otExpenseCode,
    epfEmployerExpenseCode,
    etfEmployerExpenseCode,
    epfPayableCode,
    etfPayableCode,
    staffAdvanceCode,
    netSettlementCode,
  };
}

export interface ReconciliationSummary {
  openingBalance: number;
  bookBalance: number;
  clearedBalance: number;
  statementBalance: number;
  variance: number;
  canFinish: boolean;
  unclearedSales: SaleRecord[];
  unclearedExpenses: ExpenseRecord[];
  tickedCount: number;
}

export function getRecordAccountMovement(
  lines: SplitAllocationLine[],
  accountCode: string
): number {
  let net = 0;
  for (const ln of lines) {
    if (ln.ledgerCode !== accountCode) continue;
    net = roundMoney(net + (ln.side === 'DR' ? Number(ln.amount) || 0 : -(Number(ln.amount) || 0)));
  }
  return net;
}

export function computeReconciliationSummary(
  accountCode: string,
  computedLedgers: ComputedLedger[],
  sales: SaleRecord[],
  expenses: ExpenseRecord[],
  journals: JournalEntry[],
  statementBalance: number
): ReconciliationSummary {
  const ledger = computedLedgers.find((l) => l.code === accountCode);
  const openingBalance = ledger ? ledger.openingBalance : 0;
  const bookBalance = ledger ? ledger.balance : 0;

  const accountSales = sales.filter((s) =>
    getSalePostingLines(s).some((ln) => ln.ledgerCode === accountCode)
  );
  const accountExpenses = expenses.filter((e) =>
    getExpensePostingLines(e).some((ln) => ln.ledgerCode === accountCode)
  );

  let journalNet = 0;
  for (const j of journals) {
    journalNet = roundMoney(journalNet + getRecordAccountMovement(getJournalPostingLines(j), accountCode));
  }

  const clearedSalesNet = accountSales
    .filter((s) => s.reconciled === 1 || s.reconciled === 2)
    .reduce((acc, s) => roundMoney(acc + getRecordAccountMovement(getSalePostingLines(s), accountCode)), 0);
  const clearedExpensesNet = accountExpenses
    .filter((e) => e.reconciled === 1 || e.reconciled === 2)
    .reduce((acc, e) => roundMoney(acc + getRecordAccountMovement(getExpensePostingLines(e), accountCode)), 0);

  const clearedBalance = roundMoney(
    openingBalance + journalNet + clearedSalesNet + clearedExpensesNet
  );
  const safeStatement = Number.isFinite(statementBalance) ? statementBalance : 0;
  const variance = roundMoney(safeStatement - clearedBalance);

  const unclearedSales = accountSales.filter((s) => s.reconciled !== 2);
  const unclearedExpenses = accountExpenses.filter((e) => e.reconciled !== 2);
  const tickedCount =
    unclearedSales.filter((s) => s.reconciled === 1).length +
    unclearedExpenses.filter((e) => e.reconciled === 1).length;

  return {
    openingBalance,
    bookBalance,
    clearedBalance,
    statementBalance: safeStatement,
    variance,
    canFinish: Math.abs(variance) < 0.01 && tickedCount > 0,
    unclearedSales,
    unclearedExpenses,
    tickedCount,
  };
}

export interface MonthlyCashFlowPoint {
  month: string;
  label: string;
  revenue: number;
  expenses: number;
  net: number;
}

export function computeMonthlyCashFlow(
  sales: SaleRecord[],
  expenses: ExpenseRecord[],
  journals: JournalEntry[] = [],
  ledgers: LedgerAccount[] = []
): MonthlyCashFlowPoint[] {
  const buckets = new Map<string, { revenue: number; expenses: number }>();

  if (ledgers.length > 0) {
    const ledgerByCode = new Map(ledgers.map((l) => [l.code, l]));
    const applyLine = (date: string, code: string, side: 'DR' | 'CR', amt: number) => {
      const key = (date || '').slice(0, 7);
      if (!key) return;
      const cat = ledgerByCode.get(code)?.category;
      const isInc = cat === 'Income' || (!cat && code.startsWith('4'));
      const isExp = cat === 'Expense' || (!cat && (code.startsWith('5') || code.startsWith('6')));
      if (!isInc && !isExp) return;
      const prev = buckets.get(key) || { revenue: 0, expenses: 0 };
      if (isInc) {
        prev.revenue = roundMoney(prev.revenue + (side === 'CR' ? amt : -amt));
      } else if (isExp) {
        prev.expenses = roundMoney(prev.expenses + (side === 'DR' ? amt : -amt));
      }
      buckets.set(key, prev);
    };

    for (const s of sales) {
      for (const ln of getSalePostingLines(s)) {
        applyLine(s.date, ln.ledgerCode, ln.side, Number(ln.amount) || 0);
      }
    }
    for (const e of expenses) {
      for (const ln of getExpensePostingLines(e)) {
        applyLine(e.date, ln.ledgerCode, ln.side, Number(ln.amount) || 0);
      }
    }
    for (const j of journals) {
      for (const ln of getJournalPostingLines(j)) {
        applyLine(j.date, ln.ledgerCode, ln.side, Number(ln.amount) || 0);
      }
    }
  } else {
    for (const s of sales) {
      if (s.entryType === 'payment' || s.entryType === 'client_advance') continue;
      const key = (s.date || '').slice(0, 7);
      if (!key) continue;
      const prev = buckets.get(key) || { revenue: 0, expenses: 0 };
      prev.revenue = roundMoney(prev.revenue + s.amount);
      buckets.set(key, prev);
    }

    for (const e of expenses) {
      if (
        e.entryType === 'bill_payment' ||
        e.entryType === 'vendor_advance' ||
        e.entryType === 'staff_advance'
      ) {
        continue;
      }
      const key = (e.date || '').slice(0, 7);
      if (!key) continue;
      const prev = buckets.get(key) || { revenue: 0, expenses: 0 };
      prev.expenses = roundMoney(prev.expenses + e.amount);
      buckets.set(key, prev);
    }
  }

  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  return Array.from(buckets.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-6)
    .map(([month, val]) => {
      const [yr, mo] = month.split('-');
      const moIdx = parseInt(mo, 10) - 1;
      const label = moIdx >= 0 && moIdx < 12 ? `${monthNames[moIdx]} ${yr.slice(2)}` : month;
      return {
        month,
        label,
        revenue: val.revenue,
        expenses: val.expenses,
        net: roundMoney(val.revenue - val.expenses),
      };
    });
}

export function isBrandAllowed(user: UserProfile | null, brand: string): boolean {
  if (!user) return false;
  if (user.brandAccess.includes('All Brands')) return true;
  if (brand === 'All Brands') return true;
  return user.brandAccess
    .split(',')
    .map((s) => s.trim())
    .includes(brand);
}

export function getAllowedBrands(user: UserProfile | null, allBrands: BrandName[]): BrandName[] {
  if (!user) return [];
  if (user.brandAccess.includes('All Brands')) return allBrands;
  const set = new Set(user.brandAccess.split(',').map((s) => s.trim()));
  return allBrands.filter((b) => set.has(b));
}

export function hasModulePermission(user: UserProfile | null, moduleId: ModuleId): boolean {
  if (!user) return false;
  if (user.role === 'admin') return true;
  return user.permissions
    .split(',')
    .map((s) => s.trim())
    .includes(moduleId);
}

export function buildCSVContent(headers: string[], rows: (string | number | undefined)[][]): string {
  const escapeCell = (val: string | number | undefined) => {
    const str = String(val ?? '').replace(/\r?\n/g, ' ').trim();
    return `"${str.replace(/"/g, '""')}"`;
  };
  const lines = [
    headers.map(escapeCell).join(','),
    ...rows.map((r) => r.map(escapeCell).join(',')),
  ];
  return lines.join('\n');
}

export function downloadCSV(headers: string[], rows: (string | number | undefined)[][], filename: string): void {
  const csv = buildCSVContent(headers, rows);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

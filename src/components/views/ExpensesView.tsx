import { useState } from 'react';
import { BellRing, CalendarClock, CheckCircle2, Download, FileDown, Layers, Pencil, Plus, Printer, Search, Trash2, X } from 'lucide-react';
import type {
  BrandDefinition,
  BrandName,
  ComputedLedger,
  EmployeeRecord,
  ErpSettings,
  ExpenseCategory,
  ExpenseEntryType,
  ExpenseRecord,
  ModuleId,
  PaymentMethod,
  RecurringFrequency,
  RecurringObligation,
  SplitAllocationLine,
  VendorRecord,
} from '../../types/erp';
import { EXPENSE_CATEGORIES, PAYMENT_METHODS } from '../../types/erp';
import {
  daysBetween,
  downloadCSV,
  formatLKR,
  getAllExpenseTransactionTypes,
  getReconcilableLedgers,
  getTodayISO,
  resolveAccountingLinks,
  resolveAutoExpenseLedgers,
  validateBalancedSplits,
} from '../../utils/accounting';
import { downloadVoucherDocument } from '../../utils/documentDownload';
import { SplitLinesEditor } from '../SplitLinesEditor';

interface ExpensesViewProps {
  expenses: ExpenseRecord[];
  recurringBills: RecurringObligation[];
  vendors: VendorRecord[];
  employees: EmployeeRecord[];
  ledgers: ComputedLedger[];
  brands?: BrandDefinition[];
  allowedBrands: BrandName[];
  settings?: ErpSettings;
  onNavigate?: (tab: ModuleId) => void;
  onSaveExpense: (
    input: Omit<ExpenseRecord, 'id' | 'ownerId' | 'reconciled' | 'creatorName'> & { id?: string }
  ) => Promise<void>;
  onDeleteExpense: (id: string) => void;
  onPrintExpense: (expense: ExpenseRecord) => void;
  onSaveRecurringBill: (
    input: Omit<RecurringObligation, 'id' | 'ownerId'> & { id?: string }
  ) => Promise<void>;
  onDeleteRecurringBill: (id: string) => void;
  onPayRecurringBill: (bill: RecurringObligation) => Promise<void>;
}

export function ExpensesView({
  expenses,
  recurringBills,
  vendors,
  employees,
  ledgers,
  brands = [],
  allowedBrands,
  settings,
  onNavigate,
  onSaveExpense,
  onDeleteExpense,
  onPrintExpense,
  onSaveRecurringBill,
  onDeleteRecurringBill,
  onPayRecurringBill,
}: ExpensesViewProps) {
  const [activeSubTab, setActiveSubTab] = useState<'expenses' | 'recurring'>('expenses');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | ExpenseCategory>('ALL');
  const [typeFilter, setTypeFilter] = useState<'ALL' | ExpenseEntryType>('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ExpenseRecord | null>(null);

  const links = resolveAccountingLinks(settings, ledgers);
  const expenseTypeOptions = getAllExpenseTransactionTypes(settings);
  const bankLedgers = getReconcilableLedgers(ledgers, settings);
  const defaultBank = links.defaultBankCode || bankLedgers[0]?.code || '1010';
  const defaultBrandName = allowedBrands[0] || 'BizFin corporate';

  const getBrandDefaults = (brandName: string) => {
    const b = brands.find((item) => item.name === brandName);
    return {
      bank: b?.defaultBankLedger || defaultBank,
      expense: b?.defaultExpenseLedger || '6040',
    };
  };

  const isRecommendedDr = (l: ComputedLedger) =>
    l.category === 'Expense' || l.category === 'Asset' || l.category === 'Liability';
  const isRecommendedCr = (l: ComputedLedger) =>
    l.category === 'Asset' || l.category === 'Liability';
  const expenseOnlyLedgers = ledgers.filter((l) => l.category === 'Expense');

  const [entryType, setEntryType] = useState<ExpenseEntryType>('expense');
  const [title, setTitle] = useState('');
  const [vendor, setVendor] = useState('');
  const [brand, setBrand] = useState<BrandName>(defaultBrandName);
  const [category, setCategory] = useState<ExpenseCategory>('Operational');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(() => getTodayISO());
  const [dueDate, setDueDate] = useState('');
  const [billRef, setBillRef] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('Bank Transfer');
  const [ledgerCode, setLedgerCode] = useState('6040');
  const [account, setAccount] = useState(defaultBank);
  const [expSearch, setExpSearch] = useState('');
  const [paySearch, setPaySearch] = useState('');
  const [splitMode, setSplitMode] = useState(false);
  const [splitLines, setSplitLines] = useState<SplitAllocationLine[]>([]);
  const [formError, setFormError] = useState<string | null>(null);

  // Fixed Recurring Payment Modal State
  const [recModalOpen, setRecModalOpen] = useState(false);
  const [recEditing, setRecEditing] = useState<RecurringObligation | null>(null);
  const [recTitle, setRecTitle] = useState('');
  const [recVendor, setRecVendor] = useState('');
  const [recBrand, setRecBrand] = useState<BrandName>('All Brands');
  const [recCategory, setRecCategory] = useState<ExpenseCategory>('Software & IT');
  const [recAmount, setRecAmount] = useState('');
  const [recLedgerCode, setRecLedgerCode] = useState('6030');
  const [recPayAccount, setRecPayAccount] = useState(defaultBank);
  const [recFrequency, setRecFrequency] = useState<RecurringFrequency>('Monthly');
  const [recDueDay, setRecDueDay] = useState('25');
  const [recNotifyDays, setRecNotifyDays] = useState('7');
  const [recNextDue, setRecNextDue] = useState(() => getTodayISO());
  const [recNotes, setRecNotes] = useState('');

  const applyAutoMapping = (
    nextType: ExpenseEntryType,
    targetBrand = brand,
    bank?: string,
    exp?: string
  ) => {
    const bDefs = getBrandDefaults(targetBrand);
    const mapped = resolveAutoExpenseLedgers(nextType, {
      bankAccountCode: bank || bDefs.bank,
      expenseLedgerCode: exp || bDefs.expense,
      settings,
      ledgers,
    });
    setLedgerCode(mapped.ledgerCode);
    setAccount(mapped.account);
  };

  const filtered = expenses.filter((e) => {
    const q = search.toLowerCase();
    const matchQ =
      e.title.toLowerCase().includes(q) ||
      (e.vendor || '').toLowerCase().includes(q) ||
      e.id.toLowerCase().includes(q) ||
      e.brand.toLowerCase().includes(q);
    const matchCat = categoryFilter === 'ALL' || e.category === categoryFilter;
    const matchType = typeFilter === 'ALL' || (e.entryType || 'expense') === typeFilter;
    return matchQ && matchCat && matchType;
  });

  const openCreate = () => {
    const startBrand = allowedBrands[0] || 'BizFin corporate';
    setEditing(null);
    setEntryType('expense');
    setTitle('');
    setVendor('');
    setBrand(startBrand);
    setCategory('Operational');
    setAmount('');
    setDate(getTodayISO());
    setDueDate('');
    setBillRef('');
    setMethod('Bank Transfer');
    applyAutoMapping('expense', startBrand);
    setExpSearch('');
    setPaySearch('');
    setSplitMode(false);
    setSplitLines([]);
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (e: ExpenseRecord) => {
    setEditing(e);
    setEntryType(e.entryType || 'expense');
    setTitle(e.title);
    setVendor(e.vendor || '');
    setBrand(e.brand);
    setCategory(e.category);
    setAmount(String(e.amount));
    setDate(e.date);
    setDueDate(e.dueDate || '');
    setBillRef(e.billRef || '');
    setMethod(e.method);
    setLedgerCode(e.ledgerCode);
    setAccount(e.account);
    setExpSearch('');
    setPaySearch('');
    const hasSplits = Boolean(e.splitLines && e.splitLines.length >= 2);
    setSplitMode(hasSplits);
    setSplitLines(hasSplits ? e.splitLines! : []);
    setFormError(null);
    setModalOpen(true);
  };

  const toggleSplitMode = (enabled: boolean) => {
    setSplitMode(enabled);
    setFormError(null);
    if (enabled && splitLines.length < 2) {
      const amt = parseFloat(amount) || 0;
      setSplitLines([
        { ledgerCode: ledgerCode || '6040', side: 'DR', amount: amt },
        { ledgerCode: account || '1010', side: 'CR', amount: amt },
      ]);
    }
  };

  const handleSubmit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setFormError(null);
    if (!title.trim()) {
      setFormError('Expense title is required.');
      return;
    }

    if (splitMode) {
      const check = validateBalancedSplits(splitLines);
      if (!check.isBalanced) {
        setFormError(
          `Split accounts must balance (DR ${formatLKR(check.totalDr)} vs CR ${formatLKR(check.totalCr)}).`
        );
        return;
      }
      const firstDr = splitLines.find((l) => l.side === 'DR')?.ledgerCode || ledgerCode;
      const firstCr = splitLines.find((l) => l.side === 'CR')?.ledgerCode || account;
      await onSaveExpense({
        id: editing?.id,
        entryType,
        title,
        vendor,
        brand,
        category,
        amount: check.totalDr,
        account: firstCr,
        ledgerCode: firstDr,
        method,
        billRef,
        date,
        dueDate,
        splitLines,
      });
      setModalOpen(false);
      return;
    }

    const numeric = parseFloat(amount);
    if (!Number.isFinite(numeric) || numeric <= 0 || !ledgerCode || !account) {
      setFormError('Enter a positive amount and select DR / CR ledgers.');
      return;
    }
    if (ledgerCode === account) {
      setFormError('Debit and Credit ledgers cannot be the same account.');
      return;
    }
    await onSaveExpense({
      id: editing?.id,
      entryType,
      title,
      vendor,
      brand,
      category,
      amount: numeric,
      account,
      ledgerCode,
      method,
      billRef,
      date,
      dueDate,
      splitLines: undefined,
    });
    setModalOpen(false);
  };

  const openPayBill = (bill: ExpenseRecord) => {
    setEditing(null);
    setEntryType('bill_payment');
    setTitle(`Settlement of ${bill.id}: ${bill.title}`.slice(0, 180));
    setVendor(bill.vendor || '');
    setBrand(bill.brand);
    setCategory(bill.category);
    setAmount(String(bill.amount));
    applyAutoMapping('bill_payment', bill.brand);
    setMethod('Bank Transfer');
    setBillRef(bill.id);
    setDate(getTodayISO());
    setDueDate('');
    setSplitMode(false);
    setSplitLines([]);
    setFormError(null);
    setModalOpen(true);
  };

  const openCreateRecurring = () => {
    setRecEditing(null);
    setRecTitle('');
    setRecVendor('');
    setRecBrand('All Brands');
    setRecCategory('Software & IT');
    setRecAmount('');
    setRecLedgerCode('6030');
    setRecPayAccount(defaultBank);
    setRecFrequency('Monthly');
    setRecDueDay('25');
    setRecNotifyDays('7');
    setRecNextDue(getTodayISO());
    setRecNotes('');
    setRecModalOpen(true);
  };

  const openEditRecurring = (rb: RecurringObligation) => {
    setRecEditing(rb);
    setRecTitle(rb.title);
    setRecVendor(rb.vendor || '');
    setRecBrand(rb.brand);
    setRecCategory(rb.category);
    setRecAmount(String(rb.amount));
    setRecLedgerCode(rb.ledgerCode);
    setRecPayAccount(rb.payAccount);
    setRecFrequency(rb.frequency);
    setRecDueDay(String(rb.dueDayOfMonth));
    setRecNotifyDays(String(rb.notifyDaysBefore));
    setRecNextDue(rb.nextDueDate);
    setRecNotes(rb.notes || '');
    setRecModalOpen(true);
  };

  const handleSaveRecurringSubmit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    const numeric = parseFloat(recAmount);
    if (!recTitle.trim() || !Number.isFinite(numeric) || numeric <= 0) return;
    await onSaveRecurringBill({
      id: recEditing?.id,
      title: recTitle,
      vendor: recVendor,
      brand: recBrand,
      category: recCategory,
      amount: numeric,
      ledgerCode: recLedgerCode,
      payAccount: recPayAccount,
      frequency: recFrequency,
      dueDayOfMonth: parseInt(recDueDay, 10) || 25,
      notifyDaysBefore: parseInt(recNotifyDays, 10) || 7,
      nextDueDate: recNextDue,
      isActive: recEditing ? recEditing.isActive : true,
      notes: recNotes,
    });
    setRecModalOpen(false);
  };

  const handleExport = () => {
    downloadCSV(
      [
        'Voucher Ref',
        'Type',
        'Date',
        'Due Date',
        'Brand',
        'Title',
        'Vendor',
        'Category',
        'DR Account',
        'CR Account',
        'Amount (LKR)',
      ],
      filtered.map((e) => [
        e.id,
        e.entryType || 'expense',
        e.date,
        e.dueDate || '',
        e.brand,
        e.title,
        e.vendor || '',
        e.category,
        e.ledgerCode,
        e.account,
        e.amount,
      ]),
      '360management_Expenses_Bills'
    );
  };

  const drMatches = ledgers.filter(
    (l) =>
      l.name.toLowerCase().includes(expSearch.toLowerCase()) ||
      l.code.toLowerCase().includes(expSearch.toLowerCase())
  );
  const recommendedDrLedgers = drMatches.filter(isRecommendedDr);
  const otherDrLedgers = drMatches.filter((l) => !isRecommendedDr(l));

  const crMatches = ledgers.filter(
    (l) =>
      l.name.toLowerCase().includes(paySearch.toLowerCase()) ||
      l.code.toLowerCase().includes(paySearch.toLowerCase())
  );
  const recommendedCrLedgers = crMatches.filter(isRecommendedCr);
  const otherCrLedgers = crMatches.filter((l) => !isRecommendedCr(l));

  const activeTypeMeta = expenseTypeOptions.find((t) => t.id === entryType);
  const today = getTodayISO();

  return (
    <div className="space-y-5">
      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center gap-2 bg-white border border-slate-200 rounded-xl p-2">
        <button
          type="button"
          onClick={() => setActiveSubTab('expenses')}
          className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
            activeSubTab === 'expenses'
              ? 'bg-brand-600 text-white'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          Expenses, Bills &amp; Outward Advances ({expenses.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveSubTab('recurring')}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
            activeSubTab === 'recurring'
              ? 'bg-brand-600 text-white'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <BellRing className="w-3.5 h-3.5" />
          Fixed Recurring Payments &amp; Alerts ({recurringBills.length})
        </button>
      </div>

      {activeSubTab === 'expenses' && (
        <>
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 flex-1">
              <div className="relative flex-1 max-w-sm">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" aria-hidden="true" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search expenses, vendors, advances..."
                  aria-label="Search expenses"
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg pl-9 pr-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-brand-600"
                />
              </div>
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as 'ALL' | ExpenseEntryType)}
                aria-label="Filter by transaction type"
                className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-semibold text-slate-800"
              >
                <option value="ALL">All Types</option>
                {expenseTypeOptions.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value as 'ALL' | ExpenseCategory)}
                aria-label="Filter expenses by category"
                className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-semibold text-slate-800"
              >
                <option value="ALL">All Categories</option>
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={handleExport}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
              <button
                type="button"
                onClick={openCreate}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Record Expense / Advance / Bill
              </button>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4 font-semibold">Voucher &amp; Type</th>
                    <th className="py-3 px-4 font-semibold">Title, Payee &amp; Brand</th>
                    <th className="py-3 px-4 font-semibold">Category</th>
                    <th className="py-3 px-4 font-semibold">Double-Entry Ledgers</th>
                    <th className="py-3 px-4 font-semibold text-right">Amount (LKR)</th>
                    <th className="py-3 px-4 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((e) => {
                    const drName = ledgers.find((l) => l.code === e.ledgerCode)?.name || e.ledgerCode;
                    const crName = ledgers.find((l) => l.code === e.account)?.name || e.account;
                    const typeInfo = expenseTypeOptions.find((t) => t.id === (e.entryType || 'expense'));
                    return (
                      <tr key={e.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4">
                          <div className="font-mono font-semibold text-slate-900">{e.id}</div>
                          <div className="text-[11px] text-slate-500">
                            {typeInfo?.label || 'Expense'} · <span className="font-mono">{e.date}</span>
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">{e.title}</div>
                          <div className="text-[11px] text-slate-500">
                            {e.brand}
                            {e.vendor ? ` · ${e.vendor}` : ''}
                            {e.dueDate ? ` · Due ${e.dueDate}` : ''}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-slate-700 font-medium">
                          {e.category}
                        </td>
                        <td className="py-3 px-4 text-[11px]">
                          {e.splitLines && e.splitLines.length > 0 ? (
                            <div className="space-y-0.5">
                              <div className="text-[10px] font-semibold text-brand-600">
                                Split Posting ({e.splitLines.length} lines)
                              </div>
                              {e.splitLines.slice(0, 3).map((sl, idx) => (
                                <div key={idx} className="truncate max-w-[230px]">
                                  <span className={`font-mono font-bold ${sl.side === 'DR' ? 'text-red-600' : 'text-slate-500'}`}>
                                    {sl.side}
                                  </span>{' '}
                                  <span className="text-slate-700">
                                    {sl.ledgerCode} · {formatLKR(sl.amount)}
                                  </span>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <>
                              <div>
                                <span className="font-mono font-bold text-red-600">DR</span>{' '}
                                <span className="text-slate-700">
                                  {e.ledgerCode} {drName}
                                </span>
                              </div>
                              <div>
                                <span className="font-mono font-bold text-slate-500">CR</span>{' '}
                                <span className="text-slate-700">
                                  {e.account} {crName}
                                </span>
                              </div>
                            </>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="font-mono tabular-nums font-bold text-red-600">
                            -{formatLKR(e.amount)}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {e.method}
                            {e.reconciled === 2 ? ' · Reconciled' : ''}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          {e.entryType === 'bill' && (
                            <button
                              type="button"
                              onClick={() => openPayBill(e)}
                              aria-label={`Pay vendor bill ${e.id}`}
                              title="Pay Vendor Bill (DR A/P / CR Bank)"
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-red-50 hover:bg-brand-600 text-brand-700 hover:text-white border border-red-200 text-[11px] font-semibold mr-1.5 transition-colors cursor-pointer"
                            >
                              <CheckCircle2 className="w-3 h-3" />
                              <span>Pay Bill</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void downloadVoucherDocument({ type: 'expense', record: e }, ledgers, settings)}
                            aria-label={`Download voucher ${e.id}`}
                            title="Download Payment Voucher"
                            className="p-1.5 rounded-lg text-slate-500 hover:text-emerald-600 hover:bg-slate-100 mr-1 cursor-pointer"
                          >
                            <FileDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onPrintExpense(e)}
                            aria-label={`Print voucher ${e.id}`}
                            title="Print / Preview"
                            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 mr-1 cursor-pointer"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(e)}
                            aria-label={`Edit expense ${e.id}`}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-brand-600 hover:bg-slate-100 mr-1 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteExpense(e.id)}
                            aria-label={`Delete expense ${e.id}`}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-red-600 hover:bg-slate-100 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                  {filtered.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-slate-400">
                        No expenses, vendor bills, or advances recorded.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {activeSubTab === 'recurring' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Fixed Recurring Payment Schedules &amp; Early Alerts
              </h2>
              <p className="text-xs text-slate-500">
                Configure monthly email hosting, rent, payroll statutory dates, and custom lead-day reminders before due date.
              </p>
            </div>
            <button
              type="button"
              onClick={openCreateRecurring}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold cursor-pointer shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Fixed Payment Schedule
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {recurringBills.map((rb) => {
              const daysLeft = daysBetween(today, rb.nextDueDate);
              const isAlertActive = rb.isActive && daysLeft <= rb.notifyDaysBefore;
              return (
                <article
                  key={rb.id}
                  className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="text-sm font-bold text-slate-900 truncate">{rb.title}</h3>
                        <div className="text-[11px] text-slate-500 truncate">
                          {rb.brand} · {rb.vendor || rb.category}
                        </div>
                      </div>
                      <span
                        className={`text-[11px] font-mono font-bold whitespace-nowrap ${
                          daysLeft < 0
                            ? 'text-red-600'
                            : isAlertActive
                            ? 'text-amber-600'
                            : 'text-emerald-600'
                        }`}
                      >
                        {daysLeft < 0
                          ? `${Math.abs(daysLeft)}d overdue`
                          : daysLeft === 0
                          ? 'Due today'
                          : `${daysLeft}d left`}
                      </span>
                    </div>

                    <div className="text-lg font-mono font-bold tabular-nums text-slate-900 pt-1">
                      {formatLKR(rb.amount)}
                    </div>

                    <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
                      <CalendarClock className="w-3.5 h-3.5 text-brand-600" />
                      <span>
                        {rb.frequency} · Next Due: <strong className="font-mono text-slate-700">{rb.nextDueDate}</strong>
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Alert window: <strong>{rb.notifyDaysBefore} days before</strong> · DR {rb.ledgerCode} / CR {rb.payAccount}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditRecurring(rb)}
                        aria-label={`Edit fixed payment ${rb.title}`}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-brand-600 hover:bg-slate-100 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteRecurringBill(rb.id)}
                        aria-label={`Delete fixed payment ${rb.title}`}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-red-600 hover:bg-slate-100 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => onPayRecurringBill(rb)}
                      className="px-3 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold cursor-pointer"
                    >
                      Pay &amp; Advance Cycle
                    </button>
                  </div>
                </article>
              );
            })}
            {recurringBills.length === 0 && (
              <div className="md:col-span-2 xl:col-span-3 py-10 text-center text-xs text-slate-400 bg-white border border-slate-200 rounded-xl">
                No recurring fixed payment obligations configured.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Expense / Bill / Outward Advance Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="expense-modal-title"
          className="fixed inset-0 z-50 bg-slate-900/35 backdrop-blur-[1px] flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg overflow-hidden max-h-[90vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 id="expense-modal-title" className="text-sm font-bold text-slate-900">
                {editing ? 'Edit Expense / Advance Record' : 'Record Expense, Vendor Bill or Advance Paid'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close expense form"
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              {formError && (
                <div role="alert" className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                  {formError}
                </div>
              )}

              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label htmlFor="expEntryType" className="block text-xs font-semibold text-slate-600">
                    Transaction Type (Auto-Suggested DR / CR)
                  </label>
                  {onNavigate && (
                    <button
                      type="button"
                      onClick={() => {
                        setModalOpen(false);
                        onNavigate('settings');
                      }}
                      className="text-[11px] font-semibold text-brand-600 hover:underline cursor-pointer"
                    >
                      Customize Types &amp; Default Accounts
                    </button>
                  )}
                </div>
                <select
                  id="expEntryType"
                  value={entryType}
                  onChange={(e) => {
                    const nextType = e.target.value as ExpenseEntryType;
                    setEntryType(nextType);
                    applyAutoMapping(nextType, brand);
                  }}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-semibold text-slate-900"
                >
                  {expenseTypeOptions.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
                {activeTypeMeta && (
                  <div className="mt-1.5 text-[11px] font-mono text-amber-700 bg-amber-50 px-2.5 py-1.5 rounded-lg border border-amber-200">
                    Suggested: {activeTypeMeta.hint} (You can customize DR/CR ledgers below)
                  </div>
                )}
              </div>

              <div>
                <label htmlFor="expTitleInput" className="block text-xs font-semibold text-slate-600 mb-1">
                  Title / Description
                </label>
                <input
                  id="expTitleInput"
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Subcontractor Advance or Monthly Email Hosting"
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="expVendorInput" className="block text-xs font-semibold text-slate-600 mb-1">
                    Vendor / Staff Payee
                  </label>
                  <input
                    id="expVendorInput"
                    list="exp-payee-list"
                    type="text"
                    value={vendor}
                    onChange={(e) => setVendor(e.target.value)}
                    placeholder="Select or type payee"
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  />
                  <datalist id="exp-payee-list">
                    {vendors.map((v) => (
                      <option key={v.id} value={v.name} />
                    ))}
                    {employees.slice(0, 40).map((emp) => (
                      <option key={emp.id} value={`${emp.name} (${emp.empNo})`} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label htmlFor="expDateInput" className="block text-xs font-semibold text-slate-600 mb-1">
                    Date
                  </label>
                  <input
                    id="expDateInput"
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="expDueDateInput" className="block text-xs font-semibold text-slate-600 mb-1">
                    Due Date (Optional)
                  </label>
                  <input
                    id="expDueDateInput"
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="expBrandInput" className="block text-xs font-semibold text-slate-600 mb-1">
                    Brand
                  </label>
                  <select
                    id="expBrandInput"
                    value={brand}
                    onChange={(e) => {
                      const nextBrand = e.target.value as BrandName;
                      setBrand(nextBrand);
                      if (!editing) {
                        applyAutoMapping(entryType, nextBrand);
                      }
                    }}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  >
                    <option value="All Brands">All Brands</option>
                    {allowedBrands.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="expCatInput" className="block text-xs font-semibold text-slate-600 mb-1">
                    Category
                  </label>
                  <select
                    id="expCatInput"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  >
                    {EXPENSE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-between rounded-lg bg-slate-100 px-3 py-2 border border-slate-200">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                  <Layers className="w-3.5 h-3.5 text-brand-600" />
                  <span>Account Allocation Mode</span>
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-brand-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={splitMode}
                    onChange={(e) => toggleSplitMode(e.target.checked)}
                    className="w-4 h-4 accent-brand-600"
                  />
                  <span>Split Across Multiple Accounts</span>
                </label>
              </div>

              {!splitMode ? (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label htmlFor="expAmountInput" className="block text-xs font-semibold text-slate-600 mb-1">
                        Amount (LKR)
                      </label>
                      <input
                        id="expAmountInput"
                        type="number"
                        step="0.01"
                        min="0.01"
                        required
                        value={amount}
                        onChange={(e) => setAmount(e.target.value)}
                        placeholder="0.00"
                        className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-mono text-slate-900"
                      />
                    </div>
                    <div>
                      <label htmlFor="expMethodInput" className="block text-xs font-semibold text-slate-600 mb-1">
                        Method
                      </label>
                      <select
                        id="expMethodInput"
                        value={method}
                        onChange={(e) => setMethod(e.target.value as PaymentMethod)}
                        className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                      >
                        {PAYMENT_METHODS.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="expBillRefInput" className="block text-xs font-semibold text-slate-600 mb-1">
                        Bill / Voucher Ref
                      </label>
                      <input
                        id="expBillRefInput"
                        type="text"
                        value={billRef}
                        onChange={(e) => setBillRef(e.target.value)}
                        className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-mono text-slate-900"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="expLedgerInput" className="block text-xs font-semibold text-slate-600 mb-1">
                      Debit Ledger (DR — Auto-Suggested, Editable to Any Account)
                    </label>
                    <input
                      type="text"
                      value={expSearch}
                      onChange={(e) => setExpSearch(e.target.value)}
                      placeholder="Filter debit ledgers..."
                      aria-label="Filter debit ledgers"
                      className="w-full bg-white border border-slate-200 border-b-0 rounded-t-lg px-3 py-1.5 text-xs text-slate-900 focus:outline-none"
                    />
                    <select
                      id="expLedgerInput"
                      required
                      value={ledgerCode}
                      onChange={(e) => setLedgerCode(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-b-lg px-3 py-2 text-xs text-slate-900"
                    >
                      {recommendedDrLedgers.length > 0 && (
                        <optgroup label="Recommended Ledgers">
                          {recommendedDrLedgers.map((l) => (
                            <option key={l.code} value={l.code}>
                              {l.code} — {l.name} ({l.category})
                            </option>
                          ))}
                        </optgroup>
                      )}
                      {otherDrLedgers.length > 0 && (
                        <optgroup label="All Chart of Accounts">
                          {otherDrLedgers.map((l) => (
                            <option key={l.code} value={l.code}>
                              {l.code} — {l.name} ({l.category})
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="expPayAccInput" className="block text-xs font-semibold text-slate-600 mb-1">
                      Credit Ledger (CR — Auto-Suggested, Editable to Any Account)
                    </label>
                    <input
                      type="text"
                      value={paySearch}
                      onChange={(e) => setPaySearch(e.target.value)}
                      placeholder="Filter credit ledgers..."
                      aria-label="Filter credit ledgers"
                      className="w-full bg-white border border-slate-200 border-b-0 rounded-t-lg px-3 py-1.5 text-xs text-slate-900 focus:outline-none"
                    />
                    <select
                      id="expPayAccInput"
                      required
                      value={account}
                      onChange={(e) => setAccount(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-b-lg px-3 py-2 text-xs text-slate-900"
                    >
                      {recommendedCrLedgers.length > 0 && (
                        <optgroup label="Recommended Ledgers">
                          {recommendedCrLedgers.map((l) => (
                            <option key={l.code} value={l.code}>
                              {l.code} — {l.name} ({l.category})
                            </option>
                          ))}
                        </optgroup>
                      )}
                      {otherCrLedgers.length > 0 && (
                        <optgroup label="All Chart of Accounts">
                          {otherCrLedgers.map((l) => (
                            <option key={l.code} value={l.code}>
                              {l.code} — {l.name} ({l.category})
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                  </div>
                </>
              ) : (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="expMethodSplitInput" className="block text-xs font-semibold text-slate-600 mb-1">
                        Method
                      </label>
                      <select
                        id="expMethodSplitInput"
                        value={method}
                        onChange={(e) => setMethod(e.target.value as PaymentMethod)}
                        className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                      >
                        {PAYMENT_METHODS.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="expBillRefSplitInput" className="block text-xs font-semibold text-slate-600 mb-1">
                        Bill / Voucher Ref
                      </label>
                      <input
                        id="expBillRefSplitInput"
                        type="text"
                        value={billRef}
                        onChange={(e) => setBillRef(e.target.value)}
                        className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-mono text-slate-900"
                      />
                    </div>
                  </div>
                  <SplitLinesEditor lines={splitLines} ledgers={ledgers} onChange={setSplitLines} />
                </>
              )}

              <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg text-xs font-semibold bg-slate-100 text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-lg text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white cursor-pointer"
                >
                  Post Entry
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Fixed Recurring Payment Modal */}
      {recModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="rec-modal-title"
          className="fixed inset-0 z-50 bg-slate-900/35 backdrop-blur-[1px] flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg overflow-hidden max-h-[90vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 id="rec-modal-title" className="text-sm font-bold text-slate-900">
                {recEditing ? 'Edit Fixed Payment Schedule' : 'Add Fixed Recurring Payment & Reminder'}
              </h3>
              <button
                type="button"
                onClick={() => setRecModalOpen(false)}
                aria-label="Close recurring payment form"
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveRecurringSubmit} className="p-6 space-y-4">
              <div>
                <label htmlFor="recTitle" className="block text-xs font-semibold text-slate-600 mb-1">
                  Obligation Title
                </label>
                <input
                  id="recTitle"
                  type="text"
                  required
                  value={recTitle}
                  onChange={(e) => setRecTitle(e.target.value)}
                  placeholder="e.g. Corporate Email Hosting (Pre-Month)"
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="recVendor" className="block text-xs font-semibold text-slate-600 mb-1">
                    Vendor / Provider
                  </label>
                  <input
                    id="recVendor"
                    type="text"
                    value={recVendor}
                    onChange={(e) => setRecVendor(e.target.value)}
                    placeholder="e.g. Google Workspace"
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="recBrand" className="block text-xs font-semibold text-slate-600 mb-1">
                    Brand
                  </label>
                  <select
                    id="recBrand"
                    value={recBrand}
                    onChange={(e) => setRecBrand(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  >
                    <option value="All Brands">All Brands</option>
                    {allowedBrands.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="recAmount" className="block text-xs font-semibold text-slate-600 mb-1">
                    Fixed Amount (LKR)
                  </label>
                  <input
                    id="recAmount"
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={recAmount}
                    onChange={(e) => setRecAmount(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-mono text-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="recFreq" className="block text-xs font-semibold text-slate-600 mb-1">
                    Frequency
                  </label>
                  <select
                    id="recFreq"
                    value={recFrequency}
                    onChange={(e) => setRecFrequency(e.target.value as RecurringFrequency)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  >
                    <option value="Monthly">Monthly</option>
                    <option value="Quarterly">Quarterly</option>
                    <option value="Annual">Annual</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="recCategory" className="block text-xs font-semibold text-slate-600 mb-1">
                    Category
                  </label>
                  <select
                    id="recCategory"
                    value={recCategory}
                    onChange={(e) => setRecCategory(e.target.value as ExpenseCategory)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  >
                    {EXPENSE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="recNextDue" className="block text-xs font-semibold text-slate-600 mb-1">
                    Next Due Date
                  </label>
                  <input
                    id="recNextDue"
                    type="date"
                    required
                    value={recNextDue}
                    onChange={(e) => setRecNextDue(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="recDueDay" className="block text-xs font-semibold text-slate-600 mb-1">
                    Day of Month (1–31)
                  </label>
                  <input
                    id="recDueDay"
                    type="number"
                    min="1"
                    max="31"
                    value={recDueDay}
                    onChange={(e) => setRecDueDay(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-mono text-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="recNotifyDays" className="block text-xs font-semibold text-slate-600 mb-1">
                    Notify Days Before
                  </label>
                  <input
                    id="recNotifyDays"
                    type="number"
                    min="0"
                    max="90"
                    value={recNotifyDays}
                    onChange={(e) => setRecNotifyDays(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-mono text-slate-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="recExpLedger" className="block text-xs font-semibold text-slate-600 mb-1">
                    Debit Expense Ledger
                  </label>
                  <select
                    id="recExpLedger"
                    value={recLedgerCode}
                    onChange={(e) => setRecLedgerCode(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  >
                    {expenseOnlyLedgers.map((l) => (
                      <option key={l.code} value={l.code}>
                        {l.code} — {l.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="recPayLedger" className="block text-xs font-semibold text-slate-600 mb-1">
                    Credit Payment Account
                  </label>
                  <select
                    id="recPayLedger"
                    value={recPayAccount}
                    onChange={(e) => setRecPayAccount(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  >
                    {bankLedgers.map((l) => (
                      <option key={l.code} value={l.code}>
                        {l.code} — {l.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setRecModalOpen(false)}
                  className="px-4 py-2 rounded-lg text-xs font-semibold bg-slate-100 text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-lg text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white cursor-pointer"
                >
                  Save Schedule
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

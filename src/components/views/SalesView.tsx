import { useEffect, useState } from 'react';
import { CheckCircle2, Download, FileDown, Layers, Pencil, Plus, Printer, Search, Trash2, X } from 'lucide-react';
import type {
  BrandDefinition,
  BrandName,
  ClientRecord,
  ComputedLedger,
  ComputedTask,
  ErpSettings,
  ModuleId,
  PaymentMethod,
  SaleEntryType,
  SaleRecord,
  SplitAllocationLine,
} from '../../types/erp';
import { PAYMENT_METHODS } from '../../types/erp';
import {
  downloadCSV,
  formatLKR,
  getAllSaleTransactionTypes,
  getTodayISO,
  resolveAccountingLinks,
  resolveAutoSaleLedgers,
  validateBalancedSplits,
} from '../../utils/accounting';
import { downloadVoucherDocument } from '../../utils/documentDownload';
import { SplitLinesEditor } from '../SplitLinesEditor';

interface SalesViewProps {
  sales: SaleRecord[];
  ledgers: ComputedLedger[];
  tasks: ComputedTask[];
  clients: ClientRecord[];
  brands?: BrandDefinition[];
  allowedBrands: BrandName[];
  settings?: ErpSettings;
  prefillTask: ComputedTask | null;
  onClearPrefillTask: () => void;
  onNavigate?: (tab: ModuleId) => void;
  onSaveSale: (
    input: Omit<SaleRecord, 'id' | 'ownerId' | 'reconciled' | 'creatorName'> & { id?: string }
  ) => Promise<void>;
  onDeleteSale: (id: string) => void;
  onPrintSale: (sale: SaleRecord) => void;
}

export function SalesView({
  sales,
  ledgers,
  tasks,
  clients,
  brands = [],
  allowedBrands,
  settings,
  prefillTask,
  onClearPrefillTask,
  onNavigate,
  onSaveSale,
  onDeleteSale,
  onPrintSale,
}: SalesViewProps) {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | SaleEntryType>('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<SaleRecord | null>(null);

  const links = resolveAccountingLinks(settings, ledgers);
  const saleTypeOptions = getAllSaleTransactionTypes(settings);
  const defaultBank = links.defaultBankCode || '1010';
  const defaultBrandName = allowedBrands[0] || 'Ceynex';

  const getBrandDefaults = (brandName: string) => {
    const b = brands.find((item) => item.name === brandName);
    return {
      bank: b?.defaultBankLedger || defaultBank,
      income: b?.defaultIncomeLedger || '4010',
    };
  };

  const isRecommendedDr = (l: ComputedLedger) =>
    l.category === 'Asset' || l.category === 'Liability';
  const isRecommendedCr = (l: ComputedLedger) =>
    l.category === 'Income' || l.category === 'Asset' || l.category === 'Liability';

  const [entryType, setEntryType] = useState<SaleEntryType>('direct_sale');
  const [brand, setBrand] = useState<BrandName>(defaultBrandName);
  const [client, setClient] = useState('');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(() => getTodayISO());
  const [dueDate, setDueDate] = useState('');
  const [invoiceRef, setInvoiceRef] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('Bank Transfer');
  const [account, setAccount] = useState(defaultBank);
  const [ledgerCode, setLedgerCode] = useState('4010');
  const [taskId, setTaskId] = useState('');
  const [assetSearch, setAssetSearch] = useState('');
  const [incomeSearch, setIncomeSearch] = useState('');
  const [splitMode, setSplitMode] = useState(false);
  const [splitLines, setSplitLines] = useState<SplitAllocationLine[]>([]);
  const [formError, setFormError] = useState<string | null>(null);

  const applyAutoMapping = (
    nextType: SaleEntryType,
    targetBrand = brand,
    currentBank?: string,
    currentInc?: string
  ) => {
    const bDefs = getBrandDefaults(targetBrand);
    const mapped = resolveAutoSaleLedgers(nextType, {
      bankAccountCode: currentBank || bDefs.bank,
      incomeLedgerCode: currentInc || bDefs.income,
      settings,
      ledgers,
    });
    setAccount(mapped.account);
    setLedgerCode(mapped.ledgerCode);
  };

  useEffect(() => {
    if (prefillTask) {
      setEditing(null);
      setEntryType('payment');
      setBrand(prefillTask.brand);
      setClient(prefillTask.client);
      setDescription(`Payment for ${prefillTask.title}`);
      setAmount(String(prefillTask.balanceDue > 0 ? prefillTask.balanceDue : prefillTask.fee));
      setDate(getTodayISO());
      setDueDate('');
      setInvoiceRef('');
      setMethod('Bank Transfer');
      applyAutoMapping('payment', prefillTask.brand);
      setTaskId(prefillTask.id);
      setAssetSearch('');
      setIncomeSearch('');
      setSplitMode(false);
      setSplitLines([]);
      setFormError(null);
      setModalOpen(true);
      onClearPrefillTask();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefillTask]);

  const filtered = sales.filter((s) => {
    const q = search.toLowerCase();
    const matchText =
      s.id.toLowerCase().includes(q) ||
      s.client.toLowerCase().includes(q) ||
      (s.description || '').toLowerCase().includes(q) ||
      s.brand.toLowerCase().includes(q);
    const matchType = typeFilter === 'ALL' || (s.entryType || 'direct_sale') === typeFilter;
    return matchText && matchType;
  });

  const openCreate = () => {
    const startBrand = allowedBrands[0] || 'Ceynex';
    setEditing(null);
    setEntryType('invoice');
    setBrand(startBrand);
    setClient('');
    setDescription('');
    setAmount('');
    setDate(getTodayISO());
    setDueDate('');
    setInvoiceRef('');
    setMethod('Bank Transfer');
    applyAutoMapping('invoice', startBrand);
    setTaskId('');
    setAssetSearch('');
    setIncomeSearch('');
    setSplitMode(false);
    setSplitLines([]);
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (s: SaleRecord) => {
    setEditing(s);
    setEntryType(s.entryType || 'direct_sale');
    setBrand(s.brand);
    setClient(s.client);
    setDescription(s.description || '');
    setAmount(String(s.amount));
    setDate(s.date);
    setDueDate(s.dueDate || '');
    setInvoiceRef(s.invoiceRef || '');
    setMethod(s.method);
    setAccount(s.account);
    setLedgerCode(s.ledgerCode);
    setTaskId(s.taskId || '');
    setAssetSearch('');
    setIncomeSearch('');
    const hasSplits = Boolean(s.splitLines && s.splitLines.length >= 2);
    setSplitMode(hasSplits);
    setSplitLines(hasSplits ? s.splitLines! : []);
    setFormError(null);
    setModalOpen(true);
  };

  const toggleSplitMode = (enabled: boolean) => {
    setSplitMode(enabled);
    setFormError(null);
    if (enabled && splitLines.length < 2) {
      const amt = parseFloat(amount) || 0;
      setSplitLines([
        { ledgerCode: account || '1010', side: 'DR', amount: amt },
        { ledgerCode: ledgerCode || '4010', side: 'CR', amount: amt },
      ]);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!client.trim()) {
      setFormError('Client name is required.');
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
      const firstDr = splitLines.find((l) => l.side === 'DR')?.ledgerCode || account;
      const firstCr = splitLines.find((l) => l.side === 'CR')?.ledgerCode || ledgerCode;
      await onSaveSale({
        id: editing?.id,
        entryType,
        brand,
        client,
        description,
        amount: check.totalDr,
        account: firstDr,
        ledgerCode: firstCr,
        method,
        taskId,
        invoiceRef,
        date,
        dueDate,
        splitLines,
      });
      setModalOpen(false);
      return;
    }

    const numeric = parseFloat(amount);
    if (!Number.isFinite(numeric) || numeric <= 0 || !account || !ledgerCode) {
      setFormError('Enter a positive amount and select DR / CR ledgers.');
      return;
    }
    if (account === ledgerCode) {
      setFormError('Debit and Credit ledgers cannot be the same account.');
      return;
    }
    await onSaveSale({
      id: editing?.id,
      entryType,
      brand,
      client,
      description,
      amount: numeric,
      account,
      ledgerCode,
      method,
      taskId,
      invoiceRef,
      date,
      dueDate,
      splitLines: undefined,
    });
    setModalOpen(false);
  };

  const openRecordPayment = (inv: SaleRecord) => {
    setEditing(null);
    setEntryType('payment');
    setBrand(inv.brand);
    setClient(inv.client);
    setDescription(`Payment received against ${inv.id}${inv.description ? ` — ${inv.description}` : ''}`.slice(0, 240));
    setAmount(String(inv.amount));
    applyAutoMapping('payment', inv.brand);
    setMethod('Bank Transfer');
    setTaskId(inv.taskId || '');
    setInvoiceRef(inv.id);
    setDate(getTodayISO());
    setDueDate('');
    setSplitMode(false);
    setSplitLines([]);
    setFormError(null);
    setModalOpen(true);
  };

  const handleExport = () => {
    downloadCSV(
      [
        'Ref',
        'Type',
        'Date',
        'Due Date',
        'Brand',
        'Client',
        'Task ID',
        'Method',
        'DR Account',
        'CR Account',
        'Amount (LKR)',
      ],
      filtered.map((s) => [
        s.id,
        s.entryType || 'direct_sale',
        s.date,
        s.dueDate || '',
        s.brand,
        s.client,
        s.taskId || '',
        s.method,
        s.account,
        s.ledgerCode,
        s.amount,
      ]),
      '360management_Sales_Advances'
    );
  };

  const drMatches = ledgers.filter(
    (l) =>
      l.name.toLowerCase().includes(assetSearch.toLowerCase()) ||
      l.code.toLowerCase().includes(assetSearch.toLowerCase())
  );
  const recommendedDr = drMatches.filter(isRecommendedDr);
  const otherDr = drMatches.filter((l) => !isRecommendedDr(l));

  const crMatches = ledgers.filter(
    (l) =>
      l.name.toLowerCase().includes(incomeSearch.toLowerCase()) ||
      l.code.toLowerCase().includes(incomeSearch.toLowerCase())
  );
  const recommendedCr = crMatches.filter(isRecommendedCr);
  const otherCr = crMatches.filter((l) => !isRecommendedCr(l));

  const activeTypeMeta = saleTypeOptions.find((t) => t.id === entryType);

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 flex-1">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" aria-hidden="true" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search invoice ref, client, brand..."
              aria-label="Search sales"
              className="w-full bg-slate-50 border border-slate-200 rounded-lg pl-9 pr-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-brand-600"
            />
          </div>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as 'ALL' | SaleEntryType)}
            aria-label="Filter by transaction type"
            className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-semibold text-slate-800"
          >
            <option value="ALL">All Types</option>
            {saleTypeOptions.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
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
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            New Invoice / Advance / Receipt
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-3 px-4 font-semibold">Ref &amp; Type</th>
                <th className="py-3 px-4 font-semibold">Client &amp; Brand</th>
                <th className="py-3 px-4 font-semibold">Linked Task</th>
                <th className="py-3 px-4 font-semibold">Double-Entry Ledgers</th>
                <th className="py-3 px-4 font-semibold text-right">Amount (LKR)</th>
                <th className="py-3 px-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((s) => {
                const drName = ledgers.find((l) => l.code === s.account)?.name || s.account;
                const crName = ledgers.find((l) => l.code === s.ledgerCode)?.name || s.ledgerCode;
                const typeInfo = saleTypeOptions.find((t) => t.id === (s.entryType || 'direct_sale'));
                return (
                  <tr key={s.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4">
                      <div className="font-mono font-semibold text-slate-900">{s.id}</div>
                      <div className="text-[11px] text-slate-500">
                        {typeInfo?.label || 'Receipt'} · <span className="font-mono">{s.date}</span>
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{s.client}</div>
                      <div className="text-[11px] text-slate-500">
                        {s.brand}
                        {s.description ? ` · ${s.description}` : ''}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-600">
                      <div>{s.taskId || '—'}</div>
                      {s.dueDate && (
                        <div className="text-[10px] text-slate-400">Due {s.dueDate}</div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-[11px]">
                      {s.splitLines && s.splitLines.length > 0 ? (
                        <div className="space-y-0.5">
                          <div className="text-[10px] font-semibold text-brand-600">
                            Split Posting ({s.splitLines.length} lines)
                          </div>
                          {s.splitLines.slice(0, 3).map((sl, idx) => (
                            <div key={idx} className="truncate max-w-[230px]">
                              <span className={`font-mono font-bold ${sl.side === 'DR' ? 'text-emerald-600' : 'text-slate-500'}`}>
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
                            <span className="font-mono font-bold text-emerald-600">DR</span>{' '}
                            <span className="text-slate-700">
                              {s.account} {drName}
                            </span>
                          </div>
                          <div>
                            <span className="font-mono font-bold text-slate-500">CR</span>{' '}
                            <span className="text-slate-700">
                              {s.ledgerCode} {crName}
                            </span>
                          </div>
                        </>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="font-mono tabular-nums font-bold text-emerald-600">
                        {formatLKR(s.amount, true)}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {s.method}
                        {s.reconciled === 2 ? ' · Reconciled' : ''}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {s.entryType === 'invoice' && (
                        <button
                          type="button"
                          onClick={() => openRecordPayment(s)}
                          aria-label={`Record payment for ${s.id}`}
                          title="Record Payment Received (DR Bank / CR A/R)"
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white border border-emerald-200 text-[11px] font-semibold mr-1.5 transition-colors cursor-pointer"
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          <span>Pay</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void downloadVoucherDocument({ type: 'sale', record: s }, ledgers, settings)}
                        aria-label={`Download invoice ${s.id}`}
                        title="Download Invoice / Receipt"
                        className="p-1.5 rounded-lg text-slate-500 hover:text-emerald-600 hover:bg-slate-100 mr-1 cursor-pointer"
                      >
                        <FileDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onPrintSale(s)}
                        aria-label={`Print invoice ${s.id}`}
                        title="Print / Preview"
                        className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 mr-1 cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openEdit(s)}
                        aria-label={`Edit sale ${s.id}`}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-brand-600 hover:bg-slate-100 mr-1 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteSale(s.id)}
                        aria-label={`Delete sale ${s.id}`}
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
                    No sales, invoices, or client advances recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="sale-modal-title"
          className="fixed inset-0 z-50 bg-slate-900/35 backdrop-blur-[1px] flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg overflow-hidden max-h-[90vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 id="sale-modal-title" className="text-sm font-bold text-slate-900">
                {editing ? 'Edit Revenue / Advance Entry' : 'Record Invoice, Receipt or Client Advance'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close sale form"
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
                  <label htmlFor="saleEntryType" className="block text-xs font-semibold text-slate-600">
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
                  id="saleEntryType"
                  value={entryType}
                  onChange={(e) => {
                    const nextType = e.target.value as SaleEntryType;
                    setEntryType(nextType);
                    applyAutoMapping(nextType, brand);
                  }}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-semibold text-slate-900"
                >
                  {saleTypeOptions.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
                {activeTypeMeta && (
                  <div className="mt-1.5 text-[11px] font-mono text-emerald-700 bg-emerald-50 px-2.5 py-1.5 rounded-lg border border-emerald-200">
                    Suggested: {activeTypeMeta.hint} (You can customize DR/CR ledgers below)
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="saleBrandInput" className="block text-xs font-semibold text-slate-600 mb-1">
                    Brand
                  </label>
                  <select
                    id="saleBrandInput"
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
                    {allowedBrands.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="saleDateInput" className="block text-xs font-semibold text-slate-600 mb-1">
                    Date
                  </label>
                  <input
                    id="saleDateInput"
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="saleDueDateInput" className="block text-xs font-semibold text-slate-600 mb-1">
                    Due Date (Optional)
                  </label>
                  <input
                    id="saleDueDateInput"
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="saleClientInput" className="block text-xs font-semibold text-slate-600 mb-1">
                    Client Name
                  </label>
                  <input
                    id="saleClientInput"
                    list="sale-client-datalist"
                    type="text"
                    required
                    value={client}
                    onChange={(e) => setClient(e.target.value)}
                    placeholder="Client name"
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  />
                  <datalist id="sale-client-datalist">
                    {clients.map((c) => (
                      <option key={c.id} value={c.name} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label htmlFor="saleRefInput" className="block text-xs font-semibold text-slate-600 mb-1">
                    External Invoice Ref (Optional)
                  </label>
                  <input
                    id="saleRefInput"
                    type="text"
                    value={invoiceRef}
                    onChange={(e) => setInvoiceRef(e.target.value)}
                    placeholder="e.g. CYN-2026-014"
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-mono text-slate-900"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="saleDescInput" className="block text-xs font-semibold text-slate-600 mb-1">
                  Description / Memo
                </label>
                <input
                  id="saleDescInput"
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="e.g. Client 50% advance deposit or Milestone 1 Invoice"
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                />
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
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="saleAmountInput" className="block text-xs font-semibold text-slate-600 mb-1">
                        Amount (LKR)
                      </label>
                      <input
                        id="saleAmountInput"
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
                      <label htmlFor="saleMethodInput" className="block text-xs font-semibold text-slate-600 mb-1">
                        Payment Method
                      </label>
                      <select
                        id="saleMethodInput"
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
                  </div>

                  <div>
                    <label htmlFor="saleAccountInput" className="block text-xs font-semibold text-slate-600 mb-1">
                      Debit Ledger (DR — Auto-Suggested, Editable to Any Account)
                    </label>
                    <input
                      type="text"
                      value={assetSearch}
                      onChange={(e) => setAssetSearch(e.target.value)}
                      placeholder="Filter debit ledgers..."
                      aria-label="Filter debit ledgers"
                      className="w-full bg-white border border-slate-200 border-b-0 rounded-t-lg px-3 py-1.5 text-xs text-slate-900 focus:outline-none"
                    />
                    <select
                      id="saleAccountInput"
                      required
                      value={account}
                      onChange={(e) => setAccount(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-b-lg px-3 py-2 text-xs text-slate-900"
                    >
                      {recommendedDr.length > 0 && (
                        <optgroup label="Recommended Ledgers">
                          {recommendedDr.map((l) => (
                            <option key={l.code} value={l.code}>
                              {l.code} — {l.name} ({l.category})
                            </option>
                          ))}
                        </optgroup>
                      )}
                      {otherDr.length > 0 && (
                        <optgroup label="All Chart of Accounts">
                          {otherDr.map((l) => (
                            <option key={l.code} value={l.code}>
                              {l.code} — {l.name} ({l.category})
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="saleIncomeInput" className="block text-xs font-semibold text-slate-600 mb-1">
                      Credit Ledger (CR — Auto-Suggested, Editable to Any Account)
                    </label>
                    <input
                      type="text"
                      value={incomeSearch}
                      onChange={(e) => setIncomeSearch(e.target.value)}
                      placeholder="Filter credit ledgers..."
                      aria-label="Filter credit ledgers"
                      className="w-full bg-white border border-slate-200 border-b-0 rounded-t-lg px-3 py-1.5 text-xs text-slate-900 focus:outline-none"
                    />
                    <select
                      id="saleIncomeInput"
                      required
                      value={ledgerCode}
                      onChange={(e) => setLedgerCode(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-b-lg px-3 py-2 text-xs text-slate-900"
                    >
                      {recommendedCr.length > 0 && (
                        <optgroup label="Recommended Ledgers">
                          {recommendedCr.map((l) => (
                            <option key={l.code} value={l.code}>
                              {l.code} — {l.name} ({l.category})
                            </option>
                          ))}
                        </optgroup>
                      )}
                      {otherCr.length > 0 && (
                        <optgroup label="All Chart of Accounts">
                          {otherCr.map((l) => (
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
                  <div>
                    <label htmlFor="saleMethodSplitInput" className="block text-xs font-semibold text-slate-600 mb-1">
                      Payment Method
                    </label>
                    <select
                      id="saleMethodSplitInput"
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
                  <SplitLinesEditor lines={splitLines} ledgers={ledgers} onChange={setSplitLines} />
                </>
              )}

              <div>
                <label htmlFor="saleTaskInput" className="block text-xs font-semibold text-slate-600 mb-1">
                  Link to Service Task (Optional)
                </label>
                <select
                  id="saleTaskInput"
                  value={taskId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setTaskId(nextId);
                    const matched = tasks.find((t) => t.id === nextId);
                    if (matched && !client) setClient(matched.client);
                  }}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                >
                  <option value="">-- No Task Linked --</option>
                  {tasks.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.id} — {t.title} ({t.client})
                    </option>
                  ))}
                </select>
              </div>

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
                  className="px-5 py-2 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                >
                  Post Entry
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

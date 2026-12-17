import { useState } from 'react';
import { ArrowLeftRight, ArrowRight, Landmark, Scale, Settings2, Wallet, X } from 'lucide-react';
import type { BrandName, ComputedLedger, ErpSettings, JournalEntry, ModuleId } from '../../types/erp';
import { formatLKR, getReconcilableLedgers, getTodayISO, resolveAccountingLinks } from '../../utils/accounting';

interface BankingViewProps {
  ledgers: ComputedLedger[];
  allowedBrands?: BrandName[];
  settings?: ErpSettings;
  onNavigate: (tab: ModuleId) => void;
  onSaveJournal?: (
    input: Omit<JournalEntry, 'id' | 'ownerId' | 'creatorName'> & { id?: string }
  ) => Promise<void>;
}

export function BankingView({
  ledgers,
  allowedBrands = [],
  settings,
  onNavigate,
  onSaveJournal,
}: BankingViewProps) {
  const links = resolveAccountingLinks(settings, ledgers);
  const reconcilableSet = new Set(links.reconcilableAccounts);
  const cashBankAccounts = getReconcilableLedgers(ledgers, settings);

  const [transferOpen, setTransferOpen] = useState(false);
  const [transferDate, setTransferDate] = useState(getTodayISO());
  const [transferBrand, setTransferBrand] = useState<BrandName>(
    allowedBrands[0] || 'All Brands'
  );
  const [fromAccount, setFromAccount] = useState(cashBankAccounts[0]?.code || links.defaultBankCode);
  const [toAccount, setToAccount] = useState(
    cashBankAccounts[1]?.code || cashBankAccounts[0]?.code || links.reconcilableAccounts[1] || links.defaultBankCode
  );
  const [transferAmount, setTransferAmount] = useState('');
  const [transferMemo, setTransferMemo] = useState('');
  const [transferError, setTransferError] = useState('');
  const [submittingTransfer, setSubmittingTransfer] = useState(false);

  const openTransferModal = () => {
    const accounts = getReconcilableLedgers(ledgers, settings);
    setTransferDate(getTodayISO());
    setTransferBrand(allowedBrands[0] || 'All Brands');
    setFromAccount(accounts[0]?.code || links.defaultBankCode);
    setToAccount(accounts[1]?.code || links.reconcilableAccounts[1] || links.defaultBankCode);
    setTransferAmount('');
    setTransferMemo('');
    setTransferError('');
    setTransferOpen(true);
  };

  const handleTransferSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTransferError('');
    if (!onSaveJournal) return;
    const amt = parseFloat(transferAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setTransferError('Enter a transfer amount greater than zero.');
      return;
    }
    if (!fromAccount || !toAccount || fromAccount === toAccount) {
      setTransferError('Source and destination accounts must be different.');
      return;
    }
    const fromName = ledgers.find((l) => l.code === fromAccount)?.name || fromAccount;
    const toName = ledgers.find((l) => l.code === toAccount)?.name || toAccount;
    setSubmittingTransfer(true);
    try {
      await onSaveJournal({
        date: transferDate,
        brand: transferBrand,
        description:
          transferMemo.trim() || `Inter-Account Transfer: ${fromName} -> ${toName}`,
        drLedger: toAccount,
        crLedger: fromAccount,
        amount: amt,
      });
      setTransferOpen(false);
    } finally {
      setSubmittingTransfer(false);
    }
  };

  const allAssets = ledgers.filter((l) => l.category === 'Asset');
  const hasAssetChild1000 = allAssets.some((l) => l.parentCode === '1000');

  const displayAssets = allAssets.filter((l) => {
    if (l.code !== '1000') return true;
    const hasActivityOrBalance =
      l.openingBalance !== 0 || l.balance !== 0 || l.debitTotal !== 0 || l.creditTotal !== 0;
    return !hasAssetChild1000 || hasActivityOrBalance || reconcilableSet.has('1000');
  });

  const liabilities = ledgers.filter((l) => l.category === 'Liability');
  const equity = ledgers.filter((l) => l.category === 'Equity');

  const totalAssets = allAssets.reduce((sum, l) => sum + l.balance, 0);
  const totalLiabilities = liabilities.reduce((sum, l) => sum + l.balance, 0);
  const totalEquity = equity.reduce((sum, l) => sum + l.balance, 0);

  const clientAdv = ledgers.find((l) => l.code === links.clientAdvanceAccountCode)?.balance || 0;
  const vendorAdv = ledgers.find((l) => l.code === links.vendorAdvanceAccountCode)?.balance || 0;
  const staffAdv = ledgers.find((l) => l.code === links.staffAdvanceAccountCode)?.balance || 0;

  const getRoleBadge = (code: string): string | null => {
    const roles: string[] = [];
    if (reconcilableSet.has(code)) roles.push('Reconcilable Cash/Bank');
    if (code === links.defaultBankCode) roles.push('Default Bank');
    if (code === links.arAccountCode) roles.push('A/R Control');
    if (code === links.vendorAdvanceAccountCode) roles.push('Vendor Advances');
    if (code === links.staffAdvanceAccountCode) roles.push('Staff Advances');
    if (code === links.apAccountCode) roles.push('A/P Control');
    if (code === links.clientAdvanceAccountCode) roles.push('Client Advances');
    if (code === links.epfPayableCode) roles.push('EPF Payable');
    if (code === links.etfPayableCode) roles.push('ETF Payable');
    if (code === links.salariesPayableCode) roles.push('Salaries Payable');
    return roles.length > 0 ? roles.join(' · ') : null;
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-lg bg-slate-50/70 border border-slate-100 p-3 min-w-0">
            <div className="text-xs text-slate-500">Total Assets</div>
            <div className="text-lg font-mono font-bold tabular-nums whitespace-nowrap text-emerald-600 mt-0.5">
              {formatLKR(totalAssets)}
            </div>
          </div>
          <div className="rounded-lg bg-slate-50/70 border border-slate-100 p-3 min-w-0">
            <div className="text-xs text-slate-500">Total Liabilities</div>
            <div className="text-lg font-mono font-bold tabular-nums whitespace-nowrap text-red-600 mt-0.5">
              {formatLKR(totalLiabilities)}
            </div>
          </div>
          <div className="rounded-lg bg-slate-50/70 border border-slate-100 p-3 min-w-0">
            <div className="text-xs text-slate-500 truncate">
              Advances Paid ({links.vendorAdvanceAccountCode}/{links.staffAdvanceAccountCode})
            </div>
            <div className="text-lg font-mono font-bold tabular-nums whitespace-nowrap text-blue-600 mt-0.5">
              {formatLKR(vendorAdv + staffAdv)}
            </div>
          </div>
          <div className="rounded-lg bg-slate-50/70 border border-slate-100 p-3 min-w-0">
            <div className="text-xs text-slate-500 truncate">
              Client Advances Held ({links.clientAdvanceAccountCode})
            </div>
            <div className="text-lg font-mono font-bold tabular-nums whitespace-nowrap text-amber-700 mt-0.5">
              {formatLKR(clientAdv)}
            </div>
            <div className="text-[11px] text-slate-400 whitespace-nowrap mt-0.5">
              Equity Base: {formatLKR(totalEquity)}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
          {onSaveJournal && (
            <button
              type="button"
              onClick={openTransferModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              Transfer Funds
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold cursor-pointer"
          >
            <Settings2 className="w-3.5 h-3.5" />
            Configure COA Links
          </button>
          <button
            type="button"
            onClick={() => onNavigate('reconciliation')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold cursor-pointer"
          >
            <Scale className="w-3.5 h-3.5" />
            Reconcile Banks
          </button>
          <button
            type="button"
            onClick={() => onNavigate('ledgers')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold cursor-pointer"
          >
            <span>Manage Ledgers</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Assets Section */}
      <section className="space-y-3">
        <h2 className="text-sm font-bold text-slate-900">
          Assets (Cash, Banks, Receivables {links.arAccountCode}, Vendor Advances{' '}
          {links.vendorAdvanceAccountCode}, Staff Advances {links.staffAdvanceAccountCode} &amp; Fixed Assets)
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {displayAssets.map((acc) => {
            const roleBadge = getRoleBadge(acc.code);
            return (
              <div
                key={acc.code}
                className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                    <Landmark className="w-4 h-4" />
                  </div>
                  <div className="text-right">
                    <span className="font-mono text-xs text-slate-400 block">Code {acc.code}</span>
                    {roleBadge && (
                      <span className="text-[10px] font-semibold text-emerald-700">
                        {roleBadge}
                      </span>
                    )}
                  </div>
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">{acc.name}</h3>
                  <div className="text-xl font-mono font-bold tabular-nums text-slate-900 mt-1">
                    {formatLKR(acc.balance)}
                  </div>
                </div>
                <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                  <span>Opening: {formatLKR(acc.openingBalance)}</span>
                  <span>{acc.parentCode ? `Sub of ${acc.parentCode}` : 'Main Account'}</span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Liabilities & Equity */}
      <section className="space-y-3">
        <h2 className="text-sm font-bold text-slate-900">
          Liabilities (A/P {links.apAccountCode}, Client Advances Held {links.clientAdvanceAccountCode}, EPF/ETF{' '}
          {links.epfPayableCode}/{links.etfPayableCode}, Salaries Payable {links.salariesPayableCode}) &amp; Equity
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {[...liabilities, ...equity].map((acc) => {
            const roleBadge = getRoleBadge(acc.code);
            return (
              <div
                key={acc.code}
                className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div
                    className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                      acc.category === 'Liability'
                        ? 'bg-red-50 text-red-600'
                        : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    <Wallet className="w-4 h-4" />
                  </div>
                  <div className="text-right">
                    <span className="font-mono text-xs text-slate-400 block">
                      {acc.category} · {acc.code}
                    </span>
                    {roleBadge && (
                      <span className="text-[10px] font-semibold text-brand-600">
                        {roleBadge}
                      </span>
                    )}
                  </div>
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">{acc.name}</h3>
                  <div className="text-xl font-mono font-bold tabular-nums text-slate-900 mt-1">
                    {formatLKR(acc.balance)}
                  </div>
                </div>
                <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                  <span>Opening: {formatLKR(acc.openingBalance)}</span>
                  <span>{acc.brand}</span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Inter-Account Fund Transfer Modal */}
      {transferOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="bank-transfer-title"
          className="fixed inset-0 z-50 bg-slate-900/35 backdrop-blur-[1px] flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md overflow-hidden shadow-xl">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 id="bank-transfer-title" className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <ArrowLeftRight className="w-4 h-4 text-emerald-600" />
                <span>Inter-Account Fund Transfer</span>
              </h3>
              <button
                type="button"
                onClick={() => setTransferOpen(false)}
                aria-label="Close transfer modal"
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleTransferSubmit} className="p-5 space-y-4 text-xs">
              {transferError && (
                <div role="alert" className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700 font-medium">
                  {transferError}
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="xferDate" className="block font-semibold text-slate-700 mb-1">
                    Transfer Date
                  </label>
                  <input
                    id="xferDate"
                    type="date"
                    required
                    value={transferDate}
                    onChange={(e) => setTransferDate(e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-2.5 py-2 text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="xferBrand" className="block font-semibold text-slate-700 mb-1">
                    Division / Brand
                  </label>
                  <select
                    id="xferBrand"
                    value={transferBrand}
                    onChange={(e) => setTransferBrand(e.target.value as BrandName)}
                    className="w-full border border-slate-300 rounded-lg px-2.5 py-2 text-xs text-slate-900 bg-white"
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

              <div>
                <label htmlFor="xferFrom" className="block font-semibold text-slate-700 mb-1">
                  Transfer From (Credit / Source Account)
                </label>
                <select
                  id="xferFrom"
                  value={fromAccount}
                  onChange={(e) => setFromAccount(e.target.value)}
                  className="w-full border border-slate-300 rounded-lg px-2.5 py-2 text-xs text-slate-900 bg-white"
                >
                  {(cashBankAccounts.length > 0 ? cashBankAccounts : allAssets).map((a) => (
                    <option key={a.code} value={a.code}>
                      {a.code} — {a.name} ({formatLKR(a.balance)})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="xferTo" className="block font-semibold text-slate-700 mb-1">
                  Transfer To (Debit / Destination Account)
                </label>
                <select
                  id="xferTo"
                  value={toAccount}
                  onChange={(e) => setToAccount(e.target.value)}
                  className="w-full border border-slate-300 rounded-lg px-2.5 py-2 text-xs text-slate-900 bg-white"
                >
                  {(cashBankAccounts.length > 0 ? cashBankAccounts : allAssets).map((a) => (
                    <option key={a.code} value={a.code}>
                      {a.code} — {a.name} ({formatLKR(a.balance)})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="xferAmount" className="block font-semibold text-slate-700 mb-1">
                  Amount (LKR)
                </label>
                <input
                  id="xferAmount"
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={transferAmount}
                  onChange={(e) => setTransferAmount(e.target.value)}
                  placeholder="e.g. 50000"
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs font-mono text-slate-900"
                />
              </div>

              <div>
                <label htmlFor="xferMemo" className="block font-semibold text-slate-700 mb-1">
                  Reference / Narration (Optional)
                </label>
                <input
                  id="xferMemo"
                  type="text"
                  value={transferMemo}
                  onChange={(e) => setTransferMemo(e.target.value)}
                  placeholder="e.g. Petty cash replenishment / Bank sweep"
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-900"
                />
              </div>

              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] font-mono text-slate-600">
                Posting: <strong className="text-emerald-700">DR {toAccount}</strong> /{' '}
                <strong className="text-slate-800">CR {fromAccount}</strong>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setTransferOpen(false)}
                  className="px-3.5 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingTransfer}
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold cursor-pointer"
                >
                  {submittingTransfer ? 'Posting...' : 'Post Balanced Transfer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}


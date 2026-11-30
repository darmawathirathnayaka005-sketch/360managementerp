import { ArrowRight, Landmark, Scale, Settings2, Wallet } from 'lucide-react';
import type { ComputedLedger, ErpSettings, ModuleId } from '../../types/erp';
import { formatLKR, resolveAccountingLinks } from '../../utils/accounting';

interface BankingViewProps {
  ledgers: ComputedLedger[];
  settings?: ErpSettings;
  onNavigate: (tab: ModuleId) => void;
}

export function BankingView({ ledgers, settings, onNavigate }: BankingViewProps) {
  const links = resolveAccountingLinks(settings, ledgers);
  const reconcilableSet = new Set(links.reconcilableAccounts);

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
    </div>
  );
}

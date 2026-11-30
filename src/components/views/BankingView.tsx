import { ArrowRight, Landmark, Scale, Wallet } from 'lucide-react';
import type { ComputedLedger, ModuleId } from '../../types/erp';
import { formatLKR } from '../../utils/accounting';

interface BankingViewProps {
  ledgers: ComputedLedger[];
  onNavigate: (tab: ModuleId) => void;
}

export function BankingView({ ledgers, onNavigate }: BankingViewProps) {
  const assets = ledgers.filter((l) => l.category === 'Asset' && l.code !== '1000');
  const liabilities = ledgers.filter((l) => l.category === 'Liability');
  const equity = ledgers.filter((l) => l.category === 'Equity');

  const totalAssets = assets.reduce((sum, l) => sum + l.balance, 0);
  const totalLiabilities = liabilities.reduce((sum, l) => sum + l.balance, 0);
  const totalEquity = equity.reduce((sum, l) => sum + l.balance, 0);

  const clientAdv = ledgers.find((l) => l.code === '2050')?.balance || 0;
  const vendorAdv = ledgers.find((l) => l.code === '1200')?.balance || 0;
  const staffAdv = ledgers.find((l) => l.code === '1300')?.balance || 0;

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-5 flex-1">
          <div>
            <div className="text-xs text-slate-500">Total Assets</div>
            <div className="text-lg font-mono font-bold tabular-nums text-emerald-600 mt-0.5">
              {formatLKR(totalAssets)}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Total Liabilities</div>
            <div className="text-lg font-mono font-bold tabular-nums text-red-600 mt-0.5">
              {formatLKR(totalLiabilities)}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Advances Paid (1200/1300)</div>
            <div className="text-lg font-mono font-bold tabular-nums text-blue-600 mt-0.5">
              {formatLKR(vendorAdv + staffAdv)}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Client Advances Held (2050)</div>
            <div className="text-lg font-mono font-bold tabular-nums text-amber-700 mt-0.5">
              {formatLKR(clientAdv)}
            </div>
            <div className="text-[11px] text-slate-400">Equity Base: {formatLKR(totalEquity)}</div>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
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
          Assets (Cash, Banks, Receivables 1100, Vendor Advances 1200, Staff Advances 1300 &amp; Fixed Assets)
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {assets.map((acc) => (
            <div
              key={acc.code}
              className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
            >
              <div className="flex items-center justify-between">
                <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
                  <Landmark className="w-4 h-4" />
                </div>
                <span className="font-mono text-xs text-slate-400">Code {acc.code}</span>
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
          ))}
        </div>
      </section>

      {/* Liabilities & Equity */}
      <section className="space-y-3">
        <h2 className="text-sm font-bold text-slate-900">
          Liabilities (A/P 2000, Client Advances Held 2050, EPF/ETF 2100/2110) &amp; Equity
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {[...liabilities, ...equity].map((acc) => (
            <div
              key={acc.code}
              className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
            >
              <div className="flex items-center justify-between">
                <div
                  className={`w-9 h-9 rounded-lg flex items-center justify-center ${
                    acc.category === 'Liability'
                      ? 'bg-red-50 text-red-600'
                      : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  <Wallet className="w-4 h-4" />
                </div>
                <span className="font-mono text-xs text-slate-400">
                  {acc.category} · {acc.code}
                </span>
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
          ))}
        </div>
      </section>
    </div>
  );
}

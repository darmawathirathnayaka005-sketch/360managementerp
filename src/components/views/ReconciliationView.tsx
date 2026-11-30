import { useEffect, useState } from 'react';
import { CheckCheck, Landmark } from 'lucide-react';
import type {
  ComputedLedger,
  ExpenseRecord,
  JournalEntry,
  ReconciliationReport,
  SaleRecord,
} from '../../types/erp';
import { computeReconciliationSummary, formatLKR } from '../../utils/accounting';

interface ReconciliationViewProps {
  ledgers: ComputedLedger[];
  sales: SaleRecord[];
  expenses: ExpenseRecord[];
  journals: JournalEntry[];
  reconciliations: ReconciliationReport[];
  onToggleItem: (type: 'sales' | 'expenses', id: string, checked: boolean) => Promise<void>;
  onFinishReconciliation: (
    accountCode: string,
    accountName: string,
    statementBalance: number,
    clearedBalance: number
  ) => Promise<void>;
}

export function ReconciliationView({
  ledgers,
  sales,
  expenses,
  journals,
  reconciliations,
  onToggleItem,
  onFinishReconciliation,
}: ReconciliationViewProps) {
  const bankLedgers = ledgers.filter(
    (l) => l.category === 'Asset' && (l.parentCode === '1000' || l.code.startsWith('10')) && l.code !== '1000'
  );

  const [selectedCode, setSelectedCode] = useState(bankLedgers[0]?.code || '');
  const activeCode = bankLedgers.some((b) => b.code === selectedCode)
    ? selectedCode
    : bankLedgers[0]?.code || '';
  const activeAccount = bankLedgers.find((b) => b.code === activeCode);

  const [statementInput, setStatementInput] = useState('');

  // Initialize statement input with current book balance when switching accounts
  useEffect(() => {
    if (activeAccount) {
      setStatementInput(String(activeAccount.balance));
    }
  }, [activeCode, activeAccount?.code]);

  const statementBalance = parseFloat(statementInput);
  const summary = computeReconciliationSummary(
    activeCode,
    ledgers,
    sales,
    expenses,
    journals,
    Number.isFinite(statementBalance) ? statementBalance : 0
  );

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-bold text-slate-900">
            Select Cash or Bank Ledger to Reconcile
          </h2>
          <p className="text-xs text-slate-500">
            Tick deposits and withdrawals appearing on your bank statement until variance reaches Rs. 0.00.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <label htmlFor="reconAccountSelect" className="sr-only">
            Bank Account
          </label>
          <select
            id="reconAccountSelect"
            value={activeCode}
            onChange={(e) => setSelectedCode(e.target.value)}
            className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-semibold text-slate-900"
          >
            {bankLedgers.map((b) => (
              <option key={b.code} value={b.code}>
                {b.code} — {b.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Summary Panel */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 h-fit">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Landmark className="w-4 h-4 text-brand-600" />
            <span>Statement Summary</span>
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <label htmlFor="statementEndingInput" className="block text-slate-500 mb-1 font-medium">
                Bank Statement Ending Balance (LKR)
              </label>
              <input
                id="statementEndingInput"
                type="number"
                step="0.01"
                value={statementInput}
                onChange={(e) => setStatementInput(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 font-mono font-bold text-sm text-slate-900 focus:outline-none focus:border-brand-600"
              />
            </div>

            <div className="flex justify-between py-2 border-b border-slate-100">
              <span className="text-slate-500">Ledger Book Balance</span>
              <span className="font-mono tabular-nums font-semibold text-slate-900">
                {formatLKR(summary.bookBalance)}
              </span>
            </div>

            <div className="flex justify-between py-2 border-b border-slate-100">
              <span className="text-slate-500">Cleared Balance</span>
              <span className="font-mono tabular-nums font-bold text-slate-900">
                {formatLKR(summary.clearedBalance)}
              </span>
            </div>

            <div className="flex justify-between py-2 border-b border-slate-100">
              <span className="text-slate-500">Items Ticked</span>
              <span className="font-mono tabular-nums font-semibold text-slate-900">
                {summary.tickedCount}
              </span>
            </div>

            <div className="flex justify-between py-2 text-sm font-bold">
              <span className="text-slate-700">Variance (Difference)</span>
              <span
                className={`font-mono tabular-nums ${
                  Math.abs(summary.variance) < 0.01
                    ? 'text-emerald-600'
                    : 'text-red-600'
                }`}
              >
                {formatLKR(summary.variance)}
              </span>
            </div>

            <button
              type="button"
              disabled={!summary.canFinish || !activeAccount}
              onClick={() =>
                activeAccount &&
                onFinishReconciliation(
                  activeAccount.code,
                  activeAccount.name,
                  summary.statementBalance,
                  summary.clearedBalance
                )
              }
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 disabled:text-slate-500 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <CheckCheck className="w-4 h-4" />
              <span>Finish Reconciliation</span>
            </button>
          </div>
        </div>

        {/* Uncleared Transactions List */}
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">
              Uncleared Statement Transactions
            </h3>
            <span className="text-xs text-slate-500">
              {summary.unclearedSales.length + summary.unclearedExpenses.length} open entries
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4 w-12">Clear</th>
                  <th className="py-3 px-4">Date &amp; Ref</th>
                  <th className="py-3 px-4">Party / Description</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4 text-right">Amount (LKR)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {summary.unclearedSales.map((s) => (
                  <tr
                    key={s.id}
                    className={
                      s.reconciled === 1
                        ? 'bg-emerald-50/50'
                        : 'hover:bg-slate-50'
                    }
                  >
                    <td className="py-3 px-4">
                      <input
                        type="checkbox"
                        checked={s.reconciled === 1}
                        aria-label={`Clear deposit ${s.id}`}
                        onChange={(e) => onToggleItem('sales', s.id, e.target.checked)}
                        className="w-4 h-4 accent-emerald-600 cursor-pointer"
                      />
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-mono font-semibold text-slate-900">{s.id}</div>
                      <div className="text-[11px] font-mono text-slate-400">{s.date}</div>
                    </td>
                    <td className="py-3 px-4 text-slate-800">
                      <div className="font-medium">{s.client}</div>
                      <div className="text-[11px] text-slate-500">{s.brand}</div>
                    </td>
                    <td className="py-3 px-4 font-semibold text-emerald-600">
                      Deposit
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-emerald-600">
                      {formatLKR(s.amount, true)}
                    </td>
                  </tr>
                ))}

                {summary.unclearedExpenses.map((e) => (
                  <tr
                    key={e.id}
                    className={
                      e.reconciled === 1
                        ? 'bg-red-50/40'
                        : 'hover:bg-slate-50'
                    }
                  >
                    <td className="py-3 px-4">
                      <input
                        type="checkbox"
                        checked={e.reconciled === 1}
                        aria-label={`Clear withdrawal ${e.id}`}
                        onChange={(ev) => onToggleItem('expenses', e.id, ev.target.checked)}
                        className="w-4 h-4 accent-brand-600 cursor-pointer"
                      />
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-mono font-semibold text-slate-900">{e.id}</div>
                      <div className="text-[11px] font-mono text-slate-400">{e.date}</div>
                    </td>
                    <td className="py-3 px-4 text-slate-800">
                      <div className="font-medium">{e.title}</div>
                      <div className="text-[11px] text-slate-500">{e.brand}</div>
                    </td>
                    <td className="py-3 px-4 font-semibold text-red-600">
                      Withdrawal
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-red-600">
                      -{formatLKR(e.amount)}
                    </td>
                  </tr>
                ))}

                {summary.unclearedSales.length === 0 && summary.unclearedExpenses.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-slate-400">
                      All transactions on this account have been reconciled.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Past Reconciliation History */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h3 className="text-sm font-bold text-slate-900">
            Completed Reconciliation History
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-3 px-4">Report Ref</th>
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4">Bank Ledger</th>
                <th className="py-3 px-4 text-right">Cleared Items</th>
                <th className="py-3 px-4 text-right">Statement Balance</th>
                <th className="py-3 px-4 text-right">Verified By</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {reconciliations.map((r) => (
                <tr key={r.id}>
                  <td className="py-3 px-4 font-mono font-semibold text-slate-900">
                    {r.id}
                  </td>
                  <td className="py-3 px-4 font-mono text-slate-500">{r.date}</td>
                  <td className="py-3 px-4 font-medium text-slate-800">
                    {r.account} — {r.accountName}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">{r.clearedCount}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-emerald-600">
                    {formatLKR(r.statementBalance)}
                  </td>
                  <td className="py-3 px-4 text-right text-slate-500">{r.creatorName}</td>
                </tr>
              ))}
              {reconciliations.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    No reconciliation reports finalized yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

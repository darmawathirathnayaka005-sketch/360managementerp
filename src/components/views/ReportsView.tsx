import { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileDown,
  FileSpreadsheet,
  Printer,
  ShieldCheck,
} from 'lucide-react';
import type {
  BrandName,
  ComputedLedger,
  ComputedTask,
  ErpSettings,
  ExpenseRecord,
  JournalEntry,
  PayrollRun,
  ReconciliationReport,
  SaleRecord,
} from '../../types/erp';
import {
  computeAccountingIntegrity,
  computeAPAgingReport,
  computeARAgingReport,
  computeBalanceSheet,
  computeGeneralLedgerDetail,
  computeLedgerBalancesAsOf,
  computeProfitAndLoss,
  computeTrialBalance,
  formatLKR,
  getTodayISO,
  resolveAccountingLinks,
} from '../../utils/accounting';
import {
  buildReportExportDataset,
  exportDatasetToExcel,
  exportDatasetToPDF,
  type ReportExportType,
} from '../../utils/reportExport';

const SYSTEM_WORDMARK_LOGO = '/assets/360-logo-horizontal.png';

interface ReportsViewProps {
  ledgers: ComputedLedger[];
  sales: SaleRecord[];
  expenses: ExpenseRecord[];
  journals: JournalEntry[];
  tasks: ComputedTask[];
  reconciliations: ReconciliationReport[];
  payrollRuns: PayrollRun[];
  allowedBrands: BrandName[];
  globalBrandFilter: string;
  settings?: ErpSettings;
}

const REPORT_TABS: { id: ReportExportType; label: string }[] = [
  { id: 'pnl', label: 'Profit & Loss Statement' },
  { id: 'balance_sheet', label: 'Balance Sheet' },
  { id: 'trial_balance', label: 'Trial Balance' },
  { id: 'gl_detail', label: 'General Ledger Detail Report' },
  { id: 'ar_aging', label: 'A/R Aging Report (Receivables)' },
  { id: 'ap_aging', label: 'A/P Aging Report (Payables)' },
  { id: 'payroll_audit', label: 'EPF / ETF & Payroll Audit' },
  { id: 'coa', label: 'Chart of Accounts Balances' },
  { id: 'tasks', label: 'Task Financials & Receivables' },
  { id: 'recon', label: 'Bank Reconciliation Summary' },
];

export function ReportsView({
  ledgers,
  sales,
  expenses,
  journals,
  tasks,
  reconciliations,
  payrollRuns,
  allowedBrands,
  globalBrandFilter,
  settings,
}: ReportsViewProps) {
  const [reportType, setReportType] = useState<ReportExportType>('pnl');
  const [brandScope, setBrandScope] = useState<string>(globalBrandFilter || 'ALL');
  const [accountCode, setAccountCode] = useState<string>('ALL');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [exportingPdf, setExportingPdf] = useState(false);

  const scopedLedgers = useMemo(
    () =>
      endDate
        ? computeLedgerBalancesAsOf(ledgers, sales, expenses, journals, endDate)
        : ledgers,
    [endDate, expenses, journals, ledgers, sales]
  );

  const pnl = computeProfitAndLoss(sales, expenses, journals, ledgers, {
    brand: brandScope,
    startDate,
    endDate,
  });
  const bs = computeBalanceSheet(scopedLedgers);
  const tb = computeTrialBalance(scopedLedgers);
  const integrity = useMemo(
    () => computeAccountingIntegrity(ledgers, sales, expenses, journals),
    [expenses, journals, ledgers, sales]
  );
  const glReports = computeGeneralLedgerDetail(ledgers, sales, expenses, journals, {
    accountCode,
    brand: brandScope,
    startDate,
    endDate,
  });
  const links = resolveAccountingLinks(settings, ledgers);
  const asOf = endDate || getTodayISO();
  const arAging = computeARAgingReport(sales, asOf, brandScope, links.arAccountCode);
  const apAging = computeAPAgingReport(expenses, asOf, brandScope, links.apAccountCode);

  const filteredTasks =
    brandScope === 'ALL' ? tasks : tasks.filter((t) => t.brand === brandScope);
  const filteredPayroll =
    brandScope === 'ALL' ? payrollRuns : payrollRuns.filter((p) => p.brand === brandScope);

  const activeDataset = useMemo(
    () =>
      buildReportExportDataset({
        reportType,
        brandScope,
        asOf,
        pnl,
        bs,
        tb,
        glReports,
        arAging,
        apAging,
        filteredPayroll,
        ledgers,
        filteredTasks,
        reconciliations,
      }),
    [
      apAging,
      arAging,
      asOf,
      brandScope,
      bs,
      filteredPayroll,
      filteredTasks,
      glReports,
      ledgers,
      pnl,
      reconciliations,
      reportType,
      tb,
    ]
  );

  const handleDownloadPDF = async () => {
    setExportingPdf(true);
    try {
      await exportDatasetToPDF(activeDataset, { companyName: settings?.companyName });
    } finally {
      setExportingPdf(false);
    }
  };

  const handleDownloadExcel = () => {
    exportDatasetToExcel(activeDataset);
  };

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Top Filters & PDF / Excel Download Actions */}
      <div className="no-print bg-white border border-slate-200 rounded-xl p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={brandScope}
            onChange={(e) => setBrandScope(e.target.value)}
            aria-label="Report Brand Scope"
            className="w-full sm:w-auto bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-semibold text-slate-900"
          >
            <option value="ALL">All Allowed Brands (Consolidated)</option>
            {allowedBrands.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>

          {reportType === 'gl_detail' && (
            <select
              value={accountCode}
              onChange={(e) => setAccountCode(e.target.value)}
              aria-label="Select Account for General Ledger Report"
              className="w-full sm:w-auto bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-semibold text-slate-900"
            >
              <option value="ALL">All Active Ledger Accounts</option>
              {ledgers.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.code} — {l.name}
                </option>
              ))}
            </select>
          )}

          {(reportType === 'pnl' ||
            reportType === 'gl_detail' ||
            reportType === 'ar_aging' ||
            reportType === 'ap_aging') && (
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              {reportType !== 'ar_aging' && reportType !== 'ap_aging' && (
                <>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    aria-label="Start Date"
                    className="flex-1 sm:flex-initial bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  />
                  <span className="text-xs text-slate-400">to</span>
                </>
              )}
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                aria-label="End or As-of Date"
                className="flex-1 sm:flex-initial bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
              />
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={exportingPdf}
            onClick={handleDownloadPDF}
            className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-brand-600 hover:bg-brand-700 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            <FileDown className="w-3.5 h-3.5" />
            <span>{exportingPdf ? 'Generating PDF...' : 'Download PDF'}</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadExcel}
            className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Download Excel</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-white hover:bg-red-50 text-brand-700 border border-brand-200 text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Print</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-5 sm:gap-6">
        {/* Mobile Horizontal Tabs + Desktop Vertical Selector */}
        <nav
          aria-label="Financial Report Selector"
          className="no-print bg-white border border-slate-200 rounded-xl p-2.5 sm:p-3 h-fit"
        >
          <div className="px-2 py-1 text-[11px] font-semibold text-slate-400">
            Audit &amp; Financial Statements
          </div>
          <div className="flex lg:flex-col gap-1.5 overflow-x-auto lg:overflow-x-visible pb-1 lg:pb-0 custom-scrollbar">
            {REPORT_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setReportType(t.id)}
                className={`shrink-0 lg:w-full text-left px-3 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  reportType === t.id
                    ? 'bg-brand-600 text-white'
                    : 'text-slate-600 hover:bg-red-50/70 hover:text-brand-700'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </nav>

        {/* Report Preview Sheet — Blended Seamless Wordmark Logo & Mobile-Safe Tables */}
        <div className="print-only-container lg:col-span-3 bg-white border border-slate-200 rounded-xl p-4 sm:p-8 min-w-0 overflow-hidden">
          <div className="text-center border-b border-red-100 pb-5 mb-6 flex flex-col items-center">
            <div className="mb-2.5 flex items-center justify-center">
              <img
                src={SYSTEM_WORDMARK_LOGO}
                alt="360 MANAGEMENT"
                className="h-10 sm:h-12 w-auto max-w-[260px] object-contain"
              />
            </div>
            <div className="text-sm sm:text-base font-bold text-brand-600">
              {REPORT_TABS.find((t) => t.id === reportType)?.label}
            </div>
            <div className="text-[11px] sm:text-xs text-slate-500 mt-1">
              Scope: {brandScope === 'ALL' ? 'All Consolidated Brands' : brandScope} · As of{' '}
              {asOf} · Currency: LKR
            </div>
          </div>

          {/* Live Double-Entry Audit Integrity Strip */}
          <div
            className={`no-print mb-5 rounded-xl border p-3.5 text-xs ${
              integrity.isHealthy
                ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                : 'bg-amber-50 border-amber-200 text-amber-900'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-bold">
                <ShieldCheck
                  className={`w-4 h-4 shrink-0 ${
                    integrity.isHealthy ? 'text-emerald-600' : 'text-amber-600'
                  }`}
                />
                <span>
                  {integrity.isHealthy
                    ? `Double-Entry Integrity Verified (${integrity.totalTransactionsChecked} vouchers audited)`
                    : `Double-Entry Audit Attention (${integrity.issues.length} item${integrity.issues.length === 1 ? '' : 's'})`}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-3 font-mono text-[11px]">
                <span>Opening Variance: {formatLKR(Math.abs(integrity.openingBalanceDiff))}</span>
                <span>TB Variance: {formatLKR(Math.abs(integrity.trialBalanceDiff))}</span>
                <span>Equation Diff: {formatLKR(Math.abs(integrity.equationDiff))}</span>
              </div>
            </div>
            {integrity.issues.length > 0 && (
              <ul className="mt-2 pt-2 border-t border-amber-200/80 space-y-1 text-[11px]">
                {integrity.issues.slice(0, 4).map((iss, idx) => (
                  <li key={idx} className="flex items-start gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-700" />
                    <span>{iss.message}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {reportType === 'pnl' && (
            <div className="max-w-2xl mx-auto space-y-6 text-xs">
              <div>
                <h3 className="font-bold text-slate-900 border-b border-slate-200 pb-2 mb-2">
                  Operating Revenue
                </h3>
                {pnl.incomeLines.map((l) => (
                  <div
                    key={l.code}
                    className="flex justify-between gap-3 py-2 border-b border-slate-50"
                  >
                    <span className="text-slate-700 min-w-0">
                      <span className="font-mono text-slate-400 mr-2">{l.code}</span>
                      {l.name}
                    </span>
                    <span className="font-mono tabular-nums font-semibold text-emerald-600 shrink-0">
                      {formatLKR(l.amount)}
                    </span>
                  </div>
                ))}
                {pnl.incomeLines.length === 0 && (
                  <div className="py-2 text-slate-400">No revenue recorded for this period.</div>
                )}
                <div className="flex justify-between gap-3 pt-2.5 font-bold text-slate-900">
                  <span>Total Revenue</span>
                  <span className="font-mono tabular-nums shrink-0">{formatLKR(pnl.totalIncome)}</span>
                </div>
              </div>

              <div>
                <h3 className="font-bold text-slate-900 border-b border-slate-200 pb-2 mb-2">
                  Direct Service Delivery Costs
                </h3>
                {pnl.directCostLines.map((l) => (
                  <div
                    key={l.code}
                    className="flex justify-between gap-3 py-2 border-b border-slate-50"
                  >
                    <span className="text-slate-700 min-w-0">
                      <span className="font-mono text-slate-400 mr-2">{l.code}</span>
                      {l.name}
                    </span>
                    <span className="font-mono tabular-nums font-semibold text-red-600 shrink-0">
                      {formatLKR(l.amount)}
                    </span>
                  </div>
                ))}
                <div className="flex justify-between gap-3 pt-2.5 font-bold text-slate-900 bg-slate-50 px-3 py-2 rounded-lg mt-2">
                  <span>Gross Profit</span>
                  <span className="font-mono tabular-nums shrink-0">{formatLKR(pnl.grossProfit)}</span>
                </div>
              </div>

              <div>
                <h3 className="font-bold text-slate-900 border-b border-slate-200 pb-2 mb-2">
                  Operating &amp; Administrative Expenses
                </h3>
                {pnl.operatingExpenseLines.map((l) => (
                  <div
                    key={l.code}
                    className="flex justify-between gap-3 py-2 border-b border-slate-50"
                  >
                    <span className="text-slate-700 min-w-0">
                      <span className="font-mono text-slate-400 mr-2">{l.code}</span>
                      {l.name}
                    </span>
                    <span className="font-mono tabular-nums font-semibold text-red-600 shrink-0">
                      {formatLKR(l.amount)}
                    </span>
                  </div>
                ))}
                <div className="flex justify-between gap-3 pt-2.5 font-bold text-slate-900">
                  <span>Total Operating Expenses</span>
                  <span className="font-mono tabular-nums shrink-0">
                    {formatLKR(pnl.totalOperatingExpenses)}
                  </span>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-red-50/40 border-t-2 border-brand-600 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-extrabold text-slate-900">Net Ordinary Income</div>
                  <div className="text-[11px] text-slate-500">
                    Net Profit Margin: {pnl.netMarginPct.toFixed(1)}%
                  </div>
                </div>
                <div
                  className={`text-base sm:text-lg font-mono tabular-nums font-extrabold ${
                    pnl.netProfit >= 0 ? 'text-emerald-600' : 'text-red-600'
                  }`}
                >
                  {formatLKR(pnl.netProfit)}
                </div>
              </div>
            </div>
          )}

          {reportType === 'balance_sheet' && (
            <div className="max-w-2xl mx-auto space-y-6 text-xs">
              <div
                className={`p-3 rounded-lg border flex items-center gap-2 font-semibold ${
                  bs.isBalanced
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                    : 'bg-red-50 border-red-200 text-red-700'
                }`}
              >
                {bs.isBalanced ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0" />
                )}
                <span>
                  {bs.isBalanced
                    ? 'Accounting Equation Verified: Assets = Liabilities + Equity'
                    : 'Out of Balance: Check Opening Balances in Chart of Accounts'}
                </span>
              </div>

              <div>
                <h3 className="font-bold text-slate-900 border-b border-slate-200 pb-2 mb-2">
                  Assets (Cash/Banks, A/R {links.arAccountCode}, Vendor Adv {links.vendorAdvanceAccountCode}, Staff Adv {links.staffAdvanceAccountCode}, Fixed Assets)
                </h3>
                {bs.assets
                  .filter((a) => a.balance !== 0)
                  .map((a) => (
                    <div
                      key={a.code}
                      className="flex justify-between gap-3 py-2 border-b border-slate-50"
                    >
                      <span className="min-w-0">
                        <span className="font-mono text-slate-400 mr-2">{a.code}</span>
                        {a.name}
                      </span>
                      <span className="font-mono tabular-nums font-semibold shrink-0">
                        {formatLKR(a.balance)}
                      </span>
                    </div>
                  ))}
                <div className="flex justify-between gap-3 pt-2.5 font-bold text-sm text-slate-900">
                  <span>Total Assets</span>
                  <span className="font-mono tabular-nums shrink-0">{formatLKR(bs.totalAssets)}</span>
                </div>
              </div>

              <div>
                <h3 className="font-bold text-slate-900 border-b border-slate-200 pb-2 mb-2">
                  Liabilities (A/P {links.apAccountCode}, Client Adv {links.clientAdvanceAccountCode}, EPF {links.epfPayableCode}, ETF {links.etfPayableCode}, Salaries {links.salariesPayableCode})
                </h3>
                {bs.liabilities
                  .filter((l) => l.balance !== 0)
                  .map((l) => (
                    <div
                      key={l.code}
                      className="flex justify-between gap-3 py-2 border-b border-slate-50"
                    >
                      <span className="min-w-0">
                        <span className="font-mono text-slate-400 mr-2">{l.code}</span>
                        {l.name}
                      </span>
                      <span className="font-mono tabular-nums font-semibold shrink-0">
                        {formatLKR(l.balance)}
                      </span>
                    </div>
                  ))}
                <div className="flex justify-between gap-3 pt-2.5 font-bold text-slate-900">
                  <span>Total Liabilities</span>
                  <span className="font-mono tabular-nums shrink-0">
                    {formatLKR(bs.totalLiabilities)}
                  </span>
                </div>
              </div>

              <div>
                <h3 className="font-bold text-slate-900 border-b border-slate-200 pb-2 mb-2">
                  Equity
                </h3>
                {bs.equity.map((e) => (
                  <div
                    key={e.code}
                    className="flex justify-between gap-3 py-2 border-b border-slate-50"
                  >
                    <span className="min-w-0">
                      <span className="font-mono text-slate-400 mr-2">{e.code}</span>
                      {e.name}
                    </span>
                    <span className="font-mono tabular-nums font-semibold shrink-0">
                      {formatLKR(e.balance)}
                    </span>
                  </div>
                ))}
                <div className="flex justify-between gap-3 py-2 border-b border-slate-50">
                  <span className="font-medium">Current Period Net Income</span>
                  <span className="font-mono tabular-nums font-semibold text-emerald-600 shrink-0">
                    {formatLKR(bs.currentNetIncome)}
                  </span>
                </div>
                <div className="flex justify-between gap-3 pt-3 font-extrabold text-sm text-slate-900">
                  <span>Total Liabilities &amp; Equity</span>
                  <span className="font-mono tabular-nums shrink-0">
                    {formatLKR(bs.totalLiabilitiesAndEquity)}
                  </span>
                </div>
              </div>
            </div>
          )}

          {reportType === 'trial_balance' && (
            <div className="space-y-4 text-xs">
              <div
                className={`p-3 rounded-lg border flex items-center gap-2 font-semibold ${
                  tb.isBalanced
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                    : 'bg-red-50 border-red-200 text-red-700'
                }`}
              >
                {tb.isBalanced ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0" />
                )}
                <span>
                  {tb.isBalanced
                    ? 'Trial Balance Verified: Total Debits Equal Total Credits'
                    : `Imbalance Detected: Difference of ${formatLKR(tb.difference)}`}
                </span>
              </div>

              <div className="w-full overflow-x-auto">
                <table className="w-full text-left min-w-[540px]">
                  <thead className="border-b-2 border-slate-200 text-slate-500">
                    <tr>
                      <th className="py-2.5 pr-3">Code &amp; Account</th>
                      <th className="py-2.5 pr-3">Category</th>
                      <th className="py-2.5 text-right pr-3">Debit (LKR)</th>
                      <th className="py-2.5 text-right">Credit (LKR)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {tb.rows.map((r) => (
                      <tr key={r.code}>
                        <td className="py-2.5 pr-3 font-medium text-slate-900">
                          <span className="font-mono text-slate-400 mr-2">{r.code}</span>
                          {r.name}
                        </td>
                        <td className="py-2.5 pr-3 text-slate-500">{r.category}</td>
                        <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                          {r.debit > 0 ? formatLKR(r.debit) : '—'}
                        </td>
                        <td className="py-2.5 text-right font-mono tabular-nums">
                          {r.credit > 0 ? formatLKR(r.credit) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="border-t-2 border-slate-900 font-bold text-slate-900">
                    <tr>
                      <td colSpan={2} className="py-3">
                        TOTAL
                      </td>
                      <td className="py-3 pr-3 text-right font-mono tabular-nums">
                        {formatLKR(tb.totalDebits)}
                      </td>
                      <td className="py-3 text-right font-mono tabular-nums">
                        {formatLKR(tb.totalCredits)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          )}

          {reportType === 'gl_detail' && (
            <div className="space-y-6 text-xs">
              {glReports.map((rep) => (
                <div
                  key={rep.account.code}
                  className="border border-slate-200 rounded-xl overflow-hidden"
                >
                  <div className="px-3.5 py-3 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                    <div>
                      <span className="font-mono font-bold text-brand-600 mr-2">
                        {rep.account.code}
                      </span>
                      <span className="font-bold text-slate-900">{rep.account.name}</span>
                      <span className="text-[11px] text-slate-400 ml-2">
                        ({rep.account.category})
                      </span>
                    </div>
                    <div className="font-mono tabular-nums text-slate-600 text-[11px] sm:text-xs">
                      Opening: <strong>{formatLKR(rep.openingBalance)}</strong> · Closing:{' '}
                      <strong className="text-slate-900">{formatLKR(rep.closingBalance)}</strong>
                    </div>
                  </div>
                  <div className="w-full overflow-x-auto">
                    <table className="w-full text-left min-w-[620px]">
                      <thead className="border-b border-slate-200 text-slate-500">
                        <tr>
                          <th className="py-2 px-3">Date</th>
                          <th className="py-2 px-3">Ref</th>
                          <th className="py-2 px-3">Party / Memo</th>
                          <th className="py-2 px-3 text-right">Debit</th>
                          <th className="py-2 px-3 text-right">Credit</th>
                          <th className="py-2 px-3 text-right">Balance</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {rep.entries.map((row, idx) => (
                          <tr key={`${row.ref}-${idx}`}>
                            <td className="py-2 px-3 font-mono text-slate-500 whitespace-nowrap">
                              {row.date}
                            </td>
                            <td className="py-2 px-3 font-mono font-semibold text-slate-800 whitespace-nowrap">
                              {row.ref}
                            </td>
                            <td className="py-2 px-3">
                              <span className="font-medium text-slate-900">{row.party}</span>{' '}
                              <span className="text-slate-400">· {row.description}</span>
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                              {row.debit > 0 ? formatLKR(row.debit) : '—'}
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                              {row.credit > 0 ? formatLKR(row.credit) : '—'}
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums font-bold whitespace-nowrap">
                              {formatLKR(row.runningBalance)}
                            </td>
                          </tr>
                        ))}
                        {rep.entries.length === 0 && (
                          <tr>
                            <td colSpan={6} className="py-4 text-center text-slate-400">
                              No postings in this period.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
              {glReports.length === 0 && (
                <div className="py-10 text-center text-slate-400">No ledger movements found.</div>
              )}
            </div>
          )}

          {(reportType === 'ar_aging' || reportType === 'ap_aging') && (
            <div className="w-full overflow-x-auto text-xs">
              <table className="w-full text-left min-w-[680px]">
                <thead className="border-b-2 border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2.5 pr-3">
                      {reportType === 'ar_aging' ? 'Client' : 'Vendor'}
                    </th>
                    <th className="py-2.5 text-right px-2">Current</th>
                    <th className="py-2.5 text-right px-2">1–30 Days</th>
                    <th className="py-2.5 text-right px-2">31–60 Days</th>
                    <th className="py-2.5 text-right px-2">61–90 Days</th>
                    <th className="py-2.5 text-right px-2">90+ Days</th>
                    <th className="py-2.5 text-right pl-2">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(reportType === 'ar_aging' ? arAging.rows : apAging.rows).map((r) => (
                    <tr key={r.party}>
                      <td className="py-2.5 pr-3">
                        <div className="font-semibold text-slate-900">{r.party}</div>
                        <div className="text-[11px] text-slate-400">{r.brand}</div>
                      </td>
                      <td className="py-2.5 text-right px-2 font-mono tabular-nums">
                        {formatLKR(r.current)}
                      </td>
                      <td className="py-2.5 text-right px-2 font-mono tabular-nums">
                        {formatLKR(r.days1to30)}
                      </td>
                      <td className="py-2.5 text-right px-2 font-mono tabular-nums">
                        {formatLKR(r.days31to60)}
                      </td>
                      <td className="py-2.5 text-right px-2 font-mono tabular-nums">
                        {formatLKR(r.days61to90)}
                      </td>
                      <td className="py-2.5 text-right px-2 font-mono tabular-nums text-red-600">
                        {formatLKR(r.days90plus)}
                      </td>
                      <td className="py-2.5 text-right pl-2 font-mono tabular-nums font-bold">
                        {formatLKR(r.total)}
                      </td>
                    </tr>
                  ))}
                  {(reportType === 'ar_aging' ? arAging.rows : apAging.rows).length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-400">
                        No open aging balances as of {asOf}.
                      </td>
                    </tr>
                  )}
                </tbody>
                <tfoot className="border-t-2 border-slate-900 font-bold text-slate-900">
                  <tr>
                    <td className="py-3 pr-3">TOTAL</td>
                    <td className="py-3 text-right px-2 font-mono tabular-nums">
                      {formatLKR((reportType === 'ar_aging' ? arAging : apAging).totals.current)}
                    </td>
                    <td className="py-3 text-right px-2 font-mono tabular-nums">
                      {formatLKR((reportType === 'ar_aging' ? arAging : apAging).totals.days1to30)}
                    </td>
                    <td className="py-3 text-right px-2 font-mono tabular-nums">
                      {formatLKR((reportType === 'ar_aging' ? arAging : apAging).totals.days31to60)}
                    </td>
                    <td className="py-3 text-right px-2 font-mono tabular-nums">
                      {formatLKR((reportType === 'ar_aging' ? arAging : apAging).totals.days61to90)}
                    </td>
                    <td className="py-3 text-right px-2 font-mono tabular-nums">
                      {formatLKR((reportType === 'ar_aging' ? arAging : apAging).totals.days90plus)}
                    </td>
                    <td className="py-3 text-right pl-2 font-mono tabular-nums">
                      {formatLKR((reportType === 'ar_aging' ? arAging : apAging).totals.total)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}

          {reportType === 'payroll_audit' && (
            <div className="w-full overflow-x-auto text-xs">
              <table className="w-full text-left min-w-[720px]">
                <thead className="border-b-2 border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2.5 pr-3">Month &amp; Brand</th>
                    <th className="py-2.5 text-right px-2">Staff</th>
                    <th className="py-2.5 text-right px-2">Gross Pay</th>
                    <th className="py-2.5 text-right px-2">EPF Emp (8%)</th>
                    <th className="py-2.5 text-right px-2">EPF Er (12%)</th>
                    <th className="py-2.5 text-right px-2">Total EPF (20%)</th>
                    <th className="py-2.5 text-right px-2">ETF Er (3%)</th>
                    <th className="py-2.5 text-right pl-2">Net Paid</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredPayroll.map((p) => (
                    <tr key={p.id}>
                      <td className="py-2.5 pr-3">
                        <div className="font-semibold text-slate-900">{p.brand}</div>
                        <div className="font-mono text-[11px] text-slate-400">
                          {p.month} · {p.id}
                        </div>
                      </td>
                      <td className="py-2.5 text-right px-2 font-mono">{p.employeeCount}</td>
                      <td className="py-2.5 text-right px-2 font-mono tabular-nums">
                        {formatLKR(p.totalGross)}
                      </td>
                      <td className="py-2.5 text-right px-2 font-mono tabular-nums">
                        {formatLKR(p.totalEpfEmployee)}
                      </td>
                      <td className="py-2.5 text-right px-2 font-mono tabular-nums">
                        {formatLKR(p.totalEpfEmployer)}
                      </td>
                      <td className="py-2.5 text-right px-2 font-mono tabular-nums font-bold">
                        {formatLKR(p.totalEpfEmployee + p.totalEpfEmployer)}
                      </td>
                      <td className="py-2.5 text-right px-2 font-mono tabular-nums font-bold">
                        {formatLKR(p.totalEtfEmployer)}
                      </td>
                      <td className="py-2.5 text-right pl-2 font-mono tabular-nums font-bold text-emerald-600">
                        {formatLKR(p.totalNetPay)}
                      </td>
                    </tr>
                  ))}
                  {filteredPayroll.length === 0 && (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-slate-400">
                        No payroll runs generated for this filter.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          {reportType === 'coa' && (
            <div className="w-full overflow-x-auto text-xs">
              <table className="w-full text-left min-w-[540px]">
                <thead className="border-b-2 border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2.5 pr-3">Code &amp; Account</th>
                    <th className="py-2.5 pr-3">Category</th>
                    <th className="py-2.5 pr-3">Brand</th>
                    <th className="py-2.5 text-right">Balance (LKR)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {ledgers.map((l) => (
                    <tr key={l.code}>
                      <td className="py-2.5 pr-3 font-semibold text-slate-900">
                        <span className="font-mono text-brand-600 mr-2">{l.code}</span>
                        {l.name}
                      </td>
                      <td className="py-2.5 pr-3 text-slate-500">{l.category}</td>
                      <td className="py-2.5 pr-3 text-slate-500">{l.brand}</td>
                      <td className="py-2.5 text-right font-mono tabular-nums font-bold">
                        {formatLKR(l.balance)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {reportType === 'tasks' && (
            <div className="w-full overflow-x-auto text-xs">
              <table className="w-full text-left min-w-[600px]">
                <thead className="border-b-2 border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2.5 pr-3">Service Task</th>
                    <th className="py-2.5 pr-3">Client</th>
                    <th className="py-2.5 pr-3">Status</th>
                    <th className="py-2.5 text-right px-2">Fee</th>
                    <th className="py-2.5 text-right px-2">Paid</th>
                    <th className="py-2.5 text-right pl-2">Balance Due</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredTasks.map((t) => (
                    <tr key={t.id}>
                      <td className="py-2.5 pr-3 font-semibold text-slate-900">{t.title}</td>
                      <td className="py-2.5 pr-3 text-slate-600">{t.client}</td>
                      <td className="py-2.5 pr-3 text-slate-500">{t.status}</td>
                      <td className="py-2.5 text-right px-2 font-mono tabular-nums">
                        {formatLKR(t.fee)}
                      </td>
                      <td className="py-2.5 text-right px-2 font-mono tabular-nums text-emerald-600">
                        {formatLKR(t.amountPaid)}
                      </td>
                      <td className="py-2.5 text-right pl-2 font-mono tabular-nums font-bold text-red-600">
                        {formatLKR(t.balanceDue)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {reportType === 'recon' && (
            <div className="w-full overflow-x-auto text-xs">
              <table className="w-full text-left min-w-[540px]">
                <thead className="border-b-2 border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2.5 pr-3">Ref</th>
                    <th className="py-2.5 pr-3">Date</th>
                    <th className="py-2.5 pr-3">Bank Account</th>
                    <th className="py-2.5 text-right px-2">Cleared Items</th>
                    <th className="py-2.5 text-right pl-2">Ending Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {reconciliations.map((r) => (
                    <tr key={r.id}>
                      <td className="py-2.5 pr-3 font-mono font-semibold">{r.id}</td>
                      <td className="py-2.5 pr-3 font-mono text-slate-500">{r.date}</td>
                      <td className="py-2.5 pr-3">
                        {r.account} — {r.accountName}
                      </td>
                      <td className="py-2.5 text-right px-2 font-mono tabular-nums">
                        {r.clearedCount}
                      </td>
                      <td className="py-2.5 text-right pl-2 font-mono tabular-nums font-bold text-emerald-600">
                        {formatLKR(r.statementBalance)}
                      </td>
                    </tr>
                  ))}
                  {reconciliations.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-400">
                        No reconciliation snapshots saved yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

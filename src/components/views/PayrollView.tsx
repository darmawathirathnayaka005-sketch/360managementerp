import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileDown,
  FileSpreadsheet,
  FileText,
  Landmark,
  Play,
  Printer,
  Trash2,
} from 'lucide-react';
import type {
  AttendanceRecord,
  BrandDefinition,
  BrandName,
  ComputedLedger,
  EmployeeRecord,
  ErpSettings,
  ExpenseRecord,
  ModuleId,
  PayrollRun,
  PayrollSlipLine,
} from '../../types/erp';
import {
  computePayrollPreview,
  formatLKR,
  getReconcilableLedgers,
  getTodayISO,
  resolveAccountingLinks,
  type PayrollSettlementMode,
} from '../../utils/accounting';
import { downloadPayslipDocument } from '../../utils/documentDownload';
import {
  buildPayrollSheetDataset,
  exportDatasetToExcel,
  exportDatasetToPDF,
} from '../../utils/reportExport';

interface PayrollViewProps {
  brands: BrandDefinition[];
  allowedBrands: BrandName[];
  employees: EmployeeRecord[];
  attendance: AttendanceRecord[];
  expenses: ExpenseRecord[];
  payrollRuns: PayrollRun[];
  ledgers: ComputedLedger[];
  settings: ErpSettings;
  onGeneratePayroll: (month: string, brand: string) => Promise<void>;
  onPostPayrollToAccounting: (
    run: PayrollRun,
    payAccountCode?: string,
    mode?: PayrollSettlementMode
  ) => Promise<void>;
  onSettlePayrollLiability?: (params: {
    kind: 'salaries' | 'epf' | 'etf';
    amount: number;
    payAccountCode: string;
    brand: string;
    month?: string;
  }) => Promise<void>;
  onNavigate?: (tab: ModuleId) => void;
  onDeletePayrollRun: (id: string) => void;
  onPrintPayslip: (slip: { run: PayrollRun; line: PayrollSlipLine }) => void;
}

export function PayrollView({
  brands,
  allowedBrands,
  employees,
  attendance,
  expenses,
  payrollRuns,
  ledgers,
  settings,
  onGeneratePayroll,
  onPostPayrollToAccounting,
  onSettlePayrollLiability,
  onNavigate,
  onDeletePayrollRun,
  onPrintPayslip,
}: PayrollViewProps) {
  const links = resolveAccountingLinks(settings, ledgers);
  const bankLedgers = getReconcilableLedgers(ledgers, settings);

  const [selectedMonth, setSelectedMonth] = useState(() => getTodayISO().slice(0, 7));
  const [selectedBrand, setSelectedBrand] = useState<string>(
    allowedBrands.includes('Hire Now Lanka') ? 'Hire Now Lanka' : allowedBrands[0] || 'Hire Now Lanka'
  );
  const [payAccountCode, setPayAccountCode] = useState(
    links.defaultBankCode || bankLedgers[0]?.code || '1010'
  );
  const [settlementMode, setSettlementMode] = useState<PayrollSettlementMode>('direct_bank');
  const [activeRunId, setActiveRunId] = useState<string | null>(payrollRuns[0]?.id || null);

  const activePayAccount = bankLedgers.some((b) => b.code === payAccountCode)
    ? payAccountCode
    : links.defaultBankCode || bankLedgers[0]?.code || '1010';
  const brandDef = brands.find((b) => b.name === selectedBrand);

  const activeSalaryCode =
    brandDef?.defaultSalaryLedger ||
    (selectedBrand === 'Hire Now Lanka' ? links.manpowerWagesExpenseCode : links.salariesExpenseCode);
  const activeOtCode = brandDef?.defaultOtLedger || links.otExpenseCode;
  const salariesPayableBal = ledgers.find((l) => l.code === links.salariesPayableCode)?.balance || 0;
  const epfPayableBal = ledgers.find((l) => l.code === links.epfPayableCode)?.balance || 0;
  const etfPayableBal = ledgers.find((l) => l.code === links.etfPayableCode)?.balance || 0;

  const livePreview = useMemo(
    () =>
      computePayrollPreview(
        employees,
        attendance,
        selectedMonth,
        selectedBrand,
        brandDef,
        settings,
        expenses
      ),
    [attendance, brandDef, employees, expenses, selectedBrand, selectedMonth, settings]
  );

  const selectedSavedRun = payrollRuns.find((r) => r.id === activeRunId) || payrollRuns[0] || null;

  const handleDownloadPayrollExcel = (
    lines: PayrollSlipLine[],
    month: string,
    brand: string,
    runId?: string
  ) => {
    exportDatasetToExcel(buildPayrollSheetDataset(lines, month, brand, runId));
  };

  const handleDownloadPayrollPDF = async (
    lines: PayrollSlipLine[],
    month: string,
    brand: string,
    runId?: string
  ) => {
    await exportDatasetToPDF(buildPayrollSheetDataset(lines, month, brand, runId), {
      companyName: settings?.companyName,
    });
  };

  return (
    <div className="space-y-6">
      {/* Payroll Generator Controls */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 flex-1">
            <div>
              <label htmlFor="prMonth" className="block text-xs font-semibold text-slate-600 mb-1">
                Payroll Month
              </label>
              <input
                id="prMonth"
                type="month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-mono text-slate-900"
              />
            </div>
            <div>
              <label htmlFor="prBrand" className="block text-xs font-semibold text-slate-600 mb-1">
                Brand / Division
              </label>
              <select
                id="prBrand"
                value={selectedBrand}
                onChange={(e) => setSelectedBrand(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-semibold text-slate-900"
              >
                {allowedBrands.map((b) => (
                  <option key={b} value={b}>
                    {b} ({employees.filter((e) => e.brand === b && e.status === 'Active').length} active)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="prBank" className="block text-xs font-semibold text-slate-600 mb-1">
                Disbursement Bank / Cash Account
              </label>
              <select
                id="prBank"
                value={activePayAccount}
                onChange={(e) => setPayAccountCode(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
              >
                {bankLedgers.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.code} — {l.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="prPostMode" className="block text-xs font-semibold text-slate-600 mb-1">
                Ledger Posting Mode
              </label>
              <select
                id="prPostMode"
                value={settlementMode}
                onChange={(e) => setSettlementMode(e.target.value as PayrollSettlementMode)}
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-semibold text-slate-900"
              >
                <option value="direct_bank">Direct Bank Disbursement</option>
                <option value="accrued_payable">
                  Accrue to Salaries Payable ({links.salariesPayableCode})
                </option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                void handleDownloadPayrollPDF(livePreview.lines, selectedMonth, selectedBrand)
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white hover:bg-red-50 text-brand-700 border border-brand-200 text-xs font-semibold cursor-pointer"
            >
              <FileDown className="w-3.5 h-3.5" />
              Preview PDF
            </button>
            <button
              type="button"
              onClick={() =>
                handleDownloadPayrollExcel(livePreview.lines, selectedMonth, selectedBrand)
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Preview Excel
            </button>
            <button
              type="button"
              onClick={() => onGeneratePayroll(selectedMonth, selectedBrand)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              Generate &amp; Save Payroll Run
            </button>
          </div>
        </div>

        {/* Live Calculation Summary Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3 pt-3 border-t border-slate-100">
          <div>
            <div className="text-[11px] text-slate-500">Employees</div>
            <div className="text-sm font-mono font-bold text-slate-900">{livePreview.lines.length}</div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">Total Basic + Allow</div>
            <div className="text-sm font-mono font-bold tabular-nums text-slate-900">
              {formatLKR(livePreview.totalBasic + livePreview.totalAllowances)}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">OT Pay (From Att.)</div>
            <div className="text-sm font-mono font-bold tabular-nums text-blue-600">
              {formatLKR(livePreview.totalOtPay)}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">EPF Emp (8%)</div>
            <div className="text-sm font-mono font-bold tabular-nums text-red-600">
              -{formatLKR(livePreview.totalEpfEmployee)}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">Employer EPF (12%) + ETF (3%)</div>
            <div className="text-sm font-mono font-bold tabular-nums text-amber-700">
              {formatLKR(livePreview.totalEpfEmployer + livePreview.totalEtfEmployer)}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">Net Salary Payable</div>
            <div className="text-sm font-mono font-bold tabular-nums text-emerald-600">
              {formatLKR(livePreview.totalNetPay)}
            </div>
          </div>
        </div>
        {/* Live COA Mapping & Statutory Liability Settlement */}
        <div className="pt-3 border-t border-slate-100 flex flex-col xl:flex-row xl:items-center justify-between gap-3 text-[11px]">
          <div className="flex flex-wrap items-center gap-2 text-slate-600 font-mono">
            <span className="font-sans font-semibold text-slate-700">Active COA Links:</span>
            <span className="px-2 py-0.5 rounded bg-slate-100">Salary {activeSalaryCode}</span>
            <span className="px-2 py-0.5 rounded bg-slate-100">OT {activeOtCode}</span>
            <span className="px-2 py-0.5 rounded bg-slate-100">Er EPF/ETF {links.epfEmployerExpenseCode}</span>
            <span className="px-2 py-0.5 rounded bg-slate-100">Adv {links.staffAdvanceAccountCode}</span>
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('settings')}
                className="font-sans font-semibold text-brand-600 hover:underline cursor-pointer ml-1"
              >
                Configure Links
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-slate-500">
              Salaries Payable ({links.salariesPayableCode}):{' '}
              <strong className="font-mono text-slate-900">{formatLKR(salariesPayableBal)}</strong>
            </span>
            {onSettlePayrollLiability && salariesPayableBal > 0.01 && (
              <button
                type="button"
                onClick={() =>
                  void onSettlePayrollLiability({
                    kind: 'salaries',
                    amount: salariesPayableBal,
                    payAccountCode: activePayAccount,
                    brand: selectedBrand,
                    month: selectedMonth,
                  })
                }
                className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-900 text-white font-semibold cursor-pointer"
              >
                Settle Salaries
              </button>
            )}
            <span className="text-slate-500 ml-1">
              EPF ({links.epfPayableCode}):{' '}
              <strong className="font-mono text-slate-900">{formatLKR(epfPayableBal)}</strong>
            </span>
            {onSettlePayrollLiability && epfPayableBal > 0.01 && (
              <button
                type="button"
                onClick={() =>
                  void onSettlePayrollLiability({
                    kind: 'epf',
                    amount: epfPayableBal,
                    payAccountCode: activePayAccount,
                    brand: selectedBrand,
                    month: selectedMonth,
                  })
                }
                className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer"
              >
                Remit EPF
              </button>
            )}
            <span className="text-slate-500 ml-1">
              ETF ({links.etfPayableCode}):{' '}
              <strong className="font-mono text-slate-900">{formatLKR(etfPayableBal)}</strong>
            </span>
            {onSettlePayrollLiability && etfPayableBal > 0.01 && (
              <button
                type="button"
                onClick={() =>
                  void onSettlePayrollLiability({
                    kind: 'etf',
                    amount: etfPayableBal,
                    payAccountCode: activePayAccount,
                    brand: selectedBrand,
                    month: selectedMonth,
                  })
                }
                className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer"
              >
                Remit ETF
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Saved Payroll Runs & Accounting Integration */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 sm:px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Saved Payroll Runs &amp; Ledger Posting ({payrollRuns.length})
            </h2>
            <p className="text-xs text-slate-500">
              Posts a single balanced split voucher linking Salaries ({activeSalaryCode}), OT ({activeOtCode}), Employer EPF/ETF ({links.epfEmployerExpenseCode}), EPF Payable ({links.epfPayableCode}), ETF Payable ({links.etfPayableCode}) &amp; Staff Advances ({links.staffAdvanceAccountCode}).
            </p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs min-w-[740px]">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-3 px-4 font-semibold">Run ID &amp; Month</th>
                <th className="py-3 px-4 font-semibold">Brand &amp; Staff</th>
                <th className="py-3 px-4 font-semibold text-right">Gross + OT</th>
                <th className="py-3 px-4 font-semibold text-right">EPF (20%) &amp; ETF (3%)</th>
                <th className="py-3 px-4 font-semibold text-right">Net Payable</th>
                <th className="py-3 px-4 font-semibold">Accounting Status</th>
                <th className="py-3 px-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {payrollRuns.map((run) => (
                <tr
                  key={run.id}
                  onClick={() => setActiveRunId(run.id)}
                  className={`cursor-pointer hover:bg-red-50/20 ${
                    selectedSavedRun?.id === run.id ? 'bg-red-50/30' : ''
                  }`}
                >
                  <td className="py-3 px-4">
                    <div className="font-mono font-bold text-slate-900">{run.id}</div>
                    <div className="text-[11px] font-mono text-slate-400">Month: {run.month}</div>
                  </td>
                  <td className="py-3 px-4">
                    <div className="font-semibold text-slate-900">{run.brand}</div>
                    <div className="text-[11px] text-slate-500">{run.employeeCount} employees</div>
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold">
                    <div>{formatLKR(run.totalGross)}</div>
                    <div className="text-[10px] text-slate-400">OT {formatLKR(run.totalOtPay)}</div>
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">
                    <div>EPF {formatLKR(run.totalEpfEmployee + run.totalEpfEmployer)}</div>
                    <div className="text-[10px] text-slate-400">ETF {formatLKR(run.totalEtfEmployer)}</div>
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-emerald-600">
                    {formatLKR(run.totalNetPay)}
                  </td>
                  <td className="py-3 px-4">
                    {run.postedToAccounting ? (
                      <span className="inline-flex items-center gap-1 text-emerald-600 font-semibold">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Posted ({run.expenseRef || run.journalRef})
                      </span>
                    ) : (
                      <span className="text-amber-600 font-semibold">Draft (Not Posted)</span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                    {!run.postedToAccounting && (
                      <button
                        type="button"
                        onClick={() => onPostPayrollToAccounting(run, activePayAccount, settlementMode)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer mr-1.5"
                      >
                        <Landmark className="w-3 h-3" />
                        Post to Ledgers
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        void handleDownloadPayrollPDF(run.lines, run.month, run.brand, run.id)
                      }
                      aria-label={`Download PDF paysheet ${run.id}`}
                      title="Download PDF"
                      className="p-1.5 rounded-lg text-slate-500 hover:text-brand-600 hover:bg-red-50 cursor-pointer mr-1"
                    >
                      <FileDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleDownloadPayrollExcel(run.lines, run.month, run.brand, run.id)
                      }
                      aria-label={`Download Excel paysheet ${run.id}`}
                      title="Download Excel"
                      className="p-1.5 rounded-lg text-slate-500 hover:text-emerald-600 hover:bg-emerald-50 cursor-pointer mr-1"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeletePayrollRun(run.id)}
                      aria-label={`Delete payroll run ${run.id}`}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
              {payrollRuns.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    No saved payroll runs yet. Select a month and brand above and click &ldquo;Generate &amp; Save Payroll Run&rdquo;.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Detailed Paysheet Lines (Saved Run if selected, else Live Preview) */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 sm:px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-brand-600 shrink-0" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {selectedSavedRun
                  ? `Paysheet Breakdown — ${selectedSavedRun.brand} (${selectedSavedRun.month})`
                  : `Live Payroll Preview — ${selectedBrand} (${selectedMonth})`}
              </h3>
              <p className="text-xs text-slate-500">
                Download the complete payroll sheet as PDF/Excel or export any individual employee payslip.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                const target = selectedSavedRun;
                void handleDownloadPayrollPDF(
                  target ? target.lines : livePreview.lines,
                  target ? target.month : selectedMonth,
                  target ? target.brand : selectedBrand,
                  target?.id
                );
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold cursor-pointer"
            >
              <FileDown className="w-3.5 h-3.5" />
              PDF
            </button>
            <button
              type="button"
              onClick={() => {
                const target = selectedSavedRun;
                handleDownloadPayrollExcel(
                  target ? target.lines : livePreview.lines,
                  target ? target.month : selectedMonth,
                  target ? target.brand : selectedBrand,
                  target?.id
                );
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Excel
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-red-50 text-brand-700 border border-brand-200 text-xs font-semibold cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Print Sheet
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs min-w-[780px]">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-4 font-semibold">Employee</th>
                <th className="py-2.5 px-3 font-semibold text-right">Days / OT Hrs</th>
                <th className="py-2.5 px-3 font-semibold text-right">Basic</th>
                <th className="py-2.5 px-3 font-semibold text-right">Allowances</th>
                <th className="py-2.5 px-3 font-semibold text-right">OT Pay</th>
                <th className="py-2.5 px-3 font-semibold text-right">EPF 8%</th>
                <th className="py-2.5 px-3 font-semibold text-right">Adv. Ded</th>
                <th className="py-2.5 px-3 font-semibold text-right">Net Pay</th>
                <th className="py-2.5 px-4 font-semibold text-right">Payslip</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(selectedSavedRun ? selectedSavedRun.lines : livePreview.lines).map((line) => (
                <tr key={line.employeeId} className="hover:bg-red-50/20">
                  <td className="py-2.5 px-4">
                    <div className="font-semibold text-slate-900">
                      <span className="font-mono text-slate-400 mr-1.5">{line.empNo}</span>
                      {line.employeeName}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {line.department} · {line.designation}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                    {line.daysWorked}d · {line.otHours}h OT
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatLKR(line.basicSalary)}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatLKR(line.allowances)}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-blue-600">
                    {formatLKR(line.otPay)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-red-600">
                    -{formatLKR(line.epfEmployee)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-500">
                    {line.advanceDeduction > 0 ? `-${formatLKR(line.advanceDeduction)}` : '—'}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-emerald-600">
                    {formatLKR(line.netSalary)}
                  </td>
                  <td className="py-2.5 px-4 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => {
                        const targetRun: PayrollRun = selectedSavedRun || {
                          id: `PREVIEW-${selectedMonth}`,
                          ownerId: '',
                          month: selectedMonth,
                          brand: selectedBrand,
                          generatedDate: getTodayISO(),
                          employeeCount: livePreview.lines.length,
                          totalBasic: livePreview.totalBasic,
                          totalAllowances: livePreview.totalAllowances,
                          totalOtPay: livePreview.totalOtPay,
                          totalGross: livePreview.totalGross,
                          totalEpfEmployee: livePreview.totalEpfEmployee,
                          totalAdvanceDeduction: livePreview.totalAdvanceDeduction,
                          totalNetPay: livePreview.totalNetPay,
                          totalEpfEmployer: livePreview.totalEpfEmployer,
                          totalEtfEmployer: livePreview.totalEtfEmployer,
                          postedToAccounting: false,
                          creatorName: '',
                          lines: livePreview.lines,
                        };
                        downloadPayslipDocument(targetRun, line, settings);
                      }}
                      aria-label={`Download payslip for ${line.employeeName}`}
                      title="Download HTML Payslip"
                      className="inline-flex items-center gap-1 p-1.5 rounded-md bg-slate-100 hover:bg-red-50 text-slate-700 hover:text-brand-700 text-[11px] font-semibold cursor-pointer mr-1.5"
                    >
                      <Download className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const dummyRun: PayrollRun = selectedSavedRun || {
                          id: `PREVIEW-${selectedMonth}`,
                          ownerId: '',
                          month: selectedMonth,
                          brand: selectedBrand,
                          generatedDate: getTodayISO(),
                          employeeCount: livePreview.lines.length,
                          totalBasic: livePreview.totalBasic,
                          totalAllowances: livePreview.totalAllowances,
                          totalOtPay: livePreview.totalOtPay,
                          totalGross: livePreview.totalGross,
                          totalEpfEmployee: livePreview.totalEpfEmployee,
                          totalAdvanceDeduction: livePreview.totalAdvanceDeduction,
                          totalNetPay: livePreview.totalNetPay,
                          totalEpfEmployer: livePreview.totalEpfEmployer,
                          totalEtfEmployer: livePreview.totalEtfEmployer,
                          postedToAccounting: false,
                          creatorName: '',
                          lines: livePreview.lines,
                        };
                        onPrintPayslip({ run: dummyRun, line });
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-red-50 hover:bg-brand-600 text-brand-700 hover:text-white text-[11px] font-semibold cursor-pointer transition-colors"
                    >
                      <Printer className="w-3 h-3" />
                      Payslip
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

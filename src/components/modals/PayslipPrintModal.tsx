import { Download, FileDown, Printer, X } from 'lucide-react';
import type { ErpSettings, PayrollRun, PayrollSlipLine } from '../../types/erp';
import { formatLKR } from '../../utils/accounting';
import { downloadPayslipDocument } from '../../utils/documentDownload';
import { downloadPayslipPDF } from '../../utils/reportExport';

const SYSTEM_WORDMARK_LOGO = '/assets/aistudio/360_Logo_-_Black_Text__PNG__a57518a5_a57518a5.png';

interface PayslipPrintModalProps {
  slip: { run: PayrollRun; line: PayrollSlipLine } | null;
  settings?: ErpSettings;
  onClose: () => void;
}

export function PayslipPrintModal({ slip, settings, onClose }: PayslipPrintModalProps) {
  if (!slip) return null;
  const { run, line } = slip;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="payslip-print-title"
      className="fixed inset-0 z-50 bg-slate-900/35 backdrop-blur-[1px] flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto"
    >
      <div className="print-only-container bg-white border border-slate-200 rounded-xl w-full max-w-2xl overflow-hidden my-auto shadow-xl">
        <div className="no-print px-4 sm:px-6 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <h3 id="payslip-print-title" className="text-xs sm:text-sm font-bold text-slate-900 truncate">
            Employee Payslip — {line.employeeName} ({run.month})
          </h3>
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void downloadPayslipPDF(run, line, settings)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              <FileDown className="w-3.5 h-3.5" />
              Download PDF
            </button>
            <button
              type="button"
              onClick={() => downloadPayslipDocument(run, line, settings)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white hover:bg-red-50 text-brand-700 border border-brand-200 text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              HTML
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              Print
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close payslip preview"
              className="p-1.5 rounded-lg text-slate-400 hover:text-brand-600 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-4 sm:p-8 space-y-5 sm:space-y-6 bg-white text-slate-900">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between border-b-2 border-brand-600 pb-5 gap-3 sm:gap-4">
            <div>
              <div className="w-48 sm:w-56 h-12 sm:h-14 overflow-hidden flex items-center justify-start mb-1">
                <img
                  src={SYSTEM_WORDMARK_LOGO}
                  alt="360 MANAGEMENT"
                  className="w-full h-auto scale-[1.36] object-contain mix-blend-multiply"
                />
              </div>
              <div className="text-xs text-slate-500">
                {settings?.companyName || '360management (PVT) Ltd'} · {run.brand}
              </div>
            </div>
            <div className="sm:text-right">
              <div className="text-base font-extrabold text-brand-700">SALARY PAYSLIP</div>
              <div className="font-mono text-xs text-slate-500 mt-1">Period: {run.month}</div>
              <div className="font-mono text-xs text-slate-500">Run Ref: {run.id}</div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 text-xs bg-slate-50 p-3.5 sm:p-4 rounded-lg border border-slate-200">
            <div>
              <div className="text-slate-500">Employee Name &amp; ID</div>
              <div className="font-bold text-slate-900 mt-0.5">
                {line.employeeName} <span className="font-mono text-slate-500">({line.empNo})</span>
              </div>
            </div>
            <div>
              <div className="text-slate-500">Department &amp; Designation</div>
              <div className="font-semibold text-slate-900 mt-0.5">
                {line.department} · {line.designation}
              </div>
            </div>
            <div>
              <div className="text-slate-500">Attendance &amp; Regular Hours</div>
              <div className="font-mono font-semibold text-slate-900 mt-0.5">
                {line.daysWorked} days · {line.regularHours} hrs
              </div>
            </div>
            <div>
              <div className="text-slate-500">Overtime Hours</div>
              <div className="font-mono font-semibold text-slate-900 mt-0.5">{line.otHours} hrs</div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs">
            <div>
              <h4 className="font-bold text-slate-900 border-b border-slate-200 pb-2 mb-2">
                Earnings
              </h4>
              <div className="space-y-2">
                <div className="flex justify-between">
                  <span className="text-slate-600">Basic Salary</span>
                  <span className="font-mono tabular-nums font-semibold">
                    {formatLKR(line.basicSalary)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Allowances</span>
                  <span className="font-mono tabular-nums font-semibold">
                    {formatLKR(line.allowances)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Overtime Pay ({line.otHours} hrs)</span>
                  <span className="font-mono tabular-nums font-semibold">{formatLKR(line.otPay)}</span>
                </div>
                <div className="flex justify-between pt-2 border-t border-slate-200 font-bold text-slate-900">
                  <span>Gross Earnings</span>
                  <span className="font-mono tabular-nums">{formatLKR(line.grossSalary)}</span>
                </div>
              </div>
            </div>

            <div>
              <h4 className="font-bold text-slate-900 border-b border-slate-200 pb-2 mb-2">
                Deductions &amp; Statutory
              </h4>
              <div className="space-y-2">
                <div className="flex justify-between">
                  <span className="text-slate-600">EPF Employee (8%)</span>
                  <span className="font-mono tabular-nums font-semibold text-red-700">
                    -{formatLKR(line.epfEmployee)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Salary Advance Recovery</span>
                  <span className="font-mono tabular-nums font-semibold text-red-700">
                    -{formatLKR(line.advanceDeduction)}
                  </span>
                </div>
                <div className="flex justify-between pt-2 border-t border-slate-200 text-slate-500">
                  <span>Employer EPF (12%)</span>
                  <span className="font-mono tabular-nums">{formatLKR(line.epfEmployer)}</span>
                </div>
                <div className="flex justify-between text-slate-500">
                  <span>Employer ETF (3%)</span>
                  <span className="font-mono tabular-nums">{formatLKR(line.etfEmployer)}</span>
                </div>
              </div>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-red-50/40 border border-red-200 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs sm:text-sm font-extrabold text-slate-900">
              NET SALARY PAYABLE (LKR)
            </span>
            <span className="text-lg sm:text-xl font-mono tabular-nums font-extrabold text-emerald-700">
              {formatLKR(line.netSalary)}
            </span>
          </div>

          <div className="pt-4 border-t border-slate-200 text-center text-[11px] text-slate-500">
            Confidential payroll statement generated by{' '}
            {settings?.companyName || '360management (PVT) Ltd'}.
          </div>
        </div>
      </div>
    </div>
  );
}

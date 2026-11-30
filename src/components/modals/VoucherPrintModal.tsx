import { Download, FileDown, Printer, X } from 'lucide-react';
import type { ComputedLedger, ErpSettings, ExpenseRecord, SaleRecord } from '../../types/erp';
import {
  formatLKR,
  getExpensePostingLines,
  getSalePostingLines,
} from '../../utils/accounting';
import { downloadVoucherDocument } from '../../utils/documentDownload';
import { downloadVoucherPDF } from '../../utils/reportExport';

const SYSTEM_WORDMARK_LOGO = '/assets/aistudio/360_Logo_-_Black_Text__PNG__a57518a5_a57518a5.png';

export type VoucherTarget =
  | { type: 'sale'; record: SaleRecord }
  | { type: 'expense'; record: ExpenseRecord };

interface VoucherPrintModalProps {
  voucher: VoucherTarget | null;
  ledgers: ComputedLedger[];
  settings?: ErpSettings;
  onClose: () => void;
}

export function VoucherPrintModal({ voucher, ledgers, settings, onClose }: VoucherPrintModalProps) {
  if (!voucher) return null;

  const isSale = voucher.type === 'sale';
  const r = voucher.record;

  const postingLines = isSale
    ? getSalePostingLines(voucher.record)
    : getExpensePostingLines(voucher.record);

  const titleLabel = isSale
    ? voucher.record.entryType === 'client_advance'
      ? 'CLIENT ADVANCE RECEIPT'
      : voucher.record.entryType === 'invoice'
      ? 'TAX INVOICE (A/R)'
      : 'OFFICIAL PAYMENT RECEIPT'
    : voucher.record.entryType === 'vendor_advance'
    ? 'VENDOR ADVANCE VOUCHER'
    : voucher.record.entryType === 'staff_advance'
    ? 'STAFF ADVANCE VOUCHER'
    : 'PAYMENT VOUCHER';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="voucher-print-title"
      className="fixed inset-0 z-50 bg-slate-900/35 backdrop-blur-[1px] flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto"
    >
      <div className="print-only-container bg-white border border-slate-200 rounded-xl w-full max-w-2xl overflow-hidden my-auto shadow-xl">
        <div className="no-print px-4 sm:px-6 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <h3 id="voucher-print-title" className="text-xs sm:text-sm font-bold text-slate-900 truncate">
            {titleLabel} — {r.id}
          </h3>
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void downloadVoucherPDF(voucher, ledgers, settings)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              <FileDown className="w-3.5 h-3.5" />
              Download PDF
            </button>
            <button
              type="button"
              onClick={() => downloadVoucherDocument(voucher, ledgers, settings)}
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
              aria-label="Close voucher preview"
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
                {settings?.companyName || '360management (PVT) Ltd'} ·{' '}
                {settings?.address || 'Colombo, Sri Lanka'}
              </div>
              <div className="text-xs font-semibold text-slate-800 mt-1">Division: {r.brand}</div>
            </div>
            <div className="sm:text-right shrink-0">
              <div className="text-sm font-extrabold text-brand-700">{titleLabel}</div>
              <div className="font-mono text-xs text-slate-500 mt-1">Ref: {r.id}</div>
              <div className="font-mono text-xs text-slate-500">Date: {r.date}</div>
              {r.dueDate && <div className="font-mono text-xs text-slate-500">Due: {r.dueDate}</div>}
            </div>
          </div>

          <div className="w-full overflow-x-auto">
            <table className="w-full text-xs sm:text-sm border-collapse min-w-[300px]">
              <tbody className="divide-y divide-slate-200">
                <tr>
                  <td className="py-2.5 sm:py-3 font-semibold text-slate-500 w-32 sm:w-44 align-top">
                    {isSale ? 'Client Name' : 'Expense Title'}
                  </td>
                  <td className="py-2.5 sm:py-3 font-semibold text-slate-900 break-words">
                    {isSale ? voucher.record.client : voucher.record.title}
                  </td>
                </tr>
                {!isSale && voucher.record.vendor && (
                  <tr>
                    <td className="py-2.5 sm:py-3 font-semibold text-slate-500">Payee / Vendor</td>
                    <td className="py-2.5 sm:py-3 text-slate-900">{voucher.record.vendor}</td>
                  </tr>
                )}
                {!isSale && (
                  <tr>
                    <td className="py-2.5 sm:py-3 font-semibold text-slate-500">Expense Category</td>
                    <td className="py-2.5 sm:py-3 text-slate-900">{voucher.record.category}</td>
                  </tr>
                )}
                {isSale && voucher.record.description && (
                  <tr>
                    <td className="py-2.5 sm:py-3 font-semibold text-slate-500">Description</td>
                    <td className="py-2.5 sm:py-3 text-slate-900">{voucher.record.description}</td>
                  </tr>
                )}
                {isSale && voucher.record.taskId && (
                  <tr>
                    <td className="py-2.5 sm:py-3 font-semibold text-slate-500">Linked Service Task</td>
                    <td className="py-2.5 sm:py-3 font-mono text-slate-900">{voucher.record.taskId}</td>
                  </tr>
                )}
                <tr>
                  <td className="py-2.5 sm:py-3 font-semibold text-slate-500">Payment Method</td>
                  <td className="py-2.5 sm:py-3 text-slate-900">{r.method}</td>
                </tr>
                <tr>
                  <td className="py-2.5 sm:py-3 font-semibold text-slate-500 align-top">
                    Double-Entry Posting
                  </td>
                  <td className="py-2.5 sm:py-3 font-mono text-xs text-slate-700 space-y-1">
                    {postingLines.map((line, idx) => {
                      const acctName =
                        ledgers.find((l) => l.code === line.ledgerCode)?.name || line.ledgerCode;
                      return (
                        <div key={idx} className="flex items-center justify-between gap-2">
                          <span className="min-w-0 break-words">
                            <span
                              className={
                                line.side === 'DR'
                                  ? 'font-bold text-emerald-700'
                                  : 'font-bold text-slate-500'
                              }
                            >
                              {line.side}
                            </span>{' '}
                            {line.ledgerCode} — {acctName}
                          </span>
                          <span className="tabular-nums shrink-0">{formatLKR(line.amount)}</span>
                        </div>
                      );
                    })}
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 sm:py-3 font-semibold text-slate-500">Authorized By</td>
                  <td className="py-2.5 sm:py-3 text-slate-900">{r.creatorName}</td>
                </tr>
                <tr>
                  <td className="py-3 sm:py-4 font-bold text-slate-900">Total Amount (LKR)</td>
                  <td
                    className={`py-3 sm:py-4 font-mono tabular-nums text-lg sm:text-xl font-extrabold ${
                      isSale ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    {formatLKR(r.amount)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="pt-5 border-t border-slate-200 text-center text-xs text-slate-500">
            Computer-generated accounting voucher —{' '}
            {settings?.companyName || '360management (PVT) Ltd'} Enterprise ERP.
          </div>
        </div>
      </div>
    </div>
  );
}

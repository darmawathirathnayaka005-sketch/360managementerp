import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import type {
  ComputedLedger,
  ComputedTask,
  ErpSettings,
  ExpenseRecord,
  PayrollRun,
  PayrollSlipLine,
  ReconciliationReport,
  SaleRecord,
} from '../types/erp';
import {
  formatLKR,
  getExpensePostingLines,
  getSalePostingLines,
  type AgingReport,
  type BalanceSheetReport,
  type GeneralLedgerAccountReport,
  type ProfitAndLossReport,
  type TrialBalanceReport,
} from './accounting';
import { analyzeTaskHealth } from './projectAnalytics';

export type ReportExportType =
  | 'pnl'
  | 'balance_sheet'
  | 'trial_balance'
  | 'gl_detail'
  | 'ar_aging'
  | 'ap_aging'
  | 'payroll_audit'
  | 'coa'
  | 'tasks'
  | 'recon';

export interface ReportDataset {
  title: string;
  subtitle: string;
  sheetName: string;
  fileBaseName: string;
  headers: string[];
  rows: (string | number)[][];
  footerRow?: (string | number)[];
  numericColIndices: number[];
}

export interface BuildReportDatasetParams {
  reportType: ReportExportType;
  brandScope: string;
  asOf: string;
  pnl: ProfitAndLossReport;
  bs: BalanceSheetReport;
  tb: TrialBalanceReport;
  glReports: GeneralLedgerAccountReport[];
  arAging: AgingReport;
  apAging: AgingReport;
  filteredPayroll: PayrollRun[];
  ledgers: ComputedLedger[];
  filteredTasks: ComputedTask[];
  reconciliations: ReconciliationReport[];
}

export function buildReportExportDataset(params: BuildReportDatasetParams): ReportDataset {
  const {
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
  } = params;

  const scopeLabel = brandScope === 'ALL' ? 'All Consolidated Brands' : brandScope;
  const subtitle = `Scope: ${scopeLabel} · As of ${asOf} · Currency: LKR`;

  switch (reportType) {
    case 'pnl':
      return {
        title: 'Profit & Loss Statement',
        subtitle,
        sheetName: 'Profit & Loss',
        fileBaseName: '360management_Profit_and_Loss',
        headers: ['Section', 'Code', 'Account Name', 'Amount (LKR)'],
        rows: [
          ...pnl.incomeLines.map((l) => ['Operating Revenue', l.code, l.name, Number(l.amount.toFixed(2))]),
          ['Total Revenue', '', '', Number(pnl.totalIncome.toFixed(2))],
          ...pnl.directCostLines.map((l) => ['Direct Cost', l.code, l.name, Number(l.amount.toFixed(2))]),
          ['Gross Profit', '', '', Number(pnl.grossProfit.toFixed(2))],
          ...pnl.operatingExpenseLines.map((l) => [
            'Operating Expense',
            l.code,
            l.name,
            Number(l.amount.toFixed(2)),
          ]),
          ['Total Operating Expenses', '', '', Number(pnl.totalOperatingExpenses.toFixed(2))],
        ],
        footerRow: [
          `Net Ordinary Income (${pnl.netMarginPct.toFixed(1)}% Margin)`,
          '',
          '',
          Number(pnl.netProfit.toFixed(2)),
        ],
        numericColIndices: [3],
      };

    case 'balance_sheet':
      return {
        title: 'Balance Sheet',
        subtitle,
        sheetName: 'Balance Sheet',
        fileBaseName: '360management_Balance_Sheet',
        headers: ['Section', 'Code', 'Account Name', 'Balance (LKR)'],
        rows: [
          ...bs.assets
            .filter((a) => a.balance !== 0)
            .map((a) => ['Asset', a.code, a.name, Number(a.balance.toFixed(2))]),
          ['Total Assets', '', '', Number(bs.totalAssets.toFixed(2))],
          ...bs.liabilities
            .filter((l) => l.balance !== 0)
            .map((l) => ['Liability', l.code, l.name, Number(l.balance.toFixed(2))]),
          ['Total Liabilities', '', '', Number(bs.totalLiabilities.toFixed(2))],
          ...bs.equity.map((e) => ['Equity', e.code, e.name, Number(e.balance.toFixed(2))]),
          ['Equity', '', 'Current Period Net Income', Number(bs.currentNetIncome.toFixed(2))],
        ],
        footerRow: ['Total Liabilities & Equity', '', '', Number(bs.totalLiabilitiesAndEquity.toFixed(2))],
        numericColIndices: [3],
      };

    case 'trial_balance':
      return {
        title: 'Trial Balance',
        subtitle,
        sheetName: 'Trial Balance',
        fileBaseName: '360management_Trial_Balance',
        headers: ['Code', 'Account Name', 'Category', 'Debit (LKR)', 'Credit (LKR)'],
        rows: tb.rows.map((r) => [
          r.code,
          r.name,
          r.category,
          Number(r.debit.toFixed(2)),
          Number(r.credit.toFixed(2)),
        ]),
        footerRow: ['TOTAL', '', '', Number(tb.totalDebits.toFixed(2)), Number(tb.totalCredits.toFixed(2))],
        numericColIndices: [3, 4],
      };

    case 'gl_detail': {
      const rows: (string | number)[][] = [];
      for (const rep of glReports) {
        rows.push([
          rep.account.code,
          rep.account.name,
          '',
          'OPENING',
          '',
          'Opening Balance',
          0,
          0,
          Number(rep.openingBalance.toFixed(2)),
        ]);
        for (const e of rep.entries) {
          rows.push([
            rep.account.code,
            rep.account.name,
            e.date,
            e.ref,
            e.party,
            e.description,
            Number(e.debit.toFixed(2)),
            Number(e.credit.toFixed(2)),
            Number(e.runningBalance.toFixed(2)),
          ]);
        }
      }
      return {
        title: 'General Ledger Detail Report',
        subtitle,
        sheetName: 'General Ledger',
        fileBaseName: '360management_General_Ledger_Detail',
        headers: ['Code', 'Account', 'Date', 'Ref', 'Party', 'Description', 'Debit', 'Credit', 'Balance'],
        rows,
        numericColIndices: [6, 7, 8],
      };
    }

    case 'ar_aging':
      return {
        title: 'A/R Aging Report (Receivables)',
        subtitle,
        sheetName: 'AR Aging',
        fileBaseName: '360management_AR_Aging_Report',
        headers: ['Client', 'Brand', 'Current', '1-30 Days', '31-60 Days', '61-90 Days', '90+ Days', 'Total Due'],
        rows: arAging.rows.map((r) => [
          r.party,
          r.brand,
          Number(r.current.toFixed(2)),
          Number(r.days1to30.toFixed(2)),
          Number(r.days31to60.toFixed(2)),
          Number(r.days61to90.toFixed(2)),
          Number(r.days90plus.toFixed(2)),
          Number(r.total.toFixed(2)),
        ]),
        footerRow: [
          'TOTAL',
          '',
          Number(arAging.totals.current.toFixed(2)),
          Number(arAging.totals.days1to30.toFixed(2)),
          Number(arAging.totals.days31to60.toFixed(2)),
          Number(arAging.totals.days61to90.toFixed(2)),
          Number(arAging.totals.days90plus.toFixed(2)),
          Number(arAging.totals.total.toFixed(2)),
        ],
        numericColIndices: [2, 3, 4, 5, 6, 7],
      };

    case 'ap_aging':
      return {
        title: 'A/P Aging Report (Payables)',
        subtitle,
        sheetName: 'AP Aging',
        fileBaseName: '360management_AP_Aging_Report',
        headers: ['Vendor', 'Brand', 'Current', '1-30 Days', '31-60 Days', '61-90 Days', '90+ Days', 'Total Payable'],
        rows: apAging.rows.map((r) => [
          r.party,
          r.brand,
          Number(r.current.toFixed(2)),
          Number(r.days1to30.toFixed(2)),
          Number(r.days31to60.toFixed(2)),
          Number(r.days61to90.toFixed(2)),
          Number(r.days90plus.toFixed(2)),
          Number(r.total.toFixed(2)),
        ]),
        footerRow: [
          'TOTAL',
          '',
          Number(apAging.totals.current.toFixed(2)),
          Number(apAging.totals.days1to30.toFixed(2)),
          Number(apAging.totals.days31to60.toFixed(2)),
          Number(apAging.totals.days61to90.toFixed(2)),
          Number(apAging.totals.days90plus.toFixed(2)),
          Number(apAging.totals.total.toFixed(2)),
        ],
        numericColIndices: [2, 3, 4, 5, 6, 7],
      };

    case 'payroll_audit':
      return {
        title: 'EPF / ETF & Payroll Audit',
        subtitle,
        sheetName: 'Payroll Audit',
        fileBaseName: '360management_EPF_ETF_Audit',
        headers: [
          'Run ID',
          'Month',
          'Brand',
          'Staff',
          'Gross Pay',
          'EPF Emp (8%)',
          'EPF Er (12%)',
          'Total EPF (20%)',
          'ETF Er (3%)',
          'Net Pay',
        ],
        rows: filteredPayroll.map((p) => [
          p.id,
          p.month,
          p.brand,
          p.employeeCount,
          Number(p.totalGross.toFixed(2)),
          Number(p.totalEpfEmployee.toFixed(2)),
          Number(p.totalEpfEmployer.toFixed(2)),
          Number((p.totalEpfEmployee + p.totalEpfEmployer).toFixed(2)),
          Number(p.totalEtfEmployer.toFixed(2)),
          Number(p.totalNetPay.toFixed(2)),
        ]),
        numericColIndices: [3, 4, 5, 6, 7, 8, 9],
      };

    case 'coa':
      return {
        title: 'Chart of Accounts Balances',
        subtitle,
        sheetName: 'Chart of Accounts',
        fileBaseName: '360management_COA_Report',
        headers: ['Code', 'Account Name', 'Category', 'Brand', 'Balance (LKR)'],
        rows: ledgers.map((l) => [l.code, l.name, l.category, l.brand, Number(l.balance.toFixed(2))]),
        numericColIndices: [4],
      };

    case 'tasks':
      return {
        title: 'Task Financials & Receivables',
        subtitle,
        sheetName: 'Task Financials',
        fileBaseName: '360management_Task_Financials',
        headers: ['Task ID', 'Title', 'Brand', 'Client', 'Status', 'Total Fee', 'Paid', 'Balance Due'],
        rows: filteredTasks.map((t) => [
          t.id,
          t.title,
          t.brand,
          t.client,
          t.status,
          Number(t.fee.toFixed(2)),
          Number(t.amountPaid.toFixed(2)),
          Number(t.balanceDue.toFixed(2)),
        ]),
        numericColIndices: [5, 6, 7],
      };

    case 'recon':
      return {
        title: 'Bank Reconciliation Summary',
        subtitle,
        sheetName: 'Bank Reconciliation',
        fileBaseName: '360management_Reconciliation_Summary',
        headers: ['Ref', 'Date', 'Bank Account', 'Cleared Items', 'Statement Balance (LKR)'],
        rows: reconciliations.map((r) => [
          r.id,
          r.date,
          `${r.account} - ${r.accountName}`,
          r.clearedCount,
          Number(r.statementBalance.toFixed(2)),
        ]),
        numericColIndices: [3, 4],
      };
  }
}

export function buildPayrollSheetDataset(
  lines: PayrollSlipLine[],
  month: string,
  brand: string,
  runId?: string
): ReportDataset {
  const totalBasic = lines.reduce((s, l) => s + l.basicSalary, 0);
  const totalAllow = lines.reduce((s, l) => s + l.allowances, 0);
  const totalOt = lines.reduce((s, l) => s + l.otPay, 0);
  const totalGross = lines.reduce((s, l) => s + l.grossSalary, 0);
  const totalEpfEmp = lines.reduce((s, l) => s + l.epfEmployee, 0);
  const totalAdv = lines.reduce((s, l) => s + l.advanceDeduction, 0);
  const totalNet = lines.reduce((s, l) => s + l.netSalary, 0);
  const totalEpfEr = lines.reduce((s, l) => s + l.epfEmployer, 0);
  const totalEtfEr = lines.reduce((s, l) => s + l.etfEmployer, 0);

  return {
    title: `Payroll Sheet — ${brand} (${month})`,
    subtitle: `${runId ? `Run Ref: ${runId} · ` : ''}Staff: ${lines.length} · Currency: LKR`,
    sheetName: 'Payroll Sheet',
    fileBaseName: `360management_Payroll_${brand.replace(/\s+/g, '_')}_${month}`,
    headers: [
      'Emp No',
      'Employee Name',
      'Department',
      'Days',
      'OT Hrs',
      'Basic',
      'Allowances',
      'OT Pay',
      'Gross Pay',
      'EPF 8%',
      'Adv. Ded.',
      'Net Pay',
      'EPF 12%',
      'ETF 3%',
    ],
    rows: lines.map((l) => [
      l.empNo,
      l.employeeName,
      l.department,
      l.daysWorked,
      l.otHours,
      Number(l.basicSalary.toFixed(2)),
      Number(l.allowances.toFixed(2)),
      Number(l.otPay.toFixed(2)),
      Number(l.grossSalary.toFixed(2)),
      Number(l.epfEmployee.toFixed(2)),
      Number(l.advanceDeduction.toFixed(2)),
      Number(l.netSalary.toFixed(2)),
      Number(l.epfEmployer.toFixed(2)),
      Number(l.etfEmployer.toFixed(2)),
    ]),
    footerRow: [
      'TOTAL',
      `${lines.length} Staff`,
      '',
      '',
      '',
      Number(totalBasic.toFixed(2)),
      Number(totalAllow.toFixed(2)),
      Number(totalOt.toFixed(2)),
      Number(totalGross.toFixed(2)),
      Number(totalEpfEmp.toFixed(2)),
      Number(totalAdv.toFixed(2)),
      Number(totalNet.toFixed(2)),
      Number(totalEpfEr.toFixed(2)),
      Number(totalEtfEr.toFixed(2)),
    ],
    numericColIndices: [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13],
  };
}

interface LogoAsset {
  dataUrl: string;
  aspectRatio: number;
}

const HORIZONTAL_LOGO_PATH = '/assets/360-logo-horizontal.png';
const DEFAULT_LOGO_ASPECT_RATIO = 1164 / 287;
let cachedLogoAsset: LogoAsset | null | undefined;

async function getLogoAsset(): Promise<LogoAsset | null> {
  if (cachedLogoAsset !== undefined) return cachedLogoAsset;
  if (typeof window === 'undefined' || typeof fetch === 'undefined') {
    cachedLogoAsset = null;
    return null;
  }
  try {
    const res = await fetch(HORIZONTAL_LOGO_PATH);
    if (!res.ok) {
      cachedLogoAsset = null;
      return null;
    }
    const blob = await res.blob();
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
      reader.onerror = () => reject(new Error('Logo read failed'));
      reader.readAsDataURL(blob);
    });
    if (!dataUrl) {
      cachedLogoAsset = null;
      return null;
    }
    const aspectRatio = await new Promise<number>((resolve) => {
      const img = new Image();
      img.onload = () => {
        if (img.naturalWidth > 0 && img.naturalHeight > 0) {
          resolve(img.naturalWidth / img.naturalHeight);
        } else {
          resolve(DEFAULT_LOGO_ASPECT_RATIO);
        }
      };
      img.onerror = () => resolve(DEFAULT_LOGO_ASPECT_RATIO);
      img.src = dataUrl;
    });
    cachedLogoAsset = { dataUrl, aspectRatio };
    return cachedLogoAsset;
  } catch {
    cachedLogoAsset = null;
    return null;
  }
}

function drawBrandLogo(
  doc: jsPDF,
  logo: LogoAsset | null,
  x: number,
  y: number,
  targetHeight: number,
  maxWidth: number,
  fallbackCompany: string
): void {
  if (logo) {
    let drawHeight = targetHeight;
    let drawWidth = drawHeight * logo.aspectRatio;
    if (drawWidth > maxWidth) {
      drawWidth = maxWidth;
      drawHeight = drawWidth / logo.aspectRatio;
    }
    const verticalOffset = (targetHeight - drawHeight) / 2;
    doc.addImage(logo.dataUrl, 'PNG', x, y + verticalOffset, drawWidth, drawHeight, undefined, 'FAST');
  } else {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(15, 23, 42);
    doc.text(fallbackCompany, x, y + targetHeight * 0.65);
  }
}

export function exportDatasetToExcel(dataset: ReportDataset, customFilename?: string): void {
  const aoa: (string | number)[][] = [
    ['360management (PVT) Ltd'],
    [dataset.title],
    [dataset.subtitle],
    [],
    dataset.headers,
    ...dataset.rows,
  ];
  if (dataset.footerRow) {
    aoa.push(dataset.footerRow);
  }

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  const colWidths = dataset.headers.map((hdr, colIdx) => {
    let maxLen = hdr.length;
    for (const row of dataset.rows) {
      const cellLen = String(row[colIdx] ?? '').length;
      if (cellLen > maxLen) maxLen = cellLen;
    }
    if (dataset.footerRow) {
      const fLen = String(dataset.footerRow[colIdx] ?? '').length;
      if (fLen > maxLen) maxLen = fLen;
    }
    return { wch: Math.min(44, Math.max(12, maxLen + 4)) };
  });
  ws['!cols'] = colWidths;

  const wb = XLSX.utils.book_new();
  const safeSheet = dataset.sheetName.replace(/[\\/?*[\]:]/g, '').slice(0, 31) || 'Report';
  XLSX.utils.book_append_sheet(wb, ws, safeSheet);

  const base = (customFilename || dataset.fileBaseName).replace(/\.xlsx$/i, '');
  XLSX.writeFile(wb, `${base}.xlsx`);
}

function formatPdfCell(val: string | number | undefined, isNumeric: boolean): string {
  if (val === undefined || val === null || val === '') return '';
  if (isNumeric && typeof val === 'number') {
    return val.toLocaleString('en-US', {
      minimumFractionDigits: Number.isInteger(val) && Math.abs(val) < 1000 && val < 50 ? 0 : 2,
      maximumFractionDigits: 2,
    });
  }
  return String(val);
}

export async function exportDatasetToPDF(
  dataset: ReportDataset,
  options?: { companyName?: string; customFilename?: string }
): Promise<void> {
  const isWide = dataset.headers.length >= 7;
  const doc = new jsPDF({
    orientation: isWide ? 'landscape' : 'portrait',
    unit: 'pt',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 36;

  // Corporate Red accent top rule
  doc.setFillColor(237, 28, 36);
  doc.rect(0, 0, pageWidth, 6, 'F');

  const logo = await getLogoAsset();
  drawBrandLogo(doc, logo, marginX, 20, 34, 155, options?.companyName || '360management (PVT) Ltd');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(204, 22, 30);
  doc.text(dataset.title, pageWidth - marginX, 34, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(dataset.subtitle, pageWidth - marginX, 49, { align: 'right' });

  doc.setDrawColor(237, 28, 36);
  doc.setLineWidth(1.2);
  doc.line(marginX, 66, pageWidth - marginX, 66);

  const numericSet = new Set(dataset.numericColIndices);
  const bodyRows = dataset.rows.map((row) =>
    row.map((cell, idx) => formatPdfCell(cell, numericSet.has(idx)))
  );

  const footRows = dataset.footerRow
    ? [dataset.footerRow.map((cell, idx) => formatPdfCell(cell, numericSet.has(idx)))]
    : undefined;

  const columnStyles: Record<number, { halign: 'left' | 'right' }> = {};
  dataset.headers.forEach((_, idx) => {
    columnStyles[idx] = { halign: numericSet.has(idx) ? 'right' : 'left' };
  });

  autoTable(doc, {
    startY: 78,
    margin: { left: marginX, right: marginX, bottom: 42 },
    head: [dataset.headers],
    body: bodyRows,
    foot: footRows,
    theme: 'grid',
    headStyles: {
      fillColor: [237, 28, 36],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8.5,
    },
    footStyles: {
      fillColor: [254, 242, 242],
      textColor: [153, 27, 27],
      fontStyle: 'bold',
      fontSize: 8.5,
    },
    styles: {
      fontSize: 8,
      cellPadding: 5,
      textColor: [15, 23, 42],
      lineColor: [226, 232, 240],
      lineWidth: 0.5,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles,
    didDrawPage: (data) => {
      const pageCount = doc.getNumberOfPages();
      const pageHeight = doc.internal.pageSize.getHeight();
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text(
        `${options?.companyName || '360management (PVT) Ltd'} · Enterprise Accounting Report`,
        marginX,
        pageHeight - 20
      );
      doc.text(
        `Page ${data.pageNumber} of ${pageCount}`,
        pageWidth - marginX,
        pageHeight - 20,
        { align: 'right' }
      );
    },
  });

  const base = (options?.customFilename || dataset.fileBaseName).replace(/\.pdf$/i, '');
  doc.save(`${base}.pdf`);
}

export async function downloadVoucherPDF(
  voucher: { type: 'sale'; record: SaleRecord } | { type: 'expense'; record: ExpenseRecord },
  ledgers: ComputedLedger[],
  settings?: ErpSettings
): Promise<void> {
  const isSale = voucher.type === 'sale';
  const r = voucher.record;
  const company = settings?.companyName || '360management (PVT) Ltd';
  const lines = isSale ? getSalePostingLines(voucher.record) : getExpensePostingLines(voucher.record);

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

  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 40;

  doc.setFillColor(237, 28, 36);
  doc.rect(0, 0, pageWidth, 6, 'F');

  const logo = await getLogoAsset();
  drawBrandLogo(doc, logo, marginX, 22, 36, 165, company);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(15, 23, 42);
  doc.text(titleLabel, pageWidth - marginX, 34, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Ref: ${r.id}   |   Date: ${r.date}`, pageWidth - marginX, 50, { align: 'right' });
  doc.text(`Division: ${r.brand}`, pageWidth - marginX, 64, { align: 'right' });

  doc.setDrawColor(237, 28, 36);
  doc.setLineWidth(1.5);
  doc.line(marginX, 78, pageWidth - marginX, 78);

  const metaRows: [string, string][] = [
    [isSale ? 'Client Name' : 'Expense Title', isSale ? voucher.record.client : voucher.record.title],
    [
      isSale ? 'Description' : 'Vendor / Category',
      isSale
        ? voucher.record.description || 'Service engagement'
        : `${voucher.record.vendor || 'Direct'} · ${voucher.record.category}`,
    ],
    ['Payment Method', r.method],
    ['Authorized By', r.creatorName],
  ];
  if (r.dueDate) metaRows.push(['Due Date', r.dueDate]);

  autoTable(doc, {
    startY: 94,
    margin: { left: marginX, right: marginX },
    body: metaRows,
    theme: 'plain',
    styles: { fontSize: 9.5, cellPadding: 5, textColor: [15, 23, 42] },
    columnStyles: {
      0: { fontStyle: 'bold', textColor: [100, 116, 139], cellWidth: 130 },
      1: { fontStyle: 'bold' },
    },
  });

  const tableStartY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 180;

  autoTable(doc, {
    startY: tableStartY + 14,
    margin: { left: marginX, right: marginX },
    head: [['Side', 'Ledger Account', 'Debit (LKR)', 'Credit (LKR)']],
    body: lines.map((ln) => {
      const acct = ledgers.find((l) => l.code === ln.ledgerCode)?.name || ln.ledgerCode;
      return [
        ln.side,
        `${ln.ledgerCode} — ${acct}`,
        ln.side === 'DR' ? formatLKR(ln.amount) : '—',
        ln.side === 'CR' ? formatLKR(ln.amount) : '—',
      ];
    }),
    foot: [['', 'TOTAL DOCUMENT VALUE', '', formatLKR(r.amount)]],
    theme: 'grid',
    headStyles: { fillColor: [237, 28, 36], textColor: [255, 255, 255], fontSize: 9 },
    footStyles: { fillColor: [254, 242, 242], textColor: [153, 27, 27], fontStyle: 'bold', fontSize: 10 },
    columnStyles: {
      0: { cellWidth: 46 },
      2: { halign: 'right' },
      3: { halign: 'right' },
    },
    styles: { fontSize: 9, cellPadding: 6 },
  });

  const slug = r.id.replace(/[^a-zA-Z0-9_-]/g, '_');
  doc.save(`360management_${isSale ? 'Invoice' : 'Voucher'}_${slug}.pdf`);
}

export async function downloadPayslipPDF(
  run: PayrollRun,
  line: PayrollSlipLine,
  settings?: ErpSettings
): Promise<void> {
  const company = settings?.companyName || '360management (PVT) Ltd';
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 40;

  doc.setFillColor(237, 28, 36);
  doc.rect(0, 0, pageWidth, 6, 'F');

  const logo = await getLogoAsset();
  drawBrandLogo(doc, logo, marginX, 22, 36, 165, company);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(15, 23, 42);
  doc.text('SALARY PAYSLIP', pageWidth - marginX, 34, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Period: ${run.month}   |   Run Ref: ${run.id}`, pageWidth - marginX, 50, { align: 'right' });
  doc.text(`${company} · ${run.brand}`, pageWidth - marginX, 64, { align: 'right' });

  doc.setDrawColor(237, 28, 36);
  doc.setLineWidth(1.5);
  doc.line(marginX, 78, pageWidth - marginX, 78);

  autoTable(doc, {
    startY: 94,
    margin: { left: marginX, right: marginX },
    body: [
      ['Employee', `${line.employeeName} (${line.empNo})`, 'Department', `${line.department} · ${line.designation}`],
      ['Attendance', `${line.daysWorked} days · ${line.regularHours} hrs`, 'Overtime', `${line.otHours} hrs`],
    ],
    theme: 'grid',
    styles: { fontSize: 9, cellPadding: 6 },
  });

  const yAfterMeta = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 160;

  autoTable(doc, {
    startY: yAfterMeta + 16,
    margin: { left: marginX, right: marginX },
    head: [['Earnings / Statutory Item', 'Amount (LKR)']],
    body: [
      ['Basic Salary', formatLKR(line.basicSalary)],
      ['Allowances', formatLKR(line.allowances)],
      [`Overtime Pay (${line.otHours} hrs)`, formatLKR(line.otPay)],
      ['Gross Earnings', formatLKR(line.grossSalary)],
      ['EPF Employee Deduction (8%)', `-${formatLKR(line.epfEmployee)}`],
      ['Salary Advance Recovery', `-${formatLKR(line.advanceDeduction)}`],
      ['Employer EPF Contribution (12% Memo)', formatLKR(line.epfEmployer)],
      ['Employer ETF Contribution (3% Memo)', formatLKR(line.etfEmployer)],
    ],
    foot: [['NET SALARY PAYABLE (LKR)', formatLKR(line.netSalary)]],
    theme: 'grid',
    headStyles: { fillColor: [237, 28, 36], textColor: [255, 255, 255], fontSize: 9 },
    footStyles: { fillColor: [254, 242, 242], textColor: [153, 27, 27], fontStyle: 'bold', fontSize: 10.5 },
    columnStyles: { 1: { halign: 'right' } },
    styles: { fontSize: 9, cellPadding: 6 },
  });

  const slug = `${line.empNo}_${run.month}`.replace(/[^a-zA-Z0-9_-]/g, '_');
  doc.save(`360management_Payslip_${slug}.pdf`);
}

export async function exportProjectBriefToPDF(
  task: ComputedTask,
  settings?: ErpSettings
): Promise<void> {
  const company = settings?.companyName || '360management (PVT) Ltd';
  const analysis = analyzeTaskHealth(task);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 40;

  doc.setFillColor(237, 28, 36);
  doc.rect(0, 0, pageWidth, 6, 'F');

  const logo = await getLogoAsset();
  drawBrandLogo(doc, logo, marginX, 22, 36, 165, company);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(15, 23, 42);
  doc.text('PROJECT EXECUTIVE BRIEF', pageWidth - marginX, 34, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`${task.id} · ${task.brand} · ${task.status}`, pageWidth - marginX, 50, { align: 'right' });
  doc.text(`Health: ${analysis.computedHealth} · Deadline: ${task.deadline}`, pageWidth - marginX, 64, {
    align: 'right',
  });

  doc.setDrawColor(237, 28, 36);
  doc.setLineWidth(1.5);
  doc.line(marginX, 78, pageWidth - marginX, 78);

  autoTable(doc, {
    startY: 94,
    margin: { left: marginX, right: marginX },
    body: [
      ['Project Deliverable', task.title, 'Client', task.client],
      ['Lead Owner', task.assignee || task.creatorName, 'Priority', task.priority || 'Medium'],
      [
        'Execution Progress',
        `${Math.round(task.stageProgress)}% (${analysis.completedStages}/${(task.stages || []).length} stages)`,
        'Schedule Pace',
        `${analysis.scheduleBurnPct}% elapsed (${task.daysLeft < 0 ? `${Math.abs(task.daysLeft)}d overdue` : `${task.daysLeft}d left`})`,
      ],
      [
        'Agreed Fee',
        formatLKR(task.fee),
        'Collected / Balance',
        `${formatLKR(task.amountPaid)} paid · ${formatLKR(task.balanceDue)} due`,
      ],
      ['Next Decision', task.nextDecision || 'None recorded', 'Deliverable Notes', task.notes || '—'],
    ],
    theme: 'grid',
    styles: { fontSize: 8.5, cellPadding: 5 },
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 105, fillColor: [248, 250, 252] },
      2: { fontStyle: 'bold', cellWidth: 105, fillColor: [248, 250, 252] },
    },
  });

  const y1 = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 220;

  autoTable(doc, {
    startY: y1 + 14,
    margin: { left: marginX, right: marginX },
    head: [['#', 'Stage / Milestone', 'Status', 'Target Date', 'Milestone Fee (LKR)', 'Notes']],
    body:
      (task.stages || []).length > 0
        ? (task.stages || []).map((st, idx) => [
            idx + 1,
            st.title,
            st.status,
            st.dueDate || '—',
            st.milestoneFee ? formatLKR(st.milestoneFee) : '—',
            st.notes || '—',
          ])
        : [['—', 'No milestone stages defined yet.', '—', '—', '—', '—']],
    theme: 'grid',
    headStyles: { fillColor: [237, 28, 36], textColor: [255, 255, 255], fontSize: 8.5 },
    styles: { fontSize: 8, cellPadding: 5 },
    columnStyles: { 4: { halign: 'right' } },
  });

  const y2 = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 340;

  if ((task.decisionNotes || []).length > 0 || (task.progressNotes || []).length > 0) {
    const decisionRows = (task.decisionNotes || []).map((dn) => [
      'Decision',
      dn.timestamp,
      dn.author,
      `${dn.decision}${dn.impact ? ` (Impact: ${dn.impact})` : ''}`,
    ]);
    const progressRows = (task.progressNotes || []).slice(0, 12).map((pn) => [
      'Progress',
      pn.timestamp,
      pn.author,
      pn.note,
    ]);
    autoTable(doc, {
      startY: y2 + 14,
      margin: { left: marginX, right: marginX },
      head: [['Type', 'Timestamp', 'Author', 'Decision / Progress Update']],
      body: [...decisionRows, ...progressRows],
      theme: 'grid',
      headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontSize: 8.5 },
      styles: { fontSize: 8, cellPadding: 5 },
    });
  }

  const slug = task.id.replace(/[^a-zA-Z0-9_-]/g, '_');
  doc.save(`360management_Project_Brief_${slug}.pdf`);
}


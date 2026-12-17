import type {
  ComputedLedger,
  ErpSettings,
  ExpenseRecord,
  PayrollRun,
  PayrollSlipLine,
  SaleRecord,
} from '../types/erp';
import {
  formatLKR,
  getExpensePostingLines,
  getSalePostingLines,
} from './accounting';

function escapeHtml(value: string | number | undefined): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function triggerHtmlDownload(html: string, filename: string): void {
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.html') ? filename : `${filename}.html`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

const HORIZONTAL_LOGO_PATH = '/assets/360-logo-horizontal.png';
let cachedInlineLogo: string | null = null;

async function getInlineWordmarkLogoSrc(): Promise<string> {
  if (cachedInlineLogo) return cachedInlineLogo;
  const fallback =
    typeof window !== 'undefined' && window.location?.origin
      ? `${window.location.origin}${HORIZONTAL_LOGO_PATH}`
      : HORIZONTAL_LOGO_PATH;
  if (typeof window === 'undefined' || typeof fetch === 'undefined') return fallback;
  try {
    const res = await fetch(HORIZONTAL_LOGO_PATH);
    if (!res.ok) return fallback;
    const blob = await res.blob();
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
      reader.onerror = () => reject(new Error('Logo read failed'));
      reader.readAsDataURL(blob);
    });
    if (dataUrl) {
      cachedInlineLogo = dataUrl;
      return dataUrl;
    }
  } catch {
    // Fallback to absolute URL
  }
  return fallback;
}

export async function downloadVoucherDocument(
  voucher: { type: 'sale'; record: SaleRecord } | { type: 'expense'; record: ExpenseRecord },
  ledgers: ComputedLedger[],
  settings?: ErpSettings
): Promise<void> {
  const logoSrc = await getInlineWordmarkLogoSrc();
  const isSale = voucher.type === 'sale';
  const r = voucher.record;
  const company = settings?.companyName || '360management (PVT) Ltd';
  const address = settings?.address || 'Colombo, Sri Lanka';
  const lines = isSale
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

  const postingRowsHtml = lines
    .map((ln) => {
      const ledgerName = ledgers.find((l) => l.code === ln.ledgerCode)?.name || ln.ledgerCode;
      return `<tr>
        <td><span class="badge ${ln.side === 'DR' ? 'dr' : 'cr'}">${ln.side}</span></td>
        <td class="mono">${escapeHtml(ln.ledgerCode)} — ${escapeHtml(ledgerName)}${
        ln.memo ? `<div class="muted">${escapeHtml(ln.memo)}</div>` : ''
      }</td>
        <td class="right mono">${ln.side === 'DR' ? escapeHtml(formatLKR(ln.amount)) : '—'}</td>
        <td class="right mono">${ln.side === 'CR' ? escapeHtml(formatLKR(ln.amount)) : '—'}</td>
      </tr>`;
    })
    .join('');

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(titleLabel)} — ${escapeHtml(r.id)}</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #0f172a; background: #f8fafc; margin: 0; padding: 32px 16px; }
  .sheet { max-width: 780px; margin: 0 auto; background: #ffffff; border: 1px solid #cbd5e1; border-radius: 12px; padding: 36px; }
  .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid #ed1c24; padding-bottom: 18px; margin-bottom: 24px; gap: 16px; }
  .logo-crop { display: flex; align-items: center; justify-content: flex-start; margin-bottom: 8px; }
  .logo-crop img { height: 42px; width: auto; max-width: 240px; object-fit: contain; display: block; }
  .muted { color: #64748b; font-size: 12px; }
  .title { font-size: 18px; font-weight: 800; color: #0f172a; text-align: right; }
  .meta { font-family: ui-monospace, monospace; font-size: 12px; color: #475569; text-align: right; margin-top: 4px; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px 24px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 14px 16px; margin-bottom: 22px; font-size: 13px; }
  .label { font-size: 11px; color: #64748b; text-transform: uppercase; letter-spacing: 0.04em; }
  .val { font-weight: 700; margin-top: 2px; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; margin-bottom: 20px; }
  th { text-align: left; font-size: 11px; text-transform: uppercase; color: #64748b; border-bottom: 1px solid #cbd5e1; padding: 8px; }
  td { padding: 10px 8px; border-bottom: 1px solid #e2e8f0; vertical-align: top; }
  .right { text-align: right; }
  .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
  .badge { display: inline-block; padding: 2px 7px; border-radius: 4px; font-size: 11px; font-weight: 700; }
  .dr { background: #ecfdf5; color: #047857; }
  .cr { background: #f1f5f9; color: #334155; }
  .total-box { display: flex; justify-content: space-between; align-items: center; background: #fef2f2; color: #991b1b; border: 1.5px solid #fecaca; border-radius: 10px; padding: 16px 20px; }
  .total-amt { font-size: 22px; font-weight: 800; font-family: ui-monospace, monospace; }
  .footer { margin-top: 24px; padding-top: 14px; border-top: 1px solid #e2e8f0; text-align: center; font-size: 11px; color: #64748b; }
  @media print { body { background: #fff; padding: 0; } .sheet { border: none; } }
</style>
</head>
<body>
  <div class="sheet">
    <div class="header">
      <div>
        <div class="logo-crop">
          <img src="${escapeHtml(logoSrc)}" alt="360 MANAGEMENT" />
        </div>
        <div class="muted">${escapeHtml(company)} · ${escapeHtml(address)}</div>
        <div style="font-size:12px;font-weight:700;margin-top:4px;">Division: ${escapeHtml(r.brand)}</div>
      </div>
      <div>
        <div class="title">${escapeHtml(titleLabel)}</div>
        <div class="meta">Ref: ${escapeHtml(r.id)}</div>
        <div class="meta">Date: ${escapeHtml(r.date)}</div>
        ${r.dueDate ? `<div class="meta">Due Date: ${escapeHtml(r.dueDate)}</div>` : ''}
      </div>
    </div>

    <div class="grid">
      <div>
        <div class="label">${isSale ? 'Client Name' : 'Expense Title'}</div>
        <div class="val">${escapeHtml(isSale ? voucher.record.client : voucher.record.title)}</div>
      </div>
      <div>
        <div class="label">Payment Method &amp; Authorized By</div>
        <div class="val">${escapeHtml(r.method)} · ${escapeHtml(r.creatorName)}</div>
      </div>
      ${
        isSale && voucher.record.description
          ? `<div><div class="label">Description</div><div class="val">${escapeHtml(voucher.record.description)}</div></div>`
          : !isSale && voucher.record.vendor
          ? `<div><div class="label">Payee / Vendor</div><div class="val">${escapeHtml(voucher.record.vendor)}</div></div>`
          : ''
      }
      ${
        isSale && voucher.record.taskId
          ? `<div><div class="label">Linked Task</div><div class="val mono">${escapeHtml(voucher.record.taskId)}</div></div>`
          : !isSale
          ? `<div><div class="label">Category</div><div class="val">${escapeHtml(voucher.record.category)}</div></div>`
          : ''
      }
    </div>

    <table>
      <thead>
        <tr>
          <th style="width:64px;">Side</th>
          <th>Ledger Account</th>
          <th class="right">Debit (LKR)</th>
          <th class="right">Credit (LKR)</th>
        </tr>
      </thead>
      <tbody>${postingRowsHtml}</tbody>
    </table>

    <div class="total-box">
      <div style="font-size:13px;font-weight:700;">TOTAL DOCUMENT VALUE (LKR)</div>
      <div class="total-amt">${escapeHtml(formatLKR(r.amount))}</div>
    </div>

    <div class="footer">
      Generated by ${escapeHtml(company)} Enterprise ERP · Print or Save as PDF from your browser (Ctrl+P).
    </div>
  </div>
</body>
</html>`;

  const slug = r.id.replace(/[^a-zA-Z0-9_-]/g, '_');
  triggerHtmlDownload(html, `360management_${isSale ? 'Invoice' : 'Voucher'}_${slug}`);
}

export async function downloadPayslipDocument(
  run: PayrollRun,
  line: PayrollSlipLine,
  settings?: ErpSettings
): Promise<void> {
  const logoSrc = await getInlineWordmarkLogoSrc();
  const company = settings?.companyName || '360management (PVT) Ltd';
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Payslip — ${escapeHtml(line.employeeName)} (${escapeHtml(run.month)})</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #0f172a; background: #f8fafc; margin: 0; padding: 32px 16px; }
  .sheet { max-width: 760px; margin: 0 auto; background: #ffffff; border: 1px solid #cbd5e1; border-radius: 12px; padding: 36px; }
  .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid #ed1c24; padding-bottom: 18px; margin-bottom: 22px; }
  .logo-crop { display: flex; align-items: center; justify-content: flex-start; margin-bottom: 8px; }
  .logo-crop img { height: 42px; width: auto; max-width: 240px; object-fit: contain; display: block; }
  .muted { color: #64748b; font-size: 12px; }
  .meta { font-family: ui-monospace, monospace; font-size: 12px; color: #475569; text-align: right; margin-top: 4px; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px 24px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 14px 16px; margin-bottom: 22px; font-size: 13px; }
  .cols { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; margin-bottom: 22px; font-size: 13px; }
  .box-title { font-weight: 800; border-bottom: 1px solid #cbd5e1; padding-bottom: 8px; margin-bottom: 10px; }
  .row { display: flex; justify-content: space-between; padding: 6px 0; }
  .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
  .net-box { display: flex; justify-content: space-between; align-items: center; background: #f1f5f9; border: 1px solid #cbd5e1; border-radius: 10px; padding: 16px 20px; }
  .net-amt { font-size: 22px; font-weight: 800; color: #047857; font-family: ui-monospace, monospace; }
  .footer { margin-top: 24px; padding-top: 14px; border-top: 1px solid #e2e8f0; text-align: center; font-size: 11px; color: #64748b; }
  @media print { body { background: #fff; padding: 0; } .sheet { border: none; } }
</style>
</head>
<body>
  <div class="sheet">
    <div class="header">
      <div>
        <div class="logo-crop">
          <img src="${escapeHtml(logoSrc)}" alt="360 MANAGEMENT" />
        </div>
        <div class="muted">${escapeHtml(company)} · ${escapeHtml(run.brand)}</div>
      </div>
      <div>
        <div style="font-size:18px;font-weight:800;text-align:right;">SALARY PAYSLIP</div>
        <div class="meta">Period: ${escapeHtml(run.month)}</div>
        <div class="meta">Run Ref: ${escapeHtml(run.id)}</div>
      </div>
    </div>

    <div class="grid">
      <div><div class="muted">Employee</div><strong>${escapeHtml(line.employeeName)} (${escapeHtml(line.empNo)})</strong></div>
      <div><div class="muted">Department &amp; Role</div><strong>${escapeHtml(line.department)} · ${escapeHtml(line.designation)}</strong></div>
      <div><div class="muted">Attendance</div><strong class="mono">${line.daysWorked} days · ${line.regularHours} hrs</strong></div>
      <div><div class="muted">Overtime Hours</div><strong class="mono">${line.otHours} hrs</strong></div>
    </div>

    <div class="cols">
      <div>
        <div class="box-title">Earnings</div>
        <div class="row"><span>Basic Salary</span><strong class="mono">${escapeHtml(formatLKR(line.basicSalary))}</strong></div>
        <div class="row"><span>Allowances</span><strong class="mono">${escapeHtml(formatLKR(line.allowances))}</strong></div>
        <div class="row"><span>Overtime Pay (${line.otHours} hrs)</span><strong class="mono">${escapeHtml(formatLKR(line.otPay))}</strong></div>
        <div class="row" style="border-top:1px solid #cbd5e1;margin-top:6px;padding-top:8px;"><strong>Gross Earnings</strong><strong class="mono">${escapeHtml(formatLKR(line.grossSalary))}</strong></div>
      </div>
      <div>
        <div class="box-title">Deductions &amp; Statutory</div>
        <div class="row"><span>EPF Employee (8%)</span><strong class="mono" style="color:#b91c1c;">-${escapeHtml(formatLKR(line.epfEmployee))}</strong></div>
        <div class="row"><span>Salary Advance Recovery</span><strong class="mono" style="color:#b91c1c;">-${escapeHtml(formatLKR(line.advanceDeduction))}</strong></div>
        <div class="row muted" style="border-top:1px solid #cbd5e1;margin-top:6px;padding-top:8px;"><span>Employer EPF (12%)</span><span class="mono">${escapeHtml(formatLKR(line.epfEmployer))}</span></div>
        <div class="row muted"><span>Employer ETF (3%)</span><span class="mono">${escapeHtml(formatLKR(line.etfEmployer))}</span></div>
      </div>
    </div>

    <div class="net-box">
      <strong>NET SALARY PAYABLE (LKR)</strong>
      <div class="net-amt">${escapeHtml(formatLKR(line.netSalary))}</div>
    </div>

    <div class="footer">Confidential payroll statement generated by ${escapeHtml(company)}.</div>
  </div>
</body>
</html>`;

  const slug = `${line.empNo}_${run.month}`.replace(/[^a-zA-Z0-9_-]/g, '_');
  triggerHtmlDownload(html, `360management_Payslip_${slug}`);
}

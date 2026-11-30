import { useState } from 'react';
import { BellRing, Building2, Save, SlidersHorizontal } from 'lucide-react';
import type { BrandDefinition, ComputedLedger, ErpSettings, ModuleId, RecurringObligation } from '../../types/erp';
import { formatLKR } from '../../utils/accounting';

interface SettingsViewProps {
  settings: ErpSettings;
  brands: BrandDefinition[];
  ledgers: ComputedLedger[];
  recurringBills: RecurringObligation[];
  onSaveSettings: (input: Omit<ErpSettings, 'id' | 'ownerId'>) => Promise<void>;
  onSaveBrand: (input: Omit<BrandDefinition, 'id' | 'ownerId'> & { id?: string }) => Promise<void>;
  onNavigate: (tab: ModuleId) => void;
}

export function SettingsView({
  settings,
  brands,
  ledgers,
  recurringBills,
  onSaveSettings,
  onSaveBrand,
  onNavigate,
}: SettingsViewProps) {
  const [companyName, setCompanyName] = useState(settings.companyName);
  const [brn, setBrn] = useState(settings.brn || '');
  const [tin, setTin] = useState(settings.tin || '');
  const [address, setAddress] = useState(settings.address || '');
  const [phone, setPhone] = useState(settings.phone || '');
  const [email, setEmail] = useState(settings.email || '');
  const [currency, setCurrency] = useState(settings.currency || 'LKR');
  const [workDays, setWorkDays] = useState(String(settings.defaultWorkingDaysPerMonth || 26));
  const [workHours, setWorkHours] = useState(String(settings.defaultWorkingHoursPerDay || 8));
  const [otMult, setOtMult] = useState(String(settings.defaultOtMultiplier || 1.5));
  const [epfEmp, setEpfEmp] = useState(String(settings.epfEmployeePct ?? 8));
  const [epfEr, setEpfEr] = useState(String(settings.epfEmployerPct ?? 12));
  const [etfEr, setEtfEr] = useState(String(settings.etfEmployerPct ?? 3));
  const [paymentTerms, setPaymentTerms] = useState(String(settings.defaultPaymentTermsDays ?? 14));
  const [autoPostPayroll, setAutoPostPayroll] = useState(Boolean(settings.autoPostPayroll));
  const [autoCreateAr, setAutoCreateAr] = useState(Boolean(settings.autoCreateArOnInvoice));

  const incomeLedgers = ledgers.filter((l) => l.category === 'Income');
  const expenseLedgers = ledgers.filter((l) => l.category === 'Expense');

  const handleSaveGlobal = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveSettings({
      companyName,
      brn,
      tin,
      address,
      phone,
      email,
      currency,
      fiscalYearStartMonth: settings.fiscalYearStartMonth || 4,
      defaultWorkingDaysPerMonth: parseInt(workDays, 10) || 26,
      defaultWorkingHoursPerDay: parseInt(workHours, 10) || 8,
      defaultOtMultiplier: parseFloat(otMult) || 1.5,
      epfEmployeePct: parseFloat(epfEmp) ?? 8,
      epfEmployerPct: parseFloat(epfEr) ?? 12,
      etfEmployerPct: parseFloat(etfEr) ?? 3,
      defaultPaymentTermsDays: parseInt(paymentTerms, 10) || 14,
      autoPostPayroll,
      autoCreateArOnInvoice: autoCreateAr,
    });
  };

  return (
    <div className="space-y-6">
      {/* Corporate & Statutory Payroll Settings */}
      <form
        onSubmit={handleSaveGlobal}
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
      >
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2.5">
            <SlidersHorizontal className="w-4 h-4 text-brand-600" />
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Corporate Entity, QuickBooks Automation &amp; Statutory Payroll Defaults
              </h2>
              <p className="text-xs text-slate-500">
                Global organization metadata, default OT multipliers, and statutory EPF/ETF percentages.
              </p>
            </div>
          </div>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold cursor-pointer shrink-0"
          >
            <Save className="w-3.5 h-3.5" />
            Save System Settings
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="sm:col-span-2">
            <label htmlFor="setCompany" className="block text-xs font-semibold text-slate-600 mb-1">
              Legal Company Name
            </label>
            <input
              id="setCompany"
              type="text"
              required
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
            />
          </div>
          <div>
            <label htmlFor="setBrn" className="block text-xs font-semibold text-slate-600 mb-1">
              BRN
            </label>
            <input
              id="setBrn"
              type="text"
              value={brn}
              onChange={(e) => setBrn(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-mono text-slate-900"
            />
          </div>
          <div>
            <label htmlFor="setTin" className="block text-xs font-semibold text-slate-600 mb-1">
              TIN / Tax Ref
            </label>
            <input
              id="setTin"
              type="text"
              value={tin}
              onChange={(e) => setTin(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-mono text-slate-900"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label htmlFor="setAddress" className="block text-xs font-semibold text-slate-600 mb-1">
              Registered Office Address
            </label>
            <input
              id="setAddress"
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
            />
          </div>
          <div>
            <label htmlFor="setEmail" className="block text-xs font-semibold text-slate-600 mb-1">
              Official Finance Email
            </label>
            <input
              id="setEmail"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
            />
          </div>
          <div>
            <label htmlFor="setPhone" className="block text-xs font-semibold text-slate-600 mb-1">
              Telephone
            </label>
            <input
              id="setPhone"
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3 pt-2 border-t border-slate-100">
          <div>
            <label htmlFor="setCurr" className="block text-[11px] font-semibold text-slate-500 mb-1">
              Currency
            </label>
            <input
              id="setCurr"
              type="text"
              value={currency}
              onChange={(e) => setCurrency(e.target.value.toUpperCase())}
              className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-900"
            />
          </div>
          <div>
            <label htmlFor="setTerms" className="block text-[11px] font-semibold text-slate-500 mb-1">
              Terms (Days)
            </label>
            <input
              id="setTerms"
              type="number"
              value={paymentTerms}
              onChange={(e) => setPaymentTerms(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-900"
            />
          </div>
          <div>
            <label htmlFor="setWD" className="block text-[11px] font-semibold text-slate-500 mb-1">
              Work Days/Mo
            </label>
            <input
              id="setWD"
              type="number"
              value={workDays}
              onChange={(e) => setWorkDays(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-900"
            />
          </div>
          <div>
            <label htmlFor="setWH" className="block text-[11px] font-semibold text-slate-500 mb-1">
              Shift Hrs/Day
            </label>
            <input
              id="setWH"
              type="number"
              value={workHours}
              onChange={(e) => setWorkHours(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-900"
            />
          </div>
          <div>
            <label htmlFor="setOT" className="block text-[11px] font-semibold text-slate-500 mb-1">
              OT Mult.
            </label>
            <input
              id="setOT"
              type="number"
              step="0.1"
              value={otMult}
              onChange={(e) => setOtMult(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-900"
            />
          </div>
          <div>
            <label htmlFor="setEpfEmp" className="block text-[11px] font-semibold text-slate-500 mb-1">
              EPF Emp %
            </label>
            <input
              id="setEpfEmp"
              type="number"
              step="0.5"
              value={epfEmp}
              onChange={(e) => setEpfEmp(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-900"
            />
          </div>
          <div>
            <label htmlFor="setEpfEr" className="block text-[11px] font-semibold text-slate-500 mb-1">
              EPF Er %
            </label>
            <input
              id="setEpfEr"
              type="number"
              step="0.5"
              value={epfEr}
              onChange={(e) => setEpfEr(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-900"
            />
          </div>
          <div>
            <label htmlFor="setEtfEr" className="block text-[11px] font-semibold text-slate-500 mb-1">
              ETF Er %
            </label>
            <input
              id="setEtfEr"
              type="number"
              step="0.5"
              value={etfEr}
              onChange={(e) => setEtfEr(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-900"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-6 pt-2 text-xs">
          <label className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={autoCreateAr}
              onChange={(e) => setAutoCreateAr(e.target.checked)}
              className="w-4 h-4 accent-brand-600"
            />
            QuickBooks Mode: Auto-route Client Invoices to 1100 A/R &amp; Advances to 2050
          </label>
          <label className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={autoPostPayroll}
              onChange={(e) => setAutoPostPayroll(e.target.checked)}
              className="w-4 h-4 accent-brand-600"
            />
            Enable One-Click Payroll &amp; EPF/ETF Posting to Accounting Ledgers
          </label>
        </div>
      </form>

      {/* Per-Brand Accounting & Payroll Defaults Matrix */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Building2 className="w-4 h-4 text-brand-600" />
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Per-Brand Accounting, Invoice Prefix &amp; OT Rules
              </h2>
              <p className="text-xs text-slate-500">
                Customize default ledgers, working days, and OT multipliers individually per brand.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('brands')}
            className="text-xs font-semibold text-brand-600 hover:underline cursor-pointer"
          >
            Add / Remove Brands
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-3 px-4 font-semibold">Brand</th>
                <th className="py-3 px-4 font-semibold">Default Income</th>
                <th className="py-3 px-4 font-semibold">Default Expense</th>
                <th className="py-3 px-4 font-semibold">Work Days / OT</th>
                <th className="py-3 px-4 font-semibold">EPF / ETF (%)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {brands.map((b) => (
                <tr key={b.id}>
                  <td className="py-3 px-4">
                    <div className="font-bold text-slate-900">{b.name}</div>
                    <div className="text-[11px] font-mono text-slate-400">
                      {b.code} · Prefix {b.invoicePrefix || `${b.code}-INV`}
                    </div>
                  </td>
                  <td className="py-3 px-4">
                    <select
                      value={b.defaultIncomeLedger || '4010'}
                      onChange={(e) => onSaveBrand({ ...b, defaultIncomeLedger: e.target.value })}
                      className="bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-xs text-slate-900"
                    >
                      {incomeLedgers.map((l) => (
                        <option key={l.code} value={l.code}>
                          {l.code} — {l.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="py-3 px-4">
                    <select
                      value={b.defaultExpenseLedger || '6010'}
                      onChange={(e) => onSaveBrand({ ...b, defaultExpenseLedger: e.target.value })}
                      className="bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-xs text-slate-900"
                    >
                      {expenseLedgers.map((l) => (
                        <option key={l.code} value={l.code}>
                          {l.code} — {l.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="py-3 px-4 font-mono text-slate-700">
                    {b.workingDaysPerMonth ?? 26}d × {b.workingHoursPerDay ?? 8}h · OT {b.otMultiplier ?? 1.5}x
                  </td>
                  <td className="py-3 px-4 font-mono text-slate-700">
                    {b.epfEmployeePct ?? 8}% / {b.epfEmployerPct ?? 12}% / {b.etfEmployerPct ?? 3}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Fixed Payment Notification Rules Summary */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <BellRing className="w-5 h-5 text-brand-600 shrink-0 mt-0.5" />
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Fixed Recurring Payment Reminders ({recurringBills.length} Active Schedules)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Customize lead-time alert days (e.g., 7 days prior for monthly email hosting) in the Fixed Recurring Payments manager.
            </p>
            <div className="flex flex-wrap gap-3 mt-2 text-[11px] font-mono text-slate-600">
              {recurringBills.slice(0, 4).map((rb) => (
                <span key={rb.id}>
                  {rb.title}: {formatLKR(rb.amount)} ({rb.notifyDaysBefore}d alert)
                </span>
              ))}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('expenses')}
          className="px-4 py-2 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold cursor-pointer shrink-0"
        >
          Manage Recurring Schedules
        </button>
      </section>
    </div>
  );
}

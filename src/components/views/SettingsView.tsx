import { useEffect, useState } from 'react';
import { BellRing, Building2, Link2, Plus, Save, SlidersHorizontal, Sparkles, Trash2 } from 'lucide-react';
import type {
  AccountingLinkSettings,
  BrandDefinition,
  ComputedLedger,
  CustomTransactionType,
  ErpSettings,
  ModuleId,
  RecurringObligation,
} from '../../types/erp';
import { EXPENSE_ENTRY_TYPES, SALE_ENTRY_TYPES } from '../../types/erp';
import {
  formatLKR,
  getReconcilableLedgers,
  resolveAccountingLinks,
} from '../../utils/accounting';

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

  const resolvedLinks = resolveAccountingLinks(settings, ledgers);
  const [links, setLinks] = useState<AccountingLinkSettings>(() => ({
    reconcilableAccounts: resolvedLinks.reconcilableAccounts,
    arAccountCode: resolvedLinks.arAccountCode,
    vendorAdvanceAccountCode: resolvedLinks.vendorAdvanceAccountCode,
    staffAdvanceAccountCode: resolvedLinks.staffAdvanceAccountCode,
    apAccountCode: resolvedLinks.apAccountCode,
    clientAdvanceAccountCode: resolvedLinks.clientAdvanceAccountCode,
    salariesExpenseCode: resolvedLinks.salariesExpenseCode,
    manpowerWagesExpenseCode: resolvedLinks.manpowerWagesExpenseCode,
    otExpenseCode: resolvedLinks.otExpenseCode,
    epfEmployerExpenseCode: resolvedLinks.epfEmployerExpenseCode,
    etfEmployerExpenseCode: resolvedLinks.etfEmployerExpenseCode,
    epfPayableCode: resolvedLinks.epfPayableCode,
    etfPayableCode: resolvedLinks.etfPayableCode,
    salariesPayableCode: resolvedLinks.salariesPayableCode,
    defaultBankCode: resolvedLinks.defaultBankCode,
    defaultTypeMappings: resolvedLinks.defaultTypeMappings || {},
  }));

  const [customTypes, setCustomTypes] = useState<CustomTransactionType[]>(
    () => settings.customTransactionTypes || []
  );

  // Sync local state if settings arrive after async refresh
  useEffect(() => {
    const freshLinks = resolveAccountingLinks(settings, ledgers);
    setLinks({
      reconcilableAccounts: freshLinks.reconcilableAccounts,
      arAccountCode: freshLinks.arAccountCode,
      vendorAdvanceAccountCode: freshLinks.vendorAdvanceAccountCode,
      staffAdvanceAccountCode: freshLinks.staffAdvanceAccountCode,
      apAccountCode: freshLinks.apAccountCode,
      clientAdvanceAccountCode: freshLinks.clientAdvanceAccountCode,
      salariesExpenseCode: freshLinks.salariesExpenseCode,
      manpowerWagesExpenseCode: freshLinks.manpowerWagesExpenseCode,
      otExpenseCode: freshLinks.otExpenseCode,
      epfEmployerExpenseCode: freshLinks.epfEmployerExpenseCode,
      etfEmployerExpenseCode: freshLinks.etfEmployerExpenseCode,
      epfPayableCode: freshLinks.epfPayableCode,
      etfPayableCode: freshLinks.etfPayableCode,
      salariesPayableCode: freshLinks.salariesPayableCode,
      defaultBankCode: freshLinks.defaultBankCode,
      defaultTypeMappings: freshLinks.defaultTypeMappings || {},
    });
    setCustomTypes(settings.customTransactionTypes || []);
  }, [settings, ledgers]);

  // New Custom Transaction Type Form
  const [newTypeScope, setNewTypeScope] = useState<'sale' | 'expense'>('sale');
  const [newTypeLabel, setNewTypeLabel] = useState('');
  const [newTypeHint, setNewTypeHint] = useState('');
  const [newTypeDr, setNewTypeDr] = useState(resolvedLinks.defaultBankCode || '1010');
  const [newTypeCr, setNewTypeCr] = useState('4010');

  const assetLedgers = ledgers.filter((l) => l.category === 'Asset');
  const liabilityLedgers = ledgers.filter((l) => l.category === 'Liability');
  const incomeLedgers = ledgers.filter((l) => l.category === 'Income');
  const expenseLedgers = ledgers.filter((l) => l.category === 'Expense');

  const toggleReconcilableCode = (code: string) => {
    setLinks((prev) => {
      const current = new Set(prev.reconcilableAccounts || []);
      if (current.has(code)) current.delete(code);
      else current.add(code);
      return { ...prev, reconcilableAccounts: Array.from(current) };
    });
  };

  const handleAutoDetectReconcilable = () => {
    const detected = getReconcilableLedgers(ledgers, {
      ...settings,
      accountingLinks: { ...(links || {}), reconcilableAccounts: [] },
    });
    setLinks((prev) => ({
      ...prev,
      reconcilableAccounts: detected.map((d) => d.code),
      defaultBankCode: detected[0]?.code || prev.defaultBankCode,
    }));
  };

  const updateTypeDefaultMapping = (typeId: string, side: 'drLedger' | 'crLedger', value: string) => {
    setLinks((prev) => {
      const currentMap = { ...(prev.defaultTypeMappings || {}) };
      const existing = { ...(currentMap[typeId] || {}) };
      if (value) existing[side] = value;
      else delete existing[side];
      if (!existing.drLedger && !existing.crLedger) {
        delete currentMap[typeId];
      } else {
        currentMap[typeId] = existing;
      }
      return { ...prev, defaultTypeMappings: currentMap };
    });
  };

  const handleAddCustomType = () => {
    if (!newTypeLabel.trim() || !newTypeDr || !newTypeCr) return;
    const slug = newTypeLabel
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 32);
    const id = `custom_${slug || 'type'}_${Date.now().toString(36).slice(-4)}`;
    const nextItem: CustomTransactionType = {
      id,
      scope: newTypeScope,
      label: newTypeLabel.trim(),
      hint: newTypeHint.trim() || `DR ${newTypeDr} / CR ${newTypeCr}`,
      drLedger: newTypeDr,
      crLedger: newTypeCr,
      isCashMovement:
        (links.reconcilableAccounts || []).includes(newTypeDr) ||
        (links.reconcilableAccounts || []).includes(newTypeCr),
    };
    setCustomTypes((prev) => [...prev, nextItem]);
    setNewTypeLabel('');
    setNewTypeHint('');
  };

  const handleRemoveCustomType = (id: string) => {
    setCustomTypes((prev) => prev.filter((t) => t.id !== id));
  };

  const buildSettingsPayload = (
    overrideLinks?: AccountingLinkSettings,
    overrideCustomTypes?: CustomTransactionType[]
  ): Omit<ErpSettings, 'id' | 'ownerId'> => ({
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
    accountingLinks: overrideLinks || links,
    customTransactionTypes: overrideCustomTypes || customTypes,
  });

  const handleSaveGlobal = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveSettings(buildSettingsPayload());
  };

  return (
    <div className="space-y-6">
      {/* Corporate & Statutory Payroll Settings */}
      <form
        onSubmit={handleSaveGlobal}
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2.5">
            <SlidersHorizontal className="w-4 h-4 text-brand-600" />
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Corporate Entity, Accounting Automation &amp; Statutory Payroll Defaults
              </h2>
              <p className="text-xs text-slate-500">
                Global organization metadata, Chart of Accounts linkages, OT multipliers, and statutory EPF/ETF percentages.
              </p>
            </div>
          </div>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold cursor-pointer shrink-0"
          >
            <Save className="w-3.5 h-3.5" />
            Save All Settings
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
            Double-Entry Auto-Routing: Map Client Invoices to A/R &amp; Client Advances to Liability Control Account
          </label>
          <label className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={autoPostPayroll}
              onChange={(e) => setAutoPostPayroll(e.target.checked)}
              className="w-4 h-4 accent-brand-600"
            />
            Enable One-Click Payroll, OT &amp; EPF/ETF Posting to Accounting Ledgers
          </label>
        </div>

        {/* Chart of Accounts Integration & Reconcilable Bank Accounts */}
        <div className="pt-5 border-t border-slate-200 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Link2 className="w-4 h-4 text-brand-600" />
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Bank Reconciliation &amp; Chart of Accounts Linkages
                </h3>
                <p className="text-xs text-slate-500">
                  Choose which Asset accounts appear in Bank Reconciliation and map Payroll, OT, EPF/ETF, A/R &amp; A/P ledgers to Final Reports.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleAutoDetectReconcilable}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-brand-600" />
              Auto-Detect Cash &amp; Bank Accounts
            </button>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-slate-800">
                Reconcilable Cash &amp; Bank Accounts ({(links.reconcilableAccounts || []).length} selected)
              </div>
              <div className="flex items-center gap-2">
                <label htmlFor="defaultBankSelect" className="text-[11px] font-semibold text-slate-500">
                  Default Bank / Cash Account:
                </label>
                <select
                  id="defaultBankSelect"
                  value={links.defaultBankCode || ''}
                  onChange={(e) => setLinks((p) => ({ ...p, defaultBankCode: e.target.value }))}
                  className="bg-white border border-slate-200 rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-900"
                >
                  {assetLedgers.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.code} — {l.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {assetLedgers.map((l) => {
                const checked = (links.reconcilableAccounts || []).includes(l.code);
                return (
                  <label
                    key={l.code}
                    className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs cursor-pointer transition-colors ${
                      checked
                        ? 'bg-white border-brand-300 text-slate-900 font-semibold'
                        : 'bg-white/60 border-slate-200 text-slate-600 hover:bg-white'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleReconcilableCode(l.code)}
                        className="w-3.5 h-3.5 accent-brand-600 shrink-0"
                      />
                      <span className="font-mono text-brand-600 shrink-0">{l.code}</span>
                      <span className="truncate">{l.name}</span>
                    </span>
                    <span className="font-mono text-[11px] text-slate-500 shrink-0">
                      {formatLKR(l.balance)}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Core A/R, A/P, Advances & Statutory Payroll Linkages */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label htmlFor="linkAr" className="block text-[11px] font-semibold text-slate-600 mb-1">
                Accounts Receivable (A/R Control)
              </label>
              <select
                id="linkAr"
                value={links.arAccountCode || ''}
                onChange={(e) => setLinks((p) => ({ ...p, arAccountCode: e.target.value }))}
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 text-xs text-slate-900"
              >
                {assetLedgers.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.code} — {l.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="linkVendorAdv" className="block text-[11px] font-semibold text-slate-600 mb-1">
                Vendor / Subcontractor Advances Paid
              </label>
              <select
                id="linkVendorAdv"
                value={links.vendorAdvanceAccountCode || ''}
                onChange={(e) => setLinks((p) => ({ ...p, vendorAdvanceAccountCode: e.target.value }))}
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 text-xs text-slate-900"
              >
                {assetLedgers.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.code} — {l.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="linkStaffAdv" className="block text-[11px] font-semibold text-slate-600 mb-1">
                Staff Salary Advances (Asset Recovery)
              </label>
              <select
                id="linkStaffAdv"
                value={links.staffAdvanceAccountCode || ''}
                onChange={(e) => setLinks((p) => ({ ...p, staffAdvanceAccountCode: e.target.value }))}
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 text-xs text-slate-900"
              >
                {assetLedgers.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.code} — {l.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="linkAp" className="block text-[11px] font-semibold text-slate-600 mb-1">
                Accounts Payable (A/P Control)
              </label>
              <select
                id="linkAp"
                value={links.apAccountCode || ''}
                onChange={(e) => setLinks((p) => ({ ...p, apAccountCode: e.target.value }))}
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 text-xs text-slate-900"
              >
                {liabilityLedgers.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.code} — {l.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="linkClientAdv" className="block text-[11px] font-semibold text-slate-600 mb-1">
                Client Advances / Deposits Held (Liability)
              </label>
              <select
                id="linkClientAdv"
                value={links.clientAdvanceAccountCode || ''}
                onChange={(e) => setLinks((p) => ({ ...p, clientAdvanceAccountCode: e.target.value }))}
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 text-xs text-slate-900"
              >
                {liabilityLedgers.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.code} — {l.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="linkSalPay" className="block text-[11px] font-semibold text-slate-600 mb-1">
                Salaries Payable (Accrued Payroll Liability)
              </label>
              <select
                id="linkSalPay"
                value={links.salariesPayableCode || ''}
                onChange={(e) => setLinks((p) => ({ ...p, salariesPayableCode: e.target.value }))}
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 text-xs text-slate-900"
              >
                {liabilityLedgers.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.code} — {l.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100">
            <h4 className="text-xs font-bold text-slate-800 mb-3">
              Payroll, OT, Employer EPF (12%) &amp; ETF (3%) General Ledger Links
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label htmlFor="linkSalExp" className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Corporate Salaries &amp; Allowances Expense
                </label>
                <select
                  id="linkSalExp"
                  value={links.salariesExpenseCode || ''}
                  onChange={(e) => setLinks((p) => ({ ...p, salariesExpenseCode: e.target.value }))}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 text-xs text-slate-900"
                >
                  {expenseLedgers.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.code} — {l.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="linkManWages" className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Manpower Direct Wages Expense
                </label>
                <select
                  id="linkManWages"
                  value={links.manpowerWagesExpenseCode || ''}
                  onChange={(e) => setLinks((p) => ({ ...p, manpowerWagesExpenseCode: e.target.value }))}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 text-xs text-slate-900"
                >
                  {expenseLedgers.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.code} — {l.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="linkOtExp" className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Overtime (OT) Pay Expense
                </label>
                <select
                  id="linkOtExp"
                  value={links.otExpenseCode || ''}
                  onChange={(e) => setLinks((p) => ({ ...p, otExpenseCode: e.target.value }))}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 text-xs text-slate-900"
                >
                  {expenseLedgers.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.code} — {l.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="linkEpfExp" className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Employer EPF (12%) &amp; ETF (3%) Expense
                </label>
                <select
                  id="linkEpfExp"
                  value={links.epfEmployerExpenseCode || ''}
                  onChange={(e) =>
                    setLinks((p) => ({
                      ...p,
                      epfEmployerExpenseCode: e.target.value,
                      etfEmployerExpenseCode: e.target.value,
                    }))
                  }
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 text-xs text-slate-900"
                >
                  {expenseLedgers.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.code} — {l.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="linkEpfPay" className="block text-[11px] font-semibold text-slate-600 mb-1">
                  EPF Payable Liability (8% + 12%)
                </label>
                <select
                  id="linkEpfPay"
                  value={links.epfPayableCode || ''}
                  onChange={(e) => setLinks((p) => ({ ...p, epfPayableCode: e.target.value }))}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 text-xs text-slate-900"
                >
                  {liabilityLedgers.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.code} — {l.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="linkEtfPay" className="block text-[11px] font-semibold text-slate-600 mb-1">
                  ETF Payable Liability (3%)
                </label>
                <select
                  id="linkEtfPay"
                  value={links.etfPayableCode || ''}
                  onChange={(e) => setLinks((p) => ({ ...p, etfPayableCode: e.target.value }))}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 text-xs text-slate-900"
                >
                  {liabilityLedgers.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.code} — {l.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Built-in Transaction Type Default Auto-Suggestion Overrides */}
          <div className="pt-3 border-t border-slate-100 space-y-3">
            <div>
              <h4 className="text-xs font-bold text-slate-800">
                Built-In Transaction Type Auto-Suggested DR / CR Overrides
              </h4>
              <p className="text-[11px] text-slate-500">
                Leave on &ldquo;Auto-Default&rdquo; to use smart rules or override the default Debit / Credit account suggested when selecting each transaction type.
              </p>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2">
                <div className="text-[11px] font-bold text-emerald-700">Sales &amp; Receivables Types</div>
                {SALE_ENTRY_TYPES.map((t) => {
                  const ov = links.defaultTypeMappings?.[t.id] || {};
                  return (
                    <div key={t.id} className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-center text-[11px]">
                      <span className="font-semibold text-slate-800 truncate">{t.label}</span>
                      <select
                        aria-label={`${t.label} default DR`}
                        value={ov.drLedger || ''}
                        onChange={(e) => updateTypeDefaultMapping(t.id, 'drLedger', e.target.value)}
                        className="bg-white border border-slate-200 rounded px-2 py-1 text-slate-800"
                      >
                        <option value="">DR: Auto Default</option>
                        {ledgers.map((l) => (
                          <option key={l.code} value={l.code}>
                            DR {l.code} — {l.name}
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label={`${t.label} default CR`}
                        value={ov.crLedger || ''}
                        onChange={(e) => updateTypeDefaultMapping(t.id, 'crLedger', e.target.value)}
                        className="bg-white border border-slate-200 rounded px-2 py-1 text-slate-800"
                      >
                        <option value="">CR: Auto Default</option>
                        {ledgers.map((l) => (
                          <option key={l.code} value={l.code}>
                            CR {l.code} — {l.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  );
                })}
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2">
                <div className="text-[11px] font-bold text-brand-700">Expenses, Bills &amp; Advances Types</div>
                {EXPENSE_ENTRY_TYPES.map((t) => {
                  const ov = links.defaultTypeMappings?.[t.id] || {};
                  return (
                    <div key={t.id} className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-center text-[11px]">
                      <span className="font-semibold text-slate-800 truncate">{t.label}</span>
                      <select
                        aria-label={`${t.label} default DR`}
                        value={ov.drLedger || ''}
                        onChange={(e) => updateTypeDefaultMapping(t.id, 'drLedger', e.target.value)}
                        className="bg-white border border-slate-200 rounded px-2 py-1 text-slate-800"
                      >
                        <option value="">DR: Auto Default</option>
                        {ledgers.map((l) => (
                          <option key={l.code} value={l.code}>
                            DR {l.code} — {l.name}
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label={`${t.label} default CR`}
                        value={ov.crLedger || ''}
                        onChange={(e) => updateTypeDefaultMapping(t.id, 'crLedger', e.target.value)}
                        className="bg-white border border-slate-200 rounded px-2 py-1 text-slate-800"
                      >
                        <option value="">CR: Auto Default</option>
                        {ledgers.map((l) => (
                          <option key={l.code} value={l.code}>
                            CR {l.code} — {l.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Custom Transaction Types Builder */}
          <div className="pt-3 border-t border-slate-100 space-y-3">
            <div>
              <h4 className="text-xs font-bold text-slate-800">
                Custom Transaction Types ({customTypes.length})
              </h4>
              <p className="text-[11px] text-slate-500">
                Add custom transaction types (e.g., Security Deposit Refund, Fixed Asset Purchase, Bank Charge) linked to exact DR and CR ledgers so they auto-populate in Sales or Expenses. Click &ldquo;Save All Settings&rdquo; after adding or removing types.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-6 gap-2.5 bg-slate-50 border border-slate-200 rounded-lg p-3 items-end">
              <div>
                <label htmlFor="ctScope" className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Module
                </label>
                <select
                  id="ctScope"
                  value={newTypeScope}
                  onChange={(e) => {
                    const nextScope = e.target.value as 'sale' | 'expense';
                    setNewTypeScope(nextScope);
                    if (nextScope === 'sale') {
                      setNewTypeDr(resolvedLinks.defaultBankCode || '1010');
                      setNewTypeCr(incomeLedgers[0]?.code || '4010');
                    } else {
                      setNewTypeDr(expenseLedgers[0]?.code || '6040');
                      setNewTypeCr(resolvedLinks.defaultBankCode || '1010');
                    }
                  }}
                  className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-900"
                >
                  <option value="sale">Sales &amp; Receipts</option>
                  <option value="expense">Expenses &amp; Bills</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="ctLabel" className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Transaction Type Name
                </label>
                <input
                  id="ctLabel"
                  type="text"
                  value={newTypeLabel}
                  onChange={(e) => setNewTypeLabel(e.target.value)}
                  placeholder="e.g. Fixed Asset Purchase"
                  className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-900"
                />
              </div>
              <div>
                <label htmlFor="ctDr" className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Auto Debit (DR)
                </label>
                <select
                  id="ctDr"
                  value={newTypeDr}
                  onChange={(e) => setNewTypeDr(e.target.value)}
                  className="w-full bg-white border border-slate-200 rounded-lg px-2 py-1.5 text-xs text-slate-900"
                >
                  {ledgers.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.code} — {l.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="ctCr" className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Auto Credit (CR)
                </label>
                <select
                  id="ctCr"
                  value={newTypeCr}
                  onChange={(e) => setNewTypeCr(e.target.value)}
                  className="w-full bg-white border border-slate-200 rounded-lg px-2 py-1.5 text-xs text-slate-900"
                >
                  {ledgers.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.code} — {l.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <button
                  type="button"
                  onClick={handleAddCustomType}
                  disabled={!newTypeLabel.trim()}
                  className="w-full inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white text-xs font-semibold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Type
                </button>
              </div>
            </div>

            {customTypes.length > 0 && (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
                {customTypes.map((ct) => (
                  <div key={ct.id} className="px-3.5 py-2.5 bg-white flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                          ct.scope === 'sale'
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-amber-50 text-amber-700'
                        }`}
                      >
                        {ct.scope}
                      </span>
                      <span className="font-bold text-slate-900">{ct.label}</span>
                      <span className="font-mono text-[11px] text-slate-500">
                        DR {ct.drLedger} / CR {ct.crLedger}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveCustomType(ct.id)}
                      aria-label={`Remove custom type ${ct.label}`}
                      className="p-1 rounded text-slate-400 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </form>

      {/* Per-Brand Accounting & Payroll Defaults Matrix */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Building2 className="w-4 h-4 text-brand-600" />
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Per-Brand Accounting, Payroll, OT &amp; Invoice Rules
              </h2>
              <p className="text-xs text-slate-500">
                Customize default income, expense, salary, and overtime ledgers individually per brand.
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
                <th className="py-3 px-4 font-semibold">Default Salary Ledger</th>
                <th className="py-3 px-4 font-semibold">Default OT Ledger</th>
                <th className="py-3 px-4 font-semibold">Work Days / OT / EPF</th>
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
                      aria-label={`${b.name} default income ledger`}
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
                      aria-label={`${b.name} default expense ledger`}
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
                  <td className="py-3 px-4">
                    <select
                      aria-label={`${b.name} default salary ledger`}
                      value={
                        b.defaultSalaryLedger ||
                        (b.name === 'Hire Now Lanka'
                          ? resolvedLinks.manpowerWagesExpenseCode
                          : resolvedLinks.salariesExpenseCode)
                      }
                      onChange={(e) => onSaveBrand({ ...b, defaultSalaryLedger: e.target.value })}
                      className="bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-xs text-slate-900"
                    >
                      {expenseLedgers.map((l) => (
                        <option key={l.code} value={l.code}>
                          {l.code} — {l.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="py-3 px-4">
                    <select
                      aria-label={`${b.name} default OT ledger`}
                      value={b.defaultOtLedger || resolvedLinks.otExpenseCode}
                      onChange={(e) => onSaveBrand({ ...b, defaultOtLedger: e.target.value })}
                      className="bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-xs text-slate-900"
                    >
                      {expenseLedgers.map((l) => (
                        <option key={l.code} value={l.code}>
                          {l.code} — {l.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="py-3 px-4 font-mono text-slate-700 whitespace-nowrap">
                    <div>
                      {b.workingDaysPerMonth ?? 26}d × {b.workingHoursPerDay ?? 8}h · OT {b.otMultiplier ?? 1.5}x
                    </div>
                    <div className="text-[11px] text-slate-400">
                      EPF {b.epfEmployeePct ?? 8}%/{b.epfEmployerPct ?? 12}% · ETF {b.etfEmployerPct ?? 3}%
                    </div>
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

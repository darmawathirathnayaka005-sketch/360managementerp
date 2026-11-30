import { useState } from 'react';
import { ArrowRight, Pencil, Plus, Trash2, Users, X } from 'lucide-react';
import type {
  BrandDefinition,
  BrandName,
  ClientRecord,
  ComputedLedger,
  ComputedTask,
  EmployeeRecord,
  ExpenseRecord,
  JournalEntry,
  Language,
  ModuleId,
  SaleRecord,
} from '../../types/erp';
import { computeProfitAndLoss, formatLKR } from '../../utils/accounting';

interface BrandsViewProps {
  brands: BrandDefinition[];
  allowedBrands: BrandName[];
  sales: SaleRecord[];
  expenses: ExpenseRecord[];
  journals: JournalEntry[];
  tasks: ComputedTask[];
  clients: ClientRecord[];
  employees: EmployeeRecord[];
  ledgers: ComputedLedger[];
  language: Language;
  onSaveBrand: (input: Omit<BrandDefinition, 'id' | 'ownerId'> & { id?: string }) => Promise<void>;
  onDeleteBrand: (id: string) => void;
  onDrillDown: (brand: BrandName, targetTab: ModuleId) => void;
}

export function BrandsView({
  brands,
  allowedBrands,
  sales,
  expenses,
  journals,
  tasks,
  clients,
  employees,
  ledgers,
  language,
  onSaveBrand,
  onDeleteBrand,
  onDrillDown,
}: BrandsViewProps) {
  const visible = brands.filter((b) => allowedBrands.includes(b.name));
  const incomeLedgers = ledgers.filter((l) => l.category === 'Income');
  const expenseLedgers = ledgers.filter((l) => l.category === 'Expense');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<BrandDefinition | null>(null);

  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [subtitleSi, setSubtitleSi] = useState('');
  const [desc, setDesc] = useState('');
  const [defaultIncomeLedger, setDefaultIncomeLedger] = useState('4010');
  const [defaultExpenseLedger, setDefaultExpenseLedger] = useState('6010');
  const [defaultSalaryLedger, setDefaultSalaryLedger] = useState('6010');
  const [defaultOtLedger, setDefaultOtLedger] = useState('6012');
  const [workingDaysPerMonth, setWorkingDaysPerMonth] = useState('26');
  const [workingHoursPerDay, setWorkingHoursPerDay] = useState('8');
  const [otMultiplier, setOtMultiplier] = useState('1.5');
  const [epfEmployeePct, setEpfEmployeePct] = useState('8');
  const [epfEmployerPct, setEpfEmployerPct] = useState('12');
  const [etfEmployerPct, setEtfEmployerPct] = useState('3');

  const openCreate = () => {
    setEditing(null);
    setName('');
    setCode('');
    setSubtitle('');
    setSubtitleSi('');
    setDesc('');
    setDefaultIncomeLedger(incomeLedgers[0]?.code || '4010');
    setDefaultExpenseLedger(expenseLedgers[0]?.code || '6010');
    setDefaultSalaryLedger('6010');
    setDefaultOtLedger('6012');
    setWorkingDaysPerMonth('26');
    setWorkingHoursPerDay('8');
    setOtMultiplier('1.5');
    setEpfEmployeePct('8');
    setEpfEmployerPct('12');
    setEtfEmployerPct('3');
    setModalOpen(true);
  };

  const openEdit = (b: BrandDefinition) => {
    setEditing(b);
    setName(b.name);
    setCode(b.code);
    setSubtitle(b.subtitle);
    setSubtitleSi(b.subtitleSi || '');
    setDesc(b.desc);
    setDefaultIncomeLedger(b.defaultIncomeLedger || '4010');
    setDefaultExpenseLedger(b.defaultExpenseLedger || '6010');
    setDefaultSalaryLedger(
      b.defaultSalaryLedger || (b.name === 'Hire Now Lanka' ? '5020' : '6010')
    );
    setDefaultOtLedger(b.defaultOtLedger || '6012');
    setWorkingDaysPerMonth(String(b.workingDaysPerMonth ?? 26));
    setWorkingHoursPerDay(String(b.workingHoursPerDay ?? 8));
    setOtMultiplier(String(b.otMultiplier ?? 1.5));
    setEpfEmployeePct(String(b.epfEmployeePct ?? 8));
    setEpfEmployerPct(String(b.epfEmployerPct ?? 12));
    setEtfEmployerPct(String(b.etfEmployerPct ?? 3));
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !code.trim()) return;
    await onSaveBrand({
      id: editing?.id,
      name,
      code,
      subtitle,
      subtitleSi,
      desc,
      defaultIncomeLedger,
      defaultExpenseLedger,
      defaultBankLedger: editing?.defaultBankLedger || '1010',
      defaultSalaryLedger,
      defaultOtLedger,
      workingDaysPerMonth: parseInt(workingDaysPerMonth, 10) || 26,
      workingHoursPerDay: parseInt(workingHoursPerDay, 10) || 8,
      otMultiplier: parseFloat(otMultiplier) || 1.5,
      epfEmployeePct: parseFloat(epfEmployeePct) ?? 8,
      epfEmployerPct: parseFloat(epfEmployerPct) ?? 12,
      etfEmployerPct: parseFloat(etfEmployerPct) ?? 3,
      invoicePrefix: editing?.invoicePrefix || `${code.trim().toUpperCase()}-INV`,
      paymentTermsDays: editing?.paymentTermsDays ?? 14,
    });
    setModalOpen(false);
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-slate-900">
            {language === 'si' ? 'සන්නාම සහ ව්‍යාපාරික අංශ' : 'Subsidiary Service Brands'}
          </h2>
          <p className="text-xs text-slate-500">
            Add, edit, or remove brands and monitor revenue, direct costs, workforce, and receivables per division.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold cursor-pointer shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Brand
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {visible.map((b) => {
          const bPnl = computeProfitAndLoss(sales, expenses, journals, ledgers, { brand: b.name });
          const bTasks = tasks.filter((t) => t.brand === b.name);
          const bClients = clients.filter((c) => c.brand === b.name);
          const bStaff = employees.filter((emp) => emp.brand === b.name && emp.status === 'Active');

          const rev = bPnl.totalIncome;
          const exp = bPnl.totalExpenses;
          const net = bPnl.netProfit;
          const activeCount = bTasks.filter((t) => t.status !== 'Completed').length;
          const receivable = bTasks.reduce((acc, t) => acc + t.balanceDue, 0);

          return (
            <article
              key={b.id}
              className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-5"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-lg font-bold text-slate-900 truncate">{b.name}</h3>
                    <div className="text-xs font-semibold text-brand-600">
                      {language === 'si' && b.subtitleSi ? b.subtitleSi : b.subtitle}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <span className="font-mono text-xs font-semibold text-slate-400 mr-1.5">{b.code}</span>
                    <button
                      type="button"
                      onClick={() => openEdit(b)}
                      aria-label={`Edit brand ${b.name}`}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-brand-600 hover:bg-slate-100 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    {brands.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onDeleteBrand(b.id)}
                        aria-label={`Delete brand ${b.name}`}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-red-600 hover:bg-slate-100 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed pt-1">
                  {b.desc || 'Multi-brand service operations division.'}
                </p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4 border-t border-slate-100">
                <div>
                  <div className="text-[11px] text-slate-500">Revenue</div>
                  <div className="text-xs font-mono font-bold tabular-nums text-emerald-600 mt-0.5">
                    {formatLKR(rev)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Expenses</div>
                  <div className="text-xs font-mono font-bold tabular-nums text-red-600 mt-0.5">
                    {formatLKR(exp)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Net Profit</div>
                  <div className="text-xs font-mono font-bold tabular-nums text-slate-900 mt-0.5">
                    {formatLKR(net)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Receivable</div>
                  <div className="text-xs font-mono font-bold tabular-nums text-amber-700 mt-0.5">
                    {formatLKR(receivable)}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 text-xs">
                <div className="flex items-center gap-3 text-slate-500">
                  <span>{bClients.length} clients · {activeCount} active tasks</span>
                  <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                    <Users className="w-3.5 h-3.5 text-slate-400" />
                    {bStaff.length} staff
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => onDrillDown(b.name, 'payroll')}
                    className="font-semibold text-slate-600 hover:text-brand-600 cursor-pointer"
                  >
                    Payroll
                  </button>
                  <button
                    type="button"
                    onClick={() => onDrillDown(b.name, 'reports')}
                    className="font-semibold text-slate-600 hover:text-brand-600 cursor-pointer"
                  >
                    P&amp;L Report
                  </button>
                  <button
                    type="button"
                    onClick={() => onDrillDown(b.name, 'tasks')}
                    className="inline-flex items-center gap-1 font-semibold text-brand-600 hover:text-brand-700 cursor-pointer"
                  >
                    <span>Open Tasks</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="brand-modal-title"
          className="fixed inset-0 z-50 bg-slate-900/35 backdrop-blur-[1px] flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg overflow-hidden max-h-[90vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 id="brand-modal-title" className="text-sm font-bold text-slate-900">
                {editing ? `Edit Brand — ${editing.name}` : 'Add New Subsidiary Brand'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close brand form"
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label htmlFor="brdName" className="block text-xs font-semibold text-slate-600 mb-1">
                    Brand Name
                  </label>
                  <input
                    id="brdName"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. 360 Security Services"
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="brdCode" className="block text-xs font-semibold text-slate-600 mb-1">
                    Code
                  </label>
                  <input
                    id="brdCode"
                    type="text"
                    required
                    value={code}
                    onChange={(e) => setCode(e.target.value.toUpperCase())}
                    placeholder="SEC"
                    maxLength={12}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-mono text-slate-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="brdSub" className="block text-xs font-semibold text-slate-600 mb-1">
                    Focus Subtitle (English)
                  </label>
                  <input
                    id="brdSub"
                    type="text"
                    value={subtitle}
                    onChange={(e) => setSubtitle(e.target.value)}
                    placeholder="e.g. Corporate Facilities & Security"
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="brdSubSi" className="block text-xs font-semibold text-slate-600 mb-1">
                    Subtitle (Sinhala - Optional)
                  </label>
                  <input
                    id="brdSubSi"
                    type="text"
                    value={subtitleSi}
                    onChange={(e) => setSubtitleSi(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="brdDesc" className="block text-xs font-semibold text-slate-600 mb-1">
                  Description
                </label>
                <textarea
                  id="brdDesc"
                  rows={2}
                  value={desc}
                  onChange={(e) => setDesc(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="brdInc" className="block text-xs font-semibold text-slate-600 mb-1">
                    Default Income Ledger
                  </label>
                  <select
                    id="brdInc"
                    value={defaultIncomeLedger}
                    onChange={(e) => setDefaultIncomeLedger(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  >
                    {incomeLedgers.map((l) => (
                      <option key={l.code} value={l.code}>
                        {l.code} — {l.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="brdExp" className="block text-xs font-semibold text-slate-600 mb-1">
                    Default Expense Ledger
                  </label>
                  <select
                    id="brdExp"
                    value={defaultExpenseLedger}
                    onChange={(e) => setDefaultExpenseLedger(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  >
                    {expenseLedgers.map((l) => (
                      <option key={l.code} value={l.code}>
                        {l.code} — {l.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="brdSal" className="block text-xs font-semibold text-slate-600 mb-1">
                    Default Salary / Wages Ledger
                  </label>
                  <select
                    id="brdSal"
                    value={defaultSalaryLedger}
                    onChange={(e) => setDefaultSalaryLedger(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  >
                    {expenseLedgers.map((l) => (
                      <option key={l.code} value={l.code}>
                        {l.code} — {l.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="brdOt" className="block text-xs font-semibold text-slate-600 mb-1">
                    Default Overtime (OT) Ledger
                  </label>
                  <select
                    id="brdOt"
                    value={defaultOtLedger}
                    onChange={(e) => setDefaultOtLedger(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  >
                    {expenseLedgers.map((l) => (
                      <option key={l.code} value={l.code}>
                        {l.code} — {l.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 pt-2 border-t border-slate-100">
                <div>
                  <label htmlFor="brdWorkDays" className="block text-[11px] font-semibold text-slate-500 mb-1">
                    Work Days / Mo
                  </label>
                  <input
                    id="brdWorkDays"
                    type="number"
                    min="1"
                    max="31"
                    value={workingDaysPerMonth}
                    onChange={(e) => setWorkingDaysPerMonth(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="brdWorkHrs" className="block text-[11px] font-semibold text-slate-500 mb-1">
                    Shift Hrs / Day
                  </label>
                  <input
                    id="brdWorkHrs"
                    type="number"
                    min="1"
                    max="24"
                    value={workingHoursPerDay}
                    onChange={(e) => setWorkingHoursPerDay(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="brdOtMult" className="block text-[11px] font-semibold text-slate-500 mb-1">
                    OT Multiplier
                  </label>
                  <input
                    id="brdOtMult"
                    type="number"
                    step="0.1"
                    min="1"
                    max="5"
                    value={otMultiplier}
                    onChange={(e) => setOtMultiplier(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label htmlFor="brdEpfEmp" className="block text-[11px] font-semibold text-slate-500 mb-1">
                    EPF Emp (%)
                  </label>
                  <input
                    id="brdEpfEmp"
                    type="number"
                    step="0.5"
                    min="0"
                    max="50"
                    value={epfEmployeePct}
                    onChange={(e) => setEpfEmployeePct(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="brdEpfEr" className="block text-[11px] font-semibold text-slate-500 mb-1">
                    EPF Employer (%)
                  </label>
                  <input
                    id="brdEpfEr"
                    type="number"
                    step="0.5"
                    min="0"
                    max="50"
                    value={epfEmployerPct}
                    onChange={(e) => setEpfEmployerPct(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="brdEtfEr" className="block text-[11px] font-semibold text-slate-500 mb-1">
                    ETF Employer (%)
                  </label>
                  <input
                    id="brdEtfEr"
                    type="number"
                    step="0.5"
                    min="0"
                    max="50"
                    value={etfEmployerPct}
                    onChange={(e) => setEtfEmployerPct(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-900"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg text-xs font-semibold bg-slate-100 text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-lg text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white cursor-pointer"
                >
                  {editing ? 'Update Brand' : 'Create Brand'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

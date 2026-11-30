import { motion } from 'motion/react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowUpRight,
  BellRing,
  CalendarDays,
  ClipboardList,
  Coins,
  Landmark,
  Receipt,
  TrendingUp,
  Users,
} from 'lucide-react';
import type {
  BrandDefinition,
  BrandName,
  ComputedLedger,
  ComputedTask,
  EmployeeRecord,
  ExpenseRecord,
  JournalEntry,
  Language,
  ModuleId,
  RecurringObligation,
  SaleRecord,
} from '../../types/erp';
import {
  computeDailyTransactions,
  computeMonthlyCashFlow,
  computeProfitAndLoss,
  formatLKR,
  type ReminderAlert,
} from '../../utils/accounting';

interface DashboardViewProps {
  brands: BrandDefinition[];
  sales: SaleRecord[];
  expenses: ExpenseRecord[];
  journals: JournalEntry[];
  tasks: ComputedTask[];
  ledgers: ComputedLedger[];
  employees: EmployeeRecord[];
  recurringBills: RecurringObligation[];
  alerts: ReminderAlert[];
  allowedBrands: BrandName[];
  language: Language;
  onNavigate: (tab: ModuleId) => void;
  onSelectBrand: (brand: BrandName) => void;
  onPayRecurringBill: (bill: RecurringObligation) => Promise<void>;
}

export function DashboardView({
  brands,
  sales,
  expenses,
  journals,
  tasks,
  ledgers,
  employees,
  recurringBills,
  alerts,
  allowedBrands,
  language,
  onNavigate,
  onSelectBrand,
  onPayRecurringBill,
}: DashboardViewProps) {
  const pnl = computeProfitAndLoss(sales, expenses, journals, ledgers);
  const activeTasks = tasks.filter((t) => t.status !== 'Completed');
  const totalReceivable = ledgers.find((l) => l.code === '1100')?.balance || 0;
  const clientAdvancesHeld = ledgers.find((l) => l.code === '2050')?.balance || 0;
  const vendorAdvancesPaid = ledgers.find((l) => l.code === '1200')?.balance || 0;
  const apPayable = ledgers.find((l) => l.code === '2000')?.balance || 0;
  const cashAndBankTotal = ledgers
    .filter((l) => l.code.startsWith('10') && l.code !== '1000')
    .reduce((sum, l) => sum + l.balance, 0);
  const activeStaffCount = employees.filter((e) => e.status === 'Active').length;

  const chartData = computeMonthlyCashFlow(sales, expenses);
  const visibleBrands = brands.filter((b) => allowedBrands.includes(b.name));
  const dailyGroups = computeDailyTransactions(sales, expenses, journals, 10);

  return (
    <div className="space-y-6">
      {/* 4-Column Executive KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-2"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-medium text-slate-500">
              {language === 'si' ? 'මුළු ආදායම (P&L)' : 'Recognized Revenue'}
            </div>
            <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <Coins className="w-4 h-4" />
            </div>
          </div>
          <div className="text-lg xl:text-xl font-bold font-mono tabular-nums tracking-tight text-slate-900 whitespace-nowrap">
            {formatLKR(pnl.totalIncome)}
          </div>
          <div className="text-xs text-emerald-600 font-medium">
            {sales.length} posted receivables &amp; receipts
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, delay: 0.05 }}
          className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-2"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-medium text-slate-500">
              {language === 'si' ? 'වියදම් සහ ශුද්ධ ලාභය' : 'Operating Expenses & Net'}
            </div>
            <div className="w-8 h-8 rounded-lg bg-red-50 text-red-600 flex items-center justify-center shrink-0">
              <Receipt className="w-4 h-4" />
            </div>
          </div>
          <div className="text-lg xl:text-xl font-bold font-mono tabular-nums tracking-tight text-slate-900 whitespace-nowrap">
            {formatLKR(pnl.totalExpenses)}
          </div>
          <div className="text-xs text-slate-500 whitespace-nowrap">
            Net Profit:{' '}
            <span
              className={`font-mono font-semibold ${
                pnl.netProfit >= 0
                  ? 'text-emerald-600'
                  : 'text-red-600'
              }`}
            >
              {formatLKR(pnl.netProfit)}
            </span>
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, delay: 0.1 }}
          className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-2"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-medium text-slate-500">
              {language === 'si' ? 'ලැබිය යුතු සහ ඇඩ්වාන්ස්' : 'Receivables & Client Advances'}
            </div>
            <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
              <ClipboardList className="w-4 h-4" />
            </div>
          </div>
          <div className="text-lg xl:text-xl font-bold font-mono tabular-nums tracking-tight text-slate-900 whitespace-nowrap">
            {formatLKR(totalReceivable)}
          </div>
          <div className="text-xs text-blue-600 font-medium whitespace-nowrap">
            Advances Held (2050): <span className="font-mono">{formatLKR(clientAdvancesHeld)}</span>
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, delay: 0.15 }}
          className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-2"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-medium text-slate-500">
              {language === 'si' ? 'මුදල්, බැංකු සහ සේවක බලකාය' : 'Cash, Payables & Workforce'}
            </div>
            <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
              <Landmark className="w-4 h-4" />
            </div>
          </div>
          <div className="text-lg xl:text-xl font-bold font-mono tabular-nums tracking-tight text-slate-900 whitespace-nowrap">
            {formatLKR(cashAndBankTotal)}
          </div>
          <div className="text-xs text-slate-500 flex items-center justify-between gap-2">
            <span>A/P {formatLKR(apPayable)} · Adv {formatLKR(vendorAdvancesPaid)}</span>
            <span className="inline-flex items-center gap-1 font-semibold text-slate-700">
              <Users className="w-3 h-3" />
              {activeStaffCount}
            </span>
          </div>
        </motion.div>
      </div>

      {/* Main Analytics Split: Revenue vs Expense Chart + Subsidiary Portfolio */}
      <div className="grid grid-cols-1 xl:grid-cols-5 gap-6">
        <section className="xl:col-span-3 bg-white border border-slate-200 rounded-xl p-6 flex flex-col">
          <div className="flex items-center justify-between gap-4 mb-5">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Monthly Revenue vs. Expenses
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Accrual-accurate P&amp;L comparison (excludes client/vendor advance deposits)
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 hover:text-brand-700 cursor-pointer whitespace-nowrap"
            >
              <span>Full Statements</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="h-64 w-full min-h-[240px]">
            {chartData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">
                Record sales or expenses to populate the cash flow chart.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.25} vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => `${Math.round(Number(v) / 1000)}k`}
                  />
                  <Tooltip
                    formatter={(val) => formatLKR(Number(val) || 0)}
                    contentStyle={{
                      backgroundColor: '#ffffff',
                      border: '1px solid #fecaca',
                      borderRadius: '8px',
                      color: '#0f172a',
                      fontSize: '12px',
                      boxShadow: '0 4px 12px rgba(15, 23, 42, 0.08)',
                    }}
                  />
                  <Bar dataKey="revenue" name="Revenue" fill="#16a34a" radius={[4, 4, 0, 0]} maxBarSize={36} />
                  <Bar dataKey="expenses" name="Expenses" fill="#ed1c24" radius={[4, 4, 0, 0]} maxBarSize={36} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>

        <section className="xl:col-span-2 bg-white border border-slate-200 rounded-xl p-6 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-bold text-slate-900">Brand Portfolio</h2>
            <button
              type="button"
              onClick={() => onNavigate('brands')}
              className="text-xs font-semibold text-brand-600 hover:text-brand-700 cursor-pointer"
            >
              Manage Brands
            </button>
          </div>
          <div className="divide-y divide-slate-100 flex-1 overflow-y-auto max-h-64">
            {visibleBrands.map((b) => {
              const rev = sales
                .filter((s) => s.brand === b.name && s.entryType !== 'payment' && s.entryType !== 'client_advance')
                .reduce((acc, s) => acc + s.amount, 0);
              const exp = expenses
                .filter(
                  (e) =>
                    e.brand === b.name &&
                    e.entryType !== 'bill_payment' &&
                    e.entryType !== 'vendor_advance' &&
                    e.entryType !== 'staff_advance'
                )
                .reduce((acc, e) => acc + e.amount, 0);
              const openCount = tasks.filter((t) => t.brand === b.name && t.status !== 'Completed').length;
              return (
                <div
                  key={b.id}
                  className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => onSelectBrand(b.name)}
                      className="text-sm font-semibold text-slate-900 hover:text-brand-600 transition-colors text-left cursor-pointer truncate block"
                    >
                      {b.name}
                    </button>
                    <div className="text-xs text-slate-500 truncate mt-0.5">
                      {openCount} active tasks · Net {formatLKR(rev - exp)}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-sm font-mono font-bold tabular-nums text-slate-900">
                      {formatLKR(rev)}
                    </div>
                    <div className="text-[11px] text-slate-400">Revenue</div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Upcoming Payment Alerts + Day-by-Day Transaction Monitor */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* Payment & Deadline Alerts */}
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <BellRing className="w-4 h-4 text-brand-600" />
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Upcoming Fixed Payments &amp; Deadline Alerts ({alerts.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Pre-month email hosting, bills, and task deadlines within configured alert windows
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('expenses')}
              className="text-xs font-semibold text-brand-600 hover:underline cursor-pointer shrink-0"
            >
              Fixed Bills
            </button>
          </div>
          <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
            {alerts.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">
                No urgent fixed bills, invoices, or task deadlines within alert windows.
              </div>
            ) : (
              alerts.map((al) => {
                const billObj =
                  al.kind === 'recurring_bill'
                    ? recurringBills.find((b) => b.id === al.sourceId)
                    : undefined;
                return (
                  <div key={al.id} className="px-6 py-3.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 truncate">
                        {al.title}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {al.brand} · Due {al.dueDate}
                        {al.amount > 0 ? ` · ${formatLKR(al.amount)}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-2.5 shrink-0">
                      <span
                        className={`text-[11px] font-mono font-bold ${
                          al.severity === 'overdue'
                            ? 'text-red-600'
                            : al.severity === 'urgent'
                            ? 'text-amber-600'
                            : 'text-slate-600'
                        }`}
                      >
                        {al.daysLeft < 0
                          ? `${Math.abs(al.daysLeft)}d overdue`
                          : al.daysLeft === 0
                          ? 'Today'
                          : `${al.daysLeft}d left`}
                      </span>
                      {billObj && (
                        <button
                          type="button"
                          onClick={() => onPayRecurringBill(billObj)}
                          className="px-2.5 py-1 rounded-md bg-brand-600 hover:bg-brand-700 text-white text-[11px] font-semibold cursor-pointer"
                        >
                          Pay &amp; Post
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Day-by-Day Transaction Monitor */}
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CalendarDays className="w-4 h-4 text-brand-600" />
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Day-by-Day Transaction Monitor
                </h2>
                <p className="text-xs text-slate-500">
                  Daily chronological cash inflow, outflow &amp; journal activity
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="text-xs font-semibold text-brand-600 hover:underline cursor-pointer shrink-0"
            >
              Ledger Report
            </button>
          </div>
          <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
            {dailyGroups.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">
                No transactions recorded yet.
              </div>
            ) : (
              dailyGroups.map((grp) => (
                <div key={grp.date} className="px-6 py-3.5 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono font-bold text-slate-900">
                      {grp.date}
                    </span>
                    <div className="flex items-center gap-3 font-mono tabular-nums text-[11px]">
                      {grp.inflow > 0 && (
                        <span className="text-emerald-600">
                          +{formatLKR(grp.inflow)}
                        </span>
                      )}
                      {grp.outflow > 0 && (
                        <span className="text-red-600">
                          -{formatLKR(grp.outflow)}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="space-y-1">
                    {grp.items.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-2 text-[11px] text-slate-600"
                      >
                        <span className="truncate">
                          <span className="font-mono text-slate-400 mr-1.5">{item.id}</span>
                          {item.title} · <span className="text-slate-400">{item.party}</span>
                        </span>
                        <span className="font-mono tabular-nums font-semibold shrink-0">
                          {formatLKR(item.amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Recent Service Tasks & Stage Progress */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Active Service Deliverables, Stages &amp; Billing ({activeTasks.length} Open)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Real-time stage progress, days remaining, and fee collection status
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('tasks')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 hover:text-brand-700 cursor-pointer"
          >
            <TrendingUp className="w-3.5 h-3.5" />
            <span>Task Monitor</span>
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-3 px-5 font-semibold">Service Task</th>
                <th className="py-3 px-4 font-semibold">Client &amp; Brand</th>
                <th className="py-3 px-4 font-semibold">Stage Progress</th>
                <th className="py-3 px-4 font-semibold text-right">Agreed Fee</th>
                <th className="py-3 px-5 font-semibold text-right">Balance Due</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {tasks.slice(0, 6).map((t) => (
                <tr key={t.id} className="hover:bg-slate-50">
                  <td className="py-3 px-5">
                    <div className="font-semibold text-slate-900">{t.title}</div>
                    <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                      {t.id} · Due {t.deadline}
                    </div>
                  </td>
                  <td className="py-3 px-4">
                    <div className="text-slate-800 font-medium">{t.client}</div>
                    <div className="text-[11px] text-slate-500">{t.brand}</div>
                  </td>
                  <td className="py-3 px-4 min-w-[140px]">
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="text-slate-600">{t.status}</span>
                      <span className="font-mono font-semibold">{Math.round(t.stageProgress)}%</span>
                    </div>
                    <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-brand-600 rounded-full"
                        style={{ width: `${t.stageProgress}%` }}
                      />
                    </div>
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900 font-medium">
                    {formatLKR(t.fee)}
                  </td>
                  <td className="py-3 px-5 text-right font-mono tabular-nums font-semibold">
                    <span
                      className={
                        t.balanceDue > 0
                          ? 'text-red-600'
                          : 'text-emerald-600'
                      }
                    >
                      {formatLKR(t.balanceDue)}
                    </span>
                  </td>
                </tr>
              ))}
              {tasks.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-400">
                    No service tasks found for the selected filter.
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

import { useState } from 'react';
import { Bell, CalendarClock, CheckCircle2, Filter, Menu, Plus, X } from 'lucide-react';
import type { BrandName, Language, ModuleId, RecurringObligation } from '../types/erp';
import { MODULE_META } from '../types/erp';
import { formatLKR, type ReminderAlert } from '../utils/accounting';

interface HeaderProps {
  activeTab: ModuleId;
  language: Language;
  brandFilter: string;
  allowedBrands: BrandName[];
  onBrandFilterChange: (brand: string) => void;
  onOpenMobileMenu: () => void;
  onQuickNewTask: () => void;
  canCreateTask: boolean;
  alerts: ReminderAlert[];
  recurringBills: RecurringObligation[];
  onPayRecurringBill: (bill: RecurringObligation) => Promise<void>;
  onNavigate: (tab: ModuleId) => void;
}

export function Header({
  activeTab,
  language,
  brandFilter,
  allowedBrands,
  onBrandFilterChange,
  onOpenMobileMenu,
  onQuickNewTask,
  canCreateTask,
  alerts,
  recurringBills,
  onPayRecurringBill,
  onNavigate,
}: HeaderProps) {
  const [notifOpen, setNotifOpen] = useState(false);
  const meta = MODULE_META[activeTab];
  const singleBrandLocked = allowedBrands.length === 1;

  const urgentCount = alerts.filter((a) => a.severity === 'overdue' || a.severity === 'urgent').length;

  return (
    <header className="no-print h-16 bg-white border-b border-slate-200 px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-4 shrink-0 relative z-20">
      <div className="flex items-center gap-2 sm:gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="md:hidden p-1.5 rounded-lg text-slate-600 hover:text-brand-600 hover:bg-red-50 shrink-0 cursor-pointer"
        >
          <Menu className="w-5 h-5" />
        </button>
        <div className="min-w-0">
          <h1 className="text-sm sm:text-lg font-bold text-slate-900 truncate">
            {language === 'si' ? meta.titleSi : meta.titleEn}
          </h1>
          <p className="hidden lg:block text-xs text-slate-500 truncate">
            {language === 'si' ? meta.subtitleSi : meta.subtitleEn}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
        <div className="flex items-center gap-1.5 bg-red-50/60 border border-red-200 rounded-lg px-2 sm:px-2.5 py-1.5">
          <Filter className="w-3.5 h-3.5 text-brand-600 shrink-0" aria-hidden="true" />
          <label htmlFor="globalBrandFilter" className="sr-only">
            Filter by Brand
          </label>
          <select
            id="globalBrandFilter"
            value={brandFilter}
            disabled={singleBrandLocked}
            onChange={(e) => onBrandFilterChange(e.target.value)}
            className="bg-transparent text-xs font-semibold text-slate-900 focus:outline-none cursor-pointer max-w-[96px] sm:max-w-[180px]"
          >
            {!singleBrandLocked && <option value="ALL">All Brands</option>}
            {allowedBrands.map((b) => (
              <option key={b} value={b} className="bg-white text-slate-900">
                {b}
              </option>
            ))}
          </select>
        </div>

        {/* Payment & Deadline Notification Bell */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setNotifOpen((o) => !o)}
            aria-label="Open due payment & deadline notifications"
            className="relative w-9 h-9 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-slate-700 hover:text-brand-600 hover:bg-red-50 hover:border-red-200 transition-colors cursor-pointer shrink-0"
          >
            <Bell className="w-4 h-4" />
            {alerts.length > 0 && (
              <span
                className={`absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold text-white flex items-center justify-center ${
                  urgentCount > 0 ? 'bg-brand-600' : 'bg-amber-600'
                }`}
              >
                {alerts.length}
              </span>
            )}
          </button>

          {notifOpen && (
            <>
              <div
                className="fixed inset-0 z-30"
                onClick={() => setNotifOpen(false)}
                aria-hidden="true"
              />
              <div
                role="dialog"
                aria-label="Payment and Deadline Notifications"
                className="fixed sm:absolute right-3 sm:right-0 top-16 sm:top-11 w-[calc(100vw-24px)] sm:w-96 bg-white border border-slate-200 rounded-xl shadow-xl z-40 overflow-hidden"
              >
                <div className="px-4 py-3 border-b border-red-100 bg-red-50/40 flex items-center justify-between">
                  <div>
                    <div className="text-xs font-bold text-slate-900">
                      Payment &amp; Deadline Alerts ({alerts.length})
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Fixed obligations, invoices, bills &amp; task due dates
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setNotifOpen(false)}
                    className="p-1 text-slate-400 hover:text-brand-600 cursor-pointer"
                    aria-label="Close notifications"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                  {alerts.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-400">
                      <CheckCircle2 className="w-6 h-6 text-emerald-500 mx-auto mb-2" />
                      All fixed obligations and task deadlines are on track.
                    </div>
                  ) : (
                    alerts.map((al) => {
                      const billMatch =
                        al.kind === 'recurring_bill'
                          ? recurringBills.find((b) => b.id === al.sourceId)
                          : undefined;
                      const dayLabel =
                        al.daysLeft < 0
                          ? `${Math.abs(al.daysLeft)}d overdue`
                          : al.daysLeft === 0
                          ? 'Due today'
                          : `${al.daysLeft}d left`;

                      return (
                        <div key={al.id} className="p-3.5 hover:bg-red-50/30 space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-slate-900 truncate">
                                {al.title}
                              </div>
                              <div className="text-[11px] text-slate-500 truncate">
                                {al.brand} · {al.subtitle}
                              </div>
                            </div>
                            <span
                              className={`text-[11px] font-mono font-bold whitespace-nowrap ${
                                al.severity === 'overdue'
                                  ? 'text-brand-600'
                                  : al.severity === 'urgent'
                                  ? 'text-amber-600'
                                  : 'text-slate-600'
                              }`}
                            >
                              {dayLabel}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="font-mono text-slate-500 flex items-center gap-1">
                              <CalendarClock className="w-3 h-3" />
                              Due {al.dueDate}
                              {al.amount > 0 ? ` · ${formatLKR(al.amount)}` : ''}
                            </span>
                            {billMatch ? (
                              <button
                                type="button"
                                onClick={async () => {
                                  await onPayRecurringBill(billMatch);
                                }}
                                className="px-2.5 py-1 rounded-md bg-brand-600 hover:bg-brand-700 text-white font-semibold cursor-pointer"
                              >
                                Pay &amp; Post
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setNotifOpen(false);
                                  onNavigate(
                                    al.kind === 'task_deadline'
                                      ? 'tasks'
                                      : al.kind === 'ar_invoice'
                                      ? 'sales'
                                      : 'expenses'
                                  );
                                }}
                                className="font-semibold text-brand-600 hover:underline cursor-pointer"
                              >
                                Open
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-[11px]">
                  <button
                    type="button"
                    onClick={() => {
                      setNotifOpen(false);
                      onNavigate('expenses');
                    }}
                    className="font-semibold text-brand-600 hover:underline cursor-pointer"
                  >
                    Manage Fixed Bills
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setNotifOpen(false);
                      onNavigate('settings');
                    }}
                    className="font-semibold text-slate-600 hover:text-brand-600 hover:underline cursor-pointer"
                  >
                    Alert Settings
                  </button>
                </div>
              </div>
            </>
          )}
        </div>

        {canCreateTask && (
          <button
            type="button"
            onClick={onQuickNewTask}
            className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>New Task</span>
          </button>
        )}
      </div>
    </header>
  );
}

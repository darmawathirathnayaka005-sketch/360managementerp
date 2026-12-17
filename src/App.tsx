import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Header } from './components/Header';
import { LoginScreen } from './components/LoginScreen';
import { SessionTimeoutModal } from './components/SessionTimeoutModal';
import { Sidebar } from './components/Sidebar';
import { ConfirmModal } from './components/modals/ConfirmModal';
import { PayslipPrintModal } from './components/modals/PayslipPrintModal';
import { VoucherPrintModal, type VoucherTarget } from './components/modals/VoucherPrintModal';
import { AttendanceView } from './components/views/AttendanceView';
import { BankingView } from './components/views/BankingView';
import { BrandsView } from './components/views/BrandsView';
import { ClientsView } from './components/views/ClientsView';
import { DashboardView } from './components/views/DashboardView';
import { DocumentsView } from './components/views/DocumentsView';
import { ExpensesView } from './components/views/ExpensesView';
import { HistoryView } from './components/views/HistoryView';
import { JournalsView } from './components/views/JournalsView';
import { LedgersView } from './components/views/LedgersView';
import { PayrollView } from './components/views/PayrollView';
import { ReconciliationView } from './components/views/ReconciliationView';
import { ReportsView } from './components/views/ReportsView';
import { SalesView } from './components/views/SalesView';
import { SettingsView } from './components/views/SettingsView';
import { TasksView } from './components/views/TasksView';
import { UsersView } from './components/views/UsersView';
import { VendorsView } from './components/views/VendorsView';
import { useErpStore } from './hooks/useErpStore';
import type {
  BrandName,
  ComputedTask,
  Language,
  ModuleId,
  PayrollRun,
  PayrollSlipLine,
} from './types/erp';
import { ALL_MODULE_IDS, MODULE_META } from './types/erp';
import { getAllowedBrands, hasModulePermission, isBrandAllowed } from './utils/accounting';
import {
  IDLE_STORAGE_KEY,
  IDLE_TIMEOUT_MS,
  WARNING_LEAD_MS,
  computeInactivityState,
  type InactivityState,
} from './utils/inactivity';

const RELOAD_ICON_LOGO = '/assets/aistudio/360_Logo_-_Black_Text__PNG__a57518a5_e4752958.png';

interface PendingDelete {
  title: string;
  message: string;
  action: () => Promise<void> | void;
}

function resolveInitialTab(): ModuleId {
  if (typeof window !== 'undefined') {
    const clean = window.location.pathname
      .replace(/^\/+|\/+$/g, '')
      .replace(/\.html$/i, '')
      .toLowerCase() as ModuleId;
    if (ALL_MODULE_IDS.includes(clean)) {
      return clean;
    }
  }
  if (typeof document !== 'undefined') {
    const attr = document.documentElement.dataset.initialTab as ModuleId | undefined;
    if (attr && ALL_MODULE_IDS.includes(attr)) {
      return attr;
    }
  }
  return 'dashboard';
}

function ReloadLogoOverlay({ message }: { message: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-0 z-50 bg-white/95 text-slate-900 flex flex-col items-center justify-center gap-5 backdrop-blur-xs px-4"
    >
      <div className="relative flex items-center justify-center">
        <div
          className="absolute w-28 h-28 rounded-full bg-red-100/80 animate-halo-breathe"
          aria-hidden="true"
        />
        <div className="relative z-10 w-20 h-20 rounded-full bg-white border border-red-100 p-2.5 shadow-xl shadow-red-900/10 flex items-center justify-center">
          <img
            src={RELOAD_ICON_LOGO}
            alt="360management"
            className="w-full h-full object-contain"
          />
        </div>
      </div>
      <div className="text-center space-y-2">
        <p className="text-sm font-bold tracking-wide text-slate-900">360management ERP</p>
        <p className="text-xs font-medium text-brand-700">{message}</p>
        <div className="mx-auto w-44 h-1 rounded-full bg-red-100 overflow-hidden" aria-hidden="true">
          <div className="h-full w-1/2 rounded-full bg-brand-600 animate-shimmer-bar" />
        </div>
      </div>
    </div>
  );
}

function ErpShell() {
  const store = useErpStore();
  const [activeTab, setActiveTab] = useState<ModuleId>(() => resolveInitialTab());
  const [brandFilter, setBrandFilter] = useState<string>(() => {
    try {
      return window.sessionStorage.getItem('erp_nav_brand_filter') || 'ALL';
    } catch {
      return 'ALL';
    }
  });
  const [language, setLanguage] = useState<Language>(() => {
    try {
      return window.sessionStorage.getItem('erp_nav_lang') === 'si' ? 'si' : 'en';
    } catch {
      return 'en';
    }
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [createTaskSignal, setCreateTaskSignal] = useState(() => {
    try {
      if (window.sessionStorage.getItem('erp_nav_create_task') === '1') {
        window.sessionStorage.removeItem('erp_nav_create_task');
        return 1;
      }
    } catch {
      // ignore
    }
    return 0;
  });
  const [prefillSaleTaskId, setPrefillSaleTaskId] = useState<string | null>(() => {
    try {
      const id = window.sessionStorage.getItem('erp_nav_prefill_task_id');
      if (id) {
        window.sessionStorage.removeItem('erp_nav_prefill_task_id');
        return id;
      }
    } catch {
      // ignore
    }
    return null;
  });
  const [voucherToPrint, setVoucherToPrint] = useState<VoucherTarget | null>(null);
  const [payslipToPrint, setPayslipToPrint] = useState<{
    run: PayrollRun;
    line: PayrollSlipLine;
  } | null>(null);
  const [pendingDelete, setPendingDelete] = useState<PendingDelete | null>(null);
  const lastActivityRef = useRef<number>(Date.now());
  const [idleState, setIdleState] = useState<InactivityState>(() =>
    computeInactivityState(Date.now(), Date.now(), IDLE_TIMEOUT_MS, WARNING_LEAD_MS)
  );

  useEffect(() => {
    document.documentElement.classList.remove('dark');
  }, []);

  useEffect(() => {
    try {
      window.sessionStorage.setItem('erp_nav_brand_filter', brandFilter);
    } catch {
      // ignore
    }
  }, [brandFilter]);

  useEffect(() => {
    try {
      window.sessionStorage.setItem('erp_nav_lang', language);
    } catch {
      // ignore
    }
  }, [language]);

  // Keep browser document title aligned with current module tab
  useEffect(() => {
    const meta = MODULE_META[activeTab];
    if (meta) {
      document.title = `${meta.titleEn} — 360management ERP`;
    }
  }, [activeTab]);

  // Support browser Back/Forward
  useEffect(() => {
    const handlePopState = () => {
      setActiveTab(resolveInitialTab());
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const handleSelectTab = useCallback((tab: ModuleId) => {
    const targetPath = `/${tab}`;
    if (typeof window !== 'undefined') {
      const currentClean =
        window.location.pathname.replace(/\/+$/, '').replace(/\.html$/i, '') || '/dashboard';
      if (currentClean !== targetPath) {
        window.location.assign(`${targetPath}${window.location.search}`);
        return;
      }
    }
    setActiveTab(tab);
  }, []);

  const recordUserActivity = useCallback((forceReset = false) => {
    const now = Date.now();
    lastActivityRef.current = now;
    try {
      window.localStorage.setItem(IDLE_STORAGE_KEY, String(now));
    } catch {
      // ignore storage errors
    }
    if (forceReset) {
      setIdleState(computeInactivityState(now, now, IDLE_TIMEOUT_MS, WARNING_LEAD_MS));
    }
  }, []);

  // 10-minute inactivity auto-logout with 1-minute warning countdown (active only while signed in)
  useEffect(() => {
    if (store.mode === 'none' || !store.currentUser) {
      setIdleState(computeInactivityState(Date.now(), Date.now(), IDLE_TIMEOUT_MS, WARNING_LEAD_MS));
      return;
    }

    const startNow = Date.now();
    lastActivityRef.current = startNow;
    try {
      window.localStorage.setItem(IDLE_STORAGE_KEY, String(startNow));
    } catch {
      // ignore
    }

    let lastMouseMark = 0;
    let loggedOut = false;

    const handleActiveInteraction = () => {
      const current = computeInactivityState(
        lastActivityRef.current,
        Date.now(),
        IDLE_TIMEOUT_MS,
        WARNING_LEAD_MS
      );
      if (current.phase === 'active') {
        recordUserActivity(false);
      }
    };

    const handleMouseMove = () => {
      const now = Date.now();
      if (now - lastMouseMark < 2000) return;
      lastMouseMark = now;
      handleActiveInteraction();
    };

    const handleStorageSync = (evt: StorageEvent) => {
      if (evt.key === IDLE_STORAGE_KEY && evt.newValue) {
        const parsed = Number(evt.newValue);
        if (Number.isFinite(parsed) && parsed > lastActivityRef.current) {
          lastActivityRef.current = parsed;
          setIdleState(computeInactivityState(parsed, Date.now(), IDLE_TIMEOUT_MS, WARNING_LEAD_MS));
        }
      }
    };

    window.addEventListener('pointerdown', handleActiveInteraction, { passive: true });
    window.addEventListener('keydown', handleActiveInteraction, { passive: true });
    window.addEventListener('scroll', handleActiveInteraction, { passive: true });
    window.addEventListener('touchstart', handleActiveInteraction, { passive: true });
    window.addEventListener('mousemove', handleMouseMove, { passive: true });
    window.addEventListener('storage', handleStorageSync);

    const intervalId = window.setInterval(() => {
      const nextState = computeInactivityState(
        lastActivityRef.current,
        Date.now(),
        IDLE_TIMEOUT_MS,
        WARNING_LEAD_MS
      );
      setIdleState((prev) =>
        prev.phase === nextState.phase && prev.remainingSeconds === nextState.remainingSeconds
          ? prev
          : nextState
      );
      if (nextState.phase === 'expired' && !loggedOut) {
        loggedOut = true;
        try {
          window.localStorage.removeItem(IDLE_STORAGE_KEY);
        } catch {
          // ignore
        }
        void store.logout();
      }
    }, 500);

    return () => {
      window.removeEventListener('pointerdown', handleActiveInteraction);
      window.removeEventListener('keydown', handleActiveInteraction);
      window.removeEventListener('scroll', handleActiveInteraction);
      window.removeEventListener('touchstart', handleActiveInteraction);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('storage', handleStorageSync);
      window.clearInterval(intervalId);
    };
  }, [recordUserActivity, store.currentUser, store.logout, store.mode]);

  const allBrandNames = useMemo<BrandName[]>(
    () => store.data.brands.map((b) => b.name),
    [store.data.brands]
  );

  const allowedBrands = useMemo(
    () => getAllowedBrands(store.currentUser, allBrandNames),
    [store.currentUser, allBrandNames]
  );

  // Lock brandFilter if user has only one brand
  useEffect(() => {
    if (allowedBrands.length === 1) {
      setBrandFilter(allowedBrands[0]);
    } else if (brandFilter !== 'ALL' && !allowedBrands.includes(brandFilter as BrandName)) {
      setBrandFilter('ALL');
    }
  }, [allowedBrands, brandFilter]);

  // Ensure activeTab respects user permissions once logged in
  useEffect(() => {
    if (store.currentUser && !hasModulePermission(store.currentUser, activeTab)) {
      const firstPermitted = ALL_MODULE_IDS.find((m) => hasModulePermission(store.currentUser!, m));
      if (firstPermitted && firstPermitted !== activeTab) {
        setActiveTab(firstPermitted);
      }
    }
  }, [store.currentUser, activeTab]);

  const filteredSales = useMemo(
    () =>
      store.data.sales.filter(
        (s) =>
          isBrandAllowed(store.currentUser, s.brand) &&
          (brandFilter === 'ALL' || s.brand === brandFilter)
      ),
    [brandFilter, store.currentUser, store.data.sales]
  );

  const filteredExpenses = useMemo(
    () =>
      store.data.expenses.filter(
        (e) =>
          isBrandAllowed(store.currentUser, e.brand) &&
          (brandFilter === 'ALL' || e.brand === brandFilter)
      ),
    [brandFilter, store.currentUser, store.data.expenses]
  );

  const filteredTasks = useMemo(
    () =>
      store.computedTasks.filter(
        (t) =>
          isBrandAllowed(store.currentUser, t.brand) &&
          (brandFilter === 'ALL' || t.brand === brandFilter)
      ),
    [brandFilter, store.computedTasks, store.currentUser]
  );

  const filteredClients = useMemo(
    () =>
      store.data.clients.filter(
        (c) =>
          isBrandAllowed(store.currentUser, c.brand) &&
          (brandFilter === 'ALL' || c.brand === brandFilter)
      ),
    [brandFilter, store.currentUser, store.data.clients]
  );

  const filteredVendors = useMemo(
    () =>
      store.data.vendors.filter(
        (v) =>
          (v.brand === 'All Brands' || isBrandAllowed(store.currentUser, v.brand)) &&
          (brandFilter === 'ALL' || v.brand === 'All Brands' || v.brand === brandFilter)
      ),
    [brandFilter, store.currentUser, store.data.vendors]
  );

  const filteredJournals = useMemo(
    () =>
      store.data.journals.filter(
        (j) =>
          isBrandAllowed(store.currentUser, j.brand) &&
          (brandFilter === 'ALL' || j.brand === brandFilter)
      ),
    [brandFilter, store.currentUser, store.data.journals]
  );

  const prefillSaleTask = useMemo(
    () =>
      prefillSaleTaskId
        ? store.computedTasks.find((t) => t.id === prefillSaleTaskId) || null
        : null,
    [prefillSaleTaskId, store.computedTasks]
  );

  if (!store.authReady) {
    return <ReloadLogoOverlay message="Initializing accounting workspace..." />;
  }

  if (store.mode === 'none' || !store.currentUser) {
    return (
      <>
        {store.syncing && <ReloadLogoOverlay message="Authenticating workspace..." />}
        <LoginScreen
          tursoConfigured={store.tursoConfigured}
          r2Configured={store.r2Configured}
          onEmailSignIn={store.signInWithEmail}
          authError={store.authError}
        />
      </>
    );
  }

  const handleQuickNewTask = () => {
    if (activeTab === 'tasks') {
      setCreateTaskSignal((n) => n + 1);
      return;
    }
    try {
      window.sessionStorage.setItem('erp_nav_create_task', '1');
    } catch {
      // ignore
    }
    handleSelectTab('tasks');
  };

  const handleDrillDownBrand = (brand: BrandName, target: ModuleId) => {
    setBrandFilter(brand);
    try {
      window.sessionStorage.setItem('erp_nav_brand_filter', brand);
    } catch {
      // ignore
    }
    handleSelectTab(target);
  };

  const handleRecordPaymentForTask = (task: ComputedTask) => {
    if (activeTab === 'sales') {
      setPrefillSaleTaskId(task.id);
      return;
    }
    try {
      window.sessionStorage.setItem('erp_nav_prefill_task_id', task.id);
    } catch {
      // ignore
    }
    handleSelectTab('sales');
  };

  return (
    <div className="h-full flex bg-slate-50 text-slate-900 overflow-hidden">
      {store.syncing && <ReloadLogoOverlay message="Synchronizing cloud workspace..." />}

      <Sidebar
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        user={store.currentUser}
        language={language}
        onToggleLanguage={() => setLanguage((l) => (l === 'en' ? 'si' : 'en'))}
        onLogout={store.logout}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        <Header
          activeTab={activeTab}
          language={language}
          brandFilter={brandFilter}
          allowedBrands={allowedBrands}
          onBrandFilterChange={(b) => {
            setBrandFilter(b);
            store.notify(`Brand filter: ${b === 'ALL' ? 'All Brands' : b}`);
          }}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onQuickNewTask={handleQuickNewTask}
          canCreateTask={hasModulePermission(store.currentUser, 'tasks')}
          alerts={store.upcomingReminders}
          recurringBills={store.data.recurringBills}
          onPayRecurringBill={store.payRecurringBill}
          onNavigate={handleSelectTab}
        />

        <main className="flex-1 overflow-y-auto custom-scrollbar p-4 sm:p-6">
          <div className="max-w-[1380px] mx-auto">
            {activeTab === 'dashboard' && (
              <DashboardView
                brands={store.data.brands}
                sales={filteredSales}
                expenses={filteredExpenses}
                journals={filteredJournals}
                tasks={filteredTasks}
                ledgers={store.computedLedgers}
                employees={store.data.employees}
                recurringBills={store.data.recurringBills}
                alerts={store.upcomingReminders}
                allowedBrands={allowedBrands}
                language={language}
                settings={store.data.settings}
                onNavigate={handleSelectTab}
                onSelectBrand={(b) => handleDrillDownBrand(b, 'tasks')}
                onPayRecurringBill={store.payRecurringBill}
              />
            )}

            {activeTab === 'brands' && (
              <BrandsView
                brands={store.data.brands}
                allowedBrands={allowedBrands}
                sales={store.data.sales}
                expenses={store.data.expenses}
                journals={store.data.journals}
                tasks={store.computedTasks}
                clients={store.data.clients}
                employees={store.data.employees}
                ledgers={store.computedLedgers}
                language={language}
                onSaveBrand={store.saveBrand}
                onDeleteBrand={(id) =>
                  setPendingDelete({
                    title: 'Delete Brand',
                    message:
                      'Remove this brand division? Existing historical transactions remain in the general ledger.',
                    action: () => store.deleteBrand(id),
                  })
                }
                onDrillDown={handleDrillDownBrand}
              />
            )}

            {activeTab === 'clients' && (
              <ClientsView
                clients={filteredClients}
                tasks={store.computedTasks}
                sales={store.data.sales}
                allowedBrands={allowedBrands}
                accountingLinks={store.data.settings?.accountingLinks}
                onSaveClient={store.saveClient}
                onDeleteClient={(id) =>
                  setPendingDelete({
                    title: 'Delete Client',
                    message: 'Remove this client profile from the CRM directory?',
                    action: () => store.deleteClient(id),
                  })
                }
                onCreateTask={store.saveTask}
              />
            )}

            {activeTab === 'vendors' && (
              <VendorsView
                vendors={filteredVendors}
                expenses={store.data.expenses}
                allowedBrands={allowedBrands}
                accountingLinks={store.data.settings?.accountingLinks}
                onSaveVendor={store.saveVendor}
                onDeleteVendor={(id) =>
                  setPendingDelete({
                    title: 'Delete Vendor / Service Provider',
                    message: 'Remove this supplier profile? Ledger history will stay intact.',
                    action: () => store.deleteVendor(id),
                  })
                }
              />
            )}

            {activeTab === 'tasks' && (
              <TasksView
                tasks={filteredTasks}
                clients={store.data.clients}
                employees={store.data.employees}
                settings={store.data.settings}
                allowedBrands={allowedBrands}
                currentUser={store.currentUser}
                externalCreateSignal={createTaskSignal}
                onSaveTask={store.saveTask}
                onAppendProgressNote={store.appendTaskProgressNote}
                onDeleteTask={(id) =>
                  setPendingDelete({
                    title: 'Delete Service Task',
                    message:
                      'Permanently delete this service task? Linked sales records will remain intact.',
                    action: () => store.deleteTask(id),
                  })
                }
                onRecordPaymentForTask={handleRecordPaymentForTask}
              />
            )}

            {activeTab === 'sales' && (
              <SalesView
                sales={filteredSales}
                ledgers={store.computedLedgers}
                tasks={store.computedTasks}
                clients={store.data.clients}
                brands={store.data.brands}
                allowedBrands={allowedBrands}
                settings={store.data.settings}
                prefillTask={prefillSaleTask}
                onClearPrefillTask={() => setPrefillSaleTaskId(null)}
                onNavigate={handleSelectTab}
                onSaveSale={store.saveSale}
                onDeleteSale={(id) =>
                  setPendingDelete({
                    title: 'Reverse & Delete Sale',
                    message:
                      'Deleting this sale will automatically reverse its double-entry ledger postings. Continue?',
                    action: () => store.deleteSale(id),
                  })
                }
                onPrintSale={(sale) => setVoucherToPrint({ type: 'sale', record: sale })}
              />
            )}

            {activeTab === 'expenses' && (
              <ExpensesView
                expenses={filteredExpenses}
                recurringBills={store.data.recurringBills}
                vendors={store.data.vendors}
                employees={store.data.employees}
                ledgers={store.computedLedgers}
                brands={store.data.brands}
                allowedBrands={allowedBrands}
                settings={store.data.settings}
                onNavigate={handleSelectTab}
                onSaveExpense={store.saveExpense}
                onDeleteExpense={(id) =>
                  setPendingDelete({
                    title: 'Reverse & Delete Expense',
                    message:
                      'Deleting this expense will automatically reverse its double-entry ledger postings. Continue?',
                    action: () => store.deleteExpense(id),
                  })
                }
                onPrintExpense={(expense) => setVoucherToPrint({ type: 'expense', record: expense })}
                onSaveRecurringBill={store.saveRecurringBill}
                onDeleteRecurringBill={(id) =>
                  setPendingDelete({
                    title: 'Delete Fixed Payment Schedule',
                    message: 'Remove this recurring bill reminder from automated alerts?',
                    action: () => store.deleteRecurringBill(id),
                  })
                }
                onPayRecurringBill={store.payRecurringBill}
              />
            )}

            {activeTab === 'journals' && (
              <JournalsView
                journals={filteredJournals}
                ledgers={store.computedLedgers}
                allowedBrands={allowedBrands}
                onSaveJournal={store.saveJournal}
                onDeleteJournal={(id) =>
                  setPendingDelete({
                    title: 'Delete Journal Entry',
                    message:
                      'Deleting this manual journal entry will reverse its debit and credit impact on the ledgers. Continue?',
                    action: () => store.deleteJournal(id),
                  })
                }
              />
            )}

            {activeTab === 'banking' && (
              <BankingView
                ledgers={store.computedLedgers}
                allowedBrands={allowedBrands}
                settings={store.data.settings}
                onNavigate={handleSelectTab}
                onSaveJournal={store.saveJournal}
              />
            )}

            {activeTab === 'ledgers' && (
              <LedgersView
                ledgers={store.computedLedgers}
                allowedBrands={allowedBrands}
                settings={store.data.settings}
                onSaveLedger={store.saveLedger}
                onDeleteLedger={(code) =>
                  setPendingDelete({
                    title: 'Delete Ledger Account',
                    message: `Delete ledger ${code} from the Chart of Accounts? Accounts with posted transactions cannot be removed.`,
                    action: () => store.deleteLedger(code),
                  })
                }
                onToggleReconcilable={store.toggleReconcilableLedger}
              />
            )}

            {activeTab === 'reconciliation' && (
              <ReconciliationView
                ledgers={store.computedLedgers}
                sales={store.data.sales}
                expenses={store.data.expenses}
                journals={store.data.journals}
                reconciliations={store.data.reconciliations}
                settings={store.data.settings}
                onNavigate={handleSelectTab}
                onToggleItem={store.toggleReconcileItem}
                onFinishReconciliation={store.finishReconciliation}
              />
            )}

            {activeTab === 'attendance' && (
              <AttendanceView
                employees={store.data.employees}
                attendance={store.data.attendance}
                allowedBrands={allowedBrands}
                onSaveEmployee={store.saveEmployee}
                onDeleteEmployee={(id) =>
                  setPendingDelete({
                    title: 'Remove Employee',
                    message: 'Remove this employee from the workforce roster?',
                    action: () => store.deleteEmployee(id),
                  })
                }
                onSeedManpowerRoster={store.seedManpowerRoster}
                onSaveAttendance={store.saveAttendance}
                onBulkMarkAttendance={store.bulkMarkAttendance}
              />
            )}

            {activeTab === 'payroll' && (
              <PayrollView
                brands={store.data.brands}
                allowedBrands={allowedBrands}
                employees={store.data.employees}
                attendance={store.data.attendance}
                expenses={store.data.expenses}
                payrollRuns={store.data.payrollRuns}
                ledgers={store.computedLedgers}
                settings={store.data.settings}
                onGeneratePayroll={store.generatePayrollRun}
                onPostPayrollToAccounting={store.postPayrollToAccounting}
                onSettlePayrollLiability={store.settlePayrollLiability}
                onNavigate={handleSelectTab}
                onDeletePayrollRun={(id) =>
                  setPendingDelete({
                    title: 'Delete Payroll Run',
                    message:
                      'Remove this payroll run sheet? Any previously posted ledger journal/expense entries remain separate.',
                    action: () => store.deletePayrollRun(id),
                  })
                }
                onPrintPayslip={(slip) => setPayslipToPrint(slip)}
              />
            )}

            {activeTab === 'documents' && (
              <DocumentsView
                documents={(store.data.documents || []).filter(
                  (d) =>
                    (d.brand === 'All Brands' || isBrandAllowed(store.currentUser, d.brand)) &&
                    (brandFilter === 'ALL' || d.brand === 'All Brands' || d.brand === brandFilter)
                )}
                r2Configured={store.r2Configured}
                allowedBrands={allowedBrands}
                sales={filteredSales}
                expenses={filteredExpenses}
                tasks={filteredTasks}
                employees={store.data.employees.filter((e) =>
                  isBrandAllowed(store.currentUser, e.brand)
                )}
                onUploadDocument={store.uploadDocument}
                onUpdateDocumentMeta={store.updateDocumentMeta}
                onDeleteDocument={(id) =>
                  setPendingDelete({
                    title: 'Delete Document',
                    message:
                      'Permanently remove this file and delete its vault record?',
                    action: () => store.deleteDocument(id),
                  })
                }
              />
            )}

            {activeTab === 'reports' && (
              <ReportsView
                ledgers={store.computedLedgers}
                sales={store.data.sales.filter((s) => isBrandAllowed(store.currentUser, s.brand))}
                expenses={store.data.expenses.filter((e) =>
                  isBrandAllowed(store.currentUser, e.brand)
                )}
                journals={store.data.journals.filter((j) =>
                  isBrandAllowed(store.currentUser, j.brand)
                )}
                tasks={store.computedTasks.filter((t) =>
                  isBrandAllowed(store.currentUser, t.brand)
                )}
                reconciliations={store.data.reconciliations}
                payrollRuns={store.data.payrollRuns}
                allowedBrands={allowedBrands}
                globalBrandFilter={brandFilter}
                settings={store.data.settings}
              />
            )}

            {activeTab === 'history' && <HistoryView auditHistory={store.data.auditHistory} />}

            {activeTab === 'users' && (
              <UsersView
                users={store.data.users}
                currentUser={store.currentUser}
                availableBrands={allBrandNames}
                onSaveUser={store.saveUser}
                onDeleteUser={(uid) =>
                  setPendingDelete({
                    title: 'Remove Team Member',
                    message: 'Revoke ERP access for this team member?',
                    action: () => store.deleteUser(uid),
                  })
                }
                onBackupJSON={store.backupJSON}
                onRestoreJSON={store.restoreJSON}
              />
            )}

            {activeTab === 'settings' && (
              <SettingsView
                settings={store.data.settings}
                brands={store.data.brands}
                ledgers={store.computedLedgers}
                recurringBills={store.data.recurringBills}
                onSaveSettings={store.saveSettings}
                onSaveBrand={store.saveBrand}
                onNavigate={handleSelectTab}
              />
            )}
          </div>
        </main>
      </div>

      {/* Printable Invoice / Payment Voucher Modal */}
      <VoucherPrintModal
        voucher={voucherToPrint}
        ledgers={store.computedLedgers}
        settings={store.data.settings}
        onClose={() => setVoucherToPrint(null)}
      />

      {/* Printable Individual Payslip Modal */}
      <PayslipPrintModal
        slip={payslipToPrint}
        settings={store.data.settings}
        onClose={() => setPayslipToPrint(null)}
      />

      {/* Delete Confirmation Dialog */}
      <ConfirmModal
        open={Boolean(pendingDelete)}
        title={pendingDelete?.title || 'Confirm Action'}
        message={pendingDelete?.message || ''}
        confirmLabel="Delete"
        onCancel={() => setPendingDelete(null)}
        onConfirm={async () => {
          if (pendingDelete) {
            await pendingDelete.action();
            setPendingDelete(null);
          }
        }}
      />

      {/* 10-Minute Inactivity Warning & Countdown */}
      <SessionTimeoutModal
        open={idleState.phase === 'warning'}
        remainingSeconds={idleState.remainingSeconds}
        progressRatio={idleState.progressRatio}
        language={language}
        onStaySignedIn={() => recordUserActivity(true)}
        onSignOutNow={() => {
          try {
            window.localStorage.removeItem(IDLE_STORAGE_KEY);
          } catch {
            // ignore
          }
          void store.logout();
        }}
      />

      {/* Toast Notification */}
      {store.toast && (
        <div
          role="status"
          aria-live="polite"
          className={`no-print fixed bottom-5 right-5 z-50 bg-white text-slate-900 border px-4 py-3 rounded-xl shadow-lg flex items-center gap-2.5 text-xs font-semibold ${
            store.toast.type === 'error' ? 'border-red-300' : 'border-emerald-200'
          }`}
        >
          {store.toast.type === 'error' ? (
            <AlertCircle className="w-4 h-4 text-brand-600 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          )}
          <span>{store.toast.text}</span>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ErpShell />
    </ErrorBoundary>
  );
}

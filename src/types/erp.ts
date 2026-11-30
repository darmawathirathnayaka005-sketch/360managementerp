export type BrandName = string;

export type BrandScope = 'All Brands' | string;

export type ModuleId =
  | 'dashboard'
  | 'brands'
  | 'clients'
  | 'vendors'
  | 'tasks'
  | 'sales'
  | 'expenses'
  | 'journals'
  | 'banking'
  | 'ledgers'
  | 'reconciliation'
  | 'attendance'
  | 'payroll'
  | 'documents'
  | 'reports'
  | 'history'
  | 'users'
  | 'settings';

export type LedgerCategory = 'Asset' | 'Liability' | 'Equity' | 'Income' | 'Expense';

export type PaymentMethod = 'Bank Transfer' | 'Cash' | 'Cheque' | 'Card';

export type TaskStatus = 'Pending' | 'In Progress' | 'Review' | 'Completed';

export type TaskPriority = 'Low' | 'Medium' | 'High' | 'Urgent';

export type ExpenseCategory =
  | 'Operational'
  | 'Vendor Payout'
  | 'Payroll'
  | 'Marketing'
  | 'Utilities & Rent'
  | 'Software & IT'
  | 'Tax & Statutory';

export type BuiltinSaleEntryType =
  | 'direct_sale'
  | 'invoice'
  | 'payment'
  | 'client_advance'
  | 'apply_advance';

export type SaleEntryType = BuiltinSaleEntryType | (string & {});

export type BuiltinExpenseEntryType =
  | 'expense'
  | 'bill'
  | 'bill_payment'
  | 'vendor_advance'
  | 'apply_vendor_advance'
  | 'staff_advance';

export type ExpenseEntryType = BuiltinExpenseEntryType | (string & {});

export type UserRole = 'admin' | 'accountant' | 'manager' | 'staff';

export type Language = 'en' | 'si';

export interface AccountingLinkSettings {
  reconcilableAccounts?: string[];
  arAccountCode?: string;
  vendorAdvanceAccountCode?: string;
  staffAdvanceAccountCode?: string;
  apAccountCode?: string;
  clientAdvanceAccountCode?: string;
  salariesExpenseCode?: string;
  manpowerWagesExpenseCode?: string;
  otExpenseCode?: string;
  epfEmployerExpenseCode?: string;
  etfEmployerExpenseCode?: string;
  epfPayableCode?: string;
  etfPayableCode?: string;
  salariesPayableCode?: string;
  defaultBankCode?: string;
  defaultTypeMappings?: Record<string, { drLedger?: string; crLedger?: string }>;
}

export interface CustomTransactionType {
  id: string;
  scope: 'sale' | 'expense';
  label: string;
  hint?: string;
  drLedger: string;
  crLedger: string;
  affectsReceivable?: boolean;
  affectsPayable?: boolean;
  affectsClientAdvance?: boolean;
  affectsVendorAdvance?: boolean;
  affectsStaffAdvance?: boolean;
  isCashMovement?: boolean;
}

export interface BrandDefinition {
  id: string;
  ownerId: string;
  name: string;
  code: string;
  subtitle: string;
  subtitleSi?: string;
  desc: string;
  defaultIncomeLedger?: string;
  defaultExpenseLedger?: string;
  defaultBankLedger?: string;
  defaultSalaryLedger?: string;
  defaultOtLedger?: string;
  workingDaysPerMonth?: number;
  workingHoursPerDay?: number;
  otMultiplier?: number;
  epfEmployeePct?: number;
  epfEmployerPct?: number;
  etfEmployerPct?: number;
  invoicePrefix?: string;
  paymentTermsDays?: number;
}

export interface UserProfile {
  uid: string;
  name: string;
  email: string;
  role: UserRole;
  brandAccess: string; // 'All Brands' or comma-separated Brand names
  permissions: string; // comma-separated ModuleId list
  status: 'Active' | 'Inactive';
}

export interface ClientRecord {
  id: string;
  ownerId: string;
  brand: string;
  name: string;
  contactPerson?: string;
  email?: string;
  phone?: string;
  address?: string;
  brn?: string;
  paymentTermsDays?: number;
  notes?: string;
}

export type VendorType = 'Company' | 'Individual' | 'Contractor' | 'Utility & SaaS' | 'Landlord';

export interface VendorRecord {
  id: string;
  ownerId: string;
  brand: string;
  name: string;
  vendorType: VendorType;
  contactPerson?: string;
  email?: string;
  phone?: string;
  address?: string;
  brn?: string;
  bankDetails?: string;
  paymentTermsDays?: number;
}

export interface TaskStage {
  id: string;
  title: string;
  status: 'Pending' | 'In Progress' | 'Completed';
  dueDate?: string;
  milestoneFee?: number;
  notes?: string;
}

export interface TaskProgressNote {
  id: string;
  timestamp: string;
  author: string;
  note: string;
}

export type ProjectHealth = 'On Track' | 'Watch' | 'At Risk';

export interface TaskActionItem {
  id: string;
  title: string;
  done: boolean;
  owner?: string;
}

export interface TaskDecisionNote {
  id: string;
  timestamp: string;
  author: string;
  decision: string;
  impact?: string;
}

export interface ServiceTask {
  id: string;
  ownerId: string;
  brand: string;
  title: string;
  client: string;
  status: TaskStatus;
  priority?: TaskPriority;
  creatorId: string;
  creatorName: string;
  startDate?: string;
  deadline: string;
  fee: number;
  notes?: string;
  assignee?: string;
  healthOverride?: ProjectHealth;
  nextDecision?: string;
  estimatedHours?: number;
  loggedHours?: number;
  stages?: TaskStage[];
  progressNotes?: TaskProgressNote[];
  actionItems?: TaskActionItem[];
  decisionNotes?: TaskDecisionNote[];
}

export interface ComputedTask extends ServiceTask {
  amountPaid: number;
  balanceDue: number;
  paymentProgress: number;
  stageProgress: number;
  daysLeft: number;
}

export interface SplitAllocationLine {
  id?: string;
  ledgerCode: string;
  side: 'DR' | 'CR';
  amount: number;
  memo?: string;
}

export interface SaleRecord {
  id: string;
  ownerId: string;
  brand: string;
  client: string;
  description?: string;
  entryType?: SaleEntryType;
  amount: number;
  account: string; // Debit Ledger Code (primary / summary)
  ledgerCode: string; // Credit Ledger Code (primary / summary)
  splitLines?: SplitAllocationLine[];
  method: PaymentMethod;
  taskId?: string;
  invoiceRef?: string;
  date: string;
  dueDate?: string;
  reconciled: 0 | 1 | 2;
  creatorName: string;
}

export interface ExpenseRecord {
  id: string;
  ownerId: string;
  title: string;
  vendor?: string;
  brand: string;
  category: ExpenseCategory;
  entryType?: ExpenseEntryType;
  amount: number;
  account: string; // Credit Ledger Code (primary / summary)
  ledgerCode: string; // Debit Ledger Code (primary / summary)
  splitLines?: SplitAllocationLine[];
  method: PaymentMethod;
  billRef?: string;
  date: string;
  dueDate?: string;
  reconciled: 0 | 1 | 2;
  creatorName: string;
}

export interface JournalEntry {
  id: string;
  ownerId: string;
  date: string;
  brand: string;
  description: string;
  drLedger: string;
  crLedger: string;
  amount: number;
  splitLines?: SplitAllocationLine[];
  creatorName: string;
}

export interface LedgerAccount {
  code: string;
  ownerId: string;
  name: string;
  category: LedgerCategory;
  brand: BrandScope;
  openingBalance: number;
  parentCode?: string;
}

export interface ComputedLedger extends LedgerAccount {
  balance: number;
  debitTotal: number;
  creditTotal: number;
}

export interface ReconciliationReport {
  id: string;
  ownerId: string;
  account: string;
  accountName: string;
  date: string;
  statementBalance: number;
  clearedBalance: number;
  clearedCount: number;
  creatorName: string;
}

export type RecurringFrequency = 'Monthly' | 'Quarterly' | 'Annual';

export interface RecurringObligation {
  id: string;
  ownerId: string;
  title: string;
  vendor?: string;
  brand: string;
  category: ExpenseCategory;
  amount: number;
  ledgerCode: string;
  payAccount: string;
  frequency: RecurringFrequency;
  dueDayOfMonth: number;
  notifyDaysBefore: number;
  nextDueDate: string;
  lastPaidDate?: string;
  isActive: boolean;
  notes?: string;
}

export interface EmployeeRecord {
  id: string;
  ownerId: string;
  empNo: string;
  name: string;
  nic?: string;
  brand: string;
  department: string;
  designation: string;
  employmentType: 'Manpower' | 'Permanent' | 'Contract';
  basicSalary: number;
  allowances: number;
  otMultiplier: number;
  epfEligible: boolean;
  bankName?: string;
  bankAccount?: string;
  phone?: string;
  joinDate: string;
  status: 'Active' | 'Inactive';
}

export type AttendanceStatus = 'Present' | 'Half Day' | 'Absent' | 'Leave';

export interface AttendanceRecord {
  id: string;
  ownerId: string;
  date: string;
  employeeId: string;
  employeeName: string;
  brand: string;
  status: AttendanceStatus;
  checkIn?: string;
  checkOut?: string;
  regularHours: number;
  otHours: number;
  notes?: string;
}

export interface PayrollSlipLine {
  employeeId: string;
  empNo: string;
  employeeName: string;
  brand: string;
  department: string;
  designation: string;
  daysWorked: number;
  regularHours: number;
  otHours: number;
  basicSalary: number;
  allowances: number;
  otPay: number;
  grossSalary: number;
  epfEmployee: number;
  advanceDeduction: number;
  netSalary: number;
  epfEmployer: number;
  etfEmployer: number;
}

export interface PayrollRun {
  id: string;
  ownerId: string;
  month: string; // YYYY-MM
  brand: string;
  generatedDate: string;
  employeeCount: number;
  totalBasic: number;
  totalAllowances: number;
  totalOtPay: number;
  totalGross: number;
  totalEpfEmployee: number;
  totalAdvanceDeduction: number;
  totalNetPay: number;
  totalEpfEmployer: number;
  totalEtfEmployer: number;
  postedToAccounting: boolean;
  journalRef?: string;
  expenseRef?: string;
  creatorName: string;
  lines: PayrollSlipLine[];
}

export interface ErpSettings {
  id: string;
  ownerId: string;
  companyName: string;
  brn?: string;
  tin?: string;
  address?: string;
  phone?: string;
  email?: string;
  currency: string;
  fiscalYearStartMonth?: number;
  defaultWorkingDaysPerMonth: number;
  defaultWorkingHoursPerDay: number;
  defaultOtMultiplier: number;
  epfEmployeePct: number;
  epfEmployerPct: number;
  etfEmployerPct: number;
  defaultPaymentTermsDays?: number;
  autoPostPayroll?: boolean;
  autoCreateArOnInvoice?: boolean;
  accountingLinks?: AccountingLinkSettings;
  customTransactionTypes?: CustomTransactionType[];
}

export interface AuditLog {
  id: string;
  ownerId: string;
  timestamp: string;
  action: string;
  brand: string;
  details: string;
  userName: string;
}

export type DocumentCategory =
  | 'Invoice / Receipt'
  | 'Expense Voucher'
  | 'Tax & Statutory'
  | 'Employee Contract / ID'
  | 'Spreadsheet / Excel'
  | 'Photo / Site Proof'
  | 'General Document';

export interface DocumentRecord {
  id: string;
  ownerId: string;
  brand: string;
  title: string;
  groupName?: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  r2Key: string;
  category: DocumentCategory;
  linkedEntityType?: 'sale' | 'expense' | 'task' | 'employee' | 'general';
  linkedEntityId?: string;
  notes?: string;
  uploadedBy: string;
  uploadedAt: string;
}

export const DEFAULT_DOCUMENT_GROUPS: string[] = [
  'Our Company Registration Documents',
  'Tax & Statutory Filings',
  'Client Contracts & Agreements',
  'Invoices, Vouchers & Receipts',
  'Payroll & HR Records',
  'Bank Statements & Audits',
  'General Archive',
];

export interface ERPDataSnapshot {
  users: UserProfile[];
  brands: BrandDefinition[];
  clients: ClientRecord[];
  vendors: VendorRecord[];
  tasks: ServiceTask[];
  sales: SaleRecord[];
  expenses: ExpenseRecord[];
  journals: JournalEntry[];
  ledgers: LedgerAccount[];
  reconciliations: ReconciliationReport[];
  recurringBills: RecurringObligation[];
  employees: EmployeeRecord[];
  attendance: AttendanceRecord[];
  payrollRuns: PayrollRun[];
  documents: DocumentRecord[];
  settings: ErpSettings;
  auditHistory: AuditLog[];
}

export const DEFAULT_BRANDS: Omit<BrandDefinition, 'ownerId'>[] = [
  {
    id: 'BRD-REV',
    name: 'Revawe Solutions',
    code: 'REV',
    subtitle: 'Sales & Marketing, Event Management',
    subtitleSi: 'අලෙවිකරණ සහ උත්සව කළමනාකරණ සේවා',
    desc: 'Comprehensive corporate promotions, digital sales campaigns, brand activations, and end-to-end event management.',
    defaultIncomeLedger: '4030',
    defaultExpenseLedger: '6020',
    defaultBankLedger: '1010',
    defaultSalaryLedger: '6010',
    defaultOtLedger: '6012',
    workingDaysPerMonth: 26,
    workingHoursPerDay: 8,
    otMultiplier: 1.5,
    epfEmployeePct: 8,
    epfEmployerPct: 12,
    etfEmployerPct: 3,
    invoicePrefix: 'REV-INV',
    paymentTermsDays: 14,
  },
  {
    id: 'BRD-HNL',
    name: 'Hire Now Lanka',
    code: 'HNL',
    subtitle: 'HR / Labour / Manpower & Recruitment',
    subtitleSi: 'මානව සම්පත් සහ ශ්‍රම බලකා සේවා',
    desc: 'Specialized recruitment, corporate staffing, 100+ deployed manpower workforce management, and EPF/ETF payroll outsourcing.',
    defaultIncomeLedger: '4040',
    defaultExpenseLedger: '5020',
    defaultBankLedger: '1010',
    defaultSalaryLedger: '5020',
    defaultOtLedger: '6012',
    workingDaysPerMonth: 26,
    workingHoursPerDay: 8,
    otMultiplier: 1.5,
    epfEmployeePct: 8,
    epfEmployerPct: 12,
    etfEmployerPct: 3,
    invoicePrefix: 'HNL-INV',
    paymentTermsDays: 15,
  },
  {
    id: 'BRD-CYN',
    name: 'Ceynex',
    code: 'CYN',
    subtitle: 'Website / Accounting & Management Systems Design',
    subtitleSi: 'වෙබ් අඩවි සහ ව්‍යාපාරික මෘදුකාංග නිර්මාණය',
    desc: 'Modern web engineering, custom accounting software, ERP architecture, and digital transformation systems.',
    defaultIncomeLedger: '4010',
    defaultExpenseLedger: '6030',
    defaultBankLedger: '1010',
    defaultSalaryLedger: '6010',
    defaultOtLedger: '6012',
    workingDaysPerMonth: 22,
    workingHoursPerDay: 8,
    otMultiplier: 1.5,
    epfEmployeePct: 8,
    epfEmployerPct: 12,
    etfEmployerPct: 3,
    invoicePrefix: 'CYN-INV',
    paymentTermsDays: 14,
  },
  {
    id: 'BRD-BZF',
    name: 'BizFin corporate',
    code: 'BZF',
    subtitle: 'Accounting, Finance, Tax, Registration & Advisory',
    subtitleSi: 'ගිණුම්කරණ, බදු, සමාගම් ලියාපදිංචි සහ උපදේශන',
    desc: 'Expert financial accounting, statutory taxation filings, company incorporation, and corporate secretarial advisory.',
    defaultIncomeLedger: '4020',
    defaultExpenseLedger: '6010',
    defaultBankLedger: '1020',
    defaultSalaryLedger: '6010',
    defaultOtLedger: '6012',
    workingDaysPerMonth: 22,
    workingHoursPerDay: 8,
    otMultiplier: 1.5,
    epfEmployeePct: 8,
    epfEmployerPct: 12,
    etfEmployerPct: 3,
    invoicePrefix: 'BZF-INV',
    paymentTermsDays: 7,
  },
];

export const ALL_MODULE_IDS: ModuleId[] = [
  'dashboard',
  'brands',
  'clients',
  'vendors',
  'tasks',
  'sales',
  'expenses',
  'journals',
  'banking',
  'ledgers',
  'reconciliation',
  'attendance',
  'payroll',
  'documents',
  'reports',
  'history',
  'users',
  'settings',
];

export const DOCUMENT_CATEGORIES: DocumentCategory[] = [
  'Invoice / Receipt',
  'Expense Voucher',
  'Tax & Statutory',
  'Employee Contract / ID',
  'Spreadsheet / Excel',
  'Photo / Site Proof',
  'General Document',
];

export const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'Operational',
  'Vendor Payout',
  'Payroll',
  'Marketing',
  'Utilities & Rent',
  'Software & IT',
  'Tax & Statutory',
];

export const PAYMENT_METHODS: PaymentMethod[] = [
  'Bank Transfer',
  'Cash',
  'Cheque',
  'Card',
];

export const TASK_STATUSES: TaskStatus[] = [
  'Pending',
  'In Progress',
  'Review',
  'Completed',
];

export const TASK_PRIORITIES: TaskPriority[] = ['Low', 'Medium', 'High', 'Urgent'];

export const VENDOR_TYPES: VendorType[] = [
  'Company',
  'Individual',
  'Contractor',
  'Utility & SaaS',
  'Landlord',
];

export const SALE_ENTRY_TYPES: { id: BuiltinSaleEntryType; label: string; hint: string }[] = [
  { id: 'invoice', label: 'Client Invoice (A/R)', hint: 'DR 1100 Accounts Receivable / CR Income' },
  { id: 'payment', label: 'Receive Payment (Settle A/R)', hint: 'DR Bank or Cash / CR 1100 Accounts Receivable' },
  { id: 'direct_sale', label: 'Instant Sales Receipt', hint: 'DR Bank or Cash / CR Income' },
  { id: 'client_advance', label: 'Client Advance / Deposit', hint: 'DR Bank or Cash / CR 2050 Client Advances (Liability)' },
  { id: 'apply_advance', label: 'Recognize Client Advance', hint: 'DR 2050 Client Advances / CR Income or 1100 A/R' },
];

export const EXPENSE_ENTRY_TYPES: { id: BuiltinExpenseEntryType; label: string; hint: string }[] = [
  { id: 'expense', label: 'Paid Expense', hint: 'DR Expense / CR Bank or Cash' },
  { id: 'bill', label: 'Vendor Bill (Unpaid A/P)', hint: 'DR Expense / CR 2000 Accounts Payable' },
  { id: 'bill_payment', label: 'Pay Vendor Bill (Settle A/P)', hint: 'DR 2000 Accounts Payable / CR Bank or Cash' },
  { id: 'vendor_advance', label: 'Vendor / Subcontractor Advance Paid', hint: 'DR 1200 Vendor Advances (Asset) / CR Bank or Cash' },
  { id: 'apply_vendor_advance', label: 'Settle Against Vendor Advance', hint: 'DR Expense / CR 1200 Vendor Advances' },
  { id: 'staff_advance', label: 'Staff Salary Advance Paid', hint: 'DR 1300 Staff Salary Advances (Asset) / CR Bank or Cash' },
];

export interface ModuleNavMeta {
  id: ModuleId;
  section: 'core' | 'financial' | 'workforce' | 'admin';
  labelEn: string;
  labelSi: string;
  titleEn: string;
  subtitleEn: string;
  titleSi: string;
  subtitleSi: string;
}

export const MODULE_META: Record<ModuleId, ModuleNavMeta> = {
  dashboard: {
    id: 'dashboard',
    section: 'core',
    labelEn: 'Dashboard',
    labelSi: 'ප්‍රධාන පුවරුව',
    titleEn: 'Executive Dashboard',
    subtitleEn: 'Real-time financial health, daily monitor, payment alerts, and multi-brand KPIs.',
    titleSi: 'ව්‍යාපාරික සාරාංශ පුවරුව',
    subtitleSi: 'සියලුම සන්නාමයන්හි මූල්‍ය, කාර්ය සහ ගෙවීම් දැනුම්දීම් සාරාංශය.',
  },
  brands: {
    id: 'brands',
    section: 'core',
    labelEn: 'Brands',
    labelSi: 'සන්නාම කළමනාකරණය',
    titleEn: 'Brands & Divisions',
    subtitleEn: 'Create, configure, or remove subsidiary service brands and monitor profitability.',
    titleSi: 'සන්නාම සහ ව්‍යාපාරික අංශ',
    subtitleSi: 'සන්නාම ඇතුළත් කිරීම, ඉවත් කිරීම සහ ලාභදායීතාව නිරීක්ෂණය.',
  },
  clients: {
    id: 'clients',
    section: 'core',
    labelEn: 'Clients & CRM',
    labelSi: 'සේවාදායකයින්',
    titleEn: 'Clients & Receivables',
    subtitleEn: 'Manage clients, payment terms, advances held, and launch engagements with stages.',
    titleSi: 'සේවාදායක නාමාවලිය',
    subtitleSi: 'සේවාදායක විස්තර, ඇඩ්වාන්ස් ගෙවීම් සහ කාර්ය අදියර කළමනාකරණය.',
  },
  vendors: {
    id: 'vendors',
    section: 'core',
    labelEn: 'Vendors & Suppliers',
    labelSi: 'සැපයුම්කරුවන්',
    titleEn: 'Vendors, Contractors & Payables',
    subtitleEn: 'Manage service providers, contractors, landlords, advances paid, and A/P balances.',
    titleSi: 'සැපයුම්කරුවන් සහ සේවා සපයන්නන්',
    subtitleSi: 'සැපයුම්කරුවන්, අත්තිකාරම් ගෙවීම් සහ ගෙවිය යුතු ශේෂයන්.',
  },
  tasks: {
    id: 'tasks',
    section: 'core',
    labelEn: 'Task Monitor',
    labelSi: 'සේවා කාර්යයන්',
    titleEn: 'Service Task & Stage Monitor',
    subtitleEn: 'Track project stages, progress notes, days remaining, and milestone billing.',
    titleSi: 'සේවා කාර්ය සහ අදියර නිරීක්ෂකය',
    subtitleSi: 'කාර්ය අදියරයන්, ප්‍රගති සටහන් සහ ගෙවීම් නිරීක්ෂණය.',
  },
  sales: {
    id: 'sales',
    section: 'financial',
    labelEn: 'Sales & Advances',
    labelSi: 'විකුණුම් සහ ඉන්වොයිසි',
    titleEn: 'Invoices, Receipts & Client Advances',
    subtitleEn: 'Automated double-entry posting for A/R invoices, payments, and client advances.',
    titleSi: 'විකුණුම්, ඉන්වොයිසි සහ සේවාදායක අත්තිකාරම්',
    subtitleSi: 'ද්විත්ව සටහන් ක්‍රමය යටතේ ඉන්වොයිසි, ලැබීම් සහ ඇඩ්වාන්ස් ගිණුම්ගත කිරීම.',
  },
  expenses: {
    id: 'expenses',
    section: 'financial',
    labelEn: 'Expenses & Bills',
    labelSi: 'වියදම් සහ බිල්පත්',
    titleEn: 'Expenses, Vendor Bills & Advances Paid',
    subtitleEn: 'Auto-post expenses, A/P bills, vendor advances, staff advances, and fixed recurring bills.',
    titleSi: 'වියදම්, බිල්පත් සහ සැපයුම්කරු අත්තිකාරම්',
    subtitleSi: 'වියදම්, ගෙවිය යුතු බිල්පත් සහ ස්ථාවර ගෙවීම් කළමනාකරණය.',
  },
  journals: {
    id: 'journals',
    section: 'financial',
    labelEn: 'Journal Entries',
    labelSi: 'ජර්නල් සටහන්',
    titleEn: 'General Journal Entries',
    subtitleEn: 'Post balanced manual debit and credit adjustments across any ledger.',
    titleSi: 'පොදු ජර්නල් සටහන්',
    subtitleSi: 'ඕනෑම ලෙජර් ගිණුම් අතර හර සහ බැර සටහන් යෙදීම.',
  },
  banking: {
    id: 'banking',
    section: 'financial',
    labelEn: 'Assets & Liabilities',
    labelSi: 'වත්කම් සහ වගකීම්',
    titleEn: 'Treasury, Advances & Liabilities',
    subtitleEn: 'Live view of Banks, Receivables, Vendor Advances, Client Advances, and Payables.',
    titleSi: 'වත්කම්, අත්තිකාරම් සහ වගකීම්',
    subtitleSi: 'බැංකු ශේෂයන්, ලැබිය යුතු සහ ගෙවිය යුතු ගිණුම්.',
  },
  ledgers: {
    id: 'ledgers',
    section: 'financial',
    labelEn: 'Chart of Accounts',
    labelSi: 'ගිණුම් සටහන (COA)',
    titleEn: 'Chart of Accounts',
    subtitleEn: 'Hierarchical ledger accounts with live double-entry balances.',
    titleSi: 'පොදු සහ උප ලෙජර් ගිණුම්',
    subtitleSi: 'ද්විත්ව සටහන් ශේෂයන් සහිත ගිණුම් වර්ගීකරණය.',
  },
  reconciliation: {
    id: 'reconciliation',
    section: 'financial',
    labelEn: 'Bank Reconciliation',
    labelSi: 'බැංකු සැසඳුම',
    titleEn: 'Bank Statement Reconciliation',
    subtitleEn: 'Clear bank transactions and verify zero variance against statements.',
    titleSi: 'බැංකු ප්‍රකාශන සැසඳුම',
    subtitleSi: 'බැංකු ප්‍රකාශන සහ පොත් ශේෂයන් සැසඳීම.',
  },
  attendance: {
    id: 'attendance',
    section: 'workforce',
    labelEn: 'Attendance & OT',
    labelSi: 'පැමිණීම සහ අතිකාල',
    titleEn: 'Staff & Manpower Attendance Tracker',
    subtitleEn: 'Daily attendance, shift hours, and automatic overtime calculation across all brands.',
    titleSi: 'සේවක පැමිණීම සහ OT ගණනය',
    subtitleSi: 'සේවක පැමිණීම, සේවා කාලය සහ අතිකාල පැය ගණනය.',
  },
  payroll: {
    id: 'payroll',
    section: 'workforce',
    labelEn: 'Payroll & EPF/ETF',
    labelSi: 'වැටුප් සහ EPF/ETF',
    titleEn: 'Brand Payroll, EPF/ETF & Paysheets',
    subtitleEn: 'Calculate salaries, OT, EPF (8%/12%), ETF (3%), download paysheets, and post to ledgers.',
    titleSi: 'වැටුප්, EPF/ETF සහ වැටුප් පත්‍රිකා',
    subtitleSi: 'සන්නාම අනුව වැටුප්, EPF/ETF ගණනය සහ ගිණුම් වෙත යොමු කිරීම.',
  },
  documents: {
    id: 'documents',
    section: 'financial',
    labelEn: 'Document Vault',
    labelSi: 'ලේඛන ගබඩාව',
    titleEn: 'Enterprise Document Vault',
    subtitleEn: 'Organize documents into custom folders/groups and preview or download photos, PDFs, and Excel sheets.',
    titleSi: 'ආයතනික ලේඛන සහ ගොනු ගබඩාව',
    subtitleSi: 'ඡායාරූප, PDF, Excel සහ සමාගම් ලියකියවිලි කාණ්ඩගත කර ආරක්ෂිතව ගබඩා කිරීම.',
  },
  reports: {
    id: 'reports',
    section: 'admin',
    labelEn: 'Audit & Reports',
    labelSi: 'මූල්‍ය සහ විගණන වාර්තා',
    titleEn: 'Financial Statements & Audit Schedules',
    subtitleEn: 'P&L, Balance Sheet, Trial Balance, General Ledger Detail, A/R & A/P Aging, and Payroll Audits.',
    titleSi: 'මූල්‍ය සහ විගණන වාර්තා මධ්‍යස්ථානය',
    subtitleSi: 'ලාභ අලාභ, ශේෂ පත්‍රය, ලෙජර් වාර්තාව සහ Aging වාර්තා.',
  },
  history: {
    id: 'history',
    section: 'admin',
    labelEn: 'Audit History',
    labelSi: 'විගණන ඉතිහාසය',
    titleEn: 'Transaction Audit History',
    subtitleEn: 'Chronological audit trail of accounting entries and system changes.',
    titleSi: 'ගනුදෙනු විගණන වාර්තාව',
    subtitleSi: 'පද්ධතියේ සිදු වූ සියලුම වෙනස්කම් සහ ගනුදෙනු සටහන්.',
  },
  users: {
    id: 'users',
    section: 'admin',
    labelEn: 'User Control',
    labelSi: 'පරිශීලක පාලනය',
    titleEn: 'User Control & Backup',
    subtitleEn: 'Add system users, manage per-brand permissions, and export or restore backups.',
    titleSi: 'පරිශීලක සහ දත්ත පාලනය',
    subtitleSi: 'පරිශීලකයන් එක් කිරීම, අවසරයන් සහ දත්ත Backup පාලනය.',
  },
  settings: {
    id: 'settings',
    section: 'admin',
    labelEn: 'Settings',
    labelSi: 'පද්ධති සැකසුම්',
    titleEn: 'ERP & Brand Settings',
    subtitleEn: 'Configure company details, per-brand accounting/OT defaults, and fixed payment reminders.',
    titleSi: 'පද්ධති සහ සන්නාම සැකසුම්',
    subtitleSi: 'සමාගම් විස්තර, සන්නාම සැකසුම් සහ ස්ථාවර ගෙවීම් දැනුම්දීම්.',
  },
};

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCSVContent,
  computeAPAgingReport,
  computeARAgingReport,
  computeBalanceSheet,
  computeGeneralLedgerDetail,
  computeLedgerBalances,
  computePayrollPreview,
  computeProfitAndLoss,
  computeReconciliationSummary,
  computeTasksWithPayments,
  computeTrialBalance,
  computeUpcomingReminders,
  getAutoExpenseLedgers,
  getAutoSaleLedgers,
  isBrandAllowed,
  validateBalancedSplits,
} from './accounting';
import type {
  AttendanceRecord,
  EmployeeRecord,
  ErpSettings,
  ExpenseRecord,
  JournalEntry,
  LedgerAccount,
  RecurringObligation,
  SaleRecord,
  ServiceTask,
  UserProfile,
} from '../types/erp';

const sampleLedgers: LedgerAccount[] = [
  { code: '1010', ownerId: 'u1', name: 'Commercial Bank', category: 'Asset', brand: 'All Brands', openingBalance: 1000000, parentCode: '1000' },
  { code: '1100', ownerId: 'u1', name: 'Accounts Receivable', category: 'Asset', brand: 'All Brands', openingBalance: 0 },
  { code: '1200', ownerId: 'u1', name: 'Vendor Advances', category: 'Asset', brand: 'All Brands', openingBalance: 0 },
  { code: '1300', ownerId: 'u1', name: 'Staff Salary Advances', category: 'Asset', brand: 'All Brands', openingBalance: 0 },
  { code: '2000', ownerId: 'u1', name: 'Accounts Payable', category: 'Liability', brand: 'All Brands', openingBalance: 200000 },
  { code: '2050', ownerId: 'u1', name: 'Client Advances Liability', category: 'Liability', brand: 'All Brands', openingBalance: 0 },
  { code: '3000', ownerId: 'u1', name: 'Owner Equity', category: 'Equity', brand: 'All Brands', openingBalance: 800000 },
  { code: '4010', ownerId: 'u1', name: 'Service Income', category: 'Income', brand: 'All Brands', openingBalance: 0 },
  { code: '5010', ownerId: 'u1', name: 'Direct Contractor Costs', category: 'Expense', brand: 'All Brands', openingBalance: 0 },
  { code: '6010', ownerId: 'u1', name: 'Payroll', category: 'Expense', brand: 'All Brands', openingBalance: 0 },
];

const sampleSales: SaleRecord[] = [
  {
    id: 'INV-1001',
    ownerId: 'u1',
    brand: 'Ceynex',
    client: 'Lanka Logistics',
    entryType: 'direct_sale',
    amount: 250000,
    account: '1010',
    ledgerCode: '4010',
    method: 'Bank Transfer',
    taskId: 'TSK-101',
    date: '2026-10-12',
    reconciled: 1,
    creatorName: 'Admin',
  },
];

const sampleExpenses: ExpenseRecord[] = [
  {
    id: 'EXP-2001',
    ownerId: 'u1',
    title: 'Developer Salaries',
    brand: 'Ceynex',
    category: 'Payroll',
    entryType: 'expense',
    amount: 100000,
    account: '1010',
    ledgerCode: '6010',
    method: 'Bank Transfer',
    date: '2026-10-25',
    reconciled: 0,
    creatorName: 'Admin',
  },
];

const sampleJournals: JournalEntry[] = [
  {
    id: 'JRN-3001',
    ownerId: 'u1',
    date: '2026-10-28',
    brand: 'Ceynex',
    description: 'Accrued Contractor Expense',
    drLedger: '5010',
    crLedger: '2000',
    amount: 40000,
    creatorName: 'Admin',
  },
];

test('computeLedgerBalances applies double-entry postings accurately and keeps Trial Balance balanced', () => {
  const computed = computeLedgerBalances(sampleLedgers, sampleSales, sampleExpenses, sampleJournals);
  const byCode = Object.fromEntries(computed.map((l) => [l.code, l.balance]));

  assert.equal(byCode['1010'], 1150000);
  assert.equal(byCode['2000'], 240000);
  assert.equal(byCode['3000'], 800000);
  assert.equal(byCode['4010'], 250000);
  assert.equal(byCode['5010'], 40000);
  assert.equal(byCode['6010'], 100000);

  const tb = computeTrialBalance(computed);
  assert.equal(tb.isBalanced, true);
  assert.equal(tb.totalDebits, tb.totalCredits);
  assert.equal(tb.totalDebits, 1290000);
});

test('QBO auto-mapping handles Client Advances and Outward Vendor/Staff Advances without distorting P&L', () => {
  const advSaleMap = getAutoSaleLedgers('client_advance', '1010', '4010');
  assert.deepEqual(advSaleMap, { account: '1010', ledgerCode: '2050' });

  const advExpMap = getAutoExpenseLedgers('vendor_advance', '1010', '5010');
  assert.deepEqual(advExpMap, { ledgerCode: '1200', account: '1010' });

  const extraSales: SaleRecord[] = [
    ...sampleSales,
    {
      id: 'ADV-1002',
      ownerId: 'u1',
      brand: 'Ceynex',
      client: 'Colombo Tech',
      entryType: 'client_advance',
      amount: 150000,
      ...advSaleMap,
      method: 'Bank Transfer',
      date: '2026-10-29',
      reconciled: 0,
      creatorName: 'Admin',
    },
  ];
  const extraExp: ExpenseRecord[] = [
    ...sampleExpenses,
    {
      id: 'VADV-2002',
      ownerId: 'u1',
      title: 'Subcontractor Upfront Deposit',
      vendor: 'Nuwan Dev',
      brand: 'Ceynex',
      category: 'Vendor Payout',
      entryType: 'vendor_advance',
      amount: 60000,
      ...advExpMap,
      method: 'Bank Transfer',
      date: '2026-10-29',
      reconciled: 0,
      creatorName: 'Admin',
    },
  ];

  const computed = computeLedgerBalances(sampleLedgers, extraSales, extraExp, sampleJournals);
  const byCode = Object.fromEntries(computed.map((l) => [l.code, l.balance]));
  assert.equal(byCode['2050'], 150000); // Liability held for client advance
  assert.equal(byCode['1200'], 60000); // Asset held for vendor advance

  // P&L must still reflect only real Income (250k) and Expenses (140k)
  const pnl = computeProfitAndLoss(extraSales, extraExp, sampleJournals, sampleLedgers, { brand: 'Ceynex' });
  assert.equal(pnl.totalIncome, 250000);
  assert.equal(pnl.totalExpenses, 140000);
  assert.equal(computeBalanceSheet(computed).isBalanced, true);
});

test('computeBalanceSheet satisfies Assets = Liabilities + Equity (including Net Income)', () => {
  const computed = computeLedgerBalances(sampleLedgers, sampleSales, sampleExpenses, sampleJournals);
  const bs = computeBalanceSheet(computed);

  assert.equal(bs.totalAssets, 1150000);
  assert.equal(bs.totalLiabilities, 240000);
  assert.equal(bs.currentNetIncome, 110000);
  assert.equal(bs.totalEquity, 910000);
  assert.equal(bs.isBalanced, true);
});

test('computeGeneralLedgerDetail and Aging reports produce accurate running balances and buckets', () => {
  const arInvoice: SaleRecord = {
    id: 'INV-9001',
    ownerId: 'u1',
    brand: 'Ceynex',
    client: 'Serendib Logistics',
    entryType: 'invoice',
    amount: 300000,
    account: '1100',
    ledgerCode: '4010',
    method: 'Bank Transfer',
    date: '2026-09-01',
    dueDate: '2026-09-15',
    reconciled: 0,
    creatorName: 'Admin',
  };
  const apBill: ExpenseRecord = {
    id: 'BILL-9001',
    ownerId: 'u1',
    title: 'Cloud Server Annual',
    vendor: 'AWS Partner',
    brand: 'Ceynex',
    category: 'Software & IT',
    entryType: 'bill',
    amount: 90000,
    account: '2000',
    ledgerCode: '6010',
    method: 'Bank Transfer',
    date: '2026-10-01',
    dueDate: '2026-10-10',
    reconciled: 0,
    creatorName: 'Admin',
  };

  const computed = computeLedgerBalances(
    sampleLedgers,
    [...sampleSales, arInvoice],
    [...sampleExpenses, apBill],
    sampleJournals
  );
  const gl = computeGeneralLedgerDetail(
    computed,
    [...sampleSales, arInvoice],
    [...sampleExpenses, apBill],
    sampleJournals,
    { accountCode: '1010' }
  );
  assert.equal(gl.length, 1);
  assert.equal(gl[0].closingBalance, 1150000);

  const arAging = computeARAgingReport([...sampleSales, arInvoice], '2026-11-29');
  assert.equal(arAging.totals.days61to90, 300000);

  const apAging = computeAPAgingReport([...sampleExpenses, apBill], '2026-11-29');
  assert.equal(apAging.totals.days31to60, 90000);
});

test('computeTasksWithPayments links sales and stages accurately', () => {
  const tasks: ServiceTask[] = [
    {
      id: 'TSK-101',
      ownerId: 'u1',
      brand: 'Ceynex',
      title: 'ERP System',
      client: 'Lanka Logistics',
      status: 'In Progress',
      creatorId: 'u1',
      creatorName: 'Admin',
      deadline: '2026-12-01',
      fee: 500000,
      stages: [
        { id: 'S1', title: 'Discovery', status: 'Completed' },
        { id: 'S2', title: 'Build', status: 'In Progress' },
      ],
    },
  ];

  const computed = computeTasksWithPayments(tasks, sampleSales, '2026-11-29');
  assert.equal(computed[0].amountPaid, 250000);
  assert.equal(computed[0].balanceDue, 250000);
  assert.equal(computed[0].paymentProgress, 50);
  assert.equal(computed[0].stageProgress, 50);
  assert.equal(computed[0].daysLeft, 2);
});

test('computeUpcomingReminders flags recurring bills within notifyDaysBefore window', () => {
  const bills: RecurringObligation[] = [
    {
      id: 'REC-EMAIL',
      ownerId: 'u1',
      title: 'Corporate Email Hosting (Prepaid Next Month)',
      vendor: 'Google Workspace',
      brand: 'All Brands',
      category: 'Software & IT',
      amount: 45000,
      ledgerCode: '6010',
      payAccount: '1010',
      frequency: 'Monthly',
      dueDayOfMonth: 28,
      notifyDaysBefore: 7,
      nextDueDate: '2026-12-03',
      isActive: true,
    },
  ];
  const alerts = computeUpcomingReminders(bills, [], [], [], '2026-11-29');
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].daysLeft, 4);
  assert.equal(alerts[0].severity, 'upcoming');
});

test('computePayrollPreview computes OT, EPF (8%/12%), ETF (3%), and advance deductions', () => {
  const employees: EmployeeRecord[] = [
    {
      id: 'EMP-1',
      ownerId: 'u1',
      empNo: 'HNL-001',
      name: 'Kasun Perera',
      brand: 'Hire Now Lanka',
      department: 'Site Operations',
      designation: 'Technician',
      employmentType: 'Manpower',
      basicSalary: 52000, // 52000 / (26 * 8) = 250/hr
      allowances: 8000,
      otMultiplier: 1.5,
      epfEligible: true,
      joinDate: '2025-01-10',
      status: 'Active',
    },
  ];
  const attendance: AttendanceRecord[] = [
    {
      id: 'ATT-1',
      ownerId: 'u1',
      date: '2026-11-05',
      employeeId: 'EMP-1',
      employeeName: 'Kasun Perera',
      brand: 'Hire Now Lanka',
      status: 'Present',
      regularHours: 8,
      otHours: 4, // 4 * 250 * 1.5 = 1500
    },
  ];
  const settings: ErpSettings = {
    id: 'default',
    ownerId: 'u1',
    companyName: '360management (PVT) Ltd',
    currency: 'LKR',
    defaultWorkingDaysPerMonth: 26,
    defaultWorkingHoursPerDay: 8,
    defaultOtMultiplier: 1.5,
    epfEmployeePct: 8,
    epfEmployerPct: 12,
    etfEmployerPct: 3,
  };
  const preview = computePayrollPreview(
    employees,
    attendance,
    '2026-11',
    'Hire Now Lanka',
    undefined,
    settings,
    []
  );
  assert.equal(preview.lines.length, 1);
  assert.equal(preview.totalOtPay, 1500);
  assert.equal(preview.totalGross, 61500);
  assert.equal(preview.totalEpfEmployee, 4160); // 8% of 52,000
  assert.equal(preview.totalNetPay, 57340);
  assert.equal(preview.totalEpfEmployer, 6240); // 12% of 52,000
  assert.equal(preview.totalEtfEmployer, 1560); // 3% of 52,000
});

test('computeReconciliationSummary enables finish only when variance is zero and items are ticked', () => {
  const computed = computeLedgerBalances(sampleLedgers, sampleSales, sampleExpenses, sampleJournals);
  const matching = computeReconciliationSummary(
    '1010',
    computed,
    sampleSales,
    sampleExpenses,
    sampleJournals,
    1250000
  );
  assert.equal(matching.clearedBalance, 1250000);
  assert.equal(matching.variance, 0);
  assert.equal(matching.canFinish, true);

  const mismatched = computeReconciliationSummary(
    '1010',
    computed,
    sampleSales,
    sampleExpenses,
    sampleJournals,
    1200000
  );
  assert.equal(mismatched.variance, -50000);
  assert.equal(mismatched.canFinish, false);
});

test('isBrandAllowed and buildCSVContent enforce RBAC and proper CSV escaping', () => {
  const staff: UserProfile = {
    uid: 'u2',
    name: 'Nimal',
    email: 'nimal@360management.lk',
    role: 'staff',
    brandAccess: 'Ceynex,BizFin corporate',
    permissions: 'dashboard,tasks',
    status: 'Active',
  };
  assert.equal(isBrandAllowed(staff, 'Ceynex'), true);
  assert.equal(isBrandAllowed(staff, 'Revawe Solutions'), false);

  const csv = buildCSVContent(['Client', 'Notes'], [['Acme "Ltd"', 'Line 1\nLine 2']]);
  assert.equal(csv, '"Client","Notes"\n"Acme ""Ltd""","Line 1 Line 2"');
});

test('multi-account split transactions balance across Trial Balance, P&L, and Balance Sheet', () => {
  const splitSale: SaleRecord = {
    id: 'INV-SPLIT-1',
    ownerId: 'u1',
    brand: 'Ceynex',
    client: 'Multi Split Client',
    entryType: 'direct_sale',
    amount: 300000,
    account: '1010',
    ledgerCode: '4010',
    splitLines: [
      { ledgerCode: '1010', side: 'DR', amount: 200000, memo: 'Bank deposit' },
      { ledgerCode: '1100', side: 'DR', amount: 100000, memo: 'Remaining receivable' },
      { ledgerCode: '4010', side: 'CR', amount: 250000, memo: 'System fee' },
      { ledgerCode: '2050', side: 'CR', amount: 50000, memo: 'Retainer liability' },
    ],
    method: 'Bank Transfer',
    date: '2026-11-10',
    reconciled: 0,
    creatorName: 'Admin',
  };
  const splitCheck = validateBalancedSplits(splitSale.splitLines || []);
  assert.equal(splitCheck.isBalanced, true);
  assert.equal(splitCheck.totalDebits, 300000);

  const computed = computeLedgerBalances(sampleLedgers, [splitSale], [], []);
  const byCode = Object.fromEntries(computed.map((l) => [l.code, l.balance]));
  assert.equal(byCode['1010'], 1200000);
  assert.equal(byCode['1100'], 100000);
  assert.equal(byCode['4010'], 250000);
  assert.equal(byCode['2050'], 50000);
  assert.equal(computeTrialBalance(computed).isBalanced, true);
  assert.equal(computeBalanceSheet(computed).isBalanced, true);

  const pnl = computeProfitAndLoss([splitSale], [], [], sampleLedgers);
  assert.equal(pnl.totalIncome, 250000);
});


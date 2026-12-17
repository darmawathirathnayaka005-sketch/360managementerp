import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCSVContent,
  buildPayrollPostingLines,
  computeAccountingIntegrity,
  computeAPAgingReport,
  computeARAgingReport,
  computeBalanceSheet,
  computeDailyTransactions,
  computeGeneralLedgerDetail,
  computeLedgerBalances,
  computeLedgerBalancesAsOf,
  computeMonthlyCashFlow,
  computePayrollPreview,
  computeProfitAndLoss,
  computeReconciliationSummary,
  computeTasksWithPayments,
  computeTrialBalance,
  computeUpcomingReminders,
  getAutoExpenseLedgers,
  getAutoSaleLedgers,
  getReconcilableLedgers,
  isBrandAllowed,
  resolveAccountingLinks,
  resolveAutoExpenseLedgers,
  resolveAutoSaleLedgers,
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

test('Automated double-entry mapping handles Client Advances and Outward Vendor/Staff Advances without distorting P&L', () => {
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

test('getReconcilableLedgers prioritizes configured accounts and includes 1000 when it holds balance directly', () => {
  const flatCashLedgers: LedgerAccount[] = [
    { code: '1000', ownerId: 'u1', name: 'Cash & Equivalents', category: 'Asset', brand: 'All Brands', openingBalance: 111000 },
    { code: '1100', ownerId: 'u1', name: 'Accounts Receivable', category: 'Asset', brand: 'All Brands', openingBalance: 0 },
  ];
  const detectedFlat = getReconcilableLedgers(flatCashLedgers);
  assert.deepEqual(detectedFlat.map((l) => l.code), ['1000']);

  const withChildren: LedgerAccount[] = [
    ...flatCashLedgers,
    { code: '1010', ownerId: 'u1', name: 'Commercial Bank', category: 'Asset', brand: 'All Brands', openingBalance: 50000, parentCode: '1000' },
  ];
  // 1000 still has direct openingBalance 111000, so both 1000 and 1010 are reconcilable
  const detectedBoth = getReconcilableLedgers(withChildren);
  assert.deepEqual(detectedBoth.map((l) => l.code), ['1000', '1010']);

  const configuredSettings: ErpSettings = {
    id: 'default',
    ownerId: 'u1',
    companyName: '360management',
    currency: 'LKR',
    defaultWorkingDaysPerMonth: 26,
    defaultWorkingHoursPerDay: 8,
    defaultOtMultiplier: 1.5,
    epfEmployeePct: 8,
    epfEmployerPct: 12,
    etfEmployerPct: 3,
    accountingLinks: {
      reconcilableAccounts: ['1010'],
    },
  };
  const explicit = getReconcilableLedgers(withChildren, configuredSettings);
  assert.deepEqual(explicit.map((l) => l.code), ['1010']);
});

test('custom transaction types and settings defaultTypeMappings auto-suggest DR/CR and flow to P&L and Balance Sheet', () => {
  const customSettings: ErpSettings = {
    id: 'default',
    ownerId: 'u1',
    companyName: '360management',
    currency: 'LKR',
    defaultWorkingDaysPerMonth: 26,
    defaultWorkingHoursPerDay: 8,
    defaultOtMultiplier: 1.5,
    epfEmployeePct: 8,
    epfEmployerPct: 12,
    etfEmployerPct: 3,
    accountingLinks: {
      defaultTypeMappings: {
        invoice: { drLedger: '1100', crLedger: '4010' },
      },
    },
    customTransactionTypes: [
      {
        id: 'custom_retainer_fee',
        scope: 'sale',
        label: 'Monthly Retainer Receipt',
        drLedger: '1010',
        crLedger: '4010',
        isCashMovement: true,
      },
      {
        id: 'custom_office_petty',
        scope: 'expense',
        label: 'Petty Cash Reimburse',
        drLedger: '6010',
        crLedger: '1010',
        isCashMovement: true,
      },
    ],
  };

  const saleAuto = resolveAutoSaleLedgers('custom_retainer_fee', {
    settings: customSettings,
    ledgers: sampleLedgers,
  });
  assert.deepEqual(saleAuto, { account: '1010', ledgerCode: '4010' });

  const expAuto = resolveAutoExpenseLedgers('custom_office_petty', {
    settings: customSettings,
    ledgers: sampleLedgers,
  });
  assert.deepEqual(expAuto, { ledgerCode: '6010', account: '1010' });

  const customSale: SaleRecord = {
    id: 'INV-CUST-1',
    ownerId: 'u1',
    brand: 'Ceynex',
    client: 'Custom Co',
    entryType: 'custom_retainer_fee',
    amount: 75000,
    ...saleAuto,
    method: 'Bank Transfer',
    date: '2026-11-15',
    reconciled: 0,
    creatorName: 'Admin',
  };
  const customExp: ExpenseRecord = {
    id: 'EXP-CUST-1',
    ownerId: 'u1',
    title: 'Custom Petty',
    brand: 'Ceynex',
    category: 'Operational',
    entryType: 'custom_office_petty',
    amount: 15000,
    ...expAuto,
    method: 'Cash',
    date: '2026-11-16',
    reconciled: 0,
    creatorName: 'Admin',
  };

  const computed = computeLedgerBalances(sampleLedgers, [customSale], [customExp], []);
  const tb = computeTrialBalance(computed);
  const bs = computeBalanceSheet(computed);
  const pnl = computeProfitAndLoss([customSale], [customExp], [], sampleLedgers);
  assert.equal(tb.isBalanced, true);
  assert.equal(bs.isBalanced, true);
  assert.equal(pnl.totalIncome, 75000);
  assert.equal(pnl.totalExpenses, 15000);
});

test('computeReconciliationSummary uses exact split-line cash movement rather than full voucher amount', () => {
  const splitSale: SaleRecord = {
    id: 'INV-SPLIT-REC',
    ownerId: 'u1',
    brand: 'Ceynex',
    client: 'Split Bank Client',
    entryType: 'direct_sale',
    amount: 300000,
    account: '1010',
    ledgerCode: '4010',
    splitLines: [
      { ledgerCode: '1010', side: 'DR', amount: 200000 },
      { ledgerCode: '1100', side: 'DR', amount: 100000 },
      { ledgerCode: '4010', side: 'CR', amount: 300000 },
    ],
    method: 'Bank Transfer',
    date: '2026-11-12',
    reconciled: 1,
    creatorName: 'Admin',
  };
  const computed = computeLedgerBalances(sampleLedgers, [splitSale], [], []);
  // Opening 1010 = 1,000,000; ticked bank line = +200,000 => cleared balance = 1,200,000
  const recon = computeReconciliationSummary('1010', computed, [splitSale], [], [], 1200000);
  assert.equal(recon.clearedBalance, 1200000);
  assert.equal(recon.variance, 0);
  assert.equal(recon.canFinish, true);
});

test('buildPayrollPostingLines balances Basic, OT (6012), EPF/ETF, and Staff Advances across direct_bank and accrued_payable modes', () => {
  const payrollLedgers: LedgerAccount[] = [
    ...sampleLedgers,
    { code: '6012', ownerId: 'u1', name: 'Overtime Pay', category: 'Expense', brand: 'All Brands', openingBalance: 0, parentCode: '6000' },
    { code: '6015', ownerId: 'u1', name: 'Employer EPF & ETF', category: 'Expense', brand: 'All Brands', openingBalance: 0, parentCode: '6000' },
    { code: '2100', ownerId: 'u1', name: 'EPF Payable', category: 'Liability', brand: 'All Brands', openingBalance: 0 },
    { code: '2110', ownerId: 'u1', name: 'ETF Payable', category: 'Liability', brand: 'All Brands', openingBalance: 0 },
    { code: '2120', ownerId: 'u1', name: 'Salaries Payable', category: 'Liability', brand: 'All Brands', openingBalance: 0 },
  ];
  const run = {
    id: 'PR-2026-11-CYN',
    ownerId: 'u1',
    month: '2026-11',
    brand: 'Ceynex',
    generatedDate: '2026-11-30',
    employeeCount: 1,
    totalBasic: 100000,
    totalAllowances: 20000,
    totalOtPay: 10000,
    totalGross: 130000,
    totalEpfEmployee: 8000,
    totalAdvanceDeduction: 15000,
    totalNetPay: 107000,
    totalEpfEmployer: 12000,
    totalEtfEmployer: 3000,
    postedToAccounting: false,
    creatorName: 'Admin',
    lines: [],
  };

  const directPlan = buildPayrollPostingLines(run, {
    mode: 'direct_bank',
    bankAccountCode: '1010',
    ledgers: payrollLedgers,
  });
  assert.equal(directPlan.totalDebit, directPlan.totalCredit);
  assert.equal(directPlan.otExpenseCode, '6012');
  assert.equal(directPlan.netSettlementCode, '1010');

  const accruedPlan = buildPayrollPostingLines(run, {
    mode: 'accrued_payable',
    ledgers: payrollLedgers,
  });
  assert.equal(accruedPlan.totalDebit, accruedPlan.totalCredit);
  assert.equal(accruedPlan.netSettlementCode, '2120');

  const jrn: JournalEntry = {
    id: 'JRN-PR-1',
    ownerId: 'u1',
    date: '2026-11-30',
    brand: 'Ceynex',
    description: 'Payroll Accrual',
    drLedger: accruedPlan.salaryExpenseCode,
    crLedger: accruedPlan.netSettlementCode,
    amount: accruedPlan.totalDebit,
    splitLines: accruedPlan.splitLines,
    creatorName: 'Admin',
  };
  const computed = computeLedgerBalances(payrollLedgers, [], [], [jrn]);
  const byCode = Object.fromEntries(computed.map((l) => [l.code, l.balance]));
  assert.equal(byCode['6010'], 120000);
  assert.equal(byCode['6012'], 10000);
  assert.equal(byCode['6015'], 15000);
  assert.equal(byCode['2100'], 20000);
  assert.equal(byCode['2110'], 3000);
  assert.equal(byCode['2120'], 107000);
  assert.equal(computeTrialBalance(computed).isBalanced, true);
  assert.equal(computeBalanceSheet(computed).isBalanced, true);

  const links = resolveAccountingLinks(undefined, payrollLedgers);
  assert.equal(links.otExpenseCode, '6012');
  assert.equal(links.salariesPayableCode, '2120');

  const cf = computeMonthlyCashFlow([], [], [jrn], payrollLedgers);
  assert.equal(cf.length, 1);
  assert.equal(cf[0].expenses, 145000); // 120k + 10k OT + 15k EPF/ETF
});

test('computePayrollPreview never double-deducts a single staff_advance across multiple employees and settles 1300 to zero', () => {
  const employees = [
    {
      id: 'EMP-HNL-001',
      ownerId: 'u1',
      empNo: 'HNL-001',
      name: 'Tharindu Jayasinghe',
      brand: 'Hire Now Lanka',
      department: 'Ops',
      designation: 'Operator',
      employmentType: 'Manpower' as const,
      basicSalary: 50000,
      allowances: 5000,
      otMultiplier: 1.5,
      epfEligible: true,
      joinDate: '2025-01-01',
      status: 'Active' as const,
    },
    {
      id: 'EMP-HNL-060',
      ownerId: 'u1',
      empNo: 'HNL-060',
      name: 'Kasun Bandara',
      brand: 'Hire Now Lanka',
      department: 'Ops',
      designation: 'Supervisor',
      employmentType: 'Manpower' as const,
      basicSalary: 60000,
      allowances: 10000,
      otMultiplier: 1.5,
      epfEligible: true,
      joinDate: '2025-01-01',
      status: 'Active' as const,
    },
  ];
  const advExpense: ExpenseRecord = {
    id: 'SADV-TEST-1',
    ownerId: 'u1',
    // Even if title mentions HNL-001 while vendor says Kasun Bandara, only 10,000 total can ever be recovered
    title: 'Staff Salary Advance — HNL-001 Kasun Bandara',
    vendor: 'Kasun Bandara',
    brand: 'Hire Now Lanka',
    category: 'Payroll',
    entryType: 'staff_advance',
    amount: 10000,
    account: '1030',
    ledgerCode: '1300',
    method: 'Cash',
    date: '2026-11-10',
    reconciled: 0,
    creatorName: 'Admin',
  };

  const settings: ErpSettings = {
    id: 'default',
    ownerId: 'u1',
    companyName: '360management',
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
    [],
    '2026-11',
    'Hire Now Lanka',
    undefined,
    settings,
    [advExpense]
  );
  assert.equal(preview.totalAdvanceDeduction, 10000);

  const ledgers: LedgerAccount[] = [
    ...sampleLedgers,
    { code: '5020', ownerId: 'u1', name: 'Manpower Wages', category: 'Expense', brand: 'Hire Now Lanka', openingBalance: 0 },
    { code: '6012', ownerId: 'u1', name: 'OT Expense', category: 'Expense', brand: 'All Brands', openingBalance: 0 },
    { code: '6015', ownerId: 'u1', name: 'EPF/ETF Employer', category: 'Expense', brand: 'All Brands', openingBalance: 0 },
    { code: '2100', ownerId: 'u1', name: 'EPF Payable', category: 'Liability', brand: 'All Brands', openingBalance: 0 },
    { code: '2110', ownerId: 'u1', name: 'ETF Payable', category: 'Liability', brand: 'All Brands', openingBalance: 0 },
    { code: '2120', ownerId: 'u1', name: 'Salaries Payable', category: 'Liability', brand: 'All Brands', openingBalance: 0 },
  ];
  const run = {
    id: 'PR-2026-11-HNL',
    ownerId: 'u1',
    month: '2026-11',
    brand: 'Hire Now Lanka',
    generatedDate: '2026-11-30',
    employeeCount: 2,
    totalBasic: preview.totalBasic,
    totalAllowances: preview.totalAllowances,
    totalOtPay: preview.totalOtPay,
    totalGross: preview.totalGross,
    totalEpfEmployee: preview.totalEpfEmployee,
    totalAdvanceDeduction: preview.totalAdvanceDeduction,
    totalNetPay: preview.totalNetPay,
    totalEpfEmployer: preview.totalEpfEmployer,
    totalEtfEmployer: preview.totalEtfEmployer,
    postedToAccounting: false,
    creatorName: 'Admin',
    lines: preview.lines,
  };
  const plan = buildPayrollPostingLines(run, { mode: 'accrued_payable', ledgers });
  const jrn: JournalEntry = {
    id: 'JRN-PR-HNL',
    ownerId: 'u1',
    date: '2026-11-30',
    brand: 'Hire Now Lanka',
    description: 'HNL Payroll',
    drLedger: plan.salaryExpenseCode,
    crLedger: plan.netSettlementCode,
    amount: plan.totalDebit,
    splitLines: plan.splitLines,
    creatorName: 'Admin',
  };
  const computed = computeLedgerBalances(ledgers, [], [advExpense], [jrn]);
  const staffAdvBalance = computed.find((l) => l.code === '1300')?.balance;
  assert.equal(staffAdvBalance, 0);
});

test('computeAccountingIntegrity detects healthy books as well as orphan ledgers, self-posting, and opening imbalances', () => {
  const healthy = computeAccountingIntegrity(sampleLedgers, [], [], []);
  assert.equal(healthy.isHealthy, true);
  assert.equal(healthy.issues.length, 0);

  const badSale: SaleRecord = {
    id: 'INV-SELF',
    ownerId: 'u1',
    brand: 'Ceynex',
    client: 'Self Post Co',
    entryType: 'direct_sale',
    amount: 50000,
    account: '1010',
    ledgerCode: '1010',
    method: 'Bank Transfer',
    date: '2026-11-20',
    reconciled: 0,
    creatorName: 'Admin',
  };
  const orphanJournal: JournalEntry = {
    id: 'JRN-ORPHAN',
    ownerId: 'u1',
    date: '2026-11-20',
    brand: 'Ceynex',
    description: 'Missing account ref',
    drLedger: '9999',
    crLedger: '1010',
    amount: 10000,
    creatorName: 'Admin',
  };

  const report = computeAccountingIntegrity(sampleLedgers, [badSale], [], [orphanJournal]);
  assert.equal(report.isHealthy, false);
  assert.equal(report.selfPostingCount, 1);
  assert.equal(report.orphanLedgerCount, 1);
  assert.ok(report.issues.some((i) => i.code === 'ORPHAN_LEDGER'));
  assert.ok(report.issues.some((i) => i.code === 'SELF_POSTING'));
});

test('computeLedgerBalancesAsOf and aging reports respect asOfDate cutoff cleanly', () => {
  const earlyInv: SaleRecord = {
    id: 'INV-OCT',
    ownerId: 'u1',
    brand: 'Ceynex',
    client: 'Cutoff Client',
    entryType: 'invoice',
    amount: 100000,
    account: '1100',
    ledgerCode: '4010',
    method: 'Bank Transfer',
    date: '2026-10-15',
    dueDate: '2026-10-30',
    reconciled: 0,
    creatorName: 'Admin',
  };
  const futureInv: SaleRecord = {
    id: 'INV-DEC',
    ownerId: 'u1',
    brand: 'Ceynex',
    client: 'Cutoff Client',
    entryType: 'invoice',
    amount: 250000,
    account: '1100',
    ledgerCode: '4010',
    method: 'Bank Transfer',
    date: '2026-12-10',
    dueDate: '2026-12-25',
    reconciled: 0,
    creatorName: 'Admin',
  };

  const asOfNov = computeLedgerBalancesAsOf(sampleLedgers, [earlyInv, futureInv], [], [], '2026-11-30');
  const arNov = asOfNov.find((l) => l.code === '1100')?.balance;
  assert.equal(arNov, 100000);

  const agingNov = computeARAgingReport([earlyInv, futureInv], '2026-11-30');
  assert.equal(agingNov.totals.total, 100000);
});

test('computeUpcomingReminders suppresses paid invoices/bills and computeTasksWithPayments excludes A/R split portions', () => {
  const inv: SaleRecord = {
    id: 'INV-PAID-1',
    ownerId: 'u1',
    brand: 'Ceynex',
    client: 'Settled Client',
    entryType: 'invoice',
    amount: 100000,
    account: '1100',
    ledgerCode: '4010',
    method: 'Bank Transfer',
    date: '2026-11-01',
    dueDate: '2026-11-10',
    reconciled: 0,
    creatorName: 'Admin',
  };
  const pay: SaleRecord = {
    id: 'PAY-PAID-1',
    ownerId: 'u1',
    brand: 'Ceynex',
    client: 'Settled Client',
    entryType: 'payment',
    amount: 100000,
    account: '1010',
    ledgerCode: '1100',
    method: 'Bank Transfer',
    date: '2026-11-09',
    reconciled: 0,
    creatorName: 'Admin',
  };
  const reminders = computeUpcomingReminders([], [], [inv, pay], [], '2026-11-15');
  assert.equal(reminders.filter((r) => r.kind === 'ar_invoice').length, 0);

  // Split sale: 60,000 Cash + 40,000 A/R => only 60,000 counts as paid on the task
  const task: ServiceTask = {
    id: 'TSK-SPLIT',
    ownerId: 'u1',
    creatorId: 'u1',
    title: 'Web Build',
    brand: 'Ceynex',
    client: 'Split Client',
    fee: 100000,
    status: 'In Progress',
    deadline: '2026-12-20',
    creatorName: 'Admin',
  };
  const splitSale: SaleRecord = {
    id: 'INV-TSK-SPLIT',
    ownerId: 'u1',
    brand: 'Ceynex',
    client: 'Split Client',
    entryType: 'direct_sale',
    amount: 100000,
    account: '1010',
    ledgerCode: '4010',
    taskId: 'TSK-SPLIT',
    splitLines: [
      { ledgerCode: '1010', side: 'DR', amount: 60000 },
      { ledgerCode: '1100', side: 'DR', amount: 40000 },
      { ledgerCode: '4010', side: 'CR', amount: 100000 },
    ],
    method: 'Bank Transfer',
    date: '2026-11-20',
    reconciled: 0,
    creatorName: 'Admin',
  };
  const computedTasks = computeTasksWithPayments([task], [splitSale], '2026-11-21', '1100');
  assert.equal(computedTasks[0].amountPaid, 60000);
  assert.equal(computedTasks[0].balanceDue, 40000);

  // Inter-bank transfer journal nets to zero cash movement (neutral)
  const bankTransfer: JournalEntry = {
    id: 'JRN-XFER',
    ownerId: 'u1',
    date: '2026-11-20',
    brand: 'All Brands',
    description: 'Bank to Petty Cash',
    drLedger: '1020',
    crLedger: '1010',
    amount: 25000,
    creatorName: 'Admin',
  };
  const daily = computeDailyTransactions([], [], [bankTransfer], 10, ['1010', '1020']);
  assert.equal(daily[0].items[0].impact, 'neutral');
});


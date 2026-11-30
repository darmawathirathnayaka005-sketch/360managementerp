import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeAPAgingReport,
  computeARAgingReport,
  computeBalanceSheet,
  computeGeneralLedgerDetail,
  computeLedgerBalances,
  computeProfitAndLoss,
  computeTrialBalance,
} from './accounting';
import { buildPayrollSheetDataset, buildReportExportDataset, type ReportExportType } from './reportExport';
import { createSeedData } from '../data/seedData';

test('buildReportExportDataset covers every financial report tab with structured headers and rows', () => {
  const seed = createSeedData('USR-TEST');
  const ledgers = computeLedgerBalances(seed.ledgers, seed.sales, seed.expenses, seed.journals);
  const pnl = computeProfitAndLoss(seed.sales, seed.expenses, seed.journals, ledgers, { brand: 'ALL' });
  const bs = computeBalanceSheet(ledgers);
  const tb = computeTrialBalance(ledgers);
  const glReports = computeGeneralLedgerDetail(ledgers, seed.sales, seed.expenses, seed.journals, {
    brand: 'ALL',
  });
  const arAging = computeARAgingReport(seed.sales, '2026-12-01', 'ALL');
  const apAging = computeAPAgingReport(seed.expenses, '2026-12-01', 'ALL');

  const allTypes: ReportExportType[] = [
    'pnl',
    'balance_sheet',
    'trial_balance',
    'gl_detail',
    'ar_aging',
    'ap_aging',
    'payroll_audit',
    'coa',
    'tasks',
    'recon',
  ];

  for (const reportType of allTypes) {
    const ds = buildReportExportDataset({
      reportType,
      brandScope: 'ALL',
      asOf: '2026-12-01',
      pnl,
      bs,
      tb,
      glReports,
      arAging,
      apAging,
      filteredPayroll: seed.payrollRuns,
      ledgers,
      filteredTasks: [],
      reconciliations: seed.reconciliations,
    });
    assert.ok(ds.title.length > 0, `Missing title for ${reportType}`);
    assert.ok(ds.headers.length >= 4, `Expected >=4 headers for ${reportType}`);
    assert.ok(ds.fileBaseName.startsWith('360management_'), `Invalid filename for ${reportType}`);
  }
});

test('buildPayrollSheetDataset totals match employee slip lines', () => {
  const ds = buildPayrollSheetDataset(
    [
      {
        employeeId: 'E1',
        empNo: 'EMP-001',
        employeeName: 'Kasun Perera',
        brand: 'Hire Now Lanka',
        department: 'Ops',
        designation: 'Coordinator',
        daysWorked: 22,
        regularHours: 176,
        otHours: 4,
        basicSalary: 50000,
        allowances: 10000,
        otPay: 2000,
        grossSalary: 62000,
        epfEmployee: 4000,
        advanceDeduction: 0,
        netSalary: 58000,
        epfEmployer: 6000,
        etfEmployer: 1500,
      },
    ],
    '2026-11',
    'Hire Now Lanka',
    'PR-001'
  );
  assert.equal(ds.rows.length, 1);
  assert.ok(ds.footerRow);
  assert.equal(ds.footerRow[8], 62000);
  assert.equal(ds.footerRow[11], 58000);
});

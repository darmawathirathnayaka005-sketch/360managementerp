import test from 'node:test';
import assert from 'node:assert/strict';
import type { ComputedTask } from '../types/erp';
import {
  analyzeTaskHealth,
  buildPortfolioMetrics,
  buildTaskFinancialChartData,
  buildTaskStageChartData,
} from './projectAnalytics';

function makeTask(overrides: Partial<ComputedTask> = {}): ComputedTask {
  return {
    id: 'TSK-101',
    ownerId: 'u1',
    brand: 'Ceynex',
    title: 'ERP Modernization',
    client: 'Acme Holdings',
    status: 'In Progress',
    priority: 'High',
    creatorId: 'u1',
    creatorName: 'Yasas',
    startDate: '2026-11-01',
    deadline: '2026-12-01',
    fee: 500000,
    amountPaid: 100000,
    balanceDue: 400000,
    paymentProgress: 20,
    stageProgress: 67,
    daysLeft: 10,
    stages: [
      { id: 'S1', title: 'Discovery', status: 'Completed', dueDate: '2026-11-10', milestoneFee: 150000 },
      { id: 'S2', title: 'Build', status: 'Completed', dueDate: '2026-11-20', milestoneFee: 200000 },
      { id: 'S3', title: 'UAT', status: 'Pending', dueDate: '2026-11-28', milestoneFee: 150000 },
    ],
    actionItems: [
      { id: 'A1', title: 'Sign UAT checklist', done: true },
      { id: 'A2', title: 'Deploy production DNS', done: false },
    ],
    ...overrides,
  };
}

test('analyzeTaskHealth computes schedule burn, checklist %, and collection lag recommendation', () => {
  const analysis = analyzeTaskHealth(makeTask(), '2026-11-21');
  assert.equal(analysis.totalDays, 30);
  assert.equal(analysis.elapsedDays, 20);
  assert.equal(analysis.scheduleBurnPct, 67);
  assert.equal(analysis.completedStages, 2);
  assert.equal(analysis.pendingStages, 1);
  assert.equal(analysis.allocatedMilestoneFees, 500000);
  assert.equal(analysis.unallocatedFee, 0);
  assert.equal(analysis.checklistDone, 1);
  assert.equal(analysis.checklistTotal, 2);
  assert.equal(analysis.checklistPct, 50);
  assert.equal(analysis.computedHealth, 'Watch');
  assert.ok(analysis.recommendations.some((r) => r.id === 'rec-collection-lag'));
});

test('analyzeTaskHealth flags overdue project or overdue stages as At Risk', () => {
  const overdueTask = makeTask({ daysLeft: -3, deadline: '2026-11-18' });
  const analysis = analyzeTaskHealth(overdueTask, '2026-11-21');
  assert.equal(analysis.computedHealth, 'At Risk');
  assert.ok(analysis.overdueStages >= 0);
  assert.ok(analysis.recommendations.some((r) => r.id === 'rec-deadline-overdue'));
});

test('analyzeTaskHealth respects completed status and detects unpaid balance', () => {
  const doneTask = makeTask({
    status: 'Completed',
    stageProgress: 100,
    balanceDue: 120000,
    amountPaid: 380000,
    paymentProgress: 76,
    stages: [
      { id: 'S1', title: 'Delivery', status: 'Completed', dueDate: '2026-11-10', milestoneFee: 500000 },
    ],
  });
  const analysis = analyzeTaskHealth(doneTask, '2026-11-21');
  assert.equal(analysis.computedHealth, 'On Track');
  assert.ok(analysis.recommendations.some((r) => r.id === 'rec-final-collection'));
});

test('buildTaskFinancialChartData and buildTaskStageChartData return structured chart series', () => {
  const t = makeTask();
  const fin = buildTaskFinancialChartData(t);
  assert.equal(fin.length, 4);
  assert.equal(fin[0].metric, 'Agreed Fee');
  assert.equal(fin[1].amount, 100000);
  assert.equal(fin[3].amount, 500000);

  const stageSeries = buildTaskStageChartData(t, '2026-11-21');
  assert.equal(stageSeries.length, 3);
  assert.equal(stageSeries[0].axisLabel, 'S1');
  assert.equal(stageSeries[0].progressPct, 100);
  assert.equal(stageSeries[2].progressPct, 0);
  assert.equal(stageSeries[2].milestoneFee, 150000);
});

test('buildPortfolioMetrics aggregates KPIs across tasks accurately', () => {
  const tasks = [
    makeTask({ id: 'T1', fee: 300000, amountPaid: 150000, balanceDue: 150000, stageProgress: 50 }),
    makeTask({
      id: 'T2',
      status: 'Completed',
      fee: 200000,
      amountPaid: 200000,
      balanceDue: 0,
      paymentProgress: 100,
      stageProgress: 100,
      daysLeft: 5,
    }),
  ];
  const metrics = buildPortfolioMetrics(tasks, '2026-11-21');
  assert.equal(metrics.totalTasks, 2);
  assert.equal(metrics.activeCount, 1);
  assert.equal(metrics.completedCount, 1);
  assert.equal(metrics.totalFee, 500000);
  assert.equal(metrics.totalPaid, 350000);
  assert.equal(metrics.totalDue, 150000);
  assert.equal(metrics.collectionRatePct, 70);
  assert.equal(metrics.avgStageProgress, 75);
});

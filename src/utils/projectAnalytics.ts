import type { ComputedTask, ProjectHealth } from '../types/erp';
import { daysBetween, getTodayISO, roundMoney } from './accounting';

export interface ProjectRecommendation {
  id: string;
  severity: 'critical' | 'warning' | 'info' | 'success';
  title: string;
  detail: string;
  actionType?: 'collect_payment' | 'add_stages' | 'advance_status' | 'log_decision';
}

export interface TaskHealthAnalysis {
  totalDays: number;
  elapsedDays: number;
  scheduleBurnPct: number;
  progressGap: number;
  completedStages: number;
  inProgressStages: number;
  pendingStages: number;
  overdueStages: number;
  allocatedMilestoneFees: number;
  unallocatedFee: number;
  checklistTotal: number;
  checklistDone: number;
  checklistPct: number;
  computedHealth: ProjectHealth;
  recommendations: ProjectRecommendation[];
}

export interface TaskFinancialChartBar {
  metric: string;
  amount: number;
  fill: string;
}

export interface TaskStageChartBar {
  name: string;
  shortName: string;
  axisLabel: string;
  progressPct: number;
  milestoneFee: number;
  status: string;
  dueDate: string;
  isOverdue: boolean;
}

export interface TaskPortfolioMetrics {
  totalTasks: number;
  activeCount: number;
  completedCount: number;
  atRiskCount: number;
  watchCount: number;
  overdueCount: number;
  avgStageProgress: number;
  totalFee: number;
  totalPaid: number;
  totalDue: number;
  collectionRatePct: number;
}

export function analyzeTaskHealth(task: ComputedTask, todayIso = getTodayISO()): TaskHealthAnalysis {
  const startIso = (task.startDate || todayIso).slice(0, 10);
  const deadlineIso = (task.deadline || todayIso).slice(0, 10);

  const rawSpan = daysBetween(startIso, deadlineIso);
  const totalDays = Math.max(1, rawSpan);
  const elapsedRaw = daysBetween(startIso, todayIso);
  const elapsedDays = Math.max(0, elapsedRaw);
  const scheduleBurnPct =
    task.status === 'Completed'
      ? 100
      : Math.min(125, Math.max(0, Math.round((elapsedDays / totalDays) * 100)));

  const stageProgress = Math.round(task.stageProgress || 0);
  const progressGap = Math.round(stageProgress - Math.min(100, scheduleBurnPct));

  const stages = task.stages || [];
  let completedStages = 0;
  let inProgressStages = 0;
  let pendingStages = 0;
  let overdueStages = 0;
  let allocatedMilestoneFees = 0;

  for (const st of stages) {
    if (st.status === 'Completed') completedStages += 1;
    else if (st.status === 'In Progress') inProgressStages += 1;
    else pendingStages += 1;

    if (st.status !== 'Completed' && st.dueDate && st.dueDate.slice(0, 10) < todayIso) {
      overdueStages += 1;
    }
    allocatedMilestoneFees = roundMoney(allocatedMilestoneFees + (Number(st.milestoneFee) || 0));
  }

  const unallocatedFee = Math.max(0, roundMoney((Number(task.fee) || 0) - allocatedMilestoneFees));

  const checklist = task.actionItems || [];
  const checklistTotal = checklist.length;
  const checklistDone = checklist.filter((item) => item.done).length;
  const checklistPct = checklistTotal > 0 ? Math.round((checklistDone / checklistTotal) * 100) : 0;

  let computedHealth: ProjectHealth;
  if (task.status === 'Completed') {
    computedHealth = 'On Track';
  } else if (task.healthOverride) {
    computedHealth = task.healthOverride;
  } else if (
    task.daysLeft < 0 ||
    overdueStages > 0 ||
    (scheduleBurnPct >= 80 && stageProgress < 40)
  ) {
    computedHealth = 'At Risk';
  } else if (
    task.daysLeft <= 5 ||
    (scheduleBurnPct >= 50 && stageProgress < 25) ||
    (task.balanceDue > 0 && stageProgress >= 50 && task.paymentProgress < 40)
  ) {
    computedHealth = 'Watch';
  } else {
    computedHealth = 'On Track';
  }

  const recommendations: ProjectRecommendation[] = [];

  if (task.status !== 'Completed' && task.daysLeft < 0) {
    recommendations.push({
      id: 'rec-deadline-overdue',
      severity: 'critical',
      title: `Project overdue by ${Math.abs(task.daysLeft)} day${Math.abs(task.daysLeft) === 1 ? '' : 's'}`,
      detail: `Original deadline (${task.deadline}) has passed with ${100 - stageProgress}% execution remaining. Log a revised delivery decision or expedite client sign-off.`,
      actionType: 'log_decision',
    });
  } else if (task.status !== 'Completed' && overdueStages > 0) {
    recommendations.push({
      id: 'rec-stage-overdue',
      severity: 'critical',
      title: `${overdueStages} milestone stage${overdueStages > 1 ? 's' : ''} past target date`,
      detail: `Reassign blocked milestones or update target dates so the final delivery deadline (${task.deadline}) stays protected.`,
      actionType: 'log_decision',
    });
  }

  if (task.balanceDue > 0 && stageProgress >= 50 && task.paymentProgress < 40) {
    recommendations.push({
      id: 'rec-collection-lag',
      severity: 'warning',
      title: 'Execution ahead of cash collection',
      detail: `Project execution is at ${stageProgress}%, while fee collection is only ${Math.round(task.paymentProgress)}%. Issue milestone invoice or record client payment now.`,
      actionType: 'collect_payment',
    });
  } else if (task.status === 'Completed' && task.balanceDue > 0) {
    recommendations.push({
      id: 'rec-final-collection',
      severity: 'warning',
      title: 'Project completed with unpaid balance',
      detail: `All service delivery is marked Completed, but LKR balance remains receivable. Collect the final settlement immediately.`,
      actionType: 'collect_payment',
    });
  }

  if (stages.length === 0) {
    recommendations.push({
      id: 'rec-no-stages',
      severity: 'info',
      title: 'Break deliverable into milestone stages',
      detail: `Add 3-5 execution stages with target dates and milestone fees to track burn pace and client approvals accurately.`,
      actionType: 'add_stages',
    });
  } else if (allocatedMilestoneFees > 0 && unallocatedFee > 0) {
    recommendations.push({
      id: 'rec-unallocated-fee',
      severity: 'info',
      title: 'Unallocated milestone billing value',
      detail: `Stage milestone fees total less than the agreed project contract. Allocate the remaining contract value across stages for billing clarity.`,
    });
  }

  if (stages.length > 0 && stageProgress === 100 && task.status !== 'Completed' && task.status !== 'Review') {
    recommendations.push({
      id: 'rec-ready-review',
      severity: 'success',
      title: 'All stages completed — ready for Review',
      detail: `Every defined stage is marked Completed. Advance project status to Review or Completed and verify final client handover.`,
      actionType: 'advance_status',
    });
  }

  if (task.nextDecision && task.nextDecision.trim()) {
    recommendations.push({
      id: 'rec-next-decision-set',
      severity: 'info',
      title: 'Active Next Decision',
      detail: task.nextDecision.trim(),
    });
  }

  if (recommendations.length === 0) {
    recommendations.push({
      id: 'rec-nominal',
      severity: 'success',
      title: 'Project execution & billing aligned',
      detail: `Delivery milestones and collections are progressing within expected parameters for deadline ${task.deadline}.`,
    });
  }

  return {
    totalDays,
    elapsedDays,
    scheduleBurnPct,
    progressGap,
    completedStages,
    inProgressStages,
    pendingStages,
    overdueStages,
    allocatedMilestoneFees,
    unallocatedFee,
    checklistTotal,
    checklistDone,
    checklistPct,
    computedHealth,
    recommendations,
  };
}

export function buildTaskFinancialChartData(task: ComputedTask): TaskFinancialChartBar[] {
  const allocated = roundMoney(
    (task.stages || []).reduce((sum, st) => sum + (Number(st.milestoneFee) || 0), 0)
  );
  const rows: TaskFinancialChartBar[] = [
    { metric: 'Agreed Fee', amount: roundMoney(task.fee || 0), fill: '#0f172a' },
    { metric: 'Collected', amount: roundMoney(task.amountPaid || 0), fill: '#16a34a' },
    { metric: 'Balance Due', amount: roundMoney(task.balanceDue || 0), fill: '#ed1c24' },
  ];
  if (allocated > 0) {
    rows.push({ metric: 'Milestone Plan', amount: allocated, fill: '#d97706' });
  }
  return rows;
}

export function buildTaskStageChartData(
  task: ComputedTask,
  todayIso = getTodayISO()
): TaskStageChartBar[] {
  return (task.stages || []).map((st, idx) => {
    const progressPct = st.status === 'Completed' ? 100 : st.status === 'In Progress' ? 50 : 0;
    const isOverdue = Boolean(st.status !== 'Completed' && st.dueDate && st.dueDate.slice(0, 10) < todayIso);
    const label = st.title || `Stage ${idx + 1}`;
    return {
      name: `${idx + 1}. ${label}`,
      shortName: label.length > 16 ? `${idx + 1}. ${label.slice(0, 14)}…` : `${idx + 1}. ${label}`,
      axisLabel: `S${idx + 1}`,
      progressPct,
      milestoneFee: roundMoney(Number(st.milestoneFee) || 0),
      status: st.status,
      dueDate: st.dueDate || 'Unscheduled',
      isOverdue,
    };
  });
}

export function buildPortfolioMetrics(
  tasks: ComputedTask[],
  todayIso = getTodayISO()
): TaskPortfolioMetrics {
  const totalTasks = tasks.length;
  let activeCount = 0;
  let completedCount = 0;
  let atRiskCount = 0;
  let watchCount = 0;
  let overdueCount = 0;
  let progressSum = 0;
  let totalFee = 0;
  let totalPaid = 0;
  let totalDue = 0;

  for (const t of tasks) {
    if (t.status === 'Completed') {
      completedCount += 1;
    } else {
      activeCount += 1;
      if (t.daysLeft < 0) overdueCount += 1;
    }
    const health = analyzeTaskHealth(t, todayIso).computedHealth;
    if (t.status !== 'Completed') {
      if (health === 'At Risk') atRiskCount += 1;
      else if (health === 'Watch') watchCount += 1;
    }
    progressSum += Number(t.stageProgress) || 0;
    totalFee = roundMoney(totalFee + (Number(t.fee) || 0));
    totalPaid = roundMoney(totalPaid + (Number(t.amountPaid) || 0));
    totalDue = roundMoney(totalDue + (Number(t.balanceDue) || 0));
  }

  return {
    totalTasks,
    activeCount,
    completedCount,
    atRiskCount,
    watchCount,
    overdueCount,
    avgStageProgress: totalTasks > 0 ? Math.round(progressSum / totalTasks) : 0,
    totalFee,
    totalPaid,
    totalDue,
    collectionRatePct: totalFee > 0 ? Math.round((totalPaid / totalFee) * 100) : 0,
  };
}

import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CalendarClock,
  CheckCircle2,
  CheckSquare,
  Clock,
  CreditCard,
  FileDown,
  GitCommitHorizontal,
  Layers,
  ListChecks,
  MessageSquarePlus,
  Pencil,
  Plus,
  ShieldAlert,
  Sparkles,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  ComputedTask,
  EmployeeRecord,
  ErpSettings,
  ProjectHealth,
  ServiceTask,
  TaskActionItem,
  TaskDecisionNote,
  TaskStage,
  TaskStatus,
  UserProfile,
} from '../../types/erp';
import { TASK_STATUSES } from '../../types/erp';
import { formatLKR, getTodayISO } from '../../utils/accounting';
import {
  analyzeTaskHealth,
  buildTaskFinancialChartData,
  buildTaskStageChartData,
} from '../../utils/projectAnalytics';
import { exportProjectBriefToPDF } from '../../utils/reportExport';

interface TaskMonitorModalProps {
  task: ComputedTask;
  currentUser: UserProfile;
  employees?: EmployeeRecord[];
  settings?: ErpSettings;
  onClose: () => void;
  onEditTask: (task: ComputedTask) => void;
  onSaveTask: (
    input: Omit<ServiceTask, 'id' | 'ownerId' | 'creatorId' | 'creatorName'> & { id?: string }
  ) => Promise<void>;
  onAppendProgressNote: (taskId: string, note: string) => Promise<void>;
  onRecordPaymentForTask: (task: ComputedTask) => void;
}

type MonitorTab = 'analytics' | 'stages' | 'decisions' | 'checklist';

const HEALTH_OPTIONS: ProjectHealth[] = ['On Track', 'Watch', 'At Risk'];

function healthSurfaceClass(h: ProjectHealth): string {
  if (h === 'At Risk') return 'bg-red-50 border-red-200 text-red-700';
  if (h === 'Watch') return 'bg-amber-50 border-amber-200 text-amber-700';
  return 'bg-emerald-50 border-emerald-200 text-emerald-700';
}

function nowTimestamp(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(
    d.getMinutes()
  )}`;
}

export function TaskMonitorModal({
  task,
  currentUser,
  employees = [],
  settings,
  onClose,
  onEditTask,
  onSaveTask,
  onAppendProgressNote,
  onRecordPaymentForTask,
}: TaskMonitorModalProps) {
  const [activeTab, setActiveTab] = useState<MonitorTab>('analytics');
  const [savingBrief, setSavingBrief] = useState(false);

  // Editable project brief / governance state
  const [briefNotes, setBriefNotes] = useState(task.notes || '');
  const [nextDecisionDraft, setNextDecisionDraft] = useState(task.nextDecision || '');
  const [assigneeDraft, setAssigneeDraft] = useState(task.assignee || '');
  const [loggedHoursDraft, setLoggedHoursDraft] = useState(String(task.loggedHours || 0));
  const [estimatedHoursDraft, setEstimatedHoursDraft] = useState(String(task.estimatedHours || 0));

  // Stage builder inside monitor
  const [stageTitle, setStageTitle] = useState('');
  const [stageDue, setStageDue] = useState('');
  const [stageFee, setStageFee] = useState('');
  const [stageNotes, setStageNotes] = useState('');

  // Progress & Management Decision logs
  const [progressNoteDraft, setProgressNoteDraft] = useState('');
  const [decisionText, setDecisionText] = useState('');
  const [decisionImpact, setDecisionImpact] = useState('');

  // Action Checklist
  const [actionItemTitle, setActionItemTitle] = useState('');
  const [actionItemOwner, setActionItemOwner] = useState('');

  useEffect(() => {
    setBriefNotes(task.notes || '');
    setNextDecisionDraft(task.nextDecision || '');
    setAssigneeDraft(task.assignee || '');
    setLoggedHoursDraft(String(task.loggedHours || 0));
    setEstimatedHoursDraft(String(task.estimatedHours || 0));
  }, [
    task.id,
    task.notes,
    task.nextDecision,
    task.assignee,
    task.loggedHours,
    task.estimatedHours,
  ]);

  const analysis = useMemo(() => analyzeTaskHealth(task), [task]);
  const financialData = useMemo(() => buildTaskFinancialChartData(task), [task]);
  const stageChartData = useMemo(() => buildTaskStageChartData(task), [task]);

  const stages = task.stages || [];
  const checklist = task.actionItems || [];
  const decisionNotes = task.decisionNotes || [];
  const progressNotes = task.progressNotes || [];
  const todayIso = getTodayISO();

  const handleQuickStatusChange = async (nextStatus: TaskStatus) => {
    await onSaveTask({ ...task, status: nextStatus });
  };

  const handleHealthChange = async (value: string) => {
    await onSaveTask({
      ...task,
      healthOverride: value === 'AUTO' ? undefined : (value as ProjectHealth),
    });
  };

  const handleSaveGovernanceBrief = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingBrief(true);
    try {
      await onSaveTask({
        ...task,
        notes: briefNotes,
        nextDecision: nextDecisionDraft,
        assignee: assigneeDraft,
        estimatedHours: parseFloat(estimatedHoursDraft) || 0,
        loggedHours: parseFloat(loggedHoursDraft) || 0,
      });
    } finally {
      setSavingBrief(false);
    }
  };

  const handleStageStatusChange = async (stageId: string, nextStatus: TaskStage['status']) => {
    const nextStages = stages.map((st) => (st.id === stageId ? { ...st, status: nextStatus } : st));
    await onSaveTask({ ...task, stages: nextStages });
  };

  const handleAddStage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stageTitle.trim()) return;
    const nextStages: TaskStage[] = [
      ...stages,
      {
        id: `STG-${Date.now().toString(36).toUpperCase()}`,
        title: stageTitle.trim(),
        status: 'Pending',
        dueDate: stageDue || undefined,
        milestoneFee: parseFloat(stageFee) || undefined,
        notes: stageNotes.trim() || undefined,
      },
    ];
    await onSaveTask({ ...task, stages: nextStages });
    setStageTitle('');
    setStageDue('');
    setStageFee('');
    setStageNotes('');
  };

  const handleRemoveStage = async (stageId: string) => {
    const nextStages = stages.filter((st) => st.id !== stageId);
    await onSaveTask({ ...task, stages: nextStages });
  };

  const handleAddDecisionNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!decisionText.trim()) return;
    const entry: TaskDecisionNote = {
      id: `DEC-${Date.now().toString(36).toUpperCase()}`,
      timestamp: nowTimestamp(),
      author: currentUser.name,
      decision: decisionText.trim().slice(0, 350),
      impact: decisionImpact.trim().slice(0, 200) || undefined,
    };
    const nextDecisions = [entry, ...decisionNotes].slice(0, 40);
    await onSaveTask({ ...task, decisionNotes: nextDecisions });
    setDecisionText('');
    setDecisionImpact('');
  };

  const handleDeleteDecisionNote = async (id: string) => {
    await onSaveTask({
      ...task,
      decisionNotes: decisionNotes.filter((d) => d.id !== id),
    });
  };

  const handleAddActionItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actionItemTitle.trim()) return;
    const item: TaskActionItem = {
      id: `ACT-${Date.now().toString(36).toUpperCase()}`,
      title: actionItemTitle.trim().slice(0, 180),
      done: false,
      owner: actionItemOwner.trim().slice(0, 80) || undefined,
    };
    await onSaveTask({
      ...task,
      actionItems: [...checklist, item].slice(0, 40),
    });
    setActionItemTitle('');
    setActionItemOwner('');
  };

  const handleToggleActionItem = async (id: string) => {
    await onSaveTask({
      ...task,
      actionItems: checklist.map((it) => (it.id === id ? { ...it, done: !it.done } : it)),
    });
  };

  const handleRemoveActionItem = async (id: string) => {
    await onSaveTask({
      ...task,
      actionItems: checklist.filter((it) => it.id !== id),
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="monitor-modal-title"
      className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px] flex items-center justify-center p-2 sm:p-4"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Top Executive Header */}
        <div className="relative px-4 sm:px-6 py-4 pr-12 lg:pr-6 bg-white border-b border-red-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[11px] font-bold text-brand-700">{task.id}</span>
              <span className="text-slate-300">·</span>
              <span className="text-xs font-semibold text-slate-700">{task.brand}</span>
              <span className="text-slate-300">·</span>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-bold ${healthSurfaceClass(
                  analysis.computedHealth
                )}`}
              >
                {analysis.computedHealth}
              </span>
            </div>
            <h3
              id="monitor-modal-title"
              className="text-base sm:text-lg font-bold text-slate-900 mt-0.5 truncate"
            >
              {task.title}
            </h3>
            <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>Client: <strong className="text-slate-700">{task.client}</strong></span>
              <span>Lead: <strong className="text-slate-700">{task.assignee || task.creatorName}</strong></span>
              <span className="font-mono tabular-nums">
                {task.startDate ? `${task.startDate} → ` : 'Due '}
                {task.deadline}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <label htmlFor="monitor-status-select" className="sr-only">
                Project status
              </label>
              <select
                id="monitor-status-select"
                value={task.status}
                onChange={(e) => void handleQuickStatusChange(e.target.value as TaskStatus)}
                className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:outline-none focus:border-brand-600 cursor-pointer"
              >
                {TASK_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    Status: {st}
                  </option>
                ))}
              </select>

              <label htmlFor="monitor-health-select" className="sr-only">
                Project health
              </label>
              <select
                id="monitor-health-select"
                value={task.healthOverride || 'AUTO'}
                onChange={(e) => void handleHealthChange(e.target.value)}
                className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:outline-none focus:border-brand-600 cursor-pointer"
              >
                <option value="AUTO">Health: Auto ({analysis.computedHealth})</option>
                {HEALTH_OPTIONS.map((h) => (
                  <option key={h} value={h}>
                    Health: {h}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => void exportProjectBriefToPDF(task, settings)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-50 border border-red-200 hover:bg-brand-600 hover:text-white text-brand-700 text-xs font-semibold transition-colors cursor-pointer"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>Brief PDF</span>
            </button>

            <button
              type="button"
              onClick={() => onEditTask(task)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:border-brand-300 text-slate-700 hover:text-brand-700 text-xs font-semibold cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>Edit</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close stage monitor"
              className="absolute right-3 top-3.5 lg:static p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 4-Metric Executive Summary Bar */}
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 border-b border-slate-200 bg-slate-50/60 shrink-0">
          <div className="px-4 py-3">
            <div className="text-[11px] font-medium text-slate-500">Execution Progress</div>
            <div className="flex items-baseline justify-between gap-2 mt-0.5">
              <span className="text-base font-bold font-mono tabular-nums text-slate-900">
                {Math.round(task.stageProgress)}%
              </span>
              <span className="text-[11px] font-mono text-slate-500">
                {analysis.completedStages}/{stages.length} stages
              </span>
            </div>
            <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden mt-1.5">
              <div
                className="h-full bg-brand-600 rounded-full transition-all"
                style={{ width: `${Math.min(100, task.stageProgress)}%` }}
              />
            </div>
          </div>

          <div className="px-4 py-3">
            <div className="text-[11px] font-medium text-slate-500">Schedule Burn &amp; Pace</div>
            <div className="flex items-baseline justify-between gap-2 mt-0.5">
              <span
                className={`text-base font-bold font-mono tabular-nums ${
                  task.status !== 'Completed' && task.daysLeft < 0
                    ? 'text-red-600'
                    : task.daysLeft <= 5 && task.status !== 'Completed'
                    ? 'text-amber-600'
                    : 'text-slate-900'
                }`}
              >
                {task.status === 'Completed'
                  ? 'Delivered'
                  : task.daysLeft < 0
                  ? `${Math.abs(task.daysLeft)}d overdue`
                  : `${task.daysLeft}d left`}
              </span>
              <span className="text-[11px] font-mono tabular-nums text-slate-500">
                {analysis.scheduleBurnPct}% time used
              </span>
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              Pace delta:{' '}
              <span
                className={`font-mono font-semibold ${
                  analysis.progressGap >= 0 ? 'text-emerald-600' : 'text-amber-600'
                }`}
              >
                {analysis.progressGap >= 0 ? `+${analysis.progressGap}% ahead` : `${analysis.progressGap}% behind`}
              </span>
            </div>
          </div>

          <div className="px-4 py-3">
            <div className="text-[11px] font-medium text-slate-500">Contract Fee &amp; Collected</div>
            <div className="flex items-baseline justify-between gap-2 mt-0.5">
              <span className="text-sm sm:text-base font-bold font-mono tabular-nums text-emerald-700 whitespace-nowrap">
                {formatLKR(task.amountPaid)}
              </span>
              <span className="text-[11px] font-mono tabular-nums text-slate-500 whitespace-nowrap">
                {Math.round(task.paymentProgress)}%
              </span>
            </div>
            <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-1 whitespace-nowrap truncate">
              of {formatLKR(task.fee)} agreed
            </div>
          </div>

          <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-slate-500">Receivable Balance</div>
              <div
                className={`text-sm sm:text-base font-bold font-mono tabular-nums whitespace-nowrap mt-0.5 ${
                  task.balanceDue > 0 ? 'text-red-600' : 'text-emerald-600'
                }`}
              >
                {formatLKR(task.balanceDue)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {checklist.length > 0
                  ? `Checklist ${analysis.checklistDone}/${analysis.checklistTotal}`
                  : `${progressNotes.length} notes · ${decisionNotes.length} decisions`}
              </div>
            </div>
            {task.balanceDue > 0 && (
              <button
                type="button"
                onClick={() => onRecordPaymentForTask(task)}
                className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer shrink-0 flex items-center gap-1"
              >
                <CreditCard className="w-3 h-3" />
                <span>Collect</span>
              </button>
            )}
          </div>
        </div>

        {/* Navigation Tabs */}
        <div
          role="tablist"
          aria-label="Project intelligence sections"
          className="px-4 sm:px-6 border-b border-slate-200 bg-white flex items-center gap-1 overflow-x-auto shrink-0"
        >
          {[
            { id: 'analytics' as const, label: 'Charts, Brief & Decisions', icon: BarChart3 },
            { id: 'stages' as const, label: `Stages & Milestones (${stages.length})`, icon: Layers },
            {
              id: 'decisions' as const,
              label: `Decision & Progress Log (${decisionNotes.length + progressNotes.length})`,
              icon: MessageSquarePlus,
            },
            {
              id: 'checklist' as const,
              label: `Action Checklist (${analysis.checklistDone}/${analysis.checklistTotal})`,
              icon: ListChecks,
            },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-3 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'border-brand-600 text-brand-700'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Scrollable Workspace Content */}
        <div className="flex-1 overflow-y-auto custom-scrollbar p-4 sm:p-6 space-y-6 bg-slate-50/40">
          {activeTab === 'analytics' && (
            <>
              {/* Executive Charts Grid */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {/* Chart 1: Contract Fee, Collections & Milestone Allocation */}
                <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <div>
                      <h4 className="text-xs sm:text-sm font-bold text-slate-900">
                        Project Financials &amp; Collection Breakdown
                      </h4>
                      <p className="text-[11px] text-slate-500">
                        Agreed contract fee vs. cash collected, balance due &amp; planned stage value
                      </p>
                    </div>
                    <span className="font-mono text-xs font-bold text-emerald-700 tabular-nums">
                      {Math.round(task.paymentProgress)}% Paid
                    </span>
                  </div>
                  <div className="h-56 w-full min-h-[215px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={financialData} margin={{ top: 10, right: 8, left: 0, bottom: 8 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                        <XAxis
                          dataKey="metric"
                          interval={0}
                          height={30}
                          tick={{ fontSize: 10, fill: '#475569' }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <YAxis
                          tick={{ fontSize: 11, fill: '#64748b' }}
                          axisLine={false}
                          tickLine={false}
                          tickFormatter={(v) => `${Math.round(Number(v) / 1000)}k`}
                        />
                        <Tooltip
                          formatter={(value) => formatLKR(Number(value) || 0)}
                          contentStyle={{
                            backgroundColor: '#ffffff',
                            border: '1px solid #fecaca',
                            borderRadius: '8px',
                            fontSize: '12px',
                          }}
                        />
                        <Bar dataKey="amount" name="Amount (LKR)" radius={[6, 6, 0, 0]} maxBarSize={46}>
                          {financialData.map((entry, idx) => (
                            <Cell key={`fin-${idx}`} fill={entry.fill} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </section>

                {/* Chart 2: Stage-by-Stage Execution & Milestone Progress */}
                <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <div>
                      <h4 className="text-xs sm:text-sm font-bold text-slate-900">
                        Stage Execution Velocity (%)
                      </h4>
                      <p className="text-[11px] text-slate-500">
                        Completion % across defined milestones (100% Done · 50% In Progress · 0% Pending)
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('stages')}
                      className="text-[11px] font-semibold text-brand-600 hover:underline cursor-pointer shrink-0"
                    >
                      Edit Stages →
                    </button>
                  </div>
                  <div className="h-56 w-full min-h-[215px]">
                    {stageChartData.length === 0 ? (
                      <div className="h-full flex flex-col items-center justify-center text-center gap-2 border border-dashed border-slate-200 rounded-lg p-4">
                        <p className="text-xs text-slate-500">
                          No milestone stages configured yet. Add stages to visualize velocity and billing milestones.
                        </p>
                        <button
                          type="button"
                          onClick={() => setActiveTab('stages')}
                          className="px-3 py-1.5 rounded-lg bg-brand-600 text-white text-xs font-semibold cursor-pointer"
                        >
                          Add First Milestone Stage
                        </button>
                      </div>
                    ) : (
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={stageChartData}
                          margin={{ top: 10, right: 8, left: 0, bottom: 8 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                          <XAxis
                            dataKey="axisLabel"
                            interval={0}
                            height={30}
                            tick={{ fontSize: 10.5, fill: '#475569' }}
                            axisLine={false}
                            tickLine={false}
                          />
                          <YAxis
                            domain={[0, 100]}
                            tick={{ fontSize: 11, fill: '#64748b' }}
                            axisLine={false}
                            tickLine={false}
                            tickFormatter={(v) => `${v}%`}
                          />
                          <Tooltip
                            labelFormatter={(_label, payload) =>
                              (payload?.[0]?.payload?.name as string) || String(_label || '')
                            }
                            formatter={(val, _name, item) => [
                              `${val}% (${item?.payload?.status || ''})`,
                              item?.payload?.milestoneFee
                                ? `Milestone: ${formatLKR(item.payload.milestoneFee)}`
                                : 'Stage Completion',
                            ]}
                            contentStyle={{
                              backgroundColor: '#ffffff',
                              border: '1px solid #fecaca',
                              borderRadius: '8px',
                              fontSize: '12px',
                            }}
                          />
                          <Bar dataKey="progressPct" name="Completion %" radius={[6, 6, 0, 0]} maxBarSize={42}>
                            {stageChartData.map((entry, idx) => (
                              <Cell
                                key={`stg-${idx}`}
                                fill={
                                  entry.isOverdue
                                    ? '#ed1c24'
                                    : entry.progressPct === 100
                                    ? '#16a34a'
                                    : entry.progressPct === 50
                                    ? '#d97706'
                                    : '#cbd5e1'
                                }
                              />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    )}
                  </div>
                </section>
              </div>

              {/* Visual Milestone Timeline Strip */}
              <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-slate-900">
                    <GitCommitHorizontal className="w-4 h-4 text-brand-600" />
                    <span>Milestone Schedule &amp; Delivery Runway</span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-500">
                    Start {task.startDate || '—'} · Target {task.deadline} ({analysis.totalDays}d span)
                  </div>
                </div>

                {stages.length === 0 ? (
                  <div className="text-xs text-slate-500 py-2">
                    Define stages in the <strong className="text-slate-700">Stages &amp; Milestones</strong> tab to map the delivery sequence.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                    {stages.map((st, idx) => {
                      const isOverdue =
                        st.status !== 'Completed' && st.dueDate && st.dueDate.slice(0, 10) < todayIso;
                      return (
                        <div
                          key={st.id}
                          className={`p-3 rounded-lg border text-xs ${
                            isOverdue
                              ? 'bg-red-50/70 border-red-200'
                              : st.status === 'Completed'
                              ? 'bg-emerald-50/50 border-emerald-200'
                              : st.status === 'In Progress'
                              ? 'bg-amber-50/50 border-amber-200'
                              : 'bg-slate-50 border-slate-200'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1 text-[11px] font-mono">
                            <span className="font-bold text-slate-500">Stage {idx + 1}</span>
                            <span
                              className={`font-semibold ${
                                isOverdue
                                  ? 'text-red-700'
                                  : st.status === 'Completed'
                                  ? 'text-emerald-700'
                                  : st.status === 'In Progress'
                                  ? 'text-amber-700'
                                  : 'text-slate-500'
                              }`}
                            >
                              {isOverdue ? 'Overdue' : st.status}
                            </span>
                          </div>
                          <div className="font-semibold text-slate-900 mt-1 truncate" title={st.title}>
                            {st.title}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500 mt-1 flex items-center justify-between">
                            <span>{st.dueDate || 'No date'}</span>
                            {st.milestoneFee ? (
                              <span className="font-semibold text-slate-700">
                                {formatLKR(st.milestoneFee)}
                              </span>
                            ) : null}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Decision Support + Editable Notes & Next Decision */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {/* Automated Decision Intelligence */}
                <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-3">
                  <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-slate-900">
                    <Sparkles className="w-4 h-4 text-brand-600" />
                    <span>Executive Decision Support &amp; Alerts</span>
                  </div>
                  <div className="space-y-2.5">
                    {analysis.recommendations.map((rec) => (
                      <div
                        key={rec.id}
                        className={`p-3 rounded-lg border text-xs space-y-1.5 ${
                          rec.severity === 'critical'
                            ? 'bg-red-50 border-red-200'
                            : rec.severity === 'warning'
                            ? 'bg-amber-50 border-amber-200'
                            : rec.severity === 'success'
                            ? 'bg-emerald-50 border-emerald-200'
                            : 'bg-slate-50 border-slate-200'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="font-bold text-slate-900 flex items-center gap-1.5">
                            {rec.severity === 'critical' ? (
                              <ShieldAlert className="w-3.5 h-3.5 text-red-600 shrink-0" />
                            ) : rec.severity === 'warning' ? (
                              <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                            ) : (
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            )}
                            <span>{rec.title}</span>
                          </div>
                          {rec.actionType === 'collect_payment' && (
                            <button
                              type="button"
                              onClick={() => onRecordPaymentForTask(task)}
                              className="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer shrink-0"
                            >
                              Record Payment
                            </button>
                          )}
                          {rec.actionType === 'add_stages' && (
                            <button
                              type="button"
                              onClick={() => setActiveTab('stages')}
                              className="px-2 py-1 rounded bg-brand-600 hover:bg-brand-700 text-white text-[11px] font-semibold cursor-pointer shrink-0"
                            >
                              Add Stages
                            </button>
                          )}
                          {rec.actionType === 'advance_status' && (
                            <button
                              type="button"
                              onClick={() => void handleQuickStatusChange('Review')}
                              className="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer shrink-0"
                            >
                              Move to Review
                            </button>
                          )}
                          {rec.actionType === 'log_decision' && (
                            <button
                              type="button"
                              onClick={() => setActiveTab('decisions')}
                              className="px-2 py-1 rounded bg-brand-600 hover:bg-brand-700 text-white text-[11px] font-semibold cursor-pointer shrink-0"
                            >
                              Log Decision
                            </button>
                          )}
                        </div>
                        <p className="text-slate-600 leading-relaxed">{rec.detail}</p>
                      </div>
                    ))}
                  </div>
                </section>

                {/* Editable Project Notes, Scope Brief & Next Decision */}
                <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
                  <form onSubmit={handleSaveGovernanceBrief} className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-xs sm:text-sm font-bold text-slate-900">
                        Project Brief, Notes &amp; Next Decision
                      </h4>
                      <button
                        type="submit"
                        disabled={savingBrief}
                        className="px-3 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                      >
                        {savingBrief ? 'Saving...' : 'Save Brief'}
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div className="sm:col-span-1">
                        <label
                          htmlFor="brief-assignee"
                          className="block text-[11px] font-semibold text-slate-600 mb-1"
                        >
                          Lead Assignee
                        </label>
                        <div className="relative">
                          <UserCheck
                            className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2 pointer-events-none"
                            aria-hidden="true"
                          />
                          <input
                            id="brief-assignee"
                            list="monitor-employee-list"
                            type="text"
                            value={assigneeDraft}
                            onChange={(e) => setAssigneeDraft(e.target.value)}
                            placeholder={task.creatorName}
                            className="w-full bg-slate-50 border border-slate-200 rounded-lg pl-8 pr-2.5 py-1.5 text-xs text-slate-900 focus:outline-none focus:border-brand-600"
                          />
                          <datalist id="monitor-employee-list">
                            {employees.map((emp) => (
                              <option key={emp.id} value={emp.name} />
                            ))}
                          </datalist>
                        </div>
                      </div>
                      <div>
                        <label
                          htmlFor="brief-est-hrs"
                          className="block text-[11px] font-semibold text-slate-600 mb-1"
                        >
                          Budgeted Hours
                        </label>
                        <input
                          id="brief-est-hrs"
                          type="number"
                          min="0"
                          step="0.5"
                          value={estimatedHoursDraft}
                          onChange={(e) => setEstimatedHoursDraft(e.target.value)}
                          className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-900 focus:outline-none focus:border-brand-600"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="brief-log-hrs"
                          className="block text-[11px] font-semibold text-slate-600 mb-1"
                        >
                          Logged Hours
                        </label>
                        <input
                          id="brief-log-hrs"
                          type="number"
                          min="0"
                          step="0.5"
                          value={loggedHoursDraft}
                          onChange={(e) => setLoggedHoursDraft(e.target.value)}
                          className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-900 focus:outline-none focus:border-brand-600"
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="brief-next-decision"
                        className="block text-[11px] font-semibold text-slate-600 mb-1"
                      >
                        Immediate Next Management Decision / Action
                      </label>
                      <input
                        id="brief-next-decision"
                        type="text"
                        value={nextDecisionDraft}
                        onChange={(e) => setNextDecisionDraft(e.target.value)}
                        placeholder="e.g. Approve Phase 2 scope change & collect 30% milestone invoice"
                        className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-brand-600"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="brief-notes"
                        className="block text-[11px] font-semibold text-slate-600 mb-1"
                      >
                        Deliverable Scope &amp; Project Notes
                      </label>
                      <textarea
                        id="brief-notes"
                        rows={4}
                        value={briefNotes}
                        onChange={(e) => setBriefNotes(e.target.value)}
                        placeholder="Record key deliverables, technical scope boundaries, client commitments, or risks..."
                        className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-brand-600"
                      />
                    </div>
                  </form>
                </section>
              </div>
            </>
          )}

          {activeTab === 'stages' && (
            <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <h4 className="text-sm font-bold text-slate-900">
                    Execution Stages &amp; Milestone Billing ({Math.round(task.stageProgress)}% Complete)
                  </h4>
                  <p className="text-xs text-slate-500">
                    Allocated Milestone Fees:{' '}
                    <span className="font-mono font-semibold text-slate-800">
                      {formatLKR(analysis.allocatedMilestoneFees)}
                    </span>{' '}
                    of{' '}
                    <span className="font-mono font-semibold text-slate-800">{formatLKR(task.fee)}</span>
                    {analysis.unallocatedFee > 0 && (
                      <span className="text-amber-600 font-mono">
                        {' '}
                        ({formatLKR(analysis.unallocatedFee)} unallocated)
                      </span>
                    )}
                  </p>
                </div>
              </div>

              <div className="space-y-2.5">
                {stages.map((st, idx) => {
                  const isOverdue =
                    st.status !== 'Completed' && st.dueDate && st.dueDate.slice(0, 10) < todayIso;
                  return (
                    <div
                      key={st.id}
                      className={`p-3.5 rounded-lg border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        isOverdue ? 'bg-red-50/40 border-red-200' : 'bg-slate-50/70 border-slate-200'
                      }`}
                    >
                      <div className="flex items-start gap-2.5 min-w-0 flex-1">
                        <CheckCircle2
                          className={`w-4 h-4 mt-0.5 shrink-0 ${
                            st.status === 'Completed'
                              ? 'text-emerald-600'
                              : st.status === 'In Progress'
                              ? 'text-amber-500'
                              : 'text-slate-300'
                          }`}
                        />
                        <div className="min-w-0">
                          <div
                            className={`text-xs font-bold ${
                              st.status === 'Completed' ? 'line-through text-slate-400' : 'text-slate-900'
                            }`}
                          >
                            {idx + 1}. {st.title}
                          </div>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] font-mono text-slate-500 mt-0.5">
                            <span>Target: {st.dueDate || 'Unscheduled'}</span>
                            {isOverdue && <span className="text-red-600 font-bold">Overdue</span>}
                            {st.milestoneFee ? (
                              <span className="text-slate-700 font-semibold">
                                Milestone Fee: {formatLKR(st.milestoneFee)}
                              </span>
                            ) : null}
                          </div>
                          {st.notes && <div className="text-[11px] text-slate-600 mt-1">{st.notes}</div>}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <select
                          aria-label={`Status for stage ${st.title}`}
                          value={st.status}
                          onChange={(e) =>
                            void handleStageStatusChange(st.id, e.target.value as TaskStage['status'])
                          }
                          className={`rounded-md border px-2 py-1 text-[11px] font-semibold cursor-pointer focus:outline-none ${
                            st.status === 'Completed'
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                              : st.status === 'In Progress'
                              ? 'bg-amber-50 border-amber-200 text-amber-700'
                              : 'bg-white border-slate-200 text-slate-700'
                          }`}
                        >
                          <option value="Pending">Pending</option>
                          <option value="In Progress">In Progress</option>
                          <option value="Completed">Completed</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => void handleRemoveStage(st.id)}
                          aria-label={`Remove stage ${st.title}`}
                          className="p-1.5 rounded text-slate-400 hover:text-red-600 hover:bg-white cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
                {stages.length === 0 && (
                  <div className="py-6 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-lg">
                    No stages defined yet. Add milestone stages below.
                  </div>
                )}
              </div>

              <form onSubmit={handleAddStage} className="pt-3 border-t border-slate-200 space-y-2.5">
                <div className="text-xs font-bold text-slate-800">Add New Milestone Stage</div>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <input
                    type="text"
                    required
                    value={stageTitle}
                    onChange={(e) => setStageTitle(e.target.value)}
                    placeholder="Stage / milestone title..."
                    aria-label="New stage title"
                    className="sm:col-span-5 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  />
                  <input
                    type="date"
                    value={stageDue}
                    onChange={(e) => setStageDue(e.target.value)}
                    aria-label="Stage target date"
                    className="sm:col-span-3 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 text-xs text-slate-900"
                  />
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={stageFee}
                    onChange={(e) => setStageFee(e.target.value)}
                    placeholder="Milestone LKR"
                    aria-label="Milestone fee in LKR"
                    className="sm:col-span-2 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 text-xs font-mono text-slate-900"
                  />
                  <button
                    type="submit"
                    className="sm:col-span-2 px-3 py-2 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold cursor-pointer inline-flex items-center justify-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Stage</span>
                  </button>
                </div>
                <input
                  type="text"
                  value={stageNotes}
                  onChange={(e) => setStageNotes(e.target.value)}
                  placeholder="Optional stage deliverable notes or sign-off criteria..."
                  aria-label="Stage notes"
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                />
              </form>
            </section>
          )}

          {activeTab === 'decisions' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* Management Decision Log */}
              <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-3">
                <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-slate-900">
                  <CalendarClock className="w-4 h-4 text-brand-600" />
                  <span>Management Decision Log ({decisionNotes.length})</span>
                </div>
                <form onSubmit={handleAddDecisionNote} className="space-y-2">
                  <input
                    type="text"
                    required
                    value={decisionText}
                    onChange={(e) => setDecisionText(e.target.value)}
                    placeholder="Record strategic or delivery decision made..."
                    aria-label="Management decision"
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  />
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={decisionImpact}
                      onChange={(e) => setDecisionImpact(e.target.value)}
                      placeholder="Impact on budget, scope, or timeline (optional)..."
                      aria-label="Decision impact"
                      className="flex-1 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                    />
                    <button
                      type="submit"
                      className="px-3.5 py-2 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold cursor-pointer shrink-0"
                    >
                      Record Decision
                    </button>
                  </div>
                </form>
                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {decisionNotes.map((dn) => (
                    <div
                      key={dn.id}
                      className="p-3 rounded-lg bg-red-50/35 border border-red-100 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between text-[11px] text-slate-500">
                        <span className="font-semibold text-slate-700">{dn.author}</span>
                        <div className="flex items-center gap-2">
                          <span className="font-mono">{dn.timestamp}</span>
                          <button
                            type="button"
                            onClick={() => void handleDeleteDecisionNote(dn.id)}
                            aria-label="Delete decision note"
                            className="text-slate-400 hover:text-red-600 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                      <p className="font-semibold text-slate-900">{dn.decision}</p>
                      {dn.impact && <p className="text-[11px] text-slate-600">Impact: {dn.impact}</p>}
                    </div>
                  ))}
                  {decisionNotes.length === 0 && (
                    <div className="py-6 text-center text-xs text-slate-400">
                      No formal decisions recorded yet.
                    </div>
                  )}
                </div>
              </section>

              {/* Progress Notes Timeline */}
              <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-3">
                <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-slate-900">
                  <MessageSquarePlus className="w-4 h-4 text-brand-600" />
                  <span>Progress Log &amp; Client Updates ({progressNotes.length})</span>
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={progressNoteDraft}
                    onChange={(e) => setProgressNoteDraft(e.target.value)}
                    placeholder="Record progress update, client call note, or blocker..."
                    aria-label="Progress update note"
                    className="flex-1 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      if (!progressNoteDraft.trim()) return;
                      await onAppendProgressNote(task.id, progressNoteDraft);
                      setProgressNoteDraft('');
                    }}
                    className="px-4 py-2 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold cursor-pointer shrink-0"
                  >
                    Post Note
                  </button>
                </div>

                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {progressNotes.map((pn) => (
                    <div
                      key={pn.id}
                      className="p-3 rounded-lg bg-slate-50 border border-slate-100 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between text-[11px] text-slate-400">
                        <span className="font-semibold text-slate-600">{pn.author}</span>
                        <span className="font-mono flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {pn.timestamp}
                        </span>
                      </div>
                      <p className="text-slate-800">{pn.note}</p>
                    </div>
                  ))}
                  {progressNotes.length === 0 && (
                    <div className="py-6 text-center text-xs text-slate-400">
                      No progress notes posted yet.
                    </div>
                  )}
                </div>
              </section>
            </div>
          )}

          {activeTab === 'checklist' && (
            <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <h4 className="text-sm font-bold text-slate-900">
                    Operational Action Checklist ({analysis.checklistDone}/{analysis.checklistTotal} Done ·{' '}
                    {analysis.checklistPct}%)
                  </h4>
                  <p className="text-xs text-slate-500">
                    Break down stage deliverables into assignable day-to-day execution items.
                  </p>
                </div>
              </div>

              <form onSubmit={handleAddActionItem} className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  required
                  value={actionItemTitle}
                  onChange={(e) => setActionItemTitle(e.target.value)}
                  placeholder="New action item (e.g. Confirm client DNS cutover window)..."
                  aria-label="New action checklist item"
                  className="flex-1 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                />
                <input
                  type="text"
                  value={actionItemOwner}
                  onChange={(e) => setActionItemOwner(e.target.value)}
                  placeholder="Owner (optional)"
                  aria-label="Action item owner"
                  className="sm:w-44 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold cursor-pointer shrink-0 inline-flex items-center justify-center gap-1"
                >
                  <CheckSquare className="w-3.5 h-3.5" />
                  <span>Add Action</span>
                </button>
              </form>

              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
                {checklist.map((item) => (
                  <div
                    key={item.id}
                    className="px-3.5 py-2.5 bg-white hover:bg-slate-50 flex items-center justify-between gap-3 text-xs"
                  >
                    <label className="flex items-center gap-2.5 flex-1 min-w-0 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={item.done}
                        onChange={() => void handleToggleActionItem(item.id)}
                        className="w-4 h-4 accent-brand-600 rounded cursor-pointer"
                      />
                      <span
                        className={`truncate ${
                          item.done ? 'line-through text-slate-400' : 'font-medium text-slate-900'
                        }`}
                      >
                        {item.title}
                      </span>
                    </label>
                    <div className="flex items-center gap-2 shrink-0">
                      {item.owner && (
                        <span className="text-[11px] text-slate-500 font-medium">{item.owner}</span>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleRemoveActionItem(item.id)}
                        aria-label={`Delete action ${item.title}`}
                        className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
                {checklist.length === 0 && (
                  <div className="py-8 text-center text-xs text-slate-400">
                    No action items added yet.
                  </div>
                )}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

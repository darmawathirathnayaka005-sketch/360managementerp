import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  Briefcase,
  CreditCard,
  Download,
  Eye,
  Kanban,
  Pencil,
  Plus,
  Search,
  Table2,
  Trash2,
  X,
} from 'lucide-react';
import type {
  BrandName,
  ClientRecord,
  ComputedTask,
  EmployeeRecord,
  ErpSettings,
  ProjectHealth,
  ServiceTask,
  TaskPriority,
  TaskStage,
  TaskStatus,
  UserProfile,
} from '../../types/erp';
import { TASK_PRIORITIES, TASK_STATUSES } from '../../types/erp';
import { downloadCSV, formatLKR, getTodayISO } from '../../utils/accounting';
import { analyzeTaskHealth, buildPortfolioMetrics } from '../../utils/projectAnalytics';
import { TaskMonitorModal } from '../modals/TaskMonitorModal';

interface TasksViewProps {
  tasks: ComputedTask[];
  clients: ClientRecord[];
  employees?: EmployeeRecord[];
  settings?: ErpSettings;
  allowedBrands: BrandName[];
  currentUser: UserProfile;
  externalCreateSignal: number;
  onSaveTask: (
    input: Omit<ServiceTask, 'id' | 'ownerId' | 'creatorId' | 'creatorName'> & { id?: string }
  ) => Promise<void>;
  onAppendProgressNote: (taskId: string, note: string) => Promise<void>;
  onDeleteTask: (id: string) => void;
  onRecordPaymentForTask: (task: ComputedTask) => void;
}

function healthBadgeStyle(h: ProjectHealth): string {
  if (h === 'At Risk') return 'bg-red-50 border-red-200 text-red-700';
  if (h === 'Watch') return 'bg-amber-50 border-amber-200 text-amber-700';
  return 'bg-emerald-50 border-emerald-200 text-emerald-700';
}

export function TasksView({
  tasks,
  clients,
  employees = [],
  settings,
  allowedBrands,
  currentUser,
  externalCreateSignal,
  onSaveTask,
  onAppendProgressNote,
  onDeleteTask,
  onRecordPaymentForTask,
}: TasksViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | TaskStatus>('ALL');
  const [healthFilter, setHealthFilter] = useState<'ALL' | ProjectHealth>('ALL');
  const [viewMode, setViewMode] = useState<'table' | 'board'>('table');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ComputedTask | null>(null);
  const [monitorTaskId, setMonitorTaskId] = useState<string | null>(null);

  const [brand, setBrand] = useState<BrandName>(allowedBrands[0] || 'Ceynex');
  const [title, setTitle] = useState('');
  const [client, setClient] = useState('');
  const [assignee, setAssignee] = useState('');
  const [startDate, setStartDate] = useState(() => getTodayISO());
  const [deadline, setDeadline] = useState(() => getTodayISO());
  const [status, setStatus] = useState<TaskStatus>('Pending');
  const [priority, setPriority] = useState<TaskPriority>('Medium');
  const [fee, setFee] = useState('');
  const [estimatedHours, setEstimatedHours] = useState('');
  const [nextDecision, setNextDecision] = useState('');
  const [notes, setNotes] = useState('');
  const [stages, setStages] = useState<TaskStage[]>([]);
  const [newStageTitle, setNewStageTitle] = useState('');
  const [newStageDue, setNewStageDue] = useState('');
  const [newStageFee, setNewStageFee] = useState('');

  useEffect(() => {
    if (externalCreateSignal > 0) {
      openCreate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalCreateSignal]);

  const monitoredTask = monitorTaskId ? tasks.find((t) => t.id === monitorTaskId) || null : null;

  const portfolio = useMemo(() => buildPortfolioMetrics(tasks), [tasks]);

  const enrichedTasks = useMemo(
    () =>
      tasks.map((t) => ({
        task: t,
        analysis: analyzeTaskHealth(t),
      })),
    [tasks]
  );

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enrichedTasks.filter(({ task: t, analysis }) => {
      const matchText =
        !q ||
        t.title.toLowerCase().includes(q) ||
        t.client.toLowerCase().includes(q) ||
        t.id.toLowerCase().includes(q) ||
        (t.assignee || '').toLowerCase().includes(q) ||
        (t.nextDecision || '').toLowerCase().includes(q);
      const matchStatus = statusFilter === 'ALL' || t.status === statusFilter;
      const matchHealth = healthFilter === 'ALL' || analysis.computedHealth === healthFilter;
      return matchText && matchStatus && matchHealth;
    });
  }, [enrichedTasks, healthFilter, search, statusFilter]);

  const openCreate = () => {
    setEditing(null);
    setBrand(allowedBrands[0] || 'Ceynex');
    setTitle('');
    setClient('');
    setAssignee(currentUser.name || '');
    setStartDate(getTodayISO());
    setDeadline(getTodayISO());
    setStatus('Pending');
    setPriority('Medium');
    setFee('');
    setEstimatedHours('');
    setNextDecision('');
    setNotes('');
    setStages([
      { id: `STG-${Date.now().toString(36)}-1`, title: 'Discovery & Onboarding', status: 'Pending' },
      { id: `STG-${Date.now().toString(36)}-2`, title: 'Execution & Review', status: 'Pending' },
    ]);
    setNewStageTitle('');
    setNewStageDue('');
    setNewStageFee('');
    setModalOpen(true);
  };

  const openEdit = (t: ComputedTask) => {
    setEditing(t);
    setBrand(t.brand);
    setTitle(t.title);
    setClient(t.client);
    setAssignee(t.assignee || '');
    setStartDate(t.startDate || getTodayISO());
    setDeadline(t.deadline);
    setStatus(t.status);
    setPriority(t.priority || 'Medium');
    setFee(String(t.fee));
    setEstimatedHours(t.estimatedHours ? String(t.estimatedHours) : '');
    setNextDecision(t.nextDecision || '');
    setNotes(t.notes || '');
    setStages(t.stages || []);
    setNewStageTitle('');
    setNewStageDue('');
    setNewStageFee('');
    setModalOpen(true);
  };

  const handleAddStageInForm = () => {
    if (!newStageTitle.trim()) return;
    setStages((prev) => [
      ...prev,
      {
        id: `STG-${Date.now().toString(36).toUpperCase()}`,
        title: newStageTitle.trim(),
        status: 'Pending',
        dueDate: newStageDue || undefined,
        milestoneFee: parseFloat(newStageFee) || undefined,
      },
    ]);
    setNewStageTitle('');
    setNewStageDue('');
    setNewStageFee('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !client.trim()) return;
    await onSaveTask({
      id: editing?.id,
      brand,
      title,
      client,
      assignee,
      startDate,
      deadline,
      status,
      priority,
      fee: parseFloat(fee) || 0,
      estimatedHours: parseFloat(estimatedHours) || 0,
      loggedHours: editing?.loggedHours,
      nextDecision,
      notes,
      stages,
      progressNotes: editing?.progressNotes,
      actionItems: editing?.actionItems,
      decisionNotes: editing?.decisionNotes,
      healthOverride: editing?.healthOverride,
    });
    setModalOpen(false);
  };

  const handleQuickMoveStatus = async (task: ComputedTask, nextStatus: TaskStatus) => {
    if (task.status === nextStatus) return;
    await onSaveTask({ ...task, status: nextStatus });
  };

  const handleExport = () => {
    downloadCSV(
      [
        'Task ID',
        'Service Title',
        'Brand',
        'Client',
        'Lead Assignee',
        'Health',
        'Priority',
        'Deadline',
        'Days Left',
        'Status',
        'Stage %',
        'Fee (LKR)',
        'Paid (LKR)',
        'Balance Due (LKR)',
        'Next Decision',
      ],
      filteredEntries.map(({ task: t, analysis }) => [
        t.id,
        t.title,
        t.brand,
        t.client,
        t.assignee || t.creatorName,
        analysis.computedHealth,
        t.priority || 'Medium',
        t.deadline,
        t.daysLeft,
        t.status,
        `${Math.round(t.stageProgress)}%`,
        t.fee,
        t.amountPaid,
        t.balanceDue,
        t.nextDecision || '',
      ]),
      '360management_Service_Tasks'
    );
  };

  return (
    <div className="space-y-5">
      {/* Portfolio Intelligence KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between gap-3">
          <div>
            <div className="text-xs font-medium text-slate-500">Active Projects</div>
            <div className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5">
              {portfolio.activeCount}{' '}
              <span className="text-xs font-normal text-slate-400">/ {portfolio.totalTasks} total</span>
            </div>
            <div className="text-[11px] text-emerald-700 font-medium mt-0.5">
              {portfolio.completedCount} delivered
            </div>
          </div>
          <div className="w-9 h-9 rounded-lg bg-red-50 text-brand-600 flex items-center justify-center shrink-0">
            <Briefcase className="w-4 h-4" />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between gap-3">
          <div>
            <div className="text-xs font-medium text-slate-500">Schedule Health</div>
            <div className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5">
              <span className={portfolio.atRiskCount > 0 ? 'text-red-600' : 'text-emerald-600'}>
                {portfolio.atRiskCount} At Risk
              </span>
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              {portfolio.watchCount} Watch · {portfolio.overdueCount} overdue deadline
            </div>
          </div>
          <div className="w-9 h-9 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
            <Activity className="w-4 h-4" />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between gap-3">
          <div className="flex-1 min-w-0">
            <div className="text-xs font-medium text-slate-500">Avg. Stage Completion</div>
            <div className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5">
              {portfolio.avgStageProgress}%
            </div>
            <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden mt-1.5">
              <div
                className="h-full bg-brand-600 rounded-full"
                style={{ width: `${portfolio.avgStageProgress}%` }}
              />
            </div>
          </div>
          <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
            <BarChart3 className="w-4 h-4" />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-medium text-slate-500">Portfolio Fee &amp; Pending</div>
            <div className="text-base sm:text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5 truncate">
              {formatLKR(portfolio.totalFee)}
            </div>
            <div className="text-[11px] font-mono tabular-nums text-red-600 font-semibold mt-0.5">
              Due: {formatLKR(portfolio.totalDue)} ({portfolio.collectionRatePct}% paid)
            </div>
          </div>
          <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
            <CreditCard className="w-4 h-4" />
          </div>
        </div>
      </div>

      {/* Filters, Search & View Mode Controls */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2.5 flex-1 flex-wrap">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" aria-hidden="true" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search project, client, assignee, decision..."
              aria-label="Search service tasks"
              className="w-full bg-slate-50 border border-slate-200 rounded-lg pl-9 pr-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-brand-600"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
            {(['ALL', ...TASK_STATUSES] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  statusFilter === st
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {st === 'ALL' ? 'All' : st}
              </button>
            ))}
          </div>

          <select
            aria-label="Filter by project health"
            value={healthFilter}
            onChange={(e) => setHealthFilter(e.target.value as 'ALL' | ProjectHealth)}
            className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 text-xs font-semibold text-slate-700 focus:outline-none focus:border-brand-600"
          >
            <option value="ALL">All Health</option>
            <option value="At Risk">At Risk Only</option>
            <option value="Watch">Watch Only</option>
            <option value="On Track">On Track Only</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="flex items-center rounded-lg border border-slate-200 p-0.5 bg-slate-50">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                viewMode === 'table' ? 'bg-brand-600 text-white' : 'text-slate-600 hover:text-brand-700'
              }`}
            >
              <Table2 className="w-3.5 h-3.5" />
              <span>Table</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('board')}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                viewMode === 'board' ? 'bg-brand-600 text-white' : 'text-slate-600 hover:text-brand-700'
              }`}
            >
              <Kanban className="w-3.5 h-3.5" />
              <span>Board</span>
            </button>
          </div>

          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create Task</span>
          </button>
        </div>
      </div>

      {/* Kanban Board View */}
      {viewMode === 'board' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {TASK_STATUSES.map((colStatus) => {
            const colItems = filteredEntries.filter(({ task: t }) => t.status === colStatus);
            return (
              <section
                key={colStatus}
                className="bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden"
              >
                <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                  <h3 className="text-xs font-bold text-slate-900">{colStatus}</h3>
                  <span className="font-mono text-[11px] font-bold text-brand-700 bg-red-50 border border-red-200 px-2 py-0.5 rounded">
                    {colItems.length}
                  </span>
                </div>
                <div className="p-3 space-y-3 flex-1 bg-slate-50/30 min-h-[180px]">
                  {colItems.map(({ task: t, analysis }) => (
                    <div
                      key={t.id}
                      className="bg-white border border-slate-200 hover:border-red-200 rounded-lg p-3.5 space-y-2.5 transition-colors"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setMonitorTaskId(t.id)}
                          className="text-xs font-bold text-slate-900 hover:text-brand-600 text-left leading-snug cursor-pointer"
                        >
                          {t.title}
                        </button>
                        <span
                          className={`px-1.5 py-0.5 rounded border text-[10px] font-bold shrink-0 ${healthBadgeStyle(
                            analysis.computedHealth
                          )}`}
                        >
                          {analysis.computedHealth}
                        </span>
                      </div>

                      <div className="text-[11px] text-slate-500">
                        <div className="font-medium text-slate-700 truncate">
                          {t.client} · {t.brand}
                        </div>
                        <div className="font-mono text-[10px] text-slate-400 mt-0.5 flex items-center justify-between">
                          <span>{t.assignee || t.creatorName}</span>
                          <span>Due {t.deadline}</span>
                        </div>
                      </div>

                      <div>
                        <div className="flex items-center justify-between text-[11px] mb-1">
                          <span className="text-slate-500">
                            Stages ({analysis.completedStages}/{(t.stages || []).length})
                          </span>
                          <span className="font-mono font-bold text-slate-800">
                            {Math.round(t.stageProgress)}%
                          </span>
                        </div>
                        <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-brand-600 rounded-full"
                            style={{ width: `${t.stageProgress}%` }}
                          />
                        </div>
                      </div>

                      {t.nextDecision && (
                        <div className="text-[11px] text-slate-600 bg-slate-50 border border-slate-100 rounded px-2 py-1.5 line-clamp-2">
                          Next: {t.nextDecision}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1.5 border-t border-slate-100">
                        <span className="font-mono text-[11px] font-bold tabular-nums text-slate-900 whitespace-nowrap">
                          {t.balanceDue > 0 ? (
                            <span className="text-red-600">Due {formatLKR(t.balanceDue)}</span>
                          ) : (
                            <span className="text-emerald-600">Paid</span>
                          )}
                        </span>
                        <div className="flex items-center gap-1.5 ml-auto">
                          <select
                            aria-label={`Change status for ${t.title}`}
                            value={t.status}
                            onChange={(e) =>
                              void handleQuickMoveStatus(t, e.target.value as TaskStatus)
                            }
                            className="bg-slate-50 border border-slate-200 rounded px-1.5 py-1 text-[10px] font-semibold text-slate-700 cursor-pointer"
                          >
                            {TASK_STATUSES.map((st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => setMonitorTaskId(t.id)}
                            className="px-2 py-1 rounded bg-red-50 hover:bg-brand-600 text-brand-700 hover:text-white text-[10px] font-bold cursor-pointer transition-colors whitespace-nowrap"
                          >
                            Stages
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                  {colItems.length === 0 && (
                    <div className="py-8 text-center text-[11px] text-slate-400">
                      No tasks in {colStatus}
                    </div>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      ) : (
        /* Table View */
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4 font-semibold">Project &amp; Timeline</th>
                  <th className="py-3 px-4 font-semibold">Client, Brand &amp; Lead</th>
                  <th className="py-3 px-4 font-semibold">Stages &amp; Progress</th>
                  <th className="py-3 px-4 font-semibold">Billing Progress</th>
                  <th className="py-3 px-4 font-semibold">Status &amp; Health</th>
                  <th className="py-3 px-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredEntries.map(({ task: t, analysis }) => {
                  const canModify =
                    currentUser.role === 'admin' ||
                    currentUser.uid === t.creatorId ||
                    currentUser.brandAccess.includes('All Brands');
                  const stageList = t.stages || [];
                  const completedCount = analysis.completedStages;

                  return (
                    <tr key={t.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 max-w-xs">
                        <button
                          type="button"
                          onClick={() => setMonitorTaskId(t.id)}
                          className="font-semibold text-slate-900 hover:text-brand-600 text-left cursor-pointer"
                        >
                          {t.title}
                        </button>
                        <div className="text-[11px] font-mono text-slate-400 mt-0.5 flex flex-wrap items-center gap-1.5">
                          <span>
                            {t.id} · Due {t.deadline}
                          </span>
                          {t.status !== 'Completed' && (
                            <span
                              className={`font-semibold ${
                                t.daysLeft < 0
                                  ? 'text-red-600'
                                  : t.daysLeft <= 5
                                  ? 'text-amber-600'
                                  : 'text-slate-400'
                              }`}
                            >
                              ({t.daysLeft < 0 ? `${Math.abs(t.daysLeft)}d overdue` : `${t.daysLeft}d left`})
                            </span>
                          )}
                        </div>
                        {t.nextDecision && (
                          <div className="text-[11px] text-slate-500 truncate mt-0.5">
                            Next: {t.nextDecision}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{t.client}</div>
                        <div className="text-[11px] text-slate-500">
                          {t.brand} · Lead: {t.assignee || t.creatorName}
                        </div>
                      </td>
                      <td className="py-3 px-4 min-w-[165px]">
                        <div className="flex items-center justify-between text-[11px] mb-1">
                          <span className="text-slate-600 font-medium">
                            {stageList.length > 0 ? `${completedCount}/${stageList.length} stages` : 'Overall'}
                          </span>
                          <span className="font-mono font-semibold text-slate-700">
                            {Math.round(t.stageProgress)}%
                          </span>
                        </div>
                        <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-brand-600 rounded-full transition-all"
                            style={{ width: `${t.stageProgress}%` }}
                          />
                        </div>
                        <div className="text-[10px] text-slate-400 mt-1">
                          {(t.progressNotes || []).length} notes · {(t.decisionNotes || []).length} decisions
                        </div>
                      </td>
                      <td className="py-3 px-4 min-w-[180px]">
                        <div className="flex items-center justify-between text-[11px] mb-1">
                          <span className="font-mono tabular-nums text-emerald-600 font-semibold">
                            Paid {formatLKR(t.amountPaid)}
                          </span>
                          <span className="font-mono tabular-nums text-slate-500">
                            {formatLKR(t.fee)}
                          </span>
                        </div>
                        <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-emerald-600 rounded-full"
                            style={{ width: `${t.paymentProgress}%` }}
                          />
                        </div>
                        {t.balanceDue > 0 && (
                          <div className="text-[11px] font-mono tabular-nums text-red-600 mt-1">
                            Due: {formatLKR(t.balanceDue)}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`font-semibold ${
                              t.status === 'Completed'
                                ? 'text-emerald-600'
                                : t.status === 'Review'
                                ? 'text-amber-600'
                                : 'text-slate-800'
                            }`}
                          >
                            {t.status}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded border text-[10px] font-bold ${healthBadgeStyle(
                              analysis.computedHealth
                            )}`}
                          >
                            {analysis.computedHealth}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          {t.priority || 'Medium'} Priority
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setMonitorTaskId(t.id)}
                          title="Open Executive Stages, Analytics & Decision Monitor"
                          aria-label={`Monitor stages for ${t.title}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-50 border border-red-200 text-brand-700 hover:bg-brand-600 hover:text-white font-semibold text-[11px] mr-1.5 cursor-pointer transition-colors"
                        >
                          <Eye className="w-3 h-3" />
                          <span>Stages &amp; Analytics</span>
                        </button>
                        {t.balanceDue > 0 && (
                          <button
                            type="button"
                            onClick={() => onRecordPaymentForTask(t)}
                            title="Record Payment for Task"
                            aria-label={`Record payment for ${t.title}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 font-semibold text-[11px] hover:bg-emerald-100 mr-1.5 cursor-pointer"
                          >
                            <CreditCard className="w-3 h-3" />
                            Pay
                          </button>
                        )}
                        {canModify && (
                          <>
                            <button
                              type="button"
                              onClick={() => openEdit(t)}
                              aria-label={`Edit task ${t.title}`}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-brand-600 hover:bg-slate-100 mr-1 cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteTask(t.id)}
                              aria-label={`Delete task ${t.title}`}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-red-600 hover:bg-slate-100 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {filteredEntries.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-slate-400">
                      No service tasks found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Executive Stages, Graphs, Notes & Decision Monitor Modal */}
      {monitoredTask && (
        <TaskMonitorModal
          task={monitoredTask}
          currentUser={currentUser}
          employees={employees}
          settings={settings}
          onClose={() => setMonitorTaskId(null)}
          onEditTask={(t) => {
            setMonitorTaskId(null);
            openEdit(t);
          }}
          onSaveTask={onSaveTask}
          onAppendProgressNote={onAppendProgressNote}
          onRecordPaymentForTask={onRecordPaymentForTask}
        />
      )}

      {/* Create / Edit Task Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="task-modal-title"
          className="fixed inset-0 z-50 bg-slate-900/35 backdrop-blur-[1px] flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-xl overflow-hidden max-h-[92vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 id="task-modal-title" className="text-sm font-bold text-slate-900">
                {editing ? 'Edit Service Task' : 'Create New Service Task'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close task form"
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label htmlFor="taskBrandInput" className="block text-xs font-semibold text-slate-600 mb-1">
                    Target Brand
                  </label>
                  <select
                    id="taskBrandInput"
                    value={brand}
                    onChange={(e) => setBrand(e.target.value as BrandName)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-brand-600"
                  >
                    {allowedBrands.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="taskPriorityInput" className="block text-xs font-semibold text-slate-600 mb-1">
                    Priority
                  </label>
                  <select
                    id="taskPriorityInput"
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as TaskPriority)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-brand-600"
                  >
                    {TASK_PRIORITIES.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="taskAssigneeInput" className="block text-xs font-semibold text-slate-600 mb-1">
                    Lead Assignee
                  </label>
                  <input
                    id="taskAssigneeInput"
                    list="task-employee-datalist"
                    type="text"
                    value={assignee}
                    onChange={(e) => setAssignee(e.target.value)}
                    placeholder="Project lead name"
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-brand-600"
                  />
                  <datalist id="task-employee-datalist">
                    {employees.map((emp) => (
                      <option key={emp.id} value={emp.name} />
                    ))}
                  </datalist>
                </div>
              </div>

              <div>
                <label htmlFor="taskTitleInput" className="block text-xs font-semibold text-slate-600 mb-1">
                  Service Task / Project Title
                </label>
                <input
                  id="taskTitleInput"
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Corporate Website & ERP Deployment"
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-brand-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label htmlFor="taskClientInput" className="block text-xs font-semibold text-slate-600 mb-1">
                    Client Name
                  </label>
                  <input
                    id="taskClientInput"
                    list="erp-client-datalist"
                    type="text"
                    required
                    value={client}
                    onChange={(e) => setClient(e.target.value)}
                    placeholder="Select or type client"
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-brand-600"
                  />
                  <datalist id="erp-client-datalist">
                    {clients.map((c) => (
                      <option key={c.id} value={c.name} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label htmlFor="taskStartInput" className="block text-xs font-semibold text-slate-600 mb-1">
                    Start Date
                  </label>
                  <input
                    id="taskStartInput"
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-brand-600"
                  />
                </div>
                <div>
                  <label htmlFor="taskDeadlineInput" className="block text-xs font-semibold text-slate-600 mb-1">
                    Deadline Date
                  </label>
                  <input
                    id="taskDeadlineInput"
                    type="date"
                    required
                    value={deadline}
                    onChange={(e) => setDeadline(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-brand-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label htmlFor="taskStatusInput" className="block text-xs font-semibold text-slate-600 mb-1">
                    Service Status
                  </label>
                  <select
                    id="taskStatusInput"
                    value={status}
                    onChange={(e) => setStatus(e.target.value as TaskStatus)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-brand-600"
                  >
                    {TASK_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="taskFeeInput" className="block text-xs font-semibold text-slate-600 mb-1">
                    Agreed Fee (LKR)
                  </label>
                  <input
                    id="taskFeeInput"
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={fee}
                    onChange={(e) => setFee(e.target.value)}
                    placeholder="0.00"
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-mono text-slate-900 focus:outline-none focus:border-brand-600"
                  />
                </div>
                <div>
                  <label htmlFor="taskHoursInput" className="block text-xs font-semibold text-slate-600 mb-1">
                    Est. Effort Hours
                  </label>
                  <input
                    id="taskHoursInput"
                    type="number"
                    step="0.5"
                    min="0"
                    value={estimatedHours}
                    onChange={(e) => setEstimatedHours(e.target.value)}
                    placeholder="0"
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-mono text-slate-900 focus:outline-none focus:border-brand-600"
                  />
                </div>
              </div>

              {/* Stages Builder */}
              <div className="space-y-2 pt-2 border-t border-slate-100">
                <label htmlFor="taskNewStage" className="block text-xs font-semibold text-slate-600">
                  Stages &amp; Milestones ({stages.length})
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <input
                    id="taskNewStage"
                    type="text"
                    value={newStageTitle}
                    onChange={(e) => setNewStageTitle(e.target.value)}
                    placeholder="Stage title..."
                    className="sm:col-span-5 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-900"
                  />
                  <input
                    type="date"
                    value={newStageDue}
                    onChange={(e) => setNewStageDue(e.target.value)}
                    className="sm:col-span-3 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 text-xs text-slate-900"
                  />
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={newStageFee}
                    onChange={(e) => setNewStageFee(e.target.value)}
                    placeholder="Fee LKR"
                    className="sm:col-span-2 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 text-xs font-mono text-slate-900"
                  />
                  <button
                    type="button"
                    onClick={handleAddStageInForm}
                    className="sm:col-span-2 px-3 py-1.5 rounded-lg bg-slate-200 hover:bg-slate-300 text-xs font-semibold text-slate-800 cursor-pointer"
                  >
                    Add
                  </button>
                </div>
                <div className="space-y-1.5 max-h-32 overflow-y-auto">
                  {stages.map((st, idx) => (
                    <div
                      key={st.id}
                      className="flex items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs"
                    >
                      <span className="truncate">
                        <span className="font-mono text-slate-400 mr-1.5">{idx + 1}.</span>
                        {st.title}
                        {st.dueDate ? ` · ${st.dueDate}` : ''}
                        {st.milestoneFee ? ` · ${formatLKR(st.milestoneFee)}` : ''}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setStages((prev) => prev.filter((item) => item.id !== st.id))
                        }
                        className="text-slate-400 hover:text-red-500 cursor-pointer"
                        aria-label={`Remove stage ${st.title}`}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor="taskNextDecisionInput" className="block text-xs font-semibold text-slate-600 mb-1">
                  Next Management Decision / Action (Optional)
                </label>
                <input
                  id="taskNextDecisionInput"
                  type="text"
                  value={nextDecision}
                  onChange={(e) => setNextDecision(e.target.value)}
                  placeholder="e.g. Client sign-off on design mockup before build phase"
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-brand-600"
                />
              </div>

              <div>
                <label htmlFor="taskNotesInput" className="block text-xs font-semibold text-slate-600 mb-1">
                  Deliverable Notes &amp; Scope Brief (Optional)
                </label>
                <textarea
                  id="taskNotesInput"
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-brand-600"
                />
              </div>

              <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg text-xs font-semibold bg-slate-100 text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-lg text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white cursor-pointer"
                >
                  Save Task
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

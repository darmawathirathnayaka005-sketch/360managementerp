import { useState } from 'react';
import { Download, Layers, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import type {
  AccountingLinkSettings,
  BrandName,
  ClientRecord,
  ComputedTask,
  SaleRecord,
  ServiceTask,
  TaskStage,
} from '../../types/erp';
import { computeClientBalanceSummary, downloadCSV, formatLKR, getTodayISO } from '../../utils/accounting';

interface ClientsViewProps {
  clients: ClientRecord[];
  tasks: ComputedTask[];
  sales: SaleRecord[];
  allowedBrands: BrandName[];
  accountingLinks?: AccountingLinkSettings;
  onSaveClient: (input: Omit<ClientRecord, 'id' | 'ownerId'> & { id?: string }) => Promise<string | null>;
  onDeleteClient: (id: string) => void;
  onCreateTask: (
    input: Omit<ServiceTask, 'id' | 'ownerId' | 'creatorId' | 'creatorName'> & { id?: string }
  ) => Promise<void>;
}

export function ClientsView({
  clients,
  tasks,
  sales,
  allowedBrands,
  accountingLinks,
  onSaveClient,
  onDeleteClient,
  onCreateTask,
}: ClientsViewProps) {
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ClientRecord | null>(null);

  const [brand, setBrand] = useState<BrandName>(allowedBrands[0] || 'Ceynex');
  const [name, setName] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [brn, setBrn] = useState('');
  const [paymentTermsDays, setPaymentTermsDays] = useState('14');
  const [notes, setNotes] = useState('');

  // Optional initial service task & stages when onboarding a new client
  const [launchTask, setLaunchTask] = useState(false);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDeadline, setTaskDeadline] = useState(() => getTodayISO());
  const [taskFee, setTaskFee] = useState('');
  const [stageInput, setStageInput] = useState('');
  const [stages, setStages] = useState<TaskStage[]>([
    { id: 'STG-INIT-1', title: 'Kickoff & Requirements', status: 'In Progress' },
    { id: 'STG-INIT-2', title: 'Implementation & Delivery', status: 'Pending' },
  ]);

  const filtered = clients.filter((c) => {
    const q = search.toLowerCase();
    return (
      c.name.toLowerCase().includes(q) ||
      (c.contactPerson || '').toLowerCase().includes(q) ||
      (c.email || '').toLowerCase().includes(q) ||
      c.brand.toLowerCase().includes(q)
    );
  });

  const openCreate = () => {
    setEditing(null);
    setBrand(allowedBrands[0] || 'Ceynex');
    setName('');
    setContactPerson('');
    setEmail('');
    setPhone('');
    setAddress('');
    setBrn('');
    setPaymentTermsDays('14');
    setNotes('');
    setLaunchTask(false);
    setTaskTitle('');
    setTaskDeadline(getTodayISO());
    setTaskFee('');
    setStageInput('');
    setStages([
      { id: 'STG-INIT-1', title: 'Kickoff & Requirements', status: 'In Progress' },
      { id: 'STG-INIT-2', title: 'Implementation & Delivery', status: 'Pending' },
    ]);
    setModalOpen(true);
  };

  const openEdit = (c: ClientRecord) => {
    setEditing(c);
    setBrand(c.brand);
    setName(c.name);
    setContactPerson(c.contactPerson || '');
    setEmail(c.email || '');
    setPhone(c.phone || '');
    setAddress(c.address || '');
    setBrn(c.brn || '');
    setPaymentTermsDays(String(c.paymentTermsDays ?? 14));
    setNotes(c.notes || '');
    setLaunchTask(false);
    setModalOpen(true);
  };

  const addStage = () => {
    if (!stageInput.trim()) return;
    setStages((prev) => [
      ...prev,
      {
        id: `STG-${Date.now().toString(36).toUpperCase()}`,
        title: stageInput.trim(),
        status: 'Pending',
      },
    ]);
    setStageInput('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const savedId = await onSaveClient({
      id: editing?.id,
      brand,
      name,
      contactPerson,
      email,
      phone,
      address,
      brn,
      paymentTermsDays: parseInt(paymentTermsDays, 10) || 14,
      notes,
    });

    if (savedId && !editing && launchTask && taskTitle.trim()) {
      await onCreateTask({
        brand,
        title: taskTitle.trim(),
        client: name.trim(),
        status: 'In Progress',
        priority: 'Medium',
        startDate: getTodayISO(),
        deadline: taskDeadline || getTodayISO(),
        fee: parseFloat(taskFee) || 0,
        notes: notes || '',
        stages,
      });
    }
    setModalOpen(false);
  };

  const handleExport = () => {
    downloadCSV(
      [
        'Client ID',
        'Client Name',
        'Brand',
        'Contact Person',
        'Email',
        'Phone',
        'BRN',
        'Cash Received',
        'Receivable Due',
        'Client Advances Held',
      ],
      filtered.map((c) => {
        const sum = computeClientBalanceSummary(c.name, tasks, sales, accountingLinks);
        return [
          c.id,
          c.name,
          c.brand,
          c.contactPerson,
          c.email,
          c.phone,
          c.brn,
          sum.totalCashReceived,
          sum.receivableDue,
          sum.advancesHeld,
        ];
      }),
      '360management_Clients'
    );
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" aria-hidden="true" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search clients, contacts, emails..."
            aria-label="Search clients"
            className="w-full bg-slate-50 border border-slate-200 rounded-lg pl-9 pr-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-brand-600"
          />
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Client
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-3 px-4 font-semibold">Client &amp; BRN</th>
                <th className="py-3 px-4 font-semibold">Primary Brand</th>
                <th className="py-3 px-4 font-semibold">Contact Details</th>
                <th className="py-3 px-4 font-semibold text-right">Cash Received</th>
                <th className="py-3 px-4 font-semibold text-right">
                  Advances Held ({accountingLinks?.clientAdvanceAccountCode || '2050'})
                </th>
                <th className="py-3 px-4 font-semibold text-right">
                  Receivable Due (A/R {accountingLinks?.arAccountCode || '1100'})
                </th>
                <th className="py-3 px-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((c) => {
                const summary = computeClientBalanceSummary(c.name, tasks, sales, accountingLinks);

                return (
                  <tr key={c.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{c.name}</div>
                      <div className="text-[11px] font-mono text-slate-400">
                        {c.id}
                        {c.brn ? ` · BRN ${c.brn}` : ''}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-700">
                      <div>{c.brand}</div>
                      <div className="text-[11px] text-slate-400">
                        Net {c.paymentTermsDays ?? 14} days
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="text-slate-800">
                        {c.contactPerson || '—'}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {[c.email, c.phone].filter(Boolean).join(' · ') || 'No contact info'}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-emerald-600">
                      {formatLKR(summary.totalCashReceived)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold">
                      <span
                        className={
                          summary.advancesHeld > 0
                            ? 'text-blue-600'
                            : 'text-slate-400'
                        }
                      >
                        {formatLKR(summary.advancesHeld)}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold">
                      <span
                        className={
                          summary.receivableDue > 0
                            ? 'text-red-600'
                            : 'text-slate-400'
                        }
                      >
                        {formatLKR(summary.receivableDue)}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openEdit(c)}
                        aria-label={`Edit client ${c.name}`}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-brand-600 hover:bg-slate-100 cursor-pointer mr-1"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteClient(c.id)}
                        aria-label={`Delete client ${c.name}`}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-red-600 hover:bg-slate-100 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    No clients match your search. Click &ldquo;Add Client&rdquo; to create one.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="client-modal-title"
          className="fixed inset-0 z-50 bg-slate-900/35 backdrop-blur-[1px] flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-xl overflow-hidden max-h-[90vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 id="client-modal-title" className="text-sm font-bold text-slate-900">
                {editing ? 'Edit Client Profile' : 'Add New Client'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close client form"
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="cliName" className="block text-xs font-semibold text-slate-600 mb-1">
                    Company / Client Name
                  </label>
                  <input
                    id="cliName"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Serendib Logistics (Pvt) Ltd"
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-brand-600"
                  />
                </div>
                <div>
                  <label htmlFor="cliBrand" className="block text-xs font-semibold text-slate-600 mb-1">
                    Primary Brand
                  </label>
                  <select
                    id="cliBrand"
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
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label htmlFor="cliContact" className="block text-xs font-semibold text-slate-600 mb-1">
                    Contact Person
                  </label>
                  <input
                    id="cliContact"
                    type="text"
                    value={contactPerson}
                    onChange={(e) => setContactPerson(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-brand-600"
                  />
                </div>
                <div>
                  <label htmlFor="cliBrn" className="block text-xs font-semibold text-slate-600 mb-1">
                    BRN / NIC
                  </label>
                  <input
                    id="cliBrn"
                    type="text"
                    value={brn}
                    onChange={(e) => setBrn(e.target.value)}
                    placeholder="PV00..."
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-brand-600"
                  />
                </div>
                <div>
                  <label htmlFor="cliTerms" className="block text-xs font-semibold text-slate-600 mb-1">
                    Credit Terms (Days)
                  </label>
                  <input
                    id="cliTerms"
                    type="number"
                    min="0"
                    max="365"
                    value={paymentTermsDays}
                    onChange={(e) => setPaymentTermsDays(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-mono text-slate-900 focus:outline-none focus:border-brand-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="cliEmail" className="block text-xs font-semibold text-slate-600 mb-1">
                    Email
                  </label>
                  <input
                    id="cliEmail"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-brand-600"
                  />
                </div>
                <div>
                  <label htmlFor="cliPhone" className="block text-xs font-semibold text-slate-600 mb-1">
                    Phone
                  </label>
                  <input
                    id="cliPhone"
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+94 77 ..."
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-brand-600"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="cliAddress" className="block text-xs font-semibold text-slate-600 mb-1">
                  Billing Address
                </label>
                <input
                  id="cliAddress"
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-brand-600"
                />
              </div>

              {!editing && (
                <div className="pt-3 border-t border-slate-200 space-y-3">
                  <label className="flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={launchTask}
                      onChange={(e) => setLaunchTask(e.target.checked)}
                      className="w-4 h-4 accent-brand-600"
                    />
                    <Layers className="w-3.5 h-3.5 text-brand-600" />
                    <span>Launch Initial Service Task &amp; Stages for this Client</span>
                  </label>

                  {launchTask && (
                    <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="sm:col-span-2">
                          <label htmlFor="cliTaskTitle" className="block text-[11px] font-semibold text-slate-500 mb-1">
                            Service Engagement Title
                          </label>
                          <input
                            id="cliTaskTitle"
                            type="text"
                            required={launchTask}
                            value={taskTitle}
                            onChange={(e) => setTaskTitle(e.target.value)}
                            placeholder="e.g. Company Registration & Tax Setup"
                            className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-900"
                          />
                        </div>
                        <div>
                          <label htmlFor="cliTaskFee" className="block text-[11px] font-semibold text-slate-500 mb-1">
                            Agreed Fee (LKR)
                          </label>
                          <input
                            id="cliTaskFee"
                            type="number"
                            min="0"
                            step="0.01"
                            value={taskFee}
                            onChange={(e) => setTaskFee(e.target.value)}
                            placeholder="0.00"
                            className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-900"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label htmlFor="cliTaskDeadline" className="block text-[11px] font-semibold text-slate-500 mb-1">
                            Target Deadline
                          </label>
                          <input
                            id="cliTaskDeadline"
                            type="date"
                            value={taskDeadline}
                            onChange={(e) => setTaskDeadline(e.target.value)}
                            className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-900"
                          />
                        </div>
                        <div>
                          <label htmlFor="cliStageAdd" className="block text-[11px] font-semibold text-slate-500 mb-1">
                            Add Stage / Milestone
                          </label>
                          <div className="flex gap-1.5">
                            <input
                              id="cliStageAdd"
                              type="text"
                              value={stageInput}
                              onChange={(e) => setStageInput(e.target.value)}
                              placeholder="Stage name..."
                              className="flex-1 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-900"
                            />
                            <button
                              type="button"
                              onClick={addStage}
                              className="px-2.5 py-1.5 rounded-lg bg-slate-200 text-xs font-semibold text-slate-800 cursor-pointer"
                            >
                              Add
                            </button>
                          </div>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <div className="text-[11px] font-semibold text-slate-500">
                          Planned Stages ({stages.length})
                        </div>
                        {stages.map((st, idx) => (
                          <div
                            key={st.id}
                            className="flex items-center justify-between gap-2 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs"
                          >
                            <span className="truncate">
                              <span className="font-mono text-slate-400 mr-1.5">{idx + 1}.</span>
                              {st.title}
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
                  )}
                </div>
              )}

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
                  Save Client
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

import { useState } from 'react';
import { Download, Layers, Pencil, Plus, RotateCcw, Search, Trash2, X } from 'lucide-react';
import type { BrandName, ComputedLedger, JournalEntry, SplitAllocationLine } from '../../types/erp';
import { downloadCSV, formatLKR, getTodayISO, validateBalancedSplits } from '../../utils/accounting';
import { SplitLinesEditor } from '../SplitLinesEditor';

interface JournalsViewProps {
  journals: JournalEntry[];
  ledgers: ComputedLedger[];
  allowedBrands: BrandName[];
  onSaveJournal: (
    input: Omit<JournalEntry, 'id' | 'ownerId' | 'creatorName'> & { id?: string }
  ) => Promise<void>;
  onDeleteJournal: (id: string) => void;
}

export function JournalsView({
  journals,
  ledgers,
  allowedBrands,
  onSaveJournal,
  onDeleteJournal,
}: JournalsViewProps) {
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<JournalEntry | null>(null);

  const [date, setDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [brand, setBrand] = useState<BrandName>(allowedBrands[0] || 'BizFin corporate');
  const [description, setDescription] = useState('');
  const [drLedger, setDrLedger] = useState(ledgers[0]?.code || '1010');
  const [crLedger, setCrLedger] = useState(ledgers[1]?.code || '3000');
  const [amount, setAmount] = useState('');
  const [splitMode, setSplitMode] = useState(false);
  const [splitLines, setSplitLines] = useState<SplitAllocationLine[]>([]);
  const [formError, setFormError] = useState<string | null>(null);

  const filtered = journals.filter((j) => {
    const q = search.toLowerCase();
    return (
      j.id.toLowerCase().includes(q) ||
      j.description.toLowerCase().includes(q) ||
      j.brand.toLowerCase().includes(q) ||
      j.drLedger.toLowerCase().includes(q) ||
      j.crLedger.toLowerCase().includes(q)
    );
  });

  const openCreate = () => {
    setEditing(null);
    setDate(new Date().toISOString().split('T')[0]);
    setBrand(allowedBrands[0] || 'BizFin corporate');
    setDescription('');
    setDrLedger(ledgers.find((l) => l.code === '6010')?.code || ledgers[0]?.code || '');
    setCrLedger(ledgers.find((l) => l.code === '2100')?.code || ledgers[1]?.code || '');
    setAmount('');
    setSplitMode(false);
    setSplitLines([]);
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (j: JournalEntry) => {
    setEditing(j);
    setDate(j.date);
    setBrand(j.brand);
    setDescription(j.description);
    setDrLedger(j.drLedger);
    setCrLedger(j.crLedger);
    setAmount(String(j.amount));
    const hasSplits = Boolean(j.splitLines && j.splitLines.length >= 2);
    setSplitMode(hasSplits);
    setSplitLines(hasSplits ? j.splitLines! : []);
    setFormError(null);
    setModalOpen(true);
  };

  const toggleSplitMode = (enabled: boolean) => {
    setSplitMode(enabled);
    setFormError(null);
    if (enabled && splitLines.length < 2) {
      const amt = parseFloat(amount) || 0;
      setSplitLines([
        { ledgerCode: drLedger || '6010', side: 'DR', amount: amt },
        { ledgerCode: crLedger || '2100', side: 'CR', amount: amt },
      ]);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!description.trim()) {
      setFormError('Enter a narration or description.');
      return;
    }

    if (splitMode) {
      const check = validateBalancedSplits(splitLines);
      if (!check.isBalanced) {
        setFormError(
          `Split journal must balance (DR ${formatLKR(check.totalDr)} vs CR ${formatLKR(check.totalCr)}).`
        );
        return;
      }
      const firstDr = splitLines.find((l) => l.side === 'DR')?.ledgerCode || drLedger;
      const firstCr = splitLines.find((l) => l.side === 'CR')?.ledgerCode || crLedger;
      await onSaveJournal({
        id: editing?.id,
        date,
        brand,
        description,
        drLedger: firstDr,
        crLedger: firstCr,
        amount: check.totalDr,
        splitLines,
      });
      setModalOpen(false);
      return;
    }

    if (drLedger === crLedger) {
      setFormError('Debit and Credit ledgers must be different accounts.');
      return;
    }
    const numeric = parseFloat(amount);
    if (!Number.isFinite(numeric) || numeric <= 0) {
      setFormError('Enter a valid description and positive amount.');
      return;
    }
    await onSaveJournal({
      id: editing?.id,
      date,
      brand,
      description,
      drLedger,
      crLedger,
      amount: numeric,
      splitLines: undefined,
    });
    setModalOpen(false);
  };

  const openReverse = (j: JournalEntry) => {
    setEditing(null);
    setDate(getTodayISO());
    setBrand(j.brand);
    setDescription(`Reversal of ${j.id}: ${j.description}`.slice(0, 240));
    setDrLedger(j.crLedger);
    setCrLedger(j.drLedger);
    setAmount(String(j.amount));
    if (j.splitLines && j.splitLines.length > 0) {
      setSplitMode(true);
      setSplitLines(
        j.splitLines.map((ln) => ({
          ...ln,
          side: ln.side === 'DR' ? 'CR' : 'DR',
          memo: ln.memo ? `Reversal: ${ln.memo}` : `Reversal of ${j.id}`,
        }))
      );
    } else {
      setSplitMode(false);
      setSplitLines([]);
    }
    setFormError(null);
    setModalOpen(true);
  };

  const handleExport = () => {
    downloadCSV(
      ['Journal Ref', 'Date', 'Brand', 'Description', 'Debit Ledger', 'Credit Ledger', 'Amount (LKR)', 'Posted By'],
      filtered.map((j) => [j.id, j.date, j.brand, j.description, j.drLedger, j.crLedger, j.amount, j.creatorName]),
      '360management_General_Journals'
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
            placeholder="Search journal entries, ledgers..."
            aria-label="Search journal entries"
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
            New Journal Entry
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-3 px-4 font-semibold">Ref &amp; Date</th>
                <th className="py-3 px-4 font-semibold">Description &amp; Brand</th>
                <th className="py-3 px-4 font-semibold">Debit Ledger (DR)</th>
                <th className="py-3 px-4 font-semibold">Credit Ledger (CR)</th>
                <th className="py-3 px-4 font-semibold text-right">Amount (LKR)</th>
                <th className="py-3 px-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((j) => {
                const drName = ledgers.find((l) => l.code === j.drLedger)?.name || j.drLedger;
                const crName = ledgers.find((l) => l.code === j.crLedger)?.name || j.crLedger;
                return (
                  <tr key={j.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4">
                      <div className="font-mono font-semibold text-slate-900">{j.id}</div>
                      <div className="text-[11px] font-mono text-slate-400">{j.date}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{j.description}</div>
                      <div className="text-[11px] text-slate-500">
                        {j.brand} · By {j.creatorName}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-800">
                      {j.splitLines && j.splitLines.length > 0 ? (
                        <div className="space-y-0.5 text-[11px]">
                          {j.splitLines
                            .filter((l) => l.side === 'DR')
                            .map((l, idx) => (
                              <div key={idx}>
                                <span className="font-mono text-slate-400 mr-1">{l.ledgerCode}</span>
                                <span>{formatLKR(l.amount)}</span>
                              </div>
                            ))}
                        </div>
                      ) : (
                        <>
                          <span className="font-mono text-slate-400 mr-1.5">{j.drLedger}</span>
                          {drName}
                        </>
                      )}
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-800">
                      {j.splitLines && j.splitLines.length > 0 ? (
                        <div className="space-y-0.5 text-[11px]">
                          {j.splitLines
                            .filter((l) => l.side === 'CR')
                            .map((l, idx) => (
                              <div key={idx}>
                                <span className="font-mono text-slate-400 mr-1">{l.ledgerCode}</span>
                                <span>{formatLKR(l.amount)}</span>
                              </div>
                            ))}
                        </div>
                      ) : (
                        <>
                          <span className="font-mono text-slate-400 mr-1.5">{j.crLedger}</span>
                          {crName}
                        </>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-slate-900">
                      {formatLKR(j.amount)}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openReverse(j)}
                        aria-label={`Reverse journal ${j.id}`}
                        title="Create Reversing (Contra) Entry"
                        className="p-1.5 rounded-lg text-slate-500 hover:text-amber-700 hover:bg-amber-50 mr-1 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openEdit(j)}
                        aria-label={`Edit journal ${j.id}`}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-brand-600 hover:bg-slate-100 mr-1 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteJournal(j.id)}
                        aria-label={`Delete journal ${j.id}`}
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
                  <td colSpan={6} className="py-10 text-center text-slate-400">
                    No manual journal entries recorded yet.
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
          aria-labelledby="journal-modal-title"
          className="fixed inset-0 z-50 bg-slate-900/35 backdrop-blur-[1px] flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 id="journal-modal-title" className="text-sm font-bold text-slate-900">
                {editing ? 'Edit Journal Entry' : 'Post General Journal Entry'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close journal form"
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              {formError && (
                <div role="alert" className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="jrnDate" className="block text-xs font-semibold text-slate-600 mb-1">
                    Date
                  </label>
                  <input
                    id="jrnDate"
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="jrnBrand" className="block text-xs font-semibold text-slate-600 mb-1">
                    Brand
                  </label>
                  <select
                    id="jrnBrand"
                    value={brand}
                    onChange={(e) => setBrand(e.target.value as BrandName)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  >
                    {allowedBrands.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="jrnDesc" className="block text-xs font-semibold text-slate-600 mb-1">
                  Narration / Description
                </label>
                <input
                  id="jrnDesc"
                  type="text"
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="e.g. Monthly EPF/ETF Statutory Accrual"
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                />
              </div>

              <div className="flex items-center justify-between rounded-lg bg-slate-100 px-3 py-2 border border-slate-200">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                  <Layers className="w-3.5 h-3.5 text-brand-600" />
                  <span>Journal Allocation Mode</span>
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-brand-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={splitMode}
                    onChange={(e) => toggleSplitMode(e.target.checked)}
                    className="w-4 h-4 accent-brand-600"
                  />
                  <span>Split Across Multiple Accounts</span>
                </label>
              </div>

              {!splitMode ? (
                <>
                  <div>
                    <label htmlFor="jrnAmount" className="block text-xs font-semibold text-slate-600 mb-1">
                      Amount (LKR)
                    </label>
                    <input
                      id="jrnAmount"
                      type="number"
                      step="0.01"
                      min="0.01"
                      required
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      placeholder="0.00"
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-mono text-slate-900"
                    />
                  </div>

                  <div>
                    <label htmlFor="jrnDr" className="block text-xs font-semibold text-slate-600 mb-1">
                      Debit Account (DR)
                    </label>
                    <select
                      id="jrnDr"
                      required
                      value={drLedger}
                      onChange={(e) => setDrLedger(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                    >
                      {ledgers.map((l) => (
                        <option key={l.code} value={l.code}>
                          {l.code} — {l.name} ({l.category})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="jrnCr" className="block text-xs font-semibold text-slate-600 mb-1">
                      Credit Account (CR)
                    </label>
                    <select
                      id="jrnCr"
                      required
                      value={crLedger}
                      onChange={(e) => setCrLedger(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                    >
                      {ledgers.map((l) => (
                        <option key={l.code} value={l.code}>
                          {l.code} — {l.name} ({l.category})
                        </option>
                      ))}
                    </select>
                  </div>
                </>
              ) : (
                <SplitLinesEditor lines={splitLines} ledgers={ledgers} onChange={setSplitLines} />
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
                  Post Entry
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

import { useState } from 'react';
import { Download, Pencil, Plus, Trash2, X } from 'lucide-react';
import type { BrandName, BrandScope, ComputedLedger, LedgerAccount, LedgerCategory } from '../../types/erp';
import { downloadCSV, formatLKR } from '../../utils/accounting';

interface LedgersViewProps {
  ledgers: ComputedLedger[];
  allowedBrands: BrandName[];
  onSaveLedger: (input: Omit<LedgerAccount, 'ownerId'> & { originalCode?: string }) => Promise<void>;
  onDeleteLedger: (code: string) => void;
}

const CATEGORIES: LedgerCategory[] = ['Asset', 'Liability', 'Equity', 'Income', 'Expense'];

export function LedgersView({
  ledgers,
  allowedBrands,
  onSaveLedger,
  onDeleteLedger,
}: LedgersViewProps) {
  const [catFilter, setCatFilter] = useState<'ALL' | LedgerCategory>('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ComputedLedger | null>(null);

  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState<LedgerCategory>('Asset');
  const [brand, setBrand] = useState<BrandScope>('All Brands');
  const [openingBalance, setOpeningBalance] = useState('0');
  const [parentCode, setParentCode] = useState('');

  const filtered = ledgers.filter((l) => catFilter === 'ALL' || l.category === catFilter);
  const mainLedgers = filtered.filter((l) => !l.parentCode);
  const orphanSubs = filtered.filter(
    (l) => l.parentCode && !filtered.some((m) => m.code === l.parentCode)
  );

  const openCreate = () => {
    setEditing(null);
    setCode('');
    setName('');
    setCategory('Expense');
    setBrand('All Brands');
    setOpeningBalance('0');
    setParentCode('');
    setModalOpen(true);
  };

  const openEdit = (l: ComputedLedger) => {
    setEditing(l);
    setCode(l.code);
    setName(l.name);
    setCategory(l.category);
    setBrand(l.brand);
    setOpeningBalance(String(l.openingBalance));
    setParentCode(l.parentCode || '');
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim() || !name.trim()) return;
    await onSaveLedger({
      originalCode: editing?.code,
      code: code.trim(),
      name: name.trim(),
      category,
      brand,
      openingBalance: parseFloat(openingBalance) || 0,
      parentCode: parentCode || undefined,
    });
    setModalOpen(false);
  };

  const handleExport = () => {
    downloadCSV(
      ['Code', 'Account Name', 'Category', 'Parent Code', 'Brand', 'Opening Balance', 'Current Balance'],
      filtered.map((l) => [l.code, l.name, l.category, l.parentCode || '', l.brand, l.openingBalance, l.balance]),
      '360management_Chart_of_Accounts'
    );
  };

  const renderRow = (l: ComputedLedger, isSub: boolean) => (
    <tr
      key={l.code}
      className={`${
        isSub ? '' : 'bg-slate-50/60'
      } hover:bg-slate-50`}
    >
      <td className={`py-3 px-4 ${isSub ? 'pl-10' : ''}`}>
        <div className="flex items-center gap-2">
          <span className="font-mono font-bold text-brand-600">{l.code}</span>
          <span className={`${isSub ? 'font-medium' : 'font-bold'} text-slate-900`}>
            {isSub ? `↳ ${l.name}` : l.name}
          </span>
        </div>
        <div className="text-[11px] text-slate-400 mt-0.5">{l.brand}</div>
      </td>
      <td className="py-3 px-4 font-medium text-slate-600">{l.category}</td>
      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-500">
        {formatLKR(l.openingBalance)}
      </td>
      <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-slate-900">
        {formatLKR(l.balance)}
      </td>
      <td className="py-3 px-4 text-right whitespace-nowrap">
        <button
          type="button"
          onClick={() => openEdit(l)}
          aria-label={`Edit ledger ${l.code}`}
          className="p-1.5 rounded-lg text-slate-500 hover:text-brand-600 hover:bg-slate-100 mr-1 cursor-pointer"
        >
          <Pencil className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => onDeleteLedger(l.code)}
          aria-label={`Delete ledger ${l.code}`}
          className="p-1.5 rounded-lg text-slate-500 hover:text-red-600 hover:bg-slate-100 cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </td>
    </tr>
  );

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
          {(['ALL', ...CATEGORIES] as const).map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCatFilter(c)}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                catFilter === c
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {c === 'ALL' ? 'All Accounts' : c}
            </button>
          ))}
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
            Add Ledger
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-3 px-4 font-semibold">Ledger Code &amp; Account Name</th>
                <th className="py-3 px-4 font-semibold">Category</th>
                <th className="py-3 px-4 font-semibold text-right">Opening Balance</th>
                <th className="py-3 px-4 font-semibold text-right">Live Balance (LKR)</th>
                <th className="py-3 px-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {mainLedgers.flatMap((main) => {
                const subs = filtered.filter((l) => l.parentCode === main.code);
                return [renderRow(main, false), ...subs.map((s) => renderRow(s, true))];
              })}
              {orphanSubs.map((s) => renderRow(s, false))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-slate-400">
                    No ledgers in this category.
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
          aria-labelledby="ledger-modal-title"
          className="fixed inset-0 z-50 bg-slate-900/35 backdrop-blur-[1px] flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 id="ledger-modal-title" className="text-sm font-bold text-slate-900">
                {editing ? `Edit Ledger ${editing.code}` : 'Add Chart of Accounts Ledger'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close ledger form"
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="ldgCode" className="block text-xs font-semibold text-slate-600 mb-1">
                    Account Code
                  </label>
                  <input
                    id="ldgCode"
                    type="text"
                    required
                    disabled={Boolean(editing)}
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    placeholder="e.g. 6050"
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-mono text-slate-900 disabled:opacity-60"
                  />
                </div>
                <div>
                  <label htmlFor="ldgCat" className="block text-xs font-semibold text-slate-600 mb-1">
                    Category
                  </label>
                  <select
                    id="ldgCat"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as LedgerCategory)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="ldgName" className="block text-xs font-semibold text-slate-600 mb-1">
                  Account Name
                </label>
                <input
                  id="ldgName"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Nations Trust Bank — LKR"
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                />
              </div>

              <div>
                <label htmlFor="ldgParent" className="block text-xs font-semibold text-slate-600 mb-1">
                  Parent Account (Optional)
                </label>
                <select
                  id="ldgParent"
                  value={parentCode}
                  onChange={(e) => setParentCode(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                >
                  <option value="">-- Main Control Account (No Parent) --</option>
                  {ledgers
                    .filter((l) => !l.parentCode && l.code !== code)
                    .map((l) => (
                      <option key={l.code} value={l.code}>
                        {l.code} — {l.name}
                      </option>
                    ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="ldgBrand" className="block text-xs font-semibold text-slate-600 mb-1">
                    Brand Scope
                  </label>
                  <select
                    id="ldgBrand"
                    value={brand}
                    onChange={(e) => setBrand(e.target.value as BrandScope)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  >
                    <option value="All Brands">All Brands</option>
                    {allowedBrands.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="ldgOpening" className="block text-xs font-semibold text-slate-600 mb-1">
                    Opening Balance (LKR)
                  </label>
                  <input
                    id="ldgOpening"
                    type="number"
                    step="0.01"
                    required
                    value={openingBalance}
                    onChange={(e) => setOpeningBalance(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-mono text-slate-900"
                  />
                </div>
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
                  Save Ledger
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

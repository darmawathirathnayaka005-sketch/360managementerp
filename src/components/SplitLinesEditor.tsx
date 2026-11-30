import { AlertCircle, CheckCircle2, Plus, Trash2 } from 'lucide-react';
import type { ComputedLedger, SplitAllocationLine } from '../types/erp';
import { formatLKR, validateBalancedSplits } from '../utils/accounting';

interface SplitLinesEditorProps {
  lines: SplitAllocationLine[];
  ledgers: ComputedLedger[];
  onChange: (next: SplitAllocationLine[]) => void;
}

export function SplitLinesEditor({ lines, ledgers, onChange }: SplitLinesEditorProps) {
  const status = validateBalancedSplits(lines);

  const updateLine = (idx: number, patch: Partial<SplitAllocationLine>) => {
    onChange(lines.map((line, i) => (i === idx ? { ...line, ...patch } : line)));
  };

  const addLine = () => {
    const defaultSide: 'DR' | 'CR' = status.totalDr > status.totalCr ? 'CR' : 'DR';
    const fallbackLedger =
      defaultSide === 'DR'
        ? ledgers.find((l) => l.code === '1010')?.code || ledgers[0]?.code || '1010'
        : ledgers.find((l) => l.code === '4010')?.code || ledgers[1]?.code || '4010';
    const remaining = Math.abs(status.totalDr - status.totalCr);
    onChange([
      ...lines,
      {
        ledgerCode: fallbackLedger,
        side: defaultSide,
        amount: remaining > 0.01 ? Number(remaining.toFixed(2)) : 0,
        memo: '',
      },
    ]);
  };

  const removeLine = (idx: number) => {
    if (lines.length <= 2) return;
    onChange(lines.filter((_, i) => i !== idx));
  };

  return (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
      <div className="flex items-center justify-between gap-2">
        <div className="text-xs font-bold text-slate-800">
          Multi-Account Split Posting Lines
        </div>
        <button
          type="button"
          onClick={addLine}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-brand-600 hover:bg-brand-700 text-white text-[11px] font-semibold cursor-pointer"
        >
          <Plus className="w-3 h-3" />
          Add Line
        </button>
      </div>

      <div className="space-y-2">
        {lines.map((line, idx) => (
          <div
            key={idx}
            className="grid grid-cols-12 gap-2 items-center bg-white border border-slate-200 rounded-lg p-2"
          >
            <div className="col-span-5">
              <select
                aria-label={`Split line ${idx + 1} ledger`}
                value={line.ledgerCode}
                onChange={(e) => updateLine(idx, { ledgerCode: e.target.value })}
                className="w-full bg-slate-50 border border-slate-200 rounded-md px-2 py-1.5 text-[11px] text-slate-900"
              >
                {ledgers.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.code} — {l.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="col-span-2">
              <select
                aria-label={`Split line ${idx + 1} side`}
                value={line.side}
                onChange={(e) => updateLine(idx, { side: e.target.value as 'DR' | 'CR' })}
                className={`w-full border rounded-md px-2 py-1.5 text-[11px] font-bold ${
                  line.side === 'DR'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                    : 'bg-slate-100 border-slate-200 text-slate-700'
                }`}
              >
                <option value="DR">DR</option>
                <option value="CR">CR</option>
              </select>
            </div>

            <div className="col-span-4">
              <input
                type="number"
                step="0.01"
                min="0"
                aria-label={`Split line ${idx + 1} amount`}
                value={line.amount || ''}
                onChange={(e) =>
                  updateLine(idx, { amount: Math.max(0, parseFloat(e.target.value) || 0) })
                }
                placeholder="0.00"
                className="w-full bg-slate-50 border border-slate-200 rounded-md px-2 py-1.5 text-[11px] font-mono text-right text-slate-900"
              />
            </div>

            <div className="col-span-1 flex justify-end">
              <button
                type="button"
                onClick={() => removeLine(idx)}
                disabled={lines.length <= 2}
                aria-label={`Remove split line ${idx + 1}`}
                className="p-1 rounded text-slate-400 hover:text-red-600 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>

      <div
        className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg text-[11px] font-semibold border ${
          status.isBalanced
            ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
            : 'bg-amber-50 border-amber-200 text-amber-700'
        }`}
      >
        <span className="inline-flex items-center gap-1.5">
          {status.isBalanced ? (
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          )}
          <span>
            {status.isBalanced
              ? 'Balanced Multi-Account Entry'
              : `Unbalanced by ${formatLKR(status.difference)}`}
          </span>
        </span>
        <span className="font-mono tabular-nums">
          DR {formatLKR(status.totalDr)} · CR {formatLKR(status.totalCr)}
        </span>
      </div>
    </div>
  );
}

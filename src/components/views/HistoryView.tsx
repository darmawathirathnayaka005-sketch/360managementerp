import { useState } from 'react';
import { Download, Search } from 'lucide-react';
import type { AuditLog } from '../../types/erp';
import { downloadCSV } from '../../utils/accounting';

interface HistoryViewProps {
  auditHistory: AuditLog[];
}

export function HistoryView({ auditHistory }: HistoryViewProps) {
  const [search, setSearch] = useState('');

  const filtered = auditHistory.filter((h) => {
    const q = search.toLowerCase();
    return (
      h.action.toLowerCase().includes(q) ||
      h.details.toLowerCase().includes(q) ||
      h.brand.toLowerCase().includes(q) ||
      h.userName.toLowerCase().includes(q)
    );
  });

  const handleExport = () => {
    downloadCSV(
      ['Audit ID', 'Timestamp', 'Action', 'Brand', 'Details', 'Performed By'],
      filtered.map((h) => [h.id, h.timestamp, h.action, h.brand, h.details, h.userName]),
      '360management_Audit_History'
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
            placeholder="Search audit events, actions, users..."
            aria-label="Search audit history"
            className="w-full bg-slate-50 border border-slate-200 rounded-lg pl-9 pr-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-brand-600"
          />
        </div>
        <button
          type="button"
          onClick={handleExport}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold cursor-pointer shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          Export Audit CSV
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-3 px-4 font-semibold">Ref &amp; Timestamp</th>
                <th className="py-3 px-4 font-semibold">Action &amp; Details</th>
                <th className="py-3 px-4 font-semibold">Brand</th>
                <th className="py-3 px-4 font-semibold text-right">Performed By</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((h) => (
                <tr key={h.id} className="hover:bg-slate-50">
                  <td className="py-3 px-4 whitespace-nowrap">
                    <div className="font-mono font-semibold text-slate-900">{h.id}</div>
                    <div className="text-[11px] font-mono text-slate-400">{h.timestamp}</div>
                  </td>
                  <td className="py-3 px-4">
                    <div className="font-semibold text-brand-600">{h.action}</div>
                    <div className="text-slate-600 mt-0.5">{h.details}</div>
                  </td>
                  <td className="py-3 px-4 text-slate-600">{h.brand}</td>
                  <td className="py-3 px-4 text-right font-semibold text-slate-900">
                    {h.userName}
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={4} className="py-10 text-center text-slate-400">
                    No audit records found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

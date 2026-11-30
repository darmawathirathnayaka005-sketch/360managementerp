import { useState } from 'react';
import { Download, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import type {
  AccountingLinkSettings,
  BrandName,
  ExpenseRecord,
  VendorRecord,
  VendorType,
} from '../../types/erp';
import { VENDOR_TYPES } from '../../types/erp';
import { computeVendorBalanceSummary, downloadCSV, formatLKR } from '../../utils/accounting';

interface VendorsViewProps {
  vendors: VendorRecord[];
  expenses: ExpenseRecord[];
  allowedBrands: BrandName[];
  accountingLinks?: AccountingLinkSettings;
  onSaveVendor: (input: Omit<VendorRecord, 'id' | 'ownerId'> & { id?: string }) => Promise<void>;
  onDeleteVendor: (id: string) => void;
}

export function VendorsView({
  vendors,
  expenses,
  allowedBrands,
  accountingLinks,
  onSaveVendor,
  onDeleteVendor,
}: VendorsViewProps) {
  const vAdvCode = accountingLinks?.vendorAdvanceAccountCode || '1200';
  const apCode = accountingLinks?.apAccountCode || '2000';
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<VendorRecord | null>(null);

  const [brand, setBrand] = useState<BrandName>(allowedBrands[0] || 'All Brands');
  const [name, setName] = useState('');
  const [vendorType, setVendorType] = useState<VendorType>('Company');
  const [contactPerson, setContactPerson] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [brn, setBrn] = useState('');
  const [bankDetails, setBankDetails] = useState('');
  const [paymentTermsDays, setPaymentTermsDays] = useState('14');

  const filtered = vendors.filter((v) => {
    const q = search.toLowerCase();
    return (
      v.name.toLowerCase().includes(q) ||
      (v.contactPerson || '').toLowerCase().includes(q) ||
      v.vendorType.toLowerCase().includes(q) ||
      v.brand.toLowerCase().includes(q)
    );
  });

  const openCreate = () => {
    setEditing(null);
    setBrand(allowedBrands[0] || 'All Brands');
    setName('');
    setVendorType('Company');
    setContactPerson('');
    setEmail('');
    setPhone('');
    setAddress('');
    setBrn('');
    setBankDetails('');
    setPaymentTermsDays('14');
    setModalOpen(true);
  };

  const openEdit = (v: VendorRecord) => {
    setEditing(v);
    setBrand(v.brand);
    setName(v.name);
    setVendorType(v.vendorType);
    setContactPerson(v.contactPerson || '');
    setEmail(v.email || '');
    setPhone(v.phone || '');
    setAddress(v.address || '');
    setBrn(v.brn || '');
    setBankDetails(v.bankDetails || '');
    setPaymentTermsDays(String(v.paymentTermsDays ?? 14));
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    await onSaveVendor({
      id: editing?.id,
      brand,
      name,
      vendorType,
      contactPerson,
      email,
      phone,
      address,
      brn,
      bankDetails,
      paymentTermsDays: parseInt(paymentTermsDays, 10) || 14,
    });
    setModalOpen(false);
  };

  const handleExport = () => {
    downloadCSV(
      [
        'Vendor ID',
        'Name',
        'Type',
        'Brand',
        'Contact',
        'Email',
        'Phone',
        'Total Paid',
        `Advances Paid (${vAdvCode})`,
        `A/P Payable (${apCode})`,
      ],
      filtered.map((v) => {
        const sum = computeVendorBalanceSummary(v.name, expenses, accountingLinks);
        return [
          v.id,
          v.name,
          v.vendorType,
          v.brand,
          v.contactPerson,
          v.email,
          v.phone,
          sum.totalPaid,
          sum.advancesPaid,
          sum.apPayable,
        ];
      }),
      '360management_Vendors'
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
            placeholder="Search vendors, contractors, landlords..."
            aria-label="Search vendors"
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
            Add Vendor / Supplier
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-3 px-4 font-semibold">Vendor &amp; Category</th>
                <th className="py-3 px-4 font-semibold">Division &amp; Contact</th>
                <th className="py-3 px-4 font-semibold text-right">Total Paid</th>
                <th className="py-3 px-4 font-semibold text-right">Advances Paid ({vAdvCode})</th>
                <th className="py-3 px-4 font-semibold text-right">Payable Due ({apCode})</th>
                <th className="py-3 px-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((v) => {
                const sum = computeVendorBalanceSummary(v.name, expenses, accountingLinks);
                return (
                  <tr key={v.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{v.name}</div>
                      <div className="text-[11px] font-mono text-slate-400">
                        {v.id} · {v.vendorType}
                        {v.brn ? ` · ${v.brn}` : ''}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-700">
                        {v.brand} · {v.contactPerson || '—'}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {[v.email, v.phone].filter(Boolean).join(' · ') || v.bankDetails || 'No contact info'}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-800">
                      {formatLKR(sum.totalPaid)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold">
                      <span
                        className={
                          sum.advancesPaid > 0
                            ? 'text-blue-600'
                            : 'text-slate-400'
                        }
                      >
                        {formatLKR(sum.advancesPaid)}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold">
                      <span
                        className={
                          sum.apPayable > 0
                            ? 'text-red-600'
                            : 'text-slate-400'
                        }
                      >
                        {formatLKR(sum.apPayable)}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openEdit(v)}
                        aria-label={`Edit vendor ${v.name}`}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-brand-600 hover:bg-slate-100 cursor-pointer mr-1"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteVendor(v.id)}
                        aria-label={`Delete vendor ${v.name}`}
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
                    No vendors or service suppliers recorded yet.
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
          aria-labelledby="vendor-modal-title"
          className="fixed inset-0 z-50 bg-slate-900/35 backdrop-blur-[1px] flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg overflow-hidden max-h-[90vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 id="vendor-modal-title" className="text-sm font-bold text-slate-900">
                {editing ? 'Edit Vendor / Service Provider' : 'Add Vendor / Service Provider'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close vendor form"
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="vndName" className="block text-xs font-semibold text-slate-600 mb-1">
                    Vendor / Payee Name
                  </label>
                  <input
                    id="vndName"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Dialog Enterprise"
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="vndType" className="block text-xs font-semibold text-slate-600 mb-1">
                    Supplier Type
                  </label>
                  <select
                    id="vndType"
                    value={vendorType}
                    onChange={(e) => setVendorType(e.target.value as VendorType)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  >
                    {VENDOR_TYPES.map((vt) => (
                      <option key={vt} value={vt}>
                        {vt}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="vndBrand" className="block text-xs font-semibold text-slate-600 mb-1">
                    Primary Brand
                  </label>
                  <select
                    id="vndBrand"
                    value={brand}
                    onChange={(e) => setBrand(e.target.value as BrandName)}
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
                  <label htmlFor="vndTerms" className="block text-xs font-semibold text-slate-600 mb-1">
                    Payment Terms (Days)
                  </label>
                  <input
                    id="vndTerms"
                    type="number"
                    min="0"
                    max="365"
                    value={paymentTermsDays}
                    onChange={(e) => setPaymentTermsDays(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-mono text-slate-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="vndContact" className="block text-xs font-semibold text-slate-600 mb-1">
                    Contact Person
                  </label>
                  <input
                    id="vndContact"
                    type="text"
                    value={contactPerson}
                    onChange={(e) => setContactPerson(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="vndBrn" className="block text-xs font-semibold text-slate-600 mb-1">
                    BRN / NIC
                  </label>
                  <input
                    id="vndBrn"
                    type="text"
                    value={brn}
                    onChange={(e) => setBrn(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="vndEmail" className="block text-xs font-semibold text-slate-600 mb-1">
                    Email
                  </label>
                  <input
                    id="vndEmail"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="vndPhone" className="block text-xs font-semibold text-slate-600 mb-1">
                    Phone
                  </label>
                  <input
                    id="vndPhone"
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="vndBank" className="block text-xs font-semibold text-slate-600 mb-1">
                  Bank Settlement Details
                </label>
                <input
                  id="vndBank"
                  type="text"
                  value={bankDetails}
                  onChange={(e) => setBankDetails(e.target.value)}
                  placeholder="Bank, Branch & Account No."
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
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
                  Save Vendor
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

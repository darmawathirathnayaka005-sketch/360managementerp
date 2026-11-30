import { useRef, useState } from 'react';
import { Download, Pencil, Trash2, Upload, UserPlus, X } from 'lucide-react';
import type { BrandName, ModuleId, UserProfile, UserRole } from '../../types/erp';
import { ALL_MODULE_IDS, MODULE_META } from '../../types/erp';

interface UsersViewProps {
  users: UserProfile[];
  currentUser: UserProfile;
  availableBrands: BrandName[];
  onSaveUser: (input: Omit<UserProfile, 'uid'> & { uid?: string; password?: string }) => Promise<void>;
  onDeleteUser: (uid: string) => void;
  onBackupJSON: () => void;
  onRestoreJSON: (raw: string) => Promise<void>;
}

const DEFAULT_STAFF_PERMS: ModuleId[] = [
  'dashboard',
  'brands',
  'clients',
  'vendors',
  'tasks',
  'sales',
  'expenses',
  'attendance',
  'payroll',
  'reports',
];

export function UsersView({
  users,
  currentUser,
  availableBrands,
  onSaveUser,
  onDeleteUser,
  onBackupJSON,
  onRestoreJSON,
}: UsersViewProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<UserProfile | null>(null);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('staff');
  const [status, setStatus] = useState<'Active' | 'Inactive'>('Active');
  const [allBrands, setAllBrands] = useState(true);
  const [selectedBrands, setSelectedBrands] = useState<string[]>([]);
  const [selectedPerms, setSelectedPerms] = useState<ModuleId[]>(['dashboard', 'tasks']);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setEmail('');
    setPassword('');
    setRole('staff');
    setStatus('Active');
    setAllBrands(true);
    setSelectedBrands([]);
    setSelectedPerms(DEFAULT_STAFF_PERMS);
    setModalOpen(true);
  };

  const openEdit = (u: UserProfile) => {
    setEditing(u);
    setName(u.name);
    setEmail(u.email);
    setPassword('');
    setRole(u.role);
    setStatus(u.status);
    const hasAll = u.brandAccess.includes('All Brands');
    setAllBrands(hasAll);
    setSelectedBrands(hasAll ? [] : u.brandAccess.split(',').map((s) => s.trim()).filter(Boolean));
    setSelectedPerms(
      u.permissions
        .split(',')
        .map((s) => s.trim() as ModuleId)
        .filter((m) => ALL_MODULE_IDS.includes(m))
    );
    setModalOpen(true);
  };

  const toggleBrand = (b: string) => {
    setSelectedBrands((prev) =>
      prev.includes(b) ? prev.filter((x) => x !== b) : [...prev, b]
    );
  };

  const togglePerm = (m: ModuleId) => {
    setSelectedPerms((prev) =>
      prev.includes(m) ? prev.filter((x) => x !== m) : [...prev, m]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.trim()) return;
    const brandAccess = allBrands
      ? 'All Brands'
      : selectedBrands.length > 0
      ? selectedBrands.join(',')
      : availableBrands[0] || 'All Brands';
    const permissions =
      role === 'admin'
        ? ALL_MODULE_IDS.join(',')
        : selectedPerms.length > 0
        ? selectedPerms.join(',')
        : 'dashboard';

    await onSaveUser({
      uid: editing?.uid,
      name,
      email,
      password: password.trim() ? password : undefined,
      role,
      brandAccess,
      permissions,
      status,
    });
    setModalOpen(false);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      if (typeof ev.target?.result === 'string') {
        await onRestoreJSON(ev.target.result);
      }
      if (fileRef.current) fileRef.current.value = '';
    };
    reader.readAsText(file);
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-slate-900">
            Team Access, Permissions &amp; Database Backup
          </h2>
          <p className="text-xs text-slate-500">
            Add users, configure per-brand visibility and module permissions, and export or restore full JSON backups.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onBackupJSON}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Backup JSON
          </button>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            Restore JSON
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".json"
            onChange={handleFileChange}
            className="hidden"
          />
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold cursor-pointer"
          >
            <UserPlus className="w-3.5 h-3.5" />
            Add User
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-3 px-4 font-semibold">Team Member</th>
                <th className="py-3 px-4 font-semibold">Role &amp; Status</th>
                <th className="py-3 px-4 font-semibold">Authorized Brands</th>
                <th className="py-3 px-4 font-semibold">Modules</th>
                <th className="py-3 px-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => (
                <tr key={u.uid} className="hover:bg-slate-50">
                  <td className="py-3 px-4">
                    <div className="font-semibold text-slate-900">{u.name}</div>
                    <div className="text-[11px] text-slate-500">{u.email}</div>
                  </td>
                  <td className="py-3 px-4">
                    <div className="font-semibold capitalize text-slate-800">
                      {u.role}
                    </div>
                    <div
                      className={`text-[11px] ${
                        u.status === 'Active' ? 'text-emerald-600' : 'text-slate-400'
                      }`}
                    >
                      {u.status}
                    </div>
                  </td>
                  <td className="py-3 px-4 text-slate-700">{u.brandAccess}</td>
                  <td className="py-3 px-4 text-[11px] text-slate-500">
                    {u.permissions.split(',').filter(Boolean).length} enabled modules
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => openEdit(u)}
                      aria-label={`Edit user ${u.name}`}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-brand-600 hover:bg-slate-100 mr-1 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    {u.uid !== currentUser.uid && (
                      <button
                        type="button"
                        onClick={() => onDeleteUser(u.uid)}
                        aria-label={`Delete user ${u.name}`}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-red-600 hover:bg-slate-100 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="user-modal-title"
          className="fixed inset-0 z-50 bg-slate-900/35 backdrop-blur-[1px] flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg overflow-hidden max-h-[90vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 id="user-modal-title" className="text-sm font-bold text-slate-900">
                {editing ? 'Edit User & Permissions' : 'Add Authorized Team Member'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close user form"
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="usrName" className="block text-xs font-semibold text-slate-600 mb-1">
                    Full Name
                  </label>
                  <input
                    id="usrName"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="usrEmail" className="block text-xs font-semibold text-slate-600 mb-1">
                    Email Address
                  </label>
                  <input
                    id="usrEmail"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="usrPassword" className="block text-xs font-semibold text-slate-600 mb-1">
                    {editing ? 'New Password (Optional)' : 'Login Password'}
                  </label>
                  <input
                    id="usrPassword"
                    type="password"
                    required={!editing}
                    minLength={editing ? undefined : 6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={editing ? 'Leave blank to keep existing password' : 'Minimum 6 characters'}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="usrRole" className="block text-xs font-semibold text-slate-600 mb-1">
                      Role
                    </label>
                    <select
                      id="usrRole"
                      value={role}
                      onChange={(e) => {
                        const nextRole = e.target.value as UserRole;
                        setRole(nextRole);
                        if (nextRole === 'admin') {
                          setSelectedPerms([...ALL_MODULE_IDS]);
                        }
                      }}
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                    >
                      <option value="admin">Admin</option>
                      <option value="accountant">Accountant</option>
                      <option value="manager">Manager</option>
                      <option value="staff">Staff</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="usrStatus" className="block text-xs font-semibold text-slate-600 mb-1">
                      Status
                    </label>
                    <select
                      id="usrStatus"
                      value={status}
                      onChange={(e) => setStatus(e.target.value as 'Active' | 'Inactive')}
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                    >
                      <option value="Active">Active</option>
                      <option value="Inactive">Inactive</option>
                    </select>
                  </div>
                </div>
              </div>

              <div>
                <div className="text-xs font-semibold text-slate-600 mb-2">
                  Brand Access Scope
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs">
                  <label className="flex items-center gap-2 font-bold text-slate-900 cursor-pointer sm:col-span-2">
                    <input
                      type="checkbox"
                      checked={allBrands}
                      onChange={(e) => setAllBrands(e.target.checked)}
                      className="w-4 h-4 accent-brand-600"
                    />
                    All Brands (Consolidated Access)
                  </label>
                  {availableBrands.map((b) => (
                    <label
                      key={b}
                      className={`flex items-center gap-2 cursor-pointer ${
                        allBrands ? 'opacity-40' : ''
                      }`}
                    >
                      <input
                        type="checkbox"
                        disabled={allBrands}
                        checked={selectedBrands.includes(b)}
                        onChange={() => toggleBrand(b)}
                        className="w-4 h-4 accent-brand-600"
                      />
                      <span>{b}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="text-xs font-semibold text-slate-600">
                    Module Access Permissions
                  </div>
                  <div className="flex items-center gap-2 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setSelectedPerms([...ALL_MODULE_IDS])}
                      className="font-semibold text-brand-600 hover:underline cursor-pointer"
                    >
                      Select All
                    </button>
                    <span className="text-slate-300">|</span>
                    <button
                      type="button"
                      onClick={() => setSelectedPerms(DEFAULT_STAFF_PERMS)}
                      className="font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                    >
                      Staff Defaults
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs">
                  {ALL_MODULE_IDS.map((m) => (
                    <label key={m} className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={role === 'admin' || selectedPerms.includes(m)}
                        disabled={role === 'admin'}
                        onChange={() => togglePerm(m)}
                        className="w-4 h-4 accent-brand-600"
                      />
                      <span className="truncate">{MODULE_META[m].labelEn}</span>
                    </label>
                  ))}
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
                  Save User
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

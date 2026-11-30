import { useMemo, useState } from 'react';
import {
  CheckSquare,
  Download,
  Pencil,
  Plus,
  Search,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import type { AttendanceRecord, AttendanceStatus, BrandName, EmployeeRecord } from '../../types/erp';
import { downloadCSV, formatLKR, getTodayISO } from '../../utils/accounting';

interface AttendanceViewProps {
  employees: EmployeeRecord[];
  attendance: AttendanceRecord[];
  allowedBrands: BrandName[];
  onSaveEmployee: (input: Omit<EmployeeRecord, 'id' | 'ownerId'> & { id?: string }) => Promise<void>;
  onDeleteEmployee: (id: string) => void;
  onSeedManpowerRoster: () => Promise<void>;
  onSaveAttendance: (input: Omit<AttendanceRecord, 'id' | 'ownerId'> & { id?: string }) => Promise<void>;
  onBulkMarkAttendance: (
    date: string,
    employees: EmployeeRecord[],
    status: AttendanceStatus,
    regularHours: number,
    otHours: number
  ) => Promise<void>;
}

const ATT_STATUSES: AttendanceStatus[] = ['Present', 'Half Day', 'Absent', 'Leave'];

export function AttendanceView({
  employees,
  attendance,
  allowedBrands,
  onSaveEmployee,
  onDeleteEmployee,
  onSeedManpowerRoster,
  onSaveAttendance,
  onBulkMarkAttendance,
}: AttendanceViewProps) {
  const [selectedDate, setSelectedDate] = useState(() => getTodayISO());
  const [brandFilter, setBrandFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [empModalOpen, setEmpModalOpen] = useState(false);
  const [editingEmp, setEditingEmp] = useState<EmployeeRecord | null>(null);

  // Per-row local draft edits keyed by `${selectedDate}_${emp.id}`
  const [drafts, setDrafts] = useState<
    Record<
      string,
      { status: AttendanceStatus; checkIn: string; checkOut: string; regularHours: string; otHours: string }
    >
  >({});

  // Employee Form State
  const [empNo, setEmpNo] = useState('');
  const [name, setName] = useState('');
  const [nic, setNic] = useState('');
  const [brand, setBrand] = useState<BrandName>(allowedBrands[0] || 'Hire Now Lanka');
  const [department, setDepartment] = useState('Manpower Operations');
  const [designation, setDesignation] = useState('Site Associate');
  const [employmentType, setEmploymentType] = useState<EmployeeRecord['employmentType']>('Manpower');
  const [basicSalary, setBasicSalary] = useState('48000');
  const [allowances, setAllowances] = useState('5000');
  const [otMultiplier, setOtMultiplier] = useState('1.5');
  const [epfEligible, setEpfEligible] = useState(true);
  const [phone, setPhone] = useState('');
  const [bankName, setBankName] = useState('');
  const [bankAccount, setBankAccount] = useState('');

  const visibleEmployees = useMemo(() => {
    const q = search.toLowerCase();
    return employees.filter((e) => {
      const matchBrand = brandFilter === 'ALL' || e.brand === brandFilter;
      const matchText =
        e.name.toLowerCase().includes(q) ||
        e.empNo.toLowerCase().includes(q) ||
        e.department.toLowerCase().includes(q) ||
        e.designation.toLowerCase().includes(q);
      return matchBrand && matchText;
    });
  }, [brandFilter, employees, search]);

  const attendanceByEmp = useMemo(() => {
    const map = new Map<string, AttendanceRecord>();
    for (const a of attendance) {
      if (a.date === selectedDate) {
        map.set(a.employeeId, a);
      }
    }
    return map;
  }, [attendance, selectedDate]);

  const stats = useMemo(() => {
    let present = 0;
    let half = 0;
    let absent = 0;
    let otSum = 0;
    for (const emp of visibleEmployees) {
      const rec = attendanceByEmp.get(emp.id);
      if (rec) {
        if (rec.status === 'Present') present++;
        else if (rec.status === 'Half Day') half++;
        else absent++;
        otSum += Number(rec.otHours) || 0;
      }
    }
    return {
      total: visibleEmployees.length,
      marked: present + half + absent,
      present,
      half,
      absent,
      otSum,
    };
  }, [attendanceByEmp, visibleEmployees]);

  const getRowValues = (emp: EmployeeRecord) => {
    const key = `${selectedDate}_${emp.id}`;
    if (drafts[key]) return drafts[key];
    const saved = attendanceByEmp.get(emp.id);
    return {
      status: saved?.status || ('Present' as AttendanceStatus),
      checkIn: saved?.checkIn || '08:00',
      checkOut: saved?.checkOut || '17:00',
      regularHours: String(saved?.regularHours ?? 8),
      otHours: String(saved?.otHours ?? 0),
    };
  };

  const updateDraft = (
    emp: EmployeeRecord,
    patch: Partial<{
      status: AttendanceStatus;
      checkIn: string;
      checkOut: string;
      regularHours: string;
      otHours: string;
    }>
  ) => {
    const key = `${selectedDate}_${emp.id}`;
    const cur = getRowValues(emp);
    setDrafts((prev) => ({
      ...prev,
      [key]: { ...cur, ...patch },
    }));
  };

  const openCreateEmployee = () => {
    setEditingEmp(null);
    setEmpNo(`EMP-${String(employees.length + 1).padStart(3, '0')}`);
    setName('');
    setNic('');
    setBrand(brandFilter !== 'ALL' ? brandFilter : allowedBrands[0] || 'Hire Now Lanka');
    setDepartment('Manpower Operations');
    setDesignation('Site Associate');
    setEmploymentType('Manpower');
    setBasicSalary('48000');
    setAllowances('5000');
    setOtMultiplier('1.5');
    setEpfEligible(true);
    setPhone('');
    setBankName('');
    setBankAccount('');
    setEmpModalOpen(true);
  };

  const openEditEmployee = (emp: EmployeeRecord) => {
    setEditingEmp(emp);
    setEmpNo(emp.empNo);
    setName(emp.name);
    setNic(emp.nic || '');
    setBrand(emp.brand);
    setDepartment(emp.department);
    setDesignation(emp.designation);
    setEmploymentType(emp.employmentType);
    setBasicSalary(String(emp.basicSalary));
    setAllowances(String(emp.allowances));
    setOtMultiplier(String(emp.otMultiplier));
    setEpfEligible(emp.epfEligible);
    setPhone(emp.phone || '');
    setBankName(emp.bankName || '');
    setBankAccount(emp.bankAccount || '');
    setEmpModalOpen(true);
  };

  const handleSaveEmployeeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !empNo.trim()) return;
    await onSaveEmployee({
      id: editingEmp?.id,
      empNo,
      name,
      nic,
      brand,
      department,
      designation,
      employmentType,
      basicSalary: parseFloat(basicSalary) || 0,
      allowances: parseFloat(allowances) || 0,
      otMultiplier: parseFloat(otMultiplier) || 1.5,
      epfEligible,
      phone,
      bankName,
      bankAccount,
      joinDate: editingEmp?.joinDate || getTodayISO(),
      status: editingEmp?.status || 'Active',
    });
    setEmpModalOpen(false);
  };

  const handleExportAttendance = () => {
    downloadCSV(
      ['Date', 'Emp No', 'Employee Name', 'Brand', 'Department', 'Status', 'Check In', 'Check Out', 'Regular Hrs', 'OT Hrs'],
      visibleEmployees.map((emp) => {
        const vals = getRowValues(emp);
        return [
          selectedDate,
          emp.empNo,
          emp.name,
          emp.brand,
          emp.department,
          vals.status,
          vals.checkIn,
          vals.checkOut,
          vals.regularHours,
          vals.otHours,
        ];
      }),
      `360management_Attendance_${selectedDate}`
    );
  };

  return (
    <div className="space-y-5">
      {/* Top Controls & Roster Actions */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 flex-1">
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              aria-label="Attendance Date"
              className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-mono font-semibold text-slate-900"
            />
            <select
              value={brandFilter}
              onChange={(e) => setBrandFilter(e.target.value)}
              aria-label="Filter employees by brand"
              className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-semibold text-slate-900"
            >
              <option value="ALL">All Brands ({employees.length})</option>
              {allowedBrands.map((b) => (
                <option key={b} value={b}>
                  {b} ({employees.filter((e) => e.brand === b).length})
                </option>
              ))}
            </select>
            <div className="relative flex-1 min-w-[200px] max-w-xs">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" aria-hidden="true" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search emp no, name, dept..."
                aria-label="Search employees"
                className="w-full bg-slate-50 border border-slate-200 rounded-lg pl-9 pr-3 py-2 text-xs text-slate-900"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {employees.length < 100 && (
              <button
                type="button"
                onClick={onSeedManpowerRoster}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold cursor-pointer"
              >
                <Users className="w-3.5 h-3.5" />
                Load 100+ Workforce Roster
              </button>
            )}
            <button
              type="button"
              onClick={handleExportAttendance}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export Sheet
            </button>
            <button
              type="button"
              onClick={openCreateEmployee}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Employee
            </button>
          </div>
        </div>

        {/* Summary Strip & Quick Bulk Actions */}
        <div className="pt-3 border-t border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-4 text-slate-600">
            <span>Visible Staff: <strong className="font-mono text-slate-900">{stats.total}</strong></span>
            <span>Marked: <strong className="font-mono text-emerald-600">{stats.marked}</strong></span>
            <span>Present: <strong className="font-mono">{stats.present}</strong></span>
            <span>OT Logged: <strong className="font-mono text-brand-600">{stats.otSum} hrs</strong></span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onBulkMarkAttendance(selectedDate, visibleEmployees, 'Present', 8, 0)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer"
            >
              <CheckSquare className="w-3.5 h-3.5" />
              Mark Visible Present (8h)
            </button>
            <button
              type="button"
              onClick={() => onBulkMarkAttendance(selectedDate, visibleEmployees, 'Present', 8, 2)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-700 text-white font-semibold cursor-pointer"
            >
              Mark Present + 2h OT
            </button>
          </div>
        </div>
      </div>

      {/* Attendance & Workforce Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-3 px-4 font-semibold">Employee &amp; Brand</th>
                <th className="py-3 px-4 font-semibold text-right">Basic / Allow</th>
                <th className="py-3 px-4 font-semibold">Status ({selectedDate})</th>
                <th className="py-3 px-4 font-semibold">In / Out</th>
                <th className="py-3 px-4 font-semibold">Reg Hrs</th>
                <th className="py-3 px-4 font-semibold">OT Hrs</th>
                <th className="py-3 px-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleEmployees.map((emp) => {
                const vals = getRowValues(emp);
                const isMarked = attendanceByEmp.has(emp.id);
                return (
                  <tr key={emp.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4">
                      <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                        <span className="font-mono text-slate-400">{emp.empNo}</span>
                        <span>{emp.name}</span>
                        {isMarked && <UserCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {emp.brand} · {emp.department} · {emp.designation}
                      </div>
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      <div className="font-semibold text-slate-900">{formatLKR(emp.basicSalary)}</div>
                      <div className="text-[11px] text-slate-400">+{formatLKR(emp.allowances)}</div>
                    </td>
                    <td className="py-2.5 px-4">
                      <select
                        value={vals.status}
                        onChange={(e) => {
                          const st = e.target.value as AttendanceStatus;
                          updateDraft(emp, {
                            status: st,
                            regularHours: st === 'Present' ? '8' : st === 'Half Day' ? '4' : '0',
                            otHours: st === 'Absent' || st === 'Leave' ? '0' : vals.otHours,
                          });
                        }}
                        aria-label={`Attendance status for ${emp.name}`}
                        className="bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-xs font-semibold text-slate-900"
                      >
                        {ATT_STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="flex items-center gap-1">
                        <input
                          type="time"
                          value={vals.checkIn}
                          onChange={(e) => updateDraft(emp, { checkIn: e.target.value })}
                          aria-label={`Check in for ${emp.name}`}
                          className="bg-slate-50 border border-slate-200 rounded px-1.5 py-1 text-[11px] font-mono text-slate-900"
                        />
                        <input
                          type="time"
                          value={vals.checkOut}
                          onChange={(e) => updateDraft(emp, { checkOut: e.target.value })}
                          aria-label={`Check out for ${emp.name}`}
                          className="bg-slate-50 border border-slate-200 rounded px-1.5 py-1 text-[11px] font-mono text-slate-900"
                        />
                      </div>
                    </td>
                    <td className="py-2.5 px-4">
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        max="24"
                        value={vals.regularHours}
                        onChange={(e) => updateDraft(emp, { regularHours: e.target.value })}
                        aria-label={`Regular hours for ${emp.name}`}
                        className="w-16 bg-slate-50 border border-slate-200 rounded px-2 py-1 text-xs font-mono text-slate-900"
                      />
                    </td>
                    <td className="py-2.5 px-4">
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        max="16"
                        value={vals.otHours}
                        onChange={(e) => updateDraft(emp, { otHours: e.target.value })}
                        aria-label={`OT hours for ${emp.name}`}
                        className="w-16 bg-slate-50 border border-slate-200 rounded px-2 py-1 text-xs font-mono text-slate-900"
                      />
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() =>
                          onSaveAttendance({
                            date: selectedDate,
                            employeeId: emp.id,
                            employeeName: emp.name,
                            brand: emp.brand,
                            status: vals.status,
                            checkIn: vals.checkIn,
                            checkOut: vals.checkOut,
                            regularHours: parseFloat(vals.regularHours) || 0,
                            otHours: parseFloat(vals.otHours) || 0,
                          })
                        }
                        className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer mr-1.5"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditEmployee(emp)}
                        aria-label={`Edit employee ${emp.name}`}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-brand-600 hover:bg-slate-100 cursor-pointer mr-1"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteEmployee(emp.id)}
                        aria-label={`Delete employee ${emp.name}`}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-red-600 hover:bg-slate-100 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
              {visibleEmployees.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    No employees found for this filter. Click &ldquo;Load 100+ Workforce Roster&rdquo; or &ldquo;Add Employee&rdquo;.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Employee Modal */}
      {empModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="emp-modal-title"
          className="fixed inset-0 z-50 bg-slate-900/35 backdrop-blur-[1px] flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg overflow-hidden max-h-[90vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 id="emp-modal-title" className="text-sm font-bold text-slate-900">
                {editingEmp ? 'Edit Employee Profile' : 'Add Employee to Workforce'}
              </h3>
              <button
                type="button"
                onClick={() => setEmpModalOpen(false)}
                aria-label="Close employee form"
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveEmployeeSubmit} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="empNoIn" className="block text-xs font-semibold text-slate-600 mb-1">
                    Employee No
                  </label>
                  <input
                    id="empNoIn"
                    type="text"
                    required
                    value={empNo}
                    onChange={(e) => setEmpNo(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-mono text-slate-900"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="empNameIn" className="block text-xs font-semibold text-slate-600 mb-1">
                    Full Name
                  </label>
                  <input
                    id="empNameIn"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="empBrandIn" className="block text-xs font-semibold text-slate-600 mb-1">
                    Assigned Brand
                  </label>
                  <select
                    id="empBrandIn"
                    value={brand}
                    onChange={(e) => setBrand(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  >
                    {allowedBrands.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="empTypeIn" className="block text-xs font-semibold text-slate-600 mb-1">
                    Employment Type
                  </label>
                  <select
                    id="empTypeIn"
                    value={employmentType}
                    onChange={(e) => setEmploymentType(e.target.value as EmployeeRecord['employmentType'])}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  >
                    <option value="Manpower">Manpower</option>
                    <option value="Permanent">Permanent</option>
                    <option value="Contract">Contract</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="empDeptIn" className="block text-xs font-semibold text-slate-600 mb-1">
                    Department / Client Site
                  </label>
                  <input
                    id="empDeptIn"
                    type="text"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="empDesigIn" className="block text-xs font-semibold text-slate-600 mb-1">
                    Designation
                  </label>
                  <input
                    id="empDesigIn"
                    type="text"
                    value={designation}
                    onChange={(e) => setDesignation(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="empBasicIn" className="block text-xs font-semibold text-slate-600 mb-1">
                    Basic Salary (LKR)
                  </label>
                  <input
                    id="empBasicIn"
                    type="number"
                    min="0"
                    step="100"
                    required
                    value={basicSalary}
                    onChange={(e) => setBasicSalary(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-mono text-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="empAllowIn" className="block text-xs font-semibold text-slate-600 mb-1">
                    Allowances (LKR)
                  </label>
                  <input
                    id="empAllowIn"
                    type="number"
                    min="0"
                    step="100"
                    value={allowances}
                    onChange={(e) => setAllowances(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-mono text-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="empOtIn" className="block text-xs font-semibold text-slate-600 mb-1">
                    OT Multiplier
                  </label>
                  <input
                    id="empOtIn"
                    type="number"
                    min="1"
                    max="5"
                    step="0.1"
                    value={otMultiplier}
                    onChange={(e) => setOtMultiplier(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-mono text-slate-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="empNicIn" className="block text-xs font-semibold text-slate-600 mb-1">
                    NIC No
                  </label>
                  <input
                    id="empNicIn"
                    type="text"
                    value={nic}
                    onChange={(e) => setNic(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-mono text-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="empPhoneIn" className="block text-xs font-semibold text-slate-600 mb-1">
                    Phone
                  </label>
                  <input
                    id="empPhoneIn"
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="empBankIn" className="block text-xs font-semibold text-slate-600 mb-1">
                    Bank &amp; Account
                  </label>
                  <input
                    id="empBankIn"
                    type="text"
                    value={bankAccount}
                    onChange={(e) => setBankAccount(e.target.value)}
                    placeholder="Sampath / Acct"
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={epfEligible}
                  onChange={(e) => setEpfEligible(e.target.checked)}
                  className="w-4 h-4 accent-brand-600"
                />
                Eligible for Statutory EPF (8% + 12%) &amp; ETF (3%)
              </label>

              <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setEmpModalOpen(false)}
                  className="px-4 py-2 rounded-lg text-xs font-semibold bg-slate-100 text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-lg text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white cursor-pointer"
                >
                  Save Employee
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

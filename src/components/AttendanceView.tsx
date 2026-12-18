import { useEffect, useState, type FormEvent } from 'react';
import { UserPlus, LogIn, LogOut, ShieldAlert, Search, Edit3 } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import type { AttendanceRecord, AuthUser } from '../types.ts';

interface AttendanceViewProps {
  currentUser: AuthUser;
  globalSearch: string;
  onDataChanged: () => void;
  onNotify: (msg: string, tone: 'success' | 'error' | 'warning') => void;
}

const DEPARTMENTS = ['Machining', 'Quality Control', 'Assembly', 'Logistics', 'Maintenance', 'Administration'];
const SHIFTS: Array<'Day' | 'Evening' | 'Night'> = ['Day', 'Evening', 'Night'];
const ATT_STATUSES: AttendanceRecord['status'][] = ['Present', 'Absent', 'On Leave', 'Not Checked In'];

export function AttendanceView({ currentUser, globalSearch, onDataChanged, onNotify }: AttendanceViewProps) {
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [department, setDepartment] = useState('all');
  const [shift, setShift] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  // Register Employee Modal
  const [empModalOpen, setEmpModalOpen] = useState(false);
  const [empName, setEmpName] = useState('');
  const [empDept, setEmpDept] = useState('Machining');
  const [empShift, setEmpShift] = useState<'Day' | 'Evening' | 'Night'>('Day');
  const [empContact, setEmpContact] = useState('');
  const [empRoleTitle, setEmpRoleTitle] = useState('');

  // Attendance Correction Modal (Demonstrates RBAC in Step 11 & 12!)
  const [correcting, setCorrecting] = useState<AttendanceRecord | null>(null);
  const [corrStatus, setCorrStatus] = useState<AttendanceRecord['status']>('Present');
  const [corrIn, setCorrIn] = useState('');
  const [corrOut, setCorrOut] = useState('');
  const [corrReason, setCorrReason] = useState('');
  const [corrError, setCorrError] = useState<string | null>(null);

  async function loadAttendance() {
    setLoading(true);
    try {
      const effectiveSearch = search || globalSearch;
      const params = new URLSearchParams({ date });
      if (effectiveSearch) params.set('search', effectiveSearch);
      if (department !== 'all') params.set('department', department);
      if (shift !== 'all') params.set('shift', shift);
      if (statusFilter !== 'all') params.set('status', statusFilter);

      const res = await apiFetch<{ records: AttendanceRecord[] }>(`/api/attendance?${params.toString()}`);
      setRecords(res.records);
    } catch (err: any) {
      onNotify(err?.message || 'Failed to load attendance register.', 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAttendance();
  }, [date, search, globalSearch, department, shift, statusFilter]);

  async function handleCheckIn(employeeId: number, name: string) {
    try {
      const res = await apiFetch<{ check_in_time: string }>('/api/attendance/check-in', {
        method: 'POST',
        body: JSON.stringify({ employee_id: employeeId }),
      });
      onNotify(`${name} checked in at ${res.check_in_time}.`, 'success');
      await loadAttendance();
      onDataChanged();
    } catch (err: any) {
      onNotify(err?.message || 'Check-in failed.', 'error');
    }
  }

  async function handleCheckOut(employeeId: number, name: string) {
    try {
      const res = await apiFetch<{ check_out_time: string }>('/api/attendance/check-out', {
        method: 'POST',
        body: JSON.stringify({ employee_id: employeeId }),
      });
      onNotify(`${name} checked out at ${res.check_out_time}.`, 'success');
      await loadAttendance();
      onDataChanged();
    } catch (err: any) {
      onNotify(err?.message || 'Check-out failed.', 'error');
    }
  }

  function openCorrection(rec: AttendanceRecord) {
    setCorrecting(rec);
    setCorrStatus(rec.status === 'Not Checked In' ? 'Present' : rec.status);
    setCorrIn(rec.check_in_time || '08:00');
    setCorrOut(rec.check_out_time || '');
    setCorrReason('');
    setCorrError(null);
  }

  async function handleCorrectionSubmit(e: FormEvent) {
    e.preventDefault();
    if (!correcting) return;
    setCorrError(null);
    try {
      await apiFetch(`/api/attendance/${correcting.id}/correct`, {
        method: 'PUT',
        body: JSON.stringify({
          status: corrStatus,
          check_in_time: corrIn || null,
          check_out_time: corrOut || null,
          reason: corrReason,
        }),
      });
      setCorrecting(null);
      onNotify(`Attendance corrected for ${correcting.employee_name} and logged to Activity Log.`, 'success');
      await loadAttendance();
      onDataChanged();
    } catch (err: any) {
      const msg = err?.message || 'Attendance correction failed.';
      setCorrError(msg);
      onNotify(msg, 'error');
    }
  }

  async function handleRegisterEmployee(e: FormEvent) {
    e.preventDefault();
    try {
      const res = await apiFetch<{ employee_code: string }>('/api/employees', {
        method: 'POST',
        body: JSON.stringify({
          name: empName,
          department: empDept,
          shift: empShift,
          contact_info: empContact,
          role_title: empRoleTitle,
        }),
      });
      setEmpModalOpen(false);
      setEmpName('');
      setEmpContact('');
      setEmpRoleTitle('');
      onNotify(`Registered employee ${res.employee_code}.`, 'success');
      await loadAttendance();
      onDataChanged();
    } catch (err: any) {
      onNotify(err?.message || 'Failed to register employee.', 'error');
    }
  }

  const presentCount = records.filter((r) => r.status === 'Present').length;
  const absentCount = records.filter((r) => r.status === 'Absent').length;
  const leaveCount = records.filter((r) => r.status === 'On Leave').length;
  const flaggedCount = records.filter((r) => r.flagged_for_verification === 1).length;

  return (
    <div className="space-y-6">
      {/* Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Total Employees</div>
          <div className="text-xl font-display font-bold font-mono text-slate-900 mt-1">{records.length}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Present</div>
          <div className="text-xl font-display font-bold font-mono text-emerald-700 mt-1">{presentCount}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Absent</div>
          <div className="text-xl font-display font-bold font-mono text-red-600 mt-1">{absentCount}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">On Leave</div>
          <div className="text-xl font-display font-bold font-mono text-amber-700 mt-1">{leaveCount}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Needs Verification</div>
          <div className="text-xl font-display font-bold font-mono text-amber-700 mt-1">{flaggedCount}</div>
        </div>
      </div>

      {/* Controls */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">Employees & Shift Attendance</h2>
            <p className="text-xs text-slate-500">
              Active role: <span className="font-semibold text-slate-800">{currentUser.role}</span> ·{' '}
              {currentUser.role === 'Staff'
                ? 'Permitted: Check-In & Check-Out only (attendance corrections restricted)'
                : 'Permitted: Check-In, Check-Out & audited Attendance Corrections'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setEmpModalOpen(true)}
            className="px-3.5 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Register Employee</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100">
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="px-3 py-1.5 text-xs font-mono bg-slate-50 border border-slate-200 rounded-md text-slate-700"
          />

          <div className="relative flex-1 min-w-[180px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search employee name or ID..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md"
            />
          </div>

          <select
            value={department}
            onChange={(e) => setDepartment(e.target.value)}
            className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md text-slate-700"
          >
            <option value="all">All Departments</option>
            {DEPARTMENTS.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>

          <select
            value={shift}
            onChange={(e) => setShift(e.target.value)}
            className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md text-slate-700"
          >
            <option value="all">All Shifts</option>
            {SHIFTS.map((s) => (
              <option key={s} value={s}>
                {s} Shift
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md text-slate-700"
          >
            <option value="all">All Statuses</option>
            {ATT_STATUSES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Attendance Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                <th className="py-2.5 px-4">Emp ID</th>
                <th className="py-2.5 px-4">Employee</th>
                <th className="py-2.5 px-4">Department & Shift</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4">Check-In</th>
                <th className="py-2.5 px-4">Check-Out</th>
                <th className="py-2.5 px-4">Verification / Audit</th>
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-500">
                    Loading attendance register...
                  </td>
                </tr>
              ) : (
                records.map((rec) => {
                  const flagged = rec.flagged_for_verification === 1;
                  const statusColor =
                    rec.status === 'Present'
                      ? 'text-emerald-700 font-semibold'
                      : rec.status === 'Absent'
                      ? 'text-red-700 font-semibold'
                      : rec.status === 'On Leave'
                      ? 'text-amber-700 font-semibold'
                      : 'text-slate-600 font-medium';

                  return (
                    <tr key={rec.id} className={flagged ? 'bg-amber-50/50 hover:bg-amber-50' : 'hover:bg-slate-50'}>
                      <td className="py-3 px-4 font-mono font-semibold text-slate-900">{rec.employee_code}</td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{rec.employee_name}</div>
                        <div className="text-[11px] text-slate-500">{rec.role_title} · {rec.contact_info}</div>
                      </td>
                      <td className="py-3 px-4 text-slate-700">
                        <div>{rec.department}</div>
                        <div className="text-[11px] text-slate-500">{rec.shift} Shift</div>
                      </td>
                      <td className={`py-3 px-4 ${statusColor}`}>{rec.status}</td>
                      <td className="py-3 px-4 font-mono text-slate-700">{rec.check_in_time || '—'}</td>
                      <td className="py-3 px-4 font-mono text-slate-700">{rec.check_out_time || '—'}</td>
                      <td className="py-3 px-4">
                        {flagged ? (
                          <span className="inline-flex items-center gap-1 text-amber-800 font-medium">
                            <ShieldAlert className="w-3.5 h-3.5" />
                            Manager Verification
                          </span>
                        ) : rec.corrected_by ? (
                          <div className="text-[11px] text-slate-600">
                            <span className="font-medium text-blue-700">Corrected by {rec.corrected_by}</span>
                            <div className="truncate max-w-[180px]">{rec.correction_reason}</div>
                          </div>
                        ) : (
                          <span className="text-slate-500">Verified</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {rec.status !== 'Present' && (
                            <button
                              type="button"
                              onClick={() => handleCheckIn(rec.employee_id, rec.employee_name)}
                              className="px-2 py-1 text-[11px] font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                            >
                              <LogIn className="w-3 h-3" />
                              Check In
                            </button>
                          )}
                          {rec.status === 'Present' && !rec.check_out_time && (
                            <button
                              type="button"
                              onClick={() => handleCheckOut(rec.employee_id, rec.employee_name)}
                              className="px-2 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                            >
                              <LogOut className="w-3 h-3" />
                              Check Out
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openCorrection(rec)}
                            className="px-2 py-1 text-[11px] font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                          >
                            <Edit3 className="w-3 h-3" />
                            Correct
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Attendance Correction Modal */}
      {correcting && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 shadow-xl">
            <h3 className="font-display text-base font-semibold text-slate-900 mb-1">
              Correct Attendance Record ({correcting.employee_code})
            </h3>
            <p className="text-xs text-slate-500 mb-4">
              {correcting.employee_name} · {correcting.attendance_date} · Enforces Manager/Admin RBAC on server
            </p>

            {corrError && (
              <div className="mb-4 p-3 rounded-md bg-red-50 border border-red-200 text-xs font-medium text-red-700">
                {corrError}
              </div>
            )}

            <form onSubmit={handleCorrectionSubmit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Corrected Status</label>
                <select
                  value={corrStatus}
                  onChange={(e) => setCorrStatus(e.target.value as AttendanceRecord['status'])}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                >
                  {ATT_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Check-In Time</label>
                  <input
                    type="time"
                    value={corrIn}
                    onChange={(e) => setCorrIn(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Check-Out Time</label>
                  <input
                    type="time"
                    value={corrOut}
                    onChange={(e) => setCorrOut(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Mandatory Audit Reason</label>
                <textarea
                  rows={2}
                  value={corrReason}
                  onChange={(e) => setCorrReason(e.target.value)}
                  placeholder="e.g. Verified biometric gate entry for Night Shift operator"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  required
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCorrecting(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md cursor-pointer"
                >
                  Apply Correction
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Register Employee Modal */}
      {empModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 shadow-xl">
            <h3 className="font-display text-base font-semibold text-slate-900 mb-4">Register Factory Employee</h3>
            <form onSubmit={handleRegisterEmployee} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
                <input
                  type="text"
                  value={empName}
                  onChange={(e) => setEmpName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Department</label>
                  <select
                    value={empDept}
                    onChange={(e) => setEmpDept(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  >
                    {DEPARTMENTS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Shift</label>
                  <select
                    value={empShift}
                    onChange={(e) => setEmpShift(e.target.value as 'Day' | 'Evening' | 'Night')}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  >
                    {SHIFTS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Role / Trade Title</label>
                <input
                  type="text"
                  value={empRoleTitle}
                  onChange={(e) => setEmpRoleTitle(e.target.value)}
                  placeholder="CNC Operator"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Contact Phone</label>
                <input
                  type="text"
                  value={empContact}
                  onChange={(e) => setEmpContact(e.target.value)}
                  placeholder="+91 98422 XXXXX"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  required
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEmpModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md cursor-pointer"
                >
                  Register Employee
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

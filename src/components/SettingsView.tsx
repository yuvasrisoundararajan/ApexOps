import { useEffect, useState, type FormEvent } from 'react';
import { Building, ShieldCheck, History, UserPlus, Lock } from 'lucide-react';
import { apiFetch, formatTimeShort } from '../lib/api.ts';
import type { ActivityLogItem, AuthUser, BusinessProfile } from '../types.ts';

interface SettingsViewProps {
  currentUser: AuthUser;
  onNotify: (msg: string, tone: 'success' | 'error' | 'warning') => void;
}

export function SettingsView({ currentUser, onNotify }: SettingsViewProps) {
  const [business, setBusiness] = useState<BusinessProfile | null>(null);
  const [auditLogs, setAuditLogs] = useState<ActivityLogItem[]>([]);
  const [auditDenied, setAuditDenied] = useState<string | null>(null);
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [usersDenied, setUsersDenied] = useState<string | null>(null);

  const [auditSearch, setAuditSearch] = useState('');
  const [auditRole, setAuditRole] = useState('all');

  // Business form state
  const [bName, setBName] = useState('');
  const [bIndustry, setBIndustry] = useState('');
  const [bLocation, setBLocation] = useState('');
  const [bDesc, setBDesc] = useState('');

  // Create User Modal
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [uUsername, setUUsername] = useState('');
  const [uFullName, setUFullName] = useState('');
  const [uEmail, setUEmail] = useState('');
  const [uPassword, setUPassword] = useState('password123');
  const [uRole, setURole] = useState<'Administrator' | 'Manager' | 'Staff'>('Staff');
  const [uDept, setUDept] = useState('Machining');

  async function loadAll() {
    try {
      const bRes = await apiFetch<{ business: BusinessProfile }>('/api/business');
      setBusiness(bRes.business);
      setBName(bRes.business.business_name);
      setBIndustry(bRes.business.industry);
      setBLocation(bRes.business.operating_location);
      setBDesc(bRes.business.description);
    } catch (err: any) {
      onNotify(err?.message || 'Failed to load business profile.', 'error');
    }

    try {
      const params = new URLSearchParams();
      if (auditSearch) params.set('search', auditSearch);
      if (auditRole !== 'all') params.set('role', auditRole);
      const aRes = await apiFetch<{ logs: ActivityLogItem[] }>(`/api/audit-logs?${params.toString()}`);
      setAuditLogs(aRes.logs);
      setAuditDenied(null);
    } catch (err: any) {
      setAuditLogs([]);
      setAuditDenied(err?.message || 'Access denied to audit logs.');
    }

    try {
      const uRes = await apiFetch<{ users: AuthUser[] }>('/api/users');
      setUsers(uRes.users);
      setUsersDenied(null);
    } catch (err: any) {
      setUsers([]);
      setUsersDenied(err?.message || 'User directory restricted to Administrators.');
    }
  }

  useEffect(() => {
    loadAll();
  }, [currentUser.role, auditSearch, auditRole]);

  async function handleSaveBusiness(e: FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/business', {
        method: 'PUT',
        body: JSON.stringify({
          business_name: bName,
          industry: bIndustry,
          operating_location: bLocation,
          description: bDesc,
          active_modules: business?.active_modules || [],
        }),
      });
      onNotify('Business profile saved.', 'success');
      await loadAll();
    } catch (err: any) {
      onNotify(err?.message || 'Failed to update business profile.', 'error');
    }
  }

  async function handleCreateUser(e: FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/users', {
        method: 'POST',
        body: JSON.stringify({
          username: uUsername,
          full_name: uFullName,
          email: uEmail,
          password: uPassword,
          role: uRole,
          department: uDept,
        }),
      });
      setUserModalOpen(false);
      setUUsername('');
      setUFullName('');
      setUEmail('');
      onNotify(`Created user ${uUsername} (${uRole}).`, 'success');
      await loadAll();
    } catch (err: any) {
      onNotify(err?.message || 'Failed to create user.', 'error');
    }
  }

  return (
    <div className="space-y-6">
      {/* Business Profile */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-6">
          <div className="flex items-center gap-2 mb-4">
            <Building className="w-4 h-4 text-blue-600" />
            <h2 className="font-display text-base font-semibold text-slate-900">Business Profile & Plant Setup</h2>
          </div>
          <form onSubmit={handleSaveBusiness} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Business Name</label>
              <input
                type="text"
                value={bName}
                onChange={(e) => setBName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                required
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Industry</label>
                <input
                  type="text"
                  value={bIndustry}
                  onChange={(e) => setBIndustry(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Operating Location</label>
                <input
                  type="text"
                  value={bLocation}
                  onChange={(e) => setBLocation(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  required
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Operational Description</label>
              <textarea
                rows={3}
                value={bDesc}
                onChange={(e) => setBDesc(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                required
              />
            </div>
            {business && (
              <div>
                <div className="text-xs font-medium text-slate-700 mb-2">Active Operational Modules</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs text-slate-600">
                  {business.active_modules.map((mod) => (
                    <div key={mod} className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded">
                      {mod}
                    </div>
                  ))}
                </div>
              </div>
            )}
            <div className="flex items-center justify-between pt-2">
              <span className="text-xs text-slate-500">
                {currentUser.role === 'Administrator'
                  ? 'Administrator access enabled'
                  : 'Editing requires Administrator role'}
              </span>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md cursor-pointer"
              >
                Save Business Profile
              </button>
            </div>
          </form>
        </div>

        {/* RBAC Matrix & User Directory */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6 space-y-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-blue-600" />
              <h3 className="font-display text-base font-semibold text-slate-900">Role Permissions (RBAC)</h3>
            </div>
            {currentUser.role === 'Administrator' && (
              <button
                type="button"
                onClick={() => setUserModalOpen(true)}
                className="px-2.5 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md inline-flex items-center gap-1 cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                Add User
              </button>
            )}
          </div>

          <div className="space-y-3 text-xs">
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
              <div className="font-semibold text-slate-900">Administrator</div>
              <div className="text-slate-600 mt-0.5">
                Full access: manage users, business settings, inventory, CRM, attendance corrections, suppliers, reports, and audit logs.
              </div>
            </div>
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
              <div className="font-semibold text-slate-900">Manager</div>
              <div className="text-slate-600 mt-0.5">
                Manage inventory & replenishment approvals, CRM, supplier orders, attendance verification/corrections, reports, and audit logs.
              </div>
            </div>
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
              <div className="font-semibold text-slate-900">Staff</div>
              <div className="text-slate-600 mt-0.5">
                View operational info, record Stock-Out transactions, check in/out. Restricted from editing products, attendance history, or audit logs.
              </div>
            </div>
          </div>

          <div className="pt-2 border-t border-slate-200">
            <div className="text-xs font-semibold text-slate-800 mb-2">System Accounts</div>
            {usersDenied ? (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded text-xs text-slate-600 flex items-center gap-2">
                <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span>{usersDenied}</span>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 text-xs border border-slate-200 rounded-md">
                {users.map((u) => (
                  <div key={u.id} className="px-3 py-2 flex items-center justify-between">
                    <div>
                      <div className="font-medium text-slate-900">{u.full_name}</div>
                      <div className="font-mono text-[11px] text-slate-500">{u.email}</div>
                    </div>
                    <span className="font-semibold text-blue-700">{u.role}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Audit Trail / Activity Log */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-blue-600" />
            <div>
              <h3 className="font-display text-sm font-semibold text-slate-900">Immutable Activity Log & Audit Trail</h3>
              <p className="text-xs text-slate-500">Tracks inventory movements, attendance corrections, supplier updates, and replenishment approvals</p>
            </div>
          </div>

          {!auditDenied && (
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                placeholder="Filter by user, action, or ID..."
                className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md"
              />
              <select
                value={auditRole}
                onChange={(e) => setAuditRole(e.target.value)}
                className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md"
              >
                <option value="all">All Roles</option>
                <option value="Administrator">Administrator</option>
                <option value="Manager">Manager</option>
                <option value="Staff">Staff</option>
              </select>
            </div>
          )}
        </div>

        {auditDenied ? (
          <div className="p-8 text-center">
            <Lock className="w-6 h-6 text-red-600 mx-auto mb-2" />
            <div className="text-sm font-semibold text-red-700">{auditDenied}</div>
            <p className="text-xs text-slate-500 mt-1">Switch to Manager or Administrator to inspect audit history.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                  <th className="py-2.5 px-4">Activity ID</th>
                  <th className="py-2.5 px-4">User & Role</th>
                  <th className="py-2.5 px-4">Action</th>
                  <th className="py-2.5 px-4">Record</th>
                  <th className="py-2.5 px-4">Previous → New</th>
                  <th className="py-2.5 px-4">Reason</th>
                  <th className="py-2.5 px-4 text-right">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {auditLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono font-semibold text-slate-900">{log.activity_code}</td>
                    <td className="py-2.5 px-4">
                      <span className="font-medium text-slate-900">{log.username}</span>{' '}
                      <span className="text-slate-500">({log.role})</span>
                    </td>
                    <td className="py-2.5 px-4 font-semibold text-blue-700">{log.action}</td>
                    <td className="py-2.5 px-4 font-mono text-slate-700">
                      {log.record_type} · {log.record_id}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-[11px] text-slate-700">
                      {log.previous_value ? `${log.previous_value} → ` : ''}
                      {log.new_value}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600 max-w-xs truncate">{log.reason || '—'}</td>
                    <td className="py-2.5 px-4 text-right font-mono text-slate-500 whitespace-nowrap">
                      {formatTimeShort(log.timestamp)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create User Modal */}
      {userModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 shadow-xl">
            <h3 className="font-display text-base font-semibold text-slate-900 mb-4">Add System User</h3>
            <form onSubmit={handleCreateUser} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Username</label>
                  <input
                    type="text"
                    value={uUsername}
                    onChange={(e) => setUUsername(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
                  <input
                    type="text"
                    value={uFullName}
                    onChange={(e) => setUFullName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                    required
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
                <input
                  type="email"
                  value={uEmail}
                  onChange={(e) => setUEmail(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Role</label>
                  <select
                    value={uRole}
                    onChange={(e) => setURole(e.target.value as 'Administrator' | 'Manager' | 'Staff')}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  >
                    <option value="Staff">Staff</option>
                    <option value="Manager">Manager</option>
                    <option value="Administrator">Administrator</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Department</label>
                  <input
                    type="text"
                    value={uDept}
                    onChange={(e) => setUDept(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                    required
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Initial Password</label>
                <input
                  type="password"
                  value={uPassword}
                  onChange={(e) => setUPassword(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  required
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setUserModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md cursor-pointer"
                >
                  Create Account
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

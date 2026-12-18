import { useCallback, useEffect, useRef, useState } from 'react';
import {
  LayoutDashboard,
  Boxes,
  Users,
  UserCheck,
  Truck,
  BarChart3,
  Settings,
  Factory,
  Search,
  Bell,
  LogOut,
  Menu,
  X,
  CheckCheck,
  AlertTriangle,
  CheckCircle2,
  XCircle,
} from 'lucide-react';
import { apiFetch, formatTimeShort, setAuthToken } from './lib/api.ts';
import type { AlertItem, AuthUser, NavTab, OverviewData, UserRole } from './types.ts';
import { LoginView } from './components/LoginView.tsx';
import { OverviewView } from './components/OverviewView.tsx';
import { InventoryView } from './components/InventoryView.tsx';
import { CustomersView } from './components/CustomersView.tsx';
import { AttendanceView } from './components/AttendanceView.tsx';
import { SupplyChainView } from './components/SupplyChainView.tsx';
import { ReportsView } from './components/ReportsView.tsx';
import { SettingsView } from './components/SettingsView.tsx';

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'inventory', label: 'Inventory', icon: Boxes },
  { id: 'customers', label: 'Customers (CRM)', icon: Users },
  { id: 'attendance', label: 'Employees & Attendance', icon: UserCheck },
  { id: 'supply_chain', label: 'Supply Chain', icon: Truck },
  { id: 'reports', label: 'Reports', icon: BarChart3 },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export default function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [globalSearch, setGlobalSearch] = useState('');
  const [overviewData, setOverviewData] = useState<OverviewData | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(false);
  const [dateRange, setDateRange] = useState('7d');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [alertStatusFilter, setAlertStatusFilter] = useState('Active');

  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifOpen, setNotifOpen] = useState(false);

  const [toast, setToast] = useState<{ msg: string; tone: 'success' | 'error' | 'warning' } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showNotify = useCallback((msg: string, tone: 'success' | 'error' | 'warning') => {
    setToast({ msg, tone });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 6500);
  }, []);

  const fetchDashboardAndAlerts = useCallback(async () => {
    if (!user) return;
    setOverviewLoading(true);
    try {
      const params = new URLSearchParams({
        dateRange,
        category: categoryFilter,
        status: alertStatusFilter,
      });
      const [ov, al] = await Promise.all([
        apiFetch<OverviewData>(`/api/overview?${params.toString()}`),
        apiFetch<{ alerts: AlertItem[]; unreadCount: number }>('/api/alerts'),
      ]);
      setOverviewData(ov);
      setAlerts(al.alerts);
      setUnreadCount(al.unreadCount);
    } catch {
      // Avoid noisy polling toast on transient abort
    } finally {
      setOverviewLoading(false);
    }
  }, [user, dateRange, categoryFilter, alertStatusFilter]);

  useEffect(() => {
    if (!user) return;
    fetchDashboardAndAlerts();
    const timer = window.setInterval(() => {
      fetchDashboardAndAlerts();
    }, 4000);
    return () => window.clearInterval(timer);
  }, [user, fetchDashboardAndAlerts]);

  async function handleRoleSwitch(nextRole: UserRole) {
    try {
      const res = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/switch-role', {
        method: 'POST',
        body: JSON.stringify({ role: nextRole }),
      });
      setAuthToken(res.token);
      setUser(res.user);
      showNotify(`Switched active session to ${res.user.full_name} (${res.user.role}).`, 'success');
    } catch (err: any) {
      showNotify(err?.message || 'Role switch failed.', 'error');
    }
  }

  async function handleMarkAlertRead(id: number) {
    try {
      await apiFetch(`/api/alerts/${id}/read`, { method: 'POST' });
      await fetchDashboardAndAlerts();
    } catch {
      // ignore
    }
  }

  async function handleMarkAllRead() {
    try {
      await apiFetch('/api/alerts/read-all', { method: 'POST' });
      await fetchDashboardAndAlerts();
    } catch {
      // ignore
    }
  }

  function handleSignOut() {
    setAuthToken(null);
    setUser(null);
    setOverviewData(null);
    setAlerts([]);
    setActiveTab('overview');
  }

  function navigateFromAlert(alert: AlertItem) {
    handleMarkAlertRead(alert.id);
    setNotifOpen(false);
    if (alert.related_type === 'product') setActiveTab('inventory');
    else if (alert.related_type === 'supplier_order') setActiveTab('supply_chain');
    else if (alert.related_type === 'customer') setActiveTab('customers');
    else if (alert.related_type === 'attendance') setActiveTab('attendance');
    else setActiveTab('overview');
  }

  if (!user) {
    return <LoginView onAuthenticated={(u) => setUser(u)} />;
  }

  const lastUpdatedLabel = overviewData?.lastUpdated ? formatTimeShort(overviewData.lastUpdated) : 'Syncing...';

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/50 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Dark Navy Sidebar */}
      <aside
        className={`fixed lg:static inset-y-0 left-0 z-50 w-64 bg-slate-900 text-slate-200 flex flex-col shrink-0 transition-transform duration-200 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="h-16 px-5 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-md bg-blue-600 flex items-center justify-center shrink-0">
              <Factory className="w-4 h-4 text-white" />
            </div>
            <div className="leading-tight">
              <div className="font-display text-base font-bold text-white tracking-tight">ApexOps</div>
              <div className="text-[11px] text-slate-400">Coimbatore Plant</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1 text-slate-400 hover:text-white"
            aria-label="Close sidebar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setSidebarOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800 text-[11px] text-slate-400 space-y-1">
          <div className="font-medium text-slate-200 truncate">Apex Auto-Components Pvt. Ltd.</div>
          <div>Demo Prototype · SQLite Persistent</div>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="h-16 bg-white border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 text-slate-600 hover:text-slate-900 rounded-md hover:bg-slate-100"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="hidden sm:block min-w-0">
              <div className="font-display text-sm font-semibold text-slate-900 truncate">
                Apex Auto-Components Pvt. Ltd.
              </div>
              <div className="text-[11px] text-slate-500 font-mono">
                Updated: {lastUpdatedLabel}
              </div>
            </div>
          </div>

          {/* Global Search */}
          <div className="relative flex-1 max-w-sm">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={globalSearch}
              onChange={(e) => setGlobalSearch(e.target.value)}
              placeholder="Global search SKU, customer, employee, PO..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          {/* Right Controls: Notifications, Role Switcher, User, Sign Out */}
          <div className="flex items-center gap-3 shrink-0">
            {/* Notification Bell */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((v) => !v)}
                className="relative p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
                aria-label="Notifications"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 bg-red-600 text-white font-mono text-[10px] font-bold rounded-full flex items-center justify-center">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white border border-slate-200 rounded-lg shadow-xl z-50 overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                    <span className="font-display text-xs font-semibold text-slate-900">
                      Notifications ({unreadCount} unread)
                    </span>
                    <button
                      type="button"
                      onClick={handleMarkAllRead}
                      className="text-[11px] font-medium text-blue-600 hover:text-blue-700 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <CheckCheck className="w-3.5 h-3.5" />
                      Mark all read
                    </button>
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                    {alerts.length === 0 ? (
                      <div className="p-6 text-center text-xs text-slate-500">No notifications recorded.</div>
                    ) : (
                      alerts.slice(0, 12).map((a) => (
                        <button
                          key={a.id}
                          type="button"
                          onClick={() => navigateFromAlert(a)}
                          className={`w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors cursor-pointer ${
                            a.is_read === 0 && a.status === 'Active' ? 'bg-blue-50/40' : ''
                          }`}
                        >
                          <div className="flex items-center justify-between text-[11px] mb-0.5">
                            <span
                              className={
                                a.priority === 'Critical' || a.priority === 'High'
                                  ? 'font-semibold text-red-700'
                                  : a.priority === 'Medium'
                                  ? 'font-semibold text-amber-700'
                                  : 'font-medium text-slate-600'
                              }
                            >
                              {a.priority} · {a.category}
                            </span>
                            <span className="font-mono text-slate-400">{formatTimeShort(a.updated_at)}</span>
                          </div>
                          <div className="text-xs font-semibold text-slate-900">{a.title}</div>
                          <div className="text-[11px] text-slate-600 mt-0.5 line-clamp-2">{a.description}</div>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Role Switcher */}
            <div className="hidden md:flex items-center gap-2 pl-2 border-l border-slate-200">
              <div className="text-right leading-tight">
                <div className="text-xs font-semibold text-slate-900">{user.full_name}</div>
                <div className="text-[11px] text-slate-500">{user.department}</div>
              </div>
              <select
                aria-label="Switch Role"
                value={user.role}
                onChange={(e) => handleRoleSwitch(e.target.value as UserRole)}
                className="px-2.5 py-1.5 text-xs font-semibold bg-slate-100 border border-slate-200 rounded-md text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600 cursor-pointer"
              >
                <option value="Administrator">Administrator</option>
                <option value="Manager">Manager</option>
                <option value="Staff">Staff</option>
              </select>
            </div>

            <button
              type="button"
              onClick={handleSignOut}
              title="Sign Out"
              className="p-2 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Mobile Role Switcher Strip */}
        <div className="md:hidden bg-white border-b border-slate-200 px-4 py-2 flex items-center justify-between text-xs">
          <span className="font-medium text-slate-700">{user.full_name}</span>
          <select
            aria-label="Switch Role Mobile"
            value={user.role}
            onChange={(e) => handleRoleSwitch(e.target.value as UserRole)}
            className="px-2 py-1 text-xs font-semibold bg-slate-100 border border-slate-200 rounded"
          >
            <option value="Administrator">Administrator</option>
            <option value="Manager">Manager</option>
            <option value="Staff">Staff</option>
          </select>
        </div>

        {/* Toast Notification Banner */}
        {toast && (
          <div className="px-4 lg:px-6 pt-4">
            <div
              className={`p-3.5 rounded-lg border flex items-center justify-between gap-3 text-xs font-medium ${
                toast.tone === 'error'
                  ? 'bg-red-50 border-red-200 text-red-800'
                  : toast.tone === 'warning'
                  ? 'bg-amber-50 border-amber-200 text-amber-900'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-800'
              }`}
            >
              <div className="flex items-center gap-2">
                {toast.tone === 'error' ? (
                  <XCircle className="w-4 h-4 text-red-600 shrink-0" />
                ) : toast.tone === 'warning' ? (
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                )}
                <span>{toast.msg}</span>
              </div>
              <button
                type="button"
                onClick={() => setToast(null)}
                className="text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Active View Viewport */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto">
          {activeTab === 'overview' && (
            <OverviewView
              data={overviewData}
              loading={overviewLoading}
              dateRange={dateRange}
              category={categoryFilter}
              alertStatus={alertStatusFilter}
              onDateRangeChange={setDateRange}
              onCategoryChange={setCategoryFilter}
              onAlertStatusChange={setAlertStatusFilter}
              onRefresh={fetchDashboardAndAlerts}
              onNavigate={setActiveTab}
            />
          )}

          {activeTab === 'inventory' && (
            <InventoryView
              currentUser={user}
              globalSearch={globalSearch}
              onDataChanged={fetchDashboardAndAlerts}
              onNotify={showNotify}
            />
          )}

          {activeTab === 'customers' && (
            <CustomersView
              globalSearch={globalSearch}
              onDataChanged={fetchDashboardAndAlerts}
              onNotify={showNotify}
            />
          )}

          {activeTab === 'attendance' && (
            <AttendanceView
              currentUser={user}
              globalSearch={globalSearch}
              onDataChanged={fetchDashboardAndAlerts}
              onNotify={showNotify}
            />
          )}

          {activeTab === 'supply_chain' && (
            <SupplyChainView
              globalSearch={globalSearch}
              onDataChanged={fetchDashboardAndAlerts}
              onNotify={showNotify}
            />
          )}

          {activeTab === 'reports' && <ReportsView onNotify={showNotify} />}

          {activeTab === 'settings' && <SettingsView currentUser={user} onNotify={showNotify} />}
        </main>
      </div>
    </div>
  );
}

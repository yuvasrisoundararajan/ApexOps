import { RefreshCw, AlertTriangle, Package, IndianRupee, ShoppingBag, Truck, Users, CalendarClock, Bell, ArrowUpRight } from 'lucide-react';
import { ChartCanvas } from './ChartCanvas.tsx';
import { formatINR, formatTimeShort } from '../lib/api.ts';
import type { NavTab, OverviewData } from '../types.ts';

interface OverviewViewProps {
  data: OverviewData | null;
  loading: boolean;
  dateRange: string;
  category: string;
  alertStatus: string;
  onDateRangeChange: (v: string) => void;
  onCategoryChange: (v: string) => void;
  onAlertStatusChange: (v: string) => void;
  onRefresh: () => void;
  onNavigate: (tab: NavTab) => void;
}

export function OverviewView({
  data,
  loading,
  dateRange,
  category,
  alertStatus,
  onDateRangeChange,
  onCategoryChange,
  onAlertStatusChange,
  onRefresh,
  onNavigate,
}: OverviewViewProps) {
  if (!data) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-28 bg-white border border-slate-200 rounded-lg animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  const { kpis, inventoryMovement, attendanceSummary, orderStatusOverview, recentActivity, alerts, pendingFollowUps, categories } = data;

  const kpiCards = [
    {
      label: 'Total Products',
      value: String(kpis.totalProducts),
      sub: 'Active SKUs tracked',
      icon: Package,
      tone: 'text-slate-900',
      tab: 'inventory' as NavTab,
    },
    {
      label: 'Total Stock Value',
      value: formatINR(kpis.totalStockValue),
      sub: 'Current plant valuation',
      icon: IndianRupee,
      tone: 'text-slate-900',
      tab: 'inventory' as NavTab,
    },
    {
      label: 'Low Stock Items',
      value: String(kpis.lowStockItems),
      sub: kpis.lowStockItems > 0 ? 'Below reorder threshold' : 'All SKUs healthy',
      icon: AlertTriangle,
      tone: kpis.lowStockItems > 0 ? 'text-red-600' : 'text-emerald-700',
      tab: 'inventory' as NavTab,
    },
    {
      label: 'Active Customer Orders',
      value: String(kpis.activeCustomerOrders),
      sub: 'Negotiation & Confirmed',
      icon: ShoppingBag,
      tone: 'text-blue-700',
      tab: 'customers' as NavTab,
    },
    {
      label: 'Pending Supplier Deliveries',
      value: String(kpis.pendingSupplierDeliveries),
      sub: kpis.delayedSupplierDeliveries > 0 ? `${kpis.delayedSupplierDeliveries} overdue shipments` : 'On-schedule shipments',
      icon: Truck,
      tone: kpis.delayedSupplierDeliveries > 0 ? 'text-amber-700' : 'text-slate-900',
      tab: 'supply_chain' as NavTab,
    },
    {
      label: 'Employees Present Today',
      value: `${kpis.employeesPresentToday} / ${kpis.totalEmployees}`,
      sub: 'Verified shift check-ins',
      icon: Users,
      tone: 'text-emerald-700',
      tab: 'attendance' as NavTab,
    },
    {
      label: 'Pending Customer Follow-ups',
      value: String(kpis.pendingCustomerFollowUps),
      sub: 'Due today or overdue',
      icon: CalendarClock,
      tone: kpis.pendingCustomerFollowUps > 0 ? 'text-amber-700' : 'text-slate-900',
      tab: 'customers' as NavTab,
    },
    {
      label: 'Active Alerts',
      value: String(kpis.activeAlerts),
      sub: `${kpis.unreadAlerts} unread notifications`,
      icon: Bell,
      tone: kpis.activeAlerts > 0 ? 'text-red-600' : 'text-slate-900',
      tab: 'overview' as NavTab,
    },
  ];

  function resolveAlertTarget(relatedType: string): NavTab {
    if (relatedType === 'product') return 'inventory';
    if (relatedType === 'supplier_order') return 'supply_chain';
    if (relatedType === 'customer') return 'customers';
    if (relatedType === 'attendance') return 'attendance';
    return 'overview';
  }

  return (
    <div className="space-y-6">
      {/* Operational Filters & Refresh Toolbar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">Date Window</label>
            <select
              value={dateRange}
              onChange={(e) => onDateRangeChange(e.target.value)}
              className="px-3 py-1.5 text-xs font-medium bg-slate-50 border border-slate-200 rounded-md text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="today">Today</option>
              <option value="7d">Last 7 Days</option>
              <option value="30d">Last 30 Days</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">Product Category</label>
            <select
              value={category}
              onChange={(e) => onCategoryChange(e.target.value)}
              className="px-3 py-1.5 text-xs font-medium bg-slate-50 border border-slate-200 rounded-md text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="all">All Categories</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">Alert Filter</label>
            <select
              value={alertStatus}
              onChange={(e) => onAlertStatusChange(e.target.value)}
              className="px-3 py-1.5 text-xs font-medium bg-slate-50 border border-slate-200 rounded-md text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="Active">Active Alerts</option>
              <option value="Resolved">Resolved Alerts</option>
              <option value="all">All Alerts</option>
            </select>
          </div>
        </div>

        <div className="flex items-center gap-4">
          <div className="text-right">
            <div className="text-[11px] text-slate-500">Auto-polling every 4s (Demo)</div>
            <div className="text-xs font-mono text-slate-700">Last Updated: {formatTimeShort(data.lastUpdated)}</div>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            className="px-3.5 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* 8 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.label}
              type="button"
              onClick={() => onNavigate(card.tab)}
              className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-lg p-4 transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-medium text-slate-600">{card.label}</span>
                <Icon className="w-4 h-4 text-slate-400 shrink-0" />
              </div>
              <div className={`text-2xl font-display font-bold font-mono tabular-nums ${card.tone}`}>
                {card.value}
              </div>
              <div className="mt-1 text-xs text-slate-500">{card.sub}</div>
            </button>
          );
        })}
      </div>

      {/* Charts Row: A. Inventory Movement & C. Order Status Overview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">Inventory Movement Trend</h3>
              <p className="text-xs text-slate-500">Stock-In vs. Stock-Out unit quantities across selected window</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="text-xs font-medium text-blue-600 hover:text-blue-700 flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Open Inventory</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <ChartCanvas
            type="bar"
            labels={inventoryMovement.map((m) => m.day.slice(5))}
            datasets={[
              { label: 'Stock-In Units', data: inventoryMovement.map((m) => m.stockIn), color: '#16A34A' },
              { label: 'Stock-Out Units', data: inventoryMovement.map((m) => m.stockOut), color: '#DC2626' },
            ]}
            height={230}
          />
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">Supplier Order Stages</h3>
              <p className="text-xs text-slate-500">Placed · Processing · Dispatched · In Transit · Delivered</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('supply_chain')}
              className="text-xs font-medium text-blue-600 hover:text-blue-700 flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Supply Chain</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <ChartCanvas
            type="bar"
            labels={orderStatusOverview.map((o) => o.stage)}
            datasets={[
              { label: 'Supplier Orders', data: orderStatusOverview.map((o) => o.count), color: '#2563EB' },
            ]}
            height={230}
          />
        </div>
      </div>

      {/* Middle Row: E. Alert Center & B. Attendance Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">Alert Center</h3>
              <p className="text-xs text-slate-500">Deduplicated operational alerts requiring attention</p>
            </div>
            <span className="text-xs font-mono text-slate-600">{alerts.length} shown</span>
          </div>

          {alerts.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-lg">
              No alerts match the current filter.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {alerts.map((alert) => {
                const priorityTone =
                  alert.priority === 'Critical' || alert.priority === 'High'
                    ? 'text-red-700'
                    : alert.priority === 'Medium'
                    ? 'text-amber-700'
                    : 'text-slate-600';
                return (
                  <div key={alert.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs mb-0.5">
                        <span className={`font-semibold ${priorityTone}`}>{alert.priority} Priority</span>
                        <span className="text-slate-300">·</span>
                        <span className="text-slate-600 font-medium">{alert.category}</span>
                        <span className="text-slate-300">·</span>
                        <span className="font-mono text-slate-500">{alert.related_label}</span>
                        <span className="text-slate-300">·</span>
                        <span className={alert.status === 'Active' ? 'text-red-600 font-medium' : 'text-emerald-700 font-medium'}>
                          {alert.status}
                        </span>
                      </div>
                      <div className="text-sm font-semibold text-slate-900">{alert.title}</div>
                      <div className="text-xs text-slate-600 mt-0.5">{alert.description}</div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-xs font-mono text-slate-500">{formatTimeShort(alert.updated_at)}</span>
                      <button
                        type="button"
                        onClick={() => onNavigate(resolveAlertTarget(alert.related_type))}
                        className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        View Record
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* B. Attendance Summary */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900">Attendance Summary</h3>
                <p className="text-xs text-slate-500">Today&apos;s plant floor presence</p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('attendance')}
                className="text-xs font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Manage
              </button>
            </div>

            <div className="space-y-4">
              {[
                { label: 'Present', count: attendanceSummary.present, barColor: 'bg-emerald-600', textColor: 'text-emerald-700' },
                { label: 'Absent', count: attendanceSummary.absent, barColor: 'bg-red-600', textColor: 'text-red-700' },
                { label: 'On Leave', count: attendanceSummary.onLeave, barColor: 'bg-amber-500', textColor: 'text-amber-700' },
                { label: 'Not Checked In', count: attendanceSummary.notCheckedIn, barColor: 'bg-slate-400', textColor: 'text-slate-700' },
              ].map((item) => {
                const pct = attendanceSummary.total > 0 ? Math.round((item.count / attendanceSummary.total) * 100) : 0;
                return (
                  <div key={item.label}>
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="font-medium text-slate-700">{item.label}</span>
                      <span className={`font-mono font-semibold ${item.textColor}`}>
                        {item.count} / {attendanceSummary.total} ({pct}%)
                      </span>
                    </div>
                    <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div className={`h-full ${item.barColor} rounded-full`} style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
            <span>Total Active Workforce</span>
            <span className="font-mono font-semibold text-slate-900">{attendanceSummary.total} Employees</span>
          </div>
        </div>
      </div>

      {/* Bottom Row: D. Recent Activity & F. Pending Follow-ups */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-display text-base font-semibold text-slate-900">Recent Activity</h3>
            <span className="text-xs text-slate-500">Latest audit entries</span>
          </div>
          <div className="divide-y divide-slate-100">
            {recentActivity.slice(0, 6).map((act) => (
              <div key={act.id} className="py-2.5 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900">
                    {act.action} <span className="font-mono text-blue-700">({act.record_id})</span>
                  </div>
                  <div className="text-xs text-slate-600 truncate">
                    {act.username} · {act.role} · {act.previous_value ? `${act.previous_value} → ` : ''}
                    {act.new_value}
                  </div>
                </div>
                <span className="text-[11px] font-mono text-slate-500 whitespace-nowrap shrink-0">
                  {formatTimeShort(act.timestamp)}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-display text-base font-semibold text-slate-900">Pending Customer Follow-ups</h3>
            <button
              type="button"
              onClick={() => onNavigate('customers')}
              className="text-xs font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Open CRM
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                  <th className="py-2 pr-3">Customer</th>
                  <th className="py-2 pr-3">Stage</th>
                  <th className="py-2 pr-3">Follow-up Date</th>
                  <th className="py-2 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {pendingFollowUps.map((cust) => (
                  <tr key={cust.id} className="hover:bg-slate-50">
                    <td className="py-2.5 pr-3">
                      <div className="font-semibold text-slate-900">{cust.company}</div>
                      <div className="text-slate-500">{cust.name} · {cust.order_reference || cust.customer_code}</div>
                    </td>
                    <td className="py-2.5 pr-3 text-slate-700">{cust.status}</td>
                    <td className="py-2.5 pr-3 font-mono text-slate-700">{cust.next_follow_up_date}</td>
                    <td className="py-2.5 text-right">
                      {cust.is_overdue ? (
                        <span className="font-semibold text-red-600">Overdue</span>
                      ) : (
                        <span className="font-medium text-slate-600">Scheduled</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

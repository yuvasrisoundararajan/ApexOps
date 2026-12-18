import { useEffect, useState } from 'react';
import { Download, FileBarChart2 } from 'lucide-react';
import { apiFetch, getAuthToken } from '../lib/api.ts';
import { ChartCanvas } from './ChartCanvas.tsx';
import type { ReportResponse } from '../types.ts';

interface ReportsViewProps {
  onNotify: (msg: string, tone: 'success' | 'error' | 'warning') => void;
}

const REPORT_TABS = [
  { id: 'inventory', label: 'Inventory Report' },
  { id: 'stock-movement', label: 'Stock Movement Report' },
  { id: 'attendance', label: 'Attendance Report' },
  { id: 'customer-pipeline', label: 'Customer Pipeline Report' },
  { id: 'supplier-delivery', label: 'Supplier Delivery Report' },
];

export function ReportsView({ onNotify }: ReportsViewProps) {
  const [reportType, setReportType] = useState('inventory');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [category, setCategory] = useState('all');
  const [status, setStatus] = useState('all');
  const [department, setDepartment] = useState('all');
  const [report, setReport] = useState<ReportResponse | null>(null);
  const [loading, setLoading] = useState(true);

  function buildQueryParams() {
    const params = new URLSearchParams();
    if (dateFrom) params.set('dateFrom', dateFrom);
    if (dateTo) params.set('dateTo', dateTo);
    if (category !== 'all') params.set('category', category);
    if (status !== 'all') params.set('status', status);
    if (department !== 'all') params.set('department', department);
    return params;
  }

  async function loadReport() {
    setLoading(true);
    try {
      const params = buildQueryParams();
      const data = await apiFetch<ReportResponse>(`/api/reports/${reportType}?${params.toString()}`);
      setReport(data);
    } catch (err: any) {
      onNotify(err?.message || 'Failed to generate report.', 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadReport();
  }, [reportType, dateFrom, dateTo, category, status, department]);

  function handleTabChange(nextType: string) {
    setReportType(nextType);
    setStatus('all');
    setCategory('all');
    setDepartment('all');
  }

  async function handleExportCsv() {
    try {
      const params = buildQueryParams();
      const token = getAuthToken();
      const res = await fetch(`/api/reports/${reportType}/export.csv?${params.toString()}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) {
        throw new Error('Failed to export CSV.');
      }
      const csvText = await res.text();
      const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `apexops-${reportType}-report.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      onNotify(`Exported filtered ${reportType} report to CSV.`, 'success');
    } catch (err: any) {
      onNotify(err?.message || 'CSV export failed.', 'error');
    }
  }

  return (
    <div className="space-y-6">
      {/* Report Type Tabs & Export */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">Reports & Business Intelligence</h2>
            <p className="text-xs text-slate-500">Interactive analytical charts with filtered CSV exports</p>
          </div>
          <button
            type="button"
            onClick={handleExportCsv}
            className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Filtered CSV</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 rounded-lg">
          {REPORT_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => handleTabChange(t.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                reportType === t.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Dynamic Filters */}
        <div className="flex flex-wrap items-end gap-3 pt-2 border-t border-slate-100">
          {(reportType === 'stock-movement' || reportType === 'customer-pipeline' || reportType === 'supplier-delivery' || reportType === 'attendance') && (
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                {reportType === 'attendance' ? 'Attendance Date' : 'Date From'}
              </label>
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="px-3 py-1.5 text-xs font-mono bg-slate-50 border border-slate-200 rounded-md"
              />
            </div>
          )}

          {(reportType === 'stock-movement' || reportType === 'customer-pipeline' || reportType === 'supplier-delivery') && (
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Date To</label>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="px-3 py-1.5 text-xs font-mono bg-slate-50 border border-slate-200 rounded-md"
              />
            </div>
          )}

          {(reportType === 'inventory' || reportType === 'stock-movement') && (
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md"
              >
                <option value="all">All Categories</option>
                <option value="Machined Shafts">Machined Shafts</option>
                <option value="Castings">Castings</option>
                <option value="Braking Systems">Braking Systems</option>
                <option value="Bearings & Rings">Bearings & Rings</option>
                <option value="Transmission">Transmission</option>
              </select>
            </div>
          )}

          {reportType === 'attendance' && (
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Department</label>
              <select
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md"
              >
                <option value="all">All Departments</option>
                <option value="Machining">Machining</option>
                <option value="Quality Control">Quality Control</option>
                <option value="Assembly">Assembly</option>
                <option value="Logistics">Logistics</option>
                <option value="Maintenance">Maintenance</option>
                <option value="Administration">Administration</option>
              </select>
            </div>
          )}

          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">Status Filter</label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md"
            >
              <option value="all">All Statuses</option>
              {reportType === 'inventory' && (
                <>
                  <option value="Low Stock">Low Stock</option>
                  <option value="Healthy">Healthy</option>
                </>
              )}
              {reportType === 'stock-movement' && (
                <>
                  <option value="Stock-In">Stock-In</option>
                  <option value="Stock-Out">Stock-Out</option>
                  <option value="Adjustment">Adjustment</option>
                </>
              )}
              {reportType === 'attendance' && (
                <>
                  <option value="Present">Present</option>
                  <option value="Absent">Absent</option>
                  <option value="On Leave">On Leave</option>
                  <option value="Not Checked In">Not Checked In</option>
                </>
              )}
              {reportType === 'customer-pipeline' && (
                <>
                  <option value="New Lead">New Lead</option>
                  <option value="Enquiry">Enquiry</option>
                  <option value="Negotiation">Negotiation</option>
                  <option value="Confirmed">Confirmed</option>
                  <option value="Completed">Completed</option>
                </>
              )}
              {reportType === 'supplier-delivery' && (
                <>
                  <option value="Placed">Placed</option>
                  <option value="Processing">Processing</option>
                  <option value="Dispatched">Dispatched</option>
                  <option value="In Transit">In Transit</option>
                  <option value="Delivered">Delivered</option>
                </>
              )}
            </select>
          </div>
        </div>
      </div>

      {/* Chart & Table */}
      {report && (
        <>
          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <div className="flex items-center gap-2 mb-4">
              <FileBarChart2 className="w-4 h-4 text-blue-600" />
              <h3 className="font-display text-base font-semibold text-slate-900">{report.title}</h3>
            </div>
            <ChartCanvas
              type={report.chartType}
              labels={report.chartData.labels}
              datasets={report.chartData.datasets}
              height={240}
            />
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold text-slate-900">Filtered Report Records</h3>
              <span className="text-xs font-mono text-slate-500">{report.rows.length} rows</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                    {report.headers.map((h) => (
                      <th key={h} className="py-2.5 px-4 whitespace-nowrap">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {loading ? (
                    <tr>
                      <td colSpan={report.headers.length} className="py-8 text-center text-slate-500">
                        Generating report...
                      </td>
                    </tr>
                  ) : report.rows.length === 0 ? (
                    <tr>
                      <td colSpan={report.headers.length} className="py-8 text-center text-slate-500">
                        No records match the selected filters.
                      </td>
                    </tr>
                  ) : (
                    report.rows.map((row, idx) => (
                      <tr key={idx} className="hover:bg-slate-50">
                        {report.columns.map((col) => (
                          <td key={col} className="py-2.5 px-4 font-mono text-[11px] text-slate-700 whitespace-nowrap">
                            {String(row[col] ?? '—')}
                          </td>
                        ))}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

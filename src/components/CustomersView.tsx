import { useEffect, useState, type FormEvent } from 'react';
import { Plus, Search, MessageSquarePlus, Edit3, AlertCircle, Phone, Mail } from 'lucide-react';
import { apiFetch, formatTimeShort } from '../lib/api.ts';
import type { Customer, Interaction } from '../types.ts';

interface CustomersViewProps {
  globalSearch: string;
  onDataChanged: () => void;
  onNotify: (msg: string, tone: 'success' | 'error' | 'warning') => void;
}

const STAGES: Customer['status'][] = ['New Lead', 'Enquiry', 'Negotiation', 'Confirmed', 'Completed'];

export function CustomersView({ globalSearch, onDataChanged, onNotify }: CustomersViewProps) {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [overdueOnly, setOverdueOnly] = useState(false);

  // Add/Edit Customer Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [cName, setCName] = useState('');
  const [cCompany, setCCompany] = useState('');
  const [cPhone, setCPhone] = useState('');
  const [cEmail, setCEmail] = useState('');
  const [cOrderRef, setCOrderRef] = useState('');
  const [cStatus, setCStatus] = useState<Customer['status']>('New Lead');
  const [cFollowUp, setCFollowUp] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 3);
    return d.toISOString().slice(0, 10);
  });

  // Profile & Interaction Modal
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [interactions, setInteractions] = useState<Interaction[]>([]);
  const [intType, setIntType] = useState('Phone Follow-up');
  const [intNotes, setIntNotes] = useState('');
  const [intOutcome, setIntOutcome] = useState('');
  const [intNextDate, setIntNextDate] = useState('');
  const [intNextStatus, setIntNextStatus] = useState<Customer['status']>('Negotiation');

  async function loadCustomers() {
    setLoading(true);
    try {
      const effectiveSearch = search || globalSearch;
      const params = new URLSearchParams();
      if (effectiveSearch) params.set('search', effectiveSearch);
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (overdueOnly) params.set('overdueOnly', 'true');
      const res = await apiFetch<{ customers: Customer[] }>(`/api/customers?${params.toString()}`);
      setCustomers(res.customers);
    } catch (err: any) {
      onNotify(err?.message || 'Failed to load customers.', 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadCustomers();
  }, [search, globalSearch, statusFilter, overdueOnly]);

  function openAdd() {
    setEditing(null);
    setCName('');
    setCCompany('');
    setCPhone('');
    setCEmail('');
    setCOrderRef('');
    setCStatus('New Lead');
    const d = new Date();
    d.setDate(d.getDate() + 3);
    setCFollowUp(d.toISOString().slice(0, 10));
    setModalOpen(true);
  }

  function openEdit(c: Customer) {
    setEditing(c);
    setCName(c.name);
    setCCompany(c.company);
    setCPhone(c.contact_number);
    setCEmail(c.email);
    setCOrderRef(c.order_reference);
    setCStatus(c.status);
    setCFollowUp(c.next_follow_up_date);
    setModalOpen(true);
  }

  async function handleSaveCustomer(e: FormEvent) {
    e.preventDefault();
    try {
      if (editing) {
        await apiFetch(`/api/customers/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            name: cName,
            company: cCompany,
            contact_number: cPhone,
            email: cEmail,
            order_reference: cOrderRef,
            status: cStatus,
            next_follow_up_date: cFollowUp,
          }),
        });
        onNotify(`Updated customer ${editing.company}.`, 'success');
      } else {
        const res = await apiFetch<{ customer_code: string }>('/api/customers', {
          method: 'POST',
          body: JSON.stringify({
            name: cName,
            company: cCompany,
            contact_number: cPhone,
            email: cEmail,
            order_reference: cOrderRef,
            status: cStatus,
            next_follow_up_date: cFollowUp,
          }),
        });
        onNotify(`Added customer ${res.customer_code} (${cCompany}).`, 'success');
      }
      setModalOpen(false);
      await loadCustomers();
      onDataChanged();
    } catch (err: any) {
      onNotify(err?.message || 'Failed to save customer.', 'error');
    }
  }

  async function openInteractions(c: Customer) {
    setSelectedCustomer(c);
    setIntNextDate(c.next_follow_up_date);
    setIntNextStatus(c.status);
    setIntNotes('');
    setIntOutcome('');
    try {
      const res = await apiFetch<{ interactions: Interaction[] }>(`/api/customers/${c.id}/interactions`);
      setInteractions(res.interactions);
    } catch (err: any) {
      onNotify(err?.message || 'Failed to load interaction history.', 'error');
    }
  }

  async function handleAddInteraction(e: FormEvent) {
    e.preventDefault();
    if (!selectedCustomer) return;
    try {
      await apiFetch(`/api/customers/${selectedCustomer.id}/interactions`, {
        method: 'POST',
        body: JSON.stringify({
          interaction_type: intType,
          notes: intNotes,
          outcome: intOutcome,
          next_follow_up_date: intNextDate,
          status: intNextStatus,
        }),
      });
      onNotify(`Interaction logged for ${selectedCustomer.company}.`, 'success');
      setIntNotes('');
      setIntOutcome('');
      const res = await apiFetch<{ interactions: Interaction[] }>(`/api/customers/${selectedCustomer.id}/interactions`);
      setInteractions(res.interactions);
      await loadCustomers();
      onDataChanged();
    } catch (err: any) {
      onNotify(err?.message || 'Failed to record interaction.', 'error');
    }
  }

  const overdueCount = customers.filter((c) => c.is_overdue === 1).length;

  return (
    <div className="space-y-6">
      {overdueCount > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-amber-700 mt-0.5 shrink-0" />
            <div>
              <div className="text-sm font-semibold text-amber-950">
                {overdueCount} Customer {overdueCount === 1 ? 'Follow-up is' : 'Follow-ups are'} Overdue
              </div>
              <div className="text-xs text-amber-800 mt-0.5">
                Record an interaction note or reschedule next follow-up dates to clear overdue reminders.
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setOverdueOnly((v) => !v)}
            className="px-3 py-1.5 text-xs font-medium text-amber-900 bg-white border border-amber-300 hover:bg-amber-100 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
          >
            {overdueOnly ? 'Show All Customers' : 'Filter Overdue Only'}
          </button>
        </div>
      )}

      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">Customer Relationship Management (CRM)</h2>
            <p className="text-xs text-slate-500">Manage OEM enquiries, pipeline stages, interaction notes, and follow-up schedules</p>
          </div>
          <button
            type="button"
            onClick={openAdd}
            className="px-3.5 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Customer</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search customer, company, or order reference..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md text-slate-700"
          >
            <option value="all">All Pipeline Stages</option>
            {STAGES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Customers Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                <th className="py-2.5 px-4">ID</th>
                <th className="py-2.5 px-4">Customer & Company</th>
                <th className="py-2.5 px-4">Contact</th>
                <th className="py-2.5 px-4">Order Ref</th>
                <th className="py-2.5 px-4">Stage</th>
                <th className="py-2.5 px-4">Last Interaction</th>
                <th className="py-2.5 px-4">Next Follow-up</th>
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-500">
                    Loading CRM accounts...
                  </td>
                </tr>
              ) : customers.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-500">
                    No customers match your filters.
                  </td>
                </tr>
              ) : (
                customers.map((c) => {
                  const overdue = c.is_overdue === 1;
                  return (
                    <tr key={c.id} className={overdue ? 'bg-amber-50/70 hover:bg-amber-50' : 'hover:bg-slate-50'}>
                      <td className="py-3 px-4 font-mono font-semibold text-slate-900">{c.customer_code}</td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{c.company}</div>
                        <div className="text-slate-600">{c.name}</div>
                      </td>
                      <td className="py-3 px-4 text-slate-600">
                        <div className="flex items-center gap-1">
                          <Phone className="w-3 h-3 text-slate-400" />
                          <span>{c.contact_number}</span>
                        </div>
                        <div className="flex items-center gap-1 text-[11px] text-slate-500">
                          <Mail className="w-3 h-3 text-slate-400" />
                          <span>{c.email}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-700">{c.order_reference || '—'}</td>
                      <td className="py-3 px-4">
                        <span
                          className={
                            c.status === 'Confirmed' || c.status === 'Completed'
                              ? 'font-semibold text-emerald-700'
                              : c.status === 'Negotiation'
                              ? 'font-semibold text-blue-700'
                              : 'font-medium text-slate-700'
                          }
                        >
                          {c.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-500">{formatTimeShort(c.last_interaction)}</td>
                      <td className="py-3 px-4">
                        <div className={`font-mono ${overdue ? 'font-bold text-red-700' : 'text-slate-700'}`}>
                          {c.next_follow_up_date}
                        </div>
                        {overdue && <div className="text-[11px] font-semibold text-red-600">Overdue Reminder</div>}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openInteractions(c)}
                            className="px-2.5 py-1 text-[11px] font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                          >
                            <MessageSquarePlus className="w-3 h-3" />
                            Profile & Log
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(c)}
                            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded cursor-pointer"
                            title="Edit Customer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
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

      {/* Add/Edit Customer Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg p-6 shadow-xl">
            <h3 className="font-display text-base font-semibold text-slate-900 mb-4">
              {editing ? `Edit Customer (${editing.customer_code})` : 'Add New Customer'}
            </h3>
            <form onSubmit={handleSaveCustomer} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Contact Name</label>
                  <input
                    type="text"
                    value={cName}
                    onChange={(e) => setCName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Company</label>
                  <input
                    type="text"
                    value={cCompany}
                    onChange={(e) => setCCompany(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                    required
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
                  <input
                    type="text"
                    value={cPhone}
                    onChange={(e) => setCPhone(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
                  <input
                    type="email"
                    value={cEmail}
                    onChange={(e) => setCEmail(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                    required
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Order Reference</label>
                  <input
                    type="text"
                    value={cOrderRef}
                    onChange={(e) => setCOrderRef(e.target.value)}
                    placeholder="ORD-2026-901"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Pipeline Stage</label>
                  <select
                    value={cStatus}
                    onChange={(e) => setCStatus(e.target.value as Customer['status'])}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  >
                    {STAGES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Next Follow-up</label>
                  <input
                    type="date"
                    value={cFollowUp}
                    onChange={(e) => setCFollowUp(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
                    required
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md cursor-pointer"
                >
                  Save Customer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Customer Profile & Interaction History Modal */}
      {selectedCustomer && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl p-6 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-200">
              <div>
                <div className="text-xs font-mono text-slate-500">
                  {selectedCustomer.customer_code} · {selectedCustomer.order_reference || 'No Order Ref'}
                </div>
                <h3 className="font-display text-lg font-semibold text-slate-900">{selectedCustomer.company}</h3>
                <div className="text-xs text-slate-600 mt-0.5">
                  {selectedCustomer.name} · {selectedCustomer.contact_number} · {selectedCustomer.email}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedCustomer(null)}
                className="px-3 py-1 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
              >
                Close
              </button>
            </div>

            <form onSubmit={handleAddInteraction} className="mt-4 p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
              <div className="text-xs font-semibold text-slate-800">Record New Interaction / Enquiry Note</div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">Type</label>
                  <select
                    value={intType}
                    onChange={(e) => setIntType(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                  >
                    <option value="Phone Follow-up">Phone Follow-up</option>
                    <option value="Technical Enquiry">Technical Enquiry</option>
                    <option value="Quote Sent">Quote Sent</option>
                    <option value="Order Confirmation">Order Confirmation</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">Update Stage</label>
                  <select
                    value={intNextStatus}
                    onChange={(e) => setIntNextStatus(e.target.value as Customer['status'])}
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                  >
                    {STAGES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">Next Follow-up Date</label>
                  <input
                    type="date"
                    value={intNextDate}
                    onChange={(e) => setIntNextDate(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md"
                    required
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Interaction Notes</label>
                <textarea
                  rows={2}
                  value={intNotes}
                  onChange={(e) => setIntNotes(e.target.value)}
                  placeholder="Summary of call, specification requirements, or delivery feedback..."
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                  required
                />
              </div>
              <div className="flex items-center justify-between gap-3">
                <input
                  type="text"
                  value={intOutcome}
                  onChange={(e) => setIntOutcome(e.target.value)}
                  placeholder="Outcome (optional)"
                  className="flex-1 px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                />
                <button
                  type="submit"
                  className="px-4 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md whitespace-nowrap cursor-pointer"
                >
                  Save Interaction
                </button>
              </div>
            </form>

            <div className="mt-5">
              <div className="text-xs font-semibold text-slate-700 mb-2">Interaction History</div>
              {interactions.length === 0 ? (
                <div className="text-xs text-slate-500 py-4 text-center border border-dashed border-slate-200 rounded-md">
                  No interactions logged yet.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                  {interactions.map((item) => (
                    <div key={item.id} className="p-3 text-xs">
                      <div className="flex items-center justify-between mb-1">
                        <span className="font-semibold text-slate-900">{item.interaction_type}</span>
                        <span className="font-mono text-slate-500">{formatTimeShort(item.timestamp)}</span>
                      </div>
                      <div className="text-slate-700">{item.notes}</div>
                      <div className="text-[11px] text-slate-500 mt-1">
                        Logged by {item.recorded_by}
                        {item.outcome ? ` · Outcome: ${item.outcome}` : ''}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

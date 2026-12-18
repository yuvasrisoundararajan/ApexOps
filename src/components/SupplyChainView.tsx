import { useEffect, useState, type FormEvent } from 'react';
import { Plus, AlertTriangle, Truck, Search, Edit3, Building2 } from 'lucide-react';
import { apiFetch, formatTimeShort } from '../lib/api.ts';
import type { Product, Supplier, SupplierOrder } from '../types.ts';

interface SupplyChainViewProps {
  globalSearch: string;
  onDataChanged: () => void;
  onNotify: (msg: string, tone: 'success' | 'error' | 'warning') => void;
}

const STAGES: SupplierOrder['current_status'][] = ['Placed', 'Processing', 'Dispatched', 'In Transit', 'Delivered'];

export function SupplyChainView({ globalSearch, onDataChanged, onNotify }: SupplyChainViewProps) {
  const [orders, setOrders] = useState<SupplierOrder[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [delayedOnly, setDelayedOnly] = useState(false);

  // Add Order Modal
  const [orderModalOpen, setOrderModalOpen] = useState(false);
  const [newSupplierId, setNewSupplierId] = useState('');
  const [newProductId, setNewProductId] = useState('');
  const [newQty, setNewQty] = useState('100');
  const [newExpectedDate, setNewExpectedDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 5);
    return d.toISOString().slice(0, 10);
  });
  const [newStage, setNewStage] = useState<SupplierOrder['current_status']>('Placed');

  // Update Order Modal
  const [editingOrder, setEditingOrder] = useState<SupplierOrder | null>(null);
  const [editStage, setEditStage] = useState<SupplierOrder['current_status']>('In Transit');
  const [editExpectedDate, setEditExpectedDate] = useState('');
  const [editReason, setEditReason] = useState('');

  // Add Supplier Modal
  const [supModalOpen, setSupModalOpen] = useState(false);
  const [supName, setSupName] = useState('');
  const [supContact, setSupContact] = useState('');
  const [supProducts, setSupProducts] = useState('');
  const [supPerf, setSupPerf] = useState<'Reliable' | 'Watchlist' | 'Delayed'>('Reliable');

  async function loadAll() {
    setLoading(true);
    try {
      const effectiveSearch = search || globalSearch;
      const params = new URLSearchParams();
      if (effectiveSearch) params.set('search', effectiveSearch);
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (delayedOnly) params.set('delayedOnly', 'true');

      const [oRes, sRes, pRes] = await Promise.all([
        apiFetch<{ orders: SupplierOrder[] }>(`/api/supply-chain/orders?${params.toString()}`),
        apiFetch<{ suppliers: Supplier[] }>(`/api/supply-chain/suppliers?search=${encodeURIComponent(effectiveSearch)}`),
        apiFetch<{ products: Product[] }>('/api/products'),
      ]);

      setOrders(oRes.orders);
      setSuppliers(sRes.suppliers);
      setProducts(pRes.products);
      if (!newSupplierId && sRes.suppliers.length > 0) setNewSupplierId(String(sRes.suppliers[0].id));
      if (!newProductId && pRes.products.length > 0) setNewProductId(String(pRes.products[0].id));
    } catch (err: any) {
      onNotify(err?.message || 'Failed to load supply chain data.', 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, [search, globalSearch, statusFilter, delayedOnly]);

  async function handleCreateOrder(e: FormEvent) {
    e.preventDefault();
    try {
      const res = await apiFetch<{ order_code: string }>('/api/supply-chain/orders', {
        method: 'POST',
        body: JSON.stringify({
          supplier_id: Number(newSupplierId),
          product_id: Number(newProductId),
          quantity: Number(newQty),
          expected_delivery_date: newExpectedDate,
          current_status: newStage,
        }),
      });
      setOrderModalOpen(false);
      onNotify(`Supplier order ${res.order_code} created.`, 'success');
      await loadAll();
      onDataChanged();
    } catch (err: any) {
      onNotify(err?.message || 'Failed to create supplier order.', 'error');
    }
  }

  function openEditOrder(order: SupplierOrder) {
    setEditingOrder(order);
    setEditStage(order.current_status);
    setEditExpectedDate(order.expected_delivery_date);
    setEditReason('');
  }

  async function handleUpdateOrder(e: FormEvent) {
    e.preventDefault();
    if (!editingOrder) return;
    try {
      await apiFetch(`/api/supply-chain/orders/${editingOrder.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          current_status: editStage,
          expected_delivery_date: editExpectedDate,
          reason: editReason || `Stage updated to ${editStage}`,
        }),
      });
      setEditingOrder(null);
      onNotify(`Updated ${editingOrder.order_code} to ${editStage}.`, 'success');
      await loadAll();
      onDataChanged();
    } catch (err: any) {
      onNotify(err?.message || 'Failed to update supplier order.', 'error');
    }
  }

  async function handleCreateSupplier(e: FormEvent) {
    e.preventDefault();
    try {
      const res = await apiFetch<{ supplier_code: string }>('/api/supply-chain/suppliers', {
        method: 'POST',
        body: JSON.stringify({
          name: supName,
          contact: supContact,
          supplied_products: supProducts,
          performance_status: supPerf,
        }),
      });
      setSupModalOpen(false);
      setSupName('');
      setSupContact('');
      setSupProducts('');
      onNotify(`Registered supplier ${res.supplier_code}.`, 'success');
      await loadAll();
      onDataChanged();
    } catch (err: any) {
      onNotify(err?.message || 'Failed to add supplier.', 'error');
    }
  }

  const overdueOrders = orders.filter((o) => o.computed_delayed === 1);

  return (
    <div className="space-y-6">
      {/* Overdue Orders Alert Banner */}
      {overdueOrders.length > 0 && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-red-600 mt-0.5 shrink-0" />
            <div>
              <div className="text-sm font-semibold text-red-900">
                {overdueOrders.length} Overdue Supplier {overdueOrders.length === 1 ? 'Delivery' : 'Deliveries'} Detected
              </div>
              <div className="text-xs text-red-700 mt-0.5">
                {overdueOrders
                  .map((o) => `${o.order_code} (${o.product_sku} · ${o.supplier_name} · Due ${o.expected_delivery_date})`)
                  .join(' · ')}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setDelayedOnly((v) => !v)}
            className="px-3 py-1.5 text-xs font-medium text-red-700 bg-white border border-red-300 hover:bg-red-100 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
          >
            {delayedOnly ? 'Show All Orders' : 'Filter Overdue Only'}
          </button>
        </div>
      )}

      {/* Header & Filters */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">Supply Chain & Purchase Orders</h2>
            <p className="text-xs text-slate-500">Track supplier shipments across Placed, Processing, Dispatched, In Transit, and Delivered stages</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setOrderModalOpen(true)}
              className="px-3.5 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Supplier Order</span>
            </button>
            <button
              type="button"
              onClick={() => setSupModalOpen(true)}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Building2 className="w-3.5 h-3.5" />
              <span>Add Supplier</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search PO code, supplier, or product SKU..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md text-slate-700"
          >
            <option value="all">All Shipment Stages</option>
            {STAGES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Supplier Orders Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h3 className="font-display text-sm font-semibold text-slate-900">Active & Historical Purchase Orders</h3>
          <span className="text-xs font-mono text-slate-500">{orders.length} orders</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                <th className="py-2.5 px-4">Order ID</th>
                <th className="py-2.5 px-4">Supplier</th>
                <th className="py-2.5 px-4">Product</th>
                <th className="py-2.5 px-4 text-right">Qty</th>
                <th className="py-2.5 px-4">Order Date</th>
                <th className="py-2.5 px-4">Expected Delivery</th>
                <th className="py-2.5 px-4">Stage</th>
                <th className="py-2.5 px-4">Schedule Status</th>
                <th className="py-2.5 px-4 text-right">Updated</th>
                <th className="py-2.5 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {loading ? (
                <tr>
                  <td colSpan={10} className="py-8 text-center text-slate-500">
                    Loading supplier orders...
                  </td>
                </tr>
              ) : orders.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-8 text-center text-slate-500">
                    No supplier orders match your filters.
                  </td>
                </tr>
              ) : (
                orders.map((order) => {
                  const isOverdue = order.computed_delayed === 1;
                  return (
                    <tr key={order.id} className={isOverdue ? 'bg-red-50/70 hover:bg-red-50' : 'hover:bg-slate-50'}>
                      <td className="py-3 px-4 font-mono font-semibold text-slate-900">{order.order_code}</td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{order.supplier_name}</div>
                        <div className="text-[11px] text-slate-500">{order.supplier_code}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{order.product_name}</div>
                        <div className="font-mono text-[11px] text-slate-500">{order.product_sku}</div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold text-slate-900">{order.quantity}</td>
                      <td className="py-3 px-4 font-mono text-slate-600">{order.order_date}</td>
                      <td className={`py-3 px-4 font-mono ${isOverdue ? 'font-bold text-red-700' : 'text-slate-700'}`}>
                        {order.expected_delivery_date}
                      </td>
                      <td className="py-3 px-4">
                        <span className="inline-flex items-center gap-1 font-medium text-slate-800">
                          <Truck className="w-3.5 h-3.5 text-blue-600" />
                          {order.current_status}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        {isOverdue ? (
                          <span className="font-bold text-red-700">OVERDUE</span>
                        ) : order.current_status === 'Delivered' ? (
                          <span className="font-medium text-emerald-700">Delivered</span>
                        ) : (
                          <span className="text-slate-600">On Schedule</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-slate-500 whitespace-nowrap">
                        {formatTimeShort(order.last_updated)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => openEditOrder(order)}
                          className="px-2.5 py-1 text-[11px] font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                        >
                          <Edit3 className="w-3 h-3" />
                          Update
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Suppliers Directory */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h3 className="font-display text-sm font-semibold text-slate-900">Approved Suppliers Directory</h3>
          <span className="text-xs font-mono text-slate-500">{suppliers.length} suppliers</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                <th className="py-2.5 px-4">Supplier ID</th>
                <th className="py-2.5 px-4">Supplier Name</th>
                <th className="py-2.5 px-4">Contact</th>
                <th className="py-2.5 px-4">Supplied Products</th>
                <th className="py-2.5 px-4">Performance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {suppliers.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50">
                  <td className="py-2.5 px-4 font-mono font-semibold text-slate-900">{s.supplier_code}</td>
                  <td className="py-2.5 px-4 font-medium text-slate-900">{s.name}</td>
                  <td className="py-2.5 px-4 text-slate-600">{s.contact}</td>
                  <td className="py-2.5 px-4 text-slate-600">{s.supplied_products}</td>
                  <td className="py-2.5 px-4">
                    <span
                      className={
                        s.performance_status === 'Reliable'
                          ? 'font-medium text-emerald-700'
                          : s.performance_status === 'Watchlist'
                          ? 'font-medium text-amber-700'
                          : 'font-semibold text-red-700'
                      }
                    >
                      {s.performance_status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* New Supplier Order Modal */}
      {orderModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 shadow-xl">
            <h3 className="font-display text-base font-semibold text-slate-900 mb-4">New Supplier Purchase Order</h3>
            <form onSubmit={handleCreateOrder} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Supplier</label>
                <select
                  value={newSupplierId}
                  onChange={(e) => setNewSupplierId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  required
                >
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.supplier_code})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Product</label>
                <select
                  value={newProductId}
                  onChange={(e) => setNewProductId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  required
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.sku})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Quantity</label>
                  <input
                    type="number"
                    min={1}
                    value={newQty}
                    onChange={(e) => setNewQty(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Expected Delivery</label>
                  <input
                    type="date"
                    value={newExpectedDate}
                    onChange={(e) => setNewExpectedDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
                    required
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Initial Stage</label>
                <select
                  value={newStage}
                  onChange={(e) => setNewStage(e.target.value as SupplierOrder['current_status'])}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                >
                  {STAGES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setOrderModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md cursor-pointer"
                >
                  Create Order
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Update Order Modal */}
      {editingOrder && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 shadow-xl">
            <h3 className="font-display text-base font-semibold text-slate-900 mb-1">
              Update Shipment ({editingOrder.order_code})
            </h3>
            <p className="text-xs text-slate-500 mb-4">
              {editingOrder.product_name} ({editingOrder.product_sku}) · {editingOrder.supplier_name}
            </p>
            <form onSubmit={handleUpdateOrder} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Shipment Stage</label>
                <select
                  value={editStage}
                  onChange={(e) => setEditStage(e.target.value as SupplierOrder['current_status'])}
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
                <label className="block text-xs font-medium text-slate-700 mb-1">Expected Delivery Date</label>
                <input
                  type="date"
                  value={editExpectedDate}
                  onChange={(e) => setEditExpectedDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Update Note</label>
                <input
                  type="text"
                  value={editReason}
                  onChange={(e) => setEditReason(e.target.value)}
                  placeholder="Carrier update, revised ETA, or receiving note"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingOrder(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md cursor-pointer"
                >
                  Save Shipment Update
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Supplier Modal */}
      {supModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 shadow-xl">
            <h3 className="font-display text-base font-semibold text-slate-900 mb-4">Register New Supplier</h3>
            <form onSubmit={handleCreateSupplier} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Supplier Name</label>
                <input
                  type="text"
                  value={supName}
                  onChange={(e) => setSupName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Contact Details</label>
                <input
                  type="text"
                  value={supContact}
                  onChange={(e) => setSupContact(e.target.value)}
                  placeholder="+91 98422 XXXXX · email@supplier.in"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Supplied Products</label>
                <input
                  type="text"
                  value={supProducts}
                  onChange={(e) => setSupProducts(e.target.value)}
                  placeholder="Steel Forgings, Shafts"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Performance Status</label>
                <select
                  value={supPerf}
                  onChange={(e) => setSupPerf(e.target.value as 'Reliable' | 'Watchlist' | 'Delayed')}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                >
                  <option value="Reliable">Reliable</option>
                  <option value="Watchlist">Watchlist</option>
                  <option value="Delayed">Delayed</option>
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSupModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md cursor-pointer"
                >
                  Add Supplier
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

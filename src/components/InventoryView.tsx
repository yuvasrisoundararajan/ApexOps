import { useEffect, useState, type FormEvent } from 'react';
import { Plus, QrCode, ArrowDownUp, AlertTriangle, CheckCircle2, Edit3, PackagePlus, Search } from 'lucide-react';
import { apiFetch, formatINR, formatTimeShort } from '../lib/api.ts';
import type { AuthUser, InventoryTransaction, Product, Supplier } from '../types.ts';

interface InventoryViewProps {
  currentUser: AuthUser;
  globalSearch: string;
  onDataChanged: () => void;
  onNotify: (msg: string, tone: 'success' | 'error' | 'warning') => void;
}

export function InventoryView({ currentUser, globalSearch, onDataChanged, onNotify }: InventoryViewProps) {
  const [products, setProducts] = useState<Product[]>([]);
  const [transactions, setTransactions] = useState<InventoryTransaction[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [lowStockOnly, setLowStockOnly] = useState(false);

  // Stock Transaction Modal
  const [txOpen, setTxOpen] = useState(false);
  const [txProductId, setTxProductId] = useState<number>(0);
  const [txType, setTxType] = useState<'Stock-In' | 'Stock-Out' | 'Adjustment'>('Stock-Out');
  const [txQty, setTxQty] = useState('');
  const [txRemarks, setTxRemarks] = useState('');
  const [txSubmitting, setTxSubmitting] = useState(false);
  const [txSourceNote, setTxSourceNote] = useState<string | null>(null);

  // Add/Edit Product Modal
  const [prodModalOpen, setProdModalOpen] = useState(false);
  const [editingProd, setEditingProd] = useState<Product | null>(null);
  const [prodName, setProdName] = useState('');
  const [prodSku, setProdSku] = useState('');
  const [prodCat, setProdCat] = useState('');
  const [prodQty, setProdQty] = useState('');
  const [prodReorder, setProdReorder] = useState('');
  const [prodPrice, setProdPrice] = useState('');
  const [prodSupplierId, setProdSupplierId] = useState('');

  async function loadAll() {
    setLoading(true);
    try {
      const effectiveSearch = search || globalSearch;
      const params = new URLSearchParams();
      if (effectiveSearch) params.set('search', effectiveSearch);
      if (category !== 'all') params.set('category', category);
      if (lowStockOnly) params.set('lowStockOnly', 'true');

      const [pRes, tRes, sRes] = await Promise.all([
        apiFetch<{ products: Product[] }>(`/api/products?${params.toString()}`),
        apiFetch<{ transactions: InventoryTransaction[] }>('/api/inventory/transactions'),
        apiFetch<{ suppliers: Supplier[] }>('/api/supply-chain/suppliers'),
      ]);
      setProducts(pRes.products);
      setTransactions(tRes.transactions);
      setSuppliers(sRes.suppliers);
    } catch (err: any) {
      onNotify(err?.message || 'Failed to load inventory data.', 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, [search, globalSearch, category, lowStockOnly]);

  function openTransactionModal(product: Product, type: 'Stock-In' | 'Stock-Out' | 'Adjustment', sourceNote?: string) {
    setTxProductId(product.id);
    setTxType(type);
    setTxQty('');
    setTxRemarks(sourceNote ? 'Quick-scan stock-out dispatch' : '');
    setTxSourceNote(sourceNote || null);
    setTxOpen(true);
  }

  function handleQrQuickScan() {
    const sku104 = products.find((p) => p.sku === 'SKU-104') || products[0];
    if (!sku104) {
      onNotify('SKU-104 not found in current filtered list. Clear filters to scan SKU-104.', 'warning');
      return;
    }
    openTransactionModal(
      sku104,
      'Stock-Out',
      `Simulated QR Quick-Scan identified ${sku104.name} (${sku104.sku})`
    );
  }

  async function handleTransactionSubmit(e: FormEvent) {
    e.preventDefault();
    setTxSubmitting(true);
    try {
      const res = await apiFetch<{
        product: Product;
        alertEvaluation: {
          lowStockAlertTriggered: boolean;
          lowStockAlertResolved: boolean;
          delayedOrdersFlagged: Array<{
            order_code: string;
            supplier_name: string;
            expected_delivery_date: string;
            current_status: string;
          }>;
        };
      }>('/api/inventory/transactions', {
        method: 'POST',
        body: JSON.stringify({
          product_id: txProductId,
          transaction_type: txType,
          quantity: Number(txQty),
          remarks: txRemarks,
        }),
      });

      setTxOpen(false);
      await loadAll();
      onDataChanged();

      if (res.alertEvaluation.lowStockAlertTriggered) {
        const delayed = res.alertEvaluation.delayedOrdersFlagged;
        if (delayed.length > 0) {
          onNotify(
            `LOW STOCK ALERT: ${res.product.name} (${res.product.sku}) dropped to ${res.product.available_quantity} units (< ${res.product.reorder_level}). Linked order ${delayed[0].order_code} (${delayed[0].supplier_name}) flagged OVERDUE!`,
            'warning'
          );
        } else {
          onNotify(
            `LOW STOCK ALERT: ${res.product.name} (${res.product.sku}) is now ${res.product.available_quantity} units (below reorder level ${res.product.reorder_level}).`,
            'warning'
          );
        }
      } else if (res.alertEvaluation.lowStockAlertResolved) {
        onNotify(
          `Stock replenished: ${res.product.name} (${res.product.sku}) restored to ${res.product.available_quantity} units. Low-stock alert resolved.`,
          'success'
        );
      } else {
        onNotify(
          `${txType} recorded for ${res.product.sku}. New available quantity: ${res.product.available_quantity} units.`,
          'success'
        );
      }
    } catch (err: any) {
      onNotify(err?.message || 'Transaction failed.', 'error');
    } finally {
      setTxSubmitting(false);
    }
  }

  function openAddProduct() {
    setEditingProd(null);
    setProdName('');
    setProdSku('');
    setProdCat('Machined Shafts');
    setProdQty('50');
    setProdReorder('25');
    setProdPrice('1200');
    setProdSupplierId(suppliers[0]?.id ? String(suppliers[0].id) : '');
    setProdModalOpen(true);
  }

  function openEditProduct(p: Product) {
    setEditingProd(p);
    setProdName(p.name);
    setProdSku(p.sku);
    setProdCat(p.category);
    setProdQty(String(p.available_quantity));
    setProdReorder(String(p.reorder_level));
    setProdPrice(String(p.unit_price));
    setProdSupplierId(p.supplier_id ? String(p.supplier_id) : '');
    setProdModalOpen(true);
  }

  async function handleProductSave(e: FormEvent) {
    e.preventDefault();
    try {
      if (editingProd) {
        await apiFetch(`/api/products/${editingProd.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            name: prodName,
            category: prodCat,
            reorder_level: Number(prodReorder),
            unit_price: Number(prodPrice),
            supplier_id: prodSupplierId ? Number(prodSupplierId) : null,
          }),
        });
        onNotify(`Updated product ${editingProd.sku}.`, 'success');
      } else {
        await apiFetch('/api/products', {
          method: 'POST',
          body: JSON.stringify({
            name: prodName,
            sku: prodSku,
            category: prodCat,
            available_quantity: Number(prodQty),
            reorder_level: Number(prodReorder),
            unit_price: Number(prodPrice),
            supplier_id: prodSupplierId ? Number(prodSupplierId) : null,
          }),
        });
        onNotify(`Created product ${prodSku.toUpperCase()}.`, 'success');
      }
      setProdModalOpen(false);
      await loadAll();
      onDataChanged();
    } catch (err: any) {
      onNotify(err?.message || 'Failed to save product.', 'error');
    }
  }

  async function handleApproveReplenishment(product: Product) {
    try {
      const res = await apiFetch<{ orderCode: string; quantity: number }>(`/api/inventory/replenish/${product.id}`, {
        method: 'POST',
        body: JSON.stringify({
          reason: `Replenishment approved for ${product.sku} by ${currentUser.full_name}`,
        }),
      });
      onNotify(`Replenishment PO ${res.orderCode} placed for ${res.quantity} units of ${product.sku}.`, 'success');
      onDataChanged();
    } catch (err: any) {
      onNotify(err?.message || 'Replenishment approval failed.', 'error');
    }
  }

  const categories = Array.from(new Set(products.map((p) => p.category)));
  const lowStockCount = products.filter((p) => p.available_quantity < p.reorder_level).length;

  return (
    <div className="space-y-6">
      {/* Top Action & QR Quick-Scan Strip */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between gap-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-900">Factory Inventory Control</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Live stock balances with automatic low-stock detection and supplier delay correlation
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const first = products[0];
                  if (first) openTransactionModal(first, 'Stock-Out');
                }}
                className="px-3.5 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ArrowDownUp className="w-3.5 h-3.5" />
                <span>Record Transaction</span>
              </button>
              <button
                type="button"
                onClick={openAddProduct}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Product</span>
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
                placeholder="Search SKU, product name, or category..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="all">All Categories</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setLowStockOnly((v) => !v)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                lowStockOnly
                  ? 'bg-red-50 border-red-300 text-red-700'
                  : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
            >
              Low Stock Only ({lowStockCount})
            </button>
          </div>
        </div>

        {/* Simulated QR Quick-Scan Card */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-lg p-5 flex items-center justify-between gap-4">
          <div>
            <div className="text-[11px] font-semibold text-blue-700 mb-1">Simulated QR Quick-Scan</div>
            <div className="text-sm font-semibold text-slate-900">CNC Steel Shafts (SKU-104)</div>
            <p className="text-xs text-slate-500 mt-1">
              Click the sample QR badge to simulate scanning SKU-104 and launch a pre-filled Stock-Out form.
            </p>
          </div>
          <button
            type="button"
            onClick={handleQrQuickScan}
            title="Click to simulate scanning SKU-104 QR badge"
            className="p-3 bg-slate-900 hover:bg-blue-700 text-white rounded-lg transition-colors flex flex-col items-center gap-1 shrink-0 cursor-pointer"
          >
            <QrCode className="w-10 h-10" />
            <span className="font-mono text-[10px] font-semibold">SKU-104</span>
          </button>
        </div>
      </div>

      {/* Inventory Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h3 className="font-display text-sm font-semibold text-slate-900">Product Stock Register</h3>
          <span className="text-xs font-mono text-slate-500">{products.length} products</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                <th className="py-2.5 px-4">ID / SKU</th>
                <th className="py-2.5 px-4">Product Name</th>
                <th className="py-2.5 px-4">Category</th>
                <th className="py-2.5 px-4 text-right">Available Qty</th>
                <th className="py-2.5 px-4 text-right">Reorder Level</th>
                <th className="py-2.5 px-4 text-right">Unit Price</th>
                <th className="py-2.5 px-4">Supplier</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {loading ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-500">
                    Loading inventory records...
                  </td>
                </tr>
              ) : products.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-500">
                    No products match your search or category filter.
                  </td>
                </tr>
              ) : (
                products.map((p) => {
                  const isLow = p.available_quantity < p.reorder_level;
                  return (
                    <tr key={p.id} className={isLow ? 'bg-red-50/70 hover:bg-red-50' : 'hover:bg-slate-50'}>
                      <td className="py-3 px-4 font-mono">
                        <div className="font-semibold text-slate-900">{p.sku}</div>
                        <div className="text-[11px] text-slate-500">{p.product_code}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{p.name}</div>
                        {isLow && (
                          <div className="text-[11px] font-medium text-red-700">
                            Replenishment review recommended
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-slate-600">{p.category}</td>
                      <td className={`py-3 px-4 text-right font-mono font-bold ${isLow ? 'text-red-700' : 'text-slate-900'}`}>
                        {p.available_quantity}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-slate-600">{p.reorder_level}</td>
                      <td className="py-3 px-4 text-right font-mono text-slate-700">{formatINR(p.unit_price)}</td>
                      <td className="py-3 px-4 text-slate-600">{p.supplier_name || 'Unassigned'}</td>
                      <td className="py-3 px-4">
                        {isLow ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-red-700">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            Low Stock
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Healthy
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openTransactionModal(p, 'Stock-Out')}
                            className="px-2.5 py-1 text-[11px] font-medium text-white bg-blue-600 hover:bg-blue-700 rounded transition-colors whitespace-nowrap cursor-pointer"
                          >
                            Record Stock-Out
                          </button>
                          <button
                            type="button"
                            onClick={() => openTransactionModal(p, 'Stock-In')}
                            className="px-2 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded transition-colors whitespace-nowrap cursor-pointer"
                          >
                            Stock-In
                          </button>
                          {isLow && (
                            <button
                              type="button"
                              onClick={() => handleApproveReplenishment(p)}
                              className="px-2 py-1 text-[11px] font-medium text-amber-800 bg-amber-100 hover:bg-amber-200 rounded transition-colors inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                              title="Approve Replenishment PO"
                            >
                              <PackagePlus className="w-3 h-3" />
                              Replenish
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openEditProduct(p)}
                            className="p-1.5 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-100 cursor-pointer"
                            title="Edit Product"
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

      {/* Transaction History */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900">Stock Transaction Ledger</h3>
            <p className="text-xs text-slate-500">Complete audit of Stock-In, Stock-Out, and authorized adjustments</p>
          </div>
          <span className="text-xs font-mono text-slate-500">{transactions.length} entries</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                <th className="py-2.5 px-4">Transaction ID</th>
                <th className="py-2.5 px-4">Product / SKU</th>
                <th className="py-2.5 px-4">Type</th>
                <th className="py-2.5 px-4 text-right">Qty</th>
                <th className="py-2.5 px-4 text-right">Prev</th>
                <th className="py-2.5 px-4 text-right">New</th>
                <th className="py-2.5 px-4">User</th>
                <th className="py-2.5 px-4">Remarks</th>
                <th className="py-2.5 px-4 text-right">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {transactions.map((tx) => {
                const typeColor =
                  tx.transaction_type === 'Stock-In'
                    ? 'text-emerald-700 font-semibold'
                    : tx.transaction_type === 'Stock-Out'
                    ? 'text-red-700 font-semibold'
                    : 'text-amber-700 font-semibold';
                return (
                  <tr key={tx.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono font-medium text-slate-900">{tx.transaction_code}</td>
                    <td className="py-2.5 px-4">
                      <span className="font-medium text-slate-900">{tx.product_name}</span>{' '}
                      <span className="font-mono text-slate-500">({tx.sku})</span>
                    </td>
                    <td className={`py-2.5 px-4 ${typeColor}`}>{tx.transaction_type}</td>
                    <td className="py-2.5 px-4 text-right font-mono font-semibold text-slate-900">{tx.quantity}</td>
                    <td className="py-2.5 px-4 text-right font-mono text-slate-500">{tx.previous_quantity}</td>
                    <td className="py-2.5 px-4 text-right font-mono font-semibold text-slate-900">{tx.new_quantity}</td>
                    <td className="py-2.5 px-4 text-slate-700">{tx.username}</td>
                    <td className="py-2.5 px-4 text-slate-600 max-w-xs truncate">{tx.remarks || '—'}</td>
                    <td className="py-2.5 px-4 text-right font-mono text-slate-500 whitespace-nowrap">
                      {formatTimeShort(tx.timestamp)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Stock Transaction Modal */}
      {txOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 shadow-xl">
            <h3 className="font-display text-base font-semibold text-slate-900 mb-1">
              Record Stock Transaction
            </h3>
            <p className="text-xs text-slate-500 mb-4">
              Updates product stock immediately and runs the low-stock alert engine.
            </p>

            {txSourceNote && (
              <div className="mb-4 p-2.5 rounded-md bg-blue-50 border border-blue-200 text-xs text-blue-800 font-medium">
                {txSourceNote}
              </div>
            )}

            <form onSubmit={handleTransactionSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Product</label>
                <select
                  value={txProductId}
                  onChange={(e) => setTxProductId(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                  required
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.sku}) — Available: {p.available_quantity} · Reorder: {p.reorder_level}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Transaction Type</label>
                <select
                  value={txType}
                  onChange={(e) => setTxType(e.target.value as 'Stock-In' | 'Stock-Out' | 'Adjustment')}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="Stock-Out">Stock-Out (Deduct from available)</option>
                  <option value="Stock-In">Stock-In (Add to available)</option>
                  <option value="Adjustment">Adjustment (Set authorized quantity)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {txType === 'Adjustment' ? 'New Authorized Quantity' : 'Transaction Quantity'}
                </label>
                <input
                  type="number"
                  min={txType === 'Adjustment' ? 0 : 1}
                  step={1}
                  value={txQty}
                  onChange={(e) => setTxQty(e.target.value)}
                  placeholder={txType === 'Stock-Out' ? 'e.g. 80' : 'Enter quantity'}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                  autoFocus
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Remarks</label>
                <input
                  type="text"
                  value={txRemarks}
                  onChange={(e) => setTxRemarks(e.target.value)}
                  placeholder="Production batch, dispatch ref, or audit reason"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setTxOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={txSubmitting}
                  className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-md cursor-pointer"
                >
                  {txSubmitting ? 'Saving...' : 'Submit Transaction'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add/Edit Product Modal */}
      {prodModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg p-6 shadow-xl">
            <h3 className="font-display text-base font-semibold text-slate-900 mb-4">
              {editingProd ? `Edit Product (${editingProd.sku})` : 'Add New Product'}
            </h3>
            <form onSubmit={handleProductSave} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Product Name</label>
                  <input
                    type="text"
                    value={prodName}
                    onChange={(e) => setProdName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">SKU</label>
                  <input
                    type="text"
                    value={prodSku}
                    onChange={(e) => setProdSku(e.target.value)}
                    disabled={Boolean(editingProd)}
                    placeholder="SKU-109"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md disabled:bg-slate-100"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
                  <input
                    type="text"
                    value={prodCat}
                    onChange={(e) => setProdCat(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Supplier</label>
                  <select
                    value={prodSupplierId}
                    onChange={(e) => setProdSupplierId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  >
                    <option value="">Unassigned</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {!editingProd && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Initial Qty</label>
                    <input
                      type="number"
                      min={0}
                      value={prodQty}
                      onChange={(e) => setProdQty(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
                      required
                    />
                  </div>
                )}
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Reorder Level</label>
                  <input
                    type="number"
                    min={0}
                    value={prodReorder}
                    onChange={(e) => setProdReorder(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Unit Price (INR)</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={prodPrice}
                    onChange={(e) => setProdPrice(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
                    required
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setProdModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md cursor-pointer"
                >
                  {editingProd ? 'Save Changes' : 'Create Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

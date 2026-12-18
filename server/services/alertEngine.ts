import { db } from '../database.ts';

export interface AlertEvaluationResult {
  lowStockAlertTriggered: boolean;
  lowStockAlertResolved: boolean;
  delayedOrdersFlagged: Array<{
    order_code: string;
    supplier_name: string;
    expected_delivery_date: string;
    current_status: string;
  }>;
}

function todayDateStr(): string {
  return new Date().toISOString().slice(0, 10);
}

function upsertDeduplicatedAlert(params: {
  category: 'Low Stock' | 'Delayed Shipment' | 'Customer Follow-up' | 'Attendance Exception' | 'Inventory Update' | 'Order Update';
  title: string;
  description: string;
  priority: 'Critical' | 'High' | 'Medium' | 'Low';
  related_type: string;
  related_id: number;
  related_label: string;
}): { created: boolean; updated: boolean } {
  const nowIso = new Date().toISOString();
  const existing = db.prepare(`
    SELECT id FROM Alerts
    WHERE status = 'Active'
      AND category = ?
      AND related_type = ?
      AND related_id = ?
    LIMIT 1
  `).get(params.category, params.related_type, params.related_id) as { id: number } | undefined;

  if (existing) {
    db.prepare(`
      UPDATE Alerts
      SET title = ?, description = ?, priority = ?, related_label = ?, updated_at = ?
      WHERE id = ?
    `).run(params.title, params.description, params.priority, params.related_label, nowIso, existing.id);
    return { created: false, updated: true };
  }

  db.prepare(`
    INSERT INTO Alerts (
      category, title, description, priority, related_type, related_id, related_label,
      status, is_read, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'Active', 0, ?, ?)
  `).run(
    params.category,
    params.title,
    params.description,
    params.priority,
    params.related_type,
    params.related_id,
    params.related_label,
    nowIso,
    nowIso
  );
  return { created: true, updated: false };
}

export function evaluateProductLowStock(productId: number): AlertEvaluationResult {
  const result: AlertEvaluationResult = {
    lowStockAlertTriggered: false,
    lowStockAlertResolved: false,
    delayedOrdersFlagged: [],
  };

  const product = db.prepare(`
    SELECT p.*, s.name as supplier_name
    FROM Products p
    LEFT JOIN Suppliers s ON p.supplier_id = s.id
    WHERE p.id = ?
  `).get(productId) as {
    id: number;
    name: string;
    sku: string;
    available_quantity: number;
    reorder_level: number;
    supplier_name: string | null;
  } | undefined;

  if (!product) return result;

  const nowIso = new Date().toISOString();
  const today = todayDateStr();

  if (product.available_quantity < product.reorder_level) {
    const deficit = product.reorder_level - product.available_quantity;
    upsertDeduplicatedAlert({
      category: 'Low Stock',
      title: `Low Stock: ${product.name} (${product.sku})`,
      description: `Available stock is ${product.available_quantity} units (${deficit} below reorder level of ${product.reorder_level}). Replenishment review recommended.`,
      priority: product.available_quantity === 0 ? 'Critical' : 'High',
      related_type: 'product',
      related_id: product.id,
      related_label: `${product.sku} · ${product.name}`,
    });
    result.lowStockAlertTriggered = true;

    // Supplier Connection: check linked supplier orders that are overdue and not Delivered
    const linkedOrders = db.prepare(`
      SELECT so.*, s.name as supplier_name
      FROM Supplier_Orders so
      JOIN Suppliers s ON so.supplier_id = s.id
      WHERE so.product_id = ?
        AND so.current_status != 'Delivered'
        AND so.expected_delivery_date < ?
    `).all(product.id, today) as Array<{
      id: number;
      order_code: string;
      supplier_name: string;
      expected_delivery_date: string;
      current_status: string;
    }>;

    for (const order of linkedOrders) {
      db.prepare(`UPDATE Supplier_Orders SET is_delayed = 1, last_updated = ? WHERE id = ?`).run(nowIso, order.id);

      upsertDeduplicatedAlert({
        category: 'Delayed Shipment',
        title: `Overdue Supplier Order: ${order.order_code} (${product.sku})`,
        description: `Supplier ${order.supplier_name} missed expected delivery (${order.expected_delivery_date}). Current status: ${order.current_status}. Impacted low-stock SKU: ${product.sku}.`,
        priority: 'High',
        related_type: 'supplier_order',
        related_id: order.id,
        related_label: `${order.order_code} · ${order.supplier_name}`,
      });

      result.delayedOrdersFlagged.push({
        order_code: order.order_code,
        supplier_name: order.supplier_name,
        expected_delivery_date: order.expected_delivery_date,
        current_status: order.current_status,
      });
    }
  } else {
    const resolveRes = db.prepare(`
      UPDATE Alerts
      SET status = 'Resolved', updated_at = ?
      WHERE status = 'Active'
        AND category = 'Low Stock'
        AND related_type = 'product'
        AND related_id = ?
    `).run(nowIso, product.id);
    if (resolveRes.changes > 0) {
      result.lowStockAlertResolved = true;
    }
  }

  return result;
}

export function syncSupplierOrderDelay(orderId?: number, createAlerts = true): void {
  const today = todayDateStr();
  const nowIso = new Date().toISOString();

  const orders = orderId
    ? (db.prepare(`
        SELECT so.*, s.name as supplier_name, p.sku as product_sku, p.name as product_name
        FROM Supplier_Orders so
        JOIN Suppliers s ON so.supplier_id = s.id
        JOIN Products p ON so.product_id = p.id
        WHERE so.id = ?
      `).all(orderId) as Array<any>)
    : (db.prepare(`
        SELECT so.*, s.name as supplier_name, p.sku as product_sku, p.name as product_name
        FROM Supplier_Orders so
        JOIN Suppliers s ON so.supplier_id = s.id
        JOIN Products p ON so.product_id = p.id
      `).all() as Array<any>);

  for (const order of orders) {
    const isOverdue = order.current_status !== 'Delivered' && order.expected_delivery_date < today;
    db.prepare(`UPDATE Supplier_Orders SET is_delayed = ? WHERE id = ?`).run(isOverdue ? 1 : 0, order.id);

    if (!isOverdue) {
      db.prepare(`
        UPDATE Alerts
        SET status = 'Resolved', updated_at = ?
        WHERE status = 'Active'
          AND category = 'Delayed Shipment'
          AND related_type = 'supplier_order'
          AND related_id = ?
      `).run(nowIso, order.id);
    } else if (createAlerts) {
      upsertDeduplicatedAlert({
        category: 'Delayed Shipment',
        title: `Overdue Supplier Order: ${order.order_code} (${order.product_sku})`,
        description: `Supplier ${order.supplier_name} missed expected delivery (${order.expected_delivery_date}). Current status: ${order.current_status}.`,
        priority: 'High',
        related_type: 'supplier_order',
        related_id: order.id,
        related_label: `${order.order_code} · ${order.supplier_name}`,
      });
    }
  }
}

export function syncCustomerFollowUpAlert(customerId: number): void {
  const today = todayDateStr();
  const nowIso = new Date().toISOString();
  const c = db.prepare(`SELECT * FROM Customers WHERE id = ?`).get(customerId) as any;
  if (!c) return;

  const isOverdue = c.status !== 'Completed' && c.next_follow_up_date < today;
  if (isOverdue) {
    upsertDeduplicatedAlert({
      category: 'Customer Follow-up',
      title: `Overdue Follow-up: ${c.company}`,
      description: `Scheduled follow-up for ${c.name} (${c.order_reference || c.customer_code}) was due on ${c.next_follow_up_date}.`,
      priority: 'Medium',
      related_type: 'customer',
      related_id: c.id,
      related_label: `${c.customer_code} · ${c.company}`,
    });
  } else {
    db.prepare(`
      UPDATE Alerts SET status = 'Resolved', updated_at = ?
      WHERE status = 'Active' AND category = 'Customer Follow-up' AND related_type = 'customer' AND related_id = ?
    `).run(nowIso, c.id);
  }
}

export function createOperationalAlert(params: {
  category: 'Inventory Update' | 'Order Update' | 'Attendance Exception';
  title: string;
  description: string;
  priority: 'Critical' | 'High' | 'Medium' | 'Low';
  related_type: string;
  related_id: number;
  related_label: string;
}): void {
  const nowIso = new Date().toISOString();
  db.prepare(`
    INSERT INTO Alerts (
      category, title, description, priority, related_type, related_id, related_label,
      status, is_read, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'Active', 0, ?, ?)
  `).run(
    params.category,
    params.title,
    params.description,
    params.priority,
    params.related_type,
    params.related_id,
    params.related_label,
    nowIso,
    nowIso
  );
}

import { Router } from 'express';
import { db } from '../database.ts';
import { requireAuth, requireRoles } from '../middleware/auth.ts';
import {
  evaluateProductLowStock,
  syncSupplierOrderDelay,
  syncCustomerFollowUpAlert,
  createOperationalAlert,
} from '../services/alertEngine.ts';
import { recordActivity } from '../services/audit.ts';

export const operationsRouter = Router();

function todayDateStr(): string {
  return new Date().toISOString().slice(0, 10);
}

// ==========================================
// 1. INVENTORY & PRODUCTS
// ==========================================
operationsRouter.get('/products', requireAuth, (req, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const category = typeof req.query.category === 'string' ? req.query.category : 'all';
  const lowStockOnly = req.query.lowStockOnly === 'true';

  let sql = `
    SELECT p.*, s.name as supplier_name, s.supplier_code
    FROM Products p
    LEFT JOIN Suppliers s ON p.supplier_id = s.id
    WHERE 1=1
  `;
  const params: any[] = [];

  if (search) {
    sql += ` AND (lower(p.name) LIKE lower(?) OR lower(p.sku) LIKE lower(?) OR lower(p.category) LIKE lower(?))`;
    const like = `%${search}%`;
    params.push(like, like, like);
  }
  if (category !== 'all') {
    sql += ` AND p.category = ?`;
    params.push(category);
  }
  if (lowStockOnly) {
    sql += ` AND p.available_quantity < p.reorder_level`;
  }
  sql += ` ORDER BY p.id ASC`;

  const products = db.prepare(sql).all(...params);
  res.json({ products });
});

operationsRouter.post('/products', requireAuth, requireRoles('Administrator', 'Manager'), (req, res) => {
  const { name, sku, category, available_quantity, reorder_level, unit_price, supplier_id } = req.body ?? {};
  if (!name?.trim() || !sku?.trim() || !category?.trim()) {
    res.status(400).json({ error: 'Product name, SKU, and category are required.' });
    return;
  }
  const qty = Number(available_quantity);
  const reorder = Number(reorder_level);
  const price = Number(unit_price);
  if (!Number.isInteger(qty) || qty < 0 || !Number.isInteger(reorder) || reorder < 0 || isNaN(price) || price < 0) {
    res.status(400).json({ error: 'Quantity, reorder level, and unit price must be valid non-negative numbers.' });
    return;
  }

  const maxId = (db.prepare('SELECT COALESCE(MAX(id), 0) as maxId FROM Products').get() as { maxId: number }).maxId;
  const productCode = `PRD-${104 + maxId}`;
  const nowIso = new Date().toISOString();

  try {
    const result = db.prepare(`
      INSERT INTO Products (product_code, name, sku, category, available_quantity, reorder_level, unit_price, supplier_id, last_updated)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(productCode, name.trim(), sku.trim().toUpperCase(), category.trim(), qty, reorder, price, supplier_id || null, nowIso);

    const newId = Number(result.lastInsertRowid);
    evaluateProductLowStock(newId);

    recordActivity({
      userId: req.user!.id,
      username: req.user!.username,
      role: req.user!.role,
      action: 'Product Added',
      recordType: 'Product',
      recordId: sku.trim().toUpperCase(),
      newValue: `${name.trim()} (Qty: ${qty}, Reorder: ${reorder})`,
      reason: 'New product registered in inventory',
    });

    const created = db.prepare('SELECT * FROM Products WHERE id = ?').get(newId);
    res.status(201).json({ product: created });
  } catch (err: any) {
    if (String(err?.message).includes('UNIQUE')) {
      res.status(409).json({ error: `SKU "${sku.trim().toUpperCase()}" already exists.` });
      return;
    }
    res.status(500).json({ error: 'Failed to create product.' });
  }
});

operationsRouter.put('/products/:id', requireAuth, requireRoles('Administrator', 'Manager'), (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM Products WHERE id = ?').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }

  const { name, category, reorder_level, unit_price, supplier_id } = req.body ?? {};
  const reorder = reorder_level !== undefined ? Number(reorder_level) : existing.reorder_level;
  const price = unit_price !== undefined ? Number(unit_price) : existing.unit_price;

  if (!name?.trim() || !category?.trim() || !Number.isInteger(reorder) || reorder < 0 || isNaN(price) || price < 0) {
    res.status(400).json({ error: 'Valid name, category, reorder level, and unit price are required.' });
    return;
  }

  const nowIso = new Date().toISOString();
  db.prepare(`
    UPDATE Products
    SET name = ?, category = ?, reorder_level = ?, unit_price = ?, supplier_id = ?, last_updated = ?
    WHERE id = ?
  `).run(name.trim(), category.trim(), reorder, price, supplier_id ?? existing.supplier_id, nowIso, id);

  evaluateProductLowStock(id);

  recordActivity({
    userId: req.user!.id,
    username: req.user!.username,
    role: req.user!.role,
    action: 'Product Updated',
    recordType: 'Product',
    recordId: existing.sku,
    previousValue: `${existing.name} (Reorder: ${existing.reorder_level}, ₹${existing.unit_price})`,
    newValue: `${name.trim()} (Reorder: ${reorder}, ₹${price})`,
    reason: 'Product details updated',
  });

  const updated = db.prepare('SELECT * FROM Products WHERE id = ?').get(id);
  res.json({ product: updated });
});

operationsRouter.get('/inventory/transactions', requireAuth, (req, res) => {
  const productId = req.query.productId ? Number(req.query.productId) : null;
  const type = typeof req.query.type === 'string' ? req.query.type : 'all';

  let sql = `
    SELECT t.*, p.name as product_name
    FROM Inventory_Transactions t
    JOIN Products p ON t.product_id = p.id
    WHERE 1=1
  `;
  const params: any[] = [];

  if (productId) {
    sql += ` AND t.product_id = ?`;
    params.push(productId);
  }
  if (type !== 'all') {
    sql += ` AND t.transaction_type = ?`;
    params.push(type);
  }
  sql += ` ORDER BY t.id DESC LIMIT 150`;

  const transactions = db.prepare(sql).all(...params);
  res.json({ transactions });
});

operationsRouter.post('/inventory/transactions', requireAuth, (req, res) => {
  const { product_id, transaction_type, quantity, remarks } = req.body ?? {};
  const validTypes = ['Stock-In', 'Stock-Out', 'Adjustment'];
  if (!validTypes.includes(transaction_type)) {
    res.status(400).json({ error: 'Transaction type must be Stock-In, Stock-Out, or Adjustment.' });
    return;
  }

  // RBAC: Staff can only record Stock-Out transactions
  if (req.user!.role === 'Staff' && transaction_type !== 'Stock-Out') {
    res.status(403).json({
      error: `Access Denied: Staff role is only permitted to record Stock-Out transactions. ${transaction_type} requires Manager or Administrator approval.`,
      code: 'RBAC_FORBIDDEN',
    });
    return;
  }

  const product = db.prepare('SELECT * FROM Products WHERE id = ?').get(Number(product_id)) as any;
  if (!product) {
    res.status(404).json({ error: 'Selected product does not exist.' });
    return;
  }

  const qty = Number(quantity);
  if (!Number.isInteger(qty) || (transaction_type === 'Adjustment' ? qty < 0 : qty <= 0)) {
    res.status(400).json({
      error:
        transaction_type === 'Adjustment'
          ? 'Adjusted stock quantity must be a non-negative integer.'
          : 'Transaction quantity must be a positive whole number.',
    });
    return;
  }

  const prevQty = Number(product.available_quantity);
  let newQty = prevQty;
  let recordedQty = qty;

  if (transaction_type === 'Stock-In') {
    newQty = prevQty + qty;
  } else if (transaction_type === 'Stock-Out') {
    if (qty > prevQty) {
      res.status(400).json({
        error: `Stock-out denied: requested ${qty} units exceeds available stock of ${prevQty} units for ${product.name} (${product.sku}).`,
      });
      return;
    }
    newQty = prevQty - qty;
  } else {
    // Adjustment sets the authorized new available quantity directly
    newQty = qty;
    recordedQty = Math.abs(newQty - prevQty);
  }

  const nowIso = new Date().toISOString();
  const maxTxId = (db.prepare('SELECT COALESCE(MAX(id), 0) as maxId FROM Inventory_Transactions').get() as { maxId: number }).maxId;
  const txCode = `TXN-${1001 + maxTxId}`;

  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare(`
      UPDATE Products
      SET available_quantity = ?, last_updated = ?
      WHERE id = ?
    `).run(newQty, nowIso, product.id);

    const txRes = db.prepare(`
      INSERT INTO Inventory_Transactions (
        transaction_code, product_id, sku, transaction_type, quantity,
        previous_quantity, new_quantity, remarks, user_id, username, timestamp
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      txCode,
      product.id,
      product.sku,
      transaction_type,
      recordedQty,
      prevQty,
      newQty,
      (remarks || '').trim(),
      req.user!.id,
      req.user!.username,
      nowIso
    );

    db.exec('COMMIT');

    const alertEvaluation = evaluateProductLowStock(product.id);

    recordActivity({
      userId: req.user!.id,
      username: req.user!.username,
      role: req.user!.role,
      action: transaction_type,
      recordType: 'Product',
      recordId: product.sku,
      previousValue: String(prevQty),
      newValue: String(newQty),
      reason: (remarks || `${transaction_type} of ${recordedQty} units`).trim(),
    });

    const updatedProduct = db.prepare(`
      SELECT p.*, s.name as supplier_name
      FROM Products p
      LEFT JOIN Suppliers s ON p.supplier_id = s.id
      WHERE p.id = ?
    `).get(product.id);

    const transaction = db.prepare(`
      SELECT t.*, p.name as product_name
      FROM Inventory_Transactions t
      JOIN Products p ON t.product_id = p.id
      WHERE t.id = ?
    `).get(Number(txRes.lastInsertRowid));

    res.status(201).json({
      transaction,
      product: updatedProduct,
      alertEvaluation,
    });
  } catch (err) {
    db.exec('ROLLBACK');
    res.status(500).json({ error: 'Failed to record inventory transaction.' });
  }
});

operationsRouter.post('/inventory/replenish/:productId', requireAuth, requireRoles('Administrator', 'Manager'), (req, res) => {
  const productId = Number(req.params.productId);
  const product = db.prepare('SELECT * FROM Products WHERE id = ?').get(productId) as any;
  if (!product) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }
  if (!product.supplier_id) {
    res.status(400).json({ error: 'Product has no linked supplier assigned.' });
    return;
  }

  const orderQty = Number(req.body?.quantity) || Math.max(product.reorder_level * 2 - product.available_quantity, 50);
  const expectedDays = Number(req.body?.expectedDays) || 4;
  const orderDate = todayDateStr();
  const expectedDate = new Date();
  expectedDate.setDate(expectedDate.getDate() + expectedDays);
  const expectedStr = expectedDate.toISOString().slice(0, 10);
  const nowIso = new Date().toISOString();

  const maxPo = (db.prepare('SELECT COALESCE(MAX(id), 0) as maxId FROM Supplier_Orders').get() as { maxId: number }).maxId;
  const orderCode = `PO-${401 + maxPo}`;

  const poRes = db.prepare(`
    INSERT INTO Supplier_Orders (order_code, supplier_id, product_id, quantity, order_date, expected_delivery_date, current_status, is_delayed, last_updated)
    VALUES (?, ?, ?, ?, ?, ?, 'Placed', 0, ?)
  `).run(orderCode, product.supplier_id, product.id, orderQty, orderDate, expectedStr, nowIso);

  recordActivity({
    userId: req.user!.id,
    username: req.user!.username,
    role: req.user!.role,
    action: 'Replenishment Approved',
    recordType: 'SupplierOrder',
    recordId: orderCode,
    previousValue: `${product.sku} Qty: ${product.available_quantity}`,
    newValue: `Ordered ${orderQty} units (Expected ${expectedStr})`,
    reason: req.body?.reason || 'Manager approved low-stock replenishment order',
  });

  createOperationalAlert({
    category: 'Order Update',
    title: `Replenishment PO Placed: ${orderCode}`,
    description: `${req.user!.full_name} approved replenishment order of ${orderQty} units for ${product.name} (${product.sku}).`,
    priority: 'Low',
    related_type: 'supplier_order',
    related_id: Number(poRes.lastInsertRowid),
    related_label: `${orderCode} · ${product.sku}`,
  });

  res.status(201).json({ orderCode, quantity: orderQty, expectedDeliveryDate: expectedStr });
});

// ==========================================
// 2. CUSTOMERS & CRM
// ==========================================
operationsRouter.get('/customers', requireAuth, (req, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const status = typeof req.query.status === 'string' ? req.query.status : 'all';
  const overdueOnly = req.query.overdueOnly === 'true';
  const today = todayDateStr();

  let sql = `
    SELECT *, CASE WHEN status != 'Completed' AND next_follow_up_date < ? THEN 1 ELSE 0 END as is_overdue
    FROM Customers
    WHERE 1=1
  `;
  const params: any[] = [today];

  if (search) {
    sql += ` AND (lower(name) LIKE lower(?) OR lower(company) LIKE lower(?) OR lower(order_reference) LIKE lower(?) OR lower(customer_code) LIKE lower(?))`;
    const like = `%${search}%`;
    params.push(like, like, like, like);
  }
  if (status !== 'all') {
    sql += ` AND status = ?`;
    params.push(status);
  }
  if (overdueOnly) {
    sql += ` AND status != 'Completed' AND next_follow_up_date < ?`;
    params.push(today);
  }
  sql += ` ORDER BY is_overdue DESC, next_follow_up_date ASC`;

  const customers = db.prepare(sql).all(...params);
  res.json({ customers });
});

operationsRouter.post('/customers', requireAuth, requireRoles('Administrator', 'Manager'), (req, res) => {
  const { name, company, contact_number, email, order_reference, status, next_follow_up_date } = req.body ?? {};
  const validStatuses = ['New Lead', 'Enquiry', 'Negotiation', 'Confirmed', 'Completed'];

  if (!name?.trim() || !company?.trim() || !contact_number?.trim() || !email?.trim() || !next_follow_up_date) {
    res.status(400).json({ error: 'Name, company, contact number, email, and next follow-up date are required.' });
    return;
  }
  const customerStatus = validStatuses.includes(status) ? status : 'New Lead';
  const maxId = (db.prepare('SELECT COALESCE(MAX(id), 0) as maxId FROM Customers').get() as { maxId: number }).maxId;
  const code = `CUS-${201 + maxId}`;
  const nowIso = new Date().toISOString();

  const result = db.prepare(`
    INSERT INTO Customers (customer_code, name, company, contact_number, email, order_reference, status, last_interaction, next_follow_up_date, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(code, name.trim(), company.trim(), contact_number.trim(), email.trim(), (order_reference || '').trim(), customerStatus, nowIso, next_follow_up_date, nowIso);

  const newId = Number(result.lastInsertRowid);
  syncCustomerFollowUpAlert(newId);

  recordActivity({
    userId: req.user!.id,
    username: req.user!.username,
    role: req.user!.role,
    action: 'Customer Created',
    recordType: 'Customer',
    recordId: code,
    newValue: `${company.trim()} (${customerStatus})`,
    reason: 'New customer lead/order added',
  });

  res.status(201).json({ id: newId, customer_code: code });
});

operationsRouter.put('/customers/:id', requireAuth, requireRoles('Administrator', 'Manager'), (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM Customers WHERE id = ?').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'Customer not found.' });
    return;
  }

  const { name, company, contact_number, email, order_reference, status, next_follow_up_date } = req.body ?? {};
  const validStatuses = ['New Lead', 'Enquiry', 'Negotiation', 'Confirmed', 'Completed'];
  if (!name?.trim() || !company?.trim() || !contact_number?.trim() || !email?.trim() || !validStatuses.includes(status)) {
    res.status(400).json({ error: 'Valid customer details and status are required.' });
    return;
  }

  db.prepare(`
    UPDATE Customers
    SET name = ?, company = ?, contact_number = ?, email = ?, order_reference = ?, status = ?, next_follow_up_date = ?
    WHERE id = ?
  `).run(
    name.trim(),
    company.trim(),
    contact_number.trim(),
    email.trim(),
    (order_reference || '').trim(),
    status,
    next_follow_up_date || existing.next_follow_up_date,
    id
  );

  syncCustomerFollowUpAlert(id);

  recordActivity({
    userId: req.user!.id,
    username: req.user!.username,
    role: req.user!.role,
    action: 'Customer Updated',
    recordType: 'Customer',
    recordId: existing.customer_code,
    previousValue: `${existing.status} · Follow-up ${existing.next_follow_up_date}`,
    newValue: `${status} · Follow-up ${next_follow_up_date || existing.next_follow_up_date}`,
    reason: 'Customer CRM record updated',
  });

  res.json({ ok: true });
});

operationsRouter.get('/customers/:id/interactions', requireAuth, (req, res) => {
  const interactions = db.prepare(`
    SELECT * FROM Interactions WHERE customer_id = ? ORDER BY id DESC
  `).all(Number(req.params.id));
  res.json({ interactions });
});

operationsRouter.post('/customers/:id/interactions', requireAuth, requireRoles('Administrator', 'Manager'), (req, res) => {
  const customerId = Number(req.params.id);
  const customer = db.prepare('SELECT * FROM Customers WHERE id = ?').get(customerId) as any;
  if (!customer) {
    res.status(404).json({ error: 'Customer not found.' });
    return;
  }

  const { interaction_type, notes, outcome, next_follow_up_date, status } = req.body ?? {};
  if (!interaction_type?.trim() || !notes?.trim()) {
    res.status(400).json({ error: 'Interaction type and notes are required.' });
    return;
  }

  const nowIso = new Date().toISOString();
  db.prepare(`
    INSERT INTO Interactions (customer_id, interaction_type, notes, outcome, recorded_by, timestamp)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(customerId, interaction_type.trim(), notes.trim(), (outcome || '').trim(), req.user!.full_name, nowIso);

  const nextStatus = status || customer.status;
  const nextFollowUp = next_follow_up_date || customer.next_follow_up_date;

  db.prepare(`
    UPDATE Customers
    SET last_interaction = ?, next_follow_up_date = ?, status = ?
    WHERE id = ?
  `).run(nowIso, nextFollowUp, nextStatus, customerId);

  syncCustomerFollowUpAlert(customerId);

  recordActivity({
    userId: req.user!.id,
    username: req.user!.username,
    role: req.user!.role,
    action: 'Customer Interaction',
    recordType: 'Customer',
    recordId: customer.customer_code,
    previousValue: customer.status,
    newValue: `${nextStatus} (${interaction_type.trim()})`,
    reason: notes.trim(),
  });

  res.status(201).json({ ok: true });
});

// ==========================================
// 3. EMPLOYEES & ATTENDANCE
// ==========================================
operationsRouter.get('/employees', requireAuth, (req, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const department = typeof req.query.department === 'string' ? req.query.department : 'all';
  const shift = typeof req.query.shift === 'string' ? req.query.shift : 'all';
  const today = todayDateStr();

  let sql = `
    SELECT e.*,
      COALESCE(a.status, 'Not Checked In') as today_status,
      a.id as attendance_id,
      a.check_in_time,
      a.check_out_time,
      COALESCE(a.flagged_for_verification, 1) as flagged_for_verification,
      a.corrected_by,
      a.correction_reason
    FROM Employees e
    LEFT JOIN Attendance a ON e.id = a.employee_id AND a.attendance_date = ?
    WHERE 1=1
  `;
  const params: any[] = [today];

  if (search) {
    sql += ` AND (lower(e.name) LIKE lower(?) OR lower(e.employee_code) LIKE lower(?) OR lower(e.role_title) LIKE lower(?))`;
    const like = `%${search}%`;
    params.push(like, like, like);
  }
  if (department !== 'all') {
    sql += ` AND e.department = ?`;
    params.push(department);
  }
  if (shift !== 'all') {
    sql += ` AND e.shift = ?`;
    params.push(shift);
  }
  sql += ` ORDER BY e.employee_code ASC`;

  const employees = db.prepare(sql).all(...params);
  res.json({ employees });
});

operationsRouter.post('/employees', requireAuth, requireRoles('Administrator', 'Manager'), (req, res) => {
  const { name, department, shift, contact_info, role_title } = req.body ?? {};
  if (!name?.trim() || !department?.trim() || !['Day', 'Evening', 'Night'].includes(shift) || !contact_info?.trim() || !role_title?.trim()) {
    res.status(400).json({ error: 'Name, department, valid shift (Day/Evening/Night), contact info, and role title are required.' });
    return;
  }

  const maxId = (db.prepare('SELECT COALESCE(MAX(id), 0) as maxId FROM Employees').get() as { maxId: number }).maxId;
  const code = `EMP-${String(maxId + 1).padStart(3, '0')}`;
  const nowIso = new Date().toISOString();
  const today = todayDateStr();

  const result = db.prepare(`
    INSERT INTO Employees (employee_code, name, department, shift, contact_info, role_title, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 'Active', ?)
  `).run(code, name.trim(), department.trim(), shift, contact_info.trim(), role_title.trim(), nowIso);

  const empId = Number(result.lastInsertRowid);
  db.prepare(`
    INSERT INTO Attendance (employee_id, attendance_date, status, flagged_for_verification, updated_at)
    VALUES (?, ?, 'Not Checked In', 1, ?)
  `).run(empId, today, nowIso);

  recordActivity({
    userId: req.user!.id,
    username: req.user!.username,
    role: req.user!.role,
    action: 'Employee Registered',
    recordType: 'Employee',
    recordId: code,
    newValue: `${name.trim()} · ${department.trim()} (${shift})`,
    reason: 'Employee onboarded',
  });

  res.status(201).json({ id: empId, employee_code: code });
});

operationsRouter.get('/attendance', requireAuth, (req, res) => {
  const date = typeof req.query.date === 'string' && req.query.date ? req.query.date : todayDateStr();
  const department = typeof req.query.department === 'string' ? req.query.department : 'all';
  const shift = typeof req.query.shift === 'string' ? req.query.shift : 'all';
  const status = typeof req.query.status === 'string' ? req.query.status : 'all';
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

  // Ensure every active employee has a row for requested date
  const nowIso = new Date().toISOString();
  const missingEmps = db.prepare(`
    SELECT id FROM Employees
    WHERE status = 'Active' AND id NOT IN (SELECT employee_id FROM Attendance WHERE attendance_date = ?)
  `).all(date) as Array<{ id: number }>;
  for (const emp of missingEmps) {
    db.prepare(`
      INSERT OR IGNORE INTO Attendance (employee_id, attendance_date, status, flagged_for_verification, updated_at)
      VALUES (?, ?, 'Not Checked In', 1, ?)
    `).run(emp.id, date, nowIso);
  }

  let sql = `
    SELECT a.*, e.employee_code, e.name as employee_name, e.department, e.shift, e.contact_info, e.role_title
    FROM Attendance a
    JOIN Employees e ON a.employee_id = e.id
    WHERE a.attendance_date = ?
  `;
  const params: any[] = [date];

  if (department !== 'all') {
    sql += ` AND e.department = ?`;
    params.push(department);
  }
  if (shift !== 'all') {
    sql += ` AND e.shift = ?`;
    params.push(shift);
  }
  if (status !== 'all') {
    sql += ` AND a.status = ?`;
    params.push(status);
  }
  if (search) {
    sql += ` AND (lower(e.name) LIKE lower(?) OR lower(e.employee_code) LIKE lower(?))`;
    params.push(`%${search}%`, `%${search}%`);
  }
  sql += ` ORDER BY e.employee_code ASC`;

  const records = db.prepare(sql).all(...params);
  res.json({ date, records });
});

operationsRouter.post('/attendance/check-in', requireAuth, (req, res) => {
  const { employee_id } = req.body ?? {};
  const today = todayDateStr();
  const now = new Date();
  const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const nowIso = now.toISOString();

  const emp = db.prepare('SELECT * FROM Employees WHERE id = ?').get(Number(employee_id)) as any;
  if (!emp) {
    res.status(404).json({ error: 'Employee not found.' });
    return;
  }

  const existing = db.prepare('SELECT * FROM Attendance WHERE employee_id = ? AND attendance_date = ?').get(emp.id, today) as any;
  const prevStatus = existing?.status || 'Not Checked In';

  if (existing && existing.status === 'Present' && existing.check_in_time) {
    res.status(400).json({ error: `${emp.name} is already checked in at ${existing.check_in_time}.` });
    return;
  }

  if (existing) {
    db.prepare(`
      UPDATE Attendance
      SET status = 'Present', check_in_time = ?, flagged_for_verification = 0, updated_at = ?
      WHERE id = ?
    `).run(hhmm, nowIso, existing.id);
  } else {
    db.prepare(`
      INSERT INTO Attendance (employee_id, attendance_date, status, check_in_time, flagged_for_verification, updated_at)
      VALUES (?, ?, 'Present', ?, 0, ?)
    `).run(emp.id, today, hhmm, nowIso);
  }

  recordActivity({
    userId: req.user!.id,
    username: req.user!.username,
    role: req.user!.role,
    action: 'Attendance Check-In',
    recordType: 'Employee',
    recordId: emp.employee_code,
    previousValue: prevStatus,
    newValue: `Present (${hhmm})`,
    reason: 'Shift check-in recorded',
  });

  res.json({ ok: true, check_in_time: hhmm });
});

operationsRouter.post('/attendance/check-out', requireAuth, (req, res) => {
  const { employee_id } = req.body ?? {};
  const today = todayDateStr();
  const now = new Date();
  const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const nowIso = now.toISOString();

  const emp = db.prepare('SELECT * FROM Employees WHERE id = ?').get(Number(employee_id)) as any;
  if (!emp) {
    res.status(404).json({ error: 'Employee not found.' });
    return;
  }

  const existing = db.prepare('SELECT * FROM Attendance WHERE employee_id = ? AND attendance_date = ?').get(emp.id, today) as any;
  if (!existing || existing.status !== 'Present' || !existing.check_in_time) {
    res.status(400).json({ error: `${emp.name} must check in before checking out.` });
    return;
  }

  db.prepare(`
    UPDATE Attendance SET check_out_time = ?, updated_at = ? WHERE id = ?
  `).run(hhmm, nowIso, existing.id);

  recordActivity({
    userId: req.user!.id,
    username: req.user!.username,
    role: req.user!.role,
    action: 'Attendance Check-Out',
    recordType: 'Employee',
    recordId: emp.employee_code,
    previousValue: `Checked in ${existing.check_in_time}`,
    newValue: `Checked out ${hhmm}`,
    reason: 'Shift check-out recorded',
  });

  res.json({ ok: true, check_out_time: hhmm });
});

operationsRouter.put('/attendance/:id/correct', requireAuth, requireRoles('Administrator', 'Manager'), (req, res) => {
  const attId = Number(req.params.id);
  const existing = db.prepare(`
    SELECT a.*, e.employee_code, e.name as employee_name
    FROM Attendance a
    JOIN Employees e ON a.employee_id = e.id
    WHERE a.id = ?
  `).get(attId) as any;

  if (!existing) {
    res.status(404).json({ error: 'Attendance record not found.' });
    return;
  }

  const { status, check_in_time, check_out_time, reason } = req.body ?? {};
  const validStatuses = ['Present', 'Absent', 'On Leave', 'Not Checked In'];
  if (!validStatuses.includes(status)) {
    res.status(400).json({ error: 'Invalid attendance status.' });
    return;
  }
  if (typeof reason !== 'string' || reason.trim().length < 4) {
    res.status(400).json({ error: 'A clear audit reason (minimum 4 characters) is mandatory for attendance corrections.' });
    return;
  }

  const nowIso = new Date().toISOString();
  const nextIn = check_in_time !== undefined ? (check_in_time || null) : existing.check_in_time;
  const nextOut = check_out_time !== undefined ? (check_out_time || null) : existing.check_out_time;

  db.prepare(`
    UPDATE Attendance
    SET status = ?, check_in_time = ?, check_out_time = ?, flagged_for_verification = 0,
        corrected_by = ?, correction_reason = ?, updated_at = ?
    WHERE id = ?
  `).run(status, nextIn, nextOut, req.user!.full_name, reason.trim(), nowIso, attId);

  recordActivity({
    userId: req.user!.id,
    username: req.user!.username,
    role: req.user!.role,
    action: 'Attendance Correction',
    recordType: 'Attendance',
    recordId: `${existing.employee_code} (${existing.attendance_date})`,
    previousValue: `${existing.status}${existing.check_in_time ? ` (${existing.check_in_time})` : ''}`,
    newValue: `${status}${nextIn ? ` (${nextIn})` : ''}`,
    reason: reason.trim(),
  });

  res.json({ ok: true });
});

// ==========================================
// 4. SUPPLY CHAIN & SUPPLIER ORDERS
// ==========================================
operationsRouter.get('/supply-chain/suppliers', requireAuth, (req, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  let sql = `SELECT * FROM Suppliers WHERE 1=1`;
  const params: any[] = [];
  if (search) {
    sql += ` AND (lower(name) LIKE lower(?) OR lower(supplied_products) LIKE lower(?) OR lower(supplier_code) LIKE lower(?))`;
    const like = `%${search}%`;
    params.push(like, like, like);
  }
  sql += ` ORDER BY supplier_code ASC`;
  const suppliers = db.prepare(sql).all(...params);
  res.json({ suppliers });
});

operationsRouter.post('/supply-chain/suppliers', requireAuth, requireRoles('Administrator', 'Manager'), (req, res) => {
  const { name, contact, supplied_products, performance_status } = req.body ?? {};
  if (!name?.trim() || !contact?.trim() || !supplied_products?.trim()) {
    res.status(400).json({ error: 'Supplier name, contact, and supplied products are required.' });
    return;
  }
  const perf = ['Reliable', 'Watchlist', 'Delayed'].includes(performance_status) ? performance_status : 'Reliable';
  const maxId = (db.prepare('SELECT COALESCE(MAX(id), 0) as maxId FROM Suppliers').get() as { maxId: number }).maxId;
  const code = `SUP-${String(maxId + 1).padStart(3, '0')}`;
  const nowIso = new Date().toISOString();

  const result = db.prepare(`
    INSERT INTO Suppliers (supplier_code, name, contact, supplied_products, performance_status, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(code, name.trim(), contact.trim(), supplied_products.trim(), perf, nowIso);

  recordActivity({
    userId: req.user!.id,
    username: req.user!.username,
    role: req.user!.role,
    action: 'Supplier Added',
    recordType: 'Supplier',
    recordId: code,
    newValue: `${name.trim()} (${perf})`,
    reason: 'New supplier registered',
  });

  res.status(201).json({ id: Number(result.lastInsertRowid), supplier_code: code });
});

operationsRouter.get('/supply-chain/orders', requireAuth, (req, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const status = typeof req.query.status === 'string' ? req.query.status : 'all';
  const delayedOnly = req.query.delayedOnly === 'true';
  const today = todayDateStr();

  let sql = `
    SELECT so.*, s.name as supplier_name, s.supplier_code, s.contact as supplier_contact,
      p.name as product_name, p.sku as product_sku,
      CASE WHEN so.current_status != 'Delivered' AND so.expected_delivery_date < ? THEN 1 ELSE 0 END as computed_delayed
    FROM Supplier_Orders so
    JOIN Suppliers s ON so.supplier_id = s.id
    JOIN Products p ON so.product_id = p.id
    WHERE 1=1
  `;
  const params: any[] = [today];

  if (search) {
    sql += ` AND (lower(so.order_code) LIKE lower(?) OR lower(s.name) LIKE lower(?) OR lower(p.name) LIKE lower(?) OR lower(p.sku) LIKE lower(?))`;
    const like = `%${search}%`;
    params.push(like, like, like, like);
  }
  if (status !== 'all') {
    sql += ` AND so.current_status = ?`;
    params.push(status);
  }
  if (delayedOnly) {
    sql += ` AND so.current_status != 'Delivered' AND so.expected_delivery_date < ?`;
    params.push(today);
  }
  sql += ` ORDER BY computed_delayed DESC, so.expected_delivery_date ASC`;

  const orders = db.prepare(sql).all(...params);
  res.json({ orders });
});

operationsRouter.post('/supply-chain/orders', requireAuth, requireRoles('Administrator', 'Manager'), (req, res) => {
  const { supplier_id, product_id, quantity, order_date, expected_delivery_date, current_status } = req.body ?? {};
  const validStages = ['Placed', 'Processing', 'Dispatched', 'In Transit', 'Delivered'];
  const qty = Number(quantity);

  if (!supplier_id || !product_id || !Number.isInteger(qty) || qty <= 0 || !expected_delivery_date) {
    res.status(400).json({ error: 'Supplier, product, positive quantity, and expected delivery date are required.' });
    return;
  }

  const stage = validStages.includes(current_status) ? current_status : 'Placed';
  const oDate = order_date || todayDateStr();
  const isDelayed = stage !== 'Delivered' && expected_delivery_date < todayDateStr() ? 1 : 0;
  const nowIso = new Date().toISOString();

  const maxId = (db.prepare('SELECT COALESCE(MAX(id), 0) as maxId FROM Supplier_Orders').get() as { maxId: number }).maxId;
  const orderCode = `PO-${401 + maxId}`;

  const result = db.prepare(`
    INSERT INTO Supplier_Orders (order_code, supplier_id, product_id, quantity, order_date, expected_delivery_date, current_status, is_delayed, last_updated)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(orderCode, Number(supplier_id), Number(product_id), qty, oDate, expected_delivery_date, stage, isDelayed, nowIso);

  const newOrderId = Number(result.lastInsertRowid);
  syncSupplierOrderDelay(newOrderId, true);

  recordActivity({
    userId: req.user!.id,
    username: req.user!.username,
    role: req.user!.role,
    action: 'Supplier Order Created',
    recordType: 'SupplierOrder',
    recordId: orderCode,
    newValue: `${stage} · Qty ${qty} · Due ${expected_delivery_date}`,
    reason: 'New supplier purchase order placed',
  });

  res.status(201).json({ id: newOrderId, order_code: orderCode });
});

operationsRouter.put('/supply-chain/orders/:id', requireAuth, requireRoles('Administrator', 'Manager'), (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM Supplier_Orders WHERE id = ?').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'Supplier order not found.' });
    return;
  }

  const validStages = ['Placed', 'Processing', 'Dispatched', 'In Transit', 'Delivered'];
  const nextStatus = req.body?.current_status ?? existing.current_status;
  const nextDate = req.body?.expected_delivery_date ?? existing.expected_delivery_date;

  if (!validStages.includes(nextStatus) || !nextDate) {
    res.status(400).json({ error: 'Valid shipment stage and expected delivery date are required.' });
    return;
  }

  const nowIso = new Date().toISOString();
  const isDelayed = nextStatus !== 'Delivered' && nextDate < todayDateStr() ? 1 : 0;

  db.prepare(`
    UPDATE Supplier_Orders
    SET current_status = ?, expected_delivery_date = ?, is_delayed = ?, last_updated = ?
    WHERE id = ?
  `).run(nextStatus, nextDate, isDelayed, nowIso, id);

  syncSupplierOrderDelay(id, true);

  recordActivity({
    userId: req.user!.id,
    username: req.user!.username,
    role: req.user!.role,
    action: 'Supplier Order Update',
    recordType: 'SupplierOrder',
    recordId: existing.order_code,
    previousValue: `${existing.current_status} (Due ${existing.expected_delivery_date})`,
    newValue: `${nextStatus} (Due ${nextDate})`,
    reason: req.body?.reason || 'Shipment stage or schedule updated',
  });

  res.json({ ok: true, is_delayed: Boolean(isDelayed) });
});

// ==========================================
// 5. REPORTS & FILTERED CSV EXPORT
// ==========================================
function buildReportData(type: string, query: Record<string, any>) {
  const dateFrom = typeof query.dateFrom === 'string' ? query.dateFrom : '';
  const dateTo = typeof query.dateTo === 'string' ? query.dateTo : '';
  const category = typeof query.category === 'string' ? query.category : 'all';
  const status = typeof query.status === 'string' ? query.status : 'all';
  const department = typeof query.department === 'string' ? query.department : 'all';
  const today = todayDateStr();

  if (type === 'inventory') {
    let sql = `
      SELECT p.product_code, p.sku, p.name, p.category, p.available_quantity, p.reorder_level, p.unit_price,
        (p.available_quantity * p.unit_price) as stock_value,
        COALESCE(s.name, 'Unassigned') as supplier_name,
        CASE WHEN p.available_quantity < p.reorder_level THEN 'Low Stock' ELSE 'Healthy' END as stock_status,
        p.last_updated
      FROM Products p
      LEFT JOIN Suppliers s ON p.supplier_id = s.id
      WHERE 1=1
    `;
    const params: any[] = [];
    if (category !== 'all') {
      sql += ` AND p.category = ?`;
      params.push(category);
    }
    if (status === 'Low Stock') {
      sql += ` AND p.available_quantity < p.reorder_level`;
    } else if (status === 'Healthy') {
      sql += ` AND p.available_quantity >= p.reorder_level`;
    }
    sql += ` ORDER BY p.sku ASC`;
    const rows = db.prepare(sql).all(...params) as Array<any>;

    return {
      title: 'Inventory Valuation & Reorder Report',
      columns: ['product_code', 'sku', 'name', 'category', 'available_quantity', 'reorder_level', 'unit_price', 'stock_value', 'supplier_name', 'stock_status'],
      headers: ['Product ID', 'SKU', 'Product Name', 'Category', 'Available Qty', 'Reorder Level', 'Unit Price (INR)', 'Stock Value (INR)', 'Supplier', 'Status'],
      rows,
      chartType: 'bar' as const,
      chartData: {
        labels: rows.map((r) => r.sku),
        datasets: [
          { label: 'Available Qty', data: rows.map((r) => r.available_quantity), color: '#2563EB' },
          { label: 'Reorder Level', data: rows.map((r) => r.reorder_level), color: '#D97706' },
        ],
      },
    };
  }

  if (type === 'stock-movement') {
    let sql = `
      SELECT t.transaction_code, t.sku, p.name as product_name, p.category, t.transaction_type,
        t.quantity, t.previous_quantity, t.new_quantity, t.username, t.remarks, t.timestamp
      FROM Inventory_Transactions t
      JOIN Products p ON t.product_id = p.id
      WHERE 1=1
    `;
    const params: any[] = [];
    if (category !== 'all') {
      sql += ` AND p.category = ?`;
      params.push(category);
    }
    if (status !== 'all') {
      sql += ` AND t.transaction_type = ?`;
      params.push(status);
    }
    if (dateFrom) {
      sql += ` AND substr(t.timestamp, 1, 10) >= ?`;
      params.push(dateFrom);
    }
    if (dateTo) {
      sql += ` AND substr(t.timestamp, 1, 10) <= ?`;
      params.push(dateTo);
    }
    sql += ` ORDER BY t.id DESC`;
    const rows = db.prepare(sql).all(...params) as Array<any>;

    const byDay: Record<string, { inQty: number; outQty: number }> = {};
    for (const r of rows) {
      const d = String(r.timestamp).slice(0, 10);
      if (!byDay[d]) byDay[d] = { inQty: 0, outQty: 0 };
      if (r.transaction_type === 'Stock-In') byDay[d].inQty += r.quantity;
      if (r.transaction_type === 'Stock-Out') byDay[d].outQty += r.quantity;
    }
    const days = Object.keys(byDay).sort();

    return {
      title: 'Stock Movement Ledger Report',
      columns: ['transaction_code', 'sku', 'product_name', 'category', 'transaction_type', 'quantity', 'previous_quantity', 'new_quantity', 'username', 'timestamp'],
      headers: ['Transaction ID', 'SKU', 'Product', 'Category', 'Type', 'Qty', 'Prev Qty', 'New Qty', 'User', 'Timestamp'],
      rows,
      chartType: 'line' as const,
      chartData: {
        labels: days,
        datasets: [
          { label: 'Stock-In', data: days.map((d) => byDay[d].inQty), color: '#16A34A' },
          { label: 'Stock-Out', data: days.map((d) => byDay[d].outQty), color: '#DC2626' },
        ],
      },
    };
  }

  if (type === 'attendance') {
    const targetDate = dateFrom || today;
    let sql = `
      SELECT e.employee_code, e.name as employee_name, e.department, e.shift, a.attendance_date,
        a.status, COALESCE(a.check_in_time, '-') as check_in_time, COALESCE(a.check_out_time, '-') as check_out_time,
        COALESCE(a.corrected_by, '-') as corrected_by, COALESCE(a.correction_reason, '-') as correction_reason
      FROM Attendance a
      JOIN Employees e ON a.employee_id = e.id
      WHERE a.attendance_date = ?
    `;
    const params: any[] = [targetDate];
    if (department !== 'all') {
      sql += ` AND e.department = ?`;
      params.push(department);
    }
    if (status !== 'all') {
      sql += ` AND a.status = ?`;
      params.push(status);
    }
    sql += ` ORDER BY e.employee_code ASC`;
    const rows = db.prepare(sql).all(...params) as Array<any>;

    const statuses = ['Present', 'Absent', 'On Leave', 'Not Checked In'];
    return {
      title: `Attendance Compliance Report (${targetDate})`,
      columns: ['employee_code', 'employee_name', 'department', 'shift', 'attendance_date', 'status', 'check_in_time', 'check_out_time', 'corrected_by', 'correction_reason'],
      headers: ['Employee ID', 'Name', 'Department', 'Shift', 'Date', 'Status', 'Check In', 'Check Out', 'Corrected By', 'Reason'],
      rows,
      chartType: 'bar' as const,
      chartData: {
        labels: statuses,
        datasets: [
          {
            label: 'Employees',
            data: statuses.map((s) => rows.filter((r) => r.status === s).length),
            color: '#2563EB',
          },
        ],
      },
    };
  }

  if (type === 'customer-pipeline') {
    let sql = `
      SELECT customer_code, name, company, contact_number, email, order_reference, status, next_follow_up_date,
        CASE WHEN status != 'Completed' AND next_follow_up_date < ? THEN 'Overdue' ELSE 'On Track' END as follow_up_health
      FROM Customers
      WHERE 1=1
    `;
    const params: any[] = [today];
    if (status !== 'all') {
      sql += ` AND status = ?`;
      params.push(status);
    }
    if (dateFrom) {
      sql += ` AND next_follow_up_date >= ?`;
      params.push(dateFrom);
    }
    if (dateTo) {
      sql += ` AND next_follow_up_date <= ?`;
      params.push(dateTo);
    }
    sql += ` ORDER BY next_follow_up_date ASC`;
    const rows = db.prepare(sql).all(...params) as Array<any>;

    const stages = ['New Lead', 'Enquiry', 'Negotiation', 'Confirmed', 'Completed'];
    return {
      title: 'Customer Pipeline & Follow-up Report',
      columns: ['customer_code', 'name', 'company', 'order_reference', 'status', 'next_follow_up_date', 'follow_up_health'],
      headers: ['Customer ID', 'Contact Name', 'Company', 'Order Ref', 'Pipeline Stage', 'Next Follow-up', 'Follow-up Status'],
      rows,
      chartType: 'bar' as const,
      chartData: {
        labels: stages,
        datasets: [
          {
            label: 'Customers by Stage',
            data: stages.map((st) => rows.filter((r) => r.status === st).length),
            color: '#0F172A',
          },
        ],
      },
    };
  }

  // supplier-delivery
  let sql = `
    SELECT so.order_code, s.name as supplier_name, p.sku, p.name as product_name, so.quantity,
      so.order_date, so.expected_delivery_date, so.current_status,
      CASE WHEN so.current_status != 'Delivered' AND so.expected_delivery_date < ? THEN 'OVERDUE' ELSE 'On Schedule' END as delivery_health
    FROM Supplier_Orders so
    JOIN Suppliers s ON so.supplier_id = s.id
    JOIN Products p ON so.product_id = p.id
    WHERE 1=1
  `;
  const params: any[] = [today];
  if (status !== 'all') {
    sql += ` AND so.current_status = ?`;
    params.push(status);
  }
  if (dateFrom) {
    sql += ` AND so.expected_delivery_date >= ?`;
    params.push(dateFrom);
  }
  if (dateTo) {
    sql += ` AND so.expected_delivery_date <= ?`;
    params.push(dateTo);
  }
  sql += ` ORDER BY so.expected_delivery_date ASC`;
  const rows = db.prepare(sql).all(...params) as Array<any>;

  const stages = ['Placed', 'Processing', 'Dispatched', 'In Transit', 'Delivered'];
  return {
    title: 'Supplier Delivery Performance Report',
    columns: ['order_code', 'supplier_name', 'sku', 'product_name', 'quantity', 'order_date', 'expected_delivery_date', 'current_status', 'delivery_health'],
    headers: ['Order ID', 'Supplier', 'SKU', 'Product', 'Qty', 'Order Date', 'Expected Delivery', 'Stage', 'Schedule Status'],
    rows,
    chartType: 'bar' as const,
    chartData: {
      labels: stages,
      datasets: [
        {
          label: 'Orders by Stage',
          data: stages.map((st) => rows.filter((r) => r.current_status === st).length),
          color: '#2563EB',
        },
      ],
    },
  };
}

operationsRouter.get('/reports/:type', requireAuth, (req, res) => {
  const validTypes = ['inventory', 'stock-movement', 'attendance', 'customer-pipeline', 'supplier-delivery'];
  const reportType = String(req.params.type);
  if (!validTypes.includes(reportType)) {
    res.status(404).json({ error: 'Unknown report type.' });
    return;
  }
  const report = buildReportData(reportType, req.query as Record<string, any>);
  res.json(report);
});

function escapeCsvCell(val: unknown): string {
  const str = val === null || val === undefined ? '' : String(val);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

operationsRouter.get('/reports/:type/export.csv', requireAuth, (req, res) => {
  const validTypes = ['inventory', 'stock-movement', 'attendance', 'customer-pipeline', 'supplier-delivery'];
  const reportType = String(req.params.type);
  if (!validTypes.includes(reportType)) {
    res.status(404).json({ error: 'Unknown report type.' });
    return;
  }
  const report = buildReportData(reportType, req.query as Record<string, any>);
  const lines = [
    report.headers.map(escapeCsvCell).join(','),
    ...report.rows.map((row: any) => report.columns.map((col) => escapeCsvCell(row[col])).join(',')),
  ];

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="apexops-${reportType}-report.csv"`);
  res.send(lines.join('\n'));
});

import { Router } from 'express';
import { db, verifyPassword, hashPassword } from '../database.ts';
import { requireAuth, requireRoles, signToken, type AuthUser, type UserRole } from '../middleware/auth.ts';
import { evaluateProductLowStock, syncSupplierOrderDelay, syncCustomerFollowUpAlert } from '../services/alertEngine.ts';
import { recordActivity } from '../services/audit.ts';

export const coreRouter = Router();

// --- AUTH ROUTES ---
coreRouter.post('/auth/login', (req, res) => {
  const { identifier, password } = req.body ?? {};
  if (typeof identifier !== 'string' || typeof password !== 'string' || !identifier.trim() || !password) {
    res.status(400).json({ error: 'Username/email and password are required.' });
    return;
  }

  const row = db.prepare(`
    SELECT id, username, full_name, email, password_hash, role, department, is_active
    FROM Users
    WHERE (lower(username) = lower(?) OR lower(email) = lower(?))
    LIMIT 1
  `).get(identifier.trim(), identifier.trim()) as (AuthUser & { password_hash: string; is_active: number }) | undefined;

  if (!row || !row.is_active || !verifyPassword(password, row.password_hash)) {
    res.status(401).json({ error: 'Invalid credentials. Demo password is password123.' });
    return;
  }

  const user: AuthUser = {
    id: row.id,
    username: row.username,
    full_name: row.full_name,
    email: row.email,
    role: row.role,
    department: row.department,
  };

  res.json({ token: signToken(user), user });
});

// Demo Role Switcher (demonstrates real server-side RBAC transitions)
coreRouter.post('/auth/switch-role', (req, res) => {
  const { role } = req.body ?? {};
  const validRoles: UserRole[] = ['Administrator', 'Manager', 'Staff'];
  if (!validRoles.includes(role)) {
    res.status(400).json({ error: 'Role must be Administrator, Manager, or Staff.' });
    return;
  }

  const user = db.prepare(`
    SELECT id, username, full_name, email, role, department
    FROM Users
    WHERE role = ? AND is_active = 1
    ORDER BY id ASC
    LIMIT 1
  `).get(role) as AuthUser | undefined;

  if (!user) {
    res.status(404).json({ error: `No active demo account found for role ${role}.` });
    return;
  }

  res.json({ token: signToken(user), user });
});

coreRouter.get('/auth/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

// --- USERS MANAGEMENT (Admin only) ---
coreRouter.get('/users', requireAuth, requireRoles('Administrator'), (_req, res) => {
  const users = db.prepare(`
    SELECT id, username, full_name, email, role, department, is_active, created_at
    FROM Users
    ORDER BY id ASC
  `).all();
  res.json({ users });
});

coreRouter.post('/users', requireAuth, requireRoles('Administrator'), (req, res) => {
  const { username, full_name, email, password, role, department } = req.body ?? {};
  if (!username?.trim() || !full_name?.trim() || !email?.trim() || !password || !role || !department?.trim()) {
    res.status(400).json({ error: 'All user fields (username, full name, email, password, role, department) are required.' });
    return;
  }
  if (!['Administrator', 'Manager', 'Staff'].includes(role)) {
    res.status(400).json({ error: 'Invalid role selected.' });
    return;
  }

  try {
    const nowIso = new Date().toISOString();
    const result = db.prepare(`
      INSERT INTO Users (username, full_name, email, password_hash, role, department, is_active, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 1, ?)
    `).run(username.trim(), full_name.trim(), email.trim(), hashPassword(password), role, department.trim(), nowIso);

    recordActivity({
      userId: req.user!.id,
      username: req.user!.username,
      role: req.user!.role,
      action: 'User Created',
      recordType: 'User',
      recordId: String(result.lastInsertRowid),
      newValue: `${username.trim()} (${role})`,
      reason: 'Administrator added user account',
    });

    res.status(201).json({ id: result.lastInsertRowid });
  } catch (err: any) {
    if (String(err?.message).includes('UNIQUE')) {
      res.status(409).json({ error: 'Username or email already exists.' });
      return;
    }
    res.status(500).json({ error: 'Failed to create user.' });
  }
});

// --- BUSINESS PROFILE ---
coreRouter.get('/business', requireAuth, (_req, res) => {
  const business = db.prepare('SELECT * FROM Business LIMIT 1').get() as any;
  if (!business) {
    res.status(404).json({ error: 'Business profile not found.' });
    return;
  }
  res.json({
    business: {
      ...business,
      active_modules: JSON.parse(business.active_modules || '[]'),
    },
  });
});

coreRouter.put('/business', requireAuth, requireRoles('Administrator'), (req, res) => {
  const { business_name, industry, operating_location, description, active_modules } = req.body ?? {};
  if (!business_name?.trim() || !industry?.trim() || !operating_location?.trim() || !description?.trim()) {
    res.status(400).json({ error: 'Business name, industry, location, and description are required.' });
    return;
  }
  const nowIso = new Date().toISOString();
  const prev = db.prepare('SELECT business_name FROM Business LIMIT 1').get() as { business_name: string } | undefined;

  db.prepare(`
    UPDATE Business
    SET business_name = ?, industry = ?, operating_location = ?, description = ?, active_modules = ?, updated_at = ?
    WHERE id = (SELECT id FROM Business LIMIT 1)
  `).run(
    business_name.trim(),
    industry.trim(),
    operating_location.trim(),
    description.trim(),
    JSON.stringify(Array.isArray(active_modules) ? active_modules : []),
    nowIso
  );

  recordActivity({
    userId: req.user!.id,
    username: req.user!.username,
    role: req.user!.role,
    action: 'Business Profile Updated',
    recordType: 'Business',
    recordId: '1',
    previousValue: prev?.business_name || '',
    newValue: business_name.trim(),
    reason: 'Administrator updated business configuration',
  });

  res.json({ ok: true });
});

// --- OVERVIEW DASHBOARD ---
coreRouter.get('/overview', requireAuth, (req, res) => {
  const dateRange = typeof req.query.dateRange === 'string' ? req.query.dateRange : '7d';
  const category = typeof req.query.category === 'string' ? req.query.category : 'all';
  const status = typeof req.query.status === 'string' ? req.query.status : 'all';

  const today = new Date().toISOString().slice(0, 10);

  // Filter days for movement chart
  const daysLimit = dateRange === 'today' ? 1 : dateRange === '30d' ? 30 : 7;
  const startDate = new Date();
  startDate.setDate(startDate.getDate() - (daysLimit - 1));
  const startIso = startDate.toISOString().slice(0, 10);

  const products = (
    category !== 'all'
      ? db.prepare('SELECT * FROM Products WHERE category = ?').all(category)
      : db.prepare('SELECT * FROM Products').all()
  ) as Array<any>;

  const totalProducts = products.length;
  const totalStockValue = products.reduce((sum, p) => sum + p.available_quantity * p.unit_price, 0);
  const lowStockItems = products.filter((p) => p.available_quantity < p.reorder_level).length;

  const activeCustomerOrders = (
    db.prepare(`SELECT COUNT(*) as cnt FROM Customers WHERE status IN ('Negotiation', 'Confirmed')`).get() as { cnt: number }
  ).cnt;

  const pendingSupplierDeliveries = (
    db.prepare(`SELECT COUNT(*) as cnt FROM Supplier_Orders WHERE current_status != 'Delivered'`).get() as { cnt: number }
  ).cnt;

  const delayedSupplierDeliveries = (
    db.prepare(`SELECT COUNT(*) as cnt FROM Supplier_Orders WHERE is_delayed = 1 AND current_status != 'Delivered'`).get() as { cnt: number }
  ).cnt;

  const totalEmployees = (db.prepare(`SELECT COUNT(*) as cnt FROM Employees WHERE status = 'Active'`).get() as { cnt: number }).cnt;

  const attendanceRows = db.prepare(`
    SELECT status, COUNT(*) as cnt
    FROM Attendance
    WHERE attendance_date = ?
    GROUP BY status
  `).all(today) as Array<{ status: string; cnt: number }>;

  const attendanceMap: Record<string, number> = {
    Present: 0,
    Absent: 0,
    'On Leave': 0,
    'Not Checked In': 0,
  };
  for (const r of attendanceRows) {
    attendanceMap[r.status] = r.cnt;
  }

  const pendingCustomerFollowUps = (
    db.prepare(`SELECT COUNT(*) as cnt FROM Customers WHERE status != 'Completed' AND next_follow_up_date <= ?`).get(today) as { cnt: number }
  ).cnt;

  const activeAlertsCount = (db.prepare(`SELECT COUNT(*) as cnt FROM Alerts WHERE status = 'Active'`).get() as { cnt: number }).cnt;
  const unreadAlertsCount = (db.prepare(`SELECT COUNT(*) as cnt FROM Alerts WHERE status = 'Active' AND is_read = 0`).get() as { cnt: number }).cnt;

  // Inventory movement grouped by date
  const txFilterSql =
    category !== 'all'
      ? `JOIN Products p ON t.product_id = p.id WHERE substr(t.timestamp, 1, 10) >= ? AND p.category = ?`
      : `WHERE substr(t.timestamp, 1, 10) >= ?`;
  const txParams = category !== 'all' ? [startIso, category] : [startIso];

  const txRows = db.prepare(`
    SELECT substr(t.timestamp, 1, 10) as day, t.transaction_type, SUM(t.quantity) as total_qty
    FROM Inventory_Transactions t
    ${txFilterSql}
    GROUP BY day, t.transaction_type
    ORDER BY day ASC
  `).all(...txParams) as Array<{ day: string; transaction_type: string; total_qty: number }>;

  const dayBuckets: Record<string, { day: string; stockIn: number; stockOut: number }> = {};
  for (let i = daysLimit - 1; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    dayBuckets[key] = { day: key, stockIn: 0, stockOut: 0 };
  }
  for (const r of txRows) {
    if (!dayBuckets[r.day]) {
      dayBuckets[r.day] = { day: r.day, stockIn: 0, stockOut: 0 };
    }
    if (r.transaction_type === 'Stock-In') dayBuckets[r.day].stockIn += r.total_qty;
    if (r.transaction_type === 'Stock-Out') dayBuckets[r.day].stockOut += r.total_qty;
  }

  // Order status overview (Supplier_Orders stages)
  const orderStageRows = db.prepare(`
    SELECT current_status, COUNT(*) as cnt
    FROM Supplier_Orders
    GROUP BY current_status
  `).all() as Array<{ current_status: string; cnt: number }>;
  const stages = ['Placed', 'Processing', 'Dispatched', 'In Transit', 'Delivered'];
  const orderStatusOverview = stages.map((st) => ({
    stage: st,
    count: orderStageRows.find((r) => r.current_status === st)?.cnt ?? 0,
  }));

  // Recent Activity
  const recentActivity = db.prepare(`
    SELECT * FROM Activity_Log
    ORDER BY id DESC
    LIMIT 10
  `).all();

  // Alerts list (filtered by status if provided)
  let alertsSql = `SELECT * FROM Alerts WHERE 1=1`;
  const alertParams: any[] = [];
  if (status !== 'all') {
    alertsSql += ` AND status = ?`;
    alertParams.push(status);
  } else {
    alertsSql += ` AND status = 'Active'`;
  }
  alertsSql += ` ORDER BY CASE priority WHEN 'Critical' THEN 1 WHEN 'High' THEN 2 WHEN 'Medium' THEN 3 ELSE 4 END, updated_at DESC LIMIT 20`;
  const alerts = db.prepare(alertsSql).all(...alertParams);

  // Pending Customer Follow-ups
  const pendingFollowUps = db.prepare(`
    SELECT id, customer_code, name, company, contact_number, order_reference, status, next_follow_up_date,
      CASE WHEN next_follow_up_date < ? THEN 1 ELSE 0 END as is_overdue
    FROM Customers
    WHERE status != 'Completed'
    ORDER BY next_follow_up_date ASC
    LIMIT 8
  `).all(today);

  // Categories list for dropdown
  const categories = (db.prepare(`SELECT DISTINCT category FROM Products ORDER BY category ASC`).all() as Array<{ category: string }>).map(
    (c) => c.category
  );

  res.json({
    kpis: {
      totalProducts,
      totalStockValue,
      lowStockItems,
      activeCustomerOrders,
      pendingSupplierDeliveries,
      delayedSupplierDeliveries,
      employeesPresentToday: attendanceMap.Present,
      totalEmployees,
      pendingCustomerFollowUps,
      activeAlerts: activeAlertsCount,
      unreadAlerts: unreadAlertsCount,
    },
    inventoryMovement: Object.values(dayBuckets),
    attendanceSummary: {
      total: totalEmployees,
      present: attendanceMap.Present,
      absent: attendanceMap.Absent,
      onLeave: attendanceMap['On Leave'],
      notCheckedIn: attendanceMap['Not Checked In'],
    },
    orderStatusOverview,
    recentActivity,
    alerts,
    pendingFollowUps,
    categories,
    lastUpdated: new Date().toISOString(),
  });
});

// --- ALERTS & NOTIFICATIONS ---
coreRouter.get('/alerts', requireAuth, (req, res) => {
  const status = typeof req.query.status === 'string' ? req.query.status : 'all';
  const category = typeof req.query.category === 'string' ? req.query.category : 'all';

  let sql = `SELECT * FROM Alerts WHERE 1=1`;
  const params: any[] = [];
  if (status !== 'all') {
    sql += ` AND status = ?`;
    params.push(status);
  }
  if (category !== 'all') {
    sql += ` AND category = ?`;
    params.push(category);
  }
  sql += ` ORDER BY CASE status WHEN 'Active' THEN 0 ELSE 1 END, CASE priority WHEN 'Critical' THEN 1 WHEN 'High' THEN 2 WHEN 'Medium' THEN 3 ELSE 4 END, updated_at DESC`;

  const alerts = db.prepare(sql).all(...params);
  const unreadCount = (db.prepare(`SELECT COUNT(*) as cnt FROM Alerts WHERE status = 'Active' AND is_read = 0`).get() as { cnt: number }).cnt;
  const activeCount = (db.prepare(`SELECT COUNT(*) as cnt FROM Alerts WHERE status = 'Active'`).get() as { cnt: number }).cnt;

  res.json({ alerts, unreadCount, activeCount });
});

coreRouter.post('/alerts/:id/read', requireAuth, (req, res) => {
  db.prepare(`UPDATE Alerts SET is_read = 1 WHERE id = ?`).run(Number(req.params.id));
  res.json({ ok: true });
});

coreRouter.post('/alerts/read-all', requireAuth, (_req, res) => {
  db.prepare(`UPDATE Alerts SET is_read = 1 WHERE is_read = 0`).run();
  res.json({ ok: true });
});

coreRouter.post('/alerts/scan', requireAuth, (_req, res) => {
  const products = db.prepare('SELECT id FROM Products').all() as Array<{ id: number }>;
  for (const p of products) {
    evaluateProductLowStock(p.id);
  }
  syncSupplierOrderDelay(undefined, true);
  const customers = db.prepare('SELECT id FROM Customers').all() as Array<{ id: number }>;
  for (const c of customers) {
    syncCustomerFollowUpAlert(c.id);
  }
  res.json({ ok: true, scannedAt: new Date().toISOString() });
});

// --- AUDIT LOGS (Admin & Manager only) ---
coreRouter.get('/audit-logs', requireAuth, requireRoles('Administrator', 'Manager'), (req, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const roleFilter = typeof req.query.role === 'string' ? req.query.role : 'all';
  const actionFilter = typeof req.query.action === 'string' ? req.query.action : 'all';

  let sql = `SELECT * FROM Activity_Log WHERE 1=1`;
  const params: any[] = [];

  if (search) {
    sql += ` AND (lower(username) LIKE lower(?) OR lower(action) LIKE lower(?) OR lower(record_id) LIKE lower(?) OR lower(reason) LIKE lower(?))`;
    const like = `%${search}%`;
    params.push(like, like, like, like);
  }
  if (roleFilter !== 'all') {
    sql += ` AND role = ?`;
    params.push(roleFilter);
  }
  if (actionFilter !== 'all') {
    sql += ` AND action = ?`;
    params.push(actionFilter);
  }
  sql += ` ORDER BY id DESC LIMIT 200`;

  const logs = db.prepare(sql).all(...params);
  res.json({ logs });
});

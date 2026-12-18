import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const DB_DIR = path.resolve(process.cwd(), 'database');
const DB_PATH = path.join(DB_DIR, 'apexops.db');

if (!fs.existsSync(DB_DIR)) {
  fs.mkdirSync(DB_DIR, { recursive: true });
}

export const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA foreign_keys = ON;
  PRAGMA journal_mode = WAL;
`);

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, originalHash] = storedHash.split(':');
  if (!salt || !originalHash) return false;
  const candidate = crypto.scryptSync(password, salt, 64).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(candidate, 'hex'), Buffer.from(originalHash, 'hex'));
}

function isoDaysAgo(days: number, hour = 10, minute = 0): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}

function dateDaysOffset(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS Business (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      business_name TEXT NOT NULL,
      industry TEXT NOT NULL,
      operating_location TEXT NOT NULL,
      description TEXT NOT NULL,
      active_modules TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS Users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('Administrator', 'Manager', 'Staff')),
      department TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS Suppliers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      supplier_code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      contact TEXT NOT NULL,
      supplied_products TEXT NOT NULL,
      performance_status TEXT NOT NULL DEFAULT 'Reliable' CHECK (performance_status IN ('Reliable', 'Watchlist', 'Delayed')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS Products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      sku TEXT NOT NULL UNIQUE,
      category TEXT NOT NULL,
      available_quantity INTEGER NOT NULL CHECK (available_quantity >= 0),
      reorder_level INTEGER NOT NULL CHECK (reorder_level >= 0),
      unit_price REAL NOT NULL CHECK (unit_price >= 0),
      supplier_id INTEGER REFERENCES Suppliers(id) ON DELETE SET NULL,
      last_updated TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS Inventory_Transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      transaction_code TEXT NOT NULL UNIQUE,
      product_id INTEGER NOT NULL REFERENCES Products(id) ON DELETE CASCADE,
      sku TEXT NOT NULL,
      transaction_type TEXT NOT NULL CHECK (transaction_type IN ('Stock-In', 'Stock-Out', 'Adjustment')),
      quantity INTEGER NOT NULL,
      previous_quantity INTEGER NOT NULL,
      new_quantity INTEGER NOT NULL,
      remarks TEXT DEFAULT '',
      user_id INTEGER REFERENCES Users(id) ON DELETE SET NULL,
      username TEXT NOT NULL,
      timestamp TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS Customers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      company TEXT NOT NULL,
      contact_number TEXT NOT NULL,
      email TEXT NOT NULL,
      order_reference TEXT DEFAULT '',
      status TEXT NOT NULL CHECK (status IN ('New Lead', 'Enquiry', 'Negotiation', 'Confirmed', 'Completed')),
      last_interaction TEXT NOT NULL,
      next_follow_up_date TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS Interactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id INTEGER NOT NULL REFERENCES Customers(id) ON DELETE CASCADE,
      interaction_type TEXT NOT NULL,
      notes TEXT NOT NULL,
      outcome TEXT DEFAULT '',
      recorded_by TEXT NOT NULL,
      timestamp TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS Employees (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      employee_code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      department TEXT NOT NULL,
      shift TEXT NOT NULL CHECK (shift IN ('Day', 'Evening', 'Night')),
      contact_info TEXT NOT NULL,
      role_title TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Active',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS Attendance (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      employee_id INTEGER NOT NULL REFERENCES Employees(id) ON DELETE CASCADE,
      attendance_date TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('Present', 'Absent', 'On Leave', 'Not Checked In')),
      check_in_time TEXT DEFAULT NULL,
      check_out_time TEXT DEFAULT NULL,
      flagged_for_verification INTEGER NOT NULL DEFAULT 0,
      corrected_by TEXT DEFAULT NULL,
      correction_reason TEXT DEFAULT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(employee_id, attendance_date)
    );

    CREATE TABLE IF NOT EXISTS Supplier_Orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_code TEXT NOT NULL UNIQUE,
      supplier_id INTEGER NOT NULL REFERENCES Suppliers(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL REFERENCES Products(id) ON DELETE CASCADE,
      quantity INTEGER NOT NULL CHECK (quantity > 0),
      order_date TEXT NOT NULL,
      expected_delivery_date TEXT NOT NULL,
      current_status TEXT NOT NULL CHECK (current_status IN ('Placed', 'Processing', 'Dispatched', 'In Transit', 'Delivered')),
      is_delayed INTEGER NOT NULL DEFAULT 0,
      last_updated TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS Alerts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category TEXT NOT NULL CHECK (category IN ('Low Stock', 'Delayed Shipment', 'Customer Follow-up', 'Attendance Exception', 'Inventory Update', 'Order Update')),
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      priority TEXT NOT NULL CHECK (priority IN ('Critical', 'High', 'Medium', 'Low')),
      related_type TEXT NOT NULL,
      related_id INTEGER NOT NULL,
      related_label TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Resolved')),
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS Activity_Log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      activity_code TEXT NOT NULL UNIQUE,
      user_id INTEGER REFERENCES Users(id) ON DELETE SET NULL,
      username TEXT NOT NULL,
      role TEXT NOT NULL,
      action TEXT NOT NULL,
      record_type TEXT NOT NULL,
      record_id TEXT NOT NULL,
      previous_value TEXT DEFAULT '',
      new_value TEXT DEFAULT '',
      reason TEXT DEFAULT '',
      timestamp TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_products_sku ON Products(sku);
    CREATE INDEX IF NOT EXISTS idx_tx_product ON Inventory_Transactions(product_id, timestamp);
    CREATE INDEX IF NOT EXISTS idx_attendance_date ON Attendance(attendance_date, employee_id);
    CREATE INDEX IF NOT EXISTS idx_supplier_orders_status ON Supplier_Orders(current_status, expected_delivery_date);
    CREATE INDEX IF NOT EXISTS idx_alerts_active ON Alerts(status, category, related_type, related_id);
    CREATE INDEX IF NOT EXISTS idx_activity_ts ON Activity_Log(timestamp);
  `);

  seedInitialData();
}

function seedInitialData(): void {
  const existing = db.prepare('SELECT COUNT(*) as cnt FROM Business').get() as { cnt: number };
  if (existing.cnt > 0) return;

  const nowIso = new Date().toISOString();
  const today = dateDaysOffset(0);

  // 1. Business Profile
  db.prepare(`
    INSERT INTO Business (business_name, industry, operating_location, description, active_modules, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    'Apex Auto-Components Pvt. Ltd.',
    'Automobile Component Manufacturing',
    'Coimbatore, Tamil Nadu, India',
    'Precision Tier-1 and Tier-2 automotive component manufacturer specializing in CNC-machined steel shafts, aluminium die-cast housings, braking assemblies, and transmission gears for Indian OEMs.',
    JSON.stringify([
      'Inventory & Low-Stock Engine',
      'Customer Relationship Management (CRM)',
      'Employee Shift & Attendance',
      'Supply Chain & Shipment Tracking',
      'Business Intelligence & CSV Reports',
      'RBAC & Immutable Audit Trail'
    ]),
    nowIso
  );

  // 2. Demo Users (password: password123)
  const demoPassHash = hashPassword('password123');
  const insertUser = db.prepare(`
    INSERT INTO Users (username, full_name, email, password_hash, role, department, is_active, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 1, ?)
  `);
  insertUser.run('admin', 'Rajeshwari Sundaram', 'admin@apexops.in', demoPassHash, 'Administrator', 'Administration', nowIso);
  insertUser.run('manager', 'Karthik Subramanian', 'manager@apexops.in', demoPassHash, 'Manager', 'Operations', nowIso);
  insertUser.run('staff', 'Arun Prakash', 'staff@apexops.in', demoPassHash, 'Staff', 'Machining', nowIso);

  // 3. Suppliers
  const insertSupplier = db.prepare(`
    INSERT INTO Suppliers (supplier_code, name, contact, supplied_products, performance_status, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  insertSupplier.run('SUP-001', 'Sri Murugan Precision Steels', '+91 98422 11045 · sales@murugansteels.in', 'CNC Steel Shafts, Alloy Rods', 'Watchlist', nowIso);
  insertSupplier.run('SUP-002', 'Kovai Light Castings Pvt. Ltd.', '+91 98422 55320 · dispatch@kovailight.in', 'Aluminium Housing, Die Castings', 'Reliable', nowIso);
  insertSupplier.run('SUP-003', 'Deccan Friction Systems', '+91 98940 77812 · orders@deccanfriction.in', 'Brake Disc, Caliper Plates', 'Reliable', nowIso);
  insertSupplier.run('SUP-004', 'Lakshmi Precision Bearings', '+91 94430 88210 · supply@lakshmibearings.in', 'Precision Bearings, Thrust Rings', 'Watchlist', nowIso);
  insertSupplier.run('SUP-005', 'Peelamedu Transmission Works', '+91 98431 20934 · ops@peelamedugears.in', 'Gear Assembly, Pinion Sets', 'Reliable', nowIso);

  // 4. Products (Exact seeded list from specification)
  const insertProduct = db.prepare(`
    INSERT INTO Products (product_code, name, sku, category, available_quantity, reorder_level, unit_price, supplier_id, last_updated)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertProduct.run('PRD-104', 'CNC Steel Shafts', 'SKU-104', 'Machined Shafts', 120, 50, 1450, 1, isoDaysAgo(1, 14, 20));
  insertProduct.run('PRD-105', 'Aluminium Housing', 'SKU-105', 'Castings', 85, 30, 2200, 2, isoDaysAgo(1, 11, 10));
  insertProduct.run('PRD-106', 'Brake Disc', 'SKU-106', 'Braking Systems', 40, 25, 1850, 3, isoDaysAgo(2, 16, 45));
  insertProduct.run('PRD-107', 'Precision Bearings', 'SKU-107', 'Bearings & Rings', 18, 40, 680, 4, isoDaysAgo(0, 8, 30));
  insertProduct.run('PRD-108', 'Gear Assembly', 'SKU-108', 'Transmission', 200, 60, 3400, 5, isoDaysAgo(1, 9, 15));

  // 5. Inventory Transactions (Historical multi-day trend for Chart.js)
  const insertTx = db.prepare(`
    INSERT INTO Inventory_Transactions (transaction_code, product_id, sku, transaction_type, quantity, previous_quantity, new_quantity, remarks, user_id, username, timestamp)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertTx.run('TXN-1001', 1, 'SKU-104', 'Stock-In', 80, 70, 150, 'Morning batch from Sri Murugan Precision Steels', 2, 'manager', isoDaysAgo(5, 9, 30));
  insertTx.run('TXN-1002', 1, 'SKU-104', 'Stock-Out', 30, 150, 120, 'Issued to Line A CNC Assembly', 3, 'staff', isoDaysAgo(4, 15, 10));
  insertTx.run('TXN-1003', 2, 'SKU-105', 'Stock-In', 50, 60, 110, 'Castings batch QC cleared', 2, 'manager', isoDaysAgo(4, 11, 0));
  insertTx.run('TXN-1004', 2, 'SKU-105', 'Stock-Out', 25, 110, 85, 'Dispatched for gearbox housing assembly', 3, 'staff', isoDaysAgo(3, 14, 20));
  insertTx.run('TXN-1005', 3, 'SKU-106', 'Stock-In', 45, 25, 70, 'Hosur shipment received', 2, 'manager', isoDaysAgo(3, 10, 5));
  insertTx.run('TXN-1006', 3, 'SKU-106', 'Stock-Out', 30, 70, 40, 'OEM order #ORD-2091 fulfillment', 3, 'staff', isoDaysAgo(2, 16, 45));
  insertTx.run('TXN-1007', 4, 'SKU-107', 'Stock-Out', 22, 40, 18, 'Emergency maintenance replacement & Line B', 3, 'staff', isoDaysAgo(1, 13, 15));
  insertTx.run('TXN-1008', 5, 'SKU-108', 'Stock-In', 120, 110, 230, 'Weekly gear assembly replenishment', 2, 'manager', isoDaysAgo(1, 9, 15));
  insertTx.run('TXN-1009', 5, 'SKU-108', 'Stock-Out', 30, 230, 200, 'Dispatched to Mahindra Powertrain batch', 2, 'manager', isoDaysAgo(0, 8, 45));

  // 6. Supplier Orders (PO-401 linked to CNC Steel Shafts SKU-104 is OVERDUE & In Transit!)
  const insertPO = db.prepare(`
    INSERT INTO Supplier_Orders (order_code, supplier_id, product_id, quantity, order_date, expected_delivery_date, current_status, is_delayed, last_updated)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertPO.run('PO-401', 1, 1, 150, dateDaysOffset(-8), dateDaysOffset(-2), 'In Transit', 1, isoDaysAgo(1, 17, 0));
  insertPO.run('PO-402', 2, 2, 100, dateDaysOffset(-4), dateDaysOffset(2), 'Dispatched', 0, isoDaysAgo(0, 9, 0));
  insertPO.run('PO-403', 3, 3, 60, dateDaysOffset(-2), dateDaysOffset(4), 'Processing', 0, isoDaysAgo(0, 10, 30));
  insertPO.run('PO-404', 4, 4, 120, dateDaysOffset(-6), dateDaysOffset(-1), 'Dispatched', 1, isoDaysAgo(0, 7, 45));
  insertPO.run('PO-405', 5, 5, 80, dateDaysOffset(-10), dateDaysOffset(-3), 'Delivered', 0, isoDaysAgo(3, 16, 0));
  insertPO.run('PO-406', 3, 3, 45, dateDaysOffset(0), dateDaysOffset(6), 'Placed', 0, isoDaysAgo(0, 11, 15));

  // 7. Customers & Interactions
  const insertCustomer = db.prepare(`
    INSERT INTO Customers (customer_code, name, company, contact_number, email, order_reference, status, last_interaction, next_follow_up_date, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertCustomer.run('CUS-201', 'Senthil Kumar', 'TVS Motor Ancillaries', '+91 98401 33421', 'senthil.k@tvsancillary.in', 'ORD-2026-881', 'Negotiation', isoDaysAgo(3, 15, 0), dateDaysOffset(-1), isoDaysAgo(15));
  insertCustomer.run('CUS-202', 'Meenakshi Iyer', 'Ashok Leyland Chassis Div', '+91 98410 99812', 'meenakshi@alchassis.in', 'ORD-2026-884', 'Confirmed', isoDaysAgo(1, 11, 30), dateDaysOffset(2), isoDaysAgo(12));
  insertCustomer.run('CUS-203', 'Vikramaditya Rao', 'Bajaj Auto Vendors', '+91 99220 44180', 'v.rao@bajajvendors.in', 'ORD-2026-889', 'Enquiry', isoDaysAgo(4, 16, 0), dateDaysOffset(-2), isoDaysAgo(10));
  insertCustomer.run('CUS-204', 'Priya Dharshini', 'Mahindra Powertrain', '+91 98204 71290', 'priya.d@mahindrapt.in', 'ORD-2026-875', 'Completed', isoDaysAgo(2, 10, 0), dateDaysOffset(7), isoDaysAgo(20));
  insertCustomer.run('CUS-205', 'Ganesh Moorthy', 'Sundaram Fasteners', '+91 94441 62015', 'ganesh@sundaramfast.in', 'ORD-2026-892', 'New Lead', isoDaysAgo(0, 9, 45), dateDaysOffset(1), isoDaysAgo(2));
  insertCustomer.run('CUS-206', 'Anand Krishnan', 'Rane Brake Lining', '+91 98409 18273', 'anand.k@ranebrake.in', 'ORD-2026-895', 'Confirmed', isoDaysAgo(1, 14, 15), dateDaysOffset(3), isoDaysAgo(8));

  const insertInteraction = db.prepare(`
    INSERT INTO Interactions (customer_id, interaction_type, notes, outcome, recorded_by, timestamp)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  insertInteraction.run(1, 'Technical Review', 'Reviewed CNC Steel Shaft tolerance spec (+/- 0.01mm) for Q1 batch.', 'Awaiting revised commercial quote', 'Karthik Subramanian', isoDaysAgo(3, 15, 0));
  insertInteraction.run(2, 'Dispatch Confirmation', 'Confirmed delivery schedule for 80 Gear Assemblies.', 'PO approved and scheduled', 'Karthik Subramanian', isoDaysAgo(1, 11, 30));
  insertInteraction.run(3, 'Price Enquiry', 'Requested bulk pricing for 300 Aluminium Housings.', 'Proposal sent, follow-up overdue', 'Rajeshwari Sundaram', isoDaysAgo(4, 16, 0));

  // 8. Employees (12 employees across departments)
  const insertEmployee = db.prepare(`
    INSERT INTO Employees (employee_code, name, department, shift, contact_info, role_title, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 'Active', ?)
  `);
  const employeesData = [
    ['EMP-001', 'Arun Prakash', 'Machining', 'Day', '+91 98422 70001', 'Senior CNC Operator'],
    ['EMP-002', 'Muruganandam V', 'Machining', 'Day', '+91 98422 70002', 'Lathe Technician'],
    ['EMP-003', 'Kavitha Selvam', 'Quality Control', 'Day', '+91 98422 70003', 'QC Inspector'],
    ['EMP-004', 'Dinesh Kumar R', 'Assembly', 'Day', '+91 98422 70004', 'Assembly Lead'],
    ['EMP-005', 'Suresh Babu', 'Assembly', 'Evening', '+91 98422 70005', 'Line Technician'],
    ['EMP-006', 'Nithya Devi', 'Quality Control', 'Evening', '+91 98422 70006', 'Metrology Analyst'],
    ['EMP-007', 'Vigneshwaran S', 'Logistics', 'Day', '+91 98422 70007', 'Dispatch Coordinator'],
    ['EMP-008', 'Balamurugan P', 'Maintenance', 'Day', '+91 98422 70008', 'Plant Electrician'],
    ['EMP-009', 'Saravanan K', 'Machining', 'Night', '+91 98422 70009', 'CNC Night Operator'],
    ['EMP-010', 'Deepika Natarajan', 'Logistics', 'Evening', '+91 98422 70010', 'Storekeeper'],
    ['EMP-011', 'Praveen Raj', 'Maintenance', 'Night', '+91 98422 70011', 'Mechanical Fitter'],
    ['EMP-012', 'Karthik Subramanian', 'Administration', 'Day', '+91 98422 70012', 'Plant Operations Manager'],
  ];
  for (const emp of employeesData) {
    insertEmployee.run(emp[0], emp[1], emp[2], emp[3], emp[4], emp[5], nowIso);
  }

  // 9. Today's Attendance Records
  const insertAtt = db.prepare(`
    INSERT INTO Attendance (employee_id, attendance_date, status, check_in_time, check_out_time, flagged_for_verification, corrected_by, correction_reason, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, NULL, NULL, ?)
  `);
  insertAtt.run(1, today, 'Present', '08:02', null, 0, nowIso);
  insertAtt.run(2, today, 'Present', '08:05', null, 0, nowIso);
  insertAtt.run(3, today, 'Present', '08:10', null, 0, nowIso);
  insertAtt.run(4, today, 'Present', '07:58', null, 0, nowIso);
  insertAtt.run(5, today, 'On Leave', null, null, 0, nowIso);
  insertAtt.run(6, today, 'Present', '13:55', null, 0, nowIso);
  insertAtt.run(7, today, 'Present', '08:14', null, 0, nowIso);
  insertAtt.run(8, today, 'Absent', null, null, 1, nowIso);
  insertAtt.run(9, today, 'Not Checked In', null, null, 1, nowIso);
  insertAtt.run(10, today, 'Present', '14:01', null, 0, nowIso);
  insertAtt.run(11, today, 'Not Checked In', null, null, 1, nowIso);
  insertAtt.run(12, today, 'Present', '07:50', null, 0, nowIso);

  // 10. Initial Alerts (Note: PO-401 delayed shipment alert will trigger on SKU-104 low-stock or manual scan; SKU-107 starts low-stock)
  const insertAlert = db.prepare(`
    INSERT INTO Alerts (category, title, description, priority, related_type, related_id, related_label, status, is_read, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'Active', 0, ?, ?)
  `);
  insertAlert.run(
    'Low Stock',
    'Low Stock: Precision Bearings (SKU-107)',
    'Available stock is 18 units, below reorder level of 40 units. Immediate replenishment review recommended.',
    'High',
    'product',
    4,
    'SKU-107 · Precision Bearings',
    isoDaysAgo(0, 8, 30),
    isoDaysAgo(0, 8, 30)
  );
  insertAlert.run(
    'Customer Follow-up',
    'Overdue Follow-up: TVS Motor Ancillaries',
    'Scheduled follow-up for Senthil Kumar (ORD-2026-881) was due yesterday.',
    'Medium',
    'customer',
    1,
    'CUS-201 · TVS Motor Ancillaries',
    isoDaysAgo(0, 8, 0),
    isoDaysAgo(0, 8, 0)
  );
  insertAlert.run(
    'Attendance Exception',
    'Missing Attendance Verification: Night Shift / Unchecked',
    '3 employees have missing check-ins or unverified absences requiring Manager verification.',
    'Medium',
    'attendance',
    8,
    'EMP-008 · Balamurugan P',
    isoDaysAgo(0, 9, 0),
    isoDaysAgo(0, 9, 0)
  );

  // 11. Initial Activity Log
  const insertAct = db.prepare(`
    INSERT INTO Activity_Log (activity_code, user_id, username, role, action, record_type, record_id, previous_value, new_value, reason, timestamp)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertAct.run('ACT-1001', 2, 'manager', 'Manager', 'Stock-Out', 'Product', 'SKU-108', '230', '200', 'Dispatched to Mahindra Powertrain batch', isoDaysAgo(0, 8, 45));
  insertAct.run('ACT-1002', 3, 'staff', 'Staff', 'Attendance Check-In', 'Employee', 'EMP-001', 'Not Checked In', 'Present (08:02)', 'Shift start check-in', isoDaysAgo(0, 8, 2));
  insertAct.run('ACT-1003', 2, 'manager', 'Manager', 'Supplier Order Update', 'SupplierOrder', 'PO-402', 'Processing', 'Dispatched', 'Supplier confirmed dispatch from SIDCO', isoDaysAgo(0, 9, 0));
  insertAct.run('ACT-1004', 3, 'staff', 'Staff', 'Stock-Out', 'Product', 'SKU-107', '40', '18', 'Emergency maintenance replacement & Line B', isoDaysAgo(1, 13, 15));
}

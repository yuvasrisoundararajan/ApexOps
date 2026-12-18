# ApexOps – Smart Factory Operations Management System

**RAALE #18 – Real-Time Industry Operations Hackathon Prototype**  
**Company:** Apex Auto-Components Pvt. Ltd.  
**Industry:** Automobile Component Manufacturing  
**Location:** Coimbatore, Tamil Nadu, India

---

## 1. Problem Statement
Mid-sized automotive component manufacturers frequently manage factory floor operations across disconnected tools:
- Inventory balances tracked manually in spreadsheets (Excel)
- Customer enquiries and orders coordinated over WhatsApp messages
- Raw-material supplier deliveries tracked via ad-hoc phone calls
- Shift attendance recorded on paper registers

This fragmentation causes stock-outs, missed OEM follow-ups, unflagged late supplier deliveries, and unverified attendance records.

## 2. Proposed Solution
**ApexOps** centralizes factory inventory, automatic low-stock & supplier-delay alerting, OEM customer CRM, shift attendance with audited manager corrections, supply-chain tracking, business intelligence reports, and role-based access control into a single persistent SQLite-backed web application.

## 3. System Architecture

```
User (Administrator / Manager / Staff)
  ↓
Frontend (React 19, TypeScript, Tailwind CSS, Chart.js)
  ↓
Express REST API + RBAC Middleware (server.ts, server/routes/*)
  ↓
Business Logic, Alert Engine & Audit Service (server/services/*)
  ↓
SQLite Persistent Database (database/apexops.db via node:sqlite)
  ↓
4-Second Polling & Deduplicated Alert Engine
  ↓
Live Overview Dashboard, Notification Bell & Filtered CSV Reports
```

### Stock-Out to Low-Stock & Supplier Delay Workflow

```
Manager/Staff records Stock-Out (e.g., 80 units of SKU-104)
  ↓
Backend validates qty <= available_quantity (120 >= 80)
  ↓
Atomic SQLite Update: available_quantity = 120 - 80 = 40
  ↓
Alert Engine checks: available_quantity (40) < reorder_level (50)
  ↓
Generate/Update Deduplicated HIGH PRIORITY Low-Stock Alert
  ↓
Check Linked Supplier Orders for SKU-104 (PO-401)
  ↓
If expected_delivery_date < today AND status != 'Delivered'
  → Flag PO-401 as OVERDUE & raise Deduplicated Delayed Shipment Alert
  ↓
Log transaction in Activity_Log + Refresh Overview Dashboard & Bell
```

## 4. Main Features
- **Overview Dashboard**: 8 live KPI cards, Inventory Movement Chart (Chart.js), Supplier Order Stages Chart, Attendance Summary, Alert Center, Recent Activity, Pending Follow-ups, and Date/Category/Status filters.
- **Inventory & QR Quick-Scan Simulation**: Product CRUD, Stock-In / Stock-Out / Adjustment transactions with negative-stock prevention, transaction ledger, replenishment PO approval, and clickable SKU-104 QR badge simulation.
- **Automatic Low-Stock & Supplier Delay Engine**: Triggers deduplicated high-priority alerts when stock drops below reorder level, correlates overdue supplier deliveries, and auto-resolves alerts when stock is replenished.
- **Customer Relationship Management (CRM)**: OEM lead/order pipeline (`New Lead`, `Enquiry`, `Negotiation`, `Confirmed`, `Completed`), interaction history logging, and overdue follow-up reminders.
- **Employees & Attendance**: 12 seeded employees across departments & shifts, Check-In / Check-Out, manager verification flags, and audited attendance corrections (restricted for Staff).
- **Supply Chain Management**: Supplier directory, purchase order tracking across 5 shipment stages, and automatic overdue detection.
- **Reports & Filtered CSV Export**: 5 interactive Chart.js reports (`Inventory`, `Stock Movement`, `Attendance`, `Customer Pipeline`, `Supplier Delivery`) with RFC-4180 CSV export of filtered records.
- **RBAC & Immutable Audit Trail**: Signed Bearer token authentication with server-enforced permissions for `Administrator`, `Manager`, and `Staff`, plus `Activity_Log` history.

## 5. Technology Stack
- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Chart.js, Lucide Icons
- **Backend**: Node.js + Express (`server.ts`, modular routes & services)
- **Database**: SQLite (`database/apexops.db` via Node built-in `node:sqlite`)
- **Live Updates**: 4-second automatic polling with visible `Last Updated` timestamp

## 6. Installation & Run Instructions

```bash
npm install
npm run dev
```

For production build and launch:
```bash
npm run build
npm start
```

Open in browser: `http://localhost:3000`

## 7. Demo Login Credentials
All demo accounts use password: `password123` (or use the one-click role buttons on the login screen / top-bar Role Switcher):
- **Administrator**: `admin@apexops.in` / `password123`
- **Manager**: `manager@apexops.in` / `password123`
- **Staff**: `staff@apexops.in` / `password123`

## 8. Database Structure (12 SQLite Tables)
1. `Business` — Plant identity, location, industry, active modules
2. `Users` — Credentials (`scrypt` hashed), role, department
3. `Products` — Seeded SKUs (`SKU-104` to `SKU-108`), quantities, reorder levels, unit prices
4. `Inventory_Transactions` — Stock-In, Stock-Out, Adjustment ledger
5. `Customers` — OEM contacts, order references, pipeline stages, follow-up dates
6. `Interactions` — Customer enquiry and call notes
7. `Employees` — 12 Coimbatore plant personnel across Machining, QC, Assembly, Logistics, Maintenance, Admin
8. `Attendance` — Daily check-in/out, verification flags, audited corrections
9. `Suppliers` — Approved component suppliers
10. `Supplier_Orders` — Purchase orders (`PO-401` to `PO-406`) and shipment stages
11. `Alerts` — Deduplicated operational notifications (`Low Stock`, `Delayed Shipment`, `Customer Follow-up`, etc.)
12. `Activity_Log` — Immutable audit trail across all modules

## 9. Working vs. Simulated Features & Known Limitations
- **Working Features**: Full SQLite persistence across restarts, atomic stock transactions, negative-stock rejection, deduplicated low-stock & overdue-shipment alert engine, server-side RBAC enforcement (`403 Forbidden`), audited attendance corrections, CRM interaction history, Chart.js analytics, and filtered CSV exports.
- **Simulated Features**:
  - *QR Quick-Scan Badge*: Simulates scanning `SKU-104` via click rather than a physical hardware barcode/camera scanner.
  - *Real-Time Sync*: Achieved via automatic 4-second HTTP polling rather than WebSockets.
  - *Demo Role Switcher*: Provided for rapid hackathon evaluation alongside standard credential sign-in.
- **Sample Data**: All products, suppliers, OEM customers, employees, and historical transactions are seeded demo records for **Apex Auto-Components Pvt. Ltd.**
- **Known Limitations**: Single-plant SQLite prototype without external ERP/email/SMS webhook dispatch.

## 10. Three-Member Team Contributions
- **Member 1 — Frontend & UI/UX**: Sidebar navigation, Overview dashboard, Inventory & QR UI, CRM UI, Attendance UI, Supply Chain UI, responsive layout.
- **Member 2 — Backend & Database**: SQLite 12-table schema & seeding, Express REST APIs, HMAC auth & RBAC middleware, input validation, `Activity_Log` audit service.
- **Member 3 — Real-Time & Analytics**: Automatic low-stock & supplier-delay alert engine with deduplication, 4-second polling, Chart.js visualizations, filtered CSV exports, end-to-end verification.

## 11. Three-Minute Presentation Script
1. **0:00–0:40 (Problem & Setup)**: Introduce Apex Auto-Components Pvt. Ltd. in Coimbatore replacing Excel, WhatsApp, and paper registers. Sign in as **Manager** and show the Overview KPIs and active seeded data.
2. **0:40–1:40 (Core Low-Stock & Supplier Delay Workflow)**: Open **Inventory** (or click the **SKU-104 QR Quick-Scan badge**), show `CNC Steel Shafts (SKU-104)` at `120` units (reorder `50`), and record a **Stock-Out of 80**. Show remaining stock drops to `40`, triggering a high-priority Low Stock alert AND flagging linked overdue supplier order `PO-401`.
3. **1:40–2:25 (Dashboard Sync, CRM & Reports)**: Return to **Overview** to show updated KPIs, Chart.js movement bars, Alert Center, and Recent Activity. Briefly show **CRM** overdue follow-ups and **Reports** filtered CSV export.
4. **2:25–3:00 (RBAC & Audit Trail)**: Switch to **Staff** role in the top bar and attempt an attendance correction in **Employees & Attendance** — show the server returning `403 Access Denied`. Switch back to **Manager**, submit the correction with a mandatory reason, and open **Settings → Audit Trail** to verify the immutable `Activity_Log` entry.

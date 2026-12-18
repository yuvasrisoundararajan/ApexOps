export type UserRole = 'Administrator' | 'Manager' | 'Staff';

export type NavTab =
  | 'overview'
  | 'inventory'
  | 'customers'
  | 'attendance'
  | 'supply_chain'
  | 'reports'
  | 'settings';

export interface AuthUser {
  id: number;
  username: string;
  full_name: string;
  email: string;
  role: UserRole;
  department: string;
}

export interface BusinessProfile {
  id: number;
  business_name: string;
  industry: string;
  operating_location: string;
  description: string;
  active_modules: string[];
  updated_at: string;
}

export interface Product {
  id: number;
  product_code: string;
  name: string;
  sku: string;
  category: string;
  available_quantity: number;
  reorder_level: number;
  unit_price: number;
  supplier_id: number | null;
  supplier_name?: string | null;
  supplier_code?: string | null;
  last_updated: string;
}

export interface InventoryTransaction {
  id: number;
  transaction_code: string;
  product_id: number;
  product_name?: string;
  sku: string;
  transaction_type: 'Stock-In' | 'Stock-Out' | 'Adjustment';
  quantity: number;
  previous_quantity: number;
  new_quantity: number;
  remarks: string;
  user_id: number | null;
  username: string;
  timestamp: string;
}

export interface Customer {
  id: number;
  customer_code: string;
  name: string;
  company: string;
  contact_number: string;
  email: string;
  order_reference: string;
  status: 'New Lead' | 'Enquiry' | 'Negotiation' | 'Confirmed' | 'Completed';
  last_interaction: string;
  next_follow_up_date: string;
  is_overdue: number;
}

export interface Interaction {
  id: number;
  customer_id: number;
  interaction_type: string;
  notes: string;
  outcome: string;
  recorded_by: string;
  timestamp: string;
}

export interface Employee {
  id: number;
  employee_code: string;
  name: string;
  department: string;
  shift: 'Day' | 'Evening' | 'Night';
  contact_info: string;
  role_title: string;
  status: string;
  today_status?: 'Present' | 'Absent' | 'On Leave' | 'Not Checked In';
  attendance_id?: number;
  check_in_time?: string | null;
  check_out_time?: string | null;
}

export interface AttendanceRecord {
  id: number;
  employee_id: number;
  employee_code: string;
  employee_name: string;
  department: string;
  shift: 'Day' | 'Evening' | 'Night';
  contact_info: string;
  role_title: string;
  attendance_date: string;
  status: 'Present' | 'Absent' | 'On Leave' | 'Not Checked In';
  check_in_time: string | null;
  check_out_time: string | null;
  flagged_for_verification: number;
  corrected_by: string | null;
  correction_reason: string | null;
  updated_at: string;
}

export interface Supplier {
  id: number;
  supplier_code: string;
  name: string;
  contact: string;
  supplied_products: string;
  performance_status: 'Reliable' | 'Watchlist' | 'Delayed';
}

export interface SupplierOrder {
  id: number;
  order_code: string;
  supplier_id: number;
  supplier_name: string;
  supplier_code: string;
  supplier_contact: string;
  product_id: number;
  product_name: string;
  product_sku: string;
  quantity: number;
  order_date: string;
  expected_delivery_date: string;
  current_status: 'Placed' | 'Processing' | 'Dispatched' | 'In Transit' | 'Delivered';
  is_delayed: number;
  computed_delayed: number;
  last_updated: string;
}

export interface AlertItem {
  id: number;
  category: 'Low Stock' | 'Delayed Shipment' | 'Customer Follow-up' | 'Attendance Exception' | 'Inventory Update' | 'Order Update';
  title: string;
  description: string;
  priority: 'Critical' | 'High' | 'Medium' | 'Low';
  related_type: string;
  related_id: number;
  related_label: string;
  status: 'Active' | 'Resolved';
  is_read: number;
  created_at: string;
  updated_at: string;
}

export interface ActivityLogItem {
  id: number;
  activity_code: string;
  user_id: number | null;
  username: string;
  role: string;
  action: string;
  record_type: string;
  record_id: string;
  previous_value: string;
  new_value: string;
  reason: string;
  timestamp: string;
}

export interface OverviewData {
  kpis: {
    totalProducts: number;
    totalStockValue: number;
    lowStockItems: number;
    activeCustomerOrders: number;
    pendingSupplierDeliveries: number;
    delayedSupplierDeliveries: number;
    employeesPresentToday: number;
    totalEmployees: number;
    pendingCustomerFollowUps: number;
    activeAlerts: number;
    unreadAlerts: number;
  };
  inventoryMovement: Array<{ day: string; stockIn: number; stockOut: number }>;
  attendanceSummary: {
    total: number;
    present: number;
    absent: number;
    onLeave: number;
    notCheckedIn: number;
  };
  orderStatusOverview: Array<{ stage: string; count: number }>;
  recentActivity: ActivityLogItem[];
  alerts: AlertItem[];
  pendingFollowUps: Array<Customer>;
  categories: string[];
  lastUpdated: string;
}

export interface ReportResponse {
  title: string;
  columns: string[];
  headers: string[];
  rows: Array<Record<string, any>>;
  chartType: 'bar' | 'line';
  chartData: {
    labels: string[];
    datasets: Array<{ label: string; data: number[]; color: string }>;
  };
}

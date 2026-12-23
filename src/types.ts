export type NavSection =
  | 'overview'
  | 'pos'
  | 'inventory'
  | 'maintenance'
  | 'suppliers'
  | 'invoices'
  | 'customers'
  | 'expenses'
  | 'settings';

export type PaymentMethod = 'cash' | 'card' | 'transfer' | 'credit';
export type InvoiceStatus = 'paid' | 'partial' | 'unpaid' | 'cancelled';
export type RepairStatus =
  | 'received'
  | 'diagnosing'
  | 'waiting_parts'
  | 'ready'
  | 'delivered'
  | 'cancelled';

export type ExpenseCategory =
  | 'rent'
  | 'salaries'
  | 'utilities'
  | 'inventory'
  | 'maintenance'
  | 'other';

export interface StoreSettings {
  ownerId: string;
  shopName: string;
  currency: string;
  phone: string;
  address: string;
  taxRate: number;
  lowStockThreshold: number;
  receiptFooter: string;
  nextInvoiceNumber: number;
  demoSeeded: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Product {
  id: string;
  ownerId: string;
  name: string;
  sku: string;
  category: string;
  costPrice: number;
  price: number;
  stock: number;
  minStock: number;
  unit: string;
  imageUrl?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Customer {
  id: string;
  ownerId: string;
  name: string;
  phone: string;
  email: string;
  address: string;
  notes: string;
  totalSpent: number;
  invoiceCount: number;
  balanceDue: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface InvoiceItem {
  productId: string;
  name: string;
  price: number;
  costPrice: number;
  quantity: number;
  total: number;
}

export interface Invoice {
  id: string;
  ownerId: string;
  invoiceNumber: string;
  customerId: string;
  customerName: string;
  items: InvoiceItem[];
  itemCount: number;
  subtotal: number;
  discount: number;
  taxAmount: number;
  total: number;
  totalCost: number;
  paidAmount: number;
  paymentMethod: PaymentMethod;
  status: InvoiceStatus;
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Expense {
  id: string;
  ownerId: string;
  title: string;
  category: ExpenseCategory;
  amount: number;
  expenseDate: string; // YYYY-MM-DD
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RepairPartUsage {
  productId?: string;
  name: string;
  quantity: number;
  unitCost: number;
  unitPrice: number;
}

export interface RepairTicket {
  id: string;
  ownerId: string;
  ticketNumber: string;
  customerName: string;
  customerPhone: string;
  deviceModel: string;
  imei?: string;
  issue: string;
  notes?: string;
  status: RepairStatus;
  technicianCost: number;
  parts: RepairPartUsage[];
  totalCost: number;
  totalPrice: number;
  paidAmount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SupplierInvoiceItem {
  name: string;
  sku?: string;
  category: string;
  quantity: number;
  unitCost: number;
  suggestedPrice: number;
  total: number;
  addToStock: boolean;
  matchedProductId?: string;
}

export interface SupplierInvoice {
  id: string;
  ownerId: string;
  invoiceNumber: string;
  supplierName: string;
  supplierPhone?: string;
  invoiceDate: string; // YYYY-MM-DD
  currency: string;
  subtotal: number;
  discount: number;
  taxAmount: number;
  total: number;
  items: SupplierInvoiceItem[];
  fileName?: string;
  addedToStock: boolean;
  recordedExpense: boolean;
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CartItem {
  product: Product;
  quantity: number;
}

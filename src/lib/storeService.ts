import {
  DEFAULT_LOCAL_SETTINGS,
  deleteFromStore,
  deleteProductImage,
  enqueueSync,
  getAllFromStore,
  getMeta,
  loadLocalSnapshot,
  putInStore,
  saveProductImage,
  setMeta,
} from './indexedDb';
import { SPARE_PARTS_CATEGORY, todayIsoDate } from './format';
import {
  clampNumber,
  FIELD_LIMITS,
  generateDocId,
  generateSku,
  sanitizeIdLike,
  sanitizeText,
} from './validation';
import type {
  CartItem,
  Customer,
  Expense,
  ExpenseCategory,
  Invoice,
  InvoiceItem,
  InvoiceStatus,
  PaymentMethod,
  Product,
  RepairPartUsage,
  RepairStatus,
  RepairTicket,
  StoreSettings,
  SupplierInvoice,
  SupplierInvoiceItem,
} from '../types';

export interface ProductInput {
  name: string;
  sku: string;
  category: string;
  costPrice: number;
  price: number;
  stock: number;
  minStock: number;
  unit: string;
  imageUrl?: string;
}

export interface CustomerInput {
  name: string;
  phone: string;
  email: string;
  address: string;
  notes: string;
}

export interface ExpenseInput {
  title: string;
  category: ExpenseCategory;
  amount: number;
  expenseDate: string;
  notes: string;
}

export interface CheckoutInput {
  cart: CartItem[];
  customer: Customer | null;
  discount: number;
  taxRate: number;
  paidAmount: number;
  paymentMethod: PaymentMethod;
  notes: string;
  nextInvoiceNumber: number;
}

export async function ensureLocalStore(ownerId: string): Promise<StoreSettings> {
  const existing = await getMeta<StoreSettings>('settings');
  if (existing) {
    if (ownerId && existing.ownerId !== ownerId) {
      const updated = { ...existing, ownerId };
      await setMeta('settings', updated);
      return updated;
    }
    return existing;
  }
  const initial: StoreSettings = {
    ...DEFAULT_LOCAL_SETTINGS,
    ownerId: ownerId || 'local',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  await setMeta('settings', initial);
  return initial;
}

export async function updateStoreSettings(
  ownerId: string,
  updates: Pick<
    StoreSettings,
    'shopName' | 'currency' | 'phone' | 'address' | 'taxRate' | 'lowStockThreshold' | 'receiptFooter'
  >
): Promise<void> {
  const current = (await getMeta<StoreSettings>('settings')) ?? DEFAULT_LOCAL_SETTINGS;
  const next: StoreSettings = {
    ...current,
    ownerId: ownerId || current.ownerId || 'local',
    shopName: sanitizeText(updates.shopName, FIELD_LIMITS.shopName.max) || 'Abo Mohamed Store',
    currency: sanitizeText(updates.currency, FIELD_LIMITS.currency.max) || 'ج.م',
    phone: sanitizeText(updates.phone, FIELD_LIMITS.phone.max),
    address: sanitizeText(updates.address, FIELD_LIMITS.address.max),
    taxRate: clampNumber(updates.taxRate, 0, 100),
    lowStockThreshold: Math.round(clampNumber(updates.lowStockThreshold, 0, 100000)),
    receiptFooter: sanitizeText(updates.receiptFooter, FIELD_LIMITS.receiptFooter.max),
    updatedAt: new Date().toISOString(),
  };
  await setMeta('settings', next);
  await enqueueSync({
    entity: 'settings',
    op: 'update',
    docId: next.ownerId,
    payload: next as unknown as Record<string, unknown>,
  });
}

export async function loadAllLocalData() {
  return loadLocalSnapshot();
}

export async function createProduct(ownerId: string, input: ProductInput): Promise<string> {
  const id = generateDocId('prd');
  const now = new Date().toISOString();
  const sku = sanitizeIdLike(input.sku, FIELD_LIMITS.sku.max) || generateSku();
  const rawImg = input.imageUrl || '';
  const isDataUrl = rawImg.startsWith('data:');

  if (isDataUrl) {
    await saveProductImage(id, rawImg);
  }

  const product: Product = {
    id,
    ownerId: ownerId || 'local',
    name: sanitizeText(input.name, FIELD_LIMITS.productName.max),
    sku,
    category: sanitizeText(input.category, FIELD_LIMITS.category.max) || 'أخرى',
    costPrice: clampNumber(input.costPrice, 0, FIELD_LIMITS.maxPrice),
    price: clampNumber(input.price, 0, FIELD_LIMITS.maxPrice),
    stock: clampNumber(input.stock, 0, FIELD_LIMITS.maxStock),
    minStock: clampNumber(input.minStock, 0, 1000000),
    unit: sanitizeText(input.unit, FIELD_LIMITS.unit.max) || 'قطعة',
    imageUrl: isDataUrl ? '' : sanitizeText(rawImg, FIELD_LIMITS.imageUrl.max),
    createdAt: now,
    updatedAt: now,
  };

  await putInStore('products', product);
  await enqueueSync({
    entity: 'products',
    op: 'set',
    docId: id,
    payload: product as unknown as Record<string, unknown>,
  });
  return id;
}

export async function updateProduct(
  ownerId: string,
  productId: string,
  input: ProductInput
): Promise<void> {
  const now = new Date().toISOString();
  const all = await getAllFromStore<Product>('products');
  const existing = all.find((p) => p.id === productId);
  const sku = sanitizeIdLike(input.sku, FIELD_LIMITS.sku.max) || existing?.sku || generateSku();
  const rawImg = input.imageUrl || '';
  const isDataUrl = rawImg.startsWith('data:');

  if (isDataUrl) {
    await saveProductImage(productId, rawImg);
  } else if (rawImg === '') {
    await deleteProductImage(productId);
  }

  const product: Product = {
    id: productId,
    ownerId: ownerId || existing?.ownerId || 'local',
    name: sanitizeText(input.name, FIELD_LIMITS.productName.max),
    sku,
    category: sanitizeText(input.category, FIELD_LIMITS.category.max) || 'أخرى',
    costPrice: clampNumber(input.costPrice, 0, FIELD_LIMITS.maxPrice),
    price: clampNumber(input.price, 0, FIELD_LIMITS.maxPrice),
    stock: clampNumber(input.stock, 0, FIELD_LIMITS.maxStock),
    minStock: clampNumber(input.minStock, 0, 1000000),
    unit: sanitizeText(input.unit, FIELD_LIMITS.unit.max) || 'قطعة',
    imageUrl: isDataUrl ? '' : sanitizeText(rawImg, FIELD_LIMITS.imageUrl.max),
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  };

  await putInStore('products', product);
  await enqueueSync({
    entity: 'products',
    op: 'update',
    docId: productId,
    payload: product as unknown as Record<string, unknown>,
  });
}

export async function adjustProductStock(
  ownerId: string,
  productId: string,
  newStock: number
): Promise<void> {
  const all = await getAllFromStore<Product>('products');
  const existing = all.find((p) => p.id === productId);
  if (!existing) return;
  const updated: Product = {
    ...existing,
    ownerId: ownerId || existing.ownerId || 'local',
    stock: clampNumber(newStock, 0, FIELD_LIMITS.maxStock),
    updatedAt: new Date().toISOString(),
  };
  await putInStore('products', updated);
  await enqueueSync({
    entity: 'products',
    op: 'update',
    docId: productId,
    payload: updated as unknown as Record<string, unknown>,
  });
}

export async function deleteProduct(_ownerId: string, productId: string): Promise<void> {
  await deleteFromStore('products', productId);
  await deleteProductImage(productId);
  await enqueueSync({
    entity: 'products',
    op: 'delete',
    docId: productId,
    payload: null,
  });
}

export async function createCustomer(ownerId: string, input: CustomerInput): Promise<string> {
  const id = generateDocId('cus');
  const now = new Date().toISOString();
  const customer: Customer = {
    id,
    ownerId: ownerId || 'local',
    name: sanitizeText(input.name, FIELD_LIMITS.customerName.max),
    phone: sanitizeText(input.phone, FIELD_LIMITS.phone.max),
    email: sanitizeText(input.email, FIELD_LIMITS.email.max),
    address: sanitizeText(input.address, FIELD_LIMITS.address.max),
    notes: sanitizeText(input.notes, FIELD_LIMITS.notes.max),
    totalSpent: 0,
    invoiceCount: 0,
    balanceDue: 0,
    createdAt: now,
    updatedAt: now,
  };
  await putInStore('customers', customer);
  await enqueueSync({
    entity: 'customers',
    op: 'set',
    docId: id,
    payload: customer as unknown as Record<string, unknown>,
  });
  return id;
}

export async function updateCustomer(
  ownerId: string,
  customerId: string,
  input: CustomerInput
): Promise<void> {
  const all = await getAllFromStore<Customer>('customers');
  const existing = all.find((c) => c.id === customerId);
  if (!existing) return;
  const updated: Customer = {
    ...existing,
    ownerId: ownerId || existing.ownerId || 'local',
    name: sanitizeText(input.name, FIELD_LIMITS.customerName.max),
    phone: sanitizeText(input.phone, FIELD_LIMITS.phone.max),
    email: sanitizeText(input.email, FIELD_LIMITS.email.max),
    address: sanitizeText(input.address, FIELD_LIMITS.address.max),
    notes: sanitizeText(input.notes, FIELD_LIMITS.notes.max),
    updatedAt: new Date().toISOString(),
  };
  await putInStore('customers', updated);
  await enqueueSync({
    entity: 'customers',
    op: 'update',
    docId: customerId,
    payload: updated as unknown as Record<string, unknown>,
  });
}

export async function deleteCustomer(_ownerId: string, customerId: string): Promise<void> {
  await deleteFromStore('customers', customerId);
  await enqueueSync({
    entity: 'customers',
    op: 'delete',
    docId: customerId,
    payload: null,
  });
}

export async function recordCustomerDebtPayment(
  ownerId: string,
  customer: Customer,
  paymentAmount: number
): Promise<void> {
  const cleanPay = clampNumber(paymentAmount, 0, customer.balanceDue);
  if (cleanPay <= 0) return;
  const updated: Customer = {
    ...customer,
    ownerId: ownerId || customer.ownerId || 'local',
    balanceDue: clampNumber(customer.balanceDue - cleanPay, 0, FIELD_LIMITS.maxAmount),
    updatedAt: new Date().toISOString(),
  };
  await putInStore('customers', updated);
  await enqueueSync({
    entity: 'customers',
    op: 'update',
    docId: customer.id,
    payload: updated as unknown as Record<string, unknown>,
  });
}

export async function completeSaleCheckout(
  ownerId: string,
  input: CheckoutInput
): Promise<Invoice> {
  const now = new Date().toISOString();
  const invoiceId = generateDocId('inv');
  const invoiceNumber = `INV-${String(input.nextInvoiceNumber).padStart(4, '0')}`;
  const boundedCart = input.cart.slice(0, FIELD_LIMITS.invoiceItemsMax);

  const items: InvoiceItem[] = boundedCart.map(({ product, quantity }) => ({
    productId: product.id,
    name: sanitizeText(product.name, FIELD_LIMITS.productName.max),
    price: clampNumber(product.price, 0, FIELD_LIMITS.maxPrice),
    costPrice: clampNumber(product.costPrice, 0, FIELD_LIMITS.maxPrice),
    quantity: clampNumber(quantity, 0.01, FIELD_LIMITS.maxStock),
    total: clampNumber(product.price * quantity, 0, FIELD_LIMITS.maxAmount),
  }));

  const itemCount = clampNumber(
    items.reduce((sum, i) => sum + i.quantity, 0),
    0.01,
    100000
  );
  const subtotal = clampNumber(
    items.reduce((sum, i) => sum + i.total, 0),
    0,
    FIELD_LIMITS.maxAmount
  );
  const discount = clampNumber(input.discount, 0, subtotal);
  const taxable = Math.max(0, subtotal - discount);
  const taxAmount = clampNumber(
    (taxable * clampNumber(input.taxRate, 0, 100)) / 100,
    0,
    FIELD_LIMITS.maxAmount
  );
  const total = clampNumber(taxable + taxAmount, 0, FIELD_LIMITS.maxAmount);
  const totalCost = clampNumber(
    items.reduce((sum, i) => sum + i.costPrice * i.quantity, 0),
    0,
    FIELD_LIMITS.maxAmount
  );

  const paidAmount = clampNumber(input.paidAmount, 0, total);
  let status: InvoiceStatus = 'paid';
  if (total === 0 || paidAmount >= total) {
    status = 'paid';
  } else if (paidAmount > 0) {
    status = 'partial';
  } else {
    status = 'unpaid';
  }
  const remainingDebt = clampNumber(total - paidAmount, 0, FIELD_LIMITS.maxAmount);

  const invoice: Invoice = {
    id: invoiceId,
    ownerId: ownerId || 'local',
    invoiceNumber,
    customerId: input.customer ? input.customer.id : '',
    customerName: input.customer
      ? sanitizeText(input.customer.name, FIELD_LIMITS.customerName.max)
      : 'عميل نقدي',
    items,
    itemCount,
    subtotal,
    discount,
    taxAmount,
    total,
    totalCost,
    paidAmount: total === 0 ? 0 : paidAmount,
    paymentMethod: input.paymentMethod,
    status,
    notes: sanitizeText(input.notes, FIELD_LIMITS.notes.max),
    createdAt: now,
    updatedAt: now,
  };

  await putInStore('invoices', invoice);
  await enqueueSync({
    entity: 'invoices',
    op: 'set',
    docId: invoiceId,
    payload: invoice as unknown as Record<string, unknown>,
  });

  // Deduct stock immediately in IndexedDB
  const storedProducts = await getAllFromStore<Product>('products');
  for (const cartItem of boundedCart) {
    const existing = storedProducts.find((p) => p.id === cartItem.product.id);
    if (existing) {
      const updatedProd: Product = {
        ...existing,
        stock: clampNumber(existing.stock - cartItem.quantity, 0, FIELD_LIMITS.maxStock),
        updatedAt: now,
      };
      await putInStore('products', updatedProd);
      await enqueueSync({
        entity: 'products',
        op: 'update',
        docId: updatedProd.id,
        payload: updatedProd as unknown as Record<string, unknown>,
      });
    }
  }

  // Update customer stats
  if (input.customer) {
    const updatedCustomer: Customer = {
      ...input.customer,
      totalSpent: clampNumber(input.customer.totalSpent + total, 0, FIELD_LIMITS.maxAmount),
      invoiceCount: Math.round(clampNumber(input.customer.invoiceCount + 1, 0, 1000000)),
      balanceDue: clampNumber(input.customer.balanceDue + remainingDebt, 0, FIELD_LIMITS.maxAmount),
      updatedAt: now,
    };
    await putInStore('customers', updatedCustomer);
    await enqueueSync({
      entity: 'customers',
      op: 'update',
      docId: updatedCustomer.id,
      payload: updatedCustomer as unknown as Record<string, unknown>,
    });
  }

  // Increment invoice counter in local settings
  const settings = (await getMeta<StoreSettings>('settings')) ?? DEFAULT_LOCAL_SETTINGS;
  const nextSettings: StoreSettings = {
    ...settings,
    nextInvoiceNumber: Math.round(input.nextInvoiceNumber) + 1,
    updatedAt: now,
  };
  await setMeta('settings', nextSettings);
  await enqueueSync({
    entity: 'settings',
    op: 'update',
    docId: nextSettings.ownerId,
    payload: nextSettings as unknown as Record<string, unknown>,
  });

  return invoice;
}

export async function recordInvoicePayment(
  ownerId: string,
  invoice: Invoice,
  customer: Customer | null,
  addedPayment: number
): Promise<void> {
  const remaining = clampNumber(invoice.total - invoice.paidAmount, 0, invoice.total);
  const cleanAdd = clampNumber(addedPayment, 0, remaining);
  if (cleanAdd <= 0 || invoice.status === 'cancelled') return;

  const now = new Date().toISOString();
  const newPaid = clampNumber(invoice.paidAmount + cleanAdd, 0, invoice.total);
  const newStatus: InvoiceStatus = newPaid >= invoice.total ? 'paid' : 'partial';

  const updatedInv: Invoice = {
    ...invoice,
    ownerId: ownerId || invoice.ownerId || 'local',
    paidAmount: newPaid,
    status: newStatus,
    updatedAt: now,
  };
  await putInStore('invoices', updatedInv);
  await enqueueSync({
    entity: 'invoices',
    op: 'update',
    docId: invoice.id,
    payload: updatedInv as unknown as Record<string, unknown>,
  });

  if (customer) {
    const updatedCustomer: Customer = {
      ...customer,
      balanceDue: clampNumber(customer.balanceDue - cleanAdd, 0, FIELD_LIMITS.maxAmount),
      updatedAt: now,
    };
    await putInStore('customers', updatedCustomer);
    await enqueueSync({
      entity: 'customers',
      op: 'update',
      docId: customer.id,
      payload: updatedCustomer as unknown as Record<string, unknown>,
    });
  }
}

export async function cancelInvoice(
  ownerId: string,
  invoice: Invoice,
  _products: Product[],
  customer: Customer | null
): Promise<void> {
  if (invoice.status === 'cancelled') return;
  const now = new Date().toISOString();
  const unpaidPortion = clampNumber(invoice.total - invoice.paidAmount, 0, invoice.total);

  const cancelledInv: Invoice = {
    ...invoice,
    ownerId: ownerId || invoice.ownerId || 'local',
    status: 'cancelled',
    updatedAt: now,
  };
  await putInStore('invoices', cancelledInv);
  await enqueueSync({
    entity: 'invoices',
    op: 'update',
    docId: invoice.id,
    payload: cancelledInv as unknown as Record<string, unknown>,
  });

  const storedProducts = await getAllFromStore<Product>('products');
  for (const item of invoice.items) {
    const existing = storedProducts.find((p) => p.id === item.productId);
    if (existing) {
      const updatedProd: Product = {
        ...existing,
        stock: clampNumber(existing.stock + item.quantity, 0, FIELD_LIMITS.maxStock),
        updatedAt: now,
      };
      await putInStore('products', updatedProd);
      await enqueueSync({
        entity: 'products',
        op: 'update',
        docId: updatedProd.id,
        payload: updatedProd as unknown as Record<string, unknown>,
      });
    }
  }

  if (customer) {
    const updatedCustomer: Customer = {
      ...customer,
      totalSpent: clampNumber(customer.totalSpent - invoice.total, 0, FIELD_LIMITS.maxAmount),
      balanceDue: clampNumber(customer.balanceDue - unpaidPortion, 0, FIELD_LIMITS.maxAmount),
      invoiceCount: Math.max(0, Math.round(customer.invoiceCount - 1)),
      updatedAt: now,
    };
    await putInStore('customers', updatedCustomer);
    await enqueueSync({
      entity: 'customers',
      op: 'update',
      docId: customer.id,
      payload: updatedCustomer as unknown as Record<string, unknown>,
    });
  }
}

export async function createExpense(ownerId: string, input: ExpenseInput): Promise<string> {
  const id = generateDocId('exp');
  const now = new Date().toISOString();
  const safeDate = FIELD_LIMITS.expenseDate.pattern.test(input.expenseDate)
    ? input.expenseDate
    : todayIsoDate();

  const expense: Expense = {
    id,
    ownerId: ownerId || 'local',
    title: sanitizeText(input.title, FIELD_LIMITS.expenseTitle.max),
    category: input.category,
    amount: clampNumber(input.amount, 0.01, FIELD_LIMITS.maxAmount),
    expenseDate: safeDate,
    notes: sanitizeText(input.notes, FIELD_LIMITS.notes.max),
    createdAt: now,
    updatedAt: now,
  };
  await putInStore('expenses', expense);
  await enqueueSync({
    entity: 'expenses',
    op: 'set',
    docId: id,
    payload: expense as unknown as Record<string, unknown>,
  });
  return id;
}

export async function deleteExpense(_ownerId: string, expenseId: string): Promise<void> {
  await deleteFromStore('expenses', expenseId);
  await enqueueSync({
    entity: 'expenses',
    op: 'delete',
    docId: expenseId,
    payload: null,
  });
}

// Explicit demo seed tailored for Abo Mohamed Store (mobiles & accessories)
export async function seedDemoStoreData(
  ownerId: string,
  currentNextInvoice: number
): Promise<void> {
  const now = new Date().toISOString();
  const today = todayIsoDate();

  const demoProducts: Product[] = [
    {
      id: 'demo_mob_case',
      ownerId: ownerId || 'local',
      name: 'جراب سيليكون MagSafe أصلي iPhone 15 Pro',
      sku: '2001002003017',
      category: 'جرابات وكفرات',
      costPrice: 110,
      price: 190,
      stock: 24,
      minStock: 5,
      unit: 'قطعة',
      imageUrl: '',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'demo_mob_charger',
      ownerId: ownerId || 'local',
      name: 'شاحن سريع Type-C بقوة 45 واط',
      sku: '2001002003024',
      category: 'شواحن وكابلات',
      costPrice: 280,
      price: 420,
      stock: 15,
      minStock: 4,
      unit: 'قطعة',
      imageUrl: '',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'demo_mob_screen',
      ownerId: ownerId || 'local',
      name: 'اسكرينة زجاج خصوصية Privacy 9H',
      sku: '2001002003031',
      category: 'اسكرينات وحماية',
      costPrice: 35,
      price: 90,
      stock: 4,
      minStock: 8,
      unit: 'قطعة',
      imageUrl: '',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'demo_mob_earbuds',
      ownerId: ownerId || 'local',
      name: 'سماعة بلوتوث لاسلكية ANC Pro',
      sku: '2001002003048',
      category: 'سماعات وإيربودز',
      costPrice: 650,
      price: 950,
      stock: 9,
      minStock: 3,
      unit: 'قطعة',
      imageUrl: '',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'demo_mob_cable',
      ownerId: ownerId || 'local',
      name: 'كابل شحن مضفّر 100W بطول 2 متر',
      sku: '2001002003055',
      category: 'شواحن وكابلات',
      costPrice: 95,
      price: 165,
      stock: 20,
      minStock: 5,
      unit: 'قطعة',
      imageUrl: '',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'demo_mob_powerbank',
      ownerId: ownerId || 'local',
      name: 'باور بانك 20000mAh شحن سريع PD',
      sku: '2001002003062',
      category: 'باور بانك',
      costPrice: 540,
      price: 780,
      stock: 3,
      minStock: 4,
      unit: 'قطعة',
      imageUrl: '',
      createdAt: now,
      updatedAt: now,
    },
  ];

  for (const p of demoProducts) {
    await putInStore('products', p);
    await enqueueSync({
      entity: 'products',
      op: 'set',
      docId: p.id,
      payload: p as unknown as Record<string, unknown>,
    });
  }

  const demoCustomers: Customer[] = [
    {
      id: 'demo_cus_1',
      ownerId: ownerId || 'local',
      name: 'أحمد السيد',
      phone: '01004528190',
      email: '',
      address: 'وسط البلد',
      notes: 'عميل دائم',
      totalSpent: 610,
      invoiceCount: 1,
      balanceDue: 0,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'demo_cus_2',
      ownerId: ownerId || 'local',
      name: 'محمود حسن',
      phone: '01129384756',
      email: '',
      address: 'شارع الجمهورية',
      notes: 'باقي حساب السماعة',
      totalSpent: 950,
      invoiceCount: 1,
      balanceDue: 350,
      createdAt: now,
      updatedAt: now,
    },
  ];

  for (const c of demoCustomers) {
    await putInStore('customers', c);
    await enqueueSync({
      entity: 'customers',
      op: 'set',
      docId: c.id,
      payload: c as unknown as Record<string, unknown>,
    });
  }

  const inv1: Invoice = {
    id: 'demo_inv_1',
    ownerId: ownerId || 'local',
    invoiceNumber: `INV-${String(currentNextInvoice).padStart(4, '0')}`,
    customerId: 'demo_cus_1',
    customerName: 'أحمد السيد',
    items: [
      { productId: 'demo_mob_charger', name: 'شاحن سريع Type-C بقوة 45 واط', price: 420, costPrice: 280, quantity: 1, total: 420 },
      { productId: 'demo_mob_case', name: 'جراب سيليكون MagSafe أصلي iPhone 15 Pro', price: 190, costPrice: 110, quantity: 1, total: 190 },
    ],
    itemCount: 2,
    subtotal: 610,
    discount: 0,
    taxAmount: 0,
    total: 610,
    totalCost: 390,
    paidAmount: 610,
    paymentMethod: 'cash',
    status: 'paid',
    notes: '',
    createdAt: now,
    updatedAt: now,
  };

  const inv2: Invoice = {
    id: 'demo_inv_2',
    ownerId: ownerId || 'local',
    invoiceNumber: `INV-${String(currentNextInvoice + 1).padStart(4, '0')}`,
    customerId: 'demo_cus_2',
    customerName: 'محمود حسن',
    items: [
      { productId: 'demo_mob_earbuds', name: 'سماعة بلوتوث لاسلكية ANC Pro', price: 950, costPrice: 650, quantity: 1, total: 950 },
    ],
    itemCount: 1,
    subtotal: 950,
    discount: 0,
    taxAmount: 0,
    total: 950,
    totalCost: 650,
    paidAmount: 600,
    paymentMethod: 'credit',
    status: 'partial',
    notes: 'المتبقي نهاية الأسبوع',
    createdAt: now,
    updatedAt: now,
  };

  for (const inv of [inv1, inv2]) {
    await putInStore('invoices', inv);
    await enqueueSync({
      entity: 'invoices',
      op: 'set',
      docId: inv.id,
      payload: inv as unknown as Record<string, unknown>,
    });
  }

  const demoExpenses: Expense[] = [
    {
      id: 'demo_exp_1',
      ownerId: ownerId || 'local',
      title: 'فاتورة كهرباء المحل',
      category: 'utilities',
      amount: 450,
      expenseDate: today,
      notes: '',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'demo_exp_2',
      ownerId: ownerId || 'local',
      title: 'أكياس وتغليف أكسسوارات',
      category: 'inventory',
      amount: 220,
      expenseDate: today,
      notes: '',
      createdAt: now,
      updatedAt: now,
    },
  ];

  for (const exp of demoExpenses) {
    await putInStore('expenses', exp);
    await enqueueSync({
      entity: 'expenses',
      op: 'set',
      docId: exp.id,
      payload: exp as unknown as Record<string, unknown>,
    });
  }

  const currentSettings = (await getMeta<StoreSettings>('settings')) ?? DEFAULT_LOCAL_SETTINGS;
  const updatedSettings: StoreSettings = {
    ...currentSettings,
    demoSeeded: true,
    nextInvoiceNumber: currentNextInvoice + 2,
    updatedAt: now,
  };
  await setMeta('settings', updatedSettings);
  await enqueueSync({
    entity: 'settings',
    op: 'update',
    docId: updatedSettings.ownerId,
    payload: updatedSettings as unknown as Record<string, unknown>,
  });
}

// ---------- Repairs & Maintenance ----------

export interface RepairTicketInput {
  customerName: string;
  customerPhone: string;
  deviceModel: string;
  imei?: string;
  issue: string;
  notes?: string;
  status: RepairStatus;
  technicianCost: number;
  parts: RepairPartUsage[];
  paidAmount: number;
}

function normalizeRepairParts(parts: RepairPartUsage[]): RepairPartUsage[] {
  return parts
    .filter((p) => p.name.trim().length > 0 && p.quantity > 0)
    .slice(0, FIELD_LIMITS.listItemsMax)
    .map((p) => ({
      ...(p.productId ? { productId: sanitizeIdLike(p.productId, FIELD_LIMITS.id.max) } : {}),
      name: sanitizeText(p.name, FIELD_LIMITS.productName.max),
      quantity: clampNumber(p.quantity, 0.01, FIELD_LIMITS.maxStock),
      unitCost: clampNumber(p.unitCost, 0, FIELD_LIMITS.maxPrice),
      unitPrice: clampNumber(p.unitPrice, 0, FIELD_LIMITS.maxPrice),
    }));
}

async function applyPartsStockDelta(
  ownerId: string,
  oldParts: RepairPartUsage[],
  newParts: RepairPartUsage[],
  now: string
): Promise<void> {
  const deltas = new Map<string, number>();
  for (const p of oldParts) {
    if (!p.productId) continue;
    deltas.set(p.productId, (deltas.get(p.productId) || 0) + p.quantity);
  }
  for (const p of newParts) {
    if (!p.productId) continue;
    deltas.set(p.productId, (deltas.get(p.productId) || 0) - p.quantity);
  }
  if (deltas.size === 0) return;

  const products = await getAllFromStore<Product>('products');
  for (const [productId, delta] of deltas.entries()) {
    if (Math.abs(delta) < 0.001) continue;
    const prod = products.find((p) => p.id === productId);
    if (!prod) continue;
    const updated: Product = {
      ...prod,
      ownerId: ownerId || prod.ownerId || 'local',
      stock: clampNumber(prod.stock + delta, 0, FIELD_LIMITS.maxStock),
      updatedAt: now,
    };
    await putInStore('products', updated);
    await enqueueSync({
      entity: 'products',
      op: 'update',
      docId: updated.id,
      payload: updated as unknown as Record<string, unknown>,
    });
  }
}

export async function createRepairTicket(
  ownerId: string,
  input: RepairTicketInput
): Promise<RepairTicket> {
  const now = new Date().toISOString();
  const id = generateDocId('rpr');
  const existingRepairs = await getAllFromStore<RepairTicket>('repairs');
  const maxNum = existingRepairs.reduce((max, r) => {
    const m = /RPR-(\d+)/i.exec(r.ticketNumber || '');
    return m ? Math.max(max, Number(m[1])) : max;
  }, 1000);
  const ticketNumber = `RPR-${maxNum + 1}`;

  const parts = normalizeRepairParts(input.parts);
  const technicianCost = clampNumber(input.technicianCost, 0, FIELD_LIMITS.maxPrice);
  const partsCost = parts.reduce((sum, p) => sum + p.unitCost * p.quantity, 0);
  const partsPrice = parts.reduce((sum, p) => sum + p.unitPrice * p.quantity, 0);
  const totalCost = clampNumber(partsCost, 0, FIELD_LIMITS.maxAmount);
  const totalPrice = clampNumber(technicianCost + partsPrice, 0, FIELD_LIMITS.maxAmount);
  const paidAmount = clampNumber(input.paidAmount, 0, totalPrice);

  const ticket: RepairTicket = {
    id,
    ownerId: ownerId || 'local',
    ticketNumber,
    customerName: sanitizeText(input.customerName, FIELD_LIMITS.customerName.max),
    customerPhone: sanitizeText(input.customerPhone || '', FIELD_LIMITS.phone.max),
    deviceModel: sanitizeText(input.deviceModel, FIELD_LIMITS.deviceModel.max),
    imei: sanitizeText(input.imei || '', FIELD_LIMITS.imei.max),
    issue: sanitizeText(input.issue, FIELD_LIMITS.issue.max),
    notes: sanitizeText(input.notes || '', FIELD_LIMITS.notes.max),
    status: input.status,
    technicianCost,
    parts,
    totalCost,
    totalPrice,
    paidAmount,
    createdAt: now,
    updatedAt: now,
  };

  await putInStore('repairs', ticket);
  await enqueueSync({
    entity: 'repairs',
    op: 'set',
    docId: id,
    payload: ticket as unknown as Record<string, unknown>,
  });

  if (ticket.status !== 'cancelled') {
    await applyPartsStockDelta(ownerId, [], parts, now);
  }

  return ticket;
}

export async function updateRepairTicket(
  ownerId: string,
  ticketId: string,
  input: RepairTicketInput
): Promise<RepairTicket | null> {
  const existingAll = await getAllFromStore<RepairTicket>('repairs');
  const prev = existingAll.find((r) => r.id === ticketId);
  if (!prev) return null;

  const now = new Date().toISOString();
  const parts = normalizeRepairParts(input.parts);
  const technicianCost = clampNumber(input.technicianCost, 0, FIELD_LIMITS.maxPrice);
  const partsCost = parts.reduce((sum, p) => sum + p.unitCost * p.quantity, 0);
  const partsPrice = parts.reduce((sum, p) => sum + p.unitPrice * p.quantity, 0);
  const totalCost = clampNumber(partsCost, 0, FIELD_LIMITS.maxAmount);
  const totalPrice = clampNumber(technicianCost + partsPrice, 0, FIELD_LIMITS.maxAmount);
  const paidAmount = clampNumber(input.paidAmount, 0, totalPrice);

  const updated: RepairTicket = {
    ...prev,
    ownerId: ownerId || prev.ownerId || 'local',
    customerName: sanitizeText(input.customerName, FIELD_LIMITS.customerName.max),
    customerPhone: sanitizeText(input.customerPhone || '', FIELD_LIMITS.phone.max),
    deviceModel: sanitizeText(input.deviceModel, FIELD_LIMITS.deviceModel.max),
    imei: sanitizeText(input.imei || '', FIELD_LIMITS.imei.max),
    issue: sanitizeText(input.issue, FIELD_LIMITS.issue.max),
    notes: sanitizeText(input.notes || '', FIELD_LIMITS.notes.max),
    status: input.status,
    technicianCost,
    parts,
    totalCost,
    totalPrice,
    paidAmount,
    updatedAt: now,
  };

  await putInStore('repairs', updated);
  await enqueueSync({
    entity: 'repairs',
    op: 'update',
    docId: ticketId,
    payload: updated as unknown as Record<string, unknown>,
  });

  const prevEffective = prev.status === 'cancelled' ? [] : prev.parts;
  const nextEffective = updated.status === 'cancelled' ? [] : updated.parts;
  await applyPartsStockDelta(ownerId, prevEffective, nextEffective, now);

  return updated;
}

export async function deleteRepairTicket(ownerId: string, ticket: RepairTicket): Promise<void> {
  const now = new Date().toISOString();
  if (ticket.status !== 'cancelled' && ticket.parts.length > 0) {
    await applyPartsStockDelta(ownerId, ticket.parts, [], now);
  }
  await deleteFromStore('repairs', ticket.id);
  await enqueueSync({
    entity: 'repairs',
    op: 'delete',
    docId: ticket.id,
    payload: null,
  });
}

// ---------- Supplier PDF / Purchase Invoices ----------

export interface SupplierInvoiceInput {
  invoiceNumber: string;
  supplierName: string;
  supplierPhone?: string;
  invoiceDate: string;
  currency: string;
  discount: number;
  taxAmount: number;
  items: SupplierInvoiceItem[];
  fileName?: string;
  notes?: string;
  addItemsToStock: boolean;
  recordAsExpense: boolean;
}

export async function saveSupplierInvoice(
  ownerId: string,
  input: SupplierInvoiceInput
): Promise<{ invoice: SupplierInvoice; createdCount: number; updatedCount: number }> {
  const now = new Date().toISOString();
  const id = generateDocId('sup');
  const safeDate = FIELD_LIMITS.expenseDate.pattern.test(input.invoiceDate)
    ? input.invoiceDate
    : todayIsoDate();
  const invoiceNumber =
    sanitizeIdLike(input.invoiceNumber, FIELD_LIMITS.invoiceNumber.max) ||
    `SUP-${Date.now().toString().slice(-5)}`;

  const cleanItems: SupplierInvoiceItem[] = input.items
    .filter((it) => it.name.trim().length > 0 && it.quantity > 0)
    .slice(0, FIELD_LIMITS.supplierItemsMax)
    .map((it) => {
      const qty = clampNumber(it.quantity, 0.01, FIELD_LIMITS.maxStock);
      const unitCost = clampNumber(it.unitCost, 0, FIELD_LIMITS.maxPrice);
      const suggestedPrice = clampNumber(
        it.suggestedPrice > 0 ? it.suggestedPrice : Math.round(unitCost * 1.25),
        0,
        FIELD_LIMITS.maxPrice
      );
      return {
        name: sanitizeText(it.name, FIELD_LIMITS.productName.max),
        ...(it.sku ? { sku: sanitizeIdLike(it.sku, FIELD_LIMITS.sku.max) } : {}),
        category: sanitizeText(it.category || SPARE_PARTS_CATEGORY, FIELD_LIMITS.category.max),
        quantity: qty,
        unitCost,
        suggestedPrice,
        total: clampNumber(qty * unitCost, 0, FIELD_LIMITS.maxAmount),
        addToStock: Boolean(it.addToStock),
        ...(it.matchedProductId ? { matchedProductId: it.matchedProductId } : {}),
      };
    });

  const subtotal = clampNumber(
    cleanItems.reduce((sum, it) => sum + it.total, 0),
    0,
    FIELD_LIMITS.maxAmount
  );
  const discount = clampNumber(input.discount, 0, subtotal);
  const taxAmount = clampNumber(input.taxAmount, 0, FIELD_LIMITS.maxAmount);
  const total = clampNumber(Math.max(0, subtotal - discount + taxAmount), 0, FIELD_LIMITS.maxAmount);

  let createdCount = 0;
  let updatedCount = 0;

  if (input.addItemsToStock) {
    const existingProducts = await getAllFromStore<Product>('products');
    for (const item of cleanItems) {
      if (!item.addToStock) continue;
      let match: Product | undefined;
      if (item.matchedProductId) {
        match = existingProducts.find((p) => p.id === item.matchedProductId);
      }
      if (!match && item.sku) {
        match = existingProducts.find(
          (p) => p.sku.toLowerCase() === item.sku!.toLowerCase()
        );
      }
      if (!match) {
        const lowerName = item.name.trim().toLowerCase();
        match = existingProducts.find(
          (p) => p.name.trim().toLowerCase() === lowerName
        );
      }

      if (match) {
        const updatedProd: Product = {
          ...match,
          ownerId: ownerId || match.ownerId || 'local',
          costPrice: item.unitCost > 0 ? item.unitCost : match.costPrice,
          stock: clampNumber(match.stock + item.quantity, 0, FIELD_LIMITS.maxStock),
          updatedAt: now,
        };
        await putInStore('products', updatedProd);
        await enqueueSync({
          entity: 'products',
          op: 'update',
          docId: updatedProd.id,
          payload: updatedProd as unknown as Record<string, unknown>,
        });
        item.matchedProductId = updatedProd.id;
        updatedCount += 1;
      } else {
        const newProdId = generateDocId('prd');
        const newProd: Product = {
          id: newProdId,
          ownerId: ownerId || 'local',
          name: item.name,
          sku: item.sku || generateSku(),
          category: item.category || SPARE_PARTS_CATEGORY,
          costPrice: item.unitCost,
          price: item.suggestedPrice,
          stock: item.quantity,
          minStock: 3,
          unit: 'قطعة',
          imageUrl: '',
          createdAt: now,
          updatedAt: now,
        };
        await putInStore('products', newProd);
        existingProducts.push(newProd);
        await enqueueSync({
          entity: 'products',
          op: 'set',
          docId: newProd.id,
          payload: newProd as unknown as Record<string, unknown>,
        });
        item.matchedProductId = newProd.id;
        createdCount += 1;
      }
    }
  }

  let recordedExpense = false;
  if (input.recordAsExpense && total > 0) {
    await createExpense(ownerId, {
      title: sanitizeText(`فاتورة مورد: ${input.supplierName} (${invoiceNumber})`, FIELD_LIMITS.expenseTitle.max),
      category: 'inventory',
      amount: total,
      expenseDate: safeDate,
      notes: sanitizeText(input.notes || '', FIELD_LIMITS.notes.max),
    });
    recordedExpense = true;
  }

  const invoice: SupplierInvoice = {
    id,
    ownerId: ownerId || 'local',
    invoiceNumber,
    supplierName: sanitizeText(input.supplierName, FIELD_LIMITS.supplierName.max),
    supplierPhone: sanitizeText(input.supplierPhone || '', FIELD_LIMITS.phone.max),
    invoiceDate: safeDate,
    currency: sanitizeText(input.currency || 'ج.م', FIELD_LIMITS.currency.max) || 'ج.م',
    subtotal,
    discount,
    taxAmount,
    total,
    items: cleanItems,
    fileName: sanitizeText(input.fileName || '', FIELD_LIMITS.fileName.max),
    addedToStock: Boolean(input.addItemsToStock && (createdCount + updatedCount > 0)),
    recordedExpense,
    notes: sanitizeText(input.notes || '', FIELD_LIMITS.notes.max),
    createdAt: now,
    updatedAt: now,
  };

  await putInStore('supplierInvoices', invoice);
  await enqueueSync({
    entity: 'supplierInvoices',
    op: 'set',
    docId: id,
    payload: invoice as unknown as Record<string, unknown>,
  });

  return { invoice, createdCount, updatedCount };
}

export async function deleteSupplierInvoice(
  _ownerId: string,
  supplierInvoiceId: string
): Promise<void> {
  await deleteFromStore('supplierInvoices', supplierInvoiceId);
  await enqueueSync({
    entity: 'supplierInvoices',
    op: 'delete',
    docId: supplierInvoiceId,
    payload: null,
  });
}

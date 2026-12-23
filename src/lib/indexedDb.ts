import type {
  Customer,
  Expense,
  Invoice,
  Product,
  RepairTicket,
  StoreSettings,
  SupplierInvoice,
} from '../types';

const DB_NAME = 'abo_mohamed_store_db';
const DB_VERSION = 2;

export type SyncEntity =
  | 'settings'
  | 'products'
  | 'customers'
  | 'invoices'
  | 'expenses'
  | 'repairs'
  | 'supplierInvoices';

export type SyncOp = 'set' | 'update' | 'delete';

export type StoreName =
  | 'products'
  | 'customers'
  | 'invoices'
  | 'expenses'
  | 'repairs'
  | 'supplierInvoices'
  | 'productImages'
  | 'syncQueue';

export interface SyncQueueItem {
  id: string;
  entity: SyncEntity;
  op: SyncOp;
  docId: string;
  payload: Record<string, unknown> | null;
  createdAtMs: number;
}

export interface ProductImageRecord {
  productId: string;
  dataUrl: string;
  updatedAt: string;
}

export interface LocalBackupPayload {
  appName: string;
  version: number;
  exportedAt: string;
  settings: StoreSettings;
  products: Product[];
  productImages: ProductImageRecord[];
  customers: Customer[];
  invoices: Invoice[];
  expenses: Expense[];
  repairs?: RepairTicket[];
  supplierInvoices?: SupplierInvoice[];
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta');
      if (!db.objectStoreNames.contains('products')) db.createObjectStore('products', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('productImages')) db.createObjectStore('productImages', { keyPath: 'productId' });
      if (!db.objectStoreNames.contains('customers')) db.createObjectStore('customers', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('invoices')) db.createObjectStore('invoices', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('expenses')) db.createObjectStore('expenses', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('repairs')) db.createObjectStore('repairs', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('supplierInvoices')) db.createObjectStore('supplierInvoices', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('syncQueue')) db.createObjectStore('syncQueue', { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return dbPromise;
}

function reqToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export const DEFAULT_LOCAL_SETTINGS: StoreSettings = {
  ownerId: 'local',
  shopName: 'Abo Mohamed Store',
  currency: 'ج.م',
  phone: '',
  address: '',
  taxRate: 0,
  lowStockThreshold: 5,
  receiptFooter: 'Abo Mohamed Store — شكراً لتعاملكم معنا',
  nextInvoiceNumber: 1001,
  demoSeeded: false,
};

export async function getMeta<T>(key: string): Promise<T | undefined> {
  const db = await openDb();
  const tx = db.transaction('meta', 'readonly');
  return reqToPromise<T | undefined>(tx.objectStore('meta').get(key));
}

export async function setMeta<T>(key: string, value: T): Promise<void> {
  const db = await openDb();
  const tx = db.transaction('meta', 'readwrite');
  tx.objectStore('meta').put(value, key);
  await txDone(tx);
}

export async function getAllFromStore<T>(storeName: StoreName): Promise<T[]> {
  const db = await openDb();
  const tx = db.transaction(storeName, 'readonly');
  return reqToPromise<T[]>(tx.objectStore(storeName).getAll());
}

export async function putInStore<T>(storeName: StoreName, value: T): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(storeName, 'readwrite');
  tx.objectStore(storeName).put(value);
  await txDone(tx);
}

export async function deleteFromStore(storeName: StoreName, key: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(storeName, 'readwrite');
  tx.objectStore(storeName).delete(key);
  await txDone(tx);
}

export async function replaceStoreContents<T>(
  storeName: StoreName,
  items: T[]
): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(storeName, 'readwrite');
  const store = tx.objectStore(storeName);
  store.clear();
  for (const item of items) {
    store.put(item);
  }
  await txDone(tx);
}

export async function saveProductImage(productId: string, dataUrl: string): Promise<void> {
  await putInStore<ProductImageRecord>('productImages', {
    productId,
    dataUrl,
    updatedAt: new Date().toISOString(),
  });
}

export async function getAllProductImagesMap(): Promise<Record<string, string>> {
  const records = await getAllFromStore<ProductImageRecord>('productImages');
  const map: Record<string, string> = {};
  for (const r of records) {
    map[r.productId] = r.dataUrl;
  }
  return map;
}

export async function deleteProductImage(productId: string): Promise<void> {
  await deleteFromStore('productImages', productId);
}

export async function enqueueSync(item: Omit<SyncQueueItem, 'id' | 'createdAtMs'>): Promise<void> {
  const id = `${item.entity}_${item.docId}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  await putInStore<SyncQueueItem>('syncQueue', {
    ...item,
    id,
    createdAtMs: Date.now(),
  });
}

export async function clearSyncQueue(): Promise<void> {
  await replaceStoreContents<SyncQueueItem>('syncQueue', []);
}

export async function loadLocalSnapshot(): Promise<{
  settings: StoreSettings;
  products: Product[];
  customers: Customer[];
  invoices: Invoice[];
  expenses: Expense[];
  repairs: RepairTicket[];
  supplierInvoices: SupplierInvoice[];
  pendingCount: number;
  lastSyncedAt: string | null;
}> {
  const [
    settings,
    products,
    imageMap,
    customers,
    invoices,
    expenses,
    repairs,
    supplierInvoices,
    queue,
    lastSyncedAt,
  ] = await Promise.all([
    getMeta<StoreSettings>('settings'),
    getAllFromStore<Product>('products'),
    getAllProductImagesMap(),
    getAllFromStore<Customer>('customers'),
    getAllFromStore<Invoice>('invoices'),
    getAllFromStore<Expense>('expenses'),
    getAllFromStore<RepairTicket>('repairs'),
    getAllFromStore<SupplierInvoice>('supplierInvoices'),
    getAllFromStore<SyncQueueItem>('syncQueue'),
    getMeta<string>('lastSyncedAt'),
  ]);

  const hydratedProducts = products.map((p) => ({
    ...p,
    imageUrl: imageMap[p.id] || p.imageUrl || '',
  }));

  const sortTime = (v: unknown) => {
    if (!v) return 0;
    if (typeof v === 'string' || typeof v === 'number') {
      const t = new Date(v).getTime();
      return Number.isNaN(t) ? 0 : t;
    }
    if (typeof v === 'object' && 'seconds' in (v as Record<string, unknown>)) {
      return Number((v as { seconds: number }).seconds) * 1000;
    }
    return 0;
  };

  return {
    settings: settings ?? DEFAULT_LOCAL_SETTINGS,
    products: hydratedProducts.sort((a, b) => sortTime(b.updatedAt) - sortTime(a.updatedAt)),
    customers: customers.sort((a, b) => sortTime(b.updatedAt) - sortTime(a.updatedAt)),
    invoices: invoices.sort((a, b) => sortTime(b.createdAt) - sortTime(a.createdAt)),
    expenses: expenses.sort((a, b) => (b.expenseDate || '').localeCompare(a.expenseDate || '')),
    repairs: repairs.sort((a, b) => sortTime(b.createdAt) - sortTime(a.createdAt)),
    supplierInvoices: supplierInvoices.sort((a, b) =>
      (b.invoiceDate || '').localeCompare(a.invoiceDate || '') || sortTime(b.createdAt) - sortTime(a.createdAt)
    ),
    pendingCount: queue.length,
    lastSyncedAt: lastSyncedAt ?? null,
  };
}

export async function exportLocalBackup(): Promise<LocalBackupPayload> {
  const [
    settings,
    products,
    productImages,
    customers,
    invoices,
    expenses,
    repairs,
    supplierInvoices,
  ] = await Promise.all([
    getMeta<StoreSettings>('settings'),
    getAllFromStore<Product>('products'),
    getAllFromStore<ProductImageRecord>('productImages'),
    getAllFromStore<Customer>('customers'),
    getAllFromStore<Invoice>('invoices'),
    getAllFromStore<Expense>('expenses'),
    getAllFromStore<RepairTicket>('repairs'),
    getAllFromStore<SupplierInvoice>('supplierInvoices'),
  ]);

  return {
    appName: 'Abo Mohamed Store',
    version: 2,
    exportedAt: new Date().toISOString(),
    settings: settings ?? DEFAULT_LOCAL_SETTINGS,
    products,
    productImages,
    customers,
    invoices,
    expenses,
    repairs,
    supplierInvoices,
  };
}

interface SimpleProductBackupRow {
  id?: string | number;
  name?: string;
  buyPrice?: number;
  sellPrice?: number;
  costPrice?: number;
  price?: number;
  qty?: number;
  stock?: number;
  minQty?: number;
  minStock?: number;
  barcode?: string;
  sku?: string;
  category?: string;
  unit?: string;
  photo?: string;
  imageUrl?: string;
}

export async function importLocalBackup(
  backup: LocalBackupPayload | SimpleProductBackupRow[]
): Promise<{ importedProducts: number; mode: 'full' | 'products_array' }> {
  // Support simple JSON array exported from standalone HTML inventory tool
  if (Array.isArray(backup)) {
    const now = new Date().toISOString();
    const nowMs = Date.now();
    let count = 0;
    for (const row of backup) {
      const name = String(row?.name || '').trim().slice(0, 100);
      if (!name) continue;
      const id = String(row.id || `imp_${nowMs}_${Math.random().toString(36).slice(2, 6)}`)
        .replace(/[^a-zA-Z0-9_-]/g, '_')
        .slice(0, 64);
      const rawPhoto = String(row.photo || row.imageUrl || '');
      const isDataUrl = rawPhoto.startsWith('data:');
      if (isDataUrl) {
        await saveProductImage(id, rawPhoto);
      }
      const product: Product = {
        id,
        ownerId: 'local',
        name,
        sku: String(row.barcode || row.sku || `SKU-${Math.floor(100000 + Math.random() * 899999)}`).slice(0, 40),
        category: String(row.category || 'إكسسوارات').slice(0, 50),
        costPrice: Math.max(0, Number(row.buyPrice ?? row.costPrice ?? 0) || 0),
        price: Math.max(0, Number(row.sellPrice ?? row.price ?? 0) || 0),
        stock: Math.max(0, Number(row.qty ?? row.stock ?? 0) || 0),
        minStock: Math.max(0, Number(row.minQty ?? row.minStock ?? 3) || 0),
        unit: String(row.unit || 'قطعة').slice(0, 24),
        imageUrl: isDataUrl ? '' : rawPhoto.slice(0, 300),
        createdAt: now,
        updatedAt: now,
      };
      await putInStore('products', product);
      await enqueueSync({
        entity: 'products',
        op: 'set',
        docId: product.id,
        payload: product as unknown as Record<string, unknown>,
      });
      count += 1;
    }
    return { importedProducts: count, mode: 'products_array' };
  }

  if (!backup || !Array.isArray(backup.products) || !Array.isArray(backup.invoices)) {
    throw new Error('ملف النسخة الاحتياطية غير صالح.');
  }

  const repairsList = Array.isArray(backup.repairs) ? backup.repairs : [];
  const supplierList = Array.isArray(backup.supplierInvoices) ? backup.supplierInvoices : [];

  await Promise.all([
    setMeta('settings', {
      ...DEFAULT_LOCAL_SETTINGS,
      ...(backup.settings || {}),
    }),
    replaceStoreContents('products', backup.products),
    replaceStoreContents('productImages', Array.isArray(backup.productImages) ? backup.productImages : []),
    replaceStoreContents('customers', Array.isArray(backup.customers) ? backup.customers : []),
    replaceStoreContents('invoices', backup.invoices),
    replaceStoreContents('expenses', Array.isArray(backup.expenses) ? backup.expenses : []),
    replaceStoreContents('repairs', repairsList),
    replaceStoreContents('supplierInvoices', supplierList),
  ]);

  const queueItems: SyncQueueItem[] = [];
  const now = Date.now();
  const pushQueue = (entity: SyncEntity, docId: string, payload: Record<string, unknown>) => {
    queueItems.push({
      id: `${entity}_${docId}_${now}_${Math.random().toString(36).slice(2, 5)}`,
      entity,
      op: 'set',
      docId,
      payload,
      createdAtMs: now,
    });
  };

  for (const p of backup.products) {
    pushQueue('products', p.id, { ...p, imageUrl: p.imageUrl?.startsWith('data:') ? '' : p.imageUrl || '' });
  }
  for (const c of Array.isArray(backup.customers) ? backup.customers : []) {
    pushQueue('customers', c.id, c as unknown as Record<string, unknown>);
  }
  for (const inv of backup.invoices) {
    pushQueue('invoices', inv.id, inv as unknown as Record<string, unknown>);
  }
  for (const exp of Array.isArray(backup.expenses) ? backup.expenses : []) {
    pushQueue('expenses', exp.id, exp as unknown as Record<string, unknown>);
  }
  for (const rep of repairsList) {
    pushQueue('repairs', rep.id, rep as unknown as Record<string, unknown>);
  }
  for (const sup of supplierList) {
    pushQueue('supplierInvoices', sup.id, sup as unknown as Record<string, unknown>);
  }
  await replaceStoreContents('syncQueue', queueItems);
  return { importedProducts: backup.products.length, mode: 'full' };
}

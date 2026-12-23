import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import type {
  Customer,
  Expense,
  Invoice,
  Product,
  RepairTicket,
  StoreSettings,
  SupplierInvoice,
} from '../types';
import { db } from './firebase';
import {
  clearSyncQueue,
  getAllFromStore,
  getAllProductImagesMap,
  getMeta,
  replaceStoreContents,
  setMeta,
  type SyncQueueItem,
} from './indexedDb';
import { toDateObject, todayIsoDate } from './format';
import { clampNumber, FIELD_LIMITS, sanitizeIdLike, sanitizeText } from './validation';

export interface SyncResult {
  pushed: number;
  pulled: number;
  syncedAt: string;
}

const storeRef = (ownerId: string) => doc(db, 'stores', ownerId);

function toIsoStringSafe(ts: unknown): string {
  const d = toDateObject(ts);
  return d ? d.toISOString() : new Date().toISOString();
}

function buildProductCloudPayload(ownerId: string, raw: Record<string, unknown>) {
  const img = typeof raw.imageUrl === 'string' && !raw.imageUrl.startsWith('data:') ? raw.imageUrl : '';
  return {
    ownerId,
    name: sanitizeText(String(raw.name || 'منتج'), FIELD_LIMITS.productName.max),
    sku: sanitizeIdLike(String(raw.sku || 'SKU-001'), FIELD_LIMITS.sku.max) || 'SKU-001',
    category: sanitizeText(String(raw.category || 'أخرى'), FIELD_LIMITS.category.max),
    costPrice: clampNumber(Number(raw.costPrice || 0), 0, FIELD_LIMITS.maxPrice),
    price: clampNumber(Number(raw.price || 0), 0, FIELD_LIMITS.maxPrice),
    stock: clampNumber(Number(raw.stock || 0), 0, FIELD_LIMITS.maxStock),
    minStock: clampNumber(Number(raw.minStock || 5), 0, 1000000),
    unit: sanitizeText(String(raw.unit || 'قطعة'), FIELD_LIMITS.unit.max),
    imageUrl: sanitizeText(img, FIELD_LIMITS.imageUrl.max),
  };
}

function buildCustomerCloudPayload(ownerId: string, raw: Record<string, unknown>) {
  return {
    ownerId,
    name: sanitizeText(String(raw.name || 'عميل'), FIELD_LIMITS.customerName.max),
    phone: sanitizeText(String(raw.phone || ''), FIELD_LIMITS.phone.max),
    email: sanitizeText(String(raw.email || ''), FIELD_LIMITS.email.max),
    address: sanitizeText(String(raw.address || ''), FIELD_LIMITS.address.max),
    notes: sanitizeText(String(raw.notes || ''), FIELD_LIMITS.notes.max),
    totalSpent: clampNumber(Number(raw.totalSpent || 0), 0, FIELD_LIMITS.maxAmount),
    invoiceCount: Math.round(clampNumber(Number(raw.invoiceCount || 0), 0, 1000000)),
    balanceDue: clampNumber(Number(raw.balanceDue || 0), 0, FIELD_LIMITS.maxAmount),
  };
}

function buildInvoiceCloudPayload(ownerId: string, raw: Record<string, unknown>) {
  const subtotal = clampNumber(Number(raw.subtotal || 0), 0, FIELD_LIMITS.maxAmount);
  const discount = clampNumber(Number(raw.discount || 0), 0, subtotal);
  const taxAmount = clampNumber(Number(raw.taxAmount || 0), 0, FIELD_LIMITS.maxAmount);
  const total = clampNumber(Number(raw.total || 0), 0, FIELD_LIMITS.maxAmount);
  const paidAmount = clampNumber(Number(raw.paidAmount || 0), 0, total);
  const rawStatus = String(raw.status || 'paid');
  const status =
    rawStatus === 'cancelled'
      ? 'cancelled'
      : total === 0 || paidAmount >= total
        ? 'paid'
        : paidAmount > 0
          ? 'partial'
          : 'unpaid';

  const itemsRaw = Array.isArray(raw.items) ? raw.items.slice(0, FIELD_LIMITS.invoiceItemsMax) : [];
  return {
    ownerId,
    invoiceNumber: sanitizeIdLike(String(raw.invoiceNumber || 'INV-1001'), FIELD_LIMITS.invoiceNumber.max) || 'INV-1001',
    customerId: raw.customerId ? sanitizeIdLike(String(raw.customerId), FIELD_LIMITS.id.max) : '',
    customerName: sanitizeText(String(raw.customerName || 'عميل نقدي'), FIELD_LIMITS.customerName.max),
    items: itemsRaw,
    itemCount: Math.max(0.01, clampNumber(Number(raw.itemCount || 1), 0.01, 100000)),
    subtotal,
    discount,
    taxAmount,
    total,
    totalCost: clampNumber(Number(raw.totalCost || 0), 0, FIELD_LIMITS.maxAmount),
    paidAmount,
    paymentMethod: ['cash', 'card', 'transfer', 'credit'].includes(String(raw.paymentMethod))
      ? String(raw.paymentMethod)
      : 'cash',
    status,
    notes: sanitizeText(String(raw.notes || ''), FIELD_LIMITS.notes.max),
  };
}

function buildExpenseCloudPayload(ownerId: string, raw: Record<string, unknown>) {
  const safeDate =
    typeof raw.expenseDate === 'string' && FIELD_LIMITS.expenseDate.pattern.test(raw.expenseDate)
      ? raw.expenseDate
      : todayIsoDate();
  return {
    ownerId,
    title: sanitizeText(String(raw.title || 'مصروف'), FIELD_LIMITS.expenseTitle.max),
    category: ['rent', 'salaries', 'utilities', 'inventory', 'maintenance', 'other'].includes(
      String(raw.category)
    )
      ? String(raw.category)
      : 'other',
    amount: Math.max(0.01, clampNumber(Number(raw.amount || 0.01), 0.01, FIELD_LIMITS.maxAmount)),
    expenseDate: safeDate,
    notes: sanitizeText(String(raw.notes || ''), FIELD_LIMITS.notes.max),
  };
}

function buildRepairCloudPayload(ownerId: string, raw: Record<string, unknown>) {
  const totalPrice = clampNumber(Number(raw.totalPrice || 0), 0, FIELD_LIMITS.maxAmount);
  const paidAmount = clampNumber(Number(raw.paidAmount || 0), 0, totalPrice);
  const status = ['received', 'diagnosing', 'waiting_parts', 'ready', 'delivered', 'cancelled'].includes(
    String(raw.status)
  )
    ? String(raw.status)
    : 'received';
  const parts = Array.isArray(raw.parts) ? raw.parts.slice(0, FIELD_LIMITS.listItemsMax) : [];
  return {
    ownerId,
    ticketNumber: sanitizeIdLike(String(raw.ticketNumber || 'RPR-1001'), FIELD_LIMITS.ticketNumber.max) || 'RPR-1001',
    customerName: sanitizeText(String(raw.customerName || 'عميل'), FIELD_LIMITS.customerName.max),
    customerPhone: sanitizeText(String(raw.customerPhone || ''), FIELD_LIMITS.phone.max),
    deviceModel: sanitizeText(String(raw.deviceModel || 'جهاز'), FIELD_LIMITS.deviceModel.max),
    imei: sanitizeText(String(raw.imei || ''), FIELD_LIMITS.imei.max),
    issue: sanitizeText(String(raw.issue || 'فحص وصيانة'), FIELD_LIMITS.issue.max),
    notes: sanitizeText(String(raw.notes || ''), FIELD_LIMITS.notes.max),
    status,
    technicianCost: clampNumber(Number(raw.technicianCost || 0), 0, FIELD_LIMITS.maxPrice),
    parts,
    totalCost: clampNumber(Number(raw.totalCost || 0), 0, FIELD_LIMITS.maxAmount),
    totalPrice,
    paidAmount,
  };
}

function buildSupplierInvoiceCloudPayload(ownerId: string, raw: Record<string, unknown>) {
  const safeDate =
    typeof raw.invoiceDate === 'string' && FIELD_LIMITS.expenseDate.pattern.test(raw.invoiceDate)
      ? raw.invoiceDate
      : todayIsoDate();
  const items = Array.isArray(raw.items) ? raw.items.slice(0, FIELD_LIMITS.supplierItemsMax) : [];
  return {
    ownerId,
    invoiceNumber: sanitizeIdLike(String(raw.invoiceNumber || 'SUP-1001'), FIELD_LIMITS.invoiceNumber.max) || 'SUP-1001',
    supplierName: sanitizeText(String(raw.supplierName || 'مورد'), FIELD_LIMITS.supplierName.max),
    supplierPhone: sanitizeText(String(raw.supplierPhone || ''), FIELD_LIMITS.phone.max),
    invoiceDate: safeDate,
    currency: sanitizeText(String(raw.currency || 'ج.م'), FIELD_LIMITS.currency.max) || 'ج.م',
    subtotal: clampNumber(Number(raw.subtotal || 0), 0, FIELD_LIMITS.maxAmount),
    discount: clampNumber(Number(raw.discount || 0), 0, FIELD_LIMITS.maxAmount),
    taxAmount: clampNumber(Number(raw.taxAmount || 0), 0, FIELD_LIMITS.maxAmount),
    total: clampNumber(Number(raw.total || 0), 0, FIELD_LIMITS.maxAmount),
    items,
    fileName: sanitizeText(String(raw.fileName || ''), FIELD_LIMITS.fileName.max),
    addedToStock: Boolean(raw.addedToStock),
    recordedExpense: Boolean(raw.recordedExpense),
    notes: sanitizeText(String(raw.notes || ''), FIELD_LIMITS.notes.max),
  };
}

export async function syncWithCloud(ownerId: string): Promise<SyncResult> {
  if (!navigator.onLine) {
    throw new Error('أنت غير متصل بالإنترنت حالياً.');
  }

  const rootRef = storeRef(ownerId);
  const rootSnap = await getDoc(rootRef);
  const localSettings = await getMeta<StoreSettings>('settings');

  if (!rootSnap.exists()) {
    const initial: StoreSettings = {
      ownerId,
      shopName: sanitizeText(localSettings?.shopName || 'Abo Mohamed Store', FIELD_LIMITS.shopName.max),
      currency: sanitizeText(localSettings?.currency || 'ج.م', FIELD_LIMITS.currency.max),
      phone: sanitizeText(localSettings?.phone || '', FIELD_LIMITS.phone.max),
      address: sanitizeText(localSettings?.address || '', FIELD_LIMITS.address.max),
      taxRate: clampNumber(localSettings?.taxRate || 0, 0, 100),
      lowStockThreshold: Math.round(clampNumber(localSettings?.lowStockThreshold || 5, 0, 100000)),
      receiptFooter: sanitizeText(
        localSettings?.receiptFooter || 'Abo Mohamed Store — شكراً لتعاملكم معنا',
        FIELD_LIMITS.receiptFooter.max
      ),
      nextInvoiceNumber: Math.max(1, Math.round(localSettings?.nextInvoiceNumber || 1001)),
      demoSeeded: Boolean(localSettings?.demoSeeded),
    };
    await setDoc(rootRef, {
      ...initial,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const queue = (await getAllFromStore<SyncQueueItem>('syncQueue')).sort(
    (a, b) => a.createdAtMs - b.createdAtMs
  );

  let pushed = 0;
  for (const item of queue) {
    if (item.entity === 'settings' && item.payload) {
      const p = item.payload;
      const snap = await getDoc(rootRef);
      const existingNext = snap.exists() ? Number(snap.data().nextInvoiceNumber || 1001) : 1001;
      const incomingNext = Math.max(existingNext, Math.round(Number(p.nextInvoiceNumber || existingNext)));
      await updateDoc(rootRef, {
        shopName: sanitizeText(String(p.shopName || 'Abo Mohamed Store'), FIELD_LIMITS.shopName.max),
        currency: sanitizeText(String(p.currency || 'ج.م'), FIELD_LIMITS.currency.max),
        phone: sanitizeText(String(p.phone || ''), FIELD_LIMITS.phone.max),
        address: sanitizeText(String(p.address || ''), FIELD_LIMITS.address.max),
        taxRate: clampNumber(Number(p.taxRate || 0), 0, 100),
        lowStockThreshold: Math.round(clampNumber(Number(p.lowStockThreshold || 5), 0, 100000)),
        receiptFooter: sanitizeText(String(p.receiptFooter || ''), FIELD_LIMITS.receiptFooter.max),
        updatedAt: serverTimestamp(),
      });
      if (incomingNext > existingNext) {
        await updateDoc(rootRef, {
          nextInvoiceNumber: incomingNext,
          updatedAt: serverTimestamp(),
        });
      }
      pushed += 1;
      continue;
    }

    const docRef = doc(db, 'stores', ownerId, item.entity, item.docId);

    if (item.op === 'delete') {
      if (
        item.entity === 'products' ||
        item.entity === 'expenses' ||
        item.entity === 'customers' ||
        item.entity === 'repairs' ||
        item.entity === 'supplierInvoices'
      ) {
        try {
          await deleteDoc(docRef);
          pushed += 1;
        } catch {
          // Doc may not exist on server yet
        }
      }
      continue;
    }

    if (!item.payload) continue;

    if (item.entity === 'products') {
      const data = buildProductCloudPayload(ownerId, item.payload);
      const snap = await getDoc(docRef);
      if (snap.exists()) {
        await updateDoc(docRef, { ...data, updatedAt: serverTimestamp() });
      } else {
        await setDoc(docRef, { ...data, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
      }
      pushed += 1;
    } else if (item.entity === 'customers') {
      const data = buildCustomerCloudPayload(ownerId, item.payload);
      const snap = await getDoc(docRef);
      if (snap.exists()) {
        await updateDoc(docRef, {
          name: data.name,
          phone: data.phone,
          email: data.email,
          address: data.address,
          notes: data.notes,
          updatedAt: serverTimestamp(),
        });
        await updateDoc(docRef, {
          totalSpent: data.totalSpent,
          invoiceCount: data.invoiceCount,
          balanceDue: data.balanceDue,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(docRef, { ...data, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
      }
      pushed += 1;
    } else if (item.entity === 'invoices') {
      const data = buildInvoiceCloudPayload(ownerId, item.payload);
      const snap = await getDoc(docRef);
      if (!snap.exists()) {
        if (data.status !== 'cancelled') {
          await setDoc(docRef, { ...data, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
          pushed += 1;
        }
      } else if (snap.data().status !== 'cancelled') {
        if (data.status === 'cancelled') {
          await updateDoc(docRef, {
            status: 'cancelled',
            notes: data.notes,
            updatedAt: serverTimestamp(),
          });
          pushed += 1;
        } else if (data.paidAmount >= Number(snap.data().paidAmount || 0)) {
          await updateDoc(docRef, {
            paidAmount: data.paidAmount,
            status: data.status,
            notes: data.notes,
            updatedAt: serverTimestamp(),
          });
          pushed += 1;
        }
      }
    } else if (item.entity === 'expenses') {
      const data = buildExpenseCloudPayload(ownerId, item.payload);
      const snap = await getDoc(docRef);
      if (snap.exists()) {
        await updateDoc(docRef, {
          title: data.title,
          category: data.category,
          amount: data.amount,
          expenseDate: data.expenseDate,
          notes: data.notes,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(docRef, { ...data, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
      }
      pushed += 1;
    } else if (item.entity === 'repairs') {
      const data = buildRepairCloudPayload(ownerId, item.payload);
      const snap = await getDoc(docRef);
      if (snap.exists()) {
        await updateDoc(docRef, {
          customerName: data.customerName,
          customerPhone: data.customerPhone,
          deviceModel: data.deviceModel,
          imei: data.imei,
          issue: data.issue,
          notes: data.notes,
          status: data.status,
          technicianCost: data.technicianCost,
          parts: data.parts,
          totalCost: data.totalCost,
          totalPrice: data.totalPrice,
          paidAmount: data.paidAmount,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(docRef, { ...data, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
      }
      pushed += 1;
    } else if (item.entity === 'supplierInvoices') {
      const data = buildSupplierInvoiceCloudPayload(ownerId, item.payload);
      const snap = await getDoc(docRef);
      if (snap.exists()) {
        await updateDoc(docRef, {
          invoiceNumber: data.invoiceNumber,
          supplierName: data.supplierName,
          supplierPhone: data.supplierPhone,
          invoiceDate: data.invoiceDate,
          currency: data.currency,
          subtotal: data.subtotal,
          discount: data.discount,
          taxAmount: data.taxAmount,
          total: data.total,
          items: data.items,
          fileName: data.fileName,
          addedToStock: data.addedToStock,
          recordedExpense: data.recordedExpense,
          notes: data.notes,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(docRef, { ...data, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
      }
      pushed += 1;
    }
  }

  await clearSyncQueue();

  const fetchCol = async (sub: string, maxDocs: number): Promise<Record<string, unknown>[]> => {
    const q = query(collection(db, 'stores', ownerId, sub), where('ownerId', '==', ownerId), limit(maxDocs));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) }));
  };

  const [
    freshStoreSnap,
    cloudProducts,
    cloudCustomers,
    cloudInvoices,
    cloudExpenses,
    cloudRepairs,
    cloudSupplierInvoices,
    localImages,
  ] = await Promise.all([
    getDoc(rootRef),
    fetchCol('products', 200),
    fetchCol('customers', 200),
    fetchCol('invoices', 150),
    fetchCol('expenses', 150),
    fetchCol('repairs', 150),
    fetchCol('supplierInvoices', 100),
    getAllProductImagesMap(),
  ]);

  if (freshStoreSnap.exists()) {
    const sd = freshStoreSnap.data();
    await setMeta<StoreSettings>('settings', {
      ownerId,
      shopName: String(sd.shopName || 'Abo Mohamed Store'),
      currency: String(sd.currency || 'ج.م'),
      phone: String(sd.phone || ''),
      address: String(sd.address || ''),
      taxRate: Number(sd.taxRate || 0),
      lowStockThreshold: Number(sd.lowStockThreshold || 5),
      receiptFooter: String(sd.receiptFooter || ''),
      nextInvoiceNumber: Number(sd.nextInvoiceNumber || 1001),
      demoSeeded: Boolean(sd.demoSeeded),
      createdAt: toIsoStringSafe(sd.createdAt),
      updatedAt: toIsoStringSafe(sd.updatedAt),
    });
  }

  const normalizedProducts: Product[] = cloudProducts.map((p) => ({
    id: String(p.id),
    ownerId,
    name: String(p.name || ''),
    sku: String(p.sku || ''),
    category: String(p.category || 'أخرى'),
    costPrice: Number(p.costPrice || 0),
    price: Number(p.price || 0),
    stock: Number(p.stock || 0),
    minStock: Number(p.minStock || 5),
    unit: String(p.unit || 'قطعة'),
    imageUrl: localImages[String(p.id)] || String(p.imageUrl || ''),
    createdAt: toIsoStringSafe(p.createdAt),
    updatedAt: toIsoStringSafe(p.updatedAt),
  }));

  const normalizedCustomers: Customer[] = cloudCustomers.map((c) => ({
    id: String(c.id),
    ownerId,
    name: String(c.name || ''),
    phone: String(c.phone || ''),
    email: String(c.email || ''),
    address: String(c.address || ''),
    notes: String(c.notes || ''),
    totalSpent: Number(c.totalSpent || 0),
    invoiceCount: Number(c.invoiceCount || 0),
    balanceDue: Number(c.balanceDue || 0),
    createdAt: toIsoStringSafe(c.createdAt),
    updatedAt: toIsoStringSafe(c.updatedAt),
  }));

  const normalizedInvoices: Invoice[] = cloudInvoices.map((inv) => ({
    id: String(inv.id),
    ownerId,
    invoiceNumber: String(inv.invoiceNumber || ''),
    customerId: String(inv.customerId || ''),
    customerName: String(inv.customerName || 'عميل نقدي'),
    items: Array.isArray(inv.items) ? (inv.items as Invoice['items']) : [],
    itemCount: Number(inv.itemCount || 0),
    subtotal: Number(inv.subtotal || 0),
    discount: Number(inv.discount || 0),
    taxAmount: Number(inv.taxAmount || 0),
    total: Number(inv.total || 0),
    totalCost: Number(inv.totalCost || 0),
    paidAmount: Number(inv.paidAmount || 0),
    paymentMethod: String(inv.paymentMethod || 'cash') as Invoice['paymentMethod'],
    status: String(inv.status || 'paid') as Invoice['status'],
    notes: String(inv.notes || ''),
    createdAt: toIsoStringSafe(inv.createdAt),
    updatedAt: toIsoStringSafe(inv.updatedAt),
  }));

  const normalizedExpenses: Expense[] = cloudExpenses.map((e) => ({
    id: String(e.id),
    ownerId,
    title: String(e.title || ''),
    category: String(e.category || 'other') as Expense['category'],
    amount: Number(e.amount || 0),
    expenseDate: String(e.expenseDate || todayIsoDate()),
    notes: String(e.notes || ''),
    createdAt: toIsoStringSafe(e.createdAt),
    updatedAt: toIsoStringSafe(e.updatedAt),
  }));

  const normalizedRepairs: RepairTicket[] = cloudRepairs.map((r) => ({
    id: String(r.id),
    ownerId,
    ticketNumber: String(r.ticketNumber || ''),
    customerName: String(r.customerName || ''),
    customerPhone: String(r.customerPhone || ''),
    deviceModel: String(r.deviceModel || ''),
    imei: String(r.imei || ''),
    issue: String(r.issue || ''),
    notes: String(r.notes || ''),
    status: String(r.status || 'received') as RepairTicket['status'],
    technicianCost: Number(r.technicianCost || 0),
    parts: Array.isArray(r.parts) ? (r.parts as RepairTicket['parts']) : [],
    totalCost: Number(r.totalCost || 0),
    totalPrice: Number(r.totalPrice || 0),
    paidAmount: Number(r.paidAmount || 0),
    createdAt: toIsoStringSafe(r.createdAt),
    updatedAt: toIsoStringSafe(r.updatedAt),
  }));

  const normalizedSupplierInvoices: SupplierInvoice[] = cloudSupplierInvoices.map((s) => ({
    id: String(s.id),
    ownerId,
    invoiceNumber: String(s.invoiceNumber || ''),
    supplierName: String(s.supplierName || ''),
    supplierPhone: String(s.supplierPhone || ''),
    invoiceDate: String(s.invoiceDate || todayIsoDate()),
    currency: String(s.currency || 'ج.م'),
    subtotal: Number(s.subtotal || 0),
    discount: Number(s.discount || 0),
    taxAmount: Number(s.taxAmount || 0),
    total: Number(s.total || 0),
    items: Array.isArray(s.items) ? (s.items as SupplierInvoice['items']) : [],
    fileName: String(s.fileName || ''),
    addedToStock: Boolean(s.addedToStock),
    recordedExpense: Boolean(s.recordedExpense),
    notes: String(s.notes || ''),
    createdAt: toIsoStringSafe(s.createdAt),
    updatedAt: toIsoStringSafe(s.updatedAt),
  }));

  await Promise.all([
    replaceStoreContents('products', normalizedProducts),
    replaceStoreContents('customers', normalizedCustomers),
    replaceStoreContents('invoices', normalizedInvoices),
    replaceStoreContents('expenses', normalizedExpenses),
    replaceStoreContents('repairs', normalizedRepairs),
    replaceStoreContents('supplierInvoices', normalizedSupplierInvoices),
  ]);

  const syncedAt = new Date().toISOString();
  await setMeta('lastSyncedAt', syncedAt);

  return {
    pushed,
    pulled:
      normalizedProducts.length +
      normalizedCustomers.length +
      normalizedInvoices.length +
      normalizedExpenses.length +
      normalizedRepairs.length +
      normalizedSupplierInvoices.length,
    syncedAt,
  };
}

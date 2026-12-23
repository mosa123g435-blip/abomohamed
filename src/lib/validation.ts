// Verbatim synchronized constraints from firebase-blueprint.json & firestore.rules
export const FIELD_LIMITS = {
  id: { max: 128, pattern: /^[a-zA-Z0-9_-]+$/ },
  shopName: { min: 1, max: 100 },
  currency: { min: 1, max: 12 },
  phone: { max: 30 },
  email: { max: 120 },
  address: { max: 200 },
  receiptFooter: { max: 200 },
  productName: { min: 1, max: 100 },
  sku: { min: 1, max: 40, pattern: /^[a-zA-Z0-9_-]+$/ },
  category: { min: 1, max: 50 },
  unit: { min: 1, max: 24 },
  imageUrl: { max: 300 },
  customerName: { min: 1, max: 100 },
  notes: { max: 300 },
  invoiceNumber: { min: 1, max: 32, pattern: /^[a-zA-Z0-9_-]+$/ },
  invoiceItemsMax: 30,
  expenseTitle: { min: 1, max: 100 },
  expenseDate: { length: 10, pattern: /^\d{4}-\d{2}-\d{2}$/ },
  ticketNumber: { min: 1, max: 32, pattern: /^[a-zA-Z0-9_-]+$/ },
  deviceModel: { min: 1, max: 100 },
  imei: { max: 40 },
  issue: { min: 1, max: 300 },
  supplierName: { min: 1, max: 120 },
  fileName: { max: 160 },
  listItemsMax: 30,
  supplierItemsMax: 50,
  maxAmount: 100000000,
  maxPrice: 10000000,
  maxStock: 10000000,
} as const;

export function sanitizeText(value: string, maxLength: number): string {
  return value.trim().slice(0, maxLength);
}

export function sanitizeIdLike(value: string, maxLength: number): string {
  return value
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, maxLength);
}

export function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  const rounded = Math.round(value * 100) / 100;
  return Math.min(max, Math.max(min, rounded));
}

export function generateDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  return sanitizeIdLike(`${prefix}_${ts}_${rand}`, 64);
}

export function generateSku(): string {
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  const num = String(Math.floor(100 + Math.random() * 900));
  return `SKU-${num}-${rand}`;
}

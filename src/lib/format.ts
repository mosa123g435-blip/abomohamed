import type { ExpenseCategory, InvoiceStatus, PaymentMethod, RepairStatus } from '../types';

export function formatMoney(amount: number, currency = 'ج.م'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `${safe.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} ${currency}`;
}

export function formatNumber(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return safe.toLocaleString('en-US');
}

export function toDateObject(timestamp: unknown): Date | null {
  if (!timestamp) return null;
  if (timestamp instanceof Date) return timestamp;
  if (typeof timestamp === 'object' && 'toDate' in timestamp && typeof (timestamp as { toDate: () => Date }).toDate === 'function') {
    return (timestamp as { toDate: () => Date }).toDate();
  }
  if (typeof timestamp === 'object' && 'seconds' in timestamp && typeof (timestamp as { seconds: number }).seconds === 'number') {
    return new Date((timestamp as { seconds: number }).seconds * 1000);
  }
  if (typeof timestamp === 'string' || typeof timestamp === 'number') {
    const parsed = new Date(timestamp);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  return null;
}

export function formatDateTime(timestamp: unknown): string {
  const date = toDateObject(timestamp);
  if (!date) return 'الآن';
  return date.toLocaleString('ar-SA', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatShortDate(dateStr: string): string {
  if (!dateStr) return '';
  const parsed = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString('ar-SA', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: 'نقدي',
  card: 'بطاقة',
  transfer: 'تحويل بنكي',
  credit: 'آجل',
};

export const INVOICE_STATUS_LABELS: Record<InvoiceStatus, string> = {
  paid: 'مدفوعة',
  partial: 'مدفوعة جزئياً',
  unpaid: 'آجل / غير مدفوعة',
  cancelled: 'ملغاة',
};

export const INVOICE_STATUS_TEXT_CLASSES: Record<InvoiceStatus, string> = {
  paid: 'text-emerald-700',
  partial: 'text-amber-700',
  unpaid: 'text-red-700',
  cancelled: 'text-slate-400 line-through',
};

export const REPAIR_STATUS_LABELS: Record<RepairStatus, string> = {
  received: 'تم الاستلام',
  diagnosing: 'قيد الفحص',
  waiting_parts: 'بانتظار قطعة',
  ready: 'جاهز للتسليم',
  delivered: 'تم التسليم',
  cancelled: 'ملغي',
};

export const REPAIR_STATUS_TEXT_CLASSES: Record<RepairStatus, string> = {
  received: 'text-slate-700',
  diagnosing: 'text-sky-700',
  waiting_parts: 'text-amber-700',
  ready: 'text-teal-700',
  delivered: 'text-emerald-700',
  cancelled: 'text-red-600 line-through',
};

export const EXPENSE_CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  rent: 'إيجار',
  salaries: 'رواتب',
  utilities: 'كهرباء ومياه',
  inventory: 'مشتريات وبضاعة',
  maintenance: 'صيانة',
  other: 'أخرى',
};

export const SPARE_PARTS_CATEGORY = 'صيانة وقطع غيار';

export const PRODUCT_CATEGORY_PRESETS = [
  'موبايلات',
  'جرابات وكفرات',
  'شواحن وكابلات',
  'سماعات وإيربودز',
  'اسكرينات وحماية',
  'باور بانك',
  SPARE_PARTS_CATEGORY,
  'أخرى',
];

export const CURRENCY_OPTIONS = [
  { value: 'ج.م', label: 'جنيه مصري (ج.م)' },
  { value: 'ر.س', label: 'ريال سعودي (ر.س)' },
  { value: 'د.إ', label: 'درهم إماراتي (د.إ)' },
  { value: 'د.ك', label: 'دينار كويتي (د.ك)' },
  { value: 'د.أ', label: 'دينار أردني (د.أ)' },
  { value: 'ر.ق', label: 'ريال قطري (ر.ق)' },
  { value: '$', label: 'دولار أمريكي ($)' },
  { value: '€', label: 'يورو (€)' },
];

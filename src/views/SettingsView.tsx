import {
  Check,
  Cloud,
  Download,
  LogOut,
  RefreshCw,
  Upload,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { downloadCsv } from '../lib/csv';
import { formatFriendlyFirestoreError } from '../lib/firebase';
import { CURRENCY_OPTIONS, formatDateTime, INVOICE_STATUS_LABELS, PAYMENT_METHOD_LABELS } from '../lib/format';
import {
  exportLocalBackup,
  importLocalBackup,
  type LocalBackupPayload,
} from '../lib/indexedDb';
import { updateStoreSettings } from '../lib/storeService';
import { FIELD_LIMITS } from '../lib/validation';
import type { Customer, Invoice, Product, StoreSettings } from '../types';

interface SettingsViewProps {
  ownerId: string;
  userEmail: string | null;
  isOnline: boolean;
  isSyncing: boolean;
  pendingCount: number;
  lastSyncedAt: string | null;
  settings: StoreSettings;
  products: Product[];
  customers: Customer[];
  invoices: Invoice[];
  seeding: boolean;
  onSeedDemo: () => void;
  onSyncNow: () => Promise<void>;
  onGoogleSignIn: () => Promise<void>;
  onSettingsUpdated: () => Promise<void>;
  onSignOut: () => void;
}

export function SettingsView({
  ownerId,
  userEmail,
  isOnline,
  isSyncing,
  pendingCount,
  lastSyncedAt,
  settings,
  products,
  customers,
  invoices,
  seeding,
  onSeedDemo,
  onSyncNow,
  onGoogleSignIn,
  onSettingsUpdated,
  onSignOut,
}: SettingsViewProps) {
  const [form, setForm] = useState({
    shopName: settings.shopName || 'Abo Mohamed Store',
    currency: settings.currency || 'ج.م',
    phone: settings.phone || '',
    address: settings.address || '',
    taxRate: settings.taxRate || 0,
    lowStockThreshold: settings.lowStockThreshold || 5,
    receiptFooter: settings.receiptFooter || 'Abo Mohamed Store — شكراً لتعاملكم معنا',
  });
  const [saving, setSaving] = useState(false);
  const [backupStatus, setBackupStatus] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [savedMsg, setSavedMsg] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg(false);
    setError(null);
    try {
      await updateStoreSettings(ownerId, form);
      await onSettingsUpdated();
      setSavedMsg(true);
      setTimeout(() => setSavedMsg(false), 3000);
    } catch (err) {
      setError(formatFriendlyFirestoreError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleExportJson = async () => {
    try {
      const payload = await exportLocalBackup();
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: 'application/json;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `abo-mohamed-store-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setBackupStatus({ type: 'ok', text: 'تم تصدير النسخة الاحتياطية الكاملة (مع الصور) بنجاح.' });
    } catch {
      setBackupStatus({ type: 'err', text: 'تعذّر تصدير النسخة الاحتياطية.' });
    }
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as LocalBackupPayload;
      const result = await importLocalBackup(parsed);
      await onSettingsUpdated();
      setBackupStatus({
        type: 'ok',
        text:
          result.mode === 'products_array'
            ? `تم استيراد ${result.importedProducts} منتج (مع الصور) بنجاح.`
            : 'تم استيراد النسخة الاحتياطية واستعادة كل البيانات والصور بنجاح.',
      });
    } catch (err) {
      setBackupStatus({
        type: 'err',
        text: err instanceof Error ? err.message : 'ملف النسخة الاحتياطية غير صالح.',
      });
    }
  };

  const handleExportExcel = () => {
    downloadCsv(
      'abo-mohamed-store-products.csv',
      ['المنتج', 'الباركود', 'التصنيف', 'التكلفة', 'سعر البيع', 'الكمية', 'الوحدة'],
      products.map((p) => [p.name, p.sku, p.category, p.costPrice, p.price, p.stock, p.unit])
    );
    downloadCsv(
      'abo-mohamed-store-invoices.csv',
      ['رقم الفاتورة', 'العميل', 'الإجمالي', 'المدفوع', 'طريقة الدفع', 'الحالة'],
      invoices.map((i) => [
        i.invoiceNumber,
        i.customerName,
        i.total,
        i.paidAmount,
        PAYMENT_METHOD_LABELS[i.paymentMethod],
        INVOICE_STATUS_LABELS[i.status],
      ])
    );
    downloadCsv(
      'abo-mohamed-store-customers.csv',
      ['العميل', 'الهاتف', 'العنوان', 'إجمالي المشتريات', 'الرصيد المتبقي'],
      customers.map((c) => [c.name, c.phone, c.address, c.totalSpent, c.balanceDue])
    );
    setBackupStatus({ type: 'ok', text: 'تم تصدير تقارير Excel للمنتجات والفواتير والعملاء.' });
  };

  return (
    <div className="max-w-3xl space-y-6">
      <PWAInstallButton variant="banner" />

      {/* Sync & Offline Status Card */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-base font-semibold text-slate-900">
              حالة الاتصال والمزامنة السحابية
            </h2>
            <p className="text-xs text-slate-600 flex items-center gap-1.5">
              {isOnline ? (
                <>
                  <Wifi className="w-3.5 h-3.5 text-emerald-700" />
                  <span>أونلاين — متصل بالإنترنت</span>
                </>
              ) : (
                <>
                  <WifiOff className="w-3.5 h-3.5 text-amber-700" />
                  <span>أوفلاين — يتم الحفظ محلياً في IndexedDB</span>
                </>
              )}
              <span className="text-slate-300">·</span>
              <span className="tabular-nums">تعديلات بانتظار المزامنة: {pendingCount}</span>
            </p>
            {lastSyncedAt ? (
              <p className="text-[11px] text-slate-500 tabular-nums">
                آخر مزامنة: {formatDateTime(lastSyncedAt)}
              </p>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {userEmail ? (
              <button
                type="button"
                disabled={!isOnline || isSyncing}
                onClick={() => void onSyncNow()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-teal-700 text-white text-xs font-medium hover:bg-teal-800 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                <span>{isSyncing ? 'جارٍ المزامنة...' : 'مزامنة الآن'}</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={!isOnline}
                onClick={() => void onGoogleSignIn()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-teal-700 text-white text-xs font-medium hover:bg-teal-800 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <Cloud className="w-3.5 h-3.5" />
                <span>ربط Google للمزامنة</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Backup Export / Import (JSON + Excel CSV) */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900">
            النسخ الاحتياطي (JSON / Excel)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            صدّر نسخة احتياطية كاملة تشمل جميع المنتجات وصورها المضغوطة والفواتير والعملاء لاستعادتها على أي جهاز.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void handleExportJson()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>تصدير نسخة كاملة (JSON)</span>
          </button>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white border border-slate-300 text-slate-800 text-xs font-medium hover:bg-slate-50 cursor-pointer whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>استيراد نسخة (JSON)</span>
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white border border-slate-300 text-slate-800 text-xs font-medium hover:bg-slate-50 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>تصدير تقارير Excel</span>
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => void handleImportJson(e)}
          />
        </div>

        {backupStatus ? (
          <p
            className={`text-xs rounded-lg px-3 py-2 border ${
              backupStatus.type === 'ok'
                ? 'text-emerald-800 bg-emerald-50 border-emerald-200'
                : 'text-red-700 bg-red-50 border-red-200'
            }`}
          >
            {backupStatus.text}
          </p>
        ) : null}
      </section>

      {/* Store Info Form */}
      <form
        onSubmit={handleSubmit}
        className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5"
      >
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900">
            بيانات المحل وإعدادات الفاتورة
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            تظهر هذه البيانات على الإيصالات المطبوعة وملصقات الباركود.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">اسم المحل *</label>
            <input
              type="text"
              required
              maxLength={FIELD_LIMITS.shopName.max}
              value={form.shopName}
              onChange={(e) => setForm({ ...form, shopName: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">العملة</label>
            <select
              value={form.currency}
              onChange={(e) => setForm({ ...form, currency: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
            >
              {CURRENCY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">رقم هاتف المحل</label>
            <input
              type="text"
              dir="ltr"
              maxLength={FIELD_LIMITS.phone.max}
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">العنوان</label>
            <input
              type="text"
              maxLength={FIELD_LIMITS.address.max}
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">نسبة الضريبة (%)</label>
            <input
              type="number"
              min="0"
              max="100"
              step="0.5"
              value={form.taxRate}
              onChange={(e) => setForm({ ...form, taxRate: Number(e.target.value) })}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              حد تنبيه انخفاض المخزون
            </label>
            <input
              type="number"
              min="0"
              max="10000"
              step="1"
              value={form.lowStockThreshold}
              onChange={(e) =>
                setForm({ ...form, lowStockThreshold: Number(e.target.value) })
              }
              className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            رسالة أسفل الإيصال
          </label>
          <input
            type="text"
            maxLength={FIELD_LIMITS.receiptFooter.max}
            value={form.receiptFooter}
            onChange={(e) => setForm({ ...form, receiptFooter: e.target.value })}
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
          />
        </div>

        {error ? (
          <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
            {error}
          </p>
        ) : null}

        <div className="flex items-center justify-between pt-2">
          <div className="text-xs text-emerald-700 flex items-center gap-1.5">
            {savedMsg ? (
              <>
                <Check className="w-4 h-4" />
                <span>تم حفظ الإعدادات محلياً</span>
              </>
            ) : null}
          </div>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 disabled:opacity-60 cursor-pointer"
          >
            {saving ? 'جارٍ الحفظ...' : 'حفظ الإعدادات'}
          </button>
        </div>
      </form>

      {!settings.demoSeeded ? (
        <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900">
              البيانات التجريبية (موبايلات وإكسسوارات)
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              حمّل 6 منتجات إكسسوارات موبايل بباركود جاهز وعميلين وفاتورتين ومصروفين للتجربة.
            </p>
          </div>
          <button
            type="button"
            onClick={onSeedDemo}
            disabled={seeding}
            className="px-4 py-2 rounded-lg bg-white border border-slate-300 text-slate-700 text-xs font-medium hover:bg-slate-50 disabled:opacity-60 cursor-pointer whitespace-nowrap"
          >
            {seeding ? 'جارٍ التحميل...' : 'تحميل بيانات تجريبية'}
          </button>
        </section>
      ) : null}

      {userEmail ? (
        <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900">الحساب السحابي</h3>
            <p className="text-xs text-slate-500 font-mono mt-1" dir="ltr">
              {userEmail}
            </p>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-red-200 text-red-700 text-xs font-medium hover:bg-red-50 cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-4 h-4" />
            <span>تسجيل الخروج</span>
          </button>
        </section>
      ) : null}
    </div>
  );
}

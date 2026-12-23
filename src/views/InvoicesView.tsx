import { Ban, Banknote, Download, Printer, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { downloadCsv } from '../lib/csv';
import { formatFriendlyFirestoreError } from '../lib/firebase';
import {
  formatDateTime,
  formatMoney,
  INVOICE_STATUS_LABELS,
  INVOICE_STATUS_TEXT_CLASSES,
  PAYMENT_METHOD_LABELS,
} from '../lib/format';
import { cancelInvoice, recordInvoicePayment } from '../lib/storeService';
import type { Customer, Invoice, InvoiceStatus, Product, StoreSettings } from '../types';

interface InvoicesViewProps {
  ownerId: string;
  settings: StoreSettings;
  invoices: Invoice[];
  products: Product[];
  customers: Customer[];
  onRefresh: () => Promise<void>;
  onOpenReceipt: (invoice: Invoice) => void;
}

export function InvoicesView({
  ownerId,
  settings,
  invoices,
  products,
  customers,
  onRefresh,
  onOpenReceipt,
}: InvoicesViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | InvoiceStatus>('all');
  const [payTarget, setPayTarget] = useState<Invoice | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [cancelTarget, setCancelTarget] = useState<Invoice | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (statusFilter !== 'all' && inv.status !== statusFilter) return false;
      if (!q) return true;
      return (
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.customerName.toLowerCase().includes(q)
      );
    });
  }, [invoices, search, statusFilter]);

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget) return;
    const amount = Number.parseFloat(payAmount);
    if (!Number.isFinite(amount) || amount <= 0) return;
    setBusy(true);
    setError(null);
    try {
      const customer = customers.find((c) => c.id === payTarget.customerId) || null;
      await recordInvoicePayment(ownerId, payTarget, customer, amount);
      setPayTarget(null);
      await onRefresh();
    } catch (err) {
      setError(formatFriendlyFirestoreError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleCancel = async () => {
    if (!cancelTarget) return;
    setBusy(true);
    setError(null);
    try {
      const customer = customers.find((c) => c.id === cancelTarget.customerId) || null;
      await cancelInvoice(ownerId, cancelTarget, products, customer);
      setCancelTarget(null);
      await onRefresh();
    } catch (err) {
      setError(formatFriendlyFirestoreError(err));
    } finally {
      setBusy(false);
    }
  };

  const exportCsv = () => {
    downloadCsv(
      'abo-mohamed-store-invoices.csv',
      ['رقم الفاتورة', 'العميل', 'عدد الأصناف', 'الإجمالي', 'المدفوع', 'طريقة الدفع', 'الحالة'],
      filtered.map((inv) => [
        inv.invoiceNumber,
        inv.customerName,
        inv.itemCount,
        inv.total,
        inv.paidAmount,
        PAYMENT_METHOD_LABELS[inv.paymentMethod],
        INVOICE_STATUS_LABELS[inv.status],
      ])
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="text-sm text-slate-600 tabular-nums">
          إجمالي الفواتير المعروضة: <strong className="text-slate-900">{filtered.length}</strong>
        </p>
        {invoices.length > 0 ? (
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-white border border-slate-200 text-slate-700 text-xs font-medium hover:bg-slate-50 cursor-pointer whitespace-nowrap self-start"
          >
            <Download className="w-4 h-4" />
            <span>تصدير CSV</span>
          </button>
        ) : null}
      </div>

      {error ? (
        <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-2.5">
          {error}
        </div>
      ) : null}

      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث برقم الفاتورة أو اسم العميل..."
            className="w-full pr-9 pl-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
          />
        </div>
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
          {(
            [
              { id: 'all', label: 'الكل' },
              { id: 'paid', label: 'مدفوعة' },
              { id: 'partial', label: 'جزئية' },
              { id: 'unpaid', label: 'آجل' },
              { id: 'cancelled', label: 'ملغاة' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                statusFilter === tab.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm font-medium text-slate-700">لا توجد فواتير مطابقة</p>
            <p className="text-xs text-slate-500 mt-1">
              ستظهر هنا كل فاتورة يتم إصدارها من شاشة نقطة البيع.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500 text-right">
                  <th className="py-3 px-5">رقم الفاتورة</th>
                  <th className="py-3 px-4">العميل</th>
                  <th className="py-3 px-4">التاريخ</th>
                  <th className="py-3 px-4">الدفع والحالة</th>
                  <th className="py-3 px-4 text-left">الإجمالي</th>
                  <th className="py-3 px-4 text-left">المدفوع</th>
                  <th className="py-3 px-5 text-left">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((inv) => {
                  const hasBalance = inv.status !== 'cancelled' && inv.total > inv.paidAmount;
                  return (
                    <tr key={inv.id} className="hover:bg-slate-50/60 transition-colors">
                      <td className="py-3 px-5 font-mono text-xs font-medium text-slate-900 tabular-nums whitespace-nowrap">
                        {inv.invoiceNumber}
                      </td>
                      <td className="py-3 px-4 text-slate-800 whitespace-nowrap">
                        {inv.customerName}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-500 tabular-nums whitespace-nowrap">
                        {formatDateTime(inv.createdAt)}
                      </td>
                      <td className="py-3 px-4 text-xs whitespace-nowrap">
                        <span className="text-slate-600">{PAYMENT_METHOD_LABELS[inv.paymentMethod]}</span>
                        <span className="mx-1.5 text-slate-300">·</span>
                        <span className={`font-medium ${INVOICE_STATUS_TEXT_CLASSES[inv.status]}`}>
                          {INVOICE_STATUS_LABELS[inv.status]}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-left font-mono text-xs font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                        {formatMoney(inv.total, settings.currency)}
                      </td>
                      <td className="py-3 px-4 text-left font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {formatMoney(inv.paidAmount, settings.currency)}
                      </td>
                      <td className="py-3 px-5 text-left whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onOpenReceipt(inv)}
                            title="عرض وطباعة الإيصال"
                            className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                          >
                            <Printer className="w-4 h-4" />
                          </button>
                          {hasBalance ? (
                            <button
                              type="button"
                              onClick={() => {
                                setPayTarget(inv);
                                setPayAmount(String(Math.round((inv.total - inv.paidAmount) * 100) / 100));
                              }}
                              title="تحصيل دفعة"
                              className="p-1.5 rounded-md text-teal-700 hover:bg-teal-50 cursor-pointer"
                            >
                              <Banknote className="w-4 h-4" />
                            </button>
                          ) : null}
                          {inv.status !== 'cancelled' ? (
                            <button
                              type="button"
                              onClick={() => setCancelTarget(inv)}
                              title="إلغاء الفاتورة"
                              className="p-1.5 rounded-md text-slate-400 hover:text-red-700 hover:bg-red-50 cursor-pointer"
                            >
                              <Ban className="w-4 h-4" />
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Record Payment Modal */}
      {payTarget ? (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={handleRecordPayment}
            className="bg-white border border-slate-200 rounded-xl w-full max-w-sm p-5 space-y-4"
          >
            <h3 className="font-display text-base font-semibold text-slate-900">
              تحصيل دفعة للفاتورة {payTarget.invoiceNumber}
            </h3>
            <p className="text-xs text-slate-600 tabular-nums">
              المبلغ المتبقي:{' '}
              <strong>
                {formatMoney(payTarget.total - payTarget.paidAmount, settings.currency)}
              </strong>
            </p>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                المبلغ المحصّل ({settings.currency})
              </label>
              <input
                type="number"
                min="0.01"
                max={payTarget.total - payTarget.paidAmount}
                step="0.01"
                required
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPayTarget(null)}
                className="px-4 py-2 text-sm text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
              >
                تسجيل الدفعة
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {/* Cancel Invoice Confirmation */}
      {cancelTarget ? (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-sm p-5 space-y-4">
            <h3 className="font-display text-base font-semibold text-slate-900">
              إلغاء الفاتورة {cancelTarget.invoiceNumber}
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              عند الإلغاء سيتم إرجاع الكميات المباعة للمخزون وتعديل رصيد العميل تلقائياً. لا يمكن التراجع عن هذا الإجراء.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                className="px-4 py-2 text-sm text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                تراجع
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleCancel}
                className="px-4 py-2 text-sm font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg cursor-pointer"
              >
                تأكيد الإلغاء
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

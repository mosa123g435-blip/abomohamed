import {
  Camera,
  Check,
  Eye,
  FileText,
  FileUp,
  Loader2,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import {
  formatMoney,
  formatNumber,
  formatShortDate,
  PRODUCT_CATEGORY_PRESETS,
  SPARE_PARTS_CATEGORY,
  todayIsoDate,
} from '../lib/format';
import {
  deleteSupplierInvoice,
  saveSupplierInvoice,
} from '../lib/storeService';
import type {
  Product,
  StoreSettings,
  SupplierInvoice,
  SupplierInvoiceItem,
} from '../types';

interface SuppliersViewProps {
  ownerId: string;
  settings: StoreSettings;
  products: Product[];
  supplierInvoices: SupplierInvoice[];
  onRefresh: () => Promise<void>;
}

interface DraftSupplierInvoice {
  supplierName: string;
  supplierPhone: string;
  invoiceNumber: string;
  invoiceDate: string;
  currency: string;
  discount: number;
  taxAmount: number;
  fileName: string;
  notes: string;
  items: SupplierInvoiceItem[];
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('تعذّر قراءة الملف'));
    reader.readAsDataURL(file);
  });
}

export function SuppliersView({
  ownerId,
  settings,
  products,
  supplierInvoices,
  onRefresh,
}: SuppliersViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  const [parsing, setParsing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  const [draft, setDraft] = useState<DraftSupplierInvoice | null>(null);
  const [addToStock, setAddToStock] = useState(true);
  const [recordAsExpense, setRecordAsExpense] = useState(true);
  const [viewingInvoice, setViewingInvoice] = useState<SupplierInvoice | null>(null);

  const totalPurchases = useMemo(
    () => supplierInvoices.reduce((s, inv) => s + inv.total, 0),
    [supplierInvoices]
  );

  const filteredInvoices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return supplierInvoices;
    return supplierInvoices.filter(
      (inv) =>
        inv.supplierName.toLowerCase().includes(q) ||
        inv.invoiceNumber.toLowerCase().includes(q) ||
        (inv.fileName || '').toLowerCase().includes(q)
    );
  }, [supplierInvoices, searchQuery]);

  const matchExistingProduct = (name: string, sku?: string): string => {
    if (sku) {
      const bySku = products.find((p) => p.sku.toLowerCase() === sku.toLowerCase());
      if (bySku) return bySku.id;
    }
    const lower = name.trim().toLowerCase();
    const byName = products.find((p) => p.name.trim().toLowerCase() === lower);
    return byName ? byName.id : '';
  };

  const handleProcessFile = async (file: File) => {
    setError(null);
    setSuccess(null);
    const mimeType = file.type || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : '');
    if (
      !mimeType.includes('pdf') &&
      !mimeType.startsWith('image/')
    ) {
      setError('يرجى اختيار ملف PDF أو صورة واضحة للفاتورة (JPG / PNG / WebP).');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setError('حجم الملف يتجاوز 15 ميجابايت. يرجى ضغط الملف أو اختيار نسخة أصغر.');
      return;
    }

    setParsing(true);
    try {
      const dataUrl = await readFileAsBase64(file);
      const res = await fetch('/api/parse-supplier-invoice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dataBase64: dataUrl,
          mimeType: mimeType || 'application/pdf',
          fileName: file.name,
        }),
      });
      const json = (await res.json()) as Record<string, unknown>;
      if (!res.ok) {
        throw new Error(String(json.error || 'تعذّر تحليل الفاتورة حالياً.'));
      }

      const rawItems = Array.isArray(json.items) ? json.items : [];
      const parsedItems: SupplierInvoiceItem[] = rawItems.map((it) => {
        const obj = (it || {}) as Record<string, unknown>;
        const name = String(obj.name || '').trim();
        const sku = String(obj.sku || '').trim();
        const quantity = Math.max(0.01, Number(obj.quantity) || 1);
        const unitCost = Math.max(0, Number(obj.unitCost) || 0);
        const suggestedPrice =
          Number(obj.suggestedPrice) > 0
            ? Number(obj.suggestedPrice)
            : Math.round(unitCost * 1.25);
        return {
          name,
          sku,
          category: String(obj.category || SPARE_PARTS_CATEGORY),
          quantity,
          unitCost,
          suggestedPrice,
          total: Math.round(quantity * unitCost * 100) / 100,
          addToStock: true,
          matchedProductId: matchExistingProduct(name, sku) || undefined,
        };
      });

      setDraft({
        supplierName: String(json.supplierName || ''),
        supplierPhone: String(json.supplierPhone || ''),
        invoiceNumber:
          String(json.invoiceNumber || '') || `SUP-${Date.now().toString().slice(-5)}`,
        invoiceDate: String(json.invoiceDate || todayIsoDate()),
        currency: String(json.currency || settings.currency || 'ج.م'),
        discount: Number(json.discount) || 0,
        taxAmount: Number(json.taxAmount) || 0,
        fileName: file.name,
        notes: String(json.notes || ''),
        items: parsedItems,
      });
      setSuccess(
        `تم استخراج ${parsedItems.length} صنف من الفاتورة. راجع البيانات ثم اضغط "اعتماد وحفظ".`
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'تعذّر الاتصال بخدمة قراءة PDF. يمكنك إدخال الفاتورة يدوياً.'
      );
    } finally {
      setParsing(false);
    }
  };

  const openManualDraft = () => {
    setError(null);
    setSuccess(null);
    setDraft({
      supplierName: '',
      supplierPhone: '',
      invoiceNumber: `SUP-${Date.now().toString().slice(-5)}`,
      invoiceDate: todayIsoDate(),
      currency: settings.currency || 'ج.م',
      discount: 0,
      taxAmount: 0,
      fileName: '',
      notes: '',
      items: [
        {
          name: '',
          sku: '',
          category: SPARE_PARTS_CATEGORY,
          quantity: 1,
          unitCost: 0,
          suggestedPrice: 0,
          total: 0,
          addToStock: true,
        },
      ],
    });
  };

  const draftSubtotal = draft
    ? draft.items.reduce((s, it) => s + it.quantity * it.unitCost, 0)
    : 0;
  const draftTotal = draft
    ? Math.max(0, draftSubtotal - (Number(draft.discount) || 0) + (Number(draft.taxAmount) || 0))
    : 0;

  const updateDraftItem = (idx: number, patch: Partial<SupplierInvoiceItem>) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const items = [...prev.items];
      const next = { ...items[idx], ...patch };
      next.total = Math.round(next.quantity * next.unitCost * 100) / 100;
      items[idx] = next;
      return { ...prev, items };
    });
  };

  const handleConfirmSave = async () => {
    if (!draft) return;
    if (!draft.supplierName.trim()) {
      setError('يرجى كتابة اسم المورد.');
      return;
    }
    const validItems = draft.items.filter((i) => i.name.trim().length > 0 && i.quantity > 0);
    if (validItems.length === 0) {
      setError('أضف صنفاً واحداً على الأقل في الفاتورة.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const result = await saveSupplierInvoice(ownerId, {
        invoiceNumber: draft.invoiceNumber,
        supplierName: draft.supplierName,
        supplierPhone: draft.supplierPhone,
        invoiceDate: draft.invoiceDate,
        currency: draft.currency,
        discount: Number(draft.discount) || 0,
        taxAmount: Number(draft.taxAmount) || 0,
        items: validItems,
        fileName: draft.fileName,
        notes: draft.notes,
        addItemsToStock: addToStock,
        recordAsExpense,
      });
      await onRefresh();
      setDraft(null);
      setSuccess(
        `تم حفظ فاتورة المورد ${result.invoice.invoiceNumber} — أُضيف ${result.createdCount} صنف جديد وتم تحديث رصيد ${result.updatedCount} صنف.`
      );
    } catch {
      setError('تعذّر حفظ فاتورة المورد.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (inv: SupplierInvoice) => {
    try {
      await deleteSupplierInvoice(ownerId, inv.id);
      await onRefresh();
      setSuccess(`تم حذف سجل الفاتورة ${inv.invoiceNumber}.`);
    } catch {
      setError('تعذّر حذف الفاتورة.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Upload PDF Card */}
      <section
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const f = e.dataTransfer.files?.[0];
          if (f) void handleProcessFile(f);
        }}
        className={`bg-white border-2 border-dashed rounded-xl p-6 sm:p-8 text-center transition-colors ${
          dragging ? 'border-teal-600 bg-teal-50/50' : 'border-slate-300'
        }`}
      >
        <div className="max-w-xl mx-auto space-y-3">
          <div className="w-12 h-12 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center mx-auto">
            {parsing ? (
              <Loader2 className="w-6 h-6 animate-spin" />
            ) : (
              <FileUp className="w-6 h-6" />
            )}
          </div>
          <h2 className="font-display text-base sm:text-lg font-semibold text-slate-900">
            استقبال وقراءة أي فاتورة مورد (PDF أو صورة)
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
            ارفع ملف PDF أو التقط صورة لفاتورة المورد الورقية، وسيتم استخراج الأصناف والكميات والأسعار تلقائياً لإضافتها مباشرة إلى المخزون وقطع الغيار.
          </p>

          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
            <button
              type="button"
              disabled={parsing}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              <FileText className="w-4 h-4" />
              <span>{parsing ? 'جارٍ قراءة الفاتورة...' : 'اختيار ملف PDF / صورة'}</span>
            </button>

            <button
              type="button"
              disabled={parsing}
              onClick={() => cameraInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              <Camera className="w-4 h-4" />
              <span>تصوير الفاتورة بالكاميرا</span>
            </button>

            <button
              type="button"
              disabled={parsing}
              onClick={openManualDraft}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white border border-slate-300 text-slate-700 text-sm font-medium hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>إدخال يدوي</span>
            </button>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="application/pdf,.pdf,image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void handleProcessFile(f);
            }}
          />
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void handleProcessFile(f);
            }}
          />
        </div>
      </section>

      {error ? (
        <div className="px-4 py-3 rounded-xl border border-red-200 bg-red-50 text-red-700 text-xs sm:text-sm flex items-center justify-between gap-3">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      ) : null}

      {success ? (
        <div className="px-4 py-3 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-800 text-xs sm:text-sm flex items-center justify-between gap-3">
          <span className="flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" />
            {success}
          </span>
          <button type="button" onClick={() => setSuccess(null)} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      ) : null}

      {/* Review & Confirm Extracted Invoice */}
      {draft ? (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">
                مراجعة فاتورة المورد قبل الاعتماد
              </h3>
              {draft.fileName ? (
                <p className="text-xs text-slate-500 font-mono mt-0.5" dir="ltr">
                  {draft.fileName}
                </p>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => setDraft(null)}
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="p-5 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">اسم المورد *</label>
                <input
                  type="text"
                  value={draft.supplierName}
                  onChange={(e) => setDraft({ ...draft, supplierName: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">رقم الفاتورة</label>
                <input
                  type="text"
                  dir="ltr"
                  value={draft.invoiceNumber}
                  onChange={(e) => setDraft({ ...draft, invoiceNumber: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">التاريخ</label>
                <input
                  type="date"
                  value={draft.invoiceDate}
                  onChange={(e) => setDraft({ ...draft, invoiceDate: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">هاتف المورد</label>
                <input
                  type="text"
                  dir="ltr"
                  value={draft.supplierPhone}
                  onChange={(e) => setDraft({ ...draft, supplierPhone: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                />
              </div>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 text-right">
                    <th className="py-2.5 px-2.5 text-center w-10">مخزون</th>
                    <th className="py-2.5 px-2.5 min-w-[180px]">اسم الصنف</th>
                    <th className="py-2.5 px-2.5 min-w-[135px]">التصنيف</th>
                    <th className="py-2.5 px-2.5 min-w-[140px]">ربط بمنتج حالي</th>
                    <th className="py-2.5 px-2.5 w-20">الكمية</th>
                    <th className="py-2.5 px-2.5 w-24">سعر الشراء</th>
                    <th className="py-2.5 px-2.5 w-24">سعر البيع</th>
                    <th className="py-2.5 px-2.5 w-24 text-left">الإجمالي</th>
                    <th className="py-2.5 px-2 w-9" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {draft.items.map((item, idx) => (
                    <tr key={idx}>
                      <td className="p-2 text-center">
                        <input
                          type="checkbox"
                          checked={item.addToStock}
                          onChange={(e) => updateDraftItem(idx, { addToStock: e.target.checked })}
                          className="accent-teal-700 w-4 h-4 cursor-pointer"
                        />
                      </td>
                      <td className="p-2">
                        <input
                          type="text"
                          value={item.name}
                          onChange={(e) => updateDraftItem(idx, { name: e.target.value })}
                          className="w-full px-2 py-1.5 border border-slate-200 rounded text-xs"
                        />
                      </td>
                      <td className="p-2">
                        <select
                          value={item.category}
                          onChange={(e) => updateDraftItem(idx, { category: e.target.value })}
                          className="w-full px-2 py-1.5 border border-slate-200 rounded text-xs"
                        >
                          {PRODUCT_CATEGORY_PRESETS.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="p-2">
                        <select
                          value={item.matchedProductId || ''}
                          onChange={(e) =>
                            updateDraftItem(idx, {
                              matchedProductId: e.target.value || undefined,
                            })
                          }
                          className="w-full px-2 py-1.5 border border-slate-200 rounded text-xs"
                        >
                          <option value="">صنف جديد</option>
                          {products.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="p-2">
                        <input
                          type="number"
                          min="0.01"
                          step="any"
                          value={item.quantity}
                          onChange={(e) =>
                            updateDraftItem(idx, { quantity: Math.max(0.01, Number(e.target.value) || 1) })
                          }
                          className="w-full px-2 py-1.5 font-mono border border-slate-200 rounded text-xs"
                        />
                      </td>
                      <td className="p-2">
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={item.unitCost}
                          onChange={(e) =>
                            updateDraftItem(idx, { unitCost: Math.max(0, Number(e.target.value) || 0) })
                          }
                          className="w-full px-2 py-1.5 font-mono border border-slate-200 rounded text-xs"
                        />
                      </td>
                      <td className="p-2">
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={item.suggestedPrice}
                          onChange={(e) =>
                            updateDraftItem(idx, {
                              suggestedPrice: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="w-full px-2 py-1.5 font-mono border border-slate-200 rounded text-xs"
                        />
                      </td>
                      <td className="p-2 text-left font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                        {formatMoney(item.quantity * item.unitCost, draft.currency)}
                      </td>
                      <td className="p-2 text-center">
                        <button
                          type="button"
                          onClick={() =>
                            setDraft({
                              ...draft,
                              items: draft.items.filter((_, i) => i !== idx),
                            })
                          }
                          className="text-red-500 hover:text-red-700 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <button
              type="button"
              onClick={() =>
                setDraft({
                  ...draft,
                  items: [
                    ...draft.items,
                    {
                      name: '',
                      sku: '',
                      category: SPARE_PARTS_CATEGORY,
                      quantity: 1,
                      unitCost: 0,
                      suggestedPrice: 0,
                      total: 0,
                      addToStock: true,
                    },
                  ],
                })
              }
              className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 hover:text-teal-800 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>إضافة صنف آخر</span>
            </button>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-200">
              <div className="space-y-2.5 text-xs text-slate-700">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={addToStock}
                    onChange={(e) => setAddToStock(e.target.checked)}
                    className="accent-teal-700 w-4 h-4"
                  />
                  <span>إضافة الكميات المحددة تلقائياً إلى المخزون وقطع الغيار</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={recordAsExpense}
                    onChange={(e) => setRecordAsExpense(e.target.checked)}
                    className="accent-teal-700 w-4 h-4"
                  />
                  <span>تسجيل إجمالي الفاتورة كمصروف مشتريات وبضاعة</span>
                </label>
              </div>

              <div className="space-y-2 text-xs">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-slate-500 mb-1">خصم</label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={draft.discount}
                      onChange={(e) => setDraft({ ...draft, discount: Number(e.target.value) })}
                      className="w-full px-2.5 py-1.5 font-mono border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 mb-1">ضريبة</label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={draft.taxAmount}
                      onChange={(e) => setDraft({ ...draft, taxAmount: Number(e.target.value) })}
                      className="w-full px-2.5 py-1.5 font-mono border border-slate-200 rounded-lg"
                    />
                  </div>
                </div>
                <div className="flex justify-between items-center pt-2 border-t border-slate-200 text-sm font-bold text-slate-900">
                  <span>الإجمالي النهائي</span>
                  <span className="font-mono tabular-nums text-teal-800">
                    {formatMoney(draftTotal, draft.currency)}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDraft(null)}
                className="px-4 py-2 text-sm text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleConfirmSave()}
                className="px-6 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-60 cursor-pointer"
              >
                {saving ? 'جارٍ الاعتماد...' : 'اعتماد وحفظ الفاتورة'}
              </button>
            </div>
          </div>
        </section>
      ) : null}

      {/* Supplier Invoices Archive */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900">
              سجل فواتير الموردين ({formatNumber(supplierInvoices.length)})
            </h3>
            <p className="text-xs text-slate-500 tabular-nums mt-0.5">
              إجمالي المشتريات المسجلة: {formatMoney(totalPurchases, settings.currency)}
            </p>
          </div>
          <div className="relative sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث بالمورد أو رقم الفاتورة..."
              className="w-full pr-9 pl-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
            />
          </div>
        </div>

        {filteredInvoices.length === 0 ? (
          <div className="p-10 text-center">
            <FileText className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            <p className="text-sm font-medium text-slate-700">لا توجد فواتير موردين محفوظة بعد</p>
            <p className="text-xs text-slate-500 mt-1">
              ارفع أول فاتورة PDF أو صورة من المورد أعلاه لاستخراج أصنافها وحفظها في السجل.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500 text-right">
                  <th className="py-3 px-4">رقم الفاتورة</th>
                  <th className="py-3 px-4">المورد</th>
                  <th className="py-3 px-4">التاريخ</th>
                  <th className="py-3 px-4 text-center">الأصناف</th>
                  <th className="py-3 px-4">الحالة</th>
                  <th className="py-3 px-4 text-left">الإجمالي</th>
                  <th className="py-3 px-4 text-left">إجراء</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredInvoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                      {inv.invoiceNumber}
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-900 whitespace-nowrap">
                      {inv.supplierName}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-500 tabular-nums whitespace-nowrap">
                      {formatShortDate(inv.invoiceDate)}
                    </td>
                    <td className="py-3 px-4 text-center font-mono text-xs tabular-nums">
                      {inv.items.length}
                    </td>
                    <td className="py-3 px-4 text-xs whitespace-nowrap">
                      <span className={inv.addedToStock ? 'text-emerald-700 font-medium' : 'text-slate-500'}>
                        {inv.addedToStock ? 'أُضيفت للمخزون' : 'أرشيف'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-left font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                      {formatMoney(inv.total, inv.currency)}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => setViewingInvoice(inv)}
                          title="عرض التفاصيل"
                          className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-teal-700 cursor-pointer"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(inv)}
                          title="حذف"
                          className="p-1.5 rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {viewingInvoice ? (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900">
                  فاتورة {viewingInvoice.invoiceNumber}
                </h3>
                <p className="text-xs text-slate-500">
                  {viewingInvoice.supplierName} · {formatShortDate(viewingInvoice.invoiceDate)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingInvoice(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-3">
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {viewingInvoice.items.map((it, idx) => (
                  <div key={idx} className="p-3 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900">{it.name}</p>
                      <p className="text-slate-500 mt-0.5 tabular-nums">
                        {it.category} · {it.quantity} × {formatMoney(it.unitCost, viewingInvoice.currency)}
                      </p>
                    </div>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums shrink-0">
                      {formatMoney(it.total, viewingInvoice.currency)}
                    </span>
                  </div>
                ))}
              </div>
              <div className="flex justify-between text-sm font-bold text-slate-900 pt-2">
                <span>الإجمالي النهائي</span>
                <span className="font-mono tabular-nums text-teal-800">
                  {formatMoney(viewingInvoice.total, viewingInvoice.currency)}
                </span>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

import {
  Barcode,
  Camera,
  Download,
  ImagePlus,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { BarcodePrintModal } from '../components/BarcodePrintModal';
import { BarcodeScannerModal } from '../components/BarcodeScannerModal';
import { ProductImage } from '../components/ProductImage';
import { encodeCode128B, generateEan13LikeCode } from '../lib/barcode';
import { downloadCsv } from '../lib/csv';
import { formatFriendlyFirestoreError } from '../lib/firebase';
import { formatMoney, PRODUCT_CATEGORY_PRESETS } from '../lib/format';
import { compressProductImage, estimateDataUrlKb } from '../lib/imageCompress';
import {
  exportLocalBackup,
  importLocalBackup,
  type LocalBackupPayload,
} from '../lib/indexedDb';
import {
  adjustProductStock,
  createProduct,
  deleteProduct,
  type ProductInput,
  updateProduct,
} from '../lib/storeService';
import { FIELD_LIMITS } from '../lib/validation';
import type { Product, StoreSettings } from '../types';

interface InventoryViewProps {
  ownerId: string;
  settings: StoreSettings;
  products: Product[];
  onRefresh: () => Promise<void>;
}

type StockFilter = 'all' | 'in_stock' | 'low' | 'out';

const EMPTY_FORM: ProductInput = {
  name: '',
  sku: '',
  category: PRODUCT_CATEGORY_PRESETS[0],
  costPrice: 0,
  price: 0,
  stock: 0,
  minStock: 5,
  unit: 'قطعة',
  imageUrl: '',
};

export function InventoryView({
  ownerId,
  settings,
  products,
  onRefresh,
}: InventoryViewProps) {
  const [search, setSearch] = useState('');
  const [stockFilter, setStockFilter] = useState<StockFilter>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [form, setForm] = useState<ProductInput>(EMPTY_FORM);
  const [compressing, setCompressing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [restockTarget, setRestockTarget] = useState<Product | null>(null);
  const [restockQty, setRestockQty] = useState('');
  const [printBarcodeProduct, setPrintBarcodeProduct] = useState<Product | null>(null);
  const [scannerMode, setScannerMode] = useState<'search' | 'form' | null>(null);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const jsonImportRef = useRef<HTMLInputElement | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      const minLevel = p.minStock || settings.lowStockThreshold;
      const matchesFilter =
        stockFilter === 'all' ||
        (stockFilter === 'out' && p.stock === 0) ||
        (stockFilter === 'low' && p.stock > 0 && p.stock <= minLevel) ||
        (stockFilter === 'in_stock' && p.stock > minLevel);
      if (!matchesFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [products, search, settings.lowStockThreshold, stockFilter]);

  const inventoryMetrics = useMemo(() => {
    const buyTotal = products.reduce((sum, p) => sum + p.costPrice * p.stock, 0);
    const expectedProfit = products.reduce(
      (sum, p) => sum + (p.price - p.costPrice) * p.stock,
      0
    );
    return { buyTotal, expectedProfit };
  }, [products]);

  const showNotice = (type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
    window.setTimeout(() => {
      setNotice((curr) => (curr?.text === text ? null : curr));
    }, 3200);
  };

  const openCreate = (prefillSku?: string) => {
    setEditing(null);
    setForm({
      ...EMPTY_FORM,
      sku: prefillSku || generateEan13LikeCode(),
      minStock: settings.lowStockThreshold || 5,
    });
    setError(null);
    setModalOpen(true);
  };

  const openEdit = (product: Product) => {
    setEditing(product);
    setForm({
      name: product.name,
      sku: product.sku,
      category: product.category,
      costPrice: product.costPrice,
      price: product.price,
      stock: product.stock,
      minStock: product.minStock,
      unit: product.unit,
      imageUrl: product.imageUrl || '',
    });
    setError(null);
    setModalOpen(true);
  };

  const handleImageSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setCompressing(true);
    setError(null);
    try {
      const compressed = await compressProductImage(file, 640, 0.72);
      setForm((prev) => ({ ...prev, imageUrl: compressed }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذّر ضغط الصورة.');
    } finally {
      setCompressing(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      setError('يرجى إدخال اسم المنتج.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const normalizedSku = form.sku.trim().toLowerCase();
      const matchedExisting =
        !editing && normalizedSku
          ? products.find((p) => p.sku.toLowerCase() === normalizedSku)
          : null;

      if (editing) {
        await updateProduct(ownerId, editing.id, form);
        showNotice('ok', `تم تحديث "${form.name.trim()}"`);
      } else if (matchedExisting) {
        await updateProduct(ownerId, matchedExisting.id, {
          ...form,
          imageUrl: form.imageUrl || matchedExisting.imageUrl || '',
        });
        showNotice('ok', `تم تحديث المنتج المطابق للباركود "${matchedExisting.name}"`);
      } else {
        await createProduct(ownerId, form);
        showNotice('ok', `تم إضافة "${form.name.trim()}" للمخزون`);
      }
      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      setError(formatFriendlyFirestoreError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleQuickSellOne = async (product: Product) => {
    if (product.stock <= 0) {
      showNotice('err', `الكمية نفدت للمنتج "${product.name}"`);
      return;
    }
    try {
      await adjustProductStock(ownerId, product.id, Math.max(0, product.stock - 1));
      await onRefresh();
      showNotice('ok', `تم خصم 1 من "${product.name}" (المتبقي: ${Math.max(0, product.stock - 1)})`);
    } catch (err) {
      showNotice('err', formatFriendlyFirestoreError(err));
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
      showNotice('ok', 'تم تصدير النسخة الاحتياطية (JSON) بنجاح.');
    } catch {
      showNotice('err', 'تعذّر تصدير ملف النسخة الاحتياطية.');
    }
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as LocalBackupPayload;
      const result = await importLocalBackup(parsed);
      await onRefresh();
      showNotice(
        'ok',
        result.mode === 'products_array'
          ? `تم استيراد ${result.importedProducts} منتج (مع الصور) بنجاح.`
          : 'تم استعادة النسخة الاحتياطية الكاملة بنجاح.'
      );
    } catch (err) {
      showNotice(
        'err',
        err instanceof Error ? err.message : 'ملف JSON غير صالح.'
      );
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await deleteProduct(ownerId, deleteTarget.id);
      setDeleteTarget(null);
      await onRefresh();
    } catch (err) {
      setError(formatFriendlyFirestoreError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleRestock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!restockTarget) return;
    const nextStock = Number.parseFloat(restockQty);
    if (!Number.isFinite(nextStock) || nextStock < 0) return;
    setSaving(true);
    try {
      await adjustProductStock(ownerId, restockTarget.id, nextStock);
      setRestockTarget(null);
      await onRefresh();
    } catch (err) {
      setError(formatFriendlyFirestoreError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleBarcodeScanned = (code: string) => {
    const mode = scannerMode;
    setScannerMode(null);
    if (mode === 'form') {
      setForm((prev) => ({ ...prev, sku: code }));
      return;
    }
    const found = products.find((p) => p.sku.toLowerCase() === code.toLowerCase());
    if (found) {
      setSearch(found.sku);
    } else {
      setSearch(code);
    }
  };

  const exportCsv = () => {
    downloadCsv(
      'abo-mohamed-store-inventory.csv',
      ['المنتج', 'الباركود / SKU', 'التصنيف', 'سعر التكلفة', 'سعر البيع', 'الكمية', 'الوحدة', 'الحد الأدنى'],
      filtered.map((p) => [
        p.name,
        p.sku,
        p.category,
        p.costPrice,
        p.price,
        p.stock,
        p.unit,
        p.minStock,
      ])
    );
  };

  return (
    <div className="space-y-5">
      {notice ? (
        <div
          className={`px-4 py-2.5 rounded-xl border text-xs sm:text-sm flex items-center justify-between gap-2 ${
            notice.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      ) : null}

      {/* Inventory KPI strip */}
      <section className="bg-white border border-slate-200 rounded-xl grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x sm:divide-x-reverse divide-slate-200">
        <div className="p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">عدد الأصناف</p>
          <p className="font-mono text-2xl font-semibold text-slate-900 tabular-nums mt-1.5">
            {products.length}
          </p>
        </div>
        <div className="p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">قيمة المخزون (شراء)</p>
          <p className="font-mono text-2xl font-semibold text-slate-900 tabular-nums mt-1.5">
            {formatMoney(inventoryMetrics.buyTotal, settings.currency)}
          </p>
        </div>
        <div className="p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">الربح المتوقع</p>
          <p className="font-mono text-2xl font-semibold text-emerald-700 tabular-nums mt-1.5">
            {formatMoney(inventoryMetrics.expectedProfit, settings.currency)}
          </p>
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => void handleExportJson()}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-slate-200 text-slate-700 text-xs font-medium hover:bg-slate-50 cursor-pointer whitespace-nowrap"
        >
          <Download className="w-4 h-4" />
          <span>تصدير JSON</span>
        </button>
        <button
          type="button"
          onClick={() => jsonImportRef.current?.click()}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-slate-200 text-slate-700 text-xs font-medium hover:bg-slate-50 cursor-pointer whitespace-nowrap"
        >
          <Upload className="w-4 h-4" />
          <span>استيراد JSON</span>
        </button>
        <input
          ref={jsonImportRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(e) => void handleImportJson(e)}
        />
        {products.length > 0 ? (
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-slate-200 text-slate-700 text-xs font-medium hover:bg-slate-50 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span>تصدير Excel</span>
          </button>
        ) : null}
        <button
          type="button"
          onClick={() => openCreate()}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>منتج جديد</span>
        </button>
      </div>

      {/* Filters toolbar with Barcode scanner button */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-1 max-w-lg">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ابحث بالاسم أو رقم الباركود / SKU..."
              className="w-full pr-9 pl-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
            />
          </div>
          <button
            type="button"
            onClick={() => setScannerMode('search')}
            title="بحث عبر مسح الباركود بالكاميرا"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Camera className="w-4 h-4" />
            <span className="hidden sm:inline">مسح باركود</span>
          </button>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
          {(
            [
              { id: 'all', label: 'الكل' },
              { id: 'in_stock', label: 'متوفر' },
              { id: 'low', label: 'منخفض' },
              { id: 'out', label: 'نفد' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStockFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                stockFilter === tab.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Inventory table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-sm font-medium text-slate-700">
              {products.length === 0 ? 'لا توجد منتجات في المخزون بعد' : 'لا توجد منتجات مطابقة للبحث'}
            </p>
            {search.trim() ? (
              <div className="flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={() => openCreate(search.trim())}
                  className="px-4 py-2 rounded-lg bg-teal-700 text-white text-xs font-medium hover:bg-teal-800 cursor-pointer"
                >
                  إضافة منتج بهذا الباركود ({search.trim()})
                </button>
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="px-4 py-2 rounded-lg bg-slate-100 text-slate-700 text-xs font-medium hover:bg-slate-200 cursor-pointer"
                >
                  مسح البحث
                </button>
              </div>
            ) : products.length === 0 ? (
              <button
                type="button"
                onClick={() => openCreate()}
                className="px-4 py-2 rounded-lg bg-teal-700 text-white text-xs font-medium hover:bg-teal-800 cursor-pointer"
              >
                إضافة أول منتج
              </button>
            ) : null}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500 text-right">
                  <th className="py-3 px-4 sm:px-5">المنتج</th>
                  <th className="py-3 px-4 hidden md:table-cell">التصنيف</th>
                  <th className="py-3 px-4 text-left hidden sm:table-cell">التكلفة</th>
                  <th className="py-3 px-4 text-left">سعر البيع</th>
                  <th className="py-3 px-4 text-center">الكمية</th>
                  <th className="py-3 px-4 sm:px-5 text-left">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((product) => {
                  const minLevel = product.minStock || settings.lowStockThreshold;
                  const isOut = product.stock === 0;
                  const isLow = product.stock > 0 && product.stock <= minLevel;
                  return (
                    <tr key={product.id} className="hover:bg-slate-50/60 transition-colors">
                      <td className="py-3 px-4 sm:px-5">
                        <div className="flex items-center gap-3">
                          <div className="w-12 h-10 rounded-md overflow-hidden border border-slate-200 shrink-0 bg-slate-100">
                            <ProductImage
                              src={product.imageUrl}
                              alt={product.name}
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <div className="min-w-0">
                            <p className="font-medium text-slate-900 truncate max-w-[160px] sm:max-w-[240px]">
                              {product.name}
                            </p>
                            <p className="text-[11px] text-slate-500 font-mono tabular-nums" dir="ltr">
                              {product.sku}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap hidden md:table-cell">
                        {product.category}
                      </td>
                      <td className="py-3 px-4 text-left font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap hidden sm:table-cell">
                        {formatMoney(product.costPrice, settings.currency)}
                      </td>
                      <td className="py-3 px-4 text-left font-mono text-xs font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                        {formatMoney(product.price, settings.currency)}
                      </td>
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            setRestockTarget(product);
                            setRestockQty(String(product.stock));
                          }}
                          title="تعديل الكمية"
                          className={`font-mono text-xs font-semibold tabular-nums hover:underline cursor-pointer ${
                            isOut
                              ? 'text-red-700'
                              : isLow
                                ? 'text-amber-700'
                                : 'text-emerald-700'
                          }`}
                        >
                          {product.stock} {product.unit}
                          {isOut ? ' · نفد' : isLow ? ' · منخفض' : ''}
                        </button>
                      </td>
                      <td className="py-3 px-4 sm:px-5 text-left whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={isOut}
                            onClick={() => void handleQuickSellOne(product)}
                            title="بيع سريع (خصم 1 من الكمية)"
                            className="px-2 py-1 rounded-md bg-emerald-700 text-white text-[11px] font-medium hover:bg-emerald-800 disabled:opacity-40 cursor-pointer"
                          >
                            بيع 1
                          </button>
                          <button
                            type="button"
                            onClick={() => setPrintBarcodeProduct(product)}
                            title="توليد وطباعة باركود"
                            className="p-1.5 rounded-md text-slate-500 hover:text-teal-800 hover:bg-teal-50 cursor-pointer"
                          >
                            <Barcode className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(product)}
                            aria-label="تعديل المنتج"
                            className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(product)}
                            aria-label="حذف المنتج"
                            className="p-1.5 rounded-md text-slate-400 hover:text-red-700 hover:bg-red-50 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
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

      {/* Add / Edit Product Modal with Compressed Image Upload & Barcode Tools */}
      {modalOpen ? (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={handleSave}
            className="bg-white border border-slate-200 rounded-xl w-full max-w-lg max-h-[92vh] flex flex-col overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
              <h2 className="font-display text-base font-semibold text-slate-900">
                {editing ? 'تعديل بيانات المنتج' : 'إضافة منتج جديد'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto">
              {/* Image upload / camera capture section */}
              <div className="flex items-center gap-4">
                <div className="w-20 h-20 rounded-xl border border-slate-200 overflow-hidden bg-slate-100 shrink-0">
                  <ProductImage
                    src={form.imageUrl}
                    alt={form.name || 'صورة المنتج'}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="flex-1 space-y-2 min-w-0">
                  <p className="text-xs font-medium text-slate-700">
                    صورة المنتج (تُضغط تلقائياً للحفظ السريع أوفلاين)
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={compressing}
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-medium cursor-pointer"
                    >
                      <ImagePlus className="w-3.5 h-3.5" />
                      <span>من الجهاز</span>
                    </button>
                    <button
                      type="button"
                      disabled={compressing}
                      onClick={() => cameraInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-50 border border-teal-200 hover:bg-teal-100 text-teal-800 text-xs font-medium cursor-pointer"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      <span>تصوير بالكاميرا</span>
                    </button>
                    {form.imageUrl ? (
                      <button
                        type="button"
                        onClick={() => setForm({ ...form, imageUrl: '' })}
                        className="text-xs text-red-700 hover:underline cursor-pointer"
                      >
                        حذف الصورة
                      </button>
                    ) : null}
                  </div>
                  {compressing ? (
                    <p className="text-[11px] text-teal-700">جارٍ ضغط الصورة...</p>
                  ) : form.imageUrl?.startsWith('data:') ? (
                    <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                      الحجم بعد الضغط: ~{estimateDataUrlKb(form.imageUrl)} KB
                    </p>
                  ) : null}
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => void handleImageSelect(e)}
                  />
                  <input
                    ref={cameraInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    onChange={(e) => void handleImageSelect(e)}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">اسم المنتج *</label>
                <input
                  type="text"
                  required
                  maxLength={FIELD_LIMITS.productName.max}
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="مثال: جراب سيليكون iPhone 15 Pro"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    الباركود / SKU
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      required
                      maxLength={FIELD_LIMITS.sku.max}
                      value={form.sku}
                      onChange={(e) => setForm({ ...form, sku: e.target.value })}
                      dir="ltr"
                      className="flex-1 min-w-0 px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                    />
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, sku: generateEan13LikeCode() })}
                      title="توليد باركود تلقائي"
                      className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer shrink-0"
                    >
                      <RefreshCw className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setScannerMode('form')}
                      title="قراءة الباركود بالكاميرا"
                      className="p-2 rounded-lg bg-slate-900 text-white hover:bg-slate-800 cursor-pointer shrink-0"
                    >
                      <Camera className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">التصنيف</label>
                  <input
                    type="text"
                    list="category-presets"
                    maxLength={FIELD_LIMITS.category.max}
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                  />
                  <datalist id="category-presets">
                    {PRODUCT_CATEGORY_PRESETS.map((cat) => (
                      <option key={cat} value={cat} />
                    ))}
                  </datalist>
                </div>
              </div>

              {form.sku.trim() ? (
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 flex flex-col items-center gap-1">
                  {(() => {
                    const encoded = encodeCode128B(form.sku.trim());
                    return (
                      <svg
                        viewBox={`0 0 ${encoded.width} 42`}
                        className="w-full max-w-[220px] h-10"
                        role="img"
                        aria-label={`Barcode preview ${form.sku}`}
                      >
                        <rect x="0" y="0" width={encoded.width} height="42" fill="#FFFFFF" />
                        {encoded.bars.map((bar, idx) => (
                          <rect
                            key={idx}
                            x={bar.x}
                            y={2}
                            width={bar.w}
                            height={38}
                            fill="#0F172A"
                          />
                        ))}
                      </svg>
                    );
                  })()}
                  <span className="font-mono text-[11px] text-slate-600 tabular-nums" dir="ltr">
                    {form.sku.trim()}
                  </span>
                </div>
              ) : null}

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    سعر التكلفة ({settings.currency})
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.costPrice}
                    onChange={(e) => setForm({ ...form, costPrice: Number(e.target.value) })}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    سعر البيع ({settings.currency}) *
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={form.price}
                    onChange={(e) => setForm({ ...form, price: Number(e.target.value) })}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">الكمية</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={form.stock}
                    onChange={(e) => setForm({ ...form, stock: Number(e.target.value) })}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">حد التنبيه</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={form.minStock}
                    onChange={(e) => setForm({ ...form, minStock: Number(e.target.value) })}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">الوحدة</label>
                  <input
                    type="text"
                    maxLength={FIELD_LIMITS.unit.max}
                    value={form.unit}
                    onChange={(e) => setForm({ ...form, unit: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                  />
                </div>
              </div>

              {error ? (
                <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {error}
                </p>
              ) : null}
            </div>

            <div className="flex items-center justify-end gap-3 px-5 py-3.5 border-t border-slate-200 bg-slate-50">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-200/70 rounded-lg cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={saving || compressing}
                className="px-5 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-60 cursor-pointer"
              >
                {saving ? 'جارٍ الحفظ...' : editing ? 'حفظ التعديلات' : 'إضافة المنتج'}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {/* Quick Restock Modal */}
      {restockTarget ? (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={handleRestock}
            className="bg-white border border-slate-200 rounded-xl w-full max-w-sm p-5 space-y-4"
          >
            <h3 className="font-display text-base font-semibold text-slate-900">
              تعديل كمية المخزون
            </h3>
            <p className="text-xs text-slate-600">{restockTarget.name}</p>
            <input
              type="number"
              min="0"
              step="1"
              required
              value={restockQty}
              onChange={(e) => setRestockQty(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
            />
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRestockTarget(null)}
                className="px-4 py-2 text-sm text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
              >
                تحديث
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {/* Delete confirmation */}
      {deleteTarget ? (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-sm p-5 space-y-4">
            <h3 className="font-display text-base font-semibold text-slate-900">حذف المنتج</h3>
            <p className="text-sm text-slate-600">
              هل أنت متأكد من حذف <strong>{deleteTarget.name}</strong>؟
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 text-sm text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleDelete}
                className="px-4 py-2 text-sm font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg cursor-pointer"
              >
                حذف
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {printBarcodeProduct ? (
        <BarcodePrintModal
          product={printBarcodeProduct}
          settings={settings}
          onClose={() => setPrintBarcodeProduct(null)}
        />
      ) : null}

      {scannerMode ? (
        <BarcodeScannerModal
          title={scannerMode === 'form' ? 'مسح باركود المنتج' : 'البحث عن منتج بالباركود'}
          onScan={handleBarcodeScanned}
          onClose={() => setScannerMode(null)}
        />
      ) : null}
    </div>
  );
}

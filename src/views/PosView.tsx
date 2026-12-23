import { Camera, Minus, Plus, Search, ShoppingBag, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { BarcodeScannerModal } from '../components/BarcodeScannerModal';
import { ProductImage } from '../components/ProductImage';
import { formatFriendlyFirestoreError } from '../lib/firebase';
import { formatMoney, PAYMENT_METHOD_LABELS } from '../lib/format';
import { completeSaleCheckout } from '../lib/storeService';
import { FIELD_LIMITS } from '../lib/validation';
import type {
  CartItem,
  Customer,
  Invoice,
  PaymentMethod,
  Product,
  StoreSettings,
} from '../types';

interface PosViewProps {
  ownerId: string;
  settings: StoreSettings;
  products: Product[];
  customers: Customer[];
  onCheckoutSuccess: (invoice: Invoice) => Promise<void>;
  onNavigateInventory: () => void;
}

export function PosView({
  ownerId,
  settings,
  products,
  customers,
  onCheckoutSuccess,
  onNavigateInventory,
}: PosViewProps) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('الكل');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [discountInput, setDiscountInput] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [paidInput, setPaidInput] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'ok'; text: string } | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);

  const categories = useMemo(() => {
    const unique = Array.from(new Set(products.map((p) => p.category)));
    return ['الكل', ...unique];
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      const matchesCat = category === 'الكل' || p.category === category;
      if (!matchesCat) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [category, products, search]);

  const subtotal = useMemo(
    () => cart.reduce((sum, item) => sum + item.product.price * item.quantity, 0),
    [cart]
  );

  const discount = useMemo(() => {
    const parsed = Number.parseFloat(discountInput);
    if (!Number.isFinite(parsed) || parsed <= 0) return 0;
    return Math.min(subtotal, parsed);
  }, [discountInput, subtotal]);

  const taxable = Math.max(0, subtotal - discount);
  const taxAmount = (taxable * (settings.taxRate || 0)) / 100;
  const total = Math.round((taxable + taxAmount) * 100) / 100;

  const effectivePaid = useMemo(() => {
    if (paymentMethod !== 'credit') return total;
    if (paidInput.trim() === '') return 0;
    const parsed = Number.parseFloat(paidInput);
    if (!Number.isFinite(parsed) || parsed < 0) return 0;
    return Math.min(total, Math.round(parsed * 100) / 100);
  }, [paidInput, paymentMethod, total]);

  const remainingDebt = Math.max(0, Math.round((total - effectivePaid) * 100) / 100);

  const addToCart = (product: Product, announce = false) => {
    if (product.stock <= 0) {
      setFeedback({ type: 'error', text: `المنتج "${product.name}" غير متوفر حالياً في المخزون.` });
      return;
    }
    setCart((prev) => {
      const existing = prev.find((i) => i.product.id === product.id);
      if (existing) {
        if (existing.quantity >= product.stock) {
          setFeedback({ type: 'error', text: `لا يمكن تجاوز الكمية المتاحة (${product.stock} ${product.unit}).` });
          return prev;
        }
        if (announce) {
          setFeedback({ type: 'ok', text: `تمت إضافة: ${product.name}` });
        } else {
          setFeedback(null);
        }
        return prev.map((i) =>
          i.product.id === product.id ? { ...i, quantity: i.quantity + 1 } : i
        );
      }
      if (prev.length >= FIELD_LIMITS.invoiceItemsMax) {
        setFeedback({ type: 'error', text: `الحد الأقصى للفاتورة الواحدة ${FIELD_LIMITS.invoiceItemsMax} أصناف.` });
        return prev;
      }
      if (announce) {
        setFeedback({ type: 'ok', text: `تمت إضافة: ${product.name}` });
      } else {
        setFeedback(null);
      }
      return [...prev, { product, quantity: 1 }];
    });
  };

  const handleBarcodeLookup = (code: string) => {
    setScannerOpen(false);
    const clean = code.trim().toLowerCase();
    const match = products.find((p) => p.sku.toLowerCase() === clean);
    if (match) {
      addToCart(match, true);
    } else {
      setSearch(code.trim());
      setFeedback({ type: 'error', text: `لم يتم العثور على منتج بالباركود: ${code}` });
    }
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && search.trim()) {
      const exact = products.find(
        (p) => p.sku.toLowerCase() === search.trim().toLowerCase()
      );
      if (exact) {
        e.preventDefault();
        addToCart(exact, true);
        setSearch('');
      }
    }
  };

  const updateQty = (productId: string, delta: number) => {
    setFeedback(null);
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.product.id !== productId) return item;
          const next = item.quantity + delta;
          if (next <= 0) return null;
          if (next > item.product.stock) {
            setFeedback({ type: 'error', text: `المتاح في المخزون: ${item.product.stock} ${item.product.unit}` });
            return item;
          }
          return { ...item, quantity: next };
        })
        .filter((x): x is CartItem => x !== null)
    );
  };

  const removeItem = (productId: string) => {
    setCart((prev) => prev.filter((item) => item.product.id !== productId));
  };

  const handleCheckout = async () => {
    if (cart.length === 0) return;
    if (paymentMethod === 'credit' && remainingDebt > 0 && !selectedCustomerId) {
      setFeedback({ type: 'error', text: 'لإصدار فاتورة آجل، يرجى اختيار اسم العميل أولاً.' });
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    try {
      const customer = customers.find((c) => c.id === selectedCustomerId) || null;
      const invoice = await completeSaleCheckout(ownerId, {
        cart,
        customer,
        discount,
        taxRate: settings.taxRate || 0,
        paidAmount: effectivePaid,
        paymentMethod,
        notes,
        nextInvoiceNumber: settings.nextInvoiceNumber || 1001,
      });
      setCart([]);
      setDiscountInput('');
      setPaidInput('');
      setNotes('');
      setSelectedCustomerId('');
      setPaymentMethod('cash');
      await onCheckoutSuccess(invoice);
    } catch (error) {
      setFeedback({ type: 'error', text: formatFriendlyFirestoreError(error) });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
      {/* Product Catalog */}
      <section className="xl:col-span-8 space-y-4">
        <div className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-4 space-y-3">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={handleSearchKeyDown}
                placeholder="ابحث بالاسم أو امسح الباركود..."
                className="w-full pr-9 pl-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
              />
            </div>
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg bg-slate-900 text-white text-xs sm:text-sm font-medium hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Camera className="w-4 h-4" />
              <span>مسح باركود</span>
            </button>
          </div>

          {categories.length > 1 ? (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    category === cat
                      ? 'bg-teal-700 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        {feedback ? (
          <p
            className={`text-xs rounded-lg px-3.5 py-2.5 border ${
              feedback.type === 'ok'
                ? 'text-emerald-800 bg-emerald-50 border-emerald-200'
                : 'text-red-700 bg-red-50 border-red-200'
            }`}
          >
            {feedback.text}
          </p>
        ) : null}

        {products.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
            <ShoppingBag className="w-8 h-8 text-slate-300 mx-auto mb-3" />
            <h3 className="text-base font-semibold text-slate-900">لا توجد منتجات مضافة</h3>
            <p className="text-sm text-slate-500 mt-1 mb-5">
              أضف منتجات محلك في قسم المخزون لتبدأ البيع السريع.
            </p>
            <button
              type="button"
              onClick={onNavigateInventory}
              className="px-4 py-2.5 rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 cursor-pointer"
            >
              الانتقال إلى المنتجات
            </button>
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
            <p className="text-sm text-slate-600">لا توجد منتجات تطابق بحثك الحالي.</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
            {filteredProducts.map((product) => {
              const outOfStock = product.stock <= 0;
              const inCart = cart.find((i) => i.product.id === product.id);
              return (
                <button
                  key={product.id}
                  type="button"
                  onClick={() => addToCart(product)}
                  disabled={outOfStock}
                  className={`text-right bg-white border rounded-xl overflow-hidden transition-all flex flex-col ${
                    outOfStock
                      ? 'border-slate-200 opacity-60 cursor-not-allowed'
                      : inCart
                        ? 'border-teal-700 cursor-pointer'
                        : 'border-slate-200 hover:border-teal-700/60 cursor-pointer'
                  }`}
                >
                  <div className="relative w-full aspect-[4/3] overflow-hidden bg-slate-100">
                    <ProductImage
                      src={product.imageUrl}
                      alt={product.name}
                      category={product.category}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="p-3 flex-1 flex flex-col justify-between gap-2 w-full">
                    <div>
                      <p className="text-xs sm:text-sm font-semibold text-slate-900 line-clamp-2 leading-snug">
                        {product.name}
                      </p>
                      <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
                        {outOfStock
                          ? 'نفد من المخزون'
                          : `المتاح: ${product.stock} ${product.unit}`}
                        {inCart ? ` · بالسلة: ${inCart.quantity}` : ''}
                      </p>
                    </div>
                    <p className="font-mono text-xs sm:text-sm font-semibold text-teal-800 tabular-nums">
                      {formatMoney(product.price, settings.currency)}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Active Cart / Checkout */}
      <aside className="xl:col-span-4 bg-white border border-slate-200 rounded-xl flex flex-col xl:sticky xl:top-20">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              فاتورة البيع الحالية
            </h2>
            <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
              INV-{String(settings.nextInvoiceNumber || 1001).padStart(4, '0')}
            </p>
          </div>
          {cart.length > 0 ? (
            <button
              type="button"
              onClick={() => setCart([])}
              className="text-xs text-red-700 hover:underline cursor-pointer whitespace-nowrap"
            >
              مسح السلة
            </button>
          ) : null}
        </div>

        <div className="p-4 sm:p-5 space-y-4">
          {cart.length === 0 ? (
            <div className="py-8 text-center">
              <p className="text-sm text-slate-500">
                اختر المنتجات أو امسح الباركود لإضافتها إلى الفاتورة
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 max-h-[260px] overflow-y-auto pl-1">
              {cart.map((item) => (
                <li key={item.product.id} className="py-3 flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs sm:text-sm font-medium text-slate-900 truncate">
                      {item.product.name}
                    </p>
                    <p className="font-mono text-xs text-slate-500 tabular-nums mt-0.5">
                      {formatMoney(item.product.price * item.quantity, settings.currency)}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => updateQty(item.product.id, -1)}
                      aria-label="تقليل الكمية"
                      className="w-7 h-7 rounded-md border border-slate-200 flex items-center justify-center text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="w-6 text-center font-mono text-xs font-semibold tabular-nums">
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => updateQty(item.product.id, 1)}
                      aria-label="زيادة الكمية"
                      className="w-7 h-7 rounded-md border border-slate-200 flex items-center justify-center text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeItem(item.product.id)}
                      aria-label="حذف"
                      className="w-7 h-7 rounded-md flex items-center justify-center text-slate-400 hover:text-red-700 hover:bg-red-50 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}

          <div className="pt-4 border-t border-slate-200 space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                العميل (مطلوب للآجل)
              </label>
              <select
                value={selectedCustomerId}
                onChange={(e) => setSelectedCustomerId(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
              >
                <option value="">عميل نقدي</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                    {c.balanceDue > 0 ? ` (عليه ${formatMoney(c.balanceDue, settings.currency)})` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  الخصم ({settings.currency})
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={discountInput}
                  onChange={(e) => setDiscountInput(e.target.value)}
                  placeholder="0.00"
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  طريقة الدفع
                </label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                >
                  {(Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map((method) => (
                    <option key={method} value={method}>
                      {PAYMENT_METHOD_LABELS[method]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {paymentMethod === 'credit' ? (
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  المدفوع الآن ({settings.currency})
                </label>
                <input
                  type="number"
                  min="0"
                  max={total}
                  step="0.01"
                  value={paidInput}
                  onChange={(e) => setPaidInput(e.target.value)}
                  placeholder="0.00"
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                />
              </div>
            ) : null}

            <input
              type="text"
              maxLength={FIELD_LIMITS.notes.max}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="ملاحظة على الفاتورة (اختياري)"
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
            />
          </div>

          <div className="pt-3 border-t border-slate-200 space-y-1.5 text-sm">
            <div className="flex justify-between text-slate-600 text-xs">
              <span>المجموع الفرعي</span>
              <span className="font-mono tabular-nums">
                {formatMoney(subtotal, settings.currency)}
              </span>
            </div>
            {discount > 0 ? (
              <div className="flex justify-between text-slate-600 text-xs">
                <span>الخصم</span>
                <span className="font-mono tabular-nums">
                  - {formatMoney(discount, settings.currency)}
                </span>
              </div>
            ) : null}
            {settings.taxRate > 0 ? (
              <div className="flex justify-between text-slate-600 text-xs">
                <span>الضريبة ({settings.taxRate}%)</span>
                <span className="font-mono tabular-nums">
                  {formatMoney(taxAmount, settings.currency)}
                </span>
              </div>
            ) : null}
            <div className="flex justify-between items-baseline pt-2 text-base font-bold text-slate-900">
              <span>الإجمالي</span>
              <span className="font-mono text-lg tabular-nums">
                {formatMoney(total, settings.currency)}
              </span>
            </div>
            {paymentMethod === 'credit' && remainingDebt > 0 ? (
              <div className="flex justify-between text-xs font-medium text-amber-700 pt-1">
                <span>المتبقي (آجل)</span>
                <span className="font-mono tabular-nums">
                  {formatMoney(remainingDebt, settings.currency)}
                </span>
              </div>
            ) : null}
          </div>

          <button
            type="button"
            disabled={cart.length === 0 || submitting}
            onClick={handleCheckout}
            className="w-full py-3 rounded-lg bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 disabled:bg-slate-200 disabled:text-slate-500 transition-colors cursor-pointer"
          >
            {submitting
              ? 'جارٍ إصدار الفاتورة...'
              : `إتمام البيع · ${formatMoney(total, settings.currency)}`}
          </button>
        </div>
      </aside>

      {scannerOpen ? (
        <BarcodeScannerModal
          title="امسح الباركود للإضافة الفورية للفاتورة"
          onScan={handleBarcodeLookup}
          onClose={() => setScannerOpen(false)}
        />
      ) : null}
    </div>
  );
}

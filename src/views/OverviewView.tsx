import {
  AlertTriangle,
  ArrowLeft,
  FileUp,
  Plus,
  ReceiptText,
  ShoppingCart,
  Users,
  Wallet,
  Wrench,
} from 'lucide-react';
import { useMemo } from 'react';
import type {
  Customer,
  Expense,
  Invoice,
  NavSection,
  Product,
  StoreSettings,
} from '../types';
import { PWAInstallButton } from '../components/PWAInstallButton';
import {
  formatDateTime,
  formatMoney,
  formatNumber,
  INVOICE_STATUS_LABELS,
  INVOICE_STATUS_TEXT_CLASSES,
  isSameDay,
  PAYMENT_METHOD_LABELS,
  toDateObject,
} from '../lib/format';

interface OverviewViewProps {
  settings: StoreSettings;
  products: Product[];
  customers: Customer[];
  invoices: Invoice[];
  expenses: Expense[];
  seeding: boolean;
  onSeedDemo: () => void;
  onNavigate: (section: NavSection) => void;
  onOpenReceipt: (invoice: Invoice) => void;
}

export function OverviewView({
  settings,
  products,
  customers,
  invoices,
  expenses,
  seeding,
  onSeedDemo,
  onNavigate,
  onOpenReceipt,
}: OverviewViewProps) {
  const stats = useMemo(() => {
    const today = new Date();
    const activeInvoices = invoices.filter((inv) => inv.status !== 'cancelled');
    const todayInvoices = activeInvoices.filter((inv) => {
      const d = toDateObject(inv.createdAt);
      return d ? isSameDay(d, today) : false;
    });

    const todaySales = todayInvoices.reduce((s, inv) => s + inv.total, 0);
    const totalSales = activeInvoices.reduce((s, inv) => s + inv.total, 0);
    const totalCost = activeInvoices.reduce((s, inv) => s + inv.totalCost, 0);
    const totalExpenses = expenses.reduce((s, exp) => s + exp.amount, 0);
    const netProfit = totalSales - totalCost - totalExpenses;
    const totalCustomerDebt = customers.reduce((s, c) => s + c.balanceDue, 0);

    const lowStockProducts = products.filter(
      (p) => p.stock <= (p.minStock || settings.lowStockThreshold)
    );

    const days: Array<{ label: string; key: string; sales: number; count: number }> = [];
    for (let i = 6; i >= 0; i -= 1) {
      const date = new Date(today);
      date.setDate(today.getDate() - i);
      const label = date.toLocaleDateString('ar-SA', { weekday: 'short' });
      const key = `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
      days.push({ label, key, sales: 0, count: 0 });
    }
    for (const inv of activeInvoices) {
      const d = toDateObject(inv.createdAt);
      if (!d) continue;
      const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
      const slot = days.find((item) => item.key === key);
      if (slot) {
        slot.sales += inv.total;
        slot.count += 1;
      }
    }
    const maxDaySales = Math.max(100, ...days.map((d) => d.sales));

    return {
      todaySales,
      todayCount: todayInvoices.length,
      totalSales,
      totalInvoicesCount: activeInvoices.length,
      totalExpenses,
      netProfit,
      totalCustomerDebt,
      lowStockProducts,
      days,
      maxDaySales,
    };
  }, [customers, expenses, invoices, products, settings.lowStockThreshold]);

  const isEmpty = products.length === 0 && invoices.length === 0;

  return (
    <div className="space-y-6">
      <PWAInstallButton variant="banner" />

      {/* First-time empty onboarding callout */}
      {isEmpty && !settings.demoSeeded ? (
        <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">
              مرحباً بك في {settings.shopName || 'Abo Mohamed Store'}
            </h2>
            <p className="text-sm text-slate-600 mt-1 max-w-2xl">
              البرنامج يعمل أوفلاين بالكامل على جهازك الآن. ابدأ بإضافة منتجات الموبايلات والإكسسوارات أو حمّل بيانات تجريبية جاهزة لتجربة الفواتير والباركود فوراً.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onSeedDemo}
              disabled={seeding}
              className="px-4 py-2.5 rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
            >
              {seeding ? 'جارٍ التحميل...' : 'تحميل بيانات تجريبية'}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="px-4 py-2.5 rounded-lg bg-white border border-slate-300 text-slate-700 text-sm font-medium hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              إضافة أول منتج
            </button>
          </div>
        </section>
      ) : null}

      {/* Full-width 4-metric KPI strip with hairline dividers */}
      <section className="bg-white border border-slate-200 rounded-xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x sm:divide-x-reverse divide-slate-200">
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">مبيعات اليوم</p>
          <p className="font-mono text-2xl font-semibold text-slate-900 tabular-nums mt-2">
            {formatMoney(stats.todaySales, settings.currency)}
          </p>
          <p className="text-xs text-slate-500 mt-1.5 tabular-nums">
            {formatNumber(stats.todayCount)} فاتورة مسجلة اليوم
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">صافي الربح التقديري</p>
          <p
            className={`font-mono text-2xl font-semibold tabular-nums mt-2 ${
              stats.netProfit >= 0 ? 'text-emerald-700' : 'text-red-700'
            }`}
          >
            {formatMoney(stats.netProfit, settings.currency)}
          </p>
          <p className="text-xs text-slate-500 mt-1.5 tabular-nums">
            المبيعات ناقص التكلفة والمصروفات
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">ديون العملاء (الآجل)</p>
          <p className="font-mono text-2xl font-semibold text-slate-900 tabular-nums mt-2">
            {formatMoney(stats.totalCustomerDebt, settings.currency)}
          </p>
          <p className="text-xs text-slate-500 mt-1.5 tabular-nums">
            إجمالي {formatNumber(customers.length)} عميل مسجل
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">تنبيهات المخزون</p>
          <p
            className={`font-mono text-2xl font-semibold tabular-nums mt-2 ${
              stats.lowStockProducts.length > 0 ? 'text-amber-700' : 'text-slate-900'
            }`}
          >
            {formatNumber(stats.lowStockProducts.length)}
          </p>
          <p className="text-xs text-slate-500 mt-1.5 tabular-nums">
            من أصل {formatNumber(products.length)} منتج في المحل
          </p>
        </div>
      </section>

      {/* Quick Actions row */}
      <section className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => onNavigate('pos')}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 transition-colors cursor-pointer whitespace-nowrap"
        >
          <ShoppingCart className="w-4 h-4" />
          <span>فتح نقطة البيع</span>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('inventory')}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white border border-slate-200 text-slate-700 text-sm font-medium hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>إدارة المنتجات</span>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('maintenance')}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white border border-slate-200 text-slate-700 text-sm font-medium hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
        >
          <Wrench className="w-4 h-4 text-teal-700" />
          <span>الصيانة وقطع الغيار</span>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('suppliers')}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white border border-slate-200 text-slate-700 text-sm font-medium hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
        >
          <FileUp className="w-4 h-4 text-teal-700" />
          <span>فاتورة مورد PDF</span>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('expenses')}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white border border-slate-200 text-slate-700 text-sm font-medium hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
        >
          <Wallet className="w-4 h-4" />
          <span>تسجيل مصروف</span>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('customers')}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white border border-slate-200 text-slate-700 text-sm font-medium hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
        >
          <Users className="w-4 h-4" />
          <span>العملاء والآجل</span>
        </button>
      </section>

      {/* Main 2-column grid: Weekly Sales Chart + Low Stock Alerts */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6 flex flex-col">
          <div className="flex items-center justify-between mb-6 gap-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                مبيعات آخر 7 أيام
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                إجمالي المبيعات المسجلة: {formatMoney(stats.totalSales, settings.currency)} · {formatNumber(stats.totalInvoicesCount)} فاتورة
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('invoices')}
              className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-800 transition-colors cursor-pointer whitespace-nowrap"
            >
              <span>عرض الفواتير</span>
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex-1 flex items-end gap-3 sm:gap-5 min-h-[200px] pt-6 border-b border-slate-200">
            {stats.days.map((day) => {
              const heightPct = day.sales > 0 ? Math.max(8, (day.sales / stats.maxDaySales) * 100) : 2;
              return (
                <div key={day.key} className="flex-1 flex flex-col items-center gap-2 h-full justify-end">
                  <span className="font-mono text-[11px] text-slate-500 tabular-nums h-4">
                    {day.sales > 0 ? formatNumber(Math.round(day.sales)) : ''}
                  </span>
                  <div
                    className={`w-full max-w-[44px] rounded-t-md transition-all ${
                      day.sales > 0 ? 'bg-teal-700 hover:bg-teal-800' : 'bg-slate-100'
                    }`}
                    style={{ height: `${heightPct}%` }}
                    title={`${day.label}: ${formatMoney(day.sales, settings.currency)}`}
                  />
                </div>
              );
            })}
          </div>
          <div className="flex gap-3 sm:gap-5 pt-2.5">
            {stats.days.map((day) => (
              <div key={day.key} className="flex-1 text-center text-xs text-slate-500 truncate">
                {day.label}
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-semibold text-slate-900">
              نواقص المخزون
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="text-xs font-medium text-teal-700 hover:text-teal-800 cursor-pointer whitespace-nowrap"
            >
              تحديث الكل
            </button>
          </div>

          {stats.lowStockProducts.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-8">
              <p className="text-sm font-medium text-slate-700">المخزون في وضع جيد</p>
              <p className="text-xs text-slate-500 mt-1">
                لا توجد منتجات أقل من الحد الأدنى للتنبيه حالياً.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 flex-1">
              {stats.lowStockProducts.slice(0, 6).map((item) => (
                <li key={item.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 truncate">
                      {item.name}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                      الحد الأدنى: {item.minStock} {item.unit}
                    </p>
                  </div>
                  <div className="text-left shrink-0">
                    <span
                      className={`inline-flex items-center gap-1 text-xs font-semibold font-mono tabular-nums ${
                        item.stock === 0 ? 'text-red-700' : 'text-amber-700'
                      }`}
                    >
                      <AlertTriangle className="w-3.5 h-3.5" />
                      <span>
                        {item.stock === 0 ? 'نفد' : `${item.stock} ${item.unit}`}
                      </span>
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* Recent invoices table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="font-display text-base font-semibold text-slate-900">
            أحدث الفواتير
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('invoices')}
            className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-800 cursor-pointer whitespace-nowrap"
          >
            <span>سجل المبيعات</span>
            <ArrowLeft className="w-3.5 h-3.5" />
          </button>
        </div>

        {invoices.length === 0 ? (
          <div className="p-10 text-center">
            <ReceiptText className="w-7 h-7 text-slate-300 mx-auto mb-2" />
            <p className="text-sm font-medium text-slate-700">لا توجد فواتير بعد</p>
            <p className="text-xs text-slate-500 mt-1 mb-4">
              افتح نقطة البيع لإصدار أول فاتورة وسيظهر سجلها هنا مباشرة.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('pos')}
              className="px-4 py-2 rounded-lg bg-teal-700 text-white text-xs font-medium hover:bg-teal-800 transition-colors cursor-pointer"
            >
              إصدار أول فاتورة
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500 text-right">
                  <th className="py-3 px-6">رقم الفاتورة</th>
                  <th className="py-3 px-4">العميل</th>
                  <th className="py-3 px-4">الدفع والحالة</th>
                  <th className="py-3 px-4">التاريخ</th>
                  <th className="py-3 px-4 text-left">الإجمالي</th>
                  <th className="py-3 px-6 text-left">إيصال</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {invoices.slice(0, 6).map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-6 font-mono text-xs font-medium text-slate-900 tabular-nums whitespace-nowrap">
                      {inv.invoiceNumber}
                    </td>
                    <td className="py-3 px-4 text-slate-800 whitespace-nowrap">
                      {inv.customerName}
                    </td>
                    <td className="py-3 px-4 text-xs whitespace-nowrap">
                      <span className="text-slate-600">{PAYMENT_METHOD_LABELS[inv.paymentMethod]}</span>
                      <span className="mx-1.5 text-slate-300">·</span>
                      <span className={`font-medium ${INVOICE_STATUS_TEXT_CLASSES[inv.status]}`}>
                        {INVOICE_STATUS_LABELS[inv.status]}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-500 whitespace-nowrap tabular-nums">
                      {formatDateTime(inv.createdAt)}
                    </td>
                    <td className="py-3 px-4 text-left font-mono font-medium text-slate-900 tabular-nums whitespace-nowrap">
                      {formatMoney(inv.total, settings.currency)}
                    </td>
                    <td className="py-3 px-6 text-left whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onOpenReceipt(inv)}
                        className="text-xs font-medium text-teal-700 hover:text-teal-800 cursor-pointer"
                      >
                        عرض
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

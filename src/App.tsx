import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  Barcode,
  Camera,
  FileUp,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  ReceiptText,
  RefreshCw,
  Settings,
  ShoppingCart,
  Users,
  Wallet,
  Wifi,
  WifiOff,
  Wrench,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';
import { BarcodePrintModal } from './components/BarcodePrintModal';
import { BarcodeScannerModal } from './components/BarcodeScannerModal';
import { BrandLogo } from './components/BrandLogo';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ProductImage } from './components/ProductImage';
import { PWAInstallButton } from './components/PWAInstallButton';
import { ReceiptModal } from './components/ReceiptModal';
import { RepairReceiptModal } from './components/RepairReceiptModal';
import { SignInScreen } from './components/SignInScreen';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { formatMoney } from './lib/format';
import {
  auth,
  formatFriendlyFirestoreError,
  googleProvider,
  testConnection,
} from './lib/firebase';
import {
  ensureLocalStore,
  loadAllLocalData,
  seedDemoStoreData,
} from './lib/storeService';
import { syncWithCloud } from './lib/syncEngine';
import type {
  Customer,
  Expense,
  Invoice,
  NavSection,
  Product,
  RepairTicket,
  StoreSettings,
  SupplierInvoice,
} from './types';
import { CustomersView } from './views/CustomersView';
import { ExpensesView } from './views/ExpensesView';
import { InventoryView } from './views/InventoryView';
import { InvoicesView } from './views/InvoicesView';
import { MaintenanceView } from './views/MaintenanceView';
import { OverviewView } from './views/OverviewView';
import { PosView } from './views/PosView';
import { SettingsView } from './views/SettingsView';
import { SuppliersView } from './views/SuppliersView';

const OFFLINE_MODE_KEY = 'abo_mohamed_offline_mode';

const NAV_ITEMS: Array<{ id: NavSection; label: string; shortLabel: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'نظرة عامة', shortLabel: 'الرئيسية', icon: LayoutDashboard },
  { id: 'pos', label: 'نقطة البيع', shortLabel: 'البيع', icon: ShoppingCart },
  { id: 'inventory', label: 'المنتجات والمخزون', shortLabel: 'المخزون', icon: Package },
  { id: 'maintenance', label: 'الصيانة وقطع الغيار', shortLabel: 'الصيانة', icon: Wrench },
  { id: 'suppliers', label: 'فواتير الموردين PDF', shortLabel: 'الموردين', icon: FileUp },
  { id: 'invoices', label: 'الفواتير والمبيعات', shortLabel: 'الفواتير', icon: ReceiptText },
  { id: 'customers', label: 'العملاء والآجل', shortLabel: 'العملاء', icon: Users },
  { id: 'expenses', label: 'المصروفات', shortLabel: 'المصروفات', icon: Wallet },
  { id: 'settings', label: 'الإعدادات والنسخ', shortLabel: 'الإعدادات', icon: Settings },
];

const SECTION_TITLES: Record<NavSection, string> = {
  overview: 'Abo Mohamed Store',
  pos: 'نقطة البيع السريعة',
  inventory: 'المنتجات والمخزون',
  maintenance: 'الصيانة وقطع الغيار',
  suppliers: 'فواتير الموردين (PDF)',
  invoices: 'الفواتير والمبيعات',
  customers: 'العملاء وحسابات الآجل',
  expenses: 'المصروفات اليومية',
  settings: 'الإعدادات والمزامنة',
};

function ShopWorkspace() {
  const isOnline = useOnlineStatus();
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [offlineEntered, setOfflineEntered] = useState(() => {
    try {
      return localStorage.getItem(OFFLINE_MODE_KEY) === '1';
    } catch {
      return false;
    }
  });

  const [section, setSection] = useState<NavSection>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [loadingData, setLoadingData] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [seeding, setSeeding] = useState(false);

  const [settings, setSettings] = useState<StoreSettings | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [repairs, setRepairs] = useState<RepairTicket[]>([]);
  const [supplierInvoices, setSupplierInvoices] = useState<SupplierInvoice[]>([]);
  const [receiptInvoice, setReceiptInvoice] = useState<Invoice | null>(null);
  const [receiptRepair, setReceiptRepair] = useState<RepairTicket | null>(null);
  const [globalScannerOpen, setGlobalScannerOpen] = useState(false);
  const [scannedProduct, setScannedProduct] = useState<Product | null>(null);
  const [printBarcodeProduct, setPrintBarcodeProduct] = useState<Product | null>(null);

  const showToast = useCallback((type: 'ok' | 'err', text: string) => {
    setToast({ type, text });
    window.setTimeout(() => {
      setToast((curr) => (curr?.text === text ? null : curr));
    }, 3500);
  }, []);

  // Register Service Worker for full offline PWA support
  useEffect(() => {
    registerSW({ immediate: true });
  }, []);

  useEffect(() => {
    if (navigator.onLine) {
      void testConnection();
    }
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    // Guarantee app doesn't stall offline waiting on Firebase Auth
    const timer = window.setTimeout(() => setAuthReady(true), 1200);
    return () => {
      unsub();
      window.clearTimeout(timer);
    };
  }, []);

  const ownerId = user?.uid || 'local';

  const loadLocal = useCallback(async () => {
    setLoadingData(true);
    try {
      await ensureLocalStore(ownerId);
      const snap = await loadAllLocalData();
      setSettings(snap.settings);
      setProducts(snap.products);
      setCustomers(snap.customers);
      setInvoices(snap.invoices);
      setExpenses(snap.expenses);
      setRepairs(snap.repairs);
      setSupplierInvoices(snap.supplierInvoices);
      setPendingCount(snap.pendingCount);
      setLastSyncedAt(snap.lastSyncedAt);
    } catch (error) {
      showToast('err', formatFriendlyFirestoreError(error));
    } finally {
      setLoadingData(false);
    }
  }, [ownerId, showToast]);

  useEffect(() => {
    if (!authReady) return;
    if (!user && !offlineEntered) return;
    void loadLocal();
  }, [authReady, user, offlineEntered, loadLocal]);

  const handleSyncNow = useCallback(async () => {
    if (!user) {
      showToast('err', 'قم بتسجيل الدخول عبر Google لتفعيل المزامنة السحابية.');
      return;
    }
    if (!navigator.onLine) {
      showToast('err', 'لا يوجد اتصال بالإنترنت حالياً. تم حفظ عملك محلياً.');
      return;
    }
    setIsSyncing(true);
    try {
      const result = await syncWithCloud(user.uid);
      await loadLocal();
      showToast(
        'ok',
        `تمت المزامنة بنجاح (رفع ${result.pushed} · تحديث ${result.pulled}).`
      );
    } catch (error) {
      showToast('err', formatFriendlyFirestoreError(error));
    } finally {
      setIsSyncing(false);
    }
  }, [user, loadLocal, showToast]);

  // Auto-sync when device comes back online with pending updates
  useEffect(() => {
    if (isOnline && user && pendingCount > 0 && !isSyncing) {
      void handleSyncNow();
    }
  }, [isOnline, user, pendingCount, isSyncing, handleSyncNow]);

  const handleContinueOffline = () => {
    try {
      localStorage.setItem(OFFLINE_MODE_KEY, '1');
    } catch {
      // Ignore storage error
    }
    setOfflineEntered(true);
  };

  const handleGoogleSignIn = async () => {
    if (!navigator.onLine) {
      showToast('err', 'الاتصال بالإنترنت مطلوب لربط حساب Google.');
      return;
    }
    try {
      await signInWithPopup(auth, googleProvider);
      showToast('ok', 'تم ربط حساب Google — يمكنك المزامنة الآن.');
    } catch {
      showToast('err', 'تعذّر إتمام تسجيل الدخول.');
    }
  };

  const handleSeedDemo = async () => {
    if (!settings || settings.demoSeeded) return;
    setSeeding(true);
    try {
      await seedDemoStoreData(ownerId, settings.nextInvoiceNumber || 1001);
      await loadLocal();
      showToast('ok', 'تم تحميل البيانات التجريبية لـ Abo Mohamed Store.');
    } catch (error) {
      showToast('err', formatFriendlyFirestoreError(error));
    } finally {
      setSeeding(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
  };

  const navigate = (next: NavSection) => {
    setSection(next);
    setMobileMenuOpen(false);
  };

  const handleGlobalScan = useCallback(
    (code: string) => {
      setGlobalScannerOpen(false);
      const q = code.trim().toLowerCase();
      const matchedRepair = repairs.find(
        (r) =>
          r.ticketNumber.toLowerCase() === q ||
          (r.imei && r.imei.toLowerCase() === q)
      );
      if (matchedRepair) {
        setReceiptRepair(matchedRepair);
        showToast('ok', `تم فتح تذكرة الصيانة ${matchedRepair.ticketNumber}`);
        return;
      }
      const matchedInvoice = invoices.find(
        (inv) => inv.invoiceNumber.toLowerCase() === q
      );
      if (matchedInvoice) {
        setReceiptInvoice(matchedInvoice);
        showToast('ok', `تم فتح الفاتورة ${matchedInvoice.invoiceNumber}`);
        return;
      }
      const matchedProduct = products.find(
        (p) => p.sku.toLowerCase() === q
      );
      if (matchedProduct) {
        setScannedProduct(matchedProduct);
        return;
      }
      showToast('err', `لا يوجد منتج أو فاتورة أو صيانة بالباركود: ${code}`);
    },
    [invoices, products, repairs, showToast]
  );

  if (!authReady && !offlineEntered) {
    return (
      <div dir="rtl" className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-3">
        <BrandLogo size={42} />
        <p className="font-display text-sm font-semibold text-slate-900" dir="ltr">
          Abo Mohamed Store
        </p>
        <p className="text-xs text-slate-500">جارٍ التشغيل...</p>
      </div>
    );
  }

  if (!user && !offlineEntered) {
    return <SignInScreen onContinueOffline={handleContinueOffline} />;
  }

  const lowStockCount = settings
    ? products.filter((p) => p.stock <= (p.minStock || settings.lowStockThreshold)).length
    : 0;

  return (
    <div dir="rtl" className="min-h-screen bg-slate-50 flex pb-16 lg:pb-0">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 bg-white border-l border-slate-200 sticky top-0 h-screen">
        <div className="px-5 h-16 border-b border-slate-200 flex items-center gap-2.5 shrink-0">
          <BrandLogo size={32} />
          <span
            className="font-display text-[15px] font-bold text-slate-900 truncate"
            dir="ltr"
          >
            Abo Mohamed Store
          </span>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-teal-50 text-teal-800'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className="w-[18px] h-[18px] shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'inventory' && lowStockCount > 0 ? (
                  <span className="font-mono text-xs text-amber-700 tabular-nums">
                    {lowStockCount}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-2.5 shrink-0">
          <PWAInstallButton variant="compact" />
          <div className="flex items-center justify-between text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              {isOnline ? (
                <>
                  <Wifi className="w-3.5 h-3.5 text-emerald-700" />
                  <span className="text-emerald-800 font-medium">أونلاين</span>
                </>
              ) : (
                <>
                  <WifiOff className="w-3.5 h-3.5 text-amber-700" />
                  <span className="text-amber-800 font-medium">أوفلاين</span>
                </>
              )}
            </span>
            {pendingCount > 0 ? (
              <span className="font-mono text-[11px] text-amber-700 tabular-nums">
                {pendingCount} معلق
              </span>
            ) : null}
          </div>

          {user ? (
            <button
              type="button"
              onClick={handleSignOut}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-slate-600 hover:text-red-700 hover:bg-red-50 transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>تسجيل الخروج</span>
            </button>
          ) : null}
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] bg-white h-full border-l border-slate-200 flex flex-col">
            <div className="px-4 h-16 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2 min-w-0">
                <BrandLogo size={28} />
                <span className="font-display text-sm font-bold text-slate-900 truncate" dir="ltr">
                  Abo Mohamed Store
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="إغلاق القائمة"
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.id)}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-teal-50 text-teal-800'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="w-[18px] h-[18px] shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-200">
              <PWAInstallButton variant="compact" />
            </div>
          </aside>
        </div>
      ) : null}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur border-b border-slate-200 px-3 sm:px-6 lg:px-8 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="القائمة"
              className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1
              className="font-display text-sm sm:text-lg font-semibold text-slate-900 truncate"
              dir={section === 'overview' ? 'ltr' : 'rtl'}
            >
              {SECTION_TITLES[section]}
            </h1>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Global Camera Barcode Scanner button */}
            <button
              type="button"
              onClick={() => setGlobalScannerOpen(true)}
              title="فتح كاميرا الباركود"
              aria-label="مسح باركود بالكاميرا"
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Camera className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">كاميرا باركود</span>
            </button>

            {/* Online/Offline & Sync button */}
            <button
              type="button"
              onClick={() => (user ? void handleSyncNow() : navigate('settings'))}
              disabled={isSyncing}
              title={isOnline ? 'مزامنة البيانات مع السحابة' : 'أوفلاين — البيانات محفوظة محلياً'}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
            >
              {isSyncing ? (
                <RefreshCw className="w-3.5 h-3.5 text-teal-700 animate-spin" />
              ) : isOnline ? (
                <Wifi className="w-3.5 h-3.5 text-emerald-700" />
              ) : (
                <WifiOff className="w-3.5 h-3.5 text-amber-700" />
              )}
              <span className="hidden sm:inline">
                {isSyncing ? 'مزامنة...' : isOnline ? 'مزامنة' : 'أوفلاين'}
              </span>
              {pendingCount > 0 ? (
                <span className="font-mono text-[11px] text-amber-700 tabular-nums">
                  ({pendingCount})
                </span>
              ) : null}
            </button>

            {section !== 'pos' ? (
              <button
                type="button"
                onClick={() => navigate('pos')}
                className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-lg bg-teal-700 text-white text-xs sm:text-sm font-medium hover:bg-teal-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <ShoppingCart className="w-4 h-4" />
                <span>فاتورة</span>
              </button>
            ) : null}
          </div>
        </header>

        <main className="flex-1 p-3.5 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {toast ? (
            <div
              className={`mb-4 px-4 py-2.5 rounded-xl border text-xs sm:text-sm flex items-center justify-between gap-3 ${
                toast.type === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-red-50 border-red-200 text-red-700'
              }`}
            >
              <span>{toast.text}</span>
              <button
                type="button"
                onClick={() => setToast(null)}
                className="text-current opacity-70 hover:opacity-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ) : null}

          {loadingData && !settings ? (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              {[1, 2, 3, 4].map((n) => (
                <div
                  key={n}
                  className="h-28 bg-white border border-slate-200 rounded-xl animate-pulse"
                />
              ))}
            </div>
          ) : settings ? (
            <>
              {section === 'overview' ? (
                <OverviewView
                  settings={settings}
                  products={products}
                  customers={customers}
                  invoices={invoices}
                  expenses={expenses}
                  seeding={seeding}
                  onSeedDemo={handleSeedDemo}
                  onNavigate={navigate}
                  onOpenReceipt={setReceiptInvoice}
                />
              ) : null}

              {section === 'pos' ? (
                <PosView
                  ownerId={ownerId}
                  settings={settings}
                  products={products}
                  customers={customers}
                  onCheckoutSuccess={async (invoice) => {
                    setReceiptInvoice(invoice);
                    await loadLocal();
                  }}
                  onNavigateInventory={() => navigate('inventory')}
                />
              ) : null}

              {section === 'inventory' ? (
                <InventoryView
                  ownerId={ownerId}
                  settings={settings}
                  products={products}
                  onRefresh={loadLocal}
                />
              ) : null}

              {section === 'maintenance' ? (
                <MaintenanceView
                  ownerId={ownerId}
                  settings={settings}
                  repairs={repairs}
                  products={products}
                  onRefresh={loadLocal}
                  onOpenReceipt={setReceiptRepair}
                />
              ) : null}

              {section === 'suppliers' ? (
                <SuppliersView
                  ownerId={ownerId}
                  settings={settings}
                  products={products}
                  supplierInvoices={supplierInvoices}
                  onRefresh={loadLocal}
                />
              ) : null}

              {section === 'invoices' ? (
                <InvoicesView
                  ownerId={ownerId}
                  settings={settings}
                  invoices={invoices}
                  products={products}
                  customers={customers}
                  onRefresh={loadLocal}
                  onOpenReceipt={setReceiptInvoice}
                />
              ) : null}

              {section === 'customers' ? (
                <CustomersView
                  ownerId={ownerId}
                  settings={settings}
                  customers={customers}
                  onRefresh={loadLocal}
                />
              ) : null}

              {section === 'expenses' ? (
                <ExpensesView
                  ownerId={ownerId}
                  settings={settings}
                  expenses={expenses}
                  onRefresh={loadLocal}
                />
              ) : null}

              {section === 'settings' ? (
                <SettingsView
                  ownerId={ownerId}
                  userEmail={user?.email || null}
                  isOnline={isOnline}
                  isSyncing={isSyncing}
                  pendingCount={pendingCount}
                  lastSyncedAt={lastSyncedAt}
                  settings={settings}
                  products={products}
                  customers={customers}
                  invoices={invoices}
                  seeding={seeding}
                  onSeedDemo={handleSeedDemo}
                  onSyncNow={handleSyncNow}
                  onGoogleSignIn={handleGoogleSignIn}
                  onSettingsUpdated={loadLocal}
                  onSignOut={handleSignOut}
                />
              ) : null}
            </>
          ) : null}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="التنقل السريع"
        className="lg:hidden fixed inset-x-0 bottom-0 z-40 h-16 bg-white border-t border-slate-200 grid grid-cols-5 items-center"
      >
        {NAV_ITEMS.slice(0, 4).map((item) => {
          const Icon = item.icon;
          const active = section === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => navigate(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 h-full text-[11px] font-medium cursor-pointer ${
                active ? 'text-teal-700' : 'text-slate-500'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="truncate">{item.shortLabel}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          className="flex flex-col items-center justify-center gap-0.5 h-full text-[11px] font-medium text-slate-500 cursor-pointer"
        >
          <Menu className="w-5 h-5" />
          <span>المزيد</span>
        </button>
      </nav>

      {receiptInvoice && settings ? (
        <ReceiptModal
          invoice={receiptInvoice}
          settings={settings}
          onClose={() => setReceiptInvoice(null)}
        />
      ) : null}

      {receiptRepair && settings ? (
        <RepairReceiptModal
          ticket={receiptRepair}
          settings={settings}
          onClose={() => setReceiptRepair(null)}
        />
      ) : null}

      {globalScannerOpen ? (
        <BarcodeScannerModal
          title="مسح باركود منتج أو فاتورة"
          onScan={handleGlobalScan}
          onClose={() => setGlobalScannerOpen(false)}
        />
      ) : null}

      {scannedProduct && settings ? (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-sm overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
              <span className="font-display text-sm font-semibold text-slate-900">
                تفاصيل المنتج الممسوح
              </span>
              <button
                type="button"
                onClick={() => setScannedProduct(null)}
                className="p-1 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 flex gap-3.5 items-center">
              <div className="w-20 h-20 rounded-lg overflow-hidden border border-slate-200 bg-slate-100 shrink-0">
                <ProductImage
                  src={scannedProduct.imageUrl}
                  alt={scannedProduct.name}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="min-w-0 space-y-1">
                <p className="text-sm font-semibold text-slate-900 leading-snug">
                  {scannedProduct.name}
                </p>
                <p className="text-[11px] font-mono text-slate-500 tabular-nums" dir="ltr">
                  {scannedProduct.sku}
                </p>
                <p className="text-sm font-mono font-bold text-teal-800 tabular-nums">
                  {formatMoney(scannedProduct.price, settings.currency)}
                </p>
                <p
                  className={`text-xs font-medium tabular-nums ${
                    scannedProduct.stock === 0 ? 'text-red-700' : 'text-emerald-700'
                  }`}
                >
                  المتاح بالمخزون: {scannedProduct.stock} {scannedProduct.unit}
                </p>
              </div>
            </div>
            <div className="flex gap-2 p-4 pt-2">
              <button
                type="button"
                onClick={() => {
                  setPrintBarcodeProduct(scannedProduct);
                  setScannedProduct(null);
                }}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <Barcode className="w-4 h-4" />
                <span>طباعة باركود</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setScannedProduct(null);
                  navigate('pos');
                }}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-lg bg-teal-700 text-white text-xs font-medium hover:bg-teal-800 cursor-pointer"
              >
                <ShoppingCart className="w-4 h-4" />
                <span>نقطة البيع</span>
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {printBarcodeProduct && settings ? (
        <BarcodePrintModal
          product={printBarcodeProduct}
          settings={settings}
          onClose={() => setPrintBarcodeProduct(null)}
        />
      ) : null}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ShopWorkspace />
    </ErrorBoundary>
  );
}

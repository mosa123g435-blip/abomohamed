import { ArrowLeft, WifiOff } from 'lucide-react';
import { useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { BrandLogo } from './BrandLogo';
import { PWAInstallButton } from './PWAInstallButton';
import { auth, googleProvider } from '../lib/firebase';

interface SignInScreenProps {
  onContinueOffline: () => void;
}

export function SignInScreen({ onContinueOffline }: SignInScreenProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSignIn = async () => {
    if (!navigator.onLine) {
      setError('لا يوجد اتصال بالإنترنت حالياً. يمكنك الدخول للعمل أوفلاين والمزامنة لاحقاً.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      console.error('Google sign-in failed:', err);
      setError('تعذّر تسجيل الدخول عبر Google. يمكنك الدخول للعمل أوفلاين الآن.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div dir="rtl" className="min-h-screen bg-slate-50 flex flex-col">
      <header className="w-full max-w-6xl mx-auto px-5 sm:px-6 py-4 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
          <BrandLogo size={34} />
          <span className="font-display text-lg sm:text-xl font-bold text-slate-900 tracking-tight" dir="ltr">
            Abo Mohamed Store
          </span>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <PWAInstallButton variant="header" />
          <button
            type="button"
            onClick={handleSignIn}
            disabled={loading}
            className="hidden sm:inline-flex px-4 py-2 rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {loading ? 'جارٍ الدخول...' : 'دخول Google'}
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-5 sm:px-6 py-6 lg:py-12 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-14 items-stretch">
        <section className="lg:col-span-5 flex flex-col justify-center">
          <p className="text-sm font-medium text-teal-700 mb-3">
            نظام إدارة الموبايلات والإكسسوارات
          </p>
          <h1 className="font-display text-3xl sm:text-4xl lg:text-[2.5rem] font-bold text-slate-900 leading-[1.28] mb-4 [text-wrap:balance]">
            إدارة محلك بسرعة حتى بدون إنترنت
          </h1>
          <p className="text-sm sm:text-base text-slate-600 leading-relaxed mb-7 max-w-md">
            برنامج <strong>Abo Mohamed Store</strong> يعمل أوفلاين بالكامل بحفظ محلي سريع للصور والفواتير، مع قارئ وطباعة باركود، ومزامنة سحابية فورية عند توفر الإنترنت.
          </p>

          {error ? (
            <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs leading-relaxed">
              {error}
            </div>
          ) : null}

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 mb-8">
            <button
              type="button"
              onClick={onContinueOffline}
              className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 transition-colors cursor-pointer whitespace-nowrap"
            >
              <WifiOff className="w-4 h-4" />
              <span>ابدأ العمل الآن (أوفلاين)</span>
              <ArrowLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleSignIn}
              disabled={loading}
              className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-white border border-slate-300 text-slate-800 text-sm font-medium hover:bg-slate-100 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
            >
              <span>{loading ? 'جارٍ الاتصال...' : 'دخول للمزامنة (Google)'}</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-x-6 gap-y-4 pt-6 border-t border-slate-200 text-sm">
            <div>
              <p className="font-semibold text-slate-900">يعمل بدون إنترنت</p>
              <p className="text-xs text-slate-500 mt-0.5">حفظ محلي فوري عبر IndexedDB</p>
            </div>
            <div>
              <p className="font-semibold text-slate-900">باركود بالكاميرا</p>
              <p className="text-xs text-slate-500 mt-0.5">مسح فوري وتوليد وطباعة ملصقات</p>
            </div>
            <div>
              <p className="font-semibold text-slate-900">صور مضغوطة</p>
              <p className="text-xs text-slate-500 mt-0.5">رفع وتصوير مع ضغط تلقائي سريع</p>
            </div>
            <div>
              <p className="font-semibold text-slate-900">تثبيت على الموبايل</p>
              <p className="text-xs text-slate-500 mt-0.5">كتطبيق مستقل يعمل أوفلاين (PWA)</p>
            </div>
          </div>
        </section>

        <section className="lg:col-span-7 flex">
          <div className="relative w-full min-h-[260px] lg:min-h-[460px] rounded-xl overflow-hidden bg-slate-200 border border-slate-200">
            <img
              src="/src/assets/images/hero_mobile_store_clean_1798057900062.jpg"
              alt="تصميم متجر موبايلات وإكسسوارات Abo Mohamed Store"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-slate-950/75 via-slate-950/30 to-transparent flex items-end p-5 sm:p-6">
              <div className="text-white">
                <p className="text-sm font-semibold" dir="ltr">
                  Abo Mohamed Store
                </p>
                <p className="text-xs text-slate-200 mt-0.5">
                  كل بيانات محلك وصور منتجاتك محفوظة على جهازك ومحمية سحابياً عند المزامنة
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}

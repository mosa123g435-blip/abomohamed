import { Download, Smartphone, X } from 'lucide-react';
import { useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'banner' | 'compact';
}

export function PWAInstallButton({ variant = 'header' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  if (isInstalled || dismissed) return null;

  const canShowPrompt = isInstallable || isIOS;
  if (!canShowPrompt) return null;

  const handleClick = async () => {
    if (isInstallable) {
      await install();
    } else if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  return (
    <>
      {variant === 'banner' ? (
        <div className="bg-teal-50 border border-teal-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <Smartphone className="w-5 h-5 text-teal-700 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-teal-950">
                ثبّت Abo Mohamed Store على موبايلك
              </p>
              <p className="text-xs text-teal-800 mt-0.5">
                يعمل كتطبيق مستقل على الشاشة الرئيسية ويشتغل بسرعة حتى بدون إنترنت.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleClick()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-700 text-white text-xs font-medium hover:bg-teal-800 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>تثبيت التطبيق</span>
            </button>
            <button
              type="button"
              onClick={() => setDismissed(true)}
              aria-label="إخفاء"
              className="p-2 rounded-lg text-teal-700 hover:bg-teal-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => void handleClick()}
          className={
            variant === 'compact'
              ? 'w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-teal-50 border border-teal-200 text-teal-800 text-xs font-medium hover:bg-teal-100 cursor-pointer whitespace-nowrap'
              : 'inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-teal-200 bg-teal-50 text-teal-800 text-xs font-medium hover:bg-teal-100 cursor-pointer whitespace-nowrap shrink-0'
          }
        >
          <Download className="w-3.5 h-3.5" />
          <span>تثبيت</span>
        </button>
      )}

      {showIOSGuide ? (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h3 className="font-display text-base font-semibold text-slate-900">
              تثبيت Abo Mohamed Store على آيفون / آيباد
            </h3>
            <ol className="text-sm text-slate-600 space-y-2 list-decimal list-inside leading-relaxed">
              <li>اضغط على زر <strong>المشاركة (Share)</strong> أسفل متصفح Safari.</li>
              <li>اختر <strong>إضافة إلى الشاشة الرئيسية (Add to Home Screen)</strong>.</li>
              <li>اضغط <strong>إضافة (Add)</strong> ليظهر التطبيق بأيقونته ويعمل بدون إنترنت.</li>
            </ol>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="w-full py-2.5 rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 cursor-pointer"
            >
              فهمت
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}

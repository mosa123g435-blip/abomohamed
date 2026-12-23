import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import {
  Camera,
  Flashlight,
  Image as ImageIcon,
  RefreshCw,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState } from 'react';

interface BarcodeScannerModalProps {
  title?: string;
  onScan: (code: string) => void;
  onClose: () => void;
}

const SUPPORTED_FORMATS = [
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.UPC_E,
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.CODE_39,
  Html5QrcodeSupportedFormats.CODE_93,
  Html5QrcodeSupportedFormats.ITF,
  Html5QrcodeSupportedFormats.QR_CODE,
];

function playScanBeep() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 1480;
    gain.gain.value = 0.08;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.09);
  } catch {
    // Audio playback may be blocked
  }
}

export function BarcodeScannerModal({
  title = 'مسح الباركود بالكاميرا',
  onScan,
  onClose,
}: BarcodeScannerModalProps) {
  const reactId = useId().replace(/:/g, '');
  const containerId = `barcode-reader-${reactId}`;
  const fileContainerId = `barcode-file-reader-${reactId}`;
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const handledRef = useRef(false);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [torchOn, setTorchOn] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scanningFile, setScanningFile] = useState(false);
  const [manualCode, setManualCode] = useState('');

  const completeScan = useCallback(
    (code: string) => {
      if (handledRef.current) return;
      handledRef.current = true;
      playScanBeep();
      try {
        if (navigator.vibrate) navigator.vibrate(70);
      } catch {
        // Ignore
      }
      const instance = scannerRef.current;
      if (instance?.isScanning) {
        void instance.stop().finally(() => onScan(code));
      } else {
        onScan(code);
      }
    },
    [onScan]
  );

  useEffect(() => {
    let active = true;
    setError(null);
    setTorchOn(false);
    setTorchSupported(false);

    const scanner = new Html5Qrcode(containerId, {
      formatsToSupport: SUPPORTED_FORMATS,
      experimentalFeatures: {
        useBarCodeDetectorIfSupported: true,
      },
      verbose: false,
    });
    scannerRef.current = scanner;

    scanner
      .start(
        { facingMode },
        {
          fps: 12,
          qrbox: { width: 260, height: 150 },
        },
        (decodedText) => {
          if (!active) return;
          completeScan(decodedText.trim());
        },
        () => {
          // Ignore per-frame decode misses
        }
      )
      .then(() => {
        if (!active) {
          if (scanner.isScanning) {
            void scanner.stop().catch(() => {});
          }
          return;
        }
        try {
          const caps = scanner.getRunningTrackCameraCapabilities();
          setTorchSupported(Boolean(caps?.torchFeature?.()?.isSupported()));
        } catch {
          setTorchSupported(false);
        }
      })
      .catch(() => {
        if (active) {
          setError(
            'تعذّر تشغيل الكاميرا مباشرة. تأكد من منح صلاحية الكاميرا، أو استخدم زر "قراءة من صورة"، أو أدخل الباركود يدوياً.'
          );
        }
      });

    return () => {
      active = false;
      if (scanner.isScanning) {
        void scanner.stop().catch(() => {});
      }
    };
  }, [containerId, facingMode, completeScan]);

  const toggleTorch = async () => {
    const scanner = scannerRef.current;
    if (!scanner) return;
    try {
      const next = !torchOn;
      await scanner.applyVideoConstraints({
        // @ts-expect-error torch constraint supported on mobile Chromium
        advanced: [{ torch: next }],
      });
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
    }
  };

  const handleScanFromFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setScanningFile(true);
    setError(null);
    let tempScanner: Html5Qrcode | null = null;
    try {
      tempScanner = new Html5Qrcode(fileContainerId, {
        formatsToSupport: SUPPORTED_FORMATS,
        verbose: false,
      });
      const result = await tempScanner.scanFile(file, false);
      completeScan(result.trim());
    } catch {
      setError('لم يتم العثور على باركود واضح في الصورة. جرّب صورة أقرب وأكثر إضاءة.');
    } finally {
      try {
        tempScanner?.clear();
      } catch {
        // Ignore cleanup error
      }
      setScanningFile(false);
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualCode.trim()) return;
    completeScan(manualCode.trim());
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/70 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md overflow-hidden flex flex-col max-h-[92vh]">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200">
          <div className="flex items-center gap-2">
            <Camera className="w-4 h-4 text-teal-700" />
            <h2 className="font-display text-base font-semibold text-slate-900">{title}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 space-y-3.5 overflow-y-auto">
          <div className="rounded-xl overflow-hidden bg-slate-900 aspect-[4/3] relative flex items-center justify-center">
            <div id={containerId} className="w-full h-full" />
            {error ? (
              <p className="absolute inset-0 bg-slate-900/92 text-white text-xs p-5 flex items-center justify-center text-center leading-relaxed">
                {error}
              </p>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() =>
                setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'))
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-medium cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>تبديل الكاميرا</span>
            </button>

            {torchSupported ? (
              <button
                type="button"
                onClick={() => void toggleTorch()}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                  torchOn
                    ? 'bg-amber-500 text-white'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-800'
                }`}
              >
                <Flashlight className="w-3.5 h-3.5" />
                <span>{torchOn ? 'إطفاء الفلاش' : 'تشغيل الفلاش'}</span>
              </button>
            ) : null}

            <button
              type="button"
              disabled={scanningFile}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-50 border border-teal-200 hover:bg-teal-100 text-teal-800 text-xs font-medium cursor-pointer"
            >
              <ImageIcon className="w-3.5 h-3.5" />
              <span>{scanningFile ? 'جارٍ القراءة...' : 'قراءة من صورة'}</span>
            </button>
            <div id={fileContainerId} className="hidden" />
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => void handleScanFromFile(e)}
            />
          </div>

          <p className="text-[11px] text-slate-500 text-center">
            يدعم باركود المنتجات (EAN-13 / Code-128 / UPC / QR) — وجّه الكاميرا أو التقط صورة واضحة.
          </p>

          <form onSubmit={handleManualSubmit} className="flex gap-2 pt-2 border-t border-slate-100">
            <input
              type="text"
              dir="ltr"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder="أو أدخل رقم الباركود يدوياً..."
              className="flex-1 px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-teal-700 text-white text-xs font-medium hover:bg-teal-800 cursor-pointer whitespace-nowrap"
            >
              تطبيق
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

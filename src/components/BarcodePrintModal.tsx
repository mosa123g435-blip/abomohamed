import { Printer, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { encodeCode128B } from '../lib/barcode';
import { formatMoney } from '../lib/format';
import type { Product, StoreSettings } from '../types';

interface BarcodePrintModalProps {
  product: Product;
  settings: StoreSettings;
  onClose: () => void;
}

export function BarcodePrintModal({
  product,
  settings,
  onClose,
}: BarcodePrintModalProps) {
  const [copies, setCopies] = useState(1);
  const encoded = useMemo(() => encodeCode128B(product.sku), [product.sku]);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md overflow-hidden flex flex-col max-h-[92vh]">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200">
          <h2 className="font-display text-base font-semibold text-slate-900">
            طباعة ملصق باركود
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 bg-slate-50">
          <div className="flex items-center justify-between bg-white border border-slate-200 rounded-lg px-4 py-2.5 text-sm">
            <label className="text-slate-700 font-medium">عدد النسخ</label>
            <input
              type="number"
              min={1}
              max={40}
              value={copies}
              onChange={(e) => setCopies(Math.max(1, Math.min(40, Number(e.target.value) || 1)))}
              className="w-20 px-2.5 py-1 text-center font-mono tabular-nums border border-slate-200 rounded-md"
            />
          </div>

          <div id="printable-receipt" className="space-y-3">
            {Array.from({ length: copies }).map((_, idx) => (
              <div
                key={idx}
                className="bg-white border border-dashed border-slate-300 rounded-lg p-4 text-center break-inside-avoid"
              >
                <p className="text-[11px] font-bold tracking-wide text-slate-700">
                  {settings.shopName || 'Abo Mohamed Store'}
                </p>
                <p className="text-xs font-semibold text-slate-900 mt-0.5 truncate">
                  {product.name}
                </p>
                <div className="my-2 flex justify-center">
                  <svg
                    viewBox={`0 0 ${encoded.width} 56`}
                    className="w-full max-w-[240px] h-14"
                    role="img"
                    aria-label={`Barcode ${product.sku}`}
                  >
                    <rect x="0" y="0" width={encoded.width} height="56" fill="#FFFFFF" />
                    {encoded.bars.map((bar, bIdx) => (
                      <rect
                        key={bIdx}
                        x={bar.x}
                        y={2}
                        width={bar.w}
                        height={52}
                        fill="#0F172A"
                      />
                    ))}
                  </svg>
                </div>
                <div className="flex items-center justify-between text-xs px-2">
                  <span className="font-mono font-semibold text-slate-900 tabular-nums" dir="ltr">
                    {product.sku}
                  </span>
                  <span className="font-mono font-bold text-teal-800 tabular-nums">
                    {formatMoney(product.price, settings.currency)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 px-5 py-3.5 border-t border-slate-200 bg-white">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
          >
            إغلاق
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>طباعة الباركود</span>
          </button>
        </div>
      </div>
    </div>
  );
}

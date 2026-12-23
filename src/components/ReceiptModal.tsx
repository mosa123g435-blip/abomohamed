import { Printer, X } from 'lucide-react';
import { useMemo } from 'react';
import { encodeCode128B } from '../lib/barcode';
import type { Invoice, StoreSettings } from '../types';
import {
  formatDateTime,
  formatMoney,
  INVOICE_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
} from '../lib/format';

interface ReceiptModalProps {
  invoice: Invoice;
  settings: StoreSettings;
  onClose: () => void;
}

export function ReceiptModal({ invoice, settings, onClose }: ReceiptModalProps) {
  const remaining = Math.max(0, invoice.total - invoice.paidAmount);
  const receiptBarcode = useMemo(
    () => encodeCode128B(invoice.invoiceNumber),
    [invoice.invoiceNumber]
  );

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md max-h-[92vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">
            إيصال الفاتورة {invoice.invoiceNumber}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="overflow-y-auto p-6 bg-slate-50 flex-1">
          <div
            id="printable-receipt"
            className="bg-white border border-slate-200 rounded-lg p-5 text-slate-900 text-sm"
          >
            <div className="text-center pb-4 border-b border-dashed border-slate-300">
              <h3 className="text-lg font-bold text-slate-900" dir="ltr">
                {settings.shopName || 'Abo Mohamed Store'}
              </h3>
              {settings.address ? (
                <p className="text-xs text-slate-600 mt-1">{settings.address}</p>
              ) : null}
              {settings.phone ? (
                <p className="text-xs text-slate-600 font-mono tabular-nums mt-0.5" dir="ltr">
                  {settings.phone}
                </p>
              ) : null}
            </div>

            <div className="py-3 border-b border-dashed border-slate-300 space-y-1 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">رقم الفاتورة</span>
                <span className="font-mono font-medium tabular-nums">{invoice.invoiceNumber}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">التاريخ</span>
                <span className="tabular-nums">{formatDateTime(invoice.createdAt)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">العميل</span>
                <span className="font-medium">{invoice.customerName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">طريقة الدفع</span>
                <span>
                  {PAYMENT_METHOD_LABELS[invoice.paymentMethod]} · {INVOICE_STATUS_LABELS[invoice.status]}
                </span>
              </div>
            </div>

            <div className="py-3 border-b border-dashed border-slate-300">
              <div className="grid grid-cols-12 text-xs text-slate-500 pb-2 font-medium">
                <span className="col-span-6">الصنف</span>
                <span className="col-span-2 text-center">الكمية</span>
                <span className="col-span-4 text-left">الإجمالي</span>
              </div>
              <div className="space-y-2">
                {invoice.items.map((item, idx) => (
                  <div key={`${item.productId}-${idx}`} className="grid grid-cols-12 text-xs items-start">
                    <div className="col-span-6">
                      <p className="font-medium text-slate-900">{item.name}</p>
                      <p className="text-slate-500 font-mono tabular-nums">
                        {formatMoney(item.price, settings.currency)}
                      </p>
                    </div>
                    <span className="col-span-2 text-center font-mono tabular-nums">
                      {item.quantity}
                    </span>
                    <span className="col-span-4 text-left font-mono font-medium tabular-nums">
                      {formatMoney(item.total, settings.currency)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="py-3 space-y-1.5 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>المجموع الفرعي</span>
                <span className="font-mono tabular-nums">
                  {formatMoney(invoice.subtotal, settings.currency)}
                </span>
              </div>
              {invoice.discount > 0 ? (
                <div className="flex justify-between text-slate-600">
                  <span>الخصم</span>
                  <span className="font-mono tabular-nums">
                    - {formatMoney(invoice.discount, settings.currency)}
                  </span>
                </div>
              ) : null}
              {invoice.taxAmount > 0 ? (
                <div className="flex justify-between text-slate-600">
                  <span>الضريبة</span>
                  <span className="font-mono tabular-nums">
                    {formatMoney(invoice.taxAmount, settings.currency)}
                  </span>
                </div>
              ) : null}
              <div className="flex justify-between text-base font-bold text-slate-900 pt-2 border-t border-slate-200">
                <span>الإجمالي النهائي</span>
                <span className="font-mono tabular-nums">
                  {formatMoney(invoice.total, settings.currency)}
                </span>
              </div>
              <div className="flex justify-between text-slate-600 pt-1">
                <span>المدفوع</span>
                <span className="font-mono tabular-nums">
                  {formatMoney(invoice.paidAmount, settings.currency)}
                </span>
              </div>
              {remaining > 0 ? (
                <div className="flex justify-between text-amber-700 font-medium">
                  <span>المتبقي (آجل)</span>
                  <span className="font-mono tabular-nums">
                    {formatMoney(remaining, settings.currency)}
                  </span>
                </div>
              ) : null}
            </div>

            {invoice.notes ? (
              <p className="text-xs text-slate-500 pt-2 border-t border-dashed border-slate-300">
                ملاحظة: {invoice.notes}
              </p>
            ) : null}

            {settings.receiptFooter ? (
              <p className="text-center text-xs text-slate-500 pt-4 mt-2 border-t border-dashed border-slate-300">
                {settings.receiptFooter}
              </p>
            ) : null}

            <div className="pt-3 flex flex-col items-center">
              <svg
                viewBox={`0 0 ${receiptBarcode.width} 44`}
                className="w-full max-w-[200px] h-11"
                role="img"
                aria-label={`Barcode ${invoice.invoiceNumber}`}
              >
                <rect x="0" y="0" width={receiptBarcode.width} height="44" fill="#FFFFFF" />
                {receiptBarcode.bars.map((bar, bIdx) => (
                  <rect
                    key={bIdx}
                    x={bar.x}
                    y={2}
                    width={bar.w}
                    height={40}
                    fill="#0F172A"
                  />
                ))}
              </svg>
              <span className="font-mono text-[10px] text-slate-500 mt-0.5 tabular-nums" dir="ltr">
                {invoice.invoiceNumber}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 px-5 py-3.5 border-t border-slate-200 bg-white">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            إغلاق
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-4 h-4" />
            <span>طباعة الإيصال</span>
          </button>
        </div>
      </div>
    </div>
  );
}

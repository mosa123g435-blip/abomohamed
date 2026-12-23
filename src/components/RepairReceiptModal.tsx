import { Printer, X } from 'lucide-react';
import { useMemo } from 'react';
import { encodeCode128B } from '../lib/barcode';
import {
  formatDateTime,
  formatMoney,
  REPAIR_STATUS_LABELS,
} from '../lib/format';
import type { RepairTicket, StoreSettings } from '../types';

interface RepairReceiptModalProps {
  ticket: RepairTicket;
  settings: StoreSettings;
  onClose: () => void;
}

export function RepairReceiptModal({
  ticket,
  settings,
  onClose,
}: RepairReceiptModalProps) {
  const remaining = Math.max(0, ticket.totalPrice - ticket.paidAmount);
  const barcode = useMemo(
    () => encodeCode128B(ticket.ticketNumber),
    [ticket.ticketNumber]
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
            إيصال صيانة {ticket.ticketNumber}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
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
              <p className="text-xs font-medium text-teal-800 mt-0.5">
                قسم الصيانة وقطع الغيار
              </p>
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
                <span className="text-slate-500">رقم التذكرة</span>
                <span className="font-mono font-semibold tabular-nums">{ticket.ticketNumber}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">الحالة</span>
                <span className="font-medium">{REPAIR_STATUS_LABELS[ticket.status]}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">تاريخ الاستلام</span>
                <span className="tabular-nums">{formatDateTime(ticket.createdAt)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">العميل</span>
                <span className="font-medium">{ticket.customerName}</span>
              </div>
              {ticket.customerPhone ? (
                <div className="flex justify-between">
                  <span className="text-slate-500">الهاتف</span>
                  <span className="font-mono tabular-nums" dir="ltr">{ticket.customerPhone}</span>
                </div>
              ) : null}
              <div className="flex justify-between">
                <span className="text-slate-500">الجهاز</span>
                <span className="font-medium" dir="ltr">{ticket.deviceModel}</span>
              </div>
              {ticket.imei ? (
                <div className="flex justify-between">
                  <span className="text-slate-500">IMEI / Serial</span>
                  <span className="font-mono text-[11px] tabular-nums" dir="ltr">{ticket.imei}</span>
                </div>
              ) : null}
            </div>

            <div className="py-3 border-b border-dashed border-slate-300 text-xs space-y-1">
              <p className="text-slate-500 font-medium">وصف العطل:</p>
              <p className="text-slate-900 leading-relaxed">{ticket.issue}</p>
            </div>

            <div className="py-3 border-b border-dashed border-slate-300 space-y-1.5 text-xs">
              {ticket.parts.map((part, idx) => (
                <div key={idx} className="flex justify-between gap-2">
                  <span className="text-slate-700">
                    {part.name} × <span className="font-mono tabular-nums">{part.quantity}</span>
                  </span>
                  <span className="font-mono tabular-nums shrink-0">
                    {formatMoney(part.unitPrice * part.quantity, settings.currency)}
                  </span>
                </div>
              ))}
              <div className="flex justify-between gap-2">
                <span className="text-slate-700">أجر الصيانة (المصنعية)</span>
                <span className="font-mono tabular-nums shrink-0">
                  {formatMoney(ticket.technicianCost, settings.currency)}
                </span>
              </div>
            </div>

            <div className="py-3 space-y-1.5 text-xs">
              <div className="flex justify-between text-base font-bold text-slate-900">
                <span>الإجمالي</span>
                <span className="font-mono tabular-nums">
                  {formatMoney(ticket.totalPrice, settings.currency)}
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>المدفوع / العربون</span>
                <span className="font-mono tabular-nums">
                  {formatMoney(ticket.paidAmount, settings.currency)}
                </span>
              </div>
              {remaining > 0 ? (
                <div className="flex justify-between text-amber-700 font-medium">
                  <span>المتبقي عند التسليم</span>
                  <span className="font-mono tabular-nums">
                    {formatMoney(remaining, settings.currency)}
                  </span>
                </div>
              ) : null}
            </div>

            {ticket.notes ? (
              <p className="text-xs text-slate-500 pt-2 border-t border-dashed border-slate-300">
                ملاحظة: {ticket.notes}
              </p>
            ) : null}

            <div className="pt-3 mt-2 border-t border-dashed border-slate-300 flex flex-col items-center">
              <svg
                viewBox={`0 0 ${barcode.width} 44`}
                className="w-full max-w-[200px] h-11"
                role="img"
                aria-label={`Barcode ${ticket.ticketNumber}`}
              >
                <rect x="0" y="0" width={barcode.width} height="44" fill="#FFFFFF" />
                {barcode.bars.map((bar, bIdx) => (
                  <rect key={bIdx} x={bar.x} y={2} width={bar.w} height={40} fill="#0F172A" />
                ))}
              </svg>
              <span className="font-mono text-[10px] text-slate-500 mt-0.5 tabular-nums" dir="ltr">
                {ticket.ticketNumber}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 px-5 py-3.5 border-t border-slate-200 bg-white">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
          >
            إغلاق
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>طباعة الإيصال</span>
          </button>
        </div>
      </div>
    </div>
  );
}

import {
  Barcode,
  Camera,
  Cpu,
  Edit3,
  Plus,
  Printer,
  Search,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { BarcodePrintModal } from '../components/BarcodePrintModal';
import { BarcodeScannerModal } from '../components/BarcodeScannerModal';
import {
  formatDateTime,
  formatMoney,
  formatNumber,
  REPAIR_STATUS_LABELS,
  REPAIR_STATUS_TEXT_CLASSES,
  SPARE_PARTS_CATEGORY,
} from '../lib/format';
import { generateEan13LikeCode } from '../lib/barcode';
import {
  adjustProductStock,
  createProduct,
  createRepairTicket,
  deleteRepairTicket,
  updateRepairTicket,
} from '../lib/storeService';
import { FIELD_LIMITS } from '../lib/validation';
import type {
  Product,
  RepairPartUsage,
  RepairStatus,
  RepairTicket,
  StoreSettings,
} from '../types';

interface MaintenanceViewProps {
  ownerId: string;
  settings: StoreSettings;
  repairs: RepairTicket[];
  products: Product[];
  onRefresh: () => Promise<void>;
  onOpenReceipt: (ticket: RepairTicket) => void;
}

const STATUS_OPTIONS: RepairStatus[] = [
  'received',
  'diagnosing',
  'waiting_parts',
  'ready',
  'delivered',
  'cancelled',
];

const EMPTY_FORM = {
  customerName: '',
  customerPhone: '',
  deviceModel: '',
  imei: '',
  issue: '',
  notes: '',
  status: 'received' as RepairStatus,
  technicianCost: 0,
  paidAmount: 0,
  parts: [] as RepairPartUsage[],
};

export function MaintenanceView({
  ownerId,
  settings,
  repairs,
  products,
  onRefresh,
  onOpenReceipt,
}: MaintenanceViewProps) {
  const [tab, setTab] = useState<'tickets' | 'parts'>('tickets');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<RepairStatus | 'all'>('all');
  const [message, setMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Repair ticket modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTicket, setEditingTicket] = useState<RepairTicket | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [selectedPartId, setSelectedPartId] = useState('');
  const [customPartName, setCustomPartName] = useState('');
  const [customPartCost, setCustomPartCost] = useState(0);
  const [customPartPrice, setCustomPartPrice] = useState(0);
  const [saving, setSaving] = useState(false);
  const [imeiScannerOpen, setImeiScannerOpen] = useState(false);

  // Spare parts tab modals
  const [partModalOpen, setPartModalOpen] = useState(false);
  const [partForm, setPartForm] = useState({
    name: '',
    sku: '',
    costPrice: 0,
    price: 0,
    stock: 1,
    minStock: 2,
    unit: 'قطعة',
  });
  const [partScannerOpen, setPartScannerOpen] = useState(false);
  const [printProduct, setPrintProduct] = useState<Product | null>(null);

  const spareParts = useMemo(
    () => products.filter((p) => p.category === SPARE_PARTS_CATEGORY),
    [products]
  );

  const stats = useMemo(() => {
    const active = repairs.filter((r) => r.status !== 'cancelled');
    const inProgress = active.filter((r) =>
      ['received', 'diagnosing', 'waiting_parts'].includes(r.status)
    ).length;
    const ready = active.filter((r) => r.status === 'ready').length;
    const revenue = active.reduce((s, r) => s + r.totalPrice, 0);
    const profit = active.reduce((s, r) => s + (r.totalPrice - r.totalCost), 0);
    return {
      total: active.length,
      inProgress,
      ready,
      revenue,
      profit,
    };
  }, [repairs]);

  const filteredRepairs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return repairs.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        r.ticketNumber.toLowerCase().includes(q) ||
        r.customerName.toLowerCase().includes(q) ||
        r.customerPhone.toLowerCase().includes(q) ||
        r.deviceModel.toLowerCase().includes(q) ||
        (r.imei || '').toLowerCase().includes(q) ||
        r.issue.toLowerCase().includes(q)
      );
    });
  }, [repairs, query, statusFilter]);

  const filteredParts = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return spareParts;
    return spareParts.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q)
    );
  }, [spareParts, query]);

  const notify = (type: 'ok' | 'err', text: string) => {
    setMessage({ type, text });
    window.setTimeout(() => setMessage((m) => (m?.text === text ? null : m)), 3500);
  };

  const openNewTicket = () => {
    setEditingTicket(null);
    setForm({ ...EMPTY_FORM, parts: [] });
    setSelectedPartId('');
    setCustomPartName('');
    setCustomPartCost(0);
    setCustomPartPrice(0);
    setModalOpen(true);
  };

  const openEditTicket = (t: RepairTicket) => {
    setEditingTicket(t);
    setForm({
      customerName: t.customerName,
      customerPhone: t.customerPhone,
      deviceModel: t.deviceModel,
      imei: t.imei || '',
      issue: t.issue,
      notes: t.notes || '',
      status: t.status,
      technicianCost: t.technicianCost,
      paidAmount: t.paidAmount,
      parts: t.parts.map((p) => ({ ...p })),
    });
    setModalOpen(true);
  };

  const addStockPartToForm = () => {
    const prod = products.find((p) => p.id === selectedPartId);
    if (!prod) return;
    setForm((prev) => {
      const existingIdx = prev.parts.findIndex((p) => p.productId === prod.id);
      if (existingIdx >= 0) {
        const next = [...prev.parts];
        next[existingIdx] = {
          ...next[existingIdx],
          quantity: next[existingIdx].quantity + 1,
        };
        return { ...prev, parts: next };
      }
      return {
        ...prev,
        parts: [
          ...prev.parts,
          {
            productId: prod.id,
            name: prod.name,
            quantity: 1,
            unitCost: prod.costPrice,
            unitPrice: prod.price,
          },
        ],
      };
    });
    setSelectedPartId('');
  };

  const addCustomPartToForm = () => {
    if (!customPartName.trim()) return;
    setForm((prev) => ({
      ...prev,
      parts: [
        ...prev.parts,
        {
          name: customPartName.trim(),
          quantity: 1,
          unitCost: Math.max(0, customPartCost),
          unitPrice: Math.max(0, customPartPrice),
        },
      ],
    }));
    setCustomPartName('');
    setCustomPartCost(0);
    setCustomPartPrice(0);
  };

  const formPartsTotal = form.parts.reduce((s, p) => s + p.unitPrice * p.quantity, 0);
  const formTotalPrice = Math.max(0, formPartsTotal + (Number(form.technicianCost) || 0));

  const handleSaveTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.customerName.trim() || !form.deviceModel.trim() || !form.issue.trim()) return;
    setSaving(true);
    try {
      const payload = {
        ...form,
        technicianCost: Number(form.technicianCost) || 0,
        paidAmount: Math.min(formTotalPrice, Number(form.paidAmount) || 0),
      };
      if (editingTicket) {
        await updateRepairTicket(ownerId, editingTicket.id, payload);
        notify('ok', `تم تحديث تذكرة الصيانة ${editingTicket.ticketNumber}`);
      } else {
        const created = await createRepairTicket(ownerId, payload);
        notify('ok', `تم إنشاء تذكرة الصيانة ${created.ticketNumber}`);
        onOpenReceipt(created);
      }
      setModalOpen(false);
      await onRefresh();
    } catch {
      notify('err', 'تعذّر حفظ تذكرة الصيانة.');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickStatus = async (ticket: RepairTicket, nextStatus: RepairStatus) => {
    try {
      await updateRepairTicket(ownerId, ticket.id, {
        customerName: ticket.customerName,
        customerPhone: ticket.customerPhone,
        deviceModel: ticket.deviceModel,
        imei: ticket.imei,
        issue: ticket.issue,
        notes: ticket.notes,
        status: nextStatus,
        technicianCost: ticket.technicianCost,
        parts: ticket.parts,
        paidAmount: nextStatus === 'delivered' ? ticket.totalPrice : ticket.paidAmount,
      });
      await onRefresh();
      notify('ok', `تم تحديث الحالة إلى: ${REPAIR_STATUS_LABELS[nextStatus]}`);
    } catch {
      notify('err', 'تعذّر تحديث الحالة.');
    }
  };

  const handleDeleteTicket = async (ticket: RepairTicket) => {
    try {
      await deleteRepairTicket(ownerId, ticket);
      await onRefresh();
      notify('ok', `تم حذف التذكرة ${ticket.ticketNumber} وإرجاع قطع الغيار للمخزون.`);
    } catch {
      notify('err', 'تعذّر حذف التذكرة.');
    }
  };

  const handleSaveSparePart = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!partForm.name.trim()) return;
    setSaving(true);
    try {
      await createProduct(ownerId, {
        name: partForm.name.trim(),
        sku: partForm.sku.trim() || generateEan13LikeCode(),
        category: SPARE_PARTS_CATEGORY,
        costPrice: Number(partForm.costPrice) || 0,
        price: Number(partForm.price) || 0,
        stock: Number(partForm.stock) || 0,
        minStock: Number(partForm.minStock) || 2,
        unit: partForm.unit.trim() || 'قطعة',
      });
      setPartModalOpen(false);
      setPartForm({
        name: '',
        sku: '',
        costPrice: 0,
        price: 0,
        stock: 1,
        minStock: 2,
        unit: 'قطعة',
      });
      await onRefresh();
      notify('ok', 'تم إضافة قطعة الغيار للمخزون بنجاح.');
    } catch {
      notify('err', 'تعذّر إضافة قطعة الغيار.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {message ? (
        <div
          className={`px-4 py-2.5 rounded-xl border text-xs sm:text-sm flex items-center justify-between ${
            message.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          <span>{message.text}</span>
          <button type="button" onClick={() => setMessage(null)} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      ) : null}

      {/* KPI Strip */}
      <section className="bg-white border border-slate-200 rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-x-reverse divide-slate-200">
        <div className="p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">أجهزة تحت الصيانة</p>
          <p className="font-mono text-2xl font-semibold text-amber-700 tabular-nums mt-1.5">
            {formatNumber(stats.inProgress)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
            من أصل {formatNumber(stats.total)} تذكرة نشطة
          </p>
        </div>
        <div className="p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">جاهزة للتسليم</p>
          <p className="font-mono text-2xl font-semibold text-teal-700 tabular-nums mt-1.5">
            {formatNumber(stats.ready)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">بانتظار استلام العملاء</p>
        </div>
        <div className="p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">صافي أرباح الصيانة</p>
          <p className="font-mono text-xl sm:text-2xl font-semibold text-emerald-700 tabular-nums mt-1.5">
            {formatMoney(stats.profit, settings.currency)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
            الإيراد: {formatMoney(stats.revenue, settings.currency)}
          </p>
        </div>
        <div className="p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">أصناف قطع الغيار</p>
          <p className="font-mono text-2xl font-semibold text-slate-900 tabular-nums mt-1.5">
            {formatNumber(spareParts.length)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">مربوطة بالمخزون الرئيسي</p>
        </div>
      </section>

      {/* Tabs & Action Bar */}
      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex bg-white border border-slate-200 rounded-lg p-1 self-start">
          <button
            type="button"
            onClick={() => {
              setTab('tickets');
              setQuery('');
            }}
            className={`inline-flex items-center gap-2 px-4 py-1.5 rounded-md text-xs sm:text-sm font-medium cursor-pointer transition-colors ${
              tab === 'tickets'
                ? 'bg-teal-700 text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Wrench className="w-4 h-4" />
            <span>تذاكر الصيانة</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('parts');
              setQuery('');
            }}
            className={`inline-flex items-center gap-2 px-4 py-1.5 rounded-md text-xs sm:text-sm font-medium cursor-pointer transition-colors ${
              tab === 'parts'
                ? 'bg-teal-700 text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Cpu className="w-4 h-4" />
            <span>قطع الغيار ({spareParts.length})</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                tab === 'tickets'
                  ? 'ابحث بالاسم، الموديل، IMEI...'
                  : 'ابحث باسم القطعة أو الباركود...'
              }
              className="w-full pr-9 pl-3 py-2 text-xs sm:text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
            />
          </div>

          {tab === 'tickets' ? (
            <button
              type="button"
              onClick={openNewTicket}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-700 text-white text-xs sm:text-sm font-medium hover:bg-teal-800 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>استلام جهاز صيانة</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setPartScannerOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 cursor-pointer whitespace-nowrap"
              >
                <Camera className="w-4 h-4" />
                <span>مسح باركود</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setPartForm({
                    name: '',
                    sku: generateEan13LikeCode(),
                    costPrice: 0,
                    price: 0,
                    stock: 1,
                    minStock: 2,
                    unit: 'قطعة',
                  });
                  setPartModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-700 text-white text-xs sm:text-sm font-medium hover:bg-teal-800 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>إضافة قطعة غيار</span>
              </button>
            </>
          )}
        </div>
      </section>

      {tab === 'tickets' ? (
        <>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setStatusFilter('all')}
              className={`px-3 py-1 rounded-lg text-xs font-medium border cursor-pointer ${
                statusFilter === 'all'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              الكل ({repairs.length})
            </button>
            {STATUS_OPTIONS.map((st) => {
              const cnt = repairs.filter((r) => r.status === st).length;
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1 rounded-lg text-xs font-medium border cursor-pointer ${
                    statusFilter === st
                      ? 'bg-teal-700 text-white border-teal-700'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {REPAIR_STATUS_LABELS[st]} ({cnt})
                </button>
              );
            })}
          </div>

          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {filteredRepairs.length === 0 ? (
              <div className="p-10 text-center">
                <Wrench className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                <p className="text-sm font-medium text-slate-700">لا توجد تذاكر صيانة مطابقة</p>
                <p className="text-xs text-slate-500 mt-1 mb-4">
                  سجّل أول جهاز صيانة لمتابعة العطل وقطع الغيار وحالة التسليم وطباعة إيصال بباركود.
                </p>
                <button
                  type="button"
                  onClick={openNewTicket}
                  className="px-4 py-2 rounded-lg bg-teal-700 text-white text-xs font-medium hover:bg-teal-800 cursor-pointer"
                >
                  استلام جهاز جديد
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500 text-right">
                      <th className="py-3 px-4">رقم التذكرة</th>
                      <th className="py-3 px-4">العميل</th>
                      <th className="py-3 px-4">الجهاز والعطل</th>
                      <th className="py-3 px-4">الحالة</th>
                      <th className="py-3 px-4 text-left">الإجمالي / المدفوع</th>
                      <th className="py-3 px-4 text-left">إجراءات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredRepairs.map((ticket) => (
                      <tr key={ticket.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 whitespace-nowrap">
                          <p className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                            {ticket.ticketNumber}
                          </p>
                          <p className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                            {formatDateTime(ticket.createdAt)}
                          </p>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <p className="text-sm font-medium text-slate-900">{ticket.customerName}</p>
                          {ticket.customerPhone ? (
                            <p className="text-xs font-mono text-slate-500 tabular-nums" dir="ltr">
                              {ticket.customerPhone}
                            </p>
                          ) : null}
                        </td>
                        <td className="py-3 px-4 min-w-[200px]">
                          <p className="text-sm font-medium text-slate-900" dir="ltr">
                            {ticket.deviceModel}
                          </p>
                          <p className="text-xs text-slate-600 mt-0.5 line-clamp-1">{ticket.issue}</p>
                          {ticket.parts.length > 0 ? (
                            <p className="text-[11px] text-teal-700 mt-0.5">
                              قطع مستخدمة: {ticket.parts.length}
                            </p>
                          ) : null}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <select
                            value={ticket.status}
                            onChange={(e) =>
                              void handleQuickStatus(ticket, e.target.value as RepairStatus)
                            }
                            className={`text-xs font-semibold bg-white border border-slate-200 rounded-lg px-2 py-1 focus:outline-none focus:border-teal-700 cursor-pointer ${REPAIR_STATUS_TEXT_CLASSES[ticket.status]}`}
                          >
                            {STATUS_OPTIONS.map((st) => (
                              <option key={st} value={st} className="text-slate-900">
                                {REPAIR_STATUS_LABELS[st]}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-3 px-4 text-left whitespace-nowrap">
                          <p className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                            {formatMoney(ticket.totalPrice, settings.currency)}
                          </p>
                          <p className="text-[11px] font-mono text-slate-500 tabular-nums">
                            مدفوع: {formatMoney(ticket.paidAmount, settings.currency)}
                          </p>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => onOpenReceipt(ticket)}
                              title="طباعة إيصال صيانة"
                              className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-teal-700 cursor-pointer"
                            >
                              <Printer className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditTicket(ticket)}
                              title="تعديل"
                              className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteTicket(ticket)}
                              title="حذف"
                              className="p-1.5 rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      ) : (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {filteredParts.length === 0 ? (
            <div className="p-10 text-center">
              <Cpu className="w-8 h-8 text-slate-300 mx-auto mb-2" />
              <p className="text-sm font-medium text-slate-700">لا توجد قطع غيار مسجلة بعد</p>
              <p className="text-xs text-slate-500 mt-1 mb-4">
                أضف الشاشات والبطاريات والفلاتات هنا، أو استوردها مباشرة من فاتورة PDF للمورد.
              </p>
              <button
                type="button"
                onClick={() => setPartModalOpen(true)}
                className="px-4 py-2 rounded-lg bg-teal-700 text-white text-xs font-medium hover:bg-teal-800 cursor-pointer"
              >
                إضافة أول قطعة غيار
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500 text-right">
                    <th className="py-3 px-4">القطعة</th>
                    <th className="py-3 px-4">الباركود</th>
                    <th className="py-3 px-4 text-left">التكلفة</th>
                    <th className="py-3 px-4 text-left">سعر البيع</th>
                    <th className="py-3 px-4 text-center">المتاح</th>
                    <th className="py-3 px-4 text-left">باركود</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredParts.map((part) => (
                    <tr key={part.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-medium text-slate-900">{part.name}</td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-500 tabular-nums" dir="ltr">
                        {part.sku}
                      </td>
                      <td className="py-3 px-4 text-left font-mono text-xs text-slate-600 tabular-nums">
                        {formatMoney(part.costPrice, settings.currency)}
                      </td>
                      <td className="py-3 px-4 text-left font-mono text-sm font-semibold text-teal-800 tabular-nums">
                        {formatMoney(part.price, settings.currency)}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center justify-center gap-2">
                          <button
                            type="button"
                            onClick={async () => {
                              await adjustProductStock(ownerId, part.id, Math.max(0, part.stock - 1));
                              await onRefresh();
                            }}
                            className="w-6 h-6 rounded border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer"
                          >
                            -
                          </button>
                          <span
                            className={`font-mono text-xs font-semibold tabular-nums min-w-[30px] text-center ${
                              part.stock <= part.minStock ? 'text-amber-700' : 'text-slate-900'
                            }`}
                          >
                            {part.stock}
                          </span>
                          <button
                            type="button"
                            onClick={async () => {
                              await adjustProductStock(ownerId, part.id, part.stock + 1);
                              await onRefresh();
                            }}
                            className="w-6 h-6 rounded border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer"
                          >
                            +
                          </button>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-left">
                        <button
                          type="button"
                          onClick={() => setPrintProduct(part)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-800 cursor-pointer"
                        >
                          <Barcode className="w-4 h-4" />
                          <span>طباعة</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Repair Ticket Modal */}
      {modalOpen ? (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveTicket}
            className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200">
              <h2 className="font-display text-base font-semibold text-slate-900">
                {editingTicket ? `تعديل تذكرة ${editingTicket.ticketNumber}` : 'استلام جهاز صيانة جديد'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">اسم العميل *</label>
                  <input
                    type="text"
                    required
                    maxLength={FIELD_LIMITS.customerName.max}
                    value={form.customerName}
                    onChange={(e) => setForm({ ...form, customerName: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">رقم الهاتف</label>
                  <input
                    type="text"
                    dir="ltr"
                    maxLength={FIELD_LIMITS.phone.max}
                    value={form.customerPhone}
                    onChange={(e) => setForm({ ...form, customerPhone: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">نوع / موديل الجهاز *</label>
                  <input
                    type="text"
                    required
                    dir="ltr"
                    placeholder="iPhone 13 / Samsung A54"
                    maxLength={FIELD_LIMITS.deviceModel.max}
                    value={form.deviceModel}
                    onChange={(e) => setForm({ ...form, deviceModel: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    IMEI / السيريال
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      dir="ltr"
                      maxLength={FIELD_LIMITS.imei.max}
                      value={form.imei}
                      onChange={(e) => setForm({ ...form, imei: e.target.value })}
                      className="flex-1 px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                    />
                    <button
                      type="button"
                      onClick={() => setImeiScannerOpen(true)}
                      title="مسح باركود IMEI"
                      className="px-2.5 rounded-lg bg-slate-900 text-white hover:bg-slate-800 cursor-pointer"
                    >
                      <Camera className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">وصف العطل *</label>
                <input
                  type="text"
                  required
                  placeholder="مثال: تغيير شاشة + باغة، لا يشحن، بطارية ضعيفة..."
                  maxLength={FIELD_LIMITS.issue.max}
                  value={form.issue}
                  onChange={(e) => setForm({ ...form, issue: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                />
              </div>

              {/* Spare parts selector */}
              <div className="border border-slate-200 rounded-xl p-3.5 bg-slate-50/70 space-y-3">
                <p className="text-xs font-semibold text-slate-800">
                  قطع الغيار المستخدمة (تُخصم تلقائياً من المخزون)
                </p>

                <div className="flex flex-col sm:flex-row gap-2">
                  <select
                    value={selectedPartId}
                    onChange={(e) => setSelectedPartId(e.target.value)}
                    className="flex-1 px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                  >
                    <option value="">اختر قطعة من المخزون...</option>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} — متاح: {p.stock} ({formatMoney(p.price, settings.currency)})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={addStockPartToForm}
                    disabled={!selectedPartId}
                    className="px-3.5 py-2 rounded-lg bg-teal-700 text-white text-xs font-medium hover:bg-teal-800 disabled:opacity-40 cursor-pointer whitespace-nowrap"
                  >
                    + إضافة قطعة
                  </button>
                </div>

                <div className="grid grid-cols-12 gap-2">
                  <input
                    type="text"
                    value={customPartName}
                    onChange={(e) => setCustomPartName(e.target.value)}
                    placeholder="أو قطعة غير مسجلة بالمخزون..."
                    className="col-span-12 sm:col-span-5 px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                  />
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={customPartCost || ''}
                    onChange={(e) => setCustomPartCost(Number(e.target.value))}
                    placeholder="التكلفة"
                    className="col-span-4 sm:col-span-2 px-2 py-1.5 text-xs font-mono bg-white border border-slate-200 rounded-lg"
                  />
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={customPartPrice || ''}
                    onChange={(e) => setCustomPartPrice(Number(e.target.value))}
                    placeholder="السعر"
                    className="col-span-4 sm:col-span-3 px-2 py-1.5 text-xs font-mono bg-white border border-slate-200 rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={addCustomPartToForm}
                    className="col-span-4 sm:col-span-2 px-2 py-1.5 rounded-lg bg-slate-800 text-white text-xs font-medium cursor-pointer"
                  >
                    إدراج
                  </button>
                </div>

                {form.parts.length > 0 ? (
                  <div className="space-y-1.5 pt-1">
                    {form.parts.map((part, idx) => (
                      <div
                        key={idx}
                        className="flex items-center justify-between gap-2 bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs"
                      >
                        <span className="font-medium text-slate-900 truncate flex-1">{part.name}</span>
                        <input
                          type="number"
                          min="1"
                          value={part.quantity}
                          onChange={(e) => {
                            const qty = Math.max(1, Number(e.target.value) || 1);
                            const next = [...form.parts];
                            next[idx] = { ...next[idx], quantity: qty };
                            setForm({ ...form, parts: next });
                          }}
                          className="w-14 px-1.5 py-1 text-center font-mono border border-slate-200 rounded"
                        />
                        <span className="font-mono text-teal-800 tabular-nums w-24 text-left">
                          {formatMoney(part.unitPrice * part.quantity, settings.currency)}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setForm({ ...form, parts: form.parts.filter((_, i) => i !== idx) })
                          }
                          className="text-red-500 hover:text-red-700 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">حالة الجهاز</label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value as RepairStatus })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                  >
                    {STATUS_OPTIONS.map((st) => (
                      <option key={st} value={st}>
                        {REPAIR_STATUS_LABELS[st]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    أجر الصيانة (المصنعية)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={form.technicianCost}
                    onChange={(e) => setForm({ ...form, technicianCost: Number(e.target.value) })}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    المدفوع / العربون
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={form.paidAmount}
                    onChange={(e) => setForm({ ...form, paidAmount: Number(e.target.value) })}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between px-4 py-2.5 rounded-lg bg-teal-50 border border-teal-200 text-sm">
                <span className="text-teal-900 font-medium">الإجمالي الكلي للصيانة</span>
                <span className="font-mono font-bold text-teal-900 tabular-nums">
                  {formatMoney(formTotalPrice, settings.currency)}
                </span>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">ملاحظات</label>
                <input
                  type="text"
                  maxLength={FIELD_LIMITS.notes.max}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="باسورد الشاشة / حالة البودي / ملاحظة الضمان..."
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-slate-200 bg-slate-50">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 text-sm text-slate-700 hover:bg-slate-200 rounded-lg cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-60 cursor-pointer"
              >
                {saving ? 'جارٍ الحفظ...' : editingTicket ? 'حفظ التعديل' : 'تسجيل وطباعة إيصال'}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {/* Quick Add Spare Part Modal */}
      {partModalOpen ? (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveSparePart}
            className="bg-white border border-slate-200 rounded-xl w-full max-w-md overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200">
              <h2 className="font-display text-base font-semibold text-slate-900">
                إضافة قطعة غيار جديدة
              </h2>
              <button
                type="button"
                onClick={() => setPartModalOpen(false)}
                className="p-1 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">اسم قطعة الغيار *</label>
                <input
                  type="text"
                  required
                  placeholder="مثال: شاشة iPhone 11 OLED"
                  value={partForm.name}
                  onChange={(e) => setPartForm({ ...partForm, name: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">الباركود / SKU</label>
                <input
                  type="text"
                  dir="ltr"
                  value={partForm.sku}
                  onChange={(e) => setPartForm({ ...partForm, sku: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">سعر التكلفة</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={partForm.costPrice}
                    onChange={(e) => setPartForm({ ...partForm, costPrice: Number(e.target.value) })}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">سعر البيع</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={partForm.price}
                    onChange={(e) => setPartForm({ ...partForm, price: Number(e.target.value) })}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">الكمية</label>
                  <input
                    type="number"
                    min="0"
                    value={partForm.stock}
                    onChange={(e) => setPartForm({ ...partForm, stock: Number(e.target.value) })}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">حد التنبيه</label>
                  <input
                    type="number"
                    min="0"
                    value={partForm.minStock}
                    onChange={(e) => setPartForm({ ...partForm, minStock: Number(e.target.value) })}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 px-5 py-3.5 border-t border-slate-200 bg-slate-50">
              <button
                type="button"
                onClick={() => setPartModalOpen(false)}
                className="px-4 py-2 text-sm text-slate-700 hover:bg-slate-200 rounded-lg cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-60 cursor-pointer"
              >
                حفظ القطعة
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {imeiScannerOpen ? (
        <BarcodeScannerModal
          title="مسح باركود IMEI / السيريال"
          onScan={(code) => {
            setForm((prev) => ({ ...prev, imei: code }));
            setImeiScannerOpen(false);
          }}
          onClose={() => setImeiScannerOpen(false)}
        />
      ) : null}

      {partScannerOpen ? (
        <BarcodeScannerModal
          title="البحث عن قطعة غيار بالباركود"
          onScan={(code) => {
            setQuery(code);
            setPartScannerOpen(false);
          }}
          onClose={() => setPartScannerOpen(false)}
        />
      ) : null}

      {printProduct ? (
        <BarcodePrintModal
          product={printProduct}
          settings={settings}
          onClose={() => setPrintProduct(null)}
        />
      ) : null}
    </div>
  );
}

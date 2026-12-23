import { Banknote, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { formatFriendlyFirestoreError } from '../lib/firebase';
import { formatMoney, formatNumber } from '../lib/format';
import {
  createCustomer,
  type CustomerInput,
  deleteCustomer,
  recordCustomerDebtPayment,
  updateCustomer,
} from '../lib/storeService';
import { FIELD_LIMITS } from '../lib/validation';
import type { Customer, StoreSettings } from '../types';

interface CustomersViewProps {
  ownerId: string;
  settings: StoreSettings;
  customers: Customer[];
  onRefresh: () => Promise<void>;
}

const EMPTY_FORM: CustomerInput = {
  name: '',
  phone: '',
  email: '',
  address: '',
  notes: '',
};

export function CustomersView({
  ownerId,
  settings,
  customers,
  onRefresh,
}: CustomersViewProps) {
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [form, setForm] = useState<CustomerInput>(EMPTY_FORM);
  const [payTarget, setPayTarget] = useState<Customer | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.address.toLowerCase().includes(q)
    );
  }, [customers, search]);

  const totalDebt = useMemo(
    () => customers.reduce((sum, c) => sum + c.balanceDue, 0),
    [customers]
  );

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setError(null);
    setModalOpen(true);
  };

  const openEdit = (customer: Customer) => {
    setEditing(customer);
    setForm({
      name: customer.name,
      phone: customer.phone || '',
      email: customer.email || '',
      address: customer.address || '',
      notes: customer.notes || '',
    });
    setError(null);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    setBusy(true);
    setError(null);
    try {
      if (editing) {
        await updateCustomer(ownerId, editing.id, form);
      } else {
        await createCustomer(ownerId, form);
      }
      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      setError(formatFriendlyFirestoreError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDebtPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget) return;
    const amount = Number.parseFloat(payAmount);
    if (!Number.isFinite(amount) || amount <= 0) return;
    setBusy(true);
    setError(null);
    try {
      await recordCustomerDebtPayment(ownerId, payTarget, amount);
      setPayTarget(null);
      await onRefresh();
    } catch (err) {
      setError(formatFriendlyFirestoreError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (customer: Customer) => {
    if (customer.balanceDue > 0) {
      setError('لا يمكن حذف عميل لديه رصيد آجل مستحق قبل تصفير الحساب.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await deleteCustomer(ownerId, customer.id);
      await onRefresh();
    } catch (err) {
      setError(formatFriendlyFirestoreError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <p className="text-sm text-slate-600 tabular-nums">
          إجمالي العملاء: <strong className="text-slate-900">{customers.length}</strong> · إجمالي الديون المستحقة:{' '}
          <strong className="font-mono text-amber-700">
            {formatMoney(totalDebt, settings.currency)}
          </strong>
        </p>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 cursor-pointer whitespace-nowrap self-start"
        >
          <Plus className="w-4 h-4" />
          <span>عميل جديد</span>
        </button>
      </div>

      {error ? (
        <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-2.5">
          {error}
        </div>
      ) : null}

      <div className="bg-white border border-slate-200 rounded-xl p-4">
        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث باسم العميل أو رقم الجوال..."
            className="w-full pr-9 pl-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
          />
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm font-medium text-slate-700">لا يوجد عملاء مسجلون بعد</p>
            <p className="text-xs text-slate-500 mt-1 mb-4">
              أضف عملاءك الدائمين لتتبع مشترياتهم وحسابات الآجل بسهولة.
            </p>
            <button
              type="button"
              onClick={openCreate}
              className="px-4 py-2 rounded-lg bg-teal-700 text-white text-xs font-medium hover:bg-teal-800 cursor-pointer"
            >
              إضافة أول عميل
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500 text-right">
                  <th className="py-3 px-5">العميل</th>
                  <th className="py-3 px-4">الجوال</th>
                  <th className="py-3 px-4 text-center">الفواتير</th>
                  <th className="py-3 px-4 text-left">إجمالي المشتريات</th>
                  <th className="py-3 px-4 text-left">الرصيد المتبقي</th>
                  <th className="py-3 px-5 text-left">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((customer) => (
                  <tr key={customer.id} className="hover:bg-slate-50/60 transition-colors">
                    <td className="py-3 px-5">
                      <p className="font-medium text-slate-900">{customer.name}</p>
                      {customer.address ? (
                        <p className="text-xs text-slate-500">{customer.address}</p>
                      ) : null}
                    </td>
                    <td className="py-3 px-4 text-xs font-mono text-slate-600 tabular-nums whitespace-nowrap" dir="ltr">
                      {customer.phone || '—'}
                    </td>
                    <td className="py-3 px-4 text-center font-mono text-xs text-slate-700 tabular-nums">
                      {formatNumber(customer.invoiceCount)}
                    </td>
                    <td className="py-3 px-4 text-left font-mono text-xs text-slate-900 tabular-nums whitespace-nowrap">
                      {formatMoney(customer.totalSpent, settings.currency)}
                    </td>
                    <td
                      className={`py-3 px-4 text-left font-mono text-xs font-semibold tabular-nums whitespace-nowrap ${
                        customer.balanceDue > 0 ? 'text-amber-700' : 'text-emerald-700'
                      }`}
                    >
                      {customer.balanceDue > 0
                        ? formatMoney(customer.balanceDue, settings.currency)
                        : 'لا يوجد'}
                    </td>
                    <td className="py-3 px-5 text-left whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        {customer.balanceDue > 0 ? (
                          <button
                            type="button"
                            onClick={() => {
                              setPayTarget(customer);
                              setPayAmount(String(customer.balanceDue));
                            }}
                            title="سداد دفعة من الحساب"
                            className="p-1.5 rounded-md text-teal-700 hover:bg-teal-50 cursor-pointer"
                          >
                            <Banknote className="w-4 h-4" />
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => openEdit(customer)}
                          aria-label="تعديل العميل"
                          className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleDelete(customer)}
                          aria-label="حذف العميل"
                          className="p-1.5 rounded-md text-slate-400 hover:text-red-700 hover:bg-red-50 cursor-pointer"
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
      </div>

      {/* Add / Edit Customer Modal */}
      {modalOpen ? (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={handleSave}
            className="bg-white border border-slate-200 rounded-xl w-full max-w-md overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
              <h2 className="font-display text-base font-semibold text-slate-900">
                {editing ? 'تعديل بيانات العميل' : 'إضافة عميل جديد'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">اسم العميل *</label>
                <input
                  type="text"
                  required
                  maxLength={FIELD_LIMITS.customerName.max}
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">رقم الجوال</label>
                <input
                  type="text"
                  dir="ltr"
                  maxLength={FIELD_LIMITS.phone.max}
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">العنوان</label>
                <input
                  type="text"
                  maxLength={FIELD_LIMITS.address.max}
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">ملاحظات</label>
                <textarea
                  rows={2}
                  maxLength={FIELD_LIMITS.notes.max}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700 resize-none"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 px-5 py-3.5 border-t border-slate-200 bg-slate-50">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 text-sm text-slate-700 hover:bg-slate-200/70 rounded-lg cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-5 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
              >
                {busy ? 'جارٍ الحفظ...' : 'حفظ'}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {/* Debt Payment Modal */}
      {payTarget ? (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={handleDebtPayment}
            className="bg-white border border-slate-200 rounded-xl w-full max-w-sm p-5 space-y-4"
          >
            <h3 className="font-display text-base font-semibold text-slate-900">
              سداد دفعة · {payTarget.name}
            </h3>
            <p className="text-xs text-slate-600 tabular-nums">
              الرصيد المستحق:{' '}
              <strong>{formatMoney(payTarget.balanceDue, settings.currency)}</strong>
            </p>
            <input
              type="number"
              min="0.01"
              max={payTarget.balanceDue}
              step="0.01"
              required
              value={payAmount}
              onChange={(e) => setPayAmount(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
            />
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPayTarget(null)}
                className="px-4 py-2 text-sm text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
              >
                تسجيل السداد
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}

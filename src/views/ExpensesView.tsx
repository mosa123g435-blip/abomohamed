import { Plus, Trash2, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { formatFriendlyFirestoreError } from '../lib/firebase';
import {
  EXPENSE_CATEGORY_LABELS,
  formatMoney,
  formatShortDate,
  todayIsoDate,
} from '../lib/format';
import { createExpense, deleteExpense, type ExpenseInput } from '../lib/storeService';
import { FIELD_LIMITS } from '../lib/validation';
import type { Expense, ExpenseCategory, StoreSettings } from '../types';

interface ExpensesViewProps {
  ownerId: string;
  settings: StoreSettings;
  expenses: Expense[];
  onRefresh: () => Promise<void>;
}

const EMPTY_FORM: ExpenseInput = {
  title: '',
  category: 'other',
  amount: 0,
  expenseDate: todayIsoDate(),
  notes: '',
};

export function ExpensesView({
  ownerId,
  settings,
  expenses,
  onRefresh,
}: ExpensesViewProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<ExpenseInput>(EMPTY_FORM);
  const [categoryFilter, setCategoryFilter] = useState<'all' | ExpenseCategory>('all');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filtered = useMemo(
    () =>
      categoryFilter === 'all'
        ? expenses
        : expenses.filter((e) => e.category === categoryFilter),
    [categoryFilter, expenses]
  );

  const totalAmount = useMemo(
    () => filtered.reduce((s, e) => s + e.amount, 0),
    [filtered]
  );

  const categoryTotals = useMemo(() => {
    const map: Record<string, number> = {};
    for (const exp of expenses) {
      map[exp.category] = (map[exp.category] || 0) + exp.amount;
    }
    const maxVal = Math.max(1, ...Object.values(map));
    return (Object.keys(EXPENSE_CATEGORY_LABELS) as ExpenseCategory[])
      .map((cat) => ({
        category: cat,
        label: EXPENSE_CATEGORY_LABELS[cat],
        amount: map[cat] || 0,
        pct: ((map[cat] || 0) / maxVal) * 100,
      }))
      .filter((x) => x.amount > 0)
      .sort((a, b) => b.amount - a.amount);
  }, [expenses]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim() || form.amount <= 0) return;
    setBusy(true);
    setError(null);
    try {
      await createExpense(ownerId, form);
      setModalOpen(false);
      setForm({ ...EMPTY_FORM, expenseDate: todayIsoDate() });
      await onRefresh();
    } catch (err) {
      setError(formatFriendlyFirestoreError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: string) => {
    setBusy(true);
    setError(null);
    try {
      await deleteExpense(ownerId, id);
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
          إجمالي المصروفات المعروضة:{' '}
          <strong className="font-mono text-slate-900">
            {formatMoney(totalAmount, settings.currency)}
          </strong>
        </p>
        <button
          type="button"
          onClick={() => {
            setForm({ ...EMPTY_FORM, expenseDate: todayIsoDate() });
            setError(null);
            setModalOpen(true);
          }}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 cursor-pointer whitespace-nowrap self-start"
        >
          <Plus className="w-4 h-4" />
          <span>تسجيل مصروف</span>
        </button>
      </div>

      {error ? (
        <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-2.5">
          {error}
        </div>
      ) : null}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex items-center gap-1 overflow-x-auto">
            <button
              type="button"
              onClick={() => setCategoryFilter('all')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                categoryFilter === 'all'
                  ? 'bg-teal-700 text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              الكل
            </button>
            {(Object.keys(EXPENSE_CATEGORY_LABELS) as ExpenseCategory[]).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                  categoryFilter === cat
                    ? 'bg-teal-700 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {EXPENSE_CATEGORY_LABELS[cat]}
              </button>
            ))}
          </div>

          {filtered.length === 0 ? (
            <div className="p-12 text-center">
              <p className="text-sm font-medium text-slate-700">لا توجد مصروفات مسجلة</p>
              <p className="text-xs text-slate-500 mt-1">
                سجّل مصروفات الإيجار والرواتب والمشتريات لحساب صافي الربح بدقة.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500 text-right">
                    <th className="py-3 px-5">البند</th>
                    <th className="py-3 px-4">التصنيف</th>
                    <th className="py-3 px-4">التاريخ</th>
                    <th className="py-3 px-4 text-left">المبلغ</th>
                    <th className="py-3 px-5 text-left">حذف</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((exp) => (
                    <tr key={exp.id} className="hover:bg-slate-50/60 transition-colors">
                      <td className="py-3 px-5">
                        <p className="font-medium text-slate-900">{exp.title}</p>
                        {exp.notes ? (
                          <p className="text-xs text-slate-500">{exp.notes}</p>
                        ) : null}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                        {EXPENSE_CATEGORY_LABELS[exp.category]}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-500 tabular-nums whitespace-nowrap">
                        {formatShortDate(exp.expenseDate)}
                      </td>
                      <td className="py-3 px-4 text-left font-mono text-xs font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                        {formatMoney(exp.amount, settings.currency)}
                      </td>
                      <td className="py-3 px-5 text-left whitespace-nowrap">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleDelete(exp.id)}
                          aria-label="حذف المصروف"
                          className="p-1.5 rounded-md text-slate-400 hover:text-red-700 hover:bg-red-50 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <h2 className="font-display text-base font-semibold text-slate-900">
            توزيع المصروفات
          </h2>
          {categoryTotals.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">لا توجد بيانات للعرض بعد.</p>
          ) : (
            <div className="space-y-3.5">
              {categoryTotals.map((item) => (
                <div key={item.category} className="space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-700 font-medium">{item.label}</span>
                    <span className="font-mono text-slate-900 tabular-nums">
                      {formatMoney(item.amount, settings.currency)}
                    </span>
                  </div>
                  <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-teal-700 rounded-full"
                      style={{ width: `${item.pct}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </aside>
      </div>

      {modalOpen ? (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={handleSave}
            className="bg-white border border-slate-200 rounded-xl w-full max-w-md overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
              <h2 className="font-display text-base font-semibold text-slate-900">
                تسجيل مصروف جديد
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
                <label className="block text-xs font-medium text-slate-700 mb-1">بيان المصروف *</label>
                <input
                  type="text"
                  required
                  maxLength={FIELD_LIMITS.expenseTitle.max}
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="مثال: فاتورة كهرباء أو إيجار المحل"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">التصنيف</label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value as ExpenseCategory })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                  >
                    {(Object.keys(EXPENSE_CATEGORY_LABELS) as ExpenseCategory[]).map((cat) => (
                      <option key={cat} value={cat}>
                        {EXPENSE_CATEGORY_LABELS[cat]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    المبلغ ({settings.currency}) *
                  </label>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    required
                    value={form.amount || ''}
                    onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">التاريخ</label>
                <input
                  type="date"
                  required
                  value={form.expenseDate}
                  onChange={(e) => setForm({ ...form, expenseDate: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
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
                حفظ المصروف
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}

import React, { useMemo, useState } from 'react';
import {
  X,
  Plus,
  Trash2,
  AlertCircle,
  SlidersHorizontal,
} from 'lucide-react';
import {
  Category,
  CategoryLimit,
  Currency,
  PaymentMethod,
  RecurringFrequency,
  ScheduledTransaction,
} from '../types';
import { formatCurrency } from '../utils/formatters';
import { INCOME_CATEGORIES, PAYMENT_METHODS } from '../data/initialData';
import { buildTransactionAmounts, DEFAULT_USD_TO_INR_RATE } from '../utils/currency';
import { sanitizePlainText } from '../utils/sanitize';

interface ManageScheduledModalProps {
  isOpen: boolean;
  onClose: () => void;
  scheduledTransactions: ScheduledTransaction[];
  onToggleScheduled: (id: string) => void;
  onAddScheduled: (transaction: Omit<ScheduledTransaction, 'id'>) => void;
  onDeleteScheduled: (id: string) => void;
  currency: Currency;
  usdToInrRate?: number;
  categoryLimits: CategoryLimit[];
}

export const ManageScheduledModal: React.FC<ManageScheduledModalProps> = ({
  isOpen,
  onClose,
  scheduledTransactions,
  onToggleScheduled,
  onAddScheduled,
  onDeleteScheduled,
  currency,
  usdToInrRate = DEFAULT_USD_TO_INR_RATE,
  categoryLimits,
}) => {
  const [isAddingNew, setIsAddingNew] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newAmount, setNewAmount] = useState('');
  const [newCategory, setNewCategory] = useState<Category>('Rent');
  const [newType, setNewType] = useState<'expense' | 'income'>('expense');
  const [newFrequency, setNewFrequency] = useState<RecurringFrequency>('monthly');
  const [newPaymentMethod, setNewPaymentMethod] = useState<PaymentMethod>('Auto-Debit');
  const [newDay, setNewDay] = useState('5');
  const [newNotes, setNewNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const availableCategories = useMemo(() => {
    if (newType === 'income') {
      const customInc = categoryLimits
        .filter((c) => c.type === 'income')
        .map((c) => c.category);
      return Array.from(new Set([...INCOME_CATEGORIES, ...customInc]));
    }
    const exp = categoryLimits
      .filter((c) => c.type !== 'income')
      .map((c) => c.category);
    return exp.length > 0 ? exp : ['Rent', 'Subscriptions', 'EMI & Loans', 'Bills & Utilities', 'Other'];
  }, [newType, categoryLimits]);

  if (!isOpen) return null;

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedAmount = parseFloat(newAmount);
    const parsedDay = parseInt(newDay, 10);

    const cleanTitle = sanitizePlainText(newTitle, 120);
    const cleanNotes = sanitizePlainText(newNotes, 200);

    if (!cleanTitle) {
      setFormError('Please enter a description or bill name.');
      return;
    }
    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      setFormError('Please enter a valid positive amount.');
      return;
    }
    if (isNaN(parsedDay) || parsedDay < 1 || parsedDay > 31) {
      setFormError('Please select a day of the month between 1 and 31.');
      return;
    }

    const built = buildTransactionAmounts(parsedAmount, currency, usdToInrRate);

    onAddScheduled({
      title: cleanTitle,
      amountINR: built.amountINR,
      amountUSD: built.amountUSD,
      category: newCategory,
      type: newType,
      dayOfMonth: parsedDay,
      frequency: newFrequency,
      paymentMethod: newPaymentMethod,
      isActive: true,
      notes: cleanNotes || undefined,
    });

    // Reset form
    setNewTitle('');
    setNewAmount('');
    setNewDay('5');
    setNewNotes('');
    setFormError(null);
    setIsAddingNew(false);
  };

  const toMonthlyDisplay = (st: ScheduledTransaction) => {
    const base = currency === 'INR' ? st.amountINR : st.amountUSD;
    if (st.frequency === 'weekly') return base * 4.33;
    if (st.frequency === 'yearly') return base / 12;
    return base;
  };

  const totalActiveScheduledExpense = scheduledTransactions
    .filter((st) => st.isActive && st.type === 'expense')
    .reduce((sum, st) => sum + toMonthlyDisplay(st), 0);

  const totalActiveScheduledIncome = scheduledTransactions
    .filter((st) => st.isActive && st.type === 'income')
    .reduce((sum, st) => sum + toMonthlyDisplay(st), 0);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="manage-scheduled-title"
      className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto"
    >
      <div className="bg-white rounded-2xl max-w-2xl w-full border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[92vh] my-auto">
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3 bg-slate-50">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-sky-100 text-sky-800 flex items-center justify-center shrink-0">
              <SlidersHorizontal className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 id="manage-scheduled-title" className="text-base font-bold text-slate-900 font-outfit">
                Scheduled Recurring Transactions
              </h2>
              <p className="text-xs text-slate-600">
                Auto-generates due Rent, Subscriptions, EMI &amp; Salary entries without duplicates
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close scheduled recurring modal"
            className="p-2 text-slate-600 hover:text-slate-900 rounded-xl hover:bg-slate-200 transition cursor-pointer shrink-0"
            title="Close modal"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-5">
          {/* Summary Overview */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="card-hover p-3 rounded-xl bg-slate-50 border border-slate-200 hover:border-emerald-300 hover:bg-white">
              <span className="text-[11px] font-semibold text-slate-600 uppercase tracking-wider block">
                Active Recurring Inflow
              </span>
              <span className="text-lg font-black text-emerald-800 font-outfit mt-0.5 block">
                +{formatCurrency(totalActiveScheduledIncome, currency)}/mo
              </span>
              <span className="text-[10px] text-slate-600">
                {scheduledTransactions.filter((s) => s.isActive && s.type === 'income').length} scheduled income items
              </span>
            </div>

            <div className="card-hover p-3 rounded-xl bg-slate-50 border border-slate-200 hover:border-rose-300 hover:bg-white">
              <span className="text-[11px] font-semibold text-slate-600 uppercase tracking-wider block">
                Active Recurring Outflow
              </span>
              <span className="text-lg font-black text-rose-700 font-outfit mt-0.5 block">
                -{formatCurrency(totalActiveScheduledExpense, currency)}/mo
              </span>
              <span className="text-[10px] text-slate-600">
                {scheduledTransactions.filter((s) => s.isActive && s.type === 'expense').length} scheduled recurring bills
              </span>
            </div>
          </div>

          {/* Add New Section or Toggle Button */}
          {!isAddingNew ? (
            <button
              id="btn-add-scheduled-toggle"
              type="button"
              onClick={() => setIsAddingNew(true)}
              className="group btn-lift w-full py-2.5 px-4 rounded-xl border-2 border-dashed border-sky-300 bg-sky-50/50 hover:bg-sky-50 text-sky-800 text-xs font-bold flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <Plus className="w-4 h-4 text-sky-700 icon-plus-spin" />
              <span>Add Recurring Rent, Subscription, EMI, or Salary</span>
            </button>
          ) : (
            <form
              onSubmit={handleCreate}
              className="p-4 rounded-xl border border-sky-200 bg-sky-50/30 space-y-3"
            >
              <div className="flex items-center justify-between border-b border-sky-100 pb-2">
                <span className="text-xs font-bold text-sky-950 font-outfit">
                  New Scheduled Commitment
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setIsAddingNew(false);
                    setFormError(null);
                  }}
                  className="text-xs text-slate-700 hover:text-slate-900 cursor-pointer"
                >
                  Cancel
                </button>
              </div>

              {formError && (
                <div role="alert" className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label htmlFor="input-scheduled-title" className="block font-semibold text-slate-700 mb-1">
                    Title / Payee
                  </label>
                  <input
                    id="input-scheduled-title"
                    type="text"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="e.g., Apartment Rent, Netflix, Salary"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-sky-500 bg-white"
                  />
                </div>

                <div>
                  <label htmlFor="input-scheduled-amount" className="block font-semibold text-slate-700 mb-1">
                    Amount ({currency === 'INR' ? '₹' : '$'})
                  </label>
                  <input
                    id="input-scheduled-amount"
                    type="number"
                    step="any"
                    value={newAmount}
                    onChange={(e) => setNewAmount(e.target.value)}
                    placeholder="0.00"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-sky-500 bg-white"
                  />
                </div>

                <div>
                  <label htmlFor="select-scheduled-type" className="block font-semibold text-slate-700 mb-1">
                    Type
                  </label>
                  <select
                    id="select-scheduled-type"
                    value={newType}
                    onChange={(e) => {
                      const nextT = e.target.value === 'income' ? 'income' : 'expense';
                      setNewType(nextT);
                      setNewCategory(nextT === 'income' ? 'Salary' : 'Rent');
                      setNewPaymentMethod(nextT === 'income' ? 'Bank Transfer' : 'Auto-Debit');
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-sky-500 bg-white cursor-pointer"
                  >
                    <option value="expense">Expense (Outflow)</option>
                    <option value="income">Income (Deposit)</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="select-scheduled-category" className="block font-semibold text-slate-700 mb-1">
                    Category
                  </label>
                  <select
                    id="select-scheduled-category"
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value as Category)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-sky-500 bg-white cursor-pointer"
                  >
                    {availableCategories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="select-scheduled-frequency" className="block font-semibold text-slate-700 mb-1">
                    Frequency
                  </label>
                  <select
                    id="select-scheduled-frequency"
                    value={newFrequency}
                    onChange={(e) => setNewFrequency(e.target.value as RecurringFrequency)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-sky-500 bg-white cursor-pointer"
                  >
                    <option value="monthly">Monthly</option>
                    <option value="weekly">Weekly</option>
                    <option value="yearly">Yearly</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="select-scheduled-payment-method" className="block font-semibold text-slate-700 mb-1">
                    Payment Method
                  </label>
                  <select
                    id="select-scheduled-payment-method"
                    value={newPaymentMethod}
                    onChange={(e) => setNewPaymentMethod(e.target.value as PaymentMethod)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-sky-500 bg-white cursor-pointer"
                  >
                    {PAYMENT_METHODS.map((pm) => (
                      <option key={pm} value={pm}>
                        {pm}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="input-scheduled-day" className="block font-semibold text-slate-700 mb-1">
                    Day of Month (1 - 31)
                  </label>
                  <input
                    id="input-scheduled-day"
                    type="number"
                    min="1"
                    max="31"
                    value={newDay}
                    onChange={(e) => setNewDay(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-sky-500 bg-white"
                  />
                </div>

                <div>
                  <label htmlFor="input-scheduled-notes" className="block font-semibold text-slate-700 mb-1">
                    Notes (Optional)
                  </label>
                  <input
                    id="input-scheduled-notes"
                    type="text"
                    maxLength={200}
                    value={newNotes}
                    onChange={(e) => setNewNotes(e.target.value)}
                    placeholder="e.g., Auto-debited on 5th"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-sky-500 bg-white"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsAddingNew(false)}
                  className="btn-lift px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  id="btn-save-scheduled-item"
                  type="submit"
                  className="btn-cta px-4 py-1.5 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-xs font-bold transition cursor-pointer shadow-xs"
                >
                  Save Scheduled Item
                </button>
              </div>
            </form>
          )}

          {/* List of Scheduled Transactions */}
          <div className="space-y-2">
            <span className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
              Configured Recurring Schedule ({scheduledTransactions.length})
            </span>

            {scheduledTransactions.length === 0 ? (
              <div className="text-center py-6 text-slate-600 text-xs">
                No scheduled recurring transactions configured.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                {scheduledTransactions.map((st) => {
                  const amt = currency === 'INR' ? st.amountINR : st.amountUSD;
                  const isExpense = st.type === 'expense';

                  return (
                    <div
                      key={st.id}
                      className={`row-hover p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs transition ${
                        st.isActive ? 'bg-white hover:bg-slate-50/80' : 'bg-slate-50/50 opacity-70 hover:opacity-90'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <input
                          type="checkbox"
                          checked={st.isActive}
                          aria-label={`Toggle active status for ${st.title}`}
                          onChange={() => onToggleScheduled(st.id)}
                          className="w-4 h-4 rounded text-sky-700 focus:ring-sky-600 border-slate-300 cursor-pointer shrink-0"
                          title="Toggle active for forecast & auto-generation"
                        />

                        <div className="w-7 h-7 rounded-lg bg-slate-100 flex items-center justify-center shrink-0 text-slate-800">
                          <span className="text-[11px] font-bold">
                            {st.dayOfMonth}
                          </span>
                        </div>

                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-bold text-slate-900 truncate">
                              {st.title}
                            </span>
                            <span
                              className={`text-[10px] px-1.5 py-0.5 rounded font-extrabold ${
                                isExpense
                                  ? 'bg-rose-50 text-rose-800 border border-rose-200'
                                  : 'bg-emerald-100 text-emerald-900 border border-emerald-200'
                              }`}
                            >
                              {isExpense ? 'Bill' : 'Income'}
                            </span>
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-bold uppercase">
                              {st.frequency}
                            </span>
                          </div>
                          <span className="text-[11px] text-slate-600">
                            Day {st.dayOfMonth} · {st.category}
                            {st.paymentMethod && ` · ${st.paymentMethod}`}
                            {st.notes && ` · ${st.notes}`}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-3 shrink-0">
                        <span
                          className={`font-black font-outfit text-sm ${
                            isExpense ? 'text-rose-700' : 'text-emerald-800'
                          }`}
                        >
                          {isExpense ? '-' : '+'}
                          {formatCurrency(amt, currency)}
                        </span>

                        <button
                          type="button"
                          onClick={() => onDeleteScheduled(st.id)}
                          aria-label={`Remove recurring item ${st.title}`}
                          className="group btn-soft p-1.5 text-slate-600 hover:text-rose-700 rounded-lg hover:bg-rose-50 transition cursor-pointer"
                          title="Remove recurring item"
                        >
                          <Trash2 className="w-3.5 h-3.5 icon-wiggle" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 py-3 border-t border-slate-100 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <span className="text-slate-600">
            Due recurring items auto-generate once per period and factor into your Monthly forecast.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="btn-cta px-4 py-2 bg-slate-800 text-white rounded-xl font-bold hover:bg-slate-900 transition cursor-pointer self-end sm:self-auto"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};

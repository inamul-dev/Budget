import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  ArrowDownRight,
  ArrowUpRight,
  ArrowLeftRight,
  Paperclip,
  Repeat,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  Category,
  CategoryLimit,
  Currency,
  PaymentMethod,
  RecurringFrequency,
  ScheduledTransaction,
  Transaction,
  TransactionReceipt,
  TransactionType,
} from '../types';
import { INCOME_CATEGORIES, PAYMENT_METHODS } from '../data/initialData';
import { buildTransactionAmounts, getTransactionDisplayAmount } from '../utils/currency';
import { inferCategoryFromText } from '../utils/formatters';
import { sanitizePlainText } from '../utils/sanitize';

interface AddTransactionModalProps {
  isOpen: boolean;
  onClose: () => void;
  currency: Currency;
  usdToInrRate: number;
  categoryLimits: CategoryLimit[];
  preselectedCategory?: Category;
  editingTransaction?: Transaction | null;
  onAddTransaction: (tx: Omit<Transaction, 'id'>) => void;
  onEditTransaction?: (tx: Transaction) => void;
  onCreateRecurring?: (sched: Omit<ScheduledTransaction, 'id'>) => void;
}

export const AddTransactionModal: React.FC<AddTransactionModalProps> = ({
  isOpen,
  onClose,
  currency,
  usdToInrRate,
  categoryLimits,
  preselectedCategory,
  editingTransaction,
  onAddTransaction,
  onEditTransaction,
  onCreateRecurring,
}) => {
  const [type, setType] = useState<TransactionType>('expense');
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState<Category>(preselectedCategory || 'Food & Dining');
  const [categoryTouchedManually, setCategoryTouchedManually] = useState(false);
  const [wasAutoSuggested, setWasAutoSuggested] = useState(false);
  const [date, setDate] = useState<string>(() => new Date().toISOString().split('T')[0]);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('UPI');
  const [transferToAccount, setTransferToAccount] = useState('');
  const [notes, setNotes] = useState('');
  const [isRecurring, setIsRecurring] = useState(false);
  const [recurringFrequency, setRecurringFrequency] = useState<RecurringFrequency>('monthly');
  const [receipt, setReceipt] = useState<TransactionReceipt | undefined>(undefined);
  const [validationError, setValidationError] = useState('');
  const [botHoneypot, setBotHoneypot] = useState('');

  const expenseCategories = useMemo(() => {
    const list = categoryLimits
      .filter((c) => c.type !== 'income')
      .map((c) => c.category);
    return list.length > 0 ? list : ['Food & Dining', 'Groceries', 'Other'];
  }, [categoryLimits]);

  const incomeCategories = useMemo(() => {
    const customIncome = categoryLimits
      .filter((c) => c.type === 'income')
      .map((c) => c.category);
    return Array.from(new Set([...INCOME_CATEGORIES, ...customIncome]));
  }, [categoryLimits]);

  useEffect(() => {
    if (!isOpen) return;
    setValidationError('');
    setWasAutoSuggested(false);
    setIsRecurring(false);
    setRecurringFrequency('monthly');

    if (editingTransaction) {
      setType(editingTransaction.type);
      setTitle(editingTransaction.title);
      const dispAmt = getTransactionDisplayAmount(editingTransaction, currency, usdToInrRate);
      setAmount(String(dispAmt));
      setCategory(editingTransaction.category);
      setCategoryTouchedManually(true);
      setDate(editingTransaction.date);
      setPaymentMethod(editingTransaction.paymentMethod || 'UPI');
      setTransferToAccount(editingTransaction.transferToAccount || '');
      setNotes(editingTransaction.notes || '');
      setReceipt(editingTransaction.receipt);
      return;
    }

    setTitle('');
    setAmount('');
    setNotes('');
    setTransferToAccount('');
    setPaymentMethod('UPI');
    setReceipt(undefined);
    setDate(new Date().toISOString().split('T')[0]);

    if (preselectedCategory) {
      const isIncCat = incomeCategories.includes(preselectedCategory);
      setType(isIncCat ? 'income' : 'expense');
      setCategory(preselectedCategory);
      setCategoryTouchedManually(true);
    } else {
      setType('expense');
      setCategory(expenseCategories[0] || 'Food & Dining');
      setCategoryTouchedManually(false);
    }
  }, [isOpen, editingTransaction, preselectedCategory, currency, usdToInrRate, expenseCategories, incomeCategories]);

  // Auto-suggest category from description/notes when user hasn't manually overridden it
  useEffect(() => {
    if (!isOpen || editingTransaction || categoryTouchedManually || type === 'transfer') return;
    const combined = `${title} ${notes}`.trim();
    if (combined.length < 3) return;
    const pool = type === 'income' ? incomeCategories : expenseCategories;
    const suggested = inferCategoryFromText(combined, type, pool);
    if (pool.includes(suggested) && suggested !== category) {
      setCategory(suggested);
      setWasAutoSuggested(true);
    }
  }, [
    isOpen,
    editingTransaction,
    categoryTouchedManually,
    type,
    title,
    notes,
    expenseCategories,
    incomeCategories,
    category,
  ]);

  if (!isOpen) return null;

  const handleTypeSwitch = (nextType: TransactionType) => {
    setType(nextType);
    setWasAutoSuggested(false);
    if (!editingTransaction) {
      setCategoryTouchedManually(false);
      if (nextType === 'income') {
        setCategory(incomeCategories[0] || 'Salary');
        setPaymentMethod('Bank Transfer');
      } else if (nextType === 'expense') {
        setCategory(expenseCategories[0] || 'Food & Dining');
        setPaymentMethod('UPI');
      }
    }
  };

  const handleReceiptSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 1_500_000) {
      setValidationError('Receipt file must be under 1.5 MB.');
      return;
    }
    const cleanName = sanitizePlainText(file.name, 100) || 'receipt';
    if (file.type.startsWith('image/') && file.size <= 350_000) {
      const reader = new FileReader();
      reader.onload = () => {
        const result = typeof reader.result === 'string' ? reader.result : undefined;
        setReceipt({
          name: cleanName,
          type: file.type,
          dataUrl: result && result.startsWith('data:image/') ? result : undefined,
        });
      };
      reader.readAsDataURL(file);
    } else {
      setReceipt({
        name: cleanName,
        type: file.type || 'application/pdf',
      });
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError('');

    if (botHoneypot.trim().length > 0) {
      setValidationError('Automated submission rejected.');
      return;
    }

    const cleanTitle = sanitizePlainText(title, 120);
    if (!cleanTitle || cleanTitle.length < 2) {
      setValidationError('Please enter a description with at least 2 characters.');
      return;
    }

    const amtNum = parseFloat(amount);
    if (isNaN(amtNum) || amtNum <= 0) {
      setValidationError('Please enter a valid positive amount.');
      return;
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setValidationError('Please choose a valid transaction date.');
      return;
    }
    const minDate = '2000-01-01';
    const maxFuture = new Date(Date.now() + 365 * 86400000).toISOString().split('T')[0];
    if (date < minDate || date > maxFuture) {
      setValidationError(`Date must be between ${minDate} and ${maxFuture}.`);
      return;
    }

    const cleanNotes = sanitizePlainText(notes, 200);
    const cleanTransferTo = sanitizePlainText(transferToAccount, 80);
    const resolvedCategory: Category =
      type === 'transfer'
        ? 'Other'
        : category;

    const builtAmounts = buildTransactionAmounts(amtNum, currency, usdToInrRate);

    if (editingTransaction && onEditTransaction) {
      onEditTransaction({
        ...editingTransaction,
        title: cleanTitle,
        ...builtAmounts,
        category: resolvedCategory,
        type,
        date,
        paymentMethod,
        transferToAccount: type === 'transfer' && cleanTransferTo ? cleanTransferTo : undefined,
        notes: cleanNotes || undefined,
        receipt,
      });
      onClose();
      return;
    }

    const currentPeriod = date.slice(0, 7);
    let recurringId: string | undefined;
    let recurringPeriod: string | undefined;

    if (isRecurring && type !== 'transfer' && onCreateRecurring) {
      const dayOfMonth = Math.min(31, Math.max(1, parseInt(date.split('-')[2], 10) || 1));
      recurringPeriod =
        recurringFrequency === 'yearly' ? date.slice(0, 4) : currentPeriod;
      onCreateRecurring({
        title: cleanTitle,
        amountINR: builtAmounts.amountINR,
        amountUSD: builtAmounts.amountUSD,
        category: resolvedCategory,
        type,
        dayOfMonth,
        frequency: recurringFrequency,
        paymentMethod,
        isActive: true,
        notes: cleanNotes || undefined,
        lastGeneratedPeriod: recurringPeriod,
      });
    }

    onAddTransaction({
      title: cleanTitle,
      ...builtAmounts,
      category: resolvedCategory,
      type,
      date,
      source: 'manual',
      paymentMethod,
      transferToAccount: type === 'transfer' && cleanTransferTo ? cleanTransferTo : undefined,
      notes: cleanNotes || undefined,
      receipt,
      recurringId,
      recurringPeriod,
    });

    onClose();
  };

  const activeCategoryOptions = type === 'income' ? incomeCategories : expenseCategories;

  return (
    <div
      id="add-transaction-modal-backdrop"
      className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-start sm:items-center justify-center p-3 sm:p-4 z-50 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-transaction-modal-title"
    >
      <div
        id="add-transaction-modal-content"
        className="bg-white rounded-3xl max-w-md w-full max-h-[92vh] overflow-y-auto p-4 sm:p-6 shadow-2xl border border-slate-100 my-auto relative space-y-4"
      >
        <div className="flex items-center justify-between pb-3 border-b border-slate-100 gap-2">
          <div>
            <h3
              id="add-transaction-modal-title"
              className="text-base sm:text-lg font-black text-slate-900 font-outfit"
            >
              {editingTransaction ? 'Edit Transaction' : 'Add Transaction'}
            </h3>
            <p className="text-xs text-slate-600">
              {editingTransaction
                ? `Update entry details in ${currency} (${currency === 'INR' ? '₹' : '$'})`
                : `Log an expense, income, or transfer in ${currency} (${currency === 'INR' ? '₹' : '$'})`}
            </p>
          </div>
          <button
            id="btn-close-add-tx-modal"
            type="button"
            onClick={onClose}
            aria-label="Close transaction modal"
            className="btn-soft p-1.5 rounded-xl hover:bg-slate-100 text-slate-600 transition cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Expense vs Income vs Transfer Switch */}
        <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-xl" role="tablist" aria-label="Transaction type">
          <button
            id="btn-tx-type-expense"
            type="button"
            role="tab"
            aria-selected={type === 'expense'}
            onClick={() => handleTypeSwitch('expense')}
            className={`group btn-soft py-1.5 px-2 text-xs font-bold rounded-lg transition flex items-center justify-center gap-1 cursor-pointer ${
              type === 'expense'
                ? 'bg-rose-700 text-white shadow-xs'
                : 'text-slate-700 hover:text-slate-900'
            }`}
          >
            <ArrowDownRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Expense</span>
          </button>
          <button
            id="btn-tx-type-income"
            type="button"
            role="tab"
            aria-selected={type === 'income'}
            onClick={() => handleTypeSwitch('income')}
            className={`group btn-soft py-1.5 px-2 text-xs font-bold rounded-lg transition flex items-center justify-center gap-1 cursor-pointer ${
              type === 'income'
                ? 'bg-emerald-700 text-white shadow-xs'
                : 'text-slate-700 hover:text-slate-900'
            }`}
          >
            <ArrowUpRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Income</span>
          </button>
          <button
            id="btn-tx-type-transfer"
            type="button"
            role="tab"
            aria-selected={type === 'transfer'}
            onClick={() => handleTypeSwitch('transfer')}
            className={`group btn-soft py-1.5 px-2 text-xs font-bold rounded-lg transition flex items-center justify-center gap-1 cursor-pointer ${
              type === 'transfer'
                ? 'bg-blue-700 text-white shadow-xs'
                : 'text-slate-700 hover:text-slate-900'
            }`}
          >
            <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Transfer</span>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          {/* Honeypot Field */}
          <div className="hidden" aria-hidden="true">
            <input
              type="text"
              name="bot_field_trap"
              value={botHoneypot}
              onChange={(e) => setBotHoneypot(e.target.value)}
              tabIndex={-1}
              autoComplete="off"
            />
          </div>

          {validationError && (
            <div
              id="tx-modal-validation-error"
              role="alert"
              className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 font-semibold"
            >
              {validationError}
            </div>
          )}

          <div>
            <label htmlFor="input-new-tx-title" className="block text-xs font-bold text-slate-700 mb-1">
              {type === 'transfer' ? 'Transfer Description' : 'Description / Merchant Name'}
            </label>
            <input
              id="input-new-tx-title"
              type="text"
              placeholder={
                type === 'expense'
                  ? 'e.g. BigBasket Groceries, Swiggy, Apartment Rent'
                  : type === 'income'
                  ? 'e.g. Monthly Salary, Freelance Project, FD Interest'
                  : 'e.g. Savings Vault Transfer, Wallet Top-up'
              }
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              required
              autoFocus
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="input-new-tx-amount" className="block text-xs font-bold text-slate-700 mb-1">
                Amount ({currency})
              </label>
              <div className="relative">
                <span className="absolute left-3 top-2 text-xs font-bold text-slate-600">
                  {currency === 'INR' ? '₹' : '$'}
                </span>
                <input
                  id="input-new-tx-amount"
                  type="number"
                  step="any"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="0.00"
                  className="w-full pl-7 pr-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500 font-outfit font-bold"
                  required
                />
              </div>
            </div>

            <div>
              <label htmlFor="input-new-tx-date" className="block text-xs font-bold text-slate-700 mb-1">
                Date
              </label>
              <input
                id="input-new-tx-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {type !== 'transfer' && (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="select-new-tx-category" className="block text-xs font-bold text-slate-700">
                    Category
                  </label>
                  {wasAutoSuggested && (
                    <span
                      id="badge-category-autosuggested"
                      className="inline-flex items-center gap-0.5 text-[10px] font-bold text-emerald-900 bg-emerald-100 px-1.5 py-0.5 rounded"
                    >
                      <Sparkles className="w-2.5 h-2.5" aria-hidden="true" />
                      Suggested
                    </span>
                  )}
                </div>
                <select
                  id="select-new-tx-category"
                  value={category}
                  onChange={(e) => {
                    setCategory(e.target.value as Category);
                    setCategoryTouchedManually(true);
                    setWasAutoSuggested(false);
                  }}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white"
                >
                  {activeCategoryOptions.map((catName) => (
                    <option key={catName} value={catName}>
                      {catName}
                    </option>
                  ))}
                  {!activeCategoryOptions.includes(category) && (
                    <option value={category}>{category}</option>
                  )}
                </select>
              </div>
            )}

            <div className={type === 'transfer' ? 'sm:col-span-2' : ''}>
              <label
                htmlFor="select-new-tx-payment-method"
                className="block text-xs font-bold text-slate-700 mb-1"
              >
                Payment Method
              </label>
              <select
                id="select-new-tx-payment-method"
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white"
              >
                {PAYMENT_METHODS.map((pm) => (
                  <option key={pm} value={pm}>
                    {pm}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {type === 'transfer' && (
            <div>
              <label htmlFor="input-new-tx-transfer-to" className="block text-xs font-bold text-slate-700 mb-1">
                Destination Account / Goal (Optional)
              </label>
              <input
                id="input-new-tx-transfer-to"
                type="text"
                placeholder="e.g. Emergency Fund, Index SIP, Joint Account"
                value={transferToAccount}
                onChange={(e) => setTransferToAccount(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          )}

          <div>
            <div className="flex items-center justify-between mb-1">
              <label htmlFor="input-new-tx-notes" className="block text-xs font-bold text-slate-700">
                Optional Notes
              </label>
              <span
                id="tx-notes-char-count"
                className={`text-[10px] font-semibold ${
                  notes.length >= 190 ? 'text-amber-800' : 'text-slate-600'
                }`}
              >
                {notes.length}/200
              </span>
            </div>
            <input
              id="input-new-tx-notes"
              type="text"
              maxLength={200}
              placeholder="e.g. Split with roomie, invoice reference"
              value={notes}
              onChange={(e) => setNotes(e.target.value.slice(0, 200))}
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          {/* Recurring Toggle (only on new Expense/Income) */}
          {!editingTransaction && type !== 'transfer' && onCreateRecurring && (
            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
              <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-800">
                <input
                  id="checkbox-new-tx-recurring"
                  type="checkbox"
                  checked={isRecurring}
                  onChange={(e) => setIsRecurring(e.target.checked)}
                  className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                />
                <Repeat className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                <span>Repeat automatically</span>
              </label>
              {isRecurring && (
                <select
                  id="select-new-tx-recurring-freq"
                  aria-label="Recurring frequency"
                  value={recurringFrequency}
                  onChange={(e) => setRecurringFrequency(e.target.value as RecurringFrequency)}
                  className="px-2 py-1 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-800"
                >
                  <option value="monthly">Monthly</option>
                  <option value="weekly">Weekly</option>
                  <option value="yearly">Yearly</option>
                </select>
              )}
            </div>
          )}

          {/* Optional Receipt Attachment */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <label
              htmlFor="input-new-tx-receipt"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-semibold cursor-pointer"
            >
              <Paperclip className="w-3.5 h-3.5 text-slate-600" aria-hidden="true" />
              <span>{receipt ? 'Change receipt' : 'Attach receipt (optional)'}</span>
              <input
                id="input-new-tx-receipt"
                type="file"
                accept="image/*,.pdf"
                onChange={handleReceiptSelected}
                className="sr-only"
              />
            </label>

            {receipt && (
              <div className="flex items-center gap-2 min-w-0">
                {receipt.dataUrl && (
                  <img
                    src={receipt.dataUrl}
                    alt="Receipt preview"
                    className="w-7 h-7 rounded object-cover border border-slate-200 shrink-0"
                  />
                )}
                <span className="text-[11px] font-medium text-slate-700 truncate max-w-[140px]">
                  {receipt.name}
                </span>
                <button
                  type="button"
                  onClick={() => setReceipt(undefined)}
                  aria-label="Remove attached receipt"
                  className="p-1 text-slate-600 hover:text-rose-700 cursor-pointer"
                  title="Remove receipt"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="btn-lift px-3.5 py-2 text-xs rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              id="btn-save-new-tx"
              type="submit"
              className="btn-cta px-5 py-2 text-xs rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold transition shadow-xs hover:shadow-md hover:shadow-emerald-700/25 cursor-pointer"
            >
              {editingTransaction ? 'Update Transaction' : 'Save Transaction'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

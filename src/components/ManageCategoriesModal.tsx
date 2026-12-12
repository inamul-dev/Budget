import React, { useState } from 'react';
import { Plus, RotateCcw, Trash2, X, Check } from 'lucide-react';
import { CategoryLimit, Currency } from '../types';
import {
  buildTransactionAmounts,
  DEFAULT_USD_TO_INR_RATE,
  getCategoryLimitDisplayAmount,
} from '../utils/currency';
import { formatCurrency } from '../utils/formatters';
import { sanitizePlainText } from '../utils/sanitize';
import {
  CategoryIcon,
  CUSTOM_CATEGORY_COLOR_OPTIONS,
  CUSTOM_CATEGORY_ICON_OPTIONS,
} from './CategoryIcon';

interface ManageCategoriesModalProps {
  isOpen: boolean;
  onClose: () => void;
  currency: Currency;
  usdToInrRate?: number;
  categoryLimits: CategoryLimit[];
  onAddCustomCategory: (cat: CategoryLimit) => void;
  onDeleteCustomCategory: (categoryName: string) => void;
  onResetDefaultCategories: () => void;
}

export const ManageCategoriesModal: React.FC<ManageCategoriesModalProps> = ({
  isOpen,
  onClose,
  currency,
  usdToInrRate = DEFAULT_USD_TO_INR_RATE,
  categoryLimits,
  onAddCustomCategory,
  onDeleteCustomCategory,
  onResetDefaultCategories,
}) => {
  const [name, setName] = useState('');
  const [catType, setCatType] = useState<'expense' | 'income'>('expense');
  const [group503020, setGroup503020] = useState<'needs' | 'wants' | 'savings'>('wants');
  const [iconName, setIconName] = useState('ShoppingBag');
  const [color, setColor] = useState(CUSTOM_CATEGORY_COLOR_OPTIONS[0]);
  const [limitVal, setLimitVal] = useState('');
  const [error, setError] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);

  if (!isOpen) return null;

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const cleanName = sanitizePlainText(name, 48);
    if (!cleanName || cleanName.length < 2) {
      setError('Enter a category name of at least 2 characters.');
      return;
    }
    if (
      categoryLimits.some(
        (c) => c.category.toLowerCase() === cleanName.toLowerCase()
      )
    ) {
      setError('A category with this name already exists.');
      return;
    }

    const parsedLimit = Math.max(0, parseFloat(limitVal) || 0);
    const amounts = buildTransactionAmounts(parsedLimit, currency, usdToInrRate);

    onAddCustomCategory({
      category: cleanName,
      limitINR: amounts.amountINR,
      limitUSD: amounts.amountUSD,
      baseLimitAmount: parsedLimit,
      baseLimitCurrency: currency,
      color,
      iconName,
      emoji: '',
      type: catType,
      isCustom: true,
      group503020,
    });

    setName('');
    setLimitVal('');
    setError('');
  };

  return (
    <div
      id="manage-categories-modal-backdrop"
      className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="manage-categories-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        id="manage-categories-modal"
        className="w-full max-w-2xl bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh] my-auto"
      >
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 bg-slate-900 text-white flex items-center justify-between gap-3 shrink-0">
          <div>
            <h2 id="manage-categories-title" className="font-bold text-base font-outfit">
              Custom &amp; Starter Categories
            </h2>
            <p className="text-xs text-slate-200">
              Create custom categories with icon and color, or restore default categories.
            </p>
          </div>
          <button
            id="btn-close-manage-categories"
            type="button"
            onClick={onClose}
            aria-label="Close manage categories"
            className="p-2 rounded-xl hover:bg-white/10 text-slate-200 hover:text-white cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="p-4 sm:p-6 overflow-y-auto space-y-6">
          {/* Create Custom Category Form */}
          <form
            onSubmit={handleCreate}
            className="p-4 rounded-2xl border border-emerald-200 bg-emerald-50/40 space-y-3"
          >
            <h3 className="text-xs font-bold text-emerald-950 uppercase tracking-wider">
              Add Custom Category
            </h3>

            {error && (
              <div role="alert" className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div>
                <label htmlFor="input-custom-cat-name" className="block font-bold text-slate-700 mb-1">
                  Category Name
                </label>
                <input
                  id="input-custom-cat-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Pet Care, Parents"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>

              <div>
                <label htmlFor="input-custom-cat-limit" className="block font-bold text-slate-700 mb-1">
                  Monthly Limit ({currency})
                </label>
                <input
                  id="input-custom-cat-limit"
                  type="number"
                  min="0"
                  step="any"
                  value={limitVal}
                  onChange={(e) => setLimitVal(e.target.value)}
                  placeholder="0"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>

              <div>
                <span className="block font-bold text-slate-700 mb-1">Type / 50-30-20</span>
                <div className="grid grid-cols-2 gap-1.5">
                  <select
                    aria-label="Category type"
                    value={catType}
                    onChange={(e) => setCatType(e.target.value as 'expense' | 'income')}
                    className="px-2 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold"
                  >
                    <option value="expense">Expense</option>
                    <option value="income">Income</option>
                  </select>
                  <select
                    aria-label="50-30-20 bucket"
                    value={group503020}
                    onChange={(e) => setGroup503020(e.target.value as 'needs' | 'wants' | 'savings')}
                    className="px-2 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold"
                  >
                    <option value="needs">Needs</option>
                    <option value="wants">Wants</option>
                    <option value="savings">Savings</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Icon Picker */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-bold text-slate-700 block">Pick Icon</span>
              <div className="flex flex-wrap gap-1.5">
                {CUSTOM_CATEGORY_ICON_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setIconName(opt.id)}
                    aria-label={`Select ${opt.label} icon`}
                    aria-pressed={iconName === opt.id}
                    title={opt.label}
                    className={`p-2 rounded-xl border transition cursor-pointer ${
                      iconName === opt.id
                        ? 'border-emerald-700 bg-white ring-2 ring-emerald-200'
                        : 'border-slate-200 bg-white/70 hover:bg-white'
                    }`}
                  >
                    <CategoryIcon iconName={opt.id} color={color} size="sm" />
                  </button>
                ))}
              </div>
            </div>

            {/* Color Picker */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-bold text-slate-700 mr-1">Color:</span>
                {CUSTOM_CATEGORY_COLOR_OPTIONS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setColor(c)}
                    aria-label={`Color ${c}`}
                    style={{ backgroundColor: c }}
                    className={`w-6 h-6 rounded-full flex items-center justify-center transition cursor-pointer ${
                      color === c ? 'ring-2 ring-offset-2 ring-slate-900 scale-110' : ''
                    }`}
                  >
                    {color === c && <Check className="w-3 h-3 text-white" />}
                  </button>
                ))}
              </div>

              <button
                id="btn-add-custom-category"
                type="submit"
                className="btn-cta px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Category</span>
              </button>
            </div>
          </form>

          {/* Active Categories List */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                Active Categories ({categoryLimits.length})
              </span>
              {!confirmReset ? (
                <button
                  id="btn-restore-default-categories"
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="text-xs font-bold text-rose-700 hover:text-rose-800 inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Reset Categories to Defaults</span>
                </button>
              ) : (
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-semibold text-rose-800">Restore defaults?</span>
                  <button
                    id="btn-confirm-restore-defaults"
                    type="button"
                    onClick={() => {
                      onResetDefaultCategories();
                      setConfirmReset(false);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-rose-700 text-white font-bold cursor-pointer"
                  >
                    Confirm
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="px-2.5 py-1 rounded-lg bg-slate-200 text-slate-800 font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-60 overflow-y-auto pr-1">
              {categoryLimits.map((cl) => {
                const limitDisplay = getCategoryLimitDisplayAmount(cl, currency, usdToInrRate);
                return (
                  <div
                    key={cl.category}
                    className="p-2.5 rounded-xl border border-slate-200 bg-slate-50/70 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <CategoryIcon
                        category={cl.category}
                        iconName={cl.iconName}
                        color={cl.color}
                        size="sm"
                        showBackground
                      />
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 truncate flex items-center gap-1.5">
                          <span>{cl.category}</span>
                          {cl.isCustom && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-900 font-bold">
                              Custom
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] text-slate-600">
                          Limit: {formatCurrency(limitDisplay, currency)}
                        </span>
                      </div>
                    </div>

                    {cl.isCustom && (
                      <button
                        type="button"
                        onClick={() => onDeleteCustomCategory(cl.category)}
                        aria-label={`Remove ${cl.category} custom category`}
                        className="p-1.5 text-slate-600 hover:text-rose-700 rounded-lg hover:bg-rose-50 cursor-pointer"
                        title="Remove custom category"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className="px-4 sm:px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};

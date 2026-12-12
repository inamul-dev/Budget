import React, { useState } from 'react';
import {
  RotateCcw,
  AlertTriangle,
  CheckCircle2,
  Trash2,
  Sliders,
  X,
  Undo2,
} from 'lucide-react';
import { CategoryLimit, Currency } from '../types';
import { formatCurrency } from '../utils/formatters';

interface ResetAllCategoriesModalProps {
  isOpen: boolean;
  onClose: () => void;
  monthName: string;
  year: number;
  totalExpense: number;
  currency: Currency;
  categoryLimits: CategoryLimit[];
  overBudgetCount: number;
  onResetAllSpend: () => void;
  onResetAllLimitsToDefault: () => void;
  onResetAllToZero: () => void;
}

export const ResetAllCategoriesModal: React.FC<ResetAllCategoriesModalProps> = ({
  isOpen,
  onClose,
  monthName,
  year,
  totalExpense,
  currency,
  categoryLimits,
  overBudgetCount,
  onResetAllSpend,
  onResetAllLimitsToDefault,
  onResetAllToZero,
}) => {
  const [selectedAction, setSelectedAction] = useState<'spend' | 'limits' | 'both'>('spend');
  const [isConfirming, setIsConfirming] = useState(false);

  if (!isOpen) return null;

  const handleExecute = () => {
    if (selectedAction === 'spend') {
      onResetAllSpend();
    } else if (selectedAction === 'limits') {
      onResetAllLimitsToDefault();
    } else {
      onResetAllToZero();
    }
    setIsConfirming(false);
    onClose();
  };

  return (
    <div
      id="reset-all-categories-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reset-all-categories-title"
      className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        id="reset-all-categories-modal"
        className="bg-white w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-3xl shadow-2xl border border-slate-200 my-auto animate-in fade-in zoom-in-95 duration-200"
      >
        {/* Header */}
        <div className="bg-gradient-to-r from-rose-50 via-amber-50 to-slate-50 p-4 sm:p-6 border-b border-slate-200 relative">
          <button
            id="btn-close-reset-categories"
            type="button"
            onClick={onClose}
            aria-label="Close reset categories modal"
            className="absolute top-4 right-4 p-2 rounded-xl text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 transition cursor-pointer"
            title="Close modal"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>

          <div className="flex items-center gap-3 pr-8">
            <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-rose-700 text-white flex items-center justify-center shadow-md shrink-0">
              <RotateCcw className="w-6 h-6" aria-hidden="true" />
            </div>
            <div>
              <h3 id="reset-all-categories-title" className="text-lg sm:text-xl font-black text-slate-900 font-outfit">
                Reset All Categories
              </h3>
              <p className="text-xs text-slate-600 mt-0.5">
                Clear monthly spending, restore default Indian &amp; starter categories, or zero limits
              </p>
            </div>
          </div>

          <div className="mt-4 p-3.5 bg-white rounded-2xl border border-slate-200/80 shadow-2xs flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wider block">
                Active Month: {monthName} {year}
              </span>
              <span className="text-lg font-black text-slate-900 font-outfit">
                {formatCurrency(totalExpense, currency)} Total Spent
              </span>
            </div>
            {overBudgetCount > 0 ? (
              <div className="flex items-center gap-1.5 px-3 py-1 bg-rose-100 text-rose-900 rounded-xl text-xs font-bold">
                <AlertTriangle className="w-4 h-4 text-rose-700" aria-hidden="true" />
                <span>{overBudgetCount} Over Budget</span>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 px-3 py-1 bg-emerald-100 text-emerald-900 rounded-xl text-xs font-bold">
                <CheckCircle2 className="w-4 h-4 text-emerald-700" aria-hidden="true" />
                <span>Within Budget</span>
              </div>
            )}
          </div>
        </div>

        {/* Modal Body: Option Selection */}
        <div className="p-4 sm:p-6 space-y-4" role="radiogroup" aria-label="Choose reset action">
          <span className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
            Choose Reset Action:
          </span>

          {/* Option 1: Reset Monthly Spend to 0 */}
          <div
            role="radio"
            tabIndex={0}
            aria-checked={selectedAction === 'spend'}
            onClick={() => setSelectedAction('spend')}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setSelectedAction('spend');
              }
            }}
            className={`card-hover p-4 rounded-2xl border-2 transition cursor-pointer flex items-start gap-3.5 ${
              selectedAction === 'spend'
                ? 'border-rose-600 bg-rose-50/40'
                : 'border-slate-200 hover:border-slate-300 bg-white'
            }`}
          >
            <div
              className={`w-5 h-5 rounded-full border-2 mt-0.5 flex items-center justify-center shrink-0 ${
                selectedAction === 'spend'
                  ? 'border-rose-700 bg-rose-700 text-white'
                  : 'border-slate-400'
              }`}
            >
              {selectedAction === 'spend' && <div className="w-2 h-2 rounded-full bg-white" />}
            </div>
            <div className="flex-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-sm font-bold text-slate-900 flex flex-wrap items-center gap-2">
                  <span>Reset Monthly Spend to {formatCurrency(0, currency)}</span>
                  <span className="text-[10px] bg-rose-100 text-rose-900 px-2 py-0.5 rounded-md font-extrabold">
                    Recommended
                  </span>
                </h4>
                <RotateCcw className="w-4 h-4 text-rose-700 shrink-0" aria-hidden="true" />
              </div>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                Clears expense transactions recorded for <strong>{monthName} {year}</strong> across all {categoryLimits.length} categories. Your category limits and income remain intact.
              </p>
            </div>
          </div>

          {/* Option 2: Reset Categories & Limits to Default */}
          <div
            role="radio"
            tabIndex={0}
            aria-checked={selectedAction === 'limits'}
            onClick={() => setSelectedAction('limits')}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setSelectedAction('limits');
              }
            }}
            className={`card-hover p-4 rounded-2xl border-2 transition cursor-pointer flex items-start gap-3.5 ${
              selectedAction === 'limits'
                ? 'border-rose-600 bg-rose-50/40'
                : 'border-slate-200 hover:border-slate-300 bg-white'
            }`}
          >
            <div
              className={`w-5 h-5 rounded-full border-2 mt-0.5 flex items-center justify-center shrink-0 ${
                selectedAction === 'limits'
                  ? 'border-rose-700 bg-rose-700 text-white'
                  : 'border-slate-400'
              }`}
            >
              {selectedAction === 'limits' && <div className="w-2 h-2 rounded-full bg-white" />}
            </div>
            <div className="flex-1">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-sm font-bold text-slate-900">
                  Restore Default Categories &amp; Limits
                </h4>
                <Sliders className="w-4 h-4 text-slate-600 shrink-0" aria-hidden="true" />
              </div>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                Restores default Indian budget categories (Groceries, Rent, EMI &amp; Loans, Insurance, SIP &amp; Investments, Subscriptions, UPI Transfers) and default limits.
              </p>
            </div>
          </div>

          {/* Option 3: Reset Everything to 0 */}
          <div
            role="radio"
            tabIndex={0}
            aria-checked={selectedAction === 'both'}
            onClick={() => setSelectedAction('both')}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setSelectedAction('both');
              }
            }}
            className={`card-hover p-4 rounded-2xl border-2 transition cursor-pointer flex items-start gap-3.5 ${
              selectedAction === 'both'
                ? 'border-rose-600 bg-rose-50/40'
                : 'border-slate-200 hover:border-slate-300 bg-white'
            }`}
          >
            <div
              className={`w-5 h-5 rounded-full border-2 mt-0.5 flex items-center justify-center shrink-0 ${
                selectedAction === 'both'
                  ? 'border-rose-700 bg-rose-700 text-white'
                  : 'border-slate-400'
              }`}
            >
              {selectedAction === 'both' && <div className="w-2 h-2 rounded-full bg-white" />}
            </div>
            <div className="flex-1">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-sm font-bold text-slate-900">
                  Reset Both (Spend + Limits to 0)
                </h4>
                <Trash2 className="w-4 h-4 text-slate-600 shrink-0" aria-hidden="true" />
              </div>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                Sets all category budget limits to zero and wipes all monthly spending for a clean slate.
              </p>
            </div>
          </div>

          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-2xl flex items-start gap-3">
            <Undo2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="text-xs text-slate-600">
              <span className="font-bold text-slate-900 block">Instant Undo Guaranteed</span>
              A floating <strong className="text-emerald-800">&quot;Undo &amp; Restore&quot;</strong> banner will immediately appear so you can revert in one click.
            </div>
          </div>

          {isConfirming && (
            <div role="alert" className="p-4 bg-rose-50 border-2 border-rose-300 rounded-2xl text-xs text-rose-900 space-y-2 animate-in fade-in duration-150">
              <div className="flex items-center gap-2 font-bold text-sm">
                <AlertTriangle className="w-4 h-4 text-rose-700" aria-hidden="true" />
                <span>Are you sure you want to reset?</span>
              </div>
              <p>
                {selectedAction === 'spend'
                  ? `This will clear all ${formatCurrency(totalExpense, currency)} spent in ${monthName} ${year} across all categories.`
                  : selectedAction === 'limits'
                  ? 'This will restore all default categories and remove custom categories and limit customizations.'
                  : 'This will reset all monthly category spending and limits to zero.'}
              </p>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="bg-slate-50 p-4 sm:p-5 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-end gap-3">
          <button
            id="btn-cancel-reset-categories"
            type="button"
            onClick={onClose}
            className="btn-lift w-full sm:w-auto px-4 py-2.5 rounded-xl border border-slate-300 text-slate-800 font-bold text-xs hover:bg-slate-100 transition cursor-pointer"
          >
            Cancel
          </button>

          {!isConfirming ? (
            <button
              id="btn-confirm-reset-categories-first"
              type="button"
              onClick={() => setIsConfirming(true)}
              className="group btn-cta btn-danger w-full sm:w-auto px-5 py-2.5 rounded-xl bg-rose-700 hover:bg-rose-800 text-white font-bold text-xs shadow-sm transition flex items-center justify-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4 icon-spin-ccw" aria-hidden="true" />
              <span>
                {selectedAction === 'spend'
                  ? 'Reset Monthly Spend'
                  : selectedAction === 'limits'
                  ? 'Restore Default Categories'
                  : 'Reset Everything'}
              </span>
            </button>
          ) : (
            <button
              id="btn-execute-reset-categories"
              type="button"
              onClick={handleExecute}
              className="group btn-cta btn-danger w-full sm:w-auto px-5 py-2.5 rounded-xl bg-rose-700 hover:bg-rose-800 text-white font-bold text-xs shadow-md transition flex items-center justify-center gap-2 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4 icon-pop" aria-hidden="true" />
              <span>Yes, Confirm Reset</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

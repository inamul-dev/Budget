import React, { useState } from 'react';
import {
  RotateCcw,
  Undo2,
  X,
  AlertTriangle,
  CheckCircle2,
  Sparkles,
  Layers,
} from 'lucide-react';
import { Currency } from '../types';

interface ResetModalProps {
  isOpen: boolean;
  onClose: () => void;
  currency: Currency;
  activeTab: 'monthly' | 'yearly' | 'life';
  totalTransactionsCount: number;
  hasUndoBackup: boolean;
  undoBackupTime?: number;
  undoBackupCount?: number;
  onReset: (options: {
    scope: 'active' | 'all';
    resetBudgetsToZero: boolean;
    clearTransactions: boolean;
    resetMilestones?: boolean;
  }) => void;
  onRestoreDemoData: () => void;
  onUndoReset: () => void;
}

export const ResetModal: React.FC<ResetModalProps> = ({
  isOpen,
  onClose,
  currency,
  activeTab,
  totalTransactionsCount,
  hasUndoBackup,
  undoBackupTime,
  undoBackupCount,
  onReset,
  onRestoreDemoData,
  onUndoReset,
}) => {
  const [resetScope, setResetScope] = useState<'active' | 'all'>('all');
  const [resetBudgets, setResetBudgets] = useState(true);
  const [clearHistory, setClearHistory] = useState(true);
  const [resetMilestones, setResetMilestones] = useState(false);
  const [confirmStep, setConfirmStep] = useState(false);

  if (!isOpen) return null;

  const activeViewTitle =
    activeTab === 'monthly'
      ? 'Monthly Budgets'
      : activeTab === 'yearly'
      ? 'Yearly View'
      : 'Life Roadmap';

  const handleExecute = () => {
    onReset({
      scope: resetScope,
      resetBudgetsToZero: resetBudgets,
      clearTransactions: clearHistory,
      resetMilestones,
    });
    setConfirmStep(false);
    onClose();
  };

  const formattedBackupTime = undoBackupTime
    ? new Date(undoBackupTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : '';

  return (
    <div
      id="reset-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reset-modal-title"
      className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        id="reset-modal-container"
        className="bg-white w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-3xl shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-200 my-auto"
      >
        {/* Header */}
        <div className="bg-gradient-to-r from-rose-50 via-slate-50 to-amber-50 p-4 sm:p-6 border-b border-slate-200 relative">
          <button
            id="btn-close-reset-modal"
            type="button"
            onClick={onClose}
            aria-label="Close reset workspace modal"
            className="absolute top-4 right-4 p-2 rounded-xl text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 transition cursor-pointer"
            title="Close"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>

          <div className="flex items-center gap-3 pr-8">
            <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-rose-700 text-white flex items-center justify-center shadow-md shadow-rose-700/25 shrink-0">
              <RotateCcw className="w-6 h-6" aria-hidden="true" />
            </div>
            <div>
              <h2 id="reset-modal-title" className="text-lg sm:text-xl font-black text-slate-900 font-outfit">
                Reset Workspace Data
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Clear your unified transaction ledger, limits, or Life Roadmap assumptions
              </p>
            </div>
          </div>
        </div>

        <div className="p-4 sm:p-6 space-y-5">
          {/* UNDO BANNER (if a backup exists) */}
          {hasUndoBackup && (
            <div
              id="reset-modal-undo-box"
              className="p-4 rounded-2xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs"
            >
              <div className="flex items-start gap-2.5">
                <Undo2 className="w-5 h-5 text-amber-800 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <h3 className="text-xs font-bold text-amber-950">
                    Previous Backup Available
                  </h3>
                  <p className="text-[11px] text-amber-900">
                    Snapshot saved {formattedBackupTime ? `at ${formattedBackupTime}` : ''} ({undoBackupCount ?? 0} transactions &amp; limits).
                  </p>
                </div>
              </div>
              <button
                id="btn-undo-from-modal"
                type="button"
                onClick={() => {
                  onUndoReset();
                  onClose();
                }}
                className="group btn-cta inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-800 hover:bg-amber-900 text-white text-xs font-bold shadow-xs transition cursor-pointer shrink-0"
              >
                <Undo2 className="w-3.5 h-3.5 icon-nudge-left" aria-hidden="true" />
                <span>Undo Reset</span>
              </button>
            </div>
          )}

          {/* Unified Store Summary */}
          <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Layers className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
              <div>
                <span className="text-xs font-bold text-slate-800 block">
                  Unified Transaction Store
                </span>
                <span className="text-[11px] text-slate-600">
                  Monthly, Yearly, and Life Roadmap views all calculate from this ledger.
                </span>
              </div>
            </div>
            <span className="text-sm font-black text-slate-900 font-outfit shrink-0">
              {totalTransactionsCount} items
            </span>
          </div>

          {/* Scope Selector */}
          <div>
            <span className="block text-xs font-bold text-slate-700 mb-1.5">
              Reset scope
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() => setResetScope('active')}
                className={`py-2 px-3 text-xs font-bold rounded-lg transition text-left cursor-pointer ${
                  resetScope === 'active'
                    ? 'bg-white text-slate-900 shadow-xs border border-slate-200'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span className="block font-black">
                  {activeViewTitle} Options
                </span>
                <span className="text-[10px] text-slate-700 font-normal">
                  Reset settings for this view
                </span>
              </button>
              <button
                type="button"
                onClick={() => setResetScope('all')}
                className={`py-2 px-3 text-xs font-bold rounded-lg transition text-left cursor-pointer ${
                  resetScope === 'all'
                    ? 'bg-white text-rose-700 shadow-xs border border-slate-200'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span className="block font-black">
                  Full Workspace
                </span>
                <span className="text-[10px] text-slate-700 font-normal">
                  Reset budgets and transactions
                </span>
              </button>
            </div>
          </div>

          {/* Checklist / Options */}
          <div className="space-y-3">
            <span className="text-[11px] font-bold text-slate-700 uppercase tracking-wider block">
              Choose Reset Actions
            </span>

            <label className="row-hover flex items-start gap-3 p-3 rounded-xl border border-slate-200 hover:bg-slate-50 hover:border-slate-300 cursor-pointer transition">
              <input
                type="checkbox"
                checked={resetBudgets}
                onChange={(e) => setResetBudgets(e.target.checked)}
                className="mt-1 w-4 h-4 rounded text-rose-600 focus:ring-rose-500 accent-rose-600 cursor-pointer"
              />
              <div className="flex-1">
                <span className="text-xs font-bold text-slate-900 block">
                  Reset Budget Limits &amp; Baseline to 0
                </span>
                <span className="text-[11px] text-slate-700">
                  Sets category limits and roadmap baseline to {currency === 'INR' ? '₹0' : '$0'}.
                </span>
              </div>
            </label>

            <label className="row-hover flex items-start gap-3 p-3 rounded-xl border border-slate-200 hover:bg-slate-50 hover:border-slate-300 cursor-pointer transition">
              <input
                type="checkbox"
                checked={clearHistory}
                onChange={(e) => setClearHistory(e.target.checked)}
                className="mt-1 w-4 h-4 rounded text-rose-600 focus:ring-rose-500 accent-rose-600 cursor-pointer"
              />
              <div className="flex-1">
                <span className="text-xs font-bold text-slate-900 block">
                  Clear All Transactions
                </span>
                <span className="text-[11px] text-slate-700">
                  Clears your transaction history across Monthly, Yearly, and Life Roadmap views.
                </span>
              </div>
            </label>

            {(resetScope === 'all' || activeTab === 'life') && (
              <label className="row-hover flex items-start gap-3 p-3 rounded-xl border border-slate-200 hover:bg-slate-50 hover:border-slate-300 cursor-pointer transition">
                <input
                  type="checkbox"
                  checked={resetMilestones}
                  onChange={(e) => setResetMilestones(e.target.checked)}
                  className="mt-1 w-4 h-4 rounded text-rose-600 focus:ring-rose-500 accent-rose-600 cursor-pointer"
                />
                <div className="flex-1">
                  <span className="text-xs font-bold text-slate-900 block">
                    Clear Life Roadmap Milestones
                  </span>
                  <span className="text-[11px] text-slate-700">
                    Removes customized long-term goal milestones in Life Roadmap.
                  </span>
                </div>
              </label>
            )}
          </div>

          <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-200 text-xs text-emerald-900 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>
              <b>Reversible:</b> An automatic snapshot is saved before reset so you can Undo anytime.
            </span>
          </div>

          {confirmStep ? (
            <div className="p-4 rounded-2xl bg-rose-50 border-2 border-rose-300 space-y-3 text-center">
              <div className="flex items-center justify-center gap-2 text-rose-700 font-bold text-sm">
                <AlertTriangle className="w-5 h-5 text-rose-600" />
                <span>Are you sure you want to reset?</span>
              </div>
              <p className="text-xs text-rose-800">
                This will apply the selected reset actions to your workspace. You can restore afterward via Undo.
              </p>
              <div className="flex items-center justify-center gap-3 pt-1">
                <button
                  id="btn-confirm-cancel-reset"
                  type="button"
                  onClick={() => setConfirmStep(false)}
                  className="btn-lift px-4 py-2 text-xs font-semibold rounded-xl bg-white text-slate-700 hover:bg-slate-100 border border-slate-200 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  id="btn-confirm-execute-reset"
                  type="button"
                  onClick={handleExecute}
                  className="btn-cta btn-danger px-5 py-2 text-xs font-black rounded-xl bg-rose-700 hover:bg-rose-800 text-white shadow-md shadow-rose-700/30 transition cursor-pointer"
                >
                  Yes, Reset to 0
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3 pt-1">
              <button
                id="btn-trigger-scratch-reset"
                type="button"
                onClick={() => setConfirmStep(true)}
                disabled={!resetBudgets && !clearHistory && !resetMilestones}
                className="group btn-cta btn-danger w-full py-3 px-4 rounded-xl text-sm font-black bg-gradient-to-r from-rose-700 to-red-700 hover:from-rose-800 hover:to-red-800 text-white shadow-md shadow-rose-700/25 flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-50"
              >
                <RotateCcw className="w-4 h-4 icon-spin-ccw" aria-hidden="true" />
                <span>Reset Selected Data to 0</span>
              </button>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                <button
                  id="btn-restore-sample-data"
                  type="button"
                  onClick={() => {
                    onRestoreDemoData();
                    onClose();
                  }}
                  className="btn-soft px-2.5 py-1.5 rounded-lg text-xs text-slate-700 hover:text-slate-900 hover:bg-slate-100 font-semibold flex items-center gap-1.5 transition cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                  <span>Restore Sample Data</span>
                </button>

                <button
                  id="btn-cancel-reset-modal"
                  type="button"
                  onClick={onClose}
                  className="btn-soft text-xs text-slate-700 hover:text-slate-900 hover:bg-slate-100 font-semibold px-3 py-1.5 rounded-lg transition cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

import React, { useState } from 'react';
import { Calendar, CheckCircle2, Edit3, PiggyBank, Plus, Trash2, X } from 'lucide-react';
import { Currency, SavingsGoal } from '../types';
import { buildTransactionAmounts, convertExactAmount, DEFAULT_USD_TO_INR_RATE } from '../utils/currency';
import { formatCurrency, safePercentage } from '../utils/formatters';
import { sanitizePlainText } from '../utils/sanitize';

interface SavingsGoalsPanelProps {
  goals: SavingsGoal[];
  currency: Currency;
  usdToInrRate?: number;
  onUpdateGoals: (next: SavingsGoal[]) => void;
}

export const SavingsGoalsPanel: React.FC<SavingsGoalsPanelProps> = ({
  goals,
  currency,
  usdToInrRate = DEFAULT_USD_TO_INR_RATE,
  onUpdateGoals,
}) => {
  const [isAdding, setIsAdding] = useState(false);
  const [editingGoalId, setEditingGoalId] = useState<string | null>(null);
  const [contributingGoalId, setContributingGoalId] = useState<string | null>(null);
  const [contributionAmt, setContributionAmt] = useState<string>('');

  const [title, setTitle] = useState('');
  const [targetAmount, setTargetAmount] = useState('');
  const [savedAmount, setSavedAmount] = useState('0');
  const [deadline, setDeadline] = useState(() => {
    const d = new Date();
    d.setFullYear(d.getFullYear() + 1);
    return d.toISOString().split('T')[0];
  });
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');

  const resetForm = () => {
    setIsAdding(false);
    setEditingGoalId(null);
    setTitle('');
    setTargetAmount('');
    setSavedAmount('0');
    setNotes('');
    setError('');
  };

  const openEdit = (goal: SavingsGoal) => {
    setEditingGoalId(goal.id);
    setIsAdding(true);
    setTitle(goal.title);
    const dispTarget =
      goal.originalCurrency === currency
        ? goal.originalTargetAmount
        : convertExactAmount(
            goal.originalCurrency === 'INR' ? goal.targetAmountINR : goal.targetAmountUSD,
            goal.originalCurrency,
            currency,
            usdToInrRate
          );
    const dispSaved = currency === 'INR' ? goal.savedINR : goal.savedUSD;
    setTargetAmount(String(Math.round(dispTarget)));
    setSavedAmount(String(Math.round(dispSaved)));
    setDeadline(goal.deadline);
    setNotes(goal.notes || '');
    setError('');
  };

  const handleSaveGoal = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const cleanTitle = sanitizePlainText(title, 80);
    if (!cleanTitle || cleanTitle.length < 2) {
      setError('Enter a goal name of at least 2 characters.');
      return;
    }
    const targetNum = parseFloat(targetAmount);
    if (!Number.isFinite(targetNum) || targetNum <= 0) {
      setError('Enter a positive target amount.');
      return;
    }
    const savedNum = Math.max(0, parseFloat(savedAmount) || 0);
    const targetBuilt = buildTransactionAmounts(targetNum, currency, usdToInrRate);
    const savedBuilt = buildTransactionAmounts(savedNum, currency, usdToInrRate);

    if (editingGoalId) {
      onUpdateGoals(
        goals.map((g) =>
          g.id === editingGoalId
            ? {
                ...g,
                title: cleanTitle,
                originalCurrency: currency,
                originalTargetAmount: targetNum,
                targetAmountINR: targetBuilt.amountINR,
                targetAmountUSD: targetBuilt.amountUSD,
                savedINR: savedBuilt.amountINR,
                savedUSD: savedBuilt.amountUSD,
                deadline,
                notes: sanitizePlainText(notes, 160) || undefined,
              }
            : g
        )
      );
    } else {
      const nextGoal: SavingsGoal = {
        id: `goal-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: cleanTitle,
        originalCurrency: currency,
        originalTargetAmount: targetNum,
        targetAmountINR: targetBuilt.amountINR,
        targetAmountUSD: targetBuilt.amountUSD,
        savedINR: savedBuilt.amountINR,
        savedUSD: savedBuilt.amountUSD,
        deadline,
        notes: sanitizePlainText(notes, 160) || undefined,
      };
      onUpdateGoals([...goals, nextGoal]);
    }
    resetForm();
  };

  const handleContribute = (goalId: string) => {
    const addVal = parseFloat(contributionAmt);
    if (!Number.isFinite(addVal) || addVal <= 0) return;
    const addINR = convertExactAmount(addVal, currency, 'INR', usdToInrRate);
    const addUSD = convertExactAmount(addVal, currency, 'USD', usdToInrRate);

    onUpdateGoals(
      goals.map((g) =>
        g.id === goalId
          ? {
              ...g,
              savedINR: Math.round((g.savedINR + addINR) * 100) / 100,
              savedUSD: Math.round((g.savedUSD + addUSD) * 100) / 100,
            }
          : g
      )
    );
    setContributingGoalId(null);
    setContributionAmt('');
  };

  const handleDeleteGoal = (goalId: string) => {
    onUpdateGoals(goals.filter((g) => g.id !== goalId));
  };

  const getCountdownLabel = (dateStr: string) => {
    const targetMs = Date.parse(`${dateStr}T00:00:00`);
    if (!Number.isFinite(targetMs)) return 'No deadline';
    const diffDays = Math.ceil((targetMs - Date.now()) / 86400000);
    if (diffDays < 0) return `${Math.abs(diffDays)}d overdue`;
    if (diffDays === 0) return 'Due today';
    if (diffDays <= 45) return `${diffDays} days left`;
    const months = Math.round(diffDays / 30);
    return `${months} mo left`;
  };

  return (
    <section
      id="savings-goals-section"
      className="bg-white p-5 rounded-2xl border border-slate-200 shadow-2xs space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
            <PiggyBank className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900 font-outfit">
              Savings Goals
            </h3>
            <p className="text-xs text-slate-600">
              Track target amounts, saved progress, and target deadlines
            </p>
          </div>
        </div>

        <button
          id="btn-add-savings-goal"
          type="button"
          onClick={() => {
            resetForm();
            setIsAdding(true);
          }}
          className="btn-cta inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>New Savings Goal</span>
        </button>
      </div>

      {isAdding && (
        <form
          onSubmit={handleSaveGoal}
          className="p-4 rounded-2xl border border-emerald-200 bg-emerald-50/40 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold text-emerald-950 uppercase tracking-wider">
              {editingGoalId ? 'Edit Savings Goal' : 'Create Savings Goal'}
            </h4>
            <button
              type="button"
              onClick={resetForm}
              aria-label="Close goal form"
              className="p-1 text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          {error && (
            <div role="alert" className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div>
              <label htmlFor="input-goal-title" className="block font-bold text-slate-700 mb-1">
                Goal Title
              </label>
              <input
                id="input-goal-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Emergency Fund"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
            <div>
              <label htmlFor="input-goal-target" className="block font-bold text-slate-700 mb-1">
                Target ({currency})
              </label>
              <input
                id="input-goal-target"
                type="number"
                min="1"
                step="any"
                value={targetAmount}
                onChange={(e) => setTargetAmount(e.target.value)}
                placeholder="300000"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
            <div>
              <label htmlFor="input-goal-saved" className="block font-bold text-slate-700 mb-1">
                Already Saved ({currency})
              </label>
              <input
                id="input-goal-saved"
                type="number"
                min="0"
                step="any"
                value={savedAmount}
                onChange={(e) => setSavedAmount(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
            <div>
              <label htmlFor="input-goal-deadline" className="block font-bold text-slate-700 mb-1">
                Target Deadline
              </label>
              <input
                id="input-goal-deadline"
                type="date"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={resetForm}
              className="px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              id="btn-save-goal"
              type="submit"
              className="px-4 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer"
            >
              {editingGoalId ? 'Update Goal' : 'Save Goal'}
            </button>
          </div>
        </form>
      )}

      {goals.length === 0 ? (
        <div className="py-8 px-4 text-center border border-dashed border-slate-200 rounded-2xl bg-slate-50/50 space-y-2">
          <p className="text-xs font-bold text-slate-800">No savings goals yet</p>
          <p className="text-xs text-slate-600 max-w-md mx-auto">
            Create a target for your emergency cushion, home down payment, or upcoming milestone to track monthly contributions.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {goals.map((goal) => {
            const targetDisp =
              goal.originalCurrency === currency
                ? goal.originalTargetAmount
                : convertExactAmount(
                    goal.originalCurrency === 'INR' ? goal.targetAmountINR : goal.targetAmountUSD,
                    goal.originalCurrency,
                    currency,
                    usdToInrRate
                  );
            const savedDisp = currency === 'INR' ? goal.savedINR : goal.savedUSD;
            const pct = safePercentage(savedDisp, targetDisp, 100);
            const isComplete = targetDisp > 0 && savedDisp >= targetDisp;
            const remaining = Math.max(0, targetDisp - savedDisp);

            return (
              <div
                key={goal.id}
                id={`savings-goal-card-${goal.id}`}
                className="p-4 rounded-2xl border border-slate-200 bg-white hover:border-emerald-300 transition space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h4 className="text-sm font-bold text-slate-900 truncate flex items-center gap-1.5">
                      <span>{goal.title}</span>
                      {isComplete && <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />}
                    </h4>
                    <span className="text-[11px] text-slate-600 inline-flex items-center gap-1 mt-0.5">
                      <Calendar className="w-3 h-3" aria-hidden="true" />
                      <span>
                        {goal.deadline} · {getCountdownLabel(goal.deadline)}
                      </span>
                    </span>
                  </div>

                  <span
                    className={`px-2 py-0.5 rounded-md text-xs font-black shrink-0 ${
                      isComplete
                        ? 'bg-emerald-100 text-emerald-900'
                        : 'bg-slate-100 text-slate-800'
                    }`}
                  >
                    {Math.round(pct)}%
                  </span>
                </div>

                <div className="space-y-1.5">
                  <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      style={{ width: `${pct}%` }}
                      className={`h-full rounded-full transition-all duration-300 ${
                        isComplete ? 'bg-emerald-700' : 'bg-teal-700'
                      }`}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] font-mono-numbers">
                    <span className="font-bold text-slate-900">
                      {formatCurrency(savedDisp, currency)} saved
                    </span>
                    <span className="text-slate-600">
                      Target: {formatCurrency(targetDisp, currency)}
                    </span>
                  </div>
                  {!isComplete && (
                    <p className="text-[11px] text-emerald-800 font-medium">
                      {formatCurrency(remaining, currency)} remaining to reach goal
                    </p>
                  )}
                </div>

                {contributingGoalId === goal.id ? (
                  <div className="flex items-center gap-1.5 pt-1">
                    <input
                      id={`input-goal-contribute-${goal.id}`}
                      aria-label={`Contribution amount for ${goal.title}`}
                      type="number"
                      min="1"
                      step="any"
                      value={contributionAmt}
                      onChange={(e) => setContributionAmt(e.target.value)}
                      placeholder={`Amount (${currency})`}
                      className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-emerald-400 focus:outline-none"
                      autoFocus
                    />
                    <button
                      id={`btn-confirm-goal-contribute-${goal.id}`}
                      type="button"
                      onClick={() => handleContribute(goal.id)}
                      className="px-2.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer"
                    >
                      Add
                    </button>
                    <button
                      type="button"
                      onClick={() => setContributingGoalId(null)}
                      aria-label="Cancel adding savings"
                      className="p-1.5 rounded-lg bg-slate-100 text-slate-700 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ) : (
                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                    <button
                      id={`btn-contribute-goal-${goal.id}`}
                      type="button"
                      onClick={() => {
                        setContributingGoalId(goal.id);
                        setContributionAmt('');
                      }}
                      className="inline-flex items-center gap-1 font-bold text-emerald-800 hover:text-emerald-950 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Add Savings</span>
                    </button>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEdit(goal)}
                        aria-label={`Edit goal ${goal.title}`}
                        className="p-1.5 text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100 cursor-pointer"
                        title="Edit goal"
                      >
                        <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteGoal(goal.id)}
                        aria-label={`Delete goal ${goal.title}`}
                        className="p-1.5 text-slate-600 hover:text-rose-700 rounded-lg hover:bg-rose-50 cursor-pointer"
                        title="Delete goal"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};

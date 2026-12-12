import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Compass,
  PiggyBank,
  Sliders,
  Sparkles,
  Wallet,
  X,
} from 'lucide-react';
import { Category, CategoryLimit, Currency, SavingsGoal } from '../types';
import {
  compute503020CategoryLimits,
  EXPENSE_CATEGORY_SPECS,
} from '../data/initialData';
import { buildTransactionAmounts } from '../utils/currency';
import { formatCurrency } from '../utils/formatters';
import { sanitizePlainText } from '../utils/sanitize';
import { CategoryIcon } from './CategoryIcon';

interface OnboardingWizardProps {
  currency: Currency;
  usdToInrRate: number;
  initialMonthlyIncome?: number;
  existingLimits: CategoryLimit[];
  onCurrencyChange: (next: Currency) => void;
  onComplete: (payload: {
    currency: Currency;
    monthlyIncome: number;
    categoryLimits: CategoryLimit[];
    alertThreshold: number;
    firstGoal?: Omit<SavingsGoal, 'id'>;
  }) => void;
  onSkip: () => void;
}

export const OnboardingWizard: React.FC<OnboardingWizardProps> = ({
  currency,
  usdToInrRate,
  initialMonthlyIncome = 0,
  existingLimits,
  onCurrencyChange,
  onComplete,
  onSkip,
}) => {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [selectedCurrency, setSelectedCurrency] = useState<Currency>(currency);
  const [incomeInput, setIncomeInput] = useState<string>(
    initialMonthlyIncome > 0
      ? String(Math.round(initialMonthlyIncome))
      : currency === 'INR'
      ? '100000'
      : '3000'
  );

  const [selectedCategories, setSelectedCategories] = useState<Category[]>(() =>
    EXPENSE_CATEGORY_SPECS.filter((c) => c.starter).map((c) => c.category)
  );

  const [editableLimits, setEditableLimits] = useState<CategoryLimit[]>(() =>
    compute503020CategoryLimits({
      monthlyIncome: initialMonthlyIncome > 0 ? initialMonthlyIncome : currency === 'INR' ? 100000 : 3000,
      currency,
      selectedCategories: EXPENSE_CATEGORY_SPECS.filter((c) => c.starter).map((c) => c.category),
      existingLimits,
      usdToInrRate,
    })
  );

  const [alertThreshold, setAlertThreshold] = useState<number>(80);
  const [goalTitle, setGoalTitle] = useState<string>('Emergency Safety Fund');
  const [goalAmount, setGoalAmount] = useState<string>(currency === 'INR' ? '300000' : '5000');
  const [goalDeadline, setGoalDeadline] = useState<string>(() => {
    const d = new Date();
    d.setFullYear(d.getFullYear() + 1);
    return d.toISOString().split('T')[0];
  });
  const [error, setError] = useState<string>('');

  const parsedIncome = Math.max(0, parseFloat(incomeInput.replace(/[^0-9.]/g, '')) || 0);

  // Recalculate 50/30/20 suggestions when income, currency, or selected starter categories change
  useEffect(() => {
    setEditableLimits(
      compute503020CategoryLimits({
        monthlyIncome: parsedIncome,
        currency: selectedCurrency,
        selectedCategories,
        existingLimits,
        usdToInrRate,
      })
    );
  }, [parsedIncome, selectedCurrency, selectedCategories, existingLimits, usdToInrRate]);

  const ruleTotals = useMemo(() => {
    let needs = 0;
    let wants = 0;
    let savings = 0;
    editableLimits.forEach((cl) => {
      if (!selectedCategories.includes(cl.category)) return;
      const amt = selectedCurrency === 'INR' ? cl.limitINR : cl.limitUSD;
      if (cl.group503020 === 'needs') needs += amt;
      else if (cl.group503020 === 'savings') savings += amt;
      else wants += amt;
    });
    return {
      needs,
      wants,
      savings,
      total: needs + wants + savings,
    };
  }, [editableLimits, selectedCategories, selectedCurrency]);

  const handleCurrencyPick = (nextCurr: Currency) => {
    if (nextCurr === selectedCurrency) return;
    setSelectedCurrency(nextCurr);
    onCurrencyChange(nextCurr);
    if (incomeInput === '100000' && nextCurr === 'USD') {
      setIncomeInput('3000');
      setGoalAmount('5000');
    } else if (incomeInput === '3000' && nextCurr === 'INR') {
      setIncomeInput('100000');
      setGoalAmount('300000');
    }
  };

  const toggleStarterCategory = (cat: Category) => {
    setSelectedCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  const handleLimitEdit = (cat: Category, rawVal: string) => {
    const num = Math.max(0, parseFloat(rawVal) || 0);
    setEditableLimits((prev) =>
      prev.map((cl) => {
        if (cl.category !== cat) return cl;
        const amounts = buildTransactionAmounts(num, selectedCurrency, usdToInrRate);
        return {
          ...cl,
          baseLimitAmount: num,
          baseLimitCurrency: selectedCurrency,
          limitINR: amounts.amountINR,
          limitUSD: amounts.amountUSD,
        };
      })
    );
  };

  const handleNext = () => {
    setError('');
    if (step === 1) {
      if (parsedIncome <= 0) {
        setError('Please enter a positive monthly income to auto-generate 50/30/20 limits, or click Skip.');
        return;
      }
      setStep(2);
    } else if (step === 2) {
      if (selectedCategories.length === 0) {
        setError('Pick at least one starter category so your monthly cards work right away.');
        return;
      }
      setStep(3);
    }
  };

  const handleFinish = () => {
    const cleanTitle = sanitizePlainText(goalTitle, 100);
    const parsedGoalAmt = Math.max(0, parseFloat(goalAmount.replace(/[^0-9.]/g, '')) || 0);
    let firstGoal: Omit<SavingsGoal, 'id'> | undefined;
    if (cleanTitle && parsedGoalAmt > 0) {
      const targetAmounts = buildTransactionAmounts(parsedGoalAmt, selectedCurrency, usdToInrRate);
      firstGoal = {
        title: cleanTitle,
        originalCurrency: selectedCurrency,
        originalTargetAmount: parsedGoalAmt,
        targetAmountINR: targetAmounts.amountINR,
        targetAmountUSD: targetAmounts.amountUSD,
        savedINR: 0,
        savedUSD: 0,
        deadline:
          /^\d{4}-\d{2}-\d{2}$/.test(goalDeadline)
            ? goalDeadline
            : new Date(Date.now() + 365 * 86400000).toISOString().split('T')[0],
      };
    }

    onComplete({
      currency: selectedCurrency,
      monthlyIncome: parsedIncome,
      categoryLimits: editableLimits,
      alertThreshold,
      firstGoal,
    });
  };

  return (
    <section
      id="onboarding-wizard-card"
      aria-label="First-run 3-step budget setup"
      className="bg-white rounded-3xl border-2 border-emerald-200 shadow-lg overflow-hidden"
    >
      {/* Top Progress Header */}
      <div className="bg-gradient-to-r from-emerald-900 via-teal-800 to-slate-900 text-white px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center shrink-0">
            <Sparkles className="w-5 h-5 text-emerald-300" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm sm:text-base font-black font-outfit">
                Welcome to BudgetPal — Quick 3-Step Setup
              </h2>
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-emerald-500/25 text-emerald-200">
                Step {step} of 3
              </span>
            </div>
            <p className="text-xs text-slate-300">
              {step === 1
                ? 'Choose your display currency and monthly take-home income.'
                : step === 2
                ? 'Pick starter categories and customize your auto-suggested 50/30/20 limits.'
                : 'Set your spending alert threshold and your first savings goal.'}
            </p>
          </div>
        </div>

        <button
          id="btn-onboarding-skip"
          type="button"
          onClick={onSkip}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-semibold text-white transition cursor-pointer self-end sm:self-auto whitespace-nowrap"
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Skip setup</span>
        </button>
      </div>

      {/* Stepper Indicator */}
      <div className="grid grid-cols-3 border-b border-slate-100 bg-slate-50/70 text-[11px] sm:text-xs">
        {[
          { num: 1 as const, label: '1. Currency', fullLabel: '1. Currency & Income', icon: Wallet },
          { num: 2 as const, label: '2. Categories', fullLabel: '2. 50/30/20 Categories', icon: Sliders },
          { num: 3 as const, label: '3. Goal', fullLabel: '3. Alerts & First Goal', icon: PiggyBank },
        ].map((item) => {
          const Icon = item.icon;
          const active = step === item.num;
          const done = step > item.num;
          return (
            <button
              key={item.num}
              type="button"
              onClick={() => {
                if (item.num < step) setStep(item.num);
              }}
              aria-current={active ? 'step' : undefined}
              className={`py-2.5 px-1.5 sm:px-3 flex items-center justify-center gap-1 font-bold border-b-2 transition ${
                active
                  ? 'border-emerald-700 text-emerald-900 bg-white'
                  : done
                  ? 'border-emerald-300 text-emerald-800 cursor-pointer'
                  : 'border-transparent text-slate-600'
              }`}
            >
              {done ? (
                <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
              ) : (
                <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              )}
              <span className="sm:hidden truncate">{item.label}</span>
              <span className="hidden sm:inline truncate">{item.fullLabel}</span>
            </button>
          );
        })}
      </div>

      {/* Step Content */}
      <div className="p-5 sm:p-6 space-y-4">
        {error && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
            {error}
          </div>
        )}

        {step === 1 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-start">
            <div className="space-y-2.5">
              <label className="block text-xs font-bold text-slate-800 uppercase tracking-wider">
                Preferred Currency
              </label>
              <div className="grid grid-cols-2 gap-3">
                {[
                  { code: 'INR' as const, sym: '₹', desc: 'Indian Rupee (Lakhs & Crores)' },
                  { code: 'USD' as const, sym: '$', desc: 'US Dollar ($1,000.00)' },
                ].map((opt) => (
                  <button
                    key={opt.code}
                    id={`btn-onboarding-currency-${opt.code.toLowerCase()}`}
                    type="button"
                    onClick={() => handleCurrencyPick(opt.code)}
                    className={`p-3.5 rounded-2xl border-2 text-left transition cursor-pointer ${
                      selectedCurrency === opt.code
                        ? 'border-emerald-600 bg-emerald-50/60'
                        : 'border-slate-200 hover:border-slate-300 bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-lg font-black text-slate-900 font-outfit">
                        {opt.sym} {opt.code}
                      </span>
                      {selectedCurrency === opt.code && (
                        <Check className="w-4 h-4 text-emerald-700" />
                      )}
                    </div>
                    <p className="text-[11px] text-slate-600 mt-1">{opt.desc}</p>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2.5">
              <label
                htmlFor="input-onboarding-income"
                className="block text-xs font-bold text-slate-800 uppercase tracking-wider"
              >
                Monthly Take-Home Income ({selectedCurrency})
              </label>
              <div className="relative">
                <span className="absolute left-3.5 top-2.5 text-sm font-black text-slate-600">
                  {selectedCurrency === 'INR' ? '₹' : '$'}
                </span>
                <input
                  id="input-onboarding-income"
                  type="number"
                  min="1"
                  step="any"
                  value={incomeInput}
                  onChange={(e) => setIncomeInput(e.target.value)}
                  placeholder={selectedCurrency === 'INR' ? '100000' : '3000'}
                  className="w-full pl-8 pr-4 py-2.5 rounded-xl border border-slate-300 text-sm font-black font-outfit text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200/80 text-xs text-emerald-950 flex flex-wrap items-center justify-between gap-2">
                <span>
                  50/30/20 Preview for <b>{formatCurrency(parsedIncome, selectedCurrency)}</b>:
                </span>
                <span className="font-semibold text-[11px]">
                  Needs {formatCurrency(parsedIncome * 0.5, selectedCurrency)} · Wants{' '}
                  {formatCurrency(parsedIncome * 0.3, selectedCurrency)} · Savings{' '}
                  {formatCurrency(parsedIncome * 0.2, selectedCurrency)}
                </span>
              </div>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-2xl p-3 text-xs">
              <div>
                <span className="font-bold text-slate-900">50/30/20 Auto-Suggested Limits</span>
                <p className="text-[11px] text-slate-600">
                  Toggle starter categories below and fine-tune any monthly limit before saving.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 font-mono-numbers">
                <span className="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-900 border border-blue-200 font-bold">
                  Needs: {formatCurrency(ruleTotals.needs, selectedCurrency)}
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-900 border border-amber-200 font-bold">
                  Wants: {formatCurrency(ruleTotals.wants, selectedCurrency)}
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-900 border border-emerald-200 font-bold">
                  Savings: {formatCurrency(ruleTotals.savings, selectedCurrency)}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-72 overflow-y-auto pr-1">
              {editableLimits.map((cl) => {
                const isSelected = selectedCategories.includes(cl.category);
                const val = selectedCurrency === 'INR' ? cl.limitINR : cl.limitUSD;
                return (
                  <div
                    key={cl.category}
                    className={`p-3 rounded-xl border transition space-y-2 ${
                      isSelected
                        ? 'border-emerald-300 bg-emerald-50/30'
                        : 'border-slate-200 bg-slate-50/50 opacity-85'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <label className="flex items-center gap-2 cursor-pointer min-w-0">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleStarterCategory(cl.category)}
                          className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                        />
                        <CategoryIcon category={cl.category} color={cl.color} size="xs" showBackground />
                        <span className="text-xs font-bold text-slate-900 truncate">
                          {cl.category}
                        </span>
                      </label>
                      <span className="text-[10px] uppercase font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
                        {cl.group503020 || 'wants'}
                      </span>
                    </div>

                    {isSelected && (
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold text-slate-700">
                          {selectedCurrency === 'INR' ? '₹' : '$'}
                        </span>
                        <input
                          id={`input-onboarding-limit-${cl.category.replace(/[^a-zA-Z0-9]+/g, '-').toLowerCase()}`}
                          aria-label={`Monthly limit for ${cl.category}`}
                          type="number"
                          min="0"
                          value={Math.round(val)}
                          onChange={(e) => handleLimitEdit(cl.category, e.target.value)}
                          className="w-full px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50/60 space-y-3">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="input-onboarding-threshold"
                  className="text-xs font-bold text-slate-900"
                >
                  Category Alert Threshold
                </label>
                <span className="text-sm font-black text-emerald-800 font-outfit">
                  {alertThreshold}%
                </span>
              </div>
              <input
                id="input-onboarding-threshold"
                type="range"
                min="50"
                max="100"
                step="5"
                value={alertThreshold}
                onChange={(e) => setAlertThreshold(Number(e.target.value))}
                className="w-full accent-emerald-700 cursor-pointer"
              />
              <p className="text-[11px] text-slate-600">
                Notify you once per category per month when spending crosses {alertThreshold}% of your budget limit.
              </p>
            </div>

            <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50/60 space-y-3">
              <div className="flex items-center gap-2">
                <Compass className="w-4 h-4 text-emerald-700" aria-hidden="true" />
                <span className="text-xs font-bold text-slate-900">
                  First Savings Goal (Optional)
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <div className="sm:col-span-2">
                  <input
                    id="input-onboarding-goal-title"
                    aria-label="First savings goal title"
                    type="text"
                    value={goalTitle}
                    onChange={(e) => setGoalTitle(e.target.value)}
                    placeholder="e.g. Emergency Fund, Home Down Payment"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
                <div>
                  <input
                    id="input-onboarding-goal-amount"
                    aria-label="First savings goal target amount"
                    type="number"
                    min="0"
                    value={goalAmount}
                    onChange={(e) => setGoalAmount(e.target.value)}
                    placeholder={`Target (${selectedCurrency})`}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
                <div>
                  <input
                    id="input-onboarding-goal-date"
                    aria-label="First savings goal target date"
                    type="date"
                    value={goalDeadline}
                    onChange={(e) => setGoalDeadline(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Footer Buttons */}
      <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3">
        <div>
          {step > 1 && (
            <button
              type="button"
              onClick={() => setStep((s) => (s === 3 ? 2 : 1))}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-xs font-bold text-slate-700 cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Back</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          {step < 3 ? (
            <button
              id="btn-onboarding-next"
              type="button"
              onClick={handleNext}
              className="btn-cta inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer"
            >
              <span>Next Step</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              id="btn-onboarding-finish"
              type="button"
              onClick={handleFinish}
              className="btn-cta inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer shadow-sm"
            >
              <Check className="w-4 h-4" />
              <span>Save Setup &amp; Pre-fill Limits</span>
            </button>
          )}
        </div>
      </div>
    </section>
  );
};

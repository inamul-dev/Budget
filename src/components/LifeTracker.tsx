import React, { Suspense, lazy, useState, useMemo } from 'react';
import {
  Sparkles,
  Sliders,
  TrendingUp,
  Target,
  Plus,
  Compass,
  CheckCircle2,
  RotateCcw,
  Trophy,
  Clock,
  PiggyBank,
  ShieldAlert,
  Calendar,
} from 'lucide-react';
import {
  Currency,
  LifeAssumptions,
  LifeBaseline,
  LifeMilestone,
  ScheduledTransaction,
  Transaction,
} from '../types';
import {
  convertExactAmount,
  DEFAULT_USD_TO_INR_RATE,
} from '../utils/currency';
import { formatCurrency, safePercentage } from '../utils/formatters';
import { computeLifeRoadmapProjection } from '../utils/lifeProjection';
import { MilestoneIcon } from './CategoryIcon';
import { sanitizePlainText } from '../utils/sanitize';
import { ChartSkeleton } from './SkeletonLoader';

const LifeTrajectoryChart = lazy(() => import('./charts/LifeTrajectoryChart'));

interface LifeTrackerProps {
  transactions: Transaction[];
  scheduledTransactions: ScheduledTransaction[];
  profileMonthlyIncome?: number;
  profileMonthlyIncomeCurrency?: Currency;
  baseline: LifeBaseline;
  onUpdateBaseline: (newBaseline: LifeBaseline) => void;
  assumptions: LifeAssumptions;
  onUpdateAssumptions: (next: LifeAssumptions) => void;
  milestones: LifeMilestone[];
  onUpdateMilestones: (newMilestones: LifeMilestone[]) => void;
  currency: Currency;
  usdToInrRate?: number;
  onOpenAI: (mode?: 'ask' | 'review') => void;
  aiEnabled?: boolean;
  onUndoReset?: () => void;
  hasUndoBackup?: boolean;
}

export const LifeTracker: React.FC<LifeTrackerProps> = ({
  transactions,
  scheduledTransactions,
  profileMonthlyIncome,
  profileMonthlyIncomeCurrency = 'INR',
  baseline,
  onUpdateBaseline,
  assumptions,
  onUpdateAssumptions,
  milestones,
  onUpdateMilestones,
  currency,
  usdToInrRate = DEFAULT_USD_TO_INR_RATE,
  onOpenAI,
  aiEnabled = true,
  onUndoReset,
  hasUndoBackup = false,
}) => {
  const [isEditingBaseline, setIsEditingBaseline] = useState(false);
  const [inputIncome, setInputIncome] = useState(
    String(currency === 'INR' ? baseline.incomeINR : baseline.incomeUSD)
  );
  const [inputExpense, setInputExpense] = useState(
    String(currency === 'INR' ? baseline.expenseINR : baseline.expenseUSD)
  );

  const [showAddMilestoneModal, setShowAddMilestoneModal] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newYears, setNewYears] = useState<number>(5);
  const [newAmount, setNewAmount] = useState<string>('500000');
  const [newEmoji, setNewEmoji] = useState('ShieldCheck');

  const projection = useMemo(
    () =>
      computeLifeRoadmapProjection({
        transactions,
        scheduledTransactions,
        profileMonthlyIncome,
        profileMonthlyIncomeCurrency:
          profileMonthlyIncomeCurrency === 'USD' ? 'USD' : 'INR',
        baseline,
        assumptions,
        milestones,
        currency,
        usdToInrRate,
      }),
    [
      transactions,
      scheduledTransactions,
      profileMonthlyIncome,
      profileMonthlyIncomeCurrency,
      baseline,
      assumptions,
      milestones,
      currency,
      usdToInrRate,
    ]
  );

  const hasChartData =
    projection.monthlyIncomeUsed > 0 ||
    projection.monthlyExpenseUsed > 0 ||
    projection.startingNetWorth > 0;

  const currentStartingInput = useMemo(() => {
    const baseCur = assumptions.startingNetWorthBaseCurrency || currency;
    const rawVal =
      baseCur === 'INR'
        ? assumptions.startingNetWorthINR || 0
        : assumptions.startingNetWorthUSD || 0;
    return Math.round(convertExactAmount(rawVal, baseCur, currency, usdToInrRate));
  }, [assumptions, currency, usdToInrRate]);

  const handleUpdateHorizon = (years: number) => {
    const clamped = Math.min(60, Math.max(1, Math.round(years || 1)));
    onUpdateAssumptions({ ...assumptions, horizonYears: clamped });
  };

  const handleUpdateReturnRate = (rate: number) => {
    const clamped = Math.min(25, Math.max(0, Number.isFinite(rate) ? rate : 0));
    onUpdateAssumptions({ ...assumptions, investmentReturnRate: clamped });
  };

  const handleUpdateInflationRate = (rate: number) => {
    const clamped = Math.min(20, Math.max(0, Number.isFinite(rate) ? rate : 0));
    onUpdateAssumptions({ ...assumptions, inflationRate: clamped });
  };

  const handleUpdateStartingNetWorth = (val: number) => {
    const safeVal = Math.max(0, Number.isFinite(val) ? val : 0);
    onUpdateAssumptions({
      ...assumptions,
      startingNetWorthINR: convertExactAmount(safeVal, currency, 'INR', usdToInrRate),
      startingNetWorthUSD: convertExactAmount(safeVal, currency, 'USD', usdToInrRate),
      startingNetWorthBaseCurrency: currency,
    });
  };

  const handleSaveBaseline = () => {
    const inc = Math.max(0, parseFloat(inputIncome) || 0);
    const exp = Math.max(0, parseFloat(inputExpense) || 0);
    onUpdateBaseline({
      incomeINR: convertExactAmount(inc, currency, 'INR', usdToInrRate),
      incomeUSD: convertExactAmount(inc, currency, 'USD', usdToInrRate),
      expenseINR: convertExactAmount(exp, currency, 'INR', usdToInrRate),
      expenseUSD: convertExactAmount(exp, currency, 'USD', usdToInrRate),
    });
    onUpdateAssumptions({ ...assumptions, useYearlyAverageBaseline: false });
    setIsEditingBaseline(false);
  };

  const handleCreateMilestone = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = sanitizePlainText(newTitle, 100);
    if (!cleanTitle) return;

    const amt = Math.max(100, parseFloat(newAmount) || 100000);
    const safeYears = Math.max(1, Math.min(60, newYears || 1));
    const item: LifeMilestone = {
      id: `milestone-${Date.now()}`,
      title: cleanTitle,
      targetYears: safeYears,
      originalTargetAmount: amt,
      originalTargetCurrency: currency,
      targetAmountINR: convertExactAmount(amt, currency, 'INR', usdToInrRate),
      targetAmountUSD: convertExactAmount(amt, currency, 'USD', usdToInrRate),
      category: 'Personal Goal',
      emoji: newEmoji,
    };

    const updated = [...milestones, item].sort((a, b) => a.targetYears - b.targetYears);
    onUpdateMilestones(updated);

    setNewTitle('');
    setShowAddMilestoneModal(false);
  };

  const handleDeleteMilestone = (id: string) => {
    onUpdateMilestones(milestones.filter((m) => m.id !== id));
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Section Intro Banner */}
      <div
        id="life-roadmap-banner"
        className="bg-slate-900 border border-slate-800 text-white rounded-2xl p-5 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 shadow-sm"
      >
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-emerald-700 text-white flex items-center justify-center font-bold shadow-xs shrink-0">
            <Compass className="w-5 h-5 text-white" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-lg sm:text-xl font-black text-white font-outfit">
              Life Roadmap (1 to 60-Year Financial Projection)
            </h2>
            <p className="text-xs sm:text-sm text-slate-200 mt-0.5 max-w-2xl">
              Forward net worth projection built from your Yearly monthly averages, recurring expenses, goals, and adjustable return &amp; inflation assumptions.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {hasUndoBackup && onUndoReset && (
            <button
              type="button"
              onClick={onUndoReset}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 transition cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Undo Reset</span>
            </button>
          )}
          {aiEnabled && (
            <button
              id="btn-life-ask-ai"
              type="button"
              onClick={() => onOpenAI('ask')}
              className="group btn-cta inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-bold shadow-md shadow-indigo-500/20 transition cursor-pointer whitespace-nowrap"
            >
              <Sparkles className="w-4 h-4 text-indigo-100 icon-pop" aria-hidden="true" />
              <span>Ask AI Insights</span>
            </button>
          )}
        </div>
      </div>

      {/* Interactive Assumptions & Baseline Controls */}
      <div
        id="life-assumptions-panel"
        className="bg-white p-5 rounded-2xl border border-slate-200 shadow-2xs space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 font-outfit flex items-center gap-2">
              <Sliders className="w-5 h-5 text-indigo-600" />
              <span>Projection Assumptions &amp; Horizon</span>
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              Active baseline source: <b className="text-slate-900">{projection.sourceLabel}</b>
              {projection.monthlyRecurringExpenses > 0 && (
                <span>
                  {' '}
                  • Recurring bills floor: <b>{formatCurrency(projection.monthlyRecurringExpenses, currency)}/mo</b>
                </span>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              id="btn-toggle-baseline-source"
              type="button"
              onClick={() =>
                onUpdateAssumptions({
                  ...assumptions,
                  useYearlyAverageBaseline: assumptions.useYearlyAverageBaseline === false,
                })
              }
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer whitespace-nowrap ${
                assumptions.useYearlyAverageBaseline !== false
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                  : 'bg-slate-100 text-slate-800 border-slate-300 hover:bg-slate-200'
              }`}
            >
              {assumptions.useYearlyAverageBaseline !== false
                ? 'Auto from Yearly Averages'
                : 'Using Custom Baseline'}
            </button>

            <button
              id="btn-edit-life-baseline"
              type="button"
              onClick={() => {
                setInputIncome(String(Math.round(projection.monthlyIncomeUsed)));
                setInputExpense(String(Math.round(projection.monthlyExpenseUsed)));
                setIsEditingBaseline((prev) => !prev);
              }}
              className="btn-lift px-3 py-1.5 text-xs font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-xl border border-indigo-200 transition cursor-pointer whitespace-nowrap"
            >
              {isEditingBaseline ? 'Close Baseline Editor' : 'Customize Baseline'}
            </button>
          </div>
        </div>

        {isEditingBaseline && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200 items-end">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Custom Monthly Income ({currency})
              </label>
              <input
                id="input-life-custom-income"
                type="number"
                min={0}
                value={inputIncome}
                onChange={(e) => setInputIncome(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Custom Monthly Expense ({currency})
              </label>
              <input
                id="input-life-custom-expense"
                type="number"
                min={0}
                value={inputExpense}
                onChange={(e) => setInputExpense(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleSaveBaseline}
                className="btn-cta px-4 py-2 text-xs font-bold bg-indigo-700 hover:bg-indigo-800 text-white rounded-xl cursor-pointer"
              >
                Apply Custom Baseline
              </button>
            </div>
          </div>
        )}

        {/* Sliders & Numeric Inputs: Horizon (1-60), Investment Return %, Inflation %, Starting Net Worth */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex items-center justify-between">
              <label htmlFor="life-span-slider" className="text-xs font-bold text-slate-800">
                Horizon (1–60 Yrs)
              </label>
              <span id="life-horizon-value" className="text-sm font-black text-indigo-700 font-outfit">
                {projection.horizonYears} {projection.horizonYears === 1 ? 'Yr' : 'Yrs'}
              </span>
            </div>
            <input
              id="life-span-slider"
              type="range"
              min={1}
              max={60}
              step={1}
              value={projection.horizonYears}
              onChange={(e) => handleUpdateHorizon(parseInt(e.target.value, 10))}
              className="w-full accent-indigo-700 cursor-pointer h-2 bg-slate-200 rounded-lg"
            />
            <div className="flex flex-wrap gap-1 pt-0.5">
              {[5, 10, 20, 30, 50, 60].map((yr) => (
                <button
                  key={yr}
                  type="button"
                  onClick={() => handleUpdateHorizon(yr)}
                  className={`px-2 py-0.5 rounded text-[10px] font-bold transition cursor-pointer ${
                    projection.horizonYears === yr
                      ? 'bg-indigo-700 text-white'
                      : 'bg-white text-slate-800 border border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {yr}y
                </button>
              ))}
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex items-center justify-between">
              <label htmlFor="input-life-return" className="text-xs font-bold text-slate-800">
                Expected Return (%/yr)
              </label>
              <span className="text-sm font-black text-emerald-700 font-outfit">
                {projection.investmentReturnRate}%
              </span>
            </div>
            <input
              id="input-life-return"
              type="number"
              min={0}
              max={25}
              step={0.5}
              value={assumptions.investmentReturnRate}
              onChange={(e) => handleUpdateReturnRate(parseFloat(e.target.value))}
              className="w-full px-3 py-1.5 text-sm font-bold rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
            <p className="text-[11px] text-slate-600">Annual portfolio growth rate</p>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex items-center justify-between">
              <label htmlFor="input-life-inflation" className="text-xs font-bold text-slate-800">
                Inflation Rate (%/yr)
              </label>
              <span className="text-sm font-black text-amber-700 font-outfit">
                {projection.inflationRate}%
              </span>
            </div>
            <input
              id="input-life-inflation"
              type="number"
              min={0}
              max={20}
              step={0.5}
              value={assumptions.inflationRate}
              onChange={(e) => handleUpdateInflationRate(parseFloat(e.target.value))}
              className="w-full px-3 py-1.5 text-sm font-bold rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-600"
            />
            <p className="text-[11px] text-slate-600">Adjusts expenses &amp; real value</p>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex items-center justify-between">
              <label htmlFor="input-life-starting-nw" className="text-xs font-bold text-slate-800">
                Starting Net Worth
              </label>
              <span className="text-[11px] font-bold text-slate-600">{currency}</span>
            </div>
            <input
              id="input-life-starting-nw"
              type="number"
              min={0}
              step={currency === 'INR' ? 10000 : 500}
              value={currentStartingInput}
              onChange={(e) => handleUpdateStartingNetWorth(parseFloat(e.target.value))}
              className="w-full px-3 py-1.5 text-sm font-bold rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
            />
            <p className="text-[11px] text-slate-600">Current savings + investments</p>
          </div>
        </div>
      </div>

      {/* 4 Key Roadmap Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div
          id="card-life-savings-rate"
          className="group card-hover bg-white p-5 rounded-2xl border border-slate-200 hover:border-indigo-300 shadow-2xs"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">
              Savings Rate
            </span>
            <div className="card-icon w-9 h-9 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center">
              <PiggyBank className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-2">
            <span
              className={`text-2xl sm:text-3xl font-black font-outfit ${
                projection.savingsRatePercent >= 20
                  ? 'text-emerald-700'
                  : projection.savingsRatePercent >= 0
                  ? 'text-indigo-700'
                  : 'text-rose-700'
              }`}
            >
              {projection.savingsRatePercent}%
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-600">
            Net monthly savings: <b>{formatCurrency(projection.monthlySavings, currency)}</b>
          </p>
        </div>

        <div
          id="card-life-monthly-cashflow"
          className="group card-hover bg-white p-5 rounded-2xl border border-slate-200 hover:border-slate-300 shadow-2xs"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">
              Monthly Baseline
            </span>
            <div className="card-icon w-9 h-9 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center">
              <Calendar className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-2 text-sm font-bold text-slate-900 space-y-0.5">
            <div>In: {formatCurrency(projection.monthlyIncomeUsed, currency)}</div>
            <div className="text-rose-700">Out: {formatCurrency(projection.monthlyExpenseUsed, currency)}</div>
          </div>
          <p className="mt-1 text-[11px] text-slate-600">
            Includes active recurring bills
          </p>
        </div>

        <div
          id="card-projected-wealth"
          className="group card-hover bg-white p-5 rounded-2xl border-2 border-emerald-300 hover:border-emerald-400 shadow-2xs"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-emerald-800 uppercase tracking-wider">
              Net Worth (Year {projection.horizonYears})
            </span>
            <div className="card-icon w-9 h-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
              <Trophy className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-2">
            <span className="text-2xl sm:text-3xl font-black text-emerald-700 font-outfit">
              {formatCurrency(projection.finalNominalNetWorth, currency)}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-700">
            Nominal wealth @ {projection.investmentReturnRate}% return
          </p>
        </div>

        <div
          id="card-real-wealth"
          className="group card-hover bg-white p-5 rounded-2xl border border-slate-200 hover:border-amber-300 shadow-2xs"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">
              Today&apos;s Purchasing Power
            </span>
            <div className="card-icon w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
              <TrendingUp className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-2">
            <span className="text-2xl sm:text-3xl font-black text-slate-900 font-outfit">
              {formatCurrency(projection.finalRealNetWorth, currency)}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-600">
            Adjusted for {projection.inflationRate}% annual inflation
          </p>
        </div>
      </div>

      {/* Explicit 5, 10, and 20-Year Snapshots */}
      <div
        id="life-milestone-snapshots"
        className="bg-white p-5 rounded-2xl border border-slate-200 shadow-2xs space-y-4"
      >
        <div>
          <h3 className="text-base font-bold text-slate-900 font-outfit">
            5, 10 &amp; 20-Year Wealth Snapshots
          </h3>
          <p className="text-xs text-slate-600">
            Checkpoints comparing nominal projected net worth against inflation-adjusted value
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {projection.snapshots.map((snap) => (
            <div
              key={snap.yearOffset}
              id={`snapshot-year-${snap.yearOffset}`}
              className="card-hover p-4 rounded-2xl bg-slate-50 border border-slate-200 hover:border-indigo-300 hover:bg-white space-y-2.5"
            >
              <div className="flex items-center justify-between">
                <span className="px-2.5 py-1 rounded-lg bg-indigo-100 text-indigo-800 text-xs font-black">
                  {snap.yearOffset}-Year Snapshot ({snap.calendarYear})
                </span>
                <span className="text-[11px] font-bold text-slate-600">
                  {snap.milestonesReachedCount} goal{snap.milestonesReachedCount === 1 ? '' : 's'} funded
                </span>
              </div>

              <div>
                <div className="text-[11px] font-semibold text-slate-600">Projected Net Worth</div>
                <div className="text-xl font-black text-slate-900 font-outfit">
                  {formatCurrency(snap.nominalNetWorth, currency)}
                </div>
              </div>

              <div className="pt-2 border-t border-slate-200 flex items-center justify-between text-xs">
                <span className="text-slate-600">In today&apos;s money:</span>
                <span className="font-bold text-emerald-700">
                  {formatCurrency(snap.realNetWorth, currency)}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-600">Annual living cost:</span>
                <span className="font-semibold text-slate-800">
                  {formatCurrency(snap.annualExpenseAtYear, currency)}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Net Worth Trajectory Chart (1-60 Years) */}
      <div
        id="life-trajectory-chart-card"
        className="bg-white p-5 rounded-2xl border border-slate-200 shadow-2xs space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 font-outfit flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-emerald-600" />
              <span>Net Worth Over Time (0 to {projection.horizonYears} Years)</span>
            </h3>
            <p className="text-xs text-slate-600">
              Nominal net worth vs. inflation-adjusted purchasing power
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs font-semibold">
            <span className="inline-flex items-center gap-1.5 text-emerald-700">
              <span className="w-3 h-3 rounded-xs bg-emerald-500 inline-block" /> Nominal Net Worth
            </span>
            <span className="inline-flex items-center gap-1.5 text-indigo-700">
              <span className="w-3 h-3 rounded-xs bg-indigo-500 inline-block" /> Today&apos;s Purchasing Power
            </span>
          </div>
        </div>

        {!hasChartData ? (
          <div className="py-12 px-4 text-center flex flex-col items-center justify-center space-y-2.5 border border-dashed border-slate-200 rounded-2xl bg-slate-50/50">
            <div className="w-11 h-11 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center">
              <TrendingUp className="w-5 h-5 stroke-[1.5]" />
            </div>
            <p className="text-xs text-slate-600 max-w-md mx-auto">
              Add transactions, monthly income in Profile, or starting net worth to plot your 1 to 60-year net worth trajectory.
            </p>
          </div>
        ) : (
          <Suspense fallback={<ChartSkeleton heightClass="h-72" label="Loading net worth trajectory chart..." />}>
            <LifeTrajectoryChart
              series={projection.series}
              horizonYears={projection.horizonYears}
              currency={currency}
              finalNominalNetWorth={projection.finalNominalNetWorth}
              finalRealNetWorth={projection.finalRealNetWorth}
            />
          </Suspense>
        )}
      </div>

      {/* Life Milestones Roadmap */}
      <div
        id="life-milestones-section"
        className="bg-white p-5 rounded-2xl border border-slate-200 shadow-2xs space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 font-outfit flex items-center gap-2">
              <Target className="w-5 h-5 text-indigo-600" />
              <span>Goal Milestones Roadmap</span>
            </h3>
            <p className="text-xs text-slate-700">
              Track Emergency Fund, Home Down Payment, Retirement, and custom milestones against inflation-adjusted targets
            </p>
          </div>

          <button
            id="btn-add-milestone"
            type="button"
            onClick={() => {
              setNewAmount(currency === 'INR' ? '500000' : '10000');
              setShowAddMilestoneModal(true);
            }}
            className="group btn-lift inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold border border-indigo-200 transition cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4 icon-plus-spin" />
            <span>Add Life Milestone</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {projection.milestoneStatuses.map((item) => {
            const m = item.milestone;
            const progressPercent = safePercentage(
              item.projectedNominalAtTargetYear,
              item.inflationAdjustedTarget,
              100
            );
            const monthsToGoal = Math.max(m.targetYears * 12, 1);
            const isFunded = item.status === 'achieved' || item.status === 'on_track';

            return (
              <div
                key={m.id}
                id={`milestone-card-${m.id}`}
                className="group card-hover p-4 rounded-xl border border-slate-200 hover:border-indigo-300 bg-white transition space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="card-icon p-2.5 bg-indigo-50/70 text-indigo-700 rounded-xl border border-indigo-100/60 shrink-0">
                      <MilestoneIcon iconKey={m.emoji || m.category} size="md" />
                    </div>
                    <div className="min-w-0">
                      <h4 className="text-sm font-bold text-slate-900 leading-tight truncate">
                        {m.title}
                      </h4>
                      <span className="text-[11px] text-slate-700 font-medium">
                        Target: Year {m.targetYears} ({m.category})
                      </span>
                    </div>
                  </div>

                  <span
                    className={`px-2 py-0.5 rounded-md text-[10px] font-black shrink-0 ${
                      isFunded
                        ? 'bg-emerald-100 text-emerald-900'
                        : 'bg-amber-100 text-amber-900'
                    }`}
                  >
                    {item.status === 'achieved' ? (
                      <span className="inline-flex items-center gap-1 text-emerald-900">
                        <CheckCircle2 className="w-3 h-3 text-emerald-700" aria-hidden="true" />
                        <span>Funded Now</span>
                      </span>
                    ) : item.status === 'on_track' ? (
                      <span className="inline-flex items-center gap-1 text-emerald-900">
                        <CheckCircle2 className="w-3 h-3 text-emerald-700" aria-hidden="true" />
                        <span>On Track</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-amber-900">
                        <ShieldAlert className="w-3 h-3 text-amber-700" aria-hidden="true" />
                        <span>Shortfall</span>
                      </span>
                    )}
                  </span>
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-slate-700">Today&apos;s Target:</span>
                    <span className="font-bold text-slate-900">
                      {formatCurrency(item.targetToday, currency)}
                    </span>
                  </div>
                  <div className="flex justify-between text-[11px] text-slate-600 mb-1.5">
                    <span>Inflation-adjusted (Yr {m.targetYears}):</span>
                    <span className="font-semibold">
                      {formatCurrency(item.inflationAdjustedTarget, currency)}
                    </span>
                  </div>
                  <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                    <div
                      style={{ width: `${Math.min(100, progressPercent)}%` }}
                      className={`h-full rounded-full ${
                        isFunded ? 'bg-emerald-500' : 'bg-indigo-500'
                      }`}
                    />
                  </div>
                  <div className="flex justify-between text-[10px] text-slate-600 mt-1">
                    <span>
                      Projected Yr {m.targetYears}: {formatCurrency(item.projectedNominalAtTargetYear, currency)}
                    </span>
                    <span className="font-bold">{Math.round(progressPercent)}%</span>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-100 flex justify-between items-center text-[11px]">
                  <span className="text-slate-700 inline-flex items-center gap-1">
                    <Clock className="w-3 h-3 text-slate-500" aria-hidden="true" />
                    {item.estimatedYearReached !== null
                      ? `Est. reached in Year ${item.estimatedYearReached}`
                      : `Needs ~${formatCurrency(
                          Math.max(
                            (item.inflationAdjustedTarget - item.projectedNominalAtTargetYear) /
                              monthsToGoal,
                            10
                          ),
                          currency
                        )}/mo extra`}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDeleteMilestone(m.id)}
                    aria-label={`Remove ${m.title}`}
                    className="text-slate-700 hover:text-rose-700 text-xs font-semibold cursor-pointer"
                  >
                    Remove
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Add Milestone Modal */}
      {showAddMilestoneModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-add-milestone-title"
          className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 z-50"
        >
          <div className="bg-white rounded-2xl max-w-md w-full max-h-[92vh] overflow-y-auto p-5 sm:p-6 shadow-2xl space-y-4">
            <h3 id="modal-add-milestone-title" className="text-lg font-bold text-slate-900 font-outfit">
              Add New Life Milestone Goal
            </h3>
            <form onSubmit={handleCreateMilestone} className="space-y-3">
              <div>
                <label htmlFor="input-milestone-title" className="block text-xs font-bold text-slate-700 mb-1">
                  Milestone Name
                </label>
                <input
                  id="input-milestone-title"
                  type="text"
                  placeholder="e.g. Emergency Fund, Home Down Payment"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="input-milestone-years" className="block text-xs font-bold text-slate-700 mb-1">
                    Target Year (1 to 60)
                  </label>
                  <input
                    id="input-milestone-years"
                    type="number"
                    min={1}
                    max={60}
                    value={newYears}
                    onChange={(e) => setNewYears(parseInt(e.target.value, 10) || 1)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                    required
                  />
                </div>

                <div>
                  <label htmlFor="select-milestone-category" className="block text-xs font-bold text-slate-700 mb-1">
                    Goal Category
                  </label>
                  <select
                    id="select-milestone-category"
                    aria-label="Goal Category"
                    value={newEmoji}
                    onChange={(e) => setNewEmoji(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  >
                    <option value="ShieldCheck">Safety / Emergency Fund</option>
                    <option value="Home">Real Estate / Home</option>
                    <option value="Plane">Travel &amp; Vacation</option>
                    <option value="Car">Vehicle Purchase</option>
                    <option value="GraduationCap">Higher Education</option>
                    <option value="Gem">Wedding &amp; Celebration</option>
                    <option value="Baby">Family &amp; Childcare</option>
                    <option value="Compass">Financial Freedom / Retirement</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="input-milestone-amount" className="block text-xs font-bold text-slate-700 mb-1">
                  Estimated Target ({currency})
                </label>
                <input
                  id="input-milestone-amount"
                  type="number"
                  min={100}
                  value={newAmount}
                  onChange={(e) => setNewAmount(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  required
                />
              </div>

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setShowAddMilestoneModal(false)}
                  className="btn-lift px-3 py-2 text-xs rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  id="btn-save-milestone"
                  type="submit"
                  className="btn-cta px-4 py-2 text-xs rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white font-bold cursor-pointer"
                >
                  Save Milestone
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

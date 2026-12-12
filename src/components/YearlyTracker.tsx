import React, { useState, useMemo } from 'react';
import {
  Calendar,
  TrendingUp,
  TrendingDown,
  PiggyBank,
  Award,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Plus,
  Trash2,
  Search,
  Edit3,
  AlertTriangle,
  Undo2,
  Info,
  Upload,
  Receipt,
  ArrowLeftRight,
} from 'lucide-react';
import { Category, CategoryLimit, Currency, Transaction } from '../types';
import {
  formatCurrency,
  getConvertedAmount,
  getTransactionSourceLabel,
  safePercentage,
} from '../utils/formatters';
import {
  DEFAULT_USD_TO_INR_RATE,
  getCategoryLimitDisplayAmount,
} from '../utils/currency';
import { computeYearlySummary } from '../utils/lifeProjection';
import { INCOME_CATEGORIES } from '../data/initialData';
import { CategoryIcon } from './CategoryIcon';

interface YearlyTrackerProps {
  transactions: Transaction[];
  categoryLimits: CategoryLimit[];
  currency: Currency;
  usdToInrRate?: number;
  wasReset?: boolean;
  onUpdateLimit?: (category: Category, newLimit: number) => void;
  onDeleteTransaction?: (id: string) => void;
  onOpenAddTransaction?: (preselectedCategory?: Category) => void;
  onOpenImport?: () => void;
  onUndoReset?: () => void;
  hasUndoBackup?: boolean;
}

export const YearlyTracker: React.FC<YearlyTrackerProps> = ({
  transactions,
  categoryLimits,
  currency,
  usdToInrRate = DEFAULT_USD_TO_INR_RATE,
  wasReset = false,
  onUpdateLimit,
  onDeleteTransaction,
  onOpenAddTransaction,
  onOpenImport,
  onUndoReset,
  hasUndoBackup = false,
}) => {
  const currentYear = new Date().getFullYear();
  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string>('all');
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [editLimitValue, setEditLimitValue] = useState<string>('');

  // Unified ledger year filter
  const yearTransactions = useMemo(() => {
    return transactions
      .filter((t) => t.date.startsWith(`${selectedYear}-`))
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [transactions, selectedYear]);

  // 12-month aggregation computed strictly from the unified transaction store
  const yearlySummary = useMemo(
    () =>
      computeYearlySummary({
        transactions,
        year: selectedYear,
        currency,
        usdToInrRate,
      }),
    [transactions, selectedYear, currency, usdToInrRate]
  );

  // Category Annual Aggregation (annual limit = 12x monthly limit)
  const yearlyCategorySpending = useMemo(() => {
    const map: Record<string, number> = {};
    yearTransactions
      .filter((t) => t.type === 'expense')
      .forEach((t) => {
        const amt = getConvertedAmount(t, currency, usdToInrRate);
        map[t.category] = (map[t.category] || 0) + amt;
      });

    return categoryLimits
      .map((cl) => {
        const spent = map[cl.category] || 0;
        const monthlyLimit = getCategoryLimitDisplayAmount(cl, currency, usdToInrRate);
        const annualLimit = Math.round(monthlyLimit * 12 * 100) / 100;
        const percent = safePercentage(spent, annualLimit);
        const isOver = annualLimit > 0 && spent > annualLimit;

        return {
          category: cl.category,
          spent,
          limit: annualLimit,
          percent,
          isOver,
          color: cl.color,
        };
      })
      .sort((a, b) => b.spent - a.spent);
  }, [yearTransactions, categoryLimits, currency, usdToInrRate]);

  // Total Annual Budget (sum of 12-month category limits)
  const totalAnnualBudget = useMemo(() => {
    return categoryLimits.reduce(
      (sum, cl) => sum + getCategoryLimitDisplayAmount(cl, currency, usdToInrRate) * 12,
      0
    );
  }, [categoryLimits, currency, usdToInrRate]);

  // Max value for scaling monthly bars
  const maxMonthValue = Math.max(
    ...yearlySummary.monthlyBuckets.map((m) => Math.max(m.income, m.expense)),
    1000
  );

  // Filtered annual transactions
  const filteredTransactions = useMemo(() => {
    return yearTransactions.filter((tx) => {
      const q = searchQuery.toLowerCase();
      const matchesSearch =
        tx.title.toLowerCase().includes(q) ||
        (tx.notes && tx.notes.toLowerCase().includes(q)) ||
        (tx.transferToAccount && tx.transferToAccount.toLowerCase().includes(q));
      const matchesCat =
        selectedCategoryFilter === 'all' ||
        (selectedCategoryFilter === 'Transfers'
          ? tx.type === 'transfer'
          : tx.category === selectedCategoryFilter && tx.type !== 'transfer');
      return matchesSearch && matchesCat;
    });
  }, [yearTransactions, searchQuery, selectedCategoryFilter]);

  const handleSaveAnnualLimit = (category: Category) => {
    if (!onUpdateLimit) return;
    const val = parseFloat(editLimitValue);
    if (!isNaN(val) && val >= 0) {
      // Store as monthly equivalent in unified category limits
      onUpdateLimit(category, val / 12);
    }
    setEditingCategory(null);
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Section Intro Banner */}
      <div
        id="yearly-summary-banner"
        className="bg-blue-50/70 border border-blue-200/80 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-2xs"
      >
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-blue-700 text-white flex items-center justify-center font-bold text-base shadow-xs shrink-0">
            <BarChart3 className="w-5 h-5 text-white" aria-hidden="true" />
          </div>
          <div>
            <h3 className="text-sm font-black text-blue-950 font-outfit">
              Yearly Budget &amp; Spending ({selectedYear})
            </h3>
            <p className="text-xs text-blue-900">
              Aggregated across all 12 months from your unified ledger. Feeds your Life Roadmap baseline averages.
            </p>
          </div>
        </div>

        {hasUndoBackup && onUndoReset && (
          <button
            type="button"
            onClick={onUndoReset}
            className="group btn-lift shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 transition cursor-pointer whitespace-nowrap"
          >
            <Undo2 className="w-3.5 h-3.5 icon-nudge-left" aria-hidden="true" />
            <span>Undo Reset</span>
          </button>
        )}
      </div>

      {/* Year Selector */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200 shadow-2xs">
        <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3 w-full sm:w-auto">
          <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200">
            <button
              id="btn-prev-year"
              type="button"
              onClick={() => setSelectedYear((y) => y - 1)}
              aria-label="Previous Year"
              className="group btn-soft p-2 hover:bg-white text-slate-700 rounded-lg transition cursor-pointer"
              title="Previous Year"
            >
              <ChevronLeft className="w-5 h-5 icon-nudge-left" aria-hidden="true" />
            </button>
            <span className="px-4 sm:px-5 py-1 text-base sm:text-lg font-black text-slate-900 font-outfit min-w-[100px] sm:min-w-[120px] text-center whitespace-nowrap">
              {selectedYear}
            </span>
            <button
              id="btn-next-year"
              type="button"
              onClick={() => setSelectedYear((y) => y + 1)}
              aria-label="Next Year"
              className="group btn-soft p-2 hover:bg-white text-slate-700 rounded-lg transition cursor-pointer"
              title="Next Year"
            >
              <ChevronRight className="w-5 h-5 icon-nudge-right" aria-hidden="true" />
            </button>
          </div>

          <button
            id="btn-current-year"
            type="button"
            onClick={() => setSelectedYear(currentYear)}
            className="btn-lift text-xs font-semibold px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 transition cursor-pointer whitespace-nowrap"
          >
            This Year ({currentYear})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-700">
          <span>
            Active months: <b className="text-slate-900">{yearlySummary.activeMonthsCount}/12</b>
          </span>
          <span>•</span>
          <span>
            Avg income/mo: <b className="text-emerald-700">{formatCurrency(yearlySummary.avgMonthlyIncome, currency)}</b>
          </span>
          {yearlySummary.totalTransfers > 0 && (
            <>
              <span>•</span>
              <span>
                Transfers: <b className="text-blue-700">{formatCurrency(yearlySummary.totalTransfers, currency)}</b>
              </span>
            </>
          )}
        </div>
      </div>

      {/* 4 Annual Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total Annual Income */}
        <div
          id="card-annual-income"
          className="group card-hover bg-white p-5 rounded-2xl border border-slate-200 hover:border-emerald-300 shadow-2xs"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">
              Total Annual Income
            </span>
            <div className="card-icon w-9 h-9 rounded-xl bg-emerald-100 text-emerald-600 flex items-center justify-center">
              <TrendingUp className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-2">
            <span className="text-2xl sm:text-3xl font-black text-slate-900 font-outfit">
              {formatCurrency(yearlySummary.totalIncome, currency)}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-700 font-medium">
            Avg: {formatCurrency(yearlySummary.avgMonthlyIncome, currency)} / mo
          </p>
        </div>

        {/* Total Annual Expense */}
        <div
          id="card-annual-expense"
          className="group card-hover bg-white p-5 rounded-2xl border border-slate-200 hover:border-rose-300 shadow-2xs"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">
              Total Annual Expenses
            </span>
            <div className="card-icon w-9 h-9 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center">
              <TrendingDown className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-2">
            <span className="text-2xl sm:text-3xl font-black text-slate-900 font-outfit">
              {formatCurrency(yearlySummary.totalExpenses, currency)}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-700 font-medium">
            Avg: {formatCurrency(yearlySummary.avgMonthlyExpenses, currency)} / mo
          </p>
        </div>

        {/* Net Annual Savings */}
        <div
          id="card-annual-savings"
          className="group card-hover bg-white p-5 rounded-2xl border border-slate-200 hover:border-indigo-300 shadow-2xs"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">
              Net Annual Savings
            </span>
            <div className="card-icon w-9 h-9 rounded-xl bg-indigo-100 text-indigo-600 flex items-center justify-center">
              <PiggyBank className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-2">
            <span
              className={`text-2xl sm:text-3xl font-black font-outfit ${
                yearlySummary.netSavings >= 0 ? 'text-indigo-600' : 'text-rose-600'
              }`}
            >
              {formatCurrency(yearlySummary.netSavings, currency)}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-700 font-medium">
            <span className="font-bold text-indigo-700">{yearlySummary.savingsRatePercent}%</span> of income retained
          </p>
        </div>

        {/* Annual Budget Total */}
        <div
          id="card-annual-budget-total"
          className="group card-hover bg-white p-5 rounded-2xl border border-slate-200 hover:border-amber-300 shadow-2xs"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">
              Annualized Budget
            </span>
            <div className="card-icon w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
              <Award className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-2">
            <span className="text-2xl sm:text-3xl font-black text-slate-900 font-outfit">
              {formatCurrency(totalAnnualBudget, currency)}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-700 font-medium">
            {totalAnnualBudget === 0 ? (
              <span className="text-slate-600 font-semibold">Budget limits not set</span>
            ) : yearlySummary.totalExpenses > totalAnnualBudget ? (
              <span className="text-rose-600 font-bold">Annual limit exceeded</span>
            ) : (
              <span className="text-emerald-700 font-bold">
                {formatCurrency(totalAnnualBudget - yearlySummary.totalExpenses, currency)} remaining
              </span>
            )}
          </p>
        </div>
      </div>

      {/* Month-by-Month Annual Comparative Chart (Jan - Dec) */}
      <div
        id="annual-comparative-chart-card"
        className="bg-white p-5 rounded-2xl border border-slate-200 shadow-2xs space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 font-outfit flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-emerald-600" />
              <span>12-Month Spending &amp; Income ({selectedYear})</span>
            </h3>
            <p className="text-xs text-slate-700">
              Month-by-month comparison computed directly from all recorded transactions
            </p>
          </div>

          <div className="flex items-center gap-4 text-xs font-medium">
            <div className="flex items-center gap-1.5">
              <div className="w-3.5 h-3.5 rounded-xs bg-emerald-500" />
              <span className="text-slate-700">Income In</span>
            </div>
            <div className="flex items-center gap-1.5">
              <div className="w-3.5 h-3.5 rounded-xs bg-rose-500" />
              <span className="text-slate-700">Expenses Out</span>
            </div>
          </div>
        </div>

        {yearTransactions.length === 0 ? (
          <div className="py-10 px-4 text-center flex flex-col items-center justify-center space-y-2.5 border border-dashed border-slate-200 rounded-2xl bg-slate-50/50">
            <div className="w-11 h-11 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center">
              <BarChart3 className="w-5 h-5 stroke-[1.5]" />
            </div>
            <p className="text-xs text-slate-600 max-w-md mx-auto">
              Monthly income and expense bars for {selectedYear} will appear here once transactions are recorded.
            </p>
          </div>
        ) : (
          <>
            <div
              role="img"
              aria-label={`12-month comparative income and expense bar chart for ${selectedYear}. Total annual income ${formatCurrency(
                yearlySummary.totalIncome,
                currency
              )}, total annual expenses ${formatCurrency(
                yearlySummary.totalExpenses,
                currency
              )}, net savings ${formatCurrency(yearlySummary.netSavings, currency)}.`}
              className="h-64 w-full flex items-end justify-between gap-2 pt-6 pb-2 border-b border-slate-100 overflow-x-auto"
            >
              <p className="sr-only">
                Yearly comparison for {selectedYear}: total income {formatCurrency(yearlySummary.totalIncome, currency)}, total expenses {formatCurrency(yearlySummary.totalExpenses, currency)}, net savings {formatCurrency(yearlySummary.netSavings, currency)} ({yearlySummary.savingsRatePercent}% retained).
              </p>
              {yearlySummary.monthlyBuckets.map((m) => {
                const incHeight = maxMonthValue > 0 ? (m.income / maxMonthValue) * 180 : 0;
                const expHeight = maxMonthValue > 0 ? (m.expense / maxMonthValue) * 180 : 0;

                return (
                  <div
                    key={m.label}
                    id={`bar-month-${m.label.toLowerCase()}`}
                    className="flex-1 min-w-[40px] max-w-[70px] flex flex-col items-center justify-end h-full group relative rounded-xl hover:bg-slate-50/90 px-1 transition"
                  >
                    {(m.income > 0 || m.expense > 0) && (
                      <div className="absolute -top-16 z-20 hidden group-hover:flex flex-col items-center px-2.5 py-1.5 rounded-lg bg-slate-900 text-white text-[11px] whitespace-nowrap shadow-lg pointer-events-none">
                        <span className="font-bold">
                          {m.label} {selectedYear}
                        </span>
                        <span className="text-emerald-300">
                          In: {formatCurrency(m.income, currency)}
                        </span>
                        <span className="text-rose-300">
                          Out: {formatCurrency(m.expense, currency)}
                        </span>
                        <span className="text-slate-200 text-[10px]">
                          Net: {formatCurrency(m.savings, currency)}
                        </span>
                      </div>
                    )}

                    <div className="w-full flex items-end justify-center gap-1">
                      <div
                        style={{ height: `${Math.max(incHeight, 4)}px` }}
                        className={`w-1/2 rounded-t-sm transition-all duration-300 ${
                          m.income > 0 ? 'bg-emerald-500 hover:bg-emerald-600' : 'bg-slate-100'
                        }`}
                      />
                      <div
                        style={{ height: `${Math.max(expHeight, 4)}px` }}
                        className={`w-1/2 rounded-t-sm transition-all duration-300 ${
                          m.expense > 0 ? 'bg-rose-500 hover:bg-rose-600' : 'bg-slate-100'
                        }`}
                      />
                    </div>

                    <span className="text-xs font-bold text-slate-700 mt-2">{m.label}</span>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-center gap-1.5 text-xs text-slate-600 pt-1">
              <Info className="w-3.5 h-3.5 text-slate-500 shrink-0" aria-hidden="true" />
              <span>Hover over any month to view exact income, expenses, and net savings.</span>
            </div>
          </>
        )}
      </div>

      {/* Annual Category Spending Limits */}
      <div
        id="annual-category-limits-card"
        className="bg-white p-5 rounded-2xl border border-slate-200 shadow-2xs space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 font-outfit flex items-center gap-2">
              <span>Annual Spending Limits by Category ({selectedYear})</span>
            </h3>
            <p className="text-xs text-slate-700">
              12-month spending compared against your annualized category limits (monthly limit × 12).
            </p>
          </div>
          <div className="text-xs text-slate-700">
            Total Annual Budget: <b className="text-slate-900">{formatCurrency(totalAnnualBudget, currency)}</b>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {yearlyCategorySpending.map((cat) => (
            <div
              key={cat.category}
              className="group card-hover p-4 rounded-xl border border-slate-200/80 bg-slate-50/50 hover:bg-white hover:border-blue-300 transition space-y-2"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <CategoryIcon category={cat.category} color={cat.color} size="xs" showBackground />
                  <span className="text-xs font-bold text-slate-900">{cat.category}</span>
                </div>
                {onUpdateLimit && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingCategory(cat.category);
                      setEditLimitValue(String(Math.round(cat.limit)));
                    }}
                    aria-label={`Edit annual limit for ${cat.category}`}
                    className="p-1.5 hover:bg-slate-200/60 rounded text-slate-600 hover:text-slate-900 transition cursor-pointer"
                    title="Edit annual limit"
                  >
                    <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>

              <div className="flex items-baseline justify-between text-xs">
                <span className="font-extrabold text-slate-800">
                  {formatCurrency(cat.spent, currency)}
                </span>
                <span className="text-[11px] text-slate-700">
                  Annual Limit: <b>{formatCurrency(cat.limit, currency)}</b>
                </span>
              </div>

              <div className="w-full bg-slate-200 h-2 rounded-full overflow-hidden">
                <div
                  style={{
                    width: `${Math.min(cat.percent, 100)}%`,
                    backgroundColor: cat.isOver ? '#EF4444' : cat.color,
                  }}
                  className="h-full rounded-full transition-all duration-300"
                />
              </div>

              <div className="flex items-center justify-between text-[10px] font-semibold text-slate-700">
                <span>{cat.limit > 0 ? `${Math.round(cat.percent)}% used` : 'Limit not set'}</span>
                {cat.limit <= 0 ? (
                  <span className="text-slate-500">No limit</span>
                ) : cat.isOver ? (
                  <span className="text-rose-600 font-bold flex items-center gap-1">
                    <AlertTriangle className="w-3 h-3" />
                    Over by {formatCurrency(cat.spent - cat.limit, currency)}
                  </span>
                ) : (
                  <span className="text-emerald-700">
                    {formatCurrency(Math.max(0, cat.limit - cat.spent), currency)} left
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Yearly Transactions History */}
      <div
        id="annual-transactions-history-card"
        className="bg-white p-5 rounded-2xl border border-slate-200 shadow-2xs space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 font-outfit flex items-center gap-2">
              <Calendar className="w-5 h-5 text-blue-600" />
              <span>Yearly Ledger History ({selectedYear})</span>
            </h3>
            <p className="text-xs text-slate-700">
              All records logged in {selectedYear} ({filteredTransactions.length} items)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <div className="relative w-full sm:w-auto">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-500" aria-hidden="true" />
              <input
                type="text"
                aria-label="Search yearly transactions"
                placeholder="Search year entries..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-8 pr-3 py-1.5 text-xs rounded-xl border border-slate-300 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600 w-full sm:w-52"
              />
            </div>

            <select
              aria-label="Filter yearly transactions by category"
              value={selectedCategoryFilter}
              onChange={(e) => setSelectedCategoryFilter(e.target.value)}
              className="w-full sm:w-auto px-2.5 py-1.5 text-xs rounded-xl border border-slate-300 bg-slate-50 text-slate-800 font-semibold focus:outline-none"
            >
              <option value="all">All Categories</option>
              {categoryLimits.map((c) => (
                <option key={c.category} value={c.category}>
                  {c.category}
                </option>
              ))}
              {INCOME_CATEGORIES.filter(
                (inc) => !categoryLimits.some((c) => c.category === inc)
              ).map((inc) => (
                <option key={inc} value={inc}>
                  {inc}
                </option>
              ))}
              <option value="Transfers">Transfers</option>
            </select>
          </div>
        </div>

        {filteredTransactions.length === 0 ? (
          yearTransactions.length === 0 && wasReset ? (
            <div className="text-center py-10 px-4 border border-dashed border-amber-200 rounded-2xl bg-amber-50/40 space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-800 flex items-center justify-center mx-auto">
                <RotateCcw className="w-6 h-6 stroke-[1.75]" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <h4 className="text-sm font-bold text-slate-900">Data cleared. Undo?</h4>
                <p className="text-xs text-slate-600 max-w-sm mx-auto">
                  Your records were cleared. Restore your previous entries or add a new transaction.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2">
                {hasUndoBackup && onUndoReset && (
                  <button
                    type="button"
                    onClick={onUndoReset}
                    className="group btn-lift inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-amber-500 hover:bg-amber-600 text-slate-950 shadow-xs transition cursor-pointer"
                  >
                    <Undo2 className="w-3.5 h-3.5 icon-nudge-left" aria-hidden="true" />
                    <span>Undo</span>
                  </button>
                )}
                {onOpenAddTransaction && (
                  <button
                    type="button"
                    onClick={() => onOpenAddTransaction()}
                    className="group btn-cta inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-blue-700 hover:bg-blue-800 text-white shadow-xs transition cursor-pointer"
                  >
                    <Plus className="w-4 h-4 icon-plus-spin" aria-hidden="true" />
                    <span>Add Transaction</span>
                  </button>
                )}
              </div>
            </div>
          ) : yearTransactions.length === 0 ? (
            <div className="text-center py-10 px-4 border border-dashed border-slate-200 rounded-2xl bg-slate-50/50 space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-700 flex items-center justify-center mx-auto">
                <Receipt className="w-6 h-6 stroke-[1.5]" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <h4 className="text-sm font-bold text-slate-900">
                  Add your first transaction or import a CSV
                </h4>
                <p className="text-xs text-slate-600 max-w-sm mx-auto">
                  Transactions recorded across {selectedYear} automatically populate your Monthly, Yearly, and Life Roadmap views.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2">
                {onOpenAddTransaction && (
                  <button
                    type="button"
                    onClick={() => onOpenAddTransaction()}
                    className="group btn-cta inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-blue-700 hover:bg-blue-800 text-white shadow-xs transition cursor-pointer"
                  >
                    <Plus className="w-4 h-4 icon-plus-spin" aria-hidden="true" />
                    <span>Add Transaction</span>
                  </button>
                )}
                {onOpenImport && (
                  <button
                    type="button"
                    onClick={onOpenImport}
                    className="group btn-lift inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 transition cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5 text-slate-600" aria-hidden="true" />
                    <span>Import CSV / Statement</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="text-center py-10 px-4 border border-dashed border-slate-200 rounded-2xl bg-slate-50/50 space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-600 flex items-center justify-center mx-auto">
                <Search className="w-6 h-6 stroke-[1.5]" aria-hidden="true" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-slate-800">No matching transactions</h4>
                <p className="text-xs text-slate-600 mt-1 max-w-sm mx-auto">
                  No yearly entries match your current search or category filter for {selectedYear}.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedCategoryFilter('all');
                }}
                className="btn-lift inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold transition cursor-pointer"
              >
                <span>Clear Filters</span>
              </button>
            </div>
          )
        ) : (
          <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200">
            {filteredTransactions.map((tx) => {
              const isIncome = tx.type === 'income';
              const isTransfer = tx.type === 'transfer';
              const amt = getConvertedAmount(tx, currency, usdToInrRate);
              const catObj = categoryLimits.find((c) => c.category === tx.category);

              return (
                <div
                  key={tx.id}
                  id={`yearly-tx-row-${tx.id}`}
                  className="row-hover p-3.5 bg-white hover:bg-blue-50/35 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 transition"
                >
                  <div className="flex items-start sm:items-center gap-3 min-w-0">
                    {isTransfer ? (
                      <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 border border-blue-200 flex items-center justify-center shrink-0">
                        <ArrowLeftRight className="w-4 h-4" aria-hidden="true" />
                      </div>
                    ) : (
                      <CategoryIcon category={tx.category} color={catObj?.color} size="md" showBackground />
                    )}
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                        <span className="text-xs font-bold text-slate-900 break-words">
                          {tx.title}
                        </span>
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded-md font-semibold shrink-0 ${
                            isTransfer
                              ? 'bg-blue-50 text-blue-800'
                              : 'bg-slate-100 text-slate-800'
                          }`}
                        >
                          {tx.category}
                        </span>
                        <span className="text-[10px] px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-medium shrink-0">
                          {getTransactionSourceLabel(tx.source)}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-700 mt-0.5">
                        <span>{tx.date}</span>
                        {tx.transferToAccount && <span>• To: {tx.transferToAccount}</span>}
                        {tx.notes && <span className="break-words">• {tx.notes}</span>}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-3 w-full sm:w-auto pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100 shrink-0">
                    <span
                      className={`text-xs sm:text-sm font-black font-outfit ${
                        isIncome
                          ? 'text-emerald-700'
                          : isTransfer
                          ? 'text-blue-700'
                          : 'text-slate-900'
                      }`}
                    >
                      {isIncome ? '+' : isTransfer ? '⇄ ' : '-'}
                      {formatCurrency(amt, currency)}
                    </span>

                    {onDeleteTransaction && (
                      <button
                        type="button"
                        onClick={() => onDeleteTransaction(tx.id)}
                        aria-label={`Delete ${tx.title}`}
                        className="group btn-soft p-1.5 text-slate-600 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition cursor-pointer"
                        title="Delete entry"
                      >
                        <Trash2 className="w-3.5 h-3.5 icon-wiggle" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Edit Annual Limit Modal */}
      {editingCategory && (
        <div
          id="modal-edit-annual-limit"
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-edit-annual-limit-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs"
          onClick={() => setEditingCategory(null)}
        >
          <div
            className="bg-white rounded-3xl p-5 sm:p-6 max-w-sm w-full max-h-[92vh] overflow-y-auto shadow-2xl border border-slate-200 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h4 id="modal-edit-annual-limit-title" className="text-base font-black text-slate-900 font-outfit">
              Edit Annual Budget Limit
            </h4>
            <p className="text-xs text-slate-700">
              Set the 12-month spending target for <b>{editingCategory}</b> ({currency}). Monthly category limit updates automatically (annual ÷ 12).
            </p>

            <div>
              <label htmlFor="input-edit-annual-limit" className="block text-xs font-bold text-slate-700 mb-1">
                Annual Limit ({currency === 'INR' ? '₹' : '$'})
              </label>
              <input
                id="input-edit-annual-limit"
                type="number"
                min={0}
                value={editLimitValue}
                onChange={(e) => setEditLimitValue(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
                autoFocus
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingCategory(null)}
                className="btn-lift px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 rounded-xl transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleSaveAnnualLimit(editingCategory)}
                className="btn-cta px-4 py-2 text-xs font-bold bg-blue-700 hover:bg-blue-800 text-white rounded-xl shadow-xs transition cursor-pointer"
              >
                Save Annual Limit
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

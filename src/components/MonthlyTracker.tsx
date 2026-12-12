import React, { Suspense, lazy, useState, useMemo, useEffect } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  TrendingUp,
  TrendingDown,
  PiggyBank,
  AlertTriangle,
  Sparkles,
  Plus,
  Trash2,
  Search,
  ArrowUpRight,
  ArrowDownRight,
  Edit3,
  RotateCcw,
  Undo2,
  Calendar,
  ArrowLeftRight,
  MessageSquare,
  PenLine,
  Receipt,
  ShieldCheck,
  AlertOctagon,
  X,
  Upload,
  FileSpreadsheet,
  PieChart as PieChartIcon,
  Clock,
  Target,
  Activity,
  SlidersHorizontal,
  CalendarDays,
  BarChart3,
  Paperclip,
  Tags,
  Landmark,
} from 'lucide-react';
import {
  Category,
  CategoryLimit,
  Currency,
  SavingsGoal,
  ScheduledTransaction,
  Transaction,
} from '../types';
import {
  formatCurrency,
  getConvertedAmount,
  getTransactionSourceLabel,
  safePercentage,
} from '../utils/formatters';
import { DEFAULT_USD_TO_INR_RATE, getCategoryLimitDisplayAmount } from '../utils/currency';
import { calculateMonthlySummaryMetrics } from '../utils/calculations';
import { calculateBudgetForecast } from '../utils/forecast';
import { DEFAULT_CATEGORY_LIMITS, INCOME_CATEGORIES } from '../data/initialData';
import { ResetAllCategoriesModal } from './ResetAllCategoriesModal';
import { CategoryIcon } from './CategoryIcon';
import { ManageScheduledModal } from './ManageScheduledModal';
import { ManageCategoriesModal } from './ManageCategoriesModal';
import { SavingsGoalsPanel } from './SavingsGoalsPanel';
import { ChartSkeleton } from './SkeletonLoader';

const MonthlyDonutChart = lazy(() => import('./charts/MonthlyDonutChart'));
const MonthlyForecastChart = lazy(() => import('./charts/MonthlyForecastChart'));

interface MonthlyTrackerProps {
  transactions: Transaction[];
  categoryLimits: CategoryLimit[];
  currency: Currency;
  usdToInrRate?: number;
  scheduledTransactions?: ScheduledTransaction[];
  onUpdateScheduledTransactions?: (next: ScheduledTransaction[]) => void;
  savingsGoals?: SavingsGoal[];
  onUpdateSavingsGoals?: (next: SavingsGoal[]) => void;
  alertThreshold?: number;
  categoryThresholds?: Partial<Record<Category, number>>;
  categoryAlertsEnabled?: boolean;
  aiEnabled?: boolean;
  wasReset?: boolean;
  onUpdateLimit: (category: Category, newLimit: number) => void;
  onDeleteTransaction: (id: string) => void;
  onEditTransaction?: (tx: Transaction) => void;
  onBulkDeleteTransactions?: (ids: string[]) => void;
  onOpenAddTransaction: (preselectedCategory?: Category) => void;
  onOpenImport?: () => void;
  onOpenAA?: () => void;
  onOpenAI: (mode: 'ask' | 'review') => void;
  onOpenReset?: () => void;
  onUndoReset?: () => void;
  onResetMonthlyCategories?: (mode: 'spend' | 'zero', yearMonthPrefix: string) => void;
  onAddCustomCategory?: (cat: CategoryLimit) => void;
  onDeleteCustomCategory?: (categoryName: string) => void;
  onResetDefaultCategories?: () => void;
  onOpenOnboarding?: () => void;
  hasUndoBackup?: boolean;
}

export const MonthlyTracker: React.FC<MonthlyTrackerProps> = ({
  transactions,
  categoryLimits,
  currency,
  usdToInrRate = DEFAULT_USD_TO_INR_RATE,
  scheduledTransactions: controlledScheduled,
  onUpdateScheduledTransactions,
  savingsGoals = [],
  onUpdateSavingsGoals,
  alertThreshold = 80,
  categoryThresholds,
  categoryAlertsEnabled = true,
  aiEnabled = true,
  wasReset = false,
  onUpdateLimit,
  onDeleteTransaction,
  onEditTransaction,
  onBulkDeleteTransactions,
  onOpenAddTransaction,
  onOpenImport,
  onOpenAA,
  onOpenAI,
  onOpenReset,
  onUndoReset,
  onResetMonthlyCategories,
  onAddCustomCategory,
  onDeleteCustomCategory,
  onResetDefaultCategories,
  onOpenOnboarding,
  hasUndoBackup = false,
}) => {
  // Current active date view (defaults to today's month/year)
  const [currentDate, setCurrentDate] = useState<Date>(() => new Date());
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string>('all');
  const [selectedTypeFilter, setSelectedTypeFilter] = useState<'all' | 'expense' | 'income' | 'transfer'>('all');
  const [startDateFilter, setStartDateFilter] = useState<string>('');
  const [endDateFilter, setEndDateFilter] = useState<string>('');
  const [sortBy, setSortBy] = useState<'date-desc' | 'date-asc' | 'amount-desc' | 'amount-asc'>('date-desc');
  const [selectedTxIds, setSelectedTxIds] = useState<Set<string>>(new Set());
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(10);

  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [editLimitValue, setEditLimitValue] = useState<string>('');
  const [isResetCategoriesOpen, setIsResetCategoriesOpen] = useState(false);
  const [isManageCategoriesOpen, setIsManageCategoriesOpen] = useState(false);
  const [activeCategoryIndex, setActiveCategoryIndex] = useState<number | null>(null);
  const [isManageScheduledOpen, setIsManageScheduledOpen] = useState(false);

  // Scheduled Recurring Transactions State (controlled by parent when provided)
  const [localScheduled, setLocalScheduled] = useState<ScheduledTransaction[]>(() => {
    try {
      const saved = localStorage.getItem('budgetpal_scheduled_transactions');
      if (saved && saved !== 'undefined' && saved !== 'null') {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed;
        }
      }
    } catch {
      // Ignore malformed localStorage scheduled transactions
    }
    return [];
  });

  const scheduledTransactions = controlledScheduled ?? localScheduled;

  useEffect(() => {
    try {
      localStorage.setItem('budgetpal_scheduled_transactions', JSON.stringify(scheduledTransactions));
    } catch {
      // Ignore storage quota errors
    }
  }, [scheduledTransactions]);

  const setScheduled = (updater: (prev: ScheduledTransaction[]) => ScheduledTransaction[]) => {
    if (onUpdateScheduledTransactions) {
      onUpdateScheduledTransactions(updater(scheduledTransactions));
    } else {
      setLocalScheduled(updater);
    }
  };

  const handleToggleScheduled = (id: string) => {
    setScheduled((prev) =>
      prev.map((item) => (item.id === id ? { ...item, isActive: !item.isActive } : item))
    );
  };

  const handleAddScheduled = (newTx: Omit<ScheduledTransaction, 'id'>) => {
    const id = `sched-${Date.now()}`;
    setScheduled((prev) => [...prev, { ...newTx, id }]);
  };

  const handleDeleteScheduled = (id: string) => {
    setScheduled((prev) => prev.filter((item) => item.id !== id));
  };

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth(); // 0-indexed
  const monthStr = String(month + 1).padStart(2, '0');
  const yearMonthPrefix = `${year}-${monthStr}`;

  const monthNames = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];

  // Navigate months
  const handlePrevMonth = () => {
    setCurrentDate(new Date(year, month - 1, 1));
  };
  const handleNextMonth = () => {
    setCurrentDate(new Date(year, month + 1, 1));
  };
  const handleCurrentMonth = () => {
    setCurrentDate(new Date());
  };

  // Filter transactions for this month
  const monthTransactions = useMemo(() => {
    return transactions.filter((t) => t.date.startsWith(yearMonthPrefix));
  }, [transactions, yearMonthPrefix]);

  const expenseCategoryLimits = useMemo(
    () => categoryLimits.filter((c) => c.type !== 'income'),
    [categoryLimits]
  );

  const monthlySummary = useMemo(
    () =>
      calculateMonthlySummaryMetrics({
        monthTransactions,
        categoryLimits,
        currency,
        usdToInrRate,
        alertThreshold,
        categoryThresholds,
      }),
    [monthTransactions, categoryLimits, currency, usdToInrRate, alertThreshold, categoryThresholds]
  );

  const {
    totalIncome,
    totalExpense,
    netSavings,
    savingsRate,
    totalCategoryBudget,
    categorySpentMap,
    overBudgetAlerts,
    exceededCategoriesCount,
    nearLimitCount,
    budgetHealthStatus,
  } = monthlySummary;

  const handleSetBudgetShortcut = () => {
    const firstCategory = expenseCategoryLimits[0]?.category || 'Food & Dining';
    const firstLimitObj = expenseCategoryLimits[0];
    const currentLimit = firstLimitObj
      ? getCategoryLimitDisplayAmount(firstLimitObj, currency, usdToInrRate)
      : 0;
    setEditingCategory(firstCategory);
    setEditLimitValue(currentLimit > 0 ? String(currentLimit) : '');
    const section = document.getElementById('category-limits-section');
    section?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // Filtered and sorted transactions for the list
  const filteredTransactions = useMemo(() => {
    const filtered = monthTransactions.filter((t) => {
      const q = searchQuery.toLowerCase();
      const matchesSearch =
        !q ||
        t.title.toLowerCase().includes(q) ||
        (t.notes && t.notes.toLowerCase().includes(q)) ||
        (t.paymentMethod && t.paymentMethod.toLowerCase().includes(q)) ||
        (t.transferToAccount && t.transferToAccount.toLowerCase().includes(q));

      const matchesCat =
        selectedCategoryFilter === 'all' ||
        (selectedCategoryFilter === 'Transfers'
          ? t.type === 'transfer'
          : t.category === selectedCategoryFilter && t.type !== 'transfer');

      const matchesType =
        selectedTypeFilter === 'all' || t.type === selectedTypeFilter;

      const matchesStart = !startDateFilter || t.date >= startDateFilter;
      const matchesEnd = !endDateFilter || t.date <= endDateFilter;

      return matchesSearch && matchesCat && matchesType && matchesStart && matchesEnd;
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === 'date-asc') return a.date.localeCompare(b.date);
      if (sortBy === 'amount-desc') {
        return (
          getConvertedAmount(b, currency, usdToInrRate) -
          getConvertedAmount(a, currency, usdToInrRate)
        );
      }
      if (sortBy === 'amount-asc') {
        return (
          getConvertedAmount(a, currency, usdToInrRate) -
          getConvertedAmount(b, currency, usdToInrRate)
        );
      }
      return b.date.localeCompare(a.date);
    });
  }, [
    monthTransactions,
    searchQuery,
    selectedCategoryFilter,
    selectedTypeFilter,
    startDateFilter,
    endDateFilter,
    sortBy,
    currency,
    usdToInrRate,
  ]);

  useEffect(() => {
    setCurrentPage(1);
    setSelectedTxIds(new Set());
  }, [yearMonthPrefix, searchQuery, selectedCategoryFilter, selectedTypeFilter, startDateFilter, endDateFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredTransactions.length / pageSize));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const paginatedTransactions = useMemo(() => {
    const start = (safeCurrentPage - 1) * pageSize;
    return filteredTransactions.slice(start, start + pageSize);
  }, [filteredTransactions, safeCurrentPage, pageSize]);

  const allVisibleSelected =
    paginatedTransactions.length > 0 &&
    paginatedTransactions.every((t) => selectedTxIds.has(t.id));

  const toggleSelectTx = (id: string) => {
    setSelectedTxIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAllVisible = () => {
    setSelectedTxIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        paginatedTransactions.forEach((t) => next.delete(t.id));
      } else {
        paginatedTransactions.forEach((t) => next.add(t.id));
      }
      return next;
    });
  };

  const handleBulkDeleteClick = () => {
    if (selectedTxIds.size === 0) return;
    const ids = Array.from(selectedTxIds);
    if (onBulkDeleteTransactions) {
      onBulkDeleteTransactions(ids);
    } else {
      ids.forEach((id) => onDeleteTransaction(id));
    }
    setSelectedTxIds(new Set());
  };

  // Daily spending aggregation for the visual chart (transfers excluded)
  const dailySpending = useMemo(() => {
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const days: Array<{ day: number; expense: number; income: number }> = [];

    for (let i = 1; i <= daysInMonth; i++) {
      days.push({ day: i, expense: 0, income: 0 });
    }

    monthTransactions.forEach((t) => {
      if (t.type === 'transfer') return;
      const dayNum = parseInt(t.date.split('-')[2], 10);
      if (dayNum >= 1 && dayNum <= daysInMonth) {
        const amt = getConvertedAmount(t, currency, usdToInrRate);
        if (t.type === 'expense') {
          days[dayNum - 1].expense += amt;
        } else if (t.type === 'income') {
          days[dayNum - 1].income += amt;
        }
      }
    });

    return days;
  }, [monthTransactions, year, month, currency, usdToInrRate]);

  const maxDailyExpense = Math.max(...dailySpending.map((d) => d.expense), 100);

  // Dynamic Donut Category Aggregation
  const categoryChartData = useMemo(() => {
    const expenseTransactions = monthTransactions.filter((t) => t.type === 'expense');
    const catTotals: Record<string, { value: number; count: number }> = {};

    expenseTransactions.forEach((t) => {
      const amt = getConvertedAmount(t, currency, usdToInrRate);
      if (!catTotals[t.category]) {
        catTotals[t.category] = { value: 0, count: 0 };
      }
      catTotals[t.category].value += amt;
      catTotals[t.category].count += 1;
    });

    const total = Object.values(catTotals).reduce((sum, item) => sum + item.value, 0);

    const fallbackColors = [
      '#059669',
      '#0284C7',
      '#F59E0B',
      '#E11D48',
      '#2563EB',
      '#0D9488',
      '#D97706',
      '#475569',
      '#EA580C',
      '#0891B2',
    ];

    const sortedCategories = Object.entries(catTotals)
      .filter(([_, item]) => item.value > 0)
      .sort((a, b) => b[1].value - a[1].value);

    return sortedCategories.map(([categoryName, item], index) => {
      const limitObj = categoryLimits.find((c) => c.category === categoryName);
      const limitAmount = limitObj ? getCategoryLimitDisplayAmount(limitObj, currency, usdToInrRate) : 0;
      const color = limitObj?.color || fallbackColors[index % fallbackColors.length];
      const percentage = safePercentage(item.value, total);

      return {
        name: categoryName,
        value: Math.round(item.value * 100) / 100,
        percentage,
        count: item.count,
        color,
        limit: limitAmount,
        isExceeded: limitAmount > 0 && item.value > limitAmount,
      };
    });
  }, [monthTransactions, categoryLimits, currency, usdToInrRate]);

  // Handle inline limit save
  const handleSaveLimit = (cat: Category) => {
    const val = parseFloat(editLimitValue);
    if (!isNaN(val) && val >= 0) {
      onUpdateLimit(cat, val);
    }
    setEditingCategory(null);
    setEditLimitValue('');
  };

  // Dynamic End-of-Month Budget Forecast Calculation (with recurring bill handling & 7-day history guard)
  const forecastData = useMemo(() => {
    return calculateBudgetForecast({
      year,
      month,
      monthTransactions,
      scheduledTransactions,
      categoryLimits,
      currency,
      usdToInrRate,
    });
  }, [year, month, monthTransactions, scheduledTransactions, categoryLimits, currency, usdToInrRate]);

  const historyBadgeText = forecastData.hasEnoughData
    ? forecastData.daysElapsed >= 28 || forecastData.historyDaysCount >= 28
      ? 'Based on your last 28 days'
      : `Based on your last ${forecastData.historyDaysCount} days`
    : 'Not enough data yet';

  return (
    <div className="space-y-6 pb-12">
      {/* Section Intro Banner */}
      <div
        id="monthly-overview-banner"
        className="bg-emerald-50/70 border border-emerald-200/80 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-2xs"
      >
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-emerald-700 text-white flex items-center justify-center font-bold text-base shadow-xs shrink-0">
            <Calendar className="w-5 h-5 text-white" aria-hidden="true" />
          </div>
          <div>
            <h3 className="text-sm font-black text-emerald-950 font-outfit">
              Monthly Budget & Spending
            </h3>
            <p className="text-xs text-emerald-900">
              Track daily expenses, monthly bills, and category limits for {monthNames[month]} {year}.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onOpenAA && (
            <button
              id="btn-connect-bank"
              type="button"
              onClick={onOpenAA}
              className="group btn-lift inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-indigo-700 hover:bg-indigo-800 text-white shadow-xs transition cursor-pointer whitespace-nowrap"
            >
              <Landmark className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Connect your bank</span>
            </button>
          )}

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
      </div>

      {/* Month Navigator Header */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200 shadow-2xs">
        <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3 w-full sm:w-auto">
          <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200">
            <button
              id="btn-prev-month"
              type="button"
              onClick={handlePrevMonth}
              aria-label="Previous Month"
              className="group btn-soft p-2 hover:bg-white text-slate-700 rounded-lg transition cursor-pointer"
              title="Previous Month"
            >
              <ChevronLeft className="w-5 h-5 icon-nudge-left" aria-hidden="true" />
            </button>
            <span className="px-2.5 sm:px-4 py-1 text-sm sm:text-lg font-bold text-slate-900 font-outfit min-w-[130px] sm:min-w-[160px] text-center whitespace-nowrap">
              {monthNames[month]} {year}
            </span>
            <button
              id="btn-next-month"
              type="button"
              onClick={handleNextMonth}
              aria-label="Next Month"
              className="group btn-soft p-2 hover:bg-white text-slate-700 rounded-lg transition cursor-pointer"
              title="Next Month"
            >
              <ChevronRight className="w-5 h-5 icon-nudge-right" aria-hidden="true" />
            </button>
          </div>

          <button
            id="btn-today-month"
            type="button"
            onClick={handleCurrentMonth}
            className="btn-lift text-xs font-semibold px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 transition cursor-pointer whitespace-nowrap"
          >
            Today
          </button>
        </div>

        <div className="text-xs text-slate-600 font-medium text-center sm:text-right">
          Synced with Yearly summary &amp; Life Roadmap · <span className="font-bold text-slate-900">{monthTransactions.length}</span> entries this month
        </div>
      </div>

      {/* OVER-BUDGET NOTIFICATION BANNER */}
      {categoryAlertsEnabled && overBudgetAlerts.length > 0 && (
        <div
          id="over-budget-notification-banner"
          className="bg-amber-50/90 border-2 border-amber-300 rounded-2xl p-4 sm:p-5 shadow-xs"
        >
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-800 text-white flex items-center justify-center shrink-0 shadow-xs">
                <AlertTriangle className="w-6 h-6" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-base font-bold text-amber-950 flex flex-wrap items-center gap-2">
                  <span>Category Limit Notice</span>
                  {exceededCategoriesCount > 0 && (
                    <span className="text-xs bg-amber-200 text-amber-950 px-2 py-0.5 rounded-md font-extrabold">
                      {exceededCategoriesCount} Over Limit
                    </span>
                  )}
                </h2>
                <div className="mt-1 flex flex-wrap gap-2 text-xs sm:text-sm text-amber-900">
                  {overBudgetAlerts.map((alert) => (
                    <span
                      key={alert.category}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-semibold ${
                        alert.isExceeded
                          ? 'bg-red-100 text-red-900 border border-red-200'
                          : 'bg-amber-100 text-amber-900 border border-amber-200'
                      }`}
                    >
                      <span>{alert.category}:</span>
                      {alert.isExceeded ? (
                        <span className="font-extrabold">
                          Over by {formatCurrency(alert.overAmount, currency)} ({Math.round(alert.percentage)}%)
                        </span>
                      ) : (
                        <span>
                          At {Math.round(alert.percentage)}% of limit (alert at {alert.threshold}%)
                        </span>
                      )}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            {aiEnabled && (
              <button
                id="btn-alert-ask-ai"
                type="button"
                onClick={() => onOpenAI('ask')}
                className="group btn-cta inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-amber-800 hover:bg-amber-900 text-white shadow-xs transition cursor-pointer self-stretch sm:self-auto justify-center whitespace-nowrap"
              >
                <Sparkles className="w-4 h-4 icon-pop" aria-hidden="true" />
                <span>Review in AI Insights</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* 4 Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Money In */}
        <div
          id="card-money-in"
          className="group card-hover bg-white p-5 rounded-2xl border border-slate-200 hover:border-emerald-300 shadow-2xs"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">
              Money In (Income)
            </span>
            <div className="card-icon w-9 h-9 rounded-xl bg-emerald-100 text-emerald-600 flex items-center justify-center">
              <TrendingUp className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-2">
            <span className="text-2xl sm:text-3xl font-black text-slate-900 font-outfit">
              {formatCurrency(totalIncome, currency)}
            </span>
          </div>
          <p className="mt-1 text-xs text-emerald-700 flex items-center gap-1 font-semibold">
            <ArrowUpRight className="w-3.5 h-3.5" />
            <span>Total earnings this month</span>
          </p>
        </div>

        {/* Money Out */}
        <div
          id="card-money-out"
          className="group card-hover bg-white p-5 rounded-2xl border border-slate-200 hover:border-rose-300 shadow-2xs"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">
              Money Out (Spent)
            </span>
            <div className="card-icon w-9 h-9 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center">
              <TrendingDown className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-2">
            <span className="text-2xl sm:text-3xl font-black text-slate-900 font-outfit">
              {formatCurrency(totalExpense, currency)}
            </span>
          </div>
          <p className="mt-1 text-xs text-rose-700 flex items-center gap-1 font-semibold">
            <ArrowDownRight className="w-3.5 h-3.5" />
            <span>{monthTransactions.filter((t) => t.type === 'expense').length} purchases made</span>
          </p>
        </div>

        {/* Money Saved */}
        <div
          id="card-money-saved"
          className="group card-hover bg-white p-5 rounded-2xl border border-slate-200 hover:border-indigo-300 shadow-2xs"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">
              Money Saved (Balance)
            </span>
            <div className="card-icon w-9 h-9 rounded-xl bg-indigo-100 text-indigo-600 flex items-center justify-center">
              <PiggyBank className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-2">
            <span
              className={`text-2xl sm:text-3xl font-black font-outfit ${
                netSavings >= 0 ? 'text-indigo-700' : 'text-rose-700'
              }`}
            >
              {formatCurrency(netSavings, currency)}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-700 font-semibold flex items-center gap-1.5">
            {netSavings >= 0 ? (
              <span className="text-emerald-700 flex items-center gap-1">
                <TrendingUp className="w-3.5 h-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
                <span>{savingsRate}% savings rate</span>
              </span>
            ) : (
              <span className="text-rose-700 font-bold flex items-center gap-1">
                <AlertTriangle className="w-3.5 h-3.5 text-rose-700 shrink-0" aria-hidden="true" />
                <span>Spending exceeds income</span>
              </span>
            )}
          </p>
        </div>

        {/* State-Aware Budget Health Indicator */}
        <div
          id="card-budget-health"
          className={`group card-hover bg-white p-5 rounded-2xl border shadow-2xs flex flex-col justify-between ${
            budgetHealthStatus === 'not_set_up'
              ? 'border-slate-200 hover:border-slate-300'
              : budgetHealthStatus === 'over_budget'
              ? 'border-rose-200 hover:border-rose-300'
              : budgetHealthStatus === 'near_limit'
              ? 'border-amber-200 hover:border-amber-300'
              : 'border-emerald-200 hover:border-emerald-300'
          }`}
        >
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                Budget Health
              </span>
              <div className="card-icon p-1.5 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-center">
                {budgetHealthStatus === 'not_set_up' ? (
                  <SlidersHorizontal className="w-5 h-5 text-slate-600" aria-hidden="true" />
                ) : budgetHealthStatus === 'over_budget' ? (
                  <AlertOctagon className="w-5 h-5 text-rose-700" aria-hidden="true" />
                ) : budgetHealthStatus === 'near_limit' ? (
                  <AlertTriangle className="w-5 h-5 text-amber-700" aria-hidden="true" />
                ) : (
                  <ShieldCheck className="w-5 h-5 text-emerald-700" aria-hidden="true" />
                )}
              </div>
            </div>
            <div className="mt-2">
              <span
                className={`text-xl sm:text-2xl font-black font-outfit ${
                  budgetHealthStatus === 'not_set_up'
                    ? 'text-slate-900'
                    : budgetHealthStatus === 'over_budget'
                    ? 'text-rose-700'
                    : budgetHealthStatus === 'near_limit'
                    ? 'text-amber-800'
                    : 'text-emerald-700'
                }`}
              >
                {budgetHealthStatus === 'not_set_up'
                  ? 'Not set up'
                  : budgetHealthStatus === 'over_budget'
                  ? 'Over budget'
                  : budgetHealthStatus === 'near_limit'
                  ? 'Near limit'
                  : 'On track'}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-600">
              {budgetHealthStatus === 'not_set_up'
                ? 'Set monthly category limits to monitor your spending.'
                : budgetHealthStatus === 'over_budget'
                ? exceededCategoriesCount > 0
                  ? `${exceededCategoriesCount} ${
                      exceededCategoriesCount === 1 ? 'category limit' : 'category limits'
                    } exceeded.`
                  : 'Total spending has exceeded your monthly budget.'
                : budgetHealthStatus === 'near_limit'
                ? `${nearLimitCount} ${
                    nearLimitCount === 1 ? 'category is' : 'categories are'
                  } at or above ${alertThreshold}% of limit.`
                : 'Spending is within all active category limits.'}
            </p>
          </div>

          {budgetHealthStatus === 'not_set_up' && (
            <div className="mt-3 flex flex-col gap-1.5">
              {onOpenOnboarding && (
                <button
                  id="btn-autofill-503020"
                  type="button"
                  onClick={onOpenOnboarding}
                  className="btn-cta w-full py-2 px-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold transition cursor-pointer whitespace-nowrap"
                >
                  Auto-fill 50/30/20 Budget
                </button>
              )}
              <button
                id="btn-set-your-budget"
                type="button"
                onClick={handleSetBudgetShortcut}
                className={`w-full py-1.5 px-3 rounded-xl text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                  onOpenOnboarding
                    ? 'bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200'
                    : 'btn-cta bg-emerald-700 hover:bg-emerald-800 text-white'
                }`}
              >
                Set your budget
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Expense Distribution Donut Chart */}
      <div
        id="monthly-expense-donut-section"
        className="bg-white p-5 rounded-2xl border border-slate-200 shadow-2xs space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0">
                <PieChartIcon className="w-4 h-4 text-emerald-700" />
              </div>
              <h3 className="text-base font-bold text-slate-900 font-outfit">
                Expense Distribution by Category
              </h3>
            </div>
            <p className="text-xs text-slate-600 mt-1">
              Spending share across categories for {monthNames[month]} {year}
            </p>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-600">Total Spent:</span>
            <span className="font-black text-slate-900 font-outfit text-sm bg-slate-100 px-3 py-1 rounded-xl border border-slate-200">
              {formatCurrency(totalExpense, currency)}
            </span>
          </div>
        </div>

        {categoryChartData.length === 0 ? (
          <div className="py-10 px-4 text-center flex flex-col items-center justify-center space-y-3 border border-dashed border-slate-200 rounded-2xl bg-slate-50/50">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center">
              <PieChartIcon className="w-6 h-6 stroke-[1.5]" />
            </div>
            <p className="text-xs text-slate-600 max-w-md mx-auto">
              A category breakdown of your {monthNames[month]} {year} spending will appear here once you add an expense.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center pt-1">
            {/* Donut Chart Visual (5 cols on lg) */}
            <div className="lg:col-span-5 flex flex-col items-center justify-center relative">
              <Suspense fallback={<ChartSkeleton heightClass="h-[270px]" label="Loading category spending chart..." />}>
                <MonthlyDonutChart
                  data={categoryChartData}
                  currency={currency}
                  totalExpense={totalExpense}
                  activeCategoryIndex={activeCategoryIndex}
                  onActiveIndexChange={setActiveCategoryIndex}
                  monthLabel={`${monthNames[month]} ${year}`}
                />
              </Suspense>

              <p className="text-[11px] text-slate-600 text-center mt-1">
                Hover any segment to inspect category totals
              </p>
            </div>

            {/* Category Breakdown & Rankings (7 cols on lg) */}
            <div className="lg:col-span-7 space-y-2.5">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-600 pb-1 border-b border-slate-100">
                <span>Category Breakdown</span>
                <span>Amount & Share</span>
              </div>

              <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
                {categoryChartData.map((cat, index) => {
                  const isHovered = activeCategoryIndex === index;

                  return (
                    <div
                      key={cat.name}
                      onMouseEnter={() => setActiveCategoryIndex(index)}
                      onMouseLeave={() => setActiveCategoryIndex(null)}
                      className={`pill-hover p-2.5 rounded-xl border transition-all cursor-pointer ${
                        isHovered
                          ? 'border-emerald-400 bg-emerald-50/50 shadow-xs'
                          : 'border-slate-100 bg-slate-50/60 hover:bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className="w-3.5 h-3.5 rounded-xs shrink-0 shadow-2xs"
                            style={{ backgroundColor: cat.color }}
                          />
                          <div className="truncate">
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-bold text-slate-900 truncate">
                                {cat.name}
                              </span>
                              {cat.isExceeded && (
                                <span className="text-[10px] font-extrabold bg-rose-100 text-rose-700 px-1.5 py-0.2 rounded-md">
                                  Over limit
                                </span>
                              )}
                            </div>
                            <span className="text-[11px] text-slate-500">
                              {cat.count} {cat.count === 1 ? 'transaction' : 'transactions'}
                              {cat.limit > 0 && ` · Limit: ${formatCurrency(cat.limit, currency)}`}
                            </span>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <span className="text-xs font-black text-slate-900 font-outfit block">
                            {formatCurrency(cat.value, currency)}
                          </span>
                          <span className="text-[11px] font-bold text-slate-600">
                            {cat.percentage.toFixed(1)}%
                          </span>
                        </div>
                      </div>

                      {/* Mini Bar showing percentage of total monthly spend */}
                      <div className="mt-2 w-full bg-slate-200/80 h-1.5 rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${Math.max(cat.percentage, 2)}%`,
                            backgroundColor: cat.color,
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Budget Forecast Widget */}
      <div
        id="monthly-budget-forecast-widget"
        className="bg-white p-5 rounded-2xl border border-slate-200 shadow-2xs space-y-5"
      >
        {/* Widget Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-sky-100 text-sky-700 flex items-center justify-center shrink-0">
                <Target className="w-4 h-4" />
              </div>
              <h3 className="text-base font-bold text-slate-900 font-outfit">
                Budget Forecast
              </h3>
              <span className="text-xs bg-sky-100 text-sky-800 px-2.5 py-0.5 rounded-md font-bold">
                Forecast
              </span>
              <span className="text-xs bg-slate-100 text-slate-700 px-2.5 py-0.5 rounded-md font-semibold">
                {historyBadgeText}
              </span>
            </div>
            <p className="text-xs text-slate-600 mt-1">
              {forecastData.hasEnoughData
                ? `Estimates your month-end balance using ${forecastData.historyDaysCount} days of activity and ${forecastData.upcomingScheduledList.length} scheduled recurring bills in ${monthNames[month]}.`
                : `Needs at least 7 days of transaction history in ${monthNames[month]} to project your month-end balance.`}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              id="btn-manage-scheduled-bills"
              type="button"
              onClick={() => setIsManageScheduledOpen(true)}
              className="group btn-lift inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 hover:shadow-xs text-slate-800 border border-slate-200 transition cursor-pointer whitespace-nowrap"
              title="Manage recurring bills, rent, and scheduled deposits"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-slate-600 icon-pop" />
              <span>Recurring Bills ({forecastData.activeScheduledCount})</span>
            </button>
          </div>
        </div>

        {/* 4 Forecast KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {/* Card 1: Predicted End-of-Month Balance */}
          <div
            className={`group card-hover p-4 rounded-xl border ${
              !forecastData.hasEnoughData || forecastData.balanceStatus === 'break-even'
                ? 'bg-slate-50/60 border-slate-200 hover:border-slate-300'
                : forecastData.balanceStatus === 'surplus'
                ? 'bg-emerald-50/40 border-emerald-200 hover:border-emerald-300'
                : 'bg-rose-50/40 border-rose-200 hover:border-rose-300'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                Predicted Month-End
              </span>
              <span
                className={`text-[10px] font-extrabold px-2 py-0.5 rounded-md whitespace-nowrap ${
                  !forecastData.hasEnoughData || forecastData.balanceStatus === 'break-even'
                    ? 'bg-slate-200 text-slate-800'
                    : forecastData.balanceStatus === 'surplus'
                    ? 'bg-emerald-100 text-emerald-900'
                    : 'bg-rose-100 text-rose-900'
                }`}
              >
                {forecastData.hasEnoughData ? forecastData.balanceStatusLabel : 'Pending'}
              </span>
            </div>
            <div className="mt-2">
              {forecastData.hasEnoughData ? (
                <span
                  className={`text-2xl font-black font-outfit tracking-tight ${
                    forecastData.balanceStatus === 'break-even'
                      ? 'text-slate-900'
                      : forecastData.balanceStatus === 'surplus'
                      ? 'text-emerald-700'
                      : 'text-rose-700'
                  }`}
                >
                  {forecastData.balanceStatus === 'surplus' ? '+' : ''}
                  {formatCurrency(forecastData.projectedEndingBalance, currency)}
                </span>
              ) : (
                <span className="text-base font-bold text-slate-700 font-outfit">
                  Not enough data yet
                </span>
              )}
            </div>
            <p className="mt-1 text-[11px] text-slate-600 font-medium">
              {!forecastData.hasEnoughData
                ? `${forecastData.historyDaysCount} of 7 days logged`
                : forecastData.balanceStatus === 'break-even'
                ? `Projected break-even on Day ${forecastData.daysInMonth}`
                : forecastData.balanceStatus === 'surplus'
                ? `Expected balance on Day ${forecastData.daysInMonth}`
                : `Projected shortfall by Day ${forecastData.daysInMonth}`}
            </p>
          </div>

          {/* Card 2: Projected Total Month Outflow */}
          <div className="group card-hover p-4 rounded-xl border border-slate-200 hover:border-slate-300 bg-slate-50/50 hover:bg-white">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                Projected Spending
              </span>
              <Activity className="card-icon w-4 h-4 text-slate-400" />
            </div>
            <div className="mt-2">
              {forecastData.hasEnoughData ? (
                <span className="text-2xl font-black text-slate-900 font-outfit">
                  {formatCurrency(forecastData.projectedTotalExpenses, currency)}
                </span>
              ) : (
                <span className="text-base font-bold text-slate-700 font-outfit">
                  Not enough data yet
                </span>
              )}
            </div>
            <p className="mt-1 text-[11px] text-slate-600 font-medium">
              Spent ({formatCurrency(forecastData.actualExpenseToDate, currency)}) + recurring bills
            </p>
          </div>

          {/* Card 3: Current Daily Burn Rate */}
          <div className="group card-hover p-4 rounded-xl border border-slate-200 hover:border-slate-300 bg-slate-50/50 hover:bg-white">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                Daily Burn Rate
              </span>
              <Clock className="card-icon w-4 h-4 text-slate-400" />
            </div>
            <div className="mt-2">
              {forecastData.hasEnoughData ? (
                <span className="text-2xl font-black text-slate-900 font-outfit">
                  {formatCurrency(forecastData.dailyBurnRate, currency)}
                  <span className="text-xs font-semibold text-slate-500">/day</span>
                </span>
              ) : (
                <span className="text-base font-bold text-slate-700 font-outfit">
                  Not enough data yet
                </span>
              )}
            </div>
            <p className="mt-1 text-[11px] text-slate-600 font-medium">
              {forecastData.daysRemaining} days remaining in {monthNames[month]}
            </p>
          </div>

          {/* Card 4: Recommended Safe Pace */}
          <div className="group card-hover p-4 rounded-xl border border-sky-200 hover:border-sky-300 bg-sky-50/30 hover:bg-sky-50/60">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-sky-900 uppercase tracking-wider">
                Safe Daily Target
              </span>
              <Target className="card-icon w-4 h-4 text-sky-600" />
            </div>
            <div className="mt-2">
              {forecastData.hasEnoughData ? (
                <span className="text-2xl font-black text-sky-950 font-outfit">
                  {formatCurrency(forecastData.safeDailySpend, currency)}
                  <span className="text-xs font-semibold text-sky-700">/day</span>
                </span>
              ) : (
                <span className="text-base font-bold text-slate-700 font-outfit">
                  Not enough data yet
                </span>
              )}
            </div>
            <p className="mt-1 text-[11px] text-sky-800 font-medium">
              Recommended daily limit to stay positive
            </p>
          </div>
        </div>

        {/* Balance Trajectory Chart (Actual & Forecast) */}
        <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/30 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-1.5">
                <div className="w-3.5 h-1.5 bg-emerald-600 rounded-xs" />
                <span className="font-semibold text-slate-700">
                  Actual {forecastData.activeDay > 0 ? `(Days 1–${forecastData.activeDay})` : ''}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <div className="w-3.5 h-0.5 border-t-2 border-dashed border-sky-600" />
                <span className="font-semibold text-slate-700">
                  Forecast (Days {Math.max(forecastData.activeDay, 1)}–{forecastData.daysInMonth})
                </span>
              </div>
            </div>

            <span className="text-[11px] text-slate-500">
              Zero line indicates break-even
            </span>
          </div>

          <div className="relative">
            <Suspense fallback={<ChartSkeleton heightClass="h-64 sm:h-72" label="Loading budget forecast chart..." />}>
              <MonthlyForecastChart
                trajectoryData={forecastData.trajectoryData}
                yAxisDomain={forecastData.yAxisDomain}
                daysInMonth={forecastData.daysInMonth}
                hasEnoughData={forecastData.hasEnoughData}
                projectedEndingBalance={forecastData.projectedEndingBalance}
                dailyBurnRate={forecastData.dailyBurnRate}
                currency={currency}
                monthName={monthNames[month]}
                year={year}
              />
            </Suspense>

            {!forecastData.hasEnoughData && (
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none px-4">
                <div className="bg-white/95 backdrop-blur-xs border border-slate-200 rounded-xl px-4 py-3 shadow-sm flex items-center gap-2.5 max-w-md text-center sm:text-left">
                  <Target className="w-4 h-4 text-sky-700 shrink-0" aria-hidden="true" />
                  <p className="text-xs font-medium text-slate-800">
                    Your projected month-end cash line will appear here once at least 7 days of transactions exist.
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Scheduled Recurring Commitments Breakdown for Current Month */}
        <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CalendarDays className="w-4 h-4 text-slate-600" />
              <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                Scheduled Recurring Bills in {monthNames[month]}
              </h4>
            </div>

            <button
              type="button"
              onClick={() => setIsManageScheduledOpen(true)}
              className="text-xs text-sky-700 hover:text-sky-900 font-bold cursor-pointer whitespace-nowrap"
            >
              Manage All ({forecastData.activeScheduledCount})
            </button>
          </div>

          {forecastData.allMonthScheduledList.length === 0 ? (
            <p className="text-xs text-slate-500 py-1">
              No recurring bills or scheduled deposits configured for {monthNames[month]}.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
              {forecastData.allMonthScheduledList.map((entry) => (
                <div
                  key={`${entry.item.id}-${entry.day}`}
                  className={`pill-hover p-2.5 rounded-lg border flex items-center justify-between text-xs ${
                    entry.isAlreadyLogged
                      ? 'border-slate-200 bg-slate-50 text-slate-500'
                      : 'border-slate-200 hover:border-sky-300 bg-white'
                  }`}
                >
                  <div className="truncate mr-2">
                    <span className="font-bold text-slate-900 block truncate">
                      {entry.item.title}
                    </span>
                    <span className="text-[11px] text-slate-500">
                      {monthNames[month]} {entry.day} · {entry.isAlreadyLogged ? 'Logged' : 'Included in forecast'}
                    </span>
                  </div>
                  <span
                    className={`font-black font-outfit whitespace-nowrap ${
                      entry.item.type === 'expense' ? 'text-rose-700' : 'text-emerald-700'
                    }`}
                  >
                    {entry.item.type === 'expense' ? '-' : '+'}
                    {formatCurrency(entry.amount, currency)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Visual Chart: Daily Spending Trend Throughout the Month */}
      <div
        id="monthly-daily-chart-card"
        className="bg-white p-5 rounded-2xl border border-slate-200 shadow-2xs"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div>
            <h3 className="text-base font-bold text-slate-900 font-outfit flex flex-wrap items-center gap-2">
              <span>Monthly Daily Spending Trend</span>
              <span className="text-xs px-2 py-0.5 rounded-md bg-slate-100 text-slate-800 font-normal">
                {monthNames[month]} {year}
              </span>
            </h3>
            <p className="text-xs text-slate-700">
              See on which days of the month money was spent
            </p>
          </div>

          <div className="flex items-center gap-3 text-xs">
            <div className="flex items-center gap-1.5">
              <div className="w-3 h-3 rounded-xs bg-rose-500" aria-hidden="true" />
              <span className="text-slate-700">Daily Spending</span>
            </div>
            <div className="flex items-center gap-1.5">
              <div className="w-3 h-3 rounded-xs bg-emerald-500" aria-hidden="true" />
              <span className="text-slate-700">Daily Income</span>
            </div>
          </div>
        </div>

        {monthTransactions.length === 0 ? (
          <div className="py-10 px-4 text-center flex flex-col items-center justify-center space-y-2.5 border border-dashed border-slate-200 rounded-2xl bg-slate-50/50">
            <div className="w-11 h-11 rounded-2xl bg-slate-100 text-slate-600 flex items-center justify-center">
              <BarChart3 className="w-5 h-5 stroke-[1.5]" aria-hidden="true" />
            </div>
            <p className="text-xs text-slate-600 max-w-md mx-auto">
              Daily income and spending bars for {monthNames[month]} {year} will appear here once transactions are added.
            </p>
          </div>
        ) : (
          <div
            role="img"
            aria-label={`Daily spending and income bar chart for ${monthNames[month]} ${year}. Total income ${formatCurrency(
              totalIncome,
              currency
            )}, total spending ${formatCurrency(totalExpense, currency)}.`}
            className="h-44 w-full flex items-end gap-1 sm:gap-1.5 pt-6 pb-2 border-b border-slate-100 overflow-x-auto"
          >
            <p className="sr-only">
              Daily cash flow chart for {monthNames[month]} {year}: total income {formatCurrency(totalIncome, currency)}, total expenses {formatCurrency(totalExpense, currency)}.
            </p>
            {dailySpending.map((day) => {
              const expHeight = day.expense > 0 ? Math.max((day.expense / maxDailyExpense) * 120, 6) : 0;
              const incHeight = day.income > 0 ? Math.max((day.income / maxDailyExpense) * 120, 6) : 0;

              return (
                <div
                  key={day.day}
                  className="flex-1 min-w-[10px] sm:min-w-[12px] flex flex-col items-center justify-end h-full group relative"
                >
                  {/* Tooltip on hover */}
                  {(day.expense > 0 || day.income > 0) && (
                    <div className="absolute -top-12 z-20 hidden group-hover:flex flex-col items-center px-2 py-1 rounded-md bg-slate-900 text-white text-[10px] whitespace-nowrap shadow-md pointer-events-none">
                      <span>Day {day.day}</span>
                      {day.expense > 0 && (
                        <span className="text-rose-300">Spent: {formatCurrency(day.expense, currency)}</span>
                      )}
                      {day.income > 0 && (
                        <span className="text-emerald-300">In: {formatCurrency(day.income, currency)}</span>
                      )}
                    </div>
                  )}

                  <div className="w-full flex items-end justify-center gap-0.5">
                    {day.income > 0 && (
                      <div
                        style={{ height: `${incHeight}px` }}
                        className="w-1.5 bg-emerald-400 rounded-t-xs hover:bg-emerald-500 transition"
                      />
                    )}
                    <div
                      style={{ height: `${expHeight}px` }}
                      className={`w-full max-w-[14px] rounded-t-xs transition ${
                        day.expense > 0 ? 'bg-rose-500 hover:bg-rose-600' : 'bg-slate-100'
                      }`}
                    />
                  </div>
                  <span className="text-[9px] text-slate-600 mt-1">
                    {day.day % 5 === 0 || day.day === 1 ? day.day : ''}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Category Monthly Spending Limits */}
      <div
        id="category-limits-section"
        className="bg-white p-5 rounded-2xl border border-slate-200 shadow-2xs space-y-4"
      >
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 font-outfit">
              Monthly Spending Limits by Category
            </h3>
            <p className="text-xs text-slate-700 mt-0.5">
              Set monthly limits for each category to keep your spending on track
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 px-3 py-1 bg-slate-100 rounded-xl border border-slate-200 text-xs">
              <span className="text-slate-600 font-medium">Overall Budget:</span>
              <span className="font-black text-slate-900 font-outfit">
                {formatCurrency(totalCategoryBudget, currency)}
              </span>
            </div>

            {onAddCustomCategory && (
              <button
                id="btn-manage-categories"
                type="button"
                onClick={() => setIsManageCategoriesOpen(true)}
                className="btn-lift inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 transition cursor-pointer whitespace-nowrap"
                title="Add custom categories or restore defaults"
              >
                <Tags className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                <span>Manage Categories</span>
              </button>
            )}

            <button
              id="btn-reset-categories-modal"
              type="button"
              onClick={() => setIsResetCategoriesOpen(true)}
              className="group btn-danger inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 transition cursor-pointer whitespace-nowrap"
              title="Reset category spend or limits"
            >
              <RotateCcw className="w-3.5 h-3.5 text-rose-700 icon-spin-ccw" aria-hidden="true" />
              <span>Reset Categories</span>
            </button>
          </div>
        </div>

        {/* Category Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {expenseCategoryLimits.map((cat) => {
            const spent = categorySpentMap[cat.category] || 0;
            const limit = getCategoryLimitDisplayAmount(cat, currency, usdToInrRate);
            const percentage = safePercentage(spent, limit, 100);
            const exactPercentage = safePercentage(spent, limit);
            const catThreshold = categoryThresholds?.[cat.category] ?? alertThreshold;
            const isExceeded = limit > 0 && spent > limit;
            const isNearLimit = limit > 0 && !isExceeded && exactPercentage >= catThreshold;
            const remaining = Math.max(0, limit - spent);
            const isEditing = editingCategory === cat.category;

            // Bar color logic
            let progressColor = 'bg-emerald-500';
            if (isExceeded) progressColor = 'bg-rose-500';
            else if (isNearLimit) progressColor = 'bg-amber-500';

            return (
              <div
                key={cat.category}
                id={`category-card-${cat.category.replace(/\s+/g, '-').toLowerCase()}`}
                className={`group card-hover p-4 rounded-xl border transition-all ${
                  isExceeded
                    ? 'border-red-300 hover:border-red-400 bg-red-50/30'
                    : isNearLimit
                    ? 'border-amber-300 hover:border-amber-400 bg-amber-50/20'
                    : 'border-slate-200 bg-white hover:border-emerald-300'
                }`}
              >
                {/* Header */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <CategoryIcon category={cat.category} color={cat.color} showBackground size="sm" />
                    <div className="min-w-0">
                      <h4 className="text-sm font-bold text-slate-900 truncate">
                        {cat.category}
                      </h4>
                      <p className="text-[11px] text-slate-700">
                        Spent: <span className="font-semibold text-slate-900">{formatCurrency(spent, currency)}</span>
                      </p>
                    </div>
                  </div>

                  <span
                    className={`px-2 py-0.5 rounded-md text-xs font-black shrink-0 ${
                      limit <= 0
                        ? 'bg-slate-100 text-slate-700'
                        : isExceeded
                        ? 'bg-rose-100 text-rose-900'
                        : isNearLimit
                        ? 'bg-amber-100 text-amber-900'
                        : 'bg-emerald-100 text-emerald-900'
                    }`}
                  >
                    {limit > 0 ? `${Math.round(exactPercentage)}%` : 'No limit'}
                  </span>
                </div>

                {/* Progress Bar */}
                <div className="mt-3">
                  <div className="w-full bg-slate-100 h-2.5 rounded-full overflow-hidden">
                    <div
                      style={{ width: `${percentage}%` }}
                      className={`h-full ${progressColor} transition-all duration-500 rounded-full`}
                    />
                  </div>
                  <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-slate-700 font-medium">
                    <span>
                      {limit <= 0 ? (
                        <span className="text-slate-600">Limit not set</span>
                      ) : isExceeded ? (
                        <span className="text-rose-700 font-bold">
                          Over by {formatCurrency(spent - limit, currency)}
                        </span>
                      ) : (
                        <span>
                          Remaining: <span className="text-emerald-700 font-bold">{formatCurrency(remaining, currency)}</span>
                        </span>
                      )}
                    </span>
                    <span className="whitespace-nowrap">Limit: {formatCurrency(limit, currency)}</span>
                  </div>
                </div>

                {/* Footer Controls: Edit Limit or Inline Input */}
                <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs">
                  {isEditing ? (
                    <div className="flex items-center gap-1.5 w-full">
                      <span className="text-slate-700 font-bold">
                        {currency === 'INR' ? '₹' : '$'}
                      </span>
                      <input
                        id={`input-limit-${cat.category}`}
                        type="number"
                        min={0}
                        aria-label={`Monthly limit for ${cat.category}`}
                        value={editLimitValue}
                        onChange={(e) => setEditLimitValue(e.target.value)}
                        placeholder={`Limit in ${currency}`}
                        className="w-full px-2 py-1 text-xs rounded-lg border border-emerald-400 focus:outline-none focus:ring-1 focus:ring-emerald-600"
                        autoFocus
                      />
                      <button
                        type="button"
                        onClick={() => handleSaveLimit(cat.category)}
                        className="px-2.5 py-1 bg-emerald-700 text-white rounded-lg text-xs font-bold hover:bg-emerald-800 cursor-pointer shrink-0"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingCategory(null)}
                        aria-label="Cancel editing limit"
                        className="p-1 bg-slate-200 text-slate-800 rounded-lg hover:bg-slate-300 cursor-pointer shrink-0"
                        title="Cancel"
                      >
                        <X className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  ) : (
                    <>
                      <button
                        id={`btn-edit-limit-${cat.category}`}
                        type="button"
                        onClick={() => {
                          setEditingCategory(cat.category);
                          setEditLimitValue(String(limit));
                        }}
                        className="group btn-soft inline-flex items-center gap-1 text-slate-600 hover:text-emerald-700 font-semibold cursor-pointer transition whitespace-nowrap"
                      >
                        <Edit3 className="w-3 h-3 icon-pop" />
                        <span>Edit Limit</span>
                      </button>

                      <button
                        id={`btn-quick-add-${cat.category}`}
                        type="button"
                        onClick={() => onOpenAddTransaction(cat.category)}
                        className="group btn-soft inline-flex items-center gap-1 text-emerald-700 hover:text-emerald-800 font-bold cursor-pointer transition whitespace-nowrap"
                      >
                        <Plus className="w-3 h-3 icon-plus-spin" />
                        <span>Add Expense</span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Dedicated Savings Goals Panel */}
      {onUpdateSavingsGoals && (
        <SavingsGoalsPanel
          goals={savingsGoals}
          currency={currency}
          usdToInrRate={usdToInrRate}
          onUpdateGoals={onUpdateSavingsGoals}
        />
      )}

      {/* Transactions List with Search, Filters, Sorting, Bulk Delete & Pagination */}
      <div
        id="monthly-transactions-card"
        className="bg-white p-5 rounded-2xl border border-slate-200 shadow-2xs space-y-4"
      >
        <div className="flex flex-col gap-3 border-b border-slate-100 pb-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-slate-900 font-outfit flex items-center gap-2">
                <span>Transactions in {monthNames[month]} {year}</span>
                <span className="text-xs bg-slate-100 text-slate-700 px-2 py-0.5 rounded-md font-semibold">
                  {filteredTransactions.length} records
                </span>
              </h3>
              <p className="text-xs text-slate-700">
                Sort, filter by type or date, edit entries, or multi-select for bulk actions.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {selectedTxIds.size > 0 && (
                <button
                  id="btn-bulk-delete-tx"
                  type="button"
                  onClick={handleBulkDeleteClick}
                  className="btn-danger inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-xl bg-rose-600 hover:bg-rose-700 text-white shadow-xs transition cursor-pointer whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Selected ({selectedTxIds.size})</span>
                </button>
              )}

              {onOpenReset && transactions.length > 0 && (
                <button
                  id="btn-clear-history-monthly"
                  type="button"
                  onClick={onOpenReset}
                  className="group btn-danger inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-xl bg-slate-100 hover:bg-rose-50 hover:text-rose-700 text-slate-600 border border-slate-200 transition cursor-pointer whitespace-nowrap"
                  title="Clear expense history or reset budgets"
                >
                  <Trash2 className="w-3.5 h-3.5 icon-wiggle" />
                  <span className="hidden sm:inline">Clear History</span>
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Search Input */}
            <div className="relative w-full sm:w-auto">
              <Search className="w-4 h-4 text-slate-600 absolute left-2.5 top-2" aria-hidden="true" />
              <input
                id="search-transactions-input"
                type="text"
                aria-label="Search transactions"
                placeholder="Search merchant, method, notes..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-8 pr-3 py-1.5 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-600 w-full sm:w-52"
              />
            </div>

            {/* Type Filter */}
            <select
              id="tx-type-filter-select"
              aria-label="Filter by transaction type"
              value={selectedTypeFilter}
              onChange={(e) =>
                setSelectedTypeFilter(e.target.value as 'all' | 'expense' | 'income' | 'transfer')
              }
              className="w-full sm:w-auto px-2.5 py-1.5 text-xs rounded-xl border border-slate-300 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-600 cursor-pointer"
            >
              <option value="all">All Types</option>
              <option value="expense">Expenses Only</option>
              <option value="income">Income Only</option>
              <option value="transfer">Transfers Only</option>
            </select>

            {/* Category Filter */}
            <select
              id="category-filter-select"
              aria-label="Filter by category"
              value={selectedCategoryFilter}
              onChange={(e) => setSelectedCategoryFilter(e.target.value)}
              className="w-full sm:w-auto px-2.5 py-1.5 text-xs rounded-xl border border-slate-300 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-600 cursor-pointer"
            >
              <option value="all">All Categories</option>
              {expenseCategoryLimits.map((c) => (
                <option key={c.category} value={c.category}>
                  {c.category}
                </option>
              ))}
              {INCOME_CATEGORIES.map((inc) => (
                <option key={inc} value={inc}>
                  {inc}
                </option>
              ))}
              <option value="Transfers">Transfers</option>
            </select>

            {/* Date Range Filter */}
            <div className="w-full sm:w-auto flex items-center gap-1.5 text-xs">
              <input
                id="tx-filter-start-date"
                type="date"
                aria-label="Filter start date"
                value={startDateFilter}
                onChange={(e) => setStartDateFilter(e.target.value)}
                className="flex-1 min-w-0 px-2 py-1.5 text-xs rounded-xl border border-slate-300 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
              <span className="text-slate-600 shrink-0" aria-hidden="true">–</span>
              <input
                id="tx-filter-end-date"
                type="date"
                aria-label="Filter end date"
                value={endDateFilter}
                onChange={(e) => setEndDateFilter(e.target.value)}
                className="flex-1 min-w-0 px-2 py-1.5 text-xs rounded-xl border border-slate-300 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            {/* Sort Selector */}
            <select
              id="tx-sort-select"
              aria-label="Sort transactions"
              value={sortBy}
              onChange={(e) =>
                setSortBy(
                  e.target.value as 'date-desc' | 'date-asc' | 'amount-desc' | 'amount-asc'
                )
              }
              className="w-full sm:w-auto px-2.5 py-1.5 text-xs rounded-xl border border-slate-300 bg-white text-slate-800 font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-600 cursor-pointer"
            >
              <option value="date-desc">Newest First</option>
              <option value="date-asc">Oldest First</option>
              <option value="amount-desc">Highest Amount</option>
              <option value="amount-asc">Lowest Amount</option>
            </select>
          </div>
        </div>

        {/* Transactions Table / Mobile Cards with Two Distinct Empty States */}
        {filteredTransactions.length === 0 ? (
          monthTransactions.length === 0 && wasReset ? (
            <div className="text-center py-10 px-4 space-y-3 border border-dashed border-amber-200 rounded-2xl bg-amber-50/40">
              <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-800 flex items-center justify-center mx-auto">
                <RotateCcw className="w-6 h-6 stroke-[1.75]" aria-hidden="true" />
              </div>
              <div>
                <p className="text-sm font-bold text-slate-900">Data cleared. Undo?</p>
                <p className="text-xs text-slate-600 mt-1 max-w-sm mx-auto">
                  Your monthly transactions were cleared. Restore your previous records or start adding new ones.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                {hasUndoBackup && onUndoReset && (
                  <button
                    id="btn-undo-empty-state"
                    type="button"
                    onClick={onUndoReset}
                    className="group btn-lift inline-flex items-center gap-1.5 px-4 py-2 bg-amber-500 hover:bg-amber-600 text-slate-950 rounded-xl text-xs font-bold transition cursor-pointer shadow-xs"
                  >
                    <Undo2 className="w-3.5 h-3.5 icon-nudge-left" aria-hidden="true" />
                    <span>Undo</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onOpenAddTransaction()}
                  className="group btn-cta inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-700 text-white rounded-xl text-xs font-bold hover:bg-emerald-800 transition cursor-pointer shadow-xs"
                >
                  <Plus className="w-3.5 h-3.5 icon-plus-spin" aria-hidden="true" />
                  <span>Add Transaction</span>
                </button>
              </div>
            </div>
          ) : monthTransactions.length === 0 ? (
            <div className="text-center py-10 px-4 space-y-3 border border-dashed border-slate-200 rounded-2xl bg-slate-50/50">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-600 flex items-center justify-center mx-auto">
                <Receipt className="w-6 h-6 stroke-[1.5]" aria-hidden="true" />
              </div>
              <div>
                <p className="text-sm font-bold text-slate-900">
                  Add your first transaction or import a CSV
                </p>
                <p className="text-xs text-slate-600 mt-1 max-w-sm mx-auto">
                  Track spending for {monthNames[month]} {year} by logging an entry or importing a CSV or bank statement.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onOpenAddTransaction()}
                  className="group btn-cta inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-700 text-white rounded-xl text-xs font-bold hover:bg-emerald-800 transition cursor-pointer shadow-xs"
                >
                  <Plus className="w-3.5 h-3.5 icon-plus-spin" aria-hidden="true" />
                  <span>Add Transaction</span>
                </button>
                {onOpenImport && (
                  <button
                    id="btn-import-csv-empty"
                    type="button"
                    onClick={onOpenImport}
                    className="group btn-lift inline-flex items-center gap-1.5 px-4 py-2 bg-white text-slate-800 border border-slate-300 rounded-xl text-xs font-bold hover:bg-slate-100 transition cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5 text-slate-600" aria-hidden="true" />
                    <span>Import CSV / Statement</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="text-center py-10 px-4 space-y-3 border border-dashed border-slate-200 rounded-2xl bg-slate-50/50">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-600 flex items-center justify-center mx-auto">
                <Search className="w-6 h-6 stroke-[1.5]" aria-hidden="true" />
              </div>
              <div>
                <p className="text-sm font-bold text-slate-800">No matching transactions</p>
                <p className="text-xs text-slate-600 mt-1 max-w-sm mx-auto">
                  No transactions match your current filters for {monthNames[month]} {year}.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedCategoryFilter('all');
                  setSelectedTypeFilter('all');
                  setStartDateFilter('');
                  setEndDateFilter('');
                }}
                className="btn-lift inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold transition cursor-pointer"
              >
                <span>Clear Filters</span>
              </button>
            </div>
          )
        ) : (
          <div className="space-y-3">
            <div className="md:overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse block md:table">
                <thead className="block md:table-header-group">
                  <tr className="flex items-center justify-between md:table-row border-b border-slate-100 text-slate-700 font-semibold bg-slate-50/70 px-3 py-2 md:p-0 rounded-xl md:rounded-none mb-2 md:mb-0">
                    <th className="py-1 md:py-2.5 md:px-2.5 md:w-8 flex items-center gap-2">
                      <input
                        id="checkbox-select-all-tx"
                        type="checkbox"
                        aria-label="Select all visible transactions"
                        checked={allVisibleSelected}
                        onChange={toggleSelectAllVisible}
                        className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                      />
                      <span className="md:hidden text-xs font-semibold text-slate-700">
                        Select all ({paginatedTransactions.length})
                      </span>
                    </th>
                    <th className="hidden md:table-cell py-2.5 px-3">Date</th>
                    <th className="hidden md:table-cell py-2.5 px-3">Merchant / Description</th>
                    <th className="hidden md:table-cell py-2.5 px-3">Category</th>
                    <th className="hidden md:table-cell py-2.5 px-3">Payment Method</th>
                    <th className="hidden md:table-cell py-2.5 px-3">Source</th>
                    <th className="hidden md:table-cell py-2.5 px-3 text-right">Amount</th>
                    <th className="hidden md:table-cell py-2.5 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="grid grid-cols-1 gap-3 md:table-row-group md:divide-y md:divide-slate-100">
                  {paginatedTransactions.map((tx) => {
                    const amt = getConvertedAmount(tx, currency, usdToInrRate);
                    const isExpense = tx.type === 'expense';
                    const isTransfer = tx.type === 'transfer';
                    const catObj = categoryLimits.find((c) => c.category === tx.category);
                    const isSelected = selectedTxIds.has(tx.id);

                    return (
                      <tr
                        key={tx.id}
                        id={`transaction-row-${tx.id}`}
                        className={`row-hover flex flex-col gap-2 p-3.5 rounded-2xl border border-slate-200 bg-white md:table-row md:p-0 md:border-0 md:rounded-none hover:bg-emerald-50/35 transition ${
                          isSelected ? 'bg-emerald-50/50 border-emerald-300' : ''
                        }`}
                      >
                        <td className="flex items-center justify-between md:table-cell md:py-3 md:px-2.5">
                          <label className="inline-flex items-center gap-2 cursor-pointer">
                            <input
                              id={`checkbox-select-tx-${tx.id}`}
                              type="checkbox"
                              aria-label={`Select ${tx.title}`}
                              checked={isSelected}
                              onChange={() => toggleSelectTx(tx.id)}
                              className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                            />
                            <span className="md:hidden text-[11px] font-semibold text-slate-600">
                              Select
                            </span>
                          </label>
                        </td>
                        <td className="md:py-3 md:px-3 text-slate-700 whitespace-nowrap flex items-center justify-between md:table-cell">
                          <span className="md:hidden font-semibold text-slate-600">Date</span>
                          <span>{tx.date}</span>
                        </td>
                        <td className="md:py-3 md:px-3 block md:table-cell">
                          <div className="flex items-center gap-1.5 font-bold text-slate-900">
                            <span className="break-words">{tx.title}</span>
                            {tx.receipt && (
                              <span
                                title={`Receipt attached: ${tx.receipt.name}`}
                                aria-label={`Receipt attached: ${tx.receipt.name}`}
                                className="inline-flex items-center text-emerald-700 shrink-0"
                              >
                                <Paperclip className="w-3 h-3" aria-hidden="true" />
                              </span>
                            )}
                          </div>
                          {tx.transferToAccount && (
                            <div className="text-[11px] text-blue-700 font-medium">
                              Transfer destination: {tx.transferToAccount}
                            </div>
                          )}
                          {tx.notes && (
                            <div className="text-[11px] text-slate-700 break-words">{tx.notes}</div>
                          )}
                        </td>
                        <td className="md:py-3 md:px-3 whitespace-nowrap flex items-center justify-between md:table-cell">
                          <span className="md:hidden font-semibold text-slate-600">Category</span>
                          {isTransfer ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-blue-50 text-blue-800 font-semibold text-[11px]">
                              <ArrowLeftRight className="w-3 h-3" aria-hidden="true" />
                              <span>Transfer</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-100 text-slate-800 font-medium text-[11px]">
                              <CategoryIcon category={tx.category} size="xs" color={catObj?.color} />
                              <span>{tx.category}</span>
                            </span>
                          )}
                        </td>
                        <td className="md:py-3 md:px-3 whitespace-nowrap flex items-center justify-between md:table-cell">
                          <span className="md:hidden font-semibold text-slate-600">Method</span>
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-100 text-slate-800 border border-slate-200/70">
                            {tx.paymentMethod || 'UPI'}
                          </span>
                        </td>
                        <td className="md:py-3 md:px-3 whitespace-nowrap flex items-center justify-between md:table-cell">
                          <span className="md:hidden font-semibold text-slate-600">Source</span>
                          <span
                            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[10px] font-semibold ${
                              tx.source === 'csv_import'
                                ? 'bg-emerald-50 text-emerald-900 border border-emerald-200/60'
                                : tx.source === 'aa_sync'
                                ? 'bg-indigo-50 text-indigo-900 border border-indigo-200/60'
                                : tx.source === 'statement_import' || tx.source === 'sms_import'
                                ? 'bg-amber-50 text-amber-900 border border-amber-200/60'
                                : tx.source === 'recurring_auto'
                                ? 'bg-sky-50 text-sky-900 border border-sky-200/60'
                                : 'bg-slate-100 text-slate-800 border border-slate-200/60'
                            }`}
                          >
                            {tx.source === 'csv_import' ? (
                              <FileSpreadsheet className="w-3 h-3 text-emerald-700" aria-hidden="true" />
                            ) : tx.source === 'aa_sync' ? (
                              <Landmark className="w-3 h-3 text-indigo-700" aria-hidden="true" />
                            ) : tx.source === 'statement_import' || tx.source === 'sms_import' ? (
                              <MessageSquare className="w-3 h-3 text-amber-800" aria-hidden="true" />
                            ) : tx.source === 'recurring_auto' ? (
                              <Clock className="w-3 h-3 text-sky-700" aria-hidden="true" />
                            ) : (
                              <PenLine className="w-3 h-3 text-slate-600" aria-hidden="true" />
                            )}
                            <span>{getTransactionSourceLabel(tx.source)}</span>
                          </span>
                        </td>
                        <td
                          className={`md:py-3 md:px-3 md:text-right font-black whitespace-nowrap font-outfit font-mono-numbers text-sm flex items-center justify-between md:table-cell ${
                            isExpense ? 'text-rose-700' : isTransfer ? 'text-blue-700' : 'text-emerald-700'
                          }`}
                        >
                          <span className="md:hidden text-xs font-semibold text-slate-600 font-sans">
                            Amount
                          </span>
                          <span>
                            {isExpense ? '-' : isTransfer ? '⇄ ' : '+'}
                            {formatCurrency(amt, currency)}
                          </span>
                        </td>
                        <td className="md:py-3 md:px-3 text-right whitespace-nowrap flex items-center justify-end gap-1 pt-2 border-t border-slate-100 md:border-t-0 md:pt-3 md:table-cell">
                          <div className="inline-flex items-center gap-1">
                            {onEditTransaction && (
                              <button
                                id={`btn-edit-tx-${tx.id}`}
                                type="button"
                                onClick={() => onEditTransaction(tx)}
                                aria-label={`Edit ${tx.title}`}
                                className="group btn-soft p-1.5 text-slate-700 hover:text-emerald-800 rounded-md hover:bg-emerald-50 transition cursor-pointer"
                                title="Edit transaction"
                              >
                                <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            )}
                            <button
                              id={`btn-delete-tx-${tx.id}`}
                              type="button"
                              onClick={() => onDeleteTransaction(tx.id)}
                              aria-label={`Delete ${tx.title}`}
                              className="group btn-soft p-1.5 text-slate-700 hover:text-rose-700 rounded-md hover:bg-rose-50 transition cursor-pointer"
                              title="Delete transaction"
                            >
                              <Trash2 className="w-3.5 h-3.5 icon-wiggle" aria-hidden="true" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Pagination Controls */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs text-slate-700">
              <div className="flex items-center gap-2">
                <label htmlFor="tx-page-size-select">Rows per page:</label>
                <select
                  id="tx-page-size-select"
                  aria-label="Rows per page"
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setCurrentPage(1);
                  }}
                  className="px-2 py-1 rounded-lg border border-slate-300 bg-white text-slate-800 font-semibold"
                >
                  <option value={10}>10</option>
                  <option value={25}>25</option>
                  <option value={50}>50</option>
                </select>
              </div>

              <div className="flex items-center gap-2">
                <button
                  id="btn-tx-prev-page"
                  type="button"
                  disabled={safeCurrentPage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40 font-semibold cursor-pointer"
                >
                  Previous
                </button>
                <span id="tx-pagination-status" className="font-semibold text-slate-800">
                  Page {safeCurrentPage} of {totalPages}
                </span>
                <button
                  id="btn-tx-next-page"
                  type="button"
                  disabled={safeCurrentPage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40 font-semibold cursor-pointer"
                >
                  Next
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Manage Custom / Default Categories Modal */}
      {onAddCustomCategory && onDeleteCustomCategory && onResetDefaultCategories && (
        <ManageCategoriesModal
          isOpen={isManageCategoriesOpen}
          onClose={() => setIsManageCategoriesOpen(false)}
          currency={currency}
          usdToInrRate={usdToInrRate}
          categoryLimits={categoryLimits}
          onAddCustomCategory={onAddCustomCategory}
          onDeleteCustomCategory={onDeleteCustomCategory}
          onResetDefaultCategories={onResetDefaultCategories}
        />
      )}

      {/* Reset All Categories Modal */}
      <ResetAllCategoriesModal
        isOpen={isResetCategoriesOpen}
        onClose={() => setIsResetCategoriesOpen(false)}
        monthName={monthNames[month]}
        year={year}
        totalExpense={totalExpense}
        currency={currency}
        categoryLimits={expenseCategoryLimits}
        overBudgetCount={exceededCategoriesCount}
        onResetAllSpend={() => {
          if (onResetMonthlyCategories) {
            onResetMonthlyCategories('spend', yearMonthPrefix);
          } else {
            monthTransactions
              .filter((t) => t.type === 'expense')
              .forEach((t) => onDeleteTransaction(t.id));
          }
        }}
        onResetAllLimitsToDefault={() => {
          if (onResetDefaultCategories) {
            onResetDefaultCategories();
          } else {
            categoryLimits.forEach((cat) => {
              const def = DEFAULT_CATEGORY_LIMITS.find((d) => d.category === cat.category);
              if (def) {
                const val = getCategoryLimitDisplayAmount(def, currency, usdToInrRate);
                onUpdateLimit(cat.category, val);
              }
            });
          }
        }}
        onResetAllToZero={() => {
          if (onResetMonthlyCategories) {
            onResetMonthlyCategories('zero', yearMonthPrefix);
          } else {
            monthTransactions
              .filter((t) => t.type === 'expense')
              .forEach((t) => onDeleteTransaction(t.id));
            categoryLimits.forEach((cat) => {
              onUpdateLimit(cat.category, 0);
            });
          }
        }}
      />

      {/* Manage Scheduled Recurring Transactions Modal */}
      <ManageScheduledModal
        isOpen={isManageScheduledOpen}
        onClose={() => setIsManageScheduledOpen(false)}
        scheduledTransactions={scheduledTransactions}
        categoryLimits={categoryLimits}
        onToggleScheduled={handleToggleScheduled}
        onAddScheduled={handleAddScheduled}
        onDeleteScheduled={handleDeleteScheduled}
        currency={currency}
        usdToInrRate={usdToInrRate}
      />
    </div>
  );
};

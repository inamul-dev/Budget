import { CategoryLimit, Currency, Transaction } from '../types';
import { DEFAULT_USD_TO_INR_RATE, getCategoryLimitDisplayAmount } from './currency';
import { getConvertedAmount, safePercentage } from './formatters';

export type BudgetHealthStatus = 'not_set_up' | 'over_budget' | 'near_limit' | 'on_track';

export interface CategoryBudgetStatus extends CategoryLimit {
  limit: number;
  spent: number;
  threshold: number;
  percentage: number;
  cappedPercentage: number;
  isExceeded: boolean;
  isClose: boolean;
  overAmount: number;
  remaining: number;
}

export interface MonthlySummaryMetrics {
  totalIncome: number;
  totalExpense: number;
  totalTransfer: number;
  netSavings: number;
  savingsRate: number;
  totalCategoryBudget: number;
  overallBudgetPercentage: number;
  categorySpentMap: Record<string, number>;
  categoryStatuses: CategoryBudgetStatus[];
  overBudgetAlerts: CategoryBudgetStatus[];
  exceededCategoriesCount: number;
  nearLimitCount: number;
  isTotalOverBudget: boolean;
  budgetHealthStatus: BudgetHealthStatus;
}

/**
 * Pure calculation engine for Monthly Totals, Savings Rate, Category Spend,
 * Budget Percentages, Threshold Alerts, and Budget Health status.
 * Transfers are tracked separately and excluded from income/expense totals.
 */
export function calculateMonthlySummaryMetrics(params: {
  monthTransactions: Transaction[];
  categoryLimits: CategoryLimit[];
  currency: Currency;
  usdToInrRate?: number;
  alertThreshold?: number;
  categoryThresholds?: Record<string, number>;
}): MonthlySummaryMetrics {
  const {
    monthTransactions,
    categoryLimits,
    currency,
    usdToInrRate = DEFAULT_USD_TO_INR_RATE,
    alertThreshold = 80,
    categoryThresholds,
  } = params;

  let totalIncome = 0;
  let totalExpense = 0;
  let totalTransfer = 0;

  const expenseLimits = categoryLimits.filter((c) => c.type !== 'income');
  const categorySpentMap: Record<string, number> = {};
  for (const cl of expenseLimits) {
    categorySpentMap[cl.category] = 0;
  }

  for (const tx of monthTransactions) {
    const amt = getConvertedAmount(tx, currency, usdToInrRate);
    if (tx.type === 'income') {
      totalIncome += amt;
    } else if (tx.type === 'expense') {
      totalExpense += amt;
      categorySpentMap[tx.category] = (categorySpentMap[tx.category] || 0) + amt;
    } else if (tx.type === 'transfer') {
      totalTransfer += amt;
    }
  }

  const netSavings = totalIncome - totalExpense;
  const savingsRate = totalIncome > 0 ? Math.round((netSavings / totalIncome) * 100) : 0;

  const categoryStatuses: CategoryBudgetStatus[] = expenseLimits.map((cl) => {
    const spent = categorySpentMap[cl.category] || 0;
    const limit = getCategoryLimitDisplayAmount(cl, currency, usdToInrRate);
    const threshold = categoryThresholds?.[cl.category] ?? alertThreshold;
    const percentage = safePercentage(spent, limit);
    const cappedPercentage = safePercentage(spent, limit, 100);
    const isExceeded = limit > 0 && spent > limit;
    const isClose = limit > 0 && !isExceeded && percentage >= threshold;
    const overAmount = Math.max(0, spent - limit);
    const remaining = Math.max(0, limit - spent);

    return {
      ...cl,
      limit,
      spent,
      threshold,
      percentage,
      cappedPercentage,
      isExceeded,
      isClose,
      overAmount,
      remaining,
    };
  });

  const totalCategoryBudget = categoryStatuses.reduce((sum, item) => sum + item.limit, 0);
  const overallBudgetPercentage = safePercentage(totalExpense, totalCategoryBudget);
  const overBudgetAlerts = categoryStatuses.filter((item) => item.isExceeded || item.isClose);
  const exceededCategoriesCount = overBudgetAlerts.filter((a) => a.isExceeded).length;
  const nearLimitCount = overBudgetAlerts.filter((a) => a.isClose).length;
  const isTotalOverBudget = totalCategoryBudget > 0 && totalExpense > totalCategoryBudget;

  const budgetHealthStatus: BudgetHealthStatus =
    totalCategoryBudget <= 0
      ? 'not_set_up'
      : exceededCategoriesCount > 0 || isTotalOverBudget
      ? 'over_budget'
      : nearLimitCount > 0
      ? 'near_limit'
      : 'on_track';

  return {
    totalIncome,
    totalExpense,
    totalTransfer,
    netSavings,
    savingsRate,
    totalCategoryBudget,
    overallBudgetPercentage,
    categorySpentMap,
    categoryStatuses,
    overBudgetAlerts,
    exceededCategoriesCount,
    nearLimitCount,
    isTotalOverBudget,
    budgetHealthStatus,
  };
}

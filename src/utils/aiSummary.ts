import { CategoryLimit, Currency, LifeMilestone, Transaction } from '../types';
import { getCategoryLimitDisplayAmount, getMilestoneDisplayTarget } from './currency';
import { getConvertedAmount, safePercentage } from './formatters';
import { sanitizePlainText } from './sanitize';

export interface SummarizedCategoryTotal {
  category: string;
  spent: number;
  limit: number;
  percentUsed: number;
}

export interface SummarizedWeeklyTrend {
  weekLabel: string;
  spent: number;
}

export interface SummarizedAIDataset {
  currency: Currency;
  monthlyIncome: number;
  monthlySpent: number;
  savingsRate: number;
  topExpenseCategory: string;
  exceededCategories: string[];
  categoryTotals: SummarizedCategoryTotal[];
  weeklyTrend: SummarizedWeeklyTrend[];
  trendDirection: 'increasing' | 'decreasing' | 'stable';
  milestoneTargets: Array<{
    title: string;
    targetYears: number;
    targetAmount: number;
  }>;
}

/**
 * Aggregates raw transactions locally in the browser into a strictly summarized dataset.
 * Never includes raw transactions, merchant descriptions, notes, or bank account numbers.
 */
export function buildSummarizedAIDataset(params: {
  currency: Currency;
  transactions: Transaction[];
  categoryLimits: CategoryLimit[];
  lifeMilestones?: LifeMilestone[];
  monthlyIncomeFallback?: number;
  usdToInrRate?: number;
  referenceDate?: Date;
}): SummarizedAIDataset {
  const {
    currency,
    transactions,
    categoryLimits,
    lifeMilestones = [],
    monthlyIncomeFallback = 0,
    usdToInrRate = 85,
    referenceDate = new Date(),
  } = params;

  const currentYearMonth = `${referenceDate.getFullYear()}-${String(
    referenceDate.getMonth() + 1
  ).padStart(2, '0')}`;

  const monthTxs = transactions.filter((t) => t.date.startsWith(currentYearMonth));

  const recordedIncome = monthTxs
    .filter((t) => t.type === 'income')
    .reduce((sum, t) => sum + getConvertedAmount(t, currency, usdToInrRate), 0);

  const monthlyIncome =
    recordedIncome > 0
      ? Math.round(recordedIncome)
      : monthlyIncomeFallback > 0
      ? Math.round(monthlyIncomeFallback)
      : 0;

  const expenseTxs = monthTxs.filter((t) => t.type === 'expense');
  const monthlySpent = Math.round(
    expenseTxs.reduce((sum, t) => sum + getConvertedAmount(t, currency, usdToInrRate), 0)
  );

  const savingsRate =
    monthlyIncome > 0
      ? Math.max(0, Math.round(((monthlyIncome - monthlySpent) / monthlyIncome) * 100))
      : 0;

  const categoryTotals: SummarizedCategoryTotal[] = categoryLimits
    .map((cl) => {
      const limit = getCategoryLimitDisplayAmount(cl, currency, usdToInrRate);
      const spent = Math.round(
        expenseTxs
          .filter((t) => t.category === cl.category)
          .reduce((sum, t) => sum + getConvertedAmount(t, currency, usdToInrRate), 0)
      );
      return {
        category: cl.category,
        spent,
        limit: Math.round(limit),
        percentUsed: Math.round(safePercentage(spent, limit)),
      };
    })
    .filter((item) => item.spent > 0 || item.limit > 0)
    .sort((a, b) => b.spent - a.spent);

  const exceededCategories = categoryTotals
    .filter((c) => c.limit > 0 && c.spent > c.limit)
    .map((c) => c.category);

  const topExpenseCategory =
    categoryTotals.find((c) => c.spent > 0)?.category || 'General';

  // Aggregate weekly spending buckets (Week 1..Week 4+) without exposing individual rows
  const weekBuckets = [0, 0, 0, 0];
  for (const tx of expenseTxs) {
    const day = Number.parseInt(tx.date.slice(8, 10), 10);
    if (!Number.isFinite(day)) continue;
    const bucketIdx = Math.min(3, Math.max(0, Math.floor((day - 1) / 7)));
    weekBuckets[bucketIdx] += getConvertedAmount(tx, currency, usdToInrRate);
  }

  const weeklyTrend: SummarizedWeeklyTrend[] = weekBuckets.map((val, idx) => ({
    weekLabel: `Week ${idx + 1}`,
    spent: Math.round(val),
  }));

  const firstHalf = weekBuckets[0] + weekBuckets[1];
  const secondHalf = weekBuckets[2] + weekBuckets[3];
  let trendDirection: 'increasing' | 'decreasing' | 'stable' = 'stable';
  if (firstHalf > 0 && secondHalf > firstHalf * 1.15) {
    trendDirection = 'increasing';
  } else if (secondHalf > 0 && secondHalf < firstHalf * 0.85) {
    trendDirection = 'decreasing';
  }

  const milestoneTargets = lifeMilestones.slice(0, 8).map((m) => ({
    title: sanitizePlainText(m.title, 80),
    targetYears: m.targetYears,
    targetAmount: Math.round(getMilestoneDisplayTarget(m, currency, usdToInrRate)),
  }));

  return {
    currency,
    monthlyIncome,
    monthlySpent,
    savingsRate,
    topExpenseCategory,
    exceededCategories,
    categoryTotals,
    weeklyTrend,
    trendDirection,
    milestoneTargets,
  };
}

import { describe, it, expect } from 'vitest';
import { calculateMonthlySummaryMetrics } from './calculations';
import { safePercentage } from './formatters';
import { CategoryLimit, Transaction } from '../types';

const LIMITS: CategoryLimit[] = [
  {
    category: 'Groceries',
    limitINR: 10000,
    limitUSD: 117.65,
    baseLimitAmount: 10000,
    baseLimitCurrency: 'INR',
    color: '#16A34A',
    iconName: 'ShoppingBasket',
    emoji: '',
    type: 'expense',
  },
  {
    category: 'Food & Dining',
    limitINR: 5000,
    limitUSD: 58.82,
    baseLimitAmount: 5000,
    baseLimitCurrency: 'INR',
    color: '#F97316',
    iconName: 'Utensils',
    emoji: '',
    type: 'expense',
  },
  {
    category: 'Salary',
    limitINR: 0,
    limitUSD: 0,
    color: '#059669',
    iconName: 'Briefcase',
    emoji: '',
    type: 'income',
  },
];

function makeTx(
  id: string,
  type: Transaction['type'],
  amountINR: number,
  category: string
): Transaction {
  return {
    id,
    title: `Test ${id}`,
    originalAmount: amountINR,
    originalCurrency: 'INR',
    amount: amountINR,
    amountINR,
    amountUSD: Math.round((amountINR / 85) * 100) / 100,
    category,
    type,
    date: '2026-11-10',
    source: 'manual',
  };
}

describe('Monthly Summary Calculations (Totals, Savings Rate, Budget %, Alerts)', () => {
  it('computes income, expense, transfer exclusion, net savings, and savings rate accurately', () => {
    const txs: Transaction[] = [
      makeTx('inc-1', 'income', 100000, 'Salary'),
      makeTx('exp-1', 'expense', 6000, 'Groceries'),
      makeTx('exp-2', 'expense', 2000, 'Food & Dining'),
      makeTx('tr-1', 'transfer', 25000, 'Other'), // Excluded from income & expense
    ];

    const summary = calculateMonthlySummaryMetrics({
      monthTransactions: txs,
      categoryLimits: LIMITS,
      currency: 'INR',
    });

    expect(summary.totalIncome).toBe(100000);
    expect(summary.totalExpense).toBe(8000);
    expect(summary.totalTransfer).toBe(25000);
    expect(summary.netSavings).toBe(92000);
    expect(summary.savingsRate).toBe(92);
    expect(summary.totalCategoryBudget).toBe(15000);
    expect(summary.overallBudgetPercentage).toBeCloseTo((8000 / 15000) * 100, 4);
    expect(summary.budgetHealthStatus).toBe('on_track');
    expect(summary.overBudgetAlerts).toHaveLength(0);
  });

  it('guards savings rate when totalIncome is 0 and handles deficit spending', () => {
    const txs: Transaction[] = [makeTx('exp-1', 'expense', 4000, 'Groceries')];
    const zeroIncSummary = calculateMonthlySummaryMetrics({
      monthTransactions: txs,
      categoryLimits: LIMITS,
      currency: 'INR',
    });
    expect(zeroIncSummary.netSavings).toBe(-4000);
    expect(zeroIncSummary.savingsRate).toBe(0);

    const deficitSummary = calculateMonthlySummaryMetrics({
      monthTransactions: [
        makeTx('inc-1', 'income', 2000, 'Salary'),
        makeTx('exp-2', 'expense', 3000, 'Groceries'),
      ],
      categoryLimits: LIMITS,
      currency: 'INR',
    });
    expect(deficitSummary.netSavings).toBe(-1000);
    expect(deficitSummary.savingsRate).toBe(-50);
  });

  it('evaluates near_limit, over_budget, custom category thresholds, and not_set_up states', () => {
    // 1. Not set up (zero limits)
    const noLimits = calculateMonthlySummaryMetrics({
      monthTransactions: [makeTx('exp-1', 'expense', 500, 'Groceries')],
      categoryLimits: [],
      currency: 'INR',
    });
    expect(noLimits.budgetHealthStatus).toBe('not_set_up');

    // 2. Near limit via custom per-category threshold (60% of 10,000 = 6,000)
    const nearLimit = calculateMonthlySummaryMetrics({
      monthTransactions: [makeTx('exp-2', 'expense', 6500, 'Groceries')],
      categoryLimits: LIMITS,
      currency: 'INR',
      alertThreshold: 85,
      categoryThresholds: { Groceries: 60 },
    });
    expect(nearLimit.budgetHealthStatus).toBe('near_limit');
    expect(nearLimit.nearLimitCount).toBe(1);
    expect(nearLimit.overBudgetAlerts[0].category).toBe('Groceries');
    expect(nearLimit.overBudgetAlerts[0].percentage).toBe(65);

    // 3. Over budget when category limit is exceeded
    const overBudget = calculateMonthlySummaryMetrics({
      monthTransactions: [makeTx('exp-3', 'expense', 6200, 'Food & Dining')],
      categoryLimits: LIMITS,
      currency: 'INR',
    });
    expect(overBudget.budgetHealthStatus).toBe('over_budget');
    expect(overBudget.exceededCategoriesCount).toBe(1);
    expect(overBudget.overBudgetAlerts[0].overAmount).toBe(1200);
    expect(overBudget.overBudgetAlerts[0].cappedPercentage).toBe(100);
  });

  it('computes safePercentage safely for edge inputs', () => {
    expect(safePercentage(50, 200)).toBe(25);
    expect(safePercentage(300, 200)).toBe(150);
    expect(safePercentage(300, 200, 100)).toBe(100);
    expect(safePercentage(-20, 100, 100)).toBe(0);
    expect(safePercentage(100, 0)).toBe(0);
    expect(safePercentage(Number.NaN, 100)).toBe(0);
    expect(safePercentage(100, Number.POSITIVE_INFINITY)).toBe(0);
  });
});

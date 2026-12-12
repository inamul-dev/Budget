import { describe, it, expect } from 'vitest';
import { calculateBudgetForecast, generateDueRecurringTransactions } from './forecast';
import { safePercentage } from './formatters';
import { CategoryLimit, ScheduledTransaction, Transaction } from '../types';

function makeDailyExpenses(
  yearMonth: string,
  days: number[],
  amountPerDayINR: number
): Transaction[] {
  return days.map((day, idx) => ({
    id: `tx-exp-${idx}`,
    title: `Daily Spend Day ${day}`,
    amount: amountPerDayINR,
    amountINR: amountPerDayINR,
    amountUSD: Math.round(amountPerDayINR / 85),
    category: 'Food & Dining',
    type: 'expense',
    date: `${yearMonth}-${String(day).padStart(2, '0')}`,
    source: 'manual',
  }));
}

const SAMPLE_LIMITS: CategoryLimit[] = [
  {
    category: 'Food & Dining',
    limitINR: 30000,
    limitUSD: 350,
    color: '#059669',
    iconName: 'Utensils',
    emoji: '',
  },
];

describe('Budget Forecast calculations', () => {
  it('computes burn rate, projected spending, and safe daily target with recurring bills included', () => {
    const incomeTx: Transaction = {
      id: 'tx-inc-1',
      title: 'Monthly Salary Credit',
      amount: 60000,
      amountINR: 60000,
      amountUSD: 706,
      category: 'Salary',
      type: 'income',
      date: '2026-11-01',
      source: 'statement_import',
    };
    const expenseTxs = makeDailyExpenses('2026-11', [1, 2, 3, 4, 5, 6, 7, 8], 1250);

    const scheduledBills: ScheduledTransaction[] = [
      {
        id: 'sched-rent',
        title: 'Apartment Rent',
        amountINR: 15000,
        amountUSD: 176,
        category: 'Rent',
        type: 'expense',
        dayOfMonth: 5,
        frequency: 'monthly',
        isActive: true,
      },
      {
        id: 'sched-wifi',
        title: 'Fiber Broadband',
        amountINR: 5000,
        amountUSD: 59,
        category: 'Bills & Utilities',
        type: 'expense',
        dayOfMonth: 20,
        frequency: 'monthly',
        isActive: true,
      },
    ];

    const result = calculateBudgetForecast({
      year: 2026,
      month: 10, // November
      monthTransactions: [incomeTx, ...expenseTxs],
      scheduledTransactions: scheduledBills,
      categoryLimits: SAMPLE_LIMITS,
      currency: 'INR',
      referenceDate: new Date(2026, 10, 10),
    });

    expect(result.hasEnoughData).toBe(true);
    expect(result.daysElapsed).toBe(10);
    expect(result.daysRemaining).toBe(20);
    expect(result.actualExpenseToDate).toBe(10000);
    expect(result.dailyBurnRate).toBe(1000);
    expect(result.upcomingScheduledExpenses).toBe(20000);
    expect(result.projectedTotalExpenses).toBe(50000);
    expect(result.projectedEndingBalance).toBe(10000);
    expect(result.balanceStatusLabel).toBe('Surplus');
    expect(result.safeDailySpend).toBe(1500);
  });

  it('labels an exact zero ending balance as Break-even and negative balance as Deficit Risk', () => {
    const incomeTx: Transaction = {
      id: 'tx-inc-be',
      title: 'Freelance Payout',
      amount: 40000,
      amountINR: 40000,
      amountUSD: 470,
      category: 'Freelance',
      type: 'income',
      date: '2026-11-01',
      source: 'manual',
    };
    const expenseTxs = makeDailyExpenses('2026-11', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 1000);
    const bills: ScheduledTransaction[] = [
      {
        id: 'sched-be',
        title: 'Insurance Premium',
        amountINR: 10000,
        amountUSD: 118,
        category: 'Insurance',
        type: 'expense',
        dayOfMonth: 25,
        frequency: 'monthly',
        isActive: true,
      },
    ];

    const breakEven = calculateBudgetForecast({
      year: 2026,
      month: 10,
      monthTransactions: [incomeTx, ...expenseTxs],
      scheduledTransactions: bills,
      categoryLimits: SAMPLE_LIMITS,
      currency: 'INR',
      referenceDate: new Date(2026, 10, 10),
    });

    expect(breakEven.projectedTotalExpenses).toBe(40000);
    expect(breakEven.projectedEndingBalance).toBe(0);
    expect(breakEven.balanceStatus).toBe('break-even');
    expect(breakEven.balanceStatusLabel).toBe('Break-even');

    const deficit = calculateBudgetForecast({
      year: 2026,
      month: 10,
      monthTransactions: expenseTxs,
      scheduledTransactions: bills,
      categoryLimits: SAMPLE_LIMITS,
      currency: 'INR',
      referenceDate: new Date(2026, 10, 10),
    });
    expect(deficit.projectedEndingBalance).toBe(-40000);
    expect(deficit.balanceStatus).toBe('deficit');
    expect(deficit.balanceStatusLabel).toBe('Deficit Risk');
    expect(deficit.safeDailySpend).toBe(0);
  });

  it('does not double-count a recurring bill already recorded in monthTransactions', () => {
    const rentTx: Transaction = {
      id: 'tx-rent-logged',
      title: 'Apartment Rent / Maintenance',
      amount: 20000,
      amountINR: 20000,
      amountUSD: 235,
      category: 'Rent',
      type: 'expense',
      date: '2026-11-05',
      source: 'statement_import',
    };
    const otherExpenses = makeDailyExpenses('2026-11', [1, 2, 3, 4, 6, 7, 8], 1000);
    const scheduledBills: ScheduledTransaction[] = [
      {
        id: 'sched-rent-dup',
        title: 'Apartment Rent / Maintenance',
        amountINR: 20000,
        amountUSD: 235,
        category: 'Rent',
        type: 'expense',
        dayOfMonth: 5,
        frequency: 'monthly',
        isActive: true,
      },
      {
        id: 'sched-power',
        title: 'Electricity Bill',
        amountINR: 3000,
        amountUSD: 35,
        category: 'Bills & Utilities',
        type: 'expense',
        dayOfMonth: 28,
        frequency: 'monthly',
        isActive: true,
      },
    ];

    const result = calculateBudgetForecast({
      year: 2026,
      month: 10,
      monthTransactions: [rentTx, ...otherExpenses],
      scheduledTransactions: scheduledBills,
      categoryLimits: SAMPLE_LIMITS,
      currency: 'INR',
      referenceDate: new Date(2026, 10, 10),
    });

    expect(result.upcomingScheduledExpenses).toBe(3000);
    expect(result.upcomingScheduledList).toHaveLength(1);
    expect(result.upcomingScheduledList[0].item.title).toBe('Electricity Bill');
  });

  it('flags fewer than 7 days of history with flat placeholder and handles past/future months', () => {
    const shortHistory = makeDailyExpenses('2026-11', [1, 2, 3], 500);

    const shortResult = calculateBudgetForecast({
      year: 2026,
      month: 10,
      monthTransactions: shortHistory,
      scheduledTransactions: [],
      categoryLimits: SAMPLE_LIMITS,
      currency: 'INR',
      referenceDate: new Date(2026, 10, 10),
    });

    expect(shortResult.hasEnoughData).toBe(false);
    expect(shortResult.historyDaysCount).toBe(3);
    expect(shortResult.yAxisDomain).toEqual([-1000, 1000]);
    expect(
      shortResult.trajectoryData.every(
        (pt) => (pt.actualBalance ?? 0) === 0 && (pt.projectedBalance ?? 0) === 0
      )
    ).toBe(true);

    // Past month check
    const pastExpenses = makeDailyExpenses('2026-09', [1, 2, 3, 4, 5, 6, 7], 500);
    const pastResult = calculateBudgetForecast({
      year: 2026,
      month: 8,
      monthTransactions: pastExpenses,
      scheduledTransactions: [],
      categoryLimits: SAMPLE_LIMITS,
      currency: 'INR',
      referenceDate: new Date(2026, 10, 10),
    });
    expect(pastResult.isPastMonth).toBe(true);
    expect(pastResult.daysRemaining).toBe(0);
  });

  it('guards against division by zero on final day of month and supports weekly/yearly auto-generation', () => {
    const expenseTxs = makeDailyExpenses('2026-11', [1, 2, 3, 4, 5, 6, 7, 8], 1000);
    const result = calculateBudgetForecast({
      year: 2026,
      month: 10,
      monthTransactions: expenseTxs,
      scheduledTransactions: [],
      categoryLimits: [],
      currency: 'INR',
      referenceDate: new Date(2026, 10, 30),
    });

    expect(result.daysRemaining).toBe(0);
    expect(result.safeDailySpend).toBe(0);
    expect(Number.isFinite(result.dailyBurnRate)).toBe(true);
    expect(safePercentage(500, 0)).toBe(0);
    expect(safePercentage(50, 200)).toBe(25);

    const weeklyAndYearly: ScheduledTransaction[] = [
      {
        id: 'sched-weekly',
        title: 'Weekly Commute',
        amountINR: 500,
        amountUSD: 6,
        category: 'Transportation',
        type: 'expense',
        dayOfMonth: 1,
        frequency: 'weekly',
        isActive: true,
      },
      {
        id: 'sched-yearly',
        title: 'Annual Domain Renewal',
        amountINR: 2000,
        amountUSD: 24,
        category: 'Subscriptions',
        type: 'expense',
        dayOfMonth: 5,
        frequency: 'yearly',
        isActive: true,
      },
      {
        id: 'sched-inc-upcoming',
        title: 'Mid-Month Consulting Stipend',
        amountINR: 12000,
        amountUSD: 141,
        category: 'Freelance',
        type: 'income',
        dayOfMonth: 25,
        frequency: 'monthly',
        isActive: true,
      },
      {
        id: 'sched-inc-overdue',
        title: 'Dividend Payout',
        amountINR: 3000,
        amountUSD: 35,
        category: 'Interest',
        type: 'income',
        dayOfMonth: 2,
        frequency: 'monthly',
        isActive: true,
      },
    ];
    const generated = generateDueRecurringTransactions({
      scheduledTransactions: weeklyAndYearly,
      existingTransactions: [],
      currentDate: new Date(2026, 0, 10),
    });
    expect(generated.generatedTransactions).toHaveLength(3);

    // Forecast with weekly, yearly, and income scheduled entries
    const mixedForecast = calculateBudgetForecast({
      year: 2026,
      month: 10,
      monthTransactions: expenseTxs,
      scheduledTransactions: weeklyAndYearly,
      categoryLimits: SAMPLE_LIMITS,
      currency: 'INR',
      referenceDate: new Date(2026, 10, 10),
    });
    expect(mixedForecast.upcomingScheduledIncome).toBe(15000);
    expect(mixedForecast.upcomingScheduledExpenses).toBeGreaterThan(2000);
  });
});

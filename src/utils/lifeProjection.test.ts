import { describe, it, expect } from 'vitest';
import { computeLifeRoadmapProjection, computeYearlySummary } from './lifeProjection';
import { LifeAssumptions, LifeBaseline, LifeMilestone, ScheduledTransaction, Transaction } from '../types';

function makeTx(
  id: string,
  date: string,
  type: Transaction['type'],
  amountINR: number,
  category = 'Other'
): Transaction {
  return {
    id,
    title: id,
    originalAmount: amountINR,
    originalCurrency: 'INR',
    amount: amountINR,
    amountINR,
    amountUSD: Math.round((amountINR / 85) * 100) / 100,
    category,
    type,
    date,
    source: 'manual',
  };
}

describe('Yearly Aggregation & Life Roadmap Projection Engine', () => {
  it('aggregates 12 monthly buckets, excludes transfers from savings, and computes active-month averages', () => {
    const txs: Transaction[] = [
      makeTx('jan-inc', '2026-01-01', 'income', 100000, 'Salary'),
      makeTx('jan-exp', '2026-01-15', 'expense', 40000, 'Rent'),
      makeTx('feb-inc', '2026-02-01', 'income', 100000, 'Salary'),
      makeTx('feb-exp', '2026-02-15', 'expense', 60000, 'Rent'),
      makeTx('feb-tr', '2026-02-20', 'transfer', 20000, 'Other'),
      makeTx('prev-yr', '2025-12-01', 'income', 999999, 'Salary'),
    ];

    const yearly = computeYearlySummary({
      transactions: txs,
      year: 2026,
      currency: 'INR',
    });

    expect(yearly.activeMonthsCount).toBe(2);
    expect(yearly.totalIncome).toBe(200000);
    expect(yearly.totalExpenses).toBe(100000);
    expect(yearly.totalTransfers).toBe(20000);
    expect(yearly.netSavings).toBe(100000);
    expect(yearly.savingsRatePercent).toBe(50);
    expect(yearly.avgMonthlyIncome).toBe(100000);
    expect(yearly.avgMonthlyExpenses).toBe(50000);
    expect(yearly.avgMonthlySavings).toBe(50000);
    expect(yearly.monthlyBuckets[0].savings).toBe(60000);
    expect(yearly.monthlyBuckets[1].transfer).toBe(20000);
  });

  it('projects net worth with inflation and investment return across 1..60 years and computes 5/10/20 snapshots', () => {
    const txs: Transaction[] = [
      makeTx('m1-inc', '2026-01-01', 'income', 100000, 'Salary'),
      makeTx('m1-exp', '2026-01-15', 'expense', 50000, 'Rent'),
    ];
    const baseline: LifeBaseline = {
      incomeINR: 80000,
      incomeUSD: 941,
      expenseINR: 40000,
      expenseUSD: 471,
    };
    const assumptions: LifeAssumptions = {
      horizonYears: 20,
      investmentReturnRate: 10,
      inflationRate: 5,
      startingNetWorthINR: 500000,
      startingNetWorthUSD: 5882.35,
      startingNetWorthBaseCurrency: 'INR',
      useYearlyAverageBaseline: true,
    };
    const milestones: LifeMilestone[] = [
      {
        id: 'ms-achieved',
        title: 'Starter Fund',
        targetYears: 1,
        targetAmountINR: 300000,
        targetAmountUSD: 3529,
        originalTargetAmount: 300000,
        originalTargetCurrency: 'INR',
        category: 'Safety',
        emoji: 'ShieldCheck',
      },
      {
        id: 'ms-ontrack',
        title: 'Home Down Payment',
        targetYears: 5,
        targetAmountINR: 3000000,
        targetAmountUSD: 35294,
        originalTargetAmount: 3000000,
        originalTargetCurrency: 'INR',
        category: 'Real Estate',
        emoji: 'Home',
      },
      {
        id: 'ms-shortfall',
        title: 'Ultra High Target',
        targetYears: 2,
        targetAmountINR: 500000000,
        targetAmountUSD: 5882353,
        originalTargetAmount: 500000000,
        originalTargetCurrency: 'INR',
        category: 'Freedom',
        emoji: 'Compass',
      },
    ];

    const roadmap = computeLifeRoadmapProjection({
      transactions: txs,
      baseline,
      assumptions,
      milestones,
      currency: 'INR',
      referenceYear: 2026,
    });

    expect(roadmap.sourceLabel).toBe('Yearly Transaction Averages');
    expect(roadmap.monthlyIncomeUsed).toBe(100000);
    expect(roadmap.monthlyExpenseUsed).toBe(50000);
    expect(roadmap.savingsRatePercent).toBe(50);
    expect(roadmap.series).toHaveLength(21); // Year 0 .. Year 20
    expect(roadmap.snapshots.map((s) => s.yearOffset)).toEqual([5, 10, 20]);
    expect(roadmap.snapshots[0].nominalNetWorth).toBeGreaterThan(roadmap.snapshots[0].realNetWorth);
    expect(roadmap.milestoneStatuses[0].status).toBe('achieved');
    expect(roadmap.milestoneStatuses[1].status).toBe('on_track');
    expect(roadmap.milestoneStatuses[2].status).toBe('shortfall');
    expect(roadmap.milestoneStatuses[2].estimatedYearReached).toBeNull();
  });

  it('uses Profile & Recurring Baseline when transaction history is empty or yearly toggle is off', () => {
    const scheduled: ScheduledTransaction[] = [
      {
        id: 'sched-rent',
        title: 'Rent',
        amountINR: 30000,
        amountUSD: 352.94,
        category: 'Rent',
        type: 'expense',
        dayOfMonth: 5,
        frequency: 'monthly',
        isActive: true,
      },
    ];

    const roadmap = computeLifeRoadmapProjection({
      transactions: [],
      scheduledTransactions: scheduled,
      profileMonthlyIncome: 90000,
      profileMonthlyIncomeCurrency: 'INR',
      baseline: { incomeINR: 0, incomeUSD: 0, expenseINR: 10000, expenseUSD: 117 },
      assumptions: {
        horizonYears: 100, // should clamp to 60
        investmentReturnRate: 8,
        inflationRate: 4,
        startingNetWorthINR: 0,
        startingNetWorthUSD: 0,
        useYearlyAverageBaseline: false,
      },
      milestones: [],
      currency: 'INR',
      referenceYear: 2026,
    });

    expect(roadmap.horizonYears).toBe(60);
    expect(roadmap.sourceLabel).toBe('Profile & Recurring Baseline');
    expect(roadmap.monthlyIncomeUsed).toBe(90000);
    expect(roadmap.monthlyExpenseUsed).toBe(30000); // max(10000, 30000 recurring)
    expect(roadmap.monthlySavings).toBe(60000);
  });
});

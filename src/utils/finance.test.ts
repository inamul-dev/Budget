import { describe, it, expect } from 'vitest';
import {
  compute503020CategoryLimits,
  DEFAULT_CATEGORY_LIMITS,
} from '../data/initialData';
import {
  formatCurrency,
  inferCategoryFromText,
  inferPaymentMethodFromText,
  inspectCSVColumns,
  isDuplicateTransaction,
  parseCSVWithMapping,
} from './formatters';
import { generateDueRecurringTransactions } from './forecast';
import { ScheduledTransaction, Transaction } from '../types';

describe('50/30/20 Onboarding Budget Engine', () => {
  it('distributes monthly income cleanly across Needs (50%), Wants (30%), Savings (20%)', () => {
    const limits = compute503020CategoryLimits({
      monthlyIncome: 100000,
      currency: 'INR',
    });

    const sumByGroup = { needs: 0, wants: 0, savings: 0 };
    limits.forEach((cl) => {
      if (cl.limitINR > 0 && cl.group503020) {
        sumByGroup[cl.group503020] += cl.limitINR;
      }
    });

    expect(Math.abs(sumByGroup.needs - 50000)).toBeLessThanOrEqual(500);
    expect(Math.abs(sumByGroup.wants - 30000)).toBeLessThanOrEqual(500);
    expect(Math.abs(sumByGroup.savings - 20000)).toBeLessThanOrEqual(500);
    expect(limits.find((c) => c.category === 'SIP & Investments')?.limitINR).toBe(20000);
  });

  it('includes Indian expense categories in defaults', () => {
    const names = new Set(DEFAULT_CATEGORY_LIMITS.map((c) => c.category));
    for (const expected of [
      'Groceries',
      'EMI & Loans',
      'Insurance',
      'SIP & Investments',
      'Subscriptions',
      'Rent',
      'UPI Transfers',
      'Food & Dining',
    ]) {
      expect(names.has(expected)).toBe(true);
    }
  });
});

describe('Indian Lakh/Crore & USD Locale Formatting', () => {
  it('formats INR in lakh/crore grouping (₹1,00,000 / ₹1,25,00,000) and USD in US style', () => {
    expect(formatCurrency(100000, 'INR')).toBe('₹1,00,000');
    expect(formatCurrency(12500000, 'INR')).toBe('₹1,25,00,000');
    expect(formatCurrency(1250.5, 'USD')).toBe('$1,250.50');
  });
});

describe('Indian Expense, Income & Payment Method Inference', () => {
  it('infers Indian categories and income types accurately', () => {
    expect(inferCategoryFromText('BigBasket weekly groceries', 'expense')).toBe('Groceries');
    expect(inferCategoryFromText('Home Loan EMI HDFC', 'expense')).toBe('EMI & Loans');
    expect(inferCategoryFromText('Nifty 50 SIP Groww', 'expense')).toBe('SIP & Investments');
    expect(inferCategoryFromText('LIC Term Insurance Premium', 'expense')).toBe('Insurance');
    expect(inferCategoryFromText('Netflix Monthly Subscription', 'expense')).toBe('Subscriptions');
    expect(inferCategoryFromText('Client Freelance Invoice', 'income')).toBe('Freelance');
    expect(inferCategoryFromText('Quarterly FD Interest', 'income')).toBe('Interest');
    expect(inferPaymentMethodFromText('Paid via GPay UPI @okicici')).toBe('UPI');
    expect(inferPaymentMethodFromText('HDFC Visa Credit Card POS')).toBe('Credit Card');
  });
});

describe('CSV Column Mapping & Duplicate Detection', () => {
  it('inspects arbitrary CSV columns and parses rows via user mapping', () => {
    const csv = [
      'TxnDate,Particulars,Amt,Mode,Kind,Note',
      '2026-11-05,BigBasket Fresh,2450,UPI,Expense,Weekly fruits',
      '2026-11-06,Acme Consulting Invoice,45000,Bank Transfer,Income,November retainer',
    ].join('\n');

    const inspection = inspectCSVColumns(csv);
    expect(inspection.headers).toHaveLength(6);

    const parsed = parseCSVWithMapping({
      rawRows: inspection.rawRows,
      mapping: {
        dateCol: 0,
        titleCol: 1,
        amountCol: 2,
        paymentMethodCol: 3,
        typeCol: 4,
        notesCol: 5,
        debitCol: -1,
        creditCol: -1,
        categoryCol: -1,
        currencyCol: -1,
      },
      defaultCurrency: 'INR',
      usdToInrRate: 85,
    });

    expect(parsed).toHaveLength(2);
    expect(parsed[0].category).toBe('Groceries');
    expect(parsed[0].paymentMethod).toBe('UPI');
    expect(parsed[1].type).toBe('income');
    expect(parsed[1].category).toBe('Freelance');

    const existing: Transaction[] = [
      {
        ...parsed[0],
        id: 'existing-1',
      },
    ];
    expect(isDuplicateTransaction(parsed[0], existing)).toBe(true);
    expect(isDuplicateTransaction(parsed[1], existing)).toBe(false);
  });
});

describe('Recurring Transaction Auto-Generation Idempotency', () => {
  it('generates due recurring transactions once per period without creating duplicates', () => {
    const schedule: ScheduledTransaction[] = [
      {
        id: 'sched-1',
        title: 'Apartment Rent',
        amountINR: 25000,
        amountUSD: 294,
        category: 'Rent',
        type: 'expense',
        dayOfMonth: 5,
        frequency: 'monthly',
        paymentMethod: 'Auto-Debit',
        isActive: true,
      },
    ];

    const firstRun = generateDueRecurringTransactions({
      scheduledTransactions: schedule,
      existingTransactions: [],
      currentDate: new Date(2026, 10, 10),
    });
    expect(firstRun.generatedTransactions).toHaveLength(1);
    expect(firstRun.generatedTransactions[0].source).toBe('recurring_auto');
    expect(firstRun.updatedScheduled[0].lastGeneratedPeriod).toBe('2026-11');

    const secondRun = generateDueRecurringTransactions({
      scheduledTransactions: firstRun.updatedScheduled,
      existingTransactions: firstRun.generatedTransactions,
      currentDate: new Date(2026, 10, 15),
    });
    expect(secondRun.generatedTransactions).toHaveLength(0);
  });
});

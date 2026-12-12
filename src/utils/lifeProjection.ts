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
  getMilestoneDisplayTarget,
  getTransactionDisplayAmount,
} from './currency';

export interface YearlyAggregationResult {
  year: number;
  activeMonthsCount: number;
  totalIncome: number;
  totalExpenses: number;
  totalTransfers: number;
  netSavings: number;
  avgMonthlyIncome: number;
  avgMonthlyExpenses: number;
  avgMonthlySavings: number;
  savingsRatePercent: number;
  monthlyBuckets: Array<{
    monthIndex: number;
    label: string;
    income: number;
    expense: number;
    transfer: number;
    savings: number;
  }>;
}

const MONTH_SHORT_LABELS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

/**
 * Computes Yearly breakdown & monthly averages strictly from the unified transaction store.
 */
export function computeYearlySummary(params: {
  transactions: Transaction[];
  year: number;
  currency: Currency;
  usdToInrRate?: number;
}): YearlyAggregationResult {
  const { transactions, year, currency, usdToInrRate = DEFAULT_USD_TO_INR_RATE } = params;
  const yearPrefix = `${year}-`;

  const buckets = MONTH_SHORT_LABELS.map((label, idx) => ({
    monthIndex: idx,
    label,
    income: 0,
    expense: 0,
    transfer: 0,
    savings: 0,
  }));

  const yearTxs = transactions.filter((t) => t.date.startsWith(yearPrefix));
  const activeMonthSet = new Set<number>();

  for (const tx of yearTxs) {
    const monthPart = Number.parseInt(tx.date.slice(5, 7), 10);
    if (!Number.isFinite(monthPart) || monthPart < 1 || monthPart > 12) continue;
    const mIdx = monthPart - 1;
    activeMonthSet.add(mIdx);
    const amt = getTransactionDisplayAmount(tx, currency, usdToInrRate);
    if (tx.type === 'income') {
      buckets[mIdx].income += amt;
    } else if (tx.type === 'expense') {
      buckets[mIdx].expense += amt;
    } else if (tx.type === 'transfer') {
      buckets[mIdx].transfer += amt;
    }
  }

  let totalIncome = 0;
  let totalExpenses = 0;
  let totalTransfers = 0;

  for (const b of buckets) {
    b.savings = b.income - b.expense;
    totalIncome += b.income;
    totalExpenses += b.expense;
    totalTransfers += b.transfer;
  }

  const activeMonthsCount = activeMonthSet.size;
  const divisor = Math.max(1, activeMonthsCount);
  const avgMonthlyIncome = activeMonthsCount > 0 ? totalIncome / divisor : 0;
  const avgMonthlyExpenses = activeMonthsCount > 0 ? totalExpenses / divisor : 0;
  const avgMonthlySavings = avgMonthlyIncome - avgMonthlyExpenses;
  const netSavings = totalIncome - totalExpenses;
  const savingsRatePercent =
    totalIncome > 0 ? Math.round(((totalIncome - totalExpenses) / totalIncome) * 100) : 0;

  return {
    year,
    activeMonthsCount,
    totalIncome,
    totalExpenses,
    totalTransfers,
    netSavings,
    avgMonthlyIncome,
    avgMonthlyExpenses,
    avgMonthlySavings,
    savingsRatePercent,
    monthlyBuckets: buckets,
  };
}

export interface LifeProjectionYearPoint {
  yearOffset: number; // 0 .. horizonYears
  calendarYear: number;
  annualIncome: number;
  annualExpense: number;
  annualContribution: number;
  nominalNetWorth: number;
  realNetWorth: number; // Inflation-adjusted purchasing power in today's currency
}

export interface LifeSnapshot {
  yearOffset: 5 | 10 | 20;
  calendarYear: number;
  nominalNetWorth: number;
  realNetWorth: number;
  annualExpenseAtYear: number;
  milestonesReachedCount: number;
}

export interface MilestoneProjectionStatus {
  milestone: LifeMilestone;
  targetToday: number;
  inflationAdjustedTarget: number;
  projectedNominalAtTargetYear: number;
  estimatedYearReached: number | null;
  status: 'achieved' | 'on_track' | 'shortfall';
}

export interface LifeRoadmapProjection {
  horizonYears: number;
  monthlyIncomeUsed: number;
  monthlyExpenseUsed: number;
  monthlyRecurringExpenses: number;
  monthlySavings: number;
  savingsRatePercent: number;
  startingNetWorth: number;
  investmentReturnRate: number;
  inflationRate: number;
  sourceLabel: 'Yearly Transaction Averages' | 'Profile & Recurring Baseline';
  series: LifeProjectionYearPoint[];
  snapshots: LifeSnapshot[]; // Year 5, 10, 20
  finalNominalNetWorth: number;
  finalRealNetWorth: number;
  milestoneStatuses: MilestoneProjectionStatus[];
}

export function computeLifeRoadmapProjection(params: {
  transactions: Transaction[];
  scheduledTransactions?: ScheduledTransaction[];
  profileMonthlyIncome?: number;
  profileMonthlyIncomeCurrency?: Currency;
  baseline: LifeBaseline;
  assumptions: LifeAssumptions;
  milestones: LifeMilestone[];
  currency: Currency;
  usdToInrRate?: number;
  referenceYear?: number;
}): LifeRoadmapProjection {
  const {
    transactions,
    scheduledTransactions = [],
    profileMonthlyIncome,
    profileMonthlyIncomeCurrency = 'INR',
    baseline,
    assumptions,
    milestones,
    currency,
    usdToInrRate = DEFAULT_USD_TO_INR_RATE,
    referenceYear = new Date().getFullYear(),
  } = params;

  const horizonYears = Math.min(60, Math.max(1, Math.round(assumptions.horizonYears || 30)));
  const r = Math.min(25, Math.max(0, Number(assumptions.investmentReturnRate) || 0)) / 100;
  const inf = Math.min(20, Math.max(0, Number(assumptions.inflationRate) || 0)) / 100;

  const yearlySummary = computeYearlySummary({
    transactions,
    year: referenceYear,
    currency,
    usdToInrRate,
  });

  // Compute recurring monthly expenses from active scheduled transactions
  const monthlyRecurringExpenses = scheduledTransactions
    .filter((st) => st.isActive && st.type === 'expense')
    .reduce(
      (sum, st) => sum + (currency === 'INR' ? st.amountINR : st.amountUSD),
      0
    );

  const profileIncomeConverted =
    typeof profileMonthlyIncome === 'number' && profileMonthlyIncome > 0
      ? convertExactAmount(profileMonthlyIncome, profileMonthlyIncomeCurrency, currency, usdToInrRate)
      : 0;

  const fallbackIncome = currency === 'INR' ? baseline.incomeINR : baseline.incomeUSD;
  const fallbackExpense = currency === 'INR' ? baseline.expenseINR : baseline.expenseUSD;

  const useYearlyAverages =
    assumptions.useYearlyAverageBaseline !== false && yearlySummary.activeMonthsCount > 0;

  const monthlyIncomeUsed = useYearlyAverages
    ? yearlySummary.avgMonthlyIncome > 0
      ? yearlySummary.avgMonthlyIncome
      : profileIncomeConverted || fallbackIncome
    : profileIncomeConverted || fallbackIncome;

  const monthlyExpenseUsed = useYearlyAverages
    ? yearlySummary.avgMonthlyExpenses > 0
      ? Math.max(yearlySummary.avgMonthlyExpenses, monthlyRecurringExpenses)
      : Math.max(fallbackExpense, monthlyRecurringExpenses)
    : Math.max(fallbackExpense, monthlyRecurringExpenses);

  const sourceLabel =
    useYearlyAverages && (yearlySummary.avgMonthlyIncome > 0 || yearlySummary.avgMonthlyExpenses > 0)
      ? 'Yearly Transaction Averages'
      : 'Profile & Recurring Baseline';

  const monthlySavings = monthlyIncomeUsed - monthlyExpenseUsed;
  const savingsRatePercent =
    monthlyIncomeUsed > 0 ? Math.round((monthlySavings / monthlyIncomeUsed) * 100) : 0;

  const rawStart =
    assumptions.startingNetWorthBaseCurrency &&
    (assumptions.startingNetWorthINR !== undefined || assumptions.startingNetWorthUSD !== undefined)
      ? convertExactAmount(
          assumptions.startingNetWorthBaseCurrency === 'INR'
            ? assumptions.startingNetWorthINR || 0
            : assumptions.startingNetWorthUSD || 0,
          assumptions.startingNetWorthBaseCurrency,
          currency,
          usdToInrRate
        )
      : currency === 'INR'
      ? assumptions.startingNetWorthINR || 0
      : assumptions.startingNetWorthUSD || 0;

  const startingNetWorth = Math.max(0, Number.isFinite(rawStart) ? rawStart : 0);

  // Simulate full 60 years so 5, 10, 20-year snapshots and milestones are always accurate
  const maxSimYears = Math.max(horizonYears, 60);
  const fullSeries: LifeProjectionYearPoint[] = [];

  let nominalNW = startingNetWorth;
  let currAnnualIncome = monthlyIncomeUsed * 12;
  let currAnnualExpense = monthlyExpenseUsed * 12;

  fullSeries.push({
    yearOffset: 0,
    calendarYear: referenceYear,
    annualIncome: currAnnualIncome,
    annualExpense: currAnnualExpense,
    annualContribution: currAnnualIncome - currAnnualExpense,
    nominalNetWorth: nominalNW,
    realNetWorth: nominalNW,
  });

  for (let yr = 1; yr <= maxSimYears; yr++) {
    // Grow living costs (and baseline wages conservatively with inflation) each year
    currAnnualIncome = currAnnualIncome * (1 + inf);
    currAnnualExpense = currAnnualExpense * (1 + inf);
    const contribution = currAnnualIncome - currAnnualExpense;
    nominalNW = nominalNW * (1 + r) + contribution;
    const discountFactor = Math.pow(1 + inf, yr);
    const realNW = discountFactor > 0 ? nominalNW / discountFactor : nominalNW;

    fullSeries.push({
      yearOffset: yr,
      calendarYear: referenceYear + yr,
      annualIncome: Math.round(currAnnualIncome),
      annualExpense: Math.round(currAnnualExpense),
      annualContribution: Math.round(contribution),
      nominalNetWorth: Math.round(nominalNW),
      realNetWorth: Math.round(realNW),
    });
  }

  const series = fullSeries.slice(0, horizonYears + 1);

  const milestoneStatuses: MilestoneProjectionStatus[] = milestones.map((m) => {
    const targetToday = getMilestoneDisplayTarget(m, currency, usdToInrRate);
    const targetYearClamped = Math.min(60, Math.max(1, Math.round(m.targetYears)));
    const inflationAdjustedTarget = Math.round(
      targetToday * Math.pow(1 + inf, targetYearClamped)
    );
    const pointAtTarget = fullSeries[targetYearClamped];
    const projectedNominalAtTargetYear = pointAtTarget?.nominalNetWorth ?? 0;

    const reachedPoint = fullSeries.find(
      (pt) => pt.yearOffset >= 1 && pt.nominalNetWorth >= targetToday * Math.pow(1 + inf, pt.yearOffset)
    );

    const status: MilestoneProjectionStatus['status'] =
      startingNetWorth >= targetToday
        ? 'achieved'
        : projectedNominalAtTargetYear >= inflationAdjustedTarget
        ? 'on_track'
        : 'shortfall';

    return {
      milestone: m,
      targetToday: Math.round(targetToday),
      inflationAdjustedTarget,
      projectedNominalAtTargetYear,
      estimatedYearReached: reachedPoint ? reachedPoint.yearOffset : null,
      status,
    };
  });

  const snapshotYears: Array<5 | 10 | 20> = [5, 10, 20];
  const snapshots: LifeSnapshot[] = snapshotYears.map((yr) => {
    const pt = fullSeries[yr];
    const milestonesReachedCount = milestones.filter((m) => {
      const targetToday = getMilestoneDisplayTarget(m, currency, usdToInrRate);
      const targetAdjusted = targetToday * Math.pow(1 + inf, yr);
      return pt.nominalNetWorth >= targetAdjusted;
    }).length;

    return {
      yearOffset: yr,
      calendarYear: pt.calendarYear,
      nominalNetWorth: pt.nominalNetWorth,
      realNetWorth: pt.realNetWorth,
      annualExpenseAtYear: pt.annualExpense,
      milestonesReachedCount,
    };
  });

  const finalPt = series[series.length - 1] || fullSeries[0];

  return {
    horizonYears,
    monthlyIncomeUsed,
    monthlyExpenseUsed,
    monthlyRecurringExpenses,
    monthlySavings,
    savingsRatePercent,
    startingNetWorth,
    investmentReturnRate: Number((r * 100).toFixed(2)),
    inflationRate: Number((inf * 100).toFixed(2)),
    sourceLabel,
    series,
    snapshots,
    finalNominalNetWorth: finalPt.nominalNetWorth,
    finalRealNetWorth: finalPt.realNetWorth,
    milestoneStatuses,
  };
}

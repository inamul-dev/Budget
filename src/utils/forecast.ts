import { CategoryLimit, Currency, ScheduledTransaction, Transaction } from '../types';
import { buildTransactionAmounts, DEFAULT_USD_TO_INR_RATE } from './currency';
import { getConvertedAmount } from './formatters';

export interface ForecastTrajectoryPoint {
  day: number;
  actualBalance: number | null;
  projectedBalance: number | null;
  dailyExpense: number;
  scheduledNote: string | null;
}

export interface MonthlyScheduledBillEntry {
  day: number;
  item: ScheduledTransaction;
  amount: number;
  isAlreadyLogged: boolean;
}

export type ForecastBalanceStatus = 'surplus' | 'break-even' | 'deficit';

export interface ForecastResult {
  daysInMonth: number;
  activeDay: number;
  daysRemaining: number;
  daysElapsed: number;
  historyDaysCount: number;
  hasEnoughData: boolean;
  actualExpenseToDate: number;
  actualIncomeToDate: number;
  currentActualBalance: number;
  dailyBurnRate: number;
  safeDailySpend: number;
  upcomingScheduledExpenses: number;
  upcomingScheduledIncome: number;
  upcomingScheduledList: MonthlyScheduledBillEntry[];
  allMonthScheduledList: MonthlyScheduledBillEntry[];
  projectedTotalExpenses: number;
  projectedTotalIncome: number;
  projectedEndingBalance: number;
  balanceStatus: ForecastBalanceStatus;
  balanceStatusLabel: 'Surplus' | 'Break-even' | 'Deficit Risk';
  isSurplus: boolean;
  budgetVariance: number;
  isUnderBudget: boolean;
  trajectoryData: ForecastTrajectoryPoint[];
  yAxisDomain: [number, number];
  activeScheduledCount: number;
  isCurrentMonth: boolean;
  isPastMonth: boolean;
  isFutureMonth: boolean;
}

export interface ForecastInput {
  year: number;
  month: number; // 0-indexed (0 = Jan, 11 = Dec)
  monthTransactions: Transaction[];
  scheduledTransactions: ScheduledTransaction[];
  categoryLimits: CategoryLimit[];
  currency: Currency;
  usdToInrRate?: number;
  referenceDate?: Date;
}

const MIN_HISTORY_DAYS = 7;

function normalizeTokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !['monthly', 'bill', 'plan', 'credit', 'payment'].includes(w));
}

function getIsoWeekPeriod(date: Date): string {
  const temp = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = temp.getUTCDay() || 7;
  temp.setUTCDate(temp.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(temp.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((temp.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  return `${temp.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

/**
 * Computes monthly equivalent amount of a recurring schedule item for budget forecasting.
 */
function getMonthlyEquivalentAmount(st: ScheduledTransaction, currency: Currency): number {
  const base = currency === 'INR' ? st.amountINR : st.amountUSD;
  if (st.frequency === 'weekly') return base * 4.33;
  if (st.frequency === 'yearly') return base / 12;
  return base;
}

/**
 * Automatically creates due transactions for active recurring items on or before referenceDate
 * once per recurrence period (monthly YYYY-MM, weekly YYYY-W##, yearly YYYY), without duplicates.
 */
export function generateDueRecurringTransactions(params: {
  scheduledTransactions: ScheduledTransaction[];
  existingTransactions: Transaction[];
  currentDate?: Date;
  usdToInrRate?: number;
}): {
  generatedTransactions: Transaction[];
  updatedScheduled: ScheduledTransaction[];
} {
  const {
    scheduledTransactions,
    existingTransactions,
    currentDate = new Date(),
    usdToInrRate = DEFAULT_USD_TO_INR_RATE,
  } = params;

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const todayDay = currentDate.getDate();
  const monthStr = String(month + 1).padStart(2, '0');

  const generatedTransactions: Transaction[] = [];
  const updatedScheduled = scheduledTransactions.map((st) => {
    if (!st.isActive) return st;

    const freq = st.frequency || 'monthly';
    const clampedDay = Math.min(Math.max(Math.floor(st.dayOfMonth || 1), 1), daysInMonth);

    let periodKey = `${year}-${monthStr}`;
    let dueDateStr = `${year}-${monthStr}-${String(clampedDay).padStart(2, '0')}`;
    let isDueNow = todayDay >= clampedDay;

    if (freq === 'weekly') {
      periodKey = getIsoWeekPeriod(currentDate);
      const targetWeekday = clampedDay % 7; // 0..6
      const todayWeekday = currentDate.getDay();
      isDueNow = todayWeekday >= targetWeekday;
      const diff = todayWeekday - targetWeekday;
      const dueD = new Date(currentDate);
      dueD.setDate(currentDate.getDate() - Math.max(0, diff));
      dueDateStr = `${dueD.getFullYear()}-${String(dueD.getMonth() + 1).padStart(2, '0')}-${String(
        dueD.getDate()
      ).padStart(2, '0')}`;
    } else if (freq === 'yearly') {
      periodKey = `${year}`;
      // Trigger on January or matching due day in current month if dayOfMonth <= todayDay
      isDueNow = month === 0 && todayDay >= clampedDay;
      dueDateStr = `${year}-01-${String(clampedDay).padStart(2, '0')}`;
    }

    if (!isDueNow) return st;

    // Prevent duplicates via lastGeneratedPeriod OR existing ledger entries
    const alreadyExists =
      st.lastGeneratedPeriod === periodKey ||
      existingTransactions.some((tx) => {
        if (tx.recurringId === st.id && tx.recurringPeriod === periodKey) return true;
        if (
          freq === 'monthly' &&
          tx.date.startsWith(`${year}-${monthStr}`) &&
          tx.type === st.type &&
          tx.title.trim().toLowerCase() === st.title.trim().toLowerCase()
        ) {
          return true;
        }
        return false;
      });

    if (alreadyExists) {
      return st.lastGeneratedPeriod === periodKey
        ? st
        : { ...st, lastGeneratedPeriod: periodKey };
    }

    const amounts = buildTransactionAmounts(st.amountINR, 'INR', usdToInrRate);
    generatedTransactions.push({
      id: `tx-rec-${st.id}-${periodKey}`,
      title: st.title,
      ...amounts,
      amountUSD: st.amountUSD > 0 ? st.amountUSD : amounts.amountUSD,
      category: st.category,
      type: st.type,
      date: dueDateStr,
      source: 'recurring_auto',
      paymentMethod: st.paymentMethod || 'Auto-Debit',
      notes: st.notes || `Auto-generated (${freq} recurring)`,
      recurringId: st.id,
      recurringPeriod: periodKey,
    });

    return {
      ...st,
      lastGeneratedPeriod: periodKey,
    };
  });

  return { generatedTransactions, updatedScheduled };
}

function isScheduledItemAlreadyLogged(
  scheduled: ScheduledTransaction,
  monthTransactions: Transaction[]
): boolean {
  const schedLower = scheduled.title.trim().toLowerCase();
  const schedTokens = normalizeTokens(scheduled.title);

  return monthTransactions.some((tx) => {
    if (tx.recurringId && tx.recurringId === scheduled.id) return true;
    if (tx.type !== scheduled.type) return false;
    const txLower = tx.title.trim().toLowerCase();
    if (txLower === schedLower || txLower.includes(schedLower) || schedLower.includes(txLower)) {
      return true;
    }
    if (tx.category === scheduled.category && schedTokens.length > 0) {
      const txTokens = normalizeTokens(tx.title);
      return schedTokens.some((tok) => txTokens.includes(tok));
    }
    return false;
  });
}

export function calculateBudgetForecast({
  year,
  month,
  monthTransactions,
  scheduledTransactions,
  categoryLimits,
  currency,
  usdToInrRate = 85,
  referenceDate = new Date(),
}: ForecastInput): ForecastResult {
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const isCurrentMonth =
    year === referenceDate.getFullYear() && month === referenceDate.getMonth();
  const isPastMonth =
    year < referenceDate.getFullYear() ||
    (year === referenceDate.getFullYear() && month < referenceDate.getMonth());
  const isFutureMonth = !isCurrentMonth && !isPastMonth;

  const activeDay = isCurrentMonth
    ? Math.min(referenceDate.getDate(), daysInMonth)
    : isPastMonth
    ? daysInMonth
    : 0;

  const actualDaysMap: Record<number, { expense: number; income: number }> = {};
  for (let i = 1; i <= daysInMonth; i++) {
    actualDaysMap[i] = { expense: 0, income: 0 };
  }

  const distinctDates = new Set<string>();
  monthTransactions.forEach((t) => {
    const dayPart = t.date.split('-')[2];
    const day = parseInt(dayPart, 10);
    if (day >= 1 && day <= daysInMonth) {
      distinctDates.add(t.date.slice(0, 10));
      if (t.type === 'transfer') return;
      const amt = getConvertedAmount(t, currency, usdToInrRate);
      if (t.type === 'expense') {
        actualDaysMap[day].expense += amt;
      } else if (t.type === 'income') {
        actualDaysMap[day].income += amt;
      }
    }
  });

  const historyDaysCount = distinctDates.size;
  const hasEnoughData = historyDaysCount >= MIN_HISTORY_DAYS;

  let actualExpenseToDate = 0;
  let actualIncomeToDate = 0;
  for (let i = 1; i <= activeDay; i++) {
    actualExpenseToDate += actualDaysMap[i].expense;
    actualIncomeToDate += actualDaysMap[i].income;
  }

  const daysElapsed = isCurrentMonth
    ? Math.max(1, activeDay)
    : isPastMonth
    ? daysInMonth
    : 0;
  const daysRemaining = isCurrentMonth
    ? Math.max(0, daysInMonth - activeDay)
    : isFutureMonth
    ? daysInMonth
    : 0;

  const activeScheduled = scheduledTransactions.filter((st) => st.isActive);
  const scheduledDaysMap: Record<
    number,
    { expense: number; income: number; items: ScheduledTransaction[] }
  > = {};
  for (let i = 1; i <= daysInMonth; i++) {
    scheduledDaysMap[i] = { expense: 0, income: 0, items: [] };
  }

  const allMonthScheduledList: MonthlyScheduledBillEntry[] = [];
  const upcomingScheduledList: MonthlyScheduledBillEntry[] = [];
  let upcomingScheduledExpenses = 0;
  let upcomingScheduledIncome = 0;
  let overdueUnloggedExpense = 0;
  let overdueUnloggedIncome = 0;

  activeScheduled.forEach((st) => {
    const dueDay = Math.min(Math.max(Math.floor(st.dayOfMonth), 1), daysInMonth);
    const amt =
      st.frequency === 'monthly'
        ? currency === 'INR'
          ? st.amountINR
          : st.amountUSD
        : getMonthlyEquivalentAmount(st, currency);

    const isLogged =
      !isFutureMonth && dueDay <= activeDay && isScheduledItemAlreadyLogged(st, monthTransactions);

    allMonthScheduledList.push({
      day: dueDay,
      item: st,
      amount: Math.round(amt),
      isAlreadyLogged: isLogged,
    });

    if (!isPastMonth && !isLogged) {
      upcomingScheduledList.push({
        day: dueDay,
        item: st,
        amount: Math.round(amt),
        isAlreadyLogged: false,
      });

      if (st.type === 'expense') {
        upcomingScheduledExpenses += amt;
      } else {
        upcomingScheduledIncome += amt;
      }

      if (dueDay > activeDay) {
        if (st.type === 'expense') {
          scheduledDaysMap[dueDay].expense += amt;
        } else {
          scheduledDaysMap[dueDay].income += amt;
        }
        scheduledDaysMap[dueDay].items.push(st);
      } else {
        if (st.type === 'expense') {
          overdueUnloggedExpense += amt;
        } else {
          overdueUnloggedIncome += amt;
        }
        scheduledDaysMap[Math.min(activeDay + 1, daysInMonth)].items.push(st);
      }
    }
  });

  allMonthScheduledList.sort((a, b) => a.day - b.day);
  upcomingScheduledList.sort((a, b) => a.day - b.day);

  const totalCategoryBudget = categoryLimits.reduce(
    (sum, cl) => sum + (currency === 'INR' ? cl.limitINR : cl.limitUSD),
    0
  );

  const dailyBurnRate =
    daysElapsed > 0 && actualExpenseToDate > 0 ? actualExpenseToDate / daysElapsed : 0;

  const projectedDiscretionaryRemaining = dailyBurnRate * daysRemaining;
  const projectedTotalExpenses =
    actualExpenseToDate + upcomingScheduledExpenses + projectedDiscretionaryRemaining;
  const projectedTotalIncome = actualIncomeToDate + upcomingScheduledIncome;
  const projectedEndingBalance = projectedTotalIncome - projectedTotalExpenses;

  const safeDailySpend =
    daysRemaining > 0
      ? Math.max(
          0,
          (projectedTotalIncome - actualExpenseToDate - upcomingScheduledExpenses) / daysRemaining
        )
      : 0;

  const roundedEndingBalance = Math.round(projectedEndingBalance * 100) / 100;
  const isZeroBalance = Math.abs(roundedEndingBalance) < 0.01;
  const balanceStatus: ForecastBalanceStatus = isZeroBalance
    ? 'break-even'
    : roundedEndingBalance > 0
    ? 'surplus'
    : 'deficit';

  const balanceStatusLabel: 'Surplus' | 'Break-even' | 'Deficit Risk' =
    balanceStatus === 'break-even'
      ? 'Break-even'
      : balanceStatus === 'surplus'
      ? 'Surplus'
      : 'Deficit Risk';

  const trajectoryData: ForecastTrajectoryPoint[] = [];
  const defaultFlatHalfSpan = currency === 'INR' ? 1000 : 100;

  if (!hasEnoughData) {
    const cutoff = Math.max(activeDay, 1);
    for (let i = 1; i <= daysInMonth; i++) {
      const note = scheduledDaysMap[i].items.map((s) => s.title).join(', ');
      trajectoryData.push({
        day: i,
        actualBalance: i <= cutoff ? 0 : null,
        projectedBalance: i >= cutoff ? 0 : null,
        dailyExpense: 0,
        scheduledNote: note || null,
      });
    }

    return {
      daysInMonth,
      activeDay,
      daysRemaining,
      daysElapsed,
      historyDaysCount,
      hasEnoughData: false,
      actualExpenseToDate,
      actualIncomeToDate,
      currentActualBalance: actualIncomeToDate - actualExpenseToDate,
      dailyBurnRate: 0,
      safeDailySpend: 0,
      upcomingScheduledExpenses,
      upcomingScheduledIncome,
      upcomingScheduledList,
      allMonthScheduledList,
      projectedTotalExpenses,
      projectedTotalIncome,
      projectedEndingBalance: 0,
      balanceStatus: 'break-even',
      balanceStatusLabel: 'Break-even',
      isSurplus: true,
      budgetVariance: totalCategoryBudget > 0 ? totalCategoryBudget - projectedTotalExpenses : 0,
      isUnderBudget: totalCategoryBudget >= projectedTotalExpenses,
      trajectoryData,
      yAxisDomain: [-defaultFlatHalfSpan, defaultFlatHalfSpan],
      activeScheduledCount: activeScheduled.length,
      isCurrentMonth,
      isPastMonth,
      isFutureMonth,
    };
  }

  let runningActual = 0;
  let runningProjected = 0;
  let minBalance = 0;
  let maxBalance = 0;

  for (let i = 1; i <= daysInMonth; i++) {
    const actInc = actualDaysMap[i].income;
    const actExp = actualDaysMap[i].expense;
    const schedInc = scheduledDaysMap[i].income;
    const schedExp = scheduledDaysMap[i].expense;
    const note = scheduledDaysMap[i].items.map((s) => s.title).join(', ');

    if (i <= activeDay) {
      runningActual += actInc - actExp;
      runningProjected = runningActual;
      const rounded = Math.round(runningActual);
      minBalance = Math.min(minBalance, rounded);
      maxBalance = Math.max(maxBalance, rounded);

      trajectoryData.push({
        day: i,
        actualBalance: rounded,
        projectedBalance: i === activeDay ? rounded : null,
        dailyExpense: Math.round(actExp),
        scheduledNote: note || null,
      });
    } else {
      const extraOverdueInc = i === activeDay + 1 ? overdueUnloggedIncome : 0;
      const extraOverdueExp = i === activeDay + 1 ? overdueUnloggedExpense : 0;
      const dayExpense = schedExp + extraOverdueExp + dailyBurnRate;
      const dayIncome = schedInc + extraOverdueInc;
      runningProjected += dayIncome - dayExpense;
      const rounded = Math.round(runningProjected);
      minBalance = Math.min(minBalance, rounded);
      maxBalance = Math.max(maxBalance, rounded);

      trajectoryData.push({
        day: i,
        actualBalance: null,
        projectedBalance: rounded,
        dailyExpense: Math.round(dayExpense),
        scheduledNote: note || null,
      });
    }
  }

  let yAxisDomain: [number, number];
  if (maxBalance - minBalance < defaultFlatHalfSpan * 0.2) {
    const center = Math.round((maxBalance + minBalance) / 2);
    yAxisDomain = [center - defaultFlatHalfSpan, center + defaultFlatHalfSpan];
  } else {
    const pad = Math.max(Math.round((maxBalance - minBalance) * 0.12), 1);
    yAxisDomain = [minBalance - pad, maxBalance + pad];
  }

  const budgetVariance =
    totalCategoryBudget > 0 ? totalCategoryBudget - projectedTotalExpenses : 0;

  return {
    daysInMonth,
    activeDay,
    daysRemaining,
    daysElapsed,
    historyDaysCount,
    hasEnoughData,
    actualExpenseToDate,
    actualIncomeToDate,
    currentActualBalance: actualIncomeToDate - actualExpenseToDate,
    dailyBurnRate,
    safeDailySpend,
    upcomingScheduledExpenses,
    upcomingScheduledIncome,
    upcomingScheduledList,
    allMonthScheduledList,
    projectedTotalExpenses,
    projectedTotalIncome,
    projectedEndingBalance,
    balanceStatus,
    balanceStatusLabel,
    isSurplus: projectedEndingBalance >= 0,
    budgetVariance,
    isUnderBudget: budgetVariance >= 0,
    trajectoryData,
    yAxisDomain,
    activeScheduledCount: activeScheduled.length,
    isCurrentMonth,
    isPastMonth,
    isFutureMonth,
  };
}

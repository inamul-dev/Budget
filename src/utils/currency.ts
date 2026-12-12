import { CategoryLimit, Currency, ExchangeRateInfo, LifeMilestone, Transaction } from '../types';

export const DEFAULT_USD_TO_INR_RATE = 85;
export const FX_CACHE_STORAGE_KEY = 'budgetpal_exchange_rate_v1';

export function getDefaultExchangeRateInfo(): ExchangeRateInfo {
  const todayStr = new Date().toISOString().split('T')[0];
  return {
    base: 'USD',
    target: 'INR',
    rate: DEFAULT_USD_TO_INR_RATE,
    date: todayStr,
    updatedAt: new Date().toISOString(),
    source: 'Baseline Reference',
    isLive: false,
  };
}

/**
 * Exact, non-destructive currency conversion helper.
 * When fromCurrency === toCurrency, returns originalAmount untouched so round-trips
 * (e.g., INR -> USD -> INR) always return the exact original number.
 */
export function convertExactAmount(
  originalAmount: number,
  originalCurrency: Currency,
  targetCurrency: Currency,
  usdToInrRate: number = DEFAULT_USD_TO_INR_RATE
): number {
  const safeAmount = Number.isFinite(originalAmount) ? originalAmount : 0;
  if (originalCurrency === targetCurrency) {
    return safeAmount;
  }
  const safeRate =
    Number.isFinite(usdToInrRate) && usdToInrRate > 0 ? usdToInrRate : DEFAULT_USD_TO_INR_RATE;

  if (originalCurrency === 'INR' && targetCurrency === 'USD') {
    return Math.round((safeAmount / safeRate) * 100) / 100;
  }
  // USD -> INR
  return Math.round(safeAmount * safeRate * 100) / 100;
}

/**
 * Computes display amount for any transaction strictly from its original currency + amount
 * when available, avoiding progressive rounding loss when toggling currencies.
 */
export function getTransactionDisplayAmount(
  transaction: Transaction,
  targetCurrency: Currency,
  usdToInrRate: number = DEFAULT_USD_TO_INR_RATE
): number {
  if (
    typeof transaction.originalAmount === 'number' &&
    Number.isFinite(transaction.originalAmount) &&
    (transaction.originalCurrency === 'INR' || transaction.originalCurrency === 'USD')
  ) {
    return convertExactAmount(
      transaction.originalAmount,
      transaction.originalCurrency,
      targetCurrency,
      usdToInrRate
    );
  }

  if (targetCurrency === 'INR') {
    if (typeof transaction.amountINR === 'number' && Number.isFinite(transaction.amountINR)) {
      return transaction.amountINR;
    }
    if (typeof transaction.amountUSD === 'number' && Number.isFinite(transaction.amountUSD)) {
      return convertExactAmount(transaction.amountUSD, 'USD', 'INR', usdToInrRate);
    }
    return Number.isFinite(transaction.amount) ? transaction.amount : 0;
  }

  if (typeof transaction.amountUSD === 'number' && Number.isFinite(transaction.amountUSD)) {
    return transaction.amountUSD;
  }
  if (typeof transaction.amountINR === 'number' && Number.isFinite(transaction.amountINR)) {
    return convertExactAmount(transaction.amountINR, 'INR', 'USD', usdToInrRate);
  }
  return convertExactAmount(
    Number.isFinite(transaction.amount) ? transaction.amount : 0,
    'INR',
    'USD',
    usdToInrRate
  );
}

/**
 * Computes display limit for a category limit without losing the original value on currency toggles.
 */
export function getCategoryLimitDisplayAmount(
  limit: CategoryLimit,
  targetCurrency: Currency,
  usdToInrRate: number = DEFAULT_USD_TO_INR_RATE
): number {
  if (
    typeof limit.baseLimitAmount === 'number' &&
    Number.isFinite(limit.baseLimitAmount) &&
    (limit.baseLimitCurrency === 'INR' || limit.baseLimitCurrency === 'USD')
  ) {
    return convertExactAmount(
      limit.baseLimitAmount,
      limit.baseLimitCurrency,
      targetCurrency,
      usdToInrRate
    );
  }
  return targetCurrency === 'INR' ? limit.limitINR || 0 : limit.limitUSD || 0;
}

export function getMilestoneDisplayTarget(
  milestone: LifeMilestone,
  targetCurrency: Currency,
  usdToInrRate: number = DEFAULT_USD_TO_INR_RATE
): number {
  if (
    typeof milestone.originalTargetAmount === 'number' &&
    Number.isFinite(milestone.originalTargetAmount) &&
    (milestone.originalTargetCurrency === 'INR' || milestone.originalTargetCurrency === 'USD')
  ) {
    return convertExactAmount(
      milestone.originalTargetAmount,
      milestone.originalTargetCurrency,
      targetCurrency,
      usdToInrRate
    );
  }
  return targetCurrency === 'INR' ? milestone.targetAmountINR || 0 : milestone.targetAmountUSD || 0;
}

/**
 * Constructs canonical currency metadata for newly created or imported transactions.
 */
export function buildTransactionAmounts(
  amount: number,
  originalCurrency: Currency,
  usdToInrRate: number = DEFAULT_USD_TO_INR_RATE
): Pick<Transaction, 'originalAmount' | 'originalCurrency' | 'amount' | 'amountINR' | 'amountUSD'> {
  const safeOriginal = Math.max(0, Number.isFinite(amount) ? amount : 0);
  const amountINR = convertExactAmount(safeOriginal, originalCurrency, 'INR', usdToInrRate);
  const amountUSD = convertExactAmount(safeOriginal, originalCurrency, 'USD', usdToInrRate);
  return {
    originalAmount: safeOriginal,
    originalCurrency,
    amount: safeOriginal,
    amountINR,
    amountUSD,
  };
}

export function readCachedExchangeRate(): ExchangeRateInfo | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(FX_CACHE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ExchangeRateInfo;
    if (
      !parsed ||
      typeof parsed.rate !== 'number' ||
      !Number.isFinite(parsed.rate) ||
      parsed.rate <= 0 ||
      typeof parsed.date !== 'string'
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function writeCachedExchangeRate(info: ExchangeRateInfo): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(FX_CACHE_STORAGE_KEY, JSON.stringify(info));
  } catch {
    // Ignore storage quota errors
  }
}

export async function fetchDailyExchangeRate(forceRefresh = false): Promise<ExchangeRateInfo> {
  const todayStr = new Date().toISOString().split('T')[0];
  const cached = readCachedExchangeRate();
  if (!forceRefresh && cached && cached.date === todayStr && cached.isLive) {
    return { ...cached, error: undefined };
  }

  let errorDetail = 'Live exchange rate service is temporarily unavailable.';

  try {
    const res = await fetch('/api/exchange-rate');
    if (res.ok) {
      const data = await res.json();
      const rate = Number(data?.rate);
      if (Number.isFinite(rate) && rate > 10 && rate < 500) {
        const info: ExchangeRateInfo = {
          base: 'USD',
          target: 'INR',
          rate: Math.round(rate * 10000) / 10000,
          date: typeof data?.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(data.date) ? data.date : todayStr,
          updatedAt: typeof data?.updatedAt === 'string' ? data.updatedAt : new Date().toISOString(),
          source: typeof data?.source === 'string' ? data.source : 'ExchangeRate-API',
          isLive: Boolean(data?.isLive),
          error: undefined,
        };
        writeCachedExchangeRate(info);
        return info;
      }
      errorDetail = 'Received an invalid exchange rate response.';
    } else {
      errorDetail = `Exchange rate request failed (HTTP ${res.status}).`;
    }
  } catch {
    errorDetail = 'Unable to reach live exchange rate service. Using cached baseline.';
  }

  const fallback = cached ? { ...cached, isLive: false } : getDefaultExchangeRateInfo();
  return {
    ...fallback,
    error: errorDetail,
  };
}

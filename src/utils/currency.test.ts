import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildTransactionAmounts,
  convertExactAmount,
  DEFAULT_USD_TO_INR_RATE,
  fetchDailyExchangeRate,
  FX_CACHE_STORAGE_KEY,
  getCategoryLimitDisplayAmount,
  getDefaultExchangeRateInfo,
  getMilestoneDisplayTarget,
  getTransactionDisplayAmount,
  readCachedExchangeRate,
  writeCachedExchangeRate,
} from './currency';
import { CategoryLimit, LifeMilestone, Transaction } from '../types';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Currency Conversion & Non-Destructive Round-Trip Logic', () => {
  it('returns exact original value when source and target currencies match', () => {
    expect(convertExactAmount(12345.67, 'INR', 'INR', 85)).toBe(12345.67);
    expect(convertExactAmount(99.95, 'USD', 'USD', 85)).toBe(99.95);
    expect(convertExactAmount(Number.NaN, 'INR', 'USD', 85)).toBe(0);
  });

  it('converts accurately between INR and USD and guards invalid rates', () => {
    expect(convertExactAmount(8500, 'INR', 'USD', 85)).toBe(100);
    expect(convertExactAmount(100, 'USD', 'INR', 85)).toBe(8500);
    expect(convertExactAmount(1000, 'INR', 'USD', 83.33)).toBe(12);
    expect(convertExactAmount(8500, 'INR', 'USD', 0)).toBe(100);
    expect(convertExactAmount(8500, 'INR', 'USD', -10)).toBe(100);
  });

  it('preserves exact original amount across INR -> USD -> INR round-trip toggles', () => {
    const builtINR = buildTransactionAmounts(1234, 'INR', 84.75);
    const tx: Transaction = {
      id: 'tx-rt',
      title: 'Odd INR Expense',
      ...builtINR,
      category: 'Groceries',
      type: 'expense',
      date: '2026-11-15',
      source: 'manual',
    };

    expect(getTransactionDisplayAmount(tx, 'USD', 84.75)).toBe(14.56);
    expect(getTransactionDisplayAmount(tx, 'INR', 84.75)).toBe(1234);
  });

  it('handles all legacy transactions lacking originalAmount/originalCurrency', () => {
    const legacyAmountOnly: Transaction = {
      id: 'leg-0',
      title: 'Legacy Amount Only',
      amount: 850,
      amountINR: undefined as any,
      amountUSD: undefined as any,
      category: 'Other',
      type: 'expense',
      date: '2026-11-01',
      source: 'manual',
    };
    expect(getTransactionDisplayAmount(legacyAmountOnly, 'INR', 85)).toBe(850);
    expect(getTransactionDisplayAmount(legacyAmountOnly, 'USD', 85)).toBe(10);

    const legacyInrOnly: Transaction = {
      id: 'leg-1',
      title: 'Legacy INR Only',
      amount: 1700,
      amountINR: 1700,
      amountUSD: undefined as any,
      category: 'Other',
      type: 'expense',
      date: '2026-11-01',
      source: 'manual',
    };
    expect(getTransactionDisplayAmount(legacyInrOnly, 'INR', 85)).toBe(1700);
    expect(getTransactionDisplayAmount(legacyInrOnly, 'USD', 85)).toBe(20);

    const legacyUsdOnly: Transaction = {
      id: 'leg-2',
      title: 'Legacy USD Only',
      amount: 10,
      amountINR: undefined as any,
      amountUSD: 10,
      category: 'Other',
      type: 'expense',
      date: '2026-11-01',
      source: 'manual',
    };
    expect(getTransactionDisplayAmount(legacyUsdOnly, 'INR', 85)).toBe(850);
    expect(getTransactionDisplayAmount(legacyUsdOnly, 'USD', 85)).toBe(10);
  });

  it('converts category limits and life milestone targets non-destructively and with legacy fallbacks', () => {
    const limit: CategoryLimit = {
      category: 'Rent',
      limitINR: 28000,
      limitUSD: 329.41,
      baseLimitAmount: 28000,
      baseLimitCurrency: 'INR',
      color: '#2563EB',
      iconName: 'Home',
      emoji: '',
    };
    expect(getCategoryLimitDisplayAmount(limit, 'USD', 85)).toBe(329.41);
    expect(getCategoryLimitDisplayAmount(limit, 'INR', 85)).toBe(28000);

    const legacyLimit: CategoryLimit = {
      category: 'Other',
      limitINR: 4250,
      limitUSD: 50,
      color: '#64748B',
      iconName: 'Package',
      emoji: '',
    };
    expect(getCategoryLimitDisplayAmount(legacyLimit, 'INR', 85)).toBe(4250);
    expect(getCategoryLimitDisplayAmount(legacyLimit, 'USD', 85)).toBe(50);

    const milestone: LifeMilestone = {
      id: 'ms-1',
      title: 'Home Down Payment',
      targetYears: 10,
      targetAmountINR: 3500000,
      targetAmountUSD: 41176.47,
      originalTargetAmount: 3500000,
      originalTargetCurrency: 'INR',
      category: 'Real Estate',
      emoji: 'Home',
    };
    expect(getMilestoneDisplayTarget(milestone, 'USD', 85)).toBe(41176.47);
    expect(getMilestoneDisplayTarget(milestone, 'INR', 85)).toBe(3500000);

    const legacyMilestone: LifeMilestone = {
      id: 'ms-2',
      title: 'Legacy Goal',
      targetYears: 5,
      targetAmountINR: 85000,
      targetAmountUSD: 1000,
      category: 'Safety',
      emoji: 'Shield',
    };
    expect(getMilestoneDisplayTarget(legacyMilestone, 'INR', 85)).toBe(85000);
    expect(getMilestoneDisplayTarget(legacyMilestone, 'USD', 85)).toBe(1000);

    const fallbackInfo = getDefaultExchangeRateInfo();
    expect(fallbackInfo.rate).toBe(DEFAULT_USD_TO_INR_RATE);
    expect(fallbackInfo.isLive).toBe(false);
  });

  it('caches daily exchange rate, reads valid cache, fetches live API, and handles offline fallback', async () => {
    const store = new Map<string, string>();
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
        setItem: (k: string, v: string) => store.set(k, v),
      },
    });

    expect(readCachedExchangeRate()).toBeNull();
    store.set(FX_CACHE_STORAGE_KEY, '{bad-json');
    expect(readCachedExchangeRate()).toBeNull();
    store.set(FX_CACHE_STORAGE_KEY, JSON.stringify({ rate: -5, date: '2026-11-30' }));
    expect(readCachedExchangeRate()).toBeNull();

    const todayStr = new Date().toISOString().split('T')[0];
    const cachedLive = {
      base: 'USD' as const,
      target: 'INR' as const,
      rate: 84.5,
      date: todayStr,
      updatedAt: new Date().toISOString(),
      source: 'ExchangeRate-API',
      isLive: true,
    };
    writeCachedExchangeRate(cachedLive);
    expect(readCachedExchangeRate()?.rate).toBe(84.5);

    // Uses daily cache without network call
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const fromCache = await fetchDailyExchangeRate(false);
    expect(fromCache.rate).toBe(84.5);
    expect(fetchMock).not.toHaveBeenCalled();

    // Force refresh hits /api/exchange-rate and caches result
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        rate: 86.1234,
        date: todayStr,
        source: 'Frankfurter (ECB)',
        isLive: true,
      }),
    });
    const refreshed = await fetchDailyExchangeRate(true);
    expect(refreshed.rate).toBe(86.1234);
    expect(refreshed.source).toBe('Frankfurter (ECB)');
    expect(readCachedExchangeRate()?.rate).toBe(86.1234);

    // Network failure falls back cleanly to cache or default
    fetchMock.mockRejectedValueOnce(new Error('Network down'));
    const fallback = await fetchDailyExchangeRate(true);
    expect(fallback.rate).toBe(86.1234);
  });
});

import {
  AuthUser,
  Category,
  CategoryLimit,
  Currency,
  InAppNotification,
  LifeAssumptions,
  LifeBaseline,
  LifeMilestone,
  NotificationSettings,
  PaymentMethod,
  PrimaryGoal,
  RegionalSettings,
  SavingsGoal,
  ScheduledTransaction,
  ThemePreference,
  Transaction,
  TransactionSource,
  TransactionType,
} from '../types';
import { sanitizeEmail, sanitizePlainText } from './sanitize';
import { buildTransactionAmounts, FX_CACHE_STORAGE_KEY } from './currency';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  clear?: () => void;
  key?: (index: number) => string | null;
  readonly length?: number;
}

export const USER_STORAGE_KEY = 'budgetpal_user';
export const SESSION_USER_OWNER_KEY = 'budgetpal_session_owner';
export const VAULT_KEY_PREFIX = 'budgetpal_vault_';
export const DEMO_WORKSPACE_KEY = 'budgetpal_demo_workspace';
export const DEMO_MIGRATION_PENDING_KEY = 'budgetpal_demo_migration_pending';

// Legacy token key kept strictly in cleanup lists; raw tokens & passwords are NEVER persisted to localStorage.
export const LEGACY_SESSION_TOKEN_KEY = 'budgetpal_session_token';

export const USER_SCOPED_STORAGE_KEYS = [
  'budgetpal_user',
  'budgetpal_session_token',
  'budgetpal_session_owner',
  'budgetpal_currency',
  'budgetpal_tracker_data',
  'budgetpal_transactions',
  'budgetpal_life_baseline',
  'budgetpal_life_milestones',
  'budgetpal_category_limits',
  'budgetpal_undo_backup',
  'budgetpal_reset_flags',
  'budgetpal_scheduled_transactions',
  'budgetpal_yearly_custom_limits',
  'budgetpal_analytics_events',
] as const;

let inMemoryIdToken: string | null = null;

export function setInMemoryAccessToken(token: string | null): void {
  inMemoryIdToken = typeof token === 'string' && token.trim().length > 10 ? token.trim() : null;
}

export function getInMemoryAccessToken(): string | null {
  return inMemoryIdToken;
}

export interface UserWorkspaceVault {
  currency: Currency;
  transactions: Transaction[];
  // Optional legacy field kept strictly for reading pre-refactor backups/vaults
  trackerData?: {
    monthly: Transaction[];
    yearly: Transaction[];
  };
  categoryLimits: CategoryLimit[];
  lifeBaseline: LifeBaseline;
  lifeAssumptions?: LifeAssumptions;
  lifeMilestones: LifeMilestone[];
  scheduledTransactions?: ScheduledTransaction[];
  savingsGoals?: SavingsGoal[];
  notifications?: InAppNotification[];
  sentAlertKeys?: string[];
  yearlyCustomLimits?: Record<string, number>;
  resetFlags: {
    monthly: boolean;
    yearly: boolean;
    life: boolean;
  };
  backupBannerDismissed?: boolean;
  lastBackupAt?: string;
  profileOverrides?: Partial<
    Pick<
      AuthUser,
      | 'name'
      | 'bio'
      | 'primaryGoal'
      | 'avatarColor'
      | 'monthlyIncome'
      | 'monthlyIncomeCurrency'
      | 'currencyPreference'
      | 'alertThreshold'
      | 'categoryThresholds'
      | 'aiAdvisorStyle'
      | 'aiEnabled'
      | 'regionalSettings'
      | 'notificationSettings'
      | 'theme'
      | 'onboardingCompleted'
    >
  >;
}

/**
 * Normalizes either a unified `transactions` vault or a legacy `{ trackerData: { monthly, yearly } }` vault
 * into a single deduplicated Transaction array.
 */
export function extractTransactionsFromVault(
  vault: Partial<UserWorkspaceVault> | null | undefined
): Transaction[] {
  if (!vault) return [];
  const merged: Transaction[] = [];
  const seen = new Set<string>();

  const pushUnique = (list?: Transaction[]) => {
    if (!Array.isArray(list)) return;
    for (const item of list) {
      if (!item || typeof item !== 'object') continue;
      const key = item.id || `${item.date}:${item.title}:${item.amount}`;
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(item);
    }
  };

  if (Array.isArray(vault.transactions)) {
    pushUnique(vault.transactions);
  }
  if (vault.trackerData) {
    pushUnique(vault.trackerData.monthly);
    pushUnique(vault.trackerData.yearly);
  }
  return merged;
}

const VALID_PAYMENT_METHODS = new Set<PaymentMethod>([
  'UPI',
  'Credit Card',
  'Debit Card',
  'Net Banking',
  'Cash',
  'Bank Transfer',
  'Auto-Debit',
]);

/**
 * Computes a deterministic, per-account storage vault key in browser storage.
 * Demo mode uses a dedicated device-local demo workspace key, not a user vault.
 */
export function getUserVaultKey(user: Pick<AuthUser, 'provider' | 'email' | 'id'>): string | null {
  if (!user || user.provider === 'demo') return null;
  const cleanEmail = sanitizeEmail(user.email, 120).toLowerCase();
  if (!cleanEmail) return null;
  const safeSlug = cleanEmail.replace(/[^a-z0-9._-]/g, '_');
  return `${VAULT_KEY_PREFIX}${user.provider}_${safeSlug}`;
}

/**
 * Strips any unexpected credential/token/password properties and sanitizes display strings
 * before storing or hydrating AuthUser.
 */
export function sanitizeAuthUser(raw: AuthUser): AuthUser {
  const safeThreshold =
    typeof raw.alertThreshold === 'number' && Number.isFinite(raw.alertThreshold)
      ? Math.min(100, Math.max(10, Math.round(raw.alertThreshold)))
      : 80;

  const safeIncome =
    typeof raw.monthlyIncome === 'number' && Number.isFinite(raw.monthlyIncome) && raw.monthlyIncome >= 0
      ? Math.round(raw.monthlyIncome * 100) / 100
      : undefined;

  const safeProvider: AuthUser['provider'] =
    raw.provider === 'google' || raw.provider === 'demo' ? raw.provider : 'email';

  const safeGoal: PrimaryGoal | undefined =
    raw.primaryGoal && typeof raw.primaryGoal === 'object'
      ? {
          title: sanitizePlainText(raw.primaryGoal.title, 80),
          targetAmount:
            typeof raw.primaryGoal.targetAmount === 'number' &&
            Number.isFinite(raw.primaryGoal.targetAmount) &&
            raw.primaryGoal.targetAmount >= 0
              ? Math.round(raw.primaryGoal.targetAmount)
              : 0,
          targetDate:
            typeof raw.primaryGoal.targetDate === 'string' &&
            /^\d{4}-\d{2}-\d{2}$/.test(raw.primaryGoal.targetDate)
              ? raw.primaryGoal.targetDate
              : '',
        }
      : undefined;

  const safeCategoryThresholds: Partial<Record<Category, number>> | undefined =
    raw.categoryThresholds && typeof raw.categoryThresholds === 'object'
      ? Object.entries(raw.categoryThresholds).reduce<Partial<Record<Category, number>>>(
          (acc, [key, value]) => {
            const cleanCat = sanitizePlainText(key, 60);
            if (cleanCat && typeof value === 'number' && Number.isFinite(value)) {
              acc[cleanCat] = Math.min(100, Math.max(10, Math.round(value)));
            }
            return acc;
          },
          {}
        )
      : undefined;

  const safeRegional: RegionalSettings = {
    dateFormat:
      raw.regionalSettings?.dateFormat === 'MM/DD/YYYY' ||
      raw.regionalSettings?.dateFormat === 'YYYY-MM-DD'
        ? raw.regionalSettings.dateFormat
        : 'DD/MM/YYYY',
    numberLocale: raw.regionalSettings?.numberLocale === 'en-US' ? 'en-US' : 'en-IN',
    weekStart: raw.regionalSettings?.weekStart === 'sunday' ? 'sunday' : 'monday',
  };

  const safeNotifications: NotificationSettings = {
    categoryAlerts: raw.notificationSettings?.categoryAlerts ?? true,
    recurringReminders: raw.notificationSettings?.recurringReminders ?? true,
    browserAlerts: raw.notificationSettings?.browserAlerts ?? false,
    weeklySummary: raw.notificationSettings?.weeklySummary ?? false,
  };

  const safeTheme: ThemePreference =
    raw.theme === 'dark' || raw.theme === 'system' ? raw.theme : 'light';

  return {
    id: sanitizePlainText(raw.id, 80) || `user-${Date.now()}`,
    name: sanitizePlainText(raw.name, 80) || 'BudgetPal User',
    email: sanitizeEmail(raw.email, 120),
    avatar:
      typeof raw.avatar === 'string' && /^https?:\/\//i.test(raw.avatar)
        ? raw.avatar.slice(0, 300)
        : undefined,
    avatarColor: sanitizePlainText(raw.avatarColor || '', 40) || undefined,
    provider: safeProvider,
    bio: raw.bio ? sanitizePlainText(raw.bio, 240) : undefined,
    primaryGoal: safeGoal,
    monthlyIncome: safeIncome,
    monthlyIncomeCurrency: raw.monthlyIncomeCurrency === 'USD' ? 'USD' : 'INR',
    currencyPreference: raw.currencyPreference === 'USD' ? 'USD' : 'INR',
    joinedDate: raw.joinedDate ? sanitizePlainText(raw.joinedDate, 40) : undefined,
    alertThreshold: safeThreshold,
    categoryThresholds: safeCategoryThresholds,
    aiAdvisorStyle:
      raw.aiAdvisorStyle === 'conservative' ||
      raw.aiAdvisorStyle === 'aggressive' ||
      raw.aiAdvisorStyle === 'balanced'
        ? raw.aiAdvisorStyle
        : 'balanced',
    aiEnabled: raw.aiEnabled !== false,
    regionalSettings: safeRegional,
    notificationSettings: safeNotifications,
    theme: safeTheme,
    onboardingCompleted: Boolean(raw.onboardingCompleted),
  };
}

/**
 * Ends the active authenticated session WITHOUT silently deleting any saved per-account budget vault (`budgetpal_vault_*`).
 */
export function endUserSessionOnly(
  localStore: StorageLike | null = typeof window !== 'undefined' ? window.localStorage : null,
  sessionStore: StorageLike | null = typeof window !== 'undefined' ? window.sessionStorage : null,
  options: { preserveDemoMigration?: boolean; preserveFirebaseSession?: boolean } = {}
): void {
  inMemoryIdToken = null;

  if (localStore) {
    for (const key of USER_SCOPED_STORAGE_KEYS) {
      try {
        localStore.removeItem(key);
      } catch {
        // Ignore storage errors
      }
    }
    if (typeof localStore.length === 'number' && typeof localStore.key === 'function') {
      const keysToRemove: string[] = [];
      for (let i = 0; i < localStore.length; i++) {
        const k = localStore.key(i);
        if (!k) continue;
        const isDemoKey =
          k === DEMO_WORKSPACE_KEY || k === DEMO_MIGRATION_PENDING_KEY;
        if (options.preserveDemoMigration && isDemoKey) continue;
        if (
          k.startsWith('budgetpal_') &&
          k !== 'budgetpal_cookie_consent' &&
          k !== FX_CACHE_STORAGE_KEY &&
          !k.startsWith(VAULT_KEY_PREFIX)
        ) {
          keysToRemove.push(k);
        }
      }
      for (const k of keysToRemove) {
        try {
          localStore.removeItem(k);
        } catch {
          // Ignore storage errors
        }
      }
    }
  }

  if (sessionStore) {
    try {
      if (
        options.preserveFirebaseSession &&
        typeof sessionStore.length === 'number' &&
        typeof sessionStore.key === 'function'
      ) {
        const sessionKeysToRemove: string[] = [];
        for (let i = 0; i < sessionStore.length; i++) {
          const k = sessionStore.key(i);
          if (k && !k.startsWith('firebase:')) {
            sessionKeysToRemove.push(k);
          }
        }
        for (const k of sessionKeysToRemove) {
          sessionStore.removeItem(k);
        }
      } else if (typeof sessionStore.clear === 'function') {
        sessionStore.clear();
      } else {
        for (const key of USER_SCOPED_STORAGE_KEYS) {
          sessionStore.removeItem(key);
        }
      }
    } catch {
      // Ignore storage errors
    }
  }
}

export function clearAllUserSessionData(
  localStore: StorageLike | null = typeof window !== 'undefined' ? window.localStorage : null,
  sessionStore: StorageLike | null = typeof window !== 'undefined' ? window.sessionStorage : null,
  targetUser?: Pick<AuthUser, 'provider' | 'email' | 'id'> | null
): void {
  endUserSessionOnly(localStore, sessionStore);

  if (localStore) {
    if (targetUser) {
      const vaultKey = getUserVaultKey(targetUser);
      if (vaultKey) {
        try {
          localStore.removeItem(vaultKey);
        } catch {
          // Ignore
        }
      }
    } else if (typeof localStore.length === 'number' && typeof localStore.key === 'function') {
      const vaultKeys: string[] = [];
      for (let i = 0; i < localStore.length; i++) {
        const k = localStore.key(i);
        if (k && k.startsWith(VAULT_KEY_PREFIX)) {
          vaultKeys.push(k);
        }
      }
      for (const k of vaultKeys) {
        try {
          localStore.removeItem(k);
        } catch {
          // Ignore
        }
      }
    }
  }
}

export function clearUserWorkspaceVault(
  user: Pick<AuthUser, 'provider' | 'email' | 'id'>,
  localStore: StorageLike | null = typeof window !== 'undefined' ? window.localStorage : null
): void {
  if (!localStore) return;
  const key = getUserVaultKey(user);
  if (key) {
    try {
      localStore.removeItem(key);
    } catch {
      // Ignore
    }
  }
  for (const k of USER_SCOPED_STORAGE_KEYS) {
    if (k === USER_STORAGE_KEY || k === SESSION_USER_OWNER_KEY) continue;
    try {
      localStore.removeItem(k);
    } catch {
      // Ignore
    }
  }
}

export function loadUserWorkspaceVault(
  user: Pick<AuthUser, 'provider' | 'email' | 'id'> | null,
  localStore: StorageLike | null = typeof window !== 'undefined' ? window.localStorage : null
): UserWorkspaceVault | null {
  if (!user || !localStore) return null;
  const key = getUserVaultKey(user);
  if (!key) return null;
  try {
    const raw = localStore.getItem(key);
    if (!raw || raw === 'undefined' || raw === 'null') return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed as UserWorkspaceVault;
  } catch {
    return null;
  }
}

export function saveUserWorkspaceVault(
  user: Pick<AuthUser, 'provider' | 'email' | 'id'> | null,
  vault: UserWorkspaceVault,
  localStore: StorageLike | null = typeof window !== 'undefined' ? window.localStorage : null
): void {
  if (!user || !localStore) return;
  const key = getUserVaultKey(user);
  if (!key) return;
  try {
    localStore.setItem(key, JSON.stringify(vault));
  } catch {
    // Ignore storage quota errors
  }
}

export function migrateVaultToNewEmail(
  oldUser: Pick<AuthUser, 'provider' | 'email' | 'id'>,
  newEmail: string,
  localStore: StorageLike | null = typeof window !== 'undefined' ? window.localStorage : null
): void {
  if (!localStore || oldUser.provider === 'demo') return;
  const oldKey = getUserVaultKey(oldUser);
  const newKey = getUserVaultKey({ ...oldUser, email: newEmail });
  if (!oldKey || !newKey || oldKey === newKey) return;
  try {
    const existing = localStore.getItem(oldKey);
    if (existing) {
      localStore.setItem(newKey, existing);
      localStore.removeItem(oldKey);
    }
  } catch {
    // Ignore storage errors
  }
}

export function saveDemoWorkspaceSnapshot(
  vault: UserWorkspaceVault,
  localStore: StorageLike | null = typeof window !== 'undefined' ? window.localStorage : null
): void {
  if (!localStore) return;
  try {
    localStore.setItem(DEMO_WORKSPACE_KEY, JSON.stringify(vault));
    localStore.setItem(DEMO_MIGRATION_PENDING_KEY, '1');
  } catch {
    // Ignore storage errors
  }
}

export function loadDemoWorkspaceSnapshot(
  localStore: StorageLike | null = typeof window !== 'undefined' ? window.localStorage : null
): UserWorkspaceVault | null {
  if (!localStore) return null;
  try {
    const raw = localStore.getItem(DEMO_WORKSPACE_KEY);
    if (!raw || raw === 'undefined' || raw === 'null') return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed as UserWorkspaceVault;
  } catch {
    return null;
  }
}

export function hasPendingDemoMigration(
  localStore: StorageLike | null = typeof window !== 'undefined' ? window.localStorage : null
): boolean {
  if (!localStore) return false;
  return (
    localStore.getItem(DEMO_MIGRATION_PENDING_KEY) === '1' &&
    loadDemoWorkspaceSnapshot(localStore) !== null
  );
}

export function clearDemoWorkspaceAndMigration(
  localStore: StorageLike | null = typeof window !== 'undefined' ? window.localStorage : null
): void {
  if (!localStore) return;
  try {
    localStore.removeItem(DEMO_WORKSPACE_KEY);
    localStore.removeItem(DEMO_MIGRATION_PENDING_KEY);
  } catch {
    // Ignore storage errors
  }
}

function sanitizeTransactionItem(raw: any): Transaction | null {
  if (!raw || typeof raw !== 'object') return null;
  const title = sanitizePlainText(raw.title, 120);
  if (!title) return null;

  const rawOrigCurr: Currency =
    raw.originalCurrency === 'USD'
      ? 'USD'
      : raw.originalCurrency === 'INR'
      ? 'INR'
      : Number(raw.amountUSD) > 0 && !(Number(raw.amountINR) > 0)
      ? 'USD'
      : 'INR';

  const rawOrigAmount =
    typeof raw.originalAmount === 'number' && Number.isFinite(raw.originalAmount)
      ? Math.max(0, raw.originalAmount)
      : rawOrigCurr === 'USD'
      ? Math.max(
          0,
          Number.isFinite(Number(raw.amountUSD)) ? Number(raw.amountUSD) : Number(raw.amount) || 0
        )
      : Math.max(
          0,
          Number.isFinite(Number(raw.amountINR)) ? Number(raw.amountINR) : Number(raw.amount) || 0
        );

  const built = buildTransactionAmounts(rawOrigAmount, rawOrigCurr);
  const amountINR =
    typeof raw.amountINR === 'number' && Number.isFinite(raw.amountINR) && raw.amountINR >= 0
      ? raw.amountINR
      : built.amountINR;
  const amountUSD =
    typeof raw.amountUSD === 'number' && Number.isFinite(raw.amountUSD) && raw.amountUSD >= 0
      ? raw.amountUSD
      : built.amountUSD;

  const category: Category = sanitizePlainText(raw.category || '', 60) || 'Other';
  const type: TransactionType =
    raw.type === 'income' ? 'income' : raw.type === 'transfer' ? 'transfer' : 'expense';
  const dateStr =
    typeof raw.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.date)
      ? raw.date
      : new Date().toISOString().split('T')[0];

  const source: TransactionSource =
    raw.source === 'csv_import' ||
    raw.source === 'statement_import' ||
    raw.source === 'aa_sync' ||
    raw.source === 'recurring_auto'
      ? raw.source
      : 'manual';

  const paymentMethod: PaymentMethod | undefined = VALID_PAYMENT_METHODS.has(raw.paymentMethod)
    ? raw.paymentMethod
    : undefined;

  const receipt =
    raw.receipt &&
    typeof raw.receipt === 'object' &&
    typeof raw.receipt.name === 'string'
      ? {
          name: sanitizePlainText(raw.receipt.name, 120) || 'receipt',
          type: sanitizePlainText(raw.receipt.type || 'application/octet-stream', 60),
          dataUrl:
            typeof raw.receipt.dataUrl === 'string' &&
            raw.receipt.dataUrl.startsWith('data:image/') &&
            raw.receipt.dataUrl.length <= 450_000
              ? raw.receipt.dataUrl
              : undefined,
        }
      : undefined;

  return {
    id: sanitizePlainText(raw.id, 80) || `tx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title,
    originalAmount: rawOrigAmount,
    originalCurrency: rawOrigCurr,
    amount: rawOrigAmount,
    amountINR,
    amountUSD,
    category,
    type,
    date: dateStr,
    source,
    paymentMethod,
    transferToAccount: raw.transferToAccount ? sanitizePlainText(raw.transferToAccount, 80) : undefined,
    notes: raw.notes ? sanitizePlainText(raw.notes, 200) || undefined : undefined,
    receipt,
    recurringId: raw.recurringId ? sanitizePlainText(raw.recurringId, 80) : undefined,
    recurringPeriod: raw.recurringPeriod ? sanitizePlainText(raw.recurringPeriod, 20) : undefined,
  };
}

/**
 * Validates and sanitizes an imported JSON backup payload before applying it to the user's workspace.
 */
export function parseAndSanitizeBackupVault(
  rawJson: string,
  fallbackLimits: CategoryLimit[],
  fallbackBaseline: LifeBaseline
): UserWorkspaceVault {
  if (typeof rawJson !== 'string' || rawJson.length > 3_000_000) {
    throw new Error('Backup file is empty or exceeds the 3 MB size limit.');
  }

  let parsed: any;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('The selected file is not valid JSON.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Backup structure is invalid.');
  }

  const dataNode = parsed.data && typeof parsed.data === 'object' ? parsed.data : parsed;
  const rawUnified = Array.isArray(dataNode?.transactions) ? dataNode.transactions : [];
  const rawMonthly = Array.isArray(dataNode?.trackerData?.monthly) ? dataNode.trackerData.monthly : [];
  const rawYearly = Array.isArray(dataNode?.trackerData?.yearly) ? dataNode.trackerData.yearly : [];

  const sanitizedList = [...rawUnified, ...rawMonthly, ...rawYearly]
    .map(sanitizeTransactionItem)
    .filter(Boolean) as Transaction[];

  const seenIds = new Set<string>();
  const transactions = sanitizedList.filter((tx) => {
    if (seenIds.has(tx.id)) return false;
    seenIds.add(tx.id);
    return true;
  });

  const limitsByCategory = new Map<Category, CategoryLimit>(
    fallbackLimits.map((l) => [l.category, { ...l }])
  );
  if (Array.isArray(dataNode.categoryLimits)) {
    for (const item of dataNode.categoryLimits) {
      const catName = sanitizePlainText(item?.category || '', 60);
      if (!catName) continue;
      const base = limitsByCategory.get(catName);
      const baseCurr: Currency = item.baseLimitCurrency === 'USD' ? 'USD' : 'INR';
      const limitINR = Math.max(0, Number(item.limitINR) || 0);
      const limitUSD = Math.max(0, Number(item.limitUSD) || 0);
      const baseAmt =
        typeof item.baseLimitAmount === 'number' && Number.isFinite(item.baseLimitAmount)
          ? Math.max(0, item.baseLimitAmount)
          : baseCurr === 'USD'
          ? limitUSD
          : limitINR;

      limitsByCategory.set(catName, {
        ...(base || {
          category: catName,
          color: sanitizePlainText(item.color || '#059669', 20) || '#059669',
          iconName: sanitizePlainText(item.iconName || 'Package', 40) || 'Package',
          emoji: '',
          isCustom: true,
        }),
        limitINR,
        limitUSD,
        baseLimitAmount: baseAmt,
        baseLimitCurrency: baseCurr,
        isCustom: base ? Boolean(base.isCustom) : true,
      });
    }
  }

  const rawBaseline = dataNode.lifeBaseline;
  const lifeBaseline: LifeBaseline =
    rawBaseline && typeof rawBaseline === 'object'
      ? {
          incomeINR: Math.max(0, Number(rawBaseline.incomeINR) || 0),
          incomeUSD: Math.max(0, Number(rawBaseline.incomeUSD) || 0),
          expenseINR: Math.max(0, Number(rawBaseline.expenseINR) || 0),
          expenseUSD: Math.max(0, Number(rawBaseline.expenseUSD) || 0),
        }
      : { ...fallbackBaseline };

  const rawAssump = dataNode.lifeAssumptions;
  const lifeAssumptions: LifeAssumptions | undefined =
    rawAssump && typeof rawAssump === 'object'
      ? {
          horizonYears: Math.min(60, Math.max(1, Math.round(Number(rawAssump.horizonYears) || 25))),
          investmentReturnRate: Math.min(
            25,
            Math.max(0, Number(rawAssump.investmentReturnRate) || 8)
          ),
          inflationRate: Math.min(20, Math.max(0, Number(rawAssump.inflationRate) || 5)),
          startingNetWorthINR: Math.max(0, Number(rawAssump.startingNetWorthINR) || 0),
          startingNetWorthUSD: Math.max(0, Number(rawAssump.startingNetWorthUSD) || 0),
          startingNetWorthBaseCurrency:
            rawAssump.startingNetWorthBaseCurrency === 'USD' ? 'USD' : 'INR',
          useYearlyAverageBaseline: rawAssump.useYearlyAverageBaseline !== false,
        }
      : undefined;

  const lifeMilestones: LifeMilestone[] = Array.isArray(dataNode.lifeMilestones)
    ? dataNode.lifeMilestones
        .slice(0, 50)
        .map((m: any, idx: number) => ({
          id: sanitizePlainText(m?.id, 60) || `ms-${Date.now()}-${idx}`,
          title: sanitizePlainText(m?.title, 100) || 'Milestone',
          targetYears: Math.min(60, Math.max(1, Math.round(Number(m?.targetYears) || 5))),
          targetAmountINR: Math.max(0, Number(m?.targetAmountINR) || 0),
          targetAmountUSD: Math.max(0, Number(m?.targetAmountUSD) || 0),
          originalTargetAmount:
            typeof m?.originalTargetAmount === 'number'
              ? Math.max(0, m.originalTargetAmount)
              : Math.max(0, Number(m?.targetAmountINR) || 0),
          originalTargetCurrency: m?.originalTargetCurrency === 'USD' ? 'USD' : 'INR',
          category: sanitizePlainText(m?.category, 50) || 'General',
          emoji: 'Target',
        }))
    : [];

  const savingsGoals: SavingsGoal[] = Array.isArray(dataNode.savingsGoals)
    ? dataNode.savingsGoals.slice(0, 40).map((g: any, idx: number) => ({
        id: sanitizePlainText(g?.id, 60) || `goal-${Date.now()}-${idx}`,
        title: sanitizePlainText(g?.title, 100) || 'Savings Goal',
        originalCurrency: g?.originalCurrency === 'USD' ? 'USD' : 'INR',
        originalTargetAmount: Math.max(0, Number(g?.originalTargetAmount) || 0),
        targetAmountINR: Math.max(0, Number(g?.targetAmountINR) || 0),
        targetAmountUSD: Math.max(0, Number(g?.targetAmountUSD) || 0),
        savedINR: Math.max(0, Number(g?.savedINR) || 0),
        savedUSD: Math.max(0, Number(g?.savedUSD) || 0),
        deadline:
          typeof g?.deadline === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(g.deadline)
            ? g.deadline
            : new Date().toISOString().split('T')[0],
        notes: g?.notes ? sanitizePlainText(g.notes, 200) : undefined,
      }))
    : [];

  const scheduledTransactions: ScheduledTransaction[] | undefined = Array.isArray(
    dataNode.scheduledTransactions
  )
    ? dataNode.scheduledTransactions.slice(0, 100).map((s: any, idx: number) => ({
        id: sanitizePlainText(s?.id, 60) || `sched-${Date.now()}-${idx}`,
        title: sanitizePlainText(s?.title, 120) || 'Recurring Item',
        amountINR: Math.max(0, Number(s?.amountINR) || 0),
        amountUSD: Math.max(0, Number(s?.amountUSD) || 0),
        category: sanitizePlainText(s?.category || '', 60) || 'Other',
        type: s?.type === 'income' ? 'income' : 'expense',
        dayOfMonth: Math.min(31, Math.max(1, Math.round(Number(s?.dayOfMonth) || 1))),
        frequency:
          s?.frequency === 'weekly' || s?.frequency === 'yearly' ? s.frequency : 'monthly',
        paymentMethod: VALID_PAYMENT_METHODS.has(s?.paymentMethod) ? s.paymentMethod : 'Auto-Debit',
        isActive: s?.isActive !== false,
        notes: s?.notes ? sanitizePlainText(s.notes, 200) : undefined,
        lastGeneratedPeriod: s?.lastGeneratedPeriod
          ? sanitizePlainText(s.lastGeneratedPeriod, 20)
          : undefined,
      }))
    : undefined;

  return {
    currency: dataNode.currency === 'USD' ? 'USD' : 'INR',
    transactions,
    categoryLimits: Array.from(limitsByCategory.values()),
    lifeBaseline,
    lifeAssumptions,
    lifeMilestones,
    scheduledTransactions,
    savingsGoals,
    resetFlags: { monthly: false, yearly: false, life: false },
    backupBannerDismissed: true,
    lastBackupAt: new Date().toISOString(),
  };
}

export function loadStoredAuthUser(
  localStore: StorageLike | null = typeof window !== 'undefined' ? window.localStorage : null,
  sessionStore: StorageLike | null = typeof window !== 'undefined' ? window.sessionStorage : null
): AuthUser | null {
  const candidates = [
    sessionStore?.getItem(USER_STORAGE_KEY),
    localStore?.getItem(USER_STORAGE_KEY),
  ];

  for (const raw of candidates) {
    if (!raw || raw === 'undefined' || raw === 'null') continue;
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && typeof parsed.email === 'string' && parsed.email.trim()) {
        const safeUser = sanitizeAuthUser(parsed as AuthUser);
        if (safeUser.provider !== 'demo' && !inMemoryIdToken) {
          return null;
        }
        return safeUser;
      }
    } catch {
      // Ignore malformed stored user
    }
  }

  return null;
}

export function persistAuthUserSession(
  user: AuthUser,
  rememberMe: boolean,
  localStore: StorageLike | null = typeof window !== 'undefined' ? window.localStorage : null,
  sessionStore: StorageLike | null = typeof window !== 'undefined' ? window.sessionStorage : null,
  idToken?: string
): AuthUser {
  const safeUser = sanitizeAuthUser(user);
  if (safeUser.provider !== 'demo' && (!idToken || idToken.trim().length < 10)) {
    throw new Error('Verified identity token is required to establish a session.');
  }

  const preserveDemoMigration = safeUser.provider === 'demo';
  const hadPendingDemo = hasPendingDemoMigration(localStore);

  endUserSessionOnly(localStore, sessionStore, {
    preserveDemoMigration: preserveDemoMigration || hadPendingDemo,
    preserveFirebaseSession: true,
  });

  if (safeUser.provider !== 'demo' && idToken) {
    setInMemoryAccessToken(idToken);
  } else {
    setInMemoryAccessToken(null);
  }

  const ownerIdentity = `${safeUser.provider}:${safeUser.email.toLowerCase()}`;
  const serialized = JSON.stringify(safeUser);

  if (rememberMe && safeUser.provider !== 'demo') {
    localStore?.setItem(USER_STORAGE_KEY, serialized);
    localStore?.setItem(SESSION_USER_OWNER_KEY, ownerIdentity);
  } else {
    sessionStore?.setItem(USER_STORAGE_KEY, serialized);
    sessionStore?.setItem(SESSION_USER_OWNER_KEY, ownerIdentity);
  }

  return safeUser;
}

export type AppScreenView = 'privacy' | 'terms' | 'not_found' | 'login' | 'dashboard';

const VALID_APP_ROUTES = new Set(['', '/', '/monthly', '/yearly', '/life', '/aa/callback']);

export function resolveRouteView(pathname: string, currentUser: AuthUser | null): AppScreenView {
  const normalized = pathname.replace(/\/+$/, '') || '/';
  if (normalized === '/privacy') return 'privacy';
  if (normalized === '/terms') return 'terms';
  if (!VALID_APP_ROUTES.has(normalized)) return 'not_found';
  if (!currentUser) return 'login';
  return 'dashboard';
}

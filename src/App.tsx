import React, { Suspense, lazy, useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  CheckCircle2,
  Compass,
  Download,
  Undo2,
  UserPlus,
  X,
  Calendar,
} from 'lucide-react';
import {
  AuthUser,
  Category,
  CategoryLimit,
  Currency,
  ExchangeRateInfo,
  InAppNotification,
  LifeAssumptions,
  LifeBaseline,
  LifeMilestone,
  SavingsGoal,
  ScheduledTransaction,
  Transaction,
} from './types';
import {
  buildZeroCategoryLimits,
  DEFAULT_CATEGORY_LIMITS,
  DEFAULT_LIFE_ASSUMPTIONS,
  DEMO_LIFE_ASSUMPTIONS,
  DEMO_LIFE_BASELINE,
  DEMO_LIFE_MILESTONES,
  DEMO_SCHEDULED_TRANSACTIONS,
  EMPTY_LIFE_BASELINE,
  generateDemoSavingsGoals,
  generateDemoTransactions,
} from './data/initialData';
import { Header } from './components/Header';
import { MonthlyTracker } from './components/MonthlyTracker';
import { AddTransactionModal } from './components/AddTransactionModal';
import { UndoBanner } from './components/UndoBanner';
import { LoginPage } from './components/LoginPage';
import { CookieConsentBanner } from './components/CookieConsentBanner';
import { PrivacyNoteCard } from './components/LegalPages';
import { DashboardSkeleton, ModalSkeleton } from './components/SkeletonLoader';

const YearlyTracker = lazy(() =>
  import('./components/YearlyTracker').then((m) => ({ default: m.YearlyTracker }))
);
const LifeTracker = lazy(() =>
  import('./components/LifeTracker').then((m) => ({ default: m.LifeTracker }))
);
const OnboardingWizard = lazy(() =>
  import('./components/OnboardingWizard').then((m) => ({ default: m.OnboardingWizard }))
);
const AIAssistantModal = lazy(() =>
  import('./components/AIAssistantModal').then((m) => ({ default: m.AIAssistantModal }))
);
const ImportModal = lazy(() =>
  import('./components/ImportModal').then((m) => ({ default: m.ImportModal }))
);
const ReportsModal = lazy(() =>
  import('./components/ReportsModal').then((m) => ({ default: m.ReportsModal }))
);
const ResetModal = lazy(() =>
  import('./components/ResetModal').then((m) => ({ default: m.ResetModal }))
);
const ProfileModal = lazy(() =>
  import('./components/ProfileModal').then((m) => ({ default: m.ProfileModal }))
);
const AAConnectModal = lazy(() =>
  import('./components/AAConnectModal').then((m) => ({ default: m.AAConnectModal }))
);
const NotFoundPage = lazy(() =>
  import('./components/NotFoundPage').then((m) => ({ default: m.NotFoundPage }))
);
const PrivacyPolicyPage = lazy(() =>
  import('./components/LegalPages').then((m) => ({ default: m.PrivacyPolicyPage }))
);
const TermsConditionsPage = lazy(() =>
  import('./components/LegalPages').then((m) => ({ default: m.TermsConditionsPage }))
);
import { trackEvent } from './utils/analytics';
import {
  clearDemoWorkspaceAndMigration,
  clearUserWorkspaceVault,
  endUserSessionOnly,
  extractTransactionsFromVault,
  hasPendingDemoMigration,
  loadDemoWorkspaceSnapshot,
  loadStoredAuthUser,
  loadUserWorkspaceVault,
  migrateVaultToNewEmail,
  parseAndSanitizeBackupVault,
  persistAuthUserSession,
  resolveRouteView,
  sanitizeAuthUser,
  saveDemoWorkspaceSnapshot,
  saveUserWorkspaceVault,
  setInMemoryAccessToken,
  UserWorkspaceVault,
} from './utils/authSession';
import {
  convertExactAmount,
  fetchDailyExchangeRate,
  getCategoryLimitDisplayAmount,
  getDefaultExchangeRateInfo,
  getTransactionDisplayAmount,
  readCachedExchangeRate,
} from './utils/currency';
import { generateDueRecurringTransactions } from './utils/forecast';
import { signOutFirebaseAuth, testConnection } from './firebase';
import {
  deleteFirebaseAccount,
  subscribeAuthLifecycle,
} from './utils/firebaseAuthService';
import {
  clearPendingAACallback,
  extractAACallbackFromLocation,
  peekPendingAACallback,
  PendingAACallbackState,
  savePendingAACallback,
} from './utils/aaClient';
import { syncUserProfileToFirestore } from './utils/firestoreService';
import { formatCurrency, parseTransactionsCSV } from './utils/formatters';
import { sanitizePlainText } from './utils/sanitize';

interface UndoBackup {
  transactions: Transaction[];
  categoryLimits: CategoryLimit[];
  lifeBaseline: LifeBaseline;
  lifeAssumptions: LifeAssumptions;
  lifeMilestones: LifeMilestone[];
  scheduledTransactions: ScheduledTransaction[];
  savingsGoals: SavingsGoal[];
  timestamp: number;
  description: string;
}

function readBootWorkspace(): {
  user: AuthUser | null;
  vault: UserWorkspaceVault | null;
} {
  const storedUser = loadStoredAuthUser();
  if (!storedUser) {
    return { user: null, vault: null };
  }
  if (storedUser.provider === 'demo') {
    const demoSnapshot = loadDemoWorkspaceSnapshot();
    const mergedDemoUser = demoSnapshot?.profileOverrides
      ? sanitizeAuthUser({ ...storedUser, ...demoSnapshot.profileOverrides })
      : storedUser;
    return { user: mergedDemoUser, vault: demoSnapshot };
  }
  const vault = loadUserWorkspaceVault(storedUser);
  const mergedUser = vault?.profileOverrides
    ? sanitizeAuthUser({ ...storedUser, ...vault.profileOverrides })
    : storedUser;
  return { user: mergedUser, vault };
}

export default function App() {
  const [initialBoot] = useState(() => readBootWorkspace());

  // Authentication user state
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(() => initialBoot.user);
  const [rememberSession, setRememberSession] = useState<boolean>(() => {
    try {
      return Boolean(localStorage.getItem('budgetpal_user'));
    } catch {
      return false;
    }
  });
  const [loginInitialMode, setLoginInitialMode] = useState<'login' | 'signup'>('login');
  const [sessionExpiredNotice, setSessionExpiredNotice] = useState<string>('');
  const [profileInitialTab, setProfileInitialTab] = useState<'profile' | 'preferences' | 'security' | 'data'>('profile');
  const [showMigratedToast, setShowMigratedToast] = useState(false);

  const currentUserRef = useRef<AuthUser | null>(currentUser);
  currentUserRef.current = currentUser;
  const rememberSessionRef = useRef<boolean>(rememberSession);
  rememberSessionRef.current = rememberSession;

  // Daily-cached live INR/USD exchange rate
  const [exchangeRate, setExchangeRate] = useState<ExchangeRateInfo>(
    () => readCachedExchangeRate() || getDefaultExchangeRateInfo()
  );

  const refreshExchangeRate = useCallback(async (force = false) => {
    const info = await fetchDailyExchangeRate(force);
    setExchangeRate(info);
  }, []);

  useEffect(() => {
    let active = true;
    fetchDailyExchangeRate().then((info) => {
      if (active) setExchangeRate(info);
    });
    void testConnection();
    return () => {
      active = false;
    };
  }, []);

  const [pendingAACallback, setPendingAACallback] = useState<PendingAACallbackState | null>(() => {
    const fromLocation = extractAACallbackFromLocation(
      window.location.pathname,
      window.location.search
    );
    if (fromLocation) {
      savePendingAACallback(fromLocation);
      return fromLocation;
    }
    return peekPendingAACallback();
  });

  const [isRestoringSessionForCallback, setIsRestoringSessionForCallback] = useState<boolean>(() => {
    if (initialBoot.user) return false;
    const isCallbackPath = window.location.pathname.replace(/\/+$/, '') === '/aa/callback';
    if (!isCallbackPath && !peekPendingAACallback()) return false;
    try {
      return Boolean(
        window.localStorage.getItem('budgetpal_user') ||
          window.sessionStorage.getItem('budgetpal_user')
      );
    } catch {
      return false;
    }
  });

  // Current SPA route path, synchronized with browser Back/Forward (popstate)
  const [currentPath, setCurrentPath] = useState<string>(() => {
    const normalized = window.location.pathname.replace(/\/+$/, '') || '/';
    if (normalized === '/aa/callback') {
      window.history.replaceState({}, '', '/');
      return '/';
    }
    return window.location.pathname;
  });

  const navigateTo = useCallback((path: string, replace = false) => {
    if (replace) {
      window.history.replaceState({}, '', path);
    } else {
      window.history.pushState({}, '', path);
    }
    setCurrentPath(path);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const handlePopState = () => {
      setCurrentPath(window.location.pathname);
      const active = loadStoredAuthUser();
      if (!active) {
        setCurrentUser(null);
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Theme resolution (light | dark | system)
  useEffect(() => {
    const themePref = currentUser?.theme || 'light';
    const media = window.matchMedia?.('(prefers-color-scheme: dark)');

    const applyTheme = () => {
      const resolved =
        themePref === 'system'
          ? media?.matches
            ? 'dark'
            : 'light'
          : themePref;
      document.documentElement.dataset.theme = resolved;
      document.documentElement.classList.toggle('dark', resolved === 'dark');
    };

    applyTheme();
    if (themePref === 'system' && media) {
      media.addEventListener('change', applyTheme);
      return () => {
        media.removeEventListener('change', applyTheme);
      };
    }

    return () => {
      document.documentElement.dataset.theme = 'light';
      document.documentElement.classList.remove('dark');
    };
  }, [currentUser?.theme]);

  // Currency state (INR vs USD)
  const [currency, setCurrency] = useState<Currency>(() => {
    if (initialBoot.vault?.currency) return initialBoot.vault.currency;
    if (initialBoot.user?.currencyPreference) return initialBoot.user.currencyPreference;
    return 'INR';
  });

  // View Tab state: monthly, yearly, life (Life Roadmap)
  const [activeTab, setActiveTab] = useState<'monthly' | 'yearly' | 'life'>('monthly');

  // Unified Transaction Store (single source of truth for Monthly, Yearly, and Life Roadmap)
  const [transactions, setTransactions] = useState<Transaction[]>(() => {
    if (!initialBoot.user) return [];
    if (initialBoot.vault) {
      return extractTransactionsFromVault(initialBoot.vault);
    }
    if (initialBoot.user.provider === 'demo') return generateDemoTransactions();
    return [];
  });

  // Recurring / Scheduled Bills (shared between Monthly Budget Forecast and Life Roadmap)
  const [scheduledTransactions, setScheduledTransactions] = useState<ScheduledTransaction[]>(() => {
    if (!initialBoot.user) return [];
    if (Array.isArray(initialBoot.vault?.scheduledTransactions)) {
      return initialBoot.vault.scheduledTransactions;
    }
    if (initialBoot.user.provider === 'demo') return DEMO_SCHEDULED_TRANSACTIONS;
    return [];
  });

  // Savings Goals
  const [savingsGoals, setSavingsGoals] = useState<SavingsGoal[]>(() => {
    if (!initialBoot.user) return [];
    if (Array.isArray(initialBoot.vault?.savingsGoals)) {
      return initialBoot.vault.savingsGoals;
    }
    if (initialBoot.user.provider === 'demo') return generateDemoSavingsGoals();
    return [];
  });

  // In-app Budget Notifications (strictly once per category per month)
  const [notifications, setNotifications] = useState<InAppNotification[]>(() => {
    if (!initialBoot.user) return [];
    if (Array.isArray(initialBoot.vault?.notifications)) {
      return initialBoot.vault.notifications;
    }
    return [];
  });

  const [sentAlertKeys, setSentAlertKeys] = useState<string[]>(() => {
    if (!initialBoot.user) return [];
    if (Array.isArray(initialBoot.vault?.sentAlertKeys)) {
      return initialBoot.vault.sentAlertKeys;
    }
    return [];
  });

  // Life Roadmap Baseline Finances & Assumptions
  const [lifeBaseline, setLifeBaseline] = useState<LifeBaseline>(() => {
    if (initialBoot.vault?.lifeBaseline) return initialBoot.vault.lifeBaseline;
    if (initialBoot.user?.provider === 'demo') return DEMO_LIFE_BASELINE;
    return EMPTY_LIFE_BASELINE;
  });

  const [lifeAssumptions, setLifeAssumptions] = useState<LifeAssumptions>(() => {
    if (initialBoot.vault?.lifeAssumptions) return initialBoot.vault.lifeAssumptions;
    if (initialBoot.user?.provider === 'demo') return DEMO_LIFE_ASSUMPTIONS;
    return DEFAULT_LIFE_ASSUMPTIONS;
  });

  // Life Roadmap Milestones
  const [lifeMilestones, setLifeMilestones] = useState<LifeMilestone[]>(() => {
    if (!initialBoot.user) return [];
    if (Array.isArray(initialBoot.vault?.lifeMilestones)) {
      return initialBoot.vault.lifeMilestones.map((item) => ({
        ...item,
        title: sanitizePlainText(item.title || '', 100) || 'Milestone',
        emoji: item.emoji && item.emoji.length > 2 ? item.emoji : 'Target',
      }));
    }
    if (initialBoot.user.provider === 'demo') return DEMO_LIFE_MILESTONES;
    return [];
  });

  // Category Monthly Limits
  const [categoryLimits, setCategoryLimits] = useState<CategoryLimit[]>(() => {
    if (Array.isArray(initialBoot.vault?.categoryLimits) && initialBoot.vault.categoryLimits.length > 0) {
      return initialBoot.vault.categoryLimits.map((item) => ({
        ...item,
        emoji: '',
      }));
    }
    if (initialBoot.user?.provider === 'demo') return DEFAULT_CATEGORY_LIMITS;
    return buildZeroCategoryLimits(
      initialBoot.user?.currencyPreference || 'INR'
    );
  });

  // First-Run Backup Banner state
  const [backupBannerDismissed, setBackupBannerDismissed] = useState<boolean>(() => {
    if (!initialBoot.user || initialBoot.user.provider === 'demo') return true;
    return Boolean(initialBoot.vault?.backupBannerDismissed);
  });

  // Onboarding wizard visibility (non-blocking inline setup after first sign-up)
  const [isOnboardingOpen, setIsOnboardingOpen] = useState<boolean>(() => {
    if (!initialBoot.user || initialBoot.user.provider === 'demo') return false;
    return Boolean(!initialBoot.vault && initialBoot.user.onboardingCompleted === false);
  });

  // Modals state
  const [isAIOpen, setIsAIOpen] = useState(false);
  const [aiMode, setAiMode] = useState<'ask' | 'review'>('ask');
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [isAAOpen, setIsAAOpen] = useState(false);
  const [isReportsOpen, setIsReportsOpen] = useState(false);
  const [isAddTxOpen, setIsAddTxOpen] = useState(false);
  const [preselectedCategory, setPreselectedCategory] = useState<Category | undefined>();
  const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null);
  const [isResetOpen, setIsResetOpen] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);

  // Undo / Backup / Notification Toast state
  const [undoBackup, setUndoBackup] = useState<UndoBackup | null>(null);
  const [showUndoBanner, setShowUndoBanner] = useState(false);
  const [showRestoredToast, setShowRestoredToast] = useState(false);
  const [txUndoState, setTxUndoState] = useState<{
    message: string;
    prevTransactions: Transaction[];
  } | null>(null);
  const [budgetAlertToast, setBudgetAlertToast] = useState<InAppNotification | null>(null);

  const [resetFlags, setResetFlags] = useState<{ monthly: boolean; yearly: boolean; life: boolean }>(() => {
    if (initialBoot.vault?.resetFlags) {
      return {
        monthly: Boolean(initialBoot.vault.resetFlags.monthly),
        yearly: Boolean(initialBoot.vault.resetFlags.yearly),
        life: Boolean(initialBoot.vault.resetFlags.life),
      };
    }
    return { monthly: false, yearly: false, life: false };
  });

  const safeTransactions = useMemo(
    () => (Array.isArray(transactions) ? transactions : []),
    [transactions]
  );

  // Auto-dismiss transaction undo toast after 6s
  useEffect(() => {
    if (!txUndoState) return;
    const timer = window.setTimeout(() => setTxUndoState(null), 6000);
    return () => window.clearTimeout(timer);
  }, [txUndoState]);

  // Auto-dismiss budget alert toast after 6s
  useEffect(() => {
    if (!budgetAlertToast) return;
    const timer = window.setTimeout(() => setBudgetAlertToast(null), 6000);
    return () => window.clearTimeout(timer);
  }, [budgetAlertToast]);

  // Persist workspace inside the signed-in user's isolated vault OR device-local demo snapshot
  useEffect(() => {
    if (!currentUser) return;
    const snapshot: UserWorkspaceVault = {
      currency,
      transactions: safeTransactions,
      categoryLimits,
      lifeBaseline,
      lifeAssumptions,
      lifeMilestones,
      scheduledTransactions,
      savingsGoals,
      notifications,
      sentAlertKeys,
      resetFlags,
      backupBannerDismissed,
      profileOverrides: {
        name: currentUser.name,
        bio: currentUser.bio,
        primaryGoal: currentUser.primaryGoal,
        avatarColor: currentUser.avatarColor,
        monthlyIncome: currentUser.monthlyIncome,
        monthlyIncomeCurrency: currentUser.monthlyIncomeCurrency,
        currencyPreference: currentUser.currencyPreference,
        alertThreshold: currentUser.alertThreshold,
        categoryThresholds: currentUser.categoryThresholds,
        aiEnabled: currentUser.aiEnabled,
        aiAdvisorStyle: currentUser.aiAdvisorStyle,
        regionalSettings: currentUser.regionalSettings,
        notificationSettings: currentUser.notificationSettings,
        theme: currentUser.theme,
        onboardingCompleted: currentUser.onboardingCompleted,
      },
    };
    if (currentUser.provider === 'demo') {
      saveDemoWorkspaceSnapshot(snapshot);
    } else {
      saveUserWorkspaceVault(currentUser, snapshot);
    }
  }, [
    currentUser,
    currency,
    safeTransactions,
    categoryLimits,
    lifeBaseline,
    lifeAssumptions,
    lifeMilestones,
    scheduledTransactions,
    savingsGoals,
    notifications,
    sentAlertKeys,
    resetFlags,
    backupBannerDismissed,
  ]);

  // Firebase Auth Session Lifecycle: silent refresh + reload rehydration + expiry cleanup
  useEffect(() => {
    const unsubscribe = subscribeAuthLifecycle({
      getActiveUser: () => currentUserRef.current,
      onSessionSynced: (verifiedUser, idToken) => {
        setInMemoryAccessToken(idToken);
        const existingActive = currentUserRef.current;
        if (existingActive && existingActive.provider !== 'demo') {
          if (existingActive.email.toLowerCase() === verifiedUser.email.toLowerCase()) {
            return;
          }
        }
        if (!existingActive) {
          const hasStoredMeta = Boolean(
            window.localStorage.getItem('budgetpal_user') ||
              window.sessionStorage.getItem('budgetpal_user')
          );
          if (!hasStoredMeta) {
            return;
          }
        }
        const remember = rememberSessionRef.current;
        const baseUser = persistAuthUserSession(
          verifiedUser,
          remember,
          window.localStorage,
          window.sessionStorage,
          idToken
        );
        const vault = loadUserWorkspaceVault(baseUser);
        const hydrated = vault?.profileOverrides
          ? sanitizeAuthUser({ ...baseUser, ...vault.profileOverrides })
          : baseUser;
        if (vault) {
          setCurrency(vault.currency || hydrated.currencyPreference || 'INR');
          setTransactions(extractTransactionsFromVault(vault));
          setCategoryLimits(
            Array.isArray(vault.categoryLimits) && vault.categoryLimits.length > 0
              ? vault.categoryLimits
              : buildZeroCategoryLimits(vault.currency || hydrated.currencyPreference || 'INR')
          );
          setLifeBaseline(vault.lifeBaseline || EMPTY_LIFE_BASELINE);
          setLifeAssumptions(vault.lifeAssumptions || DEFAULT_LIFE_ASSUMPTIONS);
          setLifeMilestones(Array.isArray(vault.lifeMilestones) ? vault.lifeMilestones : []);
          setScheduledTransactions(
            Array.isArray(vault.scheduledTransactions) ? vault.scheduledTransactions : []
          );
          setSavingsGoals(Array.isArray(vault.savingsGoals) ? vault.savingsGoals : []);
          setNotifications(Array.isArray(vault.notifications) ? vault.notifications : []);
          setSentAlertKeys(Array.isArray(vault.sentAlertKeys) ? vault.sentAlertKeys : []);
          setResetFlags(vault.resetFlags || { monthly: false, yearly: false, life: false });
          setBackupBannerDismissed(Boolean(vault.backupBannerDismissed));
          setIsOnboardingOpen(false);
        }
        setCurrentUser(hydrated);
        setIsRestoringSessionForCallback(false);
      },
      onSessionExpired: (reason) => {
        setIsRestoringSessionForCallback(false);
        endUserSessionOnly(window.localStorage, window.sessionStorage, {
          preserveDemoMigration: hasPendingDemoMigration(),
        });
        setCurrentUser(null);
        setRememberSession(false);
        setTransactions([]);
        setCategoryLimits(buildZeroCategoryLimits('INR'));
        setLifeBaseline(EMPTY_LIFE_BASELINE);
        setLifeAssumptions(DEFAULT_LIFE_ASSUMPTIONS);
        setLifeMilestones([]);
        setScheduledTransactions([]);
        setSavingsGoals([]);
        setNotifications([]);
        setSentAlertKeys([]);
        setIsOnboardingOpen(false);
        setIsProfileOpen(false);
        setIsAIOpen(false);
        setIsImportOpen(false);
        setIsAAOpen(false);
        setIsReportsOpen(false);
        setIsAddTxOpen(false);
        setEditingTransaction(null);
        setIsResetOpen(false);
        setSessionExpiredNotice(reason);
        navigateTo('/', true);
      },
    });
    return unsubscribe;
  }, [navigateTo]);

  // Safety timeout if returning from AA redirect when stored session cannot be rehydrated
  useEffect(() => {
    if (!isRestoringSessionForCallback || currentUser) return;
    const timer = window.setTimeout(() => setIsRestoringSessionForCallback(false), 2500);
    return () => window.clearTimeout(timer);
  }, [isRestoringSessionForCallback, currentUser]);

  // Automatically open AA Connect Modal when returning from AA approval screen
  useEffect(() => {
    if (currentUser && currentUser.provider !== 'demo' && pendingAACallback) {
      setIsAAOpen(true);
    }
  }, [currentUser, pendingAACallback]);

  // Recurring Transaction Auto-Generation (idempotent per period YYYY-MM / YYYY-W## / YYYY)
  useEffect(() => {
    if (!currentUser || scheduledTransactions.length === 0) return;
    if (!scheduledTransactions.some((s) => s.isActive)) return;

    const { generatedTransactions, updatedScheduled } = generateDueRecurringTransactions({
      scheduledTransactions,
      existingTransactions: safeTransactions,
      usdToInrRate: exchangeRate.rate,
    });

    if (generatedTransactions.length > 0) {
      setTransactions((prev) => [...generatedTransactions, ...prev]);
      setScheduledTransactions(updatedScheduled);
    }
  }, [currentUser, scheduledTransactions, safeTransactions, exchangeRate.rate]);

  // Monthly Category Budget Notifications — strictly once per category per month
  useEffect(() => {
    if (!currentUser) return;
    if (currentUser.notificationSettings?.categoryAlerts === false) return;

    const now = new Date();
    const currentYearMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const monthTxs = safeTransactions.filter(
      (t) => t.date.startsWith(currentYearMonth) && t.type === 'expense'
    );

    const newNotifications: InAppNotification[] = [];
    const newKeys: string[] = [];

    categoryLimits
      .filter((cl) => cl.type !== 'income')
      .forEach((cl) => {
        const limit = getCategoryLimitDisplayAmount(cl, currency, exchangeRate.rate);
        if (limit <= 0) return;

        const spent = monthTxs
          .filter((t) => t.category === cl.category)
          .reduce(
            (sum, t) => sum + getTransactionDisplayAmount(t, currency, exchangeRate.rate),
            0
          );
        const pct = Math.round((spent / limit) * 100);
        const threshold =
          currentUser.categoryThresholds?.[cl.category] ??
          currentUser.alertThreshold ??
          80;

        if (pct < threshold) return;

        const key = `${currentYearMonth}::${cl.category}`;
        if (sentAlertKeys.includes(key)) return;

        const isOver = spent > limit;
        const message = isOver
          ? `${cl.category} exceeded its monthly limit (${formatCurrency(spent, currency)} of ${formatCurrency(limit, currency)} · ${pct}%).`
          : `${cl.category} reached ${pct}% of its monthly limit (alert threshold: ${threshold}%).`;

        newKeys.push(key);
        newNotifications.push({
          id: `notif-${currentYearMonth}-${cl.category.replace(/\s+/g, '-')}-${Date.now()}`,
          key,
          title: isOver ? `${cl.category} Over Budget` : `${cl.category} Near Limit`,
          message,
          category: cl.category,
          monthKey: currentYearMonth,
          createdAt: new Date().toISOString(),
          read: false,
          severity: isOver ? 'danger' : 'warning',
        });
      });

    if (newNotifications.length > 0) {
      setSentAlertKeys((prev) => [...prev, ...newKeys]);
      setNotifications((prev) => [...newNotifications, ...prev].slice(0, 50));
      setBudgetAlertToast(newNotifications[0]);

      if (
        currentUser.notificationSettings?.browserAlerts &&
        typeof Notification !== 'undefined' &&
        Notification.permission === 'granted'
      ) {
        try {
          new Notification(newNotifications[0].title, {
            body: newNotifications[0].message,
          });
        } catch {
          // Ignore browser Notification exceptions
        }
      }
    }
  }, [
    currentUser,
    safeTransactions,
    categoryLimits,
    currency,
    exchangeRate.rate,
    sentAlertKeys,
  ]);

  // Check if any category has reached its configured alert threshold in the current month
  const hasOverage = useMemo(() => {
    if (currentUser?.notificationSettings?.categoryAlerts === false) return false;
    const now = new Date();
    const currentYearMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const monthTxs = safeTransactions.filter(
      (t) => t.date.startsWith(currentYearMonth) && t.type === 'expense'
    );

    return categoryLimits
      .filter((cl) => cl.type !== 'income')
      .some((cl) => {
        const limit = getCategoryLimitDisplayAmount(cl, currency, exchangeRate.rate);
        if (limit <= 0) return false;
        const spent = monthTxs
          .filter((t) => t.category === cl.category)
          .reduce((sum, t) => sum + getTransactionDisplayAmount(t, currency, exchangeRate.rate), 0);
        const pct = (spent / limit) * 100;
        const threshold =
          currentUser?.categoryThresholds?.[cl.category] ??
          currentUser?.alertThreshold ??
          80;
        return pct >= threshold;
      });
  }, [
    safeTransactions,
    categoryLimits,
    currency,
    exchangeRate.rate,
    currentUser?.alertThreshold,
    currentUser?.categoryThresholds,
    currentUser?.notificationSettings?.categoryAlerts,
  ]);

  // Handler: Update category limit (preserves exact base amount & currency for lossless round-trip)
  const handleUpdateLimit = (category: Category, newLimit: number) => {
    const safeLimit = Math.max(0, Number.isFinite(newLimit) ? newLimit : 0);
    setCategoryLimits((prev) =>
      prev.map((cl) => {
        if (cl.category !== category) return cl;
        return {
          ...cl,
          baseLimitAmount: safeLimit,
          baseLimitCurrency: currency,
          limitINR: Math.round(convertExactAmount(safeLimit, currency, 'INR', exchangeRate.rate)),
          limitUSD: convertExactAmount(safeLimit, currency, 'USD', exchangeRate.rate),
        };
      })
    );
  };

  // Handler: Add transaction into unified ledger
  const handleAddTransaction = (tx: Omit<Transaction, 'id'>) => {
    const sanitizedTx: Transaction = {
      ...tx,
      title: sanitizePlainText(tx.title, 120) || 'Transaction',
      notes: tx.notes ? sanitizePlainText(tx.notes, 200) || undefined : undefined,
      transferToAccount: tx.transferToAccount
        ? sanitizePlainText(tx.transferToAccount, 80) || undefined
        : undefined,
      id: `tx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    };

    const snapshot = [...safeTransactions];
    setTransactions((prev) => [sanitizedTx, ...prev]);
    setTxUndoState({
      message: `Added "${sanitizedTx.title}"`,
      prevTransactions: snapshot,
    });
    setResetFlags((prev) => ({
      ...prev,
      monthly: false,
      yearly: false,
    }));
  };

  // Handler: Edit existing transaction with instant Undo snapshot
  const handleEditTransaction = (updatedTx: Transaction) => {
    const sanitizedTx: Transaction = {
      ...updatedTx,
      title: sanitizePlainText(updatedTx.title, 120) || 'Transaction',
      notes: updatedTx.notes ? sanitizePlainText(updatedTx.notes, 200) || undefined : undefined,
      transferToAccount: updatedTx.transferToAccount
        ? sanitizePlainText(updatedTx.transferToAccount, 80) || undefined
        : undefined,
    };

    const snapshot = [...safeTransactions];
    setTransactions((prev) =>
      prev.map((t) => (t.id === sanitizedTx.id ? sanitizedTx : t))
    );
    setTxUndoState({
      message: `Updated "${sanitizedTx.title}"`,
      prevTransactions: snapshot,
    });
    setEditingTransaction(null);
  };

  // Handler: Delete transaction with Undo toast
  const handleDeleteTransaction = (id: string) => {
    const target = safeTransactions.find((t) => t.id === id);
    const snapshot = [...safeTransactions];
    setTransactions((prev) => prev.filter((t) => t.id !== id));
    if (target) {
      setTxUndoState({
        message: `Deleted "${target.title}"`,
        prevTransactions: snapshot,
      });
    }
  };

  // Handler: Bulk delete transactions with Undo toast
  const handleBulkDeleteTransactions = (ids: string[]) => {
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    const snapshot = [...safeTransactions];
    setTransactions((prev) => prev.filter((t) => !idSet.has(t.id)));
    setTxUndoState({
      message: `Deleted ${ids.length} selected transaction${ids.length === 1 ? '' : 's'}`,
      prevTransactions: snapshot,
    });
  };

  const handleUndoTxAction = () => {
    if (!txUndoState) return;
    setTransactions(txUndoState.prevTransactions);
    setTxUndoState(null);
  };

  const handleCreateRecurringFromModal = (sched: Omit<ScheduledTransaction, 'id'>) => {
    const id = `sched-${Date.now()}`;
    setScheduledTransactions((prev) => [...prev, { ...sched, id, lastGeneratedPeriod: undefined }]);
  };

  // Handler: Custom categories management
  const handleAddCustomCategory = (newCat: CategoryLimit) => {
    setCategoryLimits((prev) => [...prev, newCat]);
  };

  const handleDeleteCustomCategory = (categoryName: string) => {
    setCategoryLimits((prev) =>
      prev.filter((c) => !(c.isCustom && c.category === categoryName))
    );
  };

  const handleResetDefaultCategories = () => {
    setCategoryLimits(DEFAULT_CATEGORY_LIMITS);
  };

  // Handler: Import transactions from CSV or statement into unified ledger
  const handleImportTransactions = (newTxs: Array<Omit<Transaction, 'id'>>) => {
    const prepared: Transaction[] = newTxs.map((t, idx) => ({
      ...t,
      title: sanitizePlainText(t.title, 120) || 'Imported Transaction',
      notes: t.notes ? sanitizePlainText(t.notes, 200) || undefined : undefined,
      transferToAccount: t.transferToAccount
        ? sanitizePlainText(t.transferToAccount, 80) || undefined
        : undefined,
      id: `tx-import-${Date.now()}-${idx}`,
    }));

    const snapshot = [...safeTransactions];
    setTransactions((prev) => [...prepared, ...prev]);
    setTxUndoState({
      message: `Imported ${prepared.length} transaction${prepared.length === 1 ? '' : 's'}`,
      prevTransactions: snapshot,
    });
    setResetFlags((prev) => ({
      ...prev,
      monthly: false,
      yearly: false,
    }));
  };

  // Handler: Deduplicated import of transactions fetched via Account Aggregator
  const handleImportAATransactions = (incomingTxs: Transaction[]): number => {
    if (!Array.isArray(incomingTxs) || incomingTxs.length === 0) return 0;

    const existingIds = new Set(safeTransactions.map((t) => t.id));
    const existingFingerprints = new Set(
      safeTransactions
        .filter((t) => t.source === 'aa_sync')
        .map((t) => `${t.date}::${t.title.toLowerCase()}::${t.amountINR}`)
    );

    const prepared: Transaction[] = [];
    for (const rawTx of incomingTxs) {
      const sanitizedTitle = sanitizePlainText(rawTx.title, 120) || 'Account Aggregator Entry';
      const fingerprint = `${rawTx.date}::${sanitizedTitle.toLowerCase()}::${rawTx.amountINR}`;
      if (existingIds.has(rawTx.id) || existingFingerprints.has(fingerprint)) {
        continue;
      }
      existingIds.add(rawTx.id);
      existingFingerprints.add(fingerprint);
      prepared.push({
        ...rawTx,
        title: sanitizedTitle,
        notes: rawTx.notes ? sanitizePlainText(rawTx.notes, 200) || undefined : undefined,
        source: 'aa_sync',
      });
    }

    if (prepared.length === 0) return 0;

    const snapshot = [...safeTransactions];
    setTransactions((prev) => [...prepared, ...prev]);
    setTxUndoState({
      message: `Synced ${prepared.length} Account Aggregator transaction${prepared.length === 1 ? '' : 's'}`,
      prevTransactions: snapshot,
    });
    setResetFlags((prev) => ({
      ...prev,
      monthly: false,
      yearly: false,
    }));

    if (currentUser && currentUser.provider !== 'demo') {
      void syncUserProfileToFirestore(currentUser).catch(() => {});
    }

    return prepared.length;
  };

  // Non-destructive currency toggle: only switches display preference without mutating stored source figures
  const handleCurrencyChange = useCallback(
    (nextCurrency: Currency) => {
      if (nextCurrency === currency) return;
      setCurrency(nextCurrency);
      if (currentUser) {
        const updatedUser = sanitizeAuthUser({
          ...currentUser,
          currencyPreference: nextCurrency,
        });
        setCurrentUser(updatedUser);
        const serialized = JSON.stringify(updatedUser);
        if (rememberSession) {
          localStorage.setItem('budgetpal_user', serialized);
        } else {
          sessionStorage.setItem('budgetpal_user', serialized);
        }
      }
    },
    [currency, currentUser, rememberSession]
  );

  const handleOpenAdd = (cat?: Category) => {
    setEditingTransaction(null);
    setPreselectedCategory(cat);
    setIsAddTxOpen(true);
  };

  const handleOpenEditTransaction = (tx: Transaction) => {
    setPreselectedCategory(undefined);
    setEditingTransaction(tx);
    setIsAddTxOpen(true);
  };

  const handleOpenAI = (mode: 'ask' | 'review' = 'ask') => {
    setAiMode(mode);
    setIsAIOpen(true);
  };

  // Handler: Reset budgets / transactions with snapshot backup & undo
  const handleReset = (options: {
    scope: 'active' | 'all';
    resetBudgetsToZero: boolean;
    clearTransactions: boolean;
    resetMilestones?: boolean;
  }) => {
    const backup: UndoBackup = {
      transactions: [...safeTransactions],
      categoryLimits: [...categoryLimits],
      lifeBaseline: { ...lifeBaseline },
      lifeAssumptions: { ...lifeAssumptions },
      lifeMilestones: [...lifeMilestones],
      scheduledTransactions: [...scheduledTransactions],
      savingsGoals: [...savingsGoals],
      timestamp: Date.now(),
      description:
        options.scope === 'all'
          ? 'Full Workspace Reset to 0'
          : `Reset ${
              activeTab === 'monthly'
                ? 'Monthly Budgets'
                : activeTab === 'yearly'
                ? 'Yearly View'
                : 'Life Roadmap'
            } to 0`,
    };

    setUndoBackup(backup);

    if (options.scope === 'active') {
      if (activeTab === 'life') {
        if (options.resetBudgetsToZero || options.clearTransactions) {
          setLifeBaseline({
            incomeINR: 0,
            incomeUSD: 0,
            expenseINR: 0,
            expenseUSD: 0,
          });
          setLifeAssumptions(DEFAULT_LIFE_ASSUMPTIONS);
        }
        if (options.resetMilestones) {
          setLifeMilestones([]);
        }
      } else {
        if (options.clearTransactions) {
          setTransactions([]);
        }
        if (options.resetBudgetsToZero) {
          setCategoryLimits((prev) =>
            prev.map((cl) => ({
              ...cl,
              baseLimitAmount: 0,
              baseLimitCurrency: currency,
              limitINR: 0,
              limitUSD: 0,
            }))
          );
        }
      }
    } else {
      if (options.clearTransactions) {
        setTransactions([]);
      }
      if (options.resetBudgetsToZero) {
        setCategoryLimits((prev) =>
          prev.map((cl) => ({
            ...cl,
            baseLimitAmount: 0,
            baseLimitCurrency: currency,
            limitINR: 0,
            limitUSD: 0,
          }))
        );
        setLifeBaseline({
          incomeINR: 0,
          incomeUSD: 0,
          expenseINR: 0,
          expenseUSD: 0,
        });
        setLifeAssumptions(DEFAULT_LIFE_ASSUMPTIONS);
      }
      if (options.resetMilestones) {
        setLifeMilestones([]);
      }
    }

    setResetFlags((prev) => {
      if (options.scope === 'all') {
        return { monthly: true, yearly: true, life: true };
      }
      return { ...prev, [activeTab]: true };
    });
    setShowUndoBanner(true);
  };

  // Handler: Monthly category reset with snapshot backup & reset flag tracking
  const handleResetMonthlyCategories = (mode: 'spend' | 'zero', yearMonthPrefix: string) => {
    const backup: UndoBackup = {
      transactions: [...safeTransactions],
      categoryLimits: [...categoryLimits],
      lifeBaseline: { ...lifeBaseline },
      lifeAssumptions: { ...lifeAssumptions },
      lifeMilestones: [...lifeMilestones],
      scheduledTransactions: [...scheduledTransactions],
      savingsGoals: [...savingsGoals],
      timestamp: Date.now(),
      description:
        mode === 'spend'
          ? `Cleared monthly expenses for ${yearMonthPrefix}`
          : 'Cleared monthly expenses & reset category limits to 0',
    };
    setUndoBackup(backup);

    setTransactions((prev) =>
      prev.filter((t) => !(t.type === 'expense' && t.date.startsWith(yearMonthPrefix)))
    );

    if (mode === 'zero') {
      setCategoryLimits((prev) =>
        prev.map((cl) => ({
          ...cl,
          baseLimitAmount: 0,
          baseLimitCurrency: currency,
          limitINR: 0,
          limitUSD: 0,
        }))
      );
    }

    setResetFlags((prev) => ({ ...prev, monthly: true }));
    setShowUndoBanner(true);
  };

  // Handler: Undo reset action
  const handleUndoReset = () => {
    if (!undoBackup) return;

    setTransactions([...undoBackup.transactions]);
    setCategoryLimits(undoBackup.categoryLimits);
    setLifeBaseline(undoBackup.lifeBaseline);
    setLifeAssumptions(undoBackup.lifeAssumptions);
    setLifeMilestones(undoBackup.lifeMilestones);
    setScheduledTransactions(undoBackup.scheduledTransactions);
    setSavingsGoals(undoBackup.savingsGoals || []);

    setResetFlags({ monthly: false, yearly: false, life: false });
    setShowUndoBanner(false);
    setShowRestoredToast(true);
    setTimeout(() => setShowRestoredToast(false), 4500);
  };

  // Handler: Restore demo sample data (explicitly requested by user)
  const handleRestoreDemoData = () => {
    const backup: UndoBackup = {
      transactions: [...safeTransactions],
      categoryLimits: [...categoryLimits],
      lifeBaseline: { ...lifeBaseline },
      lifeAssumptions: { ...lifeAssumptions },
      lifeMilestones: [...lifeMilestones],
      scheduledTransactions: [...scheduledTransactions],
      savingsGoals: [...savingsGoals],
      timestamp: Date.now(),
      description: 'Data prior to Demo Sample Restore',
    };
    setUndoBackup(backup);

    setTransactions(generateDemoTransactions());
    setCategoryLimits(DEFAULT_CATEGORY_LIMITS);
    setLifeBaseline(DEMO_LIFE_BASELINE);
    setLifeAssumptions(DEMO_LIFE_ASSUMPTIONS);
    setLifeMilestones(DEMO_LIFE_MILESTONES);
    setScheduledTransactions(DEMO_SCHEDULED_TRANSACTIONS);
    setSavingsGoals(generateDemoSavingsGoals());
    setResetFlags({ monthly: false, yearly: false, life: false });

    setShowUndoBanner(true);
  };

  // Export complete JSON backup & dismiss first-run banner
  const handleExportJsonBackup = () => {
    const payload = {
      app: 'BudgetPal',
      schemaVersion: 3,
      exportedAt: new Date().toISOString(),
      accountEmail: currentUser?.email || '',
      data: {
        currency,
        transactions: safeTransactions,
        categoryLimits,
        lifeBaseline,
        lifeAssumptions,
        lifeMilestones,
        scheduledTransactions,
        savingsGoals,
      },
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `budgetpal-backup-${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    setBackupBannerDismissed(true);
  };

  // Import JSON backup or CSV transactions with strict validation & sanitization
  const handleImportBackup = (
    content: string,
    fileName: string
  ): { ok: boolean; message: string } => {
    const lowerName = fileName.toLowerCase();
    const looksLikeJson = lowerName.endsWith('.json') || content.trim().startsWith('{');

    if (looksLikeJson) {
      try {
        const sanitizedVault = parseAndSanitizeBackupVault(
          content,
          DEFAULT_CATEGORY_LIMITS,
          EMPTY_LIFE_BASELINE
        );
        setCurrency(sanitizedVault.currency);
        setTransactions(sanitizedVault.transactions);
        setCategoryLimits(sanitizedVault.categoryLimits);
        setLifeBaseline(sanitizedVault.lifeBaseline);
        setLifeAssumptions(sanitizedVault.lifeAssumptions || DEFAULT_LIFE_ASSUMPTIONS);
        setLifeMilestones(sanitizedVault.lifeMilestones);
        setScheduledTransactions(sanitizedVault.scheduledTransactions || []);
        setSavingsGoals(sanitizedVault.savingsGoals || []);
        setResetFlags({ monthly: false, yearly: false, life: false });
        setBackupBannerDismissed(true);
        const totalTx = sanitizedVault.transactions.length;
        return {
          ok: true,
          message: `Restored backup (${totalTx} transaction${totalTx === 1 ? '' : 's'}).`,
        };
      } catch (err: any) {
        return {
          ok: false,
          message: err?.message || 'Unable to import JSON backup.',
        };
      }
    }

    const parsedCsv = parseTransactionsCSV(content, currency, exchangeRate.rate);
    if (parsedCsv.length === 0) {
      return {
        ok: false,
        message: 'No valid transactions were found in that CSV file.',
      };
    }

    handleImportTransactions(parsedCsv);
    return {
      ok: true,
      message: `Imported ${parsedCsv.length} transaction${parsedCsv.length === 1 ? '' : 's'} from CSV.`,
    };
  };

  // Split reset: Reset category limits to zero while preserving transactions
  const handleResetCategoryLimits = () => {
    setCategoryLimits((prev) =>
      prev.map((cl) => ({
        ...cl,
        baseLimitAmount: 0,
        baseLimitCurrency: currency,
        limitINR: 0,
        limitUSD: 0,
      }))
    );
  };

  // Split reset: Permanently delete all transactions for the active account
  const handleDeleteAllTransactions = () => {
    setTransactions([]);
    setUndoBackup(null);
    setResetFlags({ monthly: true, yearly: true, life: false });
    setShowUndoBanner(false);
  };

  // Delete Account permanently via Firebase Auth + clear browser vault & session
  const handleDeleteAccount = async (
    confirmText: string,
    currentPassword?: string
  ): Promise<{ ok: boolean; message?: string }> => {
    if (!currentUser) return { ok: false, message: 'No active session.' };
    if (confirmText.trim() !== 'DELETE ACCOUNT') {
      return { ok: false, message: 'Please type DELETE ACCOUNT to confirm.' };
    }

    if (currentUser.provider !== 'demo') {
      try {
        await deleteFirebaseAccount({
          provider: currentUser.provider,
          currentPassword,
        });
      } catch (err: any) {
        return { ok: false, message: err?.message || 'Unable to delete account.' };
      }
      clearUserWorkspaceVault(currentUser);
    } else {
      clearDemoWorkspaceAndMigration();
    }

    await signOutFirebaseAuth();
    endUserSessionOnly();

    setCurrentUser(null);
    setRememberSession(false);
    setTransactions([]);
    setCategoryLimits(buildZeroCategoryLimits('INR'));
    setLifeBaseline(EMPTY_LIFE_BASELINE);
    setLifeAssumptions(DEFAULT_LIFE_ASSUMPTIONS);
    setLifeMilestones([]);
    setScheduledTransactions([]);
    setSavingsGoals([]);
    setNotifications([]);
    setSentAlertKeys([]);
    setIsOnboardingOpen(false);
    setUndoBackup(null);
    setResetFlags({ monthly: false, yearly: false, life: false });
    setBackupBannerDismissed(false);
    setActiveTab('monthly');
    setCurrency('INR');
    setShowUndoBanner(false);
    setShowRestoredToast(false);
    setTxUndoState(null);
    setBudgetAlertToast(null);
    setIsProfileOpen(false);
    setLoginInitialMode('login');
    navigateTo('/', true);
    return { ok: true };
  };

  const handleTriggerTestNotification = (): string => {
    const now = new Date();
    const currentYearMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const monthTxs = safeTransactions.filter(
      (t) => t.date.startsWith(currentYearMonth) && t.type === 'expense'
    );

    const triggered = categoryLimits
      .filter((cl) => cl.type !== 'income')
      .filter((cl) => {
        const limit = getCategoryLimitDisplayAmount(cl, currency, exchangeRate.rate);
        if (limit <= 0) return false;
        const spent = monthTxs
          .filter((t) => t.category === cl.category)
          .reduce((sum, t) => sum + getTransactionDisplayAmount(t, currency, exchangeRate.rate), 0);
        const pct = (spent / limit) * 100;
        const threshold =
          currentUser?.categoryThresholds?.[cl.category] ??
          currentUser?.alertThreshold ??
          80;
        return pct >= threshold;
      });

    const summary =
      triggered.length > 0
        ? `Budget alert active for ${triggered.map((t) => t.category).join(', ')}.`
        : 'Test alert sent. Budget threshold monitoring is active.';

    if (
      currentUser?.notificationSettings?.browserAlerts &&
      typeof Notification !== 'undefined' &&
      Notification.permission === 'granted'
    ) {
      try {
        new Notification('BudgetPal Budget Alert', { body: summary });
      } catch {
        // Ignore if Notification constructor is blocked by browser environment
      }
    }

    return summary;
  };

  // Auth Handlers with Per-Account Vaults, Demo Data Migration & Session-Only Sign-Out
  const handleLogin = (
    user: AuthUser,
    rememberMe = false,
    idToken?: string,
    options?: { isNewUser?: boolean }
  ) => {
    const baseUser = persistAuthUserSession(
      user,
      rememberMe,
      window.localStorage,
      window.sessionStorage,
      idToken
    );

    const existingVault =
      baseUser.provider === 'demo' ? null : loadUserWorkspaceVault(baseUser);
    const pendingDemoSnapshot =
      baseUser.provider !== 'demo' && !existingVault && hasPendingDemoMigration()
        ? loadDemoWorkspaceSnapshot()
        : null;

    const demoPrefs = pendingDemoSnapshot?.profileOverrides
      ? (({ name: _demoName, ...rest }) => rest)(pendingDemoSnapshot.profileOverrides)
      : undefined;

    const hydratedUser = existingVault?.profileOverrides
      ? sanitizeAuthUser({ ...baseUser, ...existingVault.profileOverrides })
      : demoPrefs
      ? sanitizeAuthUser({ ...baseUser, ...demoPrefs })
      : baseUser;

    if ((existingVault?.profileOverrides || demoPrefs) && hydratedUser.provider !== 'demo') {
      const serialized = JSON.stringify(hydratedUser);
      if (rememberMe) {
        window.localStorage.setItem('budgetpal_user', serialized);
      } else {
        window.sessionStorage.setItem('budgetpal_user', serialized);
      }
    }

    setRememberSession(rememberMe && hydratedUser.provider !== 'demo');
    setSessionExpiredNotice('');
    setLoginInitialMode('login');
    setActiveTab('monthly');

    if (hydratedUser.provider === 'demo') {
      const existingDemo = loadDemoWorkspaceSnapshot();
      if (existingDemo) {
        setCurrency(existingDemo.currency || 'INR');
        const extracted = extractTransactionsFromVault(existingDemo);
        setTransactions(extracted.length > 0 ? extracted : generateDemoTransactions());
        setCategoryLimits(
          Array.isArray(existingDemo.categoryLimits) && existingDemo.categoryLimits.length > 0
            ? existingDemo.categoryLimits
            : DEFAULT_CATEGORY_LIMITS
        );
        setLifeBaseline(existingDemo.lifeBaseline || DEMO_LIFE_BASELINE);
        setLifeAssumptions(existingDemo.lifeAssumptions || DEMO_LIFE_ASSUMPTIONS);
        setLifeMilestones(
          Array.isArray(existingDemo.lifeMilestones)
            ? existingDemo.lifeMilestones
            : DEMO_LIFE_MILESTONES
        );
        setScheduledTransactions(
          Array.isArray(existingDemo.scheduledTransactions)
            ? existingDemo.scheduledTransactions
            : DEMO_SCHEDULED_TRANSACTIONS
        );
        setSavingsGoals(
          Array.isArray(existingDemo.savingsGoals)
            ? existingDemo.savingsGoals
            : generateDemoSavingsGoals()
        );
        setNotifications(Array.isArray(existingDemo.notifications) ? existingDemo.notifications : []);
        setSentAlertKeys(Array.isArray(existingDemo.sentAlertKeys) ? existingDemo.sentAlertKeys : []);
      } else {
        setCurrency(hydratedUser.currencyPreference || 'INR');
        setTransactions(generateDemoTransactions());
        setCategoryLimits(DEFAULT_CATEGORY_LIMITS);
        setLifeBaseline(DEMO_LIFE_BASELINE);
        setLifeAssumptions(DEMO_LIFE_ASSUMPTIONS);
        setLifeMilestones(DEMO_LIFE_MILESTONES);
        setScheduledTransactions(DEMO_SCHEDULED_TRANSACTIONS);
        setSavingsGoals(generateDemoSavingsGoals());
        setNotifications([]);
        setSentAlertKeys([]);
      }
      setResetFlags({ monthly: false, yearly: false, life: false });
      setBackupBannerDismissed(true);
      setIsOnboardingOpen(false);
    } else if (existingVault) {
      const vaultCurr = existingVault.currency || hydratedUser.currencyPreference || 'INR';
      setCurrency(vaultCurr);
      setTransactions(extractTransactionsFromVault(existingVault));
      setCategoryLimits(
        Array.isArray(existingVault.categoryLimits) && existingVault.categoryLimits.length > 0
          ? existingVault.categoryLimits
          : buildZeroCategoryLimits(vaultCurr)
      );
      setLifeBaseline(existingVault.lifeBaseline || EMPTY_LIFE_BASELINE);
      setLifeAssumptions(existingVault.lifeAssumptions || DEFAULT_LIFE_ASSUMPTIONS);
      setLifeMilestones(
        Array.isArray(existingVault.lifeMilestones) ? existingVault.lifeMilestones : []
      );
      setScheduledTransactions(
        Array.isArray(existingVault.scheduledTransactions)
          ? existingVault.scheduledTransactions
          : []
      );
      setSavingsGoals(
        Array.isArray(existingVault.savingsGoals) ? existingVault.savingsGoals : []
      );
      setNotifications(Array.isArray(existingVault.notifications) ? existingVault.notifications : []);
      setSentAlertKeys(Array.isArray(existingVault.sentAlertKeys) ? existingVault.sentAlertKeys : []);
      setResetFlags(existingVault.resetFlags || { monthly: false, yearly: false, life: false });
      setBackupBannerDismissed(Boolean(existingVault.backupBannerDismissed));
      setIsOnboardingOpen(false);
    } else if (pendingDemoSnapshot) {
      const pendCurr = pendingDemoSnapshot.currency || hydratedUser.currencyPreference || 'INR';
      setCurrency(pendCurr);
      setTransactions(extractTransactionsFromVault(pendingDemoSnapshot));
      setCategoryLimits(
        Array.isArray(pendingDemoSnapshot.categoryLimits) &&
          pendingDemoSnapshot.categoryLimits.length > 0
          ? pendingDemoSnapshot.categoryLimits
          : DEFAULT_CATEGORY_LIMITS
      );
      setLifeBaseline(pendingDemoSnapshot.lifeBaseline || DEMO_LIFE_BASELINE);
      setLifeAssumptions(pendingDemoSnapshot.lifeAssumptions || DEMO_LIFE_ASSUMPTIONS);
      setLifeMilestones(
        Array.isArray(pendingDemoSnapshot.lifeMilestones)
          ? pendingDemoSnapshot.lifeMilestones
          : DEMO_LIFE_MILESTONES
      );
      setScheduledTransactions(
        Array.isArray(pendingDemoSnapshot.scheduledTransactions)
          ? pendingDemoSnapshot.scheduledTransactions
          : DEMO_SCHEDULED_TRANSACTIONS
      );
      setSavingsGoals(
        Array.isArray(pendingDemoSnapshot.savingsGoals)
          ? pendingDemoSnapshot.savingsGoals
          : generateDemoSavingsGoals()
      );
      setNotifications(
        Array.isArray(pendingDemoSnapshot.notifications) ? pendingDemoSnapshot.notifications : []
      );
      setSentAlertKeys(
        Array.isArray(pendingDemoSnapshot.sentAlertKeys) ? pendingDemoSnapshot.sentAlertKeys : []
      );
      setResetFlags({ monthly: false, yearly: false, life: false });
      setBackupBannerDismissed(false);
      setIsOnboardingOpen(false);
      clearDemoWorkspaceAndMigration();
      setShowMigratedToast(true);
      setTimeout(() => setShowMigratedToast(false), 5000);
    } else {
      const startCurr = hydratedUser.currencyPreference || 'INR';
      setCurrency(startCurr);
      setTransactions([]);
      setCategoryLimits(buildZeroCategoryLimits(startCurr));
      setLifeBaseline(EMPTY_LIFE_BASELINE);
      setLifeAssumptions(DEFAULT_LIFE_ASSUMPTIONS);
      setLifeMilestones([]);
      setScheduledTransactions([]);
      setSavingsGoals([]);
      setNotifications([]);
      setSentAlertKeys([]);
      setResetFlags({ monthly: false, yearly: false, life: false });
      setBackupBannerDismissed(false);
      setIsOnboardingOpen(
        options?.isNewUser === true || hydratedUser.onboardingCompleted !== true
      );
    }

    setUndoBackup(null);
    setShowUndoBanner(false);
    setShowRestoredToast(false);
    setTxUndoState(null);
    setBudgetAlertToast(null);
    setIsProfileOpen(false);
    setIsAIOpen(false);
    setIsImportOpen(false);
    setIsReportsOpen(false);
    setIsAddTxOpen(false);
    setEditingTransaction(null);
    setIsResetOpen(false);

    setCurrentUser(hydratedUser);
    navigateTo('/', true);
  };

  const resetMemoryWorkspaceState = useCallback(() => {
    setCurrentUser(null);
    setRememberSession(false);
    setTransactions([]);
    setCategoryLimits(buildZeroCategoryLimits('INR'));
    setLifeBaseline(EMPTY_LIFE_BASELINE);
    setLifeAssumptions(DEFAULT_LIFE_ASSUMPTIONS);
    setLifeMilestones([]);
    setScheduledTransactions([]);
    setSavingsGoals([]);
    setNotifications([]);
    setSentAlertKeys([]);
    setIsOnboardingOpen(false);
    setUndoBackup(null);
    setResetFlags({ monthly: false, yearly: false, life: false });
    setBackupBannerDismissed(false);
    setActiveTab('monthly');
    setCurrency('INR');
    setShowUndoBanner(false);
    setShowRestoredToast(false);
    setTxUndoState(null);
    setBudgetAlertToast(null);
    setIsProfileOpen(false);
    setIsAIOpen(false);
    setIsImportOpen(false);
    setIsAAOpen(false);
    setIsReportsOpen(false);
    setIsAddTxOpen(false);
    setEditingTransaction(null);
    setIsResetOpen(false);
  }, []);

  const handleSignOut = () => {
    fetch('/api/auth/signout', { method: 'POST' }).catch(() => {});
    void signOutFirebaseAuth();

    endUserSessionOnly(window.localStorage, window.sessionStorage, {
      preserveDemoMigration: false,
    });
    clearDemoWorkspaceAndMigration();

    resetMemoryWorkspaceState();
    setLoginInitialMode('login');
    setSessionExpiredNotice('');
    navigateTo('/', true);
  };

  const handleDemoSignUpMigrate = () => {
    endUserSessionOnly(window.localStorage, window.sessionStorage, {
      preserveDemoMigration: true,
    });
    resetMemoryWorkspaceState();
    setLoginInitialMode('signup');
    setSessionExpiredNotice('');
    navigateTo('/', true);
  };

  const handleUpdateUser = (updatedUser: AuthUser) => {
    const safeUpdated = sanitizeAuthUser(updatedUser);
    setCurrentUser(safeUpdated);
    const serialized = JSON.stringify(safeUpdated);
    if (rememberSession && safeUpdated.provider !== 'demo') {
      localStorage.setItem('budgetpal_user', serialized);
    } else {
      sessionStorage.setItem('budgetpal_user', serialized);
    }
  };

  const handleOnboardingComplete = (payload: {
    currency: Currency;
    monthlyIncome: number;
    categoryLimits: CategoryLimit[];
    alertThreshold: number;
    firstGoal?: Omit<SavingsGoal, 'id'>;
  }) => {
    setCurrency(payload.currency);
    setCategoryLimits(payload.categoryLimits);

    if (payload.monthlyIncome > 0) {
      const incINR =
        payload.currency === 'INR'
          ? Math.round(payload.monthlyIncome)
          : Math.round(convertExactAmount(payload.monthlyIncome, 'USD', 'INR', exchangeRate.rate));
      const incUSD =
        payload.currency === 'USD'
          ? Math.round(payload.monthlyIncome * 100) / 100
          : Math.round(convertExactAmount(payload.monthlyIncome, 'INR', 'USD', exchangeRate.rate) * 100) / 100;

      if (lifeBaseline.incomeINR === 0 && lifeBaseline.incomeUSD === 0) {
        setLifeBaseline((prev) => ({
          ...prev,
          incomeINR: incINR,
          incomeUSD: incUSD,
        }));
      }
    }

    if (payload.firstGoal) {
      setSavingsGoals((prev) => [
        { ...payload.firstGoal!, id: `goal-${Date.now()}` },
        ...prev,
      ]);
    }

    if (currentUser) {
      handleUpdateUser({
        ...currentUser,
        currencyPreference: payload.currency,
        monthlyIncome: payload.monthlyIncome > 0 ? payload.monthlyIncome : currentUser.monthlyIncome,
        monthlyIncomeCurrency: payload.currency,
        alertThreshold: payload.alertThreshold,
        onboardingCompleted: true,
      });
    }
    setIsOnboardingOpen(false);
  };

  const handleOnboardingSkip = () => {
    if (currentUser) {
      handleUpdateUser({
        ...currentUser,
        onboardingCompleted: true,
      });
    }
    setIsOnboardingOpen(false);
  };

  const handleOptOutAI = () => {
    if (!currentUser) return;
    handleUpdateUser({
      ...currentUser,
      aiEnabled: false,
    });
    setIsAIOpen(false);
  };

  const handleEmailChanged = (newEmail: string, idToken?: string) => {
    if (!currentUser) return;
    if (idToken) {
      setInMemoryAccessToken(idToken);
    }
    migrateVaultToNewEmail(currentUser, newEmail);
    handleUpdateUser({
      ...currentUser,
      email: newEmail,
    });
  };

  const aiMonthlyIncomeDisplay = useMemo(() => {
    if (typeof currentUser?.monthlyIncome !== 'number') return undefined;
    return convertExactAmount(
      currentUser.monthlyIncome,
      currentUser.monthlyIncomeCurrency || 'INR',
      currency,
      exchangeRate.rate
    );
  }, [currentUser?.monthlyIncome, currentUser?.monthlyIncomeCurrency, currency, exchangeRate.rate]);

  // Resolve active screen based on URL path + verified authentication state
  const activeScreen = resolveRouteView(currentPath, currentUser);

  // Sync dynamic canonical URL, OG URL/images, robots directive, and page title on route change
  useEffect(() => {
    const origin = window.location.origin;
    const cleanPath = window.location.pathname || '/';
    const canonicalHref = `${origin}${cleanPath}`;
    const ogImageHref = `${origin}/og-image.png`;
    const host = window.location.hostname.toLowerCase();
    const isStagingOrLocal =
      host === 'localhost' ||
      host === '127.0.0.1' ||
      /(staging|preview|dev|test|\.run\.app|\.web\.app|\.vercel\.app|\.netlify\.app)$/i.test(host);

    const canonicalEl = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (canonicalEl) canonicalEl.href = canonicalHref;

    const ogUrlEl = document.querySelector<HTMLMetaElement>('meta[property="og:url"]');
    if (ogUrlEl) ogUrlEl.content = canonicalHref;

    const ogImgEl = document.querySelector<HTMLMetaElement>('meta[property="og:image"]');
    if (ogImgEl) ogImgEl.content = ogImageHref;

    const twImgEl = document.querySelector<HTMLMetaElement>('meta[name="twitter:image"]');
    if (twImgEl) twImgEl.content = ogImageHref;

    const robotsEl = document.querySelector<HTMLMetaElement>('meta[name="robots"]');
    if (robotsEl) {
      robotsEl.content =
        activeScreen === 'not_found' || isStagingOrLocal
          ? 'noindex, nofollow'
          : 'index, follow';
    }

    if (activeScreen === 'privacy') {
      document.title = 'Privacy Policy — BudgetPal';
    } else if (activeScreen === 'terms') {
      document.title = 'Terms & Conditions — BudgetPal';
    } else if (activeScreen === 'not_found') {
      document.title = 'Page Not Found — BudgetPal';
    } else if (activeScreen === 'login') {
      document.title = 'Sign In — BudgetPal Personal Finance & Expense Tracker';
    } else {
      const tabTitle =
        activeTab === 'yearly'
          ? 'Yearly Overview'
          : activeTab === 'life'
          ? 'Life Roadmap'
          : 'Monthly Budget';
      document.title = `${tabTitle} — BudgetPal`;
    }
  }, [activeScreen, activeTab, currentPath]);

  if (activeScreen === 'privacy') {
    return (
      <Suspense fallback={<DashboardSkeleton label="Loading Privacy Policy..." />}>
        <PrivacyPolicyPage
          onBack={() => navigateTo('/')}
          onNavigate={(path) => navigateTo(path)}
        />
      </Suspense>
    );
  }

  if (activeScreen === 'terms') {
    return (
      <Suspense fallback={<DashboardSkeleton label="Loading Terms & Conditions..." />}>
        <TermsConditionsPage
          onBack={() => navigateTo('/')}
          onNavigate={(path) => navigateTo(path)}
        />
      </Suspense>
    );
  }

  if (activeScreen === 'not_found') {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col justify-between">
        <Suspense fallback={<DashboardSkeleton label="Loading page..." />}>
          <NotFoundPage
            onGoHome={() => navigateTo('/')}
            onNavigateTab={(tab) => {
              setActiveTab(tab);
              navigateTo('/');
            }}
          />
        </Suspense>
        <footer className="bg-white border-t border-slate-200 py-4 text-center text-xs text-slate-600 flex items-center justify-center gap-4">
          <span>BudgetPal</span>
          <span aria-hidden="true">•</span>
          <a
            href="/privacy"
            onClick={(e) => {
              e.preventDefault();
              navigateTo('/privacy');
            }}
            className="hover:text-emerald-700 underline underline-offset-2"
          >
            Privacy Policy
          </a>
          <span aria-hidden="true">•</span>
          <a
            href="/terms"
            onClick={(e) => {
              e.preventDefault();
              navigateTo('/terms');
            }}
            className="hover:text-emerald-700 underline underline-offset-2"
          >
            Terms &amp; Conditions
          </a>
        </footer>
      </div>
    );
  }

  if (isRestoringSessionForCallback && !currentUser) {
    return (
      <div className="min-h-screen bg-slate-50 p-6 flex items-center justify-center">
        <div className="w-full max-w-4xl">
          <DashboardSkeleton label="Resuming your session & verifying bank consent..." />
        </div>
      </div>
    );
  }

  if (activeScreen === 'login' || !currentUser) {
    return (
      <>
        <LoginPage
          onLogin={handleLogin}
          onOpenPrivacyPolicy={() => navigateTo('/privacy')}
          onOpenTerms={() => navigateTo('/terms')}
          initialMode={loginInitialMode}
          sessionNotice={
            sessionExpiredNotice ||
            (pendingAACallback
              ? 'Sign in to finish verifying your Account Aggregator bank consent.'
              : '')
          }
          hasPendingDemoMigration={hasPendingDemoMigration()}
        />
        <CookieConsentBanner onOpenPrivacyPolicy={() => navigateTo('/privacy')} />
      </>
    );
  }

  const sessionKey = `${currentUser.provider}:${currentUser.id}`;

  return (
    <div
      key={sessionKey}
      className="min-h-screen bg-slate-50 flex flex-col selection:bg-emerald-100 selection:text-emerald-900 relative"
    >
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      {/* Header with Navigation & Quick Actions */}
      <Header
        activeTab={activeTab}
        setActiveTab={(tab) => {
          setActiveTab(tab);
          trackEvent('tab_switched', { tab });
        }}
        currency={currency}
        setCurrency={handleCurrencyChange}
        exchangeRate={exchangeRate}
        onRetryExchangeRate={() => refreshExchangeRate(true)}
        onOpenAI={handleOpenAI}
        onOpenImport={() => setIsImportOpen(true)}
        onOpenAA={() => setIsAAOpen(true)}
        onOpenReports={() => setIsReportsOpen(true)}
        onOpenAddTransaction={() => handleOpenAdd()}
        hasOverage={hasOverage}
        currentUser={currentUser}
        onSignOut={handleSignOut}
        onOpenProfile={() => {
          setProfileInitialTab('profile');
          setIsProfileOpen(true);
        }}
        aiEnabled={currentUser?.aiEnabled !== false}
        notifications={notifications}
        onMarkAllNotificationsRead={() =>
          setNotifications((prev) => prev.map((n) => ({ ...n, read: true })))
        }
        onClearNotifications={() => setNotifications([])}
      />

      {/* Main Content Sections */}
      <main
        id="main-content"
        tabIndex={-1}
        className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 lg:px-8 pt-5 pb-24 md:pb-6 space-y-5 focus:outline-none"
      >
        {/* Workspace Section Switcher */}
        <nav
          aria-label="Budget sections"
          className="hidden md:flex items-center gap-1.5 border-b border-slate-200 pb-3"
        >
          <button
            id="tab-btn-monthly"
            type="button"
            onClick={() => {
              setActiveTab('monthly');
              trackEvent('tab_switched', { tab: 'monthly' });
            }}
            className={`group btn-lift flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'monthly'
                ? 'bg-emerald-700 text-white shadow-xs'
                : 'text-slate-700 hover:text-slate-900 hover:bg-white border border-transparent hover:border-slate-200'
            }`}
          >
            <Calendar className={`w-4 h-4 shrink-0 ${activeTab === 'monthly' ? 'text-white' : 'text-emerald-700'}`} aria-hidden="true" />
            <span>Monthly</span>
            {hasOverage && (
              <AlertTriangle
                aria-label="Over budget"
                className={`w-3.5 h-3.5 shrink-0 ${activeTab === 'monthly' ? 'text-amber-200' : 'text-amber-700'}`}
              />
            )}
          </button>

          <button
            id="tab-btn-yearly"
            type="button"
            onClick={() => {
              setActiveTab('yearly');
              trackEvent('tab_switched', { tab: 'yearly' });
            }}
            className={`group btn-lift flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'yearly'
                ? 'bg-blue-700 text-white shadow-xs'
                : 'text-slate-700 hover:text-slate-900 hover:bg-white border border-transparent hover:border-slate-200'
            }`}
          >
            <BarChart3 className={`w-4 h-4 shrink-0 ${activeTab === 'yearly' ? 'text-white' : 'text-blue-700'}`} aria-hidden="true" />
            <span>Yearly</span>
          </button>

          <button
            id="tab-btn-life"
            type="button"
            onClick={() => {
              setActiveTab('life');
              trackEvent('tab_switched', { tab: 'life' });
            }}
            className={`group btn-lift flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'life'
                ? 'bg-slate-900 text-white shadow-xs'
                : 'text-slate-700 hover:text-slate-900 hover:bg-white border border-transparent hover:border-slate-200'
            }`}
          >
            <Compass className={`w-4 h-4 shrink-0 ${activeTab === 'life' ? 'text-emerald-300' : 'text-slate-700'}`} aria-hidden="true" />
            <span>Life Roadmap</span>
          </button>
        </nav>

        {/* Visible Privacy Note */}
        <PrivacyNoteCard compact />

        {/* Exchange Rate Graceful Fallback Notice */}
        {exchangeRate.error && (
          <div
            id="fx-fallback-banner"
            role="status"
            className="p-3 rounded-xl border border-amber-300 bg-amber-50 text-slate-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs"
          >
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-800 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                {exchangeRate.error} Using 1 USD = ₹{exchangeRate.rate.toFixed(2)} ({exchangeRate.date}).
              </span>
            </div>
            <button
              id="btn-retry-fx-rate"
              type="button"
              onClick={() => refreshExchangeRate(true)}
              className="px-3 py-1.5 rounded-lg bg-amber-800 hover:bg-amber-900 text-white font-bold text-xs transition cursor-pointer self-start sm:self-auto whitespace-nowrap"
            >
              Retry Live Rate
            </button>
          </div>
        )}

        {/* Persistent Demo Banner */}
        {currentUser.provider === 'demo' && (
          <div
            id="demo-persistence-banner"
            role="region"
            aria-label="Demo mode storage notice"
            className="p-3.5 rounded-xl border border-amber-300 bg-amber-50 text-slate-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-start gap-2.5 text-xs">
              <AlertTriangle className="w-4 h-4 text-amber-800 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="leading-relaxed">
                <strong className="font-bold">Demo data is stored only on this device.</strong>{' '}
                <span>
                  Create an account to save your sample budget and transactions.
                </span>
              </div>
            </div>
            <button
              id="btn-demo-signup-migrate"
              type="button"
              onClick={handleDemoSignUpMigrate}
              className="btn-cta px-3.5 py-1.5 rounded-lg bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold transition inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Sign up to save</span>
            </button>
          </div>
        )}

        {/* First-Run Local Backup Prompt Banner */}
        {currentUser.provider !== 'demo' && !backupBannerDismissed && (
          <div
            id="first-run-backup-banner"
            role="region"
            aria-label="Local backup recommendation"
            className="p-3.5 rounded-xl border border-emerald-200 bg-emerald-50/90 text-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-start gap-2.5 text-xs">
              <Download className="w-4 h-4 text-emerald-800 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="leading-relaxed">
                <strong className="text-slate-900">Back up your local data:</strong>{' '}
                Your budgets and transactions stay in this browser per account. Export a portable backup anytime from Profile &amp; Settings.
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                id="btn-banner-export-backup"
                type="button"
                onClick={handleExportJsonBackup}
                className="px-3 py-1.5 rounded-lg bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold transition cursor-pointer whitespace-nowrap"
              >
                Export backup
              </button>
              <button
                id="btn-banner-dismiss-backup"
                type="button"
                onClick={() => setBackupBannerDismissed(true)}
                aria-label="Dismiss backup reminder"
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-xs font-semibold transition cursor-pointer inline-flex items-center gap-1 whitespace-nowrap"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Dismiss</span>
              </button>
            </div>
          </div>
        )}

        {/* Inline Non-Blocking 3-Step First-Run Setup & 50/30/20 Onboarding Wizard */}
        {isOnboardingOpen && currentUser.provider !== 'demo' && (
          <Suspense fallback={<DashboardSkeleton label="Loading onboarding setup..." />}>
            <OnboardingWizard
              currency={currency}
              usdToInrRate={exchangeRate.rate}
              initialMonthlyIncome={currentUser.monthlyIncome}
              existingLimits={categoryLimits}
              onCurrencyChange={handleCurrencyChange}
              onComplete={handleOnboardingComplete}
              onSkip={handleOnboardingSkip}
            />
          </Suspense>
        )}

        {/* VIEW 1: Monthly Budget & Spending */}
        {activeTab === 'monthly' && (
          <MonthlyTracker
            transactions={safeTransactions}
            categoryLimits={categoryLimits}
            currency={currency}
            usdToInrRate={exchangeRate.rate}
            scheduledTransactions={scheduledTransactions}
            onUpdateScheduledTransactions={setScheduledTransactions}
            savingsGoals={savingsGoals}
            onUpdateSavingsGoals={setSavingsGoals}
            alertThreshold={currentUser?.alertThreshold ?? 80}
            categoryThresholds={currentUser?.categoryThresholds}
            categoryAlertsEnabled={currentUser?.notificationSettings?.categoryAlerts !== false}
            aiEnabled={currentUser?.aiEnabled !== false}
            wasReset={resetFlags.monthly}
            onUpdateLimit={handleUpdateLimit}
            onDeleteTransaction={handleDeleteTransaction}
            onEditTransaction={handleOpenEditTransaction}
            onBulkDeleteTransactions={handleBulkDeleteTransactions}
            onOpenAddTransaction={handleOpenAdd}
            onOpenImport={() => setIsImportOpen(true)}
            onOpenAA={() => setIsAAOpen(true)}
            onOpenAI={handleOpenAI}
            onOpenReset={() => setIsResetOpen(true)}
            onUndoReset={handleUndoReset}
            onResetMonthlyCategories={handleResetMonthlyCategories}
            onAddCustomCategory={handleAddCustomCategory}
            onDeleteCustomCategory={handleDeleteCustomCategory}
            onResetDefaultCategories={handleResetDefaultCategories}
            onOpenOnboarding={() => setIsOnboardingOpen(true)}
            hasUndoBackup={Boolean(undoBackup)}
          />
        )}

        {/* VIEW 2: Yearly Aggregated Overview */}
        {activeTab === 'yearly' && (
          <Suspense fallback={<DashboardSkeleton label="Loading Yearly overview..." />}>
            <YearlyTracker
              transactions={safeTransactions}
              categoryLimits={categoryLimits}
              currency={currency}
              usdToInrRate={exchangeRate.rate}
              wasReset={resetFlags.yearly}
              onUpdateLimit={handleUpdateLimit}
              onDeleteTransaction={handleDeleteTransaction}
              onOpenAddTransaction={handleOpenAdd}
              onOpenImport={() => setIsImportOpen(true)}
              onUndoReset={handleUndoReset}
              hasUndoBackup={Boolean(undoBackup)}
            />
          </Suspense>
        )}

        {/* VIEW 3: Life Roadmap (1-60 Year Projection) */}
        {activeTab === 'life' && (
          <Suspense fallback={<DashboardSkeleton label="Loading Life Roadmap..." />}>
            <LifeTracker
              transactions={safeTransactions}
              scheduledTransactions={scheduledTransactions}
              profileMonthlyIncome={currentUser?.monthlyIncome}
              profileMonthlyIncomeCurrency={currentUser?.monthlyIncomeCurrency || 'INR'}
              baseline={lifeBaseline}
              onUpdateBaseline={setLifeBaseline}
              assumptions={lifeAssumptions}
              onUpdateAssumptions={setLifeAssumptions}
              milestones={lifeMilestones}
              onUpdateMilestones={setLifeMilestones}
              currency={currency}
              usdToInrRate={exchangeRate.rate}
              onOpenAI={handleOpenAI}
              aiEnabled={currentUser?.aiEnabled !== false}
              onUndoReset={handleUndoReset}
              hasUndoBackup={Boolean(undoBackup)}
            />
          </Suspense>
        )}
      </main>

      {/* Floating Undo Restored Toast */}
      {showRestoredToast && (
        <div
          id="toast-restored-success"
          role="status"
          className="fixed top-20 left-4 right-4 sm:left-auto sm:right-6 z-50 bg-emerald-800 text-white px-4 py-3 rounded-2xl shadow-xl flex items-center gap-2 text-xs font-bold animate-in fade-in slide-in-from-top-3 max-w-md"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-200 shrink-0" aria-hidden="true" />
          <span>Data restored successfully.</span>
        </div>
      )}

      {/* Demo Data Migrated Toast */}
      {showMigratedToast && (
        <div
          id="toast-demo-migrated"
          role="status"
          className="fixed top-20 left-4 right-4 sm:left-auto sm:right-6 z-50 bg-emerald-800 text-white px-4 py-3 rounded-2xl shadow-xl flex items-center gap-2 text-xs font-bold max-w-md"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-200 shrink-0" aria-hidden="true" />
          <span>Your local demo data has been migrated into your account.</span>
        </div>
      )}

      {/* Floating Budget Threshold Alert Toast (Strictly Once Per Category Per Month) */}
      {budgetAlertToast && (
        <div
          id="toast-budget-alert"
          role="status"
          className="fixed top-20 left-4 right-4 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 sm:w-full z-50 bg-amber-950 text-white px-4 py-3 rounded-2xl shadow-xl border border-amber-700 flex items-center gap-3 text-xs font-medium max-w-md"
        >
          <Bell className="w-4 h-4 text-amber-300 shrink-0" aria-hidden="true" />
          <div className="flex-1 min-w-0">
            <span className="font-bold block">{budgetAlertToast.title}</span>
            <span className="text-amber-100">{budgetAlertToast.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setBudgetAlertToast(null)}
            aria-label="Dismiss budget notification"
            className="text-amber-100 hover:text-white cursor-pointer shrink-0 p-1"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Floating Transaction Action Undo Toast */}
      {txUndoState && (
        <div
          id="toast-tx-undo"
          role="status"
          className="fixed bottom-20 md:bottom-6 left-4 right-4 sm:left-auto sm:right-6 z-50 bg-slate-900 text-white px-4 py-3 rounded-2xl shadow-xl border border-slate-700 flex items-center justify-between gap-3 text-xs font-medium max-w-md"
        >
          <span className="truncate">{txUndoState.message}</span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              id="btn-toast-tx-undo"
              type="button"
              onClick={handleUndoTxAction}
              className="px-2.5 py-1 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Undo</span>
            </button>
            <button
              type="button"
              onClick={() => setTxUndoState(null)}
              aria-label="Dismiss transaction undo toast"
              className="text-slate-200 hover:text-white cursor-pointer p-1"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* Floating Undo Banner */}
      <UndoBanner
        isOpen={showUndoBanner && Boolean(undoBackup)}
        onUndo={handleUndoReset}
        onDismiss={() => setShowUndoBanner(false)}
        backupDescription={undoBackup?.description}
      />

      {/* Footer */}
      <footer className="bg-white border-t border-slate-200 py-6 text-center text-xs text-slate-700">
        <div className="max-w-7xl mx-auto px-4 flex flex-col md:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="font-bold text-slate-900 font-outfit">BudgetPal</span>
            <span aria-hidden="true">•</span>
            <span>Monthly, Yearly &amp; Life Roadmap</span>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-4 text-slate-700">
            <a
              href="/privacy"
              onClick={(e) => {
                e.preventDefault();
                navigateTo('/privacy');
              }}
              className="btn-soft hover:text-emerald-800 underline underline-offset-2 transition cursor-pointer"
            >
              Privacy Policy
            </a>
            <span aria-hidden="true">•</span>
            <a
              href="/terms"
              onClick={(e) => {
                e.preventDefault();
                navigateTo('/terms');
              }}
              className="btn-soft hover:text-emerald-800 underline underline-offset-2 transition cursor-pointer"
            >
              Terms &amp; Conditions
            </a>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 text-slate-700">
            <span>
              Currency: <b>{currency} ({currency === 'INR' ? '₹' : '$'})</b>
            </span>
            <span aria-hidden="true">•</span>
            <span id="footer-exchange-rate">
              Exchange Rate: <b>1 USD = ₹{exchangeRate.rate.toFixed(2)}</b> ({exchangeRate.date})
            </span>
          </div>
        </div>
      </footer>

      {/* Lazy-Loaded Modals */}
      {isResetOpen && (
        <Suspense fallback={<ModalSkeleton label="Loading reset dialog..." />}>
          <ResetModal
            isOpen={isResetOpen}
            onClose={() => setIsResetOpen(false)}
            currency={currency}
            activeTab={activeTab}
            totalTransactionsCount={safeTransactions.length}
            hasUndoBackup={Boolean(undoBackup)}
            undoBackupTime={undoBackup?.timestamp}
            undoBackupCount={undoBackup?.transactions?.length ?? 0}
            onReset={handleReset}
            onRestoreDemoData={handleRestoreDemoData}
            onUndoReset={handleUndoReset}
          />
        </Suspense>
      )}

      {isAIOpen && (
        <Suspense fallback={<ModalSkeleton label="Loading AI Insights..." />}>
          <AIAssistantModal
            isOpen={isAIOpen}
            onClose={() => setIsAIOpen(false)}
            currency={currency}
            usdToInrRate={exchangeRate.rate}
            categoryLimits={categoryLimits}
            transactions={safeTransactions}
            initialMode={aiMode}
            lifeMilestones={lifeMilestones}
            monthlyIncome={aiMonthlyIncomeDisplay}
            aiEnabled={currentUser?.aiEnabled !== false}
            onOptOutAI={handleOptOutAI}
          />
        </Suspense>
      )}

      {isImportOpen && (
        <Suspense fallback={<ModalSkeleton label="Loading import dialog..." />}>
          <ImportModal
            isOpen={isImportOpen}
            onClose={() => setIsImportOpen(false)}
            currency={currency}
            usdToInrRate={exchangeRate.rate}
            existingTransactions={safeTransactions}
            categoryLimits={categoryLimits}
            onImportTransactions={handleImportTransactions}
          />
        </Suspense>
      )}

      {isAAOpen && (
        <Suspense fallback={<ModalSkeleton label="Loading Account Aggregator..." />}>
          <AAConnectModal
            isOpen={isAAOpen}
            onClose={() => setIsAAOpen(false)}
            currentUser={currentUser}
            usdToInrRate={exchangeRate.rate}
            onImportTransactions={handleImportAATransactions}
            pendingCallback={pendingAACallback}
            onConsumeCallback={() => {
              clearPendingAACallback();
              setPendingAACallback(null);
            }}
          />
        </Suspense>
      )}

      <AddTransactionModal
        isOpen={isAddTxOpen}
        onClose={() => {
          setIsAddTxOpen(false);
          setEditingTransaction(null);
        }}
        currency={currency}
        usdToInrRate={exchangeRate.rate}
        categoryLimits={categoryLimits}
        preselectedCategory={preselectedCategory}
        editingTransaction={editingTransaction}
        onAddTransaction={handleAddTransaction}
        onEditTransaction={handleEditTransaction}
        onCreateRecurring={handleCreateRecurringFromModal}
      />

      {isReportsOpen && (
        <Suspense fallback={<ModalSkeleton label="Loading reports dialog..." />}>
          <ReportsModal
            isOpen={isReportsOpen}
            onClose={() => setIsReportsOpen(false)}
            transactions={safeTransactions}
            currency={currency}
            usdToInrRate={exchangeRate.rate}
          />
        </Suspense>
      )}

      {isProfileOpen && (
        <Suspense fallback={<ModalSkeleton label="Loading Profile & Settings..." />}>
          <ProfileModal
            isOpen={isProfileOpen}
            onClose={() => setIsProfileOpen(false)}
            currentUser={currentUser}
            onUpdateUser={handleUpdateUser}
            onEmailChanged={handleEmailChanged}
            onSignOut={handleSignOut}
            currentCurrency={currency}
            usdToInrRate={exchangeRate.rate}
            categoryLimits={categoryLimits}
            onExportJsonBackup={handleExportJsonBackup}
            onOpenReports={() => setIsReportsOpen(true)}
            onImportBackup={handleImportBackup}
            onResetCategoryLimits={handleResetCategoryLimits}
            onDeleteAllTransactions={handleDeleteAllTransactions}
            onOpenFullResetModal={() => setIsResetOpen(true)}
            onDeleteAccount={handleDeleteAccount}
            onTriggerTestNotification={handleTriggerTestNotification}
            initialTab={profileInitialTab}
          />
        </Suspense>
      )}

      <CookieConsentBanner
        onOpenPrivacyPolicy={() => navigateTo('/privacy')}
      />
    </div>
  );
}

export type Currency = 'INR' | 'USD';

export type TransactionType = 'expense' | 'income' | 'transfer';

export type TransactionSource =
  | 'manual'
  | 'csv_import'
  | 'statement_import'
  | 'recurring_auto'
  | 'aa_sync';

export type Category = string;

export type PaymentMethod =
  | 'UPI'
  | 'Credit Card'
  | 'Debit Card'
  | 'Net Banking'
  | 'Cash'
  | 'Bank Transfer'
  | 'Auto-Debit';

export interface TransactionReceipt {
  name: string;
  type: string;
  dataUrl?: string;
}

export interface Transaction {
  id: string;
  title: string;
  originalAmount?: number; // Exact amount in the currency it was entered/imported
  originalCurrency?: Currency; // Original currency of entry ('INR' | 'USD')
  amount: number; // Stored in active/base currency
  amountINR: number;
  amountUSD: number;
  category: Category;
  type: TransactionType;
  date: string; // YYYY-MM-DD
  source: TransactionSource;
  paymentMethod?: PaymentMethod;
  transferToAccount?: string;
  notes?: string;
  receipt?: TransactionReceipt;
  recurringId?: string;
  recurringPeriod?: string; // e.g. '2026-11' or '2026-W47' or '2026'
}

export type RecurringFrequency = 'monthly' | 'weekly' | 'yearly';

export interface ScheduledTransaction {
  id: string;
  title: string;
  amountINR: number;
  amountUSD: number;
  category: Category;
  type: 'expense' | 'income';
  dayOfMonth: number; // 1-31
  frequency: RecurringFrequency;
  paymentMethod?: PaymentMethod;
  isActive: boolean;
  notes?: string;
  lastGeneratedPeriod?: string;
}

export interface CategoryLimit {
  category: Category;
  limitINR: number;
  limitUSD: number;
  baseLimitAmount?: number;
  baseLimitCurrency?: Currency;
  color: string;
  iconName: string;
  emoji: string;
  type?: 'expense' | 'income';
  isCustom?: boolean;
  group503020?: 'needs' | 'wants' | 'savings';
}

export interface SavingsGoal {
  id: string;
  title: string;
  originalCurrency: Currency;
  originalTargetAmount: number;
  targetAmountINR: number;
  targetAmountUSD: number;
  savedINR: number;
  savedUSD: number;
  deadline: string; // YYYY-MM-DD
  notes?: string;
}

export interface InAppNotification {
  id: string;
  key: string; // e.g., '2026-11::Groceries'
  category: Category;
  monthKey: string;
  title: string;
  message: string;
  createdAt: string;
  read: boolean;
  severity: 'warning' | 'danger';
}

export interface ExchangeRateInfo {
  base: 'USD';
  target: 'INR';
  rate: number;
  date: string; // YYYY-MM-DD
  updatedAt: string; // ISO timestamp
  source: string;
  isLive: boolean;
  error?: string;
}

export interface LifeAssumptions {
  horizonYears: number; // 1..60
  investmentReturnRate: number; // %
  inflationRate: number; // %
  startingNetWorthINR?: number;
  startingNetWorthUSD?: number;
  startingNetWorthBaseCurrency?: Currency;
  useYearlyAverageBaseline?: boolean;
}

export interface LifeMilestone {
  id: string;
  title: string;
  targetYears: number; // e.g., 1, 5, 10, 20, 30 (1..60)
  targetAmountINR: number;
  targetAmountUSD: number;
  originalTargetAmount?: number;
  originalTargetCurrency?: Currency;
  category: string;
  emoji: string;
}

export type TrackerType = 'monthly' | 'yearly' | 'life';

export interface LifeBaseline {
  incomeINR: number;
  incomeUSD: number;
  expenseINR: number;
  expenseUSD: number;
}

export interface AIAdvisorResponse {
  greeting: string;
  summaryHeadline: string;
  tips: Array<{
    title: string;
    description: string;
  }>;
  cheer: string;
}

export interface PrimaryGoal {
  title: string;
  targetAmount: number;
  targetDate: string;
}

export interface RegionalSettings {
  dateFormat: 'DD/MM/YYYY' | 'MM/DD/YYYY' | 'YYYY-MM-DD';
  numberLocale: 'en-IN' | 'en-US';
  weekStart: 'monday' | 'sunday';
}

export interface NotificationSettings {
  categoryAlerts: boolean;
  recurringReminders: boolean;
  browserAlerts: boolean;
  weeklySummary: boolean;
}

export type ThemePreference = 'light' | 'dark' | 'system';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  avatar?: string;
  avatarColor?: string;
  provider: 'email' | 'google' | 'demo';
  bio?: string;
  primaryGoal?: PrimaryGoal;
  monthlyIncome?: number;
  monthlyIncomeCurrency?: Currency;
  currencyPreference?: Currency;
  joinedDate?: string;
  alertThreshold?: number;
  categoryThresholds?: Partial<Record<Category, number>>;
  aiAdvisorStyle?: 'conservative' | 'balanced' | 'aggressive';
  aiEnabled?: boolean;
  regionalSettings?: RegionalSettings;
  notificationSettings?: NotificationSettings;
  theme?: ThemePreference;
  onboardingCompleted?: boolean;
}

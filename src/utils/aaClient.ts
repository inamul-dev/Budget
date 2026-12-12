import { auth } from '../firebase';
import { Transaction } from '../types';
import { getInMemoryAccessToken } from './authSession';
import { convertExactAmount, DEFAULT_USD_TO_INR_RATE } from './currency';

export interface AAConfigStatus {
  provider: string;
  configured: boolean;
  environment: 'sandbox' | 'production';
  missingEnvVars: string[];
}

export type AAFetchType = 'PERIODIC' | 'ONETIME';

export interface AAConsentRecord {
  id: string;
  userId: string;
  provider: string;
  vua: string;
  status: string;
  fiTypes: string[];
  consentUrl?: string;
  dataRangeFrom: string;
  dataRangeTo: string;
  durationValue: number;
  durationUnit: 'DAY' | 'MONTH' | 'YEAR';
  purposeCode?: string;
  purposeText?: string;
  fetchType?: AAFetchType;
  frequencyUnit?: string;
  frequencyValue?: number;
  statusReason?: string;
  lastWebhookAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AASessionRecord {
  id: string;
  consentId: string;
  userId: string;
  provider: string;
  status: string;
  dataRangeFrom: string;
  dataRangeTo: string;
  transactionsCount: number;
  errorMessage?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ServerAATransaction {
  id: string;
  userId: string;
  consentId: string;
  sessionId: string;
  externalTxnId: string;
  date: string;
  title: string;
  amountINR: number;
  type: 'expense' | 'income' | 'transfer';
  category: string;
  paymentMethod: Transaction['paymentMethod'];
  fipName?: string;
  maskedAccount?: string;
}

export interface PendingAACallbackState {
  consentId: string;
  statusHint?: string;
  errorHint?: string;
  receivedAt: string;
}

export class AANetworkError extends Error {
  readonly isNetworkError = true;
  readonly httpStatus?: number;

  constructor(message: string, httpStatus?: number) {
    super(message);
    this.name = 'AANetworkError';
    this.httpStatus = httpStatus;
  }
}

export function isAANetworkError(err: unknown): err is AANetworkError {
  if (!err || typeof err !== 'object') return false;
  if ((err as any).isNetworkError === true) return true;
  if (err instanceof TypeError) return true;
  const msg = String((err as any).message || '').toLowerCase();
  return (
    msg.includes('failed to fetch') ||
    msg.includes('network') ||
    msg.includes('timeout') ||
    msg.includes('timed out') ||
    msg.includes('econn')
  );
}

export const AA_HANDLE_DOMAINS = [
  { value: 'onemoney', label: '@onemoney (OneMoney)' },
  { value: 'finvu', label: '@finvu (Finvu)' },
  { value: 'anumati', label: '@anumati (Perfios Anumati)' },
  { value: 'camsfinserv', label: '@camsfinserv (CAMSfinserv)' },
  { value: 'nadl', label: '@nadl (NADL)' },
] as const;

export const AA_PURPOSE_OPTIONS = [
  {
    code: '102',
    label: 'Spending patterns & monthly budgeting (102)',
    text: 'Customer spending patterns, budget or other reportings',
  },
  {
    code: '101',
    label: 'Personal wealth management & planning (101)',
    text: 'Wealth management service',
  },
  {
    code: '103',
    label: 'Aggregated deposit account statement (103)',
    text: 'Aggregated statement',
  },
] as const;

export type AAFrequencyPreset = 'monthly' | 'weekly' | 'daily' | 'onetime';

export const AA_FREQUENCY_OPTIONS: Array<{
  id: AAFrequencyPreset;
  label: string;
  fetchType: AAFetchType;
  frequency: { unit: 'DAY' | 'MONTH' | 'ONCE'; value: number };
}> = [
  {
    id: 'monthly',
    label: 'Monthly automatic sync (Periodic)',
    fetchType: 'PERIODIC',
    frequency: { unit: 'MONTH', value: 1 },
  },
  {
    id: 'weekly',
    label: 'Weekly automatic sync (Periodic)',
    fetchType: 'PERIODIC',
    frequency: { unit: 'DAY', value: 7 },
  },
  {
    id: 'daily',
    label: 'Daily automatic sync (Periodic)',
    fetchType: 'PERIODIC',
    frequency: { unit: 'DAY', value: 1 },
  },
  {
    id: 'onetime',
    label: 'One-time snapshot fetch',
    fetchType: 'ONETIME',
    frequency: { unit: 'ONCE', value: 1 },
  },
];

export function resolveHandlePreview(identifier: string, handleDomain: string): string {
  const trimmed = identifier.trim();
  if (!trimmed) return '';
  if (trimmed.includes('@')) return trimmed;
  let digits = trimmed.replace(/[\s()-]/g, '').replace(/^\+/, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    digits = digits.slice(2);
  }
  return `${digits}@${handleDomain.replace(/^@+/, '') || 'onemoney'}`;
}

export function isSafeConsentRedirectUrl(rawUrl?: string): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl, window.location.origin);
    if (parsed.protocol === 'https:') return true;
    if (parsed.protocol === 'http:' && parsed.origin === window.location.origin) return true;
    return false;
  } catch {
    return false;
  }
}

const AA_CALLBACK_STORAGE_KEY = 'budgetpal_aa_callback';

export function extractAACallbackFromLocation(
  pathname: string,
  search: string
): PendingAACallbackState | null {
  const normalizedPath = pathname.replace(/\/+$/, '') || '/';
  if (normalizedPath !== '/aa/callback') return null;

  const params = new URLSearchParams(search);
  const consentId = (
    params.get('id') ||
    params.get('consentId') ||
    params.get('consent_id') ||
    ''
  ).trim();
  const statusHint = (
    params.get('status') ||
    params.get('consentStatus') ||
    ''
  )
    .trim()
    .toUpperCase();
  const errorHint = (
    params.get('error') ||
    params.get('errorMsg') ||
    params.get('reason') ||
    ''
  ).trim();

  if (!consentId && !statusHint && !errorHint) return null;

  return {
    consentId,
    statusHint: statusHint || undefined,
    errorHint: errorHint || undefined,
    receivedAt: new Date().toISOString(),
  };
}

export function savePendingAACallback(state: PendingAACallbackState): void {
  try {
    window.sessionStorage.setItem(AA_CALLBACK_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage restriction errors
  }
}

export function peekPendingAACallback(): PendingAACallbackState | null {
  try {
    const raw = window.sessionStorage.getItem(AA_CALLBACK_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && (parsed.consentId || parsed.errorHint || parsed.statusHint)) {
      return parsed as PendingAACallbackState;
    }
  } catch {
    // Ignore parse errors
  }
  return null;
}

export function clearPendingAACallback(): void {
  try {
    window.sessionStorage.removeItem(AA_CALLBACK_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

async function resolveAuthToken(): Promise<string> {
  const mem = getInMemoryAccessToken();
  if (mem) return mem;
  if (auth?.currentUser) {
    return auth.currentUser.getIdToken();
  }
  return '';
}

async function aaRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = await resolveAuthToken();
  if (!token) {
    throw new Error('Sign in with an authenticated account to connect your bank via Account Aggregator.');
  }

  let res: Response;
  try {
    res = await fetch(`/api/aa${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        ...(init.headers || {}),
      },
    });
  } catch {
    throw new AANetworkError(
      'Unable to reach the Account Aggregator service. Check your internet connection and retry.'
    );
  }

  if (res.status >= 502 && res.status <= 504) {
    const body = await res.json().catch(() => ({}));
    throw new AANetworkError(
      body?.message ||
        `The Account Aggregator gateway is temporarily unreachable (HTTP ${res.status}).`,
      res.status
    );
  }

  const body = await res.json().catch(() => ({}));
  if (!res.ok || body?.success === false) {
    throw new Error(body?.message || `Account Aggregator request failed (HTTP ${res.status}).`);
  }
  return body as T;
}

export async function getAAConfigStatus(): Promise<AAConfigStatus> {
  return aaRequest<AAConfigStatus & { success: boolean }>('/config', { method: 'GET' });
}

export async function listAAConsents(): Promise<{
  consents: AAConsentRecord[];
  sessions: AASessionRecord[];
  transactions: ServerAATransaction[];
}> {
  return aaRequest('/consents', { method: 'GET' });
}

export async function createAAConsent(input: {
  vua?: string;
  mobileNumber?: string;
  aaHandleDomain?: string;
  fiTypes: string[];
  from: string;
  to: string;
  durationMonths: number;
  purposeCode?: string;
  purposeText?: string;
  fetchType?: AAFetchType;
  frequency?: { unit: 'HOUR' | 'DAY' | 'MONTH' | 'YEAR' | 'ONCE'; value: number };
}): Promise<{ consent: AAConsentRecord }> {
  return aaRequest('/consents', {
    method: 'POST',
    body: JSON.stringify({
      ...input,
      redirectUrl: `${window.location.origin}/aa/callback`,
    }),
  });
}

export async function refreshAAConsentStatus(
  consentId: string
): Promise<{ consent: AAConsentRecord }> {
  return aaRequest(`/consents/${encodeURIComponent(consentId)}`, { method: 'GET' });
}

export async function fetchAAConsentData(
  consentId: string,
  range?: { from?: string; to?: string; sessionId?: string }
): Promise<{
  session: AASessionRecord;
  fetchedCount: number;
  newlyImportedCount: number;
  transactions: ServerAATransaction[];
}> {
  return aaRequest(`/consents/${encodeURIComponent(consentId)}/fetch`, {
    method: 'POST',
    body: JSON.stringify(range || {}),
  });
}

export async function revokeAAConsent(consentId: string): Promise<{
  consent: AAConsentRecord;
  revokedAtFiu: boolean;
  requiresUserActionInAAApp: boolean;
  message: string;
}> {
  return aaRequest(`/consents/${encodeURIComponent(consentId)}/revoke`, {
    method: 'POST',
    body: JSON.stringify({ reason: 'Disconnected by user in BudgetPal' }),
  });
}

export function mapServerAAToBudgetPalTransactions(
  rows: ServerAATransaction[],
  usdToInrRate = DEFAULT_USD_TO_INR_RATE
): Transaction[] {
  return rows.map((row) => ({
    id: `aa-${row.externalTxnId.replace(/[^a-zA-Z0-9_-]/g, '')}`.slice(0, 80),
    title: row.title,
    originalAmount: row.amountINR,
    originalCurrency: 'INR',
    amount: row.amountINR,
    amountINR: row.amountINR,
    amountUSD: convertExactAmount(row.amountINR, 'INR', 'USD', usdToInrRate),
    category: row.category || 'Other',
    type: row.type,
    date: row.date,
    source: 'aa_sync',
    paymentMethod: row.paymentMethod || 'Net Banking',
    notes: [row.fipName, row.maskedAccount].filter(Boolean).join(' · ') || undefined,
  }));
}

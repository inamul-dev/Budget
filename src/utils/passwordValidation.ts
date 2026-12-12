import zxcvbn from 'zxcvbn';

export interface PasswordEvaluation {
  score: 0 | 1 | 2 | 3 | 4;
  minLengthMet: boolean;
  isBreached: boolean;
  canSubmit: boolean;
  criticalError: string | null;
  label: string;
  textColor: string;
  barColor: string;
  crackTimeDisplay: string;
  warning: string;
  suggestions: string[];
}

/**
 * Curated list of frequently breached passwords (>= 8/10 chars & normalized stems)
 * sourced from public breach corpora so users cannot register compromised passwords.
 */
const COMMON_BREACHED_PASSWORDS = new Set<string>([
  'password',
  'password1',
  'password12',
  'password123',
  'password1234',
  'password!@#',
  'p@ssword123',
  'passw0rd123',
  '1234567890',
  '12345678901',
  '123456789012',
  '0987654321',
  '9876543210',
  '1111111111',
  '0000000000',
  '1231231231',
  '1234512345',
  'qwerty1234',
  'qwerty12345',
  'qwertyuiop',
  'qwertyuiop1',
  'asdfghjkl1',
  'zxcvbnm123',
  'admin12345',
  'administrator',
  'welcome123',
  'welcome1234',
  'letmein123',
  'letmein1234',
  'iloveyou12',
  'iloveyou123',
  'monkey1234',
  'dragon1234',
  'baseball12',
  'football12',
  'football123',
  'sunshine12',
  'princess12',
  'superman12',
  'batman1234',
  'trustno123',
  'abc1234567',
  'abcdefghij',
  'secret1234',
  'changeme12',
  'changeme123',
  'budgetpal1',
  'budgetpal123',
  'test123456',
  'testing123',
  'qwerty@123',
  'p@$$word123',
]);

export function isCommonBreachedPassword(password: string): boolean {
  if (!password) return false;
  const trimmed = password.trim();
  const lowered = trimmed.toLowerCase();
  if (COMMON_BREACHED_PASSWORDS.has(lowered)) return true;

  // Check common leetspeak / appended symbol normalization (e.g. "Password123!" -> "password123")
  const normalized = lowered
    .replace(/[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?`~]+$/g, '')
    .trim();
  if (normalized.length >= 8 && COMMON_BREACHED_PASSWORDS.has(normalized)) {
    return true;
  }

  return false;
}

export function evaluatePassword(
  password: string,
  userInputs: string[] = []
): PasswordEvaluation {
  const minLengthMet = password.length >= 10;
  const isBreached = isCommonBreachedPassword(password);

  if (!password) {
    return {
      score: 0,
      minLengthMet: false,
      isBreached: false,
      canSubmit: false,
      criticalError: 'Password must be at least 10 characters long.',
      label: 'Too short',
      textColor: 'text-slate-600',
      barColor: 'bg-slate-300',
      crackTimeDisplay: '',
      warning: '',
      suggestions: [],
    };
  }

  const sanitizedInputs = userInputs
    .filter((v) => typeof v === 'string' && v.trim().length > 0)
    .flatMap((v) => [v.trim(), ...v.trim().split(/[@._\-\s]+/)])
    .filter((v) => v.length >= 3);

  const result = zxcvbn(password, sanitizedInputs);
  const rawScore = result.score;
  const score: 0 | 1 | 2 | 3 | 4 = isBreached ? 0 : rawScore;

  let criticalError: string | null = null;
  if (!minLengthMet) {
    criticalError = 'Password must be at least 10 characters long.';
  } else if (isBreached) {
    criticalError = 'This password appears in common data breaches. Please choose a different passphrase.';
  }

  const canSubmit = minLengthMet && !isBreached;

  let label = 'Very weak';
  let textColor = 'text-rose-700';
  let barColor = 'bg-rose-600';

  if (isBreached || !minLengthMet) {
    label = isBreached ? 'Breached' : 'Too short';
    textColor = 'text-rose-700';
    barColor = 'bg-rose-600';
  } else if (score === 0) {
    label = 'Very weak';
    textColor = 'text-rose-700';
    barColor = 'bg-rose-600';
  } else if (score === 1) {
    label = 'Weak';
    textColor = 'text-orange-700';
    barColor = 'bg-orange-500';
  } else if (score === 2) {
    label = 'Fair';
    textColor = 'text-amber-800';
    barColor = 'bg-amber-500';
  } else if (score === 3) {
    label = 'Strong';
    textColor = 'text-emerald-700';
    barColor = 'bg-emerald-600';
  } else {
    label = 'Very strong';
    textColor = 'text-emerald-800';
    barColor = 'bg-emerald-700';
  }

  const warning = isBreached
    ? 'Found in common breached password lists.'
    : result.feedback.warning || '';
  const suggestions = isBreached
    ? ['Combine 3 or 4 unrelated words into a unique passphrase.']
    : Array.isArray(result.feedback.suggestions)
    ? result.feedback.suggestions
    : [];

  return {
    score,
    minLengthMet,
    isBreached,
    canSubmit,
    criticalError,
    label,
    textColor,
    barColor,
    crackTimeDisplay: String(result.crack_times_display?.offline_slow_hashing_1e4_per_second || ''),
    warning,
    suggestions,
  };
}

export function getFirebaseAuthErrorMessage(
  error: unknown,
  context: 'signin' | 'signup' | 'google' | 'reset' | 'update' = 'signin'
): string {
  const code = typeof (error as any)?.code === 'string' ? (error as any).code : '';
  const message = typeof (error as any)?.message === 'string' ? (error as any).message : '';

  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/invalid-login-credentials':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect email or password. Please check your credentials and try again.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Please log in instead.';
    case 'auth/account-exists-with-different-credential':
      return 'An account with this email already exists with a different sign-in method. Please use Email & Password below.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address (for example, name@example.com).';
    case 'auth/weak-password':
      return 'Please choose a stronger password of at least 10 characters.';
    case 'auth/network-request-failed':
      return 'Network connection failed. Check your internet connection and try again.';
    case 'auth/too-many-requests':
      return 'Too many failed attempts. Please wait a moment before trying again.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Google sign-in was cancelled before completion. Try again when ready.';
    case 'auth/popup-blocked':
      return 'Your browser blocked the Google sign-in window. Allow popups for this site and try again.';
    case 'auth/requires-recent-login':
      return 'For security, please re-enter your current password or sign in again before making this change.';
    case 'auth/user-token-expired':
    case 'auth/invalid-user-token':
      return 'Your session has expired. Please log in again.';
    case 'auth/user-disabled':
      return 'This account has been disabled. Contact support if you believe this is an error.';
    case 'auth/operation-not-allowed':
      return context === 'google'
        ? 'Google Sign-In is not enabled in the Firebase project configuration.'
        : 'Email/Password sign-in is not enabled yet in Firebase Authentication settings.';
    default:
      if (message.toLowerCase().includes('network') || message.toLowerCase().includes('failed to fetch')) {
        return 'Network connection failed. Check your internet connection and try again.';
      }
      if (context === 'reset') {
        return 'Could not send the password reset email right now. Please try again.';
      }
      if (context === 'update') {
        return message || 'Could not update your account credentials. Please verify your current password.';
      }
      return 'Authentication failed. Please check your details and try again.';
  }
}

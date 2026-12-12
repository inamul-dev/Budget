import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  User,
  Wallet,
} from 'lucide-react';
import { AuthUser } from '../types';
import { sanitizeEmail, sanitizePlainText } from '../utils/sanitize';
import { evaluatePassword } from '../utils/passwordValidation';
import {
  logInWithEmail,
  logInWithGoogle,
  sendForgotPasswordEmail,
  signUpWithEmail,
} from '../utils/firebaseAuthService';

interface LoginPageProps {
  onLogin: (
    user: AuthUser,
    rememberMe: boolean,
    idToken?: string,
    options?: { isNewUser?: boolean }
  ) => void;
  onOpenPrivacyPolicy?: () => void;
  onOpenTerms?: () => void;
  initialMode?: 'login' | 'signup';
  sessionNotice?: string;
  hasPendingDemoMigration?: boolean;
}

type AuthMode = 'login' | 'signup';
type CardView = 'main' | 'forgot';

interface FieldErrors {
  name?: string;
  email?: string;
  password?: string;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const OfficialGoogleGIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg
    className={className}
    viewBox="0 0 24 24"
    aria-hidden="true"
    focusable="false"
  >
    <path
      fill="#4285F4"
      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
    />
    <path
      fill="#FBBC05"
      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
    />
  </svg>
);

export const LoginPage: React.FC<LoginPageProps> = ({
  onLogin,
  onOpenPrivacyPolicy,
  onOpenTerms,
  initialMode = 'login',
  sessionNotice = '',
  hasPendingDemoMigration = false,
}) => {
  const [authMode, setAuthMode] = useState<AuthMode>(initialMode);
  const [cardView, setCardView] = useState<CardView>('main');

  // Form fields
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);

  // Forgot password fields
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotEmailSentTo, setForgotEmailSentTo] = useState('');

  // Status, inline errors & loading flags
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState(sessionNotice);
  const [formSuccess, setFormSuccess] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);

  const formAlertRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setAuthMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    if (sessionNotice) {
      setFormError(sessionNotice);
    }
  }, [sessionNotice]);

  const pwStats = useMemo(
    () => evaluatePassword(password, [name, email]),
    [password, name, email]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && cardView !== 'main') {
        setCardView('main');
        setFormError('');
        setFieldErrors({});
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cardView]);

  const clearFeedback = () => {
    setFormError('');
    setFormSuccess('');
    setFieldErrors({});
  };

  const switchAuthMode = (nextMode: AuthMode) => {
    setAuthMode(nextMode);
    setCardView('main');
    clearFeedback();
  };

  // Real Firebase Google Sign-In + Server ID Token Verification
  const handleGoogleSignIn = async () => {
    clearFeedback();
    setIsGoogleLoading(true);
    try {
      const result = await logInWithGoogle(rememberMe);
      onLogin(result.user, result.rememberMe, result.idToken, {
        isNewUser: result.isNewUser,
      });
    } catch (err: any) {
      setFormError(err?.message || 'Google sign-in could not be completed. Please try again.');
    } finally {
      setIsGoogleLoading(false);
    }
  };

  // Real Firebase Email Sign-Up / Log-In
  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();

    const cleanEmail = sanitizeEmail(email, 120);
    const cleanName = sanitizePlainText(name, 80);
    const nextErrors: FieldErrors = {};

    if (authMode === 'signup' && !cleanName) {
      nextErrors.name = 'Enter your full name.';
    }
    if (!cleanEmail || !EMAIL_RE.test(cleanEmail)) {
      nextErrors.email = 'Enter a valid email address (for example, name@example.com).';
    }
    if (!password) {
      nextErrors.password = 'Enter your password.';
    } else if (authMode === 'signup' && !pwStats.canSubmit) {
      nextErrors.password =
        pwStats.criticalError || 'Password must be at least 10 characters and not commonly breached.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      setFormError('Please correct the highlighted fields below.');
      return;
    }

    setIsSubmitting(true);
    try {
      if (authMode === 'signup') {
        const result = await signUpWithEmail({
          name: cleanName,
          email: cleanEmail,
          password,
          rememberMe,
        });
        onLogin(result.user, result.rememberMe, result.idToken, { isNewUser: true });
      } else {
        const result = await logInWithEmail({
          email: cleanEmail,
          password,
          rememberMe,
        });
        onLogin(result.user, result.rememberMe, result.idToken, { isNewUser: false });
      }
    } catch (err: any) {
      const msg =
        err?.message || 'Authentication failed. Please check your details and try again.';
      const lower = msg.toLowerCase();
      if (lower.includes('already exists')) {
        setFieldErrors({ email: msg });
      } else if (lower.includes('incorrect email or password')) {
        setFieldErrors({ password: msg });
      } else if (lower.includes('valid email')) {
        setFieldErrors({ email: msg });
      }
      setFormError(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Real Firebase Forgot Password Email Reset
  const handleForgotRequestSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();

    const cleanEmail = sanitizeEmail(forgotEmail, 120);
    if (!cleanEmail || !EMAIL_RE.test(cleanEmail)) {
      setFieldErrors({ email: 'Enter a valid email address.' });
      setFormError('Enter a valid email address.');
      return;
    }

    setIsSubmitting(true);
    try {
      await sendForgotPasswordEmail(cleanEmail);
      setForgotEmailSentTo(cleanEmail);
      setFormSuccess(
        `Password reset email sent to ${cleanEmail}. Check your inbox and follow the link to choose a new password.`
      );
    } catch (err: any) {
      setFormError(
        err?.message || 'Could not send password reset email right now. Please try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  // Explicit Local Demo Sandbox
  const handleTryDemo = () => {
    clearFeedback();
    onLogin(
      {
        id: 'demo-sandbox',
        name: 'Demo User',
        email: 'demo@example.invalid',
        provider: 'demo',
      },
      false
    );
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center py-2.5 px-3.5 sm:px-6">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      {/* Compact Brand Header */}
      <div className="w-full max-w-[440px] mx-auto text-center mb-2">
        <div className="inline-flex items-center justify-center gap-2 mb-0.5">
          <div className="w-8 h-8 rounded-xl bg-emerald-800 text-white flex items-center justify-center shadow-xs shrink-0">
            <Wallet className="w-4 h-4" aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 font-outfit">
            BudgetPal
          </h1>
        </div>
        <p className="text-xs text-slate-700 leading-snug">
          Track monthly spending, category limits, recurring bills, and savings goals in INR or USD.
        </p>
      </div>

      {/* Main Auth Card */}
      <main id="main-content" tabIndex={-1} className="w-full max-w-[440px] mx-auto focus:outline-none">
        <div className="bg-white rounded-2xl border border-slate-200 shadow-lg shadow-slate-200/60 p-4 sm:p-5">
          {/* LOG IN / SIGN UP TABS */}
          {cardView === 'main' && (
            <div
              role="tablist"
              aria-label="Account access mode"
              className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200 mb-3"
            >
              <button
                id="tab-signin"
                type="button"
                role="tab"
                aria-selected={authMode === 'login'}
                onClick={() => switchAuthMode('login')}
                className={`py-1.5 px-3 rounded-lg text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                  authMode === 'login'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-700 hover:text-slate-900'
                }`}
              >
                Log in
              </button>
              <button
                id="tab-signup"
                type="button"
                role="tab"
                aria-selected={authMode === 'signup'}
                onClick={() => switchAuthMode('signup')}
                className={`py-1.5 px-3 rounded-lg text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                  authMode === 'signup'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-700 hover:text-slate-900'
                }`}
              >
                Sign up
              </button>
            </div>
          )}

          {/* Pending Demo Migration Notice on Sign Up */}
          {cardView === 'main' && authMode === 'signup' && hasPendingDemoMigration && (
            <div
              id="demo-migration-callout"
              className="mb-3 p-2.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-950 flex items-start gap-2"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              <span>
                Your local demo data on this device will automatically migrate into your new account.
              </span>
            </div>
          )}

          {/* Accessible Alert Banners */}
          {formError && (
            <div
              ref={formAlertRef}
              id="auth-error-banner"
              role="alert"
              aria-live="polite"
              className="mb-3 p-2.5 bg-rose-50 border border-rose-300 rounded-xl text-xs text-rose-900 flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          {formSuccess && (
            <div
              id="auth-success-banner"
              role="status"
              aria-live="polite"
              className="mb-3 p-2.5 bg-emerald-50 border border-emerald-300 rounded-xl text-xs text-emerald-900 flex items-start gap-2"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-800 shrink-0 mt-0.5" />
              <span>{formSuccess}</span>
            </div>
          )}

          {/* VIEW 1: MAIN (GOOGLE FIRST + EMAIL/PASSWORD) */}
          {cardView === 'main' && (
            <div>
              {/* Official Google Sign-In Button FIRST */}
              <button
                id="btn-google-signin"
                type="button"
                disabled={isGoogleLoading || isSubmitting}
                aria-busy={isGoogleLoading}
                onClick={handleGoogleSignIn}
                className="btn-social w-full py-2.5 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 hover:border-slate-400 text-slate-900 text-sm font-semibold shadow-2xs transition flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {isGoogleLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin text-slate-700" />
                ) : (
                  <OfficialGoogleGIcon className="w-4 h-4 shrink-0" />
                )}
                <span>
                  {isGoogleLoading ? 'Connecting to Google...' : 'Continue with Google'}
                </span>
              </button>

              {/* Divider */}
              <div className="relative my-3">
                <div className="absolute inset-0 flex items-center" aria-hidden="true">
                  <div className="w-full border-t border-slate-200" />
                </div>
                <div className="relative flex justify-center text-[11px] uppercase tracking-wider">
                  <span className="bg-white px-2.5 text-slate-600 font-semibold">or</span>
                </div>
              </div>

              {/* Email / Password Form */}
              <form onSubmit={handleEmailSubmit} noValidate className="space-y-2.5">
                {authMode === 'signup' && (
                  <div>
                    <label
                      htmlFor="input-name"
                      className="block text-xs font-bold text-slate-800 mb-1"
                    >
                      Full name
                    </label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                        <User className="w-4 h-4" />
                      </div>
                      <input
                        id="input-name"
                        name="name"
                        type="text"
                        autoComplete="name"
                        required
                        value={name}
                        onChange={(e) => {
                          setName(e.target.value);
                          if (fieldErrors.name) setFieldErrors((p) => ({ ...p, name: undefined }));
                        }}
                        aria-invalid={Boolean(fieldErrors.name)}
                        aria-describedby={fieldErrors.name ? 'error-name' : undefined}
                        placeholder="Enter your name"
                        className={`w-full pl-9 pr-3 py-2 bg-slate-50 border rounded-xl text-sm text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-700/25 ${
                          fieldErrors.name
                            ? 'border-rose-500 focus:border-rose-600'
                            : 'border-slate-300 focus:border-emerald-700'
                        }`}
                      />
                    </div>
                    {fieldErrors.name && (
                      <p id="error-name" role="alert" className="mt-1 text-[11px] font-medium text-rose-700">
                        {fieldErrors.name}
                      </p>
                    )}
                  </div>
                )}

                <div>
                  <label
                    htmlFor="input-email"
                    className="block text-xs font-bold text-slate-800 mb-1"
                  >
                    Email address
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                      <Mail className="w-4 h-4" />
                    </div>
                    <input
                      id="input-email"
                      name="email"
                      type="email"
                      autoComplete="email"
                      required
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        if (fieldErrors.email) setFieldErrors((p) => ({ ...p, email: undefined }));
                      }}
                      aria-invalid={Boolean(fieldErrors.email)}
                      aria-describedby={fieldErrors.email ? 'error-email' : undefined}
                      placeholder="you@example.com"
                      className={`w-full pl-9 pr-3 py-2 bg-slate-50 border rounded-xl text-sm text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-700/25 ${
                        fieldErrors.email
                          ? 'border-rose-500 focus:border-rose-600'
                          : 'border-slate-300 focus:border-emerald-700'
                      }`}
                    />
                  </div>
                  {fieldErrors.email && (
                    <p id="error-email" role="alert" className="mt-1 text-[11px] font-medium text-rose-700">
                      {fieldErrors.email}
                    </p>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label
                      htmlFor="input-password"
                      className="block text-xs font-bold text-slate-800"
                    >
                      Password
                    </label>
                    {authMode === 'signup' && password.length > 0 && (
                      <span
                        id="password-strength-label"
                        className={`text-[11px] font-bold ${pwStats.textColor}`}
                      >
                        Strength: {pwStats.label}
                      </span>
                    )}
                  </div>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                      <Lock className="w-4 h-4" />
                    </div>
                    <input
                      id="input-password"
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete={authMode === 'signup' ? 'new-password' : 'current-password'}
                      required
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (fieldErrors.password) setFieldErrors((p) => ({ ...p, password: undefined }));
                      }}
                      aria-invalid={Boolean(fieldErrors.password)}
                      aria-describedby={
                        fieldErrors.password
                          ? 'error-password'
                          : authMode === 'signup'
                          ? 'password-helper-text'
                          : undefined
                      }
                      placeholder={
                        authMode === 'signup' ? 'At least 10 characters' : 'Enter your password'
                      }
                      className={`w-full pl-9 pr-10 py-2 bg-slate-50 border rounded-xl text-sm text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-700/25 ${
                        fieldErrors.password
                          ? 'border-rose-500 focus:border-rose-600'
                          : 'border-slate-300 focus:border-emerald-700'
                      }`}
                    />
                    <button
                      id="btn-toggle-password"
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-500 hover:text-slate-800 cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>

                  {/* zxcvbn Strength Meter + Non-Blocking Live Feedback (Sign Up) */}
                  {authMode === 'signup' && (
                    <div className="mt-1.5 space-y-1">
                      <div
                        className="flex gap-1"
                        role="progressbar"
                        aria-label="Password strength"
                        aria-valuemin={0}
                        aria-valuemax={4}
                        aria-valuenow={password.length > 0 ? pwStats.score : 0}
                      >
                        {[0, 1, 2, 3].map((lvl) => (
                          <div
                            key={lvl}
                            className={`h-1 flex-1 rounded-sm transition-colors ${
                              password.length > 0 && pwStats.score >= lvl
                                ? pwStats.barColor
                                : 'bg-slate-200'
                            }`}
                          />
                        ))}
                      </div>
                      <p id="password-helper-text" className="text-[11px] text-slate-600 leading-tight">
                        Minimum 10 characters. Checked against commonly breached passwords.
                      </p>
                      {password.length > 0 && (pwStats.warning || pwStats.suggestions.length > 0) && (
                        <div
                          id="password-live-feedback"
                          className={`text-[11px] leading-tight ${
                            pwStats.isBreached ? 'text-rose-700 font-semibold' : 'text-slate-600'
                          }`}
                        >
                          {pwStats.warning ? <span>{pwStats.warning} </span> : null}
                          {pwStats.suggestions[0] && <span>{pwStats.suggestions[0]}</span>}
                        </div>
                      )}
                    </div>
                  )}

                  {fieldErrors.password && (
                    <p id="error-password" role="alert" className="mt-1 text-[11px] font-medium text-rose-700">
                      {fieldErrors.password}
                    </p>
                  )}
                </div>

                {/* Remember session & Forgot password */}
                <div className="flex items-center justify-between text-xs pt-0.5">
                  <label className="inline-flex items-center gap-2 cursor-pointer select-none text-slate-700">
                    <input
                      id="checkbox-remember"
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="rounded border-slate-400 text-emerald-800 focus:ring-emerald-700"
                    />
                    <span>Remember session</span>
                  </label>
                  {authMode === 'login' && (
                    <button
                      id="btn-forgot-password"
                      type="button"
                      onClick={() => {
                        clearFeedback();
                        setForgotEmail(email);
                        setForgotEmailSentTo('');
                        setCardView('forgot');
                      }}
                      className="font-semibold text-emerald-800 hover:text-emerald-950 underline underline-offset-2 cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>

                {/* Primary CTA (emerald-800 #065F46 -> 7.65:1 contrast with white text) */}
                <button
                  id="btn-auth-submit"
                  type="submit"
                  disabled={isSubmitting || isGoogleLoading}
                  aria-busy={isSubmitting}
                  className="btn-cta w-full py-2.5 px-4 rounded-xl text-sm font-bold text-white bg-emerald-800 hover:bg-emerald-900 shadow-sm transition flex items-center justify-center gap-2 cursor-pointer disabled:bg-slate-700 disabled:text-white disabled:cursor-not-allowed"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>
                        {authMode === 'signup' ? 'Creating account...' : 'Logging in...'}
                      </span>
                    </>
                  ) : (
                    <>
                      <span>{authMode === 'signup' ? 'Sign up' : 'Log in'}</span>
                      <ArrowRight className="w-4 h-4 icon-nudge-right" />
                    </>
                  )}
                </button>

                {/* Consent Text directly under Sign up button */}
                {authMode === 'signup' && (
                  <p id="signup-consent-text" className="text-[11px] text-center text-slate-700 leading-snug pt-0.5">
                    By signing up, you agree to our{' '}
                    <a
                      href="/privacy"
                      onClick={(e) => {
                        if (onOpenPrivacyPolicy) {
                          e.preventDefault();
                          onOpenPrivacyPolicy();
                        }
                      }}
                      className="font-semibold text-emerald-800 hover:underline underline-offset-2"
                    >
                      Privacy Policy
                    </a>{' '}
                    and{' '}
                    <a
                      href="/terms"
                      onClick={(e) => {
                        if (onOpenTerms) {
                          e.preventDefault();
                          onOpenTerms();
                        }
                      }}
                      className="font-semibold text-emerald-800 hover:underline underline-offset-2"
                    >
                      Terms &amp; Conditions
                    </a>
                    .
                  </p>
                )}
              </form>

              {/* Secondary Action: Try demo */}
              <div className="mt-2.5 pt-2.5 border-t border-slate-200 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5">
                <span className="text-[11px] text-slate-700">
                  Want to explore sample data first?
                </span>
                <button
                  id="btn-try-demo"
                  type="button"
                  disabled={isSubmitting || isGoogleLoading}
                  onClick={handleTryDemo}
                  className="btn-lift px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-900 whitespace-nowrap cursor-pointer"
                >
                  Try demo
                </button>
              </div>
            </div>
          )}

          {/* VIEW 2: FORGOT PASSWORD (FIREBASE RESET EMAIL) */}
          {cardView === 'forgot' && (
            <div className="space-y-3">
              <button
                id="btn-back-from-forgot"
                type="button"
                onClick={() => {
                  clearFeedback();
                  setCardView('main');
                }}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 hover:text-slate-900 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to Log in</span>
              </button>

              <div>
                <h2 className="text-base font-bold text-slate-900">Reset your password</h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  {forgotEmailSentTo
                    ? `We sent a password reset link to ${forgotEmailSentTo}.`
                    : 'Enter your account email and we will send you a password reset link.'}
                </p>
              </div>

              {!forgotEmailSentTo ? (
                <form onSubmit={handleForgotRequestSubmit} noValidate className="space-y-3">
                  <div>
                    <label
                      htmlFor="input-forgot-email"
                      className="block text-xs font-bold text-slate-800 mb-1"
                    >
                      Email address
                    </label>
                    <input
                      id="input-forgot-email"
                      name="email"
                      type="email"
                      autoComplete="email"
                      required
                      value={forgotEmail}
                      onChange={(e) => {
                        setForgotEmail(e.target.value);
                        if (fieldErrors.email) setFieldErrors((p) => ({ ...p, email: undefined }));
                      }}
                      aria-invalid={Boolean(fieldErrors.email)}
                      aria-describedby={fieldErrors.email ? 'error-forgot-email' : undefined}
                      placeholder="you@example.com"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-700/25 focus:border-emerald-700"
                    />
                    {fieldErrors.email && (
                      <p id="error-forgot-email" role="alert" className="mt-1 text-[11px] font-medium text-rose-700">
                        {fieldErrors.email}
                      </p>
                    )}
                  </div>

                  <button
                    id="btn-forgot-submit"
                    type="submit"
                    disabled={isSubmitting}
                    aria-busy={isSubmitting}
                    className="btn-cta w-full py-2.5 px-4 rounded-xl text-sm font-bold text-white bg-emerald-800 hover:bg-emerald-900 transition flex items-center justify-center gap-2 cursor-pointer disabled:bg-slate-600"
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Sending reset email...</span>
                      </>
                    ) : (
                      <span>Send reset email</span>
                    )}
                  </button>
                </form>
              ) : (
                <div className="space-y-2.5">
                  <button
                    id="btn-forgot-return-login"
                    type="button"
                    onClick={() => {
                      clearFeedback();
                      setEmail(forgotEmailSentTo);
                      setAuthMode('login');
                      setCardView('main');
                    }}
                    className="btn-cta w-full py-2.5 px-4 rounded-xl text-sm font-bold text-white bg-emerald-800 hover:bg-emerald-900 transition flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <span>Return to Log in</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </main>

      {/* Consistent Storage & Sign-Out Footer */}
      <footer id="login-footer" className="w-full max-w-[440px] mx-auto mt-2.5 text-center space-y-1">
        <p className="text-[11px] text-slate-700 leading-snug">
          Saved locally per account in this browser. Signing out ends your session without deleting saved data.
        </p>
        <div className="flex items-center justify-center gap-3 text-[11px] text-slate-700">
          <a
            href="/privacy"
            onClick={(e) => {
              if (onOpenPrivacyPolicy) {
                e.preventDefault();
                onOpenPrivacyPolicy();
              }
            }}
            className="font-semibold text-emerald-800 hover:underline underline-offset-2"
          >
            Privacy Policy
          </a>
          <span aria-hidden="true">•</span>
          <a
            href="/terms"
            onClick={(e) => {
              if (onOpenTerms) {
                e.preventDefault();
                onOpenTerms();
              }
            }}
            className="font-semibold text-emerald-800 hover:underline underline-offset-2"
          >
            Terms &amp; Conditions
          </a>
        </div>
      </footer>
    </div>
  );
};

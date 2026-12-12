import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import {
  X,
  User,
  Mail,
  ShieldCheck,
  Lock,
  Eye,
  EyeOff,
  KeyRound,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Calendar,
  Bell,
  Sparkles,
  Download,
  Upload,
  Trash2,
  LogOut,
  RotateCcw,
  Save,
  Check,
  DollarSign,
  FileText,
  Globe,
  Monitor,
  Palette,
  Target,
  SlidersHorizontal,
} from 'lucide-react';
import {
  AuthUser,
  Category,
  CategoryLimit,
  Currency,
  NotificationSettings,
  RegionalSettings,
  ThemePreference,
} from '../types';
import { sanitizeEmail, sanitizePlainText } from '../utils/sanitize';
import { evaluatePassword } from '../utils/passwordValidation';
import { changeAccountEmail, changeAccountPassword } from '../utils/firebaseAuthService';
import { convertExactAmount, DEFAULT_USD_TO_INR_RATE } from '../utils/currency';
import { PrivacyNoteCard } from './LegalPages';

interface ProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: AuthUser;
  onUpdateUser: (updated: AuthUser) => void;
  onEmailChanged?: (newEmail: string, idToken?: string) => void;
  onSignOut: () => void;
  currentCurrency: Currency;
  usdToInrRate?: number;
  categoryLimits: CategoryLimit[];
  onExportJsonBackup: () => void;
  onOpenReports: () => void;
  onImportBackup: (content: string, fileName: string) => { ok: boolean; message: string };
  onResetCategoryLimits: () => void;
  onDeleteAllTransactions: () => void;
  onOpenFullResetModal?: () => void;
  onDeleteAccount: (
    confirmText: string,
    currentPassword?: string
  ) => Promise<{ ok: boolean; message?: string }>;
  onTriggerTestNotification?: () => string;
  initialTab?: 'profile' | 'preferences' | 'security' | 'data';
}

const AVATAR_COLORS = [
  { name: 'Emerald', bg: 'bg-emerald-600' },
  { name: 'Teal', bg: 'bg-teal-600' },
  { name: 'Indigo', bg: 'bg-indigo-600' },
  { name: 'Slate', bg: 'bg-slate-700' },
  { name: 'Amber', bg: 'bg-amber-600' },
  { name: 'Rose', bg: 'bg-rose-600' },
];

const DEFAULT_REGIONAL: RegionalSettings = {
  dateFormat: 'DD/MM/YYYY',
  numberLocale: 'en-IN',
  weekStart: 'monday',
};

const DEFAULT_NOTIFICATIONS: NotificationSettings = {
  categoryAlerts: true,
  recurringReminders: true,
  browserAlerts: false,
  weeklySummary: false,
};

function formatIncomeDisplay(value: number | undefined, currency: Currency): string {
  const num = typeof value === 'number' && Number.isFinite(value) ? value : 0;
  if (num <= 0) return '';
  if (currency === 'INR') {
    return new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(Math.round(num));
  }
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: num % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(num);
}

function parseNumericInput(raw: string): number {
  const cleaned = raw.replace(/[^0-9.]/g, '');
  if (!cleaned) return 0;
  const parsed = parseFloat(cleaned);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

export const ProfileModal: React.FC<ProfileModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  onUpdateUser,
  onEmailChanged,
  onSignOut,
  currentCurrency,
  usdToInrRate = DEFAULT_USD_TO_INR_RATE,
  categoryLimits,
  onExportJsonBackup,
  onOpenReports,
  onImportBackup,
  onResetCategoryLimits,
  onDeleteAllTransactions,
  onOpenFullResetModal,
  onDeleteAccount,
  onTriggerTestNotification,
  initialTab = 'profile',
}) => {
  const [activeTab, setActiveTab] = useState<'profile' | 'preferences' | 'security' | 'data'>(initialTab);
  const [isHeaderCollapsed, setIsHeaderCollapsed] = useState(false);

  const displayedBaselineIncome = useMemo(
    () =>
      convertExactAmount(
        currentUser.monthlyIncome ?? 75000,
        currentUser.monthlyIncomeCurrency || 'INR',
        currentCurrency,
        usdToInrRate
      ),
    [currentUser.monthlyIncome, currentUser.monthlyIncomeCurrency, currentCurrency, usdToInrRate]
  );

  // Editable Profile & Preferences Draft State
  const [name, setName] = useState(currentUser.name || '');
  const [selectedColor, setSelectedColor] = useState(currentUser.avatarColor || 'bg-emerald-600');
  const [goalTitle, setGoalTitle] = useState(currentUser.primaryGoal?.title || '');
  const [goalTarget, setGoalTarget] = useState<string>(() =>
    currentUser.primaryGoal?.targetAmount ? String(currentUser.primaryGoal.targetAmount) : ''
  );
  const [goalDate, setGoalDate] = useState(currentUser.primaryGoal?.targetDate || '');

  const [incomeInput, setIncomeInput] = useState<string>(() =>
    formatIncomeDisplay(displayedBaselineIncome, currentCurrency)
  );
  const [incomeFocused, setIncomeFocused] = useState(false);

  const [alertThreshold, setAlertThreshold] = useState<number>(currentUser.alertThreshold ?? 80);
  const [categoryThresholds, setCategoryThresholds] = useState<Partial<Record<Category, number>>>(
    currentUser.categoryThresholds || {}
  );
  const [aiEnabled, setAiEnabled] = useState<boolean>(currentUser.aiEnabled !== false);
  const [aiAdvisorStyle, setAiAdvisorStyle] = useState<'conservative' | 'balanced' | 'aggressive'>(
    currentUser.aiAdvisorStyle || 'balanced'
  );
  const [regionalSettings, setRegionalSettings] = useState<RegionalSettings>(
    currentUser.regionalSettings || DEFAULT_REGIONAL
  );
  const [notificationSettings, setNotificationSettings] = useState<NotificationSettings>(
    currentUser.notificationSettings || DEFAULT_NOTIFICATIONS
  );
  const [theme, setTheme] = useState<ThemePreference>(currentUser.theme || 'light');

  // Unsaved-changes guard dialog
  const [showDiscardPrompt, setShowDiscardPrompt] = useState(false);

  // Security: Email change (Email provider only)
  const [newEmailInput, setNewEmailInput] = useState(currentUser.email || '');
  const [emailCurrentPassword, setEmailCurrentPassword] = useState('');
  const [emailSuccess, setEmailSuccess] = useState('');
  const [emailError, setEmailError] = useState('');
  const [isUpdatingEmail, setIsUpdatingEmail] = useState(false);

  // Security: Password change (Email provider only)
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [passwordSuccess, setPasswordSuccess] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);

  // Danger Zone: Delete Account type-to-confirm
  const [showDeleteAccountBox, setShowDeleteAccountBox] = useState(false);
  const [deleteAccountConfirmText, setDeleteAccountConfirmText] = useState('');
  const [deleteAccountPassword, setDeleteAccountPassword] = useState('');
  const [deleteAccountError, setDeleteAccountError] = useState('');
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);

  // Data & Danger Zone: Split Reset (type-to-confirm + backup offer) & Import/Export
  const [activeResetPanel, setActiveResetPanel] = useState<'none' | 'limits' | 'transactions'>('none');
  const [resetConfirmInput, setResetConfirmInput] = useState('');
  const [dataStatus, setDataStatus] = useState('');
  const [dataError, setDataError] = useState('');
  const [notificationTestStatus, setNotificationTestStatus] = useState('');

  // Save feedback toast
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const importFileInputRef = useRef<HTMLInputElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const modalCardRef = useRef<HTMLDivElement>(null);

  const resetDraftFromUser = useCallback(() => {
    setName(currentUser.name || '');
    setSelectedColor(currentUser.avatarColor || 'bg-emerald-600');
    setGoalTitle(currentUser.primaryGoal?.title || '');
    setGoalTarget(
      currentUser.primaryGoal?.targetAmount ? String(currentUser.primaryGoal.targetAmount) : ''
    );
    setGoalDate(currentUser.primaryGoal?.targetDate || '');
    setIncomeInput(formatIncomeDisplay(displayedBaselineIncome, currentCurrency));
    setAlertThreshold(currentUser.alertThreshold ?? 80);
    setCategoryThresholds(currentUser.categoryThresholds || {});
    setAiEnabled(currentUser.aiEnabled !== false);
    setAiAdvisorStyle(currentUser.aiAdvisorStyle || 'balanced');
    setRegionalSettings(currentUser.regionalSettings || DEFAULT_REGIONAL);
    setNotificationSettings(currentUser.notificationSettings || DEFAULT_NOTIFICATIONS);
    setTheme(currentUser.theme || 'light');
    setNewEmailInput(currentUser.email || '');
    setShowDiscardPrompt(false);
  }, [currentUser, currentCurrency, displayedBaselineIncome]);

  const prevIsOpenRef = useRef(false);
  const prevUserIdRef = useRef(currentUser.id);
  const prevCurrencyRef = useRef(currentCurrency);

  // Synchronize draft & reset tab/alerts only when modal opens or active account ID changes
  useEffect(() => {
    const justOpened = isOpen && !prevIsOpenRef.current;
    const userSwitched = isOpen && currentUser.id !== prevUserIdRef.current;
    prevIsOpenRef.current = isOpen;
    prevUserIdRef.current = currentUser.id;

    if (!justOpened && !userSwitched) return;

    setActiveTab(initialTab);
    resetDraftFromUser();
    setIsHeaderCollapsed(false);
    setActiveResetPanel('none');
    setResetConfirmInput('');
    setShowDeleteAccountBox(false);
    setDeleteAccountConfirmText('');
    setDeleteAccountPassword('');
    setDeleteAccountError('');
    setDataStatus('');
    setDataError('');
    setEmailError('');
    setEmailSuccess('');
    setEmailCurrentPassword('');
    setPasswordError('');
    setPasswordSuccess('');
    setNotificationTestStatus('');
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
    }
  }, [isOpen, initialTab, currentUser.id, resetDraftFromUser]);

  // Keep formatted income & email input synced if currency or email changes while modal is open
  useEffect(() => {
    if (!isOpen) {
      prevCurrencyRef.current = currentCurrency;
      return;
    }
    if (prevCurrencyRef.current !== currentCurrency) {
      prevCurrencyRef.current = currentCurrency;
      setIncomeInput(formatIncomeDisplay(displayedBaselineIncome, currentCurrency));
    }
  }, [isOpen, currentCurrency, displayedBaselineIncome]);

  useEffect(() => {
    if (isOpen) {
      setNewEmailInput(currentUser.email || '');
    }
  }, [isOpen, currentUser.email]);

  // Compute dirty state by comparing draft fields against persisted currentUser
  const parsedIncome = useMemo(() => parseNumericInput(incomeInput), [incomeInput]);
  const parsedGoalTarget = useMemo(() => parseNumericInput(goalTarget), [goalTarget]);

  const isDirty = useMemo(() => {
    const origIncome = Math.round(displayedBaselineIncome * 100) / 100;
    const origGoal = currentUser.primaryGoal || { title: '', targetAmount: 0, targetDate: '' };
    const origRegional = currentUser.regionalSettings || DEFAULT_REGIONAL;
    const origNotif = currentUser.notificationSettings || DEFAULT_NOTIFICATIONS;
    const origCatThresholds = currentUser.categoryThresholds || {};

    const cleanGoalTitle = sanitizePlainText(goalTitle, 80);
    const cleanName = sanitizePlainText(name, 80);

    if (cleanName !== (currentUser.name || '')) return true;
    if (selectedColor !== (currentUser.avatarColor || 'bg-emerald-600')) return true;
    if (cleanGoalTitle !== (origGoal.title || '')) return true;
    if (Math.round(parsedGoalTarget) !== Math.round(origGoal.targetAmount || 0)) return true;
    if (goalDate !== (origGoal.targetDate || '')) return true;
    if (Math.abs(parsedIncome - origIncome) > 0.01) return true;
    if (alertThreshold !== (currentUser.alertThreshold ?? 80)) return true;
    if (aiEnabled !== (currentUser.aiEnabled !== false)) return true;
    if (aiAdvisorStyle !== (currentUser.aiAdvisorStyle || 'balanced')) return true;
    if (theme !== (currentUser.theme || 'light')) return true;

    if (
      regionalSettings.dateFormat !== origRegional.dateFormat ||
      regionalSettings.numberLocale !== origRegional.numberLocale ||
      regionalSettings.weekStart !== origRegional.weekStart
    ) {
      return true;
    }

    if (
      notificationSettings.categoryAlerts !== origNotif.categoryAlerts ||
      notificationSettings.recurringReminders !== origNotif.recurringReminders ||
      notificationSettings.browserAlerts !== origNotif.browserAlerts ||
      notificationSettings.weeklySummary !== origNotif.weeklySummary
    ) {
      return true;
    }

    const catKeys = new Set([
      ...Object.keys(origCatThresholds),
      ...Object.keys(categoryThresholds),
    ]) as Set<Category>;
    for (const k of catKeys) {
      if ((categoryThresholds[k] ?? undefined) !== (origCatThresholds[k] ?? undefined)) {
        return true;
      }
    }

    return false;
  }, [
    currentUser,
    displayedBaselineIncome,
    name,
    selectedColor,
    goalTitle,
    parsedGoalTarget,
    goalDate,
    parsedIncome,
    alertThreshold,
    categoryThresholds,
    aiEnabled,
    aiAdvisorStyle,
    regionalSettings,
    notificationSettings,
    theme,
  ]);

  const requestClose = useCallback(() => {
    if (isDirty) {
      setShowDiscardPrompt(true);
      return;
    }
    onClose();
  }, [isDirty, onClose]);

  // Escape key handling with unsaved-changes check
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (showDiscardPrompt) {
          setShowDiscardPrompt(false);
        } else {
          requestClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, showDiscardPrompt, requestClose]);

  const pwEval = useMemo(
    () => evaluatePassword(newPassword, [currentUser.name, currentUser.email]),
    [newPassword, currentUser.name, currentUser.email]
  );

  const deviceBrowserSummary = useMemo(() => {
    if (typeof navigator === 'undefined') return 'Current Web Browser';
    const ua = navigator.userAgent || '';
    const browser = ua.includes('Firefox')
      ? 'Firefox'
      : ua.includes('Edg/')
      ? 'Edge'
      : ua.includes('Chrome')
      ? 'Chrome'
      : ua.includes('Safari')
      ? 'Safari'
      : 'Web Browser';
    return `${browser} (Current Session)`;
  }, []);

  if (!isOpen) return null;

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(null);
    }, 2800);
  };

  const handleSaveAllChanges = () => {
    const safeName = sanitizePlainText(name, 80) || currentUser.name;
    const safeGoalTitle = sanitizePlainText(goalTitle, 80);
    const goalSummary = safeGoalTitle
      ? `${safeGoalTitle}${parsedGoalTarget > 0 ? ` (${currentCurrency === 'INR' ? '₹' : '$'}${formatIncomeDisplay(parsedGoalTarget, currentCurrency)})` : ''}`
      : undefined;

    const incomeEdited = Math.abs(parsedIncome - displayedBaselineIncome) > 0.01;

    const updated: AuthUser = {
      ...currentUser,
      name: safeName,
      avatarColor: selectedColor,
      bio: goalSummary,
      primaryGoal: {
        title: safeGoalTitle,
        targetAmount: Math.round(parsedGoalTarget),
        targetDate: goalDate,
      },
      monthlyIncome: incomeEdited ? parsedIncome : (currentUser.monthlyIncome ?? 75000),
      monthlyIncomeCurrency: incomeEdited
        ? currentCurrency
        : (currentUser.monthlyIncomeCurrency || 'INR'),
      currencyPreference: currentCurrency,
      alertThreshold: Math.min(100, Math.max(10, Math.round(alertThreshold || 80))),
      categoryThresholds,
      aiEnabled,
      aiAdvisorStyle,
      regionalSettings,
      notificationSettings,
      theme,
    };

    onUpdateUser(updated);
    setShowDiscardPrompt(false);
    setIncomeInput(formatIncomeDisplay(parsedIncome, currentCurrency));
    showToast('Profile & settings saved.');
  };

  const handleCancelChanges = () => {
    if (isDirty) {
      setShowDiscardPrompt(true);
    } else {
      onClose();
    }
  };

  const handleDiscardAndClose = () => {
    resetDraftFromUser();
    onClose();
  };

  const handleSaveEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmailError('');
    setEmailSuccess('');

    const cleanNewEmail = sanitizeEmail(newEmailInput, 120);
    if (!cleanNewEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanNewEmail)) {
      setEmailError('Enter a valid new email address.');
      return;
    }
    if (cleanNewEmail === currentUser.email.toLowerCase()) {
      setEmailError('New email matches your current email address.');
      return;
    }
    if (!emailCurrentPassword) {
      setEmailError('Enter your current password to confirm this change.');
      return;
    }

    setIsUpdatingEmail(true);
    try {
      const result = await changeAccountEmail({
        currentPassword: emailCurrentPassword,
        newEmail: cleanNewEmail,
      });
      setEmailSuccess(result.message);
      setEmailCurrentPassword('');
      if (result.immediate) {
        onEmailChanged?.(result.newEmail, result.idToken);
        showToast('Email updated.');
      } else {
        showToast('Verification email sent.');
      }
    } catch (err: any) {
      setEmailError(err?.message || 'Unable to update email right now.');
    } finally {
      setIsUpdatingEmail(false);
    }
  };

  const handleSavePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError('');
    setPasswordSuccess('');

    if (!currentPassword) {
      setPasswordError('Enter your current password.');
      return;
    }
    if (!pwEval.canSubmit) {
      setPasswordError(
        pwEval.criticalError || 'New password must be at least 10 characters and not commonly breached.'
      );
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('New passwords do not match.');
      return;
    }

    setIsUpdatingPassword(true);
    try {
      const result = await changeAccountPassword({
        currentPassword,
        newPassword,
      });
      setPasswordSuccess(result.message);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      showToast('Password updated.');
    } catch (err: any) {
      setPasswordError(err?.message || 'Unable to update password.');
    } finally {
      setIsUpdatingPassword(false);
    }
  };

  const handleToggleBrowserAlerts = async () => {
    const nextVal = !notificationSettings.browserAlerts;
    if (nextVal && typeof window !== 'undefined' && 'Notification' in window) {
      try {
        const perm = await Notification.requestPermission();
        if (perm === 'denied') {
          setNotificationTestStatus('Browser notification permission was blocked in browser settings.');
          return;
        }
        setNotificationTestStatus(`Browser notifications permission: ${perm}.`);
      } catch {
        setNotificationTestStatus('Browser notifications permission requested.');
      }
    }
    setNotificationSettings((prev) => ({ ...prev, browserAlerts: nextVal }));
  };

  const initials = (name || currentUser.name || 'User')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('');

  const isGoogleUser = currentUser.provider === 'google';
  const isEmailUser = currentUser.provider === 'email';
  const formattedIncomePreview =
    parsedIncome > 0
      ? currentCurrency === 'INR'
        ? `₹${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(Math.round(parsedIncome))}`
        : `$${new Intl.NumberFormat('en-US', {
            minimumFractionDigits: parsedIncome % 1 === 0 ? 0 : 2,
            maximumFractionDigits: 2,
          }).format(parsedIncome)}`
      : 'Not set';

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const tabs: Array<'profile' | 'preferences' | 'security' | 'data'> = [
      'profile',
      'preferences',
      'security',
      'data',
    ];
    const idx = tabs.indexOf(activeTab);
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      const next = tabs[(idx + 1) % tabs.length];
      setActiveTab(next);
      document.getElementById(`tab-profile-${next === 'profile' ? 'info' : next}`)?.focus();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      const prev = tabs[(idx - 1 + tabs.length) % tabs.length];
      setActiveTab(prev);
      document.getElementById(`tab-profile-${prev === 'profile' ? 'info' : prev}`)?.focus();
    }
  };

  return (
    <div
      id="profile-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-900/60 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) requestClose();
      }}
    >
      <div
        ref={modalCardRef}
        id="profile-modal-card"
        className="bg-white w-full max-w-2xl rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]"
      >
        {/* Collapsible Top Banner Header */}
        <div
          id="profile-modal-header"
          data-collapsed={isHeaderCollapsed ? 'true' : 'false'}
          className={`relative bg-gradient-to-r from-emerald-800 via-teal-800 to-slate-900 text-white shrink-0 transition-all duration-200 ${
            isHeaderCollapsed ? 'px-5 py-3' : 'p-5 sm:p-6'
          }`}
        >
          <button
            id="btn-close-profile-modal"
            type="button"
            onClick={requestClose}
            aria-label="Close Profile & Settings"
            className="absolute top-3 right-3 p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>

          <div
            className={`flex items-center gap-3.5 ${
              isHeaderCollapsed ? 'flex-row pr-10' : 'flex-col sm:flex-row sm:items-start pt-1 pr-8'
            }`}
          >
            <div
              className={`rounded-2xl ${selectedColor} text-white font-black flex items-center justify-center shadow-lg shadow-black/20 border-2 border-white/30 overflow-hidden shrink-0 transition-all duration-200 ${
                isHeaderCollapsed ? 'w-9 h-9 text-sm rounded-xl' : 'w-16 h-16 sm:w-20 sm:h-20 text-xl sm:text-2xl'
              }`}
            >
              {currentUser.avatar ? (
                <img
                  src={currentUser.avatar}
                  alt={`${currentUser.name} avatar`}
                  className="w-full h-full object-cover"
                  referrerPolicy="no-referrer"
                  loading="lazy"
                />
              ) : (
                <span>{initials}</span>
              )}
            </div>

            <div className={isHeaderCollapsed ? 'text-left flex-1 min-w-0' : 'text-center sm:text-left flex-1 min-w-0'}>
              <div
                className={`flex flex-wrap items-center gap-2 ${
                  isHeaderCollapsed ? 'justify-start' : 'justify-center sm:justify-start'
                }`}
              >
                <h2
                  id="profile-modal-title"
                  className={`font-black font-outfit tracking-tight truncate ${
                    isHeaderCollapsed ? 'text-base' : 'text-xl sm:text-2xl'
                  }`}
                >
                  {name || currentUser.name}
                </h2>
                <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-white/20 text-emerald-100 border border-white/20 whitespace-nowrap">
                  {currentUser.provider === 'demo'
                    ? 'Demo Sandbox'
                    : isGoogleUser
                    ? 'Google Account'
                    : 'Email Account'}
                </span>
              </div>

              <p
                className={`text-xs text-emerald-100/90 flex items-center gap-1.5 truncate ${
                  isHeaderCollapsed
                    ? 'justify-start mt-0'
                    : 'justify-center sm:justify-start mt-0.5'
                }`}
              >
                <Mail className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{currentUser.email}</span>
              </p>

              {!isHeaderCollapsed && currentUser.joinedDate && (
                <div className="mt-1.5 text-[11px] text-emerald-100/80 flex items-center justify-center sm:justify-start gap-1.5">
                  <Calendar className="w-3 h-3" />
                  <span>Joined {currentUser.joinedDate}</span>
                </div>
              )}
            </div>
          </div>

          {toastMessage && (
            <div
              id="profile-save-toast"
              role="status"
              className="mt-3 p-2 bg-emerald-700 text-white text-xs font-bold rounded-xl shadow-md flex items-center justify-center gap-2 border border-white/30"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{toastMessage}</span>
            </div>
          )}
        </div>

        {/* Responsive Navigation Tabs */}
        <div
          role="tablist"
          aria-label="Profile and settings sections"
          onKeyDown={handleTabKeyDown}
          className="grid grid-cols-2 sm:flex border-b border-slate-200 bg-slate-50 px-2 sm:px-6 shrink-0"
        >
          <button
            id="tab-profile-info"
            type="button"
            role="tab"
            aria-selected={activeTab === 'profile'}
            onClick={() => setActiveTab('profile')}
            className={`py-2.5 px-2 sm:px-4 text-xs font-bold border-b-2 transition flex items-center justify-center sm:justify-start gap-1.5 cursor-pointer text-center sm:whitespace-nowrap ${
              activeTab === 'profile'
                ? 'border-emerald-700 text-emerald-900 bg-white'
                : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-white/70'
            }`}
          >
            <User className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Profile</span>
          </button>

          <button
            id="tab-profile-preferences"
            type="button"
            role="tab"
            aria-selected={activeTab === 'preferences'}
            onClick={() => setActiveTab('preferences')}
            className={`py-2.5 px-2 sm:px-4 text-xs font-bold border-b-2 transition flex items-center justify-center sm:justify-start gap-1.5 cursor-pointer text-center sm:whitespace-nowrap ${
              activeTab === 'preferences'
                ? 'border-emerald-700 text-emerald-900 bg-white'
                : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-white/70'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Preferences &amp; Alerts</span>
          </button>

          <button
            id="tab-profile-security"
            type="button"
            role="tab"
            aria-selected={activeTab === 'security'}
            onClick={() => setActiveTab('security')}
            className={`py-2.5 px-2 sm:px-4 text-xs font-bold border-b-2 transition flex items-center justify-center sm:justify-start gap-1.5 cursor-pointer text-center sm:whitespace-nowrap ${
              activeTab === 'security'
                ? 'border-emerald-700 text-emerald-900 bg-white'
                : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-white/70'
            }`}
          >
            <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Security &amp; Sessions</span>
          </button>

          <button
            id="tab-profile-data"
            type="button"
            role="tab"
            aria-selected={activeTab === 'data'}
            onClick={() => setActiveTab('data')}
            className={`py-2.5 px-2 sm:px-4 text-xs font-bold border-b-2 transition flex items-center justify-center sm:justify-start gap-1.5 cursor-pointer text-center sm:whitespace-nowrap ${
              activeTab === 'data'
                ? 'border-emerald-700 text-emerald-900 bg-white'
                : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-white/70'
            }`}
          >
            <FileText className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Data &amp; Danger Zone</span>
          </button>
        </div>

        {/* Scrollable Body (collapses header on scroll) */}
        <div
          ref={scrollContainerRef}
          id="profile-modal-scroll-body"
          onScroll={(e) => {
            const top = e.currentTarget.scrollTop;
            if (top > 24 && !isHeaderCollapsed) setIsHeaderCollapsed(true);
            else if (top <= 8 && isHeaderCollapsed) setIsHeaderCollapsed(false);
          }}
          className="p-4 sm:p-6 overflow-y-auto flex-1 space-y-6"
        >
          {/* TAB 1: PROFILE & PRIMARY GOAL */}
          {activeTab === 'profile' && (
            <div className="space-y-5" role="tabpanel" aria-labelledby="tab-profile-info">
              {/* Avatar Badge Color Picker */}
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                  Profile Badge Color
                </label>
                <div className="flex flex-wrap items-center gap-2.5">
                  {AVATAR_COLORS.map((color) => (
                    <button
                      key={color.name}
                      type="button"
                      onClick={() => setSelectedColor(color.bg)}
                      aria-label={`Select ${color.name} avatar color`}
                      aria-pressed={selectedColor === color.bg}
                      className={`w-8 h-8 rounded-xl ${color.bg} flex items-center justify-center text-white transition-all cursor-pointer shadow-xs ${
                        selectedColor === color.bg
                          ? 'ring-2 ring-slate-900 ring-offset-2 scale-110'
                          : 'opacity-80 hover:opacity-100 hover:scale-105'
                      }`}
                    >
                      {selectedColor === color.bg && <Check className="w-4 h-4" />}
                    </button>
                  ))}
                </div>
              </div>

              {/* Display Name & Read-Only Email */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-800 mb-1" htmlFor="profile-name">
                    Full Display Name
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                      <User className="w-4 h-4" />
                    </div>
                    <input
                      id="profile-name"
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Your full name"
                      className="w-full pl-9 pr-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-700/25 focus:border-emerald-700"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-800 mb-1" htmlFor="profile-email">
                    Email Address (Read-only)
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                      <Mail className="w-4 h-4" />
                    </div>
                    <input
                      id="profile-email"
                      type="email"
                      readOnly
                      aria-readonly="true"
                      value={currentUser.email}
                      className="w-full pl-9 pr-3 py-2.5 bg-slate-100 border border-slate-200 rounded-xl text-sm text-slate-600 cursor-not-allowed focus:outline-none"
                    />
                  </div>
                  <p className="mt-1 text-[11px] text-slate-600">
                    Tied to your verified sign-in account.
                  </p>
                </div>
              </div>

              {/* Structured Primary Goal (replaces free-text motto) */}
              <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-3">
                <div className="flex items-center gap-2">
                  <Target className="w-4 h-4 text-emerald-700 shrink-0" />
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">Primary Goal</h3>
                    <p className="text-xs text-slate-600">
                      Set a concrete target title, amount ({currentCurrency}), and target date.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-3">
                    <label className="block text-xs font-bold text-slate-700 mb-1" htmlFor="profile-goal-title">
                      Goal Title
                    </label>
                    <input
                      id="profile-goal-title"
                      type="text"
                      value={goalTitle}
                      onChange={(e) => setGoalTitle(e.target.value)}
                      placeholder="e.g. 6-month emergency fund"
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700/25 focus:border-emerald-700"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-slate-700 mb-1" htmlFor="profile-goal-target">
                      Target Amount ({currentCurrency})
                    </label>
                    <div className="relative">
                      <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-500 font-bold text-xs">
                        {currentCurrency === 'INR' ? '₹' : '$'}
                      </span>
                      <input
                        id="profile-goal-target"
                        type="number"
                        min={0}
                        step="any"
                        value={goalTarget}
                        onChange={(e) => setGoalTarget(e.target.value)}
                        placeholder="500000"
                        className="w-full pl-7 pr-3 py-2 bg-white border border-slate-300 rounded-xl text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700/25 focus:border-emerald-700"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1" htmlFor="profile-goal-date">
                      Target Date
                    </label>
                    <input
                      id="profile-goal-date"
                      type="date"
                      value={goalDate}
                      onChange={(e) => setGoalDate(e.target.value)}
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700/25 focus:border-emerald-700"
                    />
                  </div>
                </div>
              </div>

              {/* Extra spacing block to allow verifying header collapse cleanly */}
              <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 flex items-center justify-between gap-3">
                <div>
                  <h4 className="text-xs font-bold text-slate-900">Active Workspace Currency</h4>
                  <p className="text-[11px] text-slate-600 mt-0.5">
                    Controlled from the top header switcher ({currentCurrency === 'INR' ? '₹ INR' : '$ USD'}).
                  </p>
                </div>
                <span className="px-3 py-1 rounded-lg bg-white border border-slate-300 text-xs font-bold text-slate-800 whitespace-nowrap">
                  {currentCurrency === 'INR' ? '₹ INR' : '$ USD'}
                </span>
              </div>
            </div>
          )}

          {/* TAB 2: PREFERENCES, ALERTS, ADVICE STYLE, REGIONAL & THEME */}
          {activeTab === 'preferences' && (
            <div className="space-y-5" role="tabpanel" aria-labelledby="tab-profile-preferences">
              {/* Baseline Monthly Income (formatted in en-IN locale for INR) */}
              <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <label
                      htmlFor="profile-monthly-income"
                      className="text-sm font-bold text-slate-900 flex items-center gap-2"
                    >
                      <DollarSign className="w-4 h-4 text-emerald-700" />
                      <span>Baseline Monthly Income ({currentCurrency})</span>
                    </label>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Used to calculate savings rates. Automatically converts when you switch currency in the header.
                    </p>
                  </div>
                  <span
                    id="profile-income-formatted"
                    className="text-xs font-bold text-emerald-900 bg-emerald-100 border border-emerald-200 px-2.5 py-1 rounded-lg whitespace-nowrap"
                  >
                    {formattedIncomePreview}
                  </span>
                </div>

                <div className="relative max-w-xs">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-600 font-bold text-sm">
                    {currentCurrency === 'INR' ? '₹' : '$'}
                  </div>
                  <input
                    id="profile-monthly-income"
                    type="text"
                    inputMode="decimal"
                    value={incomeInput}
                    onFocus={() => {
                      setIncomeFocused(true);
                      if (parsedIncome > 0) {
                        setIncomeInput(String(parsedIncome));
                      }
                    }}
                    onBlur={() => {
                      setIncomeFocused(false);
                      setIncomeInput(formatIncomeDisplay(parsedIncome, currentCurrency));
                    }}
                    onChange={(e) => {
                      const raw = e.target.value.replace(/[^0-9.,]/g, '');
                      setIncomeInput(raw);
                    }}
                    placeholder={currentCurrency === 'INR' ? '1,50,000' : '1,500'}
                    className="w-full pl-8 pr-3 py-2 bg-white border border-slate-300 rounded-xl text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700/25 focus:border-emerald-700 font-mono-numbers"
                  />
                </div>
                {!incomeFocused && currentCurrency === 'INR' && (
                  <p className="text-[11px] text-slate-600">
                    Formatted in Indian numbering (en-IN).
                  </p>
                )}
              </div>

              {/* Custom & Per-Category Alert Thresholds */}
              <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                      <Bell className="w-4 h-4 text-amber-700" aria-hidden="true" />
                      <span>Custom &amp; Per-Category Alert Thresholds</span>
                    </h3>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Trigger near-limit warnings at your chosen percentage globally or per category.
                    </p>
                  </div>
                  <span className="text-xs font-extrabold text-emerald-900 bg-emerald-100 px-2.5 py-1 rounded-lg">
                    {alertThreshold}%
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <label htmlFor="input-global-alert-threshold" className="text-xs font-semibold text-slate-700">
                    Default threshold (%):
                  </label>
                  <input
                    id="range-global-alert-threshold"
                    type="range"
                    min={10}
                    max={100}
                    value={alertThreshold}
                    onChange={(e) => setAlertThreshold(Number(e.target.value))}
                    aria-label="Default alert threshold percentage slider"
                    className="flex-1 min-w-[140px] accent-emerald-700 cursor-pointer"
                  />
                  <input
                    id="input-global-alert-threshold"
                    type="number"
                    min={10}
                    max={100}
                    value={alertThreshold}
                    onChange={(e) => {
                      const val = Math.min(100, Math.max(10, Number(e.target.value) || 80));
                      setAlertThreshold(val);
                    }}
                    className="w-20 px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-bold text-slate-900 text-center"
                  />
                </div>

                {/* Per-Category Overrides */}
                <div id="per-category-thresholds" className="pt-2 border-t border-slate-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-800">
                      Per-Category Overrides (Optional)
                    </span>
                    <button
                      type="button"
                      onClick={() => setCategoryThresholds({})}
                      className="text-[11px] font-semibold text-emerald-800 hover:underline cursor-pointer"
                    >
                      Use default for all
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {categoryLimits
                      .filter((cl) => cl.type !== 'income')
                      .map((cl) => cl.category)
                      .map((cat) => {
                      const override = categoryThresholds[cat];
                      const slug = cat.toLowerCase().replace(/[^a-z0-9]+/g, '-');
                      return (
                        <div
                          key={cat}
                          className="flex items-center justify-between gap-2 px-3 py-1.5 bg-white rounded-xl border border-slate-200"
                        >
                          <label htmlFor={`cat-threshold-${slug}`} className="text-xs font-medium text-slate-800 truncate">
                            {cat}
                          </label>
                          <div className="flex items-center gap-1 shrink-0">
                            <input
                              id={`cat-threshold-${slug}`}
                              type="number"
                              min={10}
                              max={100}
                              placeholder={String(alertThreshold)}
                              value={override ?? ''}
                              onChange={(e) => {
                                const raw = e.target.value;
                                if (!raw) {
                                  setCategoryThresholds((prev) => {
                                    const next = { ...prev };
                                    delete next[cat];
                                    return next;
                                  });
                                } else {
                                  const num = Math.min(100, Math.max(10, Number(raw) || alertThreshold));
                                  setCategoryThresholds((prev) => ({ ...prev, [cat]: num }));
                                }
                              }}
                              className="w-16 px-2 py-1 text-xs font-bold text-slate-900 bg-slate-50 border border-slate-300 rounded-lg text-center"
                            />
                            <span className="text-[11px] text-slate-500">%</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Notification Switches */}
              <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">Notifications</h3>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Control in-app budget alerts and browser notifications.
                    </p>
                  </div>
                  {onTriggerTestNotification && (
                    <button
                      id="btn-test-notification"
                      type="button"
                      onClick={() => {
                        const result = onTriggerTestNotification();
                        setNotificationTestStatus(result);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-xs font-bold text-slate-800 cursor-pointer whitespace-nowrap"
                    >
                      Test alert
                    </button>
                  )}
                </div>

                {notificationTestStatus && (
                  <p id="notification-test-status" role="status" className="text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 px-3 py-2 rounded-xl">
                    {notificationTestStatus}
                  </p>
                )}

                <div className="space-y-2">
                  {[
                    {
                      id: 'switch-notif-category',
                      label: 'Category limit & threshold alerts',
                      desc: 'Show banners and indicators when spending reaches your thresholds.',
                      checked: notificationSettings.categoryAlerts,
                      onToggle: () =>
                        setNotificationSettings((p) => ({ ...p, categoryAlerts: !p.categoryAlerts })),
                    },
                    {
                      id: 'switch-notif-recurring',
                      label: 'Recurring bill reminders',
                      desc: 'Include upcoming recurring bills in monthly alerts and forecasts.',
                      checked: notificationSettings.recurringReminders,
                      onToggle: () =>
                        setNotificationSettings((p) => ({
                          ...p,
                          recurringReminders: !p.recurringReminders,
                        })),
                    },
                    {
                      id: 'switch-notif-browser',
                      label: 'Desktop browser notifications',
                      desc: 'Request browser permission to alert you when a category crosses its threshold.',
                      checked: notificationSettings.browserAlerts,
                      onToggle: handleToggleBrowserAlerts,
                    },
                    {
                      id: 'switch-notif-weekly',
                      label: 'Weekly summary digest',
                      desc: 'Show a weekly spending pace recap card in Monthly Tracker.',
                      checked: notificationSettings.weeklySummary,
                      onToggle: () =>
                        setNotificationSettings((p) => ({ ...p, weeklySummary: !p.weeklySummary })),
                    },
                  ].map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-3 p-2.5 bg-white rounded-xl border border-slate-200"
                    >
                      <div>
                        <span className="text-xs font-bold text-slate-900 block">{item.label}</span>
                        <span className="text-[11px] text-slate-600">{item.desc}</span>
                      </div>
                      <button
                        id={item.id}
                        type="button"
                        role="switch"
                        aria-checked={item.checked}
                        aria-label={item.label}
                        onClick={item.onToggle}
                        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
                          item.checked
                            ? 'bg-emerald-700 border-emerald-700'
                            : 'bg-slate-300 border-slate-300'
                        }`}
                      >
                        <span
                          className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                            item.checked ? 'translate-x-6' : 'translate-x-1'
                          }`}
                        />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Advice Style (renamed + Off Switch + Disclaimer) */}
              <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-emerald-700" />
                      <span>Advice style</span>
                    </h3>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Choose how BudgetPal frames budgeting suggestions, or turn AI features off.
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-xs font-bold text-slate-700">
                      {aiEnabled ? 'On' : 'Off'}
                    </span>
                    <button
                      id="switch-ai-enabled"
                      type="button"
                      role="switch"
                      aria-checked={aiEnabled}
                      aria-label="Enable AI advice features"
                      onClick={() => setAiEnabled((prev) => !prev)}
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
                        aiEnabled ? 'bg-emerald-700 border-emerald-700' : 'bg-slate-300 border-slate-300'
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                          aiEnabled ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>
                </div>

                <div className={`grid grid-cols-1 sm:grid-cols-3 gap-2.5 ${!aiEnabled ? 'opacity-50 pointer-events-none' : ''}`}>
                  {[
                    {
                      key: 'conservative' as const,
                      label: 'Conservative',
                      desc: 'Max savings, strict limits',
                    },
                    {
                      key: 'balanced' as const,
                      label: 'Balanced',
                      desc: '50/30/20 practical balance',
                    },
                    {
                      key: 'aggressive' as const,
                      label: 'Growth',
                      desc: 'Investing & surplus focus',
                    },
                  ].map((mode) => (
                    <button
                      key={mode.key}
                      id={`btn-advice-style-${mode.key}`}
                      type="button"
                      disabled={!aiEnabled}
                      aria-pressed={aiAdvisorStyle === mode.key}
                      onClick={() => setAiAdvisorStyle(mode.key)}
                      className={`p-3 rounded-xl border-2 text-left transition cursor-pointer ${
                        aiAdvisorStyle === mode.key
                          ? 'border-emerald-700 bg-white shadow-xs'
                          : 'border-slate-200 bg-white/70 hover:border-slate-300'
                      }`}
                    >
                      <div className="text-xs font-bold text-slate-900 flex items-center justify-between">
                        <span>{mode.label}</span>
                        {aiAdvisorStyle === mode.key && (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                        )}
                      </div>
                      <p className="text-[11px] text-slate-600 mt-1">{mode.desc}</p>
                    </button>
                  ))}
                </div>

                <p className="text-[11px] text-slate-600 flex items-center gap-1.5 pt-1 border-t border-slate-200">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                  <span>This is not financial advice.</span>
                </p>
              </div>

              {/* Regional Settings & Theme Selector */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div id="regional-settings-section" className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-3">
                  <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <Globe className="w-4 h-4 text-emerald-700" />
                    <span>Regional Settings</span>
                  </h3>

                  <div>
                    <label htmlFor="select-date-format" className="block text-xs font-bold text-slate-700 mb-1">
                      Date Format
                    </label>
                    <select
                      id="select-date-format"
                      value={regionalSettings.dateFormat}
                      onChange={(e) =>
                        setRegionalSettings((p) => ({
                          ...p,
                          dateFormat: e.target.value as RegionalSettings['dateFormat'],
                        }))
                      }
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-semibold text-slate-900"
                    >
                      <option value="DD/MM/YYYY">DD/MM/YYYY</option>
                      <option value="MM/DD/YYYY">MM/DD/YYYY</option>
                      <option value="YYYY-MM-DD">YYYY-MM-DD</option>
                    </select>
                  </div>

                  <div>
                    <label htmlFor="select-number-locale" className="block text-xs font-bold text-slate-700 mb-1">
                      Number Format
                    </label>
                    <select
                      id="select-number-locale"
                      value={regionalSettings.numberLocale}
                      onChange={(e) =>
                        setRegionalSettings((p) => ({
                          ...p,
                          numberLocale: e.target.value as RegionalSettings['numberLocale'],
                        }))
                      }
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-semibold text-slate-900"
                    >
                      <option value="en-IN">en-IN (1,00,000)</option>
                      <option value="en-US">en-US (100,000)</option>
                    </select>
                  </div>

                  <div>
                    <label htmlFor="select-week-start" className="block text-xs font-bold text-slate-700 mb-1">
                      Week Starts On
                    </label>
                    <select
                      id="select-week-start"
                      value={regionalSettings.weekStart}
                      onChange={(e) =>
                        setRegionalSettings((p) => ({
                          ...p,
                          weekStart: e.target.value as RegionalSettings['weekStart'],
                        }))
                      }
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-semibold text-slate-900"
                    >
                      <option value="monday">Monday</option>
                      <option value="sunday">Sunday</option>
                    </select>
                  </div>
                </div>

                <div id="theme-selector-section" className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-3">
                  <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <Palette className="w-4 h-4 text-emerald-700" />
                    <span>Theme</span>
                  </h3>
                  <p className="text-xs text-slate-600">
                    Choose the visual surface theme for your workspace.
                  </p>

                  <div role="radiogroup" aria-label="Application theme" className="space-y-2">
                    {[
                      { id: 'light' as const, label: 'Light', swatch: 'bg-white border-slate-300' },
                      { id: 'dark' as const, label: 'Dark', swatch: 'bg-slate-900 border-slate-700' },
                      {
                        id: 'system' as const,
                        label: 'System (Auto)',
                        swatch: 'bg-gradient-to-br from-white via-slate-200 to-slate-900 border-slate-400',
                      },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        id={`theme-opt-${opt.id}`}
                        type="button"
                        role="radio"
                        aria-checked={theme === opt.id}
                        onClick={() => setTheme(opt.id)}
                        className={`w-full px-3 py-2 rounded-xl border text-xs font-bold flex items-center justify-between cursor-pointer transition ${
                          theme === opt.id
                            ? 'border-emerald-700 bg-white text-emerald-900 shadow-xs'
                            : 'border-slate-200 bg-white/70 text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <span className={`w-4 h-4 rounded-md border ${opt.swatch}`} />
                          <span>{opt.label}</span>
                        </span>
                        {theme === opt.id && <CheckCircle2 className="w-4 h-4 text-emerald-700" />}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: SECURITY & CREDENTIALS */}
          {activeTab === 'security' && (
            <div className="space-y-5" role="tabpanel" aria-labelledby="tab-profile-security">
              {/* Email & Password Settings: HIDDEN completely for Google sign-ins */}
              {isEmailUser && (
                <>
                  {/* Change Email Form */}
                  <form
                    id="change-email-section"
                    onSubmit={handleSaveEmail}
                    className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-3.5"
                  >
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">Change Email Address</h3>
                      <p className="text-xs text-slate-600 mt-0.5">
                        Update the email used to log in to BudgetPal. Current password required.
                      </p>
                    </div>

                    {emailError && (
                      <div
                        id="change-email-error"
                        role="alert"
                        className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-start gap-2"
                      >
                        <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                        <span>{emailError}</span>
                      </div>
                    )}

                    {emailSuccess && (
                      <div
                        id="change-email-success"
                        role="status"
                        className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-start gap-2"
                      >
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        <span>{emailSuccess}</span>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1" htmlFor="input-new-email">
                          New Email Address
                        </label>
                        <input
                          id="input-new-email"
                          type="email"
                          autoComplete="email"
                          value={newEmailInput}
                          onChange={(e) => setNewEmailInput(e.target.value)}
                          placeholder="new-email@example.com"
                          className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm text-slate-900"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1" htmlFor="input-email-current-pwd">
                          Current Password
                        </label>
                        <input
                          id="input-email-current-pwd"
                          type="password"
                          autoComplete="current-password"
                          value={emailCurrentPassword}
                          onChange={(e) => setEmailCurrentPassword(e.target.value)}
                          placeholder="Confirm password"
                          className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm text-slate-900"
                        />
                      </div>
                    </div>

                    <div className="flex justify-end">
                      <button
                        id="btn-update-email-submit"
                        type="submit"
                        disabled={isUpdatingEmail || !emailCurrentPassword || !newEmailInput}
                        className="px-4 py-2 rounded-xl font-bold text-xs text-white bg-emerald-800 hover:bg-emerald-900 disabled:bg-slate-500 disabled:cursor-not-allowed transition flex items-center gap-2 cursor-pointer"
                      >
                        <Mail className="w-3.5 h-3.5" />
                        <span>{isUpdatingEmail ? 'Updating email...' : 'Update Email'}</span>
                      </button>
                    </div>
                  </form>

                  {/* Change Password Form (zxcvbn + min 10 chars + breached check, no char-class rules) */}
                  <form
                    id="email-password-settings"
                    onSubmit={handleSavePassword}
                    className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-4"
                  >
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">Change Password</h3>
                      <p className="text-xs text-slate-600 mt-0.5">
                        Minimum 10 characters, checked against common breached passwords. No uppercase or symbol requirements.
                      </p>
                    </div>

                    {passwordError && (
                      <div role="alert" className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-start gap-2">
                        <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                        <span>{passwordError}</span>
                      </div>
                    )}

                    {passwordSuccess && (
                      <div role="status" className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-start gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        <span>{passwordSuccess}</span>
                      </div>
                    )}

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1" htmlFor="input-current-pwd">
                        Current Password
                      </label>
                      <div className="relative">
                        <input
                          id="input-current-pwd"
                          type={showCurrentPassword ? 'text' : 'password'}
                          autoComplete="current-password"
                          value={currentPassword}
                          onChange={(e) => setCurrentPassword(e.target.value)}
                          placeholder="Enter current password"
                          className="w-full pl-3 pr-10 py-2 bg-white border border-slate-300 rounded-xl text-sm text-slate-900"
                        />
                        <button
                          type="button"
                          onClick={() => setShowCurrentPassword((p) => !p)}
                          aria-label={showCurrentPassword ? 'Hide current password' : 'Show current password'}
                          className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-500 hover:text-slate-800 cursor-pointer"
                        >
                          {showCurrentPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="block text-xs font-bold text-slate-700" htmlFor="input-new-pwd">
                          New Password
                        </label>
                        {newPassword && (
                          <span id="settings-password-strength-label" className={`text-[11px] font-bold ${pwEval.textColor}`}>
                            Strength: {pwEval.label}
                          </span>
                        )}
                      </div>
                      <div className="relative">
                        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                          <KeyRound className="w-4 h-4" />
                        </div>
                        <input
                          id="input-new-pwd"
                          type={showNewPassword ? 'text' : 'password'}
                          autoComplete="new-password"
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          placeholder="At least 10 characters"
                          className="w-full pl-9 pr-10 py-2 bg-white border border-slate-300 rounded-xl text-sm text-slate-900"
                        />
                        <button
                          type="button"
                          onClick={() => setShowNewPassword((p) => !p)}
                          aria-label={showNewPassword ? 'Hide new password' : 'Show new password'}
                          className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-500 hover:text-slate-800 cursor-pointer"
                        >
                          {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                      {newPassword && (
                        <div className="mt-2 space-y-1">
                          <div className="flex gap-1" role="progressbar" aria-label="New password strength" aria-valuemin={0} aria-valuemax={4} aria-valuenow={pwEval.score}>
                            {[0, 1, 2, 3].map((lvl) => (
                              <div
                                key={lvl}
                                className={`h-1 flex-1 rounded-sm ${
                                  pwEval.score >= lvl ? pwEval.barColor : 'bg-slate-200'
                                }`}
                              />
                            ))}
                          </div>
                          {(pwEval.warning || pwEval.suggestions.length > 0) && (
                            <p className={`text-[11px] ${pwEval.isBreached ? 'text-rose-700 font-semibold' : 'text-slate-600'}`}>
                              {pwEval.warning ? `${pwEval.warning} ` : ''}
                              {pwEval.suggestions[0] || ''}
                            </p>
                          )}
                        </div>
                      )}
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1" htmlFor="input-conf-new-pwd">
                        Confirm New Password
                      </label>
                      <div className="relative">
                        <input
                          id="input-conf-new-pwd"
                          type={showConfirmPassword ? 'text' : 'password'}
                          autoComplete="new-password"
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="Re-enter new password"
                          className="w-full pl-3 pr-10 py-2 bg-white border border-slate-300 rounded-xl text-sm text-slate-900"
                        />
                        <button
                          type="button"
                          onClick={() => setShowConfirmPassword((p) => !p)}
                          aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                          className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-500 hover:text-slate-800 cursor-pointer"
                        >
                          {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    <div className="flex justify-end">
                      <button
                        id="btn-update-password-submit"
                        type="submit"
                        disabled={isUpdatingPassword || !pwEval.canSubmit || !currentPassword}
                        className="px-4 py-2 rounded-xl font-bold text-xs text-white bg-emerald-800 hover:bg-emerald-900 disabled:bg-slate-500 disabled:cursor-not-allowed transition flex items-center gap-2 cursor-pointer"
                      >
                        <ShieldCheck className="w-4 h-4" />
                        <span>{isUpdatingPassword ? 'Updating...' : 'Update Password'}</span>
                      </button>
                    </div>
                  </form>
                </>
              )}

              {isGoogleUser && (
                <div
                  id="google-provider-security-note"
                  className="p-4 bg-slate-50 rounded-2xl border border-slate-200 flex items-start gap-3"
                >
                  <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">Google Account Security</h3>
                    <p className="text-xs text-slate-600 mt-0.5">
                      You signed in with Google. Your email, password, and recovery settings are managed directly through your Google account.
                    </p>
                  </div>
                </div>
              )}

              {/* Active Auth Session Info */}
              <div id="sessions-list-section" className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <Monitor className="w-4 h-4 text-emerald-700" />
                    <span>Active Session</span>
                  </h3>
                  <p className="text-xs text-slate-600 mt-0.5">
                    {currentUser.provider === 'demo'
                      ? 'Demo mode stores data only on this device until you sign up for an account.'
                      : 'Protected by short-lived identity tokens that silently refresh while you use BudgetPal.'}
                  </p>
                </div>

                <div id="sessions-list" className="p-3 bg-white rounded-xl border border-slate-200 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-slate-900 truncate">
                        {currentUser.provider === 'demo' ? 'Demo Sandbox (Device Only)' : deviceBrowserSummary}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-900 text-[10px] font-bold">
                        Current
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 mt-0.5">
                      {currentUser.provider === 'google'
                        ? 'Google Sign-In'
                        : currentUser.provider === 'email'
                        ? 'Email & Password'
                        : 'Local Demo'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onSignOut();
                    }}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-slate-50 hover:bg-rose-50 hover:border-rose-300 hover:text-rose-800 text-xs font-semibold text-slate-700 cursor-pointer whitespace-nowrap"
                  >
                    Sign out
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: DATA, EXPORT (JSON & CSV), IMPORT & DANGER ZONE */}
          {activeTab === 'data' && (
            <div className="space-y-4" role="tabpanel" aria-labelledby="tab-profile-data">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Data Backups &amp; Exports</h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  Export all your data as JSON or CSV, restore a backup, or manage destructive actions below.
                </p>
              </div>

              {dataError && (
                <div
                  id="settings-data-error"
                  role="alert"
                  className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{dataError}</span>
                </div>
              )}

              {dataStatus && (
                <div
                  id="settings-data-status"
                  role="status"
                  className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-900 flex items-start gap-2"
                >
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                  <span>{dataStatus}</span>
                </div>
              )}

              {/* Export Full Backup (JSON) + Consolidated Reports Menu */}
              <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-3">
                <div>
                  <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <Download className="w-4 h-4 text-emerald-700" />
                    <span>Export all my data</span>
                  </h4>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Download a full JSON workspace backup or open Reports to export CSV, Excel, or PDF by date range.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    id="btn-settings-export-json"
                    type="button"
                    onClick={() => {
                      setDataError('');
                      onExportJsonBackup();
                      setDataStatus('Full JSON backup exported to your device.');
                      showToast('JSON backup exported.');
                    }}
                    className="px-3.5 py-2 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold transition cursor-pointer whitespace-nowrap"
                  >
                    Export JSON (.json)
                  </button>
                  <button
                    id="btn-settings-export-csv"
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenReports();
                    }}
                    className="px-3.5 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-xs font-bold text-slate-800 transition cursor-pointer whitespace-nowrap"
                  >
                    Reports (CSV / Excel / PDF)
                  </button>
                </div>
              </div>

              {/* Import Backup (.json / .csv) */}
              <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <Upload className="w-4 h-4 text-emerald-700" />
                    <span>Import Backup or CSV</span>
                  </h4>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Restore a BudgetPal JSON backup or import transactions from CSV into this account.
                  </p>
                </div>
                <div className="shrink-0">
                  <input
                    ref={importFileInputRef}
                    id="input-settings-import-file"
                    type="file"
                    accept=".json,.csv,application/json,text/csv"
                    className="sr-only"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (!file) return;
                      setDataError('');
                      setDataStatus('');
                      try {
                        const content = await file.text();
                        const result = onImportBackup(content, file.name);
                        if (result.ok) {
                          setDataStatus(result.message);
                          showToast('Data imported.');
                        } else {
                          setDataError(result.message);
                        }
                      } catch {
                        setDataError('Could not read the selected file.');
                      }
                    }}
                  />
                  <button
                    id="btn-settings-import"
                    type="button"
                    onClick={() => importFileInputRef.current?.click()}
                    className="px-3.5 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-xs font-bold text-slate-800 transition cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Import Backup (.json / .csv)</span>
                  </button>
                </div>
              </div>

              <PrivacyNoteCard compact />

              {/* DANGER ZONE: Reset Actions & Delete Account */}
              <div
                id="danger-zone-section"
                className="p-4 rounded-2xl border-2 border-rose-200 bg-rose-50/40 space-y-3.5"
              >
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-rose-200">
                  <div>
                    <h4 className="text-sm font-black text-rose-950 flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 text-rose-700" />
                      <span>Danger zone</span>
                    </h4>
                    <p className="text-xs text-rose-900/80 mt-0.5">
                      Reset category budgets, clear transaction history, or permanently delete your account.
                    </p>
                  </div>
                  {onOpenFullResetModal && (
                    <button
                      id="btn-danger-open-reset"
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenFullResetModal();
                      }}
                      className="px-3 py-1.5 rounded-lg border border-rose-300 bg-white hover:bg-rose-100 text-xs font-bold text-rose-800 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Reset workspace...
                    </button>
                  )}
                </div>

                {/* Reset Category Limits */}
                <div className="p-3.5 bg-white rounded-xl border border-amber-200 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h5 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                        <RotateCcw className="w-3.5 h-3.5 text-amber-700" />
                        <span>Reset category limits</span>
                      </h5>
                      <p className="text-[11px] text-slate-600 mt-0.5">
                        Set all monthly category limits back to zero without removing transactions.
                      </p>
                    </div>
                    {activeResetPanel !== 'limits' && (
                      <button
                        id="btn-settings-reset-limits"
                        type="button"
                        onClick={() => {
                          setActiveResetPanel('limits');
                          setResetConfirmInput('');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-300 hover:bg-amber-100 text-xs font-bold text-slate-900 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Reset category limits
                      </button>
                    )}
                  </div>

                  {activeResetPanel === 'limits' && (
                    <div id="panel-confirm-reset-limits" className="p-3 bg-slate-50 rounded-xl border border-amber-300 space-y-2.5">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-slate-800">
                          Want a copy first? Export a JSON backup before resetting limits.
                        </span>
                        <button
                          id="btn-reset-limits-backup"
                          type="button"
                          onClick={onExportJsonBackup}
                          className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-bold text-slate-800 cursor-pointer whitespace-nowrap"
                        >
                          Export JSON backup
                        </button>
                      </div>
                      <div>
                        <label htmlFor="input-confirm-reset-limits" className="block text-xs font-bold text-slate-800 mb-1">
                          Type <strong>RESET LIMITS</strong> to confirm
                        </label>
                        <input
                          id="input-confirm-reset-limits"
                          type="text"
                          value={resetConfirmInput}
                          onChange={(e) => setResetConfirmInput(e.target.value)}
                          placeholder="RESET LIMITS"
                          className="w-full px-3 py-2 bg-white border border-amber-300 rounded-xl text-xs font-mono text-slate-900"
                        />
                      </div>
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveResetPanel('none');
                            setResetConfirmInput('');
                          }}
                          className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-800 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          id="btn-confirm-reset-limits"
                          type="button"
                          disabled={resetConfirmInput.trim() !== 'RESET LIMITS'}
                          onClick={() => {
                            onResetCategoryLimits();
                            setActiveResetPanel('none');
                            setResetConfirmInput('');
                            setDataStatus('All category limits have been reset to zero.');
                            showToast('Category limits reset.');
                          }}
                          className="px-3.5 py-1.5 rounded-lg bg-amber-800 hover:bg-amber-900 text-white text-xs font-bold disabled:bg-slate-600 disabled:cursor-not-allowed cursor-pointer"
                        >
                          Confirm Reset Limits
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Delete All Transactions */}
                <div className="p-3.5 bg-white rounded-xl border border-rose-200 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h5 className="text-xs font-bold text-rose-950 flex items-center gap-1.5">
                        <Trash2 className="w-3.5 h-3.5 text-rose-700" />
                        <span>Delete all transactions</span>
                      </h5>
                      <p className="text-[11px] text-rose-900/80 mt-0.5">
                        Permanently removes all transactions from this account across Monthly, Yearly, and Life Roadmap views.
                      </p>
                    </div>
                    {activeResetPanel !== 'transactions' && (
                      <button
                        id="btn-settings-delete-transactions"
                        type="button"
                        onClick={() => {
                          setActiveResetPanel('transactions');
                          setResetConfirmInput('');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-rose-50 border border-rose-300 hover:bg-rose-100 text-xs font-bold text-rose-800 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Delete all transactions
                      </button>
                    )}
                  </div>

                  {activeResetPanel === 'transactions' && (
                    <div id="panel-confirm-delete-transactions" className="p-3 bg-slate-50 rounded-xl border border-rose-300 space-y-2.5">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-rose-900">
                          Export a JSON backup first so you do not lose your transaction history.
                        </span>
                        <button
                          id="btn-delete-tx-backup"
                          type="button"
                          onClick={onExportJsonBackup}
                          className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-bold text-slate-800 cursor-pointer whitespace-nowrap"
                        >
                          Export JSON backup
                        </button>
                      </div>
                      <div>
                        <label htmlFor="input-confirm-delete-transactions" className="block text-xs font-bold text-slate-800 mb-1">
                          Type <strong>DELETE ALL</strong> to confirm
                        </label>
                        <input
                          id="input-confirm-delete-transactions"
                          type="text"
                          value={resetConfirmInput}
                          onChange={(e) => setResetConfirmInput(e.target.value)}
                          placeholder="DELETE ALL"
                          className="w-full px-3 py-2 bg-white border border-rose-300 rounded-xl text-xs font-mono text-slate-900"
                        />
                      </div>
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveResetPanel('none');
                            setResetConfirmInput('');
                          }}
                          className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-800 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          id="btn-confirm-delete-transactions"
                          type="button"
                          disabled={resetConfirmInput.trim() !== 'DELETE ALL'}
                          onClick={() => {
                            onDeleteAllTransactions();
                            setActiveResetPanel('none');
                            setResetConfirmInput('');
                            setDataStatus('All transactions for this account have been deleted.');
                            showToast('Transactions deleted.');
                          }}
                          className="px-3.5 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold disabled:bg-slate-600 disabled:cursor-not-allowed cursor-pointer"
                        >
                          Confirm Delete Transactions
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Delete Account (type-to-confirm DELETE ACCOUNT) */}
                <div id="delete-account-section" className="p-3.5 bg-white rounded-xl border border-rose-300 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h5 className="text-xs font-bold text-rose-950 flex items-center gap-1.5">
                        <Trash2 className="w-3.5 h-3.5 text-rose-700" />
                        <span>Delete account</span>
                      </h5>
                      <p className="text-[11px] text-rose-900/80 mt-0.5">
                        {currentUser.provider === 'demo'
                          ? 'Demo mode does not create a persistent account. Sign out to end the demo.'
                          : 'Permanently delete your account login and erase your saved browser vault.'}
                      </p>
                    </div>

                    {currentUser.provider !== 'demo' && !showDeleteAccountBox && (
                      <button
                        id="btn-open-delete-account"
                        type="button"
                        onClick={() => {
                          setDeleteAccountError('');
                          setDeleteAccountConfirmText('');
                          setDeleteAccountPassword('');
                          setShowDeleteAccountBox(true);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-rose-50 border border-rose-300 hover:bg-rose-100 text-xs font-bold text-rose-800 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Delete account
                      </button>
                    )}
                  </div>

                  {showDeleteAccountBox && (
                    <div className="p-3 bg-slate-50 rounded-xl border border-rose-300 space-y-2.5">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-rose-900">
                          Export a backup before deleting if you want to keep your records.
                        </span>
                        <button
                          id="btn-delete-account-backup"
                          type="button"
                          onClick={onExportJsonBackup}
                          className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-bold text-slate-800 cursor-pointer whitespace-nowrap"
                        >
                          Export JSON backup
                        </button>
                      </div>

                      {isEmailUser && (
                        <div>
                          <label htmlFor="input-delete-account-password" className="block text-xs font-bold text-slate-800 mb-1">
                            Current password (for verification)
                          </label>
                          <input
                            id="input-delete-account-password"
                            type="password"
                            autoComplete="current-password"
                            value={deleteAccountPassword}
                            onChange={(e) => setDeleteAccountPassword(e.target.value)}
                            placeholder="Enter current password"
                            className="w-full px-3 py-2 bg-white border border-rose-300 rounded-xl text-xs text-slate-900"
                          />
                        </div>
                      )}

                      <div>
                        <label htmlFor="input-confirm-delete-account" className="block text-xs font-bold text-slate-800 mb-1">
                          Type <strong>DELETE ACCOUNT</strong> to confirm
                        </label>
                        <input
                          id="input-confirm-delete-account"
                          type="text"
                          value={deleteAccountConfirmText}
                          onChange={(e) => setDeleteAccountConfirmText(e.target.value)}
                          placeholder="DELETE ACCOUNT"
                          className="w-full px-3 py-2 bg-white border border-rose-300 rounded-xl text-xs font-mono text-slate-900"
                        />
                      </div>

                      {deleteAccountError && (
                        <p id="delete-account-error" role="alert" className="text-xs font-semibold text-rose-700">
                          {deleteAccountError}
                        </p>
                      )}

                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setShowDeleteAccountBox(false)}
                          className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-800 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          id="btn-confirm-delete-account"
                          type="button"
                          disabled={deleteAccountConfirmText.trim() !== 'DELETE ACCOUNT' || isDeletingAccount}
                          onClick={async () => {
                            setIsDeletingAccount(true);
                            setDeleteAccountError('');
                            const result = await onDeleteAccount(
                              deleteAccountConfirmText.trim(),
                              deleteAccountPassword || undefined
                            );
                            setIsDeletingAccount(false);
                            if (!result.ok) {
                              setDeleteAccountError(result.message || 'Unable to delete account.');
                            }
                          }}
                          className="px-3.5 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold disabled:bg-slate-600 disabled:cursor-not-allowed cursor-pointer"
                        >
                          {isDeletingAccount ? 'Deleting...' : 'Permanently Delete Account'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Sign Out Action */}
              <div className="p-4 bg-slate-100 rounded-2xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <LogOut className="w-4 h-4 text-rose-700" aria-hidden="true" />
                    <span>Sign Out</span>
                  </h4>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Ends your active session without deleting your saved local data. Use Delete all transactions above to erase saved entries.
                  </p>
                </div>
                <button
                  id="btn-profile-signout"
                  type="button"
                  onClick={() => {
                    onClose();
                    onSignOut();
                  }}
                  className="btn-danger px-4 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold shadow-xs transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Sign Out</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Unsaved Changes Warning Inline Dialog */}
        {showDiscardPrompt && (
          <div
            id="unsaved-changes-dialog"
            role="alertdialog"
            aria-labelledby="unsaved-dialog-title"
            className="px-4 sm:px-5 py-3.5 bg-amber-50 border-t border-amber-300 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shrink-0"
          >
            <div className="flex items-center gap-2 text-xs text-amber-950 font-semibold">
              <AlertTriangle className="w-4 h-4 text-amber-800 shrink-0" aria-hidden="true" />
              <span id="unsaved-dialog-title">
                You have unsaved changes. Discard them and close?
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                id="btn-keep-editing"
                type="button"
                onClick={() => setShowDiscardPrompt(false)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-bold text-slate-800 cursor-pointer"
              >
                Keep editing
              </button>
              <button
                id="btn-discard-changes"
                type="button"
                onClick={handleDiscardAndClose}
                className="px-3 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold cursor-pointer"
              >
                Discard changes
              </button>
            </div>
          </div>
        )}

        {/* Sticky Save / Cancel Footer */}
        <div
          id="profile-sticky-footer"
          className="sticky bottom-0 z-20 px-4 sm:px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0"
        >
          <div className="flex items-center gap-2 text-xs">
            {isDirty ? (
              <span
                id="profile-unsaved-warning"
                className="inline-flex items-center gap-1.5 font-bold text-amber-900 bg-amber-100 border border-amber-300 px-2.5 py-1 rounded-lg"
              >
                <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Unsaved changes</span>
              </span>
            ) : (
              <span className="text-slate-600 font-medium">All changes saved</span>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            <button
              id="btn-profile-cancel"
              type="button"
              onClick={handleCancelChanges}
              className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 font-bold text-xs transition cursor-pointer"
            >
              Cancel
            </button>
            <button
              id="btn-profile-save"
              type="button"
              disabled={!isDirty}
              onClick={handleSaveAllChanges}
              className="px-4 py-2 rounded-xl bg-emerald-800 hover:bg-emerald-900 disabled:bg-slate-600 disabled:cursor-not-allowed text-white font-bold text-xs shadow-xs transition flex items-center gap-1.5 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Save changes</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

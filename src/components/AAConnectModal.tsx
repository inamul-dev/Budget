import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  ExternalLink,
  Landmark,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Unlink,
  WifiOff,
  X,
  XCircle,
} from 'lucide-react';
import { AuthUser, Transaction } from '../types';
import {
  AA_FREQUENCY_OPTIONS,
  AA_HANDLE_DOMAINS,
  AA_PURPOSE_OPTIONS,
  AAConfigStatus,
  AAConsentRecord,
  AAFrequencyPreset,
  createAAConsent,
  fetchAAConsentData,
  getAAConfigStatus,
  isAANetworkError,
  isSafeConsentRedirectUrl,
  listAAConsents,
  mapServerAAToBudgetPalTransactions,
  PendingAACallbackState,
  refreshAAConsentStatus,
  resolveHandlePreview,
  revokeAAConsent,
} from '../utils/aaClient';
import {
  syncAAConsentToFirestore,
  syncTransactionsToFirestore,
} from '../utils/firestoreService';

interface AAConnectModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: AuthUser;
  usdToInrRate: number;
  onImportTransactions: (txs: Transaction[]) => number;
  pendingCallback?: PendingAACallbackState | null;
  onConsumeCallback?: () => void;
}

type JourneyScreen =
  | 'setup'
  | 'pending'
  | 'verifying'
  | 'active'
  | 'rejected'
  | 'expired'
  | 'revoked'
  | 'network_error';

const DEFAULT_TWELVE_MONTHS_FROM = () => {
  const d = new Date();
  d.setMonth(d.getMonth() - 12);
  return d.toISOString().slice(0, 10);
};
const DEFAULT_TO_DATE = () => new Date().toISOString().slice(0, 10);

function mapStatusToScreen(status?: string): JourneyScreen {
  const upper = String(status || '').trim().toUpperCase();
  if (upper === 'ACTIVE') return 'active';
  if (upper === 'REJECTED') return 'rejected';
  if (upper === 'EXPIRED') return 'expired';
  if (upper === 'REVOKED' || upper === 'REVOKE_REQUESTED' || upper === 'PAUSED') return 'revoked';
  return 'pending';
}

function formatFrequencySummary(consent: AAConsentRecord): string {
  if (consent.fetchType === 'ONETIME' || consent.frequencyUnit === 'ONCE') {
    return 'One-time fetch';
  }
  const val = consent.frequencyValue || 1;
  const unit = (consent.frequencyUnit || 'MONTH').toUpperCase();
  if (unit === 'MONTH' && val === 1) return 'Monthly (Periodic)';
  if (unit === 'DAY' && val === 7) return 'Weekly (Periodic)';
  if (unit === 'DAY' && val === 1) return 'Daily (Periodic)';
  return `Every ${val} ${unit.toLowerCase()}${val > 1 ? 's' : ''} (Periodic)`;
}

export const AAConnectModal: React.FC<AAConnectModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  usdToInrRate,
  onImportTransactions,
  pendingCallback = null,
  onConsumeCallback,
}) => {
  const [screen, setScreen] = useState<JourneyScreen>('setup');
  const [activeConsent, setActiveConsent] = useState<AAConsentRecord | null>(null);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [busyConsentId, setBusyConsentId] = useState<string | null>(null);
  const [config, setConfig] = useState<AAConfigStatus | null>(null);
  const [consents, setConsents] = useState<AAConsentRecord[]>([]);
  const [errorMsg, setErrorMsg] = useState('');
  const [networkErrorMsg, setNetworkErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const retryActionRef = useRef<(() => Promise<void>) | null>(null);
  const wasOpenRef = useRef(false);
  const handledCallbackKeyRef = useRef<string | null>(null);

  // Explicit Consent Parameters (default 12-month range, DEPOSIT FI type, Monthly periodic sync)
  const [identifierInput, setIdentifierInput] = useState('');
  const [aaHandleDomain, setAaHandleDomain] = useState<string>('onemoney');
  const [purposeCode, setPurposeCode] = useState<string>('102');
  const [frequencyPreset, setFrequencyPreset] = useState<AAFrequencyPreset>('monthly');
  const [fromDate, setFromDate] = useState(DEFAULT_TWELVE_MONTHS_FROM);
  const [toDate, setToDate] = useState(DEFAULT_TO_DATE);
  const [durationMonths, setDurationMonths] = useState(12);
  const [fiTypes, setFiTypes] = useState<string[]>(['DEPOSIT']);

  const isDemoUser = currentUser.provider === 'demo';
  const showHandleSelector = Boolean(identifierInput.trim()) && !identifierInput.includes('@');
  const resolvedVuaPreview = useMemo(
    () => resolveHandlePreview(identifierInput, aaHandleDomain),
    [identifierInput, aaHandleDomain]
  );

  const selectedPurpose = useMemo(
    () => AA_PURPOSE_OPTIONS.find((p) => p.code === purposeCode) || AA_PURPOSE_OPTIONS[0],
    [purposeCode]
  );

  const selectedFrequency = useMemo(
    () => AA_FREQUENCY_OPTIONS.find((f) => f.id === frequencyPreset) || AA_FREQUENCY_OPTIONS[0],
    [frequencyPreset]
  );

  const loadAAState = useCallback(async () => {
    if (isDemoUser) return;
    setLoading(true);
    setErrorMsg('');
    try {
      const [cfg, list] = await Promise.all([getAAConfigStatus(), listAAConsents()]);
      setConfig(cfg);
      setConsents(list.consents);
    } catch (err: any) {
      if (isAANetworkError(err)) {
        retryActionRef.current = loadAAState;
        setNetworkErrorMsg(err.message);
        setScreen('network_error');
      } else {
        setErrorMsg(err?.message || 'Unable to load Account Aggregator status.');
      }
    } finally {
      setLoading(false);
    }
  }, [isDemoUser]);

  const verifyCallbackConsent = useCallback(
    async (cb: PendingAACallbackState) => {
      setScreen('verifying');
      setErrorMsg('');
      setStatusMsg('');

      const runVerify = async () => {
        if (!cb.consentId) {
          const fallbackStatus =
            cb.statusHint || (cb.errorHint ? 'REJECTED' : 'PENDING');
          setActiveConsent({
            id: 'callback-unknown',
            userId: currentUser.id,
            provider: 'setu',
            vua: '',
            status: fallbackStatus,
            fiTypes: ['DEPOSIT'],
            dataRangeFrom: `${fromDate}T00:00:00.000Z`,
            dataRangeTo: `${toDate}T23:59:59.000Z`,
            durationValue: durationMonths,
            durationUnit: 'MONTH',
            statusReason: cb.errorHint,
            createdAt: cb.receivedAt,
            updatedAt: cb.receivedAt,
          });
          setScreen(mapStatusToScreen(fallbackStatus));
          onConsumeCallback?.();
          return;
        }

        setBusyConsentId(cb.consentId);
        try {
          const [cfg, list, statusRes] = await Promise.all([
            getAAConfigStatus().catch(() => null),
            listAAConsents().catch(() => ({ consents: [] as AAConsentRecord[], sessions: [], transactions: [] })),
            refreshAAConsentStatus(cb.consentId),
          ]);
          if (cfg) setConfig(cfg);

          const verifiedConsent: AAConsentRecord = {
            ...statusRes.consent,
            statusReason: statusRes.consent.statusReason || cb.errorHint,
          };
          setActiveConsent(verifiedConsent);
          const merged = [
            verifiedConsent,
            ...list.consents.filter((item) => item.id !== verifiedConsent.id),
          ];
          setConsents(merged);
          setScreen(mapStatusToScreen(verifiedConsent.status));
          void syncAAConsentToFirestore(currentUser.id, verifiedConsent).catch(() => {});
          onConsumeCallback?.();
        } catch (err: any) {
          if (isAANetworkError(err)) {
            retryActionRef.current = () => verifyCallbackConsent(cb);
            setNetworkErrorMsg(err.message);
            setScreen('network_error');
          } else if (cb.statusHint || cb.errorHint) {
            const derivedStatus = cb.statusHint || 'REJECTED';
            setActiveConsent({
              id: cb.consentId,
              userId: currentUser.id,
              provider: 'setu',
              vua: '',
              status: derivedStatus,
              fiTypes: ['DEPOSIT'],
              dataRangeFrom: `${fromDate}T00:00:00.000Z`,
              dataRangeTo: `${toDate}T23:59:59.000Z`,
              durationValue: durationMonths,
              durationUnit: 'MONTH',
              statusReason: cb.errorHint || err?.message,
              createdAt: cb.receivedAt,
              updatedAt: cb.receivedAt,
            });
            setScreen(mapStatusToScreen(derivedStatus));
            onConsumeCallback?.();
          } else {
            setErrorMsg(err?.message || 'Could not verify bank consent callback.');
            setScreen('setup');
            onConsumeCallback?.();
          }
        } finally {
          setBusyConsentId(null);
        }
      };

      await runVerify();
    },
    [currentUser.id, durationMonths, fromDate, onConsumeCallback, toDate]
  );

  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      handledCallbackKeyRef.current = null;
      return;
    }
    if (isDemoUser) return;

    if (pendingCallback) {
      const callbackKey = `${pendingCallback.consentId}:${pendingCallback.receivedAt}`;
      if (handledCallbackKeyRef.current !== callbackKey) {
        handledCallbackKeyRef.current = callbackKey;
        wasOpenRef.current = true;
        void verifyCallbackConsent(pendingCallback);
      }
      return;
    }

    if (!wasOpenRef.current) {
      wasOpenRef.current = true;
      setScreen('setup');
      setErrorMsg('');
      setNetworkErrorMsg('');
      void loadAAState();
    }
  }, [isOpen, isDemoUser, pendingCallback, verifyCallbackConsent, loadAAState]);

  const handleCloseModal = () => {
    if (pendingCallback) {
      onConsumeCallback?.();
    }
    onClose();
  };

  if (!isOpen) return null;

  const toggleFiType = (fiType: string) => {
    setFiTypes((prev) => {
      if (prev.includes(fiType)) {
        return prev.length > 1 ? prev.filter((item) => item !== fiType) : prev;
      }
      return [...prev, fiType];
    });
  };

  const executeCreateConsent = async () => {
    setErrorMsg('');
    setNetworkErrorMsg('');
    setStatusMsg('');
    setSubmitting(true);
    try {
      const trimmed = identifierInput.trim();
      const payload = trimmed.includes('@')
        ? { vua: trimmed }
        : { mobileNumber: trimmed, aaHandleDomain };

      const res = await createAAConsent({
        ...payload,
        fiTypes,
        from: `${fromDate}T00:00:00.000Z`,
        to: `${toDate}T23:59:59.000Z`,
        durationMonths,
        purposeCode: selectedPurpose.code,
        purposeText: selectedPurpose.text,
        fetchType: selectedFrequency.fetchType,
        frequency: selectedFrequency.frequency,
      });

      setConsents((prev) => [
        res.consent,
        ...prev.filter((item) => item.id !== res.consent.id),
      ]);
      setActiveConsent(res.consent);
      setScreen(mapStatusToScreen(res.consent.status));
      setStatusMsg(
        'Consent request created. Redirect to your Account Aggregator screen to approve read-only bank access.'
      );
      void syncAAConsentToFirestore(currentUser.id, res.consent).catch(() => {});
    } catch (err: any) {
      if (isAANetworkError(err)) {
        retryActionRef.current = executeCreateConsent;
        setNetworkErrorMsg(err.message);
        setScreen('network_error');
      } else {
        setErrorMsg(err?.message || 'Could not create AA consent request.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateConsentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await executeCreateConsent();
  };

  const handleRedirectToAA = (consent: AAConsentRecord) => {
    if (!isSafeConsentRedirectUrl(consent.consentUrl)) {
      setErrorMsg('The Account Aggregator did not return a valid approval URL. Try refreshing consent status.');
      return;
    }
    window.location.assign(consent.consentUrl!);
  };

  const handleRefreshConsent = async (consentId: string) => {
    setBusyConsentId(consentId);
    setErrorMsg('');
    setNetworkErrorMsg('');
    setStatusMsg('');
    try {
      const res = await refreshAAConsentStatus(consentId);
      setConsents((prev) => prev.map((c) => (c.id === consentId ? res.consent : c)));
      setActiveConsent(res.consent);
      setScreen(mapStatusToScreen(res.consent.status));
      setStatusMsg(`Consent ${consentId.slice(0, 12)} status: ${res.consent.status}.`);
      void syncAAConsentToFirestore(currentUser.id, res.consent).catch(() => {});
    } catch (err: any) {
      if (isAANetworkError(err)) {
        retryActionRef.current = () => handleRefreshConsent(consentId);
        setNetworkErrorMsg(err.message);
        setScreen('network_error');
      } else {
        setErrorMsg(err?.message || 'Could not refresh consent status.');
      }
    } finally {
      setBusyConsentId(null);
    }
  };

  const handleFetchAndSync = async (consent: AAConsentRecord) => {
    setBusyConsentId(consent.id);
    setErrorMsg('');
    setNetworkErrorMsg('');
    setStatusMsg('');
    try {
      const res = await fetchAAConsentData(consent.id, {
        from: consent.dataRangeFrom,
        to: consent.dataRangeTo,
      });
      const mapped = mapServerAAToBudgetPalTransactions(res.transactions, usdToInrRate);
      const added = mapped.length > 0 ? onImportTransactions(mapped) : 0;
      setStatusMsg(
        `Session ${res.session.status}: fetched ${res.fetchedCount} entries (${added} added to your ledger).`
      );
      if (mapped.length > 0) {
        void syncTransactionsToFirestore(currentUser.id, mapped, consent.id).catch(() => {});
      }
    } catch (err: any) {
      if (isAANetworkError(err)) {
        retryActionRef.current = () => handleFetchAndSync(consent);
        setNetworkErrorMsg(err.message);
        setScreen('network_error');
      } else {
        setErrorMsg(err?.message || 'Could not fetch financial statements.');
      }
    } finally {
      setBusyConsentId(null);
    }
  };

  const handleRevoke = async (consentId: string) => {
    setBusyConsentId(consentId);
    setErrorMsg('');
    setNetworkErrorMsg('');
    setStatusMsg('');
    try {
      const res = await revokeAAConsent(consentId);
      setConsents((prev) => prev.map((c) => (c.id === consentId ? res.consent : c)));
      if (activeConsent?.id === consentId) {
        setActiveConsent(res.consent);
        setScreen(mapStatusToScreen(res.consent.status));
      }
      setStatusMsg(res.message);
      void syncAAConsentToFirestore(currentUser.id, res.consent).catch(() => {});
    } catch (err: any) {
      if (isAANetworkError(err)) {
        retryActionRef.current = () => handleRevoke(consentId);
        setNetworkErrorMsg(err.message);
        setScreen('network_error');
      } else {
        setErrorMsg(err?.message || 'Could not revoke consent.');
      }
    } finally {
      setBusyConsentId(null);
    }
  };

  const handleRetryFailedAction = async () => {
    if (retryActionRef.current) {
      await retryActionRef.current();
    } else {
      setScreen('setup');
      await loadAAState();
    }
  };

  const handleResetToSetup = (prefillFrom?: AAConsentRecord | null) => {
    if (prefillFrom?.vua) {
      setIdentifierInput(prefillFrom.vua);
    }
    setErrorMsg('');
    setNetworkErrorMsg('');
    setStatusMsg('');
    setScreen('setup');
  };

  return (
    <div
      id="aa-connect-modal-backdrop"
      className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-2.5 sm:p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="aa-connect-title"
    >
      <div
        id="aa-connect-modal-content"
        className="w-full max-w-2xl bg-white rounded-3xl shadow-2xl border border-slate-200 max-h-[92vh] overflow-y-auto my-auto"
      >
        {/* Sticky Header */}
        <div className="px-4 sm:px-6 py-4 bg-slate-900 text-white flex items-center justify-between gap-3 sticky top-0 z-10">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-700 text-white flex items-center justify-center shrink-0">
              <Landmark className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 id="aa-connect-title" className="font-bold text-base font-outfit truncate">
                Connect your bank (Account Aggregator)
              </h2>
              <p className="text-xs text-slate-200 truncate">
                RBI-regulated read-only consent flow · Setu AA FIU
              </p>
            </div>
          </div>
          <button
            id="btn-close-aa-modal"
            type="button"
            onClick={handleCloseModal}
            aria-label="Close Connect your bank dialog"
            className="btn-soft p-2 rounded-xl hover:bg-white/10 text-slate-200 hover:text-white transition cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="p-4 sm:p-6 space-y-5 text-xs">
          <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 flex items-start gap-2.5 text-slate-700">
            <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
            <p className="leading-relaxed">
              Credentials and signing keys never leave the server. You explicitly approve the purpose, account types, fetch frequency, and date range inside your Account Aggregator app.
            </p>
          </div>

          {isDemoUser ? (
            <div
              id="aa-demo-blocked-notice"
              className="p-5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-950 space-y-2"
            >
              <p className="font-bold text-sm">Sign in required to connect your bank</p>
              <p className="text-xs text-amber-900 leading-relaxed">
                Demo mode stays offline on this device. Sign up or log in with Email or Google to create consent requests and store synced statements securely.
              </p>
            </div>
          ) : (
            <>
              {loading && (
                <div className="flex items-center gap-2 text-slate-700 font-semibold py-2" role="status">
                  <Loader2 className="w-4 h-4 animate-spin text-emerald-700" aria-hidden="true" />
                  <span>Loading your Account Aggregator consents...</span>
                </div>
              )}

              {config && !config.configured && (
                <div
                  id="aa-unconfigured-banner"
                  className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-950 space-y-1.5"
                >
                  <p className="font-bold text-xs">Setu AA Sandbox Server Secrets Not Configured</p>
                  <p className="text-[11px] text-amber-900 leading-relaxed">
                    Configure <span className="font-mono font-semibold">{config.missingEnvVars.join(', ')}</span> in your server environment variables to send live sandbox requests to <span className="font-mono">fiu-sandbox.setu.co</span>.
                  </p>
                </div>
              )}

              {errorMsg && (
                <div
                  id="aa-error-alert"
                  role="alert"
                  className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900 flex items-start gap-2 font-semibold"
                >
                  <AlertCircle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {statusMsg && (
                <div
                  id="aa-status-banner"
                  role="status"
                  className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 flex items-start gap-2 font-semibold"
                >
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{statusMsg}</span>
                </div>
              )}

              {/* SCREEN 1: VERIFYING REDIRECT CALLBACK */}
              {screen === 'verifying' && (
                <div
                  id="aa-outcome-verifying"
                  role="status"
                  className="p-6 rounded-2xl border border-indigo-200 bg-indigo-50/70 text-center space-y-3"
                >
                  <Loader2 className="w-8 h-8 animate-spin text-indigo-700 mx-auto" aria-hidden="true" />
                  <h3 className="text-sm font-bold text-slate-900 font-outfit">
                    Confirming consent status...
                  </h3>
                  <p className="text-xs text-slate-700 max-w-md mx-auto">
                    We received your return from the Account Aggregator and are verifying the final approval status with the server.
                  </p>
                </div>
              )}

              {/* SCREEN 2: NETWORK FAILURE OUTCOME */}
              {screen === 'network_error' && (
                <div
                  id="aa-outcome-network-error"
                  role="alert"
                  className="p-5 sm:p-6 rounded-2xl border-2 border-rose-300 bg-rose-50 space-y-4"
                >
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-rose-700 text-white flex items-center justify-center shrink-0">
                      <WifiOff className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <div className="space-y-1 min-w-0">
                      <h3 className="text-sm font-bold text-rose-950 font-outfit">
                        Network Connection Interrupted
                      </h3>
                      <p className="text-xs text-rose-900 leading-relaxed">
                        {networkErrorMsg ||
                          'Could not communicate with the Account Aggregator service. No changes were lost.'}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      id="btn-aa-retry"
                      type="button"
                      disabled={submitting || Boolean(busyConsentId)}
                      onClick={() => void handleRetryFailedAction()}
                      className="btn-cta px-4 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Retry Connection</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleResetToSetup(activeConsent)}
                      className="px-4 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 font-bold text-xs cursor-pointer"
                    >
                      Back to Setup
                    </button>
                  </div>
                </div>
              )}

              {/* SCREEN 3: PENDING APPROVAL & REDIRECT SCREEN */}
              {screen === 'pending' && activeConsent && (
                <div
                  id="aa-outcome-pending"
                  className="p-5 rounded-2xl border-2 border-indigo-200 bg-indigo-50/60 space-y-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-indigo-700 text-white flex items-center justify-center shrink-0">
                        <ExternalLink className="w-5 h-5" aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-sm font-bold text-slate-900 font-outfit">
                          Ready for Your Approval in Account Aggregator
                        </h3>
                        <p className="text-xs text-slate-700 mt-0.5">
                          Consent <span className="font-mono font-semibold">{activeConsent.id}</span> is saved as{' '}
                          <span className="font-bold text-amber-900">PENDING</span>. Continue to your AA screen to authorize read-only access.
                        </p>
                      </div>
                    </div>
                  </div>

                  <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-3.5 rounded-xl bg-white border border-indigo-100 text-[11px]">
                    <div>
                      <dt className="text-slate-500 font-semibold">AA Handle (VUA)</dt>
                      <dd className="font-bold text-slate-900 truncate">{activeConsent.vua}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500 font-semibold">Purpose</dt>
                      <dd className="font-bold text-slate-900 truncate">
                        {activeConsent.purposeText || selectedPurpose.text}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500 font-semibold">Account Types &amp; Cadence</dt>
                      <dd className="font-bold text-slate-900">
                        {activeConsent.fiTypes.join(', ')} · {formatFrequencySummary(activeConsent)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500 font-semibold">Data Range &amp; Validity</dt>
                      <dd className="font-bold text-slate-900">
                        {activeConsent.dataRangeFrom.slice(0, 10)} to {activeConsent.dataRangeTo.slice(0, 10)} ({activeConsent.durationValue} {activeConsent.durationUnit.toLowerCase()}s)
                      </dd>
                    </div>
                  </dl>

                  <div className="flex flex-wrap items-center gap-2.5">
                    {isSafeConsentRedirectUrl(activeConsent.consentUrl) && (
                      <button
                        id="btn-aa-redirect-approve"
                        type="button"
                        onClick={() => handleRedirectToAA(activeConsent)}
                        className="btn-cta px-4 py-2.5 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <span>Continue to AA Approval Screen</span>
                        <ArrowRight className="w-4 h-4" aria-hidden="true" />
                      </button>
                    )}

                    <button
                      id="btn-aa-check-pending-status"
                      type="button"
                      disabled={busyConsentId === activeConsent.id}
                      onClick={() => void handleRefreshConsent(activeConsent.id)}
                      className="px-3.5 py-2.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${busyConsentId === activeConsent.id ? 'animate-spin' : ''}`}
                        aria-hidden="true"
                      />
                      <span>Check Approval Status</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleResetToSetup(null)}
                      className="px-3 py-2 text-slate-700 hover:text-slate-900 font-semibold text-xs cursor-pointer"
                    >
                      New Request
                    </button>
                  </div>
                </div>
              )}

              {/* SCREEN 4: ACTIVE OUTCOME */}
              {screen === 'active' && activeConsent && (
                <div
                  id="aa-outcome-active"
                  className="p-5 rounded-2xl border-2 border-emerald-300 bg-emerald-50/70 space-y-4"
                >
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-emerald-700 text-white flex items-center justify-center shrink-0">
                      <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <div className="space-y-1 min-w-0">
                      <h3 className="text-sm font-bold text-emerald-950 font-outfit">
                        Bank Consent Approved &amp; Active
                      </h3>
                      <p className="text-xs text-emerald-900 leading-relaxed">
                        Read-only consent <span className="font-mono font-semibold">{activeConsent.id}</span> for{' '}
                        <span className="font-bold">{activeConsent.vua}</span> is <span className="font-bold">ACTIVE</span>.
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      id="btn-aa-active-fetch"
                      type="button"
                      disabled={busyConsentId === activeConsent.id}
                      onClick={() => void handleFetchAndSync(activeConsent)}
                      className="btn-cta px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {busyConsentId === activeConsent.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>Fetch &amp; Sync Bank Transactions</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleResetToSetup(null)}
                      className="px-3.5 py-2.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 font-bold text-xs cursor-pointer"
                    >
                      Connect Another Bank
                    </button>
                  </div>
                </div>
              )}

              {/* SCREEN 5: REJECTED OUTCOME */}
              {screen === 'rejected' && activeConsent && (
                <div
                  id="aa-outcome-rejected"
                  role="alert"
                  className="p-5 rounded-2xl border-2 border-rose-300 bg-rose-50 space-y-4"
                >
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-rose-700 text-white flex items-center justify-center shrink-0">
                      <XCircle className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <div className="space-y-1 min-w-0">
                      <h3 className="text-sm font-bold text-rose-950 font-outfit">
                        Bank Consent Rejected
                      </h3>
                      <p className="text-xs text-rose-900 leading-relaxed">
                        The consent request{activeConsent.id !== 'callback-unknown' ? ` (${activeConsent.id})` : ''} was declined in your Account Aggregator app. No financial data was accessed or shared with BudgetPal.
                      </p>
                      {activeConsent.statusReason && (
                        <p className="text-[11px] font-semibold text-rose-800">
                          Details: {activeConsent.statusReason}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      id="btn-aa-rejected-retry"
                      type="button"
                      onClick={() => handleResetToSetup(activeConsent)}
                      className="btn-cta px-4 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 text-white font-bold text-xs cursor-pointer"
                    >
                      Start New Consent Request
                    </button>
                    <button
                      type="button"
                      onClick={handleCloseModal}
                      className="px-4 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 font-bold text-xs cursor-pointer"
                    >
                      Close
                    </button>
                  </div>
                </div>
              )}

              {/* SCREEN 6: EXPIRED OUTCOME */}
              {screen === 'expired' && activeConsent && (
                <div
                  id="aa-outcome-expired"
                  role="alert"
                  className="p-5 rounded-2xl border-2 border-amber-300 bg-amber-50 space-y-4"
                >
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-amber-800 text-white flex items-center justify-center shrink-0">
                      <Clock className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <div className="space-y-1 min-w-0">
                      <h3 className="text-sm font-bold text-amber-950 font-outfit">
                        Consent Request Expired
                      </h3>
                      <p className="text-xs text-amber-900 leading-relaxed">
                        Consent <span className="font-mono font-semibold">{activeConsent.id}</span> expired before approval completed or its validity window ended. Create a fresh consent to resume syncing.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      id="btn-aa-expired-renew"
                      type="button"
                      onClick={() => handleResetToSetup(activeConsent)}
                      className="btn-cta px-4 py-2 rounded-xl bg-amber-800 hover:bg-amber-900 text-white font-bold text-xs cursor-pointer"
                    >
                      Renew Consent Request
                    </button>
                    <button
                      type="button"
                      onClick={handleCloseModal}
                      className="px-4 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 font-bold text-xs cursor-pointer"
                    >
                      Close
                    </button>
                  </div>
                </div>
              )}

              {/* SCREEN 7: REVOKED / PAUSED OUTCOME */}
              {screen === 'revoked' && activeConsent && (
                <div
                  id="aa-outcome-revoked"
                  className="p-5 rounded-2xl border-2 border-slate-300 bg-slate-100 space-y-4"
                >
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-slate-800 text-white flex items-center justify-center shrink-0">
                      <AlertTriangle className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <div className="space-y-1 min-w-0">
                      <h3 className="text-sm font-bold text-slate-900 font-outfit">
                        Consent {activeConsent.status === 'PAUSED' ? 'Paused' : 'Revoked'}
                      </h3>
                      <p className="text-xs text-slate-700 leading-relaxed">
                        Consent <span className="font-mono font-semibold">{activeConsent.id}</span> is marked{' '}
                        <span className="font-bold">{activeConsent.status}</span>. Future fetches are disabled unless you authorize a new consent.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      id="btn-aa-revoked-reconnect"
                      type="button"
                      onClick={() => handleResetToSetup(activeConsent)}
                      className="btn-cta px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs cursor-pointer"
                    >
                      Reconnect Bank
                    </button>
                    <button
                      type="button"
                      onClick={handleCloseModal}
                      className="px-4 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 font-bold text-xs cursor-pointer"
                    >
                      Close
                    </button>
                  </div>
                </div>
              )}

              {/* SCREEN 8: SETUP / REQUEST NEW CONSENT */}
              {screen === 'setup' && (
                <form
                  id="aa-consent-setup-form"
                  onSubmit={handleCreateConsentSubmit}
                  className="p-4 rounded-2xl border border-slate-200 bg-white space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-bold text-sm text-slate-900 font-outfit">
                      Request Read-Only Bank Consent
                    </h3>
                    {config && (
                      <span className="px-2.5 py-0.5 rounded-lg bg-emerald-100 text-emerald-900 text-[11px] font-bold">
                        Provider: {config.provider.toUpperCase()} ({config.environment})
                      </span>
                    )}
                  </div>

                  {/* Mobile Number OR AA Handle */}
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                    <div className={showHandleSelector ? 'sm:col-span-7' : 'sm:col-span-12'}>
                      <label htmlFor="input-aa-vua" className="block font-bold text-slate-800 mb-1">
                        Mobile Number or AA Handle (VUA)
                      </label>
                      <input
                        id="input-aa-vua"
                        type="text"
                        value={identifierInput}
                        onChange={(e) => setIdentifierInput(e.target.value)}
                        placeholder="e.g. 9876543210 or 9876543210@onemoney"
                        required
                        className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-300 text-xs text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600/25 focus:border-emerald-700"
                      />
                    </div>

                    {showHandleSelector && (
                      <div className="sm:col-span-5">
                        <label htmlFor="select-aa-handle-domain" className="block font-bold text-slate-800 mb-1">
                          AA App Handle
                        </label>
                        <select
                          id="select-aa-handle-domain"
                          value={aaHandleDomain}
                          onChange={(e) => setAaHandleDomain(e.target.value)}
                          className="w-full px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-300 text-xs text-slate-900"
                        >
                          {AA_HANDLE_DOMAINS.map((item) => (
                            <option key={item.value} value={item.value}>
                              {item.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>

                  {resolvedVuaPreview && (
                    <p className="text-[11px] text-slate-700">
                      AA handle for consent: <span className="font-mono font-bold text-emerald-900">{resolvedVuaPreview}</span>
                    </p>
                  )}

                  {/* Purpose & Fetch Frequency */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="select-aa-purpose" className="block font-bold text-slate-800 mb-1">
                        Consent Purpose
                      </label>
                      <select
                        id="select-aa-purpose"
                        value={purposeCode}
                        onChange={(e) => setPurposeCode(e.target.value)}
                        className="w-full px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-300 text-xs text-slate-900"
                      >
                        {AA_PURPOSE_OPTIONS.map((p) => (
                          <option key={p.code} value={p.code}>
                            {p.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label htmlFor="select-aa-frequency" className="block font-bold text-slate-800 mb-1">
                        Fetch Frequency
                      </label>
                      <select
                        id="select-aa-frequency"
                        value={frequencyPreset}
                        onChange={(e) => setFrequencyPreset(e.target.value as AAFrequencyPreset)}
                        className="w-full px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-300 text-xs text-slate-900"
                      >
                        {AA_FREQUENCY_OPTIONS.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* FI Types */}
                  <div>
                    <span className="block font-bold text-slate-800 mb-1.5">
                      Financial Information (FI) Types
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {['DEPOSIT', 'TERM_DEPOSIT', 'RECURRING_DEPOSIT', 'MUTUAL_FUNDS'].map((ft) => {
                        const active = fiTypes.includes(ft);
                        return (
                          <button
                            key={ft}
                            type="button"
                            aria-pressed={active}
                            onClick={() => toggleFiType(ft)}
                            className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border transition cursor-pointer ${
                              active
                                ? 'bg-emerald-700 text-white border-emerald-700'
                                : 'bg-slate-50 text-slate-800 border-slate-300 hover:bg-slate-100'
                            }`}
                          >
                            {ft === 'DEPOSIT' ? 'DEPOSIT ACCOUNTS' : ft.replace('_', ' ')}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Data Range (Default 12 months) & Validity */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label htmlFor="input-aa-from" className="block font-bold text-slate-800 mb-1">
                        Data From (12m default)
                      </label>
                      <input
                        id="input-aa-from"
                        type="date"
                        value={fromDate}
                        onChange={(e) => setFromDate(e.target.value)}
                        required
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-300 text-xs text-slate-900"
                      />
                    </div>
                    <div>
                      <label htmlFor="input-aa-to" className="block font-bold text-slate-800 mb-1">
                        Data To
                      </label>
                      <input
                        id="input-aa-to"
                        type="date"
                        value={toDate}
                        onChange={(e) => setToDate(e.target.value)}
                        required
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-300 text-xs text-slate-900"
                      />
                    </div>
                    <div>
                      <label htmlFor="select-aa-duration" className="block font-bold text-slate-800 mb-1">
                        Consent Validity
                      </label>
                      <select
                        id="select-aa-duration"
                        aria-label="Consent validity duration"
                        value={durationMonths}
                        onChange={(e) => setDurationMonths(Number(e.target.value))}
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-300 text-xs text-slate-900"
                      >
                        <option value={3}>3 Months</option>
                        <option value={6}>6 Months</option>
                        <option value={12}>12 Months</option>
                        <option value={24}>24 Months</option>
                      </select>
                    </div>
                  </div>

                  <button
                    id="btn-create-aa-consent"
                    type="submit"
                    disabled={submitting || !identifierInput.trim()}
                    className="btn-cta w-full sm:w-auto px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-600 text-white font-bold text-xs inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
                    <span>Create Consent &amp; Continue</span>
                  </button>
                </form>
              )}

              {/* Saved Consents List */}
              <div className="space-y-3">
                <h3 className="font-bold text-sm text-slate-900 font-outfit">
                  Your Consent Requests ({consents.length})
                </h3>
                {consents.length === 0 ? (
                  <p className="p-4 rounded-2xl border border-dashed border-slate-300 text-slate-700 text-center">
                    No Account Aggregator consents created yet.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {consents.map((c) => {
                      const isBusy = busyConsentId === c.id;
                      const badgeClass =
                        c.status === 'ACTIVE'
                          ? 'bg-emerald-100 text-emerald-900'
                          : c.status === 'REVOKED' || c.status === 'REJECTED'
                          ? 'bg-rose-100 text-rose-900'
                          : c.status === 'EXPIRED'
                          ? 'bg-amber-200 text-amber-950'
                          : 'bg-amber-100 text-amber-900';

                      return (
                        <div
                          key={c.id}
                          id={`aa-consent-card-${c.id}`}
                          className="p-4 rounded-2xl border border-slate-200 bg-slate-50 space-y-2.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="min-w-0">
                              <p className="font-bold text-slate-900 truncate">{c.vua}</p>
                              <p className="text-[11px] text-slate-700 font-mono truncate">
                                ID: {c.id} · {c.fiTypes.join(', ')} · {formatFrequencySummary(c)}
                              </p>
                              <p className="text-[11px] text-slate-600 truncate">
                                Range: {c.dataRangeFrom.slice(0, 10)} to {c.dataRangeTo.slice(0, 10)} · Validity: {c.durationValue} {c.durationUnit.toLowerCase()}s
                              </p>
                            </div>
                            <span className={`px-2.5 py-0.5 rounded-lg text-[11px] font-bold ${badgeClass}`}>
                              {c.status}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            {isSafeConsentRedirectUrl(c.consentUrl) && c.status === 'PENDING' && (
                              <button
                                type="button"
                                onClick={() => handleRedirectToAA(c)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white font-bold text-[11px] cursor-pointer"
                              >
                                <span>Approve in AA</span>
                                <ExternalLink className="w-3 h-3" aria-hidden="true" />
                              </button>
                            )}

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleRefreshConsent(c.id)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 font-bold text-[11px] cursor-pointer"
                            >
                              <RefreshCw
                                className={`w-3 h-3 ${isBusy ? 'animate-spin' : ''}`}
                                aria-hidden="true"
                              />
                              <span>Check Status</span>
                            </button>

                            {c.status === 'ACTIVE' && (
                              <button
                                id={`btn-aa-fetch-${c.id}`}
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleFetchAndSync(c)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-[11px] cursor-pointer"
                              >
                                <span>Fetch &amp; Sync Data</span>
                              </button>
                            )}

                            {c.status !== 'REVOKED' && c.status !== 'REJECTED' && c.status !== 'EXPIRED' && (
                              <button
                                id={`btn-aa-revoke-${c.id}`}
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleRevoke(c.id)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-rose-50 border border-rose-200 hover:bg-rose-100 text-rose-800 font-bold text-[11px] cursor-pointer"
                              >
                                <Unlink className="w-3 h-3" aria-hidden="true" />
                                <span>Revoke</span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

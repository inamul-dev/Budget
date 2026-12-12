import express, { NextFunction, Request, Response } from 'express';
import { DecodedFirebaseClaims } from '../auth';
import { BudgetPalDatabase, getSharedDatabase, StoredAAConsent } from '../db';
import {
  AAConsentStatus,
  AAFetchType,
  AAFIType,
  AAFrequency,
  AAProvider,
  CreateConsentInput,
} from './provider';
import { createAAProvider } from './index';

export interface AARouterOptions {
  provider?: AAProvider;
  db?: BudgetPalDatabase;
  verifyFirebaseToken?: (idToken: string) => Promise<DecodedFirebaseClaims>;
}

const VUA_RE = /^[a-zA-Z0-9._+-]{2,64}@[a-zA-Z0-9.-]{2,32}$/;
const MOBILE_DIGITS_RE = /^[6-9]\d{9}$/;
const AA_HANDLE_DOMAIN_RE = /^[a-zA-Z0-9.-]{2,32}$/;
const SAFE_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const ALLOWED_FI_TYPES: AAFIType[] = [
  'DEPOSIT',
  'TERM_DEPOSIT',
  'RECURRING_DEPOSIT',
  'MUTUAL_FUNDS',
  'EQUITIES',
];

const PURPOSE_CATALOG: Record<string, string> = {
  '101': 'Wealth management service',
  '102': 'Customer spending patterns, budget or other reportings',
  '103': 'Aggregated statement',
};

const VALID_CONSENT_STATUSES = new Set<AAConsentStatus>([
  'PENDING',
  'ACTIVE',
  'REJECTED',
  'REVOKED',
  'REVOKE_REQUESTED',
  'EXPIRED',
  'PAUSED',
]);

function createAARateLimiter(windowMs: number, maxRequests: number) {
  const hitsByIp = new Map<string, number[]>();
  return (req: Request, res: Response, next: NextFunction) => {
    const ip =
      (req.headers['x-forwarded-for'] as string | undefined)?.split(',')[0]?.trim() ||
      req.ip ||
      'unknown';
    const now = Date.now();
    const timestamps = (hitsByIp.get(ip) || []).filter((t) => t > now - windowMs);
    if (timestamps.length >= maxRequests) {
      return res.status(429).json({
        success: false,
        code: 'RATE_LIMITED',
        message: 'Too many Account Aggregator requests. Please try again in a minute.',
      });
    }
    timestamps.push(now);
    hitsByIp.set(ip, timestamps);
    next();
  };
}

function sanitizeIsoRange(rawFrom?: unknown, rawTo?: unknown): { from: string; to: string } {
  const now = new Date();
  const defaultFrom = new Date(now.getTime());
  defaultFrom.setMonth(defaultFrom.getMonth() - 12);
  const parsedFrom = typeof rawFrom === 'string' ? Date.parse(rawFrom) : NaN;
  const parsedTo = typeof rawTo === 'string' ? Date.parse(rawTo) : NaN;

  const fromDate = Number.isFinite(parsedFrom) ? new Date(parsedFrom) : defaultFrom;
  const toDate = Number.isFinite(parsedTo) ? new Date(parsedTo) : now;

  if (fromDate.getTime() >= toDate.getTime()) {
    throw new Error('Data range start date must be earlier than end date.');
  }
  return {
    from: fromDate.toISOString(),
    to: toDate.toISOString(),
  };
}

function validateRedirectUrl(rawUrl: unknown): string | undefined {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return undefined;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return undefined;
    }
    return parsed.toString();
  } catch {
    return undefined;
  }
}

function resolveVuaOrMobile(body: any): string | null {
  const rawIdentifier = String(body?.vua || body?.mobileNumber || '').trim();
  if (!rawIdentifier) return null;

  if (rawIdentifier.includes('@')) {
    return VUA_RE.test(rawIdentifier) ? rawIdentifier : null;
  }

  let digits = rawIdentifier.replace(/[\s()-]/g, '').replace(/^\+/, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    digits = digits.slice(2);
  }
  if (!MOBILE_DIGITS_RE.test(digits)) {
    return null;
  }

  const rawDomain = String(body?.aaHandleDomain || 'onemoney')
    .trim()
    .replace(/^@+/, '')
    .toLowerCase();
  if (!AA_HANDLE_DOMAIN_RE.test(rawDomain)) {
    return null;
  }
  return `${digits}@${rawDomain}`;
}

function resolveFetchSchedule(rawFetchType: unknown, rawFreq: unknown): {
  fetchType: AAFetchType;
  frequency: AAFrequency;
} {
  const ft = String(rawFetchType || 'PERIODIC').trim().toUpperCase();
  if (ft === 'ONETIME') {
    return { fetchType: 'ONETIME', frequency: { unit: 'ONCE', value: 1 } };
  }
  const unitRaw = String((rawFreq as any)?.unit || 'MONTH').trim().toUpperCase();
  const unit: AAFrequency['unit'] =
    unitRaw === 'HOUR' || unitRaw === 'DAY' || unitRaw === 'MONTH' || unitRaw === 'YEAR'
      ? unitRaw
      : 'MONTH';
  const rawValue = Number((rawFreq as any)?.value);
  const value = Number.isFinite(rawValue) ? Math.max(1, Math.min(365, Math.round(rawValue))) : 1;
  return { fetchType: 'PERIODIC', frequency: { unit, value } };
}

function resolvePurpose(rawCode: unknown, rawText: unknown): {
  purposeCode: string;
  purposeText: string;
} {
  const codeCandidate = String(rawCode || '102').trim();
  const purposeCode = PURPOSE_CATALOG[codeCandidate] ? codeCandidate : '102';
  const defaultText = PURPOSE_CATALOG[purposeCode];
  const customText =
    typeof rawText === 'string'
      ? rawText.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 120)
      : '';
  return {
    purposeCode,
    purposeText: customText || defaultText,
  };
}

export function createAARouter(
  verifyDefaultToken: (idToken: string) => Promise<DecodedFirebaseClaims>,
  options: AARouterOptions = {}
) {
  const router = express.Router();
  const provider = options.provider || createAAProvider();
  const db = options.db || getSharedDatabase();
  const verifyToken = options.verifyFirebaseToken || verifyDefaultToken;
  const limiter = createAARateLimiter(60_000, 60);

  const requireAuthenticatedUser = async (
    req: Request,
    res: Response,
    next: NextFunction
  ) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token || token.length < 20) {
      return res.status(401).json({
        success: false,
        code: 'AUTH_REQUIRED',
        message: 'Sign in with an authenticated account to use Account Aggregator features.',
      });
    }

    try {
      const claims = await verifyToken(token);
      if (!claims?.uid || !claims?.email) {
        return res.status(401).json({
          success: false,
          code: 'INVALID_SESSION',
          message: 'Verified identity claims are missing.',
        });
      }

      db.upsertUser({
        id: claims.uid,
        email: claims.email.toLowerCase(),
        displayName: claims.name || claims.email.split('@')[0] || 'BudgetPal User',
        provider: claims.signInProvider === 'google.com' ? 'google' : 'email',
      });

      (req as any).verifiedUser = claims;
      next();
    } catch {
      return res.status(401).json({
        success: false,
        code: 'INVALID_SESSION',
        message: 'Your session is invalid or expired. Please log in again.',
      });
    }
  };

  // Config check (authenticated, never leaks secrets)
  router.get('/config', limiter, requireAuthenticatedUser, (_req, res) => {
    return res.json({
      success: true,
      ...provider.getConfigStatus(),
    });
  });

  // List consents, sessions, and synced transactions for authenticated user
  router.get('/consents', limiter, requireAuthenticatedUser, (req, res) => {
    const user: DecodedFirebaseClaims = (req as any).verifiedUser;
    return res.json({
      success: true,
      consents: db.listConsentsForUser(user.uid),
      sessions: db.listSessionsForUser(user.uid),
      transactions: db.listTransactionsForUser(user.uid),
    });
  });

  // Create a new AA consent request via server-side AA provider
  router.post('/consents', limiter, requireAuthenticatedUser, async (req, res) => {
    const user: DecodedFirebaseClaims = (req as any).verifiedUser;
    try {
      const vua = resolveVuaOrMobile(req.body);
      if (!vua) {
        return res.status(400).json({
          success: false,
          message:
            'Please enter a valid 10-digit Indian mobile number or AA handle (for example: 9876543210 or 9876543210@onemoney).',
        });
      }

      const requestedFiTypes = Array.isArray(req.body?.fiTypes)
        ? req.body.fiTypes.filter((f: unknown): f is AAFIType =>
            typeof f === 'string' && ALLOWED_FI_TYPES.includes(f as AAFIType)
          )
        : [];
      const fiTypes: AAFIType[] =
        requestedFiTypes.length > 0 ? requestedFiTypes.slice(0, 5) : ['DEPOSIT'];

      const durationValue = Math.min(24, Math.max(1, Math.round(Number(req.body?.durationMonths) || 12)));
      const dataRange = sanitizeIsoRange(req.body?.from, req.body?.to);
      const redirectUrl = validateRedirectUrl(req.body?.redirectUrl);
      const { purposeCode, purposeText } = resolvePurpose(
        req.body?.purposeCode,
        req.body?.purposeText
      );
      const { fetchType, frequency } = resolveFetchSchedule(
        req.body?.fetchType,
        req.body?.frequency
      );

      const input: CreateConsentInput = {
        vua,
        fiTypes,
        dataRange,
        consentDuration: {
          unit: 'MONTH',
          value: durationValue,
        },
        purposeCode,
        purposeText,
        fetchType,
        frequency,
        redirectUrl,
      };

      const created = await provider.createConsent(input);
      const now = new Date().toISOString();
      const stored: StoredAAConsent = {
        id: created.consentId,
        userId: user.uid,
        provider: provider.name,
        vua: created.vua,
        status: created.status,
        fiTypes: created.fiTypes,
        consentUrl: created.consentUrl,
        dataRangeFrom: created.dataRange.from,
        dataRangeTo: created.dataRange.to,
        durationValue,
        durationUnit: 'MONTH',
        purposeCode: created.purposeCode || purposeCode,
        purposeText: created.purposeText || purposeText,
        fetchType: created.fetchType || fetchType,
        frequencyUnit: created.frequency?.unit || frequency.unit,
        frequencyValue: created.frequency?.value || frequency.value,
        createdAt: now,
        updatedAt: now,
      };

      db.saveConsent(stored);
      return res.status(201).json({
        success: true,
        consent: stored,
      });
    } catch (err: any) {
      return res.status(502).json({
        success: false,
        message: err?.message || 'Could not create Account Aggregator consent.',
      });
    }
  });

  // Poll / refresh consent status from AA provider
  router.get('/consents/:consentId', limiter, requireAuthenticatedUser, async (req, res) => {
    const user: DecodedFirebaseClaims = (req as any).verifiedUser;
    const consentId = String(req.params.consentId || '').trim();
    if (!SAFE_ID_RE.test(consentId)) {
      return res.status(400).json({ success: false, message: 'Invalid consent ID.' });
    }

    const existing = db.getConsentByIdForUser(consentId, user.uid);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Consent request not found.' });
    }

    try {
      const live = await provider.getConsentStatus(consentId);
      db.updateConsentStatusForUser(consentId, user.uid, live.status, {
        statusReason: live.statusReason,
      });
      const updated = db.getConsentByIdForUser(consentId, user.uid);
      return res.json({
        success: true,
        consent: updated,
      });
    } catch (err: any) {
      return res.status(502).json({
        success: false,
        message: err?.message || 'Could not refresh consent status.',
      });
    }
  });

  // Trigger FI data session & persist fetched transactions in SQLite
  router.post('/consents/:consentId/fetch', limiter, requireAuthenticatedUser, async (req, res) => {
    const user: DecodedFirebaseClaims = (req as any).verifiedUser;
    const consentId = String(req.params.consentId || '').trim();
    if (!SAFE_ID_RE.test(consentId)) {
      return res.status(400).json({ success: false, message: 'Invalid consent ID.' });
    }

    const existing = db.getConsentByIdForUser(consentId, user.uid);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Consent request not found.' });
    }

    if (existing.status !== 'ACTIVE') {
      return res.status(409).json({
        success: false,
        message: `Consent status is ${existing.status}. Approve it in your AA app before fetching transactions.`,
      });
    }

    try {
      const sessionId =
        typeof req.body?.sessionId === 'string' && SAFE_ID_RE.test(req.body.sessionId.trim())
          ? req.body.sessionId.trim()
          : undefined;

      const dataRange =
        req.body?.from || req.body?.to
          ? sanitizeIsoRange(req.body.from, req.body.to)
          : { from: existing.dataRangeFrom, to: existing.dataRangeTo };

      const fetched = await provider.fetchData({
        consentId,
        sessionId,
        dataRange,
      });

      const { newlyInserted } = db.saveFetchedTransactions(
        fetched.transactions.map((tx) => ({
          id: `aa-${user.uid.slice(0, 8)}-${tx.externalTxnId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 60)}-${Date.now().toString(36)}`,
          userId: user.uid,
          consentId,
          sessionId: fetched.sessionId,
          externalTxnId: tx.externalTxnId,
          date: tx.date,
          title: tx.title,
          amountINR: tx.amountINR,
          type: tx.type,
          category: tx.category,
          paymentMethod: tx.paymentMethod,
          fipName: tx.fipName,
          maskedAccount: tx.maskedAccount,
        }))
      );

      const now = new Date().toISOString();
      const sessionRecord = db.saveSession({
        id: fetched.sessionId,
        consentId,
        userId: user.uid,
        provider: provider.name,
        status: fetched.status,
        dataRangeFrom: dataRange.from,
        dataRangeTo: dataRange.to,
        transactionsCount: fetched.transactions.length,
        createdAt: now,
        updatedAt: now,
      });

      return res.json({
        success: true,
        session: sessionRecord,
        fetchedCount: fetched.transactions.length,
        newlyImportedCount: newlyInserted.length,
        transactions: newlyInserted,
      });
    } catch (err: any) {
      return res.status(502).json({
        success: false,
        message: err?.message || 'Could not fetch financial data from Account Aggregator.',
      });
    }
  });

  // Revoke consent
  router.post('/consents/:consentId/revoke', limiter, requireAuthenticatedUser, async (req, res) => {
    const user: DecodedFirebaseClaims = (req as any).verifiedUser;
    const consentId = String(req.params.consentId || '').trim();
    if (!SAFE_ID_RE.test(consentId)) {
      return res.status(400).json({ success: false, message: 'Invalid consent ID.' });
    }

    const existing = db.getConsentByIdForUser(consentId, user.uid);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Consent request not found.' });
    }

    try {
      const reason = typeof req.body?.reason === 'string' ? req.body.reason : undefined;
      const result = await provider.revokeConsent(consentId, reason);
      db.updateConsentStatusForUser(consentId, user.uid, result.status);
      const updated = db.getConsentByIdForUser(consentId, user.uid);
      return res.json({
        success: true,
        consent: updated,
        ...result,
      });
    } catch (err: any) {
      return res.status(502).json({
        success: false,
        message: err?.message || 'Could not revoke consent.',
      });
    }
  });

  // Setu webhook receiver (signature verified via HMAC-SHA256)
  router.post('/webhook', limiter, (req, res) => {
    const signature = String(req.headers['x-setu-signature'] || '');
    const rawBody =
      typeof (req as any).rawBody === 'string'
        ? (req as any).rawBody
        : JSON.stringify(req.body || {});
    if (provider.verifyWebhookSignature && !provider.verifyWebhookSignature(rawBody, signature)) {
      return res.status(401).json({
        success: false,
        message: 'Invalid or unconfigured webhook signature.',
      });
    }

    const type = String(req.body?.type || '').trim().toUpperCase();
    const consentId = String(
      req.body?.consentId || req.body?.data?.consentId || req.body?.detail?.consentId || ''
    ).trim();
    const rawStatus = String(
      req.body?.data?.status ||
        req.body?.status ||
        req.body?.data?.consentStatus ||
        req.body?.consentStatus ||
        ''
    )
      .trim()
      .toUpperCase();
    const mappedStatus: AAConsentStatus | null = VALID_CONSENT_STATUSES.has(
      rawStatus as AAConsentStatus
    )
      ? (rawStatus as AAConsentStatus)
      : rawStatus === 'DENIED' || rawStatus === 'DECLINED' || rawStatus === 'FAILED'
      ? 'REJECTED'
      : null;

    const statusReasonRaw =
      req.body?.reason || req.body?.data?.reason || req.body?.errorMsg || req.body?.data?.errorMsg;
    const statusReason =
      typeof statusReasonRaw === 'string'
        ? statusReasonRaw.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 180)
        : undefined;

    if (
      (type === 'CONSENT_STATUS_UPDATE' || type === 'CONSENT_NOTIFICATION') &&
      SAFE_ID_RE.test(consentId) &&
      mappedStatus
    ) {
      db.updateConsentStatusById(consentId, mappedStatus, {
        statusReason,
        lastWebhookAt: new Date().toISOString(),
      });
    }

    return res.json({ success: true });
  });

  (router as any).aaProviderStatus = () => provider.getConfigStatus();

  return router;
}

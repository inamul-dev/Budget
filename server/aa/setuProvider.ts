import crypto from 'node:crypto';
import {
  AAFIType,
  AAFetchType,
  AAFrequency,
  AAConsentStatus,
  AANormalizedTransaction,
  AAProvider,
  AAProviderConfigStatus,
  AASessionStatus,
  ConsentStatusResult,
  CreateConsentInput,
  CreateConsentResult,
  FetchDataInput,
  FetchDataResult,
  RevokeConsentResult,
} from './provider';

export interface SetuSandboxConfig {
  baseUrl?: string;
  authUrl?: string;
  authMode?: 'oauth' | 'headers';
  clientId?: string;
  clientSecret?: string;
  productInstanceId?: string;
  webhookSecret?: string;
  privateKey?: string;
  fetchImpl?: typeof fetch;
}

const DEFAULT_SETU_SANDBOX_BASE_URL = 'https://fiu-sandbox.setu.co';
const DEFAULT_SETU_AUTH_URL = 'https://orgservice-prod.setu.co/v1/users/login';

const CONTROL_CHARS_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const HTML_TAG_RE = /<\/?[^>]+(>|$)/g;

function sanitizeText(val: unknown, maxLen = 120): string {
  if (typeof val !== 'string') return '';
  return val
    .replace(CONTROL_CHARS_RE, '')
    .replace(HTML_TAG_RE, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function assertAllowedSetuOrigin(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Setu API endpoint must be a valid HTTPS URL.');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('Setu API endpoint must use HTTPS.');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host === '169.254.169.254' ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  ) {
    throw new Error('Private or loopback Setu endpoint host is blocked.');
  }
  return parsed.toString().replace(/\/+$/, '');
}

const REBIT_PURPOSE_DEFAULTS: Record<string, string> = {
  '101': 'Wealth management service',
  '102': 'Customer spending patterns, budget or other reportings',
  '103': 'Aggregated statement',
};

function normalizeConsentStatus(raw: unknown): AAConsentStatus {
  const upper = String(raw || 'PENDING').trim().toUpperCase();
  if (
    upper === 'ACTIVE' ||
    upper === 'PENDING' ||
    upper === 'REJECTED' ||
    upper === 'REVOKED' ||
    upper === 'REVOKE_REQUESTED' ||
    upper === 'EXPIRED' ||
    upper === 'PAUSED'
  ) {
    return upper;
  }
  if (upper === 'DENIED' || upper === 'DECLINED' || upper === 'FAILED') {
    return 'REJECTED';
  }
  return 'PENDING';
}

function normalizeSessionStatus(raw: unknown): AASessionStatus {
  const upper = String(raw || 'PENDING').trim().toUpperCase();
  if (
    upper === 'COMPLETED' ||
    upper === 'PARTIAL' ||
    upper === 'PENDING' ||
    upper === 'EXPIRED' ||
    upper === 'FAILED'
  ) {
    return upper;
  }
  if (upper === 'READY' || upper === 'SUCCESS') return 'COMPLETED';
  return 'PENDING';
}

function mapModeToPaymentMethod(
  mode: unknown,
  narration: string
): AANormalizedTransaction['paymentMethod'] {
  const m = String(mode || '').trim().toUpperCase();
  const n = narration.toLowerCase();
  if (m === 'UPI' || n.includes('upi/') || n.includes('@ok') || n.includes('@ybl')) return 'UPI';
  if (m === 'CARD' || n.includes('credit card')) return 'Credit Card';
  if (m === 'ATM' || m === 'DEBIT_CARD' || n.includes('pos ')) return 'Debit Card';
  if (m === 'IMPS' || m === 'NEFT' || m === 'RTGS' || m === 'FT') return 'Bank Transfer';
  if (m === 'NACH' || m === 'ECS' || n.includes('ecs') || n.includes('nach') || n.includes('emi')) {
    return 'Auto-Debit';
  }
  if (m === 'CASH') return 'Cash';
  return 'Net Banking';
}

function inferCategoryFromNarration(
  narration: string,
  txType: 'expense' | 'income' | 'transfer'
): string {
  const text = narration.toLowerCase();
  if (txType === 'income') {
    if (text.includes('salary') || text.includes('payroll')) return 'Salary';
    if (text.includes('interest') || text.includes('int.pd') || text.includes('dividend')) {
      return 'Interest';
    }
    if (text.includes('consult') || text.includes('freelance') || text.includes('invoice')) {
      return 'Freelance';
    }
    return 'Other Income';
  }
  if (txType === 'transfer') return 'Transfers';
  if (text.includes('grocery') || text.includes('bigbasket') || text.includes('blinkit') || text.includes('zepto') || text.includes('dmart')) {
    return 'Groceries';
  }
  if (text.includes('rent') || text.includes('nobroker')) return 'Rent';
  if (text.includes('emi') || text.includes('loan')) return 'EMI & Loans';
  if (text.includes('lic') || text.includes('insurance') || text.includes('hdfc ergo')) return 'Insurance';
  if (text.includes('sip') || text.includes('mutual') || text.includes('zerodha') || text.includes('groww')) {
    return 'SIP & Investments';
  }
  if (text.includes('electric') || text.includes('bescom') || text.includes('airtel') || text.includes('jio') || text.includes('broadband')) {
    return 'Bills & Utilities';
  }
  if (text.includes('swiggy') || text.includes('zomato') || text.includes('cafe') || text.includes('restaurant')) {
    return 'Food & Dining';
  }
  if (text.includes('netflix') || text.includes('spotify') || text.includes('youtube') || text.includes('subscription')) {
    return 'Subscriptions';
  }
  if (text.includes('uber') || text.includes('ola') || text.includes('metro') || text.includes('petrol') || text.includes('fuel')) {
    return 'Transportation';
  }
  if (text.includes('pharma') || text.includes('apollo') || text.includes('hospital') || text.includes('clinic')) {
    return 'Health & Medical';
  }
  if (text.includes('upi')) return 'UPI Transfers';
  return 'Other';
}

function maskAccountNumber(raw: unknown): string | undefined {
  const val = sanitizeText(raw, 40);
  if (!val) return undefined;
  const digits = val.replace(/\s+/g, '');
  if (digits.length <= 4) return `XXXX${digits}`;
  return `XXXX${digits.slice(-4)}`;
}

/**
 * Setu Account Aggregator (FIU v2) Sandbox / Production Provider
 * Docs: https://docs.setu.co/data/account-aggregator
 *
 * Official v2 endpoints:
 * - OAuth Token: POST https://orgservice-prod.setu.co/v1/users/login
 * - Create Consent: POST /v2/consents
 * - Get Consent Status: GET /v2/consents/:id
 * - Create Data Session: POST /v2/sessions
 * - Fetch Session Payload: GET /v2/sessions/:sessionId
 * - Delete/Revoke Consent: DELETE /v2/consents/:id (with RBI AA consent manager fallback)
 */
export class SetuSandboxProvider implements AAProvider {
  readonly name = 'setu';

  private readonly baseUrl: string;
  private readonly authUrl: string;
  private readonly authMode: 'oauth' | 'headers';
  private readonly clientId: string;
  private readonly clientSecret: string;
  private readonly productInstanceId: string;
  private readonly webhookSecret: string;
  private readonly privateKey: string;
  private readonly fetchFn: typeof fetch;
  private readonly urlConfigError: string | null = null;

  private cachedBearerToken: string | null = null;
  private cachedTokenExpiresAtMs = 0;

  constructor(config: SetuSandboxConfig = {}) {
    const rawBaseUrl = (config.baseUrl ?? process.env.SETU_AA_BASE_URL ?? '').trim();
    const rawAuthUrl = (config.authUrl ?? process.env.SETU_AUTH_URL ?? '').trim();

    if (config.baseUrl !== undefined) {
      this.baseUrl = assertAllowedSetuOrigin(rawBaseUrl || DEFAULT_SETU_SANDBOX_BASE_URL);
    } else {
      try {
        this.baseUrl = assertAllowedSetuOrigin(rawBaseUrl || DEFAULT_SETU_SANDBOX_BASE_URL);
      } catch (err: any) {
        this.baseUrl = DEFAULT_SETU_SANDBOX_BASE_URL;
        this.urlConfigError = err?.message || 'Invalid SETU_AA_BASE_URL configuration.';
      }
    }

    if (config.authUrl !== undefined) {
      this.authUrl = assertAllowedSetuOrigin(rawAuthUrl || DEFAULT_SETU_AUTH_URL);
    } else {
      try {
        this.authUrl = assertAllowedSetuOrigin(rawAuthUrl || DEFAULT_SETU_AUTH_URL);
      } catch (err: any) {
        this.authUrl = DEFAULT_SETU_AUTH_URL;
        this.urlConfigError = this.urlConfigError || err?.message || 'Invalid SETU_AUTH_URL configuration.';
      }
    }

    const modeRaw = (config.authMode ?? process.env.SETU_AUTH_MODE ?? 'oauth').toLowerCase();
    this.authMode = modeRaw === 'headers' ? 'headers' : 'oauth';
    this.clientId = (config.clientId ?? process.env.SETU_CLIENT_ID ?? '').trim();
    this.clientSecret = (config.clientSecret ?? process.env.SETU_CLIENT_SECRET ?? '').trim();
    this.productInstanceId = (
      config.productInstanceId ??
      process.env.SETU_PRODUCT_INSTANCE_ID ??
      ''
    ).trim();
    this.webhookSecret = (config.webhookSecret ?? process.env.SETU_WEBHOOK_SECRET ?? '').trim();
    this.privateKey = (config.privateKey ?? process.env.AA_PRIVATE_KEY ?? '').trim();
    this.fetchFn = config.fetchImpl || fetch;
  }

  getConfigStatus(): AAProviderConfigStatus {
    const missingEnvVars: string[] = [];
    if (!this.clientId) missingEnvVars.push('SETU_CLIENT_ID');
    if (!this.clientSecret) missingEnvVars.push('SETU_CLIENT_SECRET');
    if (!this.productInstanceId) missingEnvVars.push('SETU_PRODUCT_INSTANCE_ID');

    return {
      provider: this.name,
      configured: missingEnvVars.length === 0 && !this.urlConfigError,
      environment: this.baseUrl.includes('sandbox') || this.baseUrl.includes('uat') ? 'sandbox' : 'production',
      missingEnvVars,
    };
  }

  private assertConfigured(): void {
    if (this.urlConfigError) {
      throw new Error(this.urlConfigError);
    }
    const status = this.getConfigStatus();
    if (!status.configured) {
      throw new Error(
        `Setu AA sandbox credentials are not configured on the server (${status.missingEnvVars.join(', ')}).`
      );
    }
  }

  private async getAuthHeaders(): Promise<Record<string, string>> {
    this.assertConfigured();
    const baseHeaders: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'x-product-instance-id': this.productInstanceId,
    };

    if (this.authMode === 'headers') {
      return {
        ...baseHeaders,
        'x-client-id': this.clientId,
        'x-client-secret': this.clientSecret,
      };
    }

    const now = Date.now();
    if (this.cachedBearerToken && now < this.cachedTokenExpiresAtMs - 60_000) {
      return {
        ...baseHeaders,
        Authorization: `Bearer ${this.cachedBearerToken}`,
      };
    }

    const authRes = await this.fetchFn(this.authUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        clientID: this.clientId,
        secret: this.clientSecret,
        grant_type: 'client_credentials',
      }),
    });

    const authBody = await authRes.json().catch(() => ({}));
    if (!authRes.ok || typeof authBody?.access_token !== 'string' || !authBody.access_token) {
      throw new Error(
        sanitizeText(authBody?.message || authBody?.error?.message, 180) ||
          `Setu OAuth token exchange failed (HTTP ${authRes.status}).`
      );
    }

    const expiresInSec = Number(authBody.expires_in) > 60 ? Number(authBody.expires_in) : 900;
    this.cachedBearerToken = authBody.access_token;
    this.cachedTokenExpiresAtMs = now + expiresInSec * 1000;

    return {
      ...baseHeaders,
      Authorization: `Bearer ${this.cachedBearerToken}`,
    };
  }

  async createConsent(input: CreateConsentInput): Promise<CreateConsentResult> {
    const headers = await this.getAuthHeaders();
    const fiTypes: AAFIType[] =
      Array.isArray(input.fiTypes) && input.fiTypes.length > 0 ? input.fiTypes : ['DEPOSIT'];
    const purposeCode = sanitizeText(input.purposeCode || '102', 12) || '102';
    const purposeText =
      sanitizeText(input.purposeText, 120) ||
      REBIT_PURPOSE_DEFAULTS[purposeCode] ||
      REBIT_PURPOSE_DEFAULTS['102'];

    const fetchType: AAFetchType = input.fetchType === 'ONETIME' ? 'ONETIME' : 'PERIODIC';
    const frequency: AAFrequency =
      fetchType === 'ONETIME'
        ? { unit: 'ONCE', value: 1 }
        : {
            unit:
              input.frequency?.unit === 'HOUR' ||
              input.frequency?.unit === 'DAY' ||
              input.frequency?.unit === 'MONTH' ||
              input.frequency?.unit === 'YEAR'
                ? input.frequency.unit
                : 'MONTH',
            value: Math.max(1, Math.min(365, Math.round(Number(input.frequency?.value) || 1))),
          };

    const payload: Record<string, unknown> = {
      consentDuration: {
        unit: input.consentDuration.unit,
        value: String(input.consentDuration.value),
      },
      vua: input.vua,
      dataRange: {
        from: input.dataRange.from,
        to: input.dataRange.to,
      },
      context: [],
      fetchType,
      purpose: {
        code: purposeCode,
        refUri: `https://api.rebit.org.in/aa/purpose/${encodeURIComponent(purposeCode)}.xml`,
        text: purposeText,
        Category: { type: 'Personal Finance' },
      },
      consentTypes: ['TRANSACTIONS', 'PROFILE', 'SUMMARY'],
      fiTypes,
    };

    if (fetchType === 'PERIODIC') {
      payload.frequency = {
        unit: frequency.unit,
        value: frequency.value,
      };
    }

    if (input.redirectUrl) {
      payload.redirectUrl = input.redirectUrl;
    }

    const response = await this.fetchFn(`${this.baseUrl}/v2/consents`, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok || typeof data?.id !== 'string') {
      throw new Error(
        sanitizeText(data?.errorMsg || data?.message || data?.error?.message, 200) ||
          `Setu createConsent failed (HTTP ${response.status}).`
      );
    }

    return {
      consentId: String(data.id),
      status: normalizeConsentStatus(data.status),
      consentUrl: typeof data.url === 'string' ? data.url : '',
      vua: sanitizeText(data?.detail?.vua || input.vua, 100),
      fiTypes,
      dataRange: {
        from: input.dataRange.from,
        to: input.dataRange.to,
      },
      consentDuration: input.consentDuration,
      purposeCode,
      purposeText,
      fetchType,
      frequency,
      traceId: typeof data.traceId === 'string' ? data.traceId : undefined,
    };
  }

  async getConsentStatus(consentId: string): Promise<ConsentStatusResult> {
    const headers = await this.getAuthHeaders();
    const response = await this.fetchFn(
      `${this.baseUrl}/v2/consents/${encodeURIComponent(consentId)}`,
      {
        method: 'GET',
        headers,
      }
    );

    const data = await response.json().catch(() => ({}));
    if (!response.ok || typeof data?.id !== 'string') {
      throw new Error(
        sanitizeText(data?.errorMsg || data?.message, 200) ||
          `Setu getConsentStatus failed (HTTP ${response.status}).`
      );
    }

    const detail = data?.detail && typeof data.detail === 'object' ? data.detail : {};
    const remoteFetchType =
      String(detail.fetchType || '').toUpperCase() === 'ONETIME'
        ? ('ONETIME' as const)
        : String(detail.fetchType || '').toUpperCase() === 'PERIODIC'
        ? ('PERIODIC' as const)
        : undefined;

    const remoteFreqUnit = String(detail?.frequency?.unit || '').toUpperCase();
    const remoteFreqValue = Number(detail?.frequency?.value);
    const frequency: AAFrequency | undefined =
      remoteFetchType === 'ONETIME'
        ? { unit: 'ONCE', value: 1 }
        : (remoteFreqUnit === 'HOUR' ||
            remoteFreqUnit === 'DAY' ||
            remoteFreqUnit === 'MONTH' ||
            remoteFreqUnit === 'YEAR') &&
          Number.isFinite(remoteFreqValue) &&
          remoteFreqValue > 0
        ? { unit: remoteFreqUnit, value: remoteFreqValue }
        : undefined;

    return {
      consentId: String(data.id),
      status: normalizeConsentStatus(data.status),
      consentUrl: typeof data.url === 'string' ? data.url : undefined,
      vua: typeof detail?.vua === 'string' ? sanitizeText(detail.vua, 100) : undefined,
      fiTypes: Array.isArray(detail?.fiTypes) ? (detail.fiTypes as AAFIType[]) : undefined,
      expiresAt: typeof detail?.consentExpiry === 'string' ? detail.consentExpiry : undefined,
      purposeCode:
        typeof detail?.purpose?.code === 'string'
          ? sanitizeText(detail.purpose.code, 12)
          : undefined,
      purposeText:
        typeof detail?.purpose?.text === 'string'
          ? sanitizeText(detail.purpose.text, 120)
          : undefined,
      fetchType: remoteFetchType,
      frequency,
      statusReason:
        sanitizeText(data?.errorMsg || detail?.reason || detail?.rejectionReason, 180) ||
        undefined,
      traceId: typeof data.traceId === 'string' ? data.traceId : undefined,
    };
  }

  async fetchData(input: FetchDataInput): Promise<FetchDataResult> {
    const headers = await this.getAuthHeaders();

    let sessionId = input.sessionId ? String(input.sessionId).trim() : '';
    let initialStatus: AASessionStatus = 'PENDING';
    let sessionData: any = null;

    if (!sessionId) {
      const createSessionRes = await this.fetchFn(`${this.baseUrl}/v2/sessions`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          consentId: input.consentId,
          dataRange: {
            from: input.dataRange.from,
            to: input.dataRange.to,
          },
          format: 'json',
        }),
      });

      const created = await createSessionRes.json().catch(() => ({}));
      if (!createSessionRes.ok || typeof created?.id !== 'string') {
        throw new Error(
          sanitizeText(created?.errorMsg || created?.message, 200) ||
            `Setu createSession failed (HTTP ${createSessionRes.status}).`
        );
      }

      sessionId = String(created.id);
      initialStatus = normalizeSessionStatus(created.status);
      sessionData = created;
    }

    // Retrieve FI data payload for the session (unless POST already returned completed payload)
    if (!Array.isArray(sessionData?.payload)) {
      const fetchSessionRes = await this.fetchFn(
        `${this.baseUrl}/v2/sessions/${encodeURIComponent(sessionId)}`,
        {
          method: 'GET',
          headers,
        }
      );

      const fetched = await fetchSessionRes.json().catch(() => ({}));
      if (!fetchSessionRes.ok) {
        throw new Error(
          sanitizeText(fetched?.errorMsg || fetched?.message, 200) ||
            `Setu fetchSession failed (HTTP ${fetchSessionRes.status}).`
        );
      }
      sessionData = fetched;
      initialStatus = normalizeSessionStatus(fetched.status);
    }

    const { transactions, accountsCount } = this.parseSetuPayload(
      sessionData?.payload,
      sessionId
    );

    return {
      sessionId,
      consentId: input.consentId,
      status: initialStatus,
      transactions,
      rawAccountsCount: accountsCount,
      traceId: typeof sessionData?.traceId === 'string' ? sessionData.traceId : undefined,
    };
  }

  async revokeConsent(consentId: string, reason = 'User disconnected account in BudgetPal'): Promise<RevokeConsentResult> {
    const headers = await this.getAuthHeaders();

    const response = await this.fetchFn(
      `${this.baseUrl}/v2/consents/${encodeURIComponent(consentId)}`,
      {
        method: 'DELETE',
        headers,
        body: JSON.stringify({ reason: sanitizeText(reason, 140) }),
      }
    );

    if (response.ok) {
      const data = await response.json().catch(() => ({}));
      return {
        consentId,
        status: normalizeConsentStatus(data?.status || 'REVOKED'),
        revokedAtFiu: true,
        requiresUserActionInAAApp: false,
        message: 'Consent deleted and disconnected.',
      };
    }

    // Under RBI AA guidelines, once a consent is ACTIVE, revocation is performed in the user's AA Consent Manager app.
    if (response.status === 400 || response.status === 403 || response.status === 405) {
      return {
        consentId,
        status: 'REVOKE_REQUESTED',
        revokedAtFiu: false,
        requiresUserActionInAAApp: true,
        message:
          'Active AA consents must be revoked in your Account Aggregator app (e.g. OneMoney, Finvu, or Anumati). Syncs from this consent have been paused in BudgetPal.',
      };
    }

    const errData = await response.json().catch(() => ({}));
    throw new Error(
      sanitizeText(errData?.errorMsg || errData?.message, 200) ||
        `Setu revokeConsent failed (HTTP ${response.status}).`
    );
  }

  verifyWebhookSignature(rawBody: string, signatureHeader: string): boolean {
    if (!this.webhookSecret || !signatureHeader) {
      return false;
    }
    const expected = crypto
      .createHmac('sha256', this.webhookSecret)
      .update(rawBody, 'utf8')
      .digest('hex');

    const normalizedSig = signatureHeader.trim().replace(/^sha256=/i, '');
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(normalizedSig, 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }

  private parseSetuPayload(
    payload: unknown,
    sessionId: string
  ): { transactions: AANormalizedTransaction[]; accountsCount: number } {
    if (!Array.isArray(payload)) {
      return { transactions: [], accountsCount: 0 };
    }

    const transactions: AANormalizedTransaction[] = [];
    let accountsCount = 0;

    for (const fipEntry of payload) {
      const fipName = sanitizeText(fipEntry?.fipName || fipEntry?.fipId, 60) || 'Bank Account';
      const fiDataItems = Array.isArray(fipEntry?.data) ? fipEntry.data : [fipEntry];

      for (const item of fiDataItems) {
        const accountObj =
          item?.decryptedFI?.account || item?.decryptedFI || item?.account || item;
        if (!accountObj || typeof accountObj !== 'object') continue;

        const maskedAccount = maskAccountNumber(
          accountObj?.maskedAccNumber || item?.maskedAccNumber || item?.linkRefNumber
        );

        const rawTxList = Array.isArray(accountObj?.transactions?.transaction)
          ? accountObj.transactions.transaction
          : Array.isArray(accountObj?.transactions)
          ? accountObj.transactions
          : [];

        if (rawTxList.length > 0 || accountObj?.summary || accountObj?.maskedAccNumber) {
          accountsCount += 1;
        }

        for (let idx = 0; idx < rawTxList.length; idx++) {
          const rawTx = rawTxList[idx];
          if (!rawTx || typeof rawTx !== 'object') continue;

          const amount = Math.abs(Number(rawTx.amount));
          if (!Number.isFinite(amount) || amount <= 0) continue;

          const rawType = String(rawTx.type || '').trim().toUpperCase();
          const narration = sanitizeText(
            rawTx.narration || rawTx.description || rawTx.merchant || 'Bank Transaction',
            120
          );

          let txType: 'expense' | 'income' | 'transfer' =
            rawType === 'CREDIT' || rawType === 'CR' ? 'income' : 'expense';
          if (rawType === 'TRANSFER' || narration.toLowerCase().includes('self transfer')) {
            txType = 'transfer';
          }

          const rawDate = String(
            rawTx.transactionTimestamp || rawTx.valueDate || rawTx.date || new Date().toISOString()
          );
          const date = /^\d{4}-\d{2}-\d{2}/.test(rawDate)
            ? rawDate.slice(0, 10)
            : new Date().toISOString().slice(0, 10);

          const externalTxnId = sanitizeText(
            rawTx.txnId || rawTx.txnid || `${sessionId}-${maskedAccount || 'acc'}-${date}-${idx}`,
            100
          );

          const paymentMethod = mapModeToPaymentMethod(rawTx.mode, narration);
          const category = inferCategoryFromNarration(narration, txType);

          transactions.push({
            externalTxnId,
            date,
            title: narration || 'Account Aggregator Entry',
            amountINR: Math.round(amount * 100) / 100,
            type: txType,
            category,
            paymentMethod,
            fipName,
            maskedAccount,
          });
        }
      }
    }

    return { transactions, accountsCount };
  }
}

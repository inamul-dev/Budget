export type AAFIType =
  | 'DEPOSIT'
  | 'TERM_DEPOSIT'
  | 'RECURRING_DEPOSIT'
  | 'MUTUAL_FUNDS'
  | 'EQUITIES';

export type AAFetchType = 'PERIODIC' | 'ONETIME';
export type AAFrequencyUnit = 'HOUR' | 'DAY' | 'MONTH' | 'YEAR' | 'ONCE';

export interface AAFrequency {
  unit: AAFrequencyUnit;
  value: number;
}

export type AAConsentStatus =
  | 'PENDING'
  | 'ACTIVE'
  | 'REJECTED'
  | 'REVOKED'
  | 'REVOKE_REQUESTED'
  | 'EXPIRED'
  | 'PAUSED';

export type AASessionStatus = 'PENDING' | 'COMPLETED' | 'PARTIAL' | 'EXPIRED' | 'FAILED';

export interface CreateConsentInput {
  vua: string;
  dataRange: {
    from: string; // ISO 8601 UTC timestamp
    to: string; // ISO 8601 UTC timestamp
  };
  consentDuration: {
    unit: 'DAY' | 'MONTH' | 'YEAR';
    value: number;
  };
  fiTypes?: AAFIType[];
  redirectUrl?: string;
  purposeCode?: string;
  purposeText?: string;
  fetchType?: AAFetchType;
  frequency?: AAFrequency;
}

export interface CreateConsentResult {
  consentId: string;
  status: AAConsentStatus;
  consentUrl: string;
  vua: string;
  fiTypes: AAFIType[];
  dataRange: {
    from: string;
    to: string;
  };
  consentDuration: {
    unit: 'DAY' | 'MONTH' | 'YEAR';
    value: number;
  };
  purposeCode: string;
  purposeText: string;
  fetchType: AAFetchType;
  frequency: AAFrequency;
  traceId?: string;
}

export interface ConsentStatusResult {
  consentId: string;
  status: AAConsentStatus;
  consentUrl?: string;
  vua?: string;
  fiTypes?: AAFIType[];
  expiresAt?: string;
  purposeCode?: string;
  purposeText?: string;
  fetchType?: AAFetchType;
  frequency?: AAFrequency;
  statusReason?: string;
  traceId?: string;
}

export interface FetchDataInput {
  consentId: string;
  sessionId?: string;
  dataRange: {
    from: string;
    to: string;
  };
}

export interface AANormalizedTransaction {
  externalTxnId: string;
  date: string; // YYYY-MM-DD
  title: string;
  amountINR: number;
  type: 'expense' | 'income' | 'transfer';
  category: string;
  paymentMethod:
    | 'UPI'
    | 'Credit Card'
    | 'Debit Card'
    | 'Net Banking'
    | 'Cash'
    | 'Bank Transfer'
    | 'Auto-Debit';
  fipName?: string;
  maskedAccount?: string;
}

export interface FetchDataResult {
  sessionId: string;
  consentId: string;
  status: AASessionStatus;
  transactions: AANormalizedTransaction[];
  rawAccountsCount: number;
  traceId?: string;
}

export interface RevokeConsentResult {
  consentId: string;
  status: AAConsentStatus;
  revokedAtFiu: boolean;
  requiresUserActionInAAApp: boolean;
  message: string;
}

export interface AAProviderConfigStatus {
  provider: string;
  configured: boolean;
  environment: 'sandbox' | 'production';
  missingEnvVars: string[];
}

export interface AAProvider {
  readonly name: string;
  getConfigStatus(): AAProviderConfigStatus;
  createConsent(input: CreateConsentInput): Promise<CreateConsentResult>;
  getConsentStatus(consentId: string): Promise<ConsentStatusResult>;
  fetchData(input: FetchDataInput): Promise<FetchDataResult>;
  revokeConsent(consentId: string, reason?: string): Promise<RevokeConsentResult>;
  verifyWebhookSignature?(rawBody: string, signatureHeader: string): boolean;
}

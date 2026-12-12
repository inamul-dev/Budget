import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db } from '../firebase';
import { AuthUser, Transaction } from '../types';
import { AAConsentRecord } from './aaClient';
import { sanitizePlainText } from './sanitize';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth?.currentUser?.uid ?? null,
      email: auth?.currentUser?.email ?? null,
      emailVerified: auth?.currentUser?.emailVerified ?? null,
      isAnonymous: auth?.currentUser?.isAnonymous ?? null,
      tenantId: auth?.currentUser?.tenantId ?? null,
      providerInfo:
        auth?.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  throw new Error(JSON.stringify(errInfo));
}

function canWriteFirestore(userId: string): boolean {
  const active = auth?.currentUser;
  if (!db || !active) return false;
  if (active.uid !== userId) return false;
  return Boolean(active.emailVerified);
}

export async function syncUserProfileToFirestore(user: AuthUser): Promise<void> {
  if (!db || !canWriteFirestore(user.id)) return;
  const path = `users/${user.id}`;
  const docRef = doc(db, 'users', user.id);

  try {
    const existing = await getDoc(docRef);
    const displayName = sanitizePlainText(user.name, 80) || 'BudgetPal User';
    const currencyPreference = user.currencyPreference === 'USD' ? 'USD' : 'INR';
    const payload: Record<string, unknown> = {
      userId: user.id,
      displayName,
      currencyPreference,
      updatedAt: serverTimestamp(),
    };

    if (typeof user.monthlyIncome === 'number' && Number.isFinite(user.monthlyIncome) && user.monthlyIncome >= 0) {
      payload.monthlyIncome = Math.min(1_000_000_000, user.monthlyIncome);
    }

    if (!existing.exists()) {
      payload.createdAt = serverTimestamp();
    }

    await setDoc(docRef, payload, { merge: existing.exists() });
  } catch (error) {
    handleFirestoreError(error, existingErrorOp(error), path);
  }
}

export async function syncAAConsentToFirestore(
  userId: string,
  consent: AAConsentRecord
): Promise<void> {
  if (!db || !canWriteFirestore(userId)) return;
  const safeConsentId = consent.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  if (!safeConsentId) return;

  const path = `users/${userId}/consents/${safeConsentId}`;
  const docRef = doc(db, 'users', userId, 'consents', safeConsentId);

  try {
    const existing = await getDoc(docRef);
    if (!existing.exists()) {
      await setDoc(docRef, {
        consentId: safeConsentId,
        userId,
        provider: 'setu',
        vua: sanitizePlainText(consent.vua, 100),
        status: consent.status,
        fiTypes: consent.fiTypes.slice(0, 5),
        dataRangeFrom: consent.dataRangeFrom.slice(0, 64),
        dataRangeTo: consent.dataRangeTo.slice(0, 64),
        purposeCode: sanitizePlainText(consent.purposeCode || '102', 12) || '102',
        purposeText:
          sanitizePlainText(consent.purposeText || '', 120) ||
          'Customer spending patterns, budget or other reportings',
        fetchType: consent.fetchType === 'ONETIME' ? 'ONETIME' : 'PERIODIC',
        frequencyUnit: consent.frequencyUnit || 'MONTH',
        frequencyValue: Math.max(1, Math.min(365, Math.round(Number(consent.frequencyValue) || 1))),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(
        docRef,
        {
          status: consent.status,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncTransactionsToFirestore(
  userId: string,
  transactions: Transaction[],
  consentId?: string
): Promise<void> {
  if (!db || !canWriteFirestore(userId)) return;
  const safeConsentId = consentId
    ? consentId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128)
    : undefined;

  for (const tx of transactions.slice(0, 50)) {
    const safeTxId = tx.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
    if (!safeTxId) continue;
    const path = `users/${userId}/transactions/${safeTxId}`;
    const docRef = doc(db, 'users', userId, 'transactions', safeTxId);

    try {
      const amount = Number(tx.originalAmount ?? tx.amountINR ?? tx.amount);
      if (!Number.isFinite(amount) || amount <= 0) continue;

      const payload: Record<string, unknown> = {
        txId: safeTxId,
        userId,
        title: sanitizePlainText(tx.title, 120) || 'Transaction',
        originalAmount: Math.min(1_000_000_000, amount),
        originalCurrency: tx.originalCurrency === 'USD' ? 'USD' : 'INR',
        type: tx.type,
        category: sanitizePlainText(tx.category, 60) || 'Other',
        date: /^\d{4}-\d{2}-\d{2}$/.test(tx.date)
          ? tx.date
          : new Date().toISOString().slice(0, 10),
        source: tx.source,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (safeConsentId) {
        payload.consentId = safeConsentId;
      }

      await setDoc(docRef, payload, { merge: false });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }
}

function existingErrorOp(error: unknown): OperationType {
  if (error instanceof Error && error.message.includes('get')) {
    return OperationType.GET;
  }
  return OperationType.WRITE;
}

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import {
  clearAllUserSessionData,
  clearDemoWorkspaceAndMigration,
  clearUserWorkspaceVault,
  DEMO_MIGRATION_PENDING_KEY,
  DEMO_WORKSPACE_KEY,
  endUserSessionOnly,
  getInMemoryAccessToken,
  getUserVaultKey,
  hasPendingDemoMigration,
  loadDemoWorkspaceSnapshot,
  loadStoredAuthUser,
  loadUserWorkspaceVault,
  migrateVaultToNewEmail,
  parseAndSanitizeBackupVault,
  persistAuthUserSession,
  resolveRouteView,
  saveDemoWorkspaceSnapshot,
  saveUserWorkspaceVault,
  setInMemoryAccessToken,
  StorageLike,
  USER_SCOPED_STORAGE_KEYS,
  USER_STORAGE_KEY,
} from './authSession.ts';
import { evaluatePassword, isCommonBreachedPassword } from './passwordValidation.ts';
import { sanitizeCsvCell, sanitizePlainText } from './sanitize.ts';
import { buildSummarizedAIDataset } from './aiSummary.ts';
import { CategoryLimit, Transaction } from '../types.ts';
import { createAuthRouter, DecodedFirebaseClaims } from '../../server/auth.ts';

class MemoryStorage implements StorageLike {
  private map = new Map<string, string>();

  get length(): number {
    return this.map.size;
  }

  key(index: number): string | null {
    return Array.from(this.map.keys())[index] ?? null;
  }

  getItem(key: string): string | null {
    return this.map.has(key) ? this.map.get(key)! : null;
  }

  setItem(key: string, value: string): void {
    this.map.set(key, String(value));
  }

  removeItem(key: string): void {
    this.map.delete(key);
  }

  clear(): void {
    this.map.clear();
  }
}

async function startTestAuthServer(
  verifyFirebaseToken?: (idToken: string) => Promise<DecodedFirebaseClaims>
) {
  const app = express();
  app.use(express.json());
  app.use(
    '/api/auth',
    createAuthRouter({
      verifyFirebaseToken:
        verifyFirebaseToken ||
        (async (idToken: string) => {
          if (idToken === 'valid-google-id-token-alice-12345') {
            return {
              uid: 'google-uid-alice',
              email: 'alice.verified@gmail.com',
              emailVerified: true,
              name: 'Alice Verified',
              picture: 'https://lh3.googleusercontent.com/a/alice-avatar',
              signInProvider: 'google.com',
            };
          }
          if (idToken === 'valid-email-id-token-bob-123456') {
            return {
              uid: 'email-uid-bob',
              email: 'bob.password@example.com',
              emailVerified: false,
              name: 'Bob Password',
              signInProvider: 'password',
            };
          }
          throw new Error('Invalid Firebase ID token');
        }),
    })
  );

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

test('Password validation enforces min 10 chars, zxcvbn feedback, and common breached check without forced char classes', () => {
  // Shorter than 10 chars fails submit
  const tooShort = evaluatePassword('Abc!12345');
  assert.equal(tooShort.minLengthMet, false);
  assert.equal(tooShort.canSubmit, false);

  // Common breached password >= 10 chars is blocked
  assert.equal(isCommonBreachedPassword('password123'), true);
  assert.equal(isCommonBreachedPassword('Password123!'), true);
  const breached = evaluatePassword('Password123!');
  assert.equal(breached.isBreached, true);
  assert.equal(breached.canSubmit, false);

  // All-lowercase 16-char passphrase succeeds without forced uppercase, numbers, or symbols
  const lowercasePassphrase = evaluatePassword('correct horse battery staple');
  assert.equal(lowercasePassphrase.minLengthMet, true);
  assert.equal(lowercasePassphrase.isBreached, false);
  assert.equal(lowercasePassphrase.canSubmit, true);
  assert.ok(lowercasePassphrase.score >= 3);

  // Weak 10-char password gets live warning/suggestion without blocking non-breached submit
  const repeatTen = evaluatePassword('aaaaaaaaaa');
  assert.equal(repeatTen.minLengthMet, true);
  assert.equal(repeatTen.canSubmit, true);
  assert.equal(repeatTen.score, 0);
  assert.ok(repeatTen.suggestions.length > 0 || repeatTen.warning.length > 0);
});

test('Sign-out ends session cleanly without storing raw tokens in localStorage, and Back never shows dashboard', () => {
  const localStore = new MemoryStorage();
  const sessionStore = new MemoryStorage();

  const userA = persistAuthUserSession(
    {
      id: 'user-alice',
      name: 'Alice',
      email: 'alice@example.com',
      provider: 'email',
      bio: 'Alice financial goal',
    },
    true,
    localStore,
    sessionStore,
    'verified-firebase-id-token-alice-123456'
  );

  // Raw ID tokens are kept strictly in JS memory, NEVER written to localStorage or sessionStorage
  assert.equal(localStore.getItem('budgetpal_session_token'), null);
  assert.equal(sessionStore.getItem('budgetpal_session_token'), null);
  assert.equal(getInMemoryAccessToken(), 'verified-firebase-id-token-alice-123456');

  // Save Alice's workspace into her isolated vault
  saveUserWorkspaceVault(
    userA,
    {
      currency: 'INR',
      transactions: [
        {
          id: 'tx-1',
          title: 'Rent',
          amount: 15000,
          originalAmount: 15000,
          originalCurrency: 'INR',
          amountINR: 15000,
          amountUSD: 176.47,
          category: 'Housing & Rent',
          type: 'expense',
          date: '2026-11-01',
          source: 'manual',
        },
      ],
      categoryLimits: [],
      lifeBaseline: { incomeINR: 0, incomeUSD: 0, expenseINR: 0, expenseUSD: 0 },
      lifeMilestones: [],
      resetFlags: { monthly: false, yearly: false, life: false },
    },
    localStore
  );
  localStore.setItem('budgetpal_cookie_consent', 'essential');
  sessionStore.setItem('temp_auth_token', 'secret-session-token');

  assert.equal(resolveRouteView('/monthly', userA), 'dashboard');

  // Execute Session-Only Sign-Out cleanup
  endUserSessionOnly(localStore, sessionStore);

  for (const key of USER_SCOPED_STORAGE_KEYS) {
    assert.equal(localStore.getItem(key), null, `Expected localStorage key ${key} to be cleared`);
    assert.equal(sessionStore.getItem(key), null, `Expected sessionStorage key ${key} to be cleared`);
  }
  assert.equal(getInMemoryAccessToken(), null);
  assert.equal(sessionStore.getItem('temp_auth_token'), null);
  assert.equal(localStore.getItem('budgetpal_cookie_consent'), 'essential');

  // Alice's per-account vault remains preserved across sign-out
  const vaultKeyA = getUserVaultKey(userA)!;
  assert.ok(localStore.getItem(vaultKeyA));
  assert.equal(loadUserWorkspaceVault(userA, localStore)?.transactions[0].title, 'Rent');

  // Back navigation after sign-out resolves to login
  const postSignOutUser = loadStoredAuthUser(localStore, sessionStore);
  assert.equal(postSignOutUser, null);
  assert.equal(resolveRouteView('/', postSignOutUser), 'login');
  assert.equal(resolveRouteView('/monthly', postSignOutUser), 'login');
  assert.equal(resolveRouteView('/yearly', postSignOutUser), 'login');
  assert.equal(resolveRouteView('/life', postSignOutUser), 'login');

  // Public legal routes remain reachable when signed out
  assert.equal(resolveRouteView('/privacy', postSignOutUser), 'privacy');
  assert.equal(resolveRouteView('/terms', postSignOutUser), 'terms');

  // Explicit Clear Data removes Alice's vault permanently
  clearUserWorkspaceVault(userA, localStore);
  assert.equal(localStore.getItem(vaultKeyA), null);
  assert.equal(loadUserWorkspaceVault(userA, localStore), null);
});

test('Demo snapshot preserves pending migration across Sign-Up handoff and vault migrates on email change', () => {
  const localStore = new MemoryStorage();
  const sessionStore = new MemoryStorage();

  // Save demo workspace snapshot
  saveDemoWorkspaceSnapshot(
    {
      currency: 'USD',
      transactions: [
        {
          id: 'demo-tx-1',
          title: 'Demo Coffee',
          amount: 12,
          originalAmount: 12,
          originalCurrency: 'USD',
          amountINR: 1020,
          amountUSD: 12,
          category: 'Food & Dining',
          type: 'expense',
          date: '2026-11-10',
          source: 'manual',
        },
      ],
      categoryLimits: [],
      lifeBaseline: { incomeINR: 0, incomeUSD: 0, expenseINR: 0, expenseUSD: 0 },
      lifeMilestones: [],
      resetFlags: { monthly: false, yearly: false, life: false },
    },
    localStore
  );
  assert.equal(hasPendingDemoMigration(localStore), true);

  // Ending demo session for sign-up preserves demo workspace snapshot
  endUserSessionOnly(localStore, sessionStore, { preserveDemoMigration: true });
  assert.equal(hasPendingDemoMigration(localStore), true);
  assert.equal(loadDemoWorkspaceSnapshot(localStore)?.transactions[0].title, 'Demo Coffee');
  assert.ok(localStore.getItem(DEMO_WORKSPACE_KEY));
  assert.equal(localStore.getItem(DEMO_MIGRATION_PENDING_KEY), '1');

  // Clear demo migration after importing into signed-up account
  clearDemoWorkspaceAndMigration(localStore);
  assert.equal(hasPendingDemoMigration(localStore), false);

  // Vault migrates cleanly when account email updates
  const userOld = { id: 'u-1', name: 'Sam', email: 'old@example.com', provider: 'email' as const };
  saveUserWorkspaceVault(
    userOld,
    {
      currency: 'INR',
      transactions: [],
      categoryLimits: [],
      lifeBaseline: { incomeINR: 50000, incomeUSD: 588, expenseINR: 20000, expenseUSD: 235 },
      lifeMilestones: [],
      resetFlags: { monthly: false, yearly: false, life: false },
    },
    localStore
  );
  migrateVaultToNewEmail(userOld, 'new@example.com', localStore);
  assert.equal(loadUserWorkspaceVault(userOld, localStore), null);
  assert.equal(
    loadUserWorkspaceVault({ ...userOld, email: 'new@example.com' }, localStore)?.lifeBaseline
      .incomeINR,
    50000
  );
});

test('Second user logging in on the same browser never sees the previous user vault, and forged storage is rejected', () => {
  const localStore = new MemoryStorage();
  const sessionStore = new MemoryStorage();

  const userA = persistAuthUserSession(
    {
      id: 'user-1',
      name: 'First User',
      email: 'user1@example.com',
      provider: 'email',
      bio: 'User 1 private goal',
    },
    true,
    localStore,
    sessionStore,
    'verified-firebase-id-token-user1-123456'
  );
  saveUserWorkspaceVault(
    userA,
    {
      currency: 'USD',
      transactions: [
        {
          id: 'u1-tx',
          title: 'User 1 Private Expense',
          amount: 120,
          originalAmount: 120,
          originalCurrency: 'USD',
          amountINR: 10200,
          amountUSD: 120,
          category: 'Food & Dining',
          type: 'expense',
          date: '2026-11-02',
          source: 'manual',
        },
      ],
      categoryLimits: [],
      lifeBaseline: { incomeINR: 0, incomeUSD: 0, expenseINR: 0, expenseUSD: 0 },
      lifeMilestones: [],
      resetFlags: { monthly: false, yearly: false, life: false },
    },
    localStore
  );

  // User B signs in on the same browser
  const userB = persistAuthUserSession(
    {
      id: 'user-2',
      name: 'Second User',
      email: 'user2@example.com',
      provider: 'email',
    },
    true,
    localStore,
    sessionStore,
    'verified-firebase-id-token-user2-123456'
  );

  assert.equal(loadUserWorkspaceVault(userB, localStore), null);
  assert.equal(userB.email, 'user2@example.com');
  assert.equal(userB.bio, undefined);

  const hydrated = loadStoredAuthUser(localStore, sessionStore);
  assert.equal(hydrated?.email, 'user2@example.com');
  assert.equal(getInMemoryAccessToken(), 'verified-firebase-id-token-user2-123456');

  // Forged localStorage without in-memory token is rejected
  setInMemoryAccessToken(null);
  localStore.setItem(
    USER_STORAGE_KEY,
    JSON.stringify({
      id: 'forged',
      name: 'Forged User',
      email: 'forged@example.com',
      provider: 'google',
    })
  );
  assert.equal(loadStoredAuthUser(localStore, sessionStore), null);

  clearAllUserSessionData(localStore, sessionStore);
  assert.equal(loadUserWorkspaceVault(userA, localStore), null);
});

test('Server auth verifies Firebase ID tokens statelessly and rejects missing/invalid tokens', async () => {
  const srv = await startTestAuthServer();
  try {
    // 1. Missing token fails (401)
    const missingRes = await fetch(`${srv.baseUrl}/api/auth/verify-session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Typed Name', email: 'typed@gmail.com' }),
    });
    assert.equal(missingRes.status, 401);

    // 2. Forged/invalid Firebase token fails (401)
    const invalidRes = await fetch(`${srv.baseUrl}/api/auth/verify-session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken: 'forged.jwt.token.that.is.not.valid' }),
    });
    assert.equal(invalidRes.status, 401);

    // 3. Valid Google Firebase ID token derives identity ONLY from verified token claims
    const validGoogleRes = await fetch(`${srv.baseUrl}/api/auth/verify-session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        idToken: 'valid-google-id-token-alice-12345',
        name: 'Spoofed Name',
        email: 'spoofed@evil.com',
      }),
    });
    assert.equal(validGoogleRes.status, 200);
    const validGoogleJson = await validGoogleRes.json();
    assert.equal(validGoogleJson.user.id, 'google-uid-alice');
    assert.equal(validGoogleJson.user.name, 'Alice Verified');
    assert.equal(validGoogleJson.user.email, 'alice.verified@gmail.com');
    assert.equal(validGoogleJson.user.provider, 'google');
    assert.equal(validGoogleJson.user.avatar, 'https://lh3.googleusercontent.com/a/alice-avatar');

    // 4. Valid Email Firebase ID token works on /api/auth/session Bearer check
    const emailSessionRes = await fetch(`${srv.baseUrl}/api/auth/session`, {
      headers: { Authorization: 'Bearer valid-email-id-token-bob-123456' },
    });
    assert.equal(emailSessionRes.status, 200);
    const emailSessionJson = await emailSessionRes.json();
    assert.equal(emailSessionJson.authenticated, true);
    assert.equal(emailSessionJson.user.provider, 'email');
    assert.equal(emailSessionJson.user.email, 'bob.password@example.com');
  } finally {
    await srv.close();
  }
});

test('Input sanitization strips XSS payloads and CSV formula triggers', () => {
  const dirtyNote = '<script>alert("xss")</script>Lunch javascript:alert(1) <img src=x onerror=alert(1)>';
  const cleanNote = sanitizePlainText(dirtyNote, 240);
  assert.equal(cleanNote.includes('<script>'), false);
  assert.equal(cleanNote.includes('<img'), false);
  assert.equal(cleanNote.toLowerCase().includes('javascript:'), false);
  assert.ok(cleanNote.includes('Lunch'));

  assert.equal(sanitizeCsvCell('=CMD("calc")'), '\'=CMD("calc")');
  assert.equal(sanitizeCsvCell('+1+1'), '\'+1+1');
  assert.equal(sanitizeCsvCell('@SUM(A1:A2)'), '\'@SUM(A1:A2)');

  const sanitizedVault = parseAndSanitizeBackupVault(
    JSON.stringify({
      data: {
        currency: 'USD',
        trackerData: {
          monthly: [
            {
              title: '<script>alert(1)</script>Coffee',
              notes: '<img src=x onerror=alert(1)>Note',
              amountUSD: 5,
              amountINR: 425,
              category: 'Food & Dining',
              type: 'expense',
              date: '2026-11-10',
            },
          ],
          yearly: [],
        },
      },
    }),
    [],
    { incomeINR: 0, incomeUSD: 0, expenseINR: 0, expenseUSD: 0 }
  );
  assert.equal(sanitizedVault.currency, 'USD');
  assert.equal(sanitizedVault.transactions.length, 1);
  assert.equal(sanitizedVault.transactions[0].title.includes('<script>'), false);
  assert.equal(sanitizedVault.transactions[0].notes?.includes('<img'), false);
  assert.throws(() =>
    parseAndSanitizeBackupVault('not-json', [], {
      incomeINR: 0,
      incomeUSD: 0,
      expenseINR: 0,
      expenseUSD: 0,
    })
  );
});

test('Summarized AI dataset excludes raw transactions, notes, and bank account details', () => {
  const today = new Date();
  const ym = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;

  const rawTransactions: Transaction[] = [
    {
      id: 'tx-secret-1',
      title: 'Private Clinic Visit',
      amount: 3500,
      amountINR: 3500,
      amountUSD: 41,
      category: 'Health & Medical',
      type: 'expense',
      date: `${ym}-05`,
      source: 'statement_import',
      paymentMethod: 'Debit Card',
      notes: 'Confidential patient reference 9988',
    },
    {
      id: 'tx-secret-2',
      title: 'Acme Corp Payroll',
      amount: 90000,
      amountINR: 90000,
      amountUSD: 1058,
      category: 'Salary',
      type: 'income',
      date: `${ym}-01`,
      source: 'statement_import',
      paymentMethod: 'Bank Transfer',
      notes: 'Employee #4412',
    },
  ];

  const limits: CategoryLimit[] = [
    {
      category: 'Health & Medical',
      limitINR: 3000,
      limitUSD: 35,
      color: '#10B981',
      iconName: 'HeartPulse',
      emoji: '',
    },
  ];

  const summary = buildSummarizedAIDataset({
    currency: 'INR',
    transactions: rawTransactions,
    categoryLimits: limits,
    referenceDate: today,
  });

  const serialized = JSON.stringify(summary);
  assert.equal(serialized.includes('Private Clinic Visit'), false);
  assert.equal(serialized.includes('Confidential patient reference'), false);
  assert.equal(serialized.includes('4920'), false);
  assert.equal(serialized.includes('tx-secret-1'), false);
  assert.equal(summary.monthlyIncome, 90000);
  assert.equal(summary.monthlySpent, 3500);
  assert.deepEqual(summary.exceededCategories, ['Health & Medical']);
  assert.equal(summary.categoryTotals[0].category, 'Health & Medical');
  assert.equal(summary.categoryTotals[0].spent, 3500);
});

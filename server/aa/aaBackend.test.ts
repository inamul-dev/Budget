import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import express from 'express';
import { BudgetPalDatabase } from '../db';
import { SetuSandboxProvider } from './setuProvider';
import { createAARouter } from './router';
import { DecodedFirebaseClaims } from '../auth';

function createTempJsonResponse(status: number, payload: unknown): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

test('SetuSandboxProvider: uses official v2 endpoints, caches OAuth token, normalizes ReBIT payload & masks account numbers', async () => {
  const calls: Array<{ url: string; method: string; headers: Record<string, string>; body?: any }> = [];
  let oauthCalls = 0;

  const mockFetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const method = (init?.method || 'GET').toUpperCase();
    const headers = Object.fromEntries(
      Object.entries((init?.headers || {}) as Record<string, string>)
    );
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ url, method, headers, body });

    if (url === 'https://orgservice-prod.setu.co/v1/users/login') {
      oauthCalls += 1;
      assert.equal(body.clientID, 'setu-client-id');
      assert.equal(body.secret, 'setu-client-secret');
      assert.equal(body.grant_type, 'client_credentials');
      return createTempJsonResponse(200, {
        access_token: 'mock-setu-oauth-token',
        expires_in: 900,
      });
    }

    if (url === 'https://fiu-sandbox.setu.co/v2/consents' && method === 'POST') {
      assert.equal(headers.Authorization, 'Bearer mock-setu-oauth-token');
      assert.equal(headers['x-product-instance-id'], 'prod-instance-123');
      assert.equal(body.purpose?.code, '102');
      assert.equal(body.fetchType, 'PERIODIC');
      assert.deepEqual(body.frequency, { unit: 'MONTH', value: 1 });
      assert.deepEqual(body.fiTypes, ['DEPOSIT']);
      assert.equal(body.redirectUrl, 'https://budgetpal.example/aa/callback');
      return createTempJsonResponse(201, {
        id: 'consent-uuid-001',
        status: 'PENDING',
        url: 'https://anumati.setu.co/consent/consent-uuid-001',
        detail: { vua: body.vua },
        traceId: 'trace-create-1',
      });
    }

    if (url === 'https://fiu-sandbox.setu.co/v2/consents/consent-uuid-001' && method === 'GET') {
      return createTempJsonResponse(200, {
        id: 'consent-uuid-001',
        status: 'ACTIVE',
        detail: {
          vua: '9999999999@onemoney',
          fiTypes: ['DEPOSIT'],
          consentExpiry: '2027-01-01T00:00:00Z',
        },
      });
    }

    if (url === 'https://fiu-sandbox.setu.co/v2/sessions' && method === 'POST') {
      assert.equal(body.consentId, 'consent-uuid-001');
      assert.equal(body.format, 'json');
      return createTempJsonResponse(201, {
        id: 'session-uuid-001',
        status: 'PENDING',
      });
    }

    if (url === 'https://fiu-sandbox.setu.co/v2/sessions/session-uuid-001' && method === 'GET') {
      return createTempJsonResponse(200, {
        id: 'session-uuid-001',
        status: 'COMPLETED',
        payload: [
          {
            fipName: 'HDFC Bank',
            data: [
              {
                maskedAccNumber: '50100099881234',
                decryptedFI: {
                  account: {
                    maskedAccNumber: '50100099881234',
                    transactions: {
                      transaction: [
                        {
                          txnId: 'HDFC-TX-101',
                          type: 'CREDIT',
                          mode: 'IMPS',
                          amount: '95000.00',
                          narration: 'Monthly Salary Credit <script>alert(1)</script>',
                          transactionTimestamp: '2026-12-01T09:30:00Z',
                        },
                        {
                          txnId: 'HDFC-TX-102',
                          type: 'DEBIT',
                          mode: 'UPI',
                          amount: '2450.50',
                          narration: 'UPI/BIGBASKET GROCERY',
                          valueDate: '2026-12-02',
                        },
                      ],
                    },
                  },
                },
              },
            ],
          },
        ],
      });
    }

    if (url === 'https://fiu-sandbox.setu.co/v2/consents/consent-uuid-001' && method === 'DELETE') {
      return createTempJsonResponse(405, {
        errorMsg: 'Active consents must be revoked in the user AA app.',
      });
    }

    return createTempJsonResponse(404, { message: 'Unexpected URL' });
  }) as typeof fetch;

  const provider = new SetuSandboxProvider({
    clientId: 'setu-client-id',
    clientSecret: 'setu-client-secret',
    productInstanceId: 'prod-instance-123',
    webhookSecret: 'super-secret-hmac-key',
    fetchImpl: mockFetch,
  });

  const cfg = provider.getConfigStatus();
  assert.equal(cfg.configured, true);
  assert.equal(cfg.environment, 'sandbox');
  assert.deepEqual(cfg.missingEnvVars, []);

  const created = await provider.createConsent({
    vua: '9999999999@onemoney',
    fiTypes: ['DEPOSIT'],
    purposeCode: '102',
    purposeText: 'Customer spending patterns, budget or other reportings',
    fetchType: 'PERIODIC',
    frequency: { unit: 'MONTH', value: 1 },
    dataRange: {
      from: '2025-12-02T00:00:00.000Z',
      to: '2026-12-02T00:00:00.000Z',
    },
    consentDuration: { unit: 'MONTH', value: 12 },
    redirectUrl: 'https://budgetpal.example/aa/callback',
  });
  assert.equal(created.consentId, 'consent-uuid-001');
  assert.equal(created.status, 'PENDING');
  assert.equal(created.purposeCode, '102');
  assert.equal(created.fetchType, 'PERIODIC');
  assert.deepEqual(created.frequency, { unit: 'MONTH', value: 1 });

  const status = await provider.getConsentStatus('consent-uuid-001');
  assert.equal(status.status, 'ACTIVE');

  const fetched = await provider.fetchData({
    consentId: 'consent-uuid-001',
    dataRange: {
      from: '2026-09-01T00:00:00.000Z',
      to: '2026-12-02T00:00:00.000Z',
    },
  });
  assert.equal(fetched.sessionId, 'session-uuid-001');
  assert.equal(fetched.status, 'COMPLETED');
  assert.equal(fetched.transactions.length, 2);
  assert.equal(fetched.transactions[0].type, 'income');
  assert.equal(fetched.transactions[0].category, 'Salary');
  assert.equal(fetched.transactions[0].maskedAccount, 'XXXX1234');
  assert.equal(fetched.transactions[0].title, 'Monthly Salary Credit alert(1)');
  assert.equal(fetched.transactions[1].type, 'expense');
  assert.equal(fetched.transactions[1].category, 'Groceries');
  assert.equal(fetched.transactions[1].paymentMethod, 'UPI');

  // OAuth token should have been exchanged only once across create + status + fetch
  assert.equal(oauthCalls, 1);

  const revoked = await provider.revokeConsent('consent-uuid-001');
  assert.equal(revoked.status, 'REVOKE_REQUESTED');
  assert.equal(revoked.requiresUserActionInAAApp, true);

  // Webhook HMAC signature verification
  const rawBody = JSON.stringify({ type: 'CONSENT_STATUS_UPDATE', consentId: 'consent-uuid-001' });
  const validSig = crypto
    .createHmac('sha256', 'super-secret-hmac-key')
    .update(rawBody, 'utf8')
    .digest('hex');
  assert.equal(provider.verifyWebhookSignature(rawBody, validSig), true);
  assert.equal(provider.verifyWebhookSignature(rawBody, 'bad-signature'), false);
});

test('SetuSandboxProvider: rejects insecure http or private/loopback URLs (SSRF protection)', () => {
  assert.throws(
    () => new SetuSandboxProvider({ baseUrl: 'http://fiu-sandbox.setu.co' }),
    /HTTPS/
  );
  assert.throws(
    () => new SetuSandboxProvider({ baseUrl: 'https://169.254.169.254' }),
    /blocked/
  );
  assert.throws(
    () => new SetuSandboxProvider({ authUrl: 'https://127.0.0.1/token' }),
    /blocked/
  );
});

test('SetuSandboxProvider: does not crash server startup on malformed env URLs', async () => {
  const prevBase = process.env.SETU_AA_BASE_URL;
  const prevAuth = process.env.SETU_AUTH_URL;
  process.env.SETU_AA_BASE_URL = 'not-a-valid-url';
  process.env.SETU_AUTH_URL = 'also-invalid';

  try {
    const provider = new SetuSandboxProvider({
      clientId: 'id',
      clientSecret: 'secret',
      productInstanceId: 'inst',
    });
    assert.equal(provider.getConfigStatus().configured, false);
    await assert.rejects(
      () => provider.getConsentStatus('consent-1'),
      /valid HTTPS URL/
    );
  } finally {
    if (prevBase === undefined) delete process.env.SETU_AA_BASE_URL;
    else process.env.SETU_AA_BASE_URL = prevBase;
    if (prevAuth === undefined) delete process.env.SETU_AUTH_URL;
    else process.env.SETU_AUTH_URL = prevAuth;
  }
});

test('AA Express router + SQLite: enforces auth, isolates users, deduplicates fetches, and verifies webhooks', async () => {
  const db = new BudgetPalDatabase(':memory:');
  let currentRemoteStatus: 'PENDING' | 'ACTIVE' = 'PENDING';

  const mockProvider = {
    name: 'setu',
    getConfigStatus: () => ({
      provider: 'setu',
      configured: true,
      environment: 'sandbox' as const,
      missingEnvVars: [],
    }),
    createConsent: async (input: any) => ({
      consentId: input.vua.startsWith('9876543210') ? 'consent-mobile-2' : 'consent-user-a-1',
      status: 'PENDING' as const,
      consentUrl: 'https://anumati.setu.co/consent/consent-user-a-1',
      vua: input.vua,
      fiTypes: input.fiTypes,
      dataRange: input.dataRange,
      consentDuration: input.consentDuration,
      purposeCode: input.purposeCode || '102',
      purposeText: input.purposeText || 'Customer spending patterns, budget or other reportings',
      fetchType: input.fetchType || 'PERIODIC',
      frequency: input.frequency || { unit: 'MONTH', value: 1 },
    }),
    getConsentStatus: async (consentId: string) => ({
      consentId,
      status: currentRemoteStatus,
    }),
    fetchData: async (input: any) => ({
      sessionId: 'sess-100',
      consentId: input.consentId,
      status: 'COMPLETED' as const,
      rawAccountsCount: 1,
      transactions: [
        {
          externalTxnId: 'EXT-TX-1',
          date: '2026-12-01',
          title: 'Employer Payroll',
          amountINR: 85000,
          type: 'income' as const,
          category: 'Salary',
          paymentMethod: 'Bank Transfer' as const,
          fipName: 'ICICI Bank',
          maskedAccount: 'XXXX4321',
        },
        {
          externalTxnId: 'EXT-TX-2',
          date: '2026-12-02',
          title: 'Monthly Flat Rent',
          amountINR: 22000,
          type: 'expense' as const,
          category: 'Rent',
          paymentMethod: 'Net Banking' as const,
          fipName: 'ICICI Bank',
          maskedAccount: 'XXXX4321',
        },
      ],
    }),
    revokeConsent: async (consentId: string) => ({
      consentId,
      status: 'REVOKED' as const,
      revokedAtFiu: true,
      requiresUserActionInAAApp: false,
      message: 'Consent deleted and disconnected.',
    }),
    verifyWebhookSignature: (rawBody: string, sig: string) => {
      const expected = crypto
        .createHmac('sha256', 'webhook-test-secret')
        .update(rawBody, 'utf8')
        .digest('hex');
      return sig === expected;
    },
  };

  const tokens: Record<string, DecodedFirebaseClaims> = {
    'valid-token-for-user-alpha-12345': {
      uid: 'uid-alpha',
      email: 'alpha@example.com',
      name: 'Alpha User',
      emailVerified: true,
      signInProvider: 'password',
    },
    'valid-token-for-user-beta-67890': {
      uid: 'uid-beta',
      email: 'beta@example.com',
      name: 'Beta User',
      emailVerified: true,
      signInProvider: 'google.com',
    },
  };

  const verifyMockToken = async (token: string) => {
    const found = tokens[token];
    if (!found) throw new Error('Invalid token');
    return found;
  };

  const app = express();
  app.use(
    express.json({
      verify: (req: any, _res, buf) => {
        req.rawBody = buf.toString('utf8');
      },
    })
  );
  app.use(
    '/api/aa',
    createAARouter(verifyMockToken, {
      provider: mockProvider,
      db,
      verifyFirebaseToken: verifyMockToken,
    })
  );

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}/api/aa`;

  try {
    // 1. Unauthenticated requests blocked with 401
    const unauthRes = await fetch(`${baseUrl}/consents`);
    assert.equal(unauthRes.status, 401);

    // 2. Invalid VUA rejected with 400 (note: router wraps validation inside try/catch or explicit 400)
    const badVuaRes = await fetch(`${baseUrl}/consents`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-token-for-user-alpha-12345',
      },
      body: JSON.stringify({ vua: 'not-a-vua' }),
    });
    assert.equal(badVuaRes.status, 400);

    // 3. Create consent for Alpha
    const createRes = await fetch(`${baseUrl}/consents`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-token-for-user-alpha-12345',
      },
      body: JSON.stringify({
        vua: '9999999999@onemoney',
        fiTypes: ['DEPOSIT'],
        durationMonths: 12,
      }),
    });
    assert.equal(createRes.status, 201);
    const createdJson = (await createRes.json()) as any;
    assert.equal(createdJson.consent.id, 'consent-user-a-1');
    assert.equal(createdJson.consent.status, 'PENDING');

    // 4. Cross-user isolation: Beta cannot access, fetch, or revoke Alpha's consent
    const crossGet = await fetch(`${baseUrl}/consents/consent-user-a-1`, {
      headers: { Authorization: 'Bearer valid-token-for-user-beta-67890' },
    });
    assert.equal(crossGet.status, 404);

    const crossFetch = await fetch(`${baseUrl}/consents/consent-user-a-1/fetch`, {
      method: 'POST',
      headers: { Authorization: 'Bearer valid-token-for-user-beta-67890' },
    });
    assert.equal(crossFetch.status, 404);

    // 5. Fetch blocked while consent is PENDING (409)
    const pendingFetch = await fetch(`${baseUrl}/consents/consent-user-a-1/fetch`, {
      method: 'POST',
      headers: { Authorization: 'Bearer valid-token-for-user-alpha-12345' },
    });
    assert.equal(pendingFetch.status, 409);

    // 6. Status refreshes to ACTIVE
    currentRemoteStatus = 'ACTIVE';
    const statusRes = await fetch(`${baseUrl}/consents/consent-user-a-1`, {
      headers: { Authorization: 'Bearer valid-token-for-user-alpha-12345' },
    });
    assert.equal(statusRes.status, 200);
    const statusJson = (await statusRes.json()) as any;
    assert.equal(statusJson.consent.status, 'ACTIVE');

    // 7. Fetch & store transactions -> 2 newly inserted; repeat fetch -> 0 duplicates inserted
    const firstFetchRes = await fetch(`${baseUrl}/consents/consent-user-a-1/fetch`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-token-for-user-alpha-12345',
      },
      body: JSON.stringify({}),
    });
    assert.equal(firstFetchRes.status, 200);
    const firstFetchJson = (await firstFetchRes.json()) as any;
    assert.equal(firstFetchJson.fetchedCount, 2);
    assert.equal(firstFetchJson.newlyImportedCount, 2);

    const secondFetchRes = await fetch(`${baseUrl}/consents/consent-user-a-1/fetch`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-token-for-user-alpha-12345',
      },
      body: JSON.stringify({}),
    });
    assert.equal(secondFetchRes.status, 200);
    const secondFetchJson = (await secondFetchRes.json()) as any;
    assert.equal(secondFetchJson.fetchedCount, 2);
    assert.equal(secondFetchJson.newlyImportedCount, 0);

    // 8. Webhook rejects invalid signature (401) and accepts valid HMAC signature (200)
    const webhookBody = JSON.stringify({
      type: 'CONSENT_STATUS_UPDATE',
      consentId: 'consent-user-a-1',
      status: 'PAUSED',
    });
    const badWebhook = await fetch(`${baseUrl}/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-setu-signature': 'tampered',
      },
      body: webhookBody,
    });
    assert.equal(badWebhook.status, 401);

    const validWebhookSig = crypto
      .createHmac('sha256', 'webhook-test-secret')
      .update(webhookBody, 'utf8')
      .digest('hex');
    const okWebhook = await fetch(`${baseUrl}/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-setu-signature': validWebhookSig,
      },
      body: webhookBody,
    });
    assert.equal(okWebhook.status, 200);

    const afterWebhookList = await fetch(`${baseUrl}/consents`, {
      headers: { Authorization: 'Bearer valid-token-for-user-alpha-12345' },
    });
    const afterWebhookJson = (await afterWebhookList.json()) as any;
    assert.equal(afterWebhookJson.consents[0].status, 'PAUSED');

    // 9. Mobile number input with explicit purpose & frequency + 12-month default range
    const mobileRes = await fetch(`${baseUrl}/consents`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-token-for-user-alpha-12345',
      },
      body: JSON.stringify({
        mobileNumber: '+91 9876543210',
        aaHandleDomain: 'finvu',
        purposeCode: '101',
        fetchType: 'PERIODIC',
        frequency: { unit: 'DAY', value: 7 },
        fiTypes: ['DEPOSIT'],
        durationMonths: 6,
      }),
    });
    assert.equal(mobileRes.status, 201);
    const mobileJson = (await mobileRes.json()) as any;
    assert.equal(mobileJson.consent.vua, '9876543210@finvu');
    assert.equal(mobileJson.consent.purposeCode, '101');
    assert.equal(mobileJson.consent.fetchType, 'PERIODIC');
    assert.equal(mobileJson.consent.frequencyUnit, 'DAY');
    assert.equal(mobileJson.consent.frequencyValue, 7);
    const rangeDays =
      (Date.parse(mobileJson.consent.dataRangeTo) - Date.parse(mobileJson.consent.dataRangeFrom)) /
      86400_000;
    assert.ok(rangeDays >= 364 && rangeDays <= 367, `Expected ~12-month default range, got ${rangeDays} days`);

    // Invalid mobile number rejected with 400
    const badMobileRes = await fetch(`${baseUrl}/consents`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-token-for-user-alpha-12345',
      },
      body: JSON.stringify({ mobileNumber: '12345' }),
    });
    assert.equal(badMobileRes.status, 400);

    // 10. Webhook transitions for REJECTED and EXPIRED
    for (const nextStatus of ['REJECTED', 'EXPIRED'] as const) {
      const hookPayload = JSON.stringify({
        type: 'CONSENT_STATUS_UPDATE',
        data: {
          consentId: 'consent-mobile-2',
          status: nextStatus,
          reason: nextStatus === 'REJECTED' ? 'Declined in AA app' : 'Approval window lapsed',
        },
      });
      const sig = crypto
        .createHmac('sha256', 'webhook-test-secret')
        .update(hookPayload, 'utf8')
        .digest('hex');
      const hookRes = await fetch(`${baseUrl}/webhook`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-setu-signature': sig,
        },
        body: hookPayload,
      });
      assert.equal(hookRes.status, 200);
      const updatedRecord = db.getConsentById('consent-mobile-2');
      assert.equal(updatedRecord?.status, nextStatus);
      assert.ok(updatedRecord?.lastWebhookAt);
    }

    // 11. Revoke consent
    const revokeRes = await fetch(`${baseUrl}/consents/consent-user-a-1/revoke`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-token-for-user-alpha-12345',
      },
      body: JSON.stringify({ reason: 'User test revoke' }),
    });
    assert.equal(revokeRes.status, 200);
    const revokeJson = (await revokeRes.json()) as any;
    assert.equal(revokeJson.consent.status, 'REVOKED');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('Security boundary: no server-only AA secrets or private keys are referenced in client source code', () => {
  const srcRoot = path.resolve(process.cwd(), 'src');
  const forbiddenNames = [
    'SETU_CLIENT_SECRET',
    'SETU_WEBHOOK_SECRET',
    'AA_PRIVATE_KEY',
    'VITE_SETU_',
    'VITE_AA_',
  ];

  const walk = (dir: string): string[] => {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    const files: string[] = [];
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        files.push(...walk(fullPath));
      } else if (/\.(ts|tsx|js|jsx)$/.test(entry.name)) {
        files.push(fullPath);
      }
    }
    return files;
  };

  for (const file of walk(srcRoot)) {
    const content = fs.readFileSync(file, 'utf8');
    for (const token of forbiddenNames) {
      assert.equal(
        content.includes(token),
        false,
        `Forbidden server AA token "${token}" found in client file ${file}`
      );
    }
  }
});

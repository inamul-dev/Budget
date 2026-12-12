import { expect, test } from '@playwright/test';
import { installMockFirebaseAuth } from './helpers/mockFirebaseAuth';

function uniqueEmail(prefix: string): string {
  return `${prefix}.${Date.now()}.${Math.floor(Math.random() * 10000)}@example.com`;
}

test.describe('Account Aggregator (FIU) Consent Journey', () => {
  test('real server AA endpoints enforce Bearer auth and expose unconfigured health status safely', async ({
    request,
  }) => {
    const healthRes = await request.get('/api/health');
    expect(healthRes.status()).toBe(200);
    const healthJson = await healthRes.json();
    expect(typeof healthJson.aaProvider).toBe('string');
    expect(healthJson.aaProvider.length).toBeGreaterThan(0);
    expect(typeof healthJson.aaConfigured).toBe('boolean');

    const unauthConfig = await request.get('/api/aa/config');
    expect(unauthConfig.status()).toBe(401);

    const unauthConsents = await request.get('/api/aa/consents');
    expect(unauthConsents.status()).toBe(401);

    const forgedTokenRes = await request.get('/api/aa/consents', {
      headers: { Authorization: 'Bearer header.payload.mock-signature-token' },
    });
    expect(forgedTokenRes.status()).toBe(401);
  });

  test('demo user sees offline sign-in notice in Connect your bank modal with zero 360px horizontal overflow', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await installMockFirebaseAuth(page);
    await page.goto('/');

    await page.locator('#btn-try-demo').click();
    await expect(page.locator('#btn-connect-bank')).toBeVisible();

    await page.locator('#btn-connect-bank').click();
    await expect(page.locator('#aa-connect-modal-content')).toBeVisible();
    await expect(page.locator('#aa-demo-blocked-notice')).toBeVisible();

    const hasHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(hasHorizontalOverflow).toBe(false);

    await page.locator('#btn-close-aa-modal').click();
    await expect(page.locator('#aa-connect-modal-content')).toBeHidden();
  });

  test('complete consent journey: Connect your bank -> mobile + explicit 12m params -> redirect to AA -> callback active -> fetch & sync', async ({
    page,
  }) => {
    await installMockFirebaseAuth(page);
    const email = uniqueEmail('qa.aa.journey');
    const password = 'saffron river lantern cloud';

    const consentId = 'setu-consent-qa-101';
    let currentStatus = 'PENDING';
    let storedConsents: any[] = [];
    let capturedCreateBody: any = null;

    await page.route('**/api/aa/**', async (route) => {
      const url = new URL(route.request().url());
      const method = route.request().method().toUpperCase();

      if (url.pathname === '/api/aa/config' && method === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            success: true,
            provider: 'setu',
            configured: true,
            environment: 'sandbox',
            missingEnvVars: [],
          }),
        });
        return;
      }

      if (url.pathname === '/api/aa/consents' && method === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            success: true,
            consents: storedConsents,
            sessions: [],
            transactions: [],
          }),
        });
        return;
      }

      if (url.pathname === '/api/aa/consents' && method === 'POST') {
        capturedCreateBody = route.request().postDataJSON();
        const resolvedVua = capturedCreateBody.vua
          ? capturedCreateBody.vua
          : `${capturedCreateBody.mobileNumber}@${capturedCreateBody.aaHandleDomain || 'onemoney'}`;
        const created = {
          id: consentId,
          userId: 'mock-uid',
          provider: 'setu',
          vua: resolvedVua,
          status: 'PENDING',
          fiTypes: capturedCreateBody.fiTypes || ['DEPOSIT'],
          // Redirect through a local simulated AA approval page that returns to /aa/callback
          consentUrl: `${url.origin}/mock-aa-approve?id=${consentId}`,
          dataRangeFrom: capturedCreateBody.from,
          dataRangeTo: capturedCreateBody.to,
          durationValue: capturedCreateBody.durationMonths || 12,
          durationUnit: 'MONTH',
          purposeCode: capturedCreateBody.purposeCode || '102',
          purposeText:
            capturedCreateBody.purposeText ||
            'Customer spending patterns, budget or other reportings',
          fetchType: capturedCreateBody.fetchType || 'PERIODIC',
          frequencyUnit: capturedCreateBody.frequency?.unit || 'MONTH',
          frequencyValue: capturedCreateBody.frequency?.value || 1,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        storedConsents = [created];
        currentStatus = 'PENDING';
        await route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify({ success: true, consent: created }),
        });
        return;
      }

      if (url.pathname === `/api/aa/consents/${consentId}` && method === 'GET') {
        storedConsents = storedConsents.map((c) => ({ ...c, status: currentStatus }));
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ success: true, consent: storedConsents[0] }),
        });
        return;
      }

      if (url.pathname === `/api/aa/consents/${consentId}/fetch` && method === 'POST') {
        const today = new Date().toISOString().slice(0, 10);
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            success: true,
            session: {
              id: 'setu-sess-99',
              consentId,
              userId: 'mock-uid',
              provider: 'setu',
              status: 'COMPLETED',
              dataRangeFrom: today,
              dataRangeTo: today,
              transactionsCount: 2,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            },
            fetchedCount: 2,
            newlyImportedCount: 2,
            transactions: [
              {
                id: 'aa-row-1',
                userId: 'mock-uid',
                consentId,
                sessionId: 'setu-sess-99',
                externalTxnId: 'SETU-TX-SALARY-1',
                date: today,
                title: 'AA Salary Direct Deposit',
                amountINR: 150000,
                type: 'income',
                category: 'Salary',
                paymentMethod: 'Bank Transfer',
                fipName: 'HDFC Bank',
                maskedAccount: 'XXXX7788',
              },
              {
                id: 'aa-row-2',
                userId: 'mock-uid',
                consentId,
                sessionId: 'setu-sess-99',
                externalTxnId: 'SETU-TX-GROCERY-2',
                date: today,
                title: 'AA BigBasket Order',
                amountINR: 4500,
                type: 'expense',
                category: 'Groceries',
                paymentMethod: 'UPI',
                fipName: 'HDFC Bank',
                maskedAccount: 'XXXX7788',
              },
            ],
          }),
        });
        return;
      }

      if (url.pathname === `/api/aa/consents/${consentId}/revoke` && method === 'POST') {
        storedConsents = storedConsents.map((c) => ({ ...c, status: 'REVOKED' }));
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            success: true,
            consent: storedConsents[0],
            revokedAtFiu: true,
            requiresUserActionInAAApp: false,
            message: 'Consent deleted and disconnected.',
          }),
        });
        return;
      }

      await route.continue();
    });

    // Mock external AA approval gateway screen redirecting back to /aa/callback
    await page.route('**/mock-aa-approve**', async (route) => {
      currentStatus = 'ACTIVE';
      await route.fulfill({
        status: 200,
        contentType: 'text/html',
        body: `<!doctype html><html><body>
          <h1>Mock AA Approval Screen</h1>
          <button id="aa-gateway-approve" onclick="window.location.assign('/aa/callback?id=${consentId}&status=ACTIVE')">Approve</button>
        </body></html>`,
      });
    });

    await page.goto('/');
    await page.getByRole('tab', { name: 'Sign up' }).click();
    await page.locator('#input-name').fill('Ananya AA');
    await page.locator('#input-email').fill(email);
    await page.locator('#input-password').fill(password);
    await page.locator('#btn-auth-submit').click();
    await expect(page.locator('#btn-header-profile')).toContainText('Ananya AA');
    await page.locator('#btn-onboarding-skip').click();

    // Open via prominent 'Connect your bank' button in Monthly dashboard
    await page.locator('#btn-connect-bank').click();
    await expect(page.locator('#aa-connect-modal-content')).toBeVisible();

    // Enter 10-digit mobile number & choose Finvu AA handle
    await page.locator('#input-aa-vua').fill('9876543210');
    await expect(page.locator('#select-aa-handle-domain')).toBeVisible();
    await page.locator('#select-aa-handle-domain').selectOption('finvu');
    await expect(page.locator('#aa-consent-setup-form')).toContainText('9876543210@finvu');

    // Verify 12-month default range is populated
    const fromVal = await page.locator('#input-aa-from').inputValue();
    const toVal = await page.locator('#input-aa-to').inputValue();
    const diffDays = (Date.parse(toVal) - Date.parse(fromVal)) / 86400_000;
    expect(diffDays).toBeGreaterThanOrEqual(364);

    // Submit consent creation
    await page.locator('#btn-create-aa-consent').click();

    // Verify explicit parameters sent to server
    expect(capturedCreateBody.mobileNumber).toBe('9876543210');
    expect(capturedCreateBody.aaHandleDomain).toBe('finvu');
    expect(capturedCreateBody.purposeCode).toBe('102');
    expect(capturedCreateBody.fetchType).toBe('PERIODIC');
    expect(capturedCreateBody.frequency).toEqual({ unit: 'MONTH', value: 1 });
    expect(capturedCreateBody.fiTypes).toEqual(['DEPOSIT']);
    expect(capturedCreateBody.durationMonths).toBe(12);
    expect(capturedCreateBody.redirectUrl).toContain('/aa/callback');

    // Pending outcome screen is displayed with redirect button
    await expect(page.locator('#aa-outcome-pending')).toBeVisible();
    await expect(page.locator('#btn-aa-redirect-approve')).toBeVisible();

    // Redirect user to AA approval screen & approve -> redirects back to /aa/callback
    await page.locator('#btn-aa-redirect-approve').click();
    await expect(page.locator('#aa-gateway-approve')).toBeVisible();
    await page.locator('#aa-gateway-approve').click();

    // Back in BudgetPal: session rehydrates and Active screen opens automatically
    await expect(page.locator('#aa-outcome-active')).toBeVisible();

    // Fetch & Sync Data into Monthly unified ledger
    await page.locator('#btn-aa-active-fetch').click();
    await expect(page.locator('#aa-status-banner')).toContainText('2 added to your ledger');

    await page.locator('#btn-close-aa-modal').click();

    // Verify synced transactions appear in Monthly dashboard cards and transaction list
    await expect(page.locator('#card-money-in')).toContainText('₹1,50,000');
    await expect(page.locator('#card-money-out')).toContainText('₹4,500');
    await expect(page.locator('#monthly-transactions-card')).toContainText('AA Salary Direct Deposit');
    await expect(page.locator('#monthly-transactions-card')).toContainText('Account Aggregator');
  });

  test('renders dedicated outcome screens for rejected, expired, revoked, and network failure (with retry) at 360px', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await installMockFirebaseAuth(page);
    const email = uniqueEmail('qa.aa.outcomes');
    const password = 'saffron river lantern cloud';

    const consentId = 'setu-consent-outcomes-1';
    let mockStatus = 'REJECTED';
    let failNextCall = false;
    const storedConsents: any[] = [
      {
        id: consentId,
        userId: 'mock-uid',
        provider: 'setu',
        vua: '9876543210@onemoney',
        status: 'PENDING',
        fiTypes: ['DEPOSIT'],
        consentUrl: 'https://anumati.setu.co/consent/out-1',
        dataRangeFrom: '2025-12-02T00:00:00.000Z',
        dataRangeTo: '2026-12-02T00:00:00.000Z',
        durationValue: 12,
        durationUnit: 'MONTH',
        purposeCode: '102',
        purposeText: 'Customer spending patterns, budget or other reportings',
        fetchType: 'PERIODIC',
        frequencyUnit: 'MONTH',
        frequencyValue: 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ];

    await page.route('**/api/aa/**', async (route) => {
      const url = new URL(route.request().url());
      const method = route.request().method().toUpperCase();

      if (failNextCall && url.pathname === `/api/aa/consents/${consentId}`) {
        failNextCall = false;
        await route.abort('failed');
        return;
      }

      if (url.pathname === '/api/aa/config' && method === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            success: true,
            provider: 'setu',
            configured: true,
            environment: 'sandbox',
            missingEnvVars: [],
          }),
        });
        return;
      }

      if (url.pathname === '/api/aa/consents' && method === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            success: true,
            consents: storedConsents.map((c) => ({ ...c, status: mockStatus })),
            sessions: [],
            transactions: [],
          }),
        });
        return;
      }

      if (url.pathname === `/api/aa/consents/${consentId}` && method === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            success: true,
            consent: {
              ...storedConsents[0],
              status: mockStatus,
              statusReason:
                mockStatus === 'REJECTED'
                  ? 'Declined by customer in OneMoney app'
                  : undefined,
            },
          }),
        });
        return;
      }

      await route.continue();
    });

    await page.goto('/');
    await page.getByRole('tab', { name: 'Sign up' }).click();
    await page.locator('#input-name').fill('Rohan AA');
    await page.locator('#input-email').fill(email);
    await page.locator('#input-password').fill(password);
    await page.locator('#btn-auth-submit').click();
    await page.locator('#btn-onboarding-skip').click();

    // 1. Callback with REJECTED status -> Rejected screen
    mockStatus = 'REJECTED';
    await page.goto(`/aa/callback?id=${consentId}&status=REJECTED`);
    await expect(page.locator('#aa-outcome-rejected')).toBeVisible();
    await expect(page.locator('#aa-outcome-rejected')).toContainText('Declined by customer in OneMoney app');

    // Verify 360px no horizontal overflow
    const hasOverflowRejected = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(hasOverflowRejected).toBe(false);

    // 2. Callback with EXPIRED status -> Expired screen
    mockStatus = 'EXPIRED';
    await page.goto(`/aa/callback?id=${consentId}&status=EXPIRED`);
    await expect(page.locator('#aa-outcome-expired')).toBeVisible();

    // 3. Callback with REVOKED status -> Revoked screen
    mockStatus = 'REVOKED';
    await page.goto(`/aa/callback?id=${consentId}&status=REVOKED`);
    await expect(page.locator('#aa-outcome-revoked')).toBeVisible();

    // 4. Network failure on callback verification -> Network failure screen -> Retry recovers
    mockStatus = 'ACTIVE';
    failNextCall = true;
    await page.goto(`/aa/callback?id=${consentId}`);
    await expect(page.locator('#aa-outcome-network-error')).toBeVisible();
    await page.locator('#btn-aa-retry').click();
    await expect(page.locator('#aa-outcome-active')).toBeVisible();
  });
});

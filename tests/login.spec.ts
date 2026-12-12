import { expect, test } from '@playwright/test';
import { installMockFirebaseAuth } from './helpers/mockFirebaseAuth';

function uniqueEmail(prefix: string): string {
  return `${prefix}.${Date.now()}.${Math.floor(Math.random() * 10000)}@example.com`;
}

test.describe('BudgetPal Login Page, zxcvbn Password Policy, Demo Migration & Auth Flows', () => {
  test('renders reworked login layout within 768px viewport with Log in default, Sign up tab, Google first, and no GitHub/Apple', async ({
    page,
  }) => {
    await installMockFirebaseAuth(page);
    await page.setViewportSize({ width: 1280, height: 768 });
    await page.goto('/');

    // Log in is default tab
    const logInTab = page.getByRole('tab', { name: 'Log in' });
    const signUpTab = page.getByRole('tab', { name: 'Sign up' });
    await expect(logInTab).toHaveAttribute('aria-selected', 'true');
    await expect(signUpTab).toHaveAttribute('aria-selected', 'false');

    // Only Email and Google offered (no GitHub/Apple, no Remix, no Custom Domain)
    await expect(page.getByRole('heading', { name: 'BudgetPal' })).toBeVisible();
    await expect(page.locator('body')).not.toContainText('Remix');
    await expect(page.locator('body')).not.toContainText('Custom Domain');
    await expect(page.locator('body')).not.toContainText('budgetpal.app');
    await expect(page.locator('body')).not.toContainText(/bank sync/i);
    await expect(page.locator('body')).not.toContainText('Quick Guest');
    await expect(page.getByRole('button', { name: /GitHub|Apple/i })).toHaveCount(0);

    // Remember session unchecked by default
    await expect(page.locator('#checkbox-remember')).not.toBeChecked();

    // Google button appears first above email input with official Google G SVG
    const googleBtn = page.locator('#btn-google-signin');
    const emailInput = page.locator('#input-email');
    await expect(googleBtn).toBeVisible();
    await expect(googleBtn).toContainText('Continue with Google');
    await expect(googleBtn.locator('svg path[fill="#4285F4"]')).toHaveCount(1);
    await expect(googleBtn.locator('svg path[fill="#34A853"]')).toHaveCount(1);

    const googleBox = await googleBtn.boundingBox();
    const emailBox = await emailInput.boundingBox();
    expect(googleBox!.y).toBeLessThan(emailBox!.y);

    // Try demo button visible
    await expect(page.locator('#btn-try-demo')).toContainText('Try demo');

    // Fits comfortably inside 768px viewport height without scrolling
    const fitsViewport = await page.evaluate(() => {
      return document.documentElement.scrollHeight <= window.innerHeight + 2;
    });
    expect(fitsViewport).toBe(true);

    // Confirm WCAG >= 4.5:1 contrast on primary CTA (#065F46 emerald-800 + white)
    const contrastRatio = await page.locator('#btn-auth-submit').evaluate((el) => {
      const style = window.getComputedStyle(el);
      const toRgb = (cssColor: string): [number, number, number] => {
        const canvas = document.createElement('canvas');
        canvas.width = 1;
        canvas.height = 1;
        const ctx = canvas.getContext('2d')!;
        ctx.fillStyle = cssColor;
        ctx.fillRect(0, 0, 1, 1);
        const data = ctx.getImageData(0, 0, 1, 1).data;
        return [data[0], data[1], data[2]];
      };
      const lum = ([r, g, b]: [number, number, number]) => {
        const a = [r, g, b].map((v) => {
          const s = v / 255;
          return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
        });
        return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2];
      };
      const l1 = lum(toRgb(style.color));
      const l2 = lum(toRgb(style.backgroundColor));
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    });
    expect(contrastRatio).toBeGreaterThanOrEqual(4.5);

    // Sign up tab checks: zxcvbn meter, 10-char rule, breached check, no uppercase/symbol requirement, show/hide toggle
    await signUpTab.click();
    await expect(page.locator('#input-name')).toHaveAttribute('autocomplete', 'name');
    await expect(page.locator('#input-password')).toHaveAttribute('autocomplete', 'new-password');
    await expect(page.locator('#input-confirm-password')).toHaveCount(0);
    await expect(page.getByRole('progressbar', { name: 'Password strength' })).toBeVisible();

    // Too short (< 10 chars) blocks submit
    await page.locator('#input-name').fill('Zara Tester');
    await page.locator('#input-email').fill(uniqueEmail('pwcheck'));
    await page.locator('#input-password').fill('Abc!1234');
    await page.locator('#btn-auth-submit').click();
    await expect(page.locator('#error-password')).toContainText('10 characters');

    // Common breached password (>= 10 chars) blocks submit
    await page.locator('#input-password').fill('Password123!');
    await expect(page.locator('#password-strength-label')).toContainText('Breached');
    await page.locator('#btn-auth-submit').click();
    await expect(page.locator('#error-password')).toContainText('common data breaches');

    // Weak non-breached 10-char password shows live feedback without blocking submit, and show/hide toggle works
    await page.locator('#input-password').fill('aaaaaaaaaa');
    await expect(page.locator('#password-live-feedback')).toBeVisible();
    await page.locator('#btn-toggle-password').click();
    await expect(page.locator('#input-password')).toHaveAttribute('type', 'text');
    await page.locator('#btn-toggle-password').click();
    await expect(page.locator('#input-password')).toHaveAttribute('type', 'password');

    // All-lowercase passphrase with NO uppercase or symbols works cleanly
    await page.locator('#input-password').fill('correct horse battery staple');
    await expect(page.locator('#password-strength-label')).toContainText(/strong/i);
    await page.locator('#btn-auth-submit').click();
    await expect(page.locator('#btn-header-profile')).toBeVisible();
    await expect(page.locator('#btn-header-profile')).toContainText('Zara Tester');

    // Verify no password or raw session token was written to localStorage
    const leakedKeys = await page.evaluate(() => {
      const dump = JSON.stringify(localStorage);
      return {
        hasPassword: dump.includes('correct horse battery staple'),
        hasTokenKey: localStorage.getItem('budgetpal_session_token') !== null,
      };
    });
    expect(leakedKeys.hasPassword).toBe(false);
    expect(leakedKeys.hasTokenKey).toBe(false);
  });

  test('supports sign-up, duplicate email error, wrong password, network failure, forgot password reset email, and Back-button guard', async ({
    page,
  }) => {
    const firebaseMock = await installMockFirebaseAuth(page);
    const email = uniqueEmail('qa.user');
    const passphrase = 'amber river lantern meadow';

    await page.goto('/');

    // 1. SIGN UP
    await page.getByRole('tab', { name: 'Sign up' }).click();
    await page.locator('#input-name').fill('Maya Verma');
    await page.locator('#input-email').fill(email);
    await page.locator('#input-password').fill(passphrase);
    await page.locator('#btn-auth-submit').click();

    await expect(page.locator('#btn-header-profile')).toBeVisible();
    await expect(page.locator('#btn-header-profile')).toContainText('Maya Verma');

    // Navigate to /monthly then sign out -> Back button must NOT restore dashboard
    await page.goto('/monthly');
    await expect(page.locator('#btn-header-profile')).toBeVisible();

    await page.locator('#btn-header-profile').click();
    await page.locator('#btn-header-signout').click();
    await expect(page.locator('#btn-auth-submit')).toBeVisible();
    await page.goBack();
    await expect(page.locator('#btn-auth-submit')).toBeVisible();
    await expect(page.locator('#btn-header-profile')).toHaveCount(0);

    // 2. DUPLICATE EMAIL ERROR
    await page.getByRole('tab', { name: 'Sign up' }).click();
    await page.locator('#input-name').fill('Maya Duplicate');
    await page.locator('#input-email').fill(email);
    await page.locator('#input-password').fill(passphrase);
    await page.locator('#btn-auth-submit').click();
    await expect(page.locator('#auth-error-banner')).toContainText(/already exists/i);
    await expect(page.locator('#btn-header-profile')).toHaveCount(0);

    // 3. WRONG PASSWORD ERROR
    await page.getByRole('tab', { name: 'Log in' }).click();
    await page.locator('#input-email').fill(email);
    await page.locator('#input-password').fill('wrong passphrase attempt');
    await page.locator('#btn-auth-submit').click();
    await expect(page.locator('#auth-error-banner')).toContainText(/incorrect email or password/i);
    await expect(page.locator('#btn-header-profile')).toHaveCount(0);

    // 4. NETWORK FAILURE ERROR
    firebaseMock.setForceNetworkError(true);
    await page.locator('#input-password').fill(passphrase);
    await page.locator('#btn-auth-submit').click();
    await expect(page.locator('#auth-error-banner')).toContainText(/network/i);
    firebaseMock.setForceNetworkError(false);

    // 5. VALID LOG IN
    await page.locator('#btn-auth-submit').click();
    await expect(page.locator('#btn-header-profile')).toBeVisible();

    // Sign out and test Forgot password email reset flow
    await page.locator('#btn-header-profile').click();
    await page.locator('#btn-header-signout').click();
    await expect(page.locator('#btn-auth-submit')).toBeVisible();

    await page.locator('#btn-forgot-password').click();
    await page.locator('#input-forgot-email').fill(email);
    await page.locator('#btn-forgot-submit').click();
    await expect(page.locator('#auth-success-banner')).toContainText(/password reset email sent/i);
    expect(firebaseMock.sentResetEmails).toContain(email);

    await page.locator('#btn-forgot-return-login').click();
    await expect(page.locator('#input-email')).toHaveValue(email);
  });

  test('Try demo loads sample data, shows persistent device banner, and migrates demo data on sign-up', async ({
    page,
  }) => {
    await installMockFirebaseAuth(page);
    await page.goto('/');

    // Enter Demo mode via Try demo
    await page.locator('#btn-try-demo').click();
    await expect(page.locator('#btn-header-profile')).toContainText('Demo User');

    // Persistent demo banner is shown
    const demoBanner = page.locator('#demo-persistence-banner');
    await expect(demoBanner).toBeVisible();
    await expect(demoBanner).toContainText('Demo data is stored only on this device.');

    // Sample transactions are populated so dashboard is not empty
    await expect(page.locator('#monthly-empty-first-time')).toHaveCount(0);

    // Add a distinctive transaction inside Demo mode
    await page.locator('#btn-add-transaction-header').click();
    await page.locator('#input-new-tx-title').fill('Demo Bakery Stop');
    await page.locator('#input-new-tx-amount').fill('320');
    await page.locator('#btn-save-new-tx').click();
    await expect(page.locator('body')).toContainText('Demo Bakery Stop');

    // Click Sign up to save -> opens Sign up tab with pending migration callout -> creates account & migrates data
    await page.locator('#btn-demo-signup-migrate').click();
    await expect(page.locator('#tab-signup')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#demo-migration-callout')).toBeVisible();

    const migratedEmail = uniqueEmail('demo.migrated');
    await page.locator('#input-name').fill('Rohan Migrated');
    await page.locator('#input-email').fill(migratedEmail);
    await page.locator('#input-password').fill('sunset mountain coffee notebook');
    await page.locator('#btn-auth-submit').click();

    await expect(page.locator('#btn-header-profile')).toContainText('Rohan Migrated');
    await expect(page.locator('#demo-persistence-banner')).toHaveCount(0);
    await page.locator('#search-transactions-input').fill('Demo Bakery Stop');
    await expect(page.locator('#monthly-transactions-card')).toContainText('Demo Bakery Stop');
  });

  test('supports keyboard-only navigation across login controls and submission', async ({
    page,
  }) => {
    const email = uniqueEmail('qa.kbd');
    const password = 'keyboard maple river song';
    await installMockFirebaseAuth(page, [
      { email, password, displayName: 'Kbd Tester' },
    ]);

    await page.goto('/');

    // Tab between Log in and Sign up via keyboard
    await page.locator('#tab-signin').focus();
    await page.keyboard.press('Tab');
    await expect(page.locator('#tab-signup')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('#input-name')).toBeVisible();

    // Shift+Tab back to Log in tab
    await page.keyboard.press('Shift+Tab');
    await expect(page.locator('#tab-signin')).toBeFocused();
    await page.keyboard.press('Enter');

    // Tab forward: Sign up tab -> Google -> Email -> Password -> Toggle Show/Hide -> Remember -> Forgot
    await page.keyboard.press('Tab');
    await expect(page.locator('#tab-signup')).toBeFocused();

    await page.keyboard.press('Tab');
    await expect(page.locator('#btn-google-signin')).toBeFocused();

    await page.keyboard.press('Tab');
    await expect(page.locator('#input-email')).toBeFocused();
    await page.keyboard.type(email);

    await page.keyboard.press('Tab');
    await expect(page.locator('#input-password')).toBeFocused();
    await page.keyboard.type(password);

    // Toggle password visibility via keyboard
    await page.keyboard.press('Tab');
    await expect(page.locator('#btn-toggle-password')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('#input-password')).toHaveAttribute('type', 'text');
    await page.keyboard.press('Enter');
    await expect(page.locator('#input-password')).toHaveAttribute('type', 'password');

    // Tab over remember checkbox to Forgot password, press Enter, then Escape back to Log in
    await page.keyboard.press('Tab');
    await expect(page.locator('#checkbox-remember')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.locator('#btn-forgot-password')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('#input-forgot-email')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#input-email')).toBeVisible();

    // Submit purely via Enter
    await page.locator('#input-password').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#btn-header-profile')).toBeVisible();
  });
});

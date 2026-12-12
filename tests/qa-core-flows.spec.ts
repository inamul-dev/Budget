import { expect, test } from '@playwright/test';
import { installMockFirebaseAuth } from './helpers/mockFirebaseAuth';

function uniqueEmail(prefix: string): string {
  return `${prefix}.${Date.now()}.${Math.floor(Math.random() * 10000)}@example.com`;
}

test.describe('BudgetPal Core E2E QA Journeys', () => {
  test('sign-in: registers account, signs out, and signs back in with verified session', async ({
    page,
  }) => {
    await installMockFirebaseAuth(page);
    const email = uniqueEmail('qa.signin');
    const password = 'amber lighthouse quiet river';

    await page.goto('/');
    await page.getByRole('tab', { name: 'Sign up' }).click();
    await page.locator('#input-name').fill('Devika QA');
    await page.locator('#input-email').fill(email);
    await page.locator('#input-password').fill(password);
    await page.locator('#btn-auth-submit').click();
    await expect(page.locator('#btn-header-profile')).toContainText('Devika QA');
    await page.locator('#btn-onboarding-skip').click();

    // Sign out first
    await page.locator('#btn-header-profile').click();
    await page.locator('#btn-header-signout').click();
    await expect(page.locator('#btn-auth-submit')).toBeVisible();

    // Sign back in on Log in tab
    await page.getByRole('tab', { name: 'Log in' }).click();
    await page.locator('#input-email').fill(email);
    await page.locator('#input-password').fill(password);
    await page.locator('#btn-auth-submit').click();

    await expect(page.locator('#btn-header-profile')).toContainText('Devika QA');
    await expect(page.locator('#card-budget-health')).toBeVisible();
  });

  test('add transaction: logs income and expense and updates Monthly cards and ledger', async ({
    page,
  }) => {
    await installMockFirebaseAuth(page);
    await page.goto('/');
    await page.getByRole('tab', { name: 'Sign up' }).click();
    await page.locator('#input-name').fill('Arjun Transactions');
    await page.locator('#input-email').fill(uniqueEmail('qa.addtx'));
    await page.locator('#input-password').fill('cobalt meadow silver cedar');
    await page.locator('#btn-auth-submit').click();
    await page.locator('#btn-onboarding-skip').click();

    // Add Income ₹1,00,000
    await page.locator('#btn-add-transaction-header').click();
    await page.locator('#btn-tx-type-income').click();
    await page.locator('#input-new-tx-title').fill('Monthly Salary');
    await page.locator('#input-new-tx-amount').fill('100000');
    await page.locator('#btn-save-new-tx').click();

    // Add Expense ₹12,500
    await page.locator('#btn-add-transaction-header').click();
    await page.locator('#btn-tx-type-expense').click();
    await page.locator('#input-new-tx-title').fill('Supermarket Groceries');
    await page.locator('#input-new-tx-amount').fill('12500');
    await page.locator('#select-new-tx-category').selectOption('Groceries');
    await page.locator('#btn-save-new-tx').click();

    await expect(page.locator('#card-money-in')).toContainText('₹1,00,000');
    await expect(page.locator('#card-money-out')).toContainText('₹12,500');
    await expect(page.locator('#card-money-saved')).toContainText('₹87,500');
    await expect(page.locator('#monthly-transactions-card')).toContainText('Supermarket Groceries');
  });

  test('currency toggle: switches INR -> USD -> INR with exact non-destructive round-trip values', async ({
    page,
  }) => {
    await installMockFirebaseAuth(page);
    await page.goto('/');
    await page.getByRole('tab', { name: 'Sign up' }).click();
    await page.locator('#input-name').fill('Rhea Currency');
    await page.locator('#input-email').fill(uniqueEmail('qa.fx'));
    await page.locator('#input-password').fill('banyan harbor copper breeze');
    await page.locator('#btn-auth-submit').click();
    await page.locator('#btn-onboarding-skip').click();

    // Add odd INR amount (₹1,234) that suffers rounding if destructively converted
    await page.locator('#btn-add-transaction-header').click();
    await page.locator('#input-new-tx-title').fill('Specialty Coffee Beans');
    await page.locator('#input-new-tx-amount').fill('1234');
    await page.locator('#btn-save-new-tx').click();

    const originalOutText = await page.locator('#card-money-out').innerText();
    expect(originalOutText).toContain('₹1,234');

    // Switch INR -> USD
    await page.locator('#currency-btn-usd').click();
    await expect(page.locator('#card-money-out')).toContainText('$');
    await expect(page.locator('#header-exchange-rate')).toContainText('1 USD = ₹');

    // Switch USD -> INR and verify exact return to ₹1,234
    await page.locator('#currency-btn-inr').click();
    await expect(page.locator('#card-money-out')).toContainText('₹1,234');
    await expect(page.locator('#monthly-transactions-card')).toContainText('₹1,234');
  });

  test('budget alert: displays near-limit / over-budget banner, card state, and notification bell alert', async ({
    page,
  }) => {
    await installMockFirebaseAuth(page);
    await page.goto('/');
    await page.getByRole('tab', { name: 'Sign up' }).click();
    await page.locator('#input-name').fill('Kabir Alerts');
    await page.locator('#input-email').fill(uniqueEmail('qa.alert'));
    await page.locator('#input-password').fill('emerald lantern silent ridge');
    await page.locator('#btn-auth-submit').click();
    await page.locator('#btn-onboarding-skip').click();

    // Set Groceries limit to ₹2,000
    await page.locator('#btn-edit-limit-Groceries').click();
    await page.locator('#category-card-groceries input[type="number"]').fill('2000');
    await page.locator('#category-card-groceries').getByRole('button', { name: 'Save', exact: true }).click();

    // Spend ₹2,400 (>100%) in Groceries
    await page.locator('#btn-add-transaction-header').click();
    await page.locator('#input-new-tx-title').fill('Bulk Pantry Stockup');
    await page.locator('#input-new-tx-amount').fill('2400');
    await page.locator('#select-new-tx-category').selectOption('Groceries');
    await page.locator('#btn-save-new-tx').click();

    await expect(page.locator('#card-budget-health')).toContainText('Over budget');
    await expect(page.locator('#over-budget-notification-banner')).toContainText('Groceries');
    await expect(page.locator('#over-budget-notification-banner')).toContainText('120%');
    await expect(page.locator('#badge-unread-notifications')).toHaveText('1');
  });

  test('sign-out: clears active session, protects Back navigation, and preserves isolated account data', async ({
    page,
  }) => {
    await installMockFirebaseAuth(page);
    const email = uniqueEmail('qa.signout');
    const password = 'indigo canyon velvet storm';

    await page.goto('/');
    await page.getByRole('tab', { name: 'Sign up' }).click();
    await page.locator('#input-name').fill('Zoya SignOut');
    await page.locator('#input-email').fill(email);
    await page.locator('#input-password').fill(password);
    await page.locator('#btn-auth-submit').click();
    await page.locator('#btn-onboarding-skip').click();

    // Add a transaction and navigate to /yearly
    await page.locator('#btn-add-transaction-header').click();
    await page.locator('#input-new-tx-title').fill('Verified Expense Before Signout');
    await page.locator('#input-new-tx-amount').fill('990');
    await page.locator('#btn-save-new-tx').click();
    await page.locator('#tab-btn-yearly').click();
    await expect(page.getByText(/Yearly Budget & Spending/i)).toBeVisible();
    await page.goto('/yearly');
    await expect(page).toHaveURL(/\/yearly$/);

    // Sign out
    await page.locator('#btn-header-profile').click();
    await page.locator('#btn-header-signout').click();
    await expect(page.locator('#btn-auth-submit')).toBeVisible();

    // Browser Back must NOT restore the dashboard
    await page.goBack();
    await expect(page.locator('#btn-auth-submit')).toBeVisible();
    await expect(page.locator('#btn-header-profile')).toHaveCount(0);

    // Signing back in restores the persisted transaction
    await page.locator('#input-email').fill(email);
    await page.locator('#input-password').fill(password);
    await page.locator('#btn-auth-submit').click();
    await expect(page.locator('#monthly-transactions-card')).toContainText('Verified Expense Before Signout');
  });
});

import { expect, test } from '@playwright/test';
import fs from 'node:fs/promises';
import { installMockFirebaseAuth } from './helpers/mockFirebaseAuth';

function uniqueEmail(prefix: string): string {
  return `${prefix}.${Date.now()}.${Math.floor(Math.random() * 10000)}@example.com`;
}

async function createAndSignInUser(
  page: any,
  name: string,
  email: string,
  password: string
) {
  await page.goto('/');
  await page.getByRole('tab', { name: 'Sign up' }).click();
  await page.locator('#input-name').fill(name);
  await page.locator('#input-email').fill(email);
  await page.locator('#input-password').fill(password);
  await page.locator('#btn-auth-submit').click();
  await expect(page.locator('#btn-header-profile')).toBeVisible();
}

async function openProfileModal(page: any) {
  await page.locator('#btn-header-profile').click();
  await page.locator('#btn-menu-open-profile').click();
  await expect(page.locator('#profile-modal-card')).toBeVisible();
}

test.describe('BudgetPal Profile & Settings Modal', () => {
  test('save and cancel with unsaved changes, structured primary goal, AI off switch, and light/dark/system themes', async ({
    page,
  }) => {
    await installMockFirebaseAuth(page);
    const email = uniqueEmail('profile.save');
    await createAndSignInUser(page, 'Alex Rivera', email, 'emerald valley winter harbor');

    await openProfileModal(page);
    const modal = page.locator('#profile-modal-card');

    // Read-only email, no Account Status, no dummy phone, no bank sync copy
    await expect(page.locator('#profile-email')).toHaveAttribute('readonly', '');
    await expect(modal).not.toContainText('Account Status');
    await expect(modal).not.toContainText('98765');
    await expect(modal).not.toContainText(/bank sync/i);

    // Edit display name & structured Primary Goal
    await page.locator('#profile-name').fill('Alex Updated');
    await page.locator('#profile-goal-title').fill('Emergency Reserve');
    await page.locator('#profile-goal-target').fill('250000');
    await page.locator('#profile-goal-date').fill('2027-06-30');

    // Switch to Preferences & Alerts -> verify Advice style disclaimer, turn AI off, choose Dark theme
    await page.locator('#tab-profile-preferences').click();
    await expect(modal).toContainText('Advice style');
    await expect(modal).toContainText('This is not financial advice.');
    await page.locator('#switch-ai-enabled').click();
    await page.locator('#theme-opt-dark').click();

    // Sticky footer shows unsaved changes warning
    await expect(page.locator('#profile-sticky-footer')).toBeVisible();
    await expect(page.locator('#profile-unsaved-warning')).toBeVisible();

    // Cancel prompts unsaved-changes confirmation -> Keep editing -> Save
    await page.locator('#btn-profile-cancel').click();
    await expect(page.locator('#unsaved-changes-dialog')).toBeVisible();
    await page.locator('#btn-keep-editing').click();
    await expect(page.locator('#unsaved-changes-dialog')).toHaveCount(0);

    await page.locator('#btn-profile-save').click();
    await expect(page.locator('#profile-save-toast')).toContainText('saved');
    await expect(page.locator('#profile-unsaved-warning')).toHaveCount(0);

    // Close clean modal -> verify AI button hidden from header & Dark theme applied
    await page.locator('#btn-close-profile-modal').click();
    await expect(page.locator('#btn-open-ai-friend')).toHaveCount(0);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    // Switch theme to System and verify it tracks prefers-color-scheme
    await page.emulateMedia({ colorScheme: 'light' });
    await openProfileModal(page);
    await page.locator('#tab-profile-preferences').click();
    await page.locator('#theme-opt-system').click();
    await page.locator('#btn-profile-save').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.emulateMedia({ colorScheme: 'light' });
    await page.locator('#btn-close-profile-modal').click();

    // Reopen -> verify saved fields persisted -> make an edit -> Discard changes
    await openProfileModal(page);
    await expect(page.locator('#profile-name')).toHaveValue('Alex Updated');
    await expect(page.locator('#profile-goal-title')).toHaveValue('Emergency Reserve');
    await expect(page.locator('#profile-goal-target')).toHaveValue('250000');
    await expect(page.locator('#profile-goal-date')).toHaveValue('2027-06-30');

    await page.locator('#profile-name').fill('Temporary Unsaved Name');
    await expect(page.locator('#profile-unsaved-warning')).toBeVisible();
    await page.locator('#btn-profile-cancel').click();
    await expect(page.locator('#unsaved-changes-dialog')).toBeVisible();
    await page.locator('#btn-discard-changes').click();
    await expect(page.locator('#profile-modal-card')).toHaveCount(0);

    await openProfileModal(page);
    await expect(page.locator('#profile-name')).toHaveValue('Alex Updated');
  });

  test('supports changing email & password in Security & Sessions with zxcvbn validation', async ({
    page,
  }) => {
    await installMockFirebaseAuth(page);
    const oldEmail = uniqueEmail('sec.old');
    const newEmail = uniqueEmail('sec.new');
    const oldPassword = 'copper canyon silent stream';
    const newPassword = 'silver birch autumn lantern';

    await createAndSignInUser(page, 'Sana Security', oldEmail, oldPassword);

    // Add a transaction so we can confirm vault migration when email updates
    await page.locator('#btn-add-transaction-header').click();
    await page.locator('#input-new-tx-title').fill('Pre-Email-Update Lunch');
    await page.locator('#input-new-tx-amount').fill('400');
    await page.locator('#btn-save-new-tx').click();

    await openProfileModal(page);
    await page.locator('#tab-profile-security').click();

    // Change email
    await page.locator('#input-new-email').fill(newEmail);
    await page.locator('#input-email-current-pwd').fill(oldPassword);
    await page.locator('#btn-update-email-submit').click();
    await expect(page.locator('#change-email-success')).toContainText(newEmail);

    // Change password with 10+ char lowercase passphrase (no uppercase/symbols required)
    await page.locator('#input-current-pwd').fill(oldPassword);
    await page.locator('#input-new-pwd').fill(newPassword);
    await expect(page.locator('#settings-password-strength-label')).toContainText(/strong/i);
    await page.locator('#input-conf-new-pwd').fill(newPassword);
    await page.locator('#btn-update-password-submit').click();
    await expect(page.locator('#email-password-settings')).toContainText('password has been updated');

    // Sign out and log back in with NEW email + NEW password -> migrated vault is still there!
    await page.locator('#btn-close-profile-modal').click();
    await page.locator('#btn-header-profile').click();
    await page.locator('#btn-header-signout').click();
    await expect(page.locator('#btn-auth-submit')).toBeVisible();

    await page.locator('#input-email').fill(newEmail);
    await page.locator('#input-password').fill(newPassword);
    await page.locator('#btn-auth-submit').click();
    await expect(page.locator('#btn-header-profile')).toBeVisible();
    await expect(page.locator('body')).toContainText('Pre-Email-Update Lunch');
  });

  test('danger zone split reset with type-to-confirm, backup offer, and account deletion', async ({
    page,
  }) => {
    await installMockFirebaseAuth(page);
    const email = uniqueEmail('profile.reset');
    const password = 'harbor pebble sunrise forest';
    await createAndSignInUser(page, 'Riya Reset', email, password);

    // Confirm Header More menu no longer contains Reset workspace button
    await page.locator('#btn-header-more').click();
    await expect(page.locator('#btn-open-reset')).toHaveCount(0);
    await page.keyboard.press('Escape');

    // Add a transaction first
    await page.locator('#btn-add-transaction-header').click();
    await page.locator('#input-new-tx-title').fill('Reset Guard Coffee');
    await page.locator('#input-new-tx-amount').fill('450');
    await page.locator('#btn-save-new-tx').click();
    await expect(page.locator('body')).toContainText('Reset Guard Coffee');

    await openProfileModal(page);
    await page.locator('#tab-profile-data').click();
    await expect(page.locator('#danger-zone-section')).toBeVisible();

    // 1. Reset category limits (type RESET LIMITS + backup offer)
    await page.locator('#btn-settings-reset-limits').click();
    await expect(page.locator('#btn-reset-limits-backup')).toBeVisible();
    await expect(page.locator('#btn-confirm-reset-limits')).toBeDisabled();
    await page.locator('#input-confirm-reset-limits').fill('RESET LIMITS');
    await expect(page.locator('#btn-confirm-reset-limits')).toBeEnabled();
    await page.locator('#btn-confirm-reset-limits').click();
    await expect(page.locator('#settings-data-status')).toContainText('category limits');

    // Transactions are preserved after resetting limits
    await page.locator('#btn-profile-cancel').click();
    await expect(page.locator('body')).toContainText('Reset Guard Coffee');

    // 2. Delete all transactions (type DELETE ALL + backup offer)
    await openProfileModal(page);
    await page.locator('#tab-profile-data').click();
    await page.locator('#btn-settings-delete-transactions').click();
    await expect(page.locator('#btn-delete-tx-backup')).toBeVisible();
    await expect(page.locator('#btn-confirm-delete-transactions')).toBeDisabled();
    await page.locator('#input-confirm-delete-transactions').fill('DELETE ALL');
    await expect(page.locator('#btn-confirm-delete-transactions')).toBeEnabled();
    await page.locator('#btn-confirm-delete-transactions').click();
    await expect(page.locator('#settings-data-status')).toContainText('deleted');

    await page.locator('#btn-profile-cancel').click();
    await expect(page.locator('body')).not.toContainText('Reset Guard Coffee');

    // 3. Delete Account inside Danger zone
    await openProfileModal(page);
    await page.locator('#tab-profile-data').click();
    await page.locator('#btn-open-delete-account').click();
    await expect(page.locator('#btn-delete-account-backup')).toBeVisible();
    await expect(page.locator('#btn-confirm-delete-account')).toBeDisabled();
    await page.locator('#input-delete-account-password').fill(password);
    await page.locator('#input-confirm-delete-account').fill('DELETE ACCOUNT');
    await page.locator('#btn-confirm-delete-account').click();

    await expect(page.locator('#btn-auth-submit')).toBeVisible();
  });

  test('exports JSON backup and opens consolidated Reports modal for CSV and Excel exports', async ({
    page,
  }) => {
    await installMockFirebaseAuth(page);
    const email = uniqueEmail('profile.export');
    await createAndSignInUser(page, 'Sam Exporter', email, 'meadow kettle lantern cedar');

    await page.locator('#btn-add-transaction-header').click();
    await page.locator('#input-new-tx-title').fill('Exportable Studio Lunch');
    await page.locator('#input-new-tx-amount').fill('620');
    await page.locator('#btn-save-new-tx').click();

    await openProfileModal(page);
    await page.locator('#tab-profile-data').click();

    // 1. Export JSON
    const [jsonDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('#btn-settings-export-json').click(),
    ]);
    expect(jsonDownload.suggestedFilename()).toMatch(/^budgetpal-backup-\d{4}-\d{2}-\d{2}\.json$/);
    const jsonPath = await jsonDownload.path();
    const jsonRaw = await fs.readFile(jsonPath!, 'utf-8');
    const parsed = JSON.parse(jsonRaw);
    expect(parsed.app).toBe('BudgetPal');
    expect(JSON.stringify(parsed)).toContain('Exportable Studio Lunch');

    // 2. Reports (CSV / Excel / PDF) button opens consolidated ReportsModal
    await page.locator('#btn-settings-export-csv').click();
    await expect(page.locator('#profile-modal-card')).toHaveCount(0);
    await expect(page.locator('#export-modal-content')).toBeVisible();
    await expect(page.locator('#export-modal-content')).toContainText('Reports & Exports');

    const [csvDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('#btn-report-download-csv').click(),
    ]);
    expect(csvDownload.suggestedFilename()).toMatch(/^BudgetPal_Transactions_\d{4}-\d{2}-\d{2}\.csv$/);
    const csvPath = await csvDownload.path();
    const csvRaw = await fs.readFile(csvPath!, 'utf-8');
    expect(csvRaw).toContain('Exportable Studio Lunch');

    const [xlsxDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('#btn-report-download-excel').click(),
    ]);
    expect(xlsxDownload.suggestedFilename()).toMatch(/^BudgetPal_Report_\d{4}-\d{2}-\d{2}\.xlsx$/);
  });

  test('formats monthly income in en-IN locale and converts cleanly when header currency changes', async ({
    page,
  }) => {
    await installMockFirebaseAuth(page);
    const email = uniqueEmail('profile.currency');
    await createAndSignInUser(page, 'Neha Currency', email, 'currency pebble river timber');

    await openProfileModal(page);
    await page.locator('#tab-profile-preferences').click();

    const incomeInput = page.locator('#profile-monthly-income');
    await incomeInput.click();
    await incomeInput.fill('150000');
    await incomeInput.blur();
    await expect(incomeInput).toHaveValue('1,50,000');
    await expect(page.locator('#profile-income-formatted')).toContainText('₹1,50,000');

    await incomeInput.click();
    await incomeInput.fill('85000');
    await incomeInput.blur();
    await expect(incomeInput).toHaveValue('85,000');
    await page.locator('#btn-profile-save').click();
    await page.locator('#btn-close-profile-modal').click();

    // Switch Header currency from INR -> USD
    await page.locator('#currency-btn-usd').click();
    await openProfileModal(page);
    await page.locator('#tab-profile-preferences').click();
    await expect(page.locator('#profile-income-formatted')).toContainText('$1,000');
    await expect(page.locator('#profile-monthly-income')).toHaveValue('1,000');
    await page.locator('#btn-close-profile-modal').click();

    // Switch back USD -> INR -> restores ₹85,000 in en-IN locale
    await page.locator('#currency-btn-inr').click();
    await openProfileModal(page);
    await page.locator('#tab-profile-preferences').click();
    await expect(page.locator('#profile-income-formatted')).toContainText('₹85,000');
    await expect(page.locator('#profile-monthly-income')).toHaveValue('85,000');
  });

  test('supports keyboard-only navigation, scroll header collapse, per-category thresholds, and notification switches', async ({
    page,
  }) => {
    await installMockFirebaseAuth(page);
    const email = uniqueEmail('profile.kbd');
    await createAndSignInUser(page, 'Kabir Keyboard', email, 'keyboard maple lantern river');

    await page.locator('#btn-header-profile').focus();
    await page.keyboard.press('Enter');
    await page.locator('#btn-menu-open-profile').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#profile-modal-card')).toBeVisible();

    await expect(page.locator('#profile-modal-header')).toHaveAttribute('data-collapsed', 'false');
    await page.locator('#profile-modal-scroll-body').evaluate((el) => {
      el.scrollTop = 120;
      el.dispatchEvent(new Event('scroll'));
    });
    await expect(page.locator('#profile-modal-header')).toHaveAttribute('data-collapsed', 'true');

    await page.locator('#tab-profile-info').focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('#tab-profile-preferences')).toBeFocused();
    await expect(page.locator('#tab-profile-preferences')).toHaveAttribute('aria-selected', 'true');

    await page.keyboard.press('ArrowRight');
    await expect(page.locator('#tab-profile-security')).toBeFocused();
    await expect(page.locator('#email-password-settings')).toBeVisible();

    await page.keyboard.press('ArrowLeft');
    await expect(page.locator('#tab-profile-preferences')).toBeFocused();

    await page.locator('#cat-threshold-food-dining').fill('65');
    const weeklySwitch = page.locator('#switch-notif-weekly');
    await weeklySwitch.focus();
    const beforeChecked = await weeklySwitch.getAttribute('aria-checked');
    await page.keyboard.press('Space');
    const afterChecked = await weeklySwitch.getAttribute('aria-checked');
    expect(afterChecked).not.toBe(beforeChecked);

    await page.locator('#btn-test-notification').click();
    await expect(page.locator('#notification-test-status')).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(page.locator('#unsaved-changes-dialog')).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(page.locator('#unsaved-changes-dialog')).toHaveCount(0);

    await page.locator('#btn-profile-save').click();
    await expect(page.locator('#profile-save-toast')).toBeVisible();
  });
});

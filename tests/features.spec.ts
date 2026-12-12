import { expect, test } from '@playwright/test';
import { installMockFirebaseAuth } from './helpers/mockFirebaseAuth';

function uniqueEmail(prefix: string): string {
  return `${prefix}.${Date.now()}.${Math.floor(Math.random() * 10000)}@example.com`;
}

async function signUpFreshUser(
  page: any,
  name: string,
  email: string,
  password = 'emerald valley winter harbor'
) {
  await page.goto('/');
  await page.getByRole('tab', { name: 'Sign up' }).click();
  await page.locator('#input-name').fill(name);
  await page.locator('#input-email').fill(email);
  await page.locator('#input-password').fill(password);
  await page.locator('#btn-auth-submit').click();
  await expect(page.locator('#btn-header-profile')).toBeVisible();
}

test.describe('BudgetPal Onboarding, Categories, Transactions, Goals, Alerts & CSV Mapping', () => {
  test('first sign-up starts clean, completes 3-step 50/30/20 onboarding in en-IN lakh format, and supports skip + autofill', async ({
    page,
  }) => {
    await installMockFirebaseAuth(page);
    await signUpFreshUser(page, 'Aarav Mehta', uniqueEmail('onboard.in'));

    // Fresh sign-up must have 0 sample transactions and Not set up Budget Health
    await expect(page.locator('#onboarding-wizard-card')).toBeVisible();
    await expect(page.locator('#card-budget-health')).toContainText('Not set up');
    await expect(page.locator('#monthly-transactions-card')).toContainText('0 records');

    // Step 1: pick INR and enter 100000 (₹1,00,000 in en-IN)
    await page.locator('#btn-onboarding-currency-inr').click();
    await page.locator('#input-onboarding-income').fill('100000');
    await expect(page.locator('#onboarding-wizard-card')).toContainText('₹1,00,000');
    await expect(page.locator('#onboarding-wizard-card')).toContainText('Needs ₹50,000');
    await page.locator('#btn-onboarding-next').click();

    // Step 2: 50/30/20 limits pre-filled and editable (e.g. Groceries limit)
    await expect(page.locator('#onboarding-wizard-card')).toContainText('50/30/20 Auto-Suggested Limits');
    const groceriesInput = page.locator('#input-onboarding-limit-groceries');
    await expect(groceriesInput).toBeVisible();
    await groceriesInput.fill('12000');
    await page.locator('#btn-onboarding-next').click();

    // Step 3: Alert threshold & First savings goal -> Save Setup
    await page.locator('#input-onboarding-goal-title').fill('Monsoon Emergency Cushion');
    await page.locator('#input-onboarding-goal-amount').fill('300000');
    await page.locator('#btn-onboarding-finish').click();

    await expect(page.locator('#onboarding-wizard-card')).toHaveCount(0);
    await expect(page.locator('#card-budget-health')).toContainText('On track');
    await expect(page.locator('#category-limits-section')).toContainText('₹12,000');
    await expect(page.locator('#category-limits-section')).toContainText('EMI & Loans');
    await expect(page.locator('#category-limits-section')).toContainText('SIP & Investments');
    await expect(page.locator('#savings-goals-section')).toContainText('Monsoon Emergency Cushion');
    await expect(page.locator('#savings-goals-section')).toContainText('₹3,00,000');

    // Sign out first user, then verify Skip setup + Auto-fill 50/30/20 Budget button on a second new user
    await page.locator('#btn-header-profile').click();
    await page.locator('#btn-header-signout').click();
    await expect(page.locator('#btn-auth-submit')).toBeVisible();
    await signUpFreshUser(page, 'Neha Skip', uniqueEmail('onboard.skip'));
    await expect(page.locator('#onboarding-wizard-card')).toBeVisible();
    await page.locator('#btn-onboarding-skip').click();
    await expect(page.locator('#onboarding-wizard-card')).toHaveCount(0);

    await expect(page.locator('#btn-autofill-503020')).toBeVisible();
    await page.locator('#btn-autofill-503020').click();
    await expect(page.locator('#onboarding-wizard-card')).toBeVisible();
  });

  test('supports custom categories with icon/color and restoring default categories', async ({
    page,
  }) => {
    await installMockFirebaseAuth(page);
    await signUpFreshUser(page, 'Priya Custom', uniqueEmail('categories'));
    await page.locator('#btn-onboarding-skip').click();

    await page.locator('#btn-manage-categories').click();
    await expect(page.locator('#manage-categories-modal')).toBeVisible();

    await page.locator('#input-custom-cat-name').fill('Pet Care');
    await page.locator('#input-custom-cat-limit').fill('4500');
    await page.locator('#btn-add-custom-category').click();

    await expect(page.locator('#manage-categories-modal')).toContainText('Pet Care');
    await page.locator('#btn-close-manage-categories').click();

    // Custom category card renders in Monthly Tracker
    await expect(page.locator('#category-card-pet-care')).toBeVisible();
    await expect(page.locator('#category-card-pet-care')).toContainText('₹4,500');

    // Reset Categories to Defaults removes custom category and restores Indian defaults
    await page.locator('#btn-manage-categories').click();
    await page.locator('#btn-restore-default-categories').click();
    await page.locator('#btn-confirm-restore-defaults').click();
    await page.locator('#btn-close-manage-categories').click();

    await expect(page.locator('#category-card-pet-care')).toHaveCount(0);
    await expect(page.locator('#category-limits-section')).toContainText('Groceries');
    await expect(page.locator('#category-limits-section')).toContainText('UPI Transfers');
  });

  test('validates Add Transaction modal, auto-suggests category, edits entry, and supports floating Undo toast', async ({
    page,
  }) => {
    await installMockFirebaseAuth(page);
    await signUpFreshUser(page, 'Rohan Ledger', uniqueEmail('tx.crud'));
    await page.locator('#btn-onboarding-skip').click();

    // Open Add Transaction modal
    await page.locator('#btn-add-transaction-header').click();
    await expect(page.locator('#add-transaction-modal-content')).toBeVisible();

    // Validation rejects <= 0 amount
    await page.locator('#input-new-tx-title').fill('Swiggy Biryani Dinner');
    await page.locator('#input-new-tx-amount').fill('-50');
    await page.locator('#btn-save-new-tx').click();
    await expect(page.locator('#tx-modal-validation-error')).toContainText('positive amount');

    // Auto-suggests Food & Dining from title (switching from default Groceries)
    await expect(page.locator('#select-new-tx-category')).toHaveValue('Food & Dining');
    await expect(page.locator('#badge-category-autosuggested')).toBeVisible();

    // Notes 200-char counter + Payment Method + Positive Amount
    await page.locator('#input-new-tx-amount').fill('2450');
    await page.locator('#select-new-tx-payment-method').selectOption('Credit Card');
    await page.locator('#input-new-tx-notes').fill('Monthly team dinner');
    await expect(page.locator('#tx-notes-char-count')).toContainText('19/200');
    await page.locator('#btn-save-new-tx').click();

    // Row displays in table with payment method & formatted amount
    const txTable = page.locator('#monthly-transactions-card');
    await expect(txTable).toContainText('Swiggy Biryani Dinner');
    await expect(txTable).toContainText('Credit Card');
    await expect(txTable).toContainText('₹2,450');

    // Edit existing transaction
    const editBtn = txTable.locator('button[id^="btn-edit-tx-"]').first();
    await editBtn.click();
    await expect(page.locator('#add-transaction-modal-title')).toHaveText('Edit Transaction');
    await page.locator('#input-new-tx-amount').fill('3100');
    await page.locator('#btn-save-new-tx').click();

    await expect(txTable).toContainText('₹3,100');
    await expect(page.locator('#toast-tx-undo')).toBeVisible();

    // Clicking Undo restores ₹2,450
    await page.locator('#btn-toast-tx-undo').click();
    await expect(txTable).toContainText('₹2,450');
    await expect(txTable).not.toContainText('₹3,100');
  });

  test('supports sorting, filtering, pagination (10/page), bulk delete, and Savings Goals contributions', async ({
    page,
  }) => {
    await installMockFirebaseAuth(page);
    await signUpFreshUser(page, 'Kavya Bulk', uniqueEmail('tx.pagination'));
    await page.locator('#btn-onboarding-skip').click();

    // Add 11 transactions quickly via Import Statement paste so pagination has Page 1 & Page 2
    const today = new Date().toISOString().split('T')[0];
    const lines = [
      `${today} | Monthly Salary Deposit | CR | ₹100000`,
      ...Array.from({ length: 10 }, (_, idx) => `${today} | Coffee Spot #${idx + 1} | Debit | ₹${(idx + 1) * 100}`),
    ].join('\n');

    await page.locator('#btn-header-more').click();
    await page.locator('#btn-open-import').click();
    await page.locator('#tab-import-statement').click();
    await page.locator('#textarea-statement-paste').fill(lines);
    await page.locator('#btn-parse-statement-text').click();
    await page.locator('#btn-confirm-import-transactions').click();
    await page.locator('#btn-close-import-modal').click();

    // Pagination defaults to 10 rows -> 11 records across Page 1 of 2
    await expect(page.locator('#tx-pagination-status')).toContainText('Page 1 of 2');
    await page.locator('#btn-tx-next-page').click();
    await expect(page.locator('#tx-pagination-status')).toContainText('Page 2 of 2');
    await page.locator('#btn-tx-prev-page').click();

    // Sort Highest Amount -> ₹1,00,000 appears on Page 1 first row
    await page.locator('#tx-sort-select').selectOption('amount-desc');
    await expect(page.locator('#monthly-transactions-card tbody tr').first()).toContainText('₹1,00,000');

    // Filter Type -> Income Only shows 1 record
    await page.locator('#tx-type-filter-select').selectOption('income');
    await expect(page.locator('#monthly-transactions-card')).toContainText('1 records');
    await page.locator('#tx-type-filter-select').selectOption('expense');
    await expect(page.locator('#monthly-transactions-card')).toContainText('10 records');

    // Select all visible expenses and Bulk Delete -> 0 expense records, then Undo restores
    await page.locator('#checkbox-select-all-tx').check();
    await page.locator('#btn-bulk-delete-tx').click();
    await expect(page.locator('#monthly-transactions-card')).toContainText('0 records');
    await page.locator('#btn-toast-tx-undo').click();
    await expect(page.locator('#monthly-transactions-card')).toContainText('10 records');

    // Savings Goals CRUD & contribution
    await page.locator('#btn-add-savings-goal').click();
    await page.locator('#input-goal-title').fill('Laptop Upgrade');
    await page.locator('#input-goal-target').fill('100000');
    await page.locator('#input-goal-saved').fill('25000');
    await page.locator('#btn-save-goal').click();

    await expect(page.locator('#savings-goals-section')).toContainText('Laptop Upgrade');
    await expect(page.locator('#savings-goals-section')).toContainText('25%');

    const contributeBtn = page.locator('#savings-goals-section button[id^="btn-contribute-goal-"]').first();
    await contributeBtn.click();
    await page.locator('#savings-goals-section input[id^="input-goal-contribute-"]').first().fill('25000');
    await page.locator('#savings-goals-section button[id^="btn-confirm-goal-contribute-"]').first().click();

    await expect(page.locator('#savings-goals-section')).toContainText('₹50,000 saved');
    await expect(page.locator('#savings-goals-section')).toContainText('50%');
  });

  test('triggers monthly category budget notification strictly once per category per month', async ({
    page,
  }) => {
    await installMockFirebaseAuth(page);
    await signUpFreshUser(page, 'Meera Alerts', uniqueEmail('budget.notif'));
    await page.locator('#btn-onboarding-skip').click();

    // Set Groceries limit to ₹1,000
    await page.locator('#btn-edit-limit-Groceries').click();
    await page.locator('#category-card-groceries input[type="number"]').fill('1000');
    await page.locator('#category-card-groceries').getByRole('button', { name: 'Save', exact: true }).click();

    // First Groceries expense ₹850 (>= 80% default threshold) triggers 1 notification
    await page.locator('#btn-add-transaction-header').click();
    await page.locator('#input-new-tx-title').fill('Fresh Mart Produce');
    await page.locator('#input-new-tx-amount').fill('850');
    await page.locator('#select-new-tx-category').selectOption('Groceries');
    await page.locator('#btn-save-new-tx').click();

    await expect(page.locator('#badge-unread-notifications')).toHaveText('1');
    await expect(page.locator('#toast-budget-alert')).toContainText('Groceries');

    // Second Groceries expense ₹300 in the same month must NOT create a duplicate notification
    await page.locator('#btn-add-transaction-header').click();
    await page.locator('#input-new-tx-title').fill('Fresh Mart Milk & Bread');
    await page.locator('#input-new-tx-amount').fill('300');
    await page.locator('#select-new-tx-category').selectOption('Groceries');
    await page.locator('#btn-save-new-tx').click();

    await expect(page.locator('#badge-unread-notifications')).toHaveText('1');
    await page.locator('#btn-header-notifications').click();
    await expect(page.locator('#notifications-popover')).toContainText('Notifications (1)');
    await page.locator('#btn-mark-all-notifs-read').click();
    await expect(page.locator('#badge-unread-notifications')).toHaveCount(0);
  });

  test('imports CSV with interactive column mapping and detects duplicate rows on re-import', async ({
    page,
  }) => {
    await installMockFirebaseAuth(page);
    await signUpFreshUser(page, 'Vikram Import', uniqueEmail('csv.map'));
    await page.locator('#btn-onboarding-skip').click();

    const today = new Date().toISOString().split('T')[0];
    const customCsv = [
      'When,PayeeName,SpendINR,Channel',
      `${today},Metro Ticket Recharge,420,UPI`,
      `${today},Dmart Groceries,1650,Debit Card`,
    ].join('\n');

    await page.locator('#btn-header-more').click();
    await page.locator('#btn-open-import').click();

    await page.locator('#input-import-csv-file').setInputFiles({
      name: 'bank-export.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(customCsv, 'utf8'),
    });

    // Interactive column mapping panel appears
    await expect(page.locator('#csv-column-mapping-panel')).toBeVisible();
    await page.locator('#map-col-date').selectOption('0');
    await page.locator('#map-col-title').selectOption('1');
    await page.locator('#map-col-amount').selectOption('2');
    await page.locator('#map-col-payment-method').selectOption('3');

    await expect(page.locator('#import-preview-list')).toContainText('Metro Ticket Recharge');
    await expect(page.locator('#import-preview-list')).toContainText('Dmart Groceries');
    await page.locator('#btn-confirm-import-transactions').click();
    await expect(page.locator('#import-success-banner')).toContainText('Imported 2 transactions');

    // Re-upload overlapping CSV with 1 duplicate and 1 new row -> duplicate flagged & unchecked
    const overlappingCsv = [
      'When,PayeeName,SpendINR,Channel',
      `${today},Metro Ticket Recharge,420,UPI`,
      `${today},Apollo Pharmacy,890,Credit Card`,
    ].join('\n');

    await page.locator('#input-import-csv-file').setInputFiles({
      name: 'bank-export-overlap.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(overlappingCsv, 'utf8'),
    });
    await page.locator('#map-col-date').selectOption('0');
    await page.locator('#map-col-title').selectOption('1');
    await page.locator('#map-col-amount').selectOption('2');
    await page.locator('#map-col-payment-method').selectOption('3');

    await expect(page.locator('#import-duplicate-banner')).toContainText('1 duplicate transaction');
    await expect(
      page.locator('#import-preview-list label[data-duplicate="true"]')
    ).toContainText('Duplicate');
    await expect(
      page.locator('#import-preview-list label[data-duplicate="true"] input[type="checkbox"]')
    ).not.toBeChecked();
    await expect(
      page.locator('#import-preview-list label[data-duplicate="false"] input[type="checkbox"]')
    ).toBeChecked();

    await expect(page.locator('#btn-confirm-import-transactions')).toContainText('Import 1 Transaction');
  });
});

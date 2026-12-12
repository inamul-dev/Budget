import { expect, test } from '@playwright/test';
import fs from 'node:fs/promises';
import { installMockFirebaseAuth } from './helpers/mockFirebaseAuth';

function uniqueEmail(prefix: string): string {
  return `${prefix}.${Date.now()}.${Math.floor(Math.random() * 10000)}@example.com`;
}

async function createAndSignInVerifiedUser(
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

test.describe('BudgetPal Privacy, Legal Pages, Backup Controls & Account Isolation', () => {
  test('removes custom domain endpoints and hardcoded domain/IP/CNAME references', async ({
    request,
    page,
  }) => {
    const domainRes = await request.post('/api/domain/verify', {
      data: { hostname: 'example.com' },
    });
    expect(domainRes.status()).toBe(404);

    const robotsRes = await request.get('/robots.txt');
    expect(robotsRes.ok()).toBe(true);
    const robotsText = await robotsRes.text();
    expect(robotsText).not.toContain('budgetpal.app');
    expect(robotsText).not.toContain('199.36.158.100');

    const sitemapRes = await request.get('/sitemap.xml');
    expect(sitemapRes.ok()).toBe(true);
    const sitemapText = await sitemapRes.text();
    expect(sitemapText).not.toContain('budgetpal.app');

    for (const legalPath of ['/privacy', '/terms']) {
      await page.goto(legalPath);
      const headerPosition = await page
        .locator('header')
        .first()
        .evaluate((el) => window.getComputedStyle(el).position);
      expect(headerPosition).toBe('sticky');

      await expect(page.getByRole('navigation', { name: /contents/i })).toBeVisible();
      await expect(page.locator('body')).toContainText('Version History');
      await expect(page.locator('body')).toContainText('v2.1');
      await expect(page.locator('body')).toContainText('v1.0');
      await expect(page.locator('body')).not.toContainText('budgetpal.app');
      await expect(page.locator('body')).not.toContainText('199.36.158.100');
      await expect(page.locator('body')).not.toContainText('cname.');
      await expect(page.locator('body')).not.toContainText('Custom Domain');
    }
  });

  test('preserves user data across session-only sign-out, isolates second user, and supports first-run banner + Settings Export/Import/Clear', async ({
    page,
  }) => {
    await installMockFirebaseAuth(page);
    const emailA = uniqueEmail('qa.alice');
    const emailB = uniqueEmail('qa.bob');
    const password = 'vault forest harbor lantern';

    // 1. User A signs up -> sees First-Run Backup Banner + zero Custom Domain or Reset in More menu
    await createAndSignInVerifiedUser(page, 'Alice Vault', emailA, password);
    await expect(page.locator('#first-run-backup-banner')).toBeVisible();
    await expect(page.locator('footer')).not.toContainText('Custom Domain');

    await page.locator('#btn-header-more').click();
    await expect(page.locator('body')).not.toContainText('Domain');
    await expect(page.locator('#btn-open-reset')).toHaveCount(0);
    await page.keyboard.press('Escape');

    // 2. User A adds a distinct transaction ("Alice Grocery Run")
    await page.locator('#btn-add-transaction-header').click();
    await page.locator('#input-new-tx-title').fill('Alice Grocery Run');
    await page.locator('#input-new-tx-amount').fill('500');
    await page.locator('#btn-save-new-tx').click();
    await expect(page.locator('body')).toContainText('Alice Grocery Run');

    // Verify no passwords or session tokens are stored in localStorage
    const rawLocalDump = await page.evaluate(() => JSON.stringify(localStorage));
    expect(rawLocalDump).not.toContain(password);
    expect(rawLocalDump).not.toContain('budgetpal_session_token');

    // 3. Export backup from First-Run Backup Banner -> saves JSON file & dismisses banner
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('#btn-banner-export-backup').click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^budgetpal-backup-\d{4}-\d{2}-\d{2}\.json$/);
    const downloadedPath = await download.path();
    expect(downloadedPath).toBeTruthy();
    const exportedRaw = await fs.readFile(downloadedPath!, 'utf-8');
    expect(exportedRaw).toContain('Alice Grocery Run');
    await expect(page.locator('#first-run-backup-banner')).toHaveCount(0);

    // 4. Sign out -> check profile menu has updated Sign Out copy, then sign out
    await page.locator('#btn-header-profile').click();
    await page.locator('#btn-menu-open-profile').click();
    await page.locator('#tab-profile-data').click();
    await expect(page.locator('#profile-modal-card')).toContainText(
      'Ends your active session without deleting your saved local data.'
    );
    await expect(page.locator('#profile-modal-card')).not.toContainText(/bank sync/i);
    await page.locator('#btn-profile-signout').click();
    await expect(page.locator('#btn-auth-submit')).toBeVisible();

    // 5. User B signs up on the same browser -> MUST NEVER see Alice's transaction
    await createAndSignInVerifiedUser(page, 'Bob Isolated', emailB, password);
    await expect(page.locator('body')).not.toContainText('Alice Grocery Run');

    await page.locator('#btn-header-profile').click();
    await page.locator('#btn-header-signout').click();
    await expect(page.locator('#btn-auth-submit')).toBeVisible();

    // 6. User A logs back in -> Alice's saved data is STILL THERE
    await page.locator('#input-email').fill(emailA);
    await page.locator('#input-password').fill(password);
    await page.locator('#btn-auth-submit').click();
    await expect(page.locator('#btn-header-profile')).toBeVisible();
    await expect(page.locator('body')).toContainText('Alice Grocery Run');

    // 7. User A opens Danger zone -> Delete all transactions wipes Alice's transaction
    await page.locator('#btn-header-profile').click();
    await page.locator('#btn-menu-open-profile').click();
    await page.locator('#tab-profile-data').click();
    await expect(page.locator('#danger-zone-section')).toBeVisible();
    await page.locator('#btn-settings-delete-transactions').click();
    await page.locator('#input-confirm-delete-transactions').fill('DELETE ALL');
    await page.locator('#btn-confirm-delete-transactions').click();
    await expect(page.locator('#settings-data-status')).toContainText('deleted');
    await page.locator('#btn-profile-cancel').click();
    await expect(page.locator('body')).not.toContainText('Alice Grocery Run');

    // 8. User A imports the previously exported JSON backup -> restores "Alice Grocery Run"
    await page.locator('#btn-header-profile').click();
    await page.locator('#btn-menu-open-profile').click();
    await page.locator('#tab-profile-data').click();
    await page.locator('#input-settings-import-file').setInputFiles({
      name: 'budgetpal-backup.json',
      mimeType: 'application/json',
      buffer: Buffer.from(exportedRaw, 'utf-8'),
    });
    await expect(page.locator('#settings-data-status')).toContainText('Restored backup');
    await page.locator('#btn-profile-cancel').click();
    await expect(page.locator('body')).toContainText('Alice Grocery Run');
  });
});

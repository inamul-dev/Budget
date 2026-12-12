import { expect, Page, test } from '@playwright/test';
import { installMockFirebaseAuth } from './helpers/mockFirebaseAuth';

function uniqueEmail(prefix: string): string {
  return `${prefix}.${Date.now()}.${Math.floor(Math.random() * 10000)}@example.com`;
}

async function signUpAndSkipOnboarding(page: Page, name: string, prefix: string) {
  await page.goto('/');
  await page.getByRole('tab', { name: 'Sign up' }).click();
  await page.locator('#input-name').fill(name);
  await page.locator('#input-email').fill(uniqueEmail(prefix));
  await page.locator('#input-password').fill('cobalt harbor lantern river');
  await page.locator('#btn-auth-submit').click();
  await expect(page.locator('#btn-onboarding-skip')).toBeVisible({ timeout: 10000 });
  await page.locator('#btn-onboarding-skip').click();
}

async function assertNoHorizontalOverflow(page: Page, contextLabel: string) {
  const dims = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(
    dims.scrollWidth,
    `${contextLabel}: scrollWidth (${dims.scrollWidth}) exceeded innerWidth (${dims.innerWidth})`
  ).toBeLessThanOrEqual(dims.innerWidth);
}

test.describe('Accessibility, 360px Mobile, Performance, Resilience & SEO', () => {
  test('SEO metadata, robots.txt noindex on non-prod, copy audit & 1200x630 PNG OG image', async ({
    page,
  }) => {
    const response = await page.goto('/');
    expect(response?.status()).toBe(200);

    const seoCheck = await page.evaluate(() => {
      const canonical = document.querySelector('link[rel="canonical"]')?.getAttribute('href') || '';
      const ogUrl = document.querySelector('meta[property="og:url"]')?.getAttribute('content') || '';
      const ogImage =
        document.querySelector('meta[property="og:image"]')?.getAttribute('content') || '';
      const twitterImage =
        document.querySelector('meta[name="twitter:image"]')?.getAttribute('content') || '';
      const robots = document.querySelector('meta[name="robots"]')?.getAttribute('content') || '';
      const description =
        document.querySelector('meta[name="description"]')?.getAttribute('content') || '';
      const bodyText = document.body.innerText.toLowerCase();
      const rawHtml = document.documentElement.outerHTML.toLowerCase();
      return {
        canonical,
        ogUrl,
        ogImage,
        twitterImage,
        robots,
        description,
        hasHardcodedDomain: rawHtml.includes('budgetpal.app'),
        hasBankSyncClaim:
          description.toLowerCase().includes('bank sync') || bodyText.includes('bank syncing'),
      };
    });

    expect(seoCheck.hasHardcodedDomain).toBe(false);
    expect(seoCheck.hasBankSyncClaim).toBe(false);
    expect(seoCheck.canonical).toMatch(/^http:\/\/(127\.0\.0\.1|localhost):3000\/?$/);
    expect(seoCheck.ogUrl).toMatch(/^http:\/\/(127\.0\.0\.1|localhost):3000\/?$/);
    expect(seoCheck.robots.toLowerCase()).toContain('noindex');
    expect(seoCheck.robots.toLowerCase()).toContain('nofollow');
    expect(seoCheck.ogImage).toMatch(/\/og-image\.png$/);
    expect(seoCheck.twitterImage).toMatch(/\/og-image\.png$/);

    // Check robots.txt blocks indexing on localhost/staging/preview
    const robotsRes = await page.request.get('/robots.txt');
    expect(robotsRes.status()).toBe(200);
    const robotsText = await robotsRes.text();
    expect(robotsText).toContain('Disallow: /');

    // Check /og-image.png exists and is 1200x630 PNG via IHDR bytes
    const ogRes = await page.request.get('/og-image.png');
    expect(ogRes.status()).toBe(200);
    expect(ogRes.headers()['content-type']).toContain('image/png');
    const buf = await ogRes.body();
    expect(buf.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
    const width = buf.readUInt32BE(16);
    const height = buf.readUInt32BE(20);
    expect(width).toBe(1200);
    expect(height).toBe(630);
  });

  test('360px mobile layout: all views, legal pages, 404, and modals fit without horizontal overflow', async ({
    page,
  }) => {
    await installMockFirebaseAuth(page);
    await page.setViewportSize({ width: 360, height: 800 });

    // Login page at 360px
    await page.goto('/');
    await expect(page.locator('#btn-auth-submit')).toBeVisible();
    await assertNoHorizontalOverflow(page, 'LoginPage (Log in)');

    await page.getByRole('tab', { name: 'Sign up' }).click();
    await assertNoHorizontalOverflow(page, 'LoginPage (Sign up)');

    // Legal pages and 404 at 360px
    await page.goto('/privacy');
    await expect(page.locator('#main-content')).toBeVisible();
    await assertNoHorizontalOverflow(page, 'Privacy Policy');

    await page.goto('/terms');
    await expect(page.locator('#main-content')).toBeVisible();
    await assertNoHorizontalOverflow(page, 'Terms & Conditions');

    await page.goto('/nonexistent-route-404');
    await expect(page.locator('#not-found-card')).toBeVisible();
    await assertNoHorizontalOverflow(page, '404 NotFoundPage');
    await page.locator('#btn-404-home').click();

    // Sign up & enter Dashboard at 360px
    await signUpAndSkipOnboarding(page, 'Mira Mobile', 'mobile360');
    await expect(page.locator('#card-budget-health')).toBeVisible();
    await assertNoHorizontalOverflow(page, 'Monthly Dashboard empty state');

    // Add a transaction via mobile floating CTA -> verifies modal scrolls & fits 360px
    await page.locator('#btn-mobile-floating-add').click();
    await expect(page.locator('#add-transaction-modal-content')).toBeVisible();
    await assertNoHorizontalOverflow(page, 'AddTransactionModal at 360px');

    await page.locator('#input-new-tx-title').fill('Mobile Groceries Check');
    await page.locator('#input-new-tx-amount').fill('2500');
    await page.locator('#select-new-tx-category').selectOption('Groceries');
    await page.locator('#btn-save-new-tx').click();

    // Verify collapsed mobile transaction card fits 360px
    await expect(page.locator('#monthly-transactions-card')).toContainText('Mobile Groceries Check');
    await assertNoHorizontalOverflow(page, 'Monthly Dashboard with transaction cards');

    // Open mobile drawer -> open Reports modal
    await page.locator('#btn-mobile-menu-toggle').click();
    await expect(page.locator('#mobile-nav-drawer')).toBeVisible();
    await assertNoHorizontalOverflow(page, 'Mobile nav drawer');
    await page.locator('#mobile-nav-drawer').getByRole('button', { name: /Reports/i }).click();
    await expect(page.locator('#export-modal-content')).toBeVisible();
    await assertNoHorizontalOverflow(page, 'ReportsModal at 360px');
    await page.locator('#btn-close-export-modal').click();

    // Open mobile drawer -> AI Insights modal
    await page.locator('#btn-mobile-menu-toggle').click();
    await page.locator('#mobile-nav-drawer').getByRole('button', { name: /AI Insights/i }).click();
    await expect(page.locator('#ai-insights-modal-content')).toBeVisible();
    await assertNoHorizontalOverflow(page, 'AIAssistantModal at 360px');
    await page.locator('#btn-close-ai-modal').click();

    // Open mobile drawer -> Profile modal & switch through tabs at 360px
    await page.locator('#btn-mobile-menu-toggle').click();
    await page.locator('#mobile-nav-drawer').getByRole('button', { name: /Profile & Settings/i }).click();
    await expect(page.locator('#tab-profile-info')).toBeVisible();
    await assertNoHorizontalOverflow(page, 'ProfileModal Profile tab');
    await page.locator('#tab-profile-preferences').click();
    await assertNoHorizontalOverflow(page, 'ProfileModal Preferences tab');
    await page.locator('#tab-profile-security').click();
    await assertNoHorizontalOverflow(page, 'ProfileModal Security tab');
    await page.locator('#tab-profile-data').click();
    await assertNoHorizontalOverflow(page, 'ProfileModal Data tab');
    await page.locator('#btn-close-profile-modal').click();

    // Switch to Yearly & Life Roadmap via mobile nav drawer at 360px
    await page.locator('#btn-mobile-menu-toggle').click();
    await page.locator('#mobile-nav-drawer').getByRole('button', { name: 'Yearly' }).click();
    await expect(page.locator('#yearly-summary-banner')).toBeVisible();
    await assertNoHorizontalOverflow(page, 'Yearly view at 360px');

    await page.locator('#btn-mobile-menu-toggle').click();
    await page.locator('#mobile-nav-drawer').getByRole('button', { name: 'Life Roadmap' }).click();
    await expect(page.locator('#life-roadmap-banner')).toBeVisible();
    await assertNoHorizontalOverflow(page, 'Life Roadmap view at 360px');

    await page.locator('#btn-add-milestone').click();
    await expect(page.locator('#modal-add-milestone-title')).toBeVisible();
    await assertNoHorizontalOverflow(page, 'Add Milestone modal at 360px');
  });

  test('Accessibility: keyboard focus states, skip link, accessible names, >=4.5:1 contrast & SR chart summaries', async ({
    page,
  }) => {
    await installMockFirebaseAuth(page);
    await page.goto('/');

    // 1. Keyboard Tab lands on skip link on LoginPage with visible focus outline
    await page.keyboard.press('Tab');
    const activeInfo = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      const styles = el ? getComputedStyle(el) : null;
      return {
        className: el?.className || '',
        text: el?.innerText?.trim() || '',
        outlineStyle: styles?.outlineStyle || '',
      };
    });
    expect(activeInfo.className).toContain('skip-link');
    expect(activeInfo.text.toLowerCase()).toContain('skip to main content');
    expect(activeInfo.outlineStyle).not.toBe('none');

    // Sign up & inspect dashboard accessibility
    await signUpAndSkipOnboarding(page, 'Asha Access', 'a11y');

    // Add income + expense so donut, forecast, and budget health badges render
    await page.locator('#btn-add-transaction-header').click();
    await page.locator('#btn-tx-type-income').click();
    await page.locator('#input-new-tx-title').fill('Salary Credit');
    await page.locator('#input-new-tx-amount').fill('90000');
    await page.locator('#btn-save-new-tx').click();

    await page.locator('#btn-add-transaction-header').click();
    await page.locator('#btn-tx-type-expense').click();
    await page.locator('#input-new-tx-title').fill('Fresh Market');
    await page.locator('#input-new-tx-amount').fill('5000');
    await page.locator('#select-new-tx-category').selectOption('Groceries');
    await page.locator('#btn-save-new-tx').click();

    // Verify all visible buttons/links/selects have accessible names
    const missingNames = await page.evaluate(() => {
      const issues: string[] = [];
      const nodes = Array.from(document.querySelectorAll('button, a[href], select'));
      for (const node of nodes) {
        const el = node as HTMLElement;
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) continue;
        const ariaLabel = el.getAttribute('aria-label')?.trim() || '';
        const ariaLabelledBy = el.getAttribute('aria-labelledby')?.trim() || '';
        const text = el.innerText?.trim() || '';
        const title = el.getAttribute('title')?.trim() || '';
        let labelFor = '';
        if (el.id) {
          const lbl = document.querySelector(`label[for="${CSS.escape(el.id)}"]`) as HTMLElement | null;
          labelFor = lbl?.innerText?.trim() || '';
        }
        if (!ariaLabel && !ariaLabelledBy && !text && !title && !labelFor) {
          issues.push(`${el.tagName}#${el.id || '(no-id)'}.${el.className}`);
        }
      }
      return issues;
    });
    expect(missingNames, `Interactive controls missing accessible names: ${missingNames.join(', ')}`).toEqual([]);

    // Verify computed >= 4.5:1 WCAG contrast on primary emerald buttons & green badges
    const contrastResults = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 1;
      canvas.height = 1;
      const ctx = canvas.getContext('2d')!;

      function parseCssColor(str: string): [number, number, number, number] {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = 'rgba(0,0,0,0)';
        ctx.fillStyle = str;
        ctx.fillRect(0, 0, 1, 1);
        const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
        return [r, g, b, a / 255];
      }
      function relLum([r, g, b]: [number, number, number]) {
        const srgb = [r, g, b].map((v) => {
          const c = v / 255;
          return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
        });
        return 0.2126 * srgb[0] + 0.7152 * srgb[1] + 0.0722 * srgb[2];
      }
      function contrastRatio(fgStr: string, bgStr: string): number {
        const fg = parseCssColor(fgStr);
        const bg = parseCssColor(bgStr);
        const l1 = relLum([fg[0], fg[1], fg[2]]);
        const l2 = relLum([bg[0], bg[1], bg[2]]);
        return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
      }
      function getEffectiveBg(el: HTMLElement): string {
        let cur: HTMLElement | null = el;
        while (cur) {
          const bg = getComputedStyle(cur).backgroundColor;
          const [, , , a] = parseCssColor(bg);
          if (a > 0.1) return bg;
          cur = cur.parentElement;
        }
        return 'rgb(255, 255, 255)';
      }

      const targets = [
        document.querySelector('#btn-add-transaction-header') as HTMLElement | null,
        document.querySelector('#tab-btn-monthly') as HTMLElement | null,
        document.querySelector('#card-budget-health span.rounded-lg') as HTMLElement | null,
      ].filter(Boolean) as HTMLElement[];

      return targets.map((el) => {
        const cs = getComputedStyle(el);
        const bg = getEffectiveBg(el);
        return {
          id: el.id || el.innerText.trim(),
          ratio: Number(contrastRatio(cs.color, bg).toFixed(2)),
        };
      });
    });

    expect(contrastResults.length).toBeGreaterThanOrEqual(2);
    for (const item of contrastResults) {
      expect(item.ratio, `Contrast too low for ${item.id}: ${item.ratio}`).toBeGreaterThanOrEqual(4.5);
    }

    // Verify chart screen-reader summaries exist on Monthly (donut + forecast bar) and Life Roadmap
    await expect(page.locator('#monthly-expense-donut-section [role="img"] .sr-only')).toContainText(
      /Expense distribution donut chart/i
    );
    await expect(page.locator('#monthly-daily-chart-card [role="img"] .sr-only')).toContainText(
      /Daily cash flow chart/i
    );

    await page.locator('#tab-btn-life').click();
    await expect(page.locator('#life-trajectory-chart-card [role="img"] .sr-only')).toContainText(
      /Net worth trajectory chart/i
    );
  });

  test('Resilience & lazy loading: FX failure fallback, AI error states, 404 recovery & lazy Excel export', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await installMockFirebaseAuth(page);

    // Override FX endpoint with 500 error before visiting /
    let failFx = true;
    await page.route('**/api/exchange-rate', async (route) => {
      if (failFx) {
        return route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({ success: false, message: 'Upstream FX outage' }),
        });
      }
      const todayStr = new Date().toISOString().split('T')[0];
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          base: 'USD',
          target: 'INR',
          rate: 84.5,
          date: todayStr,
          updatedAt: new Date().toISOString(),
          source: 'ExchangeRate-API',
          isLive: true,
          cached: false,
        }),
      });
    });

    await signUpAndSkipOnboarding(page, 'Rohan Resilient', 'resilience');

    // FX outage banner appears gracefully with Retry CTA
    await expect(page.locator('#fx-fallback-banner')).toBeVisible();
    await expect(page.locator('#btn-retry-fx-rate')).toBeVisible();

    failFx = false;
    await page.locator('#btn-retry-fx-rate').click();
    await expect(page.locator('#fx-fallback-banner')).toHaveCount(0);

    // AI Insights: 503 unavailable state in Ask + 500 error state in Monthly review
    await page.route('**/api/ai/chat', async (route) => {
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({
          success: false,
          code: 'AI_UNAVAILABLE',
          message: 'Insights unavailable right now because AI key is missing.',
        }),
      });
    });
    await page.route('**/api/ai/advisor', async (route) => {
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({
          success: false,
          message: 'Temporary AI gateway error.',
        }),
      });
    });

    await page.locator('#btn-open-ai-friend').click();
    await expect(page.locator('#ai-insights-modal-content')).toBeVisible();
    await page.locator('#input-ai-ask').fill('How is my budget?');
    await page.locator('#btn-ai-ask-send').click();
    await expect(page.locator('#ai-ask-unavailable')).toContainText('Insights unavailable');

    await page.locator('#tab-ai-review').click();
    await expect(page.locator('#ai-review-error')).toContainText('Temporary AI gateway error');
    await expect(page.locator('#btn-retry-ai-review')).toBeVisible();
    await page.locator('#btn-close-ai-modal').click();

    // Add a transaction and test lazy-loaded Excel export in ReportsModal
    await page.locator('#btn-add-transaction-header').click();
    await page.locator('#input-new-tx-title').fill('Lazy Export Sample');
    await page.locator('#input-new-tx-amount').fill('1500');
    await page.locator('#btn-save-new-tx').click();

    await page.locator('#btn-header-more').click();
    await page.locator('#btn-open-export').click();
    await expect(page.locator('#export-modal-content')).toBeVisible();
    const downloadPromise = page.waitForEvent('download');
    await page.locator('#btn-report-download-excel').click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.xlsx$/);
    await page.locator('#btn-close-export-modal').click();

    // Unknown route shows accessible 404 page with Home recovery
    await page.goto('/does-not-exist-anywhere');
    await expect(page.locator('#not-found-card')).toBeVisible();
    await page.locator('#btn-404-home').click();
    await expect(page.locator('#card-budget-health')).toBeVisible();

    expect(pageErrors).toEqual([]);
  });
});

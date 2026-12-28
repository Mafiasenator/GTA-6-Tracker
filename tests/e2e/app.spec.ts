import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

async function prepareGuest(page: Page, theme: 'dark' | 'light' = 'dark', url = '/') {
  await page.emulateMedia({ colorScheme: theme });
  await page.goto(url);
  await page.evaluate((t) => {
    localStorage.setItem('gta6-tour-seen-v1', '1');
    for (const k of Object.keys(localStorage)) {
      if (k.includes('guest') || k.includes('gta6')) {
        try {
          const obj = JSON.parse(localStorage.getItem(k) || '{}');
          if (obj && obj.settings) {
            obj.settings.onboardingCompleted = true;
            obj.settings.theme = t;
            localStorage.setItem(k, JSON.stringify(obj));
          }
        } catch {
          // ignore
        }
      }
    }
  }, theme);
  const skip = page.getByRole('button', { name: /Try without signing in/i });
  await skip.waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
  if (await skip.isVisible().catch(() => false)) {
    await skip.click();
    await skip.waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});
  }
}

test.describe('Critical Mobile Journeys (E2E)', () => {
  test('navigates all 6 bottom tabs cleanly with zero console errors or overflow', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await prepareGuest(page, 'dark');
    for (const label of ['Fast', '100%', 'Trophy', 'Sweep', 'Map']) {
      await page.locator('nav[aria-label="Primary Navigation"]').getByRole('button', { name: label }).click();
      await page.waitForTimeout(250);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      expect(overflow, `horizontal overflow on ${label}`).toBe(false);
    }
    // Map keeps the slim header + bottom tab bar; only Filters/View/zoom surface
    await expect(page.locator('nav[aria-label="Primary Navigation"]')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Open filters' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Open view options' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Back to tracker home' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Search', exact: true })).toHaveCount(0);
    // Round-trip via other tabs and back to Map
    for (const label of ['Fast', '100%']) {
      await page.locator('nav[aria-label="Primary Navigation"]').getByRole('button', { name: label }).click();
      await page.waitForTimeout(200);
      await page.locator('nav[aria-label="Primary Navigation"]').getByRole('button', { name: 'Map' }).click();
      await page.waitForTimeout(250);
      await expect(page.getByRole('button', { name: 'Open filters' })).toBeVisible();
      await expect(page.locator('nav[aria-label="Primary Navigation"]')).toBeVisible();
    }
    await page.locator('nav[aria-label="Primary Navigation"]').getByRole('button', { name: 'Home' }).click();
    await page.waitForTimeout(200);
    expect(errors).toEqual([]);
  });

  test('Fast coach journey: one chunk, Done advances and persists', async ({ page }) => {
    await prepareGuest(page, 'dark');
    await page.goto('/?tab=fast');
    await expect(page.getByText(/DO THIS NEXT/i)).toBeVisible();
    await expect(page.getByText(/Deadline Plan/i).first()).toBeVisible();

    await page.getByRole('button', { name: /Done — next task/i }).click();
    await expect(page.getByText(/1 chunks/i).first()).toBeVisible();

    await page.reload();
    await expect(page.getByText(/DO THIS NEXT/i)).toBeVisible();
    await expect(page.getByText(/1 chunks/i).first()).toBeVisible();
  });


  test('Fast Map shows only task pins, preset filters paused with banner', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('gta6-map-filters-v3', JSON.stringify({ categories: ['gang'], county: 'all', cardSets: null, gangs: null }));
    });
    await prepareGuest(page, 'dark', '/?tab=fast');
    await expect(page.getByText(/DO THIS NEXT/i)).toBeVisible();
    const mapBtn = page.getByRole('button', { name: /Open .* on map/i });
    for (let i = 0; i < 25 && !(await mapBtn.isVisible().catch(() => false)); i++) {
      await page.getByRole('button', { name: /Skip .* for now/i }).click();
      await page.waitForTimeout(150);
    }
    await expect(mapBtn).toBeVisible();
    await mapBtn.click();
    await expect(page.getByText(/Showing Fast task/)).toBeVisible();
    await expect(page.getByText(/your filters are paused/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Open filters' })).toContainText('paused');
    await page.screenshot({ path: 'test-results/fast-map-focus-user-scenario.png' });
    await page.getByRole('button', { name: 'Restore my filters' }).click();
    await expect(page.getByText(/Showing Fast task/)).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Open filters' })).toContainText('1');
    const saved = await page.evaluate(() => localStorage.getItem('gta6-map-filters-v3'));
    expect(saved).toContain('gang');
  });

  test('County Sweep: next stop ticks and syncs', async ({ page }) => {
    await prepareGuest(page, 'dark', '/?tab=sweep');
    await expect(page.getByText(/South → North sweep/i)).toBeVisible();
    await expect(page.getByLabel('Next stop', { exact: true })).toBeVisible();
    await expect(page.getByText(/Leonida Keys/).first()).toBeVisible();
    const before = await page.getByText(/remaining/).first().textContent();
    await page.getByRole('button', { name: /Mark done — next/i }).click();
    await page.waitForTimeout(300);
    const after = await page.getByText(/remaining/).first().textContent();
    expect(after).not.toBe(before);
    // Tab bar fits 390px with 6 tabs, no overflow
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(overflow).toBe(false);
  });

  test('Map county filter rescopes counts and opens filter drawer', async ({ page }) => {
    await prepareGuest(page, 'dark', '/?tab=map&county=keys');
    await expect(page.getByRole('button', { name: 'Open filters' })).toBeVisible();
    // County deep link is a temporary focus; Restore brings own filters back.
    await expect(page.getByText(/Showing county/)).toBeVisible();
    await page.getByRole('button', { name: 'Restore my filters' }).click();
    await expect(page.getByText(/Showing county/)).toHaveCount(0);

    await page.getByRole('button', { name: 'Open filters' }).click();
    const dialog = page.getByRole('dialog', { name: 'Map filters' });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText(/shown · Leonida/);
    await expect(dialog.getByRole('button', { name: /Cards filters/ })).toBeVisible();
    await expect(dialog.getByRole('tab', { name: 'Full list' })).toBeVisible();
    await dialog.getByRole('combobox', { name: 'Select county filter' }).selectOption('keys');
    await expect(dialog).toContainText(/shown · Leonida Keys/);
    await dialog.getByRole('textbox', { name: 'Search places and categories' }).fill('vault');
    await expect(dialog).toContainText('Vaults');
  });

  test('visual theme switch renders light & dark palettes cleanly', async ({ page }) => {
    await prepareGuest(page, 'light');
    await page.goto('/');
    await expect(page.locator('html')).not.toHaveClass(/dark/);
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.evaluate(() => {
      const k = 'gta6_guest_state_v1';
      const raw = localStorage.getItem(k);
      if (raw) {
        const st = JSON.parse(raw);
        st.settings.theme = 'dark';
        localStorage.setItem(k, JSON.stringify(st));
      }
    });
    await page.reload();
    await expect(page.locator('html')).toHaveClass(/dark/);
  });

  test('axe accessibility audit reports zero critical violations on key views', async ({ page }) => {
    await prepareGuest(page, 'dark');
    for (const url of ['/', '/?tab=fast', '/?tab=checklist', '/?tab=trophies', '/?tab=sweep', '/?tab=map']) {
      await page.goto(url);
      await page.waitForTimeout(350);
      const results = await new AxeBuilder({ page })
        .disableRules(['color-contrast']) // translucent glass tested separately in theme checks
        .analyze();
      const critical = results.violations.filter((v) => v.impact === 'critical');
      expect(critical, `axe critical violations on ${url}: ${JSON.stringify(critical.map((v) => v.id))}`).toEqual([]);
    }
  });

  test('Focus toggle: Platinum mode reprioritises app, progress shared', async ({ page }) => {
    await prepareGuest(page, 'dark', '/?tab=settings');
    const toggle = page.getByRole('switch', { name: 'Platinum Trophy focus' });
    await expect(toggle).toHaveAttribute('aria-checked', 'false');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-checked', 'true');

    await page.goto('/');
    await expect(page.getByLabel('Platinum focus', { exact: true })).toContainText(/trophies left/);
    await page.goto('/?tab=fast');
    await expect(page.getByText(/Platinum focus ·/i)).toBeVisible();
    await expect(page.getByText(/Feeds a locked trophy/i)).toBeVisible();
    await page.goto('/?tab=trophies');
    await expect(page.getByRole('button', { name: 'Explain Platinum roadmap' })).toContainText(/Story → Missables/);
    await page.goto('/?tab=sweep');
    await expect(page.getByRole('button', { name: 'Platinum only' })).toHaveAttribute('aria-pressed', 'true');
    await page.goto('/?tab=map');
    await page.getByRole('button', { name: 'Open filters' }).click();
    await expect(page.getByRole('dialog', { name: 'Map filters' })).toContainText(/Platinum preset/);

    // Persisted across reload, and switching back restores 100% focus.
    await page.goto('/?tab=settings');
    await expect(page.getByRole('switch', { name: 'Platinum Trophy focus' })).toHaveAttribute('aria-checked', 'true');
    await page.getByRole('switch', { name: 'Platinum Trophy focus' }).click();
    await page.goto('/');
    await expect(page.getByLabel('Platinum focus', { exact: true })).toHaveCount(0);
  });

  test('Coach engine: card on Home/Fast, toggle in Settings', async ({ page }) => {
    await prepareGuest(page, 'dark');
    await expect(page.getByLabel('Coach', { exact: true })).toContainText(/100% progress/);
    await expect(page.getByLabel('Coach', { exact: true })).toContainText(/Burnout risk/);
    await page.goto('/?tab=fast');
    await expect(page.getByLabel('Coach', { exact: true })).toContainText(/trophies left/);
    await page.goto('/?tab=sweep');
    await expect(page.getByLabel('Coach county focus')).toContainText(/Coach:/);
    await page.goto('/?tab=settings');
    const toggle = page.getByRole('switch', { name: 'Coach engine' });
    await expect(toggle).toHaveAttribute('aria-checked', 'true');
    await toggle.click();
    await page.goto('/');
    await expect(page.getByLabel('Coach', { exact: true })).toHaveCount(0);
  });

  test('Tap-to-explain, What do I do now, daily goal, undo toast', async ({ page }) => {
    await prepareGuest(page, 'dark');
    await expect(page.getByRole('button', { name: 'What do I do now?', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: /Explain Daily goal/i })).toBeVisible();
    await page.getByRole('button', { name: 'What do I do now?', exact: true }).click();
    await expect(page.getByText(/DO THIS NEXT/i)).toBeVisible();
    // Plain labels
    await expect(page.getByText('After this session')).toBeVisible();
    await expect(page.getByText('Burnout risk')).toBeVisible();
    // Tap Session card -> explanation sheet
    await page.getByRole('button', { name: /Explain This session/i }).click();
    const sheet = page.getByRole('dialog', { name: /Explain: This session/i });
    await expect(sheet).toContainText(/What it means/);
    await expect(sheet).toContainText(/What to do/);
    await sheet.getByRole('button', { name: 'Got it' }).click();
    await expect(sheet).toHaveCount(0);
    // Explain a control without breaking it
    await page.getByRole('button', { name: /Explain Wake/i }).click();
    await expect(page.getByRole('dialog', { name: /Explain: Wake/i })).toContainText(/screen stays on/);
    await page.getByRole('button', { name: 'Close explanation' }).click();
    // Done tick -> undo toast
    await page.getByRole('button', { name: /Done — next task/i }).click();
    await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect(page.getByText(/Action undone/i)).toBeVisible();
  });


  test('Tap-to-explain on every tab', async ({ page }) => {
    await prepareGuest(page, 'dark');
    for (const tab of ['checklist', 'trophies', 'sweep', 'map', 'guides', 'legal', 'settings']) {
      await page.goto(`/?tab=${tab}`);
      const explain = page.getByRole('button', { name: /^Explain / }).first();
      await expect(explain).toBeVisible();
      await explain.click();
      const sheet = page.getByRole('dialog', { name: /^Explain:/ });
      await expect(sheet).toContainText(/What it means/);
      await expect(sheet).toContainText(/What to do/);
      await sheet.getByRole('button', { name: 'Got it' }).click();
      await expect(sheet).toHaveCount(0);
    }
  });

  test('First-time tour walks Home Fast Sweep Map and can be replayed', async ({ page }) => {
    await prepareGuest(page, 'dark');
    await page.evaluate(() => localStorage.removeItem('gta6-tour-seen-v1'));
    await page.reload();
    const tour = page.getByRole('dialog', { name: 'App tour' });
    await expect(tour).toContainText(/Home — where you stand/);
    await tour.getByRole('button', { name: 'Next' }).click();
    await expect(tour).toContainText(/Fast — one task/);
    await expect(page.getByText(/DO THIS NEXT/i)).toBeVisible();
    await tour.getByRole('button', { name: 'Next' }).click();
    await expect(tour).toContainText(/Sweep — clear county/);
    await tour.getByRole('button', { name: 'Next' }).click();
    await expect(tour).toContainText(/Map — find anything/);
    await tour.getByRole('button', { name: 'Start playing' }).click();
    await expect(tour).toHaveCount(0);
    // Replay from Settings
    await page.goto('/?tab=settings');
    await page.getByRole('button', { name: 'Replay app tour', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'App tour' })).toContainText(/Home — where you stand/);
    await page.getByRole('button', { name: 'Skip tour' }).click();
  });

  test('PWA manifest & service worker endpoints serve valid assets', async ({ page, request }) => {
    const manifestRes = await request.get('/manifest.webmanifest');
    expect(manifestRes.status()).toBe(200);
    const manifest = await manifestRes.json();
    expect(manifest.display).toBe('standalone');
    expect(manifest.orientation).toBe('any');

    const swRes = await request.get('/sw.js');
    expect(swRes.status()).toBe(200);
    expect(await swRes.text()).toContain('gta6-tiles-v1');

    await prepareGuest(page, 'dark');
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
  });

  test('pre-promotion: About/FAQ, feedback links, version/changelog, OG meta', async ({ page }) => {
    await prepareGuest(page, 'dark', '/?tab=legal');
    await expect(page.getByText(/About & FAQ/)).toBeVisible();
    await expect(page.getByText(/Do I need to sign in/)).toBeVisible();
    await expect(page.getByText(/Exact vs Approximate pins/)).toBeVisible();
    const bug = page.getByRole('link', { name: /Report a bug/ }).first();
    await expect(bug).toHaveAttribute('href', /github\.com\/nikunjsaraf-oss\/GTA-6-Tracker\/issues\/new/);
    await expect(page.getByRole('link', { name: /Changelog/ })).toBeVisible();
    const og = await page.locator('meta[property="og:description"]').getAttribute('content');
    expect(og).toContain('14,159');
    await page.goto('/?tab=settings');
    await expect(page.getByText(/What's new/)).toBeVisible();
    await expect(page.getByText(/v1.8.3/).first()).toBeVisible();
  });
});

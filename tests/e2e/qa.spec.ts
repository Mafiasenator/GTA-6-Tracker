/**
 * QA Area D — extra e2e journeys beyond app.spec.ts: invalid/legacy deep
 * links, corrupted localStorage recovery, keyboard navigation, viewport
 * overflow, axe on every tab, offline-ish persistence, console errors.
 * Run: npx playwright test tests/e2e/qa.spec.ts --project=chromium-mobile
 * (after `npm run build`; playwright.config serves vite preview).
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

async function prepareGuest(page: Page, url = '/') {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto(url);
  await page.evaluate(() => {
    localStorage.setItem('gta6-tour-seen-v1', '1');
    for (const k of Object.keys(localStorage)) {
      if (k.includes('guest') || k.includes('gta6')) {
        try {
          const obj = JSON.parse(localStorage.getItem(k) || '{}');
          if (obj && obj.settings) {
            obj.settings.onboardingCompleted = true;
            obj.settings.theme = 'dark';
            localStorage.setItem(k, JSON.stringify(obj));
          }
        } catch { /* corrupted-storage tests rely on this staying broken */ }
      }
    }
  });
  const skip = page.getByRole('button', { name: /Try without signing in/i });
  await skip.waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
  if (await skip.isVisible().catch(() => false)) {
    await skip.click();
    await skip.waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});
  }
}

function watchErrors(page: Page) {
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('dialog', (d) => { void d.dismiss(); pageErrors.push(`unexpected dialog: ${d.message()}`); });
  return { pageErrors, consoleErrors };
}

const nav = (page: Page) => page.locator('nav[aria-label="Primary Navigation"]');

test.describe('QA deep links', () => {
  test('invalid ?tab= values fall back to dashboard without errors', async ({ page }) => {
    const { pageErrors } = watchErrors(page);
    for (const tab of ['bogus', '', 'MAP', 'dashboard/../settings', '<script>alert(1)</script>', 'map%00']) {
      await prepareGuest(page, `/?tab=${encodeURIComponent(tab)}`);
      await expect(nav(page)).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
    }
    expect(pageErrors).toEqual([]);
  });

  test('legacy ?tab= aliases land on their successor sections', async ({ page }) => {
    const { pageErrors } = watchErrors(page);
    await prepareGuest(page, '/?tab=planner');
    await expect(page.getByText(/DO THIS NEXT/i)).toBeVisible();
    await page.goto('/?tab=spotlight');
    await expect(page.getByRole('button', { name: 'Open filters' })).toBeVisible();
    for (const tab of ['play', 'missables', 'journal', 'gallery']) {
      await page.goto(`/?tab=${tab}`);
      await expect(nav(page)).toBeVisible();
    }
    expect(pageErrors).toEqual([]);
  });

  test('map deep links: valid category/pin focus, bogus params ignored', async ({ page }) => {
    const { pageErrors } = watchErrors(page);
    await prepareGuest(page, '/?tab=map&category=vault');
    await expect(page.getByText(/Showing linked pin/)).toBeVisible();
    await page.getByRole('button', { name: 'Restore my filters' }).click();
    await expect(page.getByText(/Showing linked pin/)).toHaveCount(0);

    await page.goto('/?tab=map&pin=pin-vlt-lombank-dt');
    await expect(page.getByRole('dialog', { name: /Lombank/ })).toBeVisible();

    expect(pageErrors).toEqual([]);
  });

  // BUG (App.tsx:206 + MapView.tsx:472): App passes unvalidated
  // pin/category/county deep-link params into mapFocus and MapView sets
  // focusOverride before checking any pin matched, so a bogus link shows
  // "Showing linked pin · Only 0 pins shown" over an empty map until
  // Restore is tapped. MapView's own URL parsing (line 484) validates,
  // but the App path bypasses it.
  test('bogus map deep-link params do not empty the map', async ({ page }) => {
    test.fail(true, 'Known bug: unvalidated deep-link focus empties map (App.tsx:206)');
    await prepareGuest(page, '/?tab=map&category=bogus&county=atlantis&pin=no-such-pin&z=abc&x=NaN');
    await expect(page.getByRole('button', { name: 'Open filters' })).toBeVisible();
    await expect(page.getByText(/Showing linked pin|Showing county/)).toHaveCount(0);
  });

  test('browser back/forward restores tab sections', async ({ page }) => {
    await prepareGuest(page, '/');
    await nav(page).getByRole('button', { name: 'Fast' }).click();
    await expect(page.getByText(/DO THIS NEXT/i)).toBeVisible();
    await nav(page).getByRole('button', { name: 'Map' }).click();
    await expect(page.getByRole('button', { name: 'Open filters' })).toBeVisible();
    await page.goBack();
    await expect(page.getByText(/DO THIS NEXT/i)).toBeVisible();
    await page.goForward();
    await expect(page.getByRole('button', { name: 'Open filters' })).toBeVisible();
  });
});

test.describe('QA corrupted storage recovery', () => {
  test('corrupt guest/SWR/map storage boots clean on Home and Map', async ({ page }) => {
    const { pageErrors } = watchErrors(page);
    await page.addInitScript(() => {
      localStorage.setItem('gta6-tour-seen-v1', '1');
      localStorage.setItem('gta6_guest_state_v1', '{corrupt json');
      localStorage.setItem('gta6_swr_last_uid_v1', 'uid-x');
      localStorage.setItem('gta6_swr_state_v1:uid-x', '["not","a","state"]');
      localStorage.setItem('gta6-map-filters-v3', '{"categories":"vault","county":42}');
      localStorage.setItem('gta6-map-favourites-v1', '{"x":1}');
      localStorage.setItem('gta6-map-camera-v1', '{"lat":"north"}');
      localStorage.setItem('gta6-map-prefs-v4', 'null');
    });
    await prepareGuest(page, '/');
    await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
    // Corrupt guest save means onboarding modal returns on each load;
    // prepareGuest dismisses it again.
    await prepareGuest(page, '/?tab=map');
    await expect(page.getByRole('button', { name: 'Open filters' })).toBeVisible();
    await page.getByRole('button', { name: 'Open filters' }).click();
    await expect(page.getByRole('dialog', { name: 'Map filters' })).toBeVisible();
    expect(pageErrors).toEqual([]);
  });

  test('wrong-typed guest state is sanitised, progress fields default safely', async ({ page }) => {
    const { pageErrors } = watchErrors(page);
    await page.addInitScript(() => {
      localStorage.setItem('gta6-tour-seen-v1', '1');
      localStorage.setItem('gta6_guest_state_v1', JSON.stringify({
        checklist: 'nope', trophies: [1, 2], settings: 42, customPins: [{ x: 'east' }],
        hiddenPinIds: 'all', journal: {}, lastSavedAt: 12345,
      }));
    });
    await prepareGuest(page, '/?tab=checklist');
    await expect(nav(page)).toBeVisible();
    await page.goto('/?tab=trophies');
    await expect(nav(page)).toBeVisible();
    expect(pageErrors).toEqual([]);
  });
});

test.describe('QA keyboard + search safety', () => {
  test('single-key tab shortcuts, Ctrl+K search, Escape closes, typing does not navigate', async ({ page }) => {
    await prepareGuest(page, '/');
    await page.keyboard.press('m');
    await expect(page.getByRole('button', { name: 'Open filters' })).toBeVisible();
    await page.keyboard.press('f');
    await expect(page.getByText(/DO THIS NEXT/i)).toBeVisible();
    await page.keyboard.press('1');
    await page.waitForTimeout(250);
    await page.keyboard.press('2');
    await page.waitForTimeout(250);
    await page.keyboard.press('d');
    await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();

    await page.keyboard.press('Control+k');
    const search = page.getByRole('dialog', { name: 'Global search' });
    await expect(search).toBeVisible();
    const input = search.getByRole('textbox', { name: /Search trophies/ });
    await input.fill('m'); // typing a shortcut letter must not navigate away
    await expect(search).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(search).toHaveCount(0);
  });

  test('search query with HTML payload renders as text, injects nothing', async ({ page }) => {
    const { pageErrors } = watchErrors(page);
    await prepareGuest(page, '/');
    await page.keyboard.press('Control+k');
    const search = page.getByRole('dialog', { name: 'Global search' });
    await search.getByRole('textbox', { name: /Search trophies/ })
      .fill('<img src=x onerror="alert(1)"><script>alert(2)</script>');
    await page.waitForTimeout(400);
    await expect(search.locator('img[src="x"]')).toHaveCount(0);
    await expect(search.locator('script')).toHaveCount(0);
    expect(pageErrors).toEqual([]);
  });

  // BUG (MapView.tsx:1218): aria-modal map dialogs ignore Escape.
  test('Escape closes map filters dialog', async ({ page }) => {
    test.fail(true, 'Known bug: MapView dialogs have no Escape handler (qa-map.test.tsx)');
    await prepareGuest(page, '/?tab=map');
    await page.getByRole('button', { name: 'Open filters' }).click();
    await expect(page.getByRole('dialog', { name: 'Map filters' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'Map filters' })).toHaveCount(0);
  });
});

test.describe('QA viewports + axe + console', () => {
  test('no horizontal overflow at 375 / 768 / 1440 across tabs', async ({ page }) => {
    const { pageErrors } = watchErrors(page);
    await prepareGuest(page, '/');
    for (const width of [375, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      for (const tab of ['dashboard', 'fast', 'checklist', 'trophies', 'map', 'settings']) {
        await page.goto(tab === 'dashboard' ? '/' : `/?tab=${tab}`);
        await page.waitForTimeout(300);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        );
        expect(overflow, `overflow ${overflow}px at ${width}px on ${tab}`).toBeLessThanOrEqual(1);
        await expect(nav(page)).toBeVisible();
      }
    }
    expect(pageErrors).toEqual([]);
  });

  test('axe: zero critical violations on every tab', async ({ page }) => {
    await prepareGuest(page, '/');
    for (const tab of ['dashboard', 'fast', 'checklist', 'trophies', 'map', 'guides', 'legal', 'settings']) {
      await page.goto(tab === 'dashboard' ? '/' : `/?tab=${tab}`);
      await page.waitForTimeout(350);
      const results = await new AxeBuilder({ page })
        .disableRules(['color-contrast']) // translucent glass, as in app.spec.ts
        .analyze();
      const critical = results.violations.filter((v) => v.impact === 'critical');
      expect(critical, `axe critical on ${tab}: ${critical.map((v) => v.id).join(',')}`).toEqual([]);
    }
  });

  test('full tab tour produces no page errors or app console errors', async ({ page }) => {
    const { pageErrors, consoleErrors } = watchErrors(page);
    await prepareGuest(page, '/');
    for (const label of ['Fast', '100%', 'Trophy', 'Map', 'Home']) {
      await nav(page).getByRole('button', { name: label }).click();
      await page.waitForTimeout(300);
    }
    expect(pageErrors).toEqual([]);
    // External analytics/beacon network noise is not an app error.
    const appErrors = consoleErrors.filter(
      (e) => !/cloudflareinsights|Access-Control-Allow-Origin|interactive-widget|favicon|net::ERR|Failed to load resource/i.test(e),
    );
    expect(appErrors).toEqual([]);
  });
});

test.describe('QA offline-ish persistence', () => {
  test('progress made offline survives reconnect + reload', async ({ page, context }) => {
    const { pageErrors } = watchErrors(page);
    await prepareGuest(page, '/?tab=fast');
    await expect(page.getByText(/DO THIS NEXT/i)).toBeVisible();
    await context.setOffline(true);
    await page.getByRole('button', { name: /Done — next task/i }).click();
    await expect(page.getByText(/1 chunks/i).first()).toBeVisible();
    // Tab switching still works fully offline (bundled SPA, guest storage).
    await nav(page).getByRole('button', { name: 'Home' }).click();
    await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
    const guest = await page.evaluate(() => localStorage.getItem('gta6_guest_state_v1'));
    expect(guest).toBeTruthy();
    await context.setOffline(false);
    await page.reload();
    await page.goto('/?tab=fast');
    await expect(page.getByText(/1 chunks/i).first()).toBeVisible();
    expect(pageErrors).toEqual([]);
  });
});

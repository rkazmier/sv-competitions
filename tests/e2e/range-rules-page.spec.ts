import { expect, test } from '@playwright/test';

// SPEC-014 §6.8: publiczny regulamin strzelnicy na /regulamin-strzelnicy/. Strona statyczna — bez Supabase.
test.describe('regulamin strzelnicy', () => {
  test('AC-32, AC-34: bez logowania — H1, rozdziały jako h2, treść z książki, tytuł, bez noindex', async ({ page }) => {
    await page.goto('/regulamin-strzelnicy/');
    await expect(page).toHaveTitle(/^Regulamin strzelnicy — Steel Valley/);
    const main = page.getByRole('main');
    await expect(main.getByRole('heading', { level: 1 })).toHaveText('Regulamin strzelnicy');
    await expect(main.getByRole('heading', { level: 2 }).first()).toHaveText(/^Rozdział 1\./);
    await expect(main.getByRole('heading', { level: 4 })).toHaveCount(0);
    await expect(main).toContainText('Strzelanie rozpoczyna się wyłącznie na komendę prowadzącego strzelanie.');
    await expect(page.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(0);
  });

  test('AC-32: 320 px — wąska kolumna bez poziomego przewijania', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await page.goto('/regulamin-strzelnicy/');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });

  for (const path of ['/', '/oferta/', '/polityka-prywatnosci/']) {
    test(`AC-33: stopka na ${path} prowadzi do /regulamin-strzelnicy/`, async ({ page }) => {
      await page.goto(path);
      await page.getByRole('contentinfo').getByRole('link', { name: 'Regulamin strzelnicy' }).click();
      await expect(page).toHaveURL(/\/regulamin-strzelnicy\/$/);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Regulamin strzelnicy');
    });
  }
});

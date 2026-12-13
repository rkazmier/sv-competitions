import { expect, test, type Page } from '@playwright/test';
import { hasLocalSupabase } from './support/supabase';

// SPEC-014 US-3 (#227): kalendarz na stronie głównej — filtry kategorii i wiersze wpisów. Dane z supabase/seed.sql.
test.skip(!hasLocalSupabase && !process.env.CI, 'Brak lokalnego Supabase (supabase start + zmienne środowiskowe)');

const calendar = (page: Page) => page.locator('#kalendarz');
const filters = (page: Page) => calendar(page).getByRole('group', { name: 'Filtruj według kategorii' });
const visibleRows = (page: Page) => calendar(page).locator('article.entry-card:visible');

test('SPEC-014 AC-13: pigułki „Wszystkie”, „Zawody Steel Valley” i kategorie wpisów, „Wszystkie” wybrana', async ({ page }) => {
  await page.goto('/');
  // SPEC-017 AC-1, AC-6: bez numeru sekcji, H2 „Kalendarz” widoczny
  await expect(calendar(page).getByText(/01\s— Kalendarz strzelnicy/)).toHaveCount(0);
  await expect(calendar(page).getByRole('heading', { level: 2, name: 'Kalendarz', exact: true })).toBeVisible();
  const chips = filters(page).getByRole('button');
  await expect(chips.nth(0)).toHaveText('Wszystkie');
  await expect(chips.nth(0)).toHaveAttribute('aria-pressed', 'true');
  await expect(chips.nth(1)).toHaveText('Zawody Steel Valley');
  await expect(filters(page).getByRole('button', { name: 'Kategoria przykładowa', exact: true })).toHaveAttribute('aria-pressed', 'false');
  const labels = (await chips.allTextContents()).slice(2);
  expect(labels).toEqual([...labels].sort((a, b) => a.localeCompare(b, 'pl')));
  expect((await chips.first().boundingBox())!.height).toBeGreaterThanOrEqual(44);
});

test('SPEC-014 AC-14: filtr pokazuje tylko wpisy kategorii, ukrywa puste miesiące i podaje liczbę wpisów', async ({ page }) => {
  await page.goto('/');
  const all = await visibleRows(page).count();
  const competitions = filters(page).getByRole('button', { name: 'Zawody Steel Valley', exact: true });
  await competitions.click();
  await expect(competitions).toHaveAttribute('aria-pressed', 'true');
  await expect(filters(page).getByRole('button', { name: 'Wszystkie' })).toHaveAttribute('aria-pressed', 'false');

  const rows = visibleRows(page);
  const count = await rows.count();
  expect(count).toBeGreaterThan(0);
  expect(count).toBeLessThan(all);
  for (const kind of await rows.locator('.entry-kind').allTextContents()) expect(kind).toBe('Zawody Steel Valley');
  await expect(calendar(page).getByRole('status')).toHaveText(new RegExp(`^Pokazano ${count} wpis(y|ów)?\\.$`));
  // AC-14: każdy widoczny miesiąc ma co najmniej jeden widoczny wpis
  for (const month of await calendar(page).locator('section.calendar-month:visible').all()) {
    await expect(month.locator('article.entry-card:visible').first()).toBeVisible();
  }

  await filters(page).getByRole('button', { name: 'Wszystkie' }).click();
  await expect(visibleRows(page)).toHaveCount(all);
});

test('SPEC-014 AC-15: filtr bez wyników — „Brak wpisów w tej kategorii.” i „Pokaż wszystkie”', async ({ page }) => {
  await page.goto('/');
  const all = await visibleRows(page).count();
  // Symulacja nocnej przebudowy: wpisy kategorii zniknęły, pigułka została
  await page.locator('li[data-filter-key="category:Kategoria przykładowa"]').evaluateAll((items) => items.forEach((item) => item.remove()));
  await filters(page).getByRole('button', { name: 'Kategoria przykładowa', exact: true }).click();
  await expect(calendar(page).getByRole('status')).toHaveText('Brak wpisów w tej kategorii.');
  await expect(visibleRows(page)).toHaveCount(0);
  await calendar(page).getByRole('button', { name: 'Pokaż wszystkie' }).click();
  await expect(filters(page).getByRole('button', { name: 'Wszystkie' })).toBeFocused();
  await expect(filters(page).getByRole('button', { name: 'Wszystkie' })).toHaveAttribute('aria-pressed', 'true');
  expect(await visibleRows(page).count()).toBeGreaterThan(0);
  expect(await visibleRows(page).count()).toBeLessThanOrEqual(all);
});

test.describe('bez JavaScriptu', () => {
  test.use({ javaScriptEnabled: false });

  test('SPEC-014 AC-16: pełna lista bez filtrów', async ({ page }) => {
    await page.goto('/');
    await expect(calendar(page).locator('[data-calendar-filters]')).toBeHidden();
    await expect(calendar(page).locator('article.entry-card').first()).toBeVisible();
    await expect(calendar(page).locator('li[data-filter-key]:visible')).toHaveCount(await calendar(page).locator('li[data-filter-key]').count());
  });
});

for (const width of [320, 1280]) {
  test.describe(`${width} px`, () => {
    test.use({ viewport: { width, height: 800 } });

    test('SPEC-014 AC-17: wiersz — dzień 40 px Mono, eyebrow, tag, tytuł, meta i przycisk (desktop: po prawej, telefon: pod treścią)', async ({ page }) => {
      await page.goto('/');
      const row = calendar(page).locator('article.entry-card--competition').first();
      const day = row.locator('.entry-day-number');
      const style = await day.evaluate((el) => [getComputedStyle(el).fontSize, getComputedStyle(el).fontFamily]);
      expect(style[0]).toBe('40px');
      expect(style[1]).toContain('JetBrains Mono');
      await expect(row.locator('.entry-day-label')).toHaveText(/^\S+ · \S+$/);
      await expect(row.locator('.entry-kind')).toHaveText('Zawody Steel Valley');
      await expect(row.getByRole('heading', { level: 4 })).toBeVisible();
      await expect(row.locator('time')).toBeVisible();

      const body = (await row.locator('.entry-body').boundingBox())!;
      const button = (await row.getByRole('link', { name: /Szczegóły zawodów/ }).boundingBox())!;
      if (width >= 960) expect(button.x).toBeGreaterThanOrEqual(body.x + body.width);
      else expect(button.y).toBeGreaterThanOrEqual(body.y + body.height);
      expect(button.height).toBeGreaterThanOrEqual(44);

      const layout = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
      expect(layout[0]).toBeLessThanOrEqual(layout[1]);
    });
  });
}

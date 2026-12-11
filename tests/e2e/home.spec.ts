import { expect, test, type Page } from '@playwright/test';
import { hasLocalSupabase } from './support/supabase';

// SPEC-014 §6.7: strona główna — hero, karta „Najbliższe zawody”, linijka dystansu, pasek statusu (#226).
// Godziny otwarcia są podmienione (page.route) — są wspólne dla całej bazy, a testy nie mogą zależeć od dnia tygodnia.

const WARSAW_TODAY = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Warsaw' }).format(new Date());

async function mockHours(page: Page, hours: { opens_at: string | null; closes_at: string | null }, blocked: object[] = []) {
  const weekday = ((new Date(`${WARSAW_TODAY()}T00:00:00Z`).getUTCDay() + 6) % 7) + 1;
  await page.route(/\/rest\/v1\/opening_hours\?/, (route) => route.fulfill({ json: [{ weekday, ...hours }] }));
  await page.route(/\/rest\/v1\/opening_hours_exceptions\?/, (route) => route.fulfill({ json: [] }));
  await page.route('**/rest/v1/rpc/range_blocked_between', (route) => route.fulfill({ json: blocked }));
}

const statusBar = (page: Page) => page.getByRole('region', { name: 'Informacje o strzelnicy' });

test('SPEC-014 AC-6: hero — eyebrow, H1, lead i przyciski do #kalendarz i /oferta/', async ({ page }) => {
  await page.goto('/');
  const main = page.getByRole('main');
  await expect(main.getByText('Morawy Wielkie · strzelnica długodystansowa')).toBeVisible();
  await expect(main.getByRole('heading', { level: 1 })).toHaveText('Precyzja, która zaczyna się daleko stąd.');
  const brass = await main.locator('h1 .brass').evaluate((el) => getComputedStyle(el).color);
  expect(brass).toBe('rgb(201, 161, 90)'); // --color-highlight
  expect(await main.locator('.hero').evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(14, 17, 20)'); // --color-dark

  const calendar = main.getByRole('link', { name: 'Zobacz kalendarz', exact: true });
  await expect(calendar).toHaveAttribute('href', '#kalendarz');
  expect((await calendar.boundingBox())!.height).toBeGreaterThanOrEqual(48);
  await expect(main.getByRole('link', { name: 'Kup karnet', exact: true })).toHaveAttribute('href', '/oferta/');
  await calendar.click();
  await expect(page.locator('#kalendarz')).toBeInViewport();
});

test.describe('pasek statusu', () => {
  test.skip(!hasLocalSupabase && !process.env.CI, 'Brak lokalnego Supabase (supabase start + zmienne środowiskowe)');

  test('SPEC-014 AC-10: Dziś z godzin otwarcia, adres, wpisy w miesiącu, link do regulaminu strzelnicy', async ({ page }) => {
    await mockHours(page, { opens_at: '09:00:00', closes_at: '18:00:00' });
    await page.goto('/');
    const bar = statusBar(page);
    await expect(bar.getByText('Otwarte · 09:00–18:00')).toBeVisible();
    await expect(bar.getByText('Wczytywanie godzin…')).toBeHidden();
    await expect(bar.getByText('Morawy Wielkie 67, 06-316')).toBeVisible();
    await expect(bar.locator('[data-status-month]')).toHaveText(/^(Brak wydarzeń|\d+ wydarze(nie|nia|ń))$/);
    const rules = bar.getByRole('link', { name: 'Regulamin strzelnicy' });
    expect((await rules.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await rules.click();
    await expect(page).toHaveURL(/\/regulamin-strzelnicy\/$/);
  });

  test('SPEC-014 AC-10, §7: zamknięte w dzień blokady — „Zamknięte — <nazwa>” z linkiem do kalendarza', async ({ page }) => {
    const today = WARSAW_TODAY();
    await mockHours(page, { opens_at: null, closes_at: null }, [
      { kind: 'competition', id: 'c1', name: 'Puchar E2E', starts_on: today, ends_on: today },
    ]);
    await page.goto('/');
    const bar = statusBar(page);
    await expect(bar.locator('[data-status-today]')).toHaveText('Zamknięte — Puchar E2E');
    await expect(bar.getByRole('link', { name: 'Puchar E2E' })).toHaveAttribute('href', `/#miesiac-${today.slice(0, 7)}`);
  });

  test('SPEC-014 AC-11: błąd sieci — „Godziny otwarcia” jako link do /oferta/#godziny', async ({ page }) => {
    await page.route(/\/rest\/v1\/opening_hours/, (route) => route.abort());
    await page.goto('/');
    const bar = statusBar(page);
    // supabase-js ponawia GET po błędzie sieci (1 s + 2 s + 4 s) — do tego czasu „Wczytywanie godzin…”
    await expect(bar.getByRole('link', { name: 'Godziny otwarcia' })).toHaveAttribute('href', '/oferta/#godziny', { timeout: 15_000 });
    await expect(bar.getByText('Wczytywanie godzin…')).toBeHidden();
    await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toBeVisible();
  });
});

test.describe('320 px', () => {
  test.use({ viewport: { width: 320, height: 800 } });

  test('SPEC-014 AC-12: brak poziomego przewijania; hero, karta, linijka i pasek w jednej kolumnie', async ({ page }) => {
    await page.goto('/');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);

    const title = (await page.locator('.hero-title').boundingBox())!;
    const card = (await page.locator('.next-card').boundingBox())!;
    expect(card.y).toBeGreaterThanOrEqual(title.y + title.height); // karta pod tekstem, nie obok
    expect(card.x + card.width).toBeLessThanOrEqual(320);

    const items = await page.locator('.status-item').evaluateAll((els) => els.map((el) => el.getBoundingClientRect().x));
    expect(new Set(items.map(Math.round)).size).toBe(1); // jedna kolumna
    const labels = await page.locator('.ruler-label:visible').allTextContents();
    expect(labels).toEqual(['0 m', '500 m', '1000 m']);
  });
});

test('SPEC-014 AC-39: prefers-reduced-motion — brak animacji i przejść na stronie głównej', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/', { waitUntil: 'networkidle' });
  const motion = await page.evaluate(() => ({
    animations: document.getAnimations().map((a) => (a as CSSAnimation).animationName ?? a.constructor.name),
    slowTransitions: [...document.querySelectorAll('main *')]
      .filter((el) => getComputedStyle(el).transitionDuration.split(',').some((d) => parseFloat(d) > 0.001))
      .map((el) => el.className),
  }));
  expect(motion).toEqual({ animations: [], slowTransitions: [] });
});

test('SPEC-014 AC-40: motywy dekoracyjne pominięte przez czytniki ekranu', async ({ page }) => {
  await page.goto('/');
  for (const svg of await page.locator('main svg').all()) {
    await expect(svg).toHaveAttribute('aria-hidden', 'true');
    await expect(svg).toHaveAttribute('focusable', 'false');
  }
  await expect(page.locator('[data-distance-ruler]')).toHaveAttribute('aria-hidden', 'true');
  const snapshot = await page.getByRole('main').ariaSnapshot();
  expect(snapshot).not.toContain('1000 m');
});

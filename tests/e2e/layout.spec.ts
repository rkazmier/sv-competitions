import { expect, test } from '@playwright/test';

// SPEC-001 US-1: układ strony publicznej na telefonie i desktopie.
const WIDTHS = [320, 375, 1280, 1920];

for (const width of WIDTHS) {
  test.describe(`${width} px`, () => {
    test.use({ viewport: { width, height: 800 } });

    test('AC-1: nagłówek, main i stopka, paleta stali, brak poziomego przewijania', async ({ page }) => {
      await page.goto('/');

      const header = page.getByRole('banner');
      await expect(header.getByRole('link', { name: 'Steel Valley Long Range' })).toBeVisible();
      await expect(header.getByRole('link', { name: 'Strzelnica', exact: true })).toHaveAttribute('href', 'https://steel-valley.pl');
      await expect(header.getByRole('link', { name: 'Kalendarz' })).toHaveAttribute('href', '/');
      await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toHaveText('Kalendarz strzelnicy');
      await expect(page.getByRole('contentinfo').getByRole('link', { name: 'Strzelnica Steel Valley' })).toHaveAttribute(
        'href',
        'https://steel-valley.pl',
      );

      const layout = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
        bodyBg: getComputedStyle(document.body).backgroundColor,
        footerBg: getComputedStyle(document.querySelector('footer')!).backgroundColor,
        font: getComputedStyle(document.body).fontFamily,
      }));
      expect(layout.scrollWidth).toBeLessThanOrEqual(layout.clientWidth);
      expect(layout.bodyBg).toBe('rgb(238, 241, 244)'); // --color-bg #eef1f4 (SPEC-014 §6.1)
      expect(layout.footerBg).toBe('rgb(14, 17, 20)'); // --color-dark #0e1114 (SPEC-014 §6.1)
      expect(layout.font).toMatch(/^"?Inter"?,/);
    });

    test('AC-2: elementy dotykowe ≥ 44 × 44 px', async ({ page }) => {
      await page.goto('/');
      for (const link of await page.locator('header a:visible, footer a:visible').all()) {
        const box = await link.boundingBox();
        expect(box, await link.textContent() ?? '').not.toBeNull();
        expect(box!.height).toBeGreaterThanOrEqual(44);
        expect(box!.width).toBeGreaterThanOrEqual(44);
      }
    });
  });
}

test('AC-2: widoczny focus i link „Przejdź do treści”', async ({ page }) => {
  await page.goto('/');
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'Przejdź do treści' });
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();

  await page.keyboard.press('Tab');
  const focused = page.locator(':focus');
  await expect(focused).toHaveText('Steel Valley Long Range');
  const outline = await focused.evaluate((el) => getComputedStyle(el).outlineStyle);
  expect(outline).not.toBe('none');
});

test('AC-2: fonty lokalne, brak zasobów z zewnętrznych domen', async ({ page, baseURL }) => {
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url()));
  await page.goto('/', { waitUntil: 'networkidle' });

  const origin = new URL(baseURL!).origin;
  expect(requests.filter((url) => !url.startsWith(origin))).toEqual([]);
  expect(requests.some((url) => url.endsWith('/fonts/inter-400.woff2'))).toBe(true);
  expect(await page.evaluate(() => document.fonts.check('16px Inter'))).toBe(true);
});

test('SPEC-014 AC-4: Archivo, Inter i JetBrains Mono ładują się z /fonts/ tej samej domeny', async ({ page, baseURL }) => {
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url()));
  await page.goto('/', { waitUntil: 'networkidle' });

  const loaded = await page.evaluate(async () => {
    await Promise.all(['700 1em Archivo', '400 1em "JetBrains Mono"', '500 1em Inter'].map((font) => document.fonts.load(font)));
    return ['700 1em Archivo', '400 1em "JetBrains Mono"', '500 1em Inter'].map((font) => document.fonts.check(font));
  });
  expect(loaded).toEqual([true, true, true]);

  const origin = new URL(baseURL!).origin;
  const fontRequests = requests.filter((url) => url.endsWith('.woff2'));
  expect(fontRequests.every((url) => url.startsWith(`${origin}/fonts/`))).toBe(true);
  for (const file of ['archivo-variable.woff2', 'jetbrains-mono-400.woff2', 'inter-500.woff2']) {
    expect(fontRequests.some((url) => url.endsWith(`/fonts/${file}`)), file).toBe(true);
  }
  expect(requests.filter((url) => !url.startsWith(origin))).toEqual([]);
});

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
      // SPEC-014 AC-6: H1 w hero; kalendarz jest sekcją H2
      await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toHaveText('Precyzja, która zaczyna się daleko stąd.');
      // SPEC-014 §6.7.4, SPEC-017 AC-1, AC-5: H2 „Kalendarz” bez numeru sekcji; region nazwany nagłówkiem
      await expect(page.getByRole('main').getByRole('heading', { level: 2, name: 'Kalendarz', exact: true })).toBeVisible();
      await expect(page.getByRole('region', { name: 'Kalendarz', exact: true })).toHaveAttribute('id', 'kalendarz');
      await expect(page.getByText(/01\s— Kalendarz strzelnicy/)).toHaveCount(0);
      await expect(page.getByRole('contentinfo').getByRole('link', { name: 'steel-valley.pl' })).toHaveAttribute(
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

/**
 * SPEC-001 AC-2: brak zasobów z zewnętrznych domen „poza Supabase” — API Supabase to backend aplikacji
 * (np. godziny otwarcia w pasku statusu strony głównej, SPEC-014 AC-10).
 */
const SUPABASE_URL = process.env.PUBLIC_SUPABASE_URL;
const externalRequests = (requests: string[], origin: string) =>
  requests.filter((url) => !url.startsWith(origin) && !(SUPABASE_URL && url.startsWith(SUPABASE_URL)));

test('AC-2: fonty lokalne, brak zasobów z zewnętrznych domen', async ({ page, baseURL }) => {
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url()));
  await page.goto('/', { waitUntil: 'networkidle' });

  const origin = new URL(baseURL!).origin;
  expect(externalRequests(requests, origin)).toEqual([]);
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
  expect(externalRequests(requests, origin)).toEqual([]);
});

test('SPEC-014 AC-35: stopka — marka, adres, e-mail (mailto) i podkreślone linki ≥ 44 px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto('/oferta/');
  const footer = page.getByRole('contentinfo');
  await expect(footer.getByText('Steel Valley Long Range', { exact: true })).toBeVisible();
  await expect(footer.getByText('Morawy Wielkie 67, 06-316')).toBeVisible();
  await expect(footer.getByRole('link', { name: 'rkazmierowski@gmail.com' })).toHaveAttribute(
    'href',
    'mailto:rkazmierowski@gmail.com',
  );
  const expected: [string, string][] = [
    ['Regulamin strzelnicy', '/regulamin-strzelnicy/'],
    ['Regulamin sprzedaży', '/regulamin-sprzedazy/'],
    ['Polityka prywatności', '/polityka-prywatnosci/'],
    ['Godziny otwarcia', '/oferta/#godziny'],
    ['steel-valley.pl', 'https://steel-valley.pl'],
  ];
  for (const [name, href] of expected) {
    await expect(footer.getByRole('link', { name, exact: true })).toHaveAttribute('href', href);
  }
  for (const link of await footer.getByRole('link').all()) {
    expect(await link.evaluate((el) => getComputedStyle(el).textDecorationLine)).toContain('underline');
    expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test('SPEC-014 AC-38: focus 3 px — mosiądz na ciemnym nagłówku i w stopce, grafit na jasnym nagłówku', async ({ page }) => {
  const focusRing = async (selector: string) => {
    const target = page.locator(selector).first();
    // Fokus z klawiatury (`:focus-visible`): fokus na element, potem Shift+Tab i Tab z powrotem
    await target.focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    await expect(target).toBeFocused();
    return target.evaluate((el) => {
      const style = getComputedStyle(el);
      return { width: style.outlineWidth, color: style.outlineColor, offset: style.outlineOffset };
    });
  };
  const brass = { width: '3px', color: 'rgb(201, 161, 90)', offset: '3px' }; // --color-highlight
  const text = { width: '3px', color: 'rgb(18, 22, 26)', offset: '3px' }; // --color-text

  await page.goto('/');
  await expect(page.getByRole('banner')).toHaveAttribute('data-variant', 'dark');
  expect(await focusRing('header .brand')).toEqual(brass);
  expect(await focusRing('footer a')).toEqual(brass);

  await page.goto('/oferta/');
  await expect(page.getByRole('banner')).toHaveAttribute('data-variant', 'light');
  expect(await focusRing('header .brand')).toEqual(text);
});

test('SPEC-014 AC-41: przyciski logowania i pozycje menu w ciemnym nagłówku ≥ 44 px', async ({ page }) => {
  await page.goto('/');
  const signIn = page.getByRole('banner').getByRole('link', { name: 'Zaloguj się' });
  await expect(signIn).toBeVisible();
  const border = await signIn.evaluate((el) => getComputedStyle(el).borderTopColor);
  expect(border).toBe('rgb(58, 67, 77)'); // --color-line-dark-strong: obrysowany przycisk na ciemnym
  for (const link of await page.locator('header a:visible').all()) {
    expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
});

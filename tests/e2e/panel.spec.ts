import { expect, test, type Page } from '@playwright/test';
import { PASSWORD, admin, ensureUser, hasLocalSupabase, signIn, unique } from './support/supabase';

// SPEC-001 US-2, US-3, US-10: logowanie, uprawnienia, lista wpisów, dyscypliny i kategorie.
// SPEC-002 US-7 (ADR-0004): panel obsługi (AC-26) i brak uprawnień użytkownika (AC-27).
// Wymaga lokalnego Supabase (zmienne — tests/e2e/support/supabase.ts); w CI zawsze uruchamiane.
test.skip(!hasLocalSupabase && !process.env.CI, 'Brak lokalnego Supabase (supabase start + zmienne środowiskowe)');

const PANEL_PAGES = ['/panel/', '/panel/dyscypliny/', '/panel/kategorie/'];

// SPEC-020: niezalogowany na stronie panelu trafia na /logowanie/?next=<strona> (bez własnego przycisku Google).
const loginUrlFor = (path: string) => `/logowanie/?next=${encodeURIComponent(path)}`;

test.describe('niezalogowany', () => {
  for (const path of ['/panel/', '/panel/dyscypliny/']) {
    test(`AC-1, AC-2, AC-9, AC-12 (SPEC-020): ${path} → ${loginUrlFor(path)}, bez danych i bez Google`, async ({ page }) => {
      // Strona logowania zastąpiona atrapą — liczą się tylko żądania samej strony panelu.
      await page.route('**/logowanie/**', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: 'logowanie' }));
      const requests: string[] = [];
      page.on('request', (request) => {
        const url = request.url();
        if (url.includes('accounts.google.com') || DATA_REQUEST.test(url)) requests.push(url);
      });
      await page.goto(path);
      await expect(page).toHaveURL(loginUrlFor(path));
      expect(requests).toEqual([]);
    });
  }

  for (const path of PANEL_PAGES) {
    test(`AC-4, AC-7, AC-12 (SPEC-020): ${path} ma noindex i nie ma własnego przycisku logowania`, async ({ request }) => {
      const response = await request.get(path);
      expect(response.ok()).toBe(true);
      const html = await response.text();
      expect(html).toMatch(/<meta name="robots" content="noindex"/);
      expect(html).not.toMatch(/data-sign-(?!out)/); // jedynym atrybutem data-sign-* zostaje „Wyloguj się”
      expect(html).not.toContain('Zaloguj się przez Google');
    });
  }

  test('AC-4, AC-5, AC-13 (SPEC-020): logowanie e-mailem z ?next= wraca na stronę panelu', async ({ page }) => {
    const email = await ensureUser('admin');
    await page.goto('/panel/dyscypliny/');
    await expect(page).toHaveURL(loginUrlFor('/panel/dyscypliny/'));
    const form = page.locator('form[data-login]');
    await form.getByLabel('E-mail').fill(email);
    await form.getByLabel('Hasło').fill(PASSWORD);
    await page.getByRole('button', { name: 'Zaloguj się', exact: true }).click();
    await expect(page).toHaveURL('/panel/dyscypliny/');
    await expect(page.getByRole('button', { name: 'Dodaj' })).toBeVisible();
  });
});

const DATA_REQUEST = /\/rest\/v1\/(competitions|calendar_events|disciplines|event_categories|rulebooks)/;

test.describe('użytkownik', () => {
  test('AC-27 (SPEC-002): „Nie masz uprawnień do panelu.”, link do konta, bez pobierania danych', async ({ page }) => {
    await signIn(page, 'user');
    const dataRequests: string[] = [];
    page.on('request', (request) => {
      if (DATA_REQUEST.test(request.url())) dataRequests.push(request.url());
    });
    await page.goto('/panel/');
    const main = page.getByRole('main');
    await expect(main.getByText('Nie masz uprawnień do panelu.')).toBeVisible();
    await expect(main.getByRole('link', { name: 'Przejdź do swojego konta' })).toHaveAttribute('href', '/konto/');
    await expect(main.getByRole('link', { name: 'Nowe zawody' })).toBeHidden();
    await expect(page.getByRole('navigation', { name: 'Menu panelu' }).getByRole('link')).toHaveCount(0);
    expect(dataRequests).toEqual([]);

    await main.getByRole('button', { name: 'Wyloguj się' }).click();
    await expect(page).toHaveURL(loginUrlFor('/panel/')); // SPEC-020 AC-10, AC-14
  });
});

test.describe('obsługa strzelnicy', () => {
  test('AC-26 (SPEC-002): menu obsługi bez kalendarza i słowników, „Moduły obsługi będą dostępne wkrótce.”', async ({
    page,
  }) => {
    await signIn(page, 'staff');
    const dataRequests: string[] = [];
    page.on('request', (request) => {
      if (DATA_REQUEST.test(request.url())) dataRequests.push(request.url());
    });
    for (const path of ['/panel/', '/panel/regulaminy/', '/panel/dyscypliny/']) {
      await page.goto(path);
      await expect(page.getByRole('main').getByText('Moduły obsługi będą dostępne wkrótce.')).toBeVisible();
      await expect(page.getByRole('main').getByRole('link', { name: 'Nowe zawody' })).toBeHidden();
    }
    const menu = page.getByRole('navigation', { name: 'Menu panelu' });
    for (const name of ['Kalendarz', 'Regulaminy', 'Dyscypliny', 'Kategorie', 'Oferta', 'Użytkownicy']) {
      await expect(menu.getByRole('link', { name, exact: true })).toHaveCount(0);
    }
    expect(dataRequests).toEqual([]);

    await menu.getByRole('button', { name: 'Wyloguj się' }).click();
    await expect(page).toHaveURL(loginUrlFor('/panel/')); // SPEC-020 AC-10, AC-14
  });
});

test.describe('admin (dawny organizator, AC-28)', () => {
  test.beforeEach(async ({ page }) => {
    await signIn(page, 'admin');
  });

  test('AC-6: lista wpisów kalendarza (zawody i wydarzenia, szkice i opublikowane), przyciski i menu', async ({
    page,
  }) => {
    const db = admin();
    const discipline = unique('Dyscyplina E2E');
    const category = unique('Kategoria E2E');
    const { data: d } = await db.from('disciplines').insert({ name: discipline }).select('id').single();
    const { data: c } = await db.from('event_categories').insert({ name: category }).select('id').single();
    const competition = unique('Zawody E2E');
    const event = unique('Wydarzenie E2E');
    const inserts = await Promise.all([
      db.from('competitions').insert({ name: competition, discipline_id: d!.id, starts_on: '2031-06-14', ends_on: '2031-06-15' }),
      db.from('calendar_events').insert({
        name: event,
        category_id: c!.id,
        starts_on: '2031-06-14',
        external_url: 'https://example.com/wydarzenie',
        status: 'published',
      }),
    ]);
    expect(inserts.map((r) => r.error)).toEqual([null, null]);

    await page.goto('/panel/');
    const main = page.getByRole('main');
    await expect(main.getByRole('heading', { level: 1 })).toHaveText('Kalendarz');
    await expect(main.getByRole('link', { name: 'Nowe zawody' })).toBeVisible();
    await expect(main.getByRole('link', { name: 'Nowe wydarzenie' })).toBeVisible();

    const competitionItem = main.getByRole('listitem').filter({ hasText: competition });
    await expect(competitionItem).toContainText('Zawody');
    await expect(competitionItem).toContainText('Szkic');
    await expect(competitionItem).toContainText('14–15 czerwca 2031');
    await expect(competitionItem).toContainText(discipline);

    const eventItem = main.getByRole('listitem').filter({ hasText: event });
    await expect(eventItem).toContainText('Wydarzenie');
    await expect(eventItem).toContainText('Opublikowane');
    await expect(eventItem).toContainText('14 czerwca 2031');
    await expect(eventItem).toContainText(category);

    // Ten sam dzień: zawody przed wydarzeniem
    const names = await main.getByRole('listitem').allTextContents();
    expect(names.findIndex((text) => text.includes(competition))).toBeLessThan(
      names.findIndex((text) => text.includes(event)),
    );

    const menu = page.getByRole('navigation', { name: 'Menu panelu' });
    for (const [name, href] of [
      ['Kalendarz', '/panel/'],
      ['Regulaminy', '/panel/regulaminy/'],
      ['Dyscypliny', '/panel/dyscypliny/'],
      ['Kategorie', '/panel/kategorie/'],
      ['Oferta', '/panel/oferta/'],
    ]) {
      await expect(menu.getByRole('link', { name, exact: true })).toHaveAttribute('href', href);
    }
    await menu.getByRole('button', { name: 'Wyloguj się' }).click();
    await expect(page).toHaveURL(loginUrlFor('/panel/')); // SPEC-020 AC-10, AC-14
  });

  const dictionaries = [
    { path: '/panel/dyscypliny/', table: 'disciplines', existing: 'Long Range', typed: 'long range ', duplicate: 'Taka dyscyplina już istnieje.', ac: ['AC-8', 'AC-9', 'AC-10', 'AC-11'] },
    { path: '/panel/kategorie/', table: 'event_categories', existing: 'Szkolenie', typed: 'szkolenie ', duplicate: 'Taka kategoria już istnieje.', ac: ['AC-45', 'AC-46', 'AC-47', 'AC-47'] },
  ] as const;

  for (const dict of dictionaries) {
    const [acAdd, acDuplicate, acRename, acHide] = dict.ac;

    const itemFor = (page: Page, name: string) =>
      page.getByRole('main').getByRole('listitem').filter({ has: page.getByText(name, { exact: true }) });

    test(`${acAdd}: ${dict.path} — dodanie nowej nazwy pojawia się jako aktywna`, async ({ page }) => {
      const name = unique('Nowa');
      await page.goto(dict.path);
      await page.getByLabel('Nazwa', { exact: true }).fill(`  ${name}  `);
      await page.getByRole('button', { name: 'Dodaj' }).click();
      await expect(page.getByRole('status').filter({ hasText: 'Zapisano.' })).toBeVisible();
      await expect(itemFor(page, name)).toContainText('Aktywna');
    });

    test(`${acDuplicate}: ${dict.path} — duplikat „${dict.typed}” jest odrzucany`, async ({ page }) => {
      const db = admin();
      await db.from(dict.table).insert({ name: dict.existing }); // może już istnieć (23505) — to w porządku
      // Tylko wiersze o tej nazwie — inne testy równolegle dodają dyscypliny.
      const sameName = () =>
        db.from(dict.table).select('id', { count: 'exact', head: true }).ilike('name', `%${dict.existing}%`);
      const before = await sameName();

      await page.goto(dict.path);
      await expect(itemFor(page, dict.existing)).toBeVisible();
      await page.getByLabel('Nazwa', { exact: true }).fill(dict.typed);
      await page.getByRole('button', { name: 'Dodaj' }).click();
      await expect(page.getByText(dict.duplicate)).toBeVisible();
      await expect(page.getByLabel('Nazwa', { exact: true })).toHaveAttribute('aria-invalid', 'true');

      const after = await sameName();
      expect(after.count).toBe(before.count);
    });

    test(`${acRename}: ${dict.path} — zmiana nazwy`, async ({ page }) => {
      const name = unique('Stara');
      const renamed = unique('Nowa nazwa');
      await admin().from(dict.table).insert({ name });
      await page.goto(dict.path);
      const item = itemFor(page, name);
      await item.getByRole('button', { name: 'Zmień nazwę' }).click();
      await item.getByLabel('Nowa nazwa').fill(renamed);
      await item.getByRole('button', { name: 'Zapisz' }).click();
      await expect(page.getByRole('status').filter({ hasText: 'Zapisano.' })).toBeVisible();
      await expect(itemFor(page, renamed)).toBeVisible();
      await expect(itemFor(page, name)).toHaveCount(0);

      const { data } = await admin().from(dict.table).select('name').eq('name', renamed);
      expect(data).toHaveLength(1);
    });

    test(`${acHide}: ${dict.path} — „Ukryj” / „Przywróć”, bez usuwania`, async ({ page }) => {
      const name = unique('Do ukrycia');
      await admin().from(dict.table).insert({ name });
      await page.goto(dict.path);
      const item = itemFor(page, name);
      await expect(item.getByRole('button', { name: /usuń/i })).toHaveCount(0);

      await item.getByRole('button', { name: 'Ukryj' }).click();
      await expect(item).toContainText('Ukryta');
      const { data: hidden } = await admin().from(dict.table).select('is_active').eq('name', name).single();
      expect(hidden?.is_active).toBe(false);

      await item.getByRole('button', { name: 'Przywróć' }).click();
      await expect(item).toContainText('Aktywna');
    });
  }

  test('AC-8: lista słownikowa na telefonie (320 px) bez poziomego przewijania', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await page.goto('/panel/dyscypliny/');
    await expect(page.getByRole('button', { name: 'Dodaj' })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
});

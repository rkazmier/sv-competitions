import { expect, test, type Page } from '@playwright/test';
import { admin, hasLocalSupabase, signIn, unique } from './support/supabase';

// SPEC-018 US-1 (AC-1…AC-8) i AC-31: cena, limit miejsc i link wejściówki w formularzu zawodów; tag w `/panel/`.
// Edge Function `site-rebuild` jest zamockowana (page.route). Wymaga lokalnego Supabase.
test.skip(!hasLocalSupabase && !process.env.CI, 'Brak lokalnego Supabase (supabase start + zmienne środowiskowe)');

const editUrl = (id: string) => `/panel/zawody/edytuj/?id=${id}`;
const STARTED = 'Strona publiczna odświeży się w ciągu kilku minut.';
const HAS_TICKETS = 'Zawody mają sprzedane wejściówki — zmiana niedostępna.';
const PRICE = 'Cena wejściówki (zł) *';
const CAPACITY = 'Limit miejsc (opcjonalnie)';
const URL_LABEL = 'Link (opcjonalnie)';

async function mockRebuild(page: Page): Promise<{ count: number }> {
  const calls = { count: 0 };
  await page.route('**/functions/v1/site-rebuild', async (route) => {
    if (route.request().method() === 'POST') calls.count += 1;
    await route.fulfill({
      status: 202,
      json: { ok: true },
      headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' },
    });
  });
  return calls;
}

async function seedRulebook(): Promise<string> {
  const { data, error } = await admin()
    .from('rulebooks')
    .insert({ title: unique('Regulamin W'), file_path: `rulebooks/${crypto.randomUUID()}.pdf`, file_size: 10 })
    .select('id')
    .single();
  expect(error).toBeNull();
  return data!.id;
}

async function seedCompetition(fields: Record<string, unknown> = {}): Promise<{ id: string; name: string }> {
  const db = admin();
  const { data: discipline } = await db.from('disciplines').insert({ name: unique('Dyscyplina W') }).select('id').single();
  const { data, error } = await db
    .from('competitions')
    .insert({ name: unique('Zawody W'), discipline_id: discipline!.id, starts_on: '2031-08-10', ...fields })
    .select('id, name')
    .single();
  expect(error).toBeNull();
  return data!;
}

async function soldTicket(competition: { id: string; name: string }): Promise<void> {
  const { error } = await admin().from('orders').insert({
    competition_id: competition.id,
    item_name: `Wejściówka: ${competition.name}`,
    amount: 5000,
    payment_method: 'tpay',
    status: 'paid',
    paid_at: new Date().toISOString(),
  });
  expect(error).toBeNull();
}

const readTickets = async (id: string) =>
  (await admin().from('competitions').select('status, ticket_price, capacity, external_url').eq('id', id).maybeSingle()).data;
const status = (page: Page, text: string) => page.getByRole('status').filter({ hasText: text });
const save = (page: Page) => page.getByRole('button', { name: 'Zapisz', exact: true }).click();

test.describe('admin — wejściówka w formularzu zawodów', () => {
  test.beforeEach(async ({ page }) => {
    await signIn(page, 'admin');
  });

  test('AC-1: pola ceny, limitu i linku z podpowiedziami, bez wyboru trybu', async ({ page }) => {
    await page.goto('/panel/zawody/nowe/');
    await expect(page.getByLabel(PRICE)).toHaveAttribute('inputmode', 'decimal');
    await expect(page.getByLabel(CAPACITY)).toHaveAccessibleDescription(/Od 1 do 1000\. Puste pole — bez limitu\./);
    await expect(page.getByLabel(URL_LABEL)).toHaveAttribute('type', 'url');
    await expect(page.getByLabel(URL_LABEL)).toHaveAccessibleDescription(
      /Np\. wydarzenie na Facebooku albo strona z dodatkowymi informacjami\./,
    );
    await expect(page.getByRole('radio')).toHaveCount(0);
  });

  test('AC-2 AC-3 AC-4: błędne pola — komunikaty, fokus na pierwszym, nic nie jest zapisywane', async ({ page }) => {
    const { id } = await seedCompetition();
    await page.goto(editUrl(id));
    await expect(page.getByLabel('Nazwa *')).not.toHaveValue('');
    await save(page);
    await expect(page.getByText('Podaj cenę wejściówki.')).toBeVisible();
    await expect(page.getByLabel(PRICE)).toBeFocused();

    await page.getByLabel(PRICE).fill('49,999');
    await page.getByLabel(CAPACITY).fill('1001');
    await page.getByLabel(URL_LABEL).fill('facebook.com/zawody');
    await save(page);
    await expect(page.getByText('Podaj cenę w złotych, np. 50 lub 49,99.')).toBeVisible();
    await expect(page.getByText('Limit miejsc to liczba od 1 do 1000.')).toBeVisible();
    await expect(page.getByText('Podaj pełny adres strony, np. https://…')).toBeVisible();
    await expect(page.getByLabel(PRICE)).toBeFocused();
    await expect(page.getByLabel(URL_LABEL)).toHaveAttribute('aria-invalid', 'true');
    expect(await readTickets(id)).toEqual({ status: 'draft', ticket_price: null, capacity: null, external_url: null });

    await page.getByLabel(PRICE).fill('49,99');
    await page.getByLabel(CAPACITY).fill('');
    await page.getByLabel(URL_LABEL).fill('https://facebook.com/events/1');
    await save(page);
    await expect(status(page, 'Zapisano.')).toHaveText('Zapisano.');
    expect(await readTickets(id)).toEqual({
      status: 'draft',
      ticket_price: 4999,
      capacity: null,
      external_url: 'https://facebook.com/events/1',
    });
  });

  test('AC-5: „Opublikuj” szkicu bez ceny — komunikat, stan bez zmian', async ({ page }) => {
    const { id } = await seedCompetition({ rulebook_id: await seedRulebook() });
    await page.goto(editUrl(id));
    await expect(page.getByLabel('Nazwa *')).not.toHaveValue('');
    await page.getByRole('button', { name: 'Opublikuj' }).click();
    await expect(status(page, 'Aby opublikować zawody, podaj cenę wejściówki.')).toBeVisible();
    await expect(page.getByLabel(PRICE)).toBeFocused();
    expect((await readTickets(id))?.status).toBe('draft');
  });

  test('AC-6: opłacone wejściówki — pole ceny nieaktywne, cofnięcie publikacji zablokowane', async ({ page }) => {
    await mockRebuild(page);
    const competition = await seedCompetition({ rulebook_id: await seedRulebook(), status: 'published', ticket_price: 5000 });
    await soldTicket(competition);
    await page.goto(editUrl(competition.id));
    await expect(page.getByLabel(PRICE)).toHaveValue('50,00');
    await expect(page.getByLabel(PRICE)).toBeDisabled();
    await expect(page.getByLabel(PRICE)).toHaveAccessibleDescription(new RegExp(HAS_TICKETS));

    page.once('dialog', (dialog) => void dialog.accept());
    await page.getByRole('button', { name: 'Cofnij publikację' }).click();
    await expect(status(page, HAS_TICKETS)).toBeVisible();
    expect((await readTickets(competition.id))?.status).toBe('published');
  });

  test('AC-7 AC-8: limit poniżej sprzedanych — komunikat; zmiana limitu i linku przebudowuje stronę', async ({ page }) => {
    const rebuild = await mockRebuild(page);
    const competition = await seedCompetition({
      rulebook_id: await seedRulebook(),
      status: 'published',
      ticket_price: 5000,
      capacity: 10,
    });
    await soldTicket(competition);
    await soldTicket(competition);
    await page.goto(editUrl(competition.id));
    await expect(page.getByLabel(CAPACITY)).toHaveValue('10');

    await page.getByLabel(CAPACITY).fill('1');
    await save(page);
    await expect(status(page, 'Limit nie może być mniejszy niż liczba sprzedanych wejściówek.')).toBeVisible();
    await expect(page.getByLabel(CAPACITY)).toHaveAttribute('aria-invalid', 'true');
    expect((await readTickets(competition.id))?.capacity).toBe(10);
    expect(rebuild.count).toBe(0);

    await page.getByLabel(CAPACITY).fill('2');
    await page.getByLabel(URL_LABEL).fill('https://example.com/zawody');
    await save(page);
    await expect(status(page, `Zapisano. ${STARTED}`)).toBeVisible();
    expect(await readTickets(competition.id)).toMatchObject({ capacity: 2, external_url: 'https://example.com/zawody' });
    expect(rebuild.count).toBe(1);
  });

  test('AC-31: szkic bez ceny ma w /panel/ tag „Uzupełnij cenę wejściówki”', async ({ page }) => {
    const draft = await seedCompetition();
    const priced = await seedCompetition({ ticket_price: 5000 });
    await page.goto('/panel/');
    const row = (name: string) => page.locator('[data-entry]').filter({ hasText: name });
    await expect(row(draft.name).getByText('Szkic')).toBeVisible();
    await expect(row(draft.name).getByText('Uzupełnij cenę wejściówki')).toBeVisible();
    await expect(row(priced.name).getByText('Szkic')).toBeVisible();
    await expect(row(priced.name).getByText('Uzupełnij cenę wejściówki')).toBeHidden();
  });
});

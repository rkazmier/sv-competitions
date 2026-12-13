import { expect, test } from '@playwright/test';
import { admin, hasLocalSupabase, signIn, unique } from './support/supabase';

// SPEC-018 US-2 (AC-12…AC-16): podsumowanie zamówienia wejściówki na zawody `/oferta/zamowienie/?competition=`.
// `payments-create` zamockowane (page.route) — tworzenie zamówienia sprawdzają pgTAP i testy Deno.
test.skip(!hasLocalSupabase && !process.env.CI, 'Brak lokalnego Supabase (supabase start + zmienne środowiskowe)');

const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const orderUrl = (id: string) => `/oferta/zamowienie/?competition=${id}`;

async function seedCompetition(fields: Record<string, unknown> = {}): Promise<{ id: string; name: string }> {
  const db = admin();
  const { data: discipline } = await db.from('disciplines').insert({ name: unique('Dyscyplina Z') }).select('id').single();
  const { data: rulebook } = await db
    .from('rulebooks')
    .insert({ title: unique('Regulamin Z'), file_path: `rulebooks/${crypto.randomUUID()}.pdf`, file_size: 10 })
    .select('id')
    .single();
  const { data, error } = await db
    .from('competitions')
    .insert({
      name: unique('Puchar Z'),
      discipline_id: discipline!.id,
      rulebook_id: rulebook!.id,
      starts_on: day(30),
      ends_on: day(31),
      status: 'published',
      ticket_price: 15000,
      ...fields,
    })
    .select('id, name')
    .single();
  expect(error).toBeNull();
  return data!;
}

test('AC-12: gość kupujący wejściówkę na zawody trafia do logowania z powrotem do podsumowania', async ({ page }) => {
  const competition = await seedCompetition();
  await page.goto(orderUrl(competition.id));
  await expect(page).toHaveURL(/\/logowanie\/\?next=/);
  expect(new URL(page.url()).searchParams.get('next')).toBe(orderUrl(competition.id));
});

test.describe('zalogowany — podsumowanie wejściówki na zawody', () => {
  test.beforeEach(async ({ page }) => {
    await signIn(page, 'user');
  });

  test('AC-12, AC-13: nazwa, cena, ważność w dniach zawodów, bez zgody 14 dni → payments-create z competition_id', async ({ page }) => {
    const competition = await seedCompetition({ capacity: 5 });
    let body: Record<string, unknown> = {};
    await page.route('**/functions/v1/payments-create', async (route) => {
      body = route.request().postDataJSON();
      await route.fulfill({ status: 409, json: { error: 'competition_unavailable' } });
    });
    await page.goto(orderUrl(competition.id));
    await expect(page.getByText(`Wejściówka: ${competition.name}`, { exact: true })).toBeVisible();
    await expect(page.getByText(/^Ważna w dniach zawodów: \d/)).toBeVisible();
    await expect(page.getByLabel(/Akceptuję regulamin sprzedaży/)).not.toHaveAccessibleName(/chcę korzystać z karnetu/);
    await expect(page.getByText('Wejściówki na zawody nie podlegają odstąpieniu od umowy.')).toBeVisible();
    await page.getByLabel(/Akceptuję regulamin sprzedaży/).check();
    await page.getByRole('button', { name: 'Zamawiam i płacę 150,00 zł' }).click();
    // AC-16: zawody wycofane w międzyczasie.
    await expect(page.getByText('Ta wejściówka nie jest już dostępna.')).toBeVisible();
    expect(body).toMatchObject({ competition_id: competition.id, consent: false });
    expect(body).not.toHaveProperty('event_id');
    expect(body).not.toHaveProperty('product_id');
  });

  test('AC-14: limit osiągnięty → „Wejściówki zostały wyprzedane.”', async ({ page }) => {
    const competition = await seedCompetition({ capacity: 1 });
    const { error } = await admin().from('orders').insert({
      competition_id: competition.id,
      item_name: `Wejściówka: ${competition.name}`,
      amount: 15000,
      payment_method: 'tpay',
      status: 'paid',
      paid_at: new Date().toISOString(),
    });
    expect(error).toBeNull();
    await page.goto(orderUrl(competition.id));
    await expect(page.getByText('Wejściówki zostały wyprzedane.')).toBeVisible();
    await expect(page.getByRole('button', { name: /Zamawiam i płacę/ })).toBeHidden();
  });

  test('AC-15: po ostatnim dniu zawodów → „Sprzedaż zakończona.”', async ({ page }) => {
    const competition = await seedCompetition({ starts_on: day(-5), ends_on: day(-2) });
    await page.goto(orderUrl(competition.id));
    await expect(page.getByText('Sprzedaż zakończona.')).toBeVisible();
  });

  test('AC-16: zawody nieopublikowane → „Ta wejściówka nie jest już dostępna.”', async ({ page }) => {
    const competition = await seedCompetition({ status: 'draft' });
    await page.goto(orderUrl(competition.id));
    await expect(page.getByText('Ta wejściówka nie jest już dostępna.')).toBeVisible();
  });
});

import { expect, test, type Page } from '@playwright/test';
import { admin, hasLocalSupabase, signIn, unique } from './support/supabase';

// SPEC-018 US-5 (AC-24, AC-27): odwołanie zawodów w panelu i stan „Odwołane” w `/panel/`.
// Stany zamówień, e-maile, `audit_log` i blokady sprawdza pgTAP: supabase/tests/048_competition_cancel_test.sql;
// e-mail (AC-28) i `cancel_competition` w Edge Function — testy Deno `mail-send` i `event-cancel`;
// plakietka i powód na stronie zawodów i karcie (AC-26) — web/src/components/public-pages.test.ts.
// Lokalnie (i w CI) Edge Functions nie działają, więc `event-cancel` przekazuje żądanie do `rpc/cancel_competition`.
test.skip(!hasLocalSupabase && !process.env.CI, 'Brak lokalnego Supabase (supabase start + zmienne środowiskowe)');

const inDays = (days: number) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Warsaw' }).format(new Date(Date.now() + days * 86_400_000));

async function seedCompetition(): Promise<{ id: string; name: string }> {
  const db = admin();
  const { data: discipline } = await db.from('disciplines').insert({ name: unique('Dyscyplina O') }).select('id').single();
  const { data: rulebook } = await db
    .from('rulebooks')
    .insert({ title: unique('Regulamin O'), file_path: `rulebooks/${crypto.randomUUID()}.pdf`, file_size: 10 })
    .select('id')
    .single();
  const name = unique('Puchar O');
  const { data: competition, error } = await db
    .from('competitions')
    .insert({
      name, discipline_id: discipline!.id, rulebook_id: rulebook!.id, starts_on: inDays(10), ends_on: inDays(11),
      status: 'published', ticket_price: 15000,
    })
    .select('id')
    .single();
  expect(error).toBeNull();
  const { data: user } = await db.auth.admin.createUser({
    email: `${unique('odwolanie-zawodow').replace(/\s/g, '-')}@example.test`,
    email_confirm: true,
  });
  const { data: orders, error: ordersError } = await db
    .from('orders')
    .insert([
      { user_id: user.user!.id, competition_id: competition!.id, item_name: `Wejściówka: ${name}`, amount: 15000,
        payment_method: 'tpay', tpay_transaction_id: unique('01TPAYZ').replace(/\s/g, '') },
      { user_id: null, competition_id: competition!.id, item_name: `Wejściówka: ${name}`, amount: 15000,
        payment_method: 'on_site', on_site_method: 'cash' },
    ])
    .select('id');
  expect(ordersError).toBeNull();
  for (const order of orders!) expect((await db.rpc('fulfil_order', { p_order_id: order.id })).error).toBeNull();
  return { id: competition!.id as string, name };
}

/** `event-cancel` bez Edge Runtime: odwołanie przez RPC z JWT admina, bez zwrotów Tpay. */
async function routeCompetitionCancel(page: Page): Promise<void> {
  await page.route('**/functions/v1/event-cancel', async (route) => {
    const request = route.request();
    const body = request.postDataJSON() as { competition_id: string; reason: string };
    const headers = await request.allHeaders();
    const response = await fetch(`${process.env.PUBLIC_SUPABASE_URL}/rest/v1/rpc/cancel_competition`, {
      method: 'POST',
      headers: { apikey: headers.apikey, Authorization: headers.authorization, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_competition_id: body.competition_id, p_reason: body.reason }),
    });
    const summary = await response.json();
    await route.fulfill({
      status: response.ok ? 200 : 409,
      json: response.ok ? { status: 'cancelled', summary, refunds: { requested: 0, failed: 0 } } : { error: summary.message },
    });
  });
  // Przebudowa strony po odwołaniu — poza zakresem testu.
  await page.route('**/functions/v1/site-rebuild', (route) => route.fulfill({ status: 200, json: { status: 'queued' } }));
}

test.describe('admin — odwołanie zawodów', () => {
  test.beforeEach(async ({ page }) => {
    await signIn(page, 'admin');
  });

  test('AC-24, AC-27: okno z liczbami, odwołanie, lista zwrotów, edycja tylko opisu i powodu, „Odwołane” w /panel/', async ({ page }) => {
    const competition = await seedCompetition();
    await routeCompetitionCancel(page);
    await page.goto(`/panel/zawody/edytuj/?id=${competition.id}`);

    await page.getByRole('button', { name: 'Odwołaj zawody' }).click();
    const dialog = page.getByRole('dialog', { name: 'Odwołanie zawodów' });
    await expect(dialog).toContainText('Zawody zostaną oznaczone jako odwołane.');
    await expect(dialog).toContainText('online — automatycznie przez Tpay (1), na miejscu — lista do zwrotu (1)');
    await expect(dialog.getByText('Nie wpisuj danych osobowych.')).toBeVisible();
    await dialog.getByLabel('Powód odwołania (widoczny publicznie) *').fill('ab');
    await dialog.getByRole('button', { name: 'Odwołaj zawody' }).click();
    await expect(dialog.getByText('Powód odwołania musi mieć od 3 do 200 znaków.')).toBeVisible();
    await dialog.getByLabel('Powód odwołania (widoczny publicznie) *').fill('Zamknięcie osi');
    await dialog.getByRole('button', { name: 'Odwołaj zawody' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Zawody odwołane.' })).toBeVisible();

    const { data: saved } = await admin().from('competitions').select('cancelled_at, cancel_reason').eq('id', competition.id).single();
    expect(saved!.cancelled_at).not.toBeNull();
    expect(saved!.cancel_reason).toBe('Zamknięcie osi');

    // AC-27: lista zwrotów jak dla wydarzeń.
    const refunds = page.getByRole('region', { name: 'Zwroty po odwołaniu' });
    await expect(refunds.getByRole('row').filter({ hasText: 'Online (Tpay)' })).toContainText('Zwrot w toku');
    await expect(refunds.getByRole('row').filter({ hasText: 'Osoba bez konta' })).toContainText('Do zwrotu na miejscu');

    // AC-27: tylko opis i powód; bez „Odwołaj zawody”, „Cofnij publikację” i „Usuń zawody”.
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Odwołane');
    await expect(page.getByText('Zawody odwołane. Zmienić można tylko opis i powód odwołania.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Odwołaj zawody' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Cofnij publikację' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Usuń zawody' })).toHaveCount(0);
    await expect(page.locator('#c-name')).toBeDisabled();
    await page.locator('#c-cancel-reason').fill('Zamknięcie osi strzeleckiej');
    await page.locator('#c-description').fill('Nowy termin podamy wkrótce.');
    await page.getByRole('button', { name: 'Zapisz' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Zapisano' })).toBeVisible();
    const { data: edited } = await admin().from('competitions').select('cancel_reason, description').eq('id', competition.id).single();
    expect(edited).toEqual({ cancel_reason: 'Zamknięcie osi strzeleckiej', description: 'Nowy termin podamy wkrótce.' });

    // AC-27: stan „Odwołane” w liście `/panel/`.
    await page.goto('/panel/');
    await expect(page.getByRole('listitem').filter({ hasText: competition.name })).toContainText('Odwołane');
  });
});

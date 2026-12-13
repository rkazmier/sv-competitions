import { expect, test } from '@playwright/test';
import { admin, hasLocalSupabase, signIn, unique } from './support/supabase';

// SPEC-018 US-4 (AC-14, AC-21…AC-23): wejściówka na zawody w `/panel/sprzedaz/`, `/panel/zamowienia/przyznaj/`
// i `/panel/zamowienia/`. Reguły bazy (limit z blokadą, osoba bez konta, prezent, zwroty) sprawdza pgTAP:
// supabase/tests/047_competition_ticket_on_site_grant_test.sql.
test.skip(!hasLocalSupabase && !process.env.CI, 'Brak lokalnego Supabase (supabase start + zmienne środowiskowe)');

const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

async function seedCompetition(fields: Record<string, unknown> = {}): Promise<{ id: string; name: string }> {
  const db = admin();
  const { data: discipline } = await db.from('disciplines').insert({ name: unique('Dyscyplina P') }).select('id').single();
  const { data: rulebook } = await db
    .from('rulebooks')
    .insert({ title: unique('Regulamin P'), file_path: `rulebooks/${crypto.randomUUID()}.pdf`, file_size: 10 })
    .select('id')
    .single();
  const { data, error } = await db
    .from('competitions')
    .insert({
      name: unique('Puchar P'),
      discipline_id: discipline!.id,
      rulebook_id: rulebook!.id,
      starts_on: day(20),
      ends_on: day(21),
      status: 'published',
      ticket_price: 15000,
      ...fields,
    })
    .select('id, name')
    .single();
  expect(error).toBeNull();
  return data!;
}

async function seedPerson(): Promise<{ id: string; fullName: string }> {
  const db = admin();
  const fullName = unique('Ewa Zawodniczka');
  const { data, error } = await db.auth.admin.createUser({
    email: `${unique('zawody-panel').replace(/\s/g, '-')}@example.test`,
    email_confirm: true,
  });
  expect(error).toBeNull();
  expect((await db.from('profiles').update({ full_name: fullName }).eq('id', data.user!.id)).error).toBeNull();
  return { id: data.user!.id, fullName };
}

async function paidOrder(competition: { id: string; name: string }): Promise<void> {
  const { error } = await admin().from('orders').insert({
    competition_id: competition.id,
    item_name: `Wejściówka: ${competition.name}`,
    amount: 15000,
    payment_method: 'tpay',
    status: 'paid',
    paid_at: new Date().toISOString(),
  });
  expect(error).toBeNull();
}

test('AC-21: obsługa sprzedaje wejściówkę na zawody osobie z kontem; lista z ceną, „wolne: N” i „wyprzedane”', async ({ page }) => {
  const competition = await seedCompetition({ capacity: 5 });
  const full = await seedCompetition({ capacity: 1 });
  await paidOrder(full);
  const person = await seedPerson();
  await signIn(page, 'staff');

  await page.goto('/panel/sprzedaz/');
  await page.getByLabel('Imię i nazwisko lub e-mail').fill(person.fullName);
  await page.getByRole('button', { name: 'Szukaj' }).click();
  await page.getByRole('button', { name: `Wybierz: ${person.fullName}` }).click();

  const select = page.getByLabel('Produkt lub wejściówka *');
  await expect(select.locator('option', { hasText: `Wejściówka: ${full.name} — 150,00 zł — wyprzedane` })).toBeDisabled();
  await select.selectOption({ label: `Wejściówka: ${competition.name} — 150,00 zł — wolne: 5` });
  await page.getByLabel('Gotówka').check();
  await page.getByRole('button', { name: 'Zarejestruj sprzedaż' }).click();
  await expect(page.getByText(/^Sprzedaż zarejestrowana: SV-\d{4}-\d{6,}\.$/)).toBeVisible();

  const { data } = await admin()
    .from('orders')
    .select('competition_id, payment_method, status, user_passes(kind, competition_id)')
    .eq('user_id', person.id)
    .single();
  expect(data).toMatchObject({
    competition_id: competition.id,
    payment_method: 'on_site',
    status: 'paid',
    user_passes: { kind: 'event_ticket', competition_id: competition.id },
  });
});

test('AC-21: osoba bez konta — tylko zawody trwające dziś', async ({ page }) => {
  // Bez blokady karnetów — inaczej dzisiejsze zawody zmieniają listę osoby bez konta w innych testach (SPEC-012 AC-43).
  const today = await seedCompetition({ starts_on: day(0), ends_on: day(1), blocks_passes: false });
  const later = await seedCompetition();
  await signIn(page, 'staff');

  await page.goto('/panel/sprzedaz/');
  await page.getByLabel('Osoba bez konta').check();
  const options = page.getByLabel('Produkt lub wejściówka *').locator('option');
  await expect(options.filter({ hasText: `Wejściówka: ${today.name}` })).toHaveText(/ — 150,00\szł$/);
  await expect(options.filter({ hasText: later.name })).toHaveCount(0);
});

test.describe('admin', () => {
  test.beforeEach(async ({ page }) => {
    await signIn(page, 'admin');
  });

  test('AC-22: przyznanie wejściówki na zawody — lista „Wejściówki”, ważność w dniach zawodów, zamówienie prezent', async ({ page }) => {
    const competition = await seedCompetition({ capacity: 10 });
    const person = await seedPerson();

    await page.goto(`/panel/zamowienia/przyznaj/?osoba=${person.id}`);
    await expect(page.getByText(`Wybrana osoba: ${person.fullName}`)).toBeVisible();
    const option = page.getByLabel('Co przyznać *').locator('optgroup[label="Wejściówki"] option', { hasText: competition.name });
    await expect(option).toHaveText(new RegExp(`^Wejściówka: ${competition.name} — .+ — wolne: 10$`));
    await page.getByLabel('Co przyznać *').selectOption({ label: (await option.textContent())! });
    await expect(page.getByText('Wejściówka ważna w dniach zawodów.')).toBeVisible();
    await page.getByLabel('Powód *').fill('Nagroda dla zwyciężczyni');
    await page.getByRole('button', { name: 'Przyznaj karnet' }).click();
    await expect(page.getByText(new RegExp(`^Przyznano: Wejściówka: ${competition.name}`))).toBeVisible();

    const { data } = await admin()
      .from('orders')
      .select('competition_id, amount, payment_method, user_passes(competition_id)')
      .eq('user_id', person.id)
      .single();
    expect(data).toMatchObject({
      competition_id: competition.id,
      amount: 0,
      payment_method: 'gift',
      user_passes: { competition_id: competition.id },
    });
  });

  test('AC-23: filtr „Produkt” — zawody; „Anuluj i zwróć” wejściówki na miejscu', async ({ page }) => {
    const competition = await seedCompetition();
    const person = await seedPerson();
    const { data: order, error } = await admin()
      .from('orders')
      .insert({
        user_id: person.id,
        competition_id: competition.id,
        item_name: `Wejściówka: ${competition.name}`,
        amount: 15000,
        payment_method: 'on_site',
        on_site_method: 'cash',
      })
      .select('id, order_number')
      .single();
    expect(error).toBeNull();
    expect((await admin().rpc('fulfil_order', { p_order_id: order!.id })).error).toBeNull();

    await page.goto('/panel/zamowienia/');
    await page.getByLabel('Produkt lub wejściówka').selectOption({ label: `Wejściówka: ${competition.name}` });
    await page.getByRole('button', { name: 'Pokaż' }).click();
    const row = page.getByRole('row').filter({ hasText: order!.order_number });
    await expect(row).toContainText(person.fullName);
    await expect(row.getByRole('button', { name: /Odstąpienie/ })).toHaveCount(0);

    await row.getByRole('button', { name: /^Anuluj i zwróć/ }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Potwierdź zwrot' }).click();
    await expect(row).toContainText('Zwrócone');
    const { data } = await admin().from('orders').select('status, user_passes(status)').eq('id', order!.id).single();
    expect(data).toMatchObject({ status: 'refunded', user_passes: { status: 'cancelled' } });
  });
});

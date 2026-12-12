import { expect, test, type Page } from '@playwright/test';
import { admin, hasLocalSupabase, signInAs, unique } from './support/supabase';

// SPEC-016 US-1, US-2 (UI): Prowadzący z uprawnieniami wpisuje się sam z `/konto/` — AC-1…AC-12.
// Reguły bazy (dostęp, osoba, Prowadzący, zużycie, blokada): pgTAP z #245. Samodzielny wpis nie zmienia dyżurnego.
test.skip(!hasLocalSupabase && !process.env.CI, 'Brak lokalnego Supabase (supabase start + zmienne środowiskowe)');

const PASSWORD = 'local-e2e-self-entry-password';
const ADDRESS = 'ul. Stalowa 1, Katowice';
const SELF_URL = '/panel/ksiazka/?tryb=samodzielny';
const BUTTON = 'Wpisz się do książki';

interface Officer {
  id: string;
  email: string;
  fullName: string;
  officerId: string;
  passName: string | null;
  passId: string | null;
}

/** Konto z profilem „Gotowy do wpisu”, zgłoszeniem prowadzącego (`status`) i opcjonalnie karnetem 5 wejść. */
async function seedOfficer(options: { status?: string; pass?: boolean; role?: string } = {}): Promise<Officer> {
  const db = admin();
  const email = `${unique('samodzielny').replace(/\s/g, '-')}@example.test`;
  const { data: user, error } = await db.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { privacy_notice_ack: true },
  });
  if (error || !user.user) throw error ?? new Error('Brak konta');
  const id = user.user.id;
  const fullName = unique('Prowadzący Samodzielny');
  await db.from('profiles').update({ full_name: fullName, address: ADDRESS, role: options.role ?? 'user' }).eq('id', id);
  const { data: officer } = await db
    .from('range_officers')
    .insert({ full_name: fullName, profile_id: id, license_number: '1', institution: 'PZSS', status: options.status ?? 'approved' })
    .select('id')
    .single();
  let passName: string | null = null;
  let passId: string | null = null;
  if (options.pass) {
    passName = unique('Karnet 5 wejść');
    const { data: product } = await db.from('products').insert({ kind: 'entries', name: passName, price: 1000, entries: 5 }).select('id').single();
    const { data: order } = await db
      .from('orders')
      .insert({ user_id: id, product_id: product!.id, item_name: passName, amount: 1000, payment_method: 'on_site', on_site_method: 'cash' })
      .select('id')
      .single();
    expect((await db.rpc('fulfil_order', { p_order_id: order!.id })).error).toBeNull();
    const { data: pass } = await db.from('user_passes').select('id').eq('order_id', order!.id).single();
    passId = pass!.id as string;
  }
  return { id, email, fullName, officerId: officer!.id as string, passName, passId };
}

/** Podpis myszą: `steps` ruchów = tyle punktów ścieżki (+1 za naciśnięcie). */
async function drawSignature(page: Page, steps = 30): Promise<void> {
  const pad = page.getByRole('img', { name: /Pole podpisu/ });
  await pad.scrollIntoViewIfNeeded();
  const box = (await pad.boundingBox())!;
  await page.mouse.move(box.x + 20, box.y + 40);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 20, box.y + box.height - 40, { steps });
  await page.mouse.up();
}

const main = (page: Page) => page.getByRole('main');
const self = (page: Page) => page.locator('[data-self-entry]');

test('AC-1, AC-4, AC-6, AC-8, AC-9, AC-11, AC-12: wejście z /konto/, własny wpis z karnetem, historia wejść', async ({ page }) => {
  const officer = await seedOfficer({ pass: true });
  await signInAs(page, officer.email, PASSWORD);

  // AC-1: przycisk pod „Pokaż kod na pełnym ekranie”, także bez dyżuru.
  await page.goto('/konto/');
  const fullscreen = page.getByRole('button', { name: 'Pokaż kod na pełnym ekranie' });
  const link = page.getByRole('link', { name: BUTTON });
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute('href', SELF_URL);
  expect((await link.boundingBox())!.y).toBeGreaterThan((await fullscreen.boundingBox())!.y);
  await link.click();

  // AC-4: nagłówek, „Wróć do konta”, od razu krok uprawnienia — bez skanu, wyszukiwarki, dyżurnego, menu, listy wpisów.
  await expect(page).toHaveURL(new RegExp(`${SELF_URL.replace(/[?/]/g, '\\$&')}$`));
  await expect(main(page).getByRole('heading', { level: 1, name: 'Samodzielny wpis do książki' })).toBeVisible();
  await expect(self(page).getByRole('link', { name: 'Wróć do konta' })).toHaveAttribute('href', '/konto/');
  await expect(main(page).getByRole('button', { name: 'Skanuj kod QR' })).toHaveCount(0);
  await expect(main(page).getByRole('button', { name: 'Osoba bez konta' })).toHaveCount(0);
  await expect(main(page).getByRole('heading', { name: 'Kto prowadzi dziś strzelanie?' })).toHaveCount(0);
  await expect(main(page).getByRole('heading', { name: 'Dzisiejsze wpisy' })).toHaveCount(0);
  await expect(page.locator('[data-panel-menu]:visible')).toHaveCount(0);

  // AC-6: lista i domyślny wybór jak SPEC-005 AC-10, AC-11.
  const pass = self(page).getByRole('radio', { name: `${officer.passName} — zostanie 4` });
  await expect(pass).toBeChecked();
  await self(page).getByRole('button', { name: 'Dalej' }).click();

  // AC-8: dane wpisu, „Prowadzący: <ja>” bez „Zmień”, regulamin, pole podpisu.
  const sign = page.locator('[data-self-sign]');
  await expect(sign.getByRole('heading', { name: 'Wpis do książki rejestru pobytu' })).toBeFocused();
  await expect(sign.locator('[data-self-field="time"]')).toHaveText(/^\d{2}\.\d{2}\.\d{4}, \d{2}:\d{2}$/);
  await expect(sign.locator('[data-self-field="name"]')).toHaveText(officer.fullName);
  await expect(sign.locator('[data-self-field="permit"]')).toHaveText(ADDRESS);
  await expect(sign.locator('[data-self-field="officer"]')).toHaveText(officer.fullName);
  await expect(sign.getByRole('button', { name: /Zmień/ })).toHaveCount(0);
  await expect(sign.getByRole('region', { name: 'Regulamin strzelnicy' })).toBeVisible();
  const save = sign.getByRole('button', { name: 'Zapisz wpis' });
  await expect(save).toBeDisabled();
  await drawSignature(page);
  await save.click();

  // AC-11: potwierdzenie z „Wróć do konta”, bez „Następna osoba”.
  const done = page.locator('[data-self-done]');
  await expect(done.getByText(new RegExp(`^Wpisano do książki: ${officer.fullName}, \\d{2}:\\d{2}\\.$`))).toBeVisible();
  await expect(done.getByRole('link', { name: 'Wróć do konta' })).toBeVisible();
  await expect(main(page).getByRole('button', { name: 'Następna osoba' })).toHaveCount(0);

  // AC-9: osoba = ja, Prowadzący = moje zgłoszenie, `created_by` = ja, zużycie karnetu.
  const db = admin();
  const { data: entry } = await db.from('range_log').select('*').eq('profile_id', officer.id).single();
  expect(entry).toMatchObject({
    full_name: officer.fullName,
    address: ADDRESS,
    range_officer_id: officer.officerId,
    range_officer_name: officer.fullName,
    created_by: officer.id,
    is_companion: false,
  });
  const { data: usage } = await db.from('pass_usages').select('user_pass_id, effect').eq('range_log_entry_id', entry!.id).single();
  expect(usage).toEqual({ user_pass_id: officer.passId, effect: 'decremented' });

  // AC-12: wpis w „Historii wejść” z Prowadzącym = ja i wykorzystanym uprawnieniem.
  await done.getByRole('link', { name: 'Wróć do konta' }).click();
  const row = page.getByRole('region', { name: 'Historia wejść' }).getByRole('row').nth(1);
  await expect(row.getByRole('cell').nth(1)).toHaveText(officer.fullName);
  await expect(row.getByRole('cell').nth(2)).toHaveText(officer.passName!);

  // AC-5: drugi wpis tego dnia — ostrzeżenie, „Kontynuuj” prowadzi do wyboru uprawnienia.
  await page.getByRole('link', { name: BUTTON }).click();
  const warning = self(page).getByText(/^Masz dziś wpis o \d{2}:\d{2}\. Kontynuować\?$/);
  await expect(warning).toBeVisible();
  await expect(warning).toBeFocused();
  await expect(self(page).getByRole('radio')).toHaveCount(0);
  await self(page).getByRole('button', { name: 'Kontynuuj' }).click();
  await expect(self(page).getByRole('radio', { name: `${officer.passName} — zostanie 3` })).toBeChecked();
});

test('AC-2, AC-3: zgłoszenie oczekujące — bez przycisku w /konto/, tryb samodzielny bez uprawnień', async ({ page }) => {
  const officer = await seedOfficer({ status: 'pending', pass: true });
  await signInAs(page, officer.email, PASSWORD);

  await page.goto('/konto/');
  await expect(page.getByRole('button', { name: 'Pokaż kod na pełnym ekranie' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Twoje dane' })).toBeVisible();
  await expect(page.getByRole('link', { name: BUTTON })).toBeHidden();

  await page.goto(SELF_URL);
  await expect(main(page).getByText('Nie masz uprawnień do panelu.')).toBeVisible();
  await expect(
    main(page).getByText('Samodzielny wpis wymaga zatwierdzonych uprawnień prowadzącego i kompletnych danych w „Twoje dane”.'),
  ).toBeVisible();
  await expect(main(page).getByRole('link', { name: 'Wróć do konta' })).toHaveAttribute('href', '/konto/');
  await expect(main(page).getByRole('heading', { name: 'Kto prowadzi dziś strzelanie?' })).toBeHidden();
  await expect(main(page).getByRole('heading', { name: 'Samodzielny wpis do książki' })).toBeHidden();
  await expect(page.locator('[data-panel-menu]:visible')).toHaveCount(0);
});

test('AC-4, AC-7: Obsługa z uprawnieniami prowadzącego bez uprawnienia na dziś — tylko „Kup w Ofercie”', async ({ page }) => {
  const officer = await seedOfficer({ role: 'staff' });
  await signInAs(page, officer.email, PASSWORD);

  await page.goto(SELF_URL);
  await expect(main(page).getByRole('heading', { level: 1, name: 'Samodzielny wpis do książki' })).toBeVisible();
  await expect(main(page).getByRole('heading', { name: 'Kogo wpisujemy?' })).toBeHidden();
  await expect(self(page).getByText('Brak ważnego karnetu lub wejścia na dziś.', { exact: true })).toBeVisible();
  await expect(self(page).getByRole('link', { name: 'Kup w Ofercie' })).toHaveAttribute('href', '/oferta/');
  await expect(self(page).getByText('Po opłaceniu wróć do konta i kliknij „Wpisz się do książki”.')).toBeVisible();
  await expect(main(page).getByRole('link', { name: 'Sprzedaj na miejscu' })).toBeHidden();
  await expect(main(page).getByRole('button', { name: 'Wpisz jako osobę towarzyszącą' })).toBeHidden();
  await expect(self(page).getByRole('button', { name: 'Dalej' })).toBeHidden();

  // §6: na 320 px bez poziomego przewijania.
  await page.setViewportSize({ width: 320, height: 640 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test('AC-10: utrata uprawnień w trakcie wpisu — komunikat i „Wróć do konta”, bez wpisu', async ({ page }) => {
  const officer = await seedOfficer({ pass: true });
  await signInAs(page, officer.email, PASSWORD);

  await page.goto(SELF_URL);
  await self(page).getByRole('button', { name: 'Dalej' }).click();
  await drawSignature(page);
  // Admin ukrywa zgłoszenie, gdy Prowadzący jest na ekranie podpisu.
  await admin().from('range_officers').update({ is_active: false }).eq('id', officer.officerId);
  await page.getByRole('button', { name: 'Zapisz wpis' }).click();

  const lost = page.locator('[data-self-lost]');
  await expect(lost.getByRole('alert')).toHaveText('Nie masz już uprawnień do samodzielnego wpisu — wpis nie został zapisany.');
  await expect(lost.getByRole('link', { name: 'Wróć do konta' })).toHaveAttribute('href', '/konto/');
  const { count } = await admin().from('range_log').select('id', { count: 'exact', head: true }).eq('profile_id', officer.id);
  expect(count).toBe(0);
});

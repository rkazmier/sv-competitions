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

/** Konto osoby towarzyszącej: gotowe (decyzja z organem) albo z brakami danych (bez decyzji i adresu). */
async function seedCompanion(ready = true): Promise<{ id: string; fullName: string; qrToken: string }> {
  const db = admin();
  const { data: user, error } = await db.auth.admin.createUser({
    email: `${unique('towarzysz').replace(/\s/g, '-')}@example.test`,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { privacy_notice_ack: true },
  });
  if (error || !user.user) throw error ?? new Error('Brak konta');
  const fullName = unique('Osoba Towarzysząca');
  const data = ready ? { full_name: fullName, permit_number: 'SA-123/2026', permit_authority: 'KWP Katowice' } : { full_name: fullName };
  await db.from('profiles').update(data).eq('id', user.user.id);
  const { data: row } = await db.from('profiles').select('qr_token').eq('id', user.user.id).single();
  return { id: user.user.id, fullName, qrToken: row!.qr_token as string };
}

/** Atrapa kamery (CI nie ma kamery): `BarcodeDetector` „odczytuje” `window.__qrCode` — test zmienia go między skanami. */
async function fakeCamera(page: Page, code: string): Promise<void> {
  await page.addInitScript((value) => {
    const state = window as unknown as { __qrCode: string; BarcodeDetector: unknown };
    state.__qrCode = value;
    state.BarcodeDetector = class {
      static async getSupportedFormats() {
        return ['qr_code'];
      }
      async detect() {
        return [{ rawValue: state.__qrCode }];
      }
    };
    navigator.mediaDevices.getUserMedia = async () => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 64;
      canvas.getContext('2d')!.fillRect(0, 0, 64, 64);
      return canvas.captureStream();
    };
  }, code);
}

/** Własny wpis z karnetem przez UI (AC-9) — kończy się potwierdzeniem. */
async function enterSelf(page: Page): Promise<void> {
  await page.goto(SELF_URL);
  await self(page).getByRole('button', { name: 'Dalej' }).click();
  await drawSignature(page);
  await page.getByRole('button', { name: 'Zapisz wpis' }).click();
  await expect(page.locator('[data-self-done]').getByText(/^Wpisano do książki:/)).toBeVisible();
}

/** UI „widzi” dzisiejszy własny wpis, którego w bazie nie ma (spreparowane żądanie, AC-18). */
async function fakeTodayEntry(page: Page): Promise<void> {
  await page.route('**/rest/v1/rpc/my_range_entries', (route) =>
    route.fulfill({ json: [{ id: crypto.randomUUID(), entered_at: new Date().toISOString(), is_companion: false }] }),
  );
}

const COMPANION_PASS = 'osoba towarzysząca (bez zużycia uprawnienia)';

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
  // Telefon: dane wpisu na całą szerokość karty (regresja: długa etykieta zwężała kolumnę do jednego znaku).
  const viewport = page.viewportSize()!;
  await page.setViewportSize({ width: 320, height: 640 });
  const widths = await sign.locator('.entry-data').evaluate((dl) => ({
    list: dl.getBoundingClientRect().width,
    values: [...dl.querySelectorAll('dd')].map((dd) => dd.getBoundingClientRect().width),
  }));
  for (const width of widths.values) expect(width).toBeCloseTo(widths.list, 0);
  await page.setViewportSize(viewport);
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

test('AC-3, AC-14 (SPEC-020): niezalogowany w trybie samodzielnym → logowanie z powrotem do trybu samodzielnego', async ({ page }) => {
  await page.goto(SELF_URL);
  await expect(page).toHaveURL('/logowanie/?next=%2Fpanel%2Fksiazka%2F%3Ftryb%3Dsamodzielny');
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

// SPEC-016 US-3 (UI, #247): osoba towarzysząca Prowadzącego — AC-13…AC-18.
test('AC-11, AC-13, AC-14, AC-16, AC-17: osoba towarzysząca z kontem przez kod QR, bez zużycia uprawnienia', async ({ page }) => {
  const officer = await seedOfficer({ pass: true });
  const companion = await seedCompanion();
  await fakeCamera(page, companion.qrToken);
  await signInAs(page, officer.email, PASSWORD);
  await enterSelf(page);

  // AC-11 → AC-13: tylko „Skanuj kod QR” i „Osoba bez konta”, bez wyszukiwarki.
  await self(page).getByRole('button', { name: 'Dodaj osobę towarzyszącą' }).click();
  const find = page.locator('[data-self-find]');
  await expect(find.getByRole('heading', { name: 'Kogo wpisujemy?' })).toBeFocused();
  await expect(find.getByRole('button', { name: 'Skanuj kod QR' })).toBeVisible();
  await expect(find.getByRole('button', { name: 'Osoba bez konta' })).toBeVisible();
  await expect(main(page).getByRole('searchbox')).toHaveCount(0);
  await find.getByRole('button', { name: 'Skanuj kod QR' }).click();

  // AC-14, AC-16: dane osoby, Prowadzący = ja bez „Zmień”, bez kroku uprawnienia; tryb „podaj urządzenie”.
  const sign = page.locator('[data-self-sign]');
  await expect(sign.getByRole('heading', { name: 'Wpis do książki rejestru pobytu' })).toBeFocused();
  await expect(sign.locator('[data-self-field="name"]')).toHaveText(companion.fullName);
  await expect(sign.locator('[data-self-field="permit"]')).toHaveText('SA-123/2026, KWP Katowice');
  await expect(sign.locator('[data-self-field="officer"]')).toHaveText(officer.fullName);
  await expect(sign.locator('[data-self-field="pass"]')).toHaveText(COMPANION_PASS);
  await expect(sign.getByRole('button', { name: /Zmień/ })).toHaveCount(0);
  await expect(sign.getByRole('region', { name: 'Klauzula informacyjna' })).toBeHidden();
  await expect(page.locator('.site-header')).toBeHidden();
  await expect(self(page).getByRole('link', { name: 'Wróć do konta' })).toBeHidden();
  await drawSignature(page);
  await sign.getByRole('button', { name: 'Zapisz wpis' }).click();

  // AC-17: potwierdzenie jak AC-11; nawigacja wraca.
  const done = page.locator('[data-self-done]');
  await expect(done.getByText(new RegExp(`^Wpisano do książki: ${companion.fullName}, \\d{2}:\\d{2}\\.$`))).toBeVisible();
  await expect(page.locator('.site-header')).toBeVisible();
  const db = admin();
  const { data: entry } = await db.from('range_log').select('*').eq('profile_id', companion.id).single();
  expect(entry).toMatchObject({
    full_name: companion.fullName,
    permit_number: 'SA-123/2026',
    range_officer_id: officer.officerId,
    range_officer_name: officer.fullName,
    created_by: officer.id,
    is_companion: true,
  });
  const { count: usages } = await db.from('pass_usages').select('id', { count: 'exact', head: true }).eq('user_pass_id', officer.passId!);
  expect(usages).toBe(1);

  // AC-17: „Dodaj osobę towarzyszącą” — kolejna osoba.
  await done.getByRole('button', { name: 'Dodaj osobę towarzyszącą' }).click();
  await expect(find.getByRole('heading', { name: 'Kogo wpisujemy?' })).toBeFocused();
});

test('AC-5, AC-15, AC-17: osoba bez konta — walidacja, klauzula informacyjna, wpis bez profilu', async ({ page }) => {
  const officer = await seedOfficer({ pass: true });
  await signInAs(page, officer.email, PASSWORD);
  await enterSelf(page);

  // AC-5: drugie wejście tego dnia — „Dodaj osobę towarzyszącą” zamiast nowego własnego wpisu.
  await page.goto(SELF_URL);
  await expect(self(page).getByText(/^Masz dziś wpis o \d{2}:\d{2}\. Kontynuować\?$/)).toBeVisible();
  await self(page).getByRole('button', { name: 'Dodaj osobę towarzyszącą' }).click();
  await self(page).getByRole('button', { name: 'Osoba bez konta' }).click();

  // AC-15: walidacja jak SPEC-005 AC-18.
  const guest = page.locator('[data-self-guest]');
  await expect(guest.getByRole('heading', { name: 'Osoba bez konta' })).toBeFocused();
  const fullName = unique('Gość Prowadzącego');
  await guest.getByLabel('Imię i nazwisko *').fill(fullName);
  await guest.getByLabel('Numer decyzji').fill('SA-1/2026');
  await guest.getByRole('button', { name: 'Dalej' }).click();
  await expect(guest.getByText('Podaj numer decyzji razem z organem wydającym.')).toBeVisible();
  await guest.getByLabel('Numer decyzji').fill('');
  await guest.getByLabel('Adres zamieszkania').fill(ADDRESS);
  await guest.getByRole('button', { name: 'Dalej' }).click();

  // AC-15, AC-16: klauzula informacyjna przed podpisem, Prowadzący = ja.
  const sign = page.locator('[data-self-sign]');
  await expect(sign.getByRole('region', { name: 'Klauzula informacyjna' })).toBeVisible();
  await expect(sign.locator('[data-self-field="name"]')).toHaveText(fullName);
  await expect(sign.locator('[data-self-field="officer"]')).toHaveText(officer.fullName);
  await drawSignature(page);
  await sign.getByRole('button', { name: 'Zapisz wpis' }).click();
  await expect(page.locator('[data-self-done]').getByText(new RegExp(`^Wpisano do książki: ${fullName},`))).toBeVisible();

  // AC-17: wpis bez profilu, Prowadzący i `created_by` = ja.
  const { data: entry } = await admin().from('range_log').select('*').eq('full_name', fullName).single();
  expect(entry).toMatchObject({
    profile_id: null,
    address: ADDRESS,
    range_officer_id: officer.officerId,
    created_by: officer.id,
    is_companion: true,
  });
});

test('AC-14: własny kod i konto z brakami danych — komunikaty, bez „Uzupełnij dane”', async ({ page }) => {
  const officer = await seedOfficer({ pass: true });
  const incomplete = await seedCompanion(false);
  const { data: own } = await admin().from('profiles').select('qr_token').eq('id', officer.id).single();
  await fakeCamera(page, own!.qr_token as string);
  await fakeTodayEntry(page);
  await signInAs(page, officer.email, PASSWORD);

  await page.goto(SELF_URL);
  await self(page).getByRole('button', { name: 'Dodaj osobę towarzyszącą' }).click();
  const find = page.locator('[data-self-find]');
  await find.getByRole('button', { name: 'Skanuj kod QR' }).click();
  await expect(find.getByRole('alert')).toHaveText('To Twój kod. Zeskanuj kod osoby towarzyszącej.');

  await page.evaluate((code) => ((window as unknown as { __qrCode: string }).__qrCode = code), incomplete.qrToken);
  await find.getByRole('button', { name: 'Skanuj kod QR' }).click();
  await expect(find.getByRole('alert')).toHaveText(
    'Ta osoba ma niekompletne dane. Niech uzupełni je w swoim koncie albo wpisz ją jako osobę bez konta.',
  );
  await expect(main(page).getByRole('button', { name: 'Uzupełnij dane' })).toHaveCount(0);

  await page.evaluate(() => ((window as unknown as { __qrCode: string }).__qrCode = 'nieznany-kod-0000000000'));
  await find.getByRole('button', { name: 'Skanuj kod QR' }).click();
  await expect(find.getByRole('alert')).toHaveText('Nie znaleziono konta dla tego kodu.');

  // §6: na 320 px bez poziomego przewijania.
  await page.setViewportSize({ width: 320, height: 640 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test('AC-18: bez własnego wpisu baza odrzuca osobę towarzyszącą (self_entry_required)', async ({ page }) => {
  const officer = await seedOfficer({ pass: true });
  await fakeTodayEntry(page);
  await signInAs(page, officer.email, PASSWORD);

  await page.goto(SELF_URL);
  await self(page).getByRole('button', { name: 'Dodaj osobę towarzyszącą' }).click();
  await self(page).getByRole('button', { name: 'Osoba bez konta' }).click();
  const guest = page.locator('[data-self-guest]');
  await guest.getByLabel('Imię i nazwisko *').fill(unique('Gość'));
  await guest.getByLabel('Adres zamieszkania').fill(ADDRESS);
  await guest.getByRole('button', { name: 'Dalej' }).click();
  await drawSignature(page);
  await page.getByRole('button', { name: 'Zapisz wpis' }).click();

  await expect(page.locator('[data-self-sign]').getByRole('alert')).toHaveText(
    'Najpierw wpisz siebie — osobę towarzyszącą dodasz po własnym wpisie.',
  );
  const { count } = await admin().from('range_log').select('id', { count: 'exact', head: true }).eq('created_by', officer.id);
  expect(count).toBe(0);
});

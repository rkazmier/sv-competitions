import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { admin, hasLocalSupabase, signIn, unique } from './support/supabase';

// SPEC-013 US-4 (AC-21…AC-28): panel faktur `/panel/faktury/`; SPEC-004 AC-14: „Dodaj dane do faktury” w `/panel/zamowienia/`.
// Stany zadań ustawiamy kluczem secret (jak `invoice-issue`) — reguły przejść sprawdza pgTAP: supabase/tests/043_invoice_jobs_test.sql.
// Przełącznik inFakt (AC-29, stan globalny) — osobny plik invoices-enable.spec.ts po pozostałych testach.
// `company-lookup` jest podmieniony (`page.route`) — jego logikę sprawdzają testy Deno.
test.skip(!hasLocalSupabase && !process.env.CI, 'Brak lokalnego Supabase (supabase start + zmienne środowiskowe)');

const NIP = '5260250274';

interface Seeded {
  orderId: string;
  orderNumber: string;
  userId: string;
  person: string;
  company: string;
}

/** Opłacone zamówienie na miejscu (gotówka, 120,00 zł), opcjonalnie z danymi faktury wpisanymi ręcznie (→ `manual_todo`). */
async function seedOrder(withInvoice: boolean, job: Record<string, unknown> = {}): Promise<Seeded> {
  const db = admin();
  const person = unique('Faktura Panel');
  const company = unique('Firma Panel');
  const { data: user, error: userError } = await db.auth.admin.createUser({
    email: `${unique('fpanel').replace(/\s/g, '-')}@example.test`,
    email_confirm: true,
  });
  expect(userError).toBeNull();
  const userId = user.user!.id;
  await db.from('profiles').update({ full_name: person }).eq('id', userId);
  const { data: product } = await db.from('products').insert({ kind: 'entries', name: unique('Karnet FP'), price: 12000, entries: 5 })
    .select('id, name').single();
  const { data: order, error } = await db.from('orders').insert({
    user_id: userId, product_id: product!.id, item_name: product!.name, amount: 12000,
    payment_method: 'on_site', on_site_method: 'cash',
  }).select('id, order_number').single();
  expect(error).toBeNull();
  expect((await db.rpc('fulfil_order', { p_order_id: order!.id })).error).toBeNull();
  if (withInvoice) {
    const { error: invoiceError } = await db.rpc('set_order_invoice_details', {
      p_order_id: order!.id, p_nip: NIP, p_company_name: company, p_street: 'ul. Panelowa 1', p_postal_code: '00-001',
      p_city: 'Warszawa', p_data_source: 'manual',
    });
    expect(invoiceError).toBeNull();
  }
  if (Object.keys(job).length) {
    expect((await db.from('invoice_jobs').update(job).eq('order_id', order!.id)).error).toBeNull();
  }
  return { orderId: order!.id, orderNumber: order!.order_number, userId, person, company };
}

const itemOf = (page: Page, company: string) => page.getByRole('listitem').filter({ hasText: company });

async function auditOf(orderId: string): Promise<string[]> {
  const { data } = await admin().from('audit_log').select('action').eq('changes->>order_id', orderId).order('created_at');
  return (data ?? []).map((row) => row.action as string);
}

test.describe('admin', () => {
  test.beforeEach(async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await signIn(page, 'admin');
  });

  test('AC-21, AC-22, AC-26, AC-27, AC-28, SPEC-006 AC-7: „Do działania”, eksport, oznaczenie i cofnięcie', async ({ page }) => {
    const seeded = await seedOrder(true);
    await page.goto('/panel/faktury/');

    // AC-21: tryb, zakładka „Do działania”, licznik w menu.
    await expect(page.getByText('Wystawianie faktur: ręczne')).toBeVisible();
    const item = itemOf(page, seeded.company);
    await expect(item).toContainText('Do wystawienia ręcznie');
    await expect(item).toContainText('Dane niezweryfikowane');
    await expect(item.locator('summary')).toContainText(seeded.orderNumber);
    await expect(page.getByRole('link', { name: /Faktury/ })).toContainText(/\(\d+\)/);

    // AC-22: dane z adresem w częściach i stawką VAT; kopiowanie.
    await item.locator('summary').click();
    await expect(item).toContainText('gotówka');
    await expect(item).toContainText('ul. Panelowa 1');
    await expect(item).toContainText('23%');
    await expect(item).toContainText('Liczba prób');
    await expect(item).not.toContainText(seeded.orderId);
    await item.getByRole('button', { name: 'Kopiuj: Numer zamówienia' }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(seeded.orderNumber);

    // AC-28: eksport CSV z nowymi kolumnami.
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Eksport CSV' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('faktury-do-dzialania.csv');
    const csv = readFileSync((await download.path())!, 'utf8');
    expect(csv.startsWith('﻿"NIP";"Nazwa nabywcy";"Adres"')).toBe(true);
    expect(csv).toContain('"Ulica i numer";"Kod pocztowy";"Miejscowość";"Stawka VAT";"Stan";"Numer faktury";"Numer KSeF"');
    expect(csv).toContain(`"${seeded.orderNumber}";"ul. Panelowa 1";"00-001";"Warszawa";"23%";"Do wystawienia ręcznie";"";""`);

    // AC-26 (`manual_todo`): bez notatki, walidacja numerów.
    await expect(item.getByLabel('Notatka *')).toHaveCount(0);
    await item.getByLabel('Numer KSeF').fill('zly-numer');
    await item.getByRole('button', { name: 'Oznacz jako wystawioną' }).click();
    await expect(item).toContainText('Wpisz numer faktury');
    await item.getByLabel('Numer faktury *').fill('FV 7/11/2026');
    await item.getByLabel('Numer KSeF').fill('5260250274-20261118-0100A0B1C2D3-E4');
    await item.getByRole('button', { name: 'Oznacz jako wystawioną' }).click();
    await expect(page.getByText('Oznaczono fakturę jako wystawioną.')).toBeVisible();
    await expect(itemOf(page, seeded.company)).toHaveCount(0);

    await page.getByRole('button', { name: 'Zakończone' }).click();
    const done = itemOf(page, seeded.company);
    await expect(done).toContainText('Oznaczona ręcznie');
    await done.locator('summary').click();
    await expect(done).toContainText('oznaczył(a)');

    // AC-27: cofnięcie oznaczenia → z powrotem w „Do działania”.
    page.once('dialog', (dialog) => dialog.accept());
    await done.getByRole('button', { name: 'Cofnij oznaczenie' }).click();
    await expect(page.getByText('Cofnięto oznaczenie.')).toBeVisible();
    await page.getByRole('button', { name: 'Do działania' }).click();
    await expect(itemOf(page, seeded.company)).toContainText('Do wystawienia ręcznie');
    expect(await auditOf(seeded.orderId)).toEqual(['invoice_issued', 'invoice_unmarked']);
  });

  test('AC-23, §6 ?order=: „Zmień dane do faktury” i „Zatwierdź i wystaw”', async ({ page }) => {
    const seeded = await seedOrder(true, { status: 'awaiting_approval' });
    await page.route('**/functions/v1/company-lookup', (route) =>
      route.fulfill({ json: { found: true, name: `${seeded.company} Rejestr`, address: 'ul. Rejestrowa 5, 00-001 Warszawa',
        street: 'ul. Rejestrowa 5', postal_code: '00-001', city: 'Warszawa', source: 'vat_whitelist' } }));
    await page.goto(`/panel/faktury/?order=${seeded.orderId}`);

    const item = itemOf(page, seeded.company);
    await expect(item).toContainText('Do zatwierdzenia — dane niezweryfikowane');
    await expect(item.getByRole('button', { name: 'Zatwierdź i wystaw' })).toBeVisible(); // rozwinięta z linku

    await item.getByRole('button', { name: 'Zmień dane do faktury' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText(seeded.orderNumber);
    await dialog.getByRole('button', { name: 'Zapisz' }).click();
    await expect(page.getByText('Zapisano dane do faktury.')).toBeVisible();
    await expect(item).toContainText('ul. Rejestrowa 5');

    await item.getByRole('button', { name: 'Zatwierdź i wystaw' }).click();
    await expect(page.getByText('Zatwierdzono. Faktura trafiła do kolejki.')).toBeVisible();
    await expect(itemOf(page, seeded.company)).toHaveCount(0);
    await page.getByRole('button', { name: 'W toku' }).click();
    await expect(itemOf(page, seeded.company)).toContainText('W kolejce');
    expect(await auditOf(seeded.orderId)).toEqual(['invoice_approved']);
  });

  test('AC-24: „Ponów” przy niepewnym tworzeniu wymaga „Sprawdziłem w inFakt”', async ({ page }) => {
    const seeded = await seedOrder(true, {
      status: 'needs_review', error_code: 'create_uncertain', create_started_at: new Date().toISOString(), attempts: 1,
    });
    await page.goto(`/panel/faktury/?order=${seeded.orderId}`);
    const item = itemOf(page, seeded.company);
    await expect(item).toContainText('Nie wiemy, czy inFakt utworzył fakturę.');
    const retry = item.getByRole('button', { name: 'Ponów' });
    await expect(retry).toBeDisabled();
    await item.getByLabel(`Sprawdziłem w inFakt — nie ma faktury z uwagą „Zamówienie ${seeded.orderNumber}”.`).check();
    await retry.click();
    await expect(page.getByText('Ponowiono.')).toBeVisible();
    await page.getByRole('button', { name: 'W toku' }).click();
    await expect(itemOf(page, seeded.company)).toContainText('W kolejce');
    expect(await auditOf(seeded.orderId)).toEqual(['invoice_retry']);
  });

  test('AC-25: „Wyślij ponownie do KSeF” z komunikatem KSeF', async ({ page }) => {
    const seeded = await seedOrder(true, {
      status: 'ksef_rejected', infakt_invoice_uuid: unique('uuid').replace(/\s/g, '-'), error_message: 'Błąd schematu FA(3)',
      ksef_sent_at: new Date().toISOString(),
    });
    await page.goto(`/panel/faktury/?order=${seeded.orderId}`);
    const item = itemOf(page, seeded.company);
    await expect(item).toContainText('Odrzucona przez KSeF');
    await expect(item).toContainText('Błąd schematu FA(3)');
    await expect(item.getByRole('button', { name: 'Zmień dane do faktury' })).toHaveCount(0);
    await item.getByRole('button', { name: 'Wyślij ponownie do KSeF' }).click();
    await expect(page.getByText('Ponowiono.')).toBeVisible();
    await page.getByRole('button', { name: 'W toku' }).click();
    await expect(itemOf(page, seeded.company)).toContainText('Wystawiona — wysyłka do KSeF');
  });

  test('AC-26, AC-27: tryb awaryjny — „Notatka” wymagana, cofnięcie wraca do stanu błędu', async ({ page }) => {
    const seeded = await seedOrder(true, { status: 'failed', error_code: 'transient', attempts: 6 });
    await page.goto(`/panel/faktury/?order=${seeded.orderId}`);
    const item = itemOf(page, seeded.company);
    await expect(item).toContainText('Błąd — wyczerpane próby');
    await item.locator('details.emergency > summary').click();
    await item.getByLabel('Numer faktury *').fill('FV 9/12/2026');
    await item.getByRole('button', { name: 'Oznacz jako wystawioną' }).click();
    await expect(item).toContainText('Wpisz notatkę');
    await item.getByLabel('Notatka *').fill('Wystawiona ręcznie w inFakt — awaria API');
    await item.getByRole('button', { name: 'Oznacz jako wystawioną' }).click();
    await expect(page.getByText('Oznaczono fakturę jako wystawioną.')).toBeVisible();

    await page.getByRole('button', { name: 'Zakończone' }).click();
    const done = itemOf(page, seeded.company);
    await done.locator('summary').click();
    await expect(done).toContainText('Wystawiona ręcznie w inFakt — awaria API');
    page.once('dialog', (dialog) => dialog.accept());
    await done.getByRole('button', { name: 'Cofnij oznaczenie' }).click();
    await expect(page.getByText('Cofnięto oznaczenie.')).toBeVisible();
    const { data: job } = await admin().from('invoice_jobs').select('status').eq('order_id', seeded.orderId).single();
    expect(job?.status).toBe('failed');
  });

  test('SPEC-004 AC-14: „Dodaj dane do faktury” do opłaconego zamówienia bez nadpisywania billing_details', async ({ page }) => {
    const seeded = await seedOrder(false);
    await page.route('**/functions/v1/company-lookup', (route) =>
      route.fulfill({ json: { found: true, name: seeded.company, address: 'ul. Rejestrowa 5, 00-001 Warszawa', street: 'ul. Rejestrowa 5',
        postal_code: '00-001', city: 'Warszawa', source: 'vat_whitelist' } }));
    await page.goto('/panel/zamowienia/');
    await page.getByLabel('Osoba lub nr zamówienia').fill(seeded.person);
    await page.getByRole('button', { name: 'Pokaż' }).click();
    // „Pokaż” przeładowuje listę asynchronicznie — do tego czasu widać zamówienia z innych testów, więc szukamy w wierszu tej osoby.
    await page.getByRole('row').filter({ hasText: seeded.person })
      .getByRole('button', { name: /^Dodaj dane do faktury:/ }).click();

    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('NIP *').fill('526-025-02-75');
    await dialog.getByRole('button', { name: 'Pobierz dane firmy' }).click();
    await expect(dialog.getByText('Nieprawidłowy NIP.')).toBeVisible();
    await dialog.getByLabel('NIP *').fill(NIP);
    await dialog.getByRole('button', { name: 'Pobierz dane firmy' }).click();
    await expect(dialog.getByRole('button', { name: 'Dane są poprawne' })).toBeHidden(); // dane z rejestru — bez potwierdzenia
    await dialog.getByRole('button', { name: 'Zapisz dane do faktury' }).click();
    await expect(page.getByText('Dodano dane do faktury.')).toBeVisible();
    await expect(page.getByRole('row').filter({ hasText: seeded.person })).toContainText('Faktura zamówiona');

    const db = admin();
    const { data: order } = await db.from('orders').select('invoice_requested, invoice_company_name, invoice_data_source')
      .eq('id', seeded.orderId).single();
    expect(order).toEqual({ invoice_requested: true, invoice_company_name: seeded.company, invoice_data_source: 'vat_whitelist' });
    const { count } = await db.from('billing_details').select('user_id', { count: 'exact', head: true }).eq('user_id', seeded.userId);
    expect(count).toBe(0);

    await page.goto('/panel/faktury/');
    await expect(itemOf(page, seeded.company)).toContainText(NIP);
  });
});

import { expect, test, type Page } from '@playwright/test';
import { admin, hasLocalSupabase, signInAs, unique } from './support/supabase';

// SPEC-003 US-2, US-3: `/oferta/`, podsumowanie zamówienia, powrót z Tpay, karnety i płatności w `/konto/`
// (AC-5…AC-7, AC-10, AC-12…AC-15). Bramka Tpay i `payments-create` są podmienione (`page.route`) — ich logikę
// sprawdzają testy Deno (supabase/functions/payments-create/handler_test.ts).
test.skip(!hasLocalSupabase && !process.env.CI, 'Brak lokalnego Supabase (supabase start + zmienne środowiskowe)');

const PASSWORD = 'haslo-e2e-123';

type Kind = 'entries' | 'single_entry';

/** Aktywny produkt (jak po „Pokaż w ofercie” w panelu). */
async function product(kind: Kind, price: number, extra: Record<string, unknown> = {}): Promise<{ id: string; name: string }> {
  const name = unique(`Oferta E2E ${kind}`);
  const details = { entries: { entries: 10 }, single_entry: { day_type: 'weekend' } }[kind];
  const db = admin();
  const { data, error } = await db.from('products').insert({ kind, name, price, ...details, ...extra }).select('id').single();
  if (error) throw error;
  const { error: showError } = await db.from('products').update({ is_active: true }).eq('id', data.id);
  if (showError) throw showError;
  return { id: data.id as string, name };
}

/** Nowe konto z potwierdzoną klauzulą, zalogowane w `page`. */
async function newAccount(page: Page): Promise<string> {
  const email = `oferta-${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}@example.test`;
  const { data, error } = await admin().auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { privacy_notice_ack: true },
  });
  if (error) throw error;
  await signInAs(page, email, PASSWORD);
  return data.user.id;
}

/** Zamówienie Tpay `pending` (jak po `payments-create`); `paid` — zrealizowane przez `fulfil_order`. */
async function order(userId: string, item: { id: string; name: string }, amount: number, paid: boolean): Promise<string> {
  const db = admin();
  const { data, error } = await db
    .from('orders')
    .insert({ user_id: userId, product_id: item.id, item_name: item.name, amount, payment_method: 'tpay' })
    .select('id')
    .single();
  if (error) throw error;
  if (paid) await fulfil(data.id as string);
  return data.id as string;
}

async function fulfil(orderId: string): Promise<void> {
  const { error } = await admin().rpc('fulfil_order', { p_order_id: orderId });
  if (error) throw error;
}

const offerItem = (page: Page, name: string) =>
  page.getByRole('main').getByRole('listitem').filter({ has: page.getByRole('heading', { name, exact: true }) });

test('AC-5: grupy produktów z ceną, opisem i informacjami o ważności', async ({ page }) => {
  const entries = await product('entries', 12000, { description: 'Wejścia na dowolną oś.' });
  const weekend = await product('single_entry', 4000);
  await page.goto('/oferta/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Oferta');

  // SPEC-014 AC-18: grupy jako karty „Karnet” i „Wejście jednorazowe” (desktop).
  const entriesItem = page.getByRole('region', { name: 'Karnet', exact: true }).getByRole('listitem').filter({ hasText: entries.name });
  await expect(entriesItem).toContainText('120,00 zł');
  await expect(entriesItem).toContainText('Wejścia na dowolną oś.');
  await expect(entriesItem).toContainText('Ważny 1 rok od zakupu.');

  // Karnety czasowe usunięte z Oferty — bez ich grupy.
  await expect(page.getByRole('region', { name: 'Karnety czasowe' })).toHaveCount(0);

  const singleItem = page.getByRole('region', { name: 'Wejście jednorazowe' }).getByRole('listitem').filter({ hasText: weekend.name });
  await expect(singleItem).toContainText('Tylko w soboty i niedziele.');
  await expect(page.getByRole('banner').getByRole('link', { name: 'Oferta' })).toHaveAttribute('href', '/oferta/');
});

test('AC-6: „Kup” bez logowania → logowanie z powrotem do podsumowania', async ({ page }) => {
  const item = await product('entries', 12000);
  await page.goto('/oferta/');
  await offerItem(page, item.name).getByRole('link', { name: `Kup: ${item.name}` }).click();
  await expect(page).toHaveURL(/\/logowanie\/\?next=/);
  expect(new URL(page.url()).searchParams.get('next')).toBe(`/oferta/zamowienie/?product=${item.id}`);
});

// ===== SPEC-014 §6.9: Oferta w kierunku „Gunmetal & Brass” =====

const PHONE = { width: 390, height: 700 };

test('SPEC-014 AC-18: desktop — trzy karty, Karnet ciemny z celownikiem, Wejściówki do kalendarza, godziny pod spodem', async ({ page }) => {
  const weekday = await product('single_entry', 2500, { day_type: 'weekday' });
  const weekend = await product('single_entry', 4000);
  const first = await product('entries', 12000);
  const second = await product('entries', 50000, { entries: 50 });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/oferta/');
  const main = page.getByRole('main');
  // SPEC-017 AC-2, AC-6: bez numeru sekcji, H1 „Oferta” widoczny
  await expect(main.getByText(/02\s— Oferta/)).toHaveCount(0);
  await expect(main.getByRole('heading', { level: 1, name: 'Oferta', exact: true })).toBeVisible();

  const single = main.getByRole('region', { name: 'Wejście jednorazowe' });
  await expect(offerItem(page, weekday.name)).toContainText('25,00 zł');
  await expect(offerItem(page, weekend.name)).toContainText('40,00 zł');
  await expect(single.getByRole('link', { name: `Kup: ${weekday.name}` })).toHaveText('Kup wejście');

  const pass = main.getByRole('region', { name: 'Karnet', exact: true });
  await expect(pass).toHaveCSS('background-color', 'rgb(23, 27, 32)'); // --color-gunmetal
  await expect(pass.locator('svg.reticle')).toHaveAttribute('aria-hidden', 'true');
  for (const item of [first, second]) {
    await expect(pass.getByRole('link', { name: `Kup: ${item.name}` })).toHaveText('Kup karnet');
  }
  await expect(offerItem(page, second.name)).toContainText('500,00 zł');

  const tickets = main.getByRole('region', { name: 'Wejściówki' });
  await expect(tickets).toContainText('Wejściówki na płatne wydarzenia kupisz przy wydarzeniu w kalendarzu.');
  await expect(tickets.getByRole('link', { name: 'Zobacz kalendarz' })).toHaveAttribute('href', '/#kalendarz');

  // Trzy karty w jednym rzędzie, godziny otwarcia pod nimi; na desktopie bez radio-kart.
  const boxes = await Promise.all([single, pass, tickets].map(async (card) => (await card.boundingBox())!));
  expect(new Set(boxes.map((box) => Math.round(box.y))).size).toBe(1);
  const hours = (await page.locator('#godziny').boundingBox())!;
  expect(hours.y).toBeGreaterThan(Math.max(...boxes.map((box) => box.y + box.height)));
  await expect(page.getByRole('radio')).toHaveCount(0);
});

test('SPEC-014 AC-19, AC-20: telefon — radio-karty bez zaznaczenia, wybór → pasek „Przejdź do płatności · kwota”', async ({ page }) => {
  const item = await product('entries', 12000, { description: 'Wejścia na dowolną oś.' });
  await page.setViewportSize(PHONE);
  await page.goto('/oferta/');
  const group = page.getByRole('group', { name: 'Wybierz produkt' });
  await expect(group.getByRole('radio').first()).toBeVisible();
  await expect(group.getByRole('radio', { checked: true })).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Karnet', exact: true })).toBeHidden(); // karty tylko na desktopie
  const checkout = page.getByRole('link', { name: /^Przejdź do płatności/ });
  await expect(checkout).toBeHidden();

  const radio = group.getByRole('radio', { name: new RegExp(item.name) });
  const card = group.locator('label.radio-card').filter({ hasText: item.name });
  expect((await card.boundingBox())!.height).toBeGreaterThanOrEqual(72);
  await expect(card).toContainText('Wejścia na dowolną oś.');
  await card.click(); // cała karta to etykieta
  await expect(radio).toBeChecked();
  await expect(card).toHaveCSS('background-color', 'rgb(18, 22, 26)'); // --color-accent
  await expect(checkout).toBeVisible();
  await expect(checkout).toHaveText('Przejdź do płatności · 120,00 zł');
  // Niezalogowany — przez logowanie z `?next=` (jak „Kup”); zgody i faktura zostają na podsumowaniu.
  await checkout.click();
  await expect(page).toHaveURL(/\/logowanie\/\?next=/);
  expect(new URL(page.url()).searchParams.get('next')).toBe(`/oferta/zamowienie/?product=${item.id}`);
});

test('SPEC-014 AC-21: pasek przyklejony do dołu ekranu, na końcu strony nie zasłania treści ani stopki', async ({ page }) => {
  for (let i = 0; i < 6; i += 1) await product('single_entry', 3000 + i);
  await page.setViewportSize(PHONE);
  await page.goto('/oferta/');
  await page.getByRole('group', { name: 'Wybierz produkt' }).getByRole('radio').first().check();
  const bar = page.locator('[data-bar]');
  await expect(bar).toBeVisible();
  // Na górze strony pasek leży na dole ekranu (lista jest dłuższa niż ekran).
  await page.evaluate(() => window.scrollTo(0, 0));
  const stuck = (await bar.boundingBox())!;
  expect(Math.round(stuck.y + stuck.height)).toBe(PHONE.height);

  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const end = (await bar.boundingBox())!;
  const footer = (await page.getByRole('contentinfo').boundingBox())!;
  const lastCard = (await page.locator('label.radio-card').last().boundingBox())!;
  expect(end.y + end.height).toBeLessThanOrEqual(footer.y);
  expect(end.y).toBeGreaterThanOrEqual(lastCard.y + lastCard.height);
});

test('SPEC-014 AC-22: klawiatura — strzałki zmieniają wybór, focus na karcie, przycisk zaraz po grupie', async ({ page }) => {
  await product('entries', 12000);
  await product('entries', 13000);
  await page.setViewportSize(PHONE);
  await page.goto('/oferta/');
  const radios = page.getByRole('group', { name: 'Wybierz produkt' }).getByRole('radio');
  await expect(radios.first()).toBeVisible();
  await radios.first().focus();
  await page.keyboard.press('Space');
  await expect(radios.first()).toBeChecked();
  await page.keyboard.press('ArrowDown');
  await expect(radios.nth(1)).toBeChecked();
  await expect(radios.nth(1)).toBeFocused();
  const outline = await page.locator('label.radio-card').nth(1).evaluate((el) => getComputedStyle(el).outlineStyle);
  expect(outline).not.toBe('none');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: /^Przejdź do płatności/ })).toBeFocused();
});

test('SPEC-014 AC-23: wczytywanie, błąd i brak produktów — te same komunikaty', async ({ page }) => {
  await page.setViewportSize(PHONE);
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/rest/v1/products*', async (route) => {
    await held;
    await route.fulfill({ json: [] });
  });
  await page.goto('/oferta/');
  await expect(page.getByRole('status').filter({ hasText: 'Wczytywanie oferty…' })).toBeVisible();
  release();
  await expect(page.locator('[data-picker-empty]')).toBeVisible();
  await expect(page.locator('[data-picker-empty]')).toHaveText('Brak produktów w tej grupie.');
  await expect(page.getByRole('group', { name: 'Wybierz produkt' })).toBeHidden();

  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(page.getByRole('region', { name: 'Karnet', exact: true })).toContainText('Brak produktów w tej grupie.');

  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await page.route('**/rest/v1/products*', (route) => route.fulfill({ status: 500, json: { message: 'boom' } }));
  await page.reload();
  await expect(page.getByRole('alert').filter({ hasText: 'Nie udało się wczytać oferty. Odśwież stronę.' })).toBeVisible();
});

test.describe('zalogowany', () => {
  test('AC-7, SPEC-012 AC-1, AC-2, AC-6: „Kup” → podsumowanie: produkt, cena, ważność, regulamin, zgoda i „Zamawiam i płacę 120,00 zł”', async ({ page }) => {
    const item = await product('entries', 12000);
    await newAccount(page);
    await page.goto('/oferta/');
    await offerItem(page, item.name).getByRole('link', { name: `Kup: ${item.name}` }).click();
    await expect(page).toHaveURL(new RegExp(`/oferta/zamowienie/\\?product=${item.id}$`));
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Podsumowanie zamówienia');
    await expect(page.getByText(item.name, { exact: true })).toBeVisible();
    await expect(page.getByText('Ważny 1 rok od zakupu.')).toBeVisible();
    // `main`: stopka też ma link „Regulamin sprzedaży” (SPEC-014 AC-35)
    const termsLink = page.getByRole('main').getByRole('link', { name: 'regulamin sprzedaży' });
    await expect(termsLink).toHaveAttribute('href', '/regulamin-sprzedazy/');
    // #154: regulamin w nowej karcie — zamówienie zostaje otwarte
    await expect(termsLink).toHaveAttribute('target', '_blank');

    // SPEC-012 AC-2: przycisk nieaktywny do zaznaczenia checkboxa regulaminu, który przy karnecie zawiera zgodę (AC-1, AC-6).
    const pay = page.getByRole('button', { name: 'Zamawiam i płacę 120,00 zł' });
    await expect(pay).toBeDisabled();
    await expect(page.getByText('Zaznacz wymagane pola (*), aby zamówić.')).toBeVisible();
    const { data: version } = await admin().rpc('current_sales_terms_version');
    const terms = page.getByLabel(/Akceptuję regulamin sprzedaży/);
    const consent =
      ' i chcę korzystać z karnetu przed upływem 14 dni na odstąpienie od umowy. Wiem, że po wykorzystaniu usługi w całości tracę prawo odstąpienia. *';
    if (version) {
      const [y, m, d] = (version as string).split('-');
      await expect(terms).toHaveAccessibleName(`Akceptuję regulamin sprzedaży (obowiązuje od ${Number(d)}.${m}.${y})${consent}`);
    } else {
      await expect(terms).toHaveAccessibleName(`Akceptuję regulamin sprzedaży${consent}`);
    }
    await expect(page.getByRole('checkbox', { name: /^Chcę korzystać/ })).toHaveCount(0); // bez osobnego checkboxa zgody
    await terms.check();
    await expect(pay).toBeEnabled();

    // AC-8 (bez Tpay): `payments-create` zwraca adres bramki, przeglądarka tam przechodzi.
    let body: Record<string, unknown> = {};
    await page.route('**/functions/v1/payments-create', async (route) => {
      body = route.request().postDataJSON();
      await route.fulfill({ json: { order_id: crypto.randomUUID(), payment_url: 'https://secure.sandbox.tpay.com/?title=TEST' } });
    });
    await page.route('https://secure.sandbox.tpay.com/**', (route) => route.fulfill({ body: 'Tpay' }));
    await pay.click();
    await expect(page).toHaveURL(/secure\.sandbox\.tpay\.com/);
    expect(body.product_id).toBe(item.id);
    expect(body).not.toHaveProperty('amount');
    // SPEC-012 AC-3, AC-8: wersja pokazana w przeglądarce i zgoda w żądaniu.
    expect(body).toMatchObject({ terms_version: version ?? null, consent: true });
  });

  test('SPEC-012 AC-3: regulamin zmienił się w międzyczasie → komunikat, akceptacja od nowa', async ({ page }) => {
    const item = await product('entries', 12000);
    await newAccount(page);
    await page.route('**/functions/v1/payments-create', (route) => route.fulfill({ status: 409, json: { error: 'terms_changed' } }));
    await page.goto(`/oferta/zamowienie/?product=${item.id}`);
    await page.getByLabel(/Akceptuję regulamin sprzedaży/).check();
    await page.getByRole('button', { name: 'Zamawiam i płacę 120,00 zł' }).click();
    await expect(
      page.getByText('Regulamin sprzedaży właśnie się zmienił. Zapoznaj się z nową wersją i zaakceptuj ją ponownie.'),
    ).toBeVisible();
    await expect(page.getByLabel(/Akceptuję regulamin sprzedaży/)).not.toBeChecked();
    await expect(page.getByRole('button', { name: 'Zamawiam i płacę 120,00 zł' })).toBeDisabled();
  });

  test('SPEC-012 AC-5: „Historia płatności” — „Regulamin z …” z PDF i data zgody', async ({ page }) => {
    const item = await product('entries', 12000);
    const userId = await newAccount(page);
    const orderId = await order(userId, item, 12000, true);
    await admin().from('orders').update({ terms_version: '2027-01-01', early_performance_consent_at: '2027-01-02T13:05:00Z' }).eq('id', orderId);
    await page.goto('/konto/');
    const row = page.getByRole('region', { name: 'Historia płatności' }).getByRole('row').filter({ hasText: item.name });
    await expect(row.getByRole('link', { name: 'Regulamin z 1.01.2027' })).toHaveAttribute(
      'href',
      '/regulamin-sprzedazy/regulamin-sprzedazy-2027-01-01.pdf',
    );
    await expect(row).toContainText('Zgoda na korzystanie przed upływem 14 dni: 2.01.2027 14:05');
  });

  test('AC-7: produkt ukryty lub błąd płatności → komunikaty', async ({ page }) => {
    const item = await product('entries', 12000);
    await newAccount(page);
    await page.route('**/functions/v1/payments-create', (route) => route.fulfill({ status: 502, json: { error: 'payment_failed' } }));
    await page.goto(`/oferta/zamowienie/?product=${item.id}`);
    await page.getByLabel(/Akceptuję regulamin sprzedaży/).check();
    await page.getByRole('button', { name: 'Zamawiam i płacę 120,00 zł' }).click();
    await expect(page.getByText('Nie udało się rozpocząć płatności. Spróbuj ponownie.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Zamawiam i płacę 120,00 zł' })).toBeEnabled();

    await admin().from('products').update({ is_active: false }).eq('id', item.id);
    await page.reload();
    await expect(page.getByText('Ten produkt nie jest już dostępny.')).toBeVisible();
  });

  test('AC-10, SPEC-006 AC-13: powrót z Tpay — numer zamówienia, czekamy, a po potwierdzeniu „Płatność przyjęta…”', async ({ page }) => {
    const item = await product('entries', 12000);
    const userId = await newAccount(page);
    const orderId = await order(userId, item, 12000, false);
    const { data: created } = await admin().from('orders').select('order_number').eq('id', orderId).single();
    await page.goto(`/konto/platnosc/?order=${orderId}`);
    await expect(page.getByText('Czekamy na potwierdzenie płatności…')).toBeVisible();
    await expect(page.getByText(`Zamówienie ${created!.order_number}`, { exact: true })).toBeVisible();
    await fulfil(orderId);
    await expect(page.getByText('Płatność przyjęta. Karnet jest aktywny w Twoim koncie.')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole('link', { name: 'Moje konto' }).last()).toHaveAttribute('href', '/konto/');
  });

  test('AC-10: brak potwierdzenia przez 60 s → „Potwierdzenie może potrwać kilka minut…”', async ({ page }) => {
    const item = await product('entries', 12000);
    const userId = await newAccount(page);
    const orderId = await order(userId, item, 12000, false);
    await page.clock.install();
    await page.goto(`/konto/platnosc/?order=${orderId}`);
    await expect(page.getByText('Czekamy na potwierdzenie płatności…')).toBeVisible();
    for (let i = 0; i < 21; i += 1) await page.clock.runFor(3000);
    await expect(page.getByText('Potwierdzenie może potrwać kilka minut. Sprawdź „Moje konto”.')).toBeVisible();
  });

  test('AC-12, AC-13, AC-15, SPEC-006 AC-12: „Twoje karnety”, „Historia karnetów”, „Historia płatności”', async ({ page }) => {
    const entries = await product('entries', 12000);
    const weekday = await product('single_entry', 2500, { day_type: 'weekday' });
    const cancelledItem = await product('single_entry', 4000);
    const pendingItem = await product('single_entry', 3500);
    const userId = await newAccount(page);
    const entriesOrder = await order(userId, entries, 12000, true);
    await order(userId, weekday, 2500, true);
    const cancelledOrder = await order(userId, cancelledItem, 4000, true);
    await order(userId, pendingItem, 3500, false);
    const db = admin();
    await db.from('user_passes').update({ entries_left: 7 }).eq('order_id', entriesOrder);
    await db.from('user_passes').update({ status: 'cancelled' }).eq('order_id', cancelledOrder);

    await page.goto('/konto/');
    const passes = page.getByRole('region', { name: 'Twoje karnety' });
    const entriesPass = passes.getByRole('listitem').filter({ hasText: entries.name });
    await expect(entriesPass).toContainText('Pozostałe wejścia: 7 z 10');
    await expect(entriesPass).toContainText('Ważny do:');
    await expect(passes.getByRole('listitem').filter({ hasText: weekday.name })).toContainText('Jeszcze nieużywany');
    // AC-15: anulowane tylko w zwiniętej historii
    await expect(passes.locator('[data-passes]').getByText(cancelledItem.name)).toHaveCount(0);
    const history = passes.locator('details');
    await expect(history.getByText(cancelledItem.name)).toBeHidden();
    await history.getByText('Historia karnetów').click();
    await expect(history.getByRole('listitem').filter({ hasText: cancelledItem.name })).toContainText('Anulowany');

    // AC-13: od najnowszych, metoda i status
    const rows = page.getByRole('region', { name: 'Historia płatności' }).getByRole('row');
    await expect(rows).toHaveCount(5);
    await expect(rows.nth(1)).toContainText(pendingItem.name);
    await expect(rows.nth(1)).toContainText('35,00 zł');
    await expect(rows.nth(1)).toContainText('Online');
    await expect(rows.nth(1)).toContainText('Oczekuje');
    await expect(rows.filter({ hasText: entries.name })).toContainText('Opłacone');
    // SPEC-006 AC-12: „Nr: SV-2026-000123” przy każdym zamówieniu.
    const { data: numbered } = await db.from('orders').select('order_number').eq('id', entriesOrder).single();
    await expect(rows.filter({ hasText: entries.name })).toContainText(`Nr: ${numbered!.order_number}`);
    await expect(rows.filter({ hasText: /Nr: SV-\d{4}-\d{6,}/ })).toHaveCount(4);
  });

  test('AC-14: „Przedłuż karnet” → /oferta/', async ({ page }) => {
    await newAccount(page);
    await page.goto('/konto/');
    await page.getByRole('link', { name: 'Przedłuż karnet' }).click();
    await expect(page).toHaveURL(/\/oferta\/$/);
  });
});

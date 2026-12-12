import { expect, test, type Page } from '@playwright/test';
import { admin, hasLocalSupabase, signInAs, unique } from './support/supabase';

// SPEC-014 §6.10 (AC-24…AC-31): `/konto/` — ciemne pasmo z kartą karnetu i kodem QR, jasne sekcje niżej.
// Wybór uprawnienia, licznik i pasek — także jednostkowo w web/src/lib/pass-card.test.ts.
test.skip(!hasLocalSupabase && !process.env.CI, 'Brak lokalnego Supabase (supabase start + zmienne środowiskowe)');

const PASSWORD = 'haslo-e2e-123';

async function newAccount(page: Page, profile: Record<string, string> = {}): Promise<string> {
  const email = `karta-${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}@example.test`;
  const db = admin();
  const { data, error } = await db.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { privacy_notice_ack: true },
  });
  if (error) throw error;
  if (Object.keys(profile).length) await db.from('profiles').update(profile).eq('id', data.user.id);
  await signInAs(page, email, PASSWORD);
  return data.user.id;
}

/** Opłacone zamówienie produktu → uprawnienie (`fulfil_order`); zwraca id uprawnienia i nazwę. */
async function grant(userId: string, kind: 'entries' | 'single_entry', extra: Record<string, unknown> = {}) {
  const db = admin();
  const name = unique(`Karta E2E ${kind}`);
  const details = kind === 'entries' ? { entries: 10 } : { day_type: 'weekend' };
  const { data: product, error } = await db.from('products').insert({ kind, name, price: 1000, ...details, ...extra }).select('id').single();
  if (error) throw error;
  const { data: order, error: orderError } = await db
    .from('orders')
    .insert({ user_id: userId, product_id: product.id, item_name: name, amount: 1000, payment_method: 'tpay' })
    .select('id')
    .single();
  if (orderError) throw orderError;
  const { error: fulfilError } = await db.rpc('fulfil_order', { p_order_id: order.id });
  if (fulfilError) throw fulfilError;
  const { data: pass } = await db.from('user_passes').select('id').eq('order_id', order.id).single();
  return { passId: pass!.id as string, name };
}

const card = (page: Page) => page.locator('[data-pass-card]');

test('AC-24, AC-26: ciemne pasmo z kartą — nazwa, „Pozostało 3 z 10 wejść”, pasek 3/10, „Ważny do”, kod QR', async ({ page }) => {
  const userId = await newAccount(page);
  const pass = await grant(userId, 'entries');
  await admin().from('user_passes').update({ entries_left: 3, expires_on: '2099-03-12' }).eq('id', pass.passId);
  await page.goto('/konto/');

  await expect(page.locator('[data-account-band]')).toHaveCSS('background-color', 'rgb(14, 17, 20)');
  await expect(card(page).getByRole('heading', { name: pass.name })).toBeVisible();
  await expect(card(page)).toContainText('Pozostało 3 z 10 wejść');
  await expect(card(page)).toContainText('Ważny do 12.03.2099');
  const meter = card(page).locator('.pass-meter');
  await expect(meter).toHaveAttribute('aria-hidden', 'true');
  await expect(meter.locator('span')).toHaveCount(10);
  await expect(meter.locator('span[data-on]')).toHaveCount(3);
  await expect(card(page).getByRole('img', { name: 'Kod QR konta' })).toBeVisible();
  await expect(card(page).locator('[data-pass-others]')).toBeHidden();
});

test('AC-25, AC-27: kilka uprawnień → karta z wygasającym najwcześniej i „+ 1 inne uprawnienie” do listy karnetów', async ({ page }) => {
  const userId = await newAccount(page);
  const entries = await grant(userId, 'entries');
  const single = await grant(userId, 'single_entry');
  const db = admin();
  await db.from('user_passes').update({ expires_on: '2099-06-01' }).eq('id', entries.passId);
  await db.from('user_passes').update({ expires_on: '2099-01-10' }).eq('id', single.passId);
  await page.goto('/konto/');

  await expect(card(page).getByRole('heading', { name: single.name })).toBeVisible();
  await expect(card(page)).toContainText('Wejście jednorazowe — weekend');
  await expect(card(page)).toContainText('Ważny do 10.01.2099');
  await expect(card(page).locator('.pass-meter')).toBeHidden();
  const others = card(page).getByRole('link', { name: '+ 1 inne uprawnienie' });
  await expect(others).toHaveAttribute('href', '#passes-heading');
});

test('AC-28: brak aktywnych uprawnień → „Brak aktywnego karnetu”, kod QR i „Kup karnet” do Oferty', async ({ page }) => {
  await newAccount(page);
  await page.goto('/konto/');
  await expect(card(page).getByRole('heading', { name: 'Brak aktywnego karnetu' })).toBeVisible();
  await expect(card(page).getByRole('img', { name: 'Kod QR konta' })).toBeVisible();
  await expect(card(page).getByRole('link', { name: 'Kup karnet' })).toHaveAttribute('href', '/oferta/');
});

test('AC-30: linki „Historia wejść” i „Płatności i faktury” (min. 44 px) prowadzą do jasnych sekcji niżej', async ({ page }) => {
  await newAccount(page);
  await page.goto('/konto/');
  const nav = page.getByRole('navigation', { name: 'Na skróty' });
  for (const [name, target] of [
    ['Historia wejść', '#entries-heading'],
    ['Płatności i faktury', '#payments-heading'],
  ] as const) {
    const link = nav.getByRole('link', { name });
    await expect(link).toHaveAttribute('href', target);
    expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  await nav.getByRole('link', { name: 'Płatności i faktury' }).click();
  await expect(page.locator('#payments-heading')).toBeInViewport();
});

test('AC-31: niekompletny profil — „Co uzupełnić…” na jasnym tle pod pasmem; kod QR nadal w pasmie', async ({ page }) => {
  await newAccount(page);
  await page.goto('/konto/');
  const missing = page.locator('[data-missing]');
  await expect(missing).toBeVisible();
  await expect(missing).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await expect(page.locator('[data-account-band] [data-missing]')).toHaveCount(0);
  await expect(card(page).getByRole('img', { name: 'Kod QR konta' })).toBeVisible();
});

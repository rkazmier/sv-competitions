import { expect, test } from '@playwright/test';
import { admin, hasLocalSupabase, signIn } from './support/supabase';

// SPEC-013 AC-29: „Włącz automatyczne wystawianie w inFakt”. Stan globalny (`invoicing_settings`) — projekt
// `invoicing-enable` po pozostałych testach (playwright.config.ts); po teście tryb ręczny wraca (kluczem secret).
test.skip(!hasLocalSupabase && !process.env.CI, 'Brak lokalnego Supabase (supabase start + zmienne środowiskowe)');

const settings = () => admin().from('invoicing_settings');

test.afterEach(async () => {
  await settings().update({ infakt_enabled_at: null }).eq('id', true);
});

test('AC-21, AC-29: włączenie inFakt po potwierdzeniu w oknie', async ({ page }) => {
  await settings().update({ infakt_enabled_at: null }).eq('id', true);
  await signIn(page, 'admin');
  await page.goto('/panel/faktury/');
  await expect(page.getByText('Wystawianie faktur: ręczne')).toBeVisible();

  const enable = page.getByRole('button', { name: 'Włącz automatyczne wystawianie w inFakt' });
  await enable.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Tej zmiany nie cofniesz w panelu.');
  await dialog.getByRole('button', { name: 'Anuluj' }).click();
  await expect(page.getByText('Wystawianie faktur: ręczne')).toBeVisible();

  await enable.click();
  await dialog.getByRole('button', { name: 'Włącz', exact: true }).click();
  await expect(page.getByText('Włączono automatyczne wystawianie faktur w inFakt.')).toBeVisible();
  await expect(page.getByText(/Wystawianie faktur: automatyczne w inFakt od \d{2}\.\d{2}\.\d{4}/)).toBeVisible();
  await expect(enable).toBeHidden();

  const { data } = await settings().select('infakt_enabled_at').single();
  expect(data?.infakt_enabled_at).not.toBeNull();
  const { data: audit } = await admin().from('audit_log').select('action').eq('action', 'invoicing_enabled')
    .gte('created_at', new Date(Date.now() - 60_000).toISOString());
  expect(audit?.length).toBeGreaterThan(0);
});

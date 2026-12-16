import { createHash } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { admin, hasLocalSupabase, signInAs } from './support/supabase';

// SPEC-002 US-1: rejestracja, logowanie e-mail + hasło, klauzula informacyjna, reset hasła (AC-1…AC-6).
// E-maile Supabase Auth trafiają do lokalnego Mailpit (`supabase start`, MAILPIT_URL z playwright.config.ts).
test.skip(!hasLocalSupabase && !process.env.CI, 'Brak lokalnego Supabase (supabase start + zmienne środowiskowe)');

const MAILPIT = process.env.MAILPIT_URL ?? 'http://127.0.0.1:54324';
const PASSWORD = 'haslo-e2e-123';
const uniqueEmail = (prefix: string) => `${prefix}-${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}@example.test`;

/**
 * Testy z e-mailem wymagają Mailpit. CI uruchamia `supabase start -x …,mailpit,…` — do czasu usunięcia `mailpit`
 * z tej listy w .github/workflows/ci.yml (zmiana dla właściciela, PR do #44) są tam pomijane.
 */
async function requireMailpit(): Promise<void> {
  const up = await fetch(`${MAILPIT}/api/v1/info`).then((r) => r.ok, () => false);
  test.skip(!up, 'Brak Mailpit (supabase start bez -x mailpit) — Auth nie wyśle e-maili');
}

/** Link z najnowszego e-maila do adresu (ścieżka i zapytanie — host z szablonu to `site_url`). */
async function mailLink(to: string, subject: string): Promise<string> {
  let html = '';
  await expect
    .poll(async () => {
      const search = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${to}" subject:"${subject}"`)}`);
      const id = ((await search.json()) as { messages: { ID: string }[] }).messages[0]?.ID;
      if (!id) return false;
      html = ((await (await fetch(`${MAILPIT}/api/v1/message/${id}`)).json()) as { HTML: string }).HTML;
      return true;
    }, { timeout: 15_000 })
    .toBe(true);
  const href = /href="([^"]*token_hash=[^"]*)"/.exec(html)![1].replace(/&amp;/g, '&');
  const url = new URL(href);
  return url.pathname + url.search;
}

/** Konto z hasłem; `ack` jak po formularzu rejestracji (bez — jak pierwsze logowanie Google). */
async function createUser(email: string, { confirmed = true, ack = true } = {}): Promise<string> {
  const { data, error } = await admin().auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: confirmed,
    user_metadata: ack ? { privacy_notice_ack: true } : {},
  });
  if (error) throw error;
  return data.user.id;
}

async function fillLogin(page: Page, email: string, password = PASSWORD): Promise<void> {
  const form = page.locator('form[data-login]');
  await form.getByLabel('E-mail').fill(email);
  await form.getByLabel('Hasło').fill(password);
  await page.getByRole('button', { name: 'Zaloguj się', exact: true }).click();
}

test('AC-2: „Załóż konto” nieaktywny bez zgody; link otwiera klauzulę', async ({ page }) => {
  await page.goto('/rejestracja/');
  const submit = page.getByRole('button', { name: 'Załóż konto' });
  await expect(submit).toBeDisabled();
  await page.getByRole('link', { name: 'Informacja o przetwarzaniu danych' }).click();
  const dialog = page.getByRole('dialog', { name: 'Informacja o przetwarzaniu danych osobowych' });
  await expect(dialog).toContainText('Administratorem Twoich danych osobowych');
  await dialog.getByRole('button', { name: 'Zamknij' }).click();
  await expect(dialog).toBeHidden();
  await page.getByLabel('Zapoznałem(-am) się z informacją o przetwarzaniu danych osobowych').check();
  await expect(submit).toBeEnabled();
});

test('AC-1, AC-4: rejestracja e-mailem → e-mail z potwierdzeniem → profil user z klauzulą → /konto/', async ({ page }) => {
  await requireMailpit();
  const email = uniqueEmail('rejestracja');
  await page.goto('/rejestracja/');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Hasło', { exact: true }).fill('krotkie');
  await page.getByLabel('Powtórz hasło').fill('krotkie');
  await page.getByLabel('Zapoznałem(-am) się z informacją o przetwarzaniu danych osobowych').check();
  await page.getByRole('button', { name: 'Załóż konto' }).click();
  await expect(page.getByText('Hasło musi mieć co najmniej 8 znaków.')).toBeVisible();

  await page.getByLabel('Hasło', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Powtórz hasło').fill(PASSWORD);
  await page.getByRole('button', { name: 'Załóż konto' }).click();
  await expect(page.getByText('Sprawdź skrzynkę e-mail i kliknij link, aby potwierdzić konto.')).toBeVisible();

  const { data } = await admin().auth.admin.listUsers({ perPage: 1000 });
  const user = data.users.find((u) => u.email === email)!;
  expect(user.email_confirmed_at ?? null).toBeNull();
  const { data: profile } = await admin().from('profiles').select('role, qr_token, full_name, privacy_notice_ack_at').eq('id', user.id).single();
  expect(profile).toMatchObject({ role: 'user', full_name: null });
  expect(profile!.qr_token).toMatch(/^[A-Za-z0-9_-]{32}$/);
  expect(profile!.privacy_notice_ack_at).not.toBeNull();

  await page.goto(await mailLink(email, 'Potwierdź konto'));
  await expect(page).toHaveURL(/\/konto\/$/);
  await expect(page.getByRole('heading', { name: 'Moje konto' })).toBeVisible();
  await expect(page.getByText(`Zalogowano jako ${email}`)).toBeVisible();
});

// ---- SPEC-019: oficjalny przycisk Google (GSI) i ścieżka awaryjna ----

const GSI_SCRIPT = 'https://accounts.google.com/gsi/client';
const GSI_TOKEN = 'e2e-google-id-token';

/**
 * Atrapa `gsi/client`: `initialize` zapisuje opcje w `window.__gsi`, `renderButton` wstawia `iframe` (jak GSI)
 * z przyciskiem „Kontynuuj z Google”, którego kliknięcie wywołuje callback z tokenem testowym.
 */
const GSI_MOCK = `
window.__gsi = { inits: [], renders: [], prompted: false, callback: null };
window.google = { accounts: { id: {
  initialize(options) {
    window.__gsi.callback = options.callback;
    window.__gsi.inits.push({ ...options, callback: typeof options.callback });
  },
  renderButton(parent, options) {
    window.__gsi.renders.push(options);
    const frame = document.createElement('iframe');
    frame.title = 'Przycisk Zaloguj się przez Google';
    frame.style.cssText = 'border:0;height:40px;width:' + options.width + 'px';
    frame.srcdoc = '<button type="button">Kontynuuj z Google</button><script>'
      + 'document.querySelector("button").onclick = () => parent.__gsi.callback({ credential: "${GSI_TOKEN}" });<' + '/script>';
    parent.append(frame);
  },
  prompt() { window.__gsi.prompted = true; },
} } };
`;

interface GsiState {
  inits: { client_id: string; nonce: string; auto_select: boolean; ux_mode: string; use_fedcm_for_button: boolean }[];
  renders: { width: number; theme: string; text: string; locale: string }[];
  prompted: boolean;
}

const gsiState = (page: Page) => page.evaluate(() => (window as unknown as { __gsi: GsiState }).__gsi);
const gsiButton = (page: Page) => page.frameLocator('[data-google-gsi] iframe').getByRole('button', { name: 'Kontynuuj z Google' });
const sha256Hex = (text: string) => createHash('sha256').update(text).digest('hex');

/** Odpowiedź `/auth/v1/token?grant_type=id_token` — sesja testowa (tylko w przeglądarce, bez konta w bazie). */
const fakeSession = () => ({
  access_token: 'e2e-access-token',
  token_type: 'bearer',
  expires_in: 3600,
  expires_at: Math.floor(Date.now() / 1000) + 3600,
  refresh_token: 'e2e-refresh-token',
  user: {
    id: '00000000-0000-4000-8000-000000000019',
    aud: 'authenticated',
    role: 'authenticated',
    email: 'google-e2e@example.test',
    app_metadata: { provider: 'google' },
    user_metadata: {},
    created_at: new Date().toISOString(),
  },
});

async function mockGsi(page: Page): Promise<{ bodies: Record<string, string>[]; status: { code: number } }> {
  const bodies: Record<string, string>[] = [];
  const status = { code: 200 };
  await page.route(GSI_SCRIPT, (route) => route.fulfill({ contentType: 'text/javascript', body: GSI_MOCK }));
  const idTokenUrl = (url: URL) => url.pathname.endsWith('/auth/v1/token') && url.searchParams.get('grant_type') === 'id_token';
  await page.route(idTokenUrl, (route) => {
    bodies.push(route.request().postDataJSON() as Record<string, string>);
    if (status.code !== 200) {
      return route.fulfill({ status: status.code, json: { code: status.code, error_code: 'bad_jwt', msg: 'Bad ID token' } });
    }
    return route.fulfill({ json: fakeSession() });
  });
  return { bodies, status };
}

test('AC-1, AC-2, AC-4, AC-11, AC-14, AC-19: przycisk GSI → signInWithIdToken z nonce → /konto/ z ?next=', async ({ page }) => {
  const { bodies } = await mockGsi(page);
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/logowanie/?next=/panel/');
  await expect(gsiButton(page)).toBeVisible();
  // AC-1: skrypt dodany przez JS z async; dokładnie jeden przycisk Google (awaryjny ukryty)
  await expect(page.locator(`script[src="${GSI_SCRIPT}"]`)).toHaveJSProperty('async', true);
  await expect(page.getByRole('button', { name: 'Kontynuuj z Google' })).toBeHidden();
  // AC-14: zarezerwowana wysokość 44 px
  expect(await page.locator('[data-google-slot]').evaluate((el) => getComputedStyle(el).minHeight)).toBe('44px');

  const state = await gsiState(page);
  // AC-11
  expect(state.inits).toHaveLength(1);
  expect(state.inits[0]).toMatchObject({
    client_id: 'e2e-test.apps.googleusercontent.com',
    auto_select: false,
    ux_mode: 'popup',
    use_fedcm_for_button: true,
  });
  expect(state.inits[0].nonce).toMatch(/^[0-9a-f]{64}$/);
  expect(state.prompted).toBe(false);
  // AC-2: szerokość kontenera na 320 px, nie wystaje poza kontener
  const slotWidth = await page.locator('[data-google-slot]').evaluate((el) => el.getBoundingClientRect().width);
  expect(state.renders.at(-1)).toMatchObject({ theme: 'outline', text: 'continue_with', locale: 'pl', width: Math.max(200, Math.floor(slotWidth)) });

  await gsiButton(page).click();
  await expect(page).toHaveURL(/\/konto\/\?next=%2Fpanel%2F$/);
  expect(bodies).toHaveLength(1);
  expect(bodies[0]).toMatchObject({ provider: 'google', id_token: GSI_TOKEN });
  expect(sha256Hex(bodies[0].nonce)).toBe(state.inits[0].nonce);

  await page.evaluate(() => localStorage.clear());
  await page.goto('/rejestracja/');
  await gsiButton(page).click();
  await expect(page).toHaveURL(/\/konto\/$/);
  expect(bodies).toHaveLength(2);
});

test('AC-7, AC-20: skrypt Google zablokowany → przycisk awaryjny z signInWithOAuth i powrotem na /konto/ z ?next=', async ({ page }) => {
  const redirects: string[] = [];
  await page.route(GSI_SCRIPT, (route) => route.abort());
  await page.route('**/auth/v1/authorize**', (route) => {
    const url = new URL(route.request().url());
    expect(url.searchParams.get('provider')).toBe('google');
    redirects.push(url.searchParams.get('redirect_to')!);
    return route.fulfill({ status: 200, body: 'ok' });
  });
  await page.goto('/logowanie/?next=/panel/');
  await page.getByRole('button', { name: 'Kontynuuj z Google' }).click();
  await expect.poll(() => redirects.length).toBe(1);
  await page.goto('/rejestracja/');
  await page.getByRole('button', { name: 'Kontynuuj z Google' }).click();
  await expect.poll(() => redirects.length).toBe(2);
  expect(redirects.map((r) => new URL(r).pathname + new URL(r).search)).toEqual(['/konto/?next=%2Fpanel%2F', '/konto/']);
  await expect(page.locator('[data-google-gsi] iframe')).toHaveCount(0);
});

test('AC-6, AC-8, AC-21: błąd id_token → „Coś poszło nie tak” w formularzu, nowy nonce; drugie wywołanie zablokowane', async ({ page }) => {
  const { bodies, status } = await mockGsi(page);
  status.code = 400;
  await page.goto('/logowanie/');
  await expect(gsiButton(page)).toBeVisible();
  // AC-8: callback dwukrotnie, zanim pierwsze logowanie się skończy → jedno żądanie
  await page.evaluate((token) => {
    const gsi = (window as unknown as { __gsi: { callback: (r: { credential: string }) => void } }).__gsi;
    gsi.callback({ credential: token });
    gsi.callback({ credential: token });
  }, GSI_TOKEN);
  await expect(page.locator('form[data-login] [data-form-error]')).toHaveText('Coś poszło nie tak. Spróbuj ponownie.');
  expect(bodies).toHaveLength(1);
  await expect(page).toHaveURL(/\/logowanie\/$/);
  // §7: po błędzie nowy nonce (initialize + renderButton ponownie); przycisk działa dalej
  await expect.poll(async () => (await gsiState(page)).inits.length).toBe(2);
  const { inits } = await gsiState(page);
  expect(inits[1].nonce).not.toBe(inits[0].nonce);
  await gsiButton(page).click();
  await expect.poll(() => bodies.length).toBe(2);
  expect(sha256Hex(bodies[1].nonce)).toBe(inits[1].nonce);
});

test('AC-10, AC-21: na / i /konto/ brak żądań do accounts.google.com', async ({ page }) => {
  // Zalogowany — gość z /konto/ trafia na /logowanie/, gdzie przycisk Google jest na miejscu.
  const email = uniqueEmail('bez-google');
  await createUser(email);
  await signInAs(page, email, PASSWORD);
  const google: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).hostname === 'accounts.google.com') google.push(request.url());
  });
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  await page.goto('/konto/');
  await expect(page.getByRole('heading', { name: 'Moje konto' })).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(google).toEqual([]);
});

test('AC-3: pierwsze logowanie bez potwierdzonej klauzuli (Google) → klauzula i „Rozumiem” → privacy_notice_ack_at', async ({ page }) => {
  const email = uniqueEmail('google');
  const id = await createUser(email, { ack: false });
  await signInAs(page, email, PASSWORD);
  await page.goto('/konto/');
  await expect(page.getByRole('heading', { name: 'Informacja o przetwarzaniu danych osobowych' })).toBeVisible();
  await expect(page.getByText(/^Administratorem Twoich danych osobowych/)).toBeVisible();
  // SPEC-011 AC-7: pod klauzulą link do polityki prywatności w nowej karcie
  const policyLink = page.getByRole('main').getByRole('link', { name: 'Polityka prywatności' });
  await expect(policyLink).toHaveAttribute('href', '/polityka-prywatnosci/');
  await expect(policyLink).toHaveAttribute('target', '_blank');
  await page.getByRole('button', { name: 'Rozumiem' }).click();
  await expect(page.getByRole('heading', { name: 'Moje konto' })).toBeVisible();
  const { data } = await admin().from('profiles').select('privacy_notice_ack_at').eq('id', id).single();
  expect(data!.privacy_notice_ack_at).not.toBeNull();

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Moje konto' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Rozumiem' })).toBeHidden();
});

test('AC-5: złe dane, ?next= tylko w aplikacji, domyślnie /konto/', async ({ page }) => {
  const email = uniqueEmail('logowanie');
  await createUser(email);
  await page.goto('/logowanie/');
  await fillLogin(page, email, 'zle-haslo-123');
  await expect(page.getByText('Nieprawidłowy e-mail lub hasło.')).toBeVisible();

  await page.goto('/logowanie/?next=//evil.example/');
  await fillLogin(page, email);
  await expect(page).toHaveURL(/\/konto\/$/);
  await expect(page.getByRole('heading', { name: 'Moje konto' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Nawigacja główna' }).getByRole('link', { name: 'Moje konto' })).toBeVisible();

  await page.getByRole('button', { name: 'Wyloguj się' }).click();
  await expect(page.getByRole('navigation', { name: 'Nawigacja główna' }).getByRole('link', { name: 'Zaloguj się' })).toHaveAttribute('href', '/logowanie/');
  await page.goto('/logowanie/?next=/zawody/');
  await fillLogin(page, email);
  await expect(page).toHaveURL(/\/zawody\/$/);
});

test('AC-5: niepotwierdzony e-mail → komunikat i „Wyślij link ponownie”', async ({ page }) => {
  await requireMailpit();
  const email = uniqueEmail('niepotwierdzony');
  await createUser(email, { confirmed: false });
  await page.goto('/logowanie/');
  await fillLogin(page, email);
  await expect(page.getByText('Potwierdź adres e-mail — link wysłaliśmy w wiadomości po rejestracji.')).toBeVisible();
  await page.getByRole('button', { name: 'Wyślij link ponownie' }).click();
  await expect(page.getByText('Wysłaliśmy nowy link. Sprawdź skrzynkę e-mail.')).toBeVisible();
  expect(await mailLink(email, 'Potwierdź konto')).toMatch(/^\/konto\/\?token_hash=.+&type=email$/);
});

test('AC-6: „Nie pamiętam hasła” bez ujawniania konta → link → /logowanie/nowe-haslo/ → nowe hasło działa', async ({ page }) => {
  await requireMailpit();
  const email = uniqueEmail('reset');
  await createUser(email);
  const message = 'Jeśli konto istnieje, wysłaliśmy link do zmiany hasła.';
  for (const address of [uniqueEmail('nie-ma-konta'), email]) {
    await page.goto('/logowanie/');
    await page.getByRole('button', { name: 'Nie pamiętam hasła' }).click();
    await page.locator('#reset').getByLabel('E-mail').fill(address);
    await page.getByRole('button', { name: 'Wyślij link' }).click();
    await expect(page.getByText(message)).toBeVisible();
  }

  const link = await mailLink(email, 'Zmiana hasła');
  expect(link).toMatch(/^\/logowanie\/nowe-haslo\//);
  await page.goto(link);
  await page.getByLabel('Nowe hasło').fill('nowe-haslo-456');
  await page.getByLabel('Powtórz hasło').fill('nowe-haslo-457');
  await page.getByRole('button', { name: 'Zapisz hasło' }).click();
  await expect(page.getByText('Hasła nie są takie same.')).toBeVisible();
  await page.getByLabel('Powtórz hasło').fill('nowe-haslo-456');
  await page.getByRole('button', { name: 'Zapisz hasło' }).click();
  await expect(page.getByText('Hasło zostało zmienione.')).toBeVisible();

  await page.getByRole('link', { name: 'Przejdź do swojego konta' }).click();
  await page.getByRole('button', { name: 'Wyloguj się' }).click();
  await page.waitForURL((url) => url.pathname === '/');
  await page.goto('/logowanie/');
  await fillLogin(page, email, 'nowe-haslo-456');
  await expect(page).toHaveURL(/\/konto\/$/);
});

test('AC-6: link bez sesji → komunikat o nieważnym linku', async ({ page }) => {
  await page.goto('/logowanie/nowe-haslo/?token_hash=zly&type=recovery');
  await expect(page.getByText('Link do zmiany hasła wygasł lub jest nieprawidłowy.', { exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Zapisz hasło' })).toBeHidden();
});

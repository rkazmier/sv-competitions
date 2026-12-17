import type { SupabaseClient } from '@supabase/supabase-js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { safeNextPath } from './auth';
import { DUTY_LINK_KEY, parseDutyMemory } from './duty-link';
import {
  DUTY_HOME,
  PANEL_HOME,
  SELF_ENTRY_URL,
  isSelfEntryRequest,
  pageState,
  panelSignInUrl,
  resolvePanelState,
  resolveSelfEntryState,
  stateForRole,
} from './panel';

/** Minimalny klient: sesja i odpowiedź `profiles.select('role')`. */
function client(options: {
  session?: boolean;
  role?: string | null;
  error?: boolean;
  duty?: boolean | 'error';
}): SupabaseClient {
  const result = { data: options.role === undefined ? null : { role: options.role }, error: options.error ? new Error('x') : null };
  const query = { select: () => query, eq: () => query, maybeSingle: () => Promise.resolve(result) };
  return {
    auth: {
      getSession: () =>
        Promise.resolve({ data: { session: options.session === false ? null : { user: { id: 'u1' } } }, error: null }),
    },
    from: () => query,
    rpc: (name: string) =>
      Promise.resolve(
        name === 'is_range_duty_officer' && options.duty !== 'error'
          ? { data: options.duty ?? false, error: null }
          : { data: null, error: new Error('x') },
      ),
  } as unknown as SupabaseClient;
}

describe('bramka panelu (SPEC-002 US-7, ADR-0004)', () => {
  it('admin → pełny panel', () => {
    expect(stateForRole('admin')).toBe('admin');
  });

  it('AC-26: obsługa → menu obsługi, bez kalendarza', () => {
    expect(stateForRole('staff')).toBe('staff');
  });

  it('AC-27: użytkownik i nieznana rola → brak uprawnień', () => {
    expect(stateForRole('user')).toBe('forbidden');
    expect(stateForRole('organizer')).toBe('forbidden');
    expect(stateForRole(undefined)).toBe('forbidden');
  });

  it('rola z profiles, nie z JWT; brak sesji i błąd sieci', async () => {
    expect(await resolvePanelState(client({ role: 'admin' }))).toBe('admin');
    expect(await resolvePanelState(client({ role: 'staff' }))).toBe('staff');
    expect(await resolvePanelState(client({ role: 'user' }))).toBe('forbidden');
    expect(await resolvePanelState(client({}))).toBe('forbidden');
    expect(await resolvePanelState(client({ session: false }))).toBe('signedOut');
    expect(await resolvePanelState(client({ role: 'admin', error: true }))).toBe('error');
  });
});

describe('logowanie do panelu przez /logowanie/ (SPEC-020)', () => {
  const origin = 'https://events.steel-valley.pl';
  const cases: [string, string, string][] = [
    ['/panel/', '', '/logowanie/?next=%2Fpanel%2F'],
    ['/panel/dyscypliny/', '', '/logowanie/?next=%2Fpanel%2Fdyscypliny%2F'],
    ['/panel/zawody/edytuj/', '?id=5', '/logowanie/?next=%2Fpanel%2Fzawody%2Fedytuj%2F%3Fid%3D5'],
    ['/panel/ksiazka/', '?tryb=samodzielny', '/logowanie/?next=%2Fpanel%2Fksiazka%2F%3Ftryb%3Dsamodzielny'],
  ];

  it('AC-11, AC-1, AC-3: adres logowania z next = pathname + search', () => {
    for (const [pathname, search, expected] of cases) {
      expect(panelSignInUrl(pathname, search)).toBe(expected);
    }
  });

  it('AC-11, AC-4: next przepuszczony przez safeNextPath wraca na tę samą stronę panelu', () => {
    for (const [pathname, search] of cases) {
      const url = new URL(panelSignInUrl(pathname, search), origin);
      expect(url.pathname).toBe('/logowanie/');
      expect(safeNextPath(url.searchParams.get('next'), origin)).toBe(pathname + search);
    }
  });

  it('AC-6: błąd odczytu sesji → error (bez przekierowania), brak sesji → signedOut', async () => {
    const failing = {
      auth: { getSession: () => Promise.resolve({ data: { session: null }, error: new Error('x') }) },
    } as unknown as SupabaseClient;
    expect(await resolvePanelState(failing)).toBe('error');
    expect(await resolveSelfEntryState(failing)).toBe('error');
    expect(await resolveSelfEntryState(client({ session: false }))).toBe('signedOut');
  });
});

describe('dyżurny Prowadzący z konta w panelu (SPEC-008)', () => {
  it('AC-2: rola user + is_range_duty_officer → stan duty', async () => {
    expect(await resolvePanelState(client({ role: 'user', duty: true }))).toBe('duty');
  });

  it('AC-3: user, który nie jest dziś dyżurnym → brak uprawnień; błąd sprawdzenia → błąd', async () => {
    expect(await resolvePanelState(client({ role: 'user', duty: false }))).toBe('forbidden');
    expect(await resolvePanelState(client({ role: 'user', duty: 'error' }))).toBe('error');
  });

  it('obsługa i admin będący dyżurnym korzystają z uprawnień swojej roli', async () => {
    expect(await resolvePanelState(client({ role: 'staff', duty: true }))).toBe('staff');
    expect(await resolvePanelState(client({ role: 'admin', duty: true }))).toBe('admin');
  });

  it('AC-2: książka (strona dla dyżurnego) → treść; /panel/ → przekierowanie do książki', () => {
    expect(pageState('duty', true, DUTY_HOME)).toEqual({ state: 'duty' });
    expect(pageState('duty', false, PANEL_HOME)).toEqual({ state: 'loading', redirect: DUTY_HOME });
  });

  it('AC-4: pozostałe strony panelu → „Nie masz uprawnień do panelu.”', () => {
    for (const path of ['/panel/dyzury/', '/panel/prowadzacy/', '/panel/sprzedaz/', '/panel/ksiazka/przeglad/']) {
      expect(pageState('duty', false, path)).toEqual({ state: 'forbidden' });
    }
  });

  it('inne stany bez zmian', () => {
    expect(pageState('staff', false, PANEL_HOME)).toEqual({ state: 'staff' });
    expect(pageState('forbidden', true, DUTY_HOME)).toEqual({ state: 'forbidden' });
  });
});

describe('samodzielny wpis Prowadzącego w bramce panelu (SPEC-016)', () => {
  /** Klient z wynikiem `is_self_entry_officer` (sesja jak wyżej). */
  const selfClient = (result: boolean | 'error', session = true) =>
    ({
      auth: { getSession: () => Promise.resolve({ data: { session: session ? { user: { id: 'u1' } } : null }, error: null }) },
      rpc: (name: string) =>
        Promise.resolve(
          name === 'is_self_entry_officer' && result !== 'error' ? { data: result, error: null } : { data: null, error: new Error('x') },
        ),
    }) as unknown as SupabaseClient;

  it('AC-1, AC-4: tryb tylko na /panel/ksiazka/ z ?tryb=samodzielny; inne strony ignorują parametr', () => {
    expect(SELF_ENTRY_URL).toBe('/panel/ksiazka/?tryb=samodzielny');
    expect(isSelfEntryRequest(DUTY_HOME, '?tryb=samodzielny')).toBe(true);
    expect(isSelfEntryRequest(DUTY_HOME, '')).toBe(false);
    expect(isSelfEntryRequest(DUTY_HOME, '?tryb=inny')).toBe(false);
    expect(isSelfEntryRequest('/panel/sprzedaz/', '?tryb=samodzielny')).toBe(false);
    expect(isSelfEntryRequest('/panel/ksiazka/przeglad/', '?tryb=samodzielny')).toBe(false);
  });

  it('AC-4: is_self_entry_officer = true → stan self (dla każdej roli — rola nie jest sprawdzana)', async () => {
    expect(await resolveSelfEntryState(selfClient(true))).toBe('self');
  });

  it('AC-3: false → selfForbidden; brak sesji → logowanie; błąd sieci → błąd', async () => {
    expect(await resolveSelfEntryState(selfClient(false))).toBe('selfForbidden');
    expect(await resolveSelfEntryState(selfClient(true, false))).toBe('signedOut');
    expect(await resolveSelfEntryState(selfClient('error'))).toBe('error');
  });
});

describe('bramka panelu zapisuje dyżur dla nagłówka (SPEC-009)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('AC-9, AC-11: wynik is_range_duty_officer trafia do pamięci; błąd i Obsługa — bez zapisu', async () => {
    const data = new Map<string, string>();
    const storage = {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => void data.set(key, value),
      removeItem: (key: string) => void data.delete(key),
    };
    vi.stubGlobal('window', { sessionStorage: storage, localStorage: storage });

    await resolvePanelState(client({ role: 'user', duty: true }));
    expect(parseDutyMemory(data.get(DUTY_LINK_KEY) ?? null)).toMatchObject({ sub: 'u1', duty: true });
    await resolvePanelState(client({ role: 'user', duty: false }));
    expect(parseDutyMemory(data.get(DUTY_LINK_KEY) ?? null)).toMatchObject({ sub: 'u1', duty: false });
    data.clear();
    await resolvePanelState(client({ role: 'user', duty: 'error' }));
    await resolvePanelState(client({ role: 'staff' }));
    expect(data.has(DUTY_LINK_KEY)).toBe(false);
  });
});

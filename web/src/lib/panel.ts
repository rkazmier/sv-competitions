/**
 * Bramka panelu (SPEC-001 AC-4, AC-5; SPEC-002 AC-26, AC-27; ADR-0004). Działa w przeglądarce.
 *
 * Stany (elementy `[data-panel-state]` w PanelLayout):
 * - `signedOut` — brak sesji: przekierowanie (`location.replace`) na `/logowanie/?next=<pathname+search>`
 *   (SPEC-020 AC-1, AC-3); do tego czasu widać tylko `loading`, a `require*` się nie spełniają (AC-2),
 * - `forbidden` — rola `user`: „Nie masz uprawnień do panelu.”, link do konta, bez pobierania danych (AC-27),
 * - `staff` — obsługa strzelnicy: menu obsługi, bez kalendarza i słowników (AC-26); treść tylko stron
 *   dostępnych dla obsługi (`PanelLayout access="staff"`, np. książka — SPEC-005),
 * - `admin` — treść strony i pełne menu panelu,
 * - `duty` — rola `user`, która jest teraz dyżurnym Prowadzącym (`rpc/is_range_duty_officer`, SPEC-008 AC-2…AC-4):
 *   menu tylko „Książka”, treść tylko stron `PanelLayout access="duty"` (`/panel/ksiazka/`); `/panel/` przekierowuje
 *   do książki, pozostałe strony — `forbidden`. Uprawnienia i tak sprawdza baza przy każdym wywołaniu.
 * - `self` — `/panel/ksiazka/?tryb=samodzielny` i `rpc/is_self_entry_officer` = `true` (dowolna rola, SPEC-016 AC-4):
 *   bez menu, treść slotu `self` w PanelLayout; `selfForbidden` — ten adres bez uprawnień (AC-3).
 * - `error` — błąd przy sprawdzaniu sesji lub roli — bez przekierowania (SPEC-020 AC-6).
 *
 * Rola z `profiles` (to samo źródło co RLS — `is_staff()` / `is_admin()`), nie z claimu JWT.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { LOGIN_PAGE, withNext } from './auth';
import { forgetDuty, rememberDuty } from './duty-link-ui';
import { getSupabase } from './supabase';

export type PanelState =
  | 'loading'
  | 'signedOut'
  | 'forbidden'
  | 'staff'
  | 'admin'
  | 'duty'
  | 'self'
  | 'selfForbidden'
  | 'error';

/** Rola konta → stan panelu (hierarchia admin ⊃ staff ⊃ user). */
export function stateForRole(role: unknown): PanelState {
  if (role === 'admin') return 'admin';
  if (role === 'staff') return 'staff';
  return 'forbidden';
}

/** Strona startowa panelu — tu prowadzi „Wyloguj się” (SPEC-020 AC-10). */
export const PANEL_HOME = '/panel/';
/** Jedyna strona panelu dyżurnego Prowadzącego z konta (SPEC-008 §6). */
export const DUTY_HOME = '/panel/ksiazka/';

/**
 * SPEC-020 AC-1, AC-3, AC-11: adres logowania dla niezalogowanego na stronie panelu — `/logowanie/?next=<pathname+search>`
 * (bez kotwicy). Po zalogowaniu `/logowanie/` i `/konto/` wracają tu przez `afterSignInPath` / `safeNextPath`.
 */
export function panelSignInUrl(pathname: string, search: string): string {
  return withNext(LOGIN_PAGE, pathname + search);
}

/**
 * Stan pokazywany na danej stronie (SPEC-008 AC-2, AC-4): dyżurny widzi tylko strony dostępne dla dyżurnego;
 * na pozostałych — „Nie masz uprawnień do panelu.”. `redirect` — `/panel/` prowadzi dyżurnego do książki.
 */
export function pageState(state: PanelState, dutyAllowed: boolean, pathname: string): { state: PanelState; redirect?: string } {
  if (state !== 'duty' || dutyAllowed) return { state };
  if (pathname === PANEL_HOME) return { state: 'loading', redirect: DUTY_HOME };
  return { state: 'forbidden' };
}

/** SPEC-016 §6: tryb samodzielnego wpisu Prowadzącego — tylko książka z `?tryb=samodzielny`; inne strony ignorują parametr. */
export const SELF_ENTRY_URL = `${DUTY_HOME}?tryb=samodzielny`;

export function isSelfEntryRequest(pathname: string, search: string): boolean {
  return pathname === DUTY_HOME && new URLSearchParams(search).get('tryb') === 'samodzielny';
}

/** SPEC-016 AC-3, AC-4: stan trybu samodzielnego — niezależnie od roli i dyżuru liczy się tylko wynik bazy. */
export async function resolveSelfEntryState(supabase: SupabaseClient): Promise<PanelState> {
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) return 'error';
  if (!sessionData.session) return 'signedOut';
  const { data, error } = await supabase.rpc('is_self_entry_officer');
  if (error) return 'error';
  return data === true ? 'self' : 'selfForbidden';
}

export async function resolvePanelState(supabase: SupabaseClient): Promise<PanelState> {
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) return 'error';
  const session = sessionData.session;
  if (!session) return 'signedOut';
  const { data, error } = await supabase.from('profiles').select('role').eq('id', session.user.id).maybeSingle();
  if (error) return 'error';
  const state = stateForRole(data?.role);
  if (state !== 'forbidden' || data?.role !== 'user') return state;
  // SPEC-008 §6: użytkownik, który teraz jest dyżurnym Prowadzącym (sprawdza baza).
  const duty = await supabase.rpc('is_range_duty_officer');
  if (duty.error) return 'error';
  // SPEC-009 AC-9, AC-11: wynik dla linku „Książka” w nagłówku stron publicznych (np. `false` po utracie dyżuru).
  rememberDuty(session.user.id, duty.data === true);
  return duty.data === true ? 'duty' : 'forbidden';
}

function show(state: PanelState): void {
  // `data-panel-state` może zawierać kilka stanów, np. „admin staff” — strona dostępna dla obsługi (SPEC-005).
  for (const element of document.querySelectorAll<HTMLElement>('[data-panel-state]')) {
    element.hidden = !(element.dataset.panelState ?? '').split(' ').includes(state);
  }
  for (const menu of document.querySelectorAll<HTMLElement>('[data-panel-menu]')) {
    menu.hidden = menu.dataset.panelMenu !== state;
  }
}

function bindButtons(supabase: SupabaseClient): void {
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-sign-out]')) {
    button.addEventListener('click', async () => {
      button.disabled = true;
      await supabase.auth.signOut();
      forgetDuty(); // SPEC-009 AC-10
      window.location.assign(PANEL_HOME);
    });
  }
}

let ready: Promise<{ supabase: SupabaseClient; state: PanelState }> | undefined;

/** Uruchamia bramkę (raz na stronę): ustala stan, pokazuje odpowiednią część układu. */
function startPanel(): Promise<{ supabase: SupabaseClient; state: PanelState }> {
  ready ??= (async () => {
    let supabase: SupabaseClient;
    try {
      supabase = getSupabase();
    } catch {
      show('error');
      return new Promise<never>(() => {});
    }
    bindButtons(supabase);
    const { pathname, search } = window.location;
    const selfMode = isSelfEntryRequest(pathname, search);
    const resolved = await (selfMode ? resolveSelfEntryState(supabase) : resolvePanelState(supabase)).catch(
      (): PanelState => 'error',
    );
    // SPEC-020 AC-1…AC-3: brak sesji → logowanie z powrotem na tę stronę; `replace`, by „Wstecz” nie wracało tutaj.
    if (resolved === 'signedOut') {
      window.location.replace(panelSignInUrl(pathname, search));
      return new Promise<never>(() => {});
    }
    if (selfMode) {
      show(resolved);
      return { supabase, state: resolved };
    }
    const dutyAllowed = Boolean(document.querySelector('[data-panel-state~="duty"]'));
    const { state, redirect } = pageState(resolved, dutyAllowed, pathname);
    if (redirect) {
      window.location.replace(redirect);
      return new Promise<never>(() => {});
    }
    show(state);
    return { supabase, state };
  })();
  return ready;
}

/**
 * Zwraca klienta tylko adminowi (strony kalendarza, słowników, prowadzących).
 * Dla pozostałych stanów obietnica się nie spełnia — strona nie pobiera danych.
 */
export async function requireAdmin(): Promise<SupabaseClient> {
  const { supabase, state } = await startPanel();
  if (state !== 'admin') return new Promise<never>(() => {});
  return supabase;
}

/** Jak `requireAdmin`, ale wpuszcza też obsługę strzelnicy (książka — SPEC-005). Zwraca rolę. */
export async function requireStaff(): Promise<{ supabase: SupabaseClient; role: 'staff' | 'admin' }> {
  const { supabase, state } = await startPanel();
  if (state !== 'admin' && state !== 'staff') return new Promise<never>(() => {});
  return { supabase, role: state };
}

/**
 * Książka rejestru pobytu: obsługa, admin i dyżurny Prowadzący z konta (SPEC-005, SPEC-008). Zwraca rolę —
 * `duty` ukrywa zmianę dyżurnego i sprzedaż na miejscu.
 */
export async function requireRangeLog(): Promise<{ supabase: SupabaseClient; role: 'staff' | 'admin' | 'duty' }> {
  const { supabase, state } = await startPanel();
  if (state !== 'admin' && state !== 'staff' && state !== 'duty') return new Promise<never>(() => {});
  return { supabase, role: state };
}

/** SPEC-016: samodzielny wpis Prowadzącego z uprawnieniami (stan `self`); dla innych stanów obietnica się nie spełnia. */
export async function requireSelfEntry(): Promise<SupabaseClient> {
  const { supabase, state } = await startPanel();
  if (state !== 'self') return new Promise<never>(() => {});
  return supabase;
}

/** Pokazuje stan błędu wczytywania (np. gdy zapytanie strony się nie powiodło). */
export function showLoadError(): void {
  show('error');
}

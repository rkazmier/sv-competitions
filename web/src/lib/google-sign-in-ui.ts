/**
 * Wyspa przycisku Google na `/logowanie/` i `/rejestracja/` (SPEC-019 AC-1…AC-14, ADR-0014).
 * Oficjalny przycisk GSI (`renderButton`) + `signInWithIdToken` z nonce; przy każdym problemie z GSI — dotychczasowy
 * przycisk `[data-google]` (`signInWithOAuth`, obsługa w lib/auth-ui.ts). Logika bez DOM: lib/google-sign-in.ts.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { t } from '../i18n';
import { signInFailure } from './auth';
import {
  GSI_FALLBACK_TIMEOUT_MS,
  GSI_RESIZE_DEBOUNCE_MS,
  GSI_SCRIPT_URL,
  buttonOptions,
  buttonWidth,
  createNonce,
  idTokenFailure,
  initializeOptions,
  sha256Hex,
  type GsiApi,
  type GsiCredentialResponse,
} from './google-sign-in';

export interface GoogleButtonOptions {
  supabase: SupabaseClient | null;
  /** Adres po zalogowaniu: `/konto/` z `?next=` (AC-4). */
  redirect: () => string;
  /** Komunikat w `[data-form-error]` formularza strony; `null` — ukryj (AC-6). */
  showError: (text: string | null) => void;
}

const gsiApi = () => (window as unknown as { google?: { accounts?: { id?: GsiApi } } }).google?.accounts?.id;

export function mountGoogleButton({ supabase, redirect, showError }: GoogleButtonOptions): void {
  const slot = document.querySelector<HTMLElement>('[data-google-slot]');
  if (!slot) return;
  const target = slot.querySelector<HTMLElement>('[data-google-gsi]')!;
  const fallback = slot.querySelector<HTMLButtonElement>('[data-google]')!;
  const clientId = import.meta.env.PUBLIC_GOOGLE_CLIENT_ID?.trim();

  let fellBack = false;
  let api: GsiApi | undefined;
  let rawNonce = '';
  let inFlight = false;
  let lastWidth = 0;
  let resizeTimer: ReturnType<typeof setTimeout> | undefined;
  let observer: ResizeObserver | undefined;

  /** AC-7: zawsze dokładnie jeden przycisk Google; po przejściu na awaryjny GSI już go nie podmienia. */
  const useFallback = () => {
    if (fellBack) return;
    fellBack = true;
    observer?.disconnect();
    clearTimeout(resizeTimer);
    target.hidden = true;
    target.replaceChildren();
    fallback.hidden = false;
  };

  if (!clientId) return useFallback(); // AC-7 (a): bez skryptu Google

  const drawButton = () => {
    if (fellBack || !api) return;
    lastWidth = slot.getBoundingClientRect().width;
    target.replaceChildren();
    api.renderButton(target, buttonOptions(buttonWidth(lastWidth)));
  };

  /** Nowy nonce przy każdym starcie i po każdym nieudanym logowaniu (§7, §8.3). */
  const initialize = async () => {
    const nonce = createNonce();
    const hashed = await sha256Hex(nonce);
    if (fellBack || !api) return;
    rawNonce = nonce;
    try {
      api.initialize(initializeOptions(clientId, hashed, onCredential));
      drawButton();
    } catch {
      useFallback(); // AC-7 (d)
    }
  };

  /** AC-4, AC-6, AC-8. Token i treść błędu nie trafiają do konsoli. */
  async function onCredential({ credential }: GsiCredentialResponse): Promise<void> {
    if (inFlight || !credential) return;
    inFlight = true;
    showError(null);
    let failure: string = 'genericError';
    if (supabase) {
      try {
        const { error } = await supabase.auth.signInWithIdToken({ provider: 'google', token: credential, nonce: rawNonce });
        if (!error) return window.location.assign(redirect());
        failure = signInFailure(error);
      } catch {
        failure = 'genericError';
      }
    }
    showError(t(`auth.${idTokenFailure(failure)}`));
    inFlight = false;
    await initialize();
  }

  const script = document.createElement('script');
  script.src = GSI_SCRIPT_URL;
  script.async = true;
  script.addEventListener('error', useFallback); // AC-7 (b)
  script.addEventListener('load', () => {
    api = gsiApi();
    if (!api) return useFallback(); // AC-7 (c)
    void initialize();
  });
  document.head.append(script);

  // AC-7 (e): brak wyrenderowanego przycisku po 5 s.
  setTimeout(() => {
    if (!target.querySelector('iframe')) useFallback();
  }, GSI_FALLBACK_TIMEOUT_MS);

  // AC-2: ponowne renderowanie po zmianie szerokości kontenera o więcej niż 1 px (obrót telefonu).
  if ('ResizeObserver' in window) {
    observer = new ResizeObserver(() => {
      if (!api || Math.abs(slot.getBoundingClientRect().width - lastWidth) <= 1) return;
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        try {
          drawButton();
        } catch {
          useFallback();
        }
      }, GSI_RESIZE_DEBOUNCE_MS);
    });
    observer.observe(slot);
  }
}

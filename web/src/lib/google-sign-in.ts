/**
 * Oficjalny przycisk Google (Google Identity Services) na `/logowanie/` i `/rejestracja/` — logika bez DOM (SPEC-019, ADR-0014).
 * Wyspa: lib/google-sign-in-ui.ts.
 */

/** Skrypt GSI — wczytywany wyłącznie przez wyspę stron logowania i rejestracji (AC-10). */
export const GSI_SCRIPT_URL = 'https://accounts.google.com/gsi/client';
/** AC-7 (e): bez wyrenderowanego przycisku po tym czasie — ścieżka awaryjna. */
export const GSI_FALLBACK_TIMEOUT_MS = 5000;
/** AC-2: przerwa przed ponownym renderowaniem po zmianie szerokości kontenera. */
export const GSI_RESIZE_DEBOUNCE_MS = 200;
export const GSI_MIN_WIDTH = 200;
export const GSI_MAX_WIDTH = 400;
const NONCE_BYTES = 32;

export interface GsiCredentialResponse {
  credential?: string;
}

export interface GsiInitializeOptions {
  client_id: string;
  callback: (response: GsiCredentialResponse) => void;
  nonce: string;
  auto_select: false;
  ux_mode: 'popup';
  use_fedcm_for_button: true;
}

export interface GsiButtonOptions {
  type: 'standard';
  theme: 'outline';
  size: 'large';
  shape: 'rectangular';
  text: 'continue_with';
  locale: 'pl';
  logo_alignment: 'left';
  width: number;
}

/** Część API `google.accounts.id`, której używamy (bez `prompt()` — AC-11). */
export interface GsiApi {
  initialize(options: GsiInitializeOptions): void;
  renderButton(parent: HTMLElement, options: GsiButtonOptions): void;
}

/** §8.3: surowy nonce — 32 losowe bajty, base64url (tylko w pamięci wyspy). */
export function createNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(NONCE_BYTES));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** §8.3: do Google trafia `hex(SHA-256(rawNonce))`. */
export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** AC-2: szerokość kontenera w dół do pełnych pikseli, w przedziale 200–400 px. */
export function buttonWidth(containerWidth: number): number {
  return Math.min(GSI_MAX_WIDTH, Math.max(GSI_MIN_WIDTH, Math.floor(containerWidth)));
}

/** §8.2, AC-11. */
export function initializeOptions(
  clientId: string,
  hashedNonce: string,
  callback: GsiInitializeOptions['callback'],
): GsiInitializeOptions {
  return { client_id: clientId, callback, nonce: hashedNonce, auto_select: false, ux_mode: 'popup', use_fedcm_for_button: true };
}

/** §8.2, AC-2. */
export function buttonOptions(width: number): GsiButtonOptions {
  return {
    type: 'standard',
    theme: 'outline',
    size: 'large',
    shape: 'rectangular',
    text: 'continue_with',
    locale: 'pl',
    logo_alignment: 'left',
    width,
  };
}

/** AC-6: przy błędzie `signInWithIdToken` tylko limit prób ma własny komunikat. */
export const idTokenFailure = (failure: string): 'rateLimited' | 'genericError' =>
  failure === 'rateLimited' ? 'rateLimited' : 'genericError';

/**
 * Faktura przy zakupie, w profilu i przy sprzedaży na miejscu (SPEC-004 AC-1…AC-9, SPEC-013 AC-6…AC-9) — logika bez DOM.
 * NIP: taka sama normalizacja i suma kontrolna jak `normalize_nip` / `is_valid_nip` w bazie i w `company-lookup`.
 * Interfejs: lib/invoice-ui.ts, components/InvoiceFields.astro.
 */
import type { MessageKey } from '../i18n';

export type InvoiceSource = 'vat_whitelist' | 'regon' | 'manual';

/**
 * Dane do faktury — kształt `billing_details` i kopii w zamówieniu (SPEC-004 §5, SPEC-013 §5).
 * `company_address` — adres złożony `<ulica>, <kod> <miejscowość>`; części `null` tylko w `billing_details` sprzed
 * SPEC-013, których adresu migracja nie rozdzieliła (AC-9).
 */
export interface InvoiceDetails {
  nip: string;
  company_name: string;
  company_address: string;
  street: string | null;
  postal_code: string | null;
  city: string | null;
  data_source: InvoiceSource;
  fetched_at: string | null;
}

export const BILLING_COLUMNS = 'nip, company_name, company_address, street, postal_code, city, data_source, fetched_at';

/** Limity jak `check` w bazie (SPEC-013 AC-8). */
export const NAME_LIMITS = { min: 2, max: 250 } as const;
export const STREET_LIMITS = { min: 2, max: 200 } as const;
export const CITY_LIMITS = { min: 2, max: 100 } as const;

/** §7: usuwa spacje i myślniki, odcina prefiks `PL` (bez rozróżniania wielkości liter). Inny prefiks zostaje. */
export function normalizeNip(input: string): string {
  const s = input.toUpperCase().replace(/[\s-]/g, '');
  return s.startsWith('PL') ? s.slice(2) : s;
}

/** 10 cyfr, wagi 6,5,7,2,3,4,5,6,7; suma mod 11 = ostatnia cyfra (reszta 10 — NIP nieprawidłowy). */
export function isValidNip(nip: string): boolean {
  if (!/^[0-9]{10}$/.test(nip)) return false;
  const weights = [6, 5, 7, 2, 3, 4, 5, 6, 7];
  const sum = weights.reduce((acc, w, i) => acc + w * Number(nip[i]), 0);
  return sum % 11 === Number(nip[9]);
}

/** Wynik sprawdzenia NIP przed odpytaniem rejestru (AC-2, §7). */
export type NipCheck = { ok: true; nip: string } | { ok: false; error: MessageKey };

export function checkNip(input: string): NipCheck {
  const nip = normalizeNip(input);
  // §7: NIP z prefiksem innego kraju (np. `DE…`) — poza zakresem.
  if (/^[A-Z]{2}[0-9A-Z]+$/.test(nip) && /[0-9]/.test(nip)) return { ok: false, error: 'invoice.foreignNip' };
  return isValidNip(nip) ? { ok: true, nip } : { ok: false, error: 'invoice.invalidNip' };
}

/** SPEC-013 AC-8: `00000` → `00-000` (jak `normalize_postal_code` w bazie); inne wartości tylko bez spacji na brzegach. */
export function normalizePostalCode(input: string): string {
  return input.trim().replace(/^(\d{2})(\d{3})$/, '$1-$2');
}

/** SPEC-013 §5: adres złożony jak `compose_company_address` w bazie. */
export function composeAddress(street: string, postalCode: string, city: string): string {
  return `${street}, ${postalCode} ${city}`;
}

/** SPEC-013 AC-9: `false` — zapisane dane bez części adresu (sprzed zmiany, nierozdzielone). */
export function hasAddressParts(details: Pick<InvoiceDetails, 'street' | 'postal_code' | 'city'>): boolean {
  return Boolean(details.street && details.postal_code && details.city);
}

/** Długość w znakach (jak `length()` w PostgreSQL) po `trim`. */
function lengthOk(value: string, { min, max }: { min: number; max: number }): boolean {
  const length = [...value.trim()].length;
  return length >= min && length <= max;
}

/** Pola formularza ręcznego (SPEC-013 AC-8). */
export interface ManualInput {
  name: string;
  street: string;
  postal_code: string;
  city: string;
}

/** SPEC-013 AC-8: dane wpisane ręcznie — `true` przy polu poprawnym (długość, kod `00-000` po normalizacji). */
export function validateManual(input: ManualInput): Record<keyof ManualInput, boolean> {
  return {
    name: lengthOk(input.name, NAME_LIMITS),
    street: lengthOk(input.street, STREET_LIMITS),
    postal_code: /^\d{2}-\d{3}$/.test(normalizePostalCode(input.postal_code)),
    city: lengthOk(input.city, CITY_LIMITS),
  };
}

/** Dane do faktury z pól formularza albo rejestru; kod pocztowy znormalizowany, adres złożony z części. */
export function detailsFrom(
  nip: string,
  input: ManualInput,
  source: InvoiceSource = 'manual',
  fetchedAt: string | null = null,
): InvoiceDetails {
  const street = input.street.trim();
  const postalCode = normalizePostalCode(input.postal_code);
  const city = input.city.trim();
  return {
    nip,
    company_name: input.name.trim(),
    company_address: composeAddress(street, postalCode, city),
    street,
    postal_code: postalCode,
    city,
    data_source: source,
    fetched_at: fetchedAt,
  };
}

/** SPEC-013 AC-7, AC-9: formularz ręczny z tym, co się udało; adres bez żadnej części trafia do „Ulica i numer”. */
export function manualPrefill(
  name: string,
  parts: { street?: string | null; postal_code?: string | null; city?: string | null },
  address: string,
): ManualInput {
  const anyPart = Boolean(parts.street || parts.postal_code || parts.city);
  return {
    name: name.trim(),
    street: ((anyPart ? parts.street : address) ?? '').trim(),
    postal_code: (parts.postal_code ?? '').trim(),
    city: (parts.city ?? '').trim(),
  };
}

/** Odpowiedź `company-lookup` (SPEC-004 §8, SPEC-013 §8). */
export interface LookupResult {
  found: boolean;
  name: string | null;
  address: string | null;
  street?: string | null;
  postal_code?: string | null;
  city?: string | null;
  source: 'vat_whitelist' | 'regon' | null;
}

/**
 * Co pokazać po „Pobierz dane firmy”: dane z rejestru przyjęte od razu (AC-3), wpis ręczny (AC-4 — brak w rejestrach,
 * brak odpowiedzi, limit zapytań; SPEC-013 AC-7 — firma znaleziona, ale adresu nie da się rozdzielić: `prefill`
 * z tym, co się udało) albo komunikat błędu NIP (`invalid_nip`, `foreign_nip`).
 */
export type LookupView =
  | { kind: 'found'; details: InvoiceDetails }
  | { kind: 'manual'; prefill: ManualInput | null }
  | { kind: 'error'; message: MessageKey };

export function lookupView(nip: string, result: LookupResult | null, errorCode: string | null, now: Date): LookupView {
  if (errorCode === 'invalid_nip') return { kind: 'error', message: 'invoice.invalidNip' };
  if (errorCode === 'foreign_nip') return { kind: 'error', message: 'invoice.foreignNip' };
  const name = result?.name?.trim() ?? '';
  if (!result?.found || !result.source || !lengthOk(name, NAME_LIMITS)) return { kind: 'manual', prefill: null };
  const prefill = manualPrefill(name, result, result.address ?? '');
  const valid = validateManual(prefill);
  if (!valid.street || !valid.postal_code || !valid.city) return { kind: 'manual', prefill };
  return { kind: 'found', details: detailsFrom(nip, prefill, result.source, now.toISOString()) };
}

/** Argumenty `set_order_invoice_details` (SPEC-013 §5 — adres w częściach). */
export function invoiceArgs(orderId: string, details: InvoiceDetails, saveBillingDetails: boolean): Record<string, unknown> {
  return {
    p_order_id: orderId,
    p_nip: details.nip,
    p_company_name: details.company_name,
    p_street: details.street,
    p_postal_code: details.postal_code,
    p_city: details.city,
    p_data_source: details.data_source,
    p_fetched_at: details.fetched_at,
    p_save_billing_details: saveBillingDetails,
  };
}

export const SOURCE_TEXT: Record<InvoiceSource, MessageKey> = {
  vat_whitelist: 'invoice.sourceWhitelist',
  regon: 'invoice.sourceRegon',
  manual: 'invoice.sourceManual',
};

/** AC-7: status faktury w „Historii płatności”; `null` — zamówienie bez faktury. SPEC-010 AC-13: prezent nigdy nie ma statusu faktury. */
export function invoiceStatus(order: { payment_method?: string; invoice_requested?: boolean; invoice_number?: string | null }):
  | { key: 'invoice.statusPending' }
  | { key: 'invoice.statusIssued'; number: string }
  | null {
  if (!order.invoice_requested || order.payment_method === 'gift') return null;
  return order.invoice_number ? { key: 'invoice.statusIssued', number: order.invoice_number } : { key: 'invoice.statusPending' };
}

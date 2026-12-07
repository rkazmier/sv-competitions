/**
 * Panel faktur (`/panel/faktury/`, SPEC-013 US-4: AC-21…AC-29; dane do skopiowania — SPEC-004 AC-11) — logika bez DOM:
 * zakładki i stany zadań `invoice_jobs`, dostępne akcje, opisy błędów, walidacja, eksport CSV, link do inFakt.
 * Interfejs: lib/invoices-admin-ui.ts.
 */
import type { MessageKey } from '../i18n';
import type { InvoiceSource } from './invoice';
import { csvCell, type PaymentMethod } from './orders-admin';
import { priceInputValue } from './products';

/** AC-21: zakładki `admin_list_invoices`. */
export type InvoiceTab = 'action' | 'in_progress' | 'done';
export const TABS: readonly InvoiceTab[] = ['action', 'in_progress', 'done'];

/** SPEC-013 §5: stany zadania faktury. */
export type InvoiceJobStatus =
  | 'manual_todo' | 'awaiting_approval' | 'queued' | 'creating' | 'issued' | 'ksef_pending'
  | 'ksef_accepted' | 'ksef_rejected' | 'needs_review' | 'failed' | 'issued_manually' | 'cancelled';

/** AC-21: stany zakładki „Do działania” (także licznik „Faktury (n)” w menu). */
export const ACTION_STATES: readonly InvoiceJobStatus[] = [
  'awaiting_approval', 'needs_review', 'failed', 'ksef_rejected', 'manual_todo',
];

/** Wiersz `admin_list_invoices`. */
export interface AdminInvoice {
  id: string;
  /** SPEC-006 AC-7: numer zamówienia, np. `SV-2026-000123`. */
  order_number: string;
  paid_at: string;
  item_name: string;
  amount: number;
  payment_method: PaymentMethod;
  on_site_method: 'cash' | 'terminal' | null;
  status: string;
  invoice_nip: string;
  invoice_company_name: string;
  invoice_company_address: string;
  invoice_data_source: InvoiceSource;
  invoice_number: string | null;
  ksef_number: string | null;
  invoice_issued_at: string | null;
  issued_by_name: string | null;
  invoice_street: string | null;
  invoice_postal_code: string | null;
  invoice_city: string | null;
  invoice_status: InvoiceJobStatus;
  invoice_updated_at: string;
  attempts: number;
  error_code: string | null;
  error_message: string | null;
  create_started_at: string | null;
  infakt_task_ref: string | null;
  infakt_invoice_uuid: string | null;
  manual_note: string | null;
  /** `invoice_vat_rate()`, np. `23`. */
  vat_rate: string;
}

const warsawDate = new Intl.DateTimeFormat('pl-PL', {
  timeZone: 'Europe/Warsaw',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** SPEC-004 AC-11: data sprzedaży = data zapłaty w Europe/Warsaw, np. „11.11.2026”. */
export function saleDate(paidAt: string): string {
  return warsawDate.format(new Date(paidAt));
}

/** SPEC-004 AC-11: sposób zapłaty w brzmieniu do faktury. */
export function paymentKey(invoice: Pick<AdminInvoice, 'payment_method' | 'on_site_method'>): MessageKey {
  if (invoice.payment_method === 'tpay') return 'invoices.payTpay';
  return invoice.on_site_method === 'terminal' ? 'invoices.payTerminal' : 'invoices.payCash';
}

/** SPEC-004 AC-11: etykiety pól do skopiowania (kolejność jak `invoiceValues`). */
export const FIELD_KEYS: readonly MessageKey[] = [
  'invoices.fieldNip', 'invoices.fieldBuyer', 'invoices.fieldAddress', 'invoices.fieldItem',
  'invoices.fieldAmount', 'invoices.fieldSaleDate', 'invoices.fieldPayment', 'invoices.fieldOrder',
];

/** SPEC-004 AC-11: wartości do skopiowania, w kolejności `FIELD_KEYS` (numer zamówienia — `order_number`, SPEC-006 AC-7, AC-8). */
export function invoiceValues(invoice: AdminInvoice, text: (key: MessageKey) => string): string[] {
  return [
    invoice.invoice_nip,
    invoice.invoice_company_name,
    invoice.invoice_company_address,
    invoice.item_name,
    priceInputValue(invoice.amount),
    saleDate(invoice.paid_at),
    text(paymentKey(invoice)),
    invoice.order_number,
  ];
}

/** §6: stan po polsku. */
export function statusKey(status: InvoiceJobStatus): MessageKey {
  return `invoices.state_${status}` as MessageKey;
}

const ERROR_CODES = ['create_uncertain', 'infakt_rejected', 'infakt_auth', 'address_incomplete', 'ksef_timeout',
  'partial_refund', 'transient'];

/** §6: opis błędu; `infakt_http_5xx` jak `create_uncertain`; inny kod — `null` (panel pokazuje sam kod). */
export function errorCodeKey(code: string | null): MessageKey | null {
  if (!code) return null;
  if (/^infakt_http_5\d\d$/.test(code)) return 'invoices.error_create_uncertain';
  return ERROR_CODES.includes(code) ? (`invoices.error_${code}` as MessageKey) : null;
}

/** AC-21: „Wystawianie faktur: ręczne” albo „…: automatyczne w inFakt od <data>” (Europe/Warsaw). */
export function modeText(
  enabledAt: string | null,
  text: (key: MessageKey, params?: Record<string, string>) => string,
): string {
  return enabledAt ? text('invoices.modeInfakt', { date: saleDate(enabledAt) }) : text('invoices.modeManual');
}

/** AC-22, §8: link do faktury w inFakt z wzorca `PUBLIC_INFAKT_INVOICE_URL` (`{uuid}`); tylko https. */
export function infaktUrl(template: string | undefined, uuid: string | null): string | null {
  if (!template || !uuid || !template.startsWith('https://') || !template.includes('{uuid}')) return null;
  return template.replaceAll('{uuid}', encodeURIComponent(uuid));
}

/**
 * AC-24 (jak `retry_invoice`): `none` — brak „Ponów”; `plain` — bez zaznaczenia; `optional` — zaznaczenie
 * „Sprawdziłem w inFakt” tworzy fakturę od nowa, bez niego tylko odpytywanie; `required` — bez zaznaczenia zablokowane.
 */
export type RetryMode = 'none' | 'plain' | 'optional' | 'required';

export function retryMode(
  invoice: Pick<AdminInvoice, 'invoice_status' | 'error_code' | 'infakt_invoice_uuid' | 'create_started_at' | 'infakt_task_ref'>,
): RetryMode {
  const { invoice_status: status, error_code: code } = invoice;
  if ((status !== 'failed' && status !== 'needs_review') || code === 'partial_refund') return 'none';
  if (invoice.infakt_invoice_uuid || !invoice.create_started_at) return 'plain';
  if (code === 'infakt_rejected' || code === 'infakt_auth') return 'plain';
  return invoice.infakt_task_ref ? 'optional' : 'required';
}

/** AC-26: „Oznacz jako wystawioną” — `normal` (`manual_todo`), `emergency` (z „Notatką”), `none`. */
export function markMode(status: InvoiceJobStatus): 'normal' | 'emergency' | 'none' {
  if (status === 'manual_todo') return 'normal';
  return ['awaiting_approval', 'needs_review', 'failed', 'ksef_rejected'].includes(status) ? 'emergency' : 'none';
}

/** AC-23, §5: „Zmień dane do faktury” — dane jeszcze nie trafiły do inFakt. */
export function canEditDetails(invoice: Pick<AdminInvoice, 'invoice_status' | 'infakt_invoice_uuid'>): boolean {
  return ['manual_todo', 'awaiting_approval', 'needs_review', 'failed'].includes(invoice.invoice_status) &&
    !invoice.infakt_invoice_uuid;
}

/** SPEC-004 AC-16, SPEC-013 AC-20: zwrot zamówienia z fakturą — ostrzeżenie o korekcie (w inFakt, gdy tam powstała). */
export function refundWarning(
  invoice: Pick<AdminInvoice, 'status' | 'invoice_number' | 'infakt_invoice_uuid'>,
): MessageKey | null {
  if (invoice.status !== 'refunded' && invoice.status !== 'refund_pending') return null;
  if (invoice.infakt_invoice_uuid) return 'invoices.refundedInfakt';
  return invoice.invoice_number ? 'invoices.refunded' : null;
}

/** SPEC-004 AC-12: wzorzec numeru KSeF jak `is_valid_ksef_number` w bazie. */
const KSEF = /^[0-9]{10}-[0-9]{8}-[0-9A-F]{12}-[0-9A-F]{2}$/;

export type MarkCheck =
  | { ok: true; invoiceNumber: string; ksefNumber: string | null; note: string | null }
  | { ok: false; field: 'number' | 'ksef' | 'note'; error: MessageKey };

/**
 * SPEC-004 AC-12: „Numer faktury”* 1–50 znaków, „Numer KSeF” opcjonalny (wzorzec, do 50 znaków);
 * SPEC-013 AC-26: w trybie awaryjnym (`note` ≠ `null`) „Notatka”* 3–300 znaków.
 */
export function checkMark(invoiceNumber: string, ksefNumber: string, note: string | null = null): MarkCheck {
  const number = invoiceNumber.trim();
  if (number.length < 1 || [...number].length > 50) return { ok: false, field: 'number', error: 'invoices.numberError' };
  const ksef = ksefNumber.trim().toUpperCase();
  if (ksef && (ksef.length > 50 || !KSEF.test(ksef))) return { ok: false, field: 'ksef', error: 'invoices.ksefError' };
  const trimmed = note === null ? null : note.trim();
  if (trimmed !== null && (trimmed.length < 3 || trimmed.length > 300)) {
    return { ok: false, field: 'note', error: 'invoices.noteError' };
  }
  return { ok: true, invoiceNumber: number, ksefNumber: ksef || null, note: trimmed };
}

const ERRORS: Record<string, MessageKey> = {
  invoice_already_issued: 'invoices.errorChanged',
  invoice_not_issued: 'invoices.errorChanged',
  invoice_not_requested: 'invoices.errorChanged',
  invoice_invalid_state: 'invoices.errorChanged',
  invoice_job_not_found: 'invoices.errorChanged',
  invoicing_already_enabled: 'invoices.errorChanged',
  invoice_locked: 'invoices.errorLocked',
  invoice_retry_unconfirmed: 'invoices.retryUnconfirmed',
  order_not_paid: 'invoices.errorNotPaid',
  order_refunded: 'invoices.errorNotPaid',
  invalid_invoice_number: 'invoices.numberError',
  invalid_ksef_number: 'invoices.ksefError',
  invalid_note: 'invoices.noteError',
  invalid_nip: 'invoice.invalidDetails',
  invalid_company_name: 'invoice.invalidDetails',
  invalid_company_address: 'invoice.invalidDetails',
};

/** Błąd funkcji panelu (`mark_invoice_issued`, `retry_invoice`, `approve_invoice`, …) → komunikat. */
export function invoiceErrorKey(message: string | null | undefined): MessageKey {
  return ERRORS[message ?? ''] ?? 'invoices.errorGeneric';
}

/**
 * AC-28: CSV — kolumny SPEC-004 AC-11 + ulica, kod pocztowy, miejscowość, stawka VAT (`invoice_vat_rate()`), stan,
 * numer faktury, numer KSeF; UTF-8 z BOM, separator `;` (polski Excel).
 */
export function invoicesCsv(invoices: readonly AdminInvoice[], text: (key: MessageKey) => string): string {
  const keys: MessageKey[] = [...FIELD_KEYS, 'invoice.street', 'invoice.postalCode', 'invoice.city', 'invoices.vatRate',
    'invoices.state', 'invoices.invoiceNumber', 'invoices.ksefNumber'];
  const rows = invoices.map((invoice) => [
    ...invoiceValues(invoice, text),
    invoice.invoice_street ?? '',
    invoice.invoice_postal_code ?? '',
    invoice.invoice_city ?? '',
    `${invoice.vat_rate}%`,
    text(statusKey(invoice.invoice_status)),
    invoice.invoice_number ?? '',
    invoice.ksef_number ?? '',
  ]);
  return '﻿' + [keys.map(text), ...rows].map((row) => row.map(csvCell).join(';')).join('\r\n') + '\r\n';
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** AC-21, AC-28: argumenty `admin_list_invoices` (niepoprawne daty pomijane). */
export function listArgs(tab: InvoiceTab, from: string, to: string): Record<string, string | null> {
  return { p_tab: tab, p_from: DATE.test(from) ? from : null, p_to: DATE.test(to) ? to : null };
}

const FILE_TAB: Record<InvoiceTab, string> = { action: 'do-dzialania', in_progress: 'w-toku', done: 'zakonczone' };

/** Nazwa pliku, np. `faktury-do-dzialania-2026-11-01-2026-11-18.csv`. */
export function invoicesFileName(tab: InvoiceTab, from: string, to: string): string {
  const range = [from, to].filter((date) => DATE.test(date)).join('-');
  return `faktury-${FILE_TAB[tab]}${range ? `-${range}` : ''}.csv`;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** §6, AC-30: `?order=<id>` (link z e-maila) — id zamówienia do rozwinięcia albo `null`. */
export function orderParam(search: string): string | null {
  const id = new URLSearchParams(search).get('order');
  return id && UUID.test(id) ? id.toLowerCase() : null;
}

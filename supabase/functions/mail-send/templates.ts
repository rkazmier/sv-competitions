/**
 * Szablony e-maili `order_paid` (SPEC-012 AC-10), `event_cancelled` (AC-27), `withdrawal_received` i `withdrawal_admin` (AC-48): HTML + wersja tekstowa, kwoty „120,00 zł”, daty „2.01.2027”,
 * godziny w Europe/Warsaw. Wartości z bazy w HTML zawsze escapowane.
 */
import { pl, t } from './i18n.ts';

/** Wiersz `mail_outbox_claim` (dane zamówienia i adres konta w chwili wysyłki). */
export interface OutboxRow {
  id: string;
  kind: string;
  attempts: number;
  order_id: string;
  order_number: string;
  item_name: string;
  amount: number;
  paid_at: string | null;
  terms_version: string | null;
  early_performance_consent_at: string | null;
  pass_kind: string | null;
  expires_on: string | null;
  event_starts_on: string | null;
  event_ends_on: string | null;
  email: string | null;
  /** SPEC-012 AC-27 (`event_cancelled`): metoda płatności, kwota zwrotu, nazwa i powód odwołania wydarzenia. */
  payment_method?: string | null;
  refund_amount?: number | null;
  event_name?: string | null;
  cancel_reason?: string | null;
  /** SPEC-012 AC-48 (`withdrawal_*`): dzień odstąpienia, data oświadczenia, uwagi klienta (tylko `withdrawal_received`). */
  withdrawal_on?: string | null;
  withdrawal_submitted_at?: string | null;
  withdrawal_comment?: string | null;
  /** SPEC-013 AC-30 (`invoice_alert`): stan i kod błędu zadania faktury, adresy kont z rolą admin. */
  invoice_status?: string | null;
  invoice_error_code?: string | null;
  admin_emails?: string[] | null;
  /** SPEC-018 (ADR-0013): cel wejściówki — `event` / `competition`; `null` — produkt. */
  entry_kind?: 'event' | 'competition' | null;
}

export interface Content {
  subject: string;
  text: string;
  html: string;
}

const NBSP = ' ';
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Grosze → „120,00 zł” (jak `formatPrice` w web/src/lib/products.ts). */
export function formatPrice(grosze: number): string {
  const number = new Intl.NumberFormat('pl-PL', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${number.format(grosze / 100)}${NBSP}zł`;
}

function dateParts(value: string): [string, string, string] {
  const match = ISO_DATE.exec(value);
  if (!match) throw new RangeError('Nieprawidłowa data');
  return [String(Number(match[3])), match[2], match[1]];
}

/** `2027-01-02` → „2.01.2027”. */
export function formatDay(value: string): string {
  return dateParts(value).join('.');
}

/** Dni wydarzenia: „14.03.2027”, „14–15.03.2027”, „31.03–1.04.2027”, „31.12.2027–1.01.2028”. */
export function formatDayRange(start: string, end: string | null): string {
  if (!end || end === start) return formatDay(start);
  const [d1, m1, y1] = dateParts(start);
  const [d2, m2, y2] = dateParts(end);
  if (y1 !== y2) return `${d1}.${m1}.${y1}–${d2}.${m2}.${y2}`;
  if (m1 !== m2) return `${d1}.${m1}–${d2}.${m2}.${y2}`;
  return `${d1}–${d2}.${m2}.${y2}`;
}

const warsawParts = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Warsaw',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** `timestamptz` → „2.01.2027 14:05” (Europe/Warsaw, jak `shortDateTime` w web/src/lib/offer.ts). */
export function formatDateTime(value: string): string {
  const part = Object.fromEntries(warsawParts.formatToParts(new Date(value)).map((p) => [p.type, p.value]));
  return `${Number(part.day)}.${part.month}.${part.year} ${part.hour}:${part.minute}`;
}

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/** Nazwa załącznika i ścieżka PDF wersji regulaminu (web/public/regulamin-sprzedazy/). */
export function termsPdfName(version: string): string {
  return `regulamin-sprzedazy-${version}.pdf`;
}

/** AC-10: treść potwierdzenia opłaconego zamówienia. `siteUrl` bez końcowego `/`. */
export function orderPaidEmail(row: OutboxRow, siteUrl: string): Content {
  const number = row.order_number;
  // SPEC-018 AC-17: wejściówka na zawody — „Ważna w dniach zawodów”.
  const ticketDays = row.entry_kind === 'competition' ? 'email.orderPaid.competitionDays' : 'email.orderPaid.ticketDays';
  const validity = row.pass_kind === 'event_ticket' && row.event_starts_on
    ? t(ticketDays, { dates: formatDayRange(row.event_starts_on, row.event_ends_on) })
    : row.expires_on
    ? t('email.orderPaid.validUntil', { date: formatDay(row.expires_on) })
    : null;
  const details = [
    t('email.orderPaid.number', { number }),
    t('email.orderPaid.item', { item: row.item_name }),
    t('email.orderPaid.amount', { amount: formatPrice(row.amount) }),
    ...(row.paid_at ? [t('email.orderPaid.paidAt', { date: formatDateTime(row.paid_at) })] : []),
    ...(validity ? [validity] : []),
  ];
  const consent = row.early_performance_consent_at
    ? [t('email.orderPaid.consentHeading', { date: formatDateTime(row.early_performance_consent_at) }),
      `„${t('email.orderPaid.consent')}”`]
    : null;
  const terms = t('email.orderPaid.terms', { date: formatDay(row.terms_version ?? '') });
  const accountUrl = `${siteUrl}/konto/`;
  const heading = t('email.orderPaid.heading', { number });
  const intro = t('email.orderPaid.intro');
  const footer = t('email.orderPaid.footer');

  const text = [
    heading,
    '',
    intro,
    '',
    ...details,
    ...(consent ? ['', ...consent] : []),
    '',
    terms,
    '',
    t('email.orderPaid.account', { url: accountUrl }),
    '',
    '-- ',
    footer,
    '',
  ].join('\r\n');

  const e = escapeHtml;
  const link = `<a href="${e(accountUrl)}">${e(accountUrl)}</a>`;
  const html = [
    '<!doctype html>',
    '<html lang="pl"><head><meta charset="utf-8"><title>' + e(heading) + '</title></head>',
    '<body style="font-family:Arial,Helvetica,sans-serif;color:#1a1a1a;line-height:1.5">',
    `<h1 style="font-size:20px">${e(heading)}</h1>`,
    `<p>${e(intro)}</p>`,
    `<ul>${details.map((line) => `<li>${e(line)}</li>`).join('')}</ul>`,
    ...(consent ? [`<p>${e(consent[0])}<br>${e(consent[1])}</p>`] : []),
    `<p>${e(terms)}</p>`,
    `<p>${e(t('email.orderPaid.account', { url: '' }))}${link}</p>`,
    `<p style="color:#555">${e(footer)}</p>`,
    '</body></html>',
  ].join('\r\n');

  return { subject: t('email.orderPaid.subject', { number }), text, html };
}

/**
 * AC-27: e-mail o odwołaniu wydarzenia — treść zależy od metody płatności; stopka z numerem zamówienia.
 * SPEC-018 AC-28: wejściówka na zawody (`entry_kind = 'competition'`) — temat, nagłówek i pierwsze zdanie o zawodach.
 */
export function eventCancelledEmail(row: OutboxRow): Content {
  const name = row.event_name ?? row.item_name;
  const dates = row.event_starts_on ? formatDayRange(row.event_starts_on, row.event_ends_on) : '';
  const amount = formatPrice(row.refund_amount ?? row.amount);
  const entry = row.entry_kind === 'competition' ? 'competitionCancelled' : 'eventCancelled';
  const intro = t(`email.${entry}.intro`, { name, dates, reason: row.cancel_reason ?? '' });
  const refund = row.payment_method === 'tpay'
    ? t('email.eventCancelled.refundOnline', { amount })
    : row.payment_method === 'on_site'
    ? t('email.eventCancelled.refundOnSite', { amount })
    : t('email.eventCancelled.gift');
  const heading = t(`email.${entry}.heading`);
  const footer = t('email.eventCancelled.footer', { number: row.order_number });

  const text = [heading, '', intro, '', refund, '', '-- ', footer, ''].join('\r\n');
  const e = escapeHtml;
  const html = [
    '<!doctype html>',
    '<html lang="pl"><head><meta charset="utf-8"><title>' + e(heading) + '</title></head>',
    '<body style="font-family:Arial,Helvetica,sans-serif;color:#1a1a1a;line-height:1.5">',
    `<h1 style="font-size:20px">${e(heading)}</h1>`,
    `<p>${e(intro)}</p>`,
    `<p>${e(refund)}</p>`,
    `<p style="color:#555">${e(footer)}</p>`,
    '</body></html>',
  ].join('\r\n');

  return { subject: t(`email.${entry}.subject`, { name }), text, html };
}

function simpleHtml(heading: string, paragraphs: readonly string[], footer: string, link?: { before: string; url: string }): string {
  const e = escapeHtml;
  return [
    '<!doctype html>',
    '<html lang="pl"><head><meta charset="utf-8"><title>' + e(heading) + '</title></head>',
    '<body style="font-family:Arial,Helvetica,sans-serif;color:#1a1a1a;line-height:1.5">',
    `<h1 style="font-size:20px">${e(heading)}</h1>`,
    ...paragraphs.map((p) => `<p>${e(p)}</p>`),
    ...(link ? [`<p>${e(link.before)}<a href="${e(link.url)}">${e(link.url)}</a></p>`] : []),
    `<p style="color:#555">${e(footer)}</p>`,
    '</body></html>',
  ].join('\r\n');
}

/** Dzień w Europe/Warsaw z `timestamptz` (`2027-01-05`). */
function warsawDay(value: string): string {
  const part = Object.fromEntries(warsawParts.formatToParts(new Date(value)).map((p) => [p.type, p.value]));
  return `${part.year}-${part.month}-${part.day}`;
}

/** `2027-01-05` + n dni → `2027-01-19`. */
function addDays(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** AC-48: potwierdzenie dla klienta — treść oświadczenia, data, uwagi i kwota zwrotu. */
export function withdrawalReceivedEmail(row: OutboxRow): Content {
  const number = row.order_number;
  const lines = [
    `„${t('email.withdrawalReceived.statement', {
      item: row.item_name,
      number,
      date: row.paid_at ? formatDay(warsawDay(row.paid_at)) : '',
    })}”`,
    ...(row.withdrawal_submitted_at ? [t('email.withdrawalReceived.submittedAt', { date: formatDateTime(row.withdrawal_submitted_at) })] : []),
    ...(row.withdrawal_comment ? [t('email.withdrawalReceived.comment', { comment: row.withdrawal_comment })] : []),
    t('email.withdrawalReceived.passCancelled'),
    t('email.withdrawalReceived.refund', { amount: formatPrice(row.refund_amount ?? row.amount) }),
  ];
  const heading = t('email.withdrawalReceived.heading');
  const footer = t('email.withdrawalReceived.footer', { number });
  const text = [heading, '', ...lines.flatMap((line) => [line, '']), '-- ', footer, ''].join('\r\n');
  return { subject: t('email.withdrawalReceived.subject', { number }), text, html: simpleHtml(heading, lines, footer) };
}

/** SPEC-013 §6: opis kodu błędu; `infakt_http_5xx` jak `create_uncertain`; nieznany kod → null. */
export function invoiceErrorText(code: string | null | undefined): string | null {
  if (!code) return null;
  if (/^infakt_http_5\d\d$/.test(code)) return t('email.invoiceError.create_uncertain');
  const known = pl.email.invoiceError as Record<string, string>;
  return Object.hasOwn(known, code) ? known[code] : null;
}

/** SPEC-013 AC-30: faktura wymaga działania — numer zamówienia, stan po polsku, opis błędu, link do panelu; bez danych firmy. */
export function invoiceAlertEmail(row: OutboxRow, siteUrl: string): Content {
  const number = row.order_number;
  const statuses = pl.email.invoiceStatus as Record<string, string>;
  const status = row.invoice_status && Object.hasOwn(statuses, row.invoice_status) ? statuses[row.invoice_status] : row.invoice_status ?? '';
  const url = `${siteUrl}/panel/faktury/?order=${encodeURIComponent(row.order_id)}`;
  const error = invoiceErrorText(row.invoice_error_code);
  const lines = [
    t('email.invoiceAlert.intro', { number }),
    t('email.invoiceAlert.status', { status }),
    ...(error
      ? [t('email.invoiceAlert.error', { error })]
      : row.invoice_error_code && row.invoice_error_code !== row.invoice_status
        ? [t('email.invoiceAlert.errorCode', { code: row.invoice_error_code })]
        : []),
  ];
  const subject = t('email.invoiceAlert.subject', { number });
  const footer = t('email.senderName');
  const text = [...lines.flatMap((line) => [line, '']), t('email.invoiceAlert.link', { url }), '', '-- ', footer, ''].join('\r\n');
  return { subject, text, html: simpleHtml(subject, lines, footer, { before: t('email.invoiceAlert.link', { url: '' }), url }) };
}

/** AC-48, §9: powiadomienie sprzedawcy — numer zamówienia, kwota, termin zwrotu i link do panelu, bez danych osoby. */
export function withdrawalAdminEmail(row: OutboxRow, siteUrl: string): Content {
  const number = row.order_number;
  const submitted = row.withdrawal_submitted_at ? warsawDay(row.withdrawal_submitted_at) : row.withdrawal_on;
  const url = `${siteUrl}/panel/zamowienia/?numer=${encodeURIComponent(number)}`;
  const lines = [
    t('email.withdrawalAdmin.intro', { number }),
    t('email.withdrawalAdmin.refund', {
      amount: formatPrice(row.refund_amount ?? row.amount),
      date: submitted ? formatDay(addDays(submitted, 14)) : '',
    }),
  ];
  const subject = t('email.withdrawalAdmin.subject', { number });
  const footer = t('email.senderName');
  const text = [...lines.flatMap((line) => [line, '']), t('email.withdrawalAdmin.link', { url }), '', '-- ', footer, ''].join('\r\n');
  return { subject, text, html: simpleHtml(subject, lines, footer, { before: t('email.withdrawalAdmin.link', { url: '' }), url }) };
}

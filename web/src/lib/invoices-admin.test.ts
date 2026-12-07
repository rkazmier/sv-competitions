import { describe, expect, it } from 'vitest';
import { t } from '../i18n';
import {
  ACTION_STATES,
  FIELD_KEYS,
  canEditDetails,
  checkMark,
  errorCodeKey,
  infaktUrl,
  invoiceErrorKey,
  invoiceValues,
  invoicesCsv,
  invoicesFileName,
  listArgs,
  markMode,
  modeText,
  orderParam,
  refundWarning,
  retryMode,
  saleDate,
  statusKey,
  type AdminInvoice,
  type InvoiceJobStatus,
} from './invoices-admin';

const invoice = (fields: Partial<AdminInvoice> = {}): AdminInvoice => ({
  id: '00000000-0000-0000-0000-0000000000d1',
  order_number: 'SV-2026-000123',
  paid_at: '2026-11-10T23:30:00Z',
  item_name: 'Karnet 10 wejść',
  amount: 12000,
  payment_method: 'tpay',
  on_site_method: null,
  status: 'paid',
  invoice_nip: '5260250274',
  invoice_company_name: 'Firma "Test" sp. z o.o.',
  invoice_company_address: 'ul. Prosta 1, 00-001 Warszawa',
  invoice_data_source: 'vat_whitelist',
  invoice_number: null,
  ksef_number: null,
  invoice_issued_at: null,
  issued_by_name: null,
  invoice_street: 'ul. Prosta 1',
  invoice_postal_code: '00-001',
  invoice_city: 'Warszawa',
  invoice_status: 'manual_todo',
  invoice_updated_at: '2026-11-11T08:00:00Z',
  attempts: 0,
  error_code: null,
  error_message: null,
  create_started_at: null,
  infakt_task_ref: null,
  infakt_invoice_uuid: null,
  manual_note: null,
  vat_rate: '23',
  ...fields,
});

const text = (key: Parameters<typeof t>[0], params?: Record<string, string>) => t(key, params);

describe('AC-21: tryb, zakładki, licznik w menu', () => {
  it('tryb ręczny albo automatyczny od daty włączenia (Europe/Warsaw)', () => {
    expect(modeText(null, text)).toBe('Wystawianie faktur: ręczne');
    expect(modeText('2026-12-11T23:30:00Z', text)).toBe('Wystawianie faktur: automatyczne w inFakt od 12.12.2026');
  });

  it('„Do działania” (i licznik „Faktury (n)”) = stany wymagające działania admina', () => {
    expect([...ACTION_STATES].sort()).toEqual(['awaiting_approval', 'failed', 'ksef_rejected', 'manual_todo', 'needs_review']);
    expect(t('panel.menu.invoicesCount', { count: 3 })).toBe('do działania: 3');
  });

  it('argumenty `admin_list_invoices` i nazwa pliku zakładki', () => {
    expect(listArgs('in_progress', '2026-11-01', 'x')).toEqual({ p_tab: 'in_progress', p_from: '2026-11-01', p_to: null });
    expect(invoicesFileName('action', '2026-11-01', '2026-11-18')).toBe('faktury-do-dzialania-2026-11-01-2026-11-18.csv');
    expect(invoicesFileName('in_progress', '', '')).toBe('faktury-w-toku.csv');
    expect(invoicesFileName('done', '', '')).toBe('faktury-zakonczone.csv');
  });

  it('§6: `?order=<id>` rozwija pozycję (tylko uuid)', () => {
    expect(orderParam('?order=00000000-0000-0000-0000-0000000000D1')).toBe('00000000-0000-0000-0000-0000000000d1');
    expect(orderParam('?order=x')).toBeNull();
    expect(orderParam('')).toBeNull();
  });
});

describe('AC-22: stany i opisy błędów po polsku, link do inFakt', () => {
  it('każdy stan ma tekst z §6', () => {
    const states: InvoiceJobStatus[] = ['manual_todo', 'awaiting_approval', 'queued', 'creating', 'issued', 'ksef_pending',
      'ksef_accepted', 'ksef_rejected', 'needs_review', 'failed', 'issued_manually', 'cancelled'];
    for (const state of states) expect(t(statusKey(state))).toBeTruthy();
    expect(t(statusKey('awaiting_approval'))).toBe('Do zatwierdzenia — dane niezweryfikowane');
    expect(t(statusKey('cancelled'))).toBe('Anulowana — zwrot przed wystawieniem');
  });

  it('kody błędów: `infakt_http_5xx` jak `create_uncertain`, nieznany kod — bez opisu', () => {
    expect(errorCodeKey('infakt_http_503')).toBe('invoices.error_create_uncertain');
    expect(t(errorCodeKey('infakt_auth')!)).toBe('Klucz API inFakt jest nieprawidłowy albo nie ma uprawnień.');
    expect(t(errorCodeKey('transient')!)).toBe('Chwilowy błąd inFakt — kolejna próba automatycznie.');
    expect(errorCodeKey('infakt_http_404')).toBeNull();
    expect(errorCodeKey(null)).toBeNull();
  });

  it('„Otwórz w inFakt” tylko z uuid i wzorcem https z `{uuid}`', () => {
    expect(infaktUrl('https://app.infakt.pl/faktury/{uuid}', 'a b')).toBe('https://app.infakt.pl/faktury/a%20b');
    expect(infaktUrl(undefined, 'u')).toBeNull();
    expect(infaktUrl('https://app.infakt.pl/', 'u')).toBeNull();
    expect(infaktUrl('javascript:{uuid}', 'u')).toBeNull();
    expect(infaktUrl('https://app.infakt.pl/{uuid}', null)).toBeNull();
  });

  it('SPEC-004 AC-11: dane do skopiowania (numer zamówienia = order_number)', () => {
    expect(FIELD_KEYS.map((key) => t(key))).toEqual([
      'NIP', 'Nazwa nabywcy', 'Adres', 'Nazwa pozycji', 'Kwota brutto', 'Data sprzedaży', 'Sposób zapłaty', 'Numer zamówienia',
    ]);
    expect(invoiceValues(invoice({ payment_method: 'on_site', on_site_method: 'terminal' }), (key) => t(key))).toEqual([
      '5260250274', 'Firma "Test" sp. z o.o.', 'ul. Prosta 1, 00-001 Warszawa', 'Karnet 10 wejść', '120,00', '11.11.2026',
      'karta — terminal', 'SV-2026-000123',
    ]);
    expect(saleDate('2026-06-30T22:30:00Z')).toBe('01.07.2026');
  });

  it('AC-20: zwrot — korekta w inFakt, gdy faktura tam powstała', () => {
    expect(refundWarning(invoice({ status: 'refunded', infakt_invoice_uuid: 'u' }))).toBe('invoices.refundedInfakt');
    expect(t('invoices.refundedInfakt')).toBe('Zwrot — wystaw korektę w inFakt (automatycznie w etapie 3).');
    expect(refundWarning(invoice({ status: 'refund_pending', invoice_number: 'FV 1' }))).toBe('invoices.refunded');
    expect(refundWarning(invoice({ status: 'refunded' }))).toBeNull();
    expect(refundWarning(invoice({ invoice_number: 'FV 1' }))).toBeNull();
  });
});

describe('AC-23…AC-27: dostępne akcje', () => {
  it('AC-23: „Zmień dane do faktury” tylko przed wysłaniem do inFakt', () => {
    expect(canEditDetails(invoice({ invoice_status: 'awaiting_approval' }))).toBe(true);
    expect(canEditDetails(invoice({ invoice_status: 'needs_review', infakt_invoice_uuid: 'u' }))).toBe(false);
    expect(canEditDetails(invoice({ invoice_status: 'ksef_rejected' }))).toBe(false);
  });

  it('AC-24: „Ponów” — zaznaczenie „Sprawdziłem w inFakt” przy niepewnym tworzeniu', () => {
    const started = '2026-11-11T08:00:00Z';
    expect(retryMode(invoice({ invoice_status: 'queued' }))).toBe('none');
    expect(retryMode(invoice({ invoice_status: 'needs_review', error_code: 'partial_refund' }))).toBe('none');
    expect(retryMode(invoice({ invoice_status: 'failed', infakt_invoice_uuid: 'u', create_started_at: started }))).toBe('plain');
    expect(retryMode(invoice({ invoice_status: 'failed' }))).toBe('plain');
    expect(retryMode(invoice({ invoice_status: 'needs_review', error_code: 'infakt_rejected', create_started_at: started })))
      .toBe('plain');
    expect(retryMode(invoice({ invoice_status: 'failed', create_started_at: started, infakt_task_ref: 't' }))).toBe('optional');
    expect(retryMode(invoice({ invoice_status: 'needs_review', error_code: 'create_uncertain', create_started_at: started })))
      .toBe('required');
    expect(t('invoices.retryConfirm', { number: 'SV-2026-000123' }))
      .toBe('Sprawdziłem w inFakt — nie ma faktury z uwagą „Zamówienie SV-2026-000123”.');
    expect(invoiceErrorKey('invoice_retry_unconfirmed')).toBe('invoices.retryUnconfirmed');
  });

  it('AC-25: „Wyślij ponownie do KSeF” — tekst przycisku', () => {
    expect(t('invoices.resendKsef')).toBe('Wyślij ponownie do KSeF');
  });

  it('AC-26: „Oznacz jako wystawioną” — zwykłe w `manual_todo`, awaryjne z notatką w stanach błędu', () => {
    expect(markMode('manual_todo')).toBe('normal');
    for (const state of ['awaiting_approval', 'needs_review', 'failed', 'ksef_rejected'] as const) {
      expect(markMode(state)).toBe('emergency');
    }
    expect(markMode('ksef_pending')).toBe('none');
    expect(checkMark('FV 1', '', ' Awaria API ')).toEqual({ ok: true, invoiceNumber: 'FV 1', ksefNumber: null, note: 'Awaria API' });
    expect(checkMark('FV 1', '', 'ab')).toMatchObject({ ok: false, field: 'note' });
    expect(checkMark('FV 1', '', 'x'.repeat(301))).toMatchObject({ ok: false, field: 'note' });
    expect(invoiceErrorKey('invalid_note')).toBe('invoices.noteError');
  });

  it('SPEC-004 AC-12: numer faktury i numer KSeF', () => {
    expect(checkMark('  FV 1/11/2026 ', '')).toEqual({ ok: true, invoiceNumber: 'FV 1/11/2026', ksefNumber: null, note: null });
    expect(checkMark('   ', '')).toMatchObject({ ok: false, field: 'number' });
    expect(checkMark('FV 1', '5260250274-20261118-0100a0b1c2d3-e4')).toMatchObject({
      ok: true,
      ksefNumber: '5260250274-20261118-0100A0B1C2D3-E4',
    });
    expect(checkMark('FV 1', '5260250274-2026111-0100A0B1C2D3-E4')).toMatchObject({ ok: false, field: 'ksef' });
  });

  it('AC-27, AC-29: błędy bazy → komunikaty', () => {
    expect(invoiceErrorKey('invoice_not_issued')).toBe('invoices.errorChanged');
    expect(invoiceErrorKey('invoicing_already_enabled')).toBe('invoices.errorChanged');
    expect(invoiceErrorKey('invoice_locked')).toBe('invoices.errorLocked');
    expect(invoiceErrorKey(null)).toBe('invoices.errorGeneric');
  });

  it('AC-29: treść okna potwierdzenia', () => {
    expect(t('invoices.enableConfirm')).toBe('Od teraz faktury do nowych opłaconych zamówień wystawia inFakt. Zamówienia, które ' +
      'już czekają, zostają do wystawienia ręcznie. Tej zmiany nie cofniesz w panelu.');
  });
});

describe('AC-28: eksport CSV', () => {
  it('kolumny SPEC-004 AC-11 + ulica, kod, miejscowość, stawka VAT, stan, numery; BOM, „;”, cudzysłowy', () => {
    const csv = invoicesCsv([invoice({
      invoice_status: 'ksef_accepted', invoice_number: 'FV 1/11/2026', ksef_number: '5260250274-20261118-0100A0B1C2D3-E4',
    })], (key) => t(key));
    expect(csv.startsWith('﻿"NIP";"Nazwa nabywcy";')).toBe(true);
    const [header, row] = csv.slice(1).trim().split('\r\n');
    expect(header!.endsWith('"Numer zamówienia";"Ulica i numer";"Kod pocztowy";"Miejscowość";"Stawka VAT";"Stan";' +
      '"Numer faktury";"Numer KSeF"')).toBe(true);
    expect(row).toBe(
      '"5260250274";"Firma ""Test"" sp. z o.o.";"ul. Prosta 1, 00-001 Warszawa";"Karnet 10 wejść";"120,00";"11.11.2026";' +
        '"przelew/płatność online — Tpay";"SV-2026-000123";"ul. Prosta 1";"00-001";"Warszawa";"23%";"Przyjęta w KSeF";' +
        '"FV 1/11/2026";"5260250274-20261118-0100A0B1C2D3-E4"',
    );
  });
});

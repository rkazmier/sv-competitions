import { describe, expect, it } from 'vitest';
import { t } from '../i18n';
import {
  checkNip,
  detailsFrom,
  hasAddressParts,
  invoiceArgs,
  invoiceStatus,
  isValidNip,
  lookupView,
  manualPrefill,
  normalizeNip,
  normalizePostalCode,
  validateManual,
} from './invoice';

const NOW = new Date('2026-11-18T10:00:00.000Z');

describe('SPEC-004: NIP', () => {
  it('AC-2: normalizacja — myślniki, spacje, prefiks PL', () => {
    expect(normalizeNip('PL 526-025-09-95')).toBe('5260250995');
    expect(normalizeNip('pl5260250995')).toBe('5260250995');
    expect(normalizeNip('526 025 09 95')).toBe('5260250995');
  });

  it('AC-2: suma kontrolna', () => {
    expect(isValidNip('5260250995')).toBe(true);
    expect(isValidNip('5260250996')).toBe(false);
    expect(isValidNip('526025099')).toBe(false);
    // reszta 10 — NIP nieprawidłowy
    expect(isValidNip('1234567890')).toBe(false);
  });

  it('AC-2: błędny NIP → „Nieprawidłowy NIP.”', () => {
    expect(checkNip('PL 526-025-09-95')).toEqual({ ok: true, nip: '5260250995' });
    const wrong = checkNip('526-025-09-96');
    expect(wrong.ok).toBe(false);
    if (!wrong.ok) expect(t(wrong.error)).toBe('Nieprawidłowy NIP.');
    expect(checkNip('')).toEqual({ ok: false, error: 'invoice.invalidNip' });
  });

  it('§7: NIP zagraniczny → komunikat o kontakcie ze strzelnicą', () => {
    expect(checkNip('DE123456789')).toEqual({ ok: false, error: 'invoice.foreignNip' });
    expect(t('invoice.foreignNip')).toBe('Faktury dla firm zagranicznych — skontaktuj się ze strzelnicą.');
  });
});

const FOUND = {
  found: true,
  name: ' Firma ',
  address: 'ul. Prosta 1, 00-001 Warszawa',
  street: 'ul. Prosta 1',
  postal_code: '00-001',
  city: 'Warszawa',
  source: 'regon',
} as const;

describe('SPEC-004 / SPEC-013: wynik company-lookup', () => {
  it('SPEC-013 AC-6: firma znaleziona — nazwa, części adresu, adres złożony w jednej linii, źródło i data pobrania', () => {
    expect(lookupView('5260250995', FOUND, null, NOW)).toEqual({
      kind: 'found',
      details: {
        nip: '5260250995',
        company_name: 'Firma',
        company_address: 'ul. Prosta 1, 00-001 Warszawa',
        street: 'ul. Prosta 1',
        postal_code: '00-001',
        city: 'Warszawa',
        data_source: 'regon',
        fetched_at: NOW.toISOString(),
      },
    });
  });

  it('SPEC-013 AC-7: adresu nie da się rozdzielić → wpis ręczny z tym, co się udało, i komunikatem', () => {
    const unsplit = { ...FOUND, address: 'UL. PROSTA 1 WARSZAWA', street: null, postal_code: null, city: null };
    expect(lookupView('5260250995', unsplit, null, NOW)).toEqual({
      kind: 'manual',
      prefill: { name: 'Firma', street: 'UL. PROSTA 1 WARSZAWA', postal_code: '', city: '' },
    });
    // REGON bez kodu pocztowego — ulica i miejscowość zostają, kod do uzupełnienia.
    expect(lookupView('5260250995', { ...FOUND, postal_code: null }, null, NOW)).toEqual({
      kind: 'manual',
      prefill: { name: 'Firma', street: 'ul. Prosta 1', postal_code: '', city: 'Warszawa' },
    });
    expect(t('invoice.addressIncomplete')).toBe('Uzupełnij adres firmy: ulicę, kod pocztowy i miejscowość.');
  });

  it('SPEC-013 AC-9: zapisane dane bez części adresu — stary adres w „Ulica i numer”', () => {
    expect(hasAddressParts({ street: null, postal_code: null, city: null })).toBe(false);
    expect(hasAddressParts({ street: 'ul. Prosta 1', postal_code: '00-001', city: 'Warszawa' })).toBe(true);
    expect(manualPrefill('Firma', { street: null, postal_code: null, city: null }, 'ul. Prosta 1, Warszawa')).toEqual({
      name: 'Firma',
      street: 'ul. Prosta 1, Warszawa',
      postal_code: '',
      city: '',
    });
  });

  it('AC-4: brak w rejestrach, brak odpowiedzi, limit zapytań → pusty wpis ręczny', () => {
    const manual = { kind: 'manual', prefill: null };
    expect(lookupView('5260250995', { found: false, name: null, address: null, source: null }, null, NOW)).toEqual(manual);
    expect(lookupView('5260250995', null, null, NOW)).toEqual(manual);
    expect(lookupView('5260250995', null, 'rate_limited', NOW)).toEqual(manual);
    expect(lookupView('5260250995', null, 'lookup_failed', NOW)).toEqual(manual);
    expect(t('invoice.notFound')).toBe('Nie znaleźliśmy firmy w rejestrze. Wpisz dane ręcznie.');
  });

  it('AC-2: odmowa company-lookup (invalid_nip, foreign_nip) → komunikat przy NIP', () => {
    expect(lookupView('1', null, 'invalid_nip', NOW)).toEqual({ kind: 'error', message: 'invoice.invalidNip' });
    expect(lookupView('1', null, 'foreign_nip', NOW)).toEqual({ kind: 'error', message: 'invoice.foreignNip' });
  });

  it('SPEC-013 AC-8: Nazwa 2–250, Ulica i numer 2–200, Kod pocztowy 00-000, Miejscowość 2–100 (po trim)', () => {
    expect(validateManual({ name: 'AB', street: 'A1', postal_code: '00-001', city: 'Ło' })).toEqual({
      name: true,
      street: true,
      postal_code: true,
      city: true,
    });
    expect(validateManual({ name: ' A ', street: ' 1 ', postal_code: '0001', city: 'X' })).toEqual({
      name: false,
      street: false,
      postal_code: false,
      city: false,
    });
    expect(validateManual({ name: 'x'.repeat(251), street: 'x'.repeat(201), postal_code: '00-0011', city: 'x'.repeat(101) }))
      .toEqual({ name: false, street: false, postal_code: false, city: false });
    expect(t('invoice.postalCodeError')).toBe('Kod pocztowy w formacie 00-000.');
  });

  it('SPEC-013 AC-8: wpisane 00000 → 00-000; adres złożony z części', () => {
    expect(normalizePostalCode(' 80387 ')).toBe('80-387');
    expect(normalizePostalCode('80-387')).toBe('80-387');
    expect(normalizePostalCode('8038')).toBe('8038');
    expect(validateManual({ name: 'AB', street: 'A1', postal_code: '80387', city: 'Ło' }).postal_code).toBe(true);
    expect(detailsFrom('5260250995', { name: ' Firma ', street: ' ul. Lęborska 22E/39 ', postal_code: '80387', city: ' Gdańsk ' }))
      .toEqual({
        nip: '5260250995',
        company_name: 'Firma',
        company_address: 'ul. Lęborska 22E/39, 80-387 Gdańsk',
        street: 'ul. Lęborska 22E/39',
        postal_code: '80-387',
        city: 'Gdańsk',
        data_source: 'manual',
        fetched_at: null,
      });
  });
});

describe('SPEC-004: zapis i status', () => {
  it('AC-5, AC-9, SPEC-013 AC-8: argumenty set_order_invoice_details — adres w częściach', () => {
    const details = detailsFrom('5260250995', { name: 'Firma', street: 'ul. Prosta 1', postal_code: '00-001', city: 'Warszawa' });
    expect(invoiceArgs('order-1', details, false)).toEqual({
      p_order_id: 'order-1',
      p_nip: '5260250995',
      p_company_name: 'Firma',
      p_street: 'ul. Prosta 1',
      p_postal_code: '00-001',
      p_city: 'Warszawa',
      p_data_source: 'manual',
      p_fetched_at: null,
      p_save_billing_details: false,
    });
  });

  it('AC-7, SPEC-013 AC-31: „Faktura: w przygotowaniu” albo „Faktura: <numer>” (bez stanów błędów)', () => {
    expect(invoiceStatus({ invoice_requested: false, invoice_number: null })).toBeNull();
    expect(invoiceStatus({ invoice_requested: true, invoice_number: null })).toEqual({ key: 'invoice.statusPending' });
    expect(t('invoice.statusPending')).toBe('Faktura: w przygotowaniu');
    const issued = invoiceStatus({ invoice_requested: true, invoice_number: 'FV 1/11/2026' });
    expect(issued).toEqual({ key: 'invoice.statusIssued', number: 'FV 1/11/2026' });
    expect(t('invoice.statusIssued', { number: 'FV 1/11/2026' })).toBe('Faktura: FV 1/11/2026');
  });
});

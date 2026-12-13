import { describe, expect, it } from 'vitest';
import { t } from '../i18n';
import { invoiceStatus } from './invoice';
import {
  ORDER_COLUMNS,
  ORDER_STATUS_TEXT,
  PASS_COLUMNS,
  PAYMENT_METHOD_TEXT,
  buyHref,
  competitionDays,
  competitionOrderPath,
  competitionValidity,
  eventOrderPath,
  firstUsedOn,
  idParam,
  orderStatusKey,
  passHistoryState,
  passValidTo,
  paymentView,
  productNotes,
  radioCardLine,
  checkoutLabel,
  sortOrders,
  splitPasses,
  ticketSale,
  type UserOrder,
  type UserPass,
} from './offer';
import { formatPrice, NBSP } from './products';

const ID = '0b7c6f8e-1d2a-4c3b-9e5f-6a7b8c9d0e1f';

const pass = (overrides: Partial<UserPass> = {}): UserPass => ({
  id: ID,
  kind: 'entries',
  status: 'active',
  entries_total: 10,
  entries_left: 7,
  valid_until: null,
  expires_on: '2027-11-17',
  created_at: '2026-11-17T10:00:00Z',
  orders: { item_name: 'Karnet 10 wejść' },
  pass_usages: [],
  ...overrides,
});

describe('/oferta/', () => {
  it('AC-5: cena w formacie „120,00 zł”', () => {
    expect(formatPrice(12000)).toBe(`120,00${NBSP}zł`);
  });

  it('AC-5: informacje — ważność, dni wejścia jednorazowego', () => {
    const texts = (kind: 'entries' | 'single_entry', day_type: 'weekend' | 'weekday' | null = null) =>
      productNotes({ kind, day_type }).map((key) => t(key));
    expect(texts('entries')).toEqual(['Ważny 1 rok od zakupu.']);
    expect(texts('single_entry', 'weekend')).toEqual(['Ważny 1 rok od zakupu.', 'Tylko w soboty i niedziele.']);
    expect(texts('single_entry', 'weekday')).toEqual(['Ważny 1 rok od zakupu.', 'Tylko od poniedziałku do piątku.']);
  });

  it('AC-6: „Kup” bez logowania → /logowanie/?next=/oferta/zamowienie/?product=<id>', () => {
    const href = buyHref(ID, false);
    expect(href).toBe(`/logowanie/?next=${encodeURIComponent(`/oferta/zamowienie/?product=${ID}`)}`);
    expect(new URL(href, 'https://x.test').searchParams.get('next')).toBe(`/oferta/zamowienie/?product=${ID}`);
  });

  it('AC-7: „Kup” po zalogowaniu → podsumowanie zamówienia', () => {
    expect(buyHref(ID, true)).toBe(`/oferta/zamowienie/?product=${ID}`);
  });

  it('SPEC-014 AC-19: radio-karta — opis w jednej linii, bez opisu dni wejścia albo ważność', () => {
    expect(radioCardLine({ kind: 'entries', day_type: null, description: '  Wejścia na dowolną oś. ' })).toBe('Wejścia na dowolną oś.');
    expect(radioCardLine({ kind: 'entries', day_type: null, description: null })).toBe('Ważny 1 rok od zakupu.');
    expect(radioCardLine({ kind: 'single_entry', day_type: 'weekday', description: '' })).toBe('Tylko od poniedziałku do piątku.');
    expect(radioCardLine({ kind: 'single_entry', day_type: 'weekend', description: null })).toBe('Tylko w soboty i niedziele.');
  });

  it('SPEC-014 AC-20: pasek — „Przejdź do płatności · 120,00 zł”', () => {
    expect(checkoutLabel(12000)).toBe(`Przejdź do płatności · 120,00${NBSP}zł`);
    expect(checkoutLabel(123456)).toBe(`Przejdź do płatności · ${formatPrice(123456)}`);
  });

  it('AC-7: identyfikator z adresu — tylko UUID', () => {
    expect(idParam(ID.toUpperCase())).toBe(ID);
    expect(idParam('1 or 1=1')).toBeNull();
    expect(idParam(null)).toBeNull();
  });
});

describe('wejściówki (SPEC-003 US-4)', () => {
  it('AC-17: „Kup wejściówkę” → /oferta/zamowienie/?event=<id>', () => {
    expect(eventOrderPath(ID)).toBe(`/oferta/zamowienie/?event=${ID}`);
  });

  it('AC-18: brak wolnych miejsc → „Wyprzedane”; bez limitu — sprzedaż otwarta', () => {
    expect(ticketSale('2027-06-15', '2027-06-14', 0)).toBe('soldOut');
    expect(ticketSale('2027-06-15', '2027-06-14', 1)).toBe('open');
    expect(ticketSale('2027-06-15', '2027-06-14', null)).toBe('open');
  });

  it('AC-19: sprzedaż do końca ostatniego dnia wydarzenia, potem zamknięta', () => {
    expect(ticketSale('2027-06-15', '2027-06-15', null)).toBe('open');
    expect(ticketSale('2027-06-15', '2027-06-16', null)).toBe('closed');
    expect(ticketSale('2027-06-15', '2027-06-16', 0)).toBe('closed');
    expect(t('calendarCard.salesClosed')).toBe('Sprzedaż zakończona.');
  });
});

describe('/konto/platnosc/', () => {
  it('AC-10: `pending` przez 60 s — czekamy, potem „Sprawdź „Moje konto””', () => {
    expect(paymentView('pending', 0)).toBe('waiting');
    expect(paymentView('pending', 57_000)).toBe('waiting');
    expect(paymentView('pending', 60_000)).toBe('slow');
    expect(t('offer.paymentWaiting')).toBe('Czekamy na potwierdzenie płatności…');
    expect(t('offer.paymentSlow')).toBe('Potwierdzenie może potrwać kilka minut. Sprawdź „Moje konto”.');
  });

  it('AC-10: `paid` — „Płatność przyjęta…”', () => {
    expect(paymentView('paid', 0)).toBe('paid');
    expect(paymentView('paid', 90_000)).toBe('paid');
    expect(t('offer.paymentPaid')).toBe('Płatność przyjęta. Karnet jest aktywny w Twoim koncie.');
  });

  it('AC-10: inny stan (np. anulowane) — bez odświeżania, odsyła do konta', () => {
    expect(paymentView('cancelled', 0)).toBe('slow');
  });
});

describe('/konto/ — karnety', () => {
  const today = '2026-12-01';

  it('AC-12: „Ważny do” — wejściówka: ostatni dzień wydarzenia; pozostałe: expires_on', () => {
    expect(passValidTo(pass())).toBe('2027-11-17');
    expect(passValidTo(pass({ kind: 'event_ticket', valid_until: '2026-12-19' }))).toBe('2026-12-19');
    expect(passValidTo(pass({ kind: 'single_entry' }))).toBe('2027-11-17');
  });

  it('SPEC-018 AC-20: wejściówka na zawody — „Ważna w dniach zawodów”, daty z bazy, po ostatnim dniu w historii', () => {
    const ticket = pass({
      kind: 'event_ticket',
      valid_until: '2027-06-10',
      competition_id: ID,
      competitions: { starts_on: '2027-06-14', ends_on: '2027-06-15' },
      orders: { item_name: 'Wejściówka: Puchar SV' },
    });
    expect(competitionDays(ticket)).toEqual({ starts_on: '2027-06-14', ends_on: '2027-06-15' });
    expect(competitionValidity(competitionDays(ticket)!)).toBe('Ważna w dniach zawodów: 14–15.06.2027.');
    expect(competitionValidity({ starts_on: '2027-06-14', ends_on: null })).toBe('Ważna w dniach zawodów: 14.06.2027.');
    // §7: zmiana terminu — ważność z dat zawodów, nie z kopii `valid_until`.
    expect(passValidTo(ticket)).toBe('2027-06-15');
    expect(splitPasses([ticket], '2027-06-15').active).toEqual([ticket]);
    expect(splitPasses([ticket], '2027-06-16').history).toEqual([ticket]);
    expect(competitionDays(pass({ kind: 'event_ticket', valid_until: '2026-12-19' }))).toBeNull();
    expect(PASS_COLUMNS).toContain('competitions(starts_on, ends_on)');
  });

  it('SPEC-018 AC-12, AC-16: adres podsumowania i teksty wejściówki na zawody', () => {
    expect(competitionOrderPath(ID)).toBe(`/oferta/zamowienie/?competition=${ID}`);
    expect(t('offer.competitionNoWithdrawal')).toBe('Wejściówki na zawody nie podlegają odstąpieniu od umowy.');
    expect(t('offer.ticketUnavailable')).toBe('Ta wejściówka nie jest już dostępna.');
    expect(t('offer.ticketName', { name: 'Puchar SV' })).toBe('Wejściówka: Puchar SV');
  });

  it('AC-12: data pierwszego użycia — najwcześniejsze niecofnięte zużycie', () => {
    expect(firstUsedOn(pass())).toBeNull();
    expect(
      firstUsedOn(
        pass({
          pass_usages: [
            { id: 'u1', used_on: '2026-11-25', created_at: '2026-11-25T09:00:00Z', reverted_at: null },
            { id: 'u2', used_on: '2026-11-20', created_at: '2026-11-20T09:00:00Z', reverted_at: '2026-11-20T12:00:00Z' },
            { id: 'u3', used_on: '2026-11-22', created_at: '2026-11-22T09:00:00Z', reverted_at: null },
          ],
        }),
      ),
    ).toBe('2026-11-22');
  });

  it('AC-12, AC-15: aktywne w „Twoje karnety”; wykorzystane, wygasłe i anulowane w „Historia karnetów”', () => {
    const active = pass({ id: 'a' });
    const single = pass({ id: 'b', kind: 'single_entry', entries_total: null, entries_left: null });
    const usedUp = pass({ id: 'c', status: 'used_up', entries_left: 0 });
    const cancelled = pass({ id: 'd', status: 'cancelled' });
    const expired = pass({ id: 'e', expires_on: '2026-11-30' });
    const ticketOver = pass({ id: 'f', kind: 'event_ticket', valid_until: '2026-11-30' });
    const { active: shown, history } = splitPasses([active, single, usedUp, cancelled, expired, ticketOver], today);
    expect(shown.map((p) => p.id).sort()).toEqual(['a', 'b']);
    expect(history.map((p) => p.id).sort()).toEqual(['c', 'd', 'e', 'f']);
    expect(t(passHistoryState(usedUp))).toBe('Wykorzystany');
    expect(t(passHistoryState(cancelled))).toBe('Anulowany');
    expect(t(passHistoryState(expired))).toBe('Wygasł');
  });

  it('AC-12: karnet ważny jeszcze w ostatnim dniu', () => {
    expect(splitPasses([pass({ expires_on: today })], today).active).toHaveLength(1);
  });

  it('AC-12: teksty — pozostałe wejścia', () => {
    expect(t('offer.entriesLeft', { left: 7, total: 10 })).toBe('Pozostałe wejścia: 7 z 10');
  });

  it('AC-14: „Przedłuż karnet” prowadzi do /oferta/', () => {
    expect(t('offer.renew')).toBe('Przedłuż karnet');
  });
});

describe('/konto/ — historia płatności', () => {
  it('AC-13: od najnowszych; metoda i status po polsku', () => {
    const order = (id: string, created_at: string): UserOrder => ({
      id,
      order_number: 'SV-2026-000001',
      item_name: 'Karnet',
      amount: 12000,
      payment_method: 'tpay',
      status: 'paid',
      created_at,
      invoice_requested: false,
      invoice_number: null,
      terms_version: null,
      early_performance_consent_at: null,
      refund_amount: null,
    });
    expect(
      sortOrders([order('a', '2026-11-01T10:00:00Z'), order('b', '2026-11-03T10:00:00Z'), order('c', '2026-11-02T10:00:00Z')]).map(
        (o) => o.id,
      ),
    ).toEqual(['b', 'c', 'a']);
    expect(Object.values(PAYMENT_METHOD_TEXT).map((key) => t(key))).toEqual(['Online', 'Na miejscu', 'Prezent']);
    expect(Object.values(ORDER_STATUS_TEXT).map((key) => t(key))).toEqual([
      'Opłacone',
      'Oczekuje',
      'Nieopłacone — anulowane',
      'Zwrot w toku',
      'Zwrócone',
    ]);
  });
});

describe('SPEC-010: prezent w /konto/', () => {
  const gift = (fields: Partial<UserOrder> = {}): UserOrder => ({
    id: 'g1',
    order_number: 'SV-2026-000124',
    item_name: 'Karnet 10 wejść',
    amount: 0,
    payment_method: 'gift',
    status: 'paid',
    created_at: '2026-11-21T10:00:00Z',
    invoice_requested: false,
    invoice_number: null,
    terms_version: null,
    early_performance_consent_at: null,
    refund_amount: null,
    ...fields,
  });

  it('AC-12: przyznany karnet w „Twoje karnety” jak kupiony; „Ważny do” = data ustawiona przez admina', () => {
    const granted = pass({ expires_on: '2027-03-31', orders: { item_name: 'Karnet ukryty' } });
    expect(splitPasses([granted], '2026-11-21').active).toEqual([granted]);
    expect(passValidTo(granted)).toBe('2027-03-31');
  });

  it('AC-13: „Historia płatności” — 0,00 zł, „Prezent”, „Opłacone” / po anulowaniu „Anulowane”, bez statusu faktury i powodu', () => {
    expect(formatPrice(gift().amount)).toBe(`0,00${NBSP}zł`);
    expect(t(PAYMENT_METHOD_TEXT[gift().payment_method])).toBe('Prezent');
    expect(t(orderStatusKey(gift()))).toBe('Opłacone');
    expect(t(orderStatusKey(gift({ status: 'cancelled' })))).toBe('Anulowane');
    expect(t(orderStatusKey({ payment_method: 'tpay', status: 'cancelled' }))).toBe('Nieopłacone — anulowane');
    expect(invoiceStatus(gift({ invoice_requested: true }))).toBeNull();
    expect(ORDER_COLUMNS).not.toMatch(/reason|order_grants/);
  });

  it('AC-20: anulowany karnet z prezentu — tylko w „Historia karnetów” jako „Anulowany”', () => {
    const cancelled = pass({ status: 'cancelled', entries_left: 4 });
    const { active, history } = splitPasses([cancelled], '2026-11-21');
    expect(active).toEqual([]);
    expect(history).toEqual([cancelled]);
    expect(t(passHistoryState(cancelled))).toBe('Anulowany');
  });
});

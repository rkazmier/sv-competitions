import { describe, expect, it } from 'vitest';
import type { UserPass } from './offer';
import { entriesLeftText, meterFilled, othersText, passCardView, pickCardPass } from './pass-card';

const pass = (overrides: Partial<UserPass> = {}): UserPass => ({
  id: 'p1',
  kind: 'entries',
  status: 'active',
  entries_total: 10,
  entries_left: 7,
  day_type: null,
  valid_until: null,
  expires_on: '2027-03-12',
  created_at: '2026-11-17T10:00:00Z',
  orders: { item_name: 'Karnet 10 wejść' },
  pass_usages: [],
  ...overrides,
});

describe('Karta karnetu (SPEC-014 §6.10)', () => {
  it('AC-24, AC-26: nazwa, „Pozostało R z N wejść”, „Ważny do 12.03.2027”', () => {
    expect(passCardView(pass())).toEqual({
      name: 'Karnet 10 wejść',
      meter: { text: 'Pozostało 7 z 10 wejść', filled: 7 },
      kindText: null,
      validTo: 'Ważny do 12.03.2027',
    });
  });

  it('AC-26: pasek — ceil(R / N × 10), dla R > 0 co najmniej 1, dla R = 0 zero, maks. 10', () => {
    expect(meterFilled(10, 10)).toBe(10);
    expect(meterFilled(5, 10)).toBe(5);
    expect(meterFilled(1, 20)).toBe(1);
    expect(meterFilled(3, 20)).toBe(2);
    expect(meterFilled(1, 100)).toBe(1);
    expect(meterFilled(0, 10)).toBe(0);
    expect(meterFilled(12, 10)).toBe(10);
    expect(meterFilled(0, 0)).toBe(0);
  });

  it('AC-26: odmiana „z 1 wejścia” / „z 5 wejść”', () => {
    expect(entriesLeftText(1, 1)).toBe('Pozostało 1 z 1 wejścia');
    expect(entriesLeftText(2, 5)).toBe('Pozostało 2 z 5 wejść');
    expect(entriesLeftText(0, 22)).toBe('Pozostało 0 z 22 wejść');
  });

  it('AC-25: karta pokazuje uprawnienie wygasające najwcześniej, pozostałe liczone', () => {
    const later = pass({ id: 'later', expires_on: '2027-06-01' });
    const sooner = pass({ id: 'sooner', kind: 'single_entry', entries_total: null, entries_left: null, day_type: 'weekend', expires_on: '2027-01-10' });
    const ticket = pass({ id: 'ticket', kind: 'event_ticket', entries_total: null, entries_left: null, valid_until: '2027-02-01', expires_on: '2027-05-01' });
    expect(pickCardPass([later, ticket, sooner])).toMatchObject({ pass: { id: 'sooner' }, others: 2 });
  });

  it('AC-25: remis dat — karnet ilościowy przed wejściem jednorazowym i wejściówką', () => {
    const single = pass({ id: 'single', kind: 'single_entry', entries_total: null, entries_left: null, day_type: 'weekday' });
    const ticket = pass({ id: 'ticket', kind: 'event_ticket', entries_total: null, entries_left: null, valid_until: '2027-03-12' });
    const entries = pass({ id: 'entries' });
    expect(pickCardPass([ticket, single, entries]).pass?.id).toBe('entries');
    expect(pickCardPass([ticket, single]).pass?.id).toBe('single');
  });

  it('AC-25: „+ n inne uprawnienia” z odmianą', () => {
    expect(othersText(1)).toBe('+ 1 inne uprawnienie');
    expect(othersText(2)).toBe('+ 2 inne uprawnienia');
    expect(othersText(5)).toBe('+ 5 innych uprawnień');
    expect(othersText(22)).toBe('+ 22 inne uprawnienia');
  });

  it('AC-28: brak aktywnych uprawnień → brak karnetu na karcie', () => {
    expect(pickCardPass([])).toEqual({ pass: null, others: 0 });
  });

  it('AC-27: wejście jednorazowe — tekst rodzaju zamiast paska i data ważności', () => {
    const view = passCardView(
      pass({ kind: 'single_entry', entries_total: null, entries_left: null, day_type: 'weekend', orders: { item_name: 'Wejście sobota/niedziela' } }),
    );
    expect(view).toEqual({
      name: 'Wejście sobota/niedziela',
      meter: null,
      kindText: 'Wejście jednorazowe — weekend',
      validTo: 'Ważny do 12.03.2027',
    });
    const weekday = passCardView(pass({ kind: 'single_entry', entries_total: null, entries_left: null, day_type: 'weekday' }));
    expect(weekday.kindText).toBe('Wejście jednorazowe — dzień powszedni');
  });

  it('AC-27: wejściówka — „Wejściówka: <nazwa wydarzenia>” (z zamówienia, bez powtórzenia) i ostatni dzień wydarzenia', () => {
    const view = passCardView(
      pass({
        kind: 'event_ticket',
        entries_total: null,
        entries_left: null,
        valid_until: '2027-05-16',
        expires_on: '2027-11-17',
        orders: { item_name: 'Wejściówka: Puchar Doliny' },
      }),
    );
    expect(view).toEqual({ name: 'Wejściówka: Puchar Doliny', meter: null, kindText: null, validTo: 'Ważny do 16.05.2027' });
  });

  it('SPEC-018 AC-20: wejściówka na zawody — „Ważna w dniach zawodów”', () => {
    const view = passCardView(
      pass({
        kind: 'event_ticket',
        entries_total: null,
        entries_left: null,
        valid_until: '2027-06-15',
        expires_on: '2027-06-15',
        competition_id: '0b7c6f8e-1d2a-4c3b-9e5f-6a7b8c9d0e1f',
        competitions: { starts_on: '2027-06-14', ends_on: '2027-06-15' },
        orders: { item_name: 'Wejściówka: Puchar SV' },
      }),
    );
    expect(view.validTo).toBe('Ważna w dniach zawodów: 14–15.06.2027.');
  });
});

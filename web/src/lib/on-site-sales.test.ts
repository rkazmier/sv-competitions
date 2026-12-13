import { describe, expect, it } from 'vitest';
import { t } from '../i18n';
import {
  dayTypeOf,
  itemArgs,
  mergeTickets,
  saleErrorKey,
  saleItems,
  saleTime,
  saleTotals,
  withSeatsLeft,
  type OnSiteSale,
  type TicketEvent,
} from './on-site-sales';

const P = (id: string, fields: Record<string, unknown>) =>
  ({ id, name: id, price: 1000, kind: 'entries', day_type: null, is_active: true, ...fields }) as never;

// 2026-11-18 — środa (dzień powszedni), 2026-11-21 — sobota.
const products = [
  P('karnet', { kind: 'entries' }),
  P('weekend', { kind: 'single_entry', day_type: 'weekend' }),
  P('weekday', { kind: 'single_entry', day_type: 'weekday' }),
  P('ukryty', { kind: 'entries', is_active: false }),
];
const ev = (id: string, starts_on: string, ends_on: string | null = null): TicketEvent => ({
  id,
  name: id,
  starts_on,
  ends_on,
  ticket_price: 5000,
});
const events = [ev('dzis', '2026-11-17', '2026-11-19'), ev('przyszle', '2026-11-25'), ev('minione', '2026-11-10')];
const ticket = (name: string) => `Wejściówka: ${name}`;
const values = (guest: boolean, today = '2026-11-18') =>
  saleItems(products, events, today, guest, ticket).map((item) => item.value);

describe('sprzedaż na miejscu (SPEC-003 US-5)', () => {
  it('AC-21: osobie z kontem — aktywne produkty i wejściówki na trwające lub przyszłe wydarzenia', () => {
    expect(values(false)).toEqual([
      'product:karnet',
      'product:weekend',
      'product:weekday',
      'event:dzis',
      'event:przyszle',
    ]);
    expect(saleItems(products, events, '2026-11-18', false, ticket).at(-1)).toEqual({
      value: 'event:przyszle',
      name: 'Wejściówka: przyszle',
      price: 5000,
    });
  });

  it('AC-22: osobie bez konta — tylko wejście pasujące do dziś i wejściówka na dzisiejsze wydarzenie', () => {
    expect(values(true)).toEqual(['product:weekday', 'event:dzis']);
    expect(values(true, '2026-11-21')).toEqual(['product:weekend']);
    expect(dayTypeOf('2026-11-22')).toBe('weekend');
    expect(dayTypeOf('2026-11-23')).toBe('weekday');
  });

  it('SPEC-012 AC-43: w dzień blokady osobie bez konta tylko wejściówka; z kontem — bez zmian', () => {
    const blocked = (guest: boolean) => saleItems(products, events, '2026-11-18', guest, ticket, true).map((item) => item.value);
    expect(blocked(true)).toEqual(['event:dzis']);
    expect(blocked(false)).toEqual(values(false));
    expect(saleErrorKey({ message: 'range_blocked' })).toBe('sales.errorRangeBlocked');
  });

  it('AC-21: wartość pola → argumenty create_on_site_order', () => {
    const id = '00000000-0000-0000-0000-0000000000f1';
    expect(itemArgs(`product:${id}`)).toEqual({ p_product_id: id, p_event_id: null, p_competition_id: null });
    expect(itemArgs(`event:${id}`)).toEqual({ p_product_id: null, p_event_id: id, p_competition_id: null });
    expect(itemArgs(`competition:${id}`)).toEqual({ p_product_id: null, p_event_id: null, p_competition_id: id });
    expect(itemArgs('')).toBeNull();
    expect(itemArgs('product:x')).toBeNull();
  });

  describe('SPEC-018 AC-21: wejściówki na zawody', () => {
    const comp = (id: string, starts_on: string, ends_on: string | null, fields: Partial<TicketEvent> = {}) =>
      ({ ...ev(id, starts_on, ends_on), target: 'competition', ...fields }) as TicketEvent;

    it('AC-21: zawody obok wydarzeń, po dacie; z kontem — trwające i przyszłe, bez konta — tylko trwające dziś', () => {
      const tickets = mergeTickets(
        [ev('dzis', '2026-11-17', '2026-11-19')],
        [{ ...ev('puchar', '2026-11-18', '2026-11-19') }, { ...ev('liga', '2026-11-25') }, { ...ev('stare', '2026-11-01') }],
      );
      const list = (guest: boolean) => saleItems([], tickets, '2026-11-18', guest, ticket).map((item) => item.value);
      expect(list(false)).toEqual(['event:dzis', 'competition:puchar', 'competition:liga']);
      expect(list(true)).toEqual(['event:dzis', 'competition:puchar']);
    });

    it('AC-21: z ceną i „wolne: N” / „wyprzedane”', () => {
      const items = saleItems(
        [],
        [comp('a', '2026-11-18', null, { seats_left: 3 }), comp('b', '2026-11-18', null, { seats_left: 0 }), comp('c', '2026-11-18', null)],
        '2026-11-18',
        false,
        ticket,
      );
      expect(items).toEqual([
        { value: 'competition:a', name: 'Wejściówka: a', price: 5000, seats_left: 3, soldOut: false },
        { value: 'competition:b', name: 'Wejściówka: b', price: 5000, seats_left: 0, soldOut: true },
        { value: 'competition:c', name: 'Wejściówka: c', price: 5000 },
      ]);
      expect(t('sales.itemOptionSeats', { name: 'Wejściówka: a', price: '150,00 zł', count: 3 })).toBe(
        'Wejściówka: a — 150,00 zł — wolne: 3',
      );
      expect(t('sales.itemOptionSoldOut', { name: 'Wejściówka: b', price: '150,00 zł' })).toBe('Wejściówka: b — 150,00 zł — wyprzedane');
    });

    it('AC-14: wolne miejsca z competition_seats_left / event_seats_left tylko przy limicie; błąd → bez liczby', async () => {
      const calls: string[] = [];
      const client = {
        rpc: (fn: string, args: Record<string, string>) => {
          calls.push(`${fn}:${Object.values(args).join()}`);
          return Promise.resolve(fn === 'event_seats_left' ? { data: null, error: { message: 'x' } } : { data: 7, error: null });
        },
      };
      const result = await withSeatsLeft(client, [
        comp('a', '2026-11-18', null, { capacity: 10 }),
        { ...ev('e', '2026-11-18'), capacity: 5 },
        comp('b', '2026-11-18', null, { capacity: null }),
      ]);
      expect(result.map((r) => r.seats_left)).toEqual([7, null, null]);
      expect(calls).toEqual(['competition_seats_left:a', 'event_seats_left:e']);
    });

    it('AC-21, AC-16: błędy bazy dla zawodów → komunikaty', () => {
      expect(saleErrorKey({ message: 'competition_unavailable' })).toBe('offer.ticketUnavailable');
      expect(saleErrorKey({ message: 'sold_out' })).toBe('sales.errorSoldOut');
      expect(saleErrorKey({ message: 'sales_closed' })).toBe('sales.errorSalesClosed');
    });
  });

  it('AC-21, AC-22: błędy bazy → komunikaty', () => {
    expect(saleErrorKey({ message: 'sold_out' })).toBe('sales.errorSoldOut');
    expect(saleErrorKey({ message: 'guest_product_not_allowed' })).toBe('sales.errorGuest');
    expect(saleErrorKey({ message: 'forbidden' })).toBe('sales.errorGeneric');
    expect(saleErrorKey(null)).toBe('sales.errorGeneric');
  });

  it('AC-23: sumy gotówki i terminala tylko z opłaconych, godzina w Europe/Warsaw', () => {
    const sale = (amount: number, on_site_method: 'cash' | 'terminal', status = 'paid'): OnSiteSale => ({
      id: String(amount),
      order_number: 'SV-2026-000001',
      created_at: '2026-11-18T08:05:00Z',
      item_name: 'X',
      amount,
      on_site_method,
      status,
      seller_name: 'Anna',
    });
    expect(saleTotals([sale(5000, 'cash'), sale(2000, 'cash'), sale(12000, 'terminal'), sale(900, 'cash', 'refunded')])).toEqual({
      cash: 7000,
      terminal: 12000,
    });
    expect(saleTotals([])).toEqual({ cash: 0, terminal: 0 });
    expect(saleTime('2026-11-18T08:05:00Z')).toBe('09:05');
  });
});

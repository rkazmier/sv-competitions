/**
 * Sprzedaż na miejscu (`/panel/sprzedaz/`, SPEC-003 US-5: AC-21…AC-23). Logika bez DOM:
 * co można sprzedać osobie z kontem i bez konta, komunikaty błędów `create_on_site_order`, sumy dzisiejszej sprzedaży.
 * Interfejs: lib/on-site-sales-ui.ts.
 */
import type { MessageKey } from '../i18n';
import type { Product } from './products';

export type OnSiteMethod = 'cash' | 'terminal';
export const ON_SITE_METHODS: readonly OnSiteMethod[] = ['cash', 'terminal'];

/** Minimalna długość zapytania (jak `staff_search_people`, SPEC-005 AC-6). */
export const SEARCH_MIN_LENGTH = 3;

/** Wynik `staff_search_people` — e-mail tylko częściowo. */
export interface PersonHit {
  id: string;
  full_name: string | null;
  email_hint: string | null;
}

/** Cel wejściówki: wydarzenie z kalendarza albo zawody (SPEC-018, ADR-0013). */
export type TicketTarget = 'event' | 'competition';

/**
 * Wejściówka w sprzedaży: płatne wydarzenie (`calendar_events`, AC-17…AC-19) albo zawody (`competitions`, SPEC-018 AC-21).
 * `target` — domyślnie wydarzenie; `seats_left` — wolne miejsca (`null`/brak = bez limitu albo nie udało się pobrać).
 */
export interface TicketEvent {
  id: string;
  name: string;
  starts_on: string;
  ends_on: string | null;
  ticket_price: number;
  capacity?: number | null;
  seats_left?: number | null;
  target?: TicketTarget;
}

/** Kolumny `calendar_events` i `competitions` (te same nazwy). */
export const SALE_EVENT_COLUMNS = 'id, name, starts_on, ends_on, ticket_price, capacity';

/** Pozycja do sprzedaży: `product:<id>`, `event:<id>` albo `competition:<id>` (wartość pola wyboru). */
export interface SaleItem {
  value: string;
  name: string;
  price: number;
  /** Wejściówka z limitem: wolne miejsca (SPEC-018 AC-21). */
  seats_left?: number;
  /** Wyprzedane — pozycja nieaktywna. */
  soldOut?: boolean;
}

/** Wycinek klienta Supabase do wolnych miejsc (ułatwia testy). */
export interface SeatsClient {
  rpc: (fn: string, args: Record<string, string>) => PromiseLike<{ data: unknown; error: unknown }>;
}

/**
 * Wolne miejsca wejściówek z limitem (`event_seats_left` / `competition_seats_left`, SPEC-018 AC-14).
 * Błąd → `null` (pozycja bez liczby; ostateczna kontrola w bazie).
 */
export async function withSeatsLeft<T extends TicketEvent>(supabase: SeatsClient, tickets: readonly T[]): Promise<T[]> {
  return Promise.all(
    tickets.map(async (ticket) => {
      if (ticket.capacity === null || ticket.capacity === undefined) return { ...ticket, seats_left: null };
      try {
        const { data, error } = ticket.target === 'competition'
          ? await supabase.rpc('competition_seats_left', { p_competition_id: ticket.id })
          : await supabase.rpc('event_seats_left', { p_event_id: ticket.id });
        return { ...ticket, seats_left: !error && typeof data === 'number' ? data : null };
      } catch {
        return { ...ticket, seats_left: null };
      }
    }),
  );
}

/** Wydarzenia i zawody (`target = 'competition'`) w jednej liście, po dacie początku. */
export function mergeTickets<T extends TicketEvent>(events: readonly T[], competitions: readonly T[]): T[] {
  return [...events, ...competitions.map((c) => ({ ...c, target: 'competition' as const }))].sort((a, b) =>
    a.starts_on.localeCompare(b.starts_on),
  );
}

/** Dzień tygodnia daty `YYYY-MM-DD` → `weekend` (sob.–niedz.) albo `weekday` (§5, także w święta). */
export function dayTypeOf(date: string): 'weekend' | 'weekday' {
  const day = new Date(Date.parse(`${date}T00:00:00Z`)).getUTCDay();
  return day === 0 || day === 6 ? 'weekend' : 'weekday';
}

/**
 * Co można sprzedać (AC-21, AC-22). Z kontem: aktywne produkty i wejściówki na wydarzenia i zawody, które jeszcze trwają.
 * Bez konta: tylko wejście jednorazowe pasujące do dzisiejszego dnia i wejściówka na wydarzenie lub zawody trwające dziś.
 * SPEC-012 AC-43: w dzień blokady (`blocked`) osobie bez konta — tylko wejściówki.
 * Ostateczna kontrola — `create_on_site_order` w bazie.
 */
export function saleItems(
  products: readonly Pick<Product, 'id' | 'kind' | 'name' | 'price' | 'day_type' | 'is_active'>[],
  events: readonly TicketEvent[],
  today: string,
  guest: boolean,
  ticketName: (name: string) => string,
  blocked = false,
): SaleItem[] {
  const guestProduct = (p: Pick<Product, 'kind' | 'day_type'>) =>
    !blocked && p.kind === 'single_entry' && p.day_type === dayTypeOf(today);
  const items: SaleItem[] = products
    .filter((p) => p.is_active && (!guest || guestProduct(p)))
    .map((p) => ({ value: `product:${p.id}`, name: p.name, price: p.price }));
  for (const event of events) {
    const lastDay = event.ends_on ?? event.starts_on;
    if (lastDay < today || (guest && event.starts_on > today)) continue;
    const item: SaleItem = {
      value: `${event.target ?? 'event'}:${event.id}`,
      name: ticketName(event.name),
      price: event.ticket_price,
    };
    if (typeof event.seats_left === 'number') {
      item.seats_left = event.seats_left;
      item.soldOut = event.seats_left <= 0;
    }
    items.push(item);
  }
  return items;
}

/** Argumenty celu w `create_on_site_order`, `grant_pass`, `admin_list_orders` (dokładnie jeden niepusty). */
export interface ItemArgs {
  p_product_id: string | null;
  p_event_id: string | null;
  p_competition_id: string | null;
}

const ITEM_VALUE = /^(product|event|competition):([0-9a-f-]{36})$/i;

/** Wartość pola wyboru (`product:<id>`, `event:<id>`, `competition:<id>`) → argumenty funkcji bazy. */
export function itemArgs(value: string): ItemArgs | null {
  const match = ITEM_VALUE.exec(value);
  if (!match) return null;
  const kind = match[1]!.toLowerCase();
  const id = match[2]!;
  return {
    p_product_id: kind === 'product' ? id : null,
    p_event_id: kind === 'event' ? id : null,
    p_competition_id: kind === 'competition' ? id : null,
  };
}

const ERRORS: Record<string, MessageKey> = {
  sold_out: 'sales.errorSoldOut',
  sales_closed: 'sales.errorSalesClosed',
  event_unavailable: 'sales.errorUnavailable',
  competition_unavailable: 'offer.ticketUnavailable',
  product_not_found: 'sales.errorUnavailable',
  guest_product_not_allowed: 'sales.errorGuest',
  range_blocked: 'sales.errorRangeBlocked',
  user_not_found: 'sales.errorPerson',
  event_cancelled: 'eventCancel.eventCancelled',
  competition_cancelled: 'competitionCancel.competitionCancelled',
};

/** Błąd `create_on_site_order` → komunikat dla obsługi. */
export function saleErrorKey(error: { message?: string } | null | undefined): MessageKey {
  return ERRORS[error?.message ?? ''] ?? 'sales.errorGeneric';
}

/** Wiersz `staff_on_site_sales_today` (AC-23). */
export interface OnSiteSale {
  id: string;
  /** SPEC-006 AC-15. */
  order_number: string;
  created_at: string;
  item_name: string;
  amount: number;
  on_site_method: OnSiteMethod;
  status: string;
  seller_name: string | null;
}

/** AC-23: sumy gotówki i terminala — tylko opłacone (zwrócone pieniądze nie są w kasie). */
export function saleTotals(sales: readonly OnSiteSale[]): Record<OnSiteMethod, number> {
  const totals: Record<OnSiteMethod, number> = { cash: 0, terminal: 0 };
  for (const sale of sales) {
    if (sale.status === 'paid') totals[sale.on_site_method] += sale.amount;
  }
  return totals;
}

const timeFormat = new Intl.DateTimeFormat('pl-PL', { timeZone: 'Europe/Warsaw', hour: '2-digit', minute: '2-digit' });

/** Godzina sprzedaży w Europe/Warsaw, np. „09:05”. */
export function saleTime(createdAt: string): string {
  return timeFormat.format(new Date(createdAt));
}

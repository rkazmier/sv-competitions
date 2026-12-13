/**
 * Wejściówki w kalendarzu i na stronie zawodów (SPEC-003 AC-17…AC-19; SPEC-018 AC-9, AC-11, AC-14, AC-15):
 * wolne miejsca (`event_seats_left` / `competition_seats_left`, klucz publishable) i stan sprzedaży liczone
 * w przeglądarce — strona jest statyczna, a liczba miejsc zmienia się po każdym zakupie.
 *
 * Element wejściówki ma `data-ticket-event` (wydarzenie) albo `data-ticket-competition` (zawody), `data-ticket-last-day`
 * i — przy limicie — `data-ticket-capacity`. Wiersz miejsc `data-ticket-seats="live"` (strona zawodów, `role="status"`)
 * nie jest ukrywany, tylko czyszczony — region ogłoszeń istnieje od początku, a wysokość jest zarezerwowana (bez skoku układu).
 */
import { t } from '../i18n';
import { todayInWarsaw } from './calendar';
import { ticketSale } from './offer';
import { getSupabase } from './supabase';

export const TICKET_SELECTOR = '[data-ticket-event], [data-ticket-competition]';

async function seatsLeft(target: { eventId?: string; competitionId?: string }): Promise<number | null> {
  try {
    const { data, error } = target.competitionId
      ? await getSupabase().rpc('competition_seats_left', { p_competition_id: target.competitionId })
      : await getSupabase().rpc('event_seats_left', { p_event_id: target.eventId });
    return error || typeof data !== 'number' ? null : data;
  } catch {
    return null; // brak połączenia — przycisk zostaje, payments-create i tak sprawdzi limit (AC-18, SPEC-018 §6)
  }
}

export async function updateTicket(ticket: HTMLElement, today: string = todayInWarsaw()): Promise<void> {
  const { ticketEvent: eventId, ticketCompetition: competitionId, ticketLastDay: lastDay, ticketCapacity } = ticket.dataset;
  if (!(eventId || competitionId) || !lastDay) return;
  const seats = ticketCapacity && today <= lastDay ? await seatsLeft({ eventId, competitionId }) : null;
  const sale = ticketSale(lastDay, today, seats);
  const seatsLine = ticket.querySelector<HTMLElement>('[data-ticket-seats]')!;
  const showSeats = sale === 'open' && seats !== null;
  if (seatsLine.dataset.ticketSeats === 'live') {
    seatsLine.textContent = showSeats && seats !== null ? t('calendarCard.seatsLeft', { count: seats }) : '';
  } else {
    seatsLine.hidden = !showSeats;
    if (seats !== null) seatsLine.textContent = t('calendarCard.seatsLeft', { count: seats });
  }
  ticket.querySelector<HTMLElement>('[data-ticket-buy]')!.hidden = sale !== 'open';
  ticket.querySelector<HTMLElement>('[data-ticket-sold-out]')!.hidden = sale !== 'soldOut';
  ticket.querySelector<HTMLElement>('[data-ticket-closed]')!.hidden = sale !== 'closed';
}

export async function mountTicketCards(root: ParentNode = document): Promise<void> {
  const today = todayInWarsaw();
  await Promise.all([...root.querySelectorAll<HTMLElement>(TICKET_SELECTOR)].map((ticket) => updateTicket(ticket, today)));
}

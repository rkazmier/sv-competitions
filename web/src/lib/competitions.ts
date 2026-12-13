/**
 * Formularz zawodów, harmonogram i matchbook (SPEC-001 US-5, AC-17…23). Logika bez DOM.
 * Wejściówka na zawody — cena, limit miejsc, link (SPEC-018 US-1, AC-1…AC-8).
 * Daty to dni `YYYY-MM-DD` (czas lokalny strzelnicy) — porównanie leksykograficzne jest poprawne.
 */
import { isValidExternalUrl, parseCapacity, parseTicketPrice } from './calendar-events';

export const COMPETITION_NAME_MAX = 150;
export const COMPETITION_DESCRIPTION_MAX = 10000;
export const SCHEDULE_DESCRIPTION_MAX = 300;
/** Komunikat wyzwalaczy `schedule_items_day` i `competitions_schedule_range` (docs/architecture.md). */
export const SCHEDULE_RANGE_ERROR = 'schedule_item_day_out_of_range';

export interface CompetitionInput {
  name: string;
  discipline_id: string;
  starts_on: string;
  ends_on: string;
  description: string;
  /** SPEC-012 AC-40: karnety nie obowiązują w dniach zawodów (domyślnie zaznaczone) */
  blocks_passes: boolean;
  /** SPEC-018 AC-2: cena wejściówki w zł z pola formularza (wymagana przy każdym zapisie) */
  ticket_price: string;
  /** SPEC-018 AC-3: limit miejsc 1–1000; puste — bez limitu */
  capacity: string;
  /** SPEC-018 AC-4: link „Więcej informacji” (opcjonalny) */
  external_url: string;
}

export type CompetitionField =
  | 'name'
  | 'discipline_id'
  | 'starts_on'
  | 'ends_on'
  | 'description'
  | 'ticket_price'
  | 'capacity'
  | 'external_url';
export type CompetitionError =
  | 'required'
  | 'tooLong'
  | 'endBeforeStart'
  | 'invalid'
  | 'requiredToPublish'
  | 'hasTickets'
  | 'belowSold';
export type CompetitionErrors = Partial<Record<CompetitionField, CompetitionError>>;

const length = (value: string) => [...value].length;

/**
 * AC-17: wymagane nazwa, dyscyplina, data początku; AC-18: koniec nie przed początkiem.
 * SPEC-018 AC-2…AC-5: cena przy każdym zapisie (przy publikacji — komunikat AC-5), limit 1–1000, link `http(s)://`.
 */
export function validateCompetition(input: CompetitionInput, status: 'draft' | 'published' = 'draft'): CompetitionErrors {
  const errors: CompetitionErrors = {};
  const name = input.name.trim();
  if (!name) errors.name = 'required';
  else if (length(name) > COMPETITION_NAME_MAX) errors.name = 'tooLong';
  if (!input.discipline_id) errors.discipline_id = 'required';
  if (!input.starts_on) errors.starts_on = 'required';
  if (input.starts_on && input.ends_on && input.ends_on < input.starts_on) errors.ends_on = 'endBeforeStart';
  if (length(input.description) > COMPETITION_DESCRIPTION_MAX) errors.description = 'tooLong';
  if (!input.ticket_price.trim()) errors.ticket_price = status === 'published' ? 'requiredToPublish' : 'required';
  else if (parseTicketPrice(input.ticket_price) === null) errors.ticket_price = 'invalid';
  if (parseCapacity(input.capacity) === undefined) errors.capacity = 'invalid';
  const url = input.external_url.trim();
  if (url && !isValidExternalUrl(url)) errors.external_url = 'invalid';
  return errors;
}

/** SPEC-018 AC-31: szkic bez ceny — tag „Uzupełnij cenę wejściówki” w `/panel/`. */
export function needsTicketPrice(row: { status: 'draft' | 'published'; ticket_price: number | null }): boolean {
  return row.status === 'draft' && row.ticket_price === null;
}

/** Nazwa `check` w bazie: opublikowane ⇒ cena wejściówki (SPEC-018 AC-5). */
export const PUBLISHED_NEEDS_PRICE = 'competitions_published_needs_price';

/** SPEC-018 AC-5…AC-7: błąd z bazy przypisany do pola; `null` — inny błąd. */
export function competitionTicketError(
  error: { code?: string; message?: string } | null | undefined,
): { field: CompetitionField; code: CompetitionError } | null {
  if (error?.code === 'P0001' && error.message === 'competition_has_tickets') return { field: 'ticket_price', code: 'hasTickets' };
  if (error?.code === 'P0001' && error.message === 'capacity_below_sold') return { field: 'capacity', code: 'belowSold' };
  if (error?.code === '23514' && error.message?.includes(PUBLISHED_NEEDS_PRICE)) {
    return { field: 'ticket_price', code: 'requiredToPublish' };
  }
  return null;
}

/** Nazwa `check` w bazie: opublikowane ⇒ regulamin (AC-26). */
export const PUBLISHED_NEEDS_RULEBOOK = 'competitions_published_needs_rulebook';

/** AC-26: opublikowane zawody (lub publikowane teraz) muszą mieć regulamin. */
export function needsRulebook(status: 'draft' | 'published', rulebookId: string): boolean {
  return status === 'published' && !rulebookId;
}

/** Błąd `check` regulaminu z bazy (AC-26). */
export function isRulebookRequiredError(error: { code?: string; message?: string } | null | undefined): boolean {
  return error?.code === '23514' && Boolean(error.message?.includes(PUBLISHED_NEEDS_RULEBOOK));
}

/** Wiersz do zapisu: puste pola opcjonalne → `null`. */
export function toRow(input: CompetitionInput, rulebookId: string) {
  const description = input.description.trim();
  return {
    name: input.name.trim(),
    discipline_id: input.discipline_id,
    starts_on: input.starts_on,
    ends_on: input.ends_on || null,
    description: description || null,
    rulebook_id: rulebookId || null,
    blocks_passes: input.blocks_passes,
    ticket_price: parseTicketPrice(input.ticket_price),
    capacity: parseCapacity(input.capacity) ?? null,
    external_url: input.external_url.trim() || null,
  };
}

export interface ScheduleItem {
  id: string;
  day: string;
  /** `HH:MM` lub `HH:MM:SS` z bazy; `null` = bez godziny */
  time: string | null;
  description: string;
  position: number;
}

export type ScheduleItemError = 'descriptionRequired' | 'descriptionTooLong' | 'dayRequired' | 'dayOutOfRange';

export function dayInRange(day: string, startsOn: string, endsOn: string | null): boolean {
  return day >= startsOn && day <= (endsOn || startsOn);
}

export function validateScheduleItem(
  item: Pick<ScheduleItem, 'day' | 'description'>,
  startsOn: string,
  endsOn: string | null,
): ScheduleItemError | null {
  if (!item.day) return 'dayRequired';
  if (!dayInRange(item.day, startsOn, endsOn)) return 'dayOutOfRange';
  const description = item.description.trim();
  if (!description) return 'descriptionRequired';
  if (length(description) > SCHEDULE_DESCRIPTION_MAX) return 'descriptionTooLong';
  return null;
}

/** AC-22: punkty, które wypadną poza nowy termin zawodów. */
export function itemsOutOfRange(items: readonly ScheduleItem[], startsOn: string, endsOn: string | null): string[] {
  return items.filter((item) => !dayInRange(item.day, startsOn, endsOn)).map((item) => item.id);
}

/** AC-21: po dniu i godzinie; punkty bez godziny na początku dnia, remisy w kolejności dodania. */
export function sortSchedule(items: readonly ScheduleItem[]): ScheduleItem[] {
  return [...items].sort((a, b) => {
    if (a.day !== b.day) return a.day < b.day ? -1 : 1;
    if (a.time !== b.time) {
      if (a.time === null) return -1;
      if (b.time === null) return 1;
      return a.time < b.time ? -1 : 1;
    }
    return a.position - b.position;
  });
}

/** `08:00:00` → `08:00` */
export function formatTime(time: string | null): string {
  return time ? time.slice(0, 5) : '';
}

/** Ścieżka w Storage: `matchbooks/<competition_id>/<uuid>.pdf` (SPEC-001 §5). */
export function matchbookPath(competitionId: string, fileId: string): string {
  return `matchbooks/${competitionId}/${fileId}.pdf`;
}

export interface DisciplineOption {
  id: string;
  name: string;
  is_active: boolean;
}

/** AC-17 + §7: aktywne dyscypliny i bieżąca (także ukryta), alfabetycznie. */
export function disciplineOptions(items: readonly DisciplineOption[], currentId?: string | null): DisciplineOption[] {
  return items
    .filter((item) => item.is_active || item.id === currentId)
    .sort((a, b) => a.name.localeCompare(b.name, 'pl'));
}

export interface RulebookOption {
  id: string;
  title: string;
  is_archived: boolean;
  created_at: string;
}

/** AC-19: niezarchiwizowane od najnowszych; bieżący zarchiwizowany zostaje na liście (AC-14). */
export function rulebookOptions(items: readonly RulebookOption[], currentId?: string | null): RulebookOption[] {
  return items
    .filter((item) => !item.is_archived || item.id === currentId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

/** Błąd zakresu dnia z wyzwalacza w bazie (AC-22). */
export function isScheduleRangeError(error: { code?: string; message?: string } | null | undefined): boolean {
  return error?.code === '23514' && Boolean(error.message?.includes(SCHEDULE_RANGE_ERROR));
}

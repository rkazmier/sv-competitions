/**
 * Dane strony zawodów (SPEC-001 US-9, AC-38…41) i kart kalendarza (AC-42, AC-43) — bez DOM.
 * Ten sam widok (`CompetitionView`) renderuje strona statyczna `/zawody/<slug>/` i podgląd w panelu (AC-24).
 */
import type { CalendarEntry, EntryStatus } from './calendar';
import { formatTime, sortSchedule, type ScheduleItem } from './competitions';
import { formatDate, formatDateRange } from './dates';
import { excerpt, safeExternalUrl, toParagraphs } from './text';

// Kolumny jawnie: `created_by` nie jest udostępniany klientom (docs/architecture.md).
export const COMPETITION_PAGE_COLUMNS =
  'id, slug, name, starts_on, ends_on, description, matchbook_path, status, ticket_price, capacity, external_url, ' +
  'cancelled_at, cancel_reason, ' +
  'discipline:disciplines(name), rulebook:rulebooks(file_path), schedule_items(id, day, time, description, position)';
export const EVENT_COLUMNS =
  'id, name, starts_on, ends_on, description, external_url, status, access_mode, ticket_price, capacity, ' +
  'cancelled_at, cancel_reason, category:event_categories(name)';

export interface CompetitionRow {
  id: string;
  slug: string;
  name: string;
  starts_on: string;
  ends_on: string | null;
  description: string | null;
  matchbook_path: string | null;
  status: EntryStatus;
  /** SPEC-018: cena wejściówki w groszach (wymagana do publikacji), limit miejsc, link „Więcej informacji” */
  ticket_price?: number | null;
  capacity?: number | null;
  external_url?: string | null;
  /** SPEC-018 AC-26: odwołanie (publiczne) */
  cancelled_at?: string | null;
  cancel_reason?: string | null;
  discipline: { name: string } | null;
  rulebook: { file_path: string } | null;
  schedule_items: ScheduleItem[] | null;
}

export interface EventRow {
  id: string;
  name: string;
  starts_on: string;
  ends_on: string | null;
  description: string | null;
  external_url: string | null;
  status: EntryStatus;
  access_mode?: 'external' | 'free' | 'paid';
  ticket_price?: number | null;
  capacity?: number | null;
  /** SPEC-012 AC-25: odwołanie (publiczne) */
  cancelled_at?: string | null;
  cancel_reason?: string | null;
  category: { name: string } | null;
}

export interface ScheduleDay {
  day: string;
  heading: string;
  items: { time: string; description: string }[];
}

export interface CompetitionView {
  id: string;
  slug: string;
  name: string;
  dateRange: string;
  discipline: string;
  paragraphs: string[];
  /** Początek opisu, maks. 160 znaków (AC-41); pusty, gdy brak opisu */
  summary: string;
  schedule: ScheduleDay[];
  rulebookUrl: string | null;
  matchbookUrl: string | null;
  isDraft: boolean;
  /** SPEC-018 AC-15: ostatni dzień zawodów (`YYYY-MM-DD`) — koniec sprzedaży */
  lastDay: string;
  /** SPEC-018 AC-9: cena wejściówki w groszach; `null` (szkic bez ceny) — bez bloku „Wejściówka” */
  ticketPrice: number | null;
  /** SPEC-018 AC-9: limit miejsc — wolne miejsca pobiera przeglądarka (`competition_seats_left`) */
  capacity: number | null;
  /** SPEC-018 AC-10: „Więcej informacji” (tylko `http(s)://`) */
  externalUrl: string | null;
  /** SPEC-018 AC-26: powód odwołania; `null` — zawody nieodwołane */
  cancelReason: string | null;
}

/** Publiczny adres pliku w Storage (bucket `documents`). */
export type PublicUrl = (path: string) => string;

/** AC-38: harmonogram pogrupowany po dniach, w dniu wg godziny (AC-21). */
export function groupSchedule(items: readonly ScheduleItem[]): ScheduleDay[] {
  const days: ScheduleDay[] = [];
  for (const item of sortSchedule(items)) {
    let day = days.at(-1);
    if (day?.day !== item.day) {
      day = { day: item.day, heading: formatDate(item.day), items: [] };
      days.push(day);
    }
    day.items.push({ time: formatTime(item.time), description: item.description });
  }
  return days;
}

export function toCompetitionView(row: CompetitionRow, publicUrl: PublicUrl): CompetitionView {
  // SPEC-018 AC-26: odwołane — „Odwołane” i powód zamiast ceny, „Kup wejściówkę” i liczby miejsc.
  const cancelled = Boolean(row.cancelled_at);
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    dateRange: formatDateRange(row.starts_on, row.ends_on),
    discipline: row.discipline?.name ?? '',
    paragraphs: toParagraphs(row.description),
    summary: excerpt(row.description),
    schedule: groupSchedule(row.schedule_items ?? []),
    rulebookUrl: row.rulebook ? publicUrl(row.rulebook.file_path) : null,
    matchbookUrl: row.matchbook_path ? publicUrl(row.matchbook_path) : null,
    isDraft: row.status === 'draft',
    lastDay: row.ends_on ?? row.starts_on,
    ticketPrice: cancelled ? null : (row.ticket_price ?? null),
    capacity: cancelled ? null : (row.capacity ?? null),
    externalUrl: safeExternalUrl(row.external_url),
    cancelReason: cancelled ? (row.cancel_reason ?? '') : null,
  };
}

export function competitionEntry(row: CompetitionRow): CalendarEntry {
  return {
    kind: 'competition',
    id: row.id,
    name: row.name,
    startsOn: row.starts_on,
    endsOn: row.ends_on,
    status: row.status,
    label: row.discipline?.name ?? '',
    slug: row.slug,
    // SPEC-018 AC-11: cena i wolne miejsca jak na karcie płatnego wydarzenia; link zawodów tylko na stronie zawodów.
    // AC-26: odwołane — plakietka i powód zamiast ceny, „Kup wejściówkę” i liczby miejsc.
    ...(row.cancelled_at
      ? { cancelReason: row.cancel_reason ?? '' }
      : row.ticket_price
      ? { ticketPrice: row.ticket_price, capacity: row.capacity ?? null }
      : {}),
  };
}

export function eventEntry(row: EventRow): CalendarEntry {
  return {
    kind: 'event',
    id: row.id,
    name: row.name,
    startsOn: row.starts_on,
    endsOn: row.ends_on,
    status: row.status,
    label: row.category?.name ?? '',
    description: row.description,
    externalUrl: safeExternalUrl(row.external_url),
    // SPEC-012 AC-25: odwołane — plakietka i powód zamiast ceny, „Kup wejściówkę” i liczby miejsc.
    ...(row.cancelled_at
      ? { cancelReason: row.cancel_reason ?? '' }
      : row.access_mode === 'paid' && row.ticket_price
      ? { ticketPrice: row.ticket_price, capacity: row.capacity ?? null }
      : {}),
  };
}

/** Adres strony zawodów (AC-42). */
export const competitionPath = (slug: string) => `/zawody/${encodeURIComponent(slug)}/`;

/**
 * Strona główna (SPEC-014 §6.7) — dane hero i paska statusu liczone przy budowaniu, bez DOM.
 * „Dziś” (godziny otwarcia) liczy przeglądarka: lib/range-status-ui.ts.
 */
import { t } from '../i18n';
import { compareEntries, isUpcoming, type CalendarMonth } from './calendar';
import { competitionEntry, groupSchedule, type CompetitionRow } from './competition-page';
import { formatDateRange } from './dates';

export interface NextCompetition {
  name: string;
  slug: string;
  discipline: string;
  /** `YYYY-MM-DD` (atrybut `datetime`) */
  startsOn: string;
  /** „14–15 czerwca 2027” (AC-7: zakres dla wielodniowych) */
  dateRange: string;
  /** „08:30” — godzina pierwszego punktu harmonogramu pierwszego dnia; `null` = bez komórki „Start” (AC-8) */
  start: string | null;
}

/**
 * AC-7, AC-9: najbliższe opublikowane nadchodzące zawody (trwające dziś też — §7), kolejność jak w kalendarzu.
 * `null` → pusty stan karty.
 */
export function nextCompetition(rows: readonly CompetitionRow[], today: string): NextCompetition | null {
  const row = rows
    .filter((r) => r.status === 'published' && isUpcoming({ startsOn: r.starts_on, endsOn: r.ends_on }, today))
    .sort((a, b) => compareEntries(competitionEntry(a), competitionEntry(b)))[0];
  if (!row) return null;
  const firstItem = groupSchedule(row.schedule_items ?? [])[0]?.items[0];
  return {
    name: row.name,
    slug: row.slug,
    discipline: row.discipline?.name ?? '',
    startsOn: row.starts_on,
    dateRange: formatDateRange(row.starts_on, row.ends_on),
    start: firstItem?.time || null,
  };
}

/** AC-10, §5: wpisy kalendarza w bieżącym miesiącu (Europe/Warsaw), łącznie z dzisiejszymi i trwającymi. */
export function currentMonthCount(months: readonly CalendarMonth[], today: string): number {
  return months.find((month) => month.key === today.slice(0, 7))?.entries.length ?? 0;
}

const plural = new Intl.PluralRules('pl-PL');

/** §6.7.3: „Brak wydarzeń” / „1 wydarzenie” / „3 wydarzenia” / „5 wydarzeń” (`Intl.PluralRules`). */
export function monthCountText(count: number): string {
  if (count === 0) return t('home.statusMonthCount.none');
  const category = plural.select(count);
  const form = category === 'one' ? 'one' : category === 'few' ? 'few' : 'many';
  return t(`home.statusMonthCount.${form}`, { count });
}

export interface RulerMark {
  distance: number;
  /** Opis widoczny od 30rem (co 200 m) */
  wide: boolean;
  /** Opis widoczny na telefonie < 30rem (0, 500, 1000 m) */
  narrow: boolean;
}

export const RULER_MAX = 1000;
const RULER_STEP = 100;

/** §6.7.2: podziałki co 100 m (0–1000 m) i które z nich mają opis. */
export function rulerMarks(): RulerMark[] {
  return Array.from({ length: RULER_MAX / RULER_STEP + 1 }, (_, i) => {
    const distance = i * RULER_STEP;
    return { distance, wide: distance % 200 === 0, narrow: distance % 500 === 0 };
  });
}

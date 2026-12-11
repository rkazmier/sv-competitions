/**
 * Filtry kategorii kalendarza na stronie głównej (SPEC-014 AC-13…AC-15) — logika bez DOM.
 * Klucz filtra wpisu: zawody → `competition`, wydarzenie → `category:<nazwa kategorii>`.
 * Obsługa kliknięć i widoczności: lib/calendar-filter-ui.ts.
 */
import { t } from '../i18n';
import type { CalendarEntry, CalendarMonth } from './calendar';

export const FILTER_ALL = 'all';
export const FILTER_COMPETITION = 'competition';

export interface CalendarFilter {
  key: string;
  label: string;
}

/** Klucz filtra, do którego należy wpis (atrybut `data-filter-key` wiersza). */
export function entryFilterKey(entry: Pick<CalendarEntry, 'kind' | 'label'>): string {
  return entry.kind === 'competition' ? FILTER_COMPETITION : `category:${entry.label}`;
}

/** Wpis widoczny przy danym filtrze. */
export function matchesFilter(entryKey: string, filter: string): boolean {
  return filter === FILTER_ALL || entryKey === filter;
}

/**
 * AC-13: „Wszystkie”, „Zawody Steel Valley” i po jednej pigułce dla każdej kategorii wydarzeń
 * obecnej w nadchodzących wpisach, alfabetycznie (`pl`).
 */
export function calendarFilters(months: readonly CalendarMonth[]): CalendarFilter[] {
  const categories = new Set<string>();
  for (const month of months) {
    for (const entry of month.entries) if (entry.kind === 'event' && entry.label) categories.add(entry.label);
  }
  return [
    { key: FILTER_ALL, label: t('home.filterAll') },
    { key: FILTER_COMPETITION, label: t('calendarCard.competitionKind') },
    ...[...categories]
      .sort((a, b) => a.localeCompare(b, 'pl'))
      .map((label) => ({ key: entryFilterKey({ kind: 'event', label }), label })),
  ];
}

const plural = new Intl.PluralRules('pl-PL');

/** AC-14: „Pokazano 1 wpis.” / „Pokazano 3 wpisy.” / „Pokazano 5 wpisów.”; AC-15: 0 → „Brak wpisów w tej kategorii.” */
export function filterResultText(count: number): string {
  if (count === 0) return t('home.filterEmpty');
  const category = plural.select(count);
  const form = category === 'one' ? 'one' : category === 'few' ? 'few' : 'many';
  return t(`home.filterResult.${form}`, { count });
}

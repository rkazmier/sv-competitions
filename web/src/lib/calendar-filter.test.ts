import { describe, expect, it } from 'vitest';
import type { CalendarEntry, CalendarMonth } from './calendar';
import { calendarFilters, entryFilterKey, filterResultText, matchesFilter } from './calendar-filter';

const entry = (kind: CalendarEntry['kind'], label: string): CalendarEntry => ({
  kind,
  id: `${kind}-${label}`,
  name: label,
  startsOn: '2999-01-01',
  endsOn: null,
  status: 'published',
  label,
});

const months: CalendarMonth[] = [
  { key: '2999-01', heading: 'Styczeń 2999', entries: [entry('competition', 'F-Class'), entry('event', 'Szkolenia')] },
  { key: '2999-02', heading: 'Luty 2999', entries: [entry('event', 'Ćwiczenia'), entry('event', 'Szkolenia'), entry('event', 'Dni otwarte')] },
];

describe('filtry kategorii kalendarza (SPEC-014)', () => {
  it('AC-13: „Wszystkie”, „Zawody Steel Valley”, kategorie wydarzeń bez powtórzeń, alfabetycznie pl (dyscypliny zawodów nie)', () => {
    expect(calendarFilters(months)).toEqual([
      { key: 'all', label: 'Wszystkie' },
      { key: 'competition', label: 'Zawody Steel Valley' },
      { key: 'category:Ćwiczenia', label: 'Ćwiczenia' },
      { key: 'category:Dni otwarte', label: 'Dni otwarte' },
      { key: 'category:Szkolenia', label: 'Szkolenia' },
    ]);
  });

  it('AC-14: wpis pasuje do swojej kategorii i do „Wszystkie”', () => {
    const competition = entryFilterKey(entry('competition', 'F-Class'));
    const training = entryFilterKey(entry('event', 'Szkolenia'));
    expect(matchesFilter(competition, 'all')).toBe(true);
    expect(matchesFilter(competition, 'competition')).toBe(true);
    expect(matchesFilter(competition, 'category:F-Class')).toBe(false);
    expect(matchesFilter(training, 'category:Szkolenia')).toBe(true);
    expect(matchesFilter(training, 'competition')).toBe(false);
  });

  it('AC-14: „Pokazano 3 wpisy.” z odmianą (Intl.PluralRules)', () => {
    expect(filterResultText(1)).toBe('Pokazano 1 wpis.');
    expect(filterResultText(3)).toBe('Pokazano 3 wpisy.');
    expect(filterResultText(5)).toBe('Pokazano 5 wpisów.');
    expect(filterResultText(22)).toBe('Pokazano 22 wpisy.');
    expect(filterResultText(12)).toBe('Pokazano 12 wpisów.');
  });

  it('AC-15: brak wyników — „Brak wpisów w tej kategorii.”', () => {
    expect(filterResultText(0)).toBe('Brak wpisów w tej kategorii.');
  });
});

import { describe, expect, it } from 'vitest';
import { upcomingByMonth } from './calendar';
import { competitionEntry, type CompetitionRow } from './competition-page';
import { currentMonthCount, monthCountText, nextCompetition, rulerMarks } from './home';

const row = (overrides: Partial<CompetitionRow> = {}): CompetitionRow => ({
  id: 'c1',
  slug: 'puchar',
  name: 'Puchar Steel Valley',
  starts_on: '2027-06-14',
  ends_on: null,
  description: null,
  matchbook_path: null,
  status: 'published',
  discipline: { name: 'F-Class' },
  rulebook: null,
  schedule_items: [],
  ...overrides,
});

const item = (day: string, time: string | null, position = 0) => ({ id: `${day}-${time}`, day, time, description: 'Punkt', position });

describe('nextCompetition — karta „Najbliższe zawody” (SPEC-014)', () => {
  it('AC-7: najbliższe opublikowane nadchodzące zawody — nazwa, dyscyplina, zakres dat, Start z harmonogramu', () => {
    const rows = [
      row({ id: 'c2', slug: 'pozniej', name: 'Później', starts_on: '2027-07-01' }),
      row({
        starts_on: '2027-06-14',
        ends_on: '2027-06-15',
        schedule_items: [item('2027-06-15', '07:00:00'), item('2027-06-14', '08:30:00', 1), item('2027-06-14', '12:00:00', 2)],
      }),
      row({ id: 'c3', slug: 'minione', name: 'Minione', starts_on: '2027-06-01' }),
      row({ id: 'c4', slug: 'szkic', name: 'Szkic', starts_on: '2027-06-12', status: 'draft' }),
    ];
    expect(nextCompetition(rows, '2027-06-10')).toEqual({
      name: 'Puchar Steel Valley',
      slug: 'puchar',
      discipline: 'F-Class',
      startsOn: '2027-06-14',
      dateRange: '14–15 czerwca 2027',
      start: '08:30',
    });
  });

  it('AC-8: pierwszy punkt harmonogramu bez godziny albo brak harmonogramu → bez „Start”', () => {
    expect(nextCompetition([row({ schedule_items: [item('2027-06-14', null), item('2027-06-14', '09:00:00', 1)] })], '2027-06-10')?.start).toBeNull();
    expect(nextCompetition([row({ schedule_items: null })], '2027-06-10')?.start).toBeNull();
  });

  it('AC-9: brak nadchodzących opublikowanych zawodów → null', () => {
    expect(nextCompetition([], '2027-06-10')).toBeNull();
    expect(nextCompetition([row({ starts_on: '2027-06-01' })], '2027-06-10')).toBeNull();
  });

  it('§7: zawody wielodniowe trwające dziś są najbliższe', () => {
    const rows = [row({ starts_on: '2027-06-09', ends_on: '2027-06-11' }), row({ id: 'c2', slug: 'b', starts_on: '2027-06-12' })];
    expect(nextCompetition(rows, '2027-06-10')?.slug).toBe('puchar');
  });
});

describe('pasek statusu — „W tym miesiącu” (SPEC-014 AC-10)', () => {
  it('AC-10: liczy wpisy bieżącego miesiąca, łącznie z dzisiejszymi i trwającymi', () => {
    const entries = [
      row({ id: 'a', starts_on: '2027-06-10' }),
      row({ id: 'b', starts_on: '2027-05-30', ends_on: '2027-06-11' }),
      row({ id: 'c', starts_on: '2027-07-02' }),
      row({ id: 'd', starts_on: '2027-06-01' }),
    ].map(competitionEntry);
    const months = upcomingByMonth(entries, '2027-06-10');
    expect(currentMonthCount(months, '2027-06-10')).toBe(2);
    expect(currentMonthCount(months, '2027-08-01')).toBe(0);
  });

  it('AC-10: odmiana — Brak wydarzeń / 1 wydarzenie / 3 wydarzenia / 5 wydarzeń / 22 wydarzenia / 12 wydarzeń', () => {
    expect([0, 1, 3, 5, 12, 22, 25].map(monthCountText)).toEqual([
      'Brak wydarzeń',
      '1 wydarzenie',
      '3 wydarzenia',
      '5 wydarzeń',
      '12 wydarzeń',
      '22 wydarzenia',
      '25 wydarzeń',
    ]);
  });
});

describe('linijka dystansu (SPEC-014 §6.7)', () => {
  it('podziałki co 100 m; opisy co 200 m (szeroko) i 0/500/1000 m (telefon)', () => {
    const marks = rulerMarks();
    expect(marks.map((m) => m.distance)).toEqual([0, 100, 200, 300, 400, 500, 600, 700, 800, 900, 1000]);
    expect(marks.filter((m) => m.wide).map((m) => m.distance)).toEqual([0, 200, 400, 600, 800, 1000]);
    expect(marks.filter((m) => m.narrow).map((m) => m.distance)).toEqual([0, 500, 1000]);
  });
});

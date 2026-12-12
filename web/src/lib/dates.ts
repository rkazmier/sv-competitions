/**
 * Formatowanie dat w UI (SPEC-001 §6.2), `Intl` z `pl-PL`.
 * Daty wpisów to dni kalendarzowe bez godziny (`YYYY-MM-DD`), więc liczymy w UTC —
 * wynik nie zależy od strefy czasowej maszyny, na której działa build.
 */
const LOCALE = 'pl-PL';
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

const fullFormat = new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const dayMonthFormat = new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'long', timeZone: 'UTC' });
const monthFormat = new Intl.DateTimeFormat(LOCALE, { month: 'long', year: 'numeric', timeZone: 'UTC' });

function parse(value: string): Date {
  const match = ISO_DATE.exec(value);
  const date = match ? new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))) : null;
  if (!date || date.toISOString().slice(0, 10) !== value) throw new RangeError(`Nieprawidłowa data: ${value}`);
  return date;
}

/** `2027-06-14` → `14 czerwca 2027` */
export function formatDate(value: string): string {
  return fullFormat.format(parse(value));
}

const shortFormat = new Intl.DateTimeFormat(LOCALE, { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' });

/** `2027-03-12` → `12.03.2027` (karta karnetu, SPEC-014 §6.10) */
export function formatShortDate(value: string): string {
  return shortFormat.format(parse(value));
}

/**
 * Termin wpisu:
 * - jeden dzień (brak końca lub koniec = początek): `14 czerwca 2027`,
 * - ten sam miesiąc: `14–15 czerwca 2027`,
 * - różne miesiące: `30 czerwca – 1 lipca 2027`,
 * - różne lata: `30 grudnia 2027 – 2 stycznia 2028`.
 */
export function formatDateRange(start: string, end?: string | null): string {
  const from = parse(start);
  if (!end || end === start) return fullFormat.format(from);
  const to = parse(end);
  if (to < from) throw new RangeError(`Koniec przed początkiem: ${start} – ${end}`);

  if (from.getUTCFullYear() !== to.getUTCFullYear()) {
    return `${fullFormat.format(from)} – ${fullFormat.format(to)}`;
  }
  if (from.getUTCMonth() !== to.getUTCMonth()) {
    return `${dayMonthFormat.format(from)} – ${fullFormat.format(to)}`;
  }
  return `${from.getUTCDate()}–${fullFormat.format(to)}`;
}

/**
 * Krótki zapis okresu (SPEC-012 AC-33, format dat e-maili `2.01.2027`):
 * - ten sam miesiąc: `3–12.02.2027`,
 * - różne miesiące: `28.01–6.02.2027`,
 * - różne lata: `28.12.2026–6.01.2027`.
 */
export function formatShortDateRange(start: string, end: string): string {
  const from = parse(start);
  const to = parse(end);
  if (to < from) throw new RangeError(`Koniec przed początkiem: ${start} – ${end}`);
  const day = (d: Date) => String(d.getUTCDate());
  const month = (d: Date) => String(d.getUTCMonth() + 1).padStart(2, '0');
  const full = (d: Date) => `${day(d)}.${month(d)}.${d.getUTCFullYear()}`;
  if (from.getUTCFullYear() !== to.getUTCFullYear()) return `${full(from)}–${full(to)}`;
  if (from.getUTCMonth() !== to.getUTCMonth()) return `${day(from)}.${month(from)}–${full(to)}`;
  return `${day(from)}–${full(to)}`;
}

/** Nagłówek miesiąca w kalendarzu: `2027-06-14` → `Czerwiec 2027` */
export function formatMonthHeading(value: string): string {
  const text = monthFormat.format(parse(value));
  return text.charAt(0).toLocaleUpperCase(LOCALE) + text.slice(1);
}

const dayFormat = new Intl.DateTimeFormat(LOCALE, { day: 'numeric', timeZone: 'UTC' });
const shortMonthFormat = new Intl.DateTimeFormat(LOCALE, { month: 'short', timeZone: 'UTC' });
const weekdayFormat = new Intl.DateTimeFormat(LOCALE, { weekday: 'short', timeZone: 'UTC' });

/** Data w wierszu kalendarza (SPEC-014 AC-17): `2027-06-14` → `{ day: '14', month: 'cze', weekday: 'pon.' }` */
export function formatDayParts(value: string): { day: string; month: string; weekday: string } {
  const date = parse(value);
  return { day: dayFormat.format(date), month: shortMonthFormat.format(date), weekday: weekdayFormat.format(date) };
}

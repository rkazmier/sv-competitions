/**
 * Karta karnetu w ciemnym pasmie `/konto/` (SPEC-014 §6.10, AC-24…AC-28) — logika bez DOM.
 * Wybór uprawnienia wygasającego najwcześniej, licznik „Pozostało R z N wejść”, pasek 10 segmentów.
 * DOM: lib/pass-card-ui.ts.
 */
import { t } from '../i18n';
import { formatShortDate } from './dates';
import { competitionDays, competitionValidity, passValidTo, type PassKind, type UserPass } from './offer';

export const METER_SEGMENTS = 10;

/** Remis dat (AC-25): karnet ilościowy przed wejściem jednorazowym i wejściówką. */
const KIND_ORDER: Record<PassKind, number> = { entries: 0, single_entry: 1, event_ticket: 2 };

/** AC-25: uprawnienie na kartę (wygasa najwcześniej) i liczba pozostałych aktywnych. */
export function pickCardPass(active: readonly UserPass[]): { pass: UserPass | null; others: number } {
  const sorted = [...active].sort((a, b) => {
    const [da, db] = [passValidTo(a), passValidTo(b)];
    if (da !== db) return da < db ? -1 : 1;
    return KIND_ORDER[a.kind] - KIND_ORDER[b.kind];
  });
  return { pass: sorted[0] ?? null, others: Math.max(0, sorted.length - 1) };
}

/** AC-26: wypełnione segmenty — `ceil(R / N × 10)`, dla R > 0 co najmniej 1, dla R = 0 zero, nie więcej niż 10 (§7: R > N). */
export function meterFilled(left: number, total: number): number {
  if (left <= 0 || total <= 0) return 0;
  return Math.min(METER_SEGMENTS, Math.max(1, Math.ceil((left / total) * METER_SEGMENTS)));
}

const plural = new Intl.PluralRules('pl-PL');
const form = (count: number) => {
  const category = plural.select(count);
  return category === 'one' ? 'one' : category === 'few' ? 'few' : 'many';
};

/** AC-26: „Pozostało 7 z 10 wejść” („z 1 wejścia” — dopełniacz liczby pojedynczej). */
export function entriesLeftText(left: number, total: number): string {
  return t(plural.select(total) === 'one' ? 'account.passLeft.one' : 'account.passLeft.other', { left, total });
}

/** AC-25: „+ 1 inne uprawnienie” / „+ 2 inne uprawnienia” / „+ 5 innych uprawnień”. */
export function othersText(count: number): string {
  return t(`account.passOthers.${form(count)}`, { count });
}

export interface PassCardView {
  name: string;
  /** Karnet ilościowy: licznik i wypełnienie paska (AC-26) */
  meter: { text: string; filled: number } | null;
  /** Wejście jednorazowe / wejściówka: tekst rodzaju zamiast paska (AC-27); `null`, gdy byłby powtórzeniem nazwy */
  kindText: string | null;
  validTo: string;
}

/** AC-24, AC-26, AC-27: treść karty dla wybranego uprawnienia. */
export function passCardView(pass: UserPass): PassCardView {
  const name = pass.orders?.item_name ?? '';
  // SPEC-018 AC-20: wejściówka na zawody — dni zawodów zamiast „Ważny do”.
  const days = competitionDays(pass);
  const validTo = days
    ? competitionValidity(days)
    : t('account.passValidTo', { date: formatShortDate(passValidTo(pass)) });
  if (pass.kind === 'entries') {
    const left = pass.entries_left ?? 0;
    const total = pass.entries_total ?? 0;
    return { name, meter: { text: entriesLeftText(left, total), filled: meterFilled(left, total) }, kindText: null, validTo };
  }
  // Nazwa zamówienia wejściówki to już „Wejściówka: <nazwa wydarzenia>” (create_tpay_order) — bez powtórzenia.
  const kindText =
    pass.kind === 'single_entry'
      ? t(pass.day_type === 'weekday' ? 'account.passSingleWeekday' : 'account.passSingleWeekend')
      : name;
  return { name, meter: null, kindText: kindText === name ? null : kindText, validTo };
}

/**
 * „Dziś” w pasku statusu strony głównej (SPEC-014 §6.7 pkt 3, AC-10, AC-11). Dane w przeglądarce, jak `/oferta/#godziny`
 * (zmiana godzin w panelu działa od razu). Logika stanu: `todayStatus` w opening-hours.ts.
 * Błąd lub brak godzin na dziś → zostaje link „Godziny otwarcia” (`/oferta/#godziny`). Tekst z bazy tylko przez `textContent`.
 */
import { t } from '../i18n';
import { todayInWarsaw } from './calendar';
import { blockedHref, isoWeekday, todayStatus, type BlockedEntry, type HoursException, type WeekdayHours } from './opening-hours';
import { getSupabase } from './supabase';

const HOURS_COLUMNS = 'opens_at, closes_at';

function query<T extends Element>(root: ParentNode, selector: string): T {
  const element = root.querySelector<T>(selector);
  if (!element) throw new Error(`Brak elementu ${selector}`);
  return element;
}

export async function mountRangeStatus(root: HTMLElement): Promise<void> {
  const loading = query<HTMLElement>(root, '[data-status-loading]');
  const fallback = query<HTMLElement>(root, '[data-status-fallback]');
  const value = query<HTMLElement>(root, '[data-status-today]');
  const dot = query<HTMLTemplateElement>(root, '[data-status-dot]');

  const showFallback = () => {
    loading.hidden = true;
    value.hidden = true;
    fallback.hidden = false;
  };

  fallback.hidden = true;
  loading.hidden = false;

  try {
    const supabase = getSupabase();
    const today = todayInWarsaw();
    const [hours, exceptions, blocked] = await Promise.all([
      supabase.from('opening_hours').select(`weekday, ${HOURS_COLUMNS}`).eq('weekday', isoWeekday(today)),
      supabase.from('opening_hours_exceptions').select(`day, note, ${HOURS_COLUMNS}`).eq('day', today),
      supabase.rpc('range_blocked_between', { p_from: today, p_to: today }),
    ]);
    if (hours.error || exceptions.error || blocked.error) return showFallback();

    const status = todayStatus(
      (hours.data ?? []) as WeekdayHours[],
      (exceptions.data ?? []) as HoursException[],
      (blocked.data ?? []) as BlockedEntry[],
      today,
    );
    if (!status) return showFallback();

    const parts: (Node | string)[] = [];
    if (status.hours) {
      parts.push(dot.content.cloneNode(true), t('home.statusOpen', { hours: status.hours }));
    } else {
      parts.push(t('home.statusClosed'));
    }
    // §7: dzień blokady — nazwa zawodów/wydarzenia jako link do jego miesiąca w kalendarzu
    for (const entry of status.blocked) {
      const link = document.createElement('a');
      link.href = blockedHref(entry, today);
      link.textContent = entry.name;
      parts.push(' — ', link);
    }
    value.replaceChildren(...parts);
    loading.hidden = true;
    value.hidden = false;
  } catch {
    showFallback();
  }
}

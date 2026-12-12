/**
 * Samodzielny wpis Prowadzącego z uprawnieniami (SPEC-016 US-1, US-2: AC-5…AC-11). Logika bez DOM, testowana w Vitest.
 * Dostęp, osobę i Prowadzącego ustala baza (`is_self_entry_officer`, `self_entry_passes`, `create_self_range_log_entry`).
 * Interfejs: lib/range-self-entry-ui.ts.
 */
import type { MessageKey } from '../i18n';
import { todayInWarsaw } from './calendar';
import type { MyRangeEntry } from './range-history';
import { saveErrorKey } from './range-sign';

/** AC-5: najnowszy dzisiejszy własny wpis (nie jako osoba towarzysząca) z `my_range_entries()` → jego czas, inaczej `null`. */
export function todayOwnEntry(
  entries: readonly Pick<MyRangeEntry, 'entered_at' | 'is_companion'>[],
  today: string = todayInWarsaw(),
): string | null {
  const own = entries
    .filter((entry) => !entry.is_companion && todayInWarsaw(new Date(entry.entered_at)) === today)
    .sort((a, b) => b.entered_at.localeCompare(a.entered_at));
  return own[0]?.entered_at ?? null;
}

/** Błąd zapisu, po którym trzeba opuścić tryb — utrata uprawnień prowadzącego w trakcie wpisu (AC-10). */
export function isSelfEntryLost(error: { message?: string } | null | undefined): boolean {
  return error?.message === 'forbidden';
}

/** AC-10: komunikat błędu zapisu — utrata uprawnień albo jak SPEC-005 AC-16. */
export function selfSaveErrorKey(error: { message?: string } | null | undefined): MessageKey {
  return isSelfEntryLost(error) ? 'rangeSelfEntry.lost' : saveErrorKey(error);
}

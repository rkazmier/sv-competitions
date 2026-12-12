/**
 * Samodzielny wpis Prowadzącego z uprawnieniami (SPEC-016 US-1…US-3: AC-5…AC-18). Logika bez DOM, testowana w Vitest.
 * Dostęp, osobę i Prowadzącego ustala baza (`is_self_entry_officer`, `self_entry_passes`, `self_find_companion_by_qr`,
 * `create_self_range_log_entry`). Interfejs: lib/range-self-entry-ui.ts.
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

/** Wiersz `self_find_companion_by_qr` — minimum danych osoby towarzyszącej (SPEC-016 §5). */
export interface CompanionHit {
  id: string;
  full_name: string | null;
  is_range_ready: boolean;
  is_self: boolean;
}

/** AC-14: wynik skanu kodu osoby towarzyszącej → komunikat albo `null`, gdy można przejść do podpisu. */
export function companionScanErrorKey(
  found: Pick<CompanionHit, 'is_range_ready' | 'is_self'> | undefined,
  error: { message?: string } | null | undefined,
): MessageKey | null {
  if (error) return 'rangeEntry.qrError';
  if (!found) return 'rangeEntry.qrNotFound';
  if (found.is_self) return 'rangeSelfEntry.ownCode';
  if (!found.is_range_ready) return 'rangeSelfEntry.companionIncomplete';
  return null;
}

/** AC-10, AC-14, AC-18: komunikat błędu zapisu — utrata uprawnień, błędy osoby towarzyszącej albo jak SPEC-005 AC-16. */
export function selfSaveErrorKey(error: { message?: string } | null | undefined): MessageKey {
  if (isSelfEntryLost(error)) return 'rangeSelfEntry.lost';
  if (error?.message === 'self_entry_required') return 'rangeSelfEntry.selfEntryRequired';
  if (error?.message === 'companion_is_self') return 'rangeSelfEntry.ownCode';
  if (error?.message === 'person_data_incomplete') return 'rangeSelfEntry.companionIncomplete';
  return saveErrorKey(error);
}

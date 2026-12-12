import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { t } from '../i18n';
import { companionScanErrorKey, isSelfEntryLost, selfSaveErrorKey, todayOwnEntry } from './range-self-entry';

// SPEC-016 US-1…US-3 (UI): logika bez DOM i struktura stron. Zachowanie: tests/e2e/range-self-entry.spec.ts;
// reguły bazy: supabase/tests (pgTAP, #245).
const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');
const book = read('../pages/panel/ksiazka/index.astro');
const self = book.slice(book.indexOf('slot="self"'), book.indexOf('</PanelLayout>'));
const account = read('../pages/konto/index.astro').split('<style')[0];
const layout = read('../layouts/PanelLayout.astro');

describe('dzisiejszy własny wpis (AC-5)', () => {
  const today = '2026-12-12';

  it('AC-5: najnowszy dzisiejszy wpis, nie jako osoba towarzysząca', () => {
    const entries = [
      { entered_at: '2026-12-12T13:00:00Z', is_companion: true },
      { entered_at: '2026-12-12T09:32:00Z', is_companion: false },
      { entered_at: '2026-12-12T08:00:00Z', is_companion: false },
      { entered_at: '2026-12-11T15:00:00Z', is_companion: false },
    ];
    expect(todayOwnEntry(entries, today)).toBe('2026-12-12T09:32:00Z');
  });

  it('AC-5: tylko wpisy z innych dni lub jako osoba towarzysząca → brak ostrzeżenia', () => {
    expect(todayOwnEntry([], today)).toBeNull();
    expect(todayOwnEntry([{ entered_at: '2026-12-12T10:00:00Z', is_companion: true }], today)).toBeNull();
    // 23:30 UTC 11.12 = 00:30 w Warszawie 12.12 — dzień liczony w Europe/Warsaw.
    expect(todayOwnEntry([{ entered_at: '2026-12-11T23:30:00Z', is_companion: false }], today)).toBe('2026-12-11T23:30:00Z');
    expect(todayOwnEntry([{ entered_at: '2026-12-11T22:30:00Z', is_companion: false }], today)).toBeNull();
  });

  it('AC-5: treść ostrzeżenia', () => {
    expect(t('rangeSelfEntry.todayWarning', { time: '10:32' })).toBe('Masz dziś wpis o 10:32. Kontynuować?');
  });
});

describe('błędy zapisu (AC-10)', () => {
  it('AC-10: forbidden → utrata uprawnień i „Wróć do konta”', () => {
    expect(isSelfEntryLost({ message: 'forbidden' })).toBe(true);
    expect(t(selfSaveErrorKey({ message: 'forbidden' }))).toBe(
      'Nie masz już uprawnień do samodzielnego wpisu — wpis nie został zapisany.',
    );
  });

  it('AC-10: pozostałe błędy jak SPEC-005 AC-16', () => {
    expect(isSelfEntryLost({ message: 'pass_not_valid' })).toBe(false);
    expect(selfSaveErrorKey({ message: 'pass_not_valid' })).toBe('rangeSign.errorPassUsed');
    expect(selfSaveErrorKey({ message: 'upload_failed' })).toBe('rangeSign.errorSave');
    expect(selfSaveErrorKey(null)).toBe('rangeSign.errorSave');
  });
});

describe('struktura UI (SPEC-016 §6)', () => {
  it('AC-1, AC-2: w karcie karnetu pod „Pokaż kod na pełnym ekranie” drugorzędny link, ukryty do sprawdzenia w bazie', () => {
    const fullscreen = account.indexOf('data-qr-fullscreen');
    const link = account.indexOf('data-self-entry-link');
    expect(link).toBeGreaterThan(fullscreen);
    expect(account.slice(fullscreen, account.indexOf('<nav', fullscreen))).toMatch(
      /<a class="button account-band-self" href=\{SELF_ENTRY_URL\} data-self-entry-link hidden>\{t\('rangeSelfEntry\.open'\)\}<\/a>/,
    );
    expect(t('rangeSelfEntry.open')).toBe('Wpisz się do książki');
  });

  it('AC-3: brak uprawnień — dopisek i „Wróć do konta”, bez menu panelu', () => {
    expect(layout).toContain("hasSelf ? 'forbidden selfForbidden' : 'forbidden'");
    const forbidden = layout.slice(layout.indexOf('<p data-panel-state="selfForbidden"'), layout.indexOf('data-panel-state="self"'));
    expect(forbidden).toMatch(/<p data-panel-state="selfForbidden" hidden>\{t\('rangeSelfEntry\.forbiddenNote'\)\}<\/p>/);
    expect(forbidden).toMatch(/<a class="button button-primary" href="\/konto\/" data-panel-state="selfForbidden" hidden>\{t\('rangeSelfEntry\.back'\)\}/);
    expect(layout).not.toContain('data-panel-menu="self"');
  });

  it('AC-4: nagłówek, „Wróć do konta”; bez skanu QR, wyszukiwarki, osoby bez konta, dyżurnego i listy wpisów', () => {
    expect(self).toContain("<h1>{t('rangeSelfEntry.title')}</h1>");
    expect(self).toContain('href="/konto/"');
    for (const absent of ['data-scan', 'data-query', 'data-guest', 'data-shift', 'data-today-list', 'OfficerPicker']) {
      expect(self).not.toContain(absent);
    }
  });

  it('AC-7: brak uprawnienia → „Kup w Ofercie” i podpowiedź; bez sprzedaży na miejscu i osoby towarzyszącej', () => {
    const noPass = self.slice(self.indexOf('data-self-no-pass'), self.indexOf('data-self-next'));
    expect(noPass).toContain('href={OFFER_PAGE}');
    expect(noPass).toContain("t('rangeSelfEntry.buy')");
    expect(noPass).toContain("t('rangeSelfEntry.buyHint')");
    expect(noPass).not.toContain('data-sell');
    expect(noPass).not.toContain('rangeEntry.companion');
  });

  it('AC-8: Prowadzący bez „Zmień”, regulamin i pole podpisu', () => {
    const sign = self.slice(self.indexOf('data-self-sign'), self.indexOf('data-self-done'));
    expect(sign).toContain('data-self-field="officer"');
    expect(sign).not.toContain("t('rangeLog.change')");
    expect(sign).toContain('<RangeRulesText />');
    expect(sign).toContain('class="signature"');
  });

  it('AC-11: potwierdzenie w role="status" z „Wróć do konta”, bez „Następna osoba”', () => {
    const done = self.slice(self.indexOf('data-self-done'));
    expect(done).toContain('role="status"');
    expect(done).toContain("t('rangeSelfEntry.back')");
    expect(done).not.toContain('rangeEntry.nextPerson');
  });
});

describe('osoba towarzysząca (SPEC-016 US-3)', () => {
  const ready = { is_range_ready: true, is_self: false };

  it('AC-13: tylko „Skanuj kod QR” i „Osoba bez konta” — bez wyszukiwarki i uzupełniania danych', () => {
    const find = self.slice(self.indexOf('data-self-find'), self.indexOf('data-self-guest '));
    expect(find).toContain("t('rangeEntry.scan')");
    expect(find).toContain("t('rangeSign.guest')");
    expect(find).toContain('role="alert"');
    for (const absent of ['type="search"', 'sales.search', "t('rangeEntry.complete')", 'data-complete']) {
      expect(self).not.toContain(absent);
    }
    // AC-5, AC-11: „Dodaj osobę towarzyszącą” w ostrzeżeniu i w potwierdzeniu.
    expect(self.match(/data-self-add-companion>\{t\('rangeSign\.addCompanion'\)\}/g)).toHaveLength(2);
  });

  it('AC-14: gotowe konto → podpis; nieznany, własny kod i braki danych → komunikat', () => {
    expect(companionScanErrorKey(ready, null)).toBeNull();
    expect(t(companionScanErrorKey(undefined, null)!)).toBe('Nie znaleziono konta dla tego kodu.');
    expect(t(companionScanErrorKey({ ...ready, is_self: true }, null)!)).toBe('To Twój kod. Zeskanuj kod osoby towarzyszącej.');
    expect(t(companionScanErrorKey({ ...ready, is_range_ready: false }, null)!)).toBe(
      'Ta osoba ma niekompletne dane. Niech uzupełni je w swoim koncie albo wpisz ją jako osobę bez konta.',
    );
    expect(companionScanErrorKey(undefined, { message: 'boom' })).toBe('rangeEntry.qrError');
  });

  it('AC-15: osoba bez konta — pola jak SPEC-005 AC-18 i klauzula informacyjna przed podpisem', () => {
    const guest = self.slice(self.indexOf('data-self-guest '), self.indexOf('data-self-sign'));
    expect(guest).toContain('completeFields.map');
    expect(guest).toContain('`sg-${field.name}`');
    const sign = self.slice(self.indexOf('data-self-sign'), self.indexOf('data-self-done'));
    expect(sign).toMatch(/data-self-notice hidden>[\s\S]*<PrivacyNoticeText \/>/);
  });

  it('AC-16: podpis osoby towarzyszącej w trybie „podaj urządzenie” — bez „Wróć do konta” nad krokami', () => {
    expect(book).toContain(':global(body.handover .self-back)');
    expect(self).toContain('<p class="self-back">');
    expect(self).toContain('<QrScanDialog titleId="self-scan-title" />');
  });

  it('AC-14, AC-18: błędy zapisu osoby towarzyszącej', () => {
    expect(t(selfSaveErrorKey({ message: 'self_entry_required' }))).toBe(
      'Najpierw wpisz siebie — osobę towarzyszącą dodasz po własnym wpisie.',
    );
    expect(selfSaveErrorKey({ message: 'companion_is_self' })).toBe('rangeSelfEntry.ownCode');
    expect(selfSaveErrorKey({ message: 'person_data_incomplete' })).toBe('rangeSelfEntry.companionIncomplete');
  });
});

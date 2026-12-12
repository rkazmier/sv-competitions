import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { t } from '../i18n';
import { isSelfEntryLost, selfSaveErrorKey, todayOwnEntry } from './range-self-entry';

// SPEC-016 US-1, US-2 (UI): logika bez DOM i struktura stron. Zachowanie: tests/e2e/range-self-entry.spec.ts;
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

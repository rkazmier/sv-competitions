import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// SPEC-014 §6.10: struktura `/konto/` — ciemne pasmo z kartą karnetu (dane karty: lib/pass-card.test.ts, zachowanie: tests/e2e/account.spec.ts).
const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');
const source = read('../pages/konto/index.astro');
const markup = source.split('<style')[0];
const band = markup.slice(markup.indexOf('data-account-band'), markup.indexOf('account-section'));

describe('Moje konto — ciemne pasmo (SPEC-014 §6.10)', () => {
  it('AC-24: pasmo `ink` (.on-dark) z H1, kartą (gradient, celownik), licznikiem, paskiem i kodem QR na jasnym polu', () => {
    expect(markup).toMatch(/<div class="account-band on-dark" data-account-band>/);
    for (const part of ["t('account.title')", '<Reticle', 'data-pass-name', 'data-pass-count', 'data-pass-valid', 'class="pass-card-qr qr" data-qr']) {
      expect(band).toContain(part);
    }
    expect(source).toMatch(/\.account-band \{\s*padding-block: [^;]+;\s*background: var\(--color-dark\);/);
    expect(source).toContain('background: linear-gradient(135deg, var(--color-gunmetal), var(--color-dark));');
    expect(source).toMatch(/\.pass-card-qr \{[^}]*background: var\(--color-surface\);[^}]*border-radius: var\(--radius-md\);/);
  });

  it('AC-26: pasek 10 segmentów ukryty przed czytnikami', () => {
    expect(band).toMatch(/class="pass-meter" aria-hidden="true" data-pass-meter/);
    expect(band).toContain('length: METER_SEGMENTS');
  });

  it('AC-25, AC-28: link „+ n inne uprawnienia” do listy karnetów; stan bez karnetu z „Kup karnet” do Oferty', () => {
    expect(band).toMatch(/href="#passes-heading" data-pass-others hidden/);
    expect(band).toMatch(/data-pass-none hidden>\s*<h2[^>]*>\{t\('account\.passNone'\)\}<\/h2>\s*<a class="button" href=\{OFFER_PAGE\}>/);
  });

  it('AC-29: „Pokaż kod na pełnym ekranie” (mosiądz) otwiera okno data-qr-dialog; Drukuj i nowy kod w tym oknie', () => {
    expect(band).toMatch(/class="button button-primary" data-qr-fullscreen>\{t\('account\.qrShowFullscreen'\)\}/);
    const dialog = markup.slice(markup.indexOf('data-qr-dialog'), markup.indexOf('</dialog>', markup.indexOf('data-qr-dialog')));
    expect(dialog).toContain('data-qr-print');
    expect(dialog).toContain('data-qr-rotate');
    expect(dialog).toContain('data-qr-status');
  });

  it('AC-30: linki „Historia wejść” i „Płatności i faktury” (min. 44 px), niżej jasne sekcje', () => {
    expect(band).toMatch(/href="#entries-heading">\{t\('account\.linkEntries'\)\}/);
    expect(band).toMatch(/href="#payments-heading">\{t\('account\.linkPayments'\)\}/);
    expect(source).toMatch(/\.account-band-links a \{[^}]*min-height: var\(--tap-target\);/);
    for (const id of ['passes-heading', 'payments-heading', 'entries-heading', 'data-heading']) {
      expect(markup.slice(markup.indexOf('account-section'))).toContain(`id="${id}"`);
    }
  });

  it('AC-31: klauzula, braki i błąd na jasnym tle; pasmo ukrywane poza stanem „ready”', () => {
    for (const state of ['data-account-state="ack"', 'data-account-state="error"', 'data-missing']) {
      expect(band).not.toContain(state);
    }
    expect(read('../lib/auth-ui.ts')).toMatch(/band\.hidden = state !== 'ready'/);
  });

  it('§6.10: szkielet przy wczytywaniu pulsuje tylko bez reduced motion', () => {
    expect(band).toMatch(/data-account-state="loading">\s*<p role="status">\{t\('account\.loading'\)\}<\/p>/);
    expect(source).toMatch(/@media \(prefers-reduced-motion: no-preference\) \{\s*\.pass-card-skeleton \{\s*animation/);
  });
});

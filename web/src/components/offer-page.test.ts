import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// SPEC-014 §6.9: struktura strony Oferty (pełne zachowanie — tests/e2e/offer.spec.ts).
const source = readFileSync(fileURLToPath(new URL('../pages/oferta/index.astro', import.meta.url)), 'utf8');
const markup = source.split('<style')[0];

describe('Oferta (SPEC-014 §6.9)', () => {
  it('AC-19: radio-karty w fieldset z legendą, pasek ukryty do wyboru', () => {
    expect(markup).toMatch(/<fieldset[^>]*data-choices[^>]*>\s*<legend>\{t\('offer\.pickLegend'\)\}<\/legend>/);
    expect(markup).toMatch(/class="sticky-bar offer-bar" data-bar hidden/);
  });

  it('AC-21, AC-22: pasek zaraz po grupie radio (kolejność Tab), w treści strony — nie nad stopką', () => {
    const afterGroup = markup.slice(markup.indexOf('</fieldset>'));
    expect(afterGroup.trimStart()).toMatch(/^<\/fieldset>\s*<div class="sticky-bar/);
    expect(markup.indexOf('data-bar')).toBeLessThan(markup.indexOf('id="godziny"'));
  });

  it('AC-18: karty tylko od 60rem, radio-karty tylko poniżej; godziny pod ofertą (jedna kolumna)', () => {
    expect(source).toMatch(/@media \(max-width: 59\.99rem\) \{\s*\.offer-cards \{\s*display: none;/);
    expect(source).toMatch(/@media \(min-width: 60rem\) \{\s*\.offer-picker \{\s*display: none;/);
    expect(source).not.toMatch(/grid-template-columns: minmax\(0, 1fr\) 20rem/);
  });
});

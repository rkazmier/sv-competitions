import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * SPEC-014 §7: przy druku ciemne powierzchnie są białe z czarnym tekstem, motywy dekoracyjne znikają;
 * tabele i siatka strony nie rozpychają się poza 320 px (powiększenie 200 %).
 */
const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');
const baseCss = read('./base.css').replace(/\/\*[\s\S]*?\*\//g, '');

/** Treść pierwszego bloku `@media print { … }` (z zagnieżdżonymi regułami). */
function printBlock(css: string): string {
  const start = css.indexOf('@media print');
  if (start < 0) throw new Error('Brak @media print');
  let depth = 0;
  for (let i = css.indexOf('{', start); i < css.length; i++) {
    if (css[i] === '{') depth++;
    if (css[i] === '}' && --depth === 0) return css.slice(start, i + 1);
  }
  throw new Error('Niezamknięty @media print');
}

describe('druk ciemnych powierzchni (SPEC-014 §7)', () => {
  const print = printBlock(baseCss);

  it.each([
    ['--color-dark', '--color-surface'],
    ['--color-gunmetal', '--color-surface'],
    ['--color-glass-dark', '--color-surface'],
    ['--color-on-dark', '--color-text'],
    ['--color-on-dark-muted', '--color-text'],
    ['--color-on-dark-label', '--color-text'],
    ['--color-highlight', '--color-text'],
    ['--color-brass-light', '--color-text'],
  ])('§7: w .on-dark / .card-dark token %s drukuje się jako %s', (token, value) => {
    expect(print).toMatch(/\.on-dark,\s*\.card-dark\s*\{/);
    expect(print).toContain(`${token}: var(${value});`);
  });

  it.each([
    ['../components/HomeHero.astro', '.hero-contours'],
    ['../components/Reticle.astro', '.reticle'],
    ['../components/DistanceRuler.astro', '.ruler-band'],
  ])('§7: motyw dekoracyjny %s nie jest drukowany', (file, selector) => {
    const block = printBlock(read(file));
    expect(block).toContain(selector);
    expect(block).toContain('display: none');
  });
});

describe('powiększenie 200 % / 320 px (SPEC-014 §7)', () => {
  it('§7: H1 łamie długie słowa', () => {
    expect(baseCss).toMatch(/h1\s*\{[^}]*overflow-wrap:\s*anywhere/);
  });

  it('§7: kontenery tabel nie rozpychają karty (contain: inline-size)', () => {
    expect(baseCss).toMatch(/\.table-scroll,\s*\.table-wrap\s*\{[^}]*contain:\s*inline-size/);
  });
});

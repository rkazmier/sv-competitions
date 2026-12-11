import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * SPEC-014 AC-5: kolory surowe (`#rrggbb`, `#rgb`, `rgb(`, `hsl(`) tylko w tokens.css.
 * Wyjątek: pliki SVG znaku w assets/logo/ (nie są .astro/.css, więc nie są skanowane).
 */
const srcDir = fileURLToPath(new URL('..', import.meta.url));
const ALLOWED = new Set(['styles/tokens.css']);

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return walk(path);
    return /\.(astro|css)$/.test(entry.name) ? [path] : [];
  });
}

const PATTERNS = [
  /#[0-9a-f]{6}(?:[0-9a-f]{2})?\b/gi, // #rrggbb, #rrggbbaa
  /:\s*#[0-9a-f]{3,4}\b/gi, // `color: #fff` (krótka forma tylko jako wartość, żeby nie łapać „#154” z numerów issue)
  /\b(?:rgba?|hsla?)\(/gi,
];

function rawColors(text: string): string[] {
  return PATTERNS.flatMap((pattern) => [...text.matchAll(pattern)].map(([match]) => match));
}

describe('brak surowych kolorów poza tokens.css (SPEC-014)', () => {
  it('detektor łapie typowe zapisy', () => {
    expect(rawColors('a { color: #12161a; background: #fff; border-color: rgb(0 0 0 / 50%); }')).toHaveLength(3);
    expect(rawColors('<!-- Issue #154, #223 --> <meta content="#eef1f4">')).toEqual(['#eef1f4']);
  });

  it('AC-5: pliki .astro i .css w web/src nie zawierają #rrggbb / rgb(', () => {
    const offenders = walk(srcDir)
      .map((path) => relative(srcDir, path).split('\\').join('/'))
      .filter((file) => !ALLOWED.has(file))
      .flatMap((file) => rawColors(readFileSync(join(srcDir, file), 'utf8')).map((color) => `${file}: ${color}`));
    expect(offenders).toEqual([]);
  });
});

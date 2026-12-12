import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * SPEC-014 AC-36 (§6.11): panel i książka pobytu dostają tylko nowe tokeny, fonty i promienie —
 * bez motywów dekoracyjnych (celownik, poziomice, linijka) i bez ciemnych powierzchni poza stopką.
 * Sprawdzamy strony `pages/panel/**`, `PanelLayout` i komponenty, które importują (rekurencyjnie).
 */
const srcDir = fileURLToPath(new URL('..', import.meta.url));
const read = (path: string) => readFileSync(path, 'utf8');

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return walk(path);
    return entry.name.endsWith('.astro') ? [path] : [];
  });
}

/** Strony panelu + wszystkie importowane przez nie pliki .astro (bez SiteFooter — stopka jest ciemna z założenia). */
function panelFiles(): string[] {
  const seen = new Set<string>();
  const queue = [...walk(join(srcDir, 'pages/panel')), join(srcDir, 'layouts/PanelLayout.astro')];
  while (queue.length) {
    const file = queue.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    for (const [, spec] of read(file).matchAll(/import\s+\w+\s+from\s+'([^']+\.astro)'/g)) {
      const target = resolve(dirname(file), spec);
      if (!target.endsWith('SiteFooter.astro') && !target.endsWith('BaseLayout.astro')) queue.push(target);
    }
  }
  return [...seen];
}

/** Ciemne tło okna podglądu kamery (wideo z aparatu, nie powierzchnia interfejsu). */
const ALLOWED = [{ file: 'components/QrScanDialog.astro', pattern: /\.scan-video\s*\{[^}]*var\(--color-dark\)/ }];

const FORBIDDEN: [string, RegExp][] = [
  ['klasa ciemnej powierzchni', /class(?::list)?=[^>]*\b(on-dark|card-dark)\b/],
  ['tło dark / gunmetal / glass', /background(?:-color)?:\s*[^;]*var\(--color-(dark|gunmetal|glass-dark)\)/],
  ['motyw dekoracyjny', /\b(Reticle|DistanceRuler|HomeHero|RangeStatusBar|hero-contours)\b/],
];

describe('panel i książka pobytu — bez ciemnych powierzchni i motywów (SPEC-014 §6.11)', () => {
  const files = panelFiles();

  it('obejmuje książkę pobytu, przegląd książki i komponenty panelu', () => {
    const names = files.map((file) => relative(srcDir, file).split('\\').join('/'));
    expect(names).toEqual(
      expect.arrayContaining(['pages/panel/ksiazka/index.astro', 'pages/panel/ksiazka/przeglad/index.astro', 'layouts/PanelLayout.astro']),
    );
    expect(names.some((name) => name.startsWith('components/'))).toBe(true);
  });

  it('AC-36: brak ciemnych powierzchni (poza stopką) i motywów dekoracyjnych', () => {
    const offenders = files.flatMap((file) => {
      const name = relative(srcDir, file).split('\\').join('/');
      let source = read(file);
      for (const allowed of ALLOWED.filter((a) => a.file === name)) source = source.replace(allowed.pattern, '');
      return FORBIDDEN.filter(([, pattern]) => pattern.test(source)).map(([label]) => `${name}: ${label}`);
    });
    expect(offenders).toEqual([]);
  });

  it('AC-36: menu panelu w Inter (font tekstu), nie w Archivo', () => {
    const layout = read(join(srcDir, 'layouts/PanelLayout.astro'));
    expect(layout).not.toMatch(/font-family:\s*var\(--font-heading\)/);
  });
});

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/** Zasoby znaku marki (SPEC-015) */
const path = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const read = (p: string) => readFileSync(path(p), 'utf8');

const files = {
  'web/src/assets/logo/steel-valley-znak-ciemne-tlo.svg': '../assets/logo/steel-valley-znak-ciemne-tlo.svg',
  'web/src/assets/logo/steel-valley-znak-jasne-tlo.svg': '../assets/logo/steel-valley-znak-jasne-tlo.svg',
  'web/public/favicon.svg': '../../public/favicon.svg',
} as const;

/** Treść plików z Załącznika A specyfikacji, klucz = ścieżka w repo */
function appendixA(): Map<string, string> {
  const spec = read('../../../docs/specs/015-brand-mark.md');
  const appendix = spec.split('## Załącznik A')[1];
  return new Map([...appendix.matchAll(/`(web\/[^`]+\.svg)`:\n```svg\n([\s\S]*?)\n```/g)].map((m) => [m[1], m[2]]));
}

/** Wszystkie pliki w katalogu (rekurencyjnie) */
function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

describe('pliki znaku (SPEC-015 US-1)', () => {
  it('AC-1: pliki znaku i favicon.svg identyczne z Załącznikiem A', () => {
    const expected = appendixA();
    expect([...expected.keys()].sort()).toEqual(Object.keys(files).sort());
    for (const [repoPath, rel] of Object.entries(files)) {
      expect(read(rel).replace(/\n$/, ''), repoPath).toBe(expected.get(repoPath));
    }
  });

  it('AC-2: kolory, viewBox 0 0 120 120 i <title>; bez <style>, filter i prefers-color-scheme', () => {
    const fills = (svg: string) => [...new Set([...svg.matchAll(/fill="(#[0-9A-Fa-f]{6})"/g)].map((m) => m[1]))].sort();
    const dark = read(files['web/src/assets/logo/steel-valley-znak-ciemne-tlo.svg']);
    const light = read(files['web/src/assets/logo/steel-valley-znak-jasne-tlo.svg']);
    expect(fills(dark)).toEqual(['#C9A15A', '#D9DEE3', '#E0482E'].sort());
    expect(fills(light)).toEqual(['#C9A15A', '#2C343D', '#FFFFFF'].sort());
    for (const svg of [dark, light, read(files['web/public/favicon.svg'])]) {
      expect(svg).toContain('viewBox="0 0 120 120"');
      expect(svg).toMatch(/<title>[^<]+<\/title>/);
      expect(svg).not.toContain('<style');
      expect(svg).not.toContain('filter');
      expect(svg).not.toContain('prefers-color-scheme');
    }
  });

  it('AC-3: brak starej tarczy (#7A848D) w web/src/assets/ i web/public/', () => {
    for (const dir of ['../assets', '../../public']) {
      for (const file of walk(path(dir)).filter((f) => /\.(svg|astro|css|html)$/.test(f))) {
        expect(readFileSync(file, 'utf8').toUpperCase(), file).not.toContain('#7A848D');
      }
    }
  });
});

describe('favicon (SPEC-015 US-3)', () => {
  it('AC-8: favicon.ico zawiera dokładnie jeden obraz 32×32', () => {
    const ico = readFileSync(path('../../public/favicon.ico'));
    expect(ico.readUInt16LE(0)).toBe(0); // reserved
    expect(ico.readUInt16LE(2)).toBe(1); // typ: ikona
    expect(ico.readUInt16LE(4)).toBe(1); // liczba obrazów
    // 0 w bajcie szerokości/wysokości oznacza 256 — tu musi być dokładnie 32
    expect(ico.readUInt8(6)).toBe(32);
    expect(ico.readUInt8(7)).toBe(32);
    const size = ico.readUInt32LE(14);
    const offset = ico.readUInt32LE(18);
    expect(offset + size).toBe(ico.length);
    // Obraz zapisany jako PNG: sprawdzamy także wymiary w nagłówku IHDR
    const image = ico.subarray(offset);
    expect(image.subarray(1, 4).toString('ascii')).toBe('PNG');
    expect(image.readUInt32BE(16)).toBe(32);
    expect(image.readUInt32BE(20)).toBe(32);
  });
});

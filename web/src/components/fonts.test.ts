import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/** SPEC-014 AC-4, §6.2, ADR-0011: fonty self-hosted z /fonts/, font-display: swap, licencje OFL. */
const fontsAstro = readFileSync(new URL('./Fonts.astro', import.meta.url), 'utf8');
const publicFonts = (file: string) => new URL(`../../public/fonts/${file}`, import.meta.url);

type FontEntry = { family: string; weight: string; file: string; preload: boolean; stretch?: string };
const fontList: FontEntry[] = [...fontsAstro.matchAll(/\{ family: '([^']+)', weight: '([^']+)',(?: stretch: '([^']+)',)? file: '([^']+)', preload: (true|false) \}/g)].map(
  ([, family, weight, stretch, file, preload]) => ({ family, weight, stretch, file, preload: preload === 'true' }),
);

describe('fonty (SPEC-014 §6.2)', () => {
  it('AC-4: Archivo (zmienny), Inter 400/500/600 i JetBrains Mono 400/500', () => {
    expect(fontList.map((f) => `${f.family} ${f.weight}`)).toEqual([
      'Inter 400',
      'Inter 500',
      'Inter 600',
      'Archivo 400 700',
      'JetBrains Mono 400',
      'JetBrains Mono 500',
    ]);
    expect(fontList.find((f) => f.family === 'Archivo')?.stretch).toBe('100% 125%');
  });

  it('AC-4: pliki z /fonts/ (ta sama domena) i istnieją w public/fonts/', () => {
    for (const font of fontList) {
      expect(font.file).toMatch(/^\/fonts\/[\w-]+\.woff2$/);
      expect(existsSync(publicFonts(font.file.replace('/fonts/', ''))), font.file).toBe(true);
    }
    expect(fontsAstro).not.toMatch(/https?:\/\//);
  });

  it('AC-4: font-display: swap w każdej deklaracji @font-face', () => {
    expect(fontsAstro).toContain('font-display:swap;');
    expect(fontsAstro.match(/@font-face/g)).toHaveLength(1); // jedna, wspólna dla wszystkich wpisów szablonu
  });

  it('AC-4: preload tylko Inter 400 i Archivo', () => {
    expect(fontList.filter((f) => f.preload).map((f) => f.file)).toEqual([
      '/fonts/inter-400.woff2',
      '/fonts/archivo-variable.woff2',
    ]);
  });

  it('AC-4: licencje OFL leżą obok plików, Inter Display usunięty', () => {
    for (const license of ['OFL.txt', 'OFL-Archivo.txt', 'OFL-JetBrainsMono.txt']) {
      expect(readFileSync(publicFonts(license), 'utf8'), license).toContain('SIL Open Font License');
    }
    expect(existsSync(publicFonts('inter-display-600.woff2'))).toBe(false);
    expect(fontsAstro).not.toContain('Inter Display');
  });
});

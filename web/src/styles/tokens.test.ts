import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('./tokens.css', import.meta.url), 'utf8');

function token(name: string): string {
  const match = new RegExp(`--${name}:\\s*(#[0-9a-f]{6})\\s*;`, 'i').exec(css);
  if (!match) throw new Error(`Brak tokenu --${name}`);
  return match[1].toLowerCase();
}

function rawToken(name: string): string {
  const match = new RegExp(`--${name}:\\s*([^;]+);`).exec(css);
  if (!match) throw new Error(`Brak tokenu --${name}`);
  return match[1].trim();
}

/** Kontrast wg WCAG 2.x */
function contrast(a: string, b: string): number {
  const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** SPEC-014 §6.1 — tabela kolorów (wartości hex). */
const PALETTE: Record<string, string> = {
  bg: '#eef1f4',
  surface: '#ffffff',
  'surface-alt': '#e3e8ec',
  border: '#d5dbe1',
  'border-strong': '#c6ced6',
  text: '#12161a',
  'text-muted': '#56606b',
  'tag-text': '#3e4a56',
  accent: '#12161a',
  'accent-hover': '#2c343d',
  'on-accent': '#ffffff',
  dark: '#0e1114',
  gunmetal: '#171b20',
  'line-dark': '#2c343d',
  'line-dark-strong': '#3a434d',
  'on-dark': '#e9ecef',
  'on-dark-muted': '#aeb6bf',
  'on-dark-label': '#8a949d',
  highlight: '#c9a15a',
  'brass-text': '#8a6420',
  'brass-light': '#e9c77f',
  signal: '#e0482e',
  open: '#6fcf97',
  danger: '#a3281f',
};

describe('tokeny Gunmetal & Brass (SPEC-014 §6.1–6.3)', () => {
  it('AC-1: kolory dokładnie z tabeli §6.1', () => {
    const actual = Object.fromEntries(Object.keys(PALETTE).map((name) => [name, token(`color-${name}`)]));
    expect(actual).toEqual(PALETTE);
  });

  it('AC-1: kolory półprzezroczyste z §6.1', () => {
    expect(rawToken('color-header-bg')).toBe('color-mix(in srgb, var(--color-bg) 94%, transparent)');
    expect(rawToken('color-header-bg-dark')).toBe('color-mix(in srgb, var(--color-dark) 70%, transparent)');
    expect(rawToken('color-glass-dark')).toBe('color-mix(in srgb, var(--color-gunmetal) 72%, transparent)');
  });

  it('AC-1: typografia z §6.2', () => {
    expect(rawToken('font-heading')).toMatch(/^"Archivo", "Inter", system-ui/);
    expect(rawToken('font-body')).toMatch(/^"Inter", system-ui/);
    expect(rawToken('font-mono')).toBe('"JetBrains Mono", ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace');
    expect(rawToken('font-stretch-heading')).toBe('118%');
    expect([
      rawToken('font-weight-regular'),
      rawToken('font-weight-medium'),
      rawToken('font-weight-strong'),
      rawToken('font-weight-bold'),
    ]).toEqual(['400', '500', '600', '700']);
    expect(rawToken('text-display')).toBe('clamp(2.75rem, 1.6rem + 5.2vw, 5.75rem)');
    expect(rawToken('text-h1')).toBe('clamp(2.125rem, 1.6rem + 2.6vw, 3.75rem)');
    expect(rawToken('text-h2-display')).toBe('clamp(2.125rem, 1.5rem + 3vw, 3.5rem)');
    expect(rawToken('text-eyebrow')).toMatch(/^clamp\(0\.6875rem, .+, 0\.75rem\)$/);
    expect(rawToken('leading-display')).toBe('1');
    expect(rawToken('leading-tight')).toBe('1.15');
    expect(rawToken('tracking-display')).toBe('-0.02em');
    expect(rawToken('tracking-wide')).toBe('0.16em');
  });

  it('AC-1: promienie i pola dotyku z §6.3', () => {
    expect({
      sm: rawToken('radius-sm'),
      md: rawToken('radius-md'),
      lg: rawToken('radius-lg'),
      pill: rawToken('radius-pill'),
      tap: rawToken('tap-target'),
      tapLg: rawToken('tap-target-lg'),
    }).toEqual({ sm: '6px', md: '10px', lg: '20px', pill: '999px', tap: '44px', tapLg: '48px' });
  });

  it('AC-38: focus 3 px — na jasnym `text`, na ciemnym `brass`', () => {
    expect(rawToken('focus-ring')).toBe('3px solid var(--color-text)');
    expect(rawToken('focus-ring-dark')).toBe('3px solid var(--color-highlight)');
    expect(rawToken('focus-offset')).toBe('3px');
  });
});

describe('kontrast (SPEC-014 §6.4)', () => {
  // [tekst/element, tło]
  const textPairs: [string, string][] = [
    ['text', 'bg'],
    ['text', 'surface'],
    ['text', 'surface-alt'],
    ['text-muted', 'bg'],
    ['text-muted', 'surface'],
    ['text-muted', 'surface-alt'],
    ['tag-text', 'surface-alt'],
    ['brass-text', 'bg'],
    ['brass-text', 'surface'],
    ['on-accent', 'accent'],
    ['on-accent', 'accent-hover'],
    ['on-dark', 'dark'],
    ['on-dark', 'gunmetal'],
    ['on-dark-muted', 'dark'],
    ['on-dark-muted', 'gunmetal'],
    ['on-dark-label', 'dark'],
    ['on-dark-label', 'gunmetal'],
    ['highlight', 'dark'],
    ['highlight', 'gunmetal'],
    ['dark', 'highlight'],
    ['brass-light', 'gunmetal'],
    ['dark', 'brass-light'],
    ['brass-light', 'accent'],
    ['danger', 'bg'],
    ['danger', 'surface'],
  ];

  it.each(textPairs)('AC-2: tekst %s na %s ≥ 4,5:1', (fg, bg) => {
    expect(contrast(token(`color-${fg}`), token(`color-${bg}`))).toBeGreaterThanOrEqual(4.5);
  });

  const nonTextPairs: [string, string][] = [
    ['open', 'gunmetal'],
    ['signal', 'dark'],
    ['signal', 'gunmetal'],
    ['text-muted', 'surface'],
    ['highlight', 'dark'],
  ];

  it.each(nonTextPairs)('AC-2: element nietekstowy %s na %s ≥ 3:1', (fg, bg) => {
    expect(contrast(token(`color-${fg}`), token(`color-${bg}`))).toBeGreaterThanOrEqual(3);
  });

  it('ciemny przyklejony nagłówek nad jasną treścią: tekst on-dark ≥ 4,5:1', () => {
    // `--color-header-bg-dark` = dark 70 % nad najjaśniejszym tłem pod spodem (surface, biel)
    const over = (fg: string, bg: string, alpha: number) =>
      '#' +
      [1, 3, 5]
        .map((i) => Math.round(parseInt(fg.slice(i, i + 2), 16) * alpha + parseInt(bg.slice(i, i + 2), 16) * (1 - alpha)))
        .map((c) => c.toString(16).padStart(2, '0'))
        .join('');
    const background = over(token('color-dark'), token('color-surface'), 0.7);
    expect(contrast(token('color-on-dark'), background)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token('color-on-dark-label'), background)).toBeLessThan(4.5); // dlatego nie w nagłówku
  });

  it('AC-2: zmierzone wartości z §6.4 (kontrola obliczeń)', () => {
    const measured: [string, string, number][] = [
      ['text', 'bg', 16.0],
      ['brass-text', 'bg', 4.72],
      ['on-dark-label', 'gunmetal', 5.6],
      ['highlight', 'dark', 7.87],
      ['signal', 'gunmetal', 4.23],
    ];
    for (const [fg, bg, value] of measured) {
      expect(contrast(token(`color-${fg}`), token(`color-${bg}`)), `${fg}/${bg}`).toBeCloseTo(value, 1);
    }
  });
});

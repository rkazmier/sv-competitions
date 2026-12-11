import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cssTokenValue } from './css-tokens';

describe('cssTokenValue', () => {
  it('AC-5: theme-color czytany z --color-bg w tokens.css', () => {
    const css = readFileSync(new URL('../styles/tokens.css', import.meta.url), 'utf8');
    expect(cssTokenValue(css, 'color-bg')).toBe('#eef1f4');
  });

  it('rzuca błąd dla brakującego tokenu', () => {
    expect(() => cssTokenValue(':root { --a: 1; }', 'b')).toThrow('--b');
  });
});

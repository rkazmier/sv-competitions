import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * DESIGN.md (katalog główny repo) opisuje wygląd dla agentów.
 * Jego tokeny kolorów, promieni i odstępów muszą być identyczne z tokens.css.
 */
const css = readFileSync(new URL('./tokens.css', import.meta.url), 'utf8');
const designMd = readFileSync(new URL('../../../DESIGN.md', import.meta.url), 'utf8');
const frontMatter = /^---\n([\s\S]*?)\n---/.exec(designMd)?.[1] ?? '';

/** Pary `klucz: wartość` z bloku YAML o danej nazwie (np. `colors:`), pierwszy poziom wcięcia. */
function yamlBlock(name: string): Record<string, string> {
  const block = new RegExp(`^${name}:\\n((?:  [^\\n]*\\n?)*)`, 'm').exec(frontMatter)?.[1] ?? '';
  const entries = [...block.matchAll(/^ {2}"?([\w-]+)"?:\s*"?([^"\n]+)"?$/gm)];
  return Object.fromEntries(entries.map(([, key, value]) => [key, value.trim()]));
}

function cssToken(name: string): string | undefined {
  return new RegExp(`--${name}:\\s*([^;]+);`).exec(css)?.[1].trim();
}

describe('DESIGN.md zgodny z tokens.css', () => {
  it('ma front matter z kolorami', () => {
    expect(Object.keys(yamlBlock('colors')).length).toBeGreaterThan(0);
  });

  it('AC-3: kolory', () => {
    for (const [key, value] of Object.entries(yamlBlock('colors'))) {
      expect(cssToken(`color-${key}`)?.toLowerCase(), `colors.${key}`).toBe(value.toLowerCase());
    }
  });

  it('AC-3: każdy kolor hex z tokens.css jest w DESIGN.md', () => {
    const cssColors = [...css.matchAll(/--color-([\w-]+):\s*#[0-9a-f]{6}\s*;/gi)].map(([, name]) => name);
    expect(cssColors.length).toBeGreaterThan(0);
    expect(Object.keys(yamlBlock('colors')).sort()).toEqual(cssColors.sort());
  });

  it('AC-3: promienie', () => {
    const rounded = yamlBlock('rounded');
    expect(Object.keys(rounded).length).toBeGreaterThan(0);
    for (const [key, value] of Object.entries(rounded)) {
      expect(cssToken(`radius-${key}`), `rounded.${key}`).toBe(value);
    }
  });

  it('AC-3: odstępy', () => {
    const names: Record<string, string> = {
      section: 'space-section',
      'tap-target': 'tap-target',
      'tap-target-lg': 'tap-target-lg',
    };
    const spacing = yamlBlock('spacing');
    expect(Object.keys(spacing).length).toBeGreaterThan(0);
    for (const [key, value] of Object.entries(spacing)) {
      expect(cssToken(names[key] ?? `space-${key}`), `spacing.${key}`).toBe(value);
    }
  });
});

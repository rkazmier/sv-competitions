import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { beforeAll, describe, expect, it } from 'vitest';
import { t } from '../i18n';
import BaseLayout from '../layouts/BaseLayout.astro';
import Reticle from './Reticle.astro';
import SiteFooter from './SiteFooter.astro';
import SiteHeader from './SiteHeader.astro';

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');
/** Sama zawartość <style> komponentu Astro */
const styleOf = (source: string) => source.match(/<style>([\s\S]*)<\/style>/)![1];

const baseCss = read('../styles/base.css');
const tokensCss = read('../styles/tokens.css');
const footerSource = styleOf(read('./SiteFooter.astro'));
const headerSource = styleOf(read('./SiteHeader.astro'));

/** Deklaracje wszystkich reguł CSS obejmujących selektor lub listę selektorów (porównanie bez białych znaków). */
function rule(css: string, selector: string): string {
  const normalized = selector.replace(/\s+/g, ' ').trim();
  const bodies = [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter((match) => {
      const selectors = match[1].split(',').map((s) => s.replace(/\s+/g, ' ').trim());
      return selectors.join(', ') === normalized || selectors.includes(normalized);
    })
    .map((match) => match[2]);
  if (bodies.length === 0) throw new Error(`Brak reguły ${selector}`);
  return bodies.join('\n');
}

let container: AstroContainer;
beforeAll(async () => {
  container = await AstroContainer.create();
});

describe('stopka (SPEC-014 §6.6)', () => {
  it('AC-35: marka w Archivo, adres, e-mail jako mailto i linki do regulaminów, polityki, godzin i steel-valley.pl', async () => {
    const html = await container.renderToString(SiteFooter);
    expect(html).toMatch(/<p class="footer-name"[^>]*>Steel Valley Long Range<\/p>/);
    expect(rule(footerSource, '.footer-name')).toContain('font-family: var(--font-heading)');
    expect(html).toContain('Morawy Wielkie 67, 06-316');
    expect(html).toMatch(/<a href="mailto:rkazmierowski@gmail\.com"[^>]*>rkazmierowski@gmail\.com<\/a>/);

    const links = [...html.matchAll(/<li[^>]*><a href="([^"]+)"[^>]*>([^<]+)<\/a><\/li>/g)].map(([, href, label]) => [href, label]);
    expect(links).toEqual([
      ['/regulamin-strzelnicy/', 'Regulamin strzelnicy'],
      ['/regulamin-sprzedazy/', 'Regulamin sprzedaży'],
      ['/polityka-prywatnosci/', 'Polityka prywatności'],
      ['/oferta/#godziny', 'Godziny otwarcia'],
      ['https://steel-valley.pl', 'steel-valley.pl'],
    ]);
    // Bez landmarku <nav> — nie koliduje z menu panelu (AC-37)
    expect(html).not.toContain('<nav');
  });

  it('AC-35: linki podkreślone i ≥ 44 px, ciemne tło, copyright w on-dark-label', async () => {
    const link = rule(footerSource, 'a');
    expect(link).toContain('text-decoration: underline');
    expect(link).toContain('min-height: var(--tap-target)');
    expect(rule(footerSource, 'a:hover')).toContain('text-decoration-thickness: 2px');
    expect(rule(footerSource, '.site-footer')).toContain('background: var(--color-dark)');
    expect(rule(footerSource, '.footer-copyright')).toContain('color: var(--color-on-dark-label)');
    const html = await container.renderToString(SiteFooter);
    expect(html).toMatch(/<footer class="site-footer on-dark"/);
    expect(html).toContain(t('footer.copyright', { year: new Date().getFullYear() }));
  });
});

describe('nagłówek (SPEC-014 §6.6)', () => {
  it('wariant domyślny jasny, `dark` dostaje klasę `.on-dark`', async () => {
    const light = await container.renderToString(SiteHeader, { props: { navLabel: 'Menu' } });
    expect(light).toMatch(/<header class="site-header"[^>]*data-variant="light"/);
    expect(light).not.toContain('on-dark');

    const dark = await container.renderToString(SiteHeader, { props: { navLabel: 'Menu', variant: 'dark' } });
    expect(dark).toMatch(/<header class="site-header site-header-dark on-dark"[^>]*data-variant="dark"/);
    expect(rule(headerSource, '.site-header-dark')).toContain('background: var(--color-header-bg-dark)');
    // „LONG RANGE” czytelny także, gdy przyklejony nagłówek jest nad jasną treścią
    expect(rule(headerSource, '.site-header-dark .wordmark-secondary')).toContain('color: var(--color-on-dark)');
  });

  it('BaseLayout: ciemny nagłówek tylko na /', async () => {
    const render = (path: string) =>
      container.renderToString(BaseLayout, { request: new Request(`https://example.test${path}`) });
    const home = await render('/');
    expect(home).toContain('data-variant="dark"');
    expect(home).toContain('<meta name="theme-color" content="#0e1114">'); // pasek przeglądarki jak ciemny nagłówek
    for (const path of ['/oferta/', '/regulamin-strzelnicy/', '/konto/']) {
      const html = await render(path);
      expect(html, path).toContain('data-variant="light"');
      expect(html, path).toContain('<meta name="theme-color" content="#eef1f4">');
    }
  });

  it('AC-42: bez backdrop-filter tło nagłówka jest nieprzezroczyste (ciemny → gunmetal)', () => {
    const block = headerSource.match(/@supports not \(\(backdrop-filter: blur\(1px\)\) or \(-webkit-backdrop-filter: blur\(1px\)\)\) \{([\s\S]*?)\n {2}\}/);
    expect(block).not.toBeNull();
    expect(rule(block![1], '.site-header-dark')).toContain('background: var(--color-gunmetal)');
    expect(rule(block![1], '.site-header')).toContain('background: var(--color-bg)');
  });

  it('AC-41: pozycje menu ≥ 44 px', () => {
    expect(rule(headerSource, '.site-nav :global(a), .site-nav :global(.nav-button)')).toContain('min-height: var(--tap-target)');
  });
});

describe('znak marki (SPEC-015)', () => {
  /** Wszystkie <img> znaku w HTML (nagłówek: `.brand-mark`, stopka: `.footer-mark`) */
  const markImgs = (html: string, cls: string) => [...html.matchAll(new RegExp(`<img class="${cls}"[^>]*>`, 'g'))].map((m) => m[0]);
  const renderPage = (path: string) => container.renderToString(BaseLayout, { request: new Request(`https://example.test${path}`) });

  it('AC-4: nagłówek `light` (strony poza / i panel) pokazuje plik na jasne tło', async () => {
    const light = await container.renderToString(SiteHeader, { props: { navLabel: 'Menu' } });
    const [img] = markImgs(light, 'brand-mark');
    expect(img).toMatch(/src="[^"]*\/steel-valley-znak-jasne-tlo\.svg[^"]*"/);
    for (const path of ['/oferta/', '/konto/']) {
      expect(markImgs(await renderPage(path), 'brand-mark')[0], path).toContain('steel-valley-znak-jasne-tlo');
    }
  });

  it('AC-5: nagłówek `dark` (/) pokazuje plik na ciemne tło', async () => {
    const dark = await container.renderToString(SiteHeader, { props: { navLabel: 'Menu', variant: 'dark' } });
    expect(markImgs(dark, 'brand-mark')).toHaveLength(1);
    expect(markImgs(dark, 'brand-mark')[0]).toMatch(/src="[^"]*\/steel-valley-znak-ciemne-tlo\.svg[^"]*"/);
    expect(markImgs(await renderPage('/'), 'brand-mark')[0]).toContain('steel-valley-znak-ciemne-tlo');
  });

  it('AC-6: stopka pokazuje plik na ciemne tło obok nazwy', async () => {
    const html = await container.renderToString(SiteFooter);
    expect(html).toMatch(
      /<div class="footer-title"[^>]*>\s*<img class="footer-mark" src="[^"]*\/steel-valley-znak-ciemne-tlo\.svg[^"]*"[^>]*>\s*<p class="footer-name"[^>]*>Steel Valley Long Range<\/p>/,
    );
    const title = rule(footerSource, '.footer-title');
    expect(title).toContain('display: flex');
    expect(title).toContain('align-items: center');
    expect(title).toContain('gap: var(--space-3)');
  });

  it('AC-7: znak 2.5rem, szerokość auto, bez filter; nigdzie < 24 px', () => {
    for (const [source, selector] of [
      [headerSource, '.brand-mark'],
      [footerSource, '.footer-mark'],
    ] as const) {
      const css = rule(source, selector);
      expect(css, selector).toContain('height: 2.5rem');
      expect(css, selector).toContain('width: auto');
      expect(css, selector).not.toMatch(/(^|[^-])filter/);
    }
    // Żadna reguła znaku (także w media query) nie zmienia jego rozmiaru ani nie dodaje filtra
    for (const source of [headerSource, footerSource]) {
      for (const match of source.matchAll(/\.(?:brand|footer)-mark[^{]*\{([^}]*)\}/g)) {
        expect(match[1]).not.toContain('filter');
        const heights = [...match[1].matchAll(/(?:^|[\s;])(?:min-|max-)?height:\s*([^;]+);/g)].map((m) => m[1].trim());
        expect(heights).toEqual(['2.5rem']);
      }
    }
  });

  it('AC-9: linki ikon w <head> bez zmian', async () => {
    const html = await renderPage('/oferta/');
    const icons = [...html.matchAll(/<link rel="icon"[^>]*>/g)].map((m) => m[0]);
    expect(icons).toEqual(['<link rel="icon" href="/favicon.ico" sizes="32x32">', '<link rel="icon" href="/favicon.svg" type="image/svg+xml">']);
    expect(html).not.toMatch(/apple-touch-icon|rel="manifest"/);
  });

  it('AC-10, AC-11: <img> znaku z alt="" oraz width/height; etykieta linku marki bez zmian', async () => {
    const header = await container.renderToString(SiteHeader, { props: { navLabel: 'Menu' } });
    expect(header).toContain(`<a class="brand" href="/" aria-label="${t('layout.homeLabel')}"`);
    const footer = await container.renderToString(SiteFooter);
    for (const img of [...markImgs(header, 'brand-mark'), ...markImgs(footer, 'footer-mark')]) {
      expect(img).toContain('alt=""');
      expect(img).toMatch(/width="120"/);
      expect(img).toMatch(/height="120"/);
    }
  });
});

describe('fokus i pola dotyku (SPEC-014 AC-38, AC-41)', () => {
  it('AC-38: obrys 3 px, offset 3 px — `text` na jasnym, `highlight` na ciemnym', () => {
    expect(tokensCss).toContain('--focus-ring: 3px solid var(--color-text);');
    expect(tokensCss).toContain('--focus-ring-dark: 3px solid var(--color-highlight);');
    expect(tokensCss).toContain('--focus-offset: 3px;');
    expect(rule(baseCss, ':focus-visible')).toContain('outline: var(--focus-ring)');
    expect(rule(baseCss, '.on-dark :focus-visible')).toContain('outline: var(--focus-ring-dark)');
  });

  it('AC-41: przyciski ≥ 44 px, przyciski główne w hero / Ofercie / pasku ≥ 48 px, pigułki ≥ 44 px', () => {
    expect(rule(baseCss, '.button')).toContain('min-height: var(--tap-target)');
    expect(rule(baseCss, '.chip')).toContain('min-height: var(--tap-target)');
    expect(rule(baseCss, '.radio-card')).toContain('min-height: 72px');
    const large = rule(baseCss, '.button-lg, .on-dark .button-primary, .sticky-bar .button');
    expect(large).toContain('min-height: var(--tap-target-lg)');
    expect(tokensCss).toContain('--tap-target-lg: 48px;');
  });
});

describe('komponenty bazowe (SPEC-014 §6.5)', () => {
  it.each([
    ['.button', ['background: var(--color-surface)', 'color: var(--color-text)', 'solid var(--color-text-muted)']],
    ['.button-primary', ['background: var(--color-accent)', 'color: var(--color-on-accent)']],
    ['.on-dark .button', ['background: transparent', 'color: var(--color-on-dark)', 'border-color: var(--color-line-dark-strong)']],
    ['.on-dark .button:hover', ['border-color: var(--color-highlight)']],
    ['.on-dark .button-primary', ['background: var(--color-highlight)', 'color: var(--color-dark)']],
    ['.on-dark .button-primary:hover', ['background: var(--color-brass-light)']],
    ['.card-dark', ['background: var(--color-gunmetal)', 'solid var(--color-line-dark)']],
    ['.tag', ['background: var(--color-surface-alt)', 'color: var(--color-tag-text)']],
    ['.tag-brand', ['background: var(--color-accent)', 'color: var(--color-brass-light)']],
    ['.chip', ['border-radius: var(--radius-pill)', 'solid var(--color-border-strong)']],
    [".chip[aria-pressed='true']", ['background: var(--color-accent)', 'color: var(--color-on-accent)']],
    ['.radio-card:has(:checked)', ['background: var(--color-accent)', 'color: var(--color-on-accent)']],
    ['.sticky-bar', ['position: sticky', 'bottom: 0', 'env(safe-area-inset-bottom)', 'solid var(--color-border)']],
    // SPEC-017 AC-4: tylko `.eyebrow`, te same deklaracje
    ['.eyebrow', ['font-family: var(--font-mono)', 'color: var(--color-brass-text)', 'letter-spacing: var(--tracking-wide)']],
  ])('%s', (selector, declarations) => {
    const body = rule(baseCss, selector);
    for (const declaration of declarations) expect(body).toContain(declaration);
  });

  it('AC-40: celownik pomijany przez czytniki ekranu, kolory z tokenów', async () => {
    const html = await container.renderToString(Reticle, { props: { class: 'corner' } });
    expect(html).toMatch(/<svg[^>]*class="reticle corner"/);
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('focusable="false"');
    expect(html).toContain('stroke="currentColor"');
  });
});

describe('nagłówek: bieżąca pozycja menu (#286, WCAG 1.4.11)', () => {
  it('jasny wariant — linia w kolorze tekstu (zostaje przy forced-colors), ciemny — mosiężna', () => {
    const current = rule(headerSource, ".site-nav :global(a[aria-current='page'])");
    expect(current).toContain('text-decoration: underline');
    expect(current).toContain('text-decoration-color: currentColor');
    expect(current).toContain('text-decoration-thickness: 2px');
    const dark = rule(headerSource, ".site-header-dark .site-nav :global(a[aria-current='page'])");
    expect(dark).toContain('text-decoration-color: var(--color-highlight)');
  });
});

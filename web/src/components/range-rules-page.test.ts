import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { beforeAll, describe, expect, it } from 'vitest';
import { t } from '../i18n';
import { rulesChapters } from '../lib/range-rules';
import RangeRulesPage from '../pages/regulamin-strzelnicy/index.astro';
import RangeRulesText from './RangeRulesText.astro';
import SiteFooter from './SiteFooter.astro';
import rangeRulesPageSource from '../pages/regulamin-strzelnicy/index.astro?raw';

let container: AstroContainer;
beforeAll(async () => {
  container = await AstroContainer.create();
});

const chapterTitles = rulesChapters(t('rangeSign.rulesBody'))
  .map((chapter) => chapter.title)
  .filter(Boolean);

describe('regulamin strzelnicy (SPEC-014 §6.8)', () => {
  it('RangeRulesText: domyślnie rozdziały jako h4 (książka pobytu bez zmian)', async () => {
    const html = await container.renderToString(RangeRulesText);
    expect(html.match(/<h4[^>]*>/g)).toHaveLength(chapterTitles.length);
    expect(html).not.toMatch(/<h2[\s>]/);
  });

  it('AC-32: H1 „Regulamin strzelnicy”, rozdziały jako h2, treść z rangeSign.rulesBody, kolumna 44rem', async () => {
    const html = await container.renderToString(RangeRulesPage, { request: new Request('https://example.test/regulamin-strzelnicy/') });
    expect(html).toMatch(/<h1[^>]*>Regulamin strzelnicy<\/h1>/);
    expect(html.match(/<h2[^>]*>/g)).toHaveLength(chapterTitles.length);
    expect(html).not.toMatch(/<h4[\s>]/);
    expect(html).toContain('Regulamin użytkowania strzelnicy w miejscowości Morawy Wielkie');
    expect(html).toContain('Strzelanie rozpoczyna się wyłącznie na komendę prowadzącego strzelanie.');
    expect(html).toMatch(/class="container range-rules-page"/);
    expect(rangeRulesPageSource).toMatch(/\.range-rules-page \{\s*max-width: calc\(var\(--container-narrow\)/);
  });

  it('AC-34: tytuł „Regulamin strzelnicy — Steel Valley”, strona indeksowana (canonical, bez noindex)', async () => {
    const html = await container.renderToString(RangeRulesPage, { request: new Request('https://example.test/regulamin-strzelnicy/') });
    // Sufiks tytułu = `site.name` („Steel Valley Long Range”, #188), jak na pozostałych stronach.
    expect(html).toContain(`<title>Regulamin strzelnicy — ${t('site.name')}</title>`);
    expect(t('site.name')).toMatch(/^Steel Valley/);
    expect(html).toMatch(/<link rel="canonical" href="https:\/\/events\.steel-valley\.pl\/regulamin-strzelnicy\/"/);
    expect(html).not.toContain('noindex');
  });

  it('AC-33: stopka ma link „Regulamin strzelnicy” do /regulamin-strzelnicy/', async () => {
    const html = await container.renderToString(SiteFooter);
    expect(html).toMatch(/<a href="\/regulamin-strzelnicy\/"[^>]*>Regulamin strzelnicy<\/a>/);
  });
});

import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { describe, expect, it, vi } from 'vitest';
import { t } from '../i18n';
import type { CompetitionRow } from '../lib/competition-page';
import type { PublicData } from '../lib/public-data';

// SPEC-014 §6.7: hero, karta „Najbliższe zawody”, linijka dystansu i pasek statusu strony głównej.
const data: PublicData = { competitions: [], events: [], publicUrl: (path) => path };
vi.mock('../lib/public-data', () => ({ loadPublicData: async () => data }));

const { default: IndexPage } = await import('../pages/index.astro');

const competition = (overrides: Partial<CompetitionRow> = {}): CompetitionRow => ({
  id: 'c1',
  slug: 'puchar-steel-valley',
  name: 'Puchar Steel Valley',
  starts_on: '2999-06-14',
  ends_on: '2999-06-15',
  description: null,
  matchbook_path: null,
  status: 'published',
  discipline: { name: 'F-Class' },
  rulebook: null,
  schedule_items: [{ id: 's1', day: '2999-06-14', time: '08:30:00', description: 'Odprawa', position: 0 }],
  ...overrides,
});

async function render(competitions: CompetitionRow[]): Promise<string> {
  data.competitions = competitions;
  data.events = [];
  const container = await AstroContainer.create();
  return container.renderToString(IndexPage, { request: new Request('http://localhost/') });
}

/** Fragment HTML elementu z danym atrybutem (do pierwszego zamknięcia `</tag>` tego samego poziomu — wystarczy dla prostych bloków). */
function block(html: string, marker: string, tag: string): string {
  const start = html.lastIndexOf(`<${tag}`, html.indexOf(marker));
  return html.slice(start, html.indexOf(`</${tag}>`, html.indexOf(marker)) + tag.length + 3);
}

describe('strona główna — hero (SPEC-014 AC-6)', () => {
  it('AC-6: ciemne hero z eyebrow, H1 z „daleko stąd.” w mosiądzu, lead i przyciski', async () => {
    const html = await render([]);
    expect(html).toMatch(/<section[^>]*class="hero on-dark[^"]*"/);
    expect(html).toContain('Morawy Wielkie · strzelnica długodystansowa');
    expect(html).toMatch(/<h1[^>]*>\s*Precyzja, która zaczyna się <span class="brass"[^>]*>daleko stąd\.<\/span>\s*<\/h1>/);
    expect(html.match(/<h1\b/g)).toHaveLength(1);
    expect(html).toContain(
      'Strzelnica długodystansowa w Morawach Wielkich. Sprawdź kalendarz zawodów i wydarzeń, kup karnet albo wejście i pokaż kod QR przy stanowisku.',
    );
    // Strzałka (twarda spacja + „→”) ukryta przed czytnikami — nazwa linku to sam tekst
    expect(t('home.ctaArrow')).toBe(`${String.fromCharCode(0xa0)}→`);
    expect(html).toMatch(/<a class="button button-primary"[^>]*href="#kalendarz"[^>]*>\s*Zobacz kalendarz<span aria-hidden="true"[^>]*>[^<]→<\/span>/);
    expect(html).toMatch(/<a class="button"[^>]*href="\/oferta\/"[^>]*>Kup karnet<\/a>/);
    expect(html).toMatch(/<section[^>]*id="kalendarz"/);
  });
});

describe('strona główna — karta „Najbliższe zawody” (SPEC-014 AC-7…AC-9)', () => {
  it('AC-7: nazwa, dyscyplina, Data (zakres), Start i „Szczegóły zawodów →” do /zawody/<slug>/; bez miejsc i zapisów', async () => {
    const html = await render([competition(), competition({ id: 'c2', slug: 'pozniej', name: 'Późniejsze', starts_on: '2999-07-01', ends_on: null })]);
    const card = block(html, 'data-next-competition="present"', 'section');
    expect(card).toContain('Najbliższe zawody');
    expect(card).toContain('Puchar Steel Valley');
    expect(card).not.toContain('Późniejsze');
    expect(card).toContain('F-Class');
    expect(card).toMatch(/<dt[^>]*>Data<\/dt>\s*<dd[^>]*><time datetime="2999-06-14"[^>]*>14–15 czerwca 2999<\/time>/);
    expect(card).toMatch(/<dt[^>]*>Start<\/dt>\s*<dd[^>]*>08:30<\/dd>/);
    expect(card).toMatch(/href="\/zawody\/puchar-steel-valley\/"[^>]*>\s*Szczegóły zawodów<span class="visually-hidden"[^>]*>: Puchar Steel Valley<\/span>/);
    expect(card).not.toMatch(/Miejsc|Zapisy otwarte/);
  });

  it('AC-8: brak godziny w harmonogramie — bez komórki „Start”, siatka 1 kolumna', async () => {
    const html = await render([competition({ schedule_items: [] })]);
    const card = block(html, 'data-next-competition="present"', 'section');
    expect(card).not.toContain('>Start<');
    expect(card).not.toContain('data-next-start');
    expect(card).not.toContain('next-facts--with-start');
    expect(card).not.toContain('—');
  });

  it('AC-9: brak nadchodzących opublikowanych zawodów — tekst zamiast karty z siatką', async () => {
    const html = await render([competition({ starts_on: '2000-01-01', ends_on: null }), competition({ id: 'd', slug: 'd', status: 'draft' })]);
    const card = block(html, 'data-next-competition="empty"', 'section');
    expect(card).toContain('Nowe zawody pojawią się w kalendarzu wkrótce.');
    expect(card).not.toContain('<dl');
    expect(card).not.toContain('Szczegóły zawodów');
  });
});

describe('strona główna — pasek statusu (SPEC-014 AC-10, AC-11)', () => {
  it('AC-10: Dziś, adres, liczba wpisów w miesiącu, link do regulaminu strzelnicy', async () => {
    const html = await render([competition({ starts_on: '2000-01-01', ends_on: '2999-01-01' })]);
    const bar = block(html, 'data-range-status', 'section');
    expect(bar).toContain('aria-label="Informacje o strzelnicy"');
    expect(bar).toMatch(/<dt[^>]*>Dziś<\/dt>/);
    expect(bar).toContain('Wczytywanie godzin…');
    expect(bar).toMatch(/<dt[^>]*>Adres<\/dt>\s*<dd[^>]*>Morawy Wielkie 67, 06-316<\/dd>/);
    // Zawody trwające dziś liczą się do bieżącego miesiąca
    expect(bar).toMatch(/<dt[^>]*>W tym miesiącu<\/dt>\s*<dd[^>]*>1 wydarzenie<\/dd>/);
    expect(bar).toMatch(/href="\/regulamin-strzelnicy\/"[^>]*>Regulamin strzelnicy<\/a>/);
  });

  it('AC-10: pusty miesiąc — „Brak wydarzeń”', async () => {
    const html = await render([]);
    expect(block(html, 'data-range-status', 'section')).toContain('Brak wydarzeń');
  });

  it('AC-11: bez JavaScriptu / przed wczytaniem — link „Godziny otwarcia” do /oferta/#godziny, wczytywanie ukryte', async () => {
    const html = await render([]);
    const bar = block(html, 'data-range-status', 'section');
    expect(bar).toMatch(/<a href="\/oferta\/#godziny"[^>]*data-status-fallback[^>]*>Godziny otwarcia<\/a>/);
    expect(bar).toMatch(/<span data-status-loading hidden[^>]*>Wczytywanie godzin…<\/span>/);
  });
});

describe('strona główna — motywy dekoracyjne (SPEC-014 AC-40)', () => {
  it('AC-40: poziomice i celownik — aria-hidden i focusable="false"; linijka dystansu cała aria-hidden', async () => {
    const html = await render([competition()]);
    const svgs = html.match(/<svg\b[^>]*>/g) ?? [];
    expect(svgs.length).toBeGreaterThanOrEqual(2);
    for (const svg of svgs) {
      expect(svg).toContain('aria-hidden="true"');
      expect(svg).toContain('focusable="false"');
    }
    expect(html).toMatch(/<div class="ruler-band on-dark[^"]*" aria-hidden="true" data-distance-ruler/);
    const ruler = html.slice(html.indexOf('data-distance-ruler'), html.indexOf('data-range-status'));
    expect(ruler).toContain('0 m');
    expect(ruler).toContain('1000 m');
  });
});

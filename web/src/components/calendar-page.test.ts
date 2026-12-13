import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { describe, expect, it, vi } from 'vitest';
import type { PublicData } from '../lib/public-data';

// Test strony `/` leży poza src/pages — pliki .ts w pages Astro traktuje jak endpointy.
const data: PublicData = { competitions: [], events: [], publicUrl: (path) => path };
vi.mock('../lib/public-data', () => ({ loadPublicData: async () => data }));

const { default: IndexPage } = await import('../pages/index.astro');

describe('kalendarz /', () => {
  it('AC-36: brak nadchodzących wpisów — „Brak zaplanowanych wydarzeń. Zajrzyj wkrótce.”', async () => {
    data.events = [
      {
        id: 'e1',
        name: 'Minione',
        starts_on: '2000-01-01',
        ends_on: null,
        description: null,
        external_url: 'https://example.com',
        status: 'published',
        category: { name: 'K' },
      },
    ];
    const container = await AstroContainer.create();
    const html = await container.renderToString(IndexPage);
    expect(html).toContain('Brak zaplanowanych wydarzeń. Zajrzyj wkrótce.');
    expect(html).not.toContain('Minione');
    expect(html).not.toContain('entry-card');
  });

  it('AC-25: odwołane wydarzenie — plakietka „Odwołane” i powód, bez ceny, „Kup wejściówkę” i liczby miejsc', async () => {
    data.events = [
      {
        id: 'e2',
        name: 'Piknik odwołany',
        starts_on: '2999-03-14',
        ends_on: null,
        description: null,
        external_url: null,
        status: 'published',
        access_mode: 'paid',
        ticket_price: 5000,
        capacity: 20,
        cancelled_at: '2999-03-01T10:00:00Z',
        cancel_reason: 'Awaria <kulochwytu>',
        category: { name: 'K' },
      },
    ];
    const container = await AstroContainer.create();
    const html = await container.renderToString(IndexPage);
    expect(html).toContain('Piknik odwołany');
    expect(html).toContain('Odwołane');
    expect(html).toContain('Powód: Awaria &lt;kulochwytu&gt;');
    expect(html).not.toContain('Kup wejściówkę');
    expect(html).not.toContain('data-ticket-event');
    expect(html).not.toContain('50,00');
  });
});

describe('kalendarz / — wiersze i filtry kategorii (SPEC-014)', () => {
  const event = (id: string, name: string, startsOn: string, category: string): PublicData['events'][number] => ({
    id,
    name,
    starts_on: startsOn,
    ends_on: null,
    description: null,
    external_url: null,
    status: 'published',
    category: { name: category },
  });

  async function render(): Promise<string> {
    data.competitions = [];
    data.events = [
      event('e1', 'Szkolenie', '2999-03-14', 'Szkolenia'),
      event('e2', 'Dzień otwarty', '2999-04-02', 'Dni otwarte'),
      event('e3', 'Ćwiczenia', '2999-04-03', 'Ćwiczenia'),
      event('e4', 'Drugie szkolenie', '2999-04-09', 'Szkolenia'),
    ];
    const container = await AstroContainer.create();
    return container.renderToString(IndexPage);
  }

  it('SPEC-017 AC-1, AC-4, AC-6: H2 „Kalendarz” pierwszym elementem sekcji, bez numeru „01 — Kalendarz strzelnicy”', async () => {
    const html = await render();
    expect(html).toMatch(/<div class="container calendar"[^>]*>\s*<h2 id="kalendarz-title"[^>]*>Kalendarz<\/h2>/);
    // AC-4: w `web/src` nie ma nazwy usuniętej klasy, stąd `.` zamiast łącznika
    expect(html).not.toMatch(/section.number/);
    expect(html).not.toMatch(/01\s— Kalendarz strzelnicy/);
  });

  it('AC-13: pigułki „Wszystkie”, „Zawody Steel Valley” i kategorie obecne we wpisach (alfabetycznie pl), „Wszystkie” wybrana', async () => {
    const html = await render();
    const chips = [...html.matchAll(/<button type="button" class="chip" data-filter="([^"]+)" aria-pressed="(true|false)"[^>]*>([^<]+)<\/button>/g)];
    expect(chips.map(([, key, , label]) => [key, label])).toEqual([
      ['all', 'Wszystkie'],
      ['competition', 'Zawody Steel Valley'],
      ['category:Ćwiczenia', 'Ćwiczenia'],
      ['category:Dni otwarte', 'Dni otwarte'],
      ['category:Szkolenia', 'Szkolenia'],
    ]);
    expect(chips.map(([, , pressed]) => pressed)).toEqual(['true', 'false', 'false', 'false', 'false']);
    expect(html).toMatch(/role="group" aria-label="Filtruj według kategorii"/);
  });

  it('AC-14: komunikat wyniku filtra w role="status"; wiersze z kluczem filtra', async () => {
    const html = await render();
    expect(html).toMatch(/<p class="calendar-filter-status" role="status" data-filter-status/);
    expect(html.match(/<li data-filter-key="category:Szkolenia"/g)).toHaveLength(2);
  });

  it('AC-15: przycisk „Pokaż wszystkie” przygotowany i ukryty', async () => {
    const html = await render();
    expect(html).toMatch(/<p class="calendar-filter-empty" data-filter-empty hidden[^>]*>\s*<button type="button" class="button" data-filter-reset[^>]*>Pokaż wszystkie<\/button>/);
  });

  it('AC-16: bez JS filtry ukryte (hidden z buildu), pełna lista widoczna', async () => {
    const html = await render();
    expect(html).toMatch(/<div class="calendar-filters" data-calendar-filters hidden/);
    expect(html.match(/<article class="entry-card/g)).toHaveLength(4);
    expect(html).not.toMatch(/<li data-filter-key[^>]*hidden/);
  });

  it('AC-17: wpisy w jednej białej karcie na miesiąc', async () => {
    const html = await render();
    expect(html.match(/<ul class="card calendar-entries"/g)).toHaveLength(2);
  });

  it('AC-36: pusty kalendarz — bez filtrów', async () => {
    data.events = [];
    const container = await AstroContainer.create();
    const html = await container.renderToString(IndexPage);
    expect(html).not.toContain('data-calendar-filters');
  });
});

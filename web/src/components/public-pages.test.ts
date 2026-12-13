import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { beforeAll, describe, expect, it } from 'vitest';
import type { CalendarEntry } from '../lib/calendar';
import { competitionEntry, eventEntry, toCompetitionView, type CompetitionRow, type EventRow } from '../lib/competition-page';
import CalendarCard from './CalendarCard.astro';
import CompetitionDetails from './CompetitionDetails.astro';

let container: AstroContainer;
beforeAll(async () => {
  container = await AstroContainer.create();
});

const competition: CalendarEntry = {
  kind: 'competition',
  id: 'c1',
  name: 'Puchar <Stali>',
  startsOn: '2027-06-14',
  endsOn: '2027-06-15',
  status: 'published',
  label: 'Dyscyplina X',
  slug: '2027-06-14-puchar-stali',
};

const event: CalendarEntry = {
  kind: 'event',
  id: 'e1',
  name: 'Dzień otwarty',
  startsOn: '2027-06-14',
  endsOn: null,
  status: 'published',
  label: 'Kategoria Y',
  description: 'Pierwszy <script>alert(1)</script>\n\nDrugi',
  externalUrl: 'https://example.com/a?b=1&c=2',
};

describe('karta zawodów w kalendarzu', () => {
  it('AC-42: etykieta „Zawody Steel Valley”, termin, nazwa, dyscyplina, link do /zawody/<slug>/', async () => {
    const html = await container.renderToString(CalendarCard, { props: { entry: competition } });
    expect(html).toContain('Zawody Steel Valley');
    expect(html).toContain('14–15 czerwca 2027');
    expect(html).toContain('Puchar &lt;Stali&gt;');
    expect(html).toContain('Dyscyplina X');
    expect(html).toMatch(/href="\/zawody\/2027-06-14-puchar-stali\/"[^>]*>\s*Szczegóły zawodów/);
  });

  it('AC-44: zawody wyróżnione klasą z akcentem, rodzaj wpisu jako tekst', async () => {
    const html = await container.renderToString(CalendarCard, { props: { entry: competition } });
    expect(html).toMatch(/class="[^"]*entry-card--competition/);
    expect(html).toMatch(/<p class="entry-kind tag tag-brand"[^>]*>Zawody Steel Valley<\/p>/);
  });
});

describe('wiersz wpisu kalendarza (SPEC-014)', () => {
  it('AC-17: data — dzień i eyebrow „miesiąc · dzień tygodnia” (tylko wizualnie), termin w <time>', async () => {
    const html = await container.renderToString(CalendarCard, { props: { entry: competition } });
    expect(html).toMatch(/<p class="entry-day" aria-hidden="true"[^>]*><span class="entry-day-number"[^>]*>14<\/span><span class="eyebrow entry-day-label"[^>]*>cze · pon\.<\/span>/);
    expect(html).toMatch(/<time datetime="2027-06-14"[^>]*>14–15 czerwca 2027<\/time>/);
    expect(html).not.toContain('<!--');
  });

  it('AC-17: tag — zawody `.tag-brand`, wydarzenie `.tag` z kategorią; kolejność: data, treść, przycisk', async () => {
    const comp = await container.renderToString(CalendarCard, { props: { entry: competition } });
    const ev = await container.renderToString(CalendarCard, { props: { entry: event } });
    expect(ev).toMatch(/<p class="entry-kind tag"[^>]*>Kategoria Y<\/p>/);
    expect(ev).not.toContain('tag-brand');
    for (const html of [comp, ev]) {
      const order = ['entry-day', 'entry-body', 'entry-name', 'entry-actions'].map((name) => html.indexOf(`class="${name}`));
      expect(order.every((index, i) => index > (order[i - 1] ?? -1))).toBe(true);
    }
  });

  it('AC-17: wydarzenie bez linku i wejściówki — bez kolumny przycisku', async () => {
    const html = await container.renderToString(CalendarCard, { props: { entry: { ...event, externalUrl: null } } });
    expect(html).not.toContain('entry-actions');
  });

  it('AC-17: `standalone` (podgląd w panelu) — wiersz sam jako karta', async () => {
    const html = await container.renderToString(CalendarCard, { props: { standalone: true } });
    expect(html).toMatch(/<article[^>]*entry-card--standalone[^>]*hidden/);
    expect(html).toContain('data-card-day');
    expect(html).toContain('data-card-day-label');
  });
});

describe('karta wydarzenia w kalendarzu', () => {
  it('AC-43: kategoria jako etykieta, termin, nazwa, opis w akapitach bez HTML', async () => {
    const html = await container.renderToString(CalendarCard, { props: { entry: event } });
    expect(html).toMatch(/<p class="entry-kind tag"[^>]*>Kategoria Y<\/p>/);
    expect(html).toContain('14 czerwca 2027');
    expect(html).toContain('Dzień otwarty');
    expect(html).not.toContain('<script>');
    expect(html).toContain('Pierwszy &lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html.match(/class="entry-description"/g)).toHaveLength(2);
  });

  it('AC-43: „Szczegóły u organizatora” w nowej karcie z informacją dla czytników ekranu', async () => {
    const html = await container.renderToString(CalendarCard, { props: { entry: event } });
    expect(html).toContain('href="https://example.com/a?b=1&amp;c=2"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain('Szczegóły u organizatora');
    expect(html).toContain('(otwiera się w nowej karcie)');
    expect(html).not.toContain('/zawody/');
  });

  it('AC-43: wydarzenie bez linku nie ma przycisku ani wzoru podglądu', async () => {
    const html = await container.renderToString(CalendarCard, { props: { entry: { ...event, externalUrl: null } } });
    expect(html).not.toContain('Szczegóły u organizatora');
    expect(html).not.toContain('data-card-paragraph');
    expect(html).not.toMatch(/<article[^>]*hidden/);
  });

  it('AC-53: bez `entry` — ukryty pusty wzór karty wydarzenia do podglądu w panelu', async () => {
    const html = await container.renderToString(CalendarCard, { props: {} });
    expect(html).toMatch(/<article[^>]*entry-card--event[^>]*hidden/);
    expect(html).toContain('data-card-paragraph');
    expect(html).toMatch(/<a[^>]*target="_blank"[^>]*rel="noopener noreferrer"[^>]*data-card-link[^>]*hidden/);
    expect(html).not.toContain('href=');
  });
});

describe('karta wydarzenia płatnego (SPEC-003)', () => {
  const paid: CalendarEntry = { ...event, id: 'e2', externalUrl: null, ticketPrice: 5000, capacity: 12 };

  it('AC-17: „Wejściówka: 50,00 zł” i „Kup wejściówkę” → /oferta/zamowienie/?event=<id>', async () => {
    const html = await container.renderToString(CalendarCard, { props: { entry: paid } });
    expect(html).toContain('Wejściówka: 50,00');
    expect(html).toMatch(/href="\/oferta\/zamowienie\/\?event=e2"[^>]*>\s*Kup wejściówkę/);
    // AC-17: wolne miejsca pobiera przeglądarka (data-ticket-capacity), nie build
    expect(html).toContain('data-ticket-capacity="true"');
    expect(html).toContain('data-ticket-last-day="2027-06-14"');
    expect(html).not.toContain('Wolne miejsca');
  });

  it('AC-18 AC-19: „Wyprzedane” i „Sprzedaż zakończona.” ukryte do sprawdzenia w przeglądarce', async () => {
    const html = await container.renderToString(CalendarCard, { props: { entry: paid } });
    expect(html).toMatch(/<button[^>]*disabled[^>]*data-ticket-sold-out[^>]*hidden[^>]*>Wyprzedane/);
    expect(html).toMatch(/<p[^>]*data-ticket-closed[^>]*hidden[^>]*>Sprzedaż zakończona\./);
  });

  it('AC-17: bez limitu nie pobiera miejsc; bezpłatne i zewnętrzne — bez wejściówki', async () => {
    const unlimited = await container.renderToString(CalendarCard, { props: { entry: { ...paid, capacity: null } } });
    expect(unlimited).not.toContain('data-ticket-capacity');
    const free = await container.renderToString(CalendarCard, { props: { entry: event } });
    expect(free).not.toContain('Kup wejściówkę');
    expect(eventEntry({ ...eventRow, access_mode: 'free', ticket_price: 5000 }).ticketPrice).toBeUndefined();
    expect(eventEntry({ ...eventRow, access_mode: 'paid', ticket_price: 5000, capacity: 3 })).toMatchObject({
      ticketPrice: 5000,
      capacity: 3,
    });
  });
});

describe('karta zawodów z wejściówką (SPEC-018)', () => {
  const competitionRow: CompetitionRow = {
    id: 'c9',
    slug: '2027-06-14-puchar',
    name: 'Puchar',
    starts_on: '2027-06-14',
    ends_on: '2027-06-15',
    description: null,
    matchbook_path: null,
    status: 'published',
    ticket_price: 15000,
    capacity: 12,
    external_url: 'https://example.com/zawody',
    discipline: { name: 'Dyscyplina X' },
    rulebook: null,
    schedule_items: [],
  };

  it('AC-11: „Szczegóły zawodów”, „Wejściówka: 150,00 zł” i „Kup wejściówkę” → /oferta/zamowienie/?competition=<id>', async () => {
    const html = await container.renderToString(CalendarCard, { props: { entry: competitionEntry(competitionRow) } });
    expect(html).toMatch(/href="\/zawody\/2027-06-14-puchar\/"[^>]*>\s*Szczegóły zawodów/);
    expect(html).toContain('Wejściówka: 150,00');
    expect(html).toMatch(/href="\/oferta\/zamowienie\/\?competition=c9"[^>]*>\s*Kup wejściówkę/);
    // wolne miejsca pobiera przeglądarka (competition_seats_left), nie build
    expect(html).toContain('data-ticket-competition="c9"');
    expect(html).not.toContain('data-ticket-event');
    expect(html).toContain('data-ticket-capacity="true"');
    expect(html).toContain('data-ticket-last-day="2027-06-15"');
    expect(html).not.toContain('Wolne miejsca');
  });

  it('AC-11: link zawodów nie jest pokazywany na karcie (jest na stronie zawodów)', async () => {
    const html = await container.renderToString(CalendarCard, { props: { entry: competitionEntry(competitionRow) } });
    expect(html).not.toContain('example.com');
    expect(html).not.toContain('Szczegóły u organizatora');
    expect(html).not.toContain('Więcej informacji');
  });

  it('AC-14 AC-15: „Wyprzedane” i „Sprzedaż zakończona.” ukryte do sprawdzenia w przeglądarce', async () => {
    const html = await container.renderToString(CalendarCard, { props: { entry: competitionEntry(competitionRow) } });
    expect(html).toMatch(/<button[^>]*disabled[^>]*data-ticket-sold-out[^>]*hidden[^>]*>Wyprzedane/);
    expect(html).toMatch(/<p[^>]*data-ticket-closed[^>]*hidden[^>]*>Sprzedaż zakończona\./);
  });

  it('AC-11: bez limitu nie pobiera miejsc; bez ceny (szkic) — bez wejściówki', async () => {
    const unlimited = await container.renderToString(CalendarCard, {
      props: { entry: competitionEntry({ ...competitionRow, capacity: null }) },
    });
    expect(unlimited).toContain('Kup wejściówkę');
    expect(unlimited).not.toContain('data-ticket-capacity');
    const draft = await container.renderToString(CalendarCard, {
      props: { entry: competitionEntry({ ...competitionRow, ticket_price: null, status: 'draft' }) },
    });
    expect(draft).not.toContain('Kup wejściówkę');
    expect(draft).not.toContain('data-ticket-competition');
  });

  it('AC-26: odwołane zawody — `.tag` „Odwołane” i „Powód: …”, bez ceny, „Kup wejściówkę” i liczby miejsc', async () => {
    const entry = competitionEntry({ ...competitionRow, cancelled_at: '2027-06-01T10:00:00Z', cancel_reason: 'Awaria <osłon>' });
    const html = await container.renderToString(CalendarCard, { props: { entry } });
    expect(html).toMatch(/<p class="tag entry-cancelled"[^>]*>Odwołane<\/p>/);
    expect(html).toContain('Powód: Awaria &lt;osłon&gt;');
    expect(html).toContain('Szczegóły zawodów');
    expect(html).not.toContain('Kup wejściówkę');
    expect(html).not.toContain('150,00');
    expect(html).not.toContain('data-ticket-competition');
  });
});

const eventRow: EventRow = {
  id: 'e3',
  name: 'Szkolenie',
  starts_on: '2027-06-14',
  ends_on: null,
  description: null,
  external_url: null,
  status: 'published',
  category: { name: 'Szkolenia' },
};

const row: CompetitionRow = {
  id: 'c1',
  slug: '2027-06-14-puchar',
  name: 'Puchar',
  starts_on: '2027-06-14',
  ends_on: '2027-06-15',
  description: 'Akapit <img src=x onerror=alert(1)>\n\nDrugi akapit',
  matchbook_path: 'matchbooks/c1/m.pdf',
  status: 'published',
  discipline: { name: 'Dyscyplina X' },
  rulebook: { file_path: 'rulebooks/r.pdf' },
  schedule_items: [
    { id: 's3', day: '2027-06-15', time: '08:00:00', description: 'Start dnia 2', position: 3 },
    { id: 's1', day: '2027-06-14', time: '09:00:00', description: 'Odprawa', position: 1 },
    { id: 's2', day: '2027-06-14', time: null, description: 'Rejestracja', position: 2 },
  ],
};
const publicUrl = (path: string) => `https://cdn.test/${path}`;

describe('strona zawodów', () => {
  it('AC-38: nazwa, termin, dyscyplina, opis w akapitach (escapowany), regulamin i matchbook', async () => {
    const html = await container.renderToString(CompetitionDetails, { props: { view: toCompetitionView(row, publicUrl) } });
    expect(html).toMatch(/<h1[^>]*>Puchar<\/h1>/);
    expect(html).toContain('14–15 czerwca 2027');
    expect(html).toContain('Dyscyplina X');
    expect(html).not.toContain('<img');
    expect(html).toContain('Akapit &lt;img src=x onerror=alert(1)&gt;');
    expect(html).toMatch(/href="https:\/\/cdn.test\/rulebooks\/r.pdf"[^>]*>Regulamin \(PDF\)/);
    expect(html).toMatch(/href="https:\/\/cdn.test\/matchbooks\/c1\/m.pdf"[^>]*>Matchbook \(PDF\)/);
  });

  it('AC-38: harmonogram pogrupowany po dniach, w dniu punkty bez godziny na początku', async () => {
    const html = await container.renderToString(CompetitionDetails, { props: { view: toCompetitionView(row, publicUrl) } });
    const visible = html.replace(/<template[\s\S]*?<\/template>/, '').split('id="schedule-heading"')[1];
    const order = ['14 czerwca 2027', 'Rejestracja', '09:00', 'Odprawa', '15 czerwca 2027', '08:00', 'Start dnia 2'];
    const positions = order.map((text) => visible.indexOf(text));
    expect(positions.every((p) => p >= 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    expect(visible.match(/<table/g)).toHaveLength(2);
  });

  it('AC-39: bez matchbooka i harmonogramu — „Matchbook wkrótce”, „Harmonogram wkrótce”', async () => {
    const view = toCompetitionView({ ...row, matchbook_path: null, schedule_items: [] }, publicUrl);
    const html = await container.renderToString(CompetitionDetails, { props: { view } });
    expect(html).toMatch(/<a[^>]*data-matchbook[^>]*hidden/);
    expect(html).toMatch(/<p[^>]*data-matchbook-soon(?![^>]*hidden)[^>]*>Matchbook wkrótce/);
    expect(html).toMatch(/<p[^>]*data-schedule-soon(?![^>]*hidden)[^>]*>Harmonogram wkrótce/);
  });
});

describe('strona zawodów — wejściówka (SPEC-018)', () => {
  // Daty daleko w przyszłości / przeszłości — stan sprzedaży z chwili budowania nie zależy od dnia uruchomienia testu.
  const ticketRow: CompetitionRow = {
    ...row,
    starts_on: '2999-06-14',
    ends_on: '2999-06-15',
    schedule_items: [],
    ticket_price: 15000,
    capacity: 12,
    external_url: null,
  };
  const render = (fields: Partial<CompetitionRow> = {}) =>
    container.renderToString(CompetitionDetails, { props: { view: toCompetitionView({ ...ticketRow, ...fields }, publicUrl) } });
  const header = (html: string) => html.split('</header>')[0];

  it('AC-9: „Wejściówka” z ceną pod „Termin” i „Dyscyplina”, primary „Kup wejściówkę” → ?competition=<id>', async () => {
    const html = header(await render());
    const order = ['Termin', 'Dyscyplina', 'Wejściówka', '150,00', 'Kup wejściówkę'].map((text) => html.indexOf(text));
    expect(order.every((index, i) => index > (order[i - 1] ?? -1))).toBe(true);
    expect(html).toMatch(/<dd class="competition-price"[^>]*>150,00\s*zł<\/dd>/);
    expect(html).toMatch(/<a class="button button-primary button-lg" href="\/oferta\/zamowienie\/\?competition=c1"[^>]*>\s*Kup wejściówkę/);
    expect(html.match(/button-primary/g)).toHaveLength(1);
  });

  it('AC-9: „Regulamin (PDF)” i „Matchbook (PDF)” — przyciski drugorzędne', async () => {
    const html = await render();
    expect(html).toMatch(/<a class="button" data-rulebook[^>]*>Regulamin \(PDF\)/);
    expect(html).toMatch(/<a class="button" data-matchbook[^>]*>Matchbook \(PDF\)/);
  });

  it('AC-9: wolne miejsca pobiera przeglądarka — pusty `role="status"`, bez liczby przy budowaniu', async () => {
    const html = await render();
    expect(html).toMatch(/<p class="competition-seats" role="status" data-ticket-seats="live"[^>]*><\/p>/);
    expect(html).toContain('data-ticket-competition="c1"');
    expect(html).toContain('data-ticket-last-day="2999-06-15"');
    expect(html).toContain('data-ticket-capacity="true"');
    expect(html).not.toContain('Wolne miejsca');
    expect(await render({ capacity: null })).not.toContain('data-ticket-capacity');
  });

  it('AC-14: „Wyprzedane” jako tekst, ukryte do sprawdzenia w przeglądarce', async () => {
    const html = await render();
    expect(html).toMatch(/<p class="competition-ticket-state" data-ticket-sold-out hidden[^>]*>Wyprzedane<\/p>/);
  });

  it('AC-15: po ostatnim dniu zawodów — „Sprzedaż zakończona.” bez przycisku (już przy budowaniu)', async () => {
    const open = await render();
    expect(open).toMatch(/<p class="competition-ticket-state" data-ticket-closed hidden[^>]*>Sprzedaż zakończona\./);
    const past = await render({ starts_on: '2000-06-14', ends_on: null });
    expect(past).toMatch(/<a[^>]*data-ticket-buy[^>]*hidden/);
    expect(past).toMatch(/<p class="competition-ticket-state" data-ticket-closed(?![^>]*hidden)[^>]*>Sprzedaż zakończona\./);
    expect(past).toContain('data-ticket-last-day="2000-06-14"');
  });

  it('AC-10: link — „Więcej informacji” w rzędzie dokumentów, nowa karta z informacją dla czytników', async () => {
    const html = await render({ external_url: 'https://example.com/zawody?a=1&b=2' });
    const documents = html.split('competition-documents')[1].split('</div>')[0];
    expect(documents).toMatch(
      /<a class="button" href="https:\/\/example.com\/zawody\?a=1&amp;b=2" target="_blank" rel="noopener noreferrer" data-more-info[^>]*>\s*Więcej informacji<span class="visually-hidden"> \(otwiera się w nowej karcie\)<\/span>/,
    );
  });

  it('AC-10: bez linku (lub z adresem innym niż http/https) — przycisku nie ma, bez tekstu zastępczego', async () => {
    for (const html of [await render(), await render({ external_url: 'javascript:alert(1)' })]) {
      expect(html).toMatch(/<a class="button" target="_blank" rel="noopener noreferrer" data-more-info hidden/);
      expect(html).not.toContain('javascript:');
    }
  });

  it('AC-9: bez ceny (szkic) — bez bloku „Wejściówka” i przycisku zakupu', async () => {
    const html = await render({ ticket_price: null, status: 'draft' });
    expect(html).toMatch(/<div data-ticket-price-fact hidden/);
    expect(html).toMatch(/<div class="competition-ticket"[^>]*hidden/);
  });

  it('AC-26: odwołane — `.tag` „Odwołane” i powód, bez ceny, „Kup wejściówkę” i liczby miejsc', async () => {
    const html = header(await render({ cancelled_at: '2999-06-01T10:00:00Z', cancel_reason: 'Awaria <osłon>' }));
    expect(html).toMatch(/<div class="competition-cancelled"(?![^>]*hidden)[^>]*>/);
    expect(html).toMatch(/<p class="tag competition-cancelled-tag"[^>]*>Odwołane<\/p>/);
    expect(html).toContain('Powód: Awaria &lt;osłon&gt;');
    expect(html).toMatch(/<div data-ticket-price-fact hidden/);
    expect(html).toMatch(/<div class="competition-ticket"[^>]*hidden/);
    expect(html).not.toContain('data-ticket-capacity');
    expect(html).not.toContain('150,00');
  });

  it('AC-26: nieodwołane — plakietka ukryta, bez powodu', async () => {
    const html = header(await render());
    expect(html).toMatch(/<div class="competition-cancelled"[^>]*hidden/);
    expect(html).not.toContain('Powód:');
  });
});

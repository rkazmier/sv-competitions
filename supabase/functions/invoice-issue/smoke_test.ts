// Testy Deno: `deno test supabase/functions/` (SPEC-013 §8 „Smoke test”, #200). `fetch` i zegar podstawione.
import { compareFields, errorDetails, KSEF_MAX_MS, normalizeNip, smoke, type SmokeConfig, TASK_MAX_MS } from './smoke.ts';

const API = 'https://api.sandbox-infakt.pl/api/v3';
const API_KEY = 'infakt-api-key-value';
const NIP = '5260250274';
const UUID = 'aaaa-bbbb-uuid';
const KSEF = '1111111111-20270102-0A1B2C3D4E5F-1A';
const CONFIG: SmokeConfig = { apiUrl: `${API}/`, apiKey: API_KEY, nip: '526-025-02-74' };

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

type Route = (body: unknown) => { status: number; body?: unknown };

interface Scenario {
  create?: Route;
  task?: Route[];
  invoice?: Route;
  send?: Route;
  status?: Route[];
}

function setup(s: Scenario, config: SmokeConfig = CONFIG) {
  let clock = 1_800_000_000_000;
  const calls: { method: string; path: string; body: unknown; key: string | null }[] = [];
  const logs: string[] = [];
  let task = 0;
  let status = 0;
  const reply = (r: { status: number; body?: unknown }) =>
    new Response(r.body === undefined ? '' : JSON.stringify(r.body), { status: r.status });
  const fetchFn = (async (input: string | URL | Request, init?: RequestInit) => {
    await Promise.resolve();
    const url = String(input);
    const path = url.replace(API, '');
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ method: init?.method ?? 'GET', path, body, key: new Headers(init?.headers).get('X-inFakt-ApiKey') });
    if (path === '/async/invoices.json') {
      return reply((s.create ?? (() => ({ status: 201, body: { invoice_task_reference_number: 'ref-1' } })))(body));
    }
    if (path.startsWith('/async/invoices/status/')) {
      const routes = s.task ?? [() => ({ status: 200, body: { processing_code: 201, invoice_uuid: UUID } })];
      return reply(routes[Math.min(task++, routes.length - 1)](body));
    }
    if (path === `/invoices/${UUID}.json`) {
      return reply((s.invoice ?? (() => ({ status: 200, body: { number: 'FV 1/12/2026', client_tax_code: NIP } })))(body));
    }
    if (path === `/ksef2/documents/${UUID}/send.json`) return reply((s.send ?? (() => ({ status: 202, body: {} })))(body));
    if (path === `/ksef2/documents/${UUID}/status.json`) {
      const routes = s.status ?? [() => ({ status: 200, body: { status: 'send_to_ksef_success', ksef_number: KSEF } })];
      return reply(routes[Math.min(status++, routes.length - 1)](body));
    }
    return reply({ status: 404 });
  }) as typeof fetch;
  const run = () =>
    smoke({
      fetch: fetchFn,
      config,
      now: () => clock,
      sleep: (ms) => {
        clock += ms;
        return Promise.resolve();
      },
      log: (m) => logs.push(m),
    });
  return { run, calls, logs };
}

Deno.test('§8 smoke: faktura testowa → odczyt → KSeF → numer KSeF; ten sam klient i mapowanie co invoice-issue', async () => {
  const { run, calls, logs } = setup({
    status: [
      () => ({ status: 200, body: { status: 'processing' } }),
      () => ({ status: 200, body: { status: 'send_to_ksef_success', ksef_number: KSEF } }),
    ],
  });
  assert(await run() === true, 'sukces');
  assert(calls.every((c) => c.key === API_KEY), 'nagłówek X-inFakt-ApiKey');
  assert(calls.map((c) => `${c.method} ${c.path.split('/')[1]}`).join(',') ===
    'POST async,GET async,GET invoices,POST ksef2,GET ksef2,GET ksef2', `kolejność wywołań: ${calls.map((c) => c.path)}`);
  const invoice = (calls[0].body as { invoice: Record<string, unknown> }).invoice;
  assert(invoice.client_tax_code === NIP, 'NIP znormalizowany');
  assert((invoice.services as { tax_symbol: string; gross_price: number }[])[0].tax_symbol === '23', 'stawka 23');
  assert((invoice.services as { gross_price: number }[])[0].gross_price === 100, '1,00 zł');
  assert(logs.at(-1) === `OK: faktura FV 1/12/2026, numer KSeF ${KSEF}`, `ostatni log: ${logs.at(-1)}`);
  const all = logs.join('\n');
  assert(!all.includes(API_KEY) && !all.includes(NIP) && !all.includes('ref-1') && !all.includes('Testowa'),
    'log bez klucza, NIP-u, identyfikatora zadania i danych nabywcy');
  assert(all.includes('client_tax_code: zgodne') && all.includes('client_city: brak w odpowiedzi'), 'porównanie pól');
});

Deno.test('§8 smoke: brak konfiguracji, adres spoza sandboxu lub błędny NIP → błąd bez wywołań inFakt', async () => {
  for (
    const config of [
      { ...CONFIG, apiKey: undefined },
      { ...CONFIG, apiUrl: 'https://api.infakt.pl/api/v3' },
      { ...CONFIG, nip: '5260250275' },
      { ...CONFIG, nip: undefined },
    ]
  ) {
    const { run, calls } = setup({}, config);
    assert(await run() === false, 'błąd');
    assert(calls.length === 0, 'bez wywołań');
  }
});

Deno.test('§8 smoke: odrzucone tworzenie → błąd z nazwami pól i komunikatami bez NIP-u', async () => {
  const { run, logs } = setup({ create: () => ({ status: 422, body: { errors: { client_tax_code: [`zły NIP ${NIP}`] } } }) });
  assert(await run() === false, 'błąd');
  const all = logs.join('\n');
  assert(all.includes('HTTP 422') && all.includes('pola odpowiedzi: errors'), all);
  assert(all.includes('client_tax_code: zły NIP …') && !all.includes(NIP), all);
});

Deno.test('§8 smoke: zadanie inFakt z błędem 422 → komunikaty invoice_errors w logu', async () => {
  const { run, logs } = setup({
    task: [() => ({
      status: 200,
      body: {
        processing_code: 422,
        processing_description: 'Faktura nie została utworzona',
        invoice_errors: { services: [{ tax_symbol: ['jest nieprawidłowy'] }], client_tax_code: ['526-025-02-74 zajęty'] },
      },
    })],
  });
  assert(await run() === false, 'błąd');
  const all = logs.join('\n');
  assert(all.includes('(kod 422)') && all.includes('processing_description: Faktura nie została utworzona'), all);
  assert(all.includes('services.tax_symbol: jest nieprawidłowy') && all.includes('client_tax_code: … zajęty'), all);
  assert(!all.includes('526-025-02-74'), all);
});

Deno.test('§8 smoke: errorDetails — tablica tekstów, limit linii, kody pocztowe maskowane', () => {
  assert(errorDetails({ invoice_errors: ['Uzupełnij dane firmy'] }).join('|') === 'Uzupełnij dane firmy', 'tablica');
  assert(errorDetails({ errors: { client_post_code: ['00-001 zły'] } })[0] === 'client_post_code: … zły', 'kod pocztowy');
  assert(errorDetails({ errors: Array.from({ length: 50 }, (_, i) => `b${i}`) }).length === 20, 'limit');
  assert(errorDetails(null).length === 0, 'null');
});

Deno.test('§8 smoke: zadanie inFakt bez faktury po 60 s → błąd', async () => {
  const { run, calls, logs } = setup({ task: [() => ({ status: 200, body: { processing_code: 100 } })] });
  assert(await run() === false, 'błąd');
  assert(calls.filter((c) => c.path.startsWith('/async/invoices/status/')).length <= TASK_MAX_MS / 3_000, 'limit odpytań');
  assert(logs.at(-1)?.startsWith('BŁĄD: brak faktury po 60 s'), String(logs.at(-1)));
});

Deno.test('§8 smoke: KSeF odrzuca → błąd; brak numeru do 5 min → błąd', async () => {
  const rejected = setup({ status: [() => ({ status: 200, body: { status: 'send_to_ksef_error', error_message: 'x' } })] });
  assert(await rejected.run() === false, 'odrzucona');
  assert(rejected.logs.some((l) => l.startsWith('BŁĄD: KSeF odrzucił')), 'log odrzucenia');

  const pending = setup({ status: [() => ({ status: 200, body: { status: 'processing' } })] });
  assert(await pending.run() === false, 'bez numeru');
  const reads = pending.calls.filter((c) => c.path.endsWith('/status.json')).length;
  assert(reads <= KSEF_MAX_MS / 10_000 + 1, `limit odpytań: ${reads}`);
  assert(pending.logs.filter((l) => l.startsWith('5/5')).length === 1, 'powtarzający się stan logowany raz');
  assert(pending.logs.at(-1)?.startsWith('BŁĄD: brak numeru KSeF po 5 min'), String(pending.logs.at(-1)));
});

Deno.test('§8 smoke: walidacja NIP i porównanie pól', () => {
  assert(normalizeNip('526 025 02 74') === NIP, 'spacje');
  assert(normalizeNip('123') === null, 'za krótki');
  const lines = compareFields({ a: 1, b: 'x', services: [] }, { invoice: { a: '1', b: 'y' } });
  assert(lines.join('|') === 'a: zgodne|b: różne', lines.join('|'));
});

// Testy Deno: `deno test supabase/functions/` (SPEC-013 AC-13…AC-17, AC-19, §8; ADR-0010). `fetch` i zegar podstawione.
import { type Config, handle, START_CUTOFF_MS } from './handler.ts';
import { invoicePayload, itemName, type Job, paymentMethod, warsawDate } from './infakt.ts';

const SECRET = 'sb_secret_SECRET_VALUE';
const INVOKE = 'invoice-invoke-secret';
const API_KEY = 'infakt-api-key-value';
const API = 'https://api.sandbox-infakt.pl/api/v3';
const CONFIG: Config = {
  supabaseUrl: 'https://project.supabase.co',
  secretKey: SECRET,
  invokeSecret: INVOKE,
  infaktApiUrl: `${API}/`,
  infaktApiKey: API_KEY,
};
const UUID = 'aaaa-bbbb-uuid';
const KSEF = '5260250274-20270102-0A1B2C3D4E5F-1A';

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
function eq<T>(actual: T, expected: T, message: string) {
  assert(JSON.stringify(actual) === JSON.stringify(expected), `${message}: ${JSON.stringify(actual)}`);
}

const JOB: Job = {
  order_id: '22222222-0000-0000-0000-000000000001',
  status: 'queued',
  attempts: 0,
  create_started_at: null,
  infakt_task_ref: null,
  infakt_invoice_uuid: null,
  ksef_sent_at: null,
  order_number: 'SV-2027-000123',
  item_name: 'Karnet 10 wejść',
  amount: 12000,
  paid_at: '2027-01-02T23:30:00Z',
  payment_method: 'tpay',
  on_site_method: null,
  invoice_nip: '5260250274',
  invoice_company_name: 'Firma Tajna Sp. z o.o.',
  invoice_street: 'ul. Sekretna 1',
  invoice_postal_code: '00-001',
  invoice_city: 'Warszawa',
  invoice_country: 'PL',
  vat_rate: '23',
};

type Route = (body: unknown) => Response | Promise<Response>;
const reply = (status: number, body: unknown = {}) => () => new Response(JSON.stringify(body), { status });
const fail = () => {
  throw new TypeError('network');
};

/**
 * `batches` — kolejne wyniki `invoice_jobs_claim`; `routes` — odpowiedzi inFakt (`METODA ścieżka`, kolejne wywołania
 * z listy); `claimDelay` — o ile przesuwa się zegar przy każdym claim.
 */
function setup(batches: Job[][], routes: Record<string, Route | Route[]>, claimDelay = 0) {
  let clock = 0;
  const results: Record<string, unknown>[] = [];
  const calls: { key: string; body: unknown; apiKey?: string }[] = [];
  const logs: string[] = [];
  const states = new Map<string, { status: string; attempts: number }>();
  let batch = 0;
  const fetch = (input: string | URL | Request, init: RequestInit = {}) => {
    const url = String(input);
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    if (url.endsWith('/rest/v1/rpc/invoice_jobs_claim')) {
      assert((init.headers as Record<string, string>).Authorization === `Bearer ${SECRET}`, 'claim kluczem secret');
      const rows = batches[batch++] ?? [];
      clock += claimDelay;
      rows.forEach((j) => states.set(j.order_id, { status: j.status, attempts: j.attempts }));
      return Promise.resolve(new Response(JSON.stringify(rows)));
    }
    if (url.endsWith('/rest/v1/rpc/invoice_jobs_result')) {
      results.push(body);
      const s = states.get(body.p_order_id)!;
      const next: Record<string, string> = {
        started: 'creating', issued: 'issued', ksef_sent: 'ksef_pending', ksef_accepted: 'ksef_accepted',
        ksef_rejected: 'ksef_rejected', needs_review: 'needs_review',
      };
      if (body.p_outcome === 'retry') {
        s.attempts++;
        s.status = s.attempts >= 6 ? 'failed' : body.p_step === 'create' ? 'queued' : s.status;
      } else s.status = next[body.p_outcome] ?? s.status;
      return Promise.resolve(new Response(JSON.stringify(s.status)));
    }
    assert(url.startsWith(`${API}/`), `nieoczekiwany adres ${url}`);
    const key = `${init.method} ${url.slice(API.length)}`;
    calls.push({ key, body, apiKey: (init.headers as Record<string, string>)['X-inFakt-ApiKey'] });
    const route = routes[key];
    assert(route, `brak trasy ${key}`);
    const handler = Array.isArray(route) ? (route.length > 1 ? route.shift()! : route[0]) : route;
    clock += 100;
    try {
      return Promise.resolve(handler(body));
    } catch (e) {
      return Promise.reject(e);
    }
  };
  const run = (auth = `Bearer ${INVOKE}`, config = CONFIG) =>
    handle(new Request('http://localhost/invoice-issue', { method: 'POST', headers: { Authorization: auth } }), {
      fetch: fetch as typeof globalThis.fetch,
      config,
      now: () => clock,
      sleep: (ms) => {
        clock += ms;
        return Promise.resolve();
      },
      log: (m) => logs.push(m),
    });
  const outcomes = () => results.map((r) => `${r.p_step}/${r.p_outcome}${r.p_error_code ? `:${r.p_error_code}` : ''}`);
  return { run, results, calls, logs, outcomes };
}

const created = reply(201, { invoice_task_reference_number: 'TASK-1' });
const done = reply(200, { processing_code: 201, invoice_uuid: UUID });
const inProgress = reply(200, { processing_code: 120 });
const invoice = reply(200, { uuid: UUID, number: 'FV 1/01/2027' });
const STATUS = `GET /ksef2/documents/${UUID}/status.json`;
const SEND = `POST /ksef2/documents/${UUID}/send.json`;

Deno.test('AC-13, AC-14: queued → creating → issued → ksef_pending; tax_symbol z bazy, dane z §8', async () => {
  const issued = { ...JOB, status: 'issued', infakt_invoice_uuid: UUID };
  const m = setup([[{ ...JOB, vat_rate: '8' }], [issued]], {
    'POST /async/invoices.json': created,
    'GET /async/invoices/status/TASK-1.json': [inProgress, done],
    [`GET /invoices/${UUID}.json`]: invoice,
    [STATUS]: reply(404),
    [SEND]: reply(202, {}),
  });
  const response = await m.run();
  eq(response.status, 200, 'status');
  eq(await response.json(), { processed: 2, issued: 1, ksef_accepted: 0, retry: 0, needs_review: 0, failed: 0 }, 'wynik');
  eq(m.outcomes(), ['create/started', 'create/task_created', 'poll/issued', 'ksef_send/ksef_sent'], 'kroki');
  eq(m.results[1].p_task_ref, 'TASK-1', 'identyfikator zadania');
  eq([m.results[2].p_invoice_uuid, m.results[2].p_invoice_number], [UUID, 'FV 1/01/2027'], 'faktura');
  assert(m.calls.every((c) => c.apiKey === API_KEY), 'nagłówek X-inFakt-ApiKey');
  const inv = (m.calls[0].body as { invoice: Record<string, unknown> }).invoice;
  eq((inv.services as Record<string, unknown>[])[0], {
    name: 'Karnet 10 wejść', gross_price: 12000, quantity: 1, unit: 'szt.', tax_symbol: '8',
  }, 'pozycja ze stawką z invoice_jobs_claim');
  eq([inv.sale_date, inv.paid_date, inv.paid_price, inv.status], ['2027-01-03', '2027-01-03', 12000, 'paid'], 'zapłata');
  eq([inv.client_tax_code, inv.client_street, inv.client_post_code, inv.client_city, inv.client_country],
    ['5260250274', 'ul. Sekretna 1', '00-001', 'Warszawa', 'PL'], 'nabywca');
  eq([inv.notes, inv.payment_method], ['Zamówienie SV-2027-000123', 'transfer'], 'uwagi, zapłata');
  for (const line of m.logs) {
    for (const secret of ['5260250274', 'Tajna', 'Sekretna', API_KEY, SECRET, 'FV 1/01']) {
      assert(!line.includes(secret), `log bez danych: ${line}`);
    }
  }
});

Deno.test('AC-13: zadanie inFakt w toku dłużej niż 20 s → creating, termin za 1 min, bez ponownego POST', async () => {
  const m = setup([[{ ...JOB, status: 'creating', infakt_task_ref: 'TASK-1', create_started_at: '2027-01-02T23:31:00Z' }]], {
    'GET /async/invoices/status/TASK-1.json': inProgress,
  });
  await m.run();
  eq(m.outcomes(), ['poll/waiting'], 'kroki');
  assert(m.calls.length >= 5 && m.calls.length <= 11, `odpytywanie do 20 s: ${m.calls.length}`);
  assert(!m.calls.some((c) => c.key.startsWith('POST')), 'bez POST');
});

Deno.test('AC-14: przed wysyłką odczyt statusu — wysyłka trwa → ksef_pending bez drugiej wysyłki', async () => {
  const m = setup([[{ ...JOB, status: 'issued', infakt_invoice_uuid: UUID, attempts: 2 }]], {
    [STATUS]: reply(200, { status: 'processing' }),
  });
  await m.run();
  eq(m.outcomes(), ['ksef_send/ksef_sent'], 'kroki');
  assert(!m.calls.some((c) => c.key === SEND), 'bez drugiej wysyłki');
});

Deno.test('AC-14: odczyt statusu 422 „nie zlecono wysyłki do KSeF” → wysyłka; inny 422 → needs_review', async () => {
  const issued = { ...JOB, status: 'issued', infakt_invoice_uuid: UUID };
  const notRequested = reply(422, { error: 'Dla wybranego dokumentu nie zlecono wysyłki do KSeF.' });
  const m = setup([[issued]], { [STATUS]: notRequested, [SEND]: reply(202, {}) });
  await m.run();
  eq(m.outcomes(), ['ksef_send/ksef_sent'], 'kroki');
  assert(m.calls.some((c) => c.key === SEND), 'wysyłka do KSeF');

  const other = setup([[issued]], { [STATUS]: reply(422, { error: 'Niepoprawny dokument.' }), [SEND]: reply(202, {}) });
  await other.run();
  eq(other.outcomes(), ['ksef_send/needs_review:infakt_http_422'], 'inny błąd 422');
  assert(!other.calls.some((c) => c.key === SEND), 'bez wysyłki');
});

Deno.test('AC-15: odczyt statusu KSeF — przyjęta, odrzucona (komunikat), w toku', async () => {
  const pending = { ...JOB, status: 'ksef_pending', infakt_invoice_uuid: UUID, ksef_sent_at: '2027-01-03T00:00:00Z' };
  const m = setup([[pending, { ...pending, order_id: 'o2' }, { ...pending, order_id: 'o3' }]], {
    [STATUS]: [
      reply(200, { status: 'success', ksef_number: KSEF.toLowerCase() }),
      reply(200, { status: 'error', error_message: 'Błędny NIP nabywcy' }),
      reply(200, { status: 'pending' }),
    ],
  });
  const body = await (await m.run()).json();
  eq(m.outcomes(), ['ksef_status/ksef_accepted', 'ksef_status/ksef_rejected', 'ksef_status/waiting'], 'kroki');
  eq(m.results[0].p_ksef_number, KSEF, 'numer KSeF');
  eq(m.results[1].p_error_message, 'Błędny NIP nabywcy', 'komunikat KSeF');
  eq(body.ksef_accepted, 1, 'licznik');
  assert(!m.logs.some((l) => l.includes('NIP nabywcy')), 'komunikat nie trafia do logów');
});

Deno.test('AC-16: 429 przy tworzeniu → retry kroku create; 5xx / sieć przy KSeF → retry; 6. próba → failed', async () => {
  const issued = { ...JOB, order_id: 'o2', status: 'issued', infakt_invoice_uuid: UUID };
  const m = setup([[JOB, issued, { ...issued, order_id: 'o3', status: 'ksef_pending', attempts: 5 }]], {
    'POST /async/invoices.json': reply(429),
    [STATUS]: [reply(404), fail],
    [SEND]: reply(503),
  });
  const body = await (await m.run()).json();
  eq(m.outcomes(), ['create/started', 'create/retry:transient', 'ksef_send/retry:transient', 'ksef_status/retry:transient'],
    'kroki');
  eq([body.retry, body.failed], [2, 1], 'liczniki');
});

for (const [name, route, code, message] of [
  ['5xx', reply(502), 'infakt_http_502', null],
  ['błąd sieci / czas', fail, 'create_uncertain', null],
  ['2xx bez identyfikatora zadania', reply(201, {}), 'create_uncertain', null],
  ['401', reply(401), 'infakt_auth', null],
  ['422 z błędami walidacji', reply(422, { errors: { client_tax_code: ['jest nieprawidłowy'] } }), 'infakt_rejected',
    '{"client_tax_code":["jest nieprawidłowy"]}'],
] as const) {
  Deno.test(`AC-17: tworzenie — ${name} → needs_review ${code}, bez ponowienia`, async () => {
    const m = setup([[JOB]], { 'POST /async/invoices.json': route as Route });
    await m.run();
    eq(m.outcomes(), ['create/started', `create/needs_review:${code}`], 'kroki');
    eq(m.results[1].p_error_message, message, 'komunikat');
    eq(m.calls.length, 1, 'jedno wywołanie POST');
  });
}

Deno.test('AC-17: zadanie inFakt zakończone błędem → needs_review infakt_rejected', async () => {
  const m = setup([[{ ...JOB, status: 'creating', infakt_task_ref: 'TASK-1' }]], {
    'GET /async/invoices/status/TASK-1.json': reply(200, { processing_code: 422, processing_description: 'Zły NIP' }),
  });
  await m.run();
  eq(m.outcomes(), ['poll/needs_review:infakt_rejected'], 'kroki');
  eq(m.results[0].p_error_message, 'Zły NIP', 'komunikat');
});

Deno.test('§5: brak części adresu → needs_review address_incomplete, bez wywołania inFakt', async () => {
  const m = setup([[{ ...JOB, invoice_postal_code: null }]], {});
  await m.run();
  eq(m.outcomes(), ['create/needs_review:address_incomplete'], 'kroki');
  eq(m.calls.length, 0, 'bez inFakt');
});

Deno.test('AC-19: brak INFAKT_API_URL / INFAKT_API_KEY → 503, zadania nietknięte', async () => {
  for (const config of [{ ...CONFIG, infaktApiUrl: undefined }, { ...CONFIG, infaktApiKey: '' }]) {
    const m = setup([[JOB]], {});
    const response = await m.run(undefined, config);
    eq([response.status, await response.json()], [503, { error: 'invoicing_not_configured' }], 'odpowiedź');
    eq(m.results.length, 0, 'bez claim i zmian');
  }
});

Deno.test('§8: zły sekret → 401, GET → 405', async () => {
  const m = setup([[JOB]], {});
  eq((await m.run('Bearer zly')).status, 401, '401');
  const get = await handle(new Request('http://localhost/', { method: 'GET' }), { fetch, config: CONFIG });
  eq(get.status, 405, '405');
});

Deno.test('§8: po 70 s niezaczęte zadania zwalniane (released) bez wywołań inFakt', async () => {
  const m = setup([[JOB, { ...JOB, order_id: 'o2', status: 'issued', infakt_invoice_uuid: UUID }]], {}, START_CUTOFF_MS);
  const response = await m.run();
  eq(response.status, 200, 'status');
  eq(m.outcomes(), ['create/released', 'ksef_send/released'], 'zwolnione');
  eq(m.calls.length, 0, 'bez inFakt');
});

Deno.test('§8: mapowanie — nazwa do 255 znaków, sposób zapłaty, data w Europe/Warsaw', () => {
  eq(itemName('a'.repeat(300)).length, 255, 'długość');
  assert(itemName('a'.repeat(300)).endsWith('…'), 'wielokropek');
  eq(paymentMethod({ ...JOB, payment_method: 'on_site', on_site_method: 'cash' }), 'cash', 'gotówka');
  eq(paymentMethod({ ...JOB, payment_method: 'on_site', on_site_method: 'terminal' }), 'card', 'karta');
  eq(warsawDate(new Date('2027-06-30T22:30:00Z')), '2027-07-01', 'data');
  const inv = invoicePayload({ ...JOB, paid_at: null }, new Date('2027-01-05T10:00:00Z')).invoice as Record<string, unknown>;
  eq([inv.invoice_date, inv.sale_date], ['2027-01-05', '2027-01-05'], 'daty');
});

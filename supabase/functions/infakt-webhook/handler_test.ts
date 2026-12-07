// Testy Deno: `deno test supabase/functions/` (SPEC-013 AC-18, AC-19; ADR-0010).
import { type Config, handle, hmac, invoiceUuid } from './handler.ts';

const WEBHOOK_SECRET = 'whsec_WEBHOOK_SECRET_VALUE';
const SECRET = 'sb_secret_SECRET_VALUE';
const INVOKE = 'invoke_INVOKE_SECRET_VALUE';
const URL_BASE = 'https://project.supabase.co';
const CONFIG: Config = { supabaseUrl: URL_BASE, secretKey: SECRET, webhookSecret: WEBHOOK_SECRET, invokeSecret: INVOKE };
const UUID = 'b0e5c1a2-0000-4000-8000-00000000f001';

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function equal(actual: unknown, expected: unknown, message: string) {
  assert(JSON.stringify(actual) === JSON.stringify(expected), `${message}: ${JSON.stringify(actual)} ≠ ${JSON.stringify(expected)}`);
}

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
const base64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));

async function sign(body: string, encoding: 'hex' | 'base64' = 'hex', secret = WEBHOOK_SECRET): Promise<string> {
  const mac = await hmac(secret, new TextEncoder().encode(body));
  return encoding === 'hex' ? hex(mac) : base64(mac);
}

interface Call {
  url: string;
  init?: RequestInit;
}

/** Zamockowany fetch: `rpc/invoice_job_mark_ksef_due` (zwraca `marked`) i `functions/v1/invoice-issue`. */
function harness(opts: { marked?: number; rpcStatus?: number; config?: Config } = {}) {
  const calls: Call[] = [];
  const logs: string[] = [];
  const fetchMock = (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, init });
    if (url.endsWith('/rest/v1/rpc/invoice_job_mark_ksef_due')) {
      return Promise.resolve(new Response(JSON.stringify(opts.marked ?? 1), { status: opts.rpcStatus ?? 200 }));
    }
    if (url.endsWith('/functions/v1/invoice-issue')) return Promise.resolve(new Response('{}', { status: 200 }));
    return Promise.reject(new Error(`nieoczekiwany URL ${url}`));
  };
  const deps = { fetch: fetchMock as typeof fetch, config: opts.config ?? CONFIG, log: (m: string) => logs.push(m) };
  const rpcCalls = () => calls.filter((c) => c.url.includes('/rpc/'));
  const issueCalls = () => calls.filter((c) => c.url.endsWith('/functions/v1/invoice-issue'));
  return { calls, logs, deps, rpcCalls, issueCalls };
}

function webhook(body: string, signature?: string, method = 'POST'): Request {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (signature !== undefined) headers['X-Infakt-Signature'] = signature;
  return new Request(`${URL_BASE}/functions/v1/infakt-webhook`, { method, headers, body: method === 'POST' ? body : undefined });
}

const SUCCESS = JSON.stringify({ event: 'send_to_ksef_success', invoice_uuid: UUID, status: 'accepted', ksef_number: '1234-KSEF' });

Deno.test('AC-18: poprawny podpis hex → mark_ksef_due z invoice_uuid, wywołanie invoice-issue, 200', async () => {
  const h = harness();
  const response = await handle(webhook(SUCCESS, await sign(SUCCESS, 'hex')), h.deps);
  equal(response.status, 200, 'status');
  equal(h.rpcCalls().length, 1, 'jedno wywołanie RPC');
  equal(JSON.parse(String(h.rpcCalls()[0].init?.body)), { p_invoice_uuid: UUID }, 'argumenty RPC');
  equal(h.issueCalls().length, 1, 'wywołanie invoice-issue');
  equal(new Headers(h.issueCalls()[0].init?.headers).get('Authorization'), `Bearer ${INVOKE}`, 'sekret wywołania');
});

Deno.test('AC-18: podpis hex wielkimi literami jest akceptowany', async () => {
  const h = harness();
  const response = await handle(webhook(SUCCESS, (await sign(SUCCESS, 'hex')).toUpperCase()), h.deps);
  equal(response.status, 200, 'status');
});

Deno.test('AC-18: poprawny podpis base64 → 200', async () => {
  const h = harness();
  const body = JSON.stringify({ event: 'send_to_ksef_error', data: { invoice_uuid: UUID } });
  const response = await handle(webhook(body, await sign(body, 'base64')), h.deps);
  equal(response.status, 200, 'status');
  equal(JSON.parse(String(h.rpcCalls()[0].init?.body)), { p_invoice_uuid: UUID }, 'uuid z `data`');
  equal(h.issueCalls().length, 1, 'wywołanie invoice-issue');
});

Deno.test('AC-18: zły podpis, brak podpisu, inny sekret, zmienione body → 401 bez zmian w bazie', async () => {
  const cases: [string, string | undefined][] = [
    ['zły podpis', 'deadbeef'],
    ['brak nagłówka', undefined],
    ['pusty nagłówek', ''],
    ['inny sekret', await sign(SUCCESS, 'hex', 'other-secret')],
    ['podpis innego body', await sign(SUCCESS.replace(UUID, 'other'), 'base64')],
  ];
  for (const [name, signature] of cases) {
    const h = harness();
    const response = await handle(webhook(SUCCESS, signature), h.deps);
    equal(response.status, 401, name);
    equal(h.calls.length, 0, `${name}: brak wywołań`);
  }
});

Deno.test('AC-18: body bez invoice_uuid → wszystkie ksef_pending (p_invoice_uuid = null)', async () => {
  for (const body of ['', '{}', 'nie-json', '{"invoice_uuid":"zła wartość; drop"}']) {
    const h = harness({ marked: 3 });
    const response = await handle(webhook(body, await sign(body)), h.deps);
    equal(response.status, 200, `status dla ${JSON.stringify(body)}`);
    equal(JSON.parse(String(h.rpcCalls()[0].init?.body)), { p_invoice_uuid: null }, 'argumenty RPC');
    equal(h.issueCalls().length, 1, 'wywołanie invoice-issue');
  }
});

Deno.test('AC-18: nieznany invoice_uuid → 200 bez wywołania invoice-issue', async () => {
  const h = harness({ marked: 0 });
  const response = await handle(webhook(SUCCESS, await sign(SUCCESS)), h.deps);
  equal(response.status, 200, 'status');
  equal(h.issueCalls().length, 0, 'bez invoice-issue');
});

Deno.test('AC-18: treść webhooka (status, ksef_number) nie trafia do bazy ani do invoice-issue', async () => {
  const h = harness();
  await handle(webhook(SUCCESS, await sign(SUCCESS)), h.deps);
  for (const call of h.calls) {
    const sent = String(call.init?.body ?? '');
    assert(!sent.includes('1234-KSEF') && !sent.includes('accepted'), `treść webhooka w wywołaniu ${call.url}`);
  }
});

Deno.test('AC-18: invoice-issue po odpowiedzi (background)', async () => {
  const h = harness();
  const pending: Promise<unknown>[] = [];
  const response = await handle(webhook(SUCCESS, await sign(SUCCESS)), { ...h.deps, background: (w) => pending.push(w) });
  equal(response.status, 200, 'status');
  equal(pending.length, 1, 'praca w tle');
  await Promise.all(pending);
  equal(h.issueCalls().length, 1, 'wywołanie invoice-issue');
});

Deno.test('AC-18: brak INVOICE_INVOKE_SECRET → 200, odczyt zrobi pg_cron', async () => {
  const h = harness({ config: { ...CONFIG, invokeSecret: undefined } });
  const response = await handle(webhook(SUCCESS, await sign(SUCCESS)), h.deps);
  equal(response.status, 200, 'status');
  equal(h.issueCalls().length, 0, 'bez invoice-issue');
});

Deno.test('AC-18: błąd RPC → 500 (inFakt ponowi)', async () => {
  const h = harness({ rpcStatus: 500 });
  const response = await handle(webhook(SUCCESS, await sign(SUCCESS)), h.deps);
  equal(response.status, 500, 'status');
  equal(h.issueCalls().length, 0, 'bez invoice-issue');
});

Deno.test('AC-19: brak INFAKT_WEBHOOK_SECRET → 503 bez zmian w bazie', async () => {
  const h = harness({ config: { ...CONFIG, webhookSecret: undefined } });
  const response = await handle(webhook(SUCCESS, await sign(SUCCESS)), h.deps);
  equal(response.status, 503, 'status');
  equal(h.calls.length, 0, 'brak wywołań');
});

Deno.test('AC-18: metoda inna niż POST → 405', async () => {
  const h = harness();
  const response = await handle(webhook('', undefined, 'GET'), h.deps);
  equal(response.status, 405, 'status');
});

Deno.test('AC-18: odpowiedź i logi bez danych poufnych (sekrety, treść webhooka)', async () => {
  const h = harness();
  const response = await handle(webhook(SUCCESS, await sign(SUCCESS)), h.deps);
  const text = await response.text() + h.logs.join('\n');
  for (const secret of [WEBHOOK_SECRET, SECRET, INVOKE, UUID, '1234-KSEF']) {
    assert(!text.includes(secret), `wyciek: ${secret}`);
  }
  const bad = harness();
  const denied = await handle(webhook(SUCCESS, 'deadbeef'), bad.deps);
  const deniedText = await denied.text() + bad.logs.join('\n');
  assert(!deniedText.includes(WEBHOOK_SECRET) && !deniedText.includes(UUID), 'wyciek przy 401');
});

Deno.test('invoiceUuid: górny poziom, `data`, `invoice`; odrzuca wartości spoza wzorca', () => {
  const enc = (v: unknown) => new TextEncoder().encode(JSON.stringify(v));
  equal(invoiceUuid(enc({ invoice_uuid: UUID })), UUID, 'górny poziom');
  equal(invoiceUuid(enc({ invoice: { invoice_uuid: ` ${UUID} ` } })), UUID, '`invoice`, przycięte');
  equal(invoiceUuid(enc({ invoice_uuid: 42 })), null, 'liczba');
  equal(invoiceUuid(enc([UUID])), null, 'tablica');
});

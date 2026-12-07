/**
 * Edge Function `invoice-issue` (SPEC-013 AC-13…AC-17, AC-19, §8; ADR-0010). Przetwarza kolejkę `invoice_jobs`.
 * Wywołują ją: `invoke_invoice_issue()` (`pg_net` po opłaceniu, „Zatwierdź”, „Ponów”), `pg_cron` `invoice-issue-retry`
 * i `infakt-webhook` — POST z `Authorization: Bearer <INVOICE_INVOKE_SECRET>` (bez JWT).
 * Kroki zadania (stany i przejścia liczy baza — `rpc/invoice_jobs_result`):
 * - `queued`: `create/started` (`creating`, przed inFakt) → `POST /async/invoices.json` → `create/task_created`;
 * - `creating`: odpytywanie zadania inFakt (do 20 s) → `GET /invoices/{uuid}.json` → `poll/issued`;
 * - `issued`: odczyt statusu KSeF (bez ponownej wysyłki, gdy trwa / zakończona) → `POST /ksef2/documents/{uuid}/send.json`;
 * - `ksef_pending`: `GET /ksef2/documents/{uuid}/status.json` → przyjęta / odrzucona / czeka.
 * Tworzenie: tylko 429 jest ponawiane; każdy inny niepewny wynik → `needs_review` (bez duplikatu faktury, AC-17).
 * Logi: id zamówienia, krok, kod HTTP, `error_code` — bez danych firmy, treści odpowiedzi inFakt i klucza.
 */
import * as infakt from './infakt.ts';

export interface Config {
  supabaseUrl?: string;
  secretKey?: string;
  invokeSecret?: string;
  infaktApiUrl?: string;
  infaktApiKey?: string;
}

export interface Deps {
  fetch: typeof fetch;
  config: Config;
  /** Zegar i oczekiwanie (w testach podstawione). */
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  log?: (message: string) => void;
}

export const JOB_LIMIT = 10;
export const CALL_TIMEOUT_MS = 15_000;
export const POLL_MAX_MS = 20_000;
export const POLL_INTERVAL_MS = 2_000;
/** §8: po 70 s nie zaczynamy kolejnego zadania; odpytywanie kończy się, gdy do 120 s zostaje mniej niż 20 s. */
export const START_CUTOFF_MS = 70_000;
export const TOTAL_MS = 120_000;

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

/** Porównanie w stałym czasie (jak `mail-send`). */
function safeEqual(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

/** Wynik wywołania inFakt: `status` 0 = błąd sieci / przekroczony czas. */
interface Reply {
  status: number;
  body: Record<string, unknown> | null;
}

const ok = (r: Reply) => r.status >= 200 && r.status < 300;
/** AC-16: błąd przejściowy odczytu / wysyłki do KSeF. */
const transient = (r: Reply) => r.status === 0 || r.status === 429 || r.status >= 500;

interface Outcome {
  outcome: string;
  error_code?: string;
  error_message?: string | null;
  task_ref?: string;
  invoice_uuid?: string;
  invoice_number?: string;
  ksef_number?: string;
}

export async function handle(request: Request, deps: Deps): Promise<Response> {
  const log = deps.log ?? console.error;
  const now = deps.now ?? Date.now;
  const sleep = deps.sleep ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)));
  const started = now();
  if (request.method !== 'POST') return json(405, { error: 'method_not_allowed' });

  const c = deps.config;
  if (!c.supabaseUrl || !c.secretKey || !c.invokeSecret) {
    log('invoice-issue: brak konfiguracji (SUPABASE_URL, klucz secret lub INVOICE_INVOKE_SECRET)');
    return json(500, { error: 'not_configured' });
  }
  if (!safeEqual(request.headers.get('Authorization') ?? '', `Bearer ${c.invokeSecret}`)) {
    return json(401, { error: 'unauthorized' });
  }
  // AC-19: bez konfiguracji inFakt zadania czekają nietknięte.
  if (!c.infaktApiUrl || !c.infaktApiKey) {
    log('invoice-issue: brak INFAKT_API_URL / INFAKT_API_KEY — zadania czekają w kolejce');
    return json(503, { error: 'invoicing_not_configured' });
  }
  const apiUrl = c.infaktApiUrl.replace(/\/+$/, '');
  const apiKey = c.infaktApiKey;
  const dbHeaders = { apikey: c.secretKey, Authorization: `Bearer ${c.secretKey}`, 'Content-Type': 'application/json' };

  async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
    const response = await deps.fetch(`${c.supabaseUrl}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: dbHeaders,
      body: JSON.stringify(args),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error(`${name}: odpowiedź ${response.status}`);
    }
    return (await response.json()) as T;
  }

  async function call(method: 'GET' | 'POST', path: string, body?: unknown): Promise<Reply> {
    try {
      const response = await deps.fetch(`${apiUrl}${path}`, {
        method,
        headers: { 'X-inFakt-ApiKey': apiKey, Accept: 'application/json', 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(CALL_TIMEOUT_MS),
      });
      const raw = await response.text();
      let parsed: unknown = null;
      try {
        parsed = raw ? JSON.parse(raw) : null;
      } catch {
        parsed = null;
      }
      const record = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, unknown> : null;
      return { status: response.status, body: record };
    } catch {
      return { status: 0, body: null };
    }
  }

  const counts = { processed: 0, issued: 0, ksef_accepted: 0, retry: 0, needs_review: 0, failed: 0 };

  async function result(job: infakt.Job, step: string, o: Outcome, http?: number): Promise<string> {
    const state = await rpc<string>('invoice_jobs_result', {
      p_order_id: job.order_id,
      p_step: step,
      p_outcome: o.outcome,
      p_error_code: o.error_code ?? null,
      p_error_message: o.error_message ?? null,
      p_task_ref: o.task_ref ?? null,
      p_invoice_uuid: o.invoice_uuid ?? null,
      p_invoice_number: o.invoice_number ?? null,
      p_ksef_number: o.ksef_number ?? null,
    });
    if (o.outcome === 'retry') counts[state === 'failed' ? 'failed' : 'retry']++;
    else if (o.outcome === 'issued' || o.outcome === 'needs_review' || o.outcome === 'ksef_accepted') counts[o.outcome]++;
    if (!['started', 'task_created'].includes(o.outcome)) {
      log(`invoice-issue: ${job.order_id} ${step}${http !== undefined ? ` HTTP ${http}` : ''} — ${o.outcome}` +
        `${o.error_code ? ` ${o.error_code}` : ''} → ${state}`);
    }
    return state;
  }

  /** Odczyt / wysyłka do KSeF i odczyt zadania: 429, 5xx, czas, sieć → ponowienie; inne 4xx → `needs_review`. */
  const readError = (r: Reply): Outcome =>
    transient(r)
      ? { outcome: 'retry', error_code: 'transient' }
      : { outcome: 'needs_review', error_code: `infakt_http_${r.status}`, error_message: infakt.errorMessage(r.body) };

  // AC-13, AC-17: tworzenie faktury. Zwraca identyfikator zadania inFakt albo null (stan zapisany w bazie).
  async function create(job: infakt.Job): Promise<string | null> {
    if (!job.invoice_street || !job.invoice_postal_code || !job.invoice_city) {
      await result(job, 'create', { outcome: 'needs_review', error_code: 'address_incomplete' });
      return null;
    }
    const payload = infakt.invoicePayload(job, new Date(now()));
    await result(job, 'create', { outcome: 'started' });
    const r = await call('POST', '/async/invoices.json', payload);
    const ref = ok(r) ? infakt.taskRef(r.body) : null;
    if (ref) {
      await result(job, 'create', { outcome: 'task_created', task_ref: ref }, r.status);
      return ref;
    }
    let o: Outcome;
    if (r.status === 429) o = { outcome: 'retry', error_code: 'transient' };
    else if (r.status === 400 || r.status === 422) {
      o = { outcome: 'needs_review', error_code: 'infakt_rejected', error_message: infakt.errorMessage(r.body) };
    } else if (r.status === 401 || r.status === 403) o = { outcome: 'needs_review', error_code: 'infakt_auth' };
    else if (r.status === 0 || ok(r)) o = { outcome: 'needs_review', error_code: 'create_uncertain' };
    else o = { outcome: 'needs_review', error_code: `infakt_http_${r.status}` };
    await result(job, 'create', o, r.status);
    return null;
  }

  // AC-13: odpytywanie zadania inFakt do 20 s, potem numer faktury. Zwraca uuid po `issued`.
  async function poll(job: infakt.Job, ref: string): Promise<string | null> {
    const pollStart = now();
    let uuid: string | null = null;
    while (TOTAL_MS - (now() - started) >= POLL_MAX_MS) {
      const r = await call('GET', `/async/invoices/status/${encodeURIComponent(ref)}.json`);
      if (!ok(r)) {
        await result(job, 'poll', readError(r), r.status);
        return null;
      }
      const task = infakt.taskState(r.body);
      if (task.state === 'done') {
        uuid = task.uuid;
        break;
      }
      if (task.state === 'error') {
        await result(job, 'poll', {
          outcome: 'needs_review',
          error_code: 'infakt_rejected',
          error_message: infakt.errorMessage(r.body),
        }, r.status);
        return null;
      }
      if (now() - pollStart + POLL_INTERVAL_MS >= POLL_MAX_MS) break;
      await sleep(POLL_INTERVAL_MS);
    }
    if (!uuid) {
      await result(job, 'poll', { outcome: 'waiting' });
      return null;
    }
    const r = await call('GET', `/invoices/${encodeURIComponent(uuid)}.json`);
    const number = ok(r) ? infakt.invoiceNumber(r.body) : null;
    if (!number) {
      await result(job, 'poll', ok(r) ? { outcome: 'retry', error_code: 'transient' } : readError(r), r.status);
      return null;
    }
    const state = await result(job, 'poll', { outcome: 'issued', invoice_uuid: uuid, invoice_number: number }, r.status);
    return state === 'issued' ? uuid : null;
  }

  // AC-14: wysyłka do KSeF; najpierw odczyt statusu — gdy wysyłka trwa lub się zakończyła, bez drugiej wysyłki.
  async function ksefSend(job: infakt.Job, uuid: string): Promise<void> {
    const path = `/ksef2/documents/${encodeURIComponent(uuid)}`;
    const status = await call('GET', `${path}/status.json`);
    if (!ok(status) && status.status !== 404) {
      await result(job, 'ksef_send', readError(status), status.status);
      return;
    }
    const state = ok(status) ? infakt.ksefStatus(status.body).state : 'none';
    if (state === 'accepted' || state === 'pending') {
      await result(job, 'ksef_send', { outcome: 'ksef_sent' }, status.status);
      return;
    }
    const r = await call('POST', `${path}/send.json`, {});
    await result(job, 'ksef_send', ok(r) ? { outcome: 'ksef_sent' } : readError(r), r.status);
  }

  // AC-15: odczyt statusu KSeF.
  async function ksefCheck(job: infakt.Job, uuid: string): Promise<void> {
    const r = await call('GET', `/ksef2/documents/${encodeURIComponent(uuid)}/status.json`);
    if (!ok(r)) {
      await result(job, 'ksef_status', readError(r), r.status);
      return;
    }
    const ksef = infakt.ksefStatus(r.body);
    const o: Outcome = ksef.state === 'accepted' && ksef.ksefNumber
      ? { outcome: 'ksef_accepted', ksef_number: ksef.ksefNumber }
      : ksef.state === 'rejected'
      ? { outcome: 'ksef_rejected', error_message: ksef.message }
      : { outcome: 'waiting' };
    await result(job, 'ksef_status', o, r.status);
  }

  async function processJob(job: infakt.Job): Promise<void> {
    if (job.status === 'queued') {
      const ref = await create(job);
      if (ref) await poll(job, ref);
    } else if (job.status === 'creating') {
      if (job.infakt_task_ref) await poll(job, job.infakt_task_ref);
      else await result(job, 'poll', { outcome: 'released' });
    } else if (job.status === 'issued' && job.infakt_invoice_uuid) {
      await ksefSend(job, job.infakt_invoice_uuid);
    } else if (job.status === 'ksef_pending' && job.infakt_invoice_uuid) {
      await ksefCheck(job, job.infakt_invoice_uuid);
    } else {
      log(`invoice-issue: ${job.order_id} — nieobsługiwany stan ${job.status}`);
    }
  }

  const stepOf: Record<string, string> = { queued: 'create', creating: 'poll', issued: 'ksef_send', ksef_pending: 'ksef_status' };
  let failedUnexpectedly = false;
  try {
    // Kolejne partie do 10 zadań łącznie — zadanie wystawione w tym wywołaniu wraca od razu jako `issued` (wysyłka do KSeF).
    while (counts.processed < JOB_LIMIT && now() - started < START_CUTOFF_MS) {
      const jobs = await rpc<infakt.Job[]>('invoice_jobs_claim', { p_limit: JOB_LIMIT - counts.processed });
      if (!Array.isArray(jobs) || jobs.length === 0) break;
      for (const job of jobs) {
        if (now() - started >= START_CUTOFF_MS) {
          await result(job, stepOf[job.status] ?? 'create', { outcome: 'released' });
          continue;
        }
        counts.processed++;
        try {
          await processJob(job);
        } catch (e) {
          failedUnexpectedly = true;
          log(`invoice-issue: ${job.order_id} — ${e instanceof Error ? e.message.slice(0, 100) : 'nieoczekiwany błąd'}`);
        }
      }
    }
  } catch (e) {
    log(`invoice-issue: ${e instanceof Error ? e.message.slice(0, 100) : 'nieoczekiwany błąd'}`);
    return json(500, { error: 'invoice_issue_failed', ...counts });
  }
  return failedUnexpectedly ? json(500, { error: 'invoice_issue_failed', ...counts }) : json(200, counts);
}

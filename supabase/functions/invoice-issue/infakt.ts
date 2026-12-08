/**
 * inFakt API v3 — mapowanie danych faktury i odczyt odpowiedzi (SPEC-013 §8, ADR-0010).
 * Nazwy pól według dokumentacji docs.infakt.pl; potwierdza je smoke test sandboxu (#200). Wszystkie zmiany nazw pól
 * i wartości słownikowych — tylko w tym pliku.
 */

/** Zadanie z `rpc/invoice_jobs_claim` (dane faktury i stawka `invoice_vat_rate()` z bazy). */
export interface Job {
  order_id: string;
  status: string;
  attempts: number;
  create_started_at: string | null;
  infakt_task_ref: string | null;
  infakt_invoice_uuid: string | null;
  ksef_sent_at: string | null;
  order_number: string;
  item_name: string;
  amount: number;
  paid_at: string | null;
  payment_method: string;
  on_site_method: string | null;
  invoice_nip: string | null;
  invoice_company_name: string | null;
  invoice_street: string | null;
  invoice_postal_code: string | null;
  invoice_city: string | null;
  invoice_country: string | null;
  vat_rate: string;
}

export const ITEM_NAME_MAX = 255;

/** Data w Europe/Warsaw `YYYY-MM-DD`. */
export function warsawDate(date: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Warsaw', year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(date);
}

export function itemName(name: string): string {
  return name.length > ITEM_NAME_MAX ? `${name.slice(0, ITEM_NAME_MAX - 1)}…` : name;
}

/** §8: `tpay` → przelew (inFakt nie ma osobnej wartości dla Tpay), `on_site` + `cash` → gotówka, + `terminal` → karta. */
export function paymentMethod(job: Job): string {
  if (job.payment_method === 'on_site') return job.on_site_method === 'cash' ? 'cash' : 'card';
  return 'transfer';
}

/** Treść `POST /async/invoices.json` (§8). Kwoty w groszach; stawka VAT wyłącznie z bazy (`vat_rate`). */
export function invoicePayload(job: Job, now: Date): Record<string, unknown> {
  const saleDate = warsawDate(job.paid_at ? new Date(job.paid_at) : now);
  return {
    invoice: {
      kind: 'vat',
      currency: 'PLN',
      invoice_date: warsawDate(now),
      sale_date: saleDate,
      payment_method: paymentMethod(job),
      payment_date: saleDate,
      status: 'paid',
      paid_date: saleDate,
      paid_price: job.amount,
      notes: `Zamówienie ${job.order_number}`,
      client_business_activity_kind: 'other_business',
      client_tax_code: job.invoice_nip,
      client_company_name: job.invoice_company_name,
      client_street: job.invoice_street,
      client_post_code: job.invoice_postal_code,
      client_city: job.invoice_city,
      client_country: job.invoice_country || 'PL',
      services: [{
        name: itemName(job.item_name),
        gross_price: job.amount,
        quantity: 1,
        unit: 'szt.',
        tax_symbol: job.vat_rate,
      }],
    },
  };
}

type Body = Record<string, unknown> | null;

/** Limit czasu każdego wywołania inFakt (§8). */
export const CALL_TIMEOUT_MS = 15_000;

/** Wynik wywołania inFakt: `status` 0 = błąd sieci / przekroczony czas; `body` — obiekt JSON albo null. */
export interface Reply {
  status: number;
  body: Body;
}

export type Call = (method: 'GET' | 'POST', path: string, body?: unknown) => Promise<Reply>;

/** Klient inFakt API v3 (`X-inFakt-ApiKey`, 15 s) — wspólny dla `invoice-issue` i smoke testu sandboxu (#200). */
export function client(fetchFn: typeof fetch, apiUrl: string, apiKey: string): Call {
  const base = apiUrl.replace(/\/+$/, '');
  return async (method, path, body) => {
    try {
      const response = await fetchFn(`${base}${path}`, {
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
  };
}

function text(value: unknown): string | null {
  if (typeof value === 'string' && value.trim()) return value.trim();
  if (typeof value === 'number') return String(value);
  return null;
}

/** Komunikat błędu inFakt/KSeF dla admina (`error_message`, do 500 znaków; nie trafia do logów). */
export function errorMessage(body: Body): string | null {
  if (!body) return null;
  for (const key of ['error_message', 'processing_description', 'status_description', 'message', 'error']) {
    const value = text(body[key]);
    if (value) return value.slice(0, 500);
  }
  for (const key of ['invoice_errors', 'errors']) {
    if (body[key]) return JSON.stringify(body[key]).slice(0, 500);
  }
  return null;
}

/** `POST /async/invoices.json` → identyfikator zadania asynchronicznego. */
export function taskRef(body: Body): string | null {
  return text(body?.invoice_task_reference_number) ?? text(body?.reference_number);
}

/** `GET /async/invoices/status/{ref}.json`: `done` (uuid), `error` (zadanie zakończone błędem), `pending`. */
export function taskState(body: Body): { state: 'done'; uuid: string } | { state: 'error' | 'pending' } {
  const uuid = text(body?.invoice_uuid);
  if (uuid) return { state: 'done', uuid };
  const code = Number(body?.processing_code);
  return { state: Number.isFinite(code) && code >= 400 ? 'error' : 'pending' };
}

/** `GET /invoices/{uuid}.json` → numer faktury. */
export function invoiceNumber(body: Body): string | null {
  return text(body?.number);
}

const KSEF_NOT_REQUESTED = /nie zlecono wysyłki do ksef/i;

/**
 * `GET /ksef2/documents/{uuid}/status.json` dla dokumentu, którego nikt jeszcze nie wysłał: inFakt odpowiada 422
 * „Dla wybranego dokumentu nie zlecono wysyłki do KSeF.” (sandbox, 12.2026) — to stan `none`, nie błąd.
 */
export function ksefNotSent(reply: Reply): boolean {
  return reply.status === 422 && KSEF_NOT_REQUESTED.test(JSON.stringify(reply.body ?? ''));
}

const KSEF_NUMBER = /^[0-9]{10}-[0-9]{8}-[0-9A-F]{12}-[0-9A-F]{2}$/;

export type KsefState = 'accepted' | 'rejected' | 'pending' | 'none';

/**
 * `GET /ksef2/documents/{uuid}/status.json`: `accepted` (numer KSeF), `rejected` (komunikat), `pending` (wysyłka trwa),
 * `none` (dokument nie był wysłany). Nazwy stanów zgodne ze zdarzeniami webhooka (`send_to_ksef_success` / `_error`).
 */
export function ksefStatus(body: Body): { state: KsefState; ksefNumber: string | null; message: string | null } {
  const status = (text(body?.status) ?? text(body?.ksef_status) ?? text(body?.state) ?? '').toLowerCase();
  const raw = (text(body?.ksef_number) ?? text(body?.ksef_reference_number) ?? '').toUpperCase();
  const ksefNumber = KSEF_NUMBER.test(raw) ? raw : null;
  if (/error|reject|fail|invalid/.test(status)) return { state: 'rejected', ksefNumber: null, message: errorMessage(body) };
  if (ksefNumber || /success|accept/.test(status)) return { state: 'accepted', ksefNumber, message: null };
  if (/pend|process|sen[dt]|queue|progress|wait/.test(status)) return { state: 'pending', ksefNumber: null, message: null };
  return { state: 'none', ksefNumber: null, message: null };
}

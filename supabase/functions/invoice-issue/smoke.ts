/**
 * Smoke test sandboxu inFakt (SPEC-013 §8 „Smoke test”, ADR-0010, #200). Uruchamiany ręcznie przez workflow
 * `.github/workflows/infakt-sandbox-smoke.yml` (environment staging):
 *   deno run --allow-net --allow-env=INFAKT_API_URL,INFAKT_API_KEY,SMOKE_NIP supabase/functions/invoice-issue/smoke.ts
 * Kroki — ten sam klient i mapowanie co `invoice-issue` (`infakt.ts`):
 *   1. `POST /async/invoices.json` (faktura testowa 1,00 zł na NIP z sandboxu) → zadanie asynchroniczne;
 *   2. `GET /async/invoices/status/{ref}.json` do 60 s → uuid faktury;
 *   3. `GET /invoices/{uuid}.json` → numer faktury i porównanie wysłanych pól (bez wartości w logu);
 *   4. `POST /ksef2/documents/{uuid}/send.json` → wysyłka do testowego KSeF;
 *   5. `GET /ksef2/documents/{uuid}/status.json` do 5 min → numer KSeF.
 * Log: tylko kroki, kody HTTP, stany, numer faktury i numer KSeF. Gdy odpowiedź nie ma oczekiwanego pola — nazwy pól
 * odpowiedzi (bez wartości), żeby poprawić mapowanie w `infakt.ts`. Przy odrzuceniu faktury — komunikaty walidacji
 * inFakt (`pole: komunikat`) z zamaskowanymi ciągami cyfr (NIP, kody pocztowe). Bez klucza API i NIP-u.
 * Kod wyjścia: 0 — numer KSeF otrzymany, 1 — błąd.
 */
import * as infakt from './infakt.ts';

export interface SmokeConfig {
  apiUrl?: string;
  apiKey?: string;
  /** NIP nabywcy faktury testowej (NIP z sandboxu inFakt / testowego KSeF). */
  nip?: string;
}

export interface SmokeDeps {
  fetch: typeof fetch;
  config: SmokeConfig;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  log?: (message: string) => void;
}

export const TASK_MAX_MS = 60_000;
export const TASK_INTERVAL_MS = 3_000;
export const KSEF_MAX_MS = 5 * 60_000;
export const KSEF_INTERVAL_MS = 10_000;
/** Kwota faktury testowej w groszach (1,00 zł). */
export const SMOKE_AMOUNT = 100;

const ok = (r: infakt.Reply) => r.status >= 200 && r.status < 300;

/** NIP: 10 cyfr z poprawną cyfrą kontrolną (myślniki i spacje pomijane). */
export function normalizeNip(value: string | undefined): string | null {
  const digits = (value ?? '').replace(/[\s-]/g, '');
  if (!/^\d{10}$/.test(digits)) return null;
  const weights = [6, 5, 7, 2, 3, 4, 5, 6, 7];
  const sum = weights.reduce((acc, w, i) => acc + w * Number(digits[i]), 0);
  return sum % 11 === Number(digits[9]) ? digits : null;
}

/** Zadanie testowe w kształcie `invoice_jobs_claim` — mapowanie na fakturę robi `infakt.invoicePayload`, jak w produkcji. */
export function smokeJob(nip: string, now: Date): infakt.Job {
  const stamp = now.toISOString().replace(/\D/g, '').slice(0, 14);
  return {
    order_id: `smoke-${stamp}`,
    status: 'queued',
    attempts: 0,
    create_started_at: null,
    infakt_task_ref: null,
    infakt_invoice_uuid: null,
    ksef_sent_at: null,
    order_number: `SMOKE-${stamp}`,
    item_name: 'Smoke test sandboxu inFakt — faktura testowa',
    amount: SMOKE_AMOUNT,
    paid_at: now.toISOString(),
    payment_method: 'tpay',
    on_site_method: null,
    invoice_nip: nip,
    invoice_company_name: 'Firma testowa (smoke test)',
    invoice_street: 'ul. Testowa 1',
    invoice_postal_code: '00-001',
    invoice_city: 'Warszawa',
    invoice_country: 'PL',
    // Stała stawka jak `invoice_vat_rate()` w bazie (SPEC-013 §5).
    vat_rate: '23',
  };
}

/** Nazwy pól odpowiedzi (bez wartości) — do potwierdzenia mapowania w `infakt.ts`. */
export function keys(body: Record<string, unknown> | null): string {
  return body ? Object.keys(body).sort().join(', ') || '(pusty obiekt)' : '(brak JSON)';
}

export const ERROR_LINES_MAX = 20;
const ERROR_LINE_MAX = 200;

/** Ciągi 4+ cyfr (NIP, numery) → `…`, żeby komunikat walidacji nie ujawnił danych z faktury. */
function mask(value: string): string {
  return value.replace(/\d[\d\s-]{2,}\d/g, (m) => (m.replace(/\D/g, '').length >= 4 ? '…' : m));
}

/**
 * Komunikaty walidacji inFakt (`invoice_errors`, `errors`, `processing_description`) jako `pole: komunikat`.
 * Nazwy pól wprost (to nazwy z `infakt.ts`), komunikaty zamaskowane `mask()`, maks. 20 linii po 200 znaków.
 */
export function errorDetails(body: Record<string, unknown> | null): string[] {
  const lines: string[] = [];
  const walk = (value: unknown, path: string) => {
    if (lines.length >= ERROR_LINES_MAX || value === null || value === undefined) return;
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      const text = mask(String(value)).slice(0, ERROR_LINE_MAX);
      lines.push(path ? `${path}: ${text}` : text);
    } else if (Array.isArray(value)) {
      for (const item of value) walk(item, path);
    } else if (typeof value === 'object') {
      for (const [k, v] of Object.entries(value as Record<string, unknown>)) walk(v, path ? `${path}.${k}` : k);
    }
  };
  if (!body) return lines;
  walk(body.processing_description, 'processing_description');
  walk(body.invoice_errors, '');
  walk(body.errors, '');
  return lines;
}

/** Porównanie wysłanych pól faktury z odczytem: nazwa pola → zgodne / różne / brak w odpowiedzi (bez wartości). */
export function compareFields(sent: Record<string, unknown>, read: Record<string, unknown> | null): string[] {
  const source = read && typeof read.invoice === 'object' && read.invoice ? read.invoice as Record<string, unknown> : read;
  return Object.keys(sent).filter((k) => k !== 'services').sort().map((k) => {
    if (!source || !(k in source)) return `${k}: brak w odpowiedzi`;
    return `${k}: ${String(source[k]) === String(sent[k]) ? 'zgodne' : 'różne'}`;
  });
}

export async function smoke(deps: SmokeDeps): Promise<boolean> {
  const log = deps.log ?? console.log;
  const now = deps.now ?? Date.now;
  const sleep = deps.sleep ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)));
  const c = deps.config;
  if (!c.apiUrl || !c.apiKey) {
    log('BŁĄD: brak INFAKT_API_URL / INFAKT_API_KEY (sekrety environment staging)');
    return false;
  }
  if (!/sandbox/i.test(c.apiUrl)) {
    log('BŁĄD: INFAKT_API_URL nie wskazuje sandboxu inFakt — smoke test działa tylko na sandboxie');
    return false;
  }
  const nip = normalizeNip(c.nip);
  if (!nip) {
    log('BŁĄD: brak poprawnego NIP-u nabywcy testowego (pole „nip” przy uruchomieniu workflow)');
    return false;
  }
  const call = infakt.client(deps.fetch, c.apiUrl, c.apiKey);

  // 1. Tworzenie faktury.
  const payload = infakt.invoicePayload(smokeJob(nip, new Date(now())), new Date(now()));
  const created = await call('POST', '/async/invoices.json', payload);
  const ref = ok(created) ? infakt.taskRef(created.body) : null;
  log(`1/5 tworzenie faktury: HTTP ${created.status}${ref ? ' — zadanie przyjęte' : ''}`);
  if (!ref) {
    log(`BŁĄD: brak identyfikatora zadania; pola odpowiedzi: ${keys(created.body)}`);
    for (const line of errorDetails(created.body)) log(`    ${line}`);
    if (created.status === 401 || created.status === 403) log('Sprawdź klucz API i zakresy (api:invoices:write).');
    return false;
  }

  // 2. Odpytywanie zadania asynchronicznego.
  let uuid: string | null = null;
  const taskStart = now();
  while (!uuid) {
    const r = await call('GET', `/async/invoices/status/${encodeURIComponent(ref)}.json`);
    const task = ok(r) ? infakt.taskState(r.body) : null;
    const code = r.body?.processing_code;
    log(`2/5 zadanie inFakt: HTTP ${r.status} — ${task?.state ?? 'błąd'}${typeof code === 'number' ? ` (kod ${code})` : ''}`);
    if (!task || task.state === 'error') {
      log(`BŁĄD: zadanie nie utworzyło faktury; pola odpowiedzi: ${keys(r.body)}`);
      for (const line of errorDetails(r.body)) log(`    ${line}`);
      return false;
    }
    if (task.state === 'done') uuid = task.uuid;
    else if (now() - taskStart + TASK_INTERVAL_MS >= TASK_MAX_MS) {
      log(`BŁĄD: brak faktury po ${TASK_MAX_MS / 1000} s; pola odpowiedzi: ${keys(r.body)}`);
      return false;
    } else await sleep(TASK_INTERVAL_MS);
  }

  // 3. Odczyt faktury.
  const read = await call('GET', `/invoices/${encodeURIComponent(uuid)}.json`);
  const number = ok(read) ? infakt.invoiceNumber(read.body) : null;
  log(`3/5 odczyt faktury: HTTP ${read.status}${number ? ` — numer faktury ${number}` : ''}`);
  if (!number) {
    log(`BŁĄD: brak numeru faktury; pola odpowiedzi: ${keys(read.body)}`);
    return false;
  }
  for (const line of compareFields(payload.invoice as Record<string, unknown>, read.body)) log(`    ${line}`);

  // 4. Wysyłka do testowego KSeF.
  const path = `/ksef2/documents/${encodeURIComponent(uuid)}`;
  const sent = await call('POST', `${path}/send.json`, {});
  log(`4/5 wysyłka do KSeF: HTTP ${sent.status}`);
  if (!ok(sent)) {
    log(`BŁĄD: wysyłka odrzucona; pola odpowiedzi: ${keys(sent.body)}`);
    if (sent.status === 401 || sent.status === 403) {
      log('Sprawdź zakres klucza api:ksef:integration:write i integrację KSeF w sandboxie.');
    }
    return false;
  }

  // 5. Status KSeF do 5 min.
  const ksefStart = now();
  let last = '';
  for (;;) {
    const r = await call('GET', `${path}/status.json`);
    const ksef = ok(r) ? infakt.ksefStatus(r.body) : null;
    const state = ksef ? `${ksef.state}${ksef.state === 'accepted' && !ksef.ksefNumber ? ' (bez numeru KSeF)' : ''}` : 'błąd';
    const line = `5/5 status KSeF: HTTP ${r.status} — ${state}`;
    if (line !== last) log(line);
    last = line;
    if (ksef?.state === 'accepted' && ksef.ksefNumber) {
      log(`OK: faktura ${number}, numer KSeF ${ksef.ksefNumber}`);
      return true;
    }
    // Jak `invoice-issue`: „przyjęta” bez numeru KSeF w odpowiedzi = dalej czekamy.
    if (ksef?.state === 'rejected') {
      log(`BŁĄD: KSeF odrzucił fakturę; pola odpowiedzi: ${keys(r.body)}`);
      return false;
    }
    if (!ksef && r.status !== 0 && r.status !== 429 && r.status < 500) {
      log(`BŁĄD: odczyt statusu KSeF; pola odpowiedzi: ${keys(r.body)}`);
      return false;
    }
    if (now() - ksefStart + KSEF_INTERVAL_MS >= KSEF_MAX_MS) {
      log(`BŁĄD: brak numeru KSeF po ${KSEF_MAX_MS / 60_000} min; pola odpowiedzi: ${keys(r.body)}`);
      return false;
    }
    await sleep(KSEF_INTERVAL_MS);
  }
}

if (import.meta.main) {
  const passed = await smoke({
    fetch,
    config: {
      apiUrl: Deno.env.get('INFAKT_API_URL'),
      apiKey: Deno.env.get('INFAKT_API_KEY'),
      nip: Deno.env.get('SMOKE_NIP'),
    },
  });
  Deno.exit(passed ? 0 : 1);
}

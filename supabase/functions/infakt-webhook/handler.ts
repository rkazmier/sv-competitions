/**
 * Edge Function `infakt-webhook` (SPEC-013 AC-18, AC-19, §8; ADR-0010). Webhook inFakt `send_to_ksef_success` /
 * `send_to_ksef_error` tylko wyzwala odczyt statusu KSeF: po sprawdzeniu podpisu `X-Infakt-Signature`
 * (HMAC-SHA256 surowego body, sekret `INFAKT_WEBHOOK_SECRET`, hex lub base64, porównanie w stałym czasie)
 * ustawia `next_attempt_at = now()` (`rpc/invoice_job_mark_ksef_due`) i po odpowiedzi wywołuje `invoice-issue`.
 * Treść webhooka (`status`, `ksef_number`) nie zmienia stanu — stan ustala wyłącznie odczyt z API inFakt.
 * Weryfikacja endpointa przy aktywacji webhooka (#217): `verification_code` → 200 z tym samym kodem, bez zmian w bazie.
 * Logi: kod odpowiedzi i liczba zadań — bez treści webhooka i sekretów.
 */

export interface Config {
  supabaseUrl?: string;
  secretKey?: string;
  webhookSecret?: string;
  invokeSecret?: string;
}

export interface Deps {
  fetch: typeof fetch;
  config: Config;
  /** Praca po odpowiedzi dla inFakt (`EdgeRuntime.waitUntil`); bez niej — czekamy na wynik (testy). */
  background?: (work: Promise<unknown>) => void;
  log?: (message: string) => void;
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

/** Porównanie w stałym czasie (jak `invoice-issue`, `mail-send`). */
function safeEqual(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function toBase64(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes));
}

/** HMAC-SHA256 surowego body. */
export async function hmac(secret: string, body: Uint8Array<ArrayBuffer>):Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, body));
}

/** Podpis w kodowaniu hex (dowolna wielkość liter) albo base64; oba porównania zawsze wykonane. */
export async function verifySignature(secret: string, body: Uint8Array<ArrayBuffer>,header: string | null): Promise<boolean> {
  const given = (header ?? '').trim();
  const mac = await hmac(secret, body);
  const hexOk = safeEqual(given.toLowerCase(), toHex(mac));
  const base64Ok = safeEqual(given, toBase64(mac));
  return given.length > 0 && (hexOk || base64Ok);
}

/** `invoice_uuid` z body (na górze albo w `data` / `invoice`); brak / niepoprawny → `null` (wszystkie `ksef_pending`). */
export function invoiceUuid(raw: Uint8Array): string | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder().decode(raw));
  } catch {
    return null;
  }
  const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
  if (!isRecord(parsed)) return null;
  for (const source of [parsed, parsed.data, parsed.invoice]) {
    if (!isRecord(source)) continue;
    const value = source.invoice_uuid;
    if (typeof value === 'string' && /^[A-Za-z0-9-]{1,100}$/.test(value.trim())) return value.trim();
  }
  return null;
}

const VERIFICATION_CODE_MAX = 500;

/**
 * `verification_code` z weryfikacji endpointa przy aktywacji webhooka w inFakt (#217): z body JSON (górny poziom)
 * albo z query stringu. Brak / nie tekst / za długi → `null` (zwykłe zdarzenie).
 */
export function verificationCode(raw: Uint8Array, url: string): string | null {
  const valid = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= VERIFICATION_CODE_MAX;
  try {
    const parsed: unknown = JSON.parse(new TextDecoder().decode(raw));
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const value = (parsed as Record<string, unknown>).verification_code;
      if (valid(value)) return value;
    }
  } catch {
    // body nie jest JSON-em — sprawdzamy query string
  }
  try {
    const value = new URL(url).searchParams.get('verification_code');
    if (valid(value)) return value;
  } catch {
    // niepoprawny URL — brak kodu
  }
  return null;
}

/** Wywołanie `invoice-issue` z sekretem wywołania (bez JWT); błąd nie zmienia odpowiedzi — odczyt zrobi `pg_cron`. */
async function invokeInvoiceIssue(deps: Deps, supabaseUrl: string, log: (m: string) => void): Promise<void> {
  const secret = deps.config.invokeSecret;
  if (!secret) {
    log('infakt-webhook: brak INVOICE_INVOKE_SECRET — odczyt statusu wykona zadanie cykliczne');
    return;
  }
  try {
    const response = await deps.fetch(`${supabaseUrl}/functions/v1/invoice-issue`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
      body: '{}',
    });
    await response.body?.cancel();
    if (!response.ok) log(`infakt-webhook: invoice-issue odpowiedziało ${response.status}`);
  } catch {
    log('infakt-webhook: błąd wywołania invoice-issue');
  }
}

export async function handle(request: Request, deps: Deps): Promise<Response> {
  const log = deps.log ?? console.error;
  if (request.method !== 'POST') return json(405, { error: 'method_not_allowed' });

  const c = deps.config;
  const body = new Uint8Array(await request.arrayBuffer());

  // #217: weryfikacja endpointa przy aktywacji webhooka — odsyłamy ten sam `verification_code`, bez zmian w bazie.
  // Podpis sprawdzamy, gdy inFakt go przysłał (i znamy sekret); bez podpisu też odsyłamy — odpowiedź nie ma skutków.
  const code = verificationCode(body, request.url);
  if (code !== null) {
    const signature = request.headers.get('X-Infakt-Signature');
    if (signature !== null && c.webhookSecret && !(await verifySignature(c.webhookSecret, body, signature))) {
      log('infakt-webhook: weryfikacja endpointa — zły podpis — 401');
      return json(401, { error: 'invalid_signature' });
    }
    log(`infakt-webhook: weryfikacja endpointa (${signature !== null ? 'z podpisem' : 'bez podpisu'}) — 200`);
    return json(200, { verification_code: code });
  }

  // AC-19: bez sekretu webhooka nie przyjmujemy powiadomień (inFakt ponowi; odczyt i tak robi `pg_cron`).
  if (!c.webhookSecret) {
    log('infakt-webhook: brak INFAKT_WEBHOOK_SECRET');
    return json(503, { error: 'webhook_not_configured' });
  }
  if (!c.supabaseUrl || !c.secretKey) {
    log('infakt-webhook: brak konfiguracji (SUPABASE_URL lub klucz secret)');
    return json(503, { error: 'webhook_not_configured' });
  }

  if (!(await verifySignature(c.webhookSecret, body, request.headers.get('X-Infakt-Signature')))) {
    log('infakt-webhook: zły podpis — 401');
    return json(401, { error: 'invalid_signature' });
  }

  const uuid = invoiceUuid(body);
  let marked: number;
  try {
    const response = await deps.fetch(`${c.supabaseUrl}/rest/v1/rpc/invoice_job_mark_ksef_due`, {
      method: 'POST',
      headers: { apikey: c.secretKey, Authorization: `Bearer ${c.secretKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_invoice_uuid: uuid }),
    });
    if (!response.ok) {
      await response.body?.cancel();
      log(`infakt-webhook: invoice_job_mark_ksef_due odpowiedziało ${response.status}`);
      return json(500, { error: 'internal_error' });
    }
    marked = Number(await response.json()) || 0;
  } catch {
    log('infakt-webhook: błąd wywołania invoice_job_mark_ksef_due');
    return json(500, { error: 'internal_error' });
  }

  log(`infakt-webhook: zadania do odczytu KSeF: ${marked} (${uuid ? 'jedna faktura' : 'wszystkie ksef_pending'})`);
  // Nieznany `invoice_uuid` → 200 bez wywołania (inFakt nie ponawia).
  if (marked > 0) {
    const work = invokeInvoiceIssue(deps, c.supabaseUrl, log);
    if (deps.background) deps.background(work);
    else await work;
  }
  return json(200, { ok: true });
}

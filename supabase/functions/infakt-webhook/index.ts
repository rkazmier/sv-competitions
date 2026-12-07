import { handle } from './handler.ts';

/** Klucz secret: `SUPABASE_SECRET_KEY` albo domyślny klucz z `SUPABASE_SECRET_KEYS` (JSON ustawiany przez Supabase). */
function secretKey(): string | undefined {
  const single = Deno.env.get('SUPABASE_SECRET_KEY');
  if (single) return single;
  try {
    return JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default;
  } catch {
    return undefined;
  }
}

// Wywołanie `invoice-issue` kończy się po odpowiedzi dla inFakt (SPEC-013 AC-18).
const runtime = (globalThis as { EdgeRuntime?: { waitUntil(work: Promise<unknown>): void } }).EdgeRuntime;

// SUPABASE_URL i klucze secret ustawia Supabase; INFAKT_WEBHOOK_SECRET i INVOICE_INVOKE_SECRET — właściciel (#202, ADR-0010).
Deno.serve((request) =>
  handle(request, {
    fetch,
    background: runtime ? (work) => runtime.waitUntil(work) : undefined,
    config: {
      supabaseUrl: Deno.env.get('SUPABASE_URL'),
      secretKey: secretKey(),
      webhookSecret: Deno.env.get('INFAKT_WEBHOOK_SECRET'),
      invokeSecret: Deno.env.get('INVOICE_INVOKE_SECRET'),
    },
  }),
);

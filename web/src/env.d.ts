interface ImportMetaEnv {
  readonly PUBLIC_SITE_URL?: string;
  readonly PUBLIC_SUPABASE_URL?: string;
  /** Klucz publishable (`sb_publishable_…`) */
  readonly PUBLIC_SUPABASE_ANON_KEY?: string;
  /** `staging` / `production` w workflowach wdrożenia; puste lokalnie i w CI */
  readonly PUBLIC_APP_ENV?: string;
  /** SPEC-013 §8: wzorzec linku do faktury w aplikacji inFakt z `{uuid}` (opcjonalny, https) */
  readonly PUBLIC_INFAKT_INVOICE_URL?: string;
  /** SPEC-019: Client ID OAuth Google (`…apps.googleusercontent.com`) dla przycisku GSI — publiczny; pusty = przycisk awaryjny */
  readonly PUBLIC_GOOGLE_CLIENT_ID?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

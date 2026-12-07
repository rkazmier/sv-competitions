# ADR-0010: Faktury wystawiane automatycznie w inFakt przez API, z kolejką w bazie

- Data: 2026-12-07
- Status: przyjęta (#193, SPEC-013); zastępuje ADR-0005

## Kontekst
ADR-0005 zakładał ręczne wystawianie faktur w e-mikrofirmie (brak API). Ręczne przepisywanie każdej faktury nie skaluje się.
Właściciel wybrał **inFakt**: REST API v3 (`X-inFakt-ApiKey`, klucz z zakresami), sandbox połączony z testowym KSeF
(`https://api.sandbox-infakt.pl/api/v3`), wysyłka faktur do KSeF i webhooki statusu KSeF. Tworzenie faktury jest asynchroniczne
(`POST /async/invoices.json` → zadanie → `invoice_uuid`) i **nie ma klucza idempotencji** — ponowienie po niepewnej odpowiedzi
może utworzyć duplikat faktury, a tego nie da się cofnąć bez korekty.

## Decyzja
- Aplikacja wystawia faktury w inFakt sama, po opłaceniu zamówienia z żądaniem faktury (albo po dodaniu danych do opłaconego
  zamówienia). Dane sprzedawcy, konto bankowe, numeracja (domyślna seria konta — #193, 4A) i archiwum faktur — w inFakt.
- **Kolejka w bazie** wzorem `email_outbox` (ADR-0009): tabela `invoice_jobs` (jeden wiersz na zamówienie), wpis w tej samej
  transakcji co zdarzenie biznesowe; Edge Function `invoice-issue` wywoływana zaraz po zdarzeniu (`pg_net`) i co 10 min przez
  `pg_cron` (ponowienia z odstępem, limit prób), uwierzytelnienie sekretem `INVOICE_INVOKE_SECRET` (Vault), porównanie w stałym czasie.
- **Brak duplikatów**: przed `POST /async/invoices.json` funkcja zapisuje znacznik „rozpoczęto wysyłkę” (`creating`,
  `create_started_at`), po odpowiedzi — identyfikator zadania. Ponawiamy automatycznie tylko to, co na pewno nie utworzyło faktury
  (odpowiedź 429, brak konfiguracji) albo jest tylko odczytem. Każdy inny wynik tworzenia (5xx, przekroczony czas, zerwane
  połączenie, `creating` bez identyfikatora zadania po upływie dzierżawy) → `needs_review`; ponowienie tylko po potwierdzeniu
  przez admina, że faktury w inFakt nie ma. Numer zamówienia (SPEC-006) trafia do uwag faktury, żeby dało się ją odnaleźć.
- **KSeF**: osobne wywołanie `POST /ksef2/documents/{uuid}/send.json` po wystawieniu (a nie automatyczna wysyłka przy
  tworzeniu) — aplikacja zna dokładnie moment wysyłki i może zatrzymać ją dla danych niezweryfikowanych (#193, 2C).
  Status KSeF: webhook inFakt → Edge Function `infakt-webhook` (podpis `X-Infakt-Signature` = HMAC-SHA256 surowego body
  sekretem `INFAKT_WEBHOOK_SECRET`, porównanie w stałym czasie) tylko **wyzwala** odczyt statusu z API
  (`GET /ksef2/documents/{uuid}/status.json`) — treści webhooka nie ufamy; zapasowo odczyt przez `pg_cron`.
- **Włączenie przełącznikiem w panelu** (`invoicing_settings.infakt_enabled_at`, admin): do włączenia działa tryb ręczny
  SPEC-004; zamówienia opłacone przed włączeniem zostają w trybie ręcznym (#193, 6A). Pozwala to wdrożyć kod na produkcję
  przed założeniem konta produkcyjnego inFakt.
- Konfiguracja wyłącznie w sekretach Supabase: `INFAKT_API_URL`, `INFAKT_API_KEY`, `INFAKT_WEBHOOK_SECRET`,
  `INVOICE_INVOKE_SECRET`. Brak konfiguracji → `503 invoicing_not_configured`, zadania czekają (jak `mail-send`).
- **Stała stawka VAT 23%** dla wszystkich pozycji — sprzedawca jest czynnym podatnikiem VAT (decyzja właściciela
  2026-12-07, PR #204). Stawka jest w jednym miejscu: funkcja SQL `invoice_vat_rate()` zwracająca `'23'` (wzorem
  `range_log_retention()`, ADR-0006), zmieniana tylko przez PR i migrację. Bez pola stawki w Ofercie i wydarzeniach, bez `zw`.

## Rozważone
- Obowiązkowe pole „Stawka VAT” przy produkcie i płatnym wydarzeniu, z kopią w zamówieniu — pierwsza decyzja z #193,
  zmieniona przez właściciela 2026-12-07: wszystkie pozycje mają 23%.
- Bezpośrednie API KSeF — aplikacja stałaby się systemem fakturowym (numeracja, korekty, certyfikaty KSeF); odrzucone.
- Automatyczna wysyłka do KSeF przy tworzeniu faktury — mniej wywołań, ale bez kontroli momentu wysyłki; odrzucone.
- Ponawianie tworzenia po 5xx z wyszukaniem faktury po numerze zamówienia — zależne od filtrów listy inFakt, których nie
  potwierdziliśmy; możliwe w etapie 3 (uzgadnianie z inFakt, #192).
- Zaufanie treści webhooka — webhook może być powtórzony, spóźniony albo podrobiony przy wycieku sekretu; odrzucone.

## Konsekwencje
- inFakt staje się podmiotem przetwarzającym dane do faktury: zmiana polityki prywatności i klauzuli (SPEC-013 §12),
  umowa powierzenia (`owner-task`).
- Lokalnie i w CI: testy Deno z podstawionym `fetch`; sandbox inFakt tylko na stagingu (ręczny smoke test).
- Stan niepewny wymaga decyzji admina — rzadkie, ale możliwe; admin dostaje e-mail (`email_outbox`, #193, 7A).
- Ręczne „Oznacz jako wystawioną” zostaje tylko jako tryb awaryjny z notatką i wpisem w `audit_log` (#193, 3A).
- Korekty, dostarczanie faktury klientowi i uzgadnianie z inFakt — kolejne etapy (#191, #192).

# SPEC-013: Faktury — automatyczne wystawianie w inFakt i wysyłka do KSeF (etap 1/3)

- Status: szkic (merge = zatwierdzenie)
- Issue z pomysłem: #193 (etap 1 z 3; etap 2 — dostarczenie faktury klientowi #191; etap 3 — korekty, uzgadnianie, faktury bez NIP #192)
- Zadania: #194, #195, #196, #197, #198, #199, #200, #201 (kolejność w sekcji 11); dla właściciela: #202, #203 (`owner-task`)
- Decyzje: ADR-0010 (inFakt API, zastępuje ADR-0005), ADR-0009 (kolejka `email_outbox` — wzór), ADR-0006 (`pg_cron`)
- Zmienia: SPEC-004 (częściowo zastąpiona — patrz §2), SPEC-003 (stawka VAT produktu i wejściówki), SPEC-011 (odbiorcy danych)

## 1. Cel

Po opłaceniu zamówienia z żądaniem faktury aplikacja sama wystawia fakturę w **inFakt** i wysyła ją do **KSeF**;
numer faktury i numer KSeF wracają do aplikacji bez udziału admina. Admin w `/panel/faktury/` tylko podgląda stan,
zatwierdza faktury z danymi niezweryfikowanymi i obsługuje błędy.

## 2. Zakres

**W zakresie:**
- Obowiązkowe pole „Stawka VAT” przy produkcie i płatnym wydarzeniu (decyzja właściciela 2026-12-07), kopia stawki w zamówieniu.
- Adres nabywcy w częściach (ulica z numerem, kod pocztowy, miejscowość) — w danych z rejestru, wpisie ręcznym, `billing_details`
  i zamówieniu; migracja istniejących danych.
- Przełącznik „Włącz automatyczne wystawianie w inFakt” w panelu; zamówienia sprzed włączenia zostają w trybie ręcznym (6A).
- Kolejka wystawiania `invoice_jobs`, Edge Function `invoice-issue` (tworzenie faktury, wysyłka do KSeF, odczyt statusu),
  Edge Function `infakt-webhook` (wyzwalanie odczytu statusu KSeF), ponowienia, ochrona przed duplikatem.
- Zatwierdzanie przez admina faktur z danymi „niezweryfikowanymi” przed wystawieniem (2C).
- Panel `/panel/faktury/`: zakładki według stanów, „Zatwierdź”, „Ponów”, awaryjne „Oznacz jako wystawioną” (3A), eksport CSV.
- E-mail do adminów, gdy faktura wymaga działania (7A).
- Zmiana polityki prywatności i klauzuli: inFakt jako podmiot przetwarzający (8A).
- Ręczny smoke test sandboxu inFakt na stagingu.

**Zostaje bez zmian z SPEC-004:** NIP → Biała lista / GUS (AC-1…AC-6, z adresem w częściach — §4 US-2), `billing_details` i edycja
w `/konto/dane/` (AC-8), kopia danych w `orders`, sprzedaż na miejscu z fakturą (AC-9), dodanie danych faktury po zakupie
przez admina (AC-14), status w `/konto/` (AC-7), cały tryb ręczny dla zamówień `manual_todo`.
**Zastąpione:** SPEC-004 AC-10…AC-13, AC-15, AC-16 (panel faktur) — przez US-4…US-6 tej specyfikacji.

**Poza zakresem:**
- PDF faktury w `/konto/`, e-mail z fakturą do klienta → etap 2 (#191). Faktura nie jest pobierana jako PDF (pobranie zmienia
  jej status w inFakt na „wydrukowana”).
- Korekty (zwrot, odstąpienie, odwołanie wydarzenia), uzgadnianie stanu z inFakt, faktury dla osób bez NIP → etap 3 (#192).
- Paragony fiskalne (5A — przy żądaniu faktury paragonu nie ma).
- Osobna seria numeracji (4A — domyślna seria konta inFakt), konto produkcyjne inFakt (`owner-task`).
- Faktury za prezenty (`gift`, kwota 0) — bez zmian, bez faktury (SPEC-010).

## 3. Role i uprawnienia

| Rola | Widzi | Może zmienić |
| --- | --- | --- |
| Użytkownik | Numer faktury przy własnym zamówieniu (`/konto/`, jak SPEC-004 AC-7) | Dane do faktury przy zakupie i w `/konto/dane/` |
| Obsługa | Dane faktury przy rejestrowanej sprzedaży | Dane faktury przy sprzedaży na miejscu (SPEC-004 AC-9) |
| Admin | Panel faktur: stany, kody błędów, komunikaty KSeF, numery; stawki VAT | Stawka VAT produktów i wydarzeń; włączenie inFakt; „Zatwierdź”, „Ponów”, „Wyślij ponownie do KSeF”, „Oznacz jako wystawioną”, „Cofnij oznaczenie”; dane faktury przed wystawieniem |
| `invoice-issue`, `infakt-webhook` (klucz secret) | Zadania z kolejki z danymi faktury | Stany zadań, numer faktury i KSeF |

Klient nie widzi `invoice_jobs` (kody błędów, komunikaty KSeF) — tylko numer faktury w `orders`.

## 4. Historyjki i kryteria akceptacji

### US-1: Jako admin chcę ustawiać stawkę VAT przy każdej pozycji Oferty
- **AC-1**: Given `/panel/oferta/` When dodaję produkt Then pole „Stawka VAT”* (lista: „— wybierz —”, „23%”, „8%”, „5%”, „0%”,
  „zw. — zwolniona”) nie ma wartości domyślnej; bez wyboru zapis kończy się komunikatem „Wybierz stawkę VAT.”.
- **AC-2**: Given wybieram „zw. — zwolniona” When zapisuję Then wymagane jest pole „Podstawa zwolnienia”* (3–200 znaków,
  podpowiedź „np. art. 43 ust. 1 pkt … ustawy o VAT albo art. 113 ust. 1”); przy innych stawkach pole jest ukryte i czyszczone.
- **AC-3**: Given formularz wydarzenia (SPEC-003 AC-16) When wybieram tryb „Płatne przez Ofertę” Then obok ceny jest
  „Stawka VAT wejściówki”* i (dla `zw`) „Podstawa zwolnienia”* — z tymi samymi zasadami co AC-1, AC-2; bez nich wydarzenia nie da się zapisać.
- **AC-4**: Given produkt lub płatne wydarzenie ma zamówienia When zmieniam stawkę Then zmiana jest dozwolona i dotyczy tylko
  nowych zamówień (podpowiedź „Zmiana stawki dotyczy nowych zamówień.”); zamówienie ma kopię stawki z chwili utworzenia
  (`create_tpay_order`, `create_on_site_order`, `grant_pass`).
- **AC-5**: Given produkt albo płatne wydarzenie sprzed tej zmiany (bez stawki) When otwieram `/panel/oferta/` lub listę wydarzeń
  Then widzę oznaczenie „Brak stawki VAT”; „Pokaż w ofercie” / publikacja płatnego wydarzenia bez stawki jest odrzucana
  („Najpierw ustaw stawkę VAT.”); już widoczne pozycje sprzedają się dalej.

### US-2: Jako klient chcę podać adres firmy tak, jak wymaga faktura
- **AC-6**: Given dane z rejestru (SPEC-004 AC-3) When `company-lookup` zwraca firmę Then odpowiedź zawiera nazwę, ulicę z numerem,
  kod pocztowy i miejscowość (Biała lista — rozdzielenie tekstu adresu, §8; REGON — pola osobne); widzę adres złożony w jednej linii jak dotąd.
- **AC-7**: Given adresu z Białej listy nie da się rozdzielić When wynik wraca Then widzę formularz ręczny (AC-8) wypełniony tym,
  co się udało, z komunikatem „Uzupełnij adres firmy: ulicę, kod pocztowy i miejscowość.”; zapis ustawia źródło `manual`.
- **AC-8**: Given wpis ręczny (SPEC-004 AC-4) When wypełniam dane Then pola to Nazwa* (2–250), „Ulica i numer”* (2–200),
  „Kod pocztowy”* (`00-000`; wpisane `00000` → `00-000`), „Miejscowość”* (2–100); błąd kodu — „Kod pocztowy w formacie 00-000.”.
- **AC-9**: Given zapisane `billing_details` sprzed zmiany, których adresu migracja nie rozdzieliła When używam ich przy zakupie
  albo w `/konto/dane/` Then widzę formularz ręczny wypełniony starym adresem w polu „Ulica i numer” i komunikat z AC-7 — do uzupełnienia przed „Zapłać”.

### US-3: Jako właściciel chcę, żeby faktury wystawiały się same
- **AC-10**: Given integracja wyłączona (`invoicing_settings.infakt_enabled_at` puste) When zamówienie z żądaniem faktury zostaje
  opłacone albo dostaje dane faktury po zakupie Then zadanie ma stan `manual_todo` i działa tryb ręczny SPEC-004.
- **AC-11**: Given integracja włączona i dane z rejestru (`vat_whitelist` / `regon`) When `fulfil_order` opłaca zamówienie
  (online, na miejscu) albo admin dodaje dane do opłaconego zamówienia (SPEC-004 AC-14) Then w tej samej transakcji powstaje
  zadanie `queued` i baza wywołuje `invoice-issue` przez `pg_net` (`invoke_invoice_issue()`).
- **AC-12**: Given integracja włączona i dane `manual` („Dane niezweryfikowane”) When zachodzi zdarzenie z AC-11 Then zadanie
  ma stan `awaiting_approval`, admin dostaje e-mail (AC-30) i nic nie trafia do inFakt przed „Zatwierdź” (2C).
- **AC-13**: Given zadanie `queued` When `invoice-issue` je przetwarza Then **przed** wywołaniem inFakt zapisuje `creating`
  i `create_started_at`, wysyła `POST /async/invoices.json` z danymi z §8, zapisuje identyfikator zadania inFakt, odpytuje
  zadanie do uzyskania `invoice_uuid` (do 20 s; dłużej — następne uruchomienie za 1 min), pobiera `GET /invoices/{uuid}.json`
  i zapisuje stan `issued`, `infakt_invoice_uuid`, `orders.invoice_number`, `orders.invoice_issued_at`.
- **AC-14**: Given zadanie `issued` When `invoice-issue` je przetwarza Then wysyła `POST /ksef2/documents/{uuid}/send.json`;
  odpowiedź 2xx → `ksef_pending`. Przed ponowną wysyłką (po błędzie) najpierw odczytuje status KSeF — jeśli wysyłka już
  trwa lub się zakończyła, nie wysyła drugi raz.
- **AC-15**: Given zadanie `ksef_pending` When przychodzi webhook (AC-18) albo mija termin odczytu (co 10 min przez pierwszą godzinę,
  potem co godzinę) Then `invoice-issue` odczytuje `GET /ksef2/documents/{uuid}/status.json`: sukces → `ksef_accepted`
  i `orders.ksef_number`; błąd KSeF → `ksef_rejected` z komunikatem KSeF (do 500 znaków) i e-mailem do adminów (AC-30);
  bez wyniku po 7 dniach → `needs_review` z kodem `ksef_timeout`.
- **AC-16**: Given błąd przejściowy przy odczycie albo wysyłce do KSeF (429, 5xx, przekroczony czas 15 s, błąd sieci) albo
  przy tworzeniu odpowiedź 429 When wynik wraca Then zadanie wraca do poprzedniego stanu z `attempts + 1` i `next_attempt_at`
  po 10 min, 30 min, 1 h, 3 h, 6 h; po 6. nieudanej próbie → `failed` i e-mail (AC-30).
- **AC-17**: Given tworzenie faktury When odpowiedź `POST /async/invoices.json` jest inna niż 2xx i 429 (w tym 5xx, przekroczony czas,
  błąd sieci) albo zadanie `creating` bez identyfikatora zadania inFakt jest starsze niż dzierżawa (15 min) Then stan `needs_review`
  z kodem (`create_uncertain`, `infakt_http_<kod>`) i **bez automatycznego ponowienia**; e-mail (AC-30). Odpowiedź 4xx z błędami
  walidacji i zadanie inFakt zakończone błędem → `needs_review` z kodem `infakt_rejected` (faktura na pewno nie powstała).
- **AC-18**: Given inFakt wysyła webhook `send_to_ksef_success` / `send_to_ksef_error` When `infakt-webhook` sprawdzi podpis
  `X-Infakt-Signature` (HMAC-SHA256 surowego body, sekret `INFAKT_WEBHOOK_SECRET`, porównanie w stałym czasie) Then ustawia
  `next_attempt_at = now()` dla zadania z tym `invoice_uuid` w stanie `issued` / `ksef_pending` (a gdy body nie ma `invoice_uuid` —
  dla wszystkich `ksef_pending`), wywołuje `invoice-issue` i odpowiada 200. Treść (`status`, `ksef_number`) nie zmienia stanu —
  stan ustala wyłącznie odczyt z API. Zły podpis → 401; nieznany `invoice_uuid` → 200 (inFakt nie ponawia).
- **AC-19**: Given brak `INFAKT_API_URL` / `INFAKT_API_KEY` When wywołano `invoice-issue` Then odpowiedź 503 `invoicing_not_configured`,
  zadania nietknięte (bez zwiększania prób); brak `INFAKT_WEBHOOK_SECRET` → `infakt-webhook` odpowiada 503.
- **AC-20**: Given zamówienie przechodzi w `refunded` (także odwołanie wydarzenia) When zadanie nie ma jeszcze `infakt_invoice_uuid`
  i nie jest `creating` Then zadanie → `cancelled` (faktura nie powstaje); zwrot częściowy (odstąpienie, `refund_amount < amount`)
  → `needs_review` z kodem `partial_refund`; zadanie z fakturą w inFakt bez zmian, panel pokazuje „Zwrot — wystaw korektę
  w inFakt (automatycznie w etapie 3).”. Zadania zamówień w `refund_pending` nie są pobierane do przetwarzania.

### US-4: Jako admin chcę widzieć stan faktur i reagować tylko na problemy
- **AC-21**: Given `/panel/faktury/` When otwieram stronę Then widzę tryb („Wystawianie faktur: ręczne” albo „Wystawianie faktur:
  automatyczne w inFakt od 12.12.2026”) i zakładki: „Do działania” (`awaiting_approval`, `needs_review`, `failed`, `ksef_rejected`,
  `manual_todo`; od najstarszej płatności), „W toku” (`queued`, `creating`, `issued`, `ksef_pending`), „Zakończone”
  (`ksef_accepted`, `issued_manually`, `cancelled`; od najnowszej zmiany). Menu: „Faktury (n)” — n = liczba „Do działania”.
- **AC-22**: Given pozycja When ją rozwijam Then widzę dane z SPEC-004 AC-11 (z adresem w częściach i stawką VAT), stan po polsku
  (§6), datę ostatniej zmiany, liczbę prób, opis błędu (§6) i komunikat KSeF, numer faktury, numer KSeF oraz link
  „Otwórz w inFakt” (gdy jest `infakt_invoice_uuid` i ustawiono `PUBLIC_INFAKT_INVOICE_URL`, §8).
- **AC-23**: Given `awaiting_approval` When sprawdzę dane (mogę je poprawić — „Zmień dane do faktury”, jak SPEC-004 AC-14)
  i kliknę „Zatwierdź i wystaw” Then zadanie → `queued`, wywołanie `invoice-issue`; `audit_log`: `invoice_approved`.
- **AC-24**: Given `failed` albo `needs_review` When klikam „Ponów” Then zadanie wraca do kroku, na którym stanęło:
  z fakturą bez wysyłki do KSeF → `issued`, po wysyłce → `ksef_pending`; bez `infakt_invoice_uuid`, z `infakt_task_ref` →
  `creating` (dalej odpytuje zadanie inFakt, **bez** ponownego `POST /async/invoices.json`); bez `infakt_invoice_uuid`
  i bez `infakt_task_ref` → `queued`; licznik prób = 0; `audit_log`: `invoice_retry`.
  Ponowne tworzenie faktury, gdy wysyłka do inFakt już się zaczęła (`create_started_at` ustawione), wymaga zaznaczenia
  „Sprawdziłem w inFakt — nie ma faktury z uwagą „Zamówienie SV-…”.” — dotyczy każdego kodu poza `infakt_rejected`
  i `infakt_auth` (faktura na pewno nie powstała), także `failed` z `infakt_task_ref`. Zaznaczenie → `queued` z wyczyszczonymi
  `infakt_task_ref` i `create_started_at`; bez zaznaczenia zadanie z `infakt_task_ref` idzie do `creating` (odpytywanie),
  a zadanie bez `infakt_task_ref` (`create_uncertain`, `infakt_http_5xx`) nie może być ponowione. Kody `infakt_rejected`,
  `infakt_auth` → `queued` bez zaznaczenia, z wyczyszczonymi `infakt_task_ref` i `create_started_at`.
- **AC-25**: Given `ksef_rejected` When poprawiłem fakturę w inFakt i klikam „Wyślij ponownie do KSeF” Then zadanie → `issued`
  (ponowna wysyłka, AC-14); `audit_log`: `invoice_retry`.
- **AC-26**: Given `manual_todo` When wpisuję „Numer faktury”* i opcjonalnie „Numer KSeF” i klikam „Oznacz jako wystawioną”
  Then jak SPEC-004 AC-12 → `issued_manually`. Given `awaiting_approval`, `needs_review`, `failed`, `ksef_rejected` (tryb awaryjny, 3A)
  When robię to samo Then dodatkowo wymagana jest „Notatka”* (3–300 znaków, np. „Wystawiona ręcznie w inFakt — awaria API”);
  `audit_log`: `invoice_issued` z `mode: emergency` i notatką.
- **AC-27**: Given `issued_manually` When klikam „Cofnij oznaczenie” Then zadanie wraca do stanu sprzed oznaczenia (numer i KSeF
  czyszczone); `audit_log`: `invoice_unmarked`.
- **AC-28**: Given dowolna zakładka When klikam „Eksport CSV” (zakres dat zapłaty) Then plik jak SPEC-004 AC-15 z dodatkowymi
  kolumnami: ulica, kod pocztowy, miejscowość, stawka VAT, stan, numer faktury, numer KSeF (UTF-8 z BOM, `;`).
- **AC-29**: Given integracja wyłączona When klikam „Włącz automatyczne wystawianie w inFakt” i potwierdzam okno („Od teraz
  faktury do nowych opłaconych zamówień wystawia inFakt. Zamówienia, które już czekają, zostają do wystawienia ręcznie.
  Tej zmiany nie cofniesz w panelu.”) Then `infakt_enabled_at = now()`, `audit_log`: `invoicing_enabled`. Odmowa, gdy
  aktywny produkt albo opublikowane płatne wydarzenie, które się nie skończyło, nie ma stawki VAT: „Uzupełnij stawki VAT:
  <lista nazw>.” (`vat_rates_missing`).

### US-5: Jako admin chcę wiedzieć od razu, że faktura wymaga działania (7A)
- **AC-30**: Given zadanie wchodzi w `awaiting_approval`, `needs_review`, `failed` albo `ksef_rejected` When zmiana zostaje zapisana
  Then w tej samej transakcji powstaje (albo wraca do `pending`) wpis `email_outbox` rodzaju `invoice_alert` dla zamówienia
  i `mail-send` wysyła jeden e-mail do wszystkich kont z rolą admin: temat „Faktura wymaga działania — SV-2026-000123”,
  treść: numer zamówienia, stan po polsku, opis błędu, link `SITE_URL/panel/faktury/?order=<id>`. Bez NIP-u, nazwy i adresu firmy.

### US-6: Jako klient chcę widzieć, że faktura powstała
- **AC-31**: Given `/konto/` When zamówienie ma fakturę Then bez zmian względem SPEC-004 AC-7: „Faktura: w przygotowaniu” do czasu
  numeru, potem „Faktura: <numer>”; stany błędów nie są pokazywane klientowi.

## 5. Model danych

| Tabela | Kolumna | Typ | Wymagane | Dane osobowe | Uwagi |
| --- | --- | --- | --- | --- | --- |
| `products` (zmiana) | `vat_rate` | `text` check in (`23`, `8`, `5`, `0`, `zw`) | nowe i zmieniane — tak | nie | `null` tylko w wierszach sprzed zmiany (AC-5) |
| | `vat_exemption_basis` | `text` | dla `zw` | nie | 3–200 znaków; `null`, gdy stawka ≠ `zw` |
| `calendar_events` (zmiana) | `ticket_vat_rate`, `ticket_vat_exemption_basis` | jak wyżej | dla `paid` | nie | jak wyżej |
| `orders` (zmiana) | `vat_rate`, `vat_exemption_basis` | jak wyżej | nie | nie | kopia z chwili zamówienia; `null` dla starszych |
| | `invoice_street`, `invoice_postal_code`, `invoice_city` | `text` | gdy `invoice_requested` (nowe) | tak | części adresu; kod `^\d{2}-\d{3}$` |
| | `invoice_country` | `text` | gdy `invoice_requested` | nie | `PL` (tylko NIP polski) |
| | `invoice_company_address` | `text` | jak dotąd | tak | składany z części: `<ulica>, <kod> <miejscowość>` |
| `billing_details` (zmiana) | `street`, `postal_code`, `city` | `text` | przy zapisie — tak | tak | `company_address` składany wyzwalaczem; `null` tylko w nierozdzielonych wierszach sprzed zmiany (AC-9) |
| `invoicing_settings` (nowa) | `id` | `boolean` PK `check (id)` | tak | nie | jeden wiersz |
| | `infakt_enabled_at` | `timestamptz` | nie | nie | `null` = tryb ręczny; ustawia `enable_infakt_invoicing()` |
| `invoice_jobs` (nowa) | `order_id` | `uuid` PK, FK → `orders.id` on delete cascade | tak | nie | jedno zadanie na zamówienie |
| | `status` | `text` check (stany niżej) | tak | nie | |
| | `status_before_manual` | `text` | nie | nie | dla „Cofnij oznaczenie” |
| | `attempts` | `integer` | tak | nie | domyślnie 0 |
| | `next_attempt_at` | `timestamptz` | nie | nie | kiedy przetworzyć |
| | `locked_until` | `timestamptz` | nie | nie | dzierżawa `invoice_claim_lease()` = 15 min |
| | `create_started_at` | `timestamptz` | nie | nie | znacznik „rozpoczęto wysyłkę” |
| | `infakt_task_ref` | `text` | nie | nie | identyfikator zadania asynchronicznego inFakt |
| | `infakt_invoice_uuid` | `text` unikalny | nie | nie | |
| | `ksef_sent_at`, `ksef_checked_at` | `timestamptz` | nie | nie | |
| | `error_code` | `text` | nie | nie | §6, bez danych osobowych |
| | `error_message` | `text` | nie | możliwe | komunikat inFakt/KSeF, do 500 znaków; nie trafia do logów |
| | `manual_note` | `text` | nie | możliwe | notatka trybu awaryjnego (AC-26) |
| | `created_at`, `updated_at` | `timestamptz` | tak | nie | |
| `email_outbox` (zmiana) | `kind` | + `invoice_alert` | | | jak `withdrawal_admin`; ponowne „uzbrojenie” wpisu przy kolejnym problemie |

Kolumny SPEC-004 `invoice_number`, `ksef_number`, `invoice_issued_at`, `invoice_issued_by` zostają: ustawia je `invoice-issue`
(kluczem secret, `invoice_issued_by = null`) albo ręczne oznaczenie. Stan faktury = `invoice_jobs.status`; zamówienie
z `invoice_requested` i bez zadania nie istnieje po migracji.

**Stany zadania i przejścia** (kto wykonuje):

| Z | Do | Kto | Kiedy |
| --- | --- | --- | --- |
| — | `manual_todo` | baza (wyzwalacz) | opłacenie / dane po zakupie, integracja wyłączona (AC-10); migracja: żądanie bez numeru |
| — | `awaiting_approval` / `queued` | baza (wyzwalacz) | jw., integracja włączona; `manual` / rejestr (AC-11, AC-12) |
| `awaiting_approval` | `queued` | admin | „Zatwierdź i wystaw” (AC-23) |
| `queued` | `creating` | `invoice-issue` | przed `POST /async/invoices.json` (AC-13) |
| `creating` | `issued` | `invoice-issue` | zadanie inFakt zakończone, faktura odczytana |
| `creating` | `queued` | `invoice-issue` | 429 przy tworzeniu (AC-16) |
| `creating` | `needs_review` | `invoice-issue`, `invoice_jobs_claim` | niepewny wynik, odrzucenie, dzierżawa minęła bez `infakt_task_ref` (AC-17) |
| `issued` | `ksef_pending` | `invoice-issue` | 2xx z wysyłki do KSeF (AC-14) |
| `ksef_pending` | `ksef_accepted` / `ksef_rejected` / `needs_review` | `invoice-issue` | odczyt statusu (AC-15) |
| `queued`, `issued`, `ksef_pending`, `creating` (z `infakt_task_ref`) | `failed` | `invoice-issue` | 6. nieudana próba (AC-16) |
| `failed`, `needs_review` (z `infakt_invoice_uuid`) | `issued` / `ksef_pending` | admin | „Ponów” (AC-24) |
| `failed`, `needs_review` (bez `infakt_invoice_uuid`, z `infakt_task_ref`) | `creating` | admin | „Ponów” bez zaznaczenia — tylko odpytywanie (AC-24) |
| `failed`, `needs_review` (bez `infakt_invoice_uuid`) | `queued` | admin | „Ponów”: brak `create_started_at`, kod `infakt_rejected` / `infakt_auth` albo zaznaczone „Sprawdziłem w inFakt” (AC-24) |
| `ksef_rejected` | `issued` | admin | „Wyślij ponownie do KSeF” (AC-25) |
| `manual_todo`, `awaiting_approval`, `needs_review`, `failed`, `ksef_rejected` | `issued_manually` | admin | „Oznacz jako wystawioną” (AC-26) |
| `issued_manually` | `status_before_manual` | admin | „Cofnij oznaczenie” (AC-27) |
| `manual_todo`, `awaiting_approval`, `queued`, `failed`, `needs_review` (bez `infakt_invoice_uuid`) | `cancelled` / `needs_review` | baza (wyzwalacz) | zwrot pełny / częściowy (AC-20) |

Stany końcowe: `ksef_accepted`, `issued_manually`, `cancelled`. Dane faktury w zamówieniu można zmienić tylko w stanach
`manual_todo`, `awaiting_approval`, `queued`, `needs_review`, `failed` i bez `infakt_invoice_uuid` (`set_order_invoice_details`, błąd `invoice_locked`).

**Funkcje** (`security definer`): `invoice_jobs_claim(limit)` i `invoice_jobs_result(order_id, step, outcome, …)` — tylko klucz secret;
`invoice_job_mark_ksef_due(invoice_uuid)` — klucz secret (webhook); `invoke_invoice_issue()` — `pg_net`, Vault `invoice_invoke_secret`;
`pg_cron` `invoice-issue-retry` `*/10 * * * *`; `invoice_retry_delay(attempt)`; admin: `enable_infakt_invoicing()`, `approve_invoice(order_id)`,
`retry_invoice(order_id, confirmed_absent)` (reguły AC-24; ponowne tworzenie po `create_started_at` bez `confirmed_absent`
→ błąd `invoice_retry_unconfirmed`, z wyjątkiem `infakt_rejected` / `infakt_auth`), `mark_invoice_issued(order_id, number, ksef, note)` (rozszerzona), `unmark_invoice(order_id)`,
`admin_list_invoices(tab, from, to)` (zakładki `action`, `in_progress`, `done`). `set_order_invoice_details` przyjmuje części adresu
zamiast `address`. Nowe wpisy `audit_log`: `invoice_approved`, `invoice_retry`, `invoicing_enabled`.

**RLS:** `invoice_jobs`, `invoicing_settings` — `enable row level security`, `select` tylko `is_admin()`, bez zapisu poza funkcjami.

**Migracja istniejących danych:** zamówienia z `invoice_requested`: z numerem → `issued_manually`, bez numeru → `manual_todo`;
`billing_details` i kolumny faktury w `orders` — rozdzielenie `company_address` wyrażeniem z §8; gdy się nie da — części `null`
(`billing_details`: AC-9; zamówienia `manual_todo` nie potrzebują części; zadanie inFakt bez części → `needs_review` `address_incomplete`).

## 6. Interfejs użytkownika

| Adres | Zmiana |
| --- | --- |
| `/panel/oferta/` | „Stawka VAT”*, „Podstawa zwolnienia” (AC-1, AC-2, AC-4, AC-5) |
| formularz wydarzenia | „Stawka VAT wejściówki”* przy trybie płatnym (AC-3) |
| `/oferta/zamowienie/`, `/konto/dane/`, `/panel/sprzedaz/`, `/panel/zamowienia/` | `InvoiceFields`: adres w trzech polach (AC-6…AC-9) |
| `/panel/faktury/` | Tryb, przełącznik, zakładki, akcje, eksport (AC-21…AC-29); `?order=<id>` rozwija pozycję |

Stany po polsku: `manual_todo` „Do wystawienia ręcznie”, `awaiting_approval` „Do zatwierdzenia — dane niezweryfikowane”,
`queued` „W kolejce”, `creating` „Wystawianie w inFakt…”, `issued` „Wystawiona — wysyłka do KSeF”, `ksef_pending`
„Wysłana do KSeF — czeka na numer”, `ksef_accepted` „Przyjęta w KSeF”, `ksef_rejected` „Odrzucona przez KSeF”,
`needs_review` „Do sprawdzenia”, `failed` „Błąd — wyczerpane próby”, `issued_manually` „Oznaczona ręcznie”,
`cancelled` „Anulowana — zwrot przed wystawieniem”.

Opisy błędów: `create_uncertain` „Nie wiemy, czy inFakt utworzył fakturę. Sprawdź w inFakt (uwaga „Zamówienie SV-…”).”;
`infakt_http_5xx` (kody 500–599) — jak `create_uncertain`; `infakt_rejected` „inFakt odrzucił dane faktury — popraw dane i ponów.”;
`infakt_auth` (401/403) „Klucz API inFakt jest nieprawidłowy albo nie ma uprawnień.”; `vat_rate_missing` „Brak stawki VAT —
ustaw ją w produkcie / wydarzeniu i ponów.”; `address_incomplete` „Niepełny adres nabywcy — popraw dane i ponów.”;
`ksef_timeout` „KSeF nie odpowiedział od 7 dni — sprawdź fakturę w inFakt.”; `partial_refund` „Zwrot częściowy przed wystawieniem —
wystaw fakturę ręcznie w inFakt i oznacz ją.”; `transient` „Chwilowy błąd inFakt — kolejna próba automatycznie.”.

Na telefonie: akcje jako przyciski ≥ 44 px, okna potwierdzeń na pełną szerokość.

## 7. Przypadki brzegowe

- Powtórzone powiadomienie Tpay / ponowne `fulfil_order` → drugie zadanie nie powstaje (PK `order_id`).
- Dwa równoległe wywołania `invoice-issue` (cron + `pg_net`) → `invoice_jobs_claim` z `for update skip locked` i dzierżawą.
- Funkcja padła między zapisem `creating` a odpowiedzią inFakt → po dzierżawie `needs_review` `create_uncertain` (AC-17), nie ponowienie.
- Funkcja padła po zapisie `infakt_task_ref` → kolejne uruchomienie dalej odpytuje zadanie inFakt (odczyt jest bezpieczny).
- `failed` po 6 nieudanych odczytach zadania inFakt (`creating` z `infakt_task_ref`) → „Ponów” wznawia odpytywanie, nie tworzy
  faktury drugi raz; nowa faktura tylko po „Sprawdziłem w inFakt” (AC-24).
- Zamówienie sprzed zmiany bez `orders.vat_rate` → `invoice_jobs_claim` bierze bieżącą stawkę produktu / wydarzenia i zapisuje
  ją w zamówieniu; brak także tam → `needs_review` `vat_rate_missing`.
- Webhook z błędnym podpisem, powtórzony albo spóźniony → 401 / tylko ponowny odczyt; stan się nie cofa (z `ksef_accepted` brak przejść).
- inFakt wyłączy webhook po serii błędów → odczyt przez `pg_cron` nadal działa (AC-15).
- Klucz API odwołany / bez zakresu → 401/403 przy tworzeniu = odpowiedź pewna (faktura nie powstała) → `needs_review` `infakt_auth`.
- Faktura dodana po zakupie (SPEC-004 AC-14) dzień lub miesiąc później → data sprzedaży = data zapłaty, data wystawienia = dzień wystawienia.
- Limit sandboxu (2500 faktur / mies.) → 429 lub 4xx; obsługa jak AC-16 / AC-17.
- Zmiana przełącznika nie wpływa na zadania już istniejące (6A).

## 8. Integracje

**inFakt API v3** — `INFAKT_API_URL` (sandbox `https://api.sandbox-infakt.pl/api/v3`, produkcja `https://api.infakt.pl/api/v3`),
nagłówek `X-inFakt-ApiKey: INFAKT_API_KEY` (zakresy: `api:invoices:read`, `api:invoices:write`, `api:ksef:integration:write`).
Limit czasu każdego wywołania 15 s. Nazwy pól i wartości słownikowe Implementator bierze z OpenAPI `docs.infakt.pl` i potwierdza
smoke testem; poniżej mapowanie znaczeniowe:

| Faktura inFakt | Źródło w aplikacji |
| --- | --- |
| rodzaj | faktura VAT |
| seria numeracji | domyślna konta (4A) — pole nie jest wysyłane |
| nabywca: NIP, nazwa, ulica, kod, miasto, kraj | `invoice_nip`, `invoice_company_name`, `invoice_street`, `invoice_postal_code`, `invoice_city`, `invoice_country` (`PL`); rodzaj nabywcy — firma |
| pozycja: nazwa | `item_name` (do 255 znaków, dłuższa skracana z `…`) |
| pozycja: cena brutto, ilość, jednostka | `amount` (grosze), 1, „szt.” |
| pozycja: stawka VAT (`tax_symbol`) | `orders.vat_rate` (`23`, `8`, `5`, `0`, `zw`); dla `zw` — podstawa zwolnienia z `vat_exemption_basis` w polu inFakt przeznaczonym na podstawę zwolnienia |
| data sprzedaży | data `paid_at` w Europe/Warsaw |
| data wystawienia | dzień tworzenia w Europe/Warsaw |
| sposób zapłaty | `tpay` → wartość inFakt dla Tpay (gdy brak — przelew); `on_site` + `cash` → gotówka; `on_site` + `terminal` → karta |
| status | opłacona, data zapłaty = data sprzedaży, kwota zapłacona = `amount` |
| uwagi | „Zamówienie <order_number>” (SPEC-006) |

Wywołania: `POST /async/invoices.json` → identyfikator zadania; odczyt stanu zadania asynchronicznego (endpoint z OpenAPI) →
`invoice_uuid`; `GET /invoices/{uuid}.json` (numer); `POST /ksef2/documents/{uuid}/send.json`; `GET /ksef2/documents/{uuid}/status.json`
(numer KSeF, opis błędu). Kody: 2xx — sukces; 429 — ponowienie; przy tworzeniu 400/422 — `infakt_rejected`, 401/403 — `infakt_auth`,
pozostałe — §4 AC-17; przy odczytach i wysyłce do KSeF 5xx/429/czas — AC-16, 4xx — `needs_review` z `infakt_http_<kod>`.

**Biała lista — rozdzielenie adresu:** `^(.+?),?\s+(\d{2}-\d{3})\s+(.+)$` na tekście `workingAddress` / `residenceAddress`
(np. „UL. LĘBORSKA 22E/39, 80-387 GDAŃSK” → „UL. LĘBORSKA 22E/39”, „80-387”, „GDAŃSK”); brak dopasowania → AC-7.
**GUS BIR:** ulica = `Ulica` (gdy pusta — `Miejscowosc`) + `NrNieruchomosci` + `/NrLokalu`; kod = `KodPocztowy` (normalizacja do `00-000`);
miasto = `MiejscowoscPoczty` (gdy pusta — `Miejscowosc`). `company-lookup` zwraca `street`, `postal_code`, `city` obok `address`.

**Edge Functions** (`verify_jwt = false`, logika w `handler.ts`, testy Deno z podstawionym `fetch`):
- `invoice-issue` — POST z `Authorization: Bearer INVOICE_INVOKE_SECRET` (stały czas, inaczej 401); do 10 zadań na wywołanie;
  limit czasu całego wywołania 120 s (poniżej limitu Supabase 150 s): po 70 s od startu funkcja nie zaczyna kolejnego zadania
  (jedno zadanie to najwyżej 15 s + 20 s + 15 s) — niezaczęte zwalnia przez `invoice_jobs_result` z wynikiem `released`
  (zdjęta dzierżawa, bez zwiększania `attempts`, bez zmiany stanu); odpytywanie z AC-13 kończy się wcześniej, gdy do 120 s
  zostało mniej niż 20 s (zadanie zostaje `creating` z `infakt_task_ref`);
  odpowiedź 200 `{ processed, issued, ksef_accepted, retry, needs_review, failed }`, 401, 405, 500, 503. Logi: id zamówienia, krok,
  kod HTTP, `error_code` — bez NIP-u, nazwy, adresu, treści odpowiedzi inFakt i klucza.
- `infakt-webhook` — AC-18; podpis akceptowany w kodowaniu hex lub base64 (format potwierdza smoke test); odpowiedzi 200, 401, 405, 503.
  URL do rejestracji w panelu inFakt: `<SUPABASE_URL>/functions/v1/infakt-webhook`.
- `mail-send` — szablon `invoice_alert` (AC-30), adresaci: e-maile kont z rolą admin (`mail_outbox_claim`).

**Sekrety Supabase:** `INFAKT_API_URL`, `INFAKT_API_KEY`, `INFAKT_WEBHOOK_SECRET`, `INVOICE_INVOKE_SECRET` (+ Vault `invoice_invoke_secret`).
**Frontend:** `PUBLIC_INFAKT_INVOICE_URL` — wzorzec linku do faktury w aplikacji inFakt z `{uuid}` (opcjonalny; właściciel ustawia po sprawdzeniu adresu w panelu inFakt).
**Smoke test:** ręczny workflow GitHub Actions `infakt-sandbox-smoke.yml` (`workflow_dispatch`, environment staging, sekrety `INFAKT_API_URL`,
`INFAKT_API_KEY`): wystawia fakturę testową na NIP z sandboxu, odczytuje ją, wysyła do testowego KSeF i odpytuje status do 5 min;
w logu tylko statusy, numer faktury i numer KSeF. Webhook sprawdzany ręcznie na stagingu (kroki w PR).

## 9. RODO

- Nowy odbiorca: **inFakt** — podmiot przetwarzający (wystawianie faktur, wysyłka do KSeF) na podstawie umowy powierzenia (`owner-task`).
  Otrzymuje wyłącznie: NIP, nazwę i adres firmy, nazwę i cenę pozycji, daty, sposób zapłaty, numer zamówienia. Bez e-maila,
  imienia i nazwiska osoby kupującej, numeru telefonu.
- Faktury trafiają do KSeF (Ministerstwo Finansów) — obowiązek prawny.
- Cel i podstawa bez zmian: wystawienie faktury (art. 6 ust. 1 lit. c RODO); przechowywanie — 5 lat (SPEC-003 §9).
- `invoice_jobs.error_message` i `manual_note` mogą zawierać dane z komunikatów — tylko admin, nie do logów.
- Retencja: zadanie żyje tyle co zamówienie — 5 lat od końca roku zakupu (SPEC-003 §9). Aplikacja nie usuwa dziś zamówień;
  przyszłe usuwanie zamówień po retencji usunie zadanie kaskadą (`on delete cascade`), bez osobnej anonimizacji. Faktura
  w inFakt i KSeF podlega przepisom podatkowym i nie jest usuwana przez aplikację.
- Treść polityki i klauzuli — §12; data „Obowiązuje od” = dzień włączenia inFakt na produkcji, podaje właściciel (8A).

## 10. Decyzje i pytania

| Pytanie | Decyzja właściciela | Data |
| --- | --- | --- |
| Faktury przez inFakt API zamiast e-mikrofirmy | Z issue #193 (ADR-0010) | 2026-12-07 |
| Stawka VAT | Obowiązkowe pole „Stawka VAT” przy tworzeniu oferty (produkt, płatne wydarzenie); brak domyślnych stawek w kodzie | 2026-12-07 |
| Wysyłka do KSeF | 2C: automatycznie dla danych z rejestru; dane ręczne czekają na „Zatwierdź” przed wystawieniem | 2026-12-07 |
| Ręczne „Oznacz jako wystawioną” | 3A: zostaje dla admina, w stanach błędu, z notatką i `audit_log` | 2026-12-07 |
| Seria numeracji | 4A: domyślna seria konta inFakt; numer zamówienia w uwagach | 2026-12-07 |
| Sprzedaż na miejscu z fakturą | 5A: bez paragonu, zwykła faktura | 2026-12-07 |
| Zamówienia czekające w chwili włączenia | 6A: zostają w trybie ręcznym | 2026-12-07 |
| Powiadomienie admina | 7A: e-mail do adminów + licznik w menu | 2026-12-07 |
| Teksty RODO | 8A: projekt w §12, zatwierdzany mergem; data przy wdrożeniu | 2026-12-07 |

Założenia analityka (zatwierdzane razem ze specyfikacją): nowa SPEC-013 zamiast przepisywania SPEC-004; wysyłka do KSeF osobnym
wywołaniem; webhook tylko wyzwala odczyt; jednostka „szt.”; lista stawek `23`, `8`, `5`, `0`, `zw` (bez `np` — sprzedaż krajowa);
włączenie inFakt przełącznikiem w panelu, bez wyłączania; 6 prób z odstępem 10 min…6 h; odczyt KSeF do 7 dni; po 5xx przy tworzeniu
brak automatycznego ponowienia (ochrona przed duplikatem ważniejsza niż pełna automatyzacja).

Otwarte: brak.

## 11. Zadania

Kolejność realizacji:
1. #194 Stawka VAT w Ofercie: kolumny, wyzwalacze, kopia w zamówieniu, formularze produktu i wydarzenia (AC-1…AC-5).
2. #195 Adres w częściach: migracja `billing_details` / `orders`, `set_order_invoice_details`, `company-lookup`, `InvoiceFields` (AC-6…AC-9).
3. #196 Kolejka faktur w bazie: `invoicing_settings`, `invoice_jobs`, stany, wyzwalacze, funkcje, `pg_cron`/`pg_net`, `invoice_alert` w `mail-send`, pgTAP (AC-10…AC-12, AC-20, AC-23…AC-27, AC-29, AC-30).
4. #197 Edge Function `invoice-issue`: tworzenie, odpytywanie, KSeF, błędy, testy Deno (AC-13…AC-17, AC-19).
5. #198 Edge Function `infakt-webhook`, testy Deno (AC-18).
6. #199 Panel `/panel/faktury/`: tryb i przełącznik, zakładki, akcje, eksport, licznik w menu (AC-21…AC-29, AC-31).
7. #200 Smoke test sandboxu inFakt (workflow ręczny) i instrukcja konfiguracji stagingu (§8).
8. #201 Polityka prywatności i klauzula — inFakt jako odbiorca (§12), data od właściciela.

Dla właściciela (`owner-task`): #202 — konto sandbox inFakt i klucz API, integracja KSeF w sandboxie, webhook i sekrety stagingu;
#203 — później konto produkcyjne z API, certyfikat KSeF w inFakt, umowa powierzenia, włączenie na produkcji;
przy umowie powierzenia właściciel potwierdza nazwę spółki i treść z §12 (do tego czasu §12 to projekt analityka).

## 12. Treść — polityka prywatności i klauzula (8A)

Implementator przenosi tekst 1:1 do `web/src/i18n/pl.ts` (polityka — SPEC-011 §12.1, klauzula — `privacy.body`).

### 12.1 Polityka prywatności, pkt 5 „Komu przekazujemy dane” — nowa pozycja listy „Dostawcy usług…” (po GitHub)

> - inFakt (Infakt sp. z o.o.) — wystawianie faktur i wysyłanie ich do Krajowego Systemu e-Faktur (KSeF), jeśli prosisz o fakturę; otrzymuje dane do faktury (NIP, nazwę i adres firmy) oraz dane zamówienia (nazwę i cenę produktu, datę i sposób zapłaty, numer zamówienia).

Oraz po zdaniu „Dane mogą też otrzymać uprawnione organy państwowe, gdy wynika to z przepisów.” nowe zdanie:

> Faktury trafiają do Krajowego Systemu e-Faktur prowadzonego przez Ministra Finansów — to obowiązek prawny.

Data „Obowiązuje od” — dzień włączenia inFakt na produkcji (podaje właściciel w #201 / #203).
Nazwę spółki właściciel potwierdza z umową powierzenia; inna nazwa w umowie to poprawka tekstu, nie zmiana specyfikacji.

### 12.2 Klauzula `privacy.body` — akapit „Odbiorcy danych”

W pierwszym zdaniu fragment „…i hosting stron serwisu (GitHub — otrzymuje adres IP i informacje o przeglądarce przy wyświetlaniu stron).”
zastępuje:

> …hosting stron serwisu (GitHub — otrzymuje adres IP i informacje o przeglądarce przy wyświetlaniu stron) oraz wystawianie faktur i ich wysyłka do KSeF (inFakt — otrzymuje dane do faktury i dane zamówienia, jeśli prosisz o fakturę).

Pozostała część akapitu bez zmian.

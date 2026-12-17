# SPEC-020: Panel — logowanie przez `/logowanie/` zamiast własnego przycisku Google

- Status: szkic (merge = zatwierdzenie)
- Issue z pomysłem: #281
- Zadania: #282
- Zmienia: SPEC-001 AC-4 (logowanie do panelu), SPEC-016 §7 (utrata sesji w trybie samodzielnym), SPEC-019 §2 (punkt „Poza zakresem” o przycisku w panelu)
- Powiązane: SPEC-002 AC-3, AC-5 (`/logowanie/`, `?next=`), SPEC-019 (przycisk GSI), ADR-0004 (bramka panelu), ADR-0014 (GSI)

## 1. Cel

Panel strzelnicy (`/panel/` i podstrony) ma dziś własny przycisk „Zaloguj się przez Google” działający starym flow
(`signInWithOAuth`, przekierowanie), innym niż oficjalny przycisk Google (GSI) na `/logowanie/`. Chcemy jednego miejsca logowania:
niezalogowana osoba w panelu trafia na `/logowanie/` i po zalogowaniu wraca na tę samą stronę panelu. Spójny wygląd, jeden flow, mniej kodu.

## 2. Zakres

**W zakresie:**
- Bramka panelu (`web/src/lib/panel.ts`): stan `signedOut` → przekierowanie (`location.replace`) na `/logowanie/?next=<pathname+search>`.
  Dotyczy wszystkich stron z `PanelLayout`, także trybu samodzielnego wpisu `/panel/ksiazka/?tryb=samodzielny` (SPEC-016).
- Usunięcie z `PanelLayout.astro` bloku `[data-panel-state="signedOut"]` (H1, `panel.signInIntro`, przycisk `[data-sign-in]`)
  i z `panel.ts` obsługi `[data-sign-in]` (jedyne wywołanie `signInWithOAuth` poza `auth-ui.ts`).
- Usunięcie kluczy i18n `panel.signIn` i `panel.signInIntro` (sprawdzone: nieużywane nigdzie indziej w `web/src`).
- Aktualizacja testów Vitest i E2E (sekcja 4, „Testy”).
- Aktualizacja dokumentacji: SPEC-001 AC-4, SPEC-016 §7, SPEC-019 §2, `docs/architecture.md` (opis `lib/panel.ts`) — w tym PR specyfikacji.

**Poza zakresem:**
- Zmiany na `/logowanie/`, `/rejestracja/`, `/konto/` (GSI, ścieżka awaryjna `[data-google]`, klauzula przy pierwszym logowaniu — bez zmian).
- Dodatkowy tekst na `/logowanie/` typu „Zaloguj się, aby wejść do panelu” — nie było w pomyśle; osobne issue, jeśli potrzeba.
- Stany `forbidden`, `staff`, `admin`, `duty`, `self`, `selfForbidden`, `error` i ich treść — bez zmian.
- Baza danych, RLS, Edge Functions — bez zmian (dostęp do danych panelu i tak pilnuje serwer).
- Teksty prawne — bez zmian: polityka prywatności (SPEC-019 §12) opisuje przycisk Google tylko na `/logowanie/` i `/rejestracja/`,
  co po tej zmianie jest dokładniejsze niż dziś.

## 3. Role i uprawnienia

| Rola | Widzi | Może zmienić |
| --- | --- | --- |
| Gość (niezalogowany) | Na stronie panelu: tylko „Wczytywanie…”, potem `/logowanie/?next=…` | Loguje się na `/logowanie/` (GSI, awaryjny przycisk Google, e-mail i hasło) |
| Użytkownik / dyżurny / Prowadzący z uprawnieniami / obsługa / admin | Bez zmian (SPEC-002 AC-26, AC-27; SPEC-008; SPEC-016) | Bez zmian |

## 4. Historyjki i kryteria akceptacji

### US-1: Jako niezalogowana osoba w panelu chcę zalogować się tym samym przyciskiem co w reszcie serwisu i wrócić tam, gdzie byłam/byłem

- **AC-1**: Given jestem niezalogowany (brak sesji w `getSession`) When otwieram `/panel/` lub dowolną podstronę panelu Then strona wywołuje
  `window.location.replace(loginUrl)`, gdzie `loginUrl` = `withNext('/logowanie/', pathname + search)` (np. `/panel/dyscypliny/` →
  `/logowanie/?next=%2Fpanel%2Fdyscypliny%2F`; `/panel/zawody/edytuj/?id=5` → `/logowanie/?next=%2Fpanel%2Fzawody%2Fedytuj%2F%3Fid%3D5`).
  Kotwica (`#…`) nie jest przekazywana. `replace` (nie `assign`) — przycisk „Wstecz” z `/logowanie/` nie wraca na stronę, która znów by przekierowała.
- **AC-2**: Given przekierowanie z AC-1 When czekam na nie Then do chwili przekierowania widzę wyłącznie stan `loading` („Wczytywanie…”, `role="status"`):
  bez H1 „Panel strzelnicy”, bez przycisku Google, bez menu panelu i bez treści strony; `requireAdmin` / `requireStaff` / `requireRangeLog` /
  `requireSelfEntry` się nie spełniają, więc strona nie pobiera danych.
- **AC-3**: Given jestem niezalogowany When otwieram `/panel/ksiazka/?tryb=samodzielny` Then trafiam na
  `/logowanie/?next=%2Fpanel%2Fksiazka%2F%3Ftryb%3Dsamodzielny` (ta sama zasada co AC-1, także dla `resolveSelfEntryState`).
- **AC-4**: Given trafiłem na `/logowanie/?next=/panel/…` When loguję się e-mailem i hasłem Then wracam na tę stronę panelu
  (`afterSignInPath` — SPEC-002 AC-5). When loguję się przyciskiem Google (GSI lub awaryjnym) Then trafiam na `/konto/?next=…`
  (przy pierwszym logowaniu — klauzula i „Rozumiem”, SPEC-002 AC-3), a potem na tę stronę panelu (`safeNextPath` w `mountAccount`) —
  bez zmian w kodzie `/logowanie/` i `/konto/`.
- **AC-5**: Given wróciłem zalogowany na stronę panelu When bramka ustali stan Then dalsza logika jest jak dziś (`pageState`):
  admin — treść i pełne menu; obsługa — menu obsługi; dyżurny na `/panel/` — przekierowanie do `/panel/ksiazka/`;
  użytkownik bez uprawnień — „Nie masz uprawnień do panelu.” i „Przejdź do swojego konta”.
- **AC-6**: Given błąd przy sprawdzaniu sesji lub roli (`getSession` zwraca błąd, wyjątek, brak konfiguracji Supabase) When bramka ustala stan
  Then widzę stan `error` („Nie udało się wczytać danych. Odśwież stronę.”) jak dziś — bez przekierowania na `/logowanie/`.

### US-2: Jako właściciel chcę jednego flow logowania Google w kodzie

- **AC-7**: Given kod po zmianie When szukam `data-sign-in`, `panel.signIn`, `panel.signInIntro` w `web/src` i `tests/` Then nie ma żadnego wystąpienia;
  blok `[data-panel-state="signedOut"]` nie istnieje w `PanelLayout.astro`.
- **AC-8**: Given kod po zmianie When szukam `signInWithOAuth` w `web/src` Then jedyne wywołanie jest w obsłudze awaryjnego przycisku
  `[data-google]` w `lib/auth-ui.ts` (SPEC-002 AC-3, SPEC-019 AC-7).
- **AC-9**: Given dowolna strona panelu When ją otwieram (zalogowany lub nie) Then przeglądarka nie wysyła żądań do `accounts.google.com`
  z tej strony (SPEC-019 AC-10 — skrypt GSI ładuje dopiero `/logowanie/`).

### US-3: Wylogowanie bez zmian

- **AC-10**: Given jestem zalogowany w panelu When klikam „Wyloguj się” (`[data-sign-out]` w menu lub w bloku „brak uprawnień”) Then jak dziś:
  `signOut()`, `forgetDuty()`, przejście na `/panel/` — a stamtąd (już jako niezalogowany) przekierowanie z AC-1, więc ląduję na
  `/logowanie/?next=%2Fpanel%2F`.

### Testy

- **AC-11** (Vitest, `lib/panel.test.ts`): czysta funkcja budująca adres logowania (np. `panelSignInUrl(pathname, search)` w `lib/panel.ts`,
  oparta na `LOGIN_PAGE` i `withNext` z `lib/auth.ts`): `/panel/` + `''` → `/logowanie/?next=%2Fpanel%2F`;
  `/panel/zawody/edytuj/` + `?id=5` → `/logowanie/?next=%2Fpanel%2Fzawody%2Fedytuj%2F%3Fid%3D5`;
  `/panel/ksiazka/` + `?tryb=samodzielny` → `/logowanie/?next=%2Fpanel%2Fksiazka%2F%3Ftryb%3Dsamodzielny`;
  wynik przepuszczony przez `safeNextPath(new URLSearchParams(search).get('next'), origin)` daje z powrotem `pathname + search`.
  Jeśli przekierowanie zostanie dodane do `pageState`, test `pageState('signedOut', …)` → `{ state: 'loading', redirect: <adres> }`.
- **AC-12** (E2E, `tests/e2e/panel.spec.ts`, zamiast testu „AC-4: przycisk »Zaloguj się przez Google«…”): niezalogowany na `/panel/` i `/panel/dyscypliny/`
  → `expect(page).toHaveURL('/logowanie/?next=%2Fpanel%2Fdyscypliny%2F')` (odpowiednio `%2Fpanel%2F`); na stronie panelu nie ma `[data-sign-in]`
  (sprawdzenie np. przez `page.route` blokujące `/logowanie/**` albo przez zapis HTML odpowiedzi `/panel/`: brak `data-sign-in`).
  Testy `noindex` dla `PANEL_PAGES` sprawdzają `meta robots` w odpowiedzi HTML strony panelu (przed przekierowaniem), np. `response.text()`.
- **AC-13** (E2E): logowanie e-mailem z `/logowanie/?next=%2Fpanel%2Fdyscypliny%2F` kontem admina (lokalny Supabase, jak inne testy) → URL `/panel/dyscypliny/`
  i widoczna treść strony (AC-4, AC-5).
- **AC-14** (E2E): istniejące asercje „po wylogowaniu widać przycisk »Zaloguj się przez Google«” (`panel.spec.ts` — użytkownik, obsługa, admin;
  `rulebooks.spec.ts` — niezalogowany) zamienione na oczekiwanie URL `/logowanie/?next=…` (AC-1, AC-10). Nowy test w
  `range-self-entry.spec.ts`: niezalogowany na `/panel/ksiazka/?tryb=samodzielny` → URL z AC-3.

## 5. Model danych

Bez zmian. Brak nowych tabel, kolumn, zmiennych środowiskowych.

Stany bramki (`PanelState`) — bez zmian w typie; zmienia się tylko obsługa `signedOut`:
`loading → signedOut → (przekierowanie na /logowanie/?next=…)`; pozostałe przejścia jak dziś.

## 6. Interfejs użytkownika

Zmiana polega na usunięciu ekranu; nowy wzorzec wizualny nie jest potrzebny (sprawdzone z `DESIGN.md`, skill `awesome-design`).

| Ekran | Telefon i desktop |
| --- | --- |
| Strona panelu, niezalogowany | Istniejący stan `loading`: „Wczytywanie…” (`role="status"`, `panel.loading`) w sekcji panelu, nagłówek strony bez menu panelu; po chwili przejście na `/logowanie/` |
| `/logowanie/?next=/panel/…` | Bez zmian (SPEC-002 §6, SPEC-019): formularz e-mail + hasło, oficjalny przycisk Google, „Nie pamiętam hasła”, „Załóż konto” (link zachowuje `?next=`) |
| Po zalogowaniu | Ta sama strona panelu w stanie odpowiednim do roli (AC-5) |

Stany:
- **wczytywanie** — „Wczytywanie…” do czasu ustalenia stanu lub przekierowania (AC-2);
- **błąd** — „Nie udało się wczytać danych. Odśwież stronę.” (AC-6, bez zmian);
- **brak uprawnień / sukces** — bez zmian.

Teksty: nie dochodzą nowe; znikają `panel.signInIntro` („Zaloguj się, aby korzystać z panelu strzelnicy.”) i `panel.signIn` („Zaloguj się przez Google”).

Dostępność: przekierowanie następuje bez interakcji, więc focus i kolejność Tab dotyczą już `/logowanie/` (SPEC-019 AC-12). Komunikat „Wczytywanie…”
pozostaje w `role="status"`. Po zmianie `DESIGN.md` nie wymaga aktualizacji (zasada „nie wczytuj skryptu Google poza `/logowanie/` i `/rejestracja/`” jest nadal spełniona).

## 7. Przypadki brzegowe

- **Pętla przekierowań** — niemożliwa przy spójnej sesji: `/logowanie/` przekierowuje zalogowanego dalej (`goNext`), a panel przekierowuje tylko przy
  braku sesji; obie strony czytają tę samą sesję (`sv-auth` w localStorage). Błąd odczytu sesji w panelu daje `error`, nie przekierowanie (AC-6).
- **Sesja wygasła** (nieudane odświeżenie tokenu) → `getSession` bez sesji → przekierowanie jak AC-1; po zalogowaniu powrót na tę samą stronę.
- **Utrata sesji w trakcie pracy na stronie panelu** (np. wylogowanie w innej karcie) — bramka sprawdza sesję tylko przy wczytaniu strony;
  dalsze zapytania odrzuca RLS i strona pokazuje swój błąd. Przy następnym wczytaniu — przekierowanie z AC-1. (SPEC-016 §7 — aktualizacja tego zdania.)
- **Adres z kotwicą** — kotwica jest pomijana w `next` (AC-1); strony panelu nie używają kotwic do stanu.
- **Zalogowany bez uprawnień** — nie jest przekierowywany na `/logowanie/` (to nie pomogłoby); widzi „Nie masz uprawnień do panelu.” (AC-5).
- **Dyżurny niezalogowany na `/panel/`** — najpierw logowanie (`next=/panel/`), po powrocie `pageState` przenosi do `/panel/ksiazka/` (dwa przekierowania, zamierzone).
- **Długi `next`** — mieści się w adresie (ścieżki panelu + krótkie zapytania, np. `?id=<uuid>`); `safeNextPath` odrzuca adresy innych hostów.

## 8. Integracje

Brak nowych. Google — wyłącznie przez `/logowanie/` (SPEC-019, ADR-0014). Supabase Auth — bez zmian w konfiguracji
(adresy przekierowań: powrót Google idzie na `/konto/`, który już jest na liście; `/panel/` jako `redirect_to` przestaje być używany —
właściciel może go później usunąć z listy Redirect URLs w Supabase, nie jest to wymagane).

## 9. RODO

Bez zmian w danych osobowych. Mniej miejsc inicjujących logowanie Google; panel nie ładuje skryptów Google.

## 10. Decyzje i pytania

| Pytanie | Decyzja właściciela | Data |
| --- | --- | --- |
| Czy panel ma mieć własny przycisk logowania? | Nie — przekierowanie na `/logowanie/?next=` (treść issue #281) | 2026-12-17 |
| Wylogowanie w panelu | Bez zmian (issue #281, kryterium 5) — skutkiem jest lądowanie na `/logowanie/?next=%2Fpanel%2F` | 2026-12-17 |

Pytań otwartych: brak.

## 11. Zadania (kolejność realizacji)

1. #282 Panel: przekierowanie niezalogowanych na `/logowanie/?next=` i usunięcie własnego przycisku Google — AC-1…AC-14
   (`lib/panel.ts`, `layouts/PanelLayout.astro`, `i18n/pl.ts`, `lib/panel.test.ts`, `tests/e2e/panel.spec.ts`, `tests/e2e/rulebooks.spec.ts`,
   `tests/e2e/range-self-entry.spec.ts`). Szacunek: ok. 100–150 zmienionych linii.

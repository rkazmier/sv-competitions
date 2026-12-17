# SPEC-019: Oficjalny przycisk „Kontynuuj z Google” (Google Identity Services)

- Status: szkic (merge = zatwierdzenie, **także zatwierdzenie zmian tekstów prawnych z sekcji 12**)
- Issue z pomysłem: #273
- Zadania: #275, #276 (kolejność w sekcji 11); dla właściciela: #274 (`owner-task`)
- Zmienia: SPEC-002 AC-3 i §6 (przycisk Google na `/logowanie/` i `/rejestracja/`), SPEC-011 §12 (pkt 5, pkt 9 polityki, klauzula `privacy.body`), `DESIGN.md` (Przyciski, Don't)
- Decyzje: ADR-0014 (logowanie Google przez ID token z GSI), decyzja A w #273 (2026-12-16)

## 1. Cel

Przycisk „Kontynuuj z Google” na stronach logowania i rejestracji ma wyglądać tak, jak użytkownicy znają go z innych serwisów
(oficjalne logo G, kolory i tekst Google), a nie jak zwykły przycisk strony. Zastępujemy go przyciskiem renderowanym przez
bibliotekę Google Identity Services (GSI), a dotychczasowy przycisk zostaje jako ścieżka awaryjna.

## 2. Zakres

**W zakresie:**
- `/logowanie/` i `/rejestracja/`: przycisk GSI (`google.accounts.id.renderButton`) zamiast `.button[data-google]`, logowanie
  przez `supabase.auth.signInWithIdToken` z nonce (§8).
- Ścieżka awaryjna: dotychczasowy przycisk z `signInWithOAuth`, gdy GSI nie zadziała (AC-7).
- Zmienna `PUBLIC_GOOGLE_CLIENT_ID` (publiczna, nie sekret) w `web/src/env.d.ts`; wartość testowa w `playwright.config.ts`.
- Teksty prawne: polityka prywatności pkt 5 i 9, klauzula `privacy.body`, data „Obowiązuje od” (sekcja 12, decyzja A).
- `DESIGN.md`: wyjątek dla przycisku Google (zmiana w tym PR specyfikacji).
- Testy jednostkowe i E2E (§4).
- Zadanie `owner-task`: konfiguracja Google Cloud, GitHub Variables, workflowy (sekcja 11).

**Poza zakresem:**
- Przycisk „Zaloguj się przez Google” w panelu (`PanelLayout.astro`, `lib/panel.ts`) — bez zmian (osobne issue, jeśli potrzeba). *(Usunięty w SPEC-020: panel przekierowuje na `/logowanie/?next=`.)*
- One Tap, automatyczne okienko logowania, automatyczne logowanie (`auto_select`).
- Zmiana wyglądu przycisku GSI CSS-em, własne logo G, przycisk na ciemnym tle.
- Content-Security-Policy — serwis jej dziś nie ma (sprawdzone: brak `Content-Security-Policy` / `http-equiv` w `web/`); gdy powstanie, musi dopuścić §8.4.
- Baza danych, RLS, Edge Functions — bez zmian.

## 3. Role i uprawnienia

| Rola | Widzi | Może zmienić |
| --- | --- | --- |
| Gość | Przycisk GSI (albo awaryjny) na `/logowanie/` i `/rejestracja/` | Loguje się / zakłada konto przez Google |
| Użytkownik, obsługa, admin | Jak dziś: zalogowany na `/logowanie/` jest od razu przekierowany (SPEC-002 AC-5) | — |

## 4. Historyjki i kryteria akceptacji

### US-1: Jako gość chcę zobaczyć znany mi przycisk Google, aby mu zaufać
- **AC-1**: Given zbudowano stronę z `PUBLIC_GOOGLE_CLIENT_ID` When otwieram `/logowanie/` lub `/rejestracja/` Then skrypt `https://accounts.google.com/gsi/client` jest wczytywany (dodany przez JS, `async`), a po wczytaniu w miejscu dzisiejszego przycisku jest przycisk GSI z ustawieniami z §8.2; przycisk awaryjny jest ukryty (`hidden`). Na stronie jest zawsze dokładnie jeden przycisk Google.
- **AC-2**: Given przycisk GSI When sprawdzę jego szerokość Then `width` = szerokość kontenera (`.auth`, jak dziś `.button-block`) zaokrąglona w dół do pełnych pikseli i ograniczona do przedziału 200–400 px; po zmianie szerokości kontenera o więcej niż 1 px (obrót telefonu) przycisk jest renderowany ponownie (`ResizeObserver`, przerwa 200 ms), więc nigdy nie wystaje poza kontener na 320 px.
- **AC-3**: Given jestem zalogowany w Google w tej przeglądarce When strona się wczyta Then przycisk może pokazać „Kontynuuj jako …” (zachowanie GSI, zamierzone); nie pojawia się żadne okienko ani One Tap bez kliknięcia.

### US-2: Jako gość chcę zalogować się jednym kliknięciem
- **AC-4**: Given przycisk GSI When klikam go i wybieram konto Google Then callback GSI dostaje `credential`, a aplikacja wywołuje `supabase.auth.signInWithIdToken({ provider: 'google', token: credential, nonce })` z surowym nonce (§8.3) i po sukcesie przechodzi na `accountRedirect()` — `/konto/` z zachowaniem `?next=` (np. `/logowanie/?next=/panel/` → `/konto/?next=%2Fpanel%2F`), jak dziś po powrocie z Google.
- **AC-5**: Given pierwsze logowanie Google (brak `privacy_notice_ack_at`) When trafiam na `/konto/` Then widzę klauzulę i „Rozumiem” — bez zmian względem SPEC-002 AC-3.
- **AC-6**: Given `signInWithIdToken` zwraca błąd (np. odrzucony token, zły nonce, limit prób) When callback się zakończy Then w `[data-form-error]` formularza strony (`form[data-login]` / `form[data-register]`) widzę tekst z `signInFailure` (`auth.rateLimited` przy limicie, w pozostałych przypadkach `auth.genericError` „Coś poszło nie tak. Spróbuj ponownie.”), zostaję na stronie i mogę kliknąć przycisk ponownie (nowy nonce — §8.3). Token i treść błędu nie trafiają do konsoli ani logów.
- **AC-7** (ścieżka awaryjna): Given (a) brak `PUBLIC_GOOGLE_CLIENT_ID`, (b) błąd wczytania skryptu (`onerror`: blokada, brak sieci), (c) po wczytaniu brak `google.accounts.id`, (d) wyjątek w `initialize`/`renderButton` albo (e) brak wyrenderowanego przycisku (`iframe` w kontenerze) po 5 s od startu wyspy When minie którykolwiek z tych warunków Then widoczny jest dotychczasowy przycisk `.button.button-block[data-google]` „Kontynuuj z Google”, działający jak dziś (`signInWithOAuth`, powrót na `/konto/` z `?next=`). W przypadku (a) skrypt Google nie jest w ogóle wczytywany. Gdy GSI wyrenderuje się po upływie 5 s, zostaje przycisk awaryjny (bez podmiany w trakcie oglądania strony).
- **AC-8**: Given kliknę przycisk GSI dwa razy lub callback przyjdzie dwukrotnie When pierwsze logowanie trwa Then drugie wywołanie `signInWithIdToken` nie jest wykonywane (flaga „w toku”).
- **AC-9**: Given zamknę okno wyboru konta Google bez wyboru When wrócę na stronę Then nic się nie dzieje (brak komunikatu błędu), przycisk działa dalej.

### US-3: Jako właściciel chcę, aby Google był ładowany tylko tam, gdzie jest potrzebny
- **AC-10**: Given dowolna inna strona serwisu (np. `/`, `/oferta/`, `/konto/`, `/panel/`, `/polityka-prywatnosci/`) When ją otwieram Then przeglądarka nie wysyła żadnego żądania do `accounts.google.com` (skrypt GSI nie jest w `BaseLayout` ani w żadnym wspólnym komponencie).
- **AC-11**: Given `google.accounts.id.initialize` When sprawdzę wywołanie Then ma `auto_select: false`, `use_fedcm_for_button: true`, `ux_mode: 'popup'`, `nonce` = skrót SHA-256 (hex) surowego nonce, a aplikacja nigdzie nie wywołuje `google.accounts.id.prompt()`.

### US-4: Dostępność
- **AC-12**: Given klawiatura When przechodzę Tab po `/logowanie/` Then kolejność jest: pola formularza → „Zaloguj się” → przycisk Google (GSI w `iframe` albo awaryjny) → „Nie pamiętam hasła” → „Załóż konto”; na `/rejestracja/` przycisk Google jest po „Załóż konto”, przed „Masz konto? Zaloguj się”. Przycisk GSI ma widoczny focus i aktywuje się Enterem/Spacją (zachowanie GSI).
- **AC-13**: Given czytnik ekranu When dojdzie do przycisku GSI Then jego nazwa dostępna zawiera „Google” (tytuł `iframe`/przycisku nadaje GSI). Sprawdzenie ręczne na stagingu (kroki w opisie PR), bo w E2E skrypt Google jest atrapą.
- **AC-14**: Given strona przed wczytaniem GSI When skrypt się wczytuje Then kontener przycisku ma zarezerwowaną wysokość `{spacing.tap-target}` (44 px), więc przycisk GSI ani awaryjny nie przesuwa treści poniżej (brak CLS).

### US-5: Teksty prawne (decyzja A)
- **AC-15**: Given `web/src/i18n/pl.ts` When porównam pkt 5 i pkt 9 `privacyPolicy.sections` oraz akapit o odbiorcach w `privacy.body` z sekcją 12 Then treść jest identyczna 1:1; pozostałe fragmenty bez zmian.
- **AC-16**: Given `privacyPolicy.effectiveDate` When Implementator otwiera PR z tekstami Then wpisuje datę otwarcia PR-a (format jak SPEC-011 AC-4) — chyba że obecna wartość w kodzie jest późniejsza (dziś „1 stycznia 2027”, SPEC-013); wtedy zostawia późniejszą i zaznacza to w opisie PR. Właściciel może poprawić datę komentarzem `@claude` przed merge (jak SPEC-011 AC-4).
- **AC-17**: Given testy `privacy.test.ts`, `privacy-policy.test.ts` When je uruchomię Then sprawdzają nowe brzmienie (pełny tekst akapitu o odbiorcach; w polityce: zdanie o przycisku Google w pkt 5 i nowe pierwsze zdanie pkt 9).

### Testy
- **AC-18** (jednostkowe, Vitest, `lib/google-sign-in.test.ts` lub podobnie): generowanie nonce (≥ 32 bajty z `crypto.getRandomValues`, za każdym razem inny), skrót SHA-256 hex (znany wektor testowy), obliczenie szerokości (AC-2: 150 → 200, 320 → 320, 480 → 400, 333.7 → 333), konfiguracja `initialize`/`renderButton` (AC-11, §8.2).
- **AC-19** (E2E, `tests/e2e/auth.spec.ts`, zamiast obecnego testu AC-3 z przekierowaniem): `page.route('https://accounts.google.com/gsi/client', …)` podaje atrapę skryptu definiującą `google.accounts.id.initialize/renderButton` (renderuje `iframe`/przycisk „Kontynuuj z Google” i po kliknięciu wywołuje callback z tokenem testowym); `page.route('**/auth/v1/token?grant_type=id_token**', …)` zwraca sesję testową i zapisuje treść żądania. Test sprawdza: `provider: 'google'`, `id_token`, surowy `nonce`, którego SHA-256 = nonce przekazany do `initialize`; przejście na `/konto/?next=%2Fpanel%2F` z `/logowanie/?next=/panel/` i na `/konto/` z `/rejestracja/`; przycisk awaryjny ukryty.
- **AC-20** (E2E, ścieżka awaryjna): `page.route('https://accounts.google.com/gsi/client', r => r.abort())` → widoczny przycisk „Kontynuuj z Google” i kliknięcie wywołuje `/auth/v1/authorize?provider=google` z `redirect_to` jak dziś (obecny test AC-3 przeniesiony tutaj).
- **AC-21** (E2E): błąd `id_token` (atrapa zwraca 400) → komunikat `auth.genericError` w `[data-form-error]` (AC-6); na `/` i `/konto/` brak żądań do `accounts.google.com` (AC-10).

## 5. Model danych

Bez zmian w bazie. Nowa zmienna środowiskowa frontendu:

| Zmienna | Gdzie | Uwagi |
| --- | --- | --- |
| `PUBLIC_GOOGLE_CLIENT_ID` | `web/src/env.d.ts`, build w workflowach (GitHub Variable `GOOGLE_CLIENT_ID`) | Client ID OAuth (`…apps.googleusercontent.com`) — ten sam co w Supabase → Auth → Google. Publiczny, nie sekret. Pusty lokalnie i w CI → ścieżka awaryjna, chyba że ustawi go `playwright.config.ts` (wartość testowa `e2e-test.apps.googleusercontent.com`, gdy zmienna nie jest ustawiona) |

## 6. Interfejs użytkownika

Wzorzec bez referencji z awesome-design-md: wygląd przycisku narzuca Google (wytyczne marki „Sign in with Google”), my
decydujemy tylko o miejscu, szerokości i zachowaniu awaryjnym.

| Strona | Zmiana |
| --- | --- |
| `/logowanie/` | Pod „albo”: kontener `[data-google-slot]` (min. wysokość 44 px) z przyciskiem GSI; w nim ukryty przycisk awaryjny `.button.button-block[data-google]` |
| `/rejestracja/` | Jak wyżej, w tym samym miejscu co dziś |

- Przycisk GSI: biały (`theme: 'outline'`), jasna ramka, logo G po lewej, tekst „Kontynuuj z Google” lub „Kontynuuj jako …”. Wyrównany do lewej jak reszta `.auth` (`justify-items: start`); na telefonie (320–480 px) zajmuje całą szerokość kolumny.
- Wysokość przycisku GSI `size: 'large'` = 40 px — wyjątek od `{spacing.tap-target}` (44 px) narzucony przez Google; kontener ma 44 px, więc obszar wokół nie jest ciasny.
- Stany: wczytywanie — pusty kontener o stałej wysokości (bez spinnera, zwykle < 1 s); sukces — przejście na `/konto/`; błąd — `[data-form-error]` formularza strony (AC-6); brak GSI — przycisk awaryjny (AC-7).
- Teksty: bez nowych kluczy i18n poza sekcją 12 — przycisk awaryjny używa `auth.google`, błędy `auth.genericError` / `auth.rateLimited`; tekst przycisku GSI pochodzi od Google (`locale: 'pl'`).

## 7. Przypadki brzegowe

- Konto e-mail i logowanie Google na ten sam adres → Supabase łączy tożsamości, jak dziś (SPEC-002 §7).
- Przeglądarka blokuje cookies stron trzecich / FedCM wyłączone → GSI sam przechodzi na okno popup; przycisk bez „Kontynuuj jako …”. Bez działań po naszej stronie.
- Blokowane okna popup → GSI pokazuje własny komunikat; nasz callback nie jest wywoływany (AC-9).
- Origin strony nie jest w „Authorized JavaScript origins” → przycisk GSI się renderuje, ale Google pokazuje błąd `origin_mismatch` w swoim oknie; nie da się tego wykryć z aplikacji — zapobiega temu zadanie `owner-task` (sekcja 11), sprawdzane na stagingu przed produkcją.
- Client ID nie jest na liście „Client IDs” w Supabase → `signInWithIdToken` zwraca błąd → AC-6. Zapobiega `owner-task`.
- Nonce jednorazowy: po każdym nieudanym `signInWithIdToken` aplikacja generuje nowy nonce i ponownie wywołuje `initialize` + `renderButton` (token Google ma w sobie skrót starego nonce).
- Zalogowany użytkownik wchodzi na `/logowanie/` → przekierowanie jak dziś (SPEC-002 AC-5); skrypt GSI może zacząć się wczytywać — dopuszczalne.
- Wejście z `?next=` spoza aplikacji → `safeNextPath` jak dziś (ignorowane).
- Lokalnie `supabase/config.toml` ma `skip_nonce_check = true` — zostaje; produkcja i staging sprawdzają nonce (domyślnie w Supabase).

## 8. Integracje

### 8.1 Wczytanie skryptu
Wyspa strony (`mountLogin` / `mountRegister` → wspólna funkcja, np. `mountGoogleButton` w `lib/google-sign-in-ui.ts`) dodaje
`<script src="https://accounts.google.com/gsi/client" async>` tylko, gdy `PUBLIC_GOOGLE_CLIENT_ID` jest niepusty. Logika bez DOM
(nonce, skrót, szerokość, opcje) w `lib/google-sign-in.ts`.

### 8.2 `initialize` i `renderButton`
```ts
google.accounts.id.initialize({
  client_id: PUBLIC_GOOGLE_CLIENT_ID,
  callback,                    // ({ credential }) => signInWithIdToken
  nonce: hashedNonce,          // SHA-256(rawNonce) jako hex
  auto_select: false,
  ux_mode: 'popup',
  use_fedcm_for_button: true,
});
google.accounts.id.renderButton(slot, {
  type: 'standard', theme: 'outline', size: 'large', shape: 'rectangular',
  text: 'continue_with', locale: 'pl', logo_alignment: 'left', width, // AC-2
});
```
Bez `google.accounts.id.prompt()`.

### 8.3 Nonce (dokumentacja Supabase „Login with Google → Google pre-built”)
- Surowy nonce: 32 losowe bajty (`crypto.getRandomValues`) zakodowane base64url; tylko w pamięci wyspy (bez localStorage/sessionStorage).
- Do Google: `hex(SHA-256(rawNonce))` (`crypto.subtle.digest`). Do Supabase: `rawNonce`.

### 8.4 Adresy Google (na potrzeby przyszłej CSP)
`script-src`, `frame-src`, `connect-src`, `style-src`: `https://accounts.google.com/gsi/`.

### 8.5 Supabase Auth
`signInWithIdToken` → `POST /auth/v1/token?grant_type=id_token`. Supabase sprawdza podpis tokenu, `aud` (lista „Client IDs” dostawcy Google) i nonce.

## 9. RODO

- Nowe przetwarzanie: Google (odrębny administrator) już przy otwarciu `/logowanie/` i `/rejestracja/` otrzymuje adres IP i informacje
  o przeglądarce i może odczytywać/zapisywać swoje cookies (personalizacja „Kontynuuj jako …”). Tylko te dwie strony (AC-10).
- Dane z tokenu Google (e-mail, imię i nazwisko, zdjęcie) — jak dziś: zapisuje je Supabase Auth w danych logowania.
- ID token przetwarzany tylko w pamięci przeglądarki i przekazywany do Supabase; nie zapisujemy go i nie logujemy.
- Teksty — sekcja 12 (decyzja A). **Zalecany przegląd przez prawnika przed publikacją** (dostęp Google do cookies przed kliknięciem —
  zgoda wg Prawa komunikacji elektronicznej to szara strefa), jak przy SPEC-011.

## 10. Decyzje i pytania

| Pytanie | Decyzja właściciela | Data |
| --- | --- | --- |
| Teksty prawne przy ładowaniu GSI przy wejściu na stronę | A — skrypt przy wejściu, teksty z sekcji 12, data „Obowiązuje od” = dzień wdrożenia | 2026-12-16 (#273) |

Otwarte: brak.

## 11. Zadania

Kolejność realizacji:

1. #274 **(owner-task)** Konfiguracja Google Cloud, GitHub Variables i workflowów — kroki niżej. Część „workflowy” wykonuje właściciel,
   bo agent nie może zmieniać `.github/workflows/`. Bez tej konfiguracji wdrożony kod działa jak dziś (ścieżka awaryjna, AC-7 a).
2. #275 **(backlog)** Przycisk GSI na `/logowanie/` i `/rejestracja/` + ścieżka awaryjna + testy (AC-1…AC-14, AC-18…AC-21).
3. #276 **(backlog)** Teksty prawne i data „Obowiązuje od” (AC-15…AC-17). Merge razem z zadaniem 2 lub przed nim — zanim właściciel ustawi `GOOGLE_CLIENT_ID` na produkcji.

### Kroki dla właściciela (zadanie 1)
1. Google Cloud Console → *APIs & Services* → *Credentials* → klient OAuth używany przez Supabase (typ „Web application”) →
   *Authorized JavaScript origins* → dodaj: `https://events.steel-valley.pl`, origin stagingu (adres GitHub Pages repo `sv-competitions-staging`,
   bez ścieżki, np. `https://<konto>.github.io`), `http://localhost:4321`, `http://localhost` → *Save*. (Zmiana działa po kilku minutach.)
2. Supabase (produkcja i staging) → *Authentication* → *Sign In / Providers* → *Google*: sprawdź, że ten Client ID jest w polu
   „Client IDs” (pierwszy na liście) i że „Skip nonce checks” jest **wyłączone**.
3. GitHub → repo → *Settings* → *Secrets and variables* → *Actions* → *Variables*: dodaj `GOOGLE_CLIENT_ID` (wartość Client ID)
   dla środowisk produkcji i stagingu (tam, gdzie dziś są `SUPABASE_URL`, `SUPABASE_ANON_KEY`).
4. Workflowy — w krokach `Build` (`env:`) dopisz linię `PUBLIC_GOOGLE_CLIENT_ID: ${{ vars.GOOGLE_CLIENT_ID }}` w:
   `deploy-production.yml`, `deploy-staging.yml` i `rebuild-site.yml` (oba joby: staging i production).
   Kolejność: krok 4 można zrobić od razu (pusta zmienna = ścieżka awaryjna); krok 3 dla produkcji — po merge zadań 2 i 3.
5. Sprawdzenie na stagingu: `/logowanie/` pokazuje biały przycisk z logo G; logowanie działa; czytnik ekranu (TalkBack/VoiceOver) czyta nazwę z „Google” (AC-13).

## 12. Teksty prawne (decyzja A, 1:1)

### 12.1 Polityka prywatności, pkt 5 — punkt o Google
Zamiast „- Google — w zakresie konta Google, jeśli logujesz się przez Google. [Polityka prywatności Google](https://policies.google.com/privacy?hl=pl).”:

```
- Google — w zakresie konta Google, jeśli logujesz się przez Google. Na stronach logowania i rejestracji wyświetlamy przycisk „Kontynuuj z Google” dostarczany przez Google; już przy otwarciu tych stron Google otrzymuje adres IP i informacje o przeglądarce i może odczytać swoje pliki cookies (np. aby pokazać, na które konto Google jesteś zalogowany). [Polityka prywatności Google](https://policies.google.com/privacy?hl=pl).
```

### 12.2 Polityka prywatności, pkt 9 — pierwsze zdanie
Zamiast „Serwis nie używa plików cookies ani narzędzi analitycznych i reklamowych.” (reszta akapitu bez zmian, nowe zdania przed „Po zalogowaniu…”):

```
Serwis nie zapisuje własnych plików cookies i nie używa narzędzi analitycznych ani reklamowych. Na stronach logowania i rejestracji przycisk „Kontynuuj z Google” ładowany jest z serwerów Google, który może przy tym odczytywać i zapisywać własne pliki cookies na zasadach opisanych w polityce prywatności Google. Na pozostałych stronach serwisu Google nie jest ładowany.
```

### 12.3 Klauzula `privacy.body` — akapit o odbiorcach
Zamiast „oraz Google w zakresie konta Google, jeśli logujesz się przez Google.”:

```
oraz Google w zakresie konta Google, jeśli logujesz się przez Google, a także przy wyświetlaniu przycisku „Kontynuuj z Google” na stronach logowania i rejestracji (otrzymuje adres IP i informacje o przeglądarce).
```

Pozostałe punkty polityki (pkt 2, 3, 6) — bez zmian, Google jest już w nich wymieniony.

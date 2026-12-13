# SPEC-014: Kierunek wizualny „Gunmetal & Brass”

- Status: szkic (merge = zatwierdzenie)
- Issue z pomysłem: #222
- Zadania: #223, #224, #225, #226, #227, #228, #229, #230 (kolejność w sekcji 11)
- Decyzje: ADR-0011 (kierunek wizualny, fonty Archivo / JetBrains Mono, dwa tryby powierzchni)
- Zmienia: SPEC-001 §6.1 (paleta i fonty), `DESIGN.md` (całość tokenów i część zasad — w zadaniu 1, razem z `tokens.css`)

## 1. Cel

Aplikacja ma wyglądać jak marka strzelnicy długodystansowej, a nie jak generyczny formularz: ciemny grafit i mosiądz
w częściach wizerunkowych (strona główna, nagłówek strony głównej, wyróżnione karty, stopka, karta karnetu z kodem QR),
jasna stal w częściach roboczych (formularze, Oferta, konto, panel, książka pobytu) — nadal czytelna w słońcu i w rękawiczkach.

## 2. Zakres

**W zakresie:**
- Nowe tokeny (kolory, typografia, promienie) w `tokens.css` i `DESIGN.md`, testy kontrastu i zgodności (§6.1–§6.4).
- Fonty self-hosted: Archivo (nagłówki, oś `wdth`), Inter 400/500/600 (tekst), JetBrains Mono (liczby, etykiety) — §6.2, ADR-0011.
- Komponenty bazowe w `base.css`: przyciski (jasne i ciemne), karty, tagi, filtry-pigułki, pola formularzy, radio-karty (§6.5).
- `SiteHeader` w dwóch wariantach (ciemny przezroczysty na stronie głównej, jasny na pozostałych), `SiteFooter` (§6.6).
- Strona główna: hero z kartą „Najbliższe zawody”, pasek statusu strzelnicy, linijka dystansu, kalendarz z filtrami kategorii (§6.7).
- Publiczna strona `/regulamin-strzelnicy/` z obecną treścią regulaminu (decyzja 6A) — §6.8.
- Oferta: trzy karty na desktopie, radio-karty + przyklejony pasek „Przejdź do płatności” na telefonie (§6.9).
- Moje konto: ciemne pasmo z kartą karnetu i kodem QR, niżej jasne sekcje (§6.10).
- Panel i książka pobytu: tylko nowe tokeny i fonty, układ bez zmian (§6.11).
- Audyt `web-design-guidelines` całości po wdrożeniu.

**Poza zakresem:**
- Zapisy na zawody, limit miejsc na zawodach, status „Zapisy otwarte” (wróci ze specyfikacją zapisów — decyzja 1A).
  Czerwona kropka `signal` w tej specyfikacji występuje tylko w środku celownika.
- Zmiana przepływu płatności: podsumowanie `/oferta/zamowienie/`, zgody i faktura zostają jak w SPEC-003/SPEC-012 (decyzja 2A).
- Tryb ciemny całej aplikacji / `prefers-color-scheme` — powierzchnie ciemne i jasne są stałe dla danego miejsca.
- Zmiany w bazie danych, Edge Functions, RLS — brak.
- Nowy logotyp / znak — używamy istniejącego `steel-valley-znak-jasne-tlo.svg` także na ciemnym tle (szara tarcza `#7a848d` odcina się od `ink` ok. 5:1, krzyż leży na tarczy) — bez przerabiania pliku. **Zmienione przez SPEC-015 (#238):** nowy znak, osobne pliki na ciemne i jasne tło.
- Wersja angielska tekstów (klucze w `pl.ts` gotowe jak dotąd).

## 3. Role i uprawnienia

Bez zmian. Zmiana dotyczy wyłącznie wyglądu i jednej nowej strony publicznej (`/regulamin-strzelnicy/`, widzi każdy).

| Rola | Widzi | Może zmienić |
| --- | --- | --- |
| Gość | Stronę główną, Ofertę, regulamin strzelnicy, strony prawne | — |
| Klient (`user`) | Jak gość + Moje konto z kartą karnetu | Dane konta (jak dotąd) |
| Obsługa / admin | Jak dotąd; panel i książka w nowych tokenach | Godziny otwarcia (źródło „Dziś” w pasku statusu) |

## 4. Historyjki i kryteria akceptacji

### US-1: Jako właściciel chcę jednego źródła prawdy dla nowego wyglądu, aby każdy ekran używał tych samych kolorów i fontów
- **AC-1**: Given `tokens.css`, When uruchamiam `npm test`, Then wartości kolorów są dokładnie te z §6.1 (test `tokens.test.ts`).
- **AC-2**: Given każda para tekst/tło z §6.4, When test liczy kontrast WCAG 2.x, Then tekst ≥ 4,5:1, a elementy nietekstowe
  (kropki statusu, obramowania pól) ≥ 3:1 względem tła, na którym stoją.
- **AC-3**: Given `DESIGN.md`, When uruchamiam `design-md.test.ts`, Then kolory, promienie i odstępy w YAML są identyczne z `tokens.css`.
- **AC-4**: Given dowolna strona, When ją wczytuję, Then fonty Archivo, Inter i JetBrains Mono ładują się z `/fonts/` (ta sama domena),
  bez żądań do zewnętrznych domen (SPEC-001 AC-2), z `font-display: swap`; licencje OFL leżą w `web/public/fonts/`.
- **AC-5**: Given plik `.astro` lub `.css` w `web/src`, When test przeszukuje go pod kątem surowych kolorów `#rrggbb` / `rgb(`,
  Then poza `tokens.css` nie ma żadnego (wyjątek: SVG-y znaku w `assets/logo/`).

### US-2: Jako gość chcę od razu zobaczyć, że to strzelnica długodystansowa i co się na niej dzieje
- **AC-6**: Given strona główna, When ją otwieram, Then widzę ciemne hero (`ink`) z eyebrow „Morawy Wielkie · strzelnica długodystansowa”,
  H1 „Precyzja, która zaczyna się daleko stąd.” (słowa „daleko stąd.” w `brass`), lead z §6.7 i przyciski „Zobacz kalendarz →”
  (mosiężny, prowadzi do `#kalendarz`) oraz „Kup karnet” (obrysowany, prowadzi do `/oferta/`).
- **AC-7**: Given istnieją opublikowane nadchodzące zawody, When otwieram stronę główną, Then karta „Najbliższe zawody” pokazuje najbliższe
  z nich: nazwę, dyscyplinę, Datę (zakres dla wielodniowych), Start (godzina pierwszego punktu harmonogramu pierwszego dnia, jeśli ma
  godzinę) i przycisk „Szczegóły zawodów →” do `/zawody/<slug>/`. Bez „Miejsc” i bez „Zapisy otwarte” (decyzja 1A).
- **AC-8**: Given brak godziny w harmonogramie, When karta się renderuje, Then komórka „Start” nie występuje (siatka ma 1 kolumnę mniej), a nie pokazuje „—”.
- **AC-9**: Given brak nadchodzących opublikowanych zawodów, When otwieram stronę główną, Then zamiast karty jest tekst
  „Nowe zawody pojawią się w kalendarzu wkrótce.” w tym samym miejscu (karta bez siatki), hero nie zmienia wysokości o więcej niż tę kartę.
- **AC-10**: Given pasek statusu pod hero, When strona się wczyta, Then pokazuje: „Dziś” ze stanem z godzin otwarcia (§6.7.3),
  adres „Morawy Wielkie 67, 06-316”, liczbę wpisów kalendarza w bieżącym miesiącu i link „Regulamin strzelnicy” do `/regulamin-strzelnicy/`.
- **AC-11**: Given godziny otwarcia nie wczytały się (błąd sieci), When patrzę na pasek, Then pole „Dziś” pokazuje „Godziny otwarcia” jako link do
  `/oferta/#godziny`, a nie pusty tekst ani błąd na całą stronę.
- **AC-12**: Given ekran 320 px, When przewijam stronę główną, Then nie ma poziomego przewijania; hero, karta, pasek statusu i linijka
  układają się w jednej kolumnie.

### US-3: Jako gość chcę przeglądać kalendarz po kategoriach
- **AC-13**: Given kalendarz na stronie głównej, When go widzę, Then nad listą są filtry-pigułki: „Wszystkie”, „Zawody Steel Valley”
  i po jednej dla każdej kategorii wydarzeń obecnej w nadchodzących wpisach (kolejność alfabetyczna `pl`).
- **AC-14**: Given wybieram filtr, When klikam pigułkę, Then lista pokazuje tylko wpisy tej kategorii, pigułka ma `aria-pressed="true"`,
  nagłówki miesięcy bez wpisów znikają, a komunikat `role="status"` podaje liczbę wpisów („Pokazano 3 wpisy.”).
- **AC-15**: Given filtr nie daje wyników (nie powinno się zdarzyć, ale np. po nocnej przebudowie), When go wybieram, Then widzę
  „Brak wpisów w tej kategorii.” i przycisk „Pokaż wszystkie”.
- **AC-16**: Given JavaScript wyłączony, When otwieram stronę, Then widzę pełną listę bez filtrów (filtry są ukryte do chwili uruchomienia wyspy).
- **AC-17**: Given wiersz wpisu, When go widzę, Then ma: datę (dzień 40 px w JetBrains Mono, pod nim eyebrow miesiąc + dzień tygodnia),
  tag kategorii (zawody: grafit + `brass-light`, tekst „Zawody Steel Valley”; wydarzenie: `tag-bg` + `tag-text`), tytuł, metę
  (zakres dat / opis jak dotąd w `CalendarCard`) i przycisk po prawej (na telefonie pod treścią). Zachowane: odwołane, płatne, wyprzedane (SPEC-003, SPEC-012).

### US-4: Jako klient chcę na telefonie szybko wybrać produkt i przejść do płatności
- **AC-18**: Given Oferta na ekranie ≥ 60rem, When ją otwieram, Then widzę trzy karty: „Wejście jednorazowe” (ceny dzień powszedni / weekend),
  „Karnet” (ciemna karta `gunmetal` z celownikiem; jeśli aktywnych karnetów ilościowych jest kilka — każdy jako wiersz z ceną i przyciskiem),
  „Wejściówki” (tekst + link „Zobacz kalendarz” do `/#kalendarz`). Godziny otwarcia zostają pod spodem (`#godziny`).
- **AC-19**: Given Oferta na ekranie < 60rem, When ją otwieram, Then produkty są listą radio-kart (min. 72 px wysokości, cała karta to etykieta
  `<input type="radio" name="product">`), żadna nie jest zaznaczona, a przyklejony dolny pasek jest ukryty.
- **AC-20**: Given zaznaczam radio-kartę, When wybór się zmienia, Then karta ma tło `accent` (grafit) z mosiężną kropką, a dolny pasek pokazuje
  przycisk „Przejdź do płatności · 120,00 zł” (kwota z produktu, `Intl`), który prowadzi do `orderPath(productId)`
  (niezalogowany — przez logowanie z `?next=`, jak dziś `buyHref`). Zgody i faktura zostają na podsumowaniu (decyzja 2A).
- **AC-21**: Given pasek przyklejony, When przewijam do końca strony, Then nie zasłania ostatniej treści ani stopki: pasek stoi w treści
  zaraz po grupie radio i rezerwuje w niej własną wysokość. Jest przyklejony do dołu ekranu, dopóki lista jest widoczna, a na końcu
  strony leży pod listą, nad godzinami otwarcia i stopką. Uwzględnia `env(safe-area-inset-bottom)`.
- **AC-22**: Given klawiatura, When przechodzę Tabem, Then strzałki zmieniają wybór w grupie radio (natywne zachowanie), focus jest widoczny
  na karcie, a przycisk w pasku jest osiągalny zaraz po grupie.
- **AC-23**: Given oferta się wczytuje / błąd / brak produktów, When patrzę, Then widzę te same komunikaty co dziś (`offer.*`) w nowym wyglądzie.

### US-5: Jako klient chcę na strzelnicy pokazać kod QR jak kartę karnetu
- **AC-24**: Given jestem zalogowany na `/konto/`, When strona się wczyta, Then na górze jest ciemne pasmo (`ink`) z kartą karnetu:
  nazwa uprawnienia, licznik pozostałych wejść, pasek 10 segmentów, „Ważny do <data>”, kod QR na jasnym polu, celownik w rogu karty.
- **AC-25**: Given mam kilka aktywnych uprawnień, When widzę kartę, Then karta pokazuje to, które wygasa najwcześniej (przy remisie — karnet
  ilościowy przed wejściem jednorazowym i wejściówką), a pod licznikiem jest link „+ <n> inne uprawnienia” do listy karnetów niżej.
- **AC-26**: Given karnet ilościowy na N wejść z pozostałymi R, When licznik się renderuje, Then tekst brzmi „Pozostało R z N wejść”,
  a pasek ma 10 segmentów, z których wypełnionych jest `ceil(R / N × 10)` (dla R > 0 co najmniej 1, dla R = 0 zero). Pasek ma `aria-hidden="true"` — informację niesie tekst.
- **AC-27**: Given wejście jednorazowe lub wejściówka, When karta się renderuje, Then zamiast paska jest tekst rodzaju („Wejście jednorazowe — weekend”,
  „Wejściówka: <nazwa wydarzenia>”) i data ważności / dni wydarzenia.
- **AC-28**: Given brak aktywnych uprawnień, When otwieram konto, Then karta pokazuje „Brak aktywnego karnetu”, kod QR (identyfikuje konto,
  potrzebny także przy zakupie na miejscu) i przycisk „Kup karnet” do `/oferta/`.
- **AC-29**: Given karta, When klikam „Pokaż kod na pełnym ekranie”, Then otwiera się obecne okno pełnoekranowe (`data-qr-dialog`) — bez zmian działania.
  > Od SPEC-016 (#244) pod tym przyciskiem Prowadzący z uprawnieniami widzi drugorzędny „Wpisz się do książki”.
- **AC-30**: Given pasmo, When patrzę pod kartą, Then są pozycje-linki „Historia wejść” (`#entries-heading`) i „Płatności i faktury”
  (`#payments-heading`), każda min. 44 px; niżej jasne sekcje: Twoje dane, karnety z historią, płatności, wejścia — układ jak dziś (decyzja 3A).
- **AC-31**: Given profil niekompletny lub nie potwierdzona klauzula, When otwieram konto, Then stany „Uzupełnij dane” / klauzula pokazują się
  jak dziś, na jasnym tle, a ciemne pasmo nie pojawia się, dopóki stan nie jest „ready”.

### US-6: Jako gość chcę przeczytać regulamin strzelnicy przed przyjazdem
- **AC-32**: Given adres `/regulamin-strzelnicy/`, When go otwieram, Then widzę H1 „Regulamin strzelnicy” i treść z `rangeSign.rulesBody`
  (komponent `RangeRulesText`) — ten sam tekst co w książce pobytu, wąska kolumna `44rem`.
- **AC-33**: Given stopka i pasek statusu, When klikam „Regulamin strzelnicy”, Then trafiam na `/regulamin-strzelnicy/`.
- **AC-34**: Given strona jest publiczna, When buduję sitemapę / tytuł, Then tytuł to „Regulamin strzelnicy — Steel Valley”, strona jest indeksowana.

### US-7: Jako gość chcę w stopce znaleźć adres i kontakt
- **AC-35**: Given dowolna strona, When przewijam do stopki, Then widzę: „Steel Valley Long Range” (Archivo), adres „Morawy Wielkie 67, 06-316”,
  e-mail `rkazmierowski@gmail.com` jako link `mailto:` (decyzja 5A), linki: Regulamin strzelnicy, Regulamin sprzedaży, Polityka prywatności,
  Godziny otwarcia, steel-valley.pl — wszystkie podkreślone, min. 44 px.

### US-8: Jako prowadzący chcę, żeby książka pobytu i panel zostały spokojne i czytelne
- **AC-36**: Given panel i `/panel/ksiazka/`, When je otwieram po zmianie, Then układ i zachowanie są te same, zmieniają się tylko kolory (jasne
  powierzchnie), fonty i promienie; brak motywów dekoracyjnych (celownik, poziomice, linijka) i brak ciemnych powierzchni poza stopką.
- **AC-37**: Given testy E2E panelu i książki, When je uruchamiam, Then przechodzą bez zmian selektorów.

### US-9: Dostępność i teren (wszystkie ekrany)
- **AC-38**: Given dowolny element interaktywny, When ma fokus z klawiatury, Then obrys 3 px jest widoczny: na jasnym `text` (#12161A),
  na ciemnym `brass` (#C9A15A); offset 3 px.
- **AC-39**: Given `prefers-reduced-motion: reduce`, When strona się wczytuje, Then nie ma animacji (także przejść filtrów i paska Oferty).
- **AC-40**: Given motywy dekoracyjne (SVG), When czytnik ekranu przechodzi stronę, Then są pominięte (`aria-hidden="true"`, `focusable="false"`), a linijka
  dystansu nie jest czytana (cała `aria-hidden`).
- **AC-41**: Given pola dotyku, When mierzę, Then przyciski i linki menu ≥ 44 px, przyciski główne w hero, Ofercie i pasku ≥ 48 px.
- **AC-42**: Given `backdrop-filter` nieobsługiwany, When przeglądarka renderuje kartę hero / nagłówek, Then tło jest nieprzezroczyste
  (`@supports not (backdrop-filter: …)` → `gunmetal`), tekst zachowuje kontrast AA.

## 5. Model danych

Bez zmian w bazie. Dane dla nowych elementów pochodzą z istniejących źródeł:

| Element | Źródło | Kiedy |
| --- | --- | --- |
| Karta „Najbliższe zawody” | `competitions` (opublikowane) + harmonogram, `loadPublicData()` | przy budowaniu (nocna przebudowa usuwa minione — ADR-0003) |
| Liczba wpisów w miesiącu | ten sam zbiór co kalendarz (`upcomingByMonth`) — liczy wpisy miesiąca bieżącego w Europe/Warsaw, łącznie z dzisiejszymi | przy budowaniu |
| „Dziś” w pasku statusu | `opening_hours`, `opening_hours_exceptions`, `rpc/range_blocked_between` (SPEC-012 US-7) | w przeglądarce (jak `#godziny` w Ofercie) |
| Karta karnetu | `user_passes`, `pass_usages`, `products` (RLS — tylko własne) | w przeglądarce (jak dziś `/konto/`) |
| Regulamin strzelnicy | i18n `rangeSign.rulesBody` | statycznie |

## 6. Interfejs użytkownika

Kolejność pracy: tokeny i `DESIGN.md` → komponenty → strony. Wszystko na tokenach; motywy dekoracyjne to jedyne inline SVG z kolorami
z `currentColor` / zmiennych CSS.

### 6.1 Kolory (tokeny)

Istniejące nazwy tokenów zostają (mniej zmian w komponentach); dochodzą nowe. Stare wartości → nowe:

| Token CSS | Wartość | Zastosowanie |
| --- | --- | --- |
| `--color-bg` | `#eef1f4` | tło stron roboczych |
| `--color-surface` | `#ffffff` | karty, pola, dialogi |
| `--color-surface-alt` | `#e3e8ec` | tagi (`tag-bg`), hover przycisku, aktywna pozycja menu |
| `--color-border` | `#d5dbe1` | linie kart i tabel |
| `--color-border-strong` | `#c6ced6` | linie między wierszami kalendarza, obrys radio-karty (dekoracyjny; pole ma też tekst) |
| `--color-text` | `#12161a` | tekst, nagłówki, focus na jasnym |
| `--color-text-muted` | `#56606b` | opisy, podpowiedzi; obramowanie pól (≥ 3:1) |
| `--color-tag-text` | `#3e4a56` | tekst tagu na `surface-alt` |
| `--color-accent` | `#12161a` | przycisk główny na jasnym, wybrana radio-karta, linki na jasnym (podkreślone) |
| `--color-accent-hover` | `#2c343d` | hover przycisku głównego |
| `--color-on-accent` | `#ffffff` | tekst na `accent` / `accent-hover` |
| `--color-dark` | `#0e1114` | `ink`: hero, stopka, pasmo konta |
| `--color-gunmetal` | `#171b20` | pasek statusu, ciemne karty (Karnet w Ofercie, karta karnetu) |
| `--color-line-dark` | `#2c343d` | linie na ciemnym, poziomice terenu (`#2a323b` → używamy tej samej wartości `#2c343d`, jeden token) |
| `--color-line-dark-strong` | `#3a434d` | obrys przycisku drugorzędnego na ciemnym (dekoracyjny — przycisk identyfikuje tekst) |
| `--color-on-dark` | `#e9ecef` | tekst na ciemnym |
| `--color-on-dark-muted` | `#aeb6bf` | opisy na ciemnym |
| `--color-on-dark-label` | `#8a949d` | etykiety / eyebrow na ciemnym |
| `--color-highlight` | `#c9a15a` | `brass`: przycisk główny na ciemnym (tekst `dark`), tekst/eyebrow/linie na ciemnym, celownik, focus na ciemnym |
| `--color-brass-text` | `#8a6420` | mosiądz jako tekst na jasnym (eyebrow; numer sekcji usunięty w SPEC-017) |
| `--color-brass-light` | `#e9c77f` | ceny na ciemnym, tekst tagu „Zawody Steel Valley” |
| `--color-signal` | `#e0482e` | tylko kropka w środku celownika — nigdy tekst |
| `--color-open` | `#6fcf97` | tylko kropka „otwarte” w pasku statusu, zawsze z tekstem obok |
| `--color-danger` | `#a3281f` | błędy (bez zmian) |
| `--color-header-bg` | `color-mix(in srgb, var(--color-bg) 94%, transparent)` | jasny nagłówek (bez zmian) |
| `--color-header-bg-dark` | `color-mix(in srgb, var(--color-dark) 70%, transparent)` | ciemny nagłówek na hero |
| `--color-glass-dark` | `color-mix(in srgb, var(--color-gunmetal) 72%, transparent)` | karta „Najbliższe zawody” w hero |

Zasada zmieniona względem dotychczasowego `DESIGN.md`: **mosiądz może być tekstem** — `brass` i `brass-light` tylko na ciemnym,
`brass-text` tylko na jasnym. Kolory `signal` i `open` nigdy jako tekst ani jedyny nośnik informacji.

### 6.2 Typografia

| Token | Wartość |
| --- | --- |
| `--font-heading` | `"Archivo", "Inter", system-ui, …` + `font-stretch: 118%` (oś `wdth`; fallback bez osi wygląda poprawnie) |
| `--font-body` | `"Inter", system-ui, …` |
| `--font-mono` | `"JetBrains Mono", ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace` |
| `--font-weight-regular` / `-medium` / `-strong` / `-bold` | 400 / 500 / 600 / 700 (700 tylko nagłówki Archivo) |
| `--text-display` | `clamp(2.75rem, 1.6rem + 5.2vw, 5.75rem)` (44 → 92 px) — tylko H1 strony głównej |
| `--text-h1` | `clamp(2.125rem, 1.6rem + 2.6vw, 3.75rem)` (bez zmian — H1 pozostałych stron) |
| `--text-h2-display` | `clamp(2.125rem, 1.5rem + 3vw, 3.5rem)` (34 → 56 px) — H2 sekcji strony głównej i Oferty |
| `--text-h2`, `--text-h3`, `--text-lg`, `--text-base`, `--text-sm` | bez zmian |
| `--text-eyebrow` | `0.75rem` (12 px; 11 px na telefonie przez `clamp(0.6875rem, …, 0.75rem)`) |
| `--leading-display` | `1.0` (H1/H2 display); `--leading-tight` 1.15 dla reszty nagłówków |
| `--tracking-display` | `-0.02em`; `--tracking-wide` → `0.16em` (eyebrow) |

- Nagłówki (`h1`–`h3`): Archivo 700, `font-stretch: 118%`, `--tracking-display`, `text-wrap: balance`.
- JetBrains Mono (400/500) + `font-variant-numeric: tabular-nums`: daty, godziny, ceny, numery zamówień, liczniki, eyebrow.
- Fonty (§2, ADR-0011): `archivo-variable.woff2` (wght 400–700, wdth 100–125, podzbiór latin + latin-ext), `inter-500.woff2`
  (nowy, obok istniejących 400/600), `jetbrains-mono-400.woff2`, `jetbrains-mono-500.woff2`. Preload: Inter 400 i Archivo.
  Licencje OFL obok plików (`OFL-Archivo.txt`, `OFL-JetBrainsMono.txt`). `inter-display-600.woff2` usuwamy.

### 6.3 Kształty, odstępy, głębia

| Token | Było | Jest | Gdzie |
| --- | --- | --- | --- |
| `--radius-sm` | 4px | 6px | tagi |
| `--radius-md` | 8px | 10px | przyciski, pola, pozycje menu |
| `--radius-lg` | 16px | 20px | karty, dialogi |
| `--radius-pill` | 999px | 999px | filtry kategorii |
| `--tap-target` | 44px | 44px | minimum |
| `--tap-target-lg` | — | 48px | przyciski główne hero, Oferty, paska (do 54 px przez `padding`) |

Odstępy bez zmian (skala 4 px). Bez cieni; głębia z koloru powierzchni i linii. Wyjątki: nagłówek (jak dziś `backdrop-filter`) i karta
„Najbliższe zawody” (`--color-glass-dark` + `backdrop-filter: blur(10px)`).

### 6.4 Pary kontrastu (asercje w `tokens.test.ts`)

Tekst ≥ 4,5:1 (zmierzone): `text`/`bg` 16,0 · `text`/`surface` 18,2 · `text`/`surface-alt` 14,7 · `text-muted`/`bg` 5,65 · `text-muted`/`surface` 6,40 ·
`text-muted`/`surface-alt` 5,19 · `tag-text`/`surface-alt` 7,34 · `brass-text`/`bg` 4,72 · `brass-text`/`surface` 5,35 · `on-accent`/`accent` 18,2 ·
`on-accent`/`accent-hover` 12,6 · `on-dark`/`dark` 16,0 · `on-dark`/`gunmetal` 14,6 · `on-dark-muted`/`dark` 9,24 · `on-dark-muted`/`gunmetal` 8,44 ·
`on-dark-label`/`dark` 6,14 · `on-dark-label`/`gunmetal` 5,60 · `highlight`/`dark` 7,87 · `highlight`/`gunmetal` 7,19 · `dark`/`highlight` 7,87 ·
`brass-light`/`gunmetal` 10,7 · `dark`/`brass-light` (hover przycisku na ciemnym) ≥ 4,5 · `brass-light`/`accent` 11,2 · `danger`/`bg` 6,43 · `danger`/`surface` 7,29.

Nietekstowe ≥ 3:1: `open`/`gunmetal` 9,10 · `signal`/`dark` 4,63 · `signal`/`gunmetal` 4,23 · `text-muted`/`surface` (obramowanie pola) 6,40 ·
`highlight`/`dark` (focus na ciemnym) 7,87.

Dekoracyjne (bez wymogu, opisane w `DESIGN.md`): `line-dark-strong`/`dark` 1,88 (obrys przycisku — przycisk identyfikuje tekst `on-dark`),
`border-strong`/`surface` 1,59 (linie wierszy).

### 6.5 Komponenty bazowe (`base.css`)

Wzorce przeniesione z referencji awesome-design-md (tylko układ/zachowanie, bez identyfikacji marek): **Linear** (ciemne powierzchnie
budowane kolorem i linią zamiast cienia, pigułki filtrów), **Stripe** (radio-karty wyboru planu, przyklejony pasek akcji na telefonie).

| Klasa | Jasne tło | Ciemne tło (`.on-dark` na kontenerze) |
| --- | --- | --- |
| `.button` | `surface`, tekst `text`, linia `text-muted`, hover `surface-alt` | przezroczyste, tekst `on-dark`, linia `line-dark-strong`, hover linia `highlight` |
| `.button.button-primary` | `accent` (grafit), tekst `on-accent`, hover `accent-hover` | `highlight` (mosiądz), tekst `dark`, hover `brass-light` |
| `.card` | `surface`, linia `border`, `radius-lg` | `.card-dark`: `gunmetal`, linia `line-dark` |
| `.tag` | `surface-alt` + `tag-text`, `radius-sm`, Inter 600 `text-sm` | `.tag-brand`: `accent` + `brass-light` |
| `.chip` (nowy, filtr) | `<button aria-pressed>`, `radius-pill`, linia `border-strong`, wybrany: `accent` + `on-accent` | — |
| `.input` | jak dziś, nowe promienie | — (formularzy na ciemnym nie ma) |
| `.radio-card` (nowy) | `<label>` z `<input type="radio">` w środku, min. 72 px, linia `border-strong`; `:has(:checked)` → `accent`, tekst `on-accent`, kropka `highlight` | — |
| `.sticky-bar` (nowy) | `position: sticky; bottom: 0`, `surface`, linia u góry `border`, padding + `safe-area-inset-bottom` | — |
| `.eyebrow` | Mono, wersaliki, `--tracking-wide`, kolor `brass-text` | kolor `on-dark-label` lub `highlight` |
| ~~`.section-number`~~ (usunięty w SPEC-017, #252) | — | — |
| `.reticle` (nowy, komponent `Reticle.astro`) | — | inline SVG: krzyż + 2 okręgi, linie `highlight` krycie 0.3, kropka `signal`; `aria-hidden` |

### 6.6 Nagłówek i stopka

- `SiteHeader` dostaje prop `variant: 'light' | 'dark'` (domyślnie `light`). `BaseLayout` przekazuje `dark` tylko na `/`.
  - `dark`: tło `--color-header-bg-dark` + `backdrop-filter`, leży na hero (hero ma `padding-top` = wysokość nagłówka), znak w wariancie na ciemne tło,
    tekst `on-dark`, „Moje konto” / „Zaloguj się” jako `.button` obrysowany na ciemnym; aktywna pozycja: linia `highlight` pod spodem.
  - `light`: jak dziś, nowe tokeny.
- `SiteFooter`: tło `dark`, „Steel Valley Long Range” w Archivo 700 (`--text-h3`), adres, e-mail (`mailto:`), linki z AC-35 podkreślone,
  copyright w `on-dark-label`. Na telefonie jedna kolumna; od 48rem dwie (marka + adres | linki).

### 6.7 Strona główna

Telefon (320 px), od góry:

1. **Hero** (`dark`, poziomice terenu w tle — SVG `aria-hidden`, linie `line-dark`, ucięte do hero):
   - eyebrow „Morawy Wielkie · strzelnica długodystansowa” (`highlight`),
   - H1 (`--text-display`) „Precyzja, która zaczyna się ” + `<span class="brass">daleko stąd.</span>`,
   - lead (`on-dark-muted`, `--text-lg`, maks. 34rem): „Strzelnica długodystansowa w Morawach Wielkich. Sprawdź kalendarz zawodów i wydarzeń,
     kup karnet albo wejście i pokaż kod QR przy stanowisku.” (decyzja 4A),
   - `.button-row`: „Zobacz kalendarz →” (primary, mosiądz, `href="#kalendarz"`), „Kup karnet” (`.button` na ciemnym, `/oferta/`),
   - karta „Najbliższe zawody” (od 60rem po prawej, 2 kolumny `1.3fr 1fr`): eyebrow „Najbliższe zawody”, celownik w rogu, nazwa (Archivo `--text-h3`),
     tag dyscypliny, siatka `<dl>` „Data” / „Start” (etykiety `on-dark-label` Mono, wartości Mono `on-dark`), przycisk primary „Szczegóły zawodów →”.
     Pusty stan — AC-9.
2. **Linijka dystansu** (pod hero, na `dark`, `aria-hidden`): podziałki co 100 m, opisy „0 m”, „200 m” … „1000 m” w Mono `on-dark-label`, ostatni w `highlight`.
   Na < 30rem tylko 0, 500, 1000 m.
3. **Pasek statusu** (`gunmetal`, `<section aria-label="Informacje o strzelnicy">`, `<dl>` w 1 kolumnie na telefonie, 4 od 48rem):
   - „Dziś” — `● Otwarte · 9:00–18:00` (kropka `open` + tekst), „Zamknięte”, „Zamknięte — <nazwa zawodów/wydarzenia blokującego>” (link),
     wyjątek z notatką → godziny wyjątku; w trakcie wczytywania „Wczytywanie godzin…”; błąd → AC-11. Logika z `opening-hours.ts` (bez nowej logiki dat).
   - „Adres” — „Morawy Wielkie 67, 06-316”.
   - „W tym miesiącu” — „<n> wydarzeń” (odmiana przez `Intl.PluralRules`: 1 wpis / 2–4 wpisy / 5+ wpisów → teksty „1 wydarzenie”, „3 wydarzenia”, „5 wydarzeń”; 0 → „Brak wydarzeń”).
   - „Regulamin” — link „Regulamin strzelnicy” (linki na ciemnym: `on-dark`, podkreślone, hover grubsze podkreślenie).
4. **Kalendarz** (`bg`, `id="kalendarz"`): `.section-number` „01 — Kalendarz strzelnicy”, H2 „Kalendarz” (`--text-h2-display`), filtry-pigułki (AC-13…16;
   na telefonie przewijane poziomo w swoim kontenerze z `scroll-snap`, bez przewijania strony), miesiące jako H3 z nazwą miesiąca,
   wpisy jako wiersze w jednej białej `.card` na miesiąc, oddzielone linią `border-strong` (AC-17). Pusty kalendarz — `home.empty` jak dziś.
   > Od SPEC-017 (#252) bez `.section-number` — H2 „Kalendarz” jest pierwszym elementem sekcji.

Desktop (≥ 60rem): hero dwie kolumny, linijka na całą szerokość kontenera, pasek statusu 4 kolumny, wiersze kalendarza: data | treść | przycisk.

Teksty nowe (klucze w `pl.ts`, sekcja `home`): `eyebrow`, `titleLead`, `titleAccent`, `lead`, `ctaCalendar`, `ctaPass`, `nextTitle`, `nextDate`, `nextStart`,
`nextCta`, `nextEmpty`, `statusLabel`, `statusToday`, `statusOpen`, `statusClosed`, `statusLoading`, `statusAddress`, `statusMonth`, `statusMonthCount` (pl. formy),
`statusRules`, `sectionNumber` (usunięty w SPEC-017), `filtersLabel` („Filtruj według kategorii”), `filterAll`, `filterResult`, `filterEmpty`, `filterReset`.

### 6.8 Regulamin strzelnicy (`/regulamin-strzelnicy/`)

`BaseLayout` (jasny nagłówek), `.container` wąski, H1 „Regulamin strzelnicy”, `RangeRulesText` (nagłówki rozdziałów jako `h2` zamiast `h4` na tej stronie
— prop `headingLevel`, domyślnie 4 dla książki). Bez motywów dekoracyjnych. Link w stopce i pasku statusu.

### 6.9 Oferta

- **Desktop (≥ 60rem)**: H2 display (od SPEC-017 bez `.section-number` „02 — Oferta”), trzy karty w siatce 3 kolumn:
  1. „Wejście jednorazowe” — `.card`, ceny dzień powszedni / weekend (Mono, `text`), przyciski „Kup wejście” do `buyHref`.
  2. „Karnet” — `.card-dark` z `Reticle` w rogu, ceny `brass-light` Mono, przycisk primary (mosiądz) „Kup karnet”.
  3. „Wejściówki” — `.card`, tekst „Wejściówki na płatne wydarzenia kupisz przy wydarzeniu w kalendarzu.” + `.button` „Zobacz kalendarz” (`/#kalendarz`).
- **Telefon (< 60rem)**: `fieldset` z `legend` „Wybierz produkt” i `.radio-card` dla każdego produktu (nazwa, opis 1 linia, cena Mono po prawej);
  `.sticky-bar` z AC-20…22, umieszczony w DOM bezpośrednio po `fieldset` (AC-21, AC-22). Wejściówki — zwykły link pod listą.
- Godziny otwarcia (`#godziny`) i reszta strony bez zmian treści.

### 6.10 Moje konto

- Pasmo `dark` na pełną szerokość (wychodzi poza `.auth`) z kontenerem 30rem: H1 „Moje konto” (`on-dark`), karta karnetu (`.card-dark` + gradient
  `linear-gradient(135deg, var(--color-gunmetal), var(--color-dark))` — jedyny gradient w aplikacji), `Reticle` w rogu, licznik (Mono `--text-h2`),
  `.pass-meter` (10 segmentów, `highlight` / `line-dark`), „Ważny do 12.03.2027” (Mono), pole QR `surface` z `radius-md` i paddingiem `--space-4`
  (kod QR zawsze czarny na białym — czytniki), pod kartą `.button-primary` (mosiądz) „Pokaż kod na pełnym ekranie”, lista linków z AC-30.
- „Drukuj” i „Obróć” z obecnego bloku QR przechodzą do okna pełnoekranowego (bez zmian działania).
- Niżej jasne sekcje jak dziś. Stany: wczytywanie („Wczytywanie konta…”, karta-szkielet w pasmie bez animacji przy reduced motion), błąd (`account.loadError`).

### 6.11 Panel i książka pobytu

Tylko podmiana tokenów i fontów (wynika z §6.1–6.3 automatycznie). Implementator sprawdza zrzutami ekranu, że nic się nie rozjechało
(szczególnie tabele z Mono w liczbach i szersze nagłówki Archivo w menu panelu — menu używa Inter, nie Archivo).

## 7. Przypadki brzegowe

- Znak na ciemnym tle: ~~ten sam plik co na jasnym (§2)~~ — zmienione przez SPEC-015: osobny plik `…-ciemne-tlo.svg`; nie zmieniamy kolorów znaku filtrem CSS.
- Archivo bez osi `wdth` w przeglądarce / font się nie wczytał: nagłówki w Inter 600, układ nie może się rozpaść (H1 z `overflow-wrap: anywhere` dla długich słów na 320 px).
- Długa nazwa zawodów w karcie hero: maks. 3 linie (`line-clamp`); pełną nazwę zobaczy się po przejściu „Szczegóły zawodów →”.
- Zawody wielodniowe trwające dziś: to „najbliższe” zawody (wpis „dziś” widoczny cały dzień, jak w kalendarzu).
- Dzień blokady karnetów (`blocks_passes`) a status „Dziś”: strzelnica może być otwarta dla zawodów — pasek pokazuje godziny otwarcia i nazwę zawodów jako link (tak jak lista blokad w `#godziny`).
- Karnet z R > N (po cofnięciu zużycia nie powinno się zdarzyć): licznik obcina wypełnienie do 10 segmentów.
- Bardzo mały ekran z dużym powiększeniem tekstu (200 %): przyklejony pasek Oferty nie może zająć > 30 % wysokości — wtedy (media `max-height: 30rem`) pasek przestaje być przyklejony.
- Drukowanie (`@media print`): ciemne powierzchnie drukują się jako białe z czarnym tekstem (dotyczy zwłaszcza konta i stopki).

## 8. Integracje

Brak nowych. Fonty wyłącznie lokalnie (bez Google Fonts).

## 9. RODO

Bez nowych danych osobowych. Stopka pokazuje e-mail `rkazmierowski@gmail.com`, już publiczny w polityce prywatności i regulaminie sprzedaży (decyzja 5A).
Karta karnetu pokazuje tylko dane właściciela konta (RLS jak dziś).

## 10. Decyzje i pytania

| Pytanie | Decyzja właściciela | Data |
| --- | --- | --- |
| 1. Karta „Najbliższe zawody” bez zapisów | A — najbliższe opublikowane zawody, Data/Start, „Szczegóły zawodów →”, bez „Miejsc” i „Zapisy otwarte” | 2026-12-11 |
| 2. Pasek „Zapłać” w Ofercie na telefonie | A — „Przejdź do płatności · <kwota>” → obecne podsumowanie; zgody bez zmian | 2026-12-11 |
| 3. Moje konto ciemne czy jasne | A — ciemne pasmo na górze, jasne sekcje niżej | 2026-12-11 |
| 4. Lead w hero | A — tekst zaproponowany przez agenta (§6.7) | 2026-12-11 |
| 5. Adres i e-mail w stopce | A — „Morawy Wielkie 67, 06-316”, rkazmierowski@gmail.com | 2026-12-11 |
| 6. Link „Regulamin strzelnicy” | A — nowa publiczna strona `/regulamin-strzelnicy/` | 2026-12-11 |

Pytania otwarte: brak.

## 11. Zadania (kolejność realizacji)

1. #223 — Tokeny, fonty, `DESIGN.md`, testy (AC-1…AC-5, §6.1–6.4).
2. #224 — Publiczna strona `/regulamin-strzelnicy/` (AC-32…AC-34).
3. #225 — Komponenty bazowe, `SiteHeader` (2 warianty), `SiteFooter`, `Reticle` (§6.5–6.6, AC-35, AC-38, AC-41, AC-42).
4. #226 — Strona główna: hero, karta „Najbliższe zawody”, linijka, pasek statusu (AC-6…AC-12, AC-39, AC-40).
5. #227 — Kalendarz: wiersze wpisów i filtry kategorii (AC-13…AC-17).
6. #228 — Oferta — desktop i telefon (AC-18…AC-23).
7. #229 — Moje konto — pasmo z kartą karnetu (AC-24…AC-31).
8. #230 — Audyt `web-design-guidelines` całości, panel i książka (AC-36, AC-37) + poprawki.

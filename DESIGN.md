---
version: alpha
name: SV-Competitions
description: Wygląd aplikacji Steel Valley Long Range (events.steel-valley.pl) w kierunku „Gunmetal & Brass” (SPEC-014, ADR-0011). Dwa tryby powierzchni — ciemny grafit z mosiądzem w częściach wizerunkowych (hero, pasek statusu, wyróżnione karty, pasmo konta, stopka) i jasna stal w częściach roboczych (formularze, Oferta, konto, panel, książka pobytu). Rzeczowy, techniczny charakter strzelnicy długodystansowej; projektowany najpierw na telefon (320 px), używany w terenie — w słońcu i w rękawiczkach.

colors:
  bg: "#eef1f4"
  surface: "#ffffff"
  surface-alt: "#e3e8ec"
  border: "#d5dbe1"
  border-strong: "#c6ced6"
  text: "#12161a"
  text-muted: "#56606b"
  tag-text: "#3e4a56"
  accent: "#12161a"
  accent-hover: "#2c343d"
  on-accent: "#ffffff"
  brass-text: "#8a6420"
  danger: "#a3281f"
  dark: "#0e1114"
  gunmetal: "#171b20"
  line-dark: "#2c343d"
  line-dark-strong: "#3a434d"
  on-dark: "#e9ecef"
  on-dark-muted: "#aeb6bf"
  on-dark-label: "#8a949d"
  highlight: "#c9a15a"
  brass-light: "#e9c77f"
  signal: "#e0482e"
  open: "#6fcf97"

typography:
  display:
    fontFamily: Archivo, Inter, system-ui, sans-serif
    fontSize: clamp(2.75rem, 1.6rem + 5.2vw, 5.75rem)
    fontWeight: 700
    fontStretch: 118%
    lineHeight: 1
    letterSpacing: -0.02em
  h1:
    fontFamily: Archivo, Inter, system-ui, sans-serif
    fontSize: clamp(2.125rem, 1.6rem + 2.6vw, 3.75rem)
    fontWeight: 700
    fontStretch: 118%
    lineHeight: 1.15
    letterSpacing: -0.02em
  h2-display:
    fontFamily: Archivo, Inter, system-ui, sans-serif
    fontSize: clamp(2.125rem, 1.5rem + 3vw, 3.5rem)
    fontWeight: 700
    fontStretch: 118%
    lineHeight: 1
    letterSpacing: -0.02em
  h2:
    fontFamily: Archivo, Inter, system-ui, sans-serif
    fontSize: clamp(1.625rem, 1.35rem + 1.3vw, 2.375rem)
    fontWeight: 700
    fontStretch: 118%
    lineHeight: 1.15
    letterSpacing: -0.02em
  h3:
    fontFamily: Archivo, Inter, system-ui, sans-serif
    fontSize: clamp(1.25rem, 1.15rem + 0.5vw, 1.5rem)
    fontWeight: 700
    fontStretch: 118%
    lineHeight: 1.15
    letterSpacing: -0.02em
  lead:
    fontFamily: Inter, system-ui, sans-serif
    fontSize: clamp(1.0625rem, 1rem + 0.35vw, 1.25rem)
    fontWeight: 400
    lineHeight: 1.6
  body:
    fontFamily: Inter, system-ui, sans-serif
    fontSize: 1rem
    fontWeight: 400
    lineHeight: 1.6
  body-sm:
    fontFamily: Inter, system-ui, sans-serif
    fontSize: 0.875rem
    fontWeight: 400
    lineHeight: 1.6
  label:
    fontFamily: Inter, system-ui, sans-serif
    fontSize: 0.875rem
    fontWeight: 600
  mono:
    fontFamily: JetBrains Mono, ui-monospace, monospace
    fontSize: 1rem
    fontWeight: 400
    fontFeature: tabular-nums
  date-day:
    fontFamily: JetBrains Mono, ui-monospace, monospace
    fontSize: 2.5rem
    fontWeight: 500
    lineHeight: 1
    fontFeature: tabular-nums
  eyebrow:
    fontFamily: JetBrains Mono, ui-monospace, monospace
    fontSize: clamp(0.6875rem, 0.65rem + 0.2vw, 0.75rem)
    fontWeight: 500
    letterSpacing: 0.16em
    textTransform: uppercase

rounded:
  sm: 6px
  md: 10px
  lg: 20px
  pill: 999px

spacing:
  "1": 0.25rem
  "2": 0.5rem
  "3": 0.75rem
  "4": 1rem
  "5": 1.5rem
  "6": 2rem
  "7": 3rem
  "8": 4rem
  section: clamp(3.5rem, 2.5rem + 5vw, 7rem)
  tap-target: 44px
  tap-target-lg: 48px

components:
  button:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    borderColor: "{colors.text-muted}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    minHeight: "{spacing.tap-target}"
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    minHeight: "{spacing.tap-target}"
  button-on-dark:
    textColor: "{colors.on-dark}"
    borderColor: "{colors.line-dark-strong}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    minHeight: "{spacing.tap-target}"
  button-primary-on-dark:
    backgroundColor: "{colors.highlight}"
    textColor: "{colors.dark}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    minHeight: "{spacing.tap-target-lg}"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    borderColor: "{colors.text-muted}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    minHeight: "{spacing.tap-target}"
  card:
    backgroundColor: "{colors.surface}"
    borderColor: "{colors.border}"
    rounded: "{rounded.lg}"
    padding: "{spacing.4}"
  card-dark:
    backgroundColor: "{colors.gunmetal}"
    borderColor: "{colors.line-dark}"
    textColor: "{colors.on-dark}"
    rounded: "{rounded.lg}"
    padding: "{spacing.4}"
  tag:
    backgroundColor: "{colors.surface-alt}"
    textColor: "{colors.tag-text}"
    typography: "{typography.label}"
    rounded: "{rounded.sm}"
  tag-brand:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.brass-light}"
    typography: "{typography.label}"
    rounded: "{rounded.sm}"
  chip:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    borderColor: "{colors.border-strong}"
    rounded: "{rounded.pill}"
    minHeight: "{spacing.tap-target}"
  chip-pressed:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
    rounded: "{rounded.pill}"
  radio-card:
    backgroundColor: "{colors.surface}"
    borderColor: "{colors.border-strong}"
    rounded: "{rounded.lg}"
    minHeight: 72px
  radio-card-checked:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
    dotColor: "{colors.highlight}"
  sticky-bar:
    backgroundColor: "{colors.surface}"
    borderColor: "{colors.border}"
  eyebrow:
    textColor: "{colors.brass-text}"
    typography: "{typography.eyebrow}"
  calendar-row:
    backgroundColor: "{colors.surface}"
    borderColor: "{colors.border-strong}"
    dayTypography: "{typography.date-day}"
    padding: "{spacing.4}"
  site-header:
    backgroundColor: "{colors.bg}"
    borderColor: "{colors.border}"
    height: 4rem
  site-header-dark:
    backgroundColor: "{colors.dark}"
    textColor: "{colors.on-dark}"
    height: 4rem
  site-footer:
    backgroundColor: "{colors.dark}"
    textColor: "{colors.on-dark}"
  pass-card:
    borderColor: "{colors.line-dark}"
    textColor: "{colors.on-dark}"
    rounded: "{rounded.lg}"
    padding: "{spacing.5}"
  pass-meter:
    fillColor: "{colors.highlight}"
    emptyColor: "{colors.line-dark}"
    rounded: "{rounded.sm}"
    height: "{spacing.2}"
---

# DESIGN.md — SV Competitions

> Źródło prawdy dla WYGLĄDU aplikacji. Format: DESIGN.md (Google Stitch / [awesome-design-md](https://github.com/VoltAgent/awesome-design-md)).
> Wartości tokenów muszą być identyczne z `web/src/styles/tokens.css` — pilnuje tego test `web/src/styles/design-md.test.ts`.
> Zmiana wyglądu = zmiana tutaj i w `tokens.css` w tym samym PR. Jak z tego korzystać: skill `.claude/skills/awesome-design/`.
> Kierunek wizualny: SPEC-014 „Gunmetal & Brass”, ADR-0011.

## Overview

Aplikacja strzelnicy Steel Valley Long Range: kalendarz wydarzeń, strony zawodów, Oferta (karnety, wejścia, wejściówki), konto klienta z kodem QR, elektroniczna książka pobytu i panel obsługi.

Charakter: marka strzelnicy długodystansowej — ciemny grafit, mosiądz, precyzyjna typografia i liczby jak na lunecie — ale części robocze zostają jasne, spokojne i czytelne w słońcu.

Kontekst użycia, który decyduje o wszystkim:
- **Telefon najpierw.** Klienci kupują i pokazują kod QR na telefonie; prowadzący obsługuje książkę pobytu na telefonie lub tablecie przy stanowisku. Projektujemy od 320 px.
- **Teren.** Słońce, rękawiczki, pośpiech: duże pola dotyku (min. 44 px, przyciski główne 48 px), wysoki kontrast, brak treści zależnych od hovera.
- **Właściciel na telefonie.** Panel też musi działać na małym ekranie.

**Cechy kluczowe:**
- **Dwa tryby powierzchni**, wynikające z miejsca, nie z ustawień systemu (`prefers-color-scheme` nie jest obsługiwany):
  - **ciemny** — `{colors.dark}` (ink) i `{colors.gunmetal}` — tylko części wizerunkowe: hero i nagłówek strony głównej, pasek statusu, wyróżnione karty Oferty, pasmo konta z kartą karnetu, stopka;
  - **jasny** — `{colors.bg}` + białe karty `{colors.surface}` — wszystko inne, w tym formularze, panel i książka pobytu.
- Przycisk główny: grafit `{colors.accent}` na jasnym, mosiądz `{colors.highlight}` na ciemnym. Najwyżej jeden na sekcję.
- **Mosiądz może być tekstem** — ale tylko w odcieniu sprawdzonym dla danego tła (patrz „Colors”).
- Bez cieni; głębię daje kolor powierzchni i linia.
- Fonty: Archivo 700 (nagłówki, szerokie), Inter (tekst), JetBrains Mono (liczby, daty, ceny, etykiety).

## Colors

### Powierzchnie jasne
- `{colors.bg}` — tło stron roboczych (jasna stal).
- `{colors.surface}` — karty, pola formularzy, okna dialogowe.
- `{colors.surface-alt}` — tło tagów, hover przycisku, aktywna pozycja menu.
- `{colors.border}` — linie kart i tabel. `{colors.border-strong}` — linie między wierszami kalendarza, obrys radio-karty (dekoracyjne).

### Tekst i akcja na jasnym
- `{colors.text}` — tekst główny, nagłówki, obrys focus.
- `{colors.text-muted}` — opisy, podpowiedzi, stany puste; także obramowanie pól formularza (≥ 3:1).
- `{colors.tag-text}` — tekst tagu na `{colors.surface-alt}`.
- `{colors.accent}` / `{colors.accent-hover}` — przycisk główny, wybrana pigułka i radio-karta; linki mają kolor `{colors.accent}` i są **zawsze podkreślone** (kolor jak tekst, więc podkreślenie jest nośnikiem informacji).
- `{colors.on-accent}` — tekst na `{colors.accent}` / `{colors.accent-hover}`.
- `{colors.brass-text}` — mosiądz jako tekst **tylko na jasnym**: eyebrow.
- `{colors.danger}` — błędy walidacji (tekst pogrubiony + obramowanie pola z `aria-invalid="true"`).

### Powierzchnie i tekst na ciemnym
- `{colors.dark}` (ink) — hero, stopka, pasmo konta. `{colors.gunmetal}` — pasek statusu, ciemne karty.
- `{colors.line-dark}` — linie na ciemnym i poziomice terenu. `{colors.line-dark-strong}` — obrys przycisku drugorzędnego na ciemnym (dekoracyjny: przycisk identyfikuje tekst).
- `{colors.on-dark}` — tekst; `{colors.on-dark-muted}` — opisy; `{colors.on-dark-label}` — etykiety, eyebrow, copyright.
- `{colors.highlight}` (brass) — przycisk główny na ciemnym (tekst `{colors.dark}`), tekst/eyebrow/linie na ciemnym, celownik, obrys focus na ciemnym.
- `{colors.brass-light}` — ceny na ciemnym, tekst tagu „Zawody Steel Valley”, hover przycisku mosiężnego.

### Kolory sygnałowe (nigdy tekst)
- `{colors.signal}` — wyłącznie kropka w środku celownika.
- `{colors.open}` — wyłącznie kropka „otwarte” w pasku statusu, zawsze z tekstem obok (kolor nie jest jedynym nośnikiem informacji).

### Półprzezroczyste (w `tokens.css`, liczone z powyższych przez `color-mix`)
- `--color-header-bg` — jasny nagłówek (`bg` 94 %); `--color-header-bg-dark` — ciemny nagłówek na hero (`dark` 70 %).
- `--color-glass-dark` — karta „Najbliższe zawody” w hero (`gunmetal` 72 % + `backdrop-filter: blur(10px)`).
- `--color-backdrop` — `::backdrop` okien dialogowych (`dark` 50 %).
- Gdy `backdrop-filter` nie działa (`@supports not`), tło jest nieprzezroczyste `{colors.gunmetal}`.

### Kontrast
Każda para tekst/tło spełnia WCAG AA (4,5:1), elementy nietekstowe (kropki statusu, obramowania pól, focus) — 3:1. Pary są asercjami w `web/src/styles/tokens.test.ts` (SPEC-014 §6.4); nowa para kolorów = nowa asercja.
Wyjątki dekoracyjne bez wymogu: `{colors.line-dark-strong}` na `{colors.dark}` (obrys przycisku z tekstem `on-dark`), `{colors.border-strong}` na `{colors.surface}` (linie wierszy).
Kolory surowe (`#rrggbb`, `rgb(`) istnieją wyłącznie w `tokens.css` (i w plikach SVG znaku w `web/src/assets/logo/`) — pilnuje test `web/src/styles/no-raw-colors.test.ts`.

## Typography

- Fonty self-hosted w `web/public/fonts/` (podzbiór latin + latin-ext, WOFF2, `font-display: swap`, licencje OFL obok plików). Żadnych zewnętrznych domen.
  - **Archivo** (zmienny, osie `wght` 400–700 i `wdth` 100–125) — nagłówki `h1`–`h3`: waga 700, `font-stretch: 118%`, światło -0.02em, `text-wrap: balance`. Preload.
  - **Inter** 400 / 500 / 600 — tekst, etykiety, przyciski, menu (menu panelu też Inter, nie Archivo). Preload tylko 400.
  - **JetBrains Mono** 400 / 500 + `font-variant-numeric: tabular-nums` — daty, godziny, ceny, numery zamówień, liczniki, eyebrow; dzień w wierszu kalendarza `--text-date-day` (40 px, `date-day`).
- Wagi: 400, 500, 600; 700 wyłącznie dla nagłówków Archivo.
- Skala płynna (`clamp`, minimum dla 320 px). Tokeny: `--text-display` (tylko H1 strony głównej, interlinia `--leading-display` 1.0), `--text-h1` (H1 pozostałych stron), `--text-h2-display` (H2 sekcji strony głównej i Oferty, interlinia 1.0), `--text-h2`, `--text-h3`, `--text-lg`, `--text-base`, `--text-sm`, `--text-eyebrow`.
- Archivo się nie wczytał / brak osi `wdth`: nagłówki spadają do Inter — układ nie może się rozpaść (`overflow-wrap: anywhere` w H1 display na 320 px).
- `eyebrow` — JetBrains Mono, wersaliki, światło `--tracking-wide` (0.16em): etykiety sekcji, drugi człon logotypu („LONG RANGE”).
- Akapity: maks. 68 znaków szerokości, interlinia 1.6. Numer zamówienia nie łamie się (`.order-number`).

### Teksty (język polski)
- Teksty UI tylko w `web/src/i18n/pl.ts`, nigdy na sztywno w komponentach (pilnuje test).
- Wielokropek `…`, nie `...`. Stany ładowania kończą się wielokropkiem: „Wczytywanie oferty…”.
- Cudzysłowy polskie „…”, myślnik półpauza z twardą spacją przed: „Oferta — Steel Valley”.
- Wielka litera tylko na początku (nie Title Case): „Zaloguj się”, „Kup karnet”.
- Przyciski mówią, co się stanie: „Zapłać 120,00 zł”, a nie „Dalej”. Tryb rozkazujący, druga osoba.
- Komunikat błędu mówi, jak to naprawić: „Podaj kod pocztowy w formacie 00-000.”
- Daty, godziny i kwoty przez `Intl` (`pl-PL`, strefa `Europe/Warsaw`), nigdy ręcznie sklejane; liczebniki przez `Intl.PluralRules`.

## Layout

### Siatka i kontenery
- `.container` — maks. `72rem` + boczny margines `clamp(1rem, …, 2.5rem)`.
- Treści czytane (regulaminy, polityka, formularze logowania): wąsko, `44rem` lub mniej (`.auth` = 30rem).
- Strony z listą + boczną kartą: na telefonie jedna kolumna, karta pod treścią; od ok. 60rem dwie kolumny, karta po prawej. Wyjątek — Oferta: Godziny otwarcia zawsze pod kartami produktów (SPEC-014 AC-18).
- Ciemne pasma (hero, pasek statusu, pasmo konta, stopka) idą na pełną szerokość, treść w nich w `.container`.

### Odstępy
- Skala 4 px: `--space-1` … `--space-8`. Inne wartości są zabronione.
- Między sekcjami strony: `--space-section`. Między grupami w sekcji: `--space-6`/`--space-7`. Nagłówek → treść: `--space-4`. Etykieta → pole: `--space-1`.
- Kolejne nagłówki sekcji (`h2`) muszą mieć wyraźny odstęp od poprzedniej treści (min. `--space-6`) — sekcje nie mogą się „sklejać”.

### Responsywność
- Mobile-first: style bazowe dla 320 px, rozszerzenia przez `@media (min-width: …)`.
- Brak poziomego przewijania strony na 320 px. Szerokie tabele i rzędy pigułek przewijają się w swoim kontenerze. Kontener tabeli to `.table-scroll` (lub `.table-wrap`) — ma `contain: inline-size`, więc szerokość tabeli nie rozpycha karty ani siatki strony. Kolumny siatek z polami formularza: `minmax(0, 1fr)`, nie `1fr`.
- Pola dotyku min. `44px` (`--tap-target`); przyciski główne w hero, Ofercie i pasku akcji min. `48px` (`--tap-target-lg`).
- Nagłówek przyklejony (`sticky`); `scroll-padding-top` uwzględnia jego wysokość, żeby fokus i kotwice nie chowały się pod nim.
- Respektuj `env(safe-area-inset-*)` w elementach przyklejonych do krawędzi ekranu (pełnoekranowy kod QR, `.sticky-bar`).
- Druk (`@media print`): ciemne powierzchnie drukują się jako białe z czarnym tekstem — w `.on-dark` / `.card-dark` tokeny ciemnego trybu (`dark`, `gunmetal`, `glass-dark`, `on-dark*`, `highlight`, `brass-light`, `line-dark*`) są przemapowane na jasne, więc nowe komponenty na tych tokenach drukują się poprawnie bez własnych reguł. Motywy dekoracyjne (poziomice, celownik, linijka) są ukryte.

## Elevation & Depth

Płasko. Głębię daje kolor powierzchni (`bg` → `surface`, `dark` → `gunmetal`) i linia (`border` / `line-dark`), nie cień.
- Wyjątek 1: nagłówek — półprzezroczyste tło (`--color-header-bg` / `--color-header-bg-dark`) z `backdrop-filter: blur(8px)`; jasny ma linię 1 px u dołu.
- Wyjątek 2: karta „Najbliższe zawody” w hero — `--color-glass-dark` + `backdrop-filter: blur(10px)`.
- Wyjątek 3: okna dialogowe (`<dialog>`) — tło karty + `::backdrop` `--color-backdrop`.
- Jedyny gradient w aplikacji: karta karnetu w koncie, `linear-gradient(135deg, var(--color-gunmetal), var(--color-dark))`.

## Shapes

- `{rounded.sm}` 6 px — tagi, obrys focus.
- `{rounded.md}` 10 px — przyciski, pola formularzy, pozycje menu, pole kodu QR.
- `{rounded.lg}` 20 px — karty, radio-karty i okna dialogowe.
- `{rounded.pill}` — tylko filtry kategorii (`.chip`). Przyciski nie są pigułkami.

### Motywy dekoracyjne
Inline SVG z kolorami z `currentColor` / zmiennych CSS, zawsze `aria-hidden="true"` i `focusable="false"`:
- **celownik** (`Reticle.astro`) — krzyż + 2 okręgi w `{colors.highlight}` (krycie 0.3), kropka `{colors.signal}` w środku; w rogu karty hero, karty „Karnet” w Ofercie i karty karnetu;
- **poziomice terenu** — linie `{colors.line-dark}` w tle hero, ucięte do hero;
- **linijka dystansu** — podziałki co 100 m pod hero, opisy Mono `{colors.on-dark-label}`, ostatni w `{colors.highlight}`; cała `aria-hidden`.
Motywy występują tylko na stronie głównej, w wyróżnionych kartach Oferty i na karcie karnetu — nigdy w panelu i książce pobytu.

## Components

Komponenty istnieją jako klasy w `web/src/styles/base.css` (globalne) lub komponenty Astro. **Najpierw użyj istniejącego**, nowy wariant dopisz tutaj.
Wariant na ciemnym tle włącza klasa `.on-dark` na kontenerze.
Wzorce przeniesione z referencji awesome-design-md (tylko układ i zachowanie, bez identyfikacji marek): **Linear** — ciemne powierzchnie budowane kolorem i linią zamiast cienia, pigułki filtrów; **Stripe** — radio-karty wyboru produktu, przyklejony pasek akcji na telefonie.

### Przyciski
- `.button` — drugorzędny. Jasne: tło `{colors.surface}`, tekst `{colors.text}`, linia `{colors.text-muted}`, hover `{colors.surface-alt}`. Ciemne: przezroczysty, tekst `{colors.on-dark}`, linia `{colors.line-dark-strong}`, hover linia `{colors.highlight}`.
- `.button.button-primary` — główna akcja. Jasne: `{colors.accent}` + `{colors.on-accent}`, hover `{colors.accent-hover}`. Ciemne: `{colors.highlight}` + tekst `{colors.dark}`, hover `{colors.brass-light}`. Jeden na sekcję/formularz.
- `.button-lg` — przycisk główny w hero, Ofercie i pasku akcji: min. `{spacing.tap-target-lg}` (48 px). Automatycznie dla `.on-dark .button-primary` i `.sticky-bar .button`.
- `.button-row` — grupa przycisków z zawijaniem, odstęp `--space-2`.
- Przycisk pozostaje aktywny do chwili wysłania; w trakcie żądania `disabled` + tekst z wielokropkiem („Zapisywanie…”).
- Akcje → `<button>`, nawigacja → `<a>` (także gdy wygląda jak przycisk: `<a class="button">`).
- W formularzu logowania/rejestracji przyciski alternatywne („Kontynuuj z Google”) mają tę samą szerokość co główny.
- **Przycisk Google (SPEC-019, wyjątek)** — na `/logowanie/` i `/rejestracja/` oficjalny przycisk renderowany przez Google Identity Services
  (`theme: 'outline'`, `size: 'large'`, `shape: 'rectangular'`, `text: 'continue_with'`, `locale: 'pl'`, logo po lewej). Wygląd (kolory, logo G,
  font, wysokość 40 px) narzuca Google — nie stylujemy go ani nie podmieniamy logo. My ustalamy tylko szerokość (kolumna formularza,
  200–400 px) i kontener o min. wysokości `{spacing.tap-target}` (bez przesunięć układu). Gdy GSI nie zadziała — zwykły `.button.button-block`.

### Formularze
- `.field-label` nad polem (zawsze `<label for>`; placeholder nie zastępuje etykiety).
- `.input` dla `input`, `select`, `textarea`. Ramka `{colors.text-muted}` (kontrast ≥ 3:1). Formularzy na ciemnym tle nie ma.
- Błąd: `aria-invalid="true"` + `.message-error` pod polem, powiązany przez `aria-describedby`; po wysłaniu fokus na pierwsze błędne pole.
- Każde pole ma `name` i `autocomplete` (dane osobowe/adresowe: właściwe tokeny; pola panelu: `autocomplete="off"`). E-mail: `type="email"`, `spellcheck="false"`. Liczby: `inputmode`.
- Placeholder tylko jako przykład wzoru, z „np.” lub wielokropkiem.
- Checkbox z pełną treścią zgody w etykiecie; etykieta i pole to jeden obszar dotyku (`.check`).
- `.radio-card` — wybór jednej opcji jako karta: `<label>` z `<input type="radio">` w środku (cała karta klikalna), min. 72 px, linia `{colors.border-strong}`, `{rounded.lg}`. Zaznaczona (`:has(:checked)`): tło `{colors.accent}`, tekst `{colors.on-accent}`, mosiężna kropka `{colors.highlight}`. Grupa w `fieldset` + `legend`; strzałki zmieniają wybór natywnie; focus widoczny na karcie.

### Karty i listy
- `.card` — biała karta, linia `{colors.border}`, `{rounded.lg}`, padding `--space-4`.
- `.card-dark` — ciemna karta: `{colors.gunmetal}`, linia `{colors.line-dark}`, tekst `{colors.on-dark}`.
- `.card-list` — pionowa lista kart, odstęp `--space-3`.
- `.tag` — etykieta kategorii/statusu: `{colors.surface-alt}` + `{colors.tag-text}`, Inter 600 `--text-sm`, `{rounded.sm}`. `.tag-brand` — „Zawody Steel Valley”: `{colors.accent}` + `{colors.brass-light}`.
- `.chip` — filtr kategorii: `<button aria-pressed>`, `{rounded.pill}`, linia `{colors.border-strong}`, min. 44 px; wybrany (`aria-pressed="true"`): `{colors.accent}` + `{colors.on-accent}`. Rząd pigułek na telefonie przewija się poziomo w swoim kontenerze (`scroll-snap`), filtry ukryte bez JavaScriptu.
- `.chip-row` — kontener pigułek (`flex`, przewijanie poziome w kontenerze, `scroll-snap`).
- `.eyebrow` — Mono, wersaliki, `--tracking-wide`; na jasnym `{colors.brass-text}`, na ciemnym `{colors.on-dark-label}`, a z `.eyebrow-highlight` — `{colors.highlight}`.
- Stan pusty: zdanie w `{colors.text-muted}` mówiące, co będzie i co zrobić („Brak zaplanowanych wydarzeń. Zajrzyj wkrótce.”) — nigdy pusta lista bez komunikatu.

### Strona główna (SPEC-014 §6.7)
- `HomeHero` — `{colors.dark}` + `.on-dark`, poziomice terenu w tle (inline SVG `aria-hidden`, linie `{colors.line-dark}`, ucięte do hero). Eyebrow `.eyebrow-highlight`, H1 `--text-display` (interlinia `--leading-display`, `overflow-wrap: anywhere`) z końcówką w `{colors.highlight}` (`.brass`), lead `{colors.on-dark-muted}` `--text-lg` maks. 34rem, `.button-row` z primary (mosiądz) i `.button`. Strzałka „→” po tekście przycisku w `<span aria-hidden="true">`. Od 48rem hero wchodzi pod przyklejony nagłówek (`margin-top: -var(--header-height)` + taki sam `padding-top`); na telefonie nagłówek `dark` jest nieprzezroczysty (`{colors.dark}`) i stoi nad hero — ta sama powierzchnia.
- Karta „Najbliższe zawody” — `--color-glass-dark` + `backdrop-filter: blur(10px)` (bez wsparcia: `{colors.gunmetal}`), linia `{colors.line-dark}`, `{rounded.lg}`, `Reticle` w prawym górnym rogu. Eyebrow-nagłówek (`h2.eyebrow`), nazwa `h3` `--text-h3` (maks. 3 linie), `.tag` dyscypliny, `<dl>` „Data” / „Start” (etykiety Mono `{colors.on-dark-label}`, wartości Mono `{colors.on-dark}`, linie `{colors.line-dark}` nad i pod; bez „Start” — jedna kolumna), primary „Szczegóły zawodów →”. Pusty stan: ta sama karta z jednym zdaniem `{colors.on-dark-muted}`. Telefon: pod tekstem hero; od 60rem po prawej (`1.3fr 1fr`).
- `DistanceRuler` — pasmo `{colors.dark}` pod hero, linia i podziałki co 100 m `{colors.line-dark-strong}`, opisy Mono `--text-eyebrow` `{colors.on-dark-label}` (co 200 m; < 30rem tylko 0 / 500 / 1000 m), ostatnia podziałka i opis `{colors.highlight}`. Cała `aria-hidden`; ukryta przy druku.
- Kalendarz (`#kalendarz`, jasny `{colors.bg}`) — H2 „Kalendarz” jako pierwszy element sekcji, bez numeru sekcji (SPEC-017) (`--text-h2-display`, interlinia 1.0). Pod nim filtry: `.chip-row` w `role="group"` z `aria-label` („Wszystkie”, „Zawody Steel Valley”, kategorie wydarzeń alfabetycznie), ukryte (`hidden`) do uruchomienia skryptu — bez JS pełna lista. Wynik filtra w `role="status"` (`{colors.text-muted}`, `--text-sm`: „Pokazano 3 wpisy.”); brak wyników — „Brak wpisów w tej kategorii.” + `.button` „Pokaż wszystkie” (fokus wraca na „Wszystkie”). Miesiące bez widocznych wpisów znikają. Miesiąc: H3 + jedna `.card` (`ul`, padding 0) z wierszami.
- Wiersz kalendarza (`CalendarCard`, `calendar-row`) — siatka: telefon `data | treść`, przycisk pod treścią (w kolumnie treści); od 60rem `data | treść | przycisk` (przycisk wyrównany do prawej). Wiersze oddziela linia `{colors.border-strong}` (tylko między widocznymi). Data: dzień `--text-date-day` (40 px) JetBrains Mono 500 `{colors.text}`, pod nim `.eyebrow` „cze · pon.” (`Intl`, `{colors.brass-text}`) — blok `aria-hidden`, bo pełny termin jest w mecie (`<time>`, Mono `--text-sm` `{colors.text-muted}`). Treść: `.tag-brand` „Zawody Steel Valley” albo `.tag` z kategorią (+ `.tag` „Odwołane” w `{colors.danger}`), nazwa `h4` w stylu `--text-h3`, dyscyplina/opis `{colors.text-muted}`. Przyciski w wierszach to `.button` (drugorzędne) — w sekcji z wieloma wierszami nie ma jednego przycisku głównego. Wariant `standalone` (podgląd w panelu): wiersz sam ma tło, linię `{colors.border}` i `{rounded.lg}` karty. Wzorzec: lista wydarzeń w stylu agendy (Linear — wiersze oddzielone linią zamiast osobnych kart).
- `RangeStatusBar` — `<section aria-label>` na `{colors.gunmetal}` z liniami `{colors.line-dark}`, `<dl>`: telefon 1 kolumna (linie między pozycjami), od 48rem 4 kolumny (linie pionowe). Etykiety jak eyebrow (`{colors.on-dark-label}`), wartości `{colors.on-dark}`. „Dziś” uzupełnia skrypt (`aria-live="polite"`): kropka `{colors.open}` + „Otwarte · 09:00–18:00” / „Zamknięte” / „ — <nazwa blokady>” (link); bez JS i przy błędzie — link „Godziny otwarcia”. Linki min. 44 px.

### Moje konto (SPEC-014 §6.10)
- Pasmo konta — `{colors.dark}` + `.on-dark` na pełną szerokość, kontener 30rem: H1 „Moje konto”, karta karnetu, pod nią `.button-primary` (mosiądz, na całą szerokość) „Pokaż kod na pełnym ekranie”, pod nim — tylko dla Prowadzącego z uprawnieniami (SPEC-016) — drugorzędny `<a class="button">` „Wpisz się do książki” na całą szerokość (dochodzi po sprawdzeniu w bazie, bez skoku układu nad nim), i `<nav>` z pozycjami-linkami („Historia wejść”, „Płatności i faktury”) min. 44 px, oddzielonymi linią `{colors.line-dark}`. Pasmo widać tylko w stanie „ready” (przy wczytywaniu — karta-szkielet, pulsuje tylko bez `prefers-reduced-motion: reduce`); klauzula, „Co uzupełnić…” i błąd są na jasnym tle niżej.
- `pass-card` — `.card-dark` z jedynym gradientem w aplikacji (`linear-gradient(135deg, gunmetal, dark)`), padding `--space-5`, `Reticle` 3rem w prawym górnym rogu (tekst ma odstęp od celownika). Kolejno: nazwa uprawnienia (`h2`, `--text-h3`), licznik „Pozostało 7 z 10 wejść” (Mono `--text-h2`, `tabular-nums`), `pass-meter`, link „+ n inne uprawnienia” (44 px), „Ważny do 12.03.2027” (Mono, `{colors.on-dark-muted}`), pole QR `{colors.surface}` z `{rounded.md}` i paddingiem `--space-4`. Wejście jednorazowe / wejściówka: zamiast licznika i paska tekst rodzaju w `{colors.on-dark-muted}`. Bez uprawnień: „Brak aktywnego karnetu” + `.button` „Kup karnet” (jeden przycisk główny w pasmie).
- `pass-meter` — 10 segmentów w siatce (`gap: --space-1`), wysokość `--space-2`, `{rounded.sm}`; wypełnione `{colors.highlight}`, puste `{colors.line-dark}`. Zawsze `aria-hidden="true"` — informację niesie licznik. Wzorzec: Linear (stan budowany kolorem i linią na ciemnym, bez cienia).
- Okno pełnoekranowe kodu ma pod „Zamknij” akcje „Drukuj” i „Wygeneruj nowy kod”.

### Pasek akcji
- `.sticky-bar` — przyklejony dolny pasek na telefonie (Oferta): `position: sticky; bottom: 0`, tło `{colors.surface}`, linia u góry `{colors.border}`, padding + `env(safe-area-inset-bottom)`. Stoi w treści zaraz po grupie wyboru (kolejność Tab: grupa → przycisk paska) i rezerwuje w niej własną wysokość — przykleja się do dołu ekranu, dopóki grupa jest widoczna, a na końcu strony leży nad dalszą treścią i stopką, niczego nie zasłaniając. Widoczny pasek ustawia `scroll-padding-bottom` (nie zasłania fokusu). Przy `max-height: 30rem` przestaje być przyklejony. Ukryty, dopóki nic nie wybrano. Na telefonie wychodzi poza padding `.container` (pełna szerokość ekranu).

### Oferta (SPEC-014 §6.9)
- Nagłówek: H1 w stylu `--text-h2-display`, bez numeru sekcji (SPEC-017).
- Desktop (≥ 60rem) — trzy karty w jednym rzędzie (`repeat(3, minmax(0, 1fr))`): „Wejście jednorazowe” (`.card`, przyciski `.button` „Kup wejście”), „Karnet” (`.card-dark.on-dark` z `Reticle` 3rem w prawym górnym rogu, ceny `{colors.brass-light}`, primary mosiądz „Kup karnet”), „Wejściówki” (`.card`, zdanie + `.button` „Zobacz kalendarz” do `/#kalendarz`). Kilka produktów w karcie — wiersze `h3` + cena Mono `--text-h3` + opis/informacje + przycisk, oddzielone linią `{colors.border-strong}` (na ciemnej `{colors.line-dark}`). Brak produktów — stan pusty w karcie.
- Telefon (< 60rem) — zamiast kart `fieldset` „Wybierz produkt” z `.radio-card` (nazwa 600, jedna linia opisu `{colors.text-muted}` `--text-sm` z wielokropkiem, cena Mono po prawej), żadna nie jest zaznaczona; pod grupą `.sticky-bar` z primary „Przejdź do płatności · 120,00 zł”, a pod nim zdanie o wejściówkach z linkiem do kalendarza. Wzorzec: Stripe (wybór planu + pasek akcji).
- Godziny otwarcia (`#godziny`) pod ofertą; od 60rem w `.card`-owym obramowaniu.

### Nawigacja
- `SiteHeader` — znak + logotyp („Steel Valley” / „LONG RANGE”), menu z linkami 44 px (Inter). Wariant `light` (domyślny): bieżąca strona `aria-current="page"` + tło `{colors.surface-alt}` i linia 2 px pod spodem w kolorze tekstu (samo tło ma ok. 1,09:1 i znika przy `forced-colors`). Wariant `dark` (tylko strona główna, leży na hero): `--color-header-bg-dark`, cały tekst (także „LONG RANGE”) `{colors.on-dark}` — nie `on-dark-label`, bo przyklejony nagłówek bywa nad jasną treścią i półprzezroczyste tło daje wtedy < 4,5:1, bieżąca pozycja — linia `{colors.highlight}` pod spodem, „Zaloguj się” / „Moje konto” obrysowane jak `.button` na ciemnym; `theme-color` = `{colors.dark}`. Znak: `light` — `steel-valley-znak-jasne-tlo.svg`, `dark` — `steel-valley-znak-ciemne-tlo.svg` (patrz „Znak”). Bez `backdrop-filter` tło nieprzezroczyste (`{colors.bg}` / `{colors.gunmetal}`).
- Ciemny wariant w BaseLayout włącza się automatycznie na `/` (prop `variant` w `SiteHeader`).
- `PanelLayout` — menu panelu w tym samym nagłówku (slot `nav`).
- `SiteFooter` — `{colors.dark}` + `.on-dark`, znak (`…-ciemne-tlo.svg`, 2.5rem, `alt=""`) + „Steel Valley Long Range” w Archivo 700 (`--text-h3`), adres i e-mail (`mailto:`) w `<address>`, linki (Regulamin strzelnicy, Regulamin sprzedaży, Polityka prywatności, Godziny otwarcia, steel-valley.pl) podkreślone, min. 44 px (hover grubsze podkreślenie), copyright `{colors.on-dark-label}`; focus `{colors.highlight}`. Telefon: jedna kolumna; od 48rem dwie (marka + adres | linki).
- `Reticle.astro` — celownik (patrz „Motywy dekoracyjne”); props `class` (pozycja w rogu karty) i `size` (domyślnie 4rem). Ukryty przy druku.
- Link „Przejdź do treści” jako pierwszy element strony.

### Znak (SPEC-015)
Wieniec z sześciu skręconych mosiężnych elementów (bruzdy gwintu) i dno pocisku z kropką w środku. Dwa pliki w `web/src/assets/logo/`:
- `steel-valley-znak-ciemne-tlo.svg` — na `{colors.dark}` / `{colors.gunmetal}` / `--color-header-bg-dark` (dno `#D9DEE3`, kropka `{colors.signal}`): nagłówek `dark`, stopka;
- `steel-valley-znak-jasne-tlo.svg` — na `{colors.bg}` / `{colors.surface}` / `--color-header-bg` (dno `#2C343D`, kropka biała): nagłówek `light`, panel.
- Na ciemnym tle zawsze plik `…-ciemne-tlo.svg`, na jasnym `…-jasne-tlo.svg`; bez filtrów CSS i bez zmiany kolorów.
- Znak zawsze z kropką. Kolory znaku: `{colors.highlight}` (brass `#C9A15A`), `{colors.signal}` (`#E0482E`) i dwa odcienie dna — wyjątek od zasady „surowe kolory tylko w `tokens.css`”, jak wszystkie pliki w `assets/logo/`.
- Najmniejszy rozmiar w interfejsie: 24 px (`1.5rem`); w nagłówku i stopce 2.5rem. Poniżej 24 px — tylko `web/public/favicon.svg` (wersja z grafitowym tłem, głębszymi wyciskami i większą kropką); `favicon.ico` 32×32 generowany z `favicon.svg`.
- `<img>` znaku zawsze z `width`/`height` i `alt=""` — nazwę niesie logotyp tekstowy lub etykieta linku.
- Logotyp obok znaku bez zmian: Archivo „Steel Valley” + eyebrow „LONG RANGE”.

### Focus
- `:focus-visible` — obrys 3 px, offset 3 px: na jasnym `{colors.text}` (`--focus-ring`), na ciemnym `{colors.highlight}` (`--focus-ring-dark`).

### Okna dialogowe
- Natywny `<dialog>` z `aria-labelledby`, klasa `.card`. `overscroll-behavior: contain`. Zamknięcie klawiszem Esc i przyciskiem.
- Akcje nieodwracalne (usunięcie, anulowanie, zwrot) zawsze z potwierdzeniem.
- Kod QR zawsze czarny na białym `{colors.surface}` (czytniki), także na ciemnej karcie karnetu — w polu z `{rounded.md}` i paddingiem `--space-4`.

### Komunikaty
- Asynchroniczne zmiany (wczytywanie, zapis, wynik akcji, liczba wyników filtra): `role="status"` (lub `aria-live="polite"`); błędy krytyczne `role="alert"`.

## Do's and Don'ts

### Do
- Zaczynaj od 320 px i sprawdzaj na telefonie, potem na desktopie.
- Używaj wyłącznie tokenów z `tokens.css` (kolor, odstęp, promień, font). Komponenty nie mają własnych wartości „na oko”.
- Ciemną powierzchnię stosuj tylko w miejscach wymienionych w „Overview”; reszta jest jasna.
- Trzymaj jeden przycisk główny na sekcję; resztę rób `.button`.
- Pokazuj stany: wczytywanie, pusto, błąd, sukces — dla każdej listy i formularza.
- Zachowuj widoczny focus (`:focus-visible`) na wszystkim, co klikalne.
- Liczby, daty, ceny — JetBrains Mono + `tabular-nums`.

### Don't
- Nie dodawaj nowych kolorów, cieni, gradientów ani fontów bez zmiany tego dokumentu (i ADR, jeśli to większa zmiana stylu).
- Nie pisz surowych kolorów (`#…`, `rgb(…)`) poza `tokens.css`.
- Nie używaj `{colors.highlight}` ani `{colors.brass-light}` jako tekstu na jasnym tle, ani `{colors.brass-text}` na ciemnym.
- Nie używaj `{colors.signal}` ani `{colors.open}` jako tekstu ani jedynego nośnika informacji.
- Nie dodawaj motywów dekoracyjnych (celownik, poziomice, linijka) ani ciemnych powierzchni w panelu i książce pobytu.
- Nie zmieniaj kolorów znaku filtrem CSS i nie używaj pliku na jasne tło na ciemnym (i odwrotnie).
- Nie pokazuj znaku mniejszego niż 24 px ani bez kropki.
- Nie usuwaj obrysu focus (`outline: none`) bez zamiennika.
- Nie pisz `transition: all` — wymieniaj właściwości; animuj tylko `transform`/`opacity`/kolory i respektuj `prefers-reduced-motion` (bez animacji przy `reduce`).
- Nie blokuj powiększania (`maximum-scale`, `user-scalable=no`) i wklejania do pól.
- Nie stylizuj przycisku Google GSI CSS-em, nie rysuj własnego logo G i nie wczytuj skryptu Google poza `/logowanie/` i `/rejestracja/`.
- Nie kopiuj identyfikacji innych marek z awesome-design-md — referencje służą tylko jako inspiracja wzorców (układ, zachowanie komponentu).

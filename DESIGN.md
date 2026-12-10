---
version: alpha
name: SV-Competitions
description: Wygląd aplikacji Steel Valley Long Range (events.steel-valley.pl) — z tej samej rodziny co landing page strzelnicy, ale w jaśniejszej, stalowoszarej tonacji. Spokojny, rzeczowy interfejs „narzędzia na strzelnicy”: jasna stal jako tło, białe karty z cienką linią, jeden stalowy akcent dla akcji i mosiądz wyłącznie jako ozdobnik. Projektowany najpierw na telefon (320 px), używany także w terenie — w słońcu i w rękawiczkach.

colors:
  bg: "#f3f5f7"
  surface: "#ffffff"
  surface-alt: "#e8ecf0"
  text: "#1b2026"
  text-muted: "#4e5864"
  border: "#cdd4db"
  accent: "#3e5568"
  accent-hover: "#2c3f4f"
  highlight: "#a57a2c"
  dark: "#252d34"
  on-dark: "#eef0f1"
  on-accent: "#ffffff"
  danger: "#a3281f"

typography:
  h1:
    fontFamily: Inter Display, Inter, system-ui, sans-serif
    fontSize: clamp(2.125rem, 1.6rem + 2.6vw, 3.75rem)
    fontWeight: 600
    lineHeight: 1.15
    letterSpacing: -0.015em
  h2:
    fontFamily: Inter Display, Inter, system-ui, sans-serif
    fontSize: clamp(1.625rem, 1.35rem + 1.3vw, 2.375rem)
    fontWeight: 600
    lineHeight: 1.15
    letterSpacing: -0.015em
  h3:
    fontFamily: Inter Display, Inter, system-ui, sans-serif
    fontSize: clamp(1.25rem, 1.15rem + 0.5vw, 1.5rem)
    fontWeight: 600
    lineHeight: 1.15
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
  eyebrow:
    fontFamily: Inter, system-ui, sans-serif
    fontSize: 0.6875rem
    fontWeight: 600
    letterSpacing: 0.14em
    textTransform: uppercase

rounded:
  sm: 4px
  md: 8px
  lg: 16px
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

components:
  button:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.accent}"
    borderColor: "{colors.border}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    minHeight: "{spacing.tap-target}"
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    minHeight: "{spacing.tap-target}"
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
  tag:
    backgroundColor: "{colors.surface-alt}"
    textColor: "{colors.text-muted}"
    typography: "{typography.label}"
    rounded: "{rounded.sm}"
  site-header:
    backgroundColor: "{colors.bg}"
    borderColor: "{colors.border}"
    height: 4rem
  site-footer:
    backgroundColor: "{colors.dark}"
    textColor: "{colors.on-dark}"
---

# DESIGN.md — SV Competitions

> Źródło prawdy dla WYGLĄDU aplikacji. Format: DESIGN.md (Google Stitch / [awesome-design-md](https://github.com/VoltAgent/awesome-design-md)).
> Wartości tokenów muszą być identyczne z `web/src/styles/tokens.css` — pilnuje tego test `web/src/styles/design-md.test.ts`.
> Zmiana wyglądu = zmiana tutaj i w `tokens.css` w tym samym PR. Jak z tego korzystać: skill `.claude/skills/awesome-design/`.

## Overview

Aplikacja strzelnicy Steel Valley Long Range: kalendarz wydarzeń, strony zawodów, Oferta (karnety, wejścia, wejściówki), konto klienta z kodem QR, elektroniczna książka pobytu i panel obsługi. Wygląd jest z tej samej rodziny co landing page strzelnicy (te same nazwy tokenów, ten sam font, ten sam znak), ale zamiast ciepłego beżu używa **jasnej stali**.

Charakter: rzeczowy, techniczny, spokojny. Interfejs ma wyglądać jak dobrze utrzymane narzędzie, nie jak strona reklamowa. Dekoracji prawie nie ma — hierarchię budują typografia, odstępy i białe karty na jasnostalowym tle.

Kontekst użycia, który decyduje o wszystkim:
- **Telefon najpierw.** Klienci kupują i pokazują kod QR na telefonie; prowadzący obsługuje książkę pobytu na telefonie lub tablecie przy stanowisku. Projektujemy od 320 px.
- **Teren.** Słońce, rękawiczki, pośpiech: duże pola dotyku (min. 44 px), wysoki kontrast, brak treści zależnych od hovera.
- **Właściciel na telefonie.** Panel też musi działać na małym ekranie.

**Cechy kluczowe:**
- Jedno tło strony `{colors.bg}`, białe karty `{colors.surface}` z linią `{colors.border}` i promieniem `{rounded.lg}`. Bez cieni na kartach.
- Jeden kolor akcji: stal `{colors.accent}` — linki, przycisk główny, focus. Na ekranie jest najwyżej jeden przycisk główny na sekcję.
- Mosiądz `{colors.highlight}` to wspólny akcent marki z landing page — wyłącznie ozdobnik (kreska, ikona, obramowanie wyróżnienia). Nigdy jako kolor tekstu (za mały kontrast).
- Ciemna stal `{colors.dark}` tylko w stopce — to jedyna „odwrócona” powierzchnia.
- Font Inter / Inter Display, waga 400 albo 600. Nagłówki bez wersalików, z lekko ujemnym światłem.

## Colors

### Powierzchnie
- `{colors.bg}` — tło strony (jasna stal).
- `{colors.surface}` — karty, panele, pola formularzy, okna dialogowe.
- `{colors.surface-alt}` — sekcje naprzemienne, tło hovera przycisku i aktywnej pozycji menu, tagi.
- `{colors.dark}` — stopka. Tekst na nim: `{colors.on-dark}`.

### Tekst
- `{colors.text}` — tekst główny i nagłówki.
- `{colors.text-muted}` — podpowiedzi, opisy, stany puste, etykiety drugorzędne. Spełnia WCAG AA na `{colors.bg}` i `{colors.surface}`.

### Akcja i stany
- `{colors.accent}` / `{colors.accent-hover}` — linki, przycisk główny, obramowanie focus (`3px solid`, offset 3 px).
- `{colors.on-accent}` — tekst na przycisku głównym.
- `{colors.danger}` — błędy walidacji (tekst pogrubiony + obramowanie pola z `aria-invalid="true"`).
- Sukces i informacja nie mają osobnych kolorów — komunikat w `role="status"` kolorem tekstu. Nie dodawaj zieleni/żółci bez zmiany tego dokumentu.

### Kontrast
Każda para tekst/tło musi spełniać WCAG AA (4.5:1, duży tekst 3:1). Sprawdza to `web/src/styles/tokens.test.ts` — nowa para kolorów = nowa asercja w teście.

## Typography

- **Inter** (tekst) i **Inter Display** (nagłówki), self-hosted w `web/public/fonts/`, `font-display: swap`.
- Skala płynna: wartości minimalne dla 320 px, rosną do desktopu (`clamp`). Używaj tylko tokenów `--text-*`.
- Wagi: 400 (tekst) i 600 (nagłówki, etykiety, przyciski). Nie używaj 700+.
- Nagłówki: `text-wrap: balance`, światło -0.015em, interlinia 1.15. Akapity: maks. 68 znaków szerokości, interlinia 1.6.
- `eyebrow` (wersaliki, światło 0.14em) — tylko drugi człon logotypu („LONG RANGE”) i ewentualne drobne etykiety sekcji.
- Liczby w tabelach, ceny, godziny i numery zamówień: `font-variant-numeric: tabular-nums`. Numer zamówienia nie łamie się (`.order-number`).

### Teksty (język polski)
- Teksty UI tylko w `web/src/i18n/pl.ts`, nigdy na sztywno w komponentach (pilnuje test).
- Wielokropek `…`, nie `...`. Stany ładowania kończą się wielokropkiem: „Wczytywanie oferty…”.
- Cudzysłowy polskie „…”, myślnik półpauza z twardą spacją przed: „Oferta — Steel Valley”.
- Wielka litera tylko na początku (nie Title Case): „Zaloguj się”, „Kup karnet”.
- Przyciski mówią, co się stanie: „Zapłać 120,00 zł”, a nie „Dalej”. Tryb rozkazujący, druga osoba.
- Komunikat błędu mówi, jak to naprawić: „Podaj kod pocztowy w formacie 00-000.”
- Daty, godziny i kwoty przez `Intl` (`pl-PL`, strefa `Europe/Warsaw`), nigdy ręcznie sklejane.

## Layout

### Siatka i kontenery
- `.container` — maks. `72rem` + boczny margines `clamp(1rem, …, 2.5rem)`.
- Treści czytane (regulaminy, polityka, formularze logowania): wąsko, `44rem` lub mniej (`.auth` = 30rem).
- Strony z listą + boczną kartą (np. Oferta + Godziny otwarcia): na telefonie jedna kolumna, karta pod treścią; od ok. 60rem dwie kolumny, karta po prawej.

### Odstępy
- Skala 4 px: `--space-1` … `--space-8`. Inne wartości są zabronione.
- Między sekcjami strony: `--space-section`. Między grupami w sekcji: `--space-6`/`--space-7`. Nagłówek → treść: `--space-4`. Etykieta → pole: `--space-1`.
- Kolejne nagłówki sekcji (`h2`) muszą mieć wyraźny odstęp od poprzedniej treści (min. `--space-6`) — sekcje nie mogą się „sklejać”.

### Responsywność
- Mobile-first: style bazowe dla 320 px, rozszerzenia przez `@media (min-width: …)`.
- Brak poziomego przewijania strony na 320 px. Szerokie tabele przewijają się w swoim kontenerze albo zamieniają w karty.
- Pola dotyku min. `44px` (`--tap-target`) — przyciski, linki w menu, checkboxy z etykietą (cała etykieta klikalna).
- Nagłówek przyklejony (`sticky`); `scroll-padding-top` uwzględnia jego wysokość, żeby fokus i kotwice nie chowały się pod nim.
- Respektuj `env(safe-area-inset-*)` w elementach przyklejonych do krawędzi ekranu (np. pełnoekranowy kod QR).

## Elevation & Depth

Płasko. Głębię daje kolor powierzchni (`bg` → `surface`) i linia `{colors.border}`, nie cień.
- Wyjątek 1: nagłówek — linia 1 px u dołu + półprzezroczyste tło z `backdrop-filter: blur(8px)`.
- Wyjątek 2: okna dialogowe (`<dialog>`) — tło karty + półprzezroczysty `::backdrop` w tonacji `{colors.dark}`.

## Shapes

- `{rounded.sm}` 4 px — tagi, obrys focus.
- `{rounded.md}` 8 px — przyciski, pola formularzy, pozycje menu.
- `{rounded.lg}` 16 px — karty i okna dialogowe.
- `{rounded.pill}` — tylko znaczniki statusu, jeśli kiedyś powstaną. Przyciski nie są pigułkami.

## Components

Komponenty istnieją jako klasy w `web/src/styles/base.css` (globalne) lub komponenty Astro. **Najpierw użyj istniejącego**, nowy wariant dopisz tutaj.

### Przyciski
- `.button` — drugorzędny: białe tło, stalowy tekst, linia `{colors.border}`, min. 44 px. Hover: tło `{colors.surface-alt}`.
- `.button.button-primary` — główna akcja: tło `{colors.accent}`, biały tekst. Jeden na sekcję/formularz.
- `.button-row` — grupa przycisków z zawijaniem, odstęp `--space-2`.
- Przycisk pozostaje aktywny do chwili wysłania; w trakcie żądania `disabled` + tekst z wielokropkiem („Zapisywanie…”).
- Akcje → `<button>`, nawigacja → `<a>` (także gdy wygląda jak przycisk: `<a class="button">`).
- W formularzu logowania/rejestracji przyciski alternatywne („Kontynuuj z Google”) mają tę samą szerokość co główny.

### Formularze
- `.field-label` nad polem (zawsze `<label for>`; placeholder nie zastępuje etykiety).
- `.input` dla `input`, `select`, `textarea`. Ramka `{colors.text-muted}` (kontrast 3:1 dla granic pól).
- Błąd: `aria-invalid="true"` + `.message-error` pod polem, powiązany przez `aria-describedby`; po wysłaniu fokus na pierwsze błędne pole.
- Każde pole ma `name` i `autocomplete` (dane osobowe/adresowe: właściwe tokeny; pola panelu: `autocomplete="off"`). E-mail: `type="email"`, `spellcheck="false"`. Liczby: `inputmode`.
- Placeholder tylko jako przykład wzoru, z „np.” lub wielokropkiem.
- Checkbox z pełną treścią zgody w etykiecie; etykieta i pole to jeden obszar dotyku (`.check`).

### Karty i listy
- `.card` — biała karta, linia, 16 px promienia, padding `--space-4`.
- `.card-list` — pionowa lista kart, odstęp `--space-3`.
- `.tag` — mała etykieta kategorii/statusu na `{colors.surface-alt}`.
- Stan pusty: zdanie w `{colors.text-muted}` mówiące, co będzie i co zrobić („Brak zaplanowanych wydarzeń. Zajrzyj wkrótce.”) — nigdy pusta lista bez komunikatu.

### Nawigacja
- `SiteHeader` — znak + logotyp („Steel Valley” / „LONG RANGE”), menu z linkami 44 px. Bieżąca strona: `aria-current="page"` + tło `{colors.surface-alt}` + kolor `{colors.accent}`.
- `PanelLayout` — menu panelu w tym samym nagłówku (slot `nav`).
- `SiteFooter` — ciemna stal, linki podkreślone, focus w kolorze `{colors.on-dark}`.
- Link „Przejdź do treści” jako pierwszy element strony.

### Okna dialogowe
- Natywny `<dialog>` z `aria-labelledby`, klasa `.card`. `overscroll-behavior: contain`. Zamknięcie klawiszem Esc i przyciskiem.
- Akcje nieodwracalne (usunięcie, anulowanie, zwrot) zawsze z potwierdzeniem.

### Komunikaty
- Asynchroniczne zmiany (wczytywanie, zapis, wynik akcji): `role="status"` (lub `aria-live="polite"`); błędy krytyczne `role="alert"`.

## Do's and Don'ts

### Do
- Zaczynaj od 320 px i sprawdzaj na telefonie, potem na desktopie.
- Używaj wyłącznie tokenów z `tokens.css` (kolor, odstęp, promień, font). Komponenty nie mają własnych wartości „na oko”.
- Trzymaj jeden przycisk główny na sekcję; resztę rób `.button`.
- Pokazuj stany: wczytywanie, pusto, błąd, sukces — dla każdej listy i formularza.
- Zachowuj widoczny focus (`:focus-visible`) na wszystkim, co klikalne.
- Liczby w kolumnach i ceny — `tabular-nums`.

### Don't
- Nie dodawaj nowych kolorów, cieni, gradientów ani fontów bez zmiany tego dokumentu (i ADR, jeśli to większa zmiana stylu).
- Nie używaj mosiądzu `{colors.highlight}` jako koloru tekstu ani tła przycisku.
- Nie usuwaj obrysu focus (`outline: none`) bez zamiennika.
- Nie pisz `transition: all` — wymieniaj właściwości; animuj tylko `transform`/`opacity`/kolory i respektuj `prefers-reduced-motion`.
- Nie blokuj powiększania (`maximum-scale`, `user-scalable=no`) i wklejania do pól.
- Nie kopiuj identyfikacji innych marek z awesome-design-md — referencje służą tylko jako inspiracja wzorców (układ, zachowanie komponentu).

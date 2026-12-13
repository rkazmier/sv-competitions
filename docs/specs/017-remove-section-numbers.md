# SPEC-017: Bez numerów sekcji w Kalendarzu i Ofercie

- Status: szkic (merge = zatwierdzenie)
- Issue z pomysłem: #252
- Zadania: #253
- Zmienia: SPEC-014 §6.5 (`.section-number`), §6.7 pkt 4 (Kalendarz), §6.9 (Oferta) i klucze `sectionNumber`; `DESIGN.md`
  (YAML `components.section-number`, `{colors.brass-text}`, „Karty i listy”, „Strona główna” — Kalendarz, „Oferta”)

## 1. Cel

Numery sekcji „01 — Kalendarz strzelnicy” i „02 — Oferta” powielają nagłówek i pozycję w menu, więc niczego nie dodają.
Usuwamy je. Ta sama zmiana jest już naniesiona w projekcie graficznym „Steel Valley — nowy kierunek wizualny”.

## 2. Zakres

**W zakresie:**
- Usunięcie numeru „01 — Kalendarz strzelnicy” nad H2 „Kalendarz” na stronie głównej (`#kalendarz`) — telefon i desktop.
- Usunięcie numeru „02 — Oferta” nad H1 „Oferta” na `/oferta/` — telefon i desktop.
- Usunięcie klasy `.section-number` (nigdzie indziej nieużywana), jej reguł w stronach, kluczy `home.sectionNumber` i `offer.sectionNumber`
  oraz opisu w `DESIGN.md` (w tym PR specyfikacji).
- Aktualizacja testów: zamiast obecności numeru — jego brak.

**Poza zakresem:**
- Treść, poziom i wygląd nagłówków H2 „Kalendarz” i H1 „Oferta” (bez zmian: `--text-h2-display`, `--leading-display`).
- Klasa `.eyebrow` i jej użycia (hero, karta „Najbliższe zawody”, wiersze kalendarza) — bez zmian.
- Filtry kalendarza, karty i radio-karty Oferty, godziny otwarcia — bez zmian.
- Pozostałe strony; zmiany w bazie.

## 3. Role i uprawnienia

| Rola | Widzi | Może zmienić |
| --- | --- | --- |
| Wszyscy (gość, użytkownik, Obsługa, admin) | Kalendarz i Ofertę bez numerów sekcji | — |

## 4. Historyjki i kryteria akceptacji

### US-1: Jako gość chcę widzieć nagłówek sekcji bez zbędnego numeru
- **AC-1**: Given strona główna na telefonie (320 px) i desktopie (≥ 60rem), When przewijam do `#kalendarz`, Then nie widzę tekstu
  „01 — Kalendarz strzelnicy”, a H2 „Kalendarz” jest pierwszym elementem sekcji (nad filtrami albo nad stanem pustym `home.empty`).
- **AC-2**: Given `/oferta/` na telefonie i desktopie, When ją otwieram, Then nie widzę tekstu „02 — Oferta”, a H1 „Oferta” jest
  pierwszym elementem treści, nad wstępem (`offer.intro`) — także w stanie wczytywania, błędu i braku produktów.
- **AC-3**: Given AC-1 / AC-2, When patrzę nad nagłówkiem, Then nie ma pustego odstępu po usuniętym numerze: odległość od górnej krawędzi
  sekcji do nagłówka wyznacza tylko padding sekcji (`.section`), a odstęp nagłówek → filtry / wstęp jest jak dotąd. Brak poziomego przewijania na 320 px.
- **AC-4**: Given kod w `web/src`, When szukam `section-number` i `sectionNumber`, Then nie ma trafień; reguła `.eyebrow` w `base.css` ma te same
  deklaracje co dziś (zmienia się tylko lista selektorów).

### US-2: Jako użytkownik czytnika ekranu chcę tej samej struktury nagłówków
- **AC-5**: Given strona główna i `/oferta/`, When przeglądam nagłówki i regiony, Then struktura jest jak dotąd: H1 w hero + H2 „Kalendarz”
  (sekcja `aria-labelledby="kalendarz-title"` ma nazwę „Kalendarz”) oraz H1 „Oferta”; usunięcie numeru nie zmienia kolejności fokusu.

### US-3: Jako właściciel chcę, żeby testy pilnowały nowego stanu
- **AC-6**: Given testy Vitest i Playwright, When je uruchamiam, Then sprawdzają brak „01 — Kalendarz strzelnicy” i „02 — Oferta”
  (w miejscach, które dziś sprawdzają ich obecność) i przechodzą.

## 5. Model danych

Bez zmian.

## 6. Interfejs użytkownika

Ekrany po zmianie (telefon i desktop — ten sam układ nagłówka):

- **Kalendarz** (`#kalendarz`, jasny `{colors.bg}`): H2 „Kalendarz” (`--text-h2-display`, interlinia 1.0) → filtry-pigułki → miesiące.
- **Oferta**: H1 „Oferta” (styl `--text-h2-display`) → wstęp → karty (desktop) / radio-karty z paskiem (telefon) → godziny otwarcia.

Stany (wczytywanie, pusto, błąd, sukces) — bez zmian; nagłówek jest w każdym z nich.

| Miejsce | Zmiana |
| --- | --- |
| `web/src/pages/index.astro` | Usunąć `<p class="section-number">` i regułę `.calendar-head .section-number`. Opakowanie `.calendar-head` można usunąć, jeśli zostaje w nim tylko H2 (bez zmiany odstępów — AC-3). |
| `web/src/pages/oferta/index.astro` | Usunąć `<p class="section-number">` i regułę `.offer-head .section-number`; jak wyżej dla `.offer-head`. |
| `web/src/styles/base.css` | `.eyebrow, .section-number { … }` → `.eyebrow { … }` (te same deklaracje). |
| `web/src/i18n/pl.ts` | Usunąć `offer.sectionNumber`, `home.sectionNumber` i dotyczący go fragment komentarza („numer sekcji i”). |
| `DESIGN.md` | Zrobione w PR specyfikacji: usunięte `components.section-number`, wzmianka przy `{colors.brass-text}`, opis `.section-number` i numery w opisach Kalendarza i Oferty. |

Testy do zmiany:

| Plik | Dziś | Po zmianie |
| --- | --- | --- |
| `web/src/components/calendar-page.test.ts` | §6.7.4: numer nad H2 | H2 „Kalendarz” bez numeru; HTML nie zawiera `section-number` ani „01 — Kalendarz strzelnicy” |
| `web/src/components/site-chrome.test.ts` | selektor `.eyebrow, .section-number` | selektor `.eyebrow` (te same deklaracje) |
| `tests/e2e/calendar-filters.spec.ts` | AC-13: numer widoczny | numer nie istnieje (`toHaveCount(0)`), H2 widoczny |
| `tests/e2e/layout.spec.ts` | komentarz „pod numerem sekcji” | komentarz bez numeru; dodać brak „01 — Kalendarz strzelnicy” |
| `tests/e2e/offer.spec.ts` | AC-18: „02 — Oferta” widoczne | „02 — Oferta” nie istnieje, H1 „Oferta” widoczny |

Teksty: żadnych nowych; usuwane „01 — Kalendarz strzelnicy” i „02 — Oferta”.

## 7. Przypadki brzegowe

- Pusty kalendarz (`home.empty`): H2 nadal pierwszy, pod nim komunikat — bez pustego miejsca po numerze.
- Oferta bez JavaScriptu / w trakcie wczytywania: H1 widoczny od razu (statyczny HTML).
- Druk: bez zmian poza brakiem numeru.

## 8. Integracje

Brak.

## 9. RODO

Bez zmian — zmiana dotyczy wyłącznie wyglądu.

## 10. Decyzje i pytania

| Pytanie | Decyzja właściciela | Data |
| --- | --- | --- |
| Usunąć numery sekcji i klasę `.section-number` | Tak — treść issue #252 | 2026-12-13 |

Pytania otwarte: brak.

## 11. Zadania (kolejność realizacji)

1. #253 — Usunięcie numerów sekcji, klasy, kluczy i18n; aktualizacja testów (AC-1…AC-6).
